import type { ArchivedElection } from '@/types/legacy';
import type { CountryDistricts, ElectionMode } from '@/types/districts';
import type {
  PresidentialRegionBreakdown,
  PresidentialRoundResult,
  PresidentialStateBreakdown,
  PresidentialSystem,
} from '@/types/game';
import { getCountryDistricts, getCountryDistrictsForMode, isDistrictMode, electionModeLabel } from '@/lib/districts';
import { allocateDotSeats } from '@/lib/electionHistory';
import { campaignDate } from '@/lib/campaignCalendar';
import { displayCountryName, unitWordsForCountry } from '@/lib/resultsAtlas';
import {
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialSystemForResult,
} from '@/lib/presidentialElection';

export type ElectionGraphicKind = 'presidential' | 'district' | 'national';
export type GraphicLayout = 'map' | 'results';
export type GraphicSize = 'landscape' | 'square';
export type GraphicTheme = 'light' | 'dark';

export interface GraphicRenderOptions {
  layout: GraphicLayout;
  size: GraphicSize;
  theme: GraphicTheme;
}

export interface ElectionGraphicRow {
  key: string;
  sourceId?: number;
  party: string;
  leader: string;
  colour: string;
  percentage: number;
  votes: number;
  seats?: number;
  /** Electoral votes (or state delegations in a contingent election) won. */
  electoralVotes?: number;
  /** States or regions carried, when a breakdown is archived. */
  unitsWon?: number;
  isPlayer: boolean;
  isWinner: boolean;
  ideology?: number[];
  primaryText: string;
  secondaryText: string;
  /** Share of the main metric (seats, electoral votes, or vote share), 0..1. */
  bar: number;
  chamberSeats?: number;
}

export interface ElectionMapUnit {
  id: string;
  unitKey: string;
  path: string;
  name: string;
  title: string;
  colour: string | null;
  partyKey: string | null;
}

export interface ElectionMapLegendItem {
  key: string;
  label: string;
  colour: string | null;
  count: number;
  countText: string;
  neutral?: boolean;
}

export interface ElectionMapData {
  config: CountryDistricts;
  units: ElectionMapUnit[];
  mapKind: CountryDistricts['mapKind'];
  unitCount: number;
  hasResults: boolean;
  approximate: boolean;
  regionFallback: boolean;
  legend: ElectionMapLegendItem[];
  unitOne: string;
  unitMany: string;
  caption: string;
  ariaLabel: string;
}

export interface ElectionChamberParty {
  key: string;
  label: string;
  colour: string;
  seats: number;
}

export interface ElectionChamberData {
  mode: 'seats' | 'votes';
  total: number;
  majority: number;
  parties: ElectionChamberParty[];
  centerValue: string;
  centerLabel: string;
  centerNote: string;
  caption: string;
  ariaLabel: string;
}

export interface ElectionGraphicStat {
  label: string;
  value: string;
  note?: string;
}

export interface ElectionGraphicModel {
  election: ArchivedElection;
  kind: ElectionGraphicKind;
  countryName: string;
  electionLabel: string;
  modeLabel: string;
  roundLabel?: string;
  dateLabel: string;
  term: number;
  early: boolean;
  rows: ElectionGraphicRow[];
  winner: ElectionGraphicRow | null;
  winnerLabel: string;
  stats: ElectionGraphicStat[];
  resultsHint: string;
  map: ElectionMapData | null;
  chamber: ElectionChamberData | null;
  shareSegments: Array<{ key: string; colour: string; fraction: number }>;
  shareMarker: number | null;
  turnoutText: string;
  electorateText: string;
  footerNote: string;
}

interface RawRow {
  key: string;
  sourceId?: number;
  party: string;
  leader: string;
  colour: string;
  percentage: number;
  votes: number;
  seats?: number;
  electoralVotes?: number;
  unitsWon?: number;
  isPlayer: boolean;
  isWinner: boolean;
  ideology?: number[];
  chamberSeats?: number;
}

interface PresidentialContext {
  round: PresidentialRoundResult;
  roundNumber: 1 | 2 | 3;
  roundLabel: string;
  system: PresidentialSystem;
  winnerId?: number;
  stateBreakdown?: PresidentialStateBreakdown;
  regionBreakdown?: PresidentialRegionBreakdown;
  showEv: boolean;
  evUnit: PresidentialStateBreakdown['unit'];
  totalUnits?: number;
  majorityUnits?: number;
  unitOne: string;
  unitMany: string;
}

const DEFAULT_PARTY_COLOUR = '#64748b';
const NEUTRAL_MAP_KEY = '__neutral__';

const COMPACT_NUMBER = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function positiveNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function cleanColour(value: string | undefined): string {
  return value && value.trim() ? value.trim() : DEFAULT_PARTY_COLOUR;
}

function compactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return COMPACT_NUMBER.format(Math.round(value));
}

function formatPercent(value: number): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(1)}%`;
}

function pluralize(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function resolveElectorate(election: ArchivedElection, totalVotesRaw: number): number {
  const scale = positiveNumber(election.scale) ?? 1;
  const displayedVotes = totalVotesRaw * scale;
  const rawElectorate = positiveNumber(election.electorate);
  const turnout = positiveNumber(election.turnout);
  const estimate = turnout && displayedVotes > 0 ? displayedVotes / (turnout / 100) : 0;
  if (!rawElectorate) return estimate;
  if (!estimate) return rawElectorate;
  const options = [rawElectorate, rawElectorate * scale];
  return options.reduce((best, value) => Math.abs(value - estimate) < Math.abs(best - estimate) ? value : best);
}

function normalizePercentages<T extends { percentage: number; votes: number }>(rows: T[]): void {
  const totalVotes = rows.reduce((sum, row) => sum + (Number.isFinite(row.votes) ? Math.max(0, row.votes) : 0), 0);
  for (const row of rows) {
    if ((!Number.isFinite(row.percentage) || row.percentage <= 0) && totalVotes > 0 && row.votes > 0) {
      row.percentage = (row.votes / totalVotes) * 100;
    }
    if (!Number.isFinite(row.percentage) || row.percentage < 0) row.percentage = 0;
  }
}

function presidentialSystemLabel(system: PresidentialSystem): string {
  switch (system) {
    case 'electoral-college': return 'Electoral College';
    case 'plurality': return 'Single-round plurality';
    case 'plurality-spread': return 'Qualified plurality';
    default: return 'Two-round presidential';
  }
}

function presidentialRoundLabel(roundNumber: 1 | 2 | 3, system: PresidentialSystem): string {
  if (system === 'electoral-college') {
    return roundNumber === 1 ? 'General election' : roundNumber === 2 ? 'Contingent election' : 'Third election';
  }
  if (system === 'plurality-spread') {
    return roundNumber === 1 ? 'First election' : roundNumber === 2 ? 'Second election' : 'Third election';
  }
  if (system === 'plurality') return '';
  return roundNumber === 1 ? 'First round' : roundNumber === 2 ? 'Second round' : 'Third election';
}

function buildPresidentialContext(election: ArchivedElection, config: CountryDistricts | undefined): PresidentialContext | null {
  const presidential = election.presidential;
  if (!presidential) return null;
  const round = presidential.thirdRound ?? presidential.secondRound ?? presidential.firstRound;
  if (!round) return null;
  const roundNumber: 1 | 2 | 3 = presidential.thirdRound ? 3 : presidential.secondRound ? 2 : 1;
  const system = presidentialSystemForResult(presidential, election.country);
  const stateBreakdown = round.states;
  const regionBreakdown = round.regions;
  const showEv = !!stateBreakdown || !!round.results?.some(row => Number.isFinite(row.electoralVotes));
  const evUnit: PresidentialStateBreakdown['unit'] = stateBreakdown?.unit ?? 'electoral-votes';
  const labels = stateBreakdown
    ? { one: 'state', many: 'states' }
    : config?.presidentialUnitLabels
      ? { one: config.presidentialUnitLabels.one, many: config.presidentialUnitLabels.many }
      : { one: 'region', many: 'regions' };
  return {
    round,
    roundNumber,
    roundLabel: presidentialRoundLabel(roundNumber, system),
    system,
    winnerId: presidential.winnerId,
    stateBreakdown,
    regionBreakdown,
    showEv,
    evUnit,
    unitOne: labels.one,
    unitMany: labels.many,
  };
}

function buildPresidentialRawRows(election: ArchivedElection, context: PresidentialContext): RawRow[] {
  const results = context.round.results ?? [];
  const stateBreakdown = context.stateBreakdown;
  const regionBreakdown = context.regionBreakdown;
  const breakdown = stateBreakdown ?? regionBreakdown;
  const evByCandidate = new Map<number, number>();
  const unitsWon = new Map<number, number>();

  if (breakdown) {
    for (const leaderId of Object.values(breakdown.leaders)) {
      unitsWon.set(leaderId, (unitsWon.get(leaderId) ?? 0) + 1);
    }
  }

  if (stateBreakdown && context.showEv) {
    const totals = stateBreakdown.totals ?? {};
    if (Object.keys(totals).length) {
      for (const [id, units] of Object.entries(totals)) {
        const numericId = Number(id);
        if (Number.isFinite(numericId) && Number.isFinite(units)) evByCandidate.set(numericId, units);
      }
    } else if (context.evUnit === 'state-delegations') {
      for (const leaderId of Object.values(stateBreakdown.leaders)) {
        evByCandidate.set(leaderId, (evByCandidate.get(leaderId) ?? 0) + 1);
      }
    } else {
      for (const [unitKey, leaderId] of Object.entries(stateBreakdown.leaders)) {
        const ev = stateBreakdown.electoralVotes?.[unitKey] ?? 0;
        evByCandidate.set(leaderId, (evByCandidate.get(leaderId) ?? 0) + ev);
      }
    }
  } else if (context.showEv) {
    for (const result of results) {
      if (Number.isFinite(result.electoralVotes)) evByCandidate.set(result.candidateId, result.electoralVotes ?? 0);
    }
  }

  if (results.length) {
    const rows: RawRow[] = results.map(result => ({
      key: `candidate:${result.candidateId}`,
      sourceId: result.candidateId,
      party: result.party || 'Independent',
      leader: result.leader || result.party || 'Candidate',
      colour: cleanColour(result.colour),
      percentage: result.percentage,
      votes: Math.max(0, Number.isFinite(result.votes) ? result.votes : 0),
      ...(context.showEv ? { electoralVotes: evByCandidate.get(result.candidateId) ?? 0 } : {}),
      ...((unitsWon.has(result.candidateId) || result.statesWon !== undefined)
        ? { unitsWon: unitsWon.get(result.candidateId) ?? result.statesWon ?? 0 }
        : {}),
      isPlayer: result.isPlayer,
      isWinner: result.candidateId === context.winnerId,
    }));
    normalizePercentages(rows);
    return rows;
  }

  const rows: RawRow[] = election.parties.map((party, index) => ({
    key: `candidate:${party.id}:${index}`,
    sourceId: party.id,
    party: party.party || 'Independent',
    leader: party.leader || party.party || 'Candidate',
    colour: cleanColour(party.colour),
    percentage: party.percentage,
    votes: Math.max(0, Number.isFinite(party.votes) ? party.votes : 0),
    ...(context.showEv ? { electoralVotes: evByCandidate.get(party.id) ?? 0 } : {}),
    ...(unitsWon.has(party.id) ? { unitsWon: unitsWon.get(party.id) } : {}),
    isPlayer: party.isPlayer,
    isWinner: party.id === context.winnerId,
    ...(Array.isArray(party.ideology) ? { ideology: party.ideology } : {}),
  }));
  normalizePercentages(rows);
  return rows;
}

function buildParliamentaryRawRows(election: ArchivedElection): RawRow[] {
  const seenKeys = new Set<string>();
  const rows: RawRow[] = election.parties.map((party, index) => {
    let key = `party:${party.id}`;
    if (seenKeys.has(key)) key = `${key}:${index}`;
    seenKeys.add(key);
    return {
      key,
      sourceId: party.id,
      party: party.party || 'Independent',
      leader: party.leader || '',
      colour: cleanColour(party.colour),
      percentage: party.percentage,
      votes: Math.max(0, Number.isFinite(party.votes) ? party.votes : 0),
      ...(Number.isFinite(party.seats) ? { seats: Math.max(0, Math.round(party.seats ?? 0)) } : {}),
      isPlayer: party.isPlayer,
      isWinner: false,
      ...(Array.isArray(party.ideology) ? { ideology: party.ideology } : {}),
    };
  });
  normalizePercentages(rows);
  return rows;
}

function buildDistrictMap(
  election: ArchivedElection,
  config: CountryDistricts | undefined,
  rowsBySourceId: Map<number, ElectionGraphicRow>,
  rowsByName: Map<string, ElectionGraphicRow>,
  rowsByKey: Map<string, ElectionGraphicRow>,
): ElectionMapData | null {
  if (!config?.districts.length) return null;
  const holders = election.holders ?? {};
  const hasHolderData = Object.keys(holders).length > 0;
  const regionMap = new Map<string, Record<string, number>>();
  for (const region of election.regions ?? []) {
    if (!region || typeof region.name !== 'string' || !region.shares) continue;
    regionMap.set(normalizeName(region.name), region.shares);
  }
  const regionFallback = !hasHolderData && regionMap.size > 0;
  const unitWords = unitWordsForCountry(election.country, election.mode).district;
  const units: ElectionMapUnit[] = [];
  let colouredUnits = 0;

  for (const district of config.districts) {
    let row: ElectionGraphicRow | undefined;
    let share: number | undefined;
    let viaRegion = false;

    if (regionFallback) {
      const candidates = [district.region, district.nation, district.name].filter((value): value is string => !!value);
      let shares: Record<string, number> | undefined;
      for (const candidate of candidates) {
        shares = regionMap.get(normalizeName(candidate));
        if (shares) break;
      }
      if (shares) {
        let bestName = '';
        let bestShare = -Infinity;
        for (const [partyName, value] of Object.entries(shares)) {
          if (Number.isFinite(value) && value > bestShare) {
            bestShare = value;
            bestName = partyName;
          }
        }
        if (bestName) {
          row = rowsByName.get(normalizeName(bestName));
          share = bestShare;
          viaRegion = !!row;
        }
      }
    }

    if (!row && !regionFallback) {
      const holderId = holders[district.id];
      if (holderId !== undefined && holderId !== null && Number.isFinite(Number(holderId))) {
        row = rowsBySourceId.get(Number(holderId));
      }
    }

    let title: string;
    if (row) {
      colouredUnits += 1;
      if (viaRegion && share !== undefined) {
        title = `${district.name} — ${row.party} ${formatPercent(share)}`;
      } else {
        title = `${district.name} — ${row.party}${row.leader ? ` · ${row.leader}` : ''}`;
      }
    } else {
      title = regionFallback
        ? `${district.name} — No regional result recorded`
        : `${district.name} — No holder recorded`;
    }

    units.push({
      id: district.id,
      unitKey: district.id,
      path: typeof district.path === 'string' ? district.path : '',
      name: district.name,
      title,
      colour: row?.colour ?? null,
      partyKey: row?.key ?? null,
    });
  }

  const approximate = config.mapKind !== 'official';
  const uniqueUnits = new Set(units.map(unit => unit.unitKey)).size;
  const hasResults = colouredUnits > 0;
  const legend = buildMapLegend(units, rowsByKey, unitWords.one, unitWords.many);
  const noun = uniqueUnits === 1 ? unitWords.one : unitWords.many;
  const modeNote = regionFallback
    ? 'Shaded by regional vote leader'
    : 'Shaded by party holding the seat';
  const caption = [
    `${uniqueUnits} ${noun}`,
    hasResults ? modeNote : 'No results recorded',
    approximate ? 'Approximate boundaries' : '',
  ].filter(Boolean).join(' · ');

  return {
    config,
    units,
    mapKind: config.mapKind,
    unitCount: uniqueUnits,
    hasResults,
    approximate,
    regionFallback,
    legend,
    unitOne: unitWords.one,
    unitMany: unitWords.many,
    caption,
    ariaLabel: `${displayCountryName(election.country)} election map of ${pluralize(uniqueUnits, unitWords.one, unitWords.many)} shaded by winning party.`,
  };
}

function buildPresidentialMap(
  election: ArchivedElection,
  config: CountryDistricts | undefined,
  context: PresidentialContext,
  rowsBySourceId: Map<number, ElectionGraphicRow>,
  rowsByName: Map<string, ElectionGraphicRow>,
  rowsByKey: Map<string, ElectionGraphicRow>,
): ElectionMapData | null {
  if (!config?.districts.length) return null;
  const breakdown = context.stateBreakdown ?? context.regionBreakdown;
  const stateBreakdown = context.stateBreakdown;
  const regionMap = new Map<string, Record<string, number>>();
  for (const region of election.regions ?? []) {
    if (!region || typeof region.name !== 'string' || !region.shares) continue;
    regionMap.set(normalizeName(region.name), region.shares);
  }
  const regionFallback = !breakdown && regionMap.size > 0;
  const units: ElectionMapUnit[] = [];
  let colouredUnits = 0;
  const unitWords = context.stateBreakdown
    ? { one: 'state', many: 'states' }
    : config.presidentialUnitLabels
      ? { one: config.presidentialUnitLabels.one, many: config.presidentialUnitLabels.many }
      : { one: 'region', many: 'regions' };

  for (const district of config.districts) {
    let unitKey: string | undefined;
    let name = district.name;
    let row: ElectionGraphicRow | undefined;
    let share: number | undefined;
    let ev: number | undefined;
    let viaRegion = false;

    if (breakdown) {
      unitKey = presidentialMapUnitKey(district, breakdown, config);
      if (unitKey) {
        name = presidentialMapUnitLabel(config, unitKey) || district.name;
        const leaderId = breakdown.leaders[unitKey];
        if (leaderId !== undefined) {
          row = rowsBySourceId.get(leaderId);
          share = breakdown.shares?.[unitKey]?.[String(leaderId)];
        }
        if (stateBreakdown?.electoralVotes) ev = stateBreakdown.electoralVotes[unitKey];
      }
    } else if (regionFallback) {
      const candidates = [district.region, district.nation, district.name].filter((value): value is string => !!value);
      let shares: Record<string, number> | undefined;
      let matchedName = '';
      for (const candidate of candidates) {
        shares = regionMap.get(normalizeName(candidate));
        if (shares) {
          matchedName = candidate;
          break;
        }
      }
      if (shares) {
        let bestName = '';
        let bestShare = -Infinity;
        for (const [partyName, value] of Object.entries(shares)) {
          if (Number.isFinite(value) && value > bestShare) {
            bestShare = value;
            bestName = partyName;
          }
        }
        row = rowsByName.get(normalizeName(bestName));
        if (row) {
          share = bestShare;
          unitKey = matchedName;
          name = matchedName;
          viaRegion = true;
        }
      }
    }

    const resolvedUnitKey = unitKey ?? district.id;
    if (row) colouredUnits += 1;

    let title: string;
    if (row) {
      const shareText = share !== undefined ? ` (${formatPercent(share)})` : '';
      const evText = ev !== undefined
        ? ` · ${ev} ${ev === 1 && context.evUnit === 'state-delegations' ? 'state delegation' : context.evUnit === 'state-delegations' ? 'state delegations' : 'electoral votes'}`
        : '';
      title = `${name}: ${row.leader} — ${row.party}${shareText}${evText}`;
    } else {
      title = viaRegion ? `${name}: No regional result recorded` : `${name}: No result recorded`;
    }

    units.push({
      id: district.id,
      unitKey: resolvedUnitKey,
      path: typeof district.path === 'string' ? district.path : '',
      name,
      title,
      colour: row?.colour ?? null,
      partyKey: row?.key ?? null,
    });
  }

  const approximate = config.mapKind !== 'official';
  const uniqueUnits = new Set(units.map(unit => unit.unitKey)).size;
  const hasResults = colouredUnits > 0;
  const legend = buildMapLegend(units, rowsByKey, unitWords.one, unitWords.many);
  const noun = uniqueUnits === 1 ? unitWords.one : unitWords.many;
  const captionParts: string[] = [];
  if (context.showEv && context.totalUnits) {
    if (context.evUnit === 'state-delegations') {
      captionParts.push(`${context.totalUnits} state delegations`);
      if (context.majorityUnits) captionParts.push(`${context.majorityUnits} to win`);
    } else {
      captionParts.push(`${context.totalUnits} electoral votes`);
      if (context.majorityUnits) captionParts.push(`${context.majorityUnits} to win`);
    }
  }
  captionParts.push(`${uniqueUnits} ${noun}`);
  captionParts.push(hasResults ? (regionFallback ? 'Shaded by regional vote leader' : 'Shaded by winner') : 'No results recorded');
  if (approximate) captionParts.push('Approximate boundaries');

  return {
    config,
    units,
    mapKind: config.mapKind,
    unitCount: uniqueUnits,
    hasResults,
    approximate,
    regionFallback,
    legend,
    unitOne: unitWords.one,
    unitMany: unitWords.many,
    caption: captionParts.join(' · '),
    ariaLabel: `${displayCountryName(election.country)} presidential results map of ${pluralize(uniqueUnits, unitWords.one, unitWords.many)} shaded by winning candidate.`,
  };
}

function buildMapLegend(
  units: ElectionMapUnit[],
  rowsByKey: Map<string, ElectionGraphicRow>,
  unitOne: string,
  unitMany: string,
): ElectionMapLegendItem[] {
  const counts = new Map<string, Set<string>>();
  const neutralUnits = new Set<string>();
  for (const unit of units) {
    if (!unit.partyKey) {
      neutralUnits.add(unit.unitKey);
      continue;
    }
    let set = counts.get(unit.partyKey);
    if (!set) {
      set = new Set<string>();
      counts.set(unit.partyKey, set);
    }
    set.add(unit.unitKey);
  }
  const items: ElectionMapLegendItem[] = [];
  for (const [key, unitKeys] of counts) {
    const row = rowsByKey.get(key);
    items.push({
      key,
      label: row?.party ?? key,
      colour: row?.colour ?? DEFAULT_PARTY_COLOUR,
      count: unitKeys.size,
      countText: pluralize(unitKeys.size, unitOne, unitMany),
    });
  }
  items.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  if (neutralUnits.size > 0) {
    items.push({
      key: NEUTRAL_MAP_KEY,
      label: 'No result',
      colour: null,
      count: neutralUnits.size,
      countText: pluralize(neutralUnits.size, unitOne, unitMany),
      neutral: true,
    });
  }
  return items;
}

function ideologyScore(ideology: number[]): number {
  const economic = ideology[3] ?? 0;
  const social = ideology[0] ?? 0;
  return 0.7 * economic + 0.3 * social;
}

function buildChamber(
  rows: ElectionGraphicRow[],
  seatMode: boolean,
  totalSeats: number,
): ElectionChamberData | null {
  if (seatMode ? totalSeats <= 0 : rows.length === 0) return null;
  const partyRows = rows.filter(row => (row.chamberSeats ?? 0) > 0);
  const total = seatMode
    ? partyRows.reduce((sum, row) => sum + (row.chamberSeats ?? 0), 0)
    : partyRows.reduce((sum, row) => sum + (row.chamberSeats ?? 0), 0) || 100;
  if (!partyRows.length || total <= 0) return null;
  const hasIdeology = partyRows.every(row => Array.isArray(row.ideology) && row.ideology.length >= 4);
  const ordered = [...partyRows];
  if (hasIdeology) {
    ordered.sort((a, b) =>
      ideologyScore(a.ideology ?? []) - ideologyScore(b.ideology ?? [])
      || (b.chamberSeats ?? 0) - (a.chamberSeats ?? 0)
      || a.key.localeCompare(b.key));
  }
  const parties: ElectionChamberParty[] = ordered.map(row => ({
    key: row.key,
    label: row.party,
    colour: row.colour,
    seats: row.chamberSeats ?? 0,
  }));
  const majority = Math.floor(total / 2) + 1;
  const mode = seatMode ? 'seats' : 'votes';
  const centerValue = String(total);
  const centerLabel = mode === 'seats' ? 'seats' : 'dots';
  const centerNote = mode === 'seats' ? `${majority} for a majority` : '1 dot ≈ 1% of the vote';
  const caption = mode === 'seats'
    ? `${total} seats · ${majority} for a majority`
    : `${total} dots · 1 dot ≈ 1% of the vote`;
  const ariaLabel = mode === 'seats'
    ? `Parliament diagram: ${parties.map(party => `${party.label} ${party.seats}`).join(', ')}`
    : `Vote-share diagram: ${parties.map(party => `${party.label} ${party.seats} dots`).join(', ')}`;
  return {
    mode,
    total,
    majority,
    parties,
    centerValue,
    centerLabel,
    centerNote,
    caption,
    ariaLabel,
  };
}

function formatRowSecondary(
  row: ElectionGraphicRow,
  context: PresidentialContext | null,
  scale: number,
  seatMode: boolean,
): string {
  const pctText = formatPercent(row.percentage);
  const votesText = row.votes > 0 ? compactNumber(row.votes * scale) : '0';
  if (context) {
    if (context.showEv) {
      const unitText = row.unitsWon !== undefined
        ? ` · ${pluralize(row.unitsWon, context.unitOne, context.unitMany)}`
        : '';
      if (context.evUnit === 'state-delegations') return `${pctText}${unitText}`;
      return `${pctText}${unitText} · ${votesText} votes`;
    }
    const unitText = row.unitsWon !== undefined
      ? `${pluralize(row.unitsWon, context.unitOne, context.unitMany)} · `
      : '';
    return `${unitText}${votesText} votes`;
  }
  if (seatMode) return `${pctText} · ${votesText} votes`;
  return `${votesText} votes`;
}

function primaryTextForRow(
  row: ElectionGraphicRow,
  context: PresidentialContext | null,
  seatMode: boolean,
): string {
  if (context) {
    if (context.showEv) {
      const value = row.electoralVotes ?? 0;
      if (context.evUnit === 'state-delegations') {
        return `${value} ${value === 1 ? 'delegation' : 'delegations'}`;
      }
      return `${value} EV`;
    }
    return formatPercent(row.percentage);
  }
  if (seatMode) {
    const seats = row.seats ?? 0;
    return `${seats} ${seats === 1 ? 'seat' : 'seats'}`;
  }
  return formatPercent(row.percentage);
}

export function buildElectionGraphicModel(election: ArchivedElection): ElectionGraphicModel {
  const kind: ElectionGraphicKind = election.presidential
    ? 'presidential'
    : isDistrictMode(election.mode)
      ? 'district'
      : 'national';
  const countryName = displayCountryName(election.country);
  const baseConfig = getCountryDistricts(election.country);
  const modeConfig = getCountryDistrictsForMode(election.country, election.mode as ElectionMode);

  const presidentialContext = kind === 'presidential' ? buildPresidentialContext(election, baseConfig) : null;
  const rawRows = kind === 'presidential'
    ? buildPresidentialRawRows(election, presidentialContext as PresidentialContext)
    : buildParliamentaryRawRows(election);

  const scale = positiveNumber(election.scale) ?? 1;
  const totalVotesRaw = rawRows.reduce((sum, row) => sum + row.votes, 0);

  let seatMode = false;
  let seatTotal = 0;
  if (kind !== 'presidential') {
    const explicitSeats = rawRows.some(row => row.seats !== undefined);
    const electionSeats = positiveNumber(election.totalSeats);
    if (explicitSeats || electionSeats) {
      seatMode = true;
      if (!explicitSeats && electionSeats) {
        const counts = allocateDotSeats(
          Object.fromEntries(rawRows.map(row => [row.key, row.percentage])),
          Math.round(electionSeats),
        );
        for (const row of rawRows) row.seats = counts[row.key] ?? 0;
      }
      const seatSum = rawRows.reduce((sum, row) => sum + (row.seats ?? 0), 0);
      seatTotal = electionSeats && electionSeats >= seatSum ? Math.round(electionSeats) : seatSum;
      if (seatTotal <= 0) {
        seatMode = false;
      }
    }
  }

  // Hemicycle dot allocation for national vote-share diagrams.
  let voteChamberSeats: Map<string, number> | null = null;
  if (kind === 'national' && !seatMode) {
    const counts = allocateDotSeats(
      Object.fromEntries(rawRows.map(row => [row.key, row.percentage])),
      100,
    );
    voteChamberSeats = new Map(Object.entries(counts));
  }

  const rowsBySourceId = new Map<number, ElectionGraphicRow>();
  const rowsByName = new Map<string, ElectionGraphicRow>();
  const rowsByKey = new Map<string, ElectionGraphicRow>();
  const finalRows: ElectionGraphicRow[] = rawRows.map(raw => {
    const row: ElectionGraphicRow = {
      key: raw.key,
      ...(raw.sourceId !== undefined ? { sourceId: raw.sourceId } : {}),
      party: raw.party,
      leader: raw.leader,
      colour: raw.colour,
      percentage: raw.percentage,
      votes: raw.votes,
      ...(raw.seats !== undefined ? { seats: raw.seats } : {}),
      ...(raw.electoralVotes !== undefined ? { electoralVotes: raw.electoralVotes } : {}),
      ...(raw.unitsWon !== undefined ? { unitsWon: raw.unitsWon } : {}),
      isPlayer: raw.isPlayer,
      isWinner: raw.isWinner,
      ...(raw.ideology ? { ideology: raw.ideology } : {}),
      primaryText: '',
      secondaryText: '',
      bar: 0,
    };
    if (!presidentialContext && seatMode) row.chamberSeats = raw.seats ?? 0;
    if (voteChamberSeats) row.chamberSeats = voteChamberSeats.get(row.key) ?? 0;
    return row;
  });

  if (presidentialContext) {
    if (!finalRows.some(row => row.isWinner)) {
      const winner = topPresidentialRow(finalRows, presidentialContext);
      if (winner) winner.isWinner = true;
    }
    finalRows.sort((a, b) => {
      if (presidentialContext.showEv) {
        const diff = (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0);
        if (diff) return diff;
      }
      return b.percentage - a.percentage || b.votes - a.votes || a.party.localeCompare(b.party);
    });
  } else if (seatMode) {
    finalRows.sort((a, b) =>
      (b.seats ?? 0) - (a.seats ?? 0)
      || b.percentage - a.percentage
      || b.votes - a.votes
      || a.party.localeCompare(b.party));
    if (finalRows.length) finalRows[0].isWinner = true;
  } else {
    finalRows.sort((a, b) =>
      b.percentage - a.percentage
      || b.votes - a.votes
      || a.party.localeCompare(b.party));
    if (finalRows.length) finalRows[0].isWinner = true;
  }

  if (presidentialContext?.showEv) {
    const state = presidentialContext.stateBreakdown;
    const declaredTotal = positiveNumber(state?.totalUnits);
    const declaredMajority = positiveNumber(state?.majorityUnits);
    const summedEv = finalRows.reduce((sum, row) => sum + (row.electoralVotes ?? 0), 0);
    const totalUnits = declaredTotal ?? (summedEv > 0 ? summedEv : undefined);
    if (totalUnits) presidentialContext.totalUnits = totalUnits;
    if (declaredMajority) presidentialContext.majorityUnits = declaredMajority;
    else if (totalUnits) presidentialContext.majorityUnits = Math.floor(totalUnits / 2) + 1;
  }

  for (const row of finalRows) {
    row.primaryText = primaryTextForRow(row, presidentialContext, seatMode);
    row.secondaryText = formatRowSecondary(row, presidentialContext, scale, seatMode);
    if (presidentialContext) {
      if (presidentialContext.showEv) {
        const totalUnits = presidentialContext.totalUnits ?? 0;
        row.bar = totalUnits > 0 ? clamp01((row.electoralVotes ?? 0) / totalUnits) : clamp01(row.percentage / 100);
      } else {
        row.bar = clamp01(row.percentage / 100);
      }
    } else if (seatMode) {
      row.bar = seatTotal > 0 ? clamp01((row.seats ?? 0) / seatTotal) : clamp01(row.percentage / 100);
    } else {
      row.bar = clamp01(row.percentage / 100);
    }
    if (row.sourceId !== undefined) rowsBySourceId.set(row.sourceId, row);
    rowsByName.set(normalizeName(row.party), row);
    rowsByKey.set(row.key, row);
  }

  const winner = finalRows.find(row => row.isWinner) ?? finalRows[0] ?? null;
  let winnerLabel = 'Leading party';
  if (kind === 'presidential') winnerLabel = 'Winner';
  else if (seatMode) {
    winnerLabel = winner && (winner.seats ?? 0) * 2 > seatTotal ? 'Majority' : 'Largest party';
  }

  const majoritySeats = seatMode && seatTotal > 0 ? Math.floor(seatTotal / 2) + 1 : undefined;
  const shareSum = finalRows.reduce((sum, row) => sum + row.bar, 0);
  const shareSegments = shareSum > 0
    ? finalRows.filter(row => row.bar > 0).map(row => ({
        key: row.key,
        colour: row.colour,
        fraction: row.bar / shareSum,
      }))
    : [];
  let shareMarker: number | null = null;
  if (presidentialContext?.showEv && presidentialContext.totalUnits && presidentialContext.majorityUnits) {
    shareMarker = clamp01(presidentialContext.majorityUnits / presidentialContext.totalUnits);
  } else if (!presidentialContext && seatMode && seatTotal > 0 && majoritySeats) {
    shareMarker = clamp01(majoritySeats / seatTotal);
  }

  const chamber = kind !== 'presidential'
    ? buildChamber(finalRows, seatMode, seatTotal)
    : null;
  const map = kind === 'presidential' && presidentialContext
    ? buildPresidentialMap(election, baseConfig, presidentialContext, rowsBySourceId, rowsByName, rowsByKey)
    : kind === 'district'
      ? buildDistrictMap(election, modeConfig ?? baseConfig, rowsBySourceId, rowsByName, rowsByKey)
      : null;

  const turnoutValue = Number.isFinite(election.turnout) ? election.turnout : 0;
  const electorate = resolveElectorate(election, totalVotesRaw);
  const turnoutText = formatPercent(turnoutValue);
  const electorateText = electorate > 0 ? compactNumber(electorate) : '—';
  const dateLabel = campaignDate(Math.max(1, Math.round(election.week || 1)));
  const modeLabel = kind === 'presidential'
    ? presidentialSystemLabel(presidentialContext?.system ?? 'two-round')
    : electionModeLabel(election.country, election.mode);
  const electionLabel = kind === 'presidential' ? 'Presidential election' : 'General election';

  const stats: ElectionGraphicStat[] = [
    { label: 'Turnout', value: turnoutText },
    { label: 'Electorate', value: electorateText },
  ];

  let resultsHint: string;
  if (presidentialContext) {
    if (presidentialContext.showEv) {
      const totalUnits = presidentialContext.totalUnits ?? 0;
      const majority = presidentialContext.majorityUnits ?? Math.floor(totalUnits / 2) + 1;
      const unitText = presidentialContext.evUnit === 'state-delegations'
        ? `${totalUnits} delegations`
        : `${totalUnits} EV`;
      stats.push({
        label: presidentialContext.evUnit === 'state-delegations' ? 'State delegations' : 'Electoral votes',
        value: unitText,
        note: `${majority} to win`,
      });
      resultsHint = `${unitText} · ${majority} to win`;
    } else {
      const unitCount = presidentialContext.regionBreakdown
        ? Object.keys(presidentialContext.regionBreakdown.leaders).length
        : 0;
      if (unitCount > 0) {
        stats.push({
          label: presidentialContext.unitMany.replace(/^\w/, char => char.toUpperCase()),
          value: String(unitCount),
        });
        resultsHint = pluralize(unitCount, presidentialContext.unitOne, presidentialContext.unitMany);
      } else {
        stats.push({ label: 'Candidates', value: String(finalRows.length) });
        resultsHint = pluralize(finalRows.length, 'candidate');
      }
    }
  } else if (seatMode) {
    stats.push({
      label: kind === 'national' ? 'Chamber' : 'Seats',
      value: `${seatTotal} seats`,
      note: majoritySeats ? `Majority ${majoritySeats}` : undefined,
    });
    resultsHint = `${seatTotal} seats${majoritySeats ? ` · ${majoritySeats} for a majority` : ''}`;
  } else {
    stats.push({ label: 'Vote share', value: '100 dots', note: '1 dot ≈ 1%' });
    resultsHint = '100 dots · 1 dot ≈ 1%';
  }

  return {
    election,
    kind,
    countryName,
    electionLabel,
    modeLabel,
    ...(presidentialContext?.roundLabel ? { roundLabel: presidentialContext.roundLabel } : {}),
    dateLabel,
    term: election.term,
    early: !!election.early,
    rows: finalRows,
    winner,
    winnerLabel,
    stats,
    resultsHint,
    map,
    chamber,
    shareSegments,
    shareMarker,
    turnoutText,
    electorateText,
    footerNote: 'Historical results archive · Not a projection',
  };
}

function topPresidentialRow(rows: ElectionGraphicRow[], context: PresidentialContext): ElectionGraphicRow | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    if (context.showEv) {
      const diff = (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0);
      if (diff) return diff;
    }
    return b.percentage - a.percentage || b.votes - a.votes || a.party.localeCompare(b.party);
  })[0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Hemicycle layout (shared by the inline SVG and the export canvas)          */
/* -------------------------------------------------------------------------- */

export interface HemicycleSeat {
  x: number;
  y: number;
  radius: number;
  colour: string;
  key: string;
}

export interface HemicycleLayout {
  seats: HemicycleSeat[];
  radius: number;
  centerX: number;
  centerY: number;
}

function hemicycleRows(n: number) {
  const INNER = n < 60 ? 0.5 : 0.44;
  let rows = 1;
  let radii: number[] = [];
  let step = 0.3;
  let capacity: number[] = [];
  for (;;) {
    step = rows > 1 ? (1 - INNER) / (rows - 1) : 0.3;
    radii = Array.from({ length: rows }, (_, index) => rows > 1 ? INNER + index * step : 1);
    capacity = radii.map(radius => Math.floor(Math.PI * radius / step) + 1);
    if (capacity.reduce((sum, value) => sum + value, 0) >= n || rows > 60) break;
    rows += 1;
  }
  const total = radii.reduce((sum, value) => sum + value, 0);
  const counts = radii.map(value => Math.floor(n * value / total));
  let left = n - counts.reduce((sum, value) => sum + value, 0);
  for (let index = rows - 1; left > 0; index = (index + rows - 1) % rows) {
    counts[index] += 1;
    left -= 1;
  }
  const gap = Math.min(
    rows > 1 ? (1 - INNER) / (rows - 1) : 0.3,
    ...radii.map((radius, index) => counts[index] > 1 ? Math.PI * radius / (counts[index] - 1) : 9),
  );
  return { radii, counts, dot: Math.min(0.42 * gap, 0.06) };
}

export function layoutHemicycle(
  parties: Array<{ key: string; colour: string; seats: number }>,
  width: number,
  height: number,
  padding = 8,
): HemicycleLayout {
  const totalSeats = parties.reduce((sum, party) => sum + Math.max(0, Math.round(party.seats)), 0);
  if (totalSeats <= 0 || width <= 0 || height <= 0) {
    return { seats: [], radius: 0, centerX: width / 2, centerY: height - padding };
  }
  const { radii, counts, dot } = hemicycleRows(totalSeats);
  const points: Array<[number, number]> = [];
  for (let rowIndex = 0; rowIndex < radii.length; rowIndex += 1) {
    for (let seatIndex = 0; seatIndex < counts[rowIndex]; seatIndex += 1) {
      const angle = counts[rowIndex] > 1 ? seatIndex / (counts[rowIndex] - 1) : 0.5;
      points.push([angle, radii[rowIndex]]);
    }
  }
  points.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const availableWidth = Math.max(1, width - padding * 2);
  const availableHeight = Math.max(1, height - padding * 2);
  const scale = Math.min(
    availableWidth / (2 * (1 + dot)),
    availableHeight / (1 + 2 * dot),
  );
  const centerX = width / 2;
  const centerY = height - padding - dot * scale;
  const seatRadius = dot * scale;
  const seats: HemicycleSeat[] = [];
  let cursor = 0;
  for (const party of parties) {
    const count = Math.max(0, Math.round(party.seats));
    for (let index = 0; index < count && cursor < points.length; index += 1) {
      const [angleFraction, radiusFraction] = points[cursor];
      cursor += 1;
      const theta = Math.PI * (1 - angleFraction);
      seats.push({
        x: centerX + Math.cos(theta) * radiusFraction * scale,
        y: centerY - Math.sin(theta) * radiusFraction * scale,
        radius: seatRadius,
        colour: party.colour,
        key: `${party.key}:${index}`,
      });
    }
  }
  return { seats, radius: scale, centerX, centerY };
}

/* -------------------------------------------------------------------------- */
/* Export PNG renderer (local Canvas 2D artwork)                              */
/* -------------------------------------------------------------------------- */

const SANS = "'Outfit', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

interface Palette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  ink: string;
  inkSecondary: string;
  muted: string;
  border: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  mapNeutral: string;
  mapStroke: string;
  shadow: string;
  track: string;
}

const PALETTES: Record<GraphicTheme, Palette> = {
  light: {
    bg: '#f3f1eb',
    surface: '#fbfaf6',
    surfaceMuted: '#efede7',
    ink: '#1c2025',
    inkSecondary: '#3e4852',
    muted: '#5b6672',
    border: 'rgba(28,32,37,0.16)',
    accent: '#a61b29',
    accentText: '#a61b29',
    accentSoft: 'rgba(166,27,41,0.10)',
    mapNeutral: '#d3cec2',
    mapStroke: 'rgba(251,250,246,0.92)',
    shadow: 'rgba(28,32,37,0.12)',
    track: '#e5e1d7',
  },
  dark: {
    bg: '#0f172a',
    surface: '#1e293b',
    surfaceMuted: '#162032',
    ink: '#f8fafc',
    inkSecondary: '#e2e8f0',
    muted: '#94a3b8',
    border: 'rgba(148,163,184,0.28)',
    accent: '#b91c1c',
    accentText: '#fca5a5',
    accentSoft: 'rgba(185,28,28,0.22)',
    mapNeutral: '#334155',
    mapStroke: 'rgba(15,23,42,0.88)',
    shadow: 'rgba(0,0,0,0.38)',
    track: '#334155',
  },
};

export function graphicDimensions(size: GraphicSize): { width: number; height: number } {
  return size === 'square' ? { width: 1200, height: 1200 } : { width: 1600, height: 900 };
}

export function graphicFileName(election: ArchivedElection, options: GraphicRenderOptions): string {
  const slug = election.country.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'election';
  return `election-${slug}-term-${election.term}-${options.layout}-${options.size}-${options.theme}.png`;
}

export function graphicShareText(model: ElectionGraphicModel): string {
  const round = model.roundLabel ? ` · ${model.roundLabel}` : '';
  return `${model.countryName} — ${model.electionLabel}${round} (Term ${model.term})`;
}

const pathCache = new WeakMap<ElectionMapUnit, Path2D>();

function pathForUnit(unit: ElectionMapUnit): Path2D {
  let path = pathCache.get(unit);
  if (!path) {
    path = new Path2D(unit.path);
    pathCache.set(unit, path);
  }
  return path;
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number, family: string, style = ''): void {
  ctx.font = `${style ? `${style} ` : ''}${weight} ${size}px ${family}`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join('').trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  if (low <= 0) return '…';
  return `${chars.slice(0, low).join('').trimEnd()}…`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = ctx.measureText(word).width > maxWidth ? fitText(ctx, word, maxWidth) : word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const rest = lines.slice(maxLines - 1).join(' ');
  kept[maxLines - 1] = fitText(ctx, rest, maxWidth);
  return kept;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
  stroke?: string,
): void {
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'right' | 'center' = 'left',
): void {
  const chars = Array.from(text);
  const widths = chars.map(char => ctx.measureText(char).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + tracking * Math.max(0, chars.length - 1);
  let cursor = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  const previousAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((char, index) => {
    ctx.fillText(char, cursor, y);
    cursor += widths[index] + tracking;
  });
  ctx.textAlign = previousAlign;
}

function drawBrand(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, palette: Palette): void {
  fillRoundedRect(ctx, x, y, size, size, size * 0.28, palette.accent);
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2.2, size * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + size * 0.25, y + size * 0.52);
  ctx.lineTo(x + size * 0.44, y + size * 0.71);
  ctx.lineTo(x + size * 0.77, y + size * 0.3);
  ctx.stroke();
  ctx.restore();
}

interface HeaderMetrics {
  pad: number;
  contentTop: number;
  titleMaxWidth: number;
  titleLines: string[];
  titleSize: number;
  titleBaselines: number[];
  metaBaseline: number;
  winnerCard: { x: number; y: number; width: number; height: number } | null;
}

function computeHeaderMetrics(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  width: number,
  height: number,
  palette: Palette,
): HeaderMetrics {
  const landscape = width > height;
  const pad = landscape ? 64 : 56;
  const winnerCardWidth = landscape ? 334 : 304;
  const winnerCardHeight = landscape ? 128 : 132;
  const winnerCardX = width - pad - winnerCardWidth;
  const winnerCardY = landscape ? 74 : 78;
  const winnerCard = model.winner
    ? { x: winnerCardX, y: winnerCardY, width: winnerCardWidth, height: winnerCardHeight }
    : null;
  const titleMaxWidth = winnerCard ? winnerCardX - 24 - pad : width - pad * 2;
  const baseTitleSize = landscape ? 66 : 56;
  const minTitleSize = landscape ? 42 : 38;
  let titleSize = baseTitleSize;
  setFont(ctx, 700, titleSize, SERIF);
  while (titleSize > minTitleSize && ctx.measureText(model.countryName).width > titleMaxWidth) {
    titleSize -= 2;
    setFont(ctx, 700, titleSize, SERIF);
  }
  let titleLines = ctx.measureText(model.countryName).width <= titleMaxWidth
    ? [model.countryName]
    : wrapText(ctx, model.countryName, titleMaxWidth, 2);
  if (titleLines.length > 2) titleLines = titleLines.slice(0, 2);
  const firstBaseline = landscape ? 138 : 146;
  const lineHeight = Math.round(titleSize * 0.98);
  const titleBaselines = titleLines.map((_, index) => firstBaseline + index * lineHeight);
  const lastBaseline = titleBaselines.at(-1) ?? firstBaseline;
  const metaBaseline = lastBaseline + (landscape ? 40 : 36);
  const baseContentTop = landscape ? 204 : 212;
  const cardBottom = winnerCard ? winnerCard.y + winnerCard.height : 0;
  const contentTop = Math.max(baseContentTop, metaBaseline + 28, cardBottom + 16);
  return {
    pad,
    contentTop,
    titleMaxWidth,
    titleLines,
    titleSize,
    titleBaselines,
    metaBaseline,
    winnerCard,
  };
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  width: number,
  height: number,
  palette: Palette,
  metrics: HeaderMetrics,
): void {
  const landscape = width > height;
  const { pad, titleMaxWidth, titleLines, titleSize, titleBaselines, metaBaseline, winnerCard } = metrics;
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, width, 8);

  const brandSize = landscape ? 32 : 34;
  const brandY = landscape ? 36 : 40;
  drawBrand(ctx, pad, brandY, brandSize, palette);
  setFont(ctx, 700, landscape ? 17 : 17, SANS);
  ctx.fillStyle = palette.ink;
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, 'THE POLITICAL PLAYGROUND', pad + brandSize + 12, brandY + brandSize / 2 + 1, 2.2);
  setFont(ctx, 600, landscape ? 12.5 : 12, SANS);
  ctx.fillStyle = palette.muted;
  drawTrackedText(ctx, `ELECTION ARCHIVE · TERM ${model.term}`, width - pad, brandY + brandSize / 2 + 1, 1.8, 'right');

  setFont(ctx, 700, titleSize, SERIF);
  ctx.fillStyle = palette.ink;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  titleLines.forEach((line, index) => {
    ctx.fillText(line, pad, titleBaselines[index]);
  });

  // Meta line with optional early-election pill.
  let metaStart = pad;
  if (model.early) {
    setFont(ctx, 700, 11.5, SANS);
    const badge = 'EARLY ELECTION';
    const chars = Array.from(badge);
    const textWidth = chars.reduce((sum, char) => sum + ctx.measureText(char).width, 0) + 1.4 * (chars.length - 1);
    const badgeWidth = textWidth + 22;
    const badgeHeight = 25;
    fillRoundedRect(ctx, pad, metaBaseline - 18, badgeWidth, badgeHeight, 12.5, palette.accentSoft);
    ctx.fillStyle = palette.accentText;
    ctx.textBaseline = 'middle';
    drawTrackedText(ctx, badge, pad + 11, metaBaseline - 5, 1.4);
    ctx.textBaseline = 'alphabetic';
    metaStart += badgeWidth + 12;
  }
  const metaText = [model.electionLabel, model.modeLabel, model.roundLabel, model.dateLabel]
    .filter(Boolean)
    .join(' · ');
  setFont(ctx, 500, landscape ? 20 : 18.5, SANS);
  ctx.fillStyle = palette.inkSecondary;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, metaText, titleMaxWidth - (metaStart - pad)), metaStart, metaBaseline);

  if (winnerCard && model.winner) {
    const row = model.winner;
    const { x, y, width: cardWidth, height: cardHeight } = winnerCard;
    fillRoundedRect(ctx, x, y, cardWidth, cardHeight, 18, palette.surface, palette.border);
    ctx.save();
    roundedRectPath(ctx, x, y, cardWidth, cardHeight, 18);
    ctx.clip();
    ctx.fillStyle = row.colour;
    ctx.fillRect(x, y, 9, cardHeight);
    ctx.restore();

    const contentX = x + 27;
    const contentWidth = cardWidth - 27 - 18;
    setFont(ctx, 700, 12, SANS);
    ctx.fillStyle = palette.accentText;
    ctx.textBaseline = 'middle';
    drawTrackedText(ctx, model.winnerLabel.toUpperCase(), contentX, y + 27, 1.4);

    const mainText = model.kind === 'presidential' ? row.leader : row.party;
    const subText = model.kind === 'presidential'
      ? `${row.party} · ${row.primaryText}`
      : `${row.leader ? `${row.leader} · ` : ''}${row.primaryText}`;
    const mainFontSize = landscape ? 23 : 22;
    setFont(ctx, 700, mainFontSize, SERIF);
    const mainLines = wrapText(ctx, mainText, contentWidth, 2);
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const mainLineHeight = landscape ? 26 : 25;
    const mainStart = mainLines.length > 1 ? y + 57 : y + 66;
    mainLines.forEach((line, index) => {
      ctx.fillText(line, contentX, mainStart + index * mainLineHeight);
    });
    const subBaseline = mainStart + Math.max(0, mainLines.length - 1) * mainLineHeight + 26;
    setFont(ctx, 500, 15.5, SANS);
    ctx.fillStyle = palette.muted;
    ctx.fillText(fitText(ctx, subText, contentWidth), contentX, subBaseline);
  }
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  palette: Palette,
): void {
  ctx.save();
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  roundedRectPath(ctx, x, y, width, height, 22);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.restore();
  roundedRectPath(ctx, x, y, width, height, 22);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawMap(
  ctx: CanvasRenderingContext2D,
  map: ElectionMapData,
  box: { x: number; y: number; width: number; height: number },
  palette: Palette,
): void {
  const scale = Math.min(box.width / 1000, box.height / 700);
  if (!Number.isFinite(scale) || scale <= 0) return;
  const mapWidth = 1000 * scale;
  const mapHeight = 700 * scale;
  const offsetX = box.x + (box.width - mapWidth) / 2;
  const offsetY = box.y + (box.height - mapHeight) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const strokeWidth = Math.max(0.3, 0.65 / scale);
  ctx.lineJoin = 'round';
  for (const unit of map.units) {
    const path = pathForUnit(unit);
    ctx.fillStyle = unit.colour ?? palette.mapNeutral;
    ctx.fill(path);
    ctx.strokeStyle = palette.mapStroke;
    ctx.lineWidth = strokeWidth;
    ctx.stroke(path);
  }
  ctx.restore();
}

function drawChamberVisual(
  ctx: CanvasRenderingContext2D,
  chamber: ElectionChamberData,
  box: { x: number; y: number; width: number; height: number },
  palette: Palette,
  compact = false,
): void {
  const layout = layoutHemicycle(chamber.parties, box.width, box.height, compact ? 4 : 10);
  for (const seat of layout.seats) {
    ctx.beginPath();
    ctx.arc(box.x + seat.x, box.y + seat.y, seat.radius, 0, Math.PI * 2);
    ctx.fillStyle = seat.colour;
    ctx.fill();
  }
  if (compact) return;
  const radius = layout.radius;
  const centerX = box.x + layout.centerX;
  const centerY = box.y + layout.centerY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 800, Math.max(28, radius * 0.26), SANS);
  ctx.fillStyle = palette.ink;
  ctx.fillText(chamber.centerValue, centerX, centerY - radius * 0.22);
  setFont(ctx, 600, Math.max(13, radius * 0.095), SANS);
  ctx.fillStyle = palette.inkSecondary;
  ctx.fillText(chamber.centerLabel, centerX, centerY - radius * 0.08);
  setFont(ctx, 500, Math.max(11, radius * 0.075), SANS);
  ctx.fillStyle = palette.muted;
  ctx.fillText(chamber.centerNote, centerX, centerY + radius * 0.035);
  ctx.textAlign = 'left';
}

function drawVisualCard(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  box: { x: number; y: number; width: number; height: number },
  palette: Palette,
  compact = false,
): void {
  drawCard(ctx, box.x, box.y, box.width, box.height, palette);
  const padding = compact ? 16 : 20;
  const captionHeight = compact ? 24 : 30;
  const inner = {
    x: box.x + padding,
    y: box.y + padding,
    width: box.width - padding * 2,
    height: box.height - padding * 2 - captionHeight,
  };
  const caption = model.map?.caption ?? model.chamber?.caption ?? '';
  if (model.map && model.map.units.length) {
    drawMap(ctx, model.map, inner, palette);
  } else if (model.chamber) {
    drawChamberVisual(ctx, model.chamber, inner, palette, compact);
  } else {
    setFont(ctx, 500, compact ? 15 : 20, SANS);
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.fillText('No map data available for this election', box.x + box.width / 2, box.y + box.height / 2);
    ctx.textAlign = 'left';
  }
  if (caption) {
    setFont(ctx, 500, compact ? 13.5 : 15, SANS);
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, caption, box.width - padding * 2), box.x + padding, box.y + box.height - (compact ? 12 : 15));
  }
}

function drawShareBar(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  x: number,
  y: number,
  width: number,
  height: number,
  palette: Palette,
): void {
  fillRoundedRect(ctx, x, y, width, height, height / 2, palette.track);
  ctx.save();
  roundedRectPath(ctx, x, y, width, height, height / 2);
  ctx.clip();
  const total = model.shareSegments.reduce((sum, segment) => sum + segment.fraction, 0);
  if (total > 0) {
    let cursor = x;
    for (const segment of model.shareSegments) {
      const segmentWidth = width * (segment.fraction / total);
      if (segmentWidth <= 0) continue;
      ctx.fillStyle = segment.colour;
      ctx.fillRect(cursor, y, segmentWidth + 0.6, height);
      cursor += segmentWidth;
    }
  }
  ctx.restore();
  if (model.shareMarker !== null) {
    const markerX = x + width * clamp01(model.shareMarker);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(markerX, y - 4);
    ctx.lineTo(markerX, y + height + 4);
    ctx.stroke();
  }
}

function rowDetail(row: ElectionGraphicRow): string {
  return row.leader ? `${row.leader} · ${row.secondaryText}` : row.secondaryText;
}

function drawPartyRow(
  ctx: CanvasRenderingContext2D,
  row: ElectionGraphicRow,
  x: number,
  y: number,
  width: number,
  height: number,
  palette: Palette,
  options: { showBar?: boolean; separator?: boolean; nameSize?: number; detailSize?: number; swatch?: 'bar' | 'dot' } = {},
): void {
  const nameSize = options.nameSize ?? 19;
  const detailSize = options.detailSize ?? 14.5;
  const showBar = options.showBar ?? false;
  const contentX = x + (options.swatch === 'dot' ? 20 : 17);
  const textWidth = width - (contentX - x);

  if (options.swatch === 'dot') {
    ctx.beginPath();
    ctx.arc(x + 7, y + height / 2, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = row.colour;
    ctx.fill();
  } else {
    fillRoundedRect(ctx, x, y + Math.min(6, height * 0.12), 5, height - Math.min(12, height * 0.24), 2.5, row.colour);
  }

  setFont(ctx, 700, nameSize - 1, SANS);
  const primaryWidth = Math.min(textWidth * 0.46, ctx.measureText(row.primaryText).width + 6);
  setFont(ctx, 700, nameSize, SANS);
  const nameMax = textWidth - primaryWidth - 12;
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const firstBaseline = showBar ? y + height * 0.34 : y + height * 0.43;
  ctx.fillText(fitText(ctx, row.party, nameMax), contentX, firstBaseline);
  setFont(ctx, 700, nameSize - 1, SANS);
  ctx.textAlign = 'right';
  ctx.fillText(fitText(ctx, row.primaryText, primaryWidth), x + width, firstBaseline);
  ctx.textAlign = 'left';

  const detail = rowDetail(row);
  setFont(ctx, 500, detailSize, SANS);
  ctx.fillStyle = palette.muted;
  const secondBaseline = showBar ? y + height * 0.62 : y + height * 0.78;
  ctx.fillText(fitText(ctx, detail, textWidth), contentX, secondBaseline);

  if (showBar) {
    const barY = y + height - 10;
    const barHeight = 4;
    fillRoundedRect(ctx, contentX, barY, textWidth, barHeight, 2, palette.track);
    const fillWidth = textWidth * clamp01(row.bar);
    if (fillWidth > 0.5) {
      ctx.save();
      roundedRectPath(ctx, contentX, barY, Math.max(fillWidth, 3), barHeight, 2);
      ctx.fillStyle = row.colour;
      ctx.fill();
      ctx.restore();
    }
  }
  if (options.separator) {
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentX, y + height);
    ctx.lineTo(x + width, y + height);
    ctx.stroke();
  }
}

function drawResultsCard(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  box: { x: number; y: number; width: number; height: number },
  palette: Palette,
  variant: 'side' | 'main' | 'grid',
): void {
  drawCard(ctx, box.x, box.y, box.width, box.height, palette);
  const padding = variant === 'side' ? 22 : variant === 'main' ? 26 : 22;
  const innerX = box.x + padding;
  const innerWidth = box.width - padding * 2;
  let cursorY = box.y + padding + 18;

  const title = variant === 'main' ? 'Full results' : model.kind === 'national' ? 'National results' : 'Results';
  setFont(ctx, 700, variant === 'main' ? 30 : 26, SERIF);
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(title, innerX, cursorY);

  setFont(ctx, 500, 14.5, SANS);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'right';
  ctx.fillText(fitText(ctx, model.resultsHint, innerWidth * 0.48), innerX + innerWidth, cursorY);
  ctx.textAlign = 'left';

  cursorY += 24;
  setFont(ctx, 500, 14.5, SANS);
  ctx.fillStyle = palette.muted;
  const statLine = `Turnout ${model.turnoutText} · Electorate ${model.electorateText}`;
  ctx.fillText(fitText(ctx, statLine, innerWidth), innerX, cursorY);

  cursorY += variant === 'side' ? 18 : 20;
  const barHeight = variant === 'main' ? 14 : 11;
  drawShareBar(ctx, model, innerX, cursorY, innerWidth, barHeight, palette);
  cursorY += barHeight + (variant === 'side' ? 16 : 20);

  const rowsTop = cursorY;
  const rowsBottom = box.y + box.height - padding;
  const availableHeight = Math.max(40, rowsBottom - rowsTop);

  if (variant === 'grid') {
    const count = model.rows.length;
    const columns = count <= 4 ? 1 : count <= 8 ? 2 : 3;
    const gapX = 24;
    const colWidth = (innerWidth - gapX * (columns - 1)) / columns;
    const maxRows = Math.max(1, Math.floor(availableHeight / 42));
    const linesNeeded = Math.ceil(count / columns);
    const showMore = linesNeeded > maxRows;
    const visibleCount = showMore ? Math.max(0, maxRows * columns - 1) : count;
    const visible = model.rows.slice(0, visibleCount);
    const usedLines = showMore
      ? Math.ceil((visibleCount + 1) / columns)
      : Math.ceil(visibleCount / columns);
    const rowHeight = Math.min(60, availableHeight / Math.max(1, usedLines));
    visible.forEach((row, index) => {
      const col = index % columns;
      const line = Math.floor(index / columns);
      const x = innerX + col * (colWidth + gapX);
      const y = rowsTop + line * rowHeight;
      drawPartyRow(ctx, row, x, y, colWidth, rowHeight, palette, {
        nameSize: 17.5,
        detailSize: 13.5,
        swatch: 'dot',
      });
    });
    if (showMore) {
      const remaining = count - visible.length;
      const index = visible.length;
      const col = index % columns;
      const line = Math.floor(index / columns);
      setFont(ctx, 500, 14, SANS);
      ctx.fillStyle = palette.muted;
      ctx.fillText(`+${remaining} more ${remaining === 1 ? 'party' : 'parties'}`, innerX + col * (colWidth + gapX), rowsTop + line * rowHeight + 22);
    }
    return;
  }

  const count = model.rows.length;
  const minRowHeight = variant === 'main' ? 50 : 44;
  const maxVisible = Math.max(1, Math.floor(availableHeight / minRowHeight));
  const showMore = count > maxVisible;
  const visible = showMore ? model.rows.slice(0, maxVisible - 1) : model.rows;
  const totalLines = visible.length + (showMore ? 1 : 0);
  const maxRowHeight = variant === 'main' ? 76 : 64;
  const rowHeight = Math.min(maxRowHeight, availableHeight / Math.max(1, totalLines));
  visible.forEach((row, index) => {
    const y = rowsTop + index * rowHeight;
    drawPartyRow(ctx, row, innerX, y, innerWidth, rowHeight, palette, {
      showBar: variant === 'main',
      separator: index < visible.length - 1,
      nameSize: variant === 'main' ? 21 : 18.5,
      detailSize: variant === 'main' ? 15 : 14,
      swatch: variant === 'main' ? 'bar' : 'dot',
    });
  });
  if (showMore) {
    const y = rowsTop + visible.length * rowHeight;
    const remaining = count - visible.length;
    setFont(ctx, 500, 14, SANS);
    ctx.fillStyle = palette.muted;
    ctx.fillText(`+${remaining} more ${remaining === 1 ? 'party' : 'parties'}`, innerX + 17, y + rowHeight * 0.6);
  }
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  width: number,
  height: number,
  palette: Palette,
  pad: number,
): void {
  const landscape = width > height;
  const ruleY = landscape ? 848 : 1132;
  const textY = landscape ? 874 : 1162;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, ruleY);
  ctx.lineTo(width - pad, ruleY);
  ctx.stroke();

  setFont(ctx, 500, landscape ? 14 : 13.5, SANS);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const left = model.map?.approximate
    ? `${model.footerNote} · Map boundaries are approximate`
    : model.footerNote;
  ctx.fillText(fitText(ctx, left, width * 0.55), pad, textY);

  setFont(ctx, 700, landscape ? 12 : 11.5, SANS);
  ctx.fillStyle = palette.inkSecondary;
  drawTrackedText(ctx, 'THE POLITICAL PLAYGROUND', width - pad, textY, 1.8, 'right');
  ctx.textAlign = 'left';
}

function drawElectionGraphic(
  ctx: CanvasRenderingContext2D,
  model: ElectionGraphicModel,
  options: GraphicRenderOptions,
): void {
  const { width, height } = graphicDimensions(options.size);
  const landscape = options.size === 'landscape';
  const palette = PALETTES[options.theme];
  ctx.save();
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Soft accent wash in the corner adds depth without external assets.
  const wash = ctx.createRadialGradient(width * 0.88, height * 0.06, 10, width * 0.88, height * 0.06, width * 0.46);
  wash.addColorStop(0, palette.accentSoft);
  wash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  const metrics = computeHeaderMetrics(ctx, model, width, height, palette);
  drawHeader(ctx, model, width, height, palette, metrics);

  const pad = metrics.pad;
  const gap = landscape ? 28 : 24;
  const contentTop = metrics.contentTop;
  const contentBottom = landscape ? 828 : 1114;
  const contentHeight = Math.max(280, contentBottom - contentTop);
  const fullWidth = width - pad * 2;
  const hasMap = !!model.map?.units.length;
  const hasChamber = !!model.chamber;
  const hasVisual = hasMap || hasChamber;

  let visualBox: { x: number; y: number; width: number; height: number } | null = null;
  let resultsBox: { x: number; y: number; width: number; height: number };
  let resultsVariant: 'side' | 'main' | 'grid' = 'side';

  if (!hasVisual) {
    resultsBox = { x: pad, y: contentTop, width: fullWidth, height: contentHeight };
    resultsVariant = 'main';
  } else if (options.layout === 'map') {
    if (landscape) {
      const visualWidth = Math.round((fullWidth - gap) * 0.64);
      visualBox = { x: pad, y: contentTop, width: visualWidth, height: contentHeight };
      resultsBox = { x: pad + visualWidth + gap, y: contentTop, width: fullWidth - visualWidth - gap, height: contentHeight };
      resultsVariant = 'side';
    } else {
      const resultsHeight = Math.min(330, Math.max(236, Math.round(contentHeight * 0.34)));
      const visualHeight = contentHeight - gap - resultsHeight;
      visualBox = { x: pad, y: contentTop, width: fullWidth, height: visualHeight };
      resultsBox = { x: pad, y: contentTop + visualHeight + gap, width: fullWidth, height: resultsHeight };
      resultsVariant = 'grid';
    }
  } else {
    if (landscape) {
      const resultsWidth = Math.round((fullWidth - gap) * 0.63);
      resultsBox = { x: pad, y: contentTop, width: resultsWidth, height: contentHeight };
      visualBox = { x: pad + resultsWidth + gap, y: contentTop, width: fullWidth - resultsWidth - gap, height: contentHeight };
      resultsVariant = 'main';
    } else {
      const visualHeight = Math.min(300, Math.max(232, Math.round(contentHeight * 0.31)));
      const resultsHeight = contentHeight - gap - visualHeight;
      resultsBox = { x: pad, y: contentTop, width: fullWidth, height: resultsHeight };
      visualBox = { x: pad, y: contentTop + resultsHeight + gap, width: fullWidth, height: visualHeight };
      resultsVariant = 'main';
    }
  }

  if (visualBox) {
    drawVisualCard(ctx, model, visualBox, palette, options.layout === 'results');
  }
  drawResultsCard(ctx, model, resultsBox, palette, resultsVariant);
  drawFooter(ctx, model, width, height, palette, pad);
  ctx.restore();
}

export function renderElectionGraphic(
  canvas: HTMLCanvasElement,
  model: ElectionGraphicModel,
  options: GraphicRenderOptions,
): void {
  const { width, height } = graphicDimensions(options.size);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawElectionGraphic(ctx, model, options);
}
