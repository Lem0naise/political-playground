import type { Candidate, GameState, PollResult, PresidentialDistrictBreakdown, PresidentialRegionBreakdown, PresidentialResultRow, PresidentialStateBreakdown } from '@/types/game';
import type { CountryDistricts, DistrictDefinition } from '@/types/districts';
import {
  getCountryDistricts,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
} from '@/lib/districts';
import {
  atlasPathBounds,
  displayCountryName,
  type AtlasBounds,
  type AtlasDistrictUnit,
  type AtlasModel,
  type AtlasPartyInfo,
} from '@/lib/resultsAtlas';

export type PresidentialBreakdown = PresidentialStateBreakdown | PresidentialRegionBreakdown;

export interface PresidentialAtlasInput {
  country: string;
  breakdown: PresidentialBreakdown;
  rows: readonly PresidentialResultRow[];
  candidates: readonly Candidate[];
  countryData?: GameState['countryData'];
  pollResults?: readonly PollResult[];
}

function mergeBounds(items: AtlasBounds[]): AtlasBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const bounds of items) {
    if (bounds.minX < minX) minX = bounds.minX;
    if (bounds.minY < minY) minY = bounds.minY;
    if (bounds.maxX > maxX) maxX = bounds.maxX;
    if (bounds.maxY > maxY) maxY = bounds.maxY;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return { minX: 0, minY: 0, maxX: 1000, maxY: 700, w: 1000, h: 700 };
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function normalizeShares(raw: Record<string, number>): Record<string, number> {
  let total = 0;
  const clean: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw)) {
    const numeric = Number(id);
    if (!Number.isFinite(numeric) || !Number.isFinite(value) || value <= 0) continue;
    clean[id] = value;
    total += value;
  }
  if (total <= 0) return {};
  for (const id of Object.keys(clean)) clean[id] = (clean[id] / total) * 100;
  return clean;
}

function unitBlocs(members: readonly DistrictDefinition[]): Record<string, number> {
  const totals = new Map<string, number>();
  let weightSum = 0;
  for (const member of members) {
    const weight = Number.isFinite(member.weight) && member.weight > 0 ? member.weight : 1;
    weightSum += weight;
    for (const [id, share] of Object.entries(member.blocs ?? {})) {
      if (!Number.isFinite(share) || share <= 0) continue;
      totals.set(id, (totals.get(id) ?? 0) + share * weight);
    }
  }
  if (weightSum <= 0) return {};
  return Object.fromEntries([...totals].map(([id, value]) => [id, value / weightSum]));
}

function weightedAnchor(members: readonly DistrictDefinition[]): { x: number; y: number } {
  let weightSum = 0;
  let xSum = 0;
  let ySum = 0;
  for (const member of members) {
    const weight = Number.isFinite(member.weight) && member.weight > 0 ? member.weight : 1;
    const [x, y] = member.label ?? [500, 350];
    weightSum += weight;
    xSum += x * weight;
    ySum += y * weight;
  }
  return weightSum > 0 ? { x: xSum / weightSum, y: ySum / weightSum } : { x: 500, y: 350 };
}

function fallbackCandidate(row: PresidentialResultRow): Candidate {
  return {
    id: row.candidateId,
    name: row.leader,
    party: row.party,
    vals: [0, 0, 0, 0, 0, 0, 0],
    colour: row.colour,
    is_player: row.isPlayer,
  };
}

function unitLabelsFor(config: CountryDistricts): AtlasModel['unitWords'] {
  const labels = config.presidentialUnitLabels;
  const one = labels?.one ?? 'region';
  const many = labels?.many ?? 'regions';
  const label = `${many.charAt(0).toUpperCase()}${many.slice(1)}`;
  return {
    district: { one, many, label },
    region: { one: 'region', many: 'regions', label: 'Regions' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  };
}

/**
 * Adapt a presidential state/region breakdown into the shared interactive
 * Atlas map model. One synthetic district unit is created per presidential
 * map unit; multi-district units combine their geometry into one selectable
 * path and aggregate their local blocs by population weight.
 */
export function buildPresidentialAtlasModel(input: PresidentialAtlasInput): AtlasModel | null {
  const { country, breakdown, rows, candidates } = input;
  const config = getCountryDistricts(country);
  if (!config?.districts?.length) return null;
  const grouped = new Map<string, { key: string; members: DistrictDefinition[] }>();
  for (const district of config.districts) {
    const key = presidentialMapUnitKey(district, breakdown, config);
    if (!key || breakdown.shares[key] === undefined) continue;
    const entry = grouped.get(key) ?? { key, members: [] };
    entry.members.push(district);
    grouped.set(key, entry);
  }
  if (!grouped.size) return null;

  const unitsWonByCandidate = new Map<string, number>();
  for (const [unitKey, leaderId] of Object.entries(breakdown.leaders)) {
    if (breakdown.shares[unitKey] === undefined) continue;
    const key = String(leaderId);
    unitsWonByCandidate.set(key, (unitsWonByCandidate.get(key) ?? 0) + 1);
  }

  const districts: AtlasDistrictUnit[] = [];
  for (const { key, members } of grouped.values()) {
    const shares = normalizeShares(breakdown.shares[key] ?? {});
    const order = Object.entries(shares)
      .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
      .map(([id]) => id);
    const leaderId = breakdown.leaders[key] !== undefined ? String(breakdown.leaders[key]) : order[0] ?? null;
    const runnerUpId = order.find(id => id !== leaderId) ?? null;
    const leaderShare = leaderId ? shares[leaderId] ?? 0 : 0;
    const runnerUpShare = runnerUpId ? shares[runnerUpId] ?? 0 : 0;
    const path = members.map(member => member.path).join(' ');
    const blocs = unitBlocs(members);
    const weight = members.reduce((sum, member) => sum + (Number.isFinite(member.weight) && member.weight > 0 ? member.weight : 1), 0);
    const standing = new Set(rows.map(row => String(row.candidateId)));
    for (const id of Object.keys(shares)) standing.add(id);
    const sharesVotes: Record<string, number> = {};
    for (const [id, share] of Object.entries(shares)) sharesVotes[id] = share * 100;
    const winners = leaderId ? [leaderId] : [];
    const winnerSeatCounts: Record<string, number> = leaderId ? { [leaderId]: 1 } : {};
    districts.push({
      level: 'district',
      id: key,
      name: presidentialMapUnitLabel(config, key),
      method: 'fptp',
      seatsAtStake: 1,
      winnerSeats: 1,
      winnerIds: winners,
      winnerSeatCounts,
      weight,
      path,
      anchor: weightedAnchor(members),
      bbox: atlasPathBounds(path),
      blocs,
      hasResult: !!leaderId && leaderId !== null,
      totalVotes: 10000,
      rawTotalVotes: 10000,
      shares,
      rawShares: shares,
      order,
      winnerId: leaderId,
      firstVoteWinnerId: leaderId,
      leaderId,
      runnerUpId,
      lead: leaderId ? Math.max(0, leaderShare - runnerUpShare) : 0,
      squeezed: [],
      race: [],
      groupSeats: null,
      standing,
    });
  }

  if (!districts.length) return null;
  districts.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  const bounds = mergeBounds(districts.map(district => district.bbox));

  const parties: AtlasPartyInfo[] = rows.map(row => {
    const key = String(row.candidateId);
    const seeded = input.pollResults?.find(result => result.candidate.id === row.candidateId);
    const unitsWon = unitsWonByCandidate.get(key) ?? row.statesWon ?? 0;
    return {
      id: row.candidateId,
      key,
      party: row.party,
      short: row.leader,
      colour: row.colour || '#64748b',
      isPlayer: row.isPlayer,
      seats: row.electoralVotes ?? unitsWon,
      voteShare: row.percentage,
      nationalVotes: row.votes,
      displayedVotes: seeded?.votes ?? row.votes,
      isNewParty: false,
    };
  });
  const partyMap = new Map(parties.map(party => [party.key, party]));
  const seatParties = [...parties].sort((a, b) =>
    b.seats - a.seats || b.voteShare - a.voteShare || a.id - b.id);
  const topVote = [...rows].sort((a, b) => b.percentage - a.percentage || a.candidateId - b.candidateId)[0];

  const resultDistricts = districts.map(unit => ({
    districtId: unit.id,
    votes: Object.fromEntries(Object.entries(unit.shares).map(([id, share]) => [id, share * 100])),
    rawVotes: Object.fromEntries(Object.entries(unit.rawShares).map(([id, share]) => [id, share * 100])),
    squeezed: [],
    race: [],
    winners: unit.winnerIds.map(Number).filter(Number.isFinite),
    seats: unit.winnerSeatCounts,
  }));
  const seatsByParty = Object.fromEntries(parties.map(party => [party.key, party.seats]));
  const totalSeats = Object.values(seatsByParty).reduce((sum, count) => sum + count, 0);
  const rankedResults: PollResult[] = rows.map(row => ({
    candidate: candidates.find(candidate => candidate.id === row.candidateId) ?? fallbackCandidate(row),
    votes: row.votes,
    percentage: row.percentage,
  }));
  const totalVotes = rows.reduce((sum, row) => sum + row.votes, 0);
  const population = input.countryData?.pop ?? 0;
  const unitWords = unitLabelsFor(config);

  return {
    country,
    countryTitle: displayCountryName(country),
    config,
    result: {
      mode: 'district-fptp',
      districts: resultDistricts,
      groups: [],
      seatsByParty,
      totalSeats,
    },
    mode: 'district-fptp',
    isFptp: true,
    isBlockVote: false,
    isParallelMixed: false,
    prRegionNoun: 'PR block',
    isSemiLinked: false,
    prNationalList: false,
    hasSntv: false,
    mixedMember: false,
    isCompensatoryPr: false,
    isLeveling: false,
    levelingSummary: null,
    isEstonian: false,
    estonianSummary: null,
    compensatorySummary: null,
    nationalList: false,
    nationalListThreshold: undefined,
    seatAllocationLevel: 'district',
    hasRawVotes: true,
    bounds,
    districts,
    districtMap: new Map(districts.map(district => [district.id, district])),
    regions: [],
    regionMap: new Map(),
    nations: [],
    nationMap: new Map(),
    levels: ['district'],
    unitWords,
    regionAnchors: [],
    nationAnchors: [],
    byWeight: [...districts].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name)),
    parties,
    partyMap,
    seatParties,
    playerParty: parties.find(party => party.isPlayer) ?? null,
    defaultSharePartyKey: topVote ? String(topVote.candidateId) : parties[0]?.key ?? null,
    totalSeats,
    majoritySeats: Math.floor(totalSeats / 2) + 1,
    needsTalks: false,
    thresholdSummary: null,
    scale: input.countryData?.scale ?? 1,
    rankedResults,
    mandateRanked: rankedResults,
    totalVotes,
    turnoutPct: population > 0 ? (totalVotes / population) * 100 : 0,
    previousElection: null,
    seatSwingLabel: 'opening election',
    seatSwingShortLabel: 'opening',
    highlights: [],
    searchItems: districts.map(district => ({
      id: district.id,
      name: district.name,
      norm: district.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase(),
      level: 'district' as const,
      meta: unitWords.district.one,
    })),
  };
}

export function districtsForUnit(
  breakdown: PresidentialBreakdown | undefined,
  unitKey: string | null,
): PresidentialDistrictBreakdown[] {
  if (!breakdown || !unitKey) return [];
  return (breakdown.districts ?? []).filter(district => district.unitKey === unitKey);
}
