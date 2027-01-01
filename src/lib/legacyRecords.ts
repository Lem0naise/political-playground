import { campaignDate, campaignWeekAt, WEEKS_PER_CAMPAIGN_YEAR } from '@/lib/campaignCalendar';
import { electionModeLabel, getCountryDistrictsForMode } from '@/lib/districts';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import type {
  ElectionMode,
} from '@/types/districts';
import type {
  GameState,
  GovernmentTenure,
  PollingSnapshot,
  PresidentialElectionState,
  PresidentialResultRow,
  PresidentialRoundResult,
  PresidentialSystem,
} from '@/types/game';
import type { ArchivedElection, ArchivedParty, PoliticalEvent } from '@/types/legacy';

const EPSILON = 1e-9;
const MIN_SWING = 0.05;
const COUNT_FORMAT = new Intl.NumberFormat('en-US');

const STRUCTURAL_KINDS = new Set<PoliticalEvent['kind']>([
  'foundation', 'dissolution', 'merger', 'split', 'breakaway',
]);

const PRESIDENTIAL_SYSTEM_LABELS: Record<PresidentialSystem, string> = {
  'two-round': 'Two-round presidential',
  'electoral-college': 'Electoral College',
  plurality: 'Presidential plurality',
  'plurality-spread': 'Qualified plurality',
};

const MODE_FALLBACK_LABELS: Record<ElectionMode, string> = {
  'national-pr': 'National vote share',
  'district-fptp': 'First Past the Post',
  'district-pr': 'District proportional',
  'district-block': 'Block vote',
  'parallel-mixed': 'Parallel mixed-member',
  'mixed-member-pr': 'Mixed-member proportional',
  'semi-linked-mixed': 'Semi-linked mixed-member',
  'compensatory-pr': 'Compensatory list PR',
};

const EVENT_KIND_LABELS: Record<PoliticalEvent['kind'], string> = {
  leadership: 'Leadership change',
  foundation: 'Party founded',
  dissolution: 'Party dissolved',
  merger: 'Merger',
  split: 'Split',
  breakaway: 'Breakaway',
  collapse: 'Government collapse',
  snap: 'Snap election',
};

export type LegacyRecordStatus = 'new' | 'first' | 'standing';

export interface LegacyRecord {
  id: string;
  label: string;
  value: string;
  holder: string;
  detail?: string;
  term?: number;
  week?: number;
  /** Archived election this record links to, when one exists. */
  electionTerm?: number;
  colour?: string;
  status: LegacyRecordStatus;
  previous?: string;
  tone?: 'up' | 'down';
}

export interface LegacyRecordSection {
  id: string;
  title: string;
  note?: string;
  records: LegacyRecord[];
}

export interface LegacyElectionLink {
  term: number;
  week: number;
  date: string;
  title: string;
  system: string;
  winner: string;
  winnerDetail?: string;
  colour?: string;
  detail: string;
  early: boolean;
  presidential: boolean;
  latest: boolean;
  playerWon?: boolean;
}

export interface LegacyEventView {
  id: string;
  week: number;
  term: number;
  date: string;
  kind: PoliticalEvent['kind'];
  kindLabel: string;
  title: string;
  before: string[];
  after: string[];
}

export interface PlayerCareerBest {
  value: string;
  detail: string;
  term: number;
  week: number;
  electionTerm: number;
}

export interface PlayerCareerParty {
  party: string;
  colour?: string;
  firstTerm?: number;
  lastTerm?: number;
}

export interface PlayerCareer {
  name: string;
  party: string;
  colour?: string;
  contested: number;
  wins: number;
  bestVote?: PlayerCareerBest;
  bestSeats?: PlayerCareerBest;
  governmentWeeks: number;
  oppositionWeeks: number;
  caretakerWeeks: number;
  unknownWeeks: number;
  governmentTime: string;
  oppositionTime: string;
  caretakerTime: string;
  termsInGovernment: number;
  termsInOpposition: number;
  timeComplete: boolean;
  hasTenureRecords: boolean;
  parties: PlayerCareerParty[];
}

export interface LegacyRecordData {
  summary: string;
  sections: LegacyRecordSection[];
  elections: LegacyElectionLink[];
  events: LegacyEventView[];
  career: PlayerCareer | null;
  empty: boolean;
}

interface ElectionRow {
  id?: number;
  party: string;
  leader: string;
  colour: string;
  votes: number;
  percentage: number;
  seats?: number;
  isPlayer: boolean;
  order: number;
}

type ElectionKind = 'presidential' | 'parliamentary';

interface ElectionSummary {
  election: ArchivedElection;
  index: number;
  term: number;
  week: number;
  date: string;
  kind: ElectionKind;
  presidential?: PresidentialElectionState;
  partyRows: ElectionRow[];
  voteRows: ElectionRow[];
  firstRoundRows: ElectionRow[];
  finalRows: ElectionRow[];
  topVote?: ElectionRow;
  runnerUpVote?: ElectionRow;
  lead?: number;
  hasSeats: boolean;
  totalSeats: number;
  majorityThreshold?: number;
  seatLeader?: ElectionRow;
  majorityParty?: ElectionRow;
  winner?: ElectionRow;
  playerRow?: ElectionRow;
  playerWin: boolean;
  systemLabel: string;
}

interface MetricEntry {
  id: string;
  electionIndex?: number;
  value: number;
  term?: number;
  week?: number;
  electionTerm?: number;
  valueText: string;
  holder: string;
  detail?: string;
  colour?: string;
  report: string;
  comparison: string;
  tone?: 'up' | 'down';
}

interface RecordMetric {
  id: string;
  label: string;
  direction: 'max' | 'min';
  entries: MetricEntry[];
}

interface MetricDef {
  id: string;
  label: string;
  direction: 'max' | 'min';
}

interface MetricSet {
  map: Map<string, RecordMetric>;
  add: (id: string, entry: Omit<MetricEntry, 'comparison'> & { comparison?: string }) => void;
  list: () => RecordMetric[];
}

interface TenureSpan {
  entry: GovernmentTenure;
  index: number;
  start: number;
  end: number;
  weeks: number;
  ongoing: boolean;
}

interface Administration {
  spans: TenureSpan[];
  start: number;
  end: number;
  weeks: number;
  parties: string[];
  head?: GovernmentTenure['head'];
  caretaker: boolean;
  ongoing: boolean;
  terms: number[];
  colour?: string;
}

interface TenureData {
  spans: TenureSpan[];
  administrations: Administration[];
  currentWeek: number;
}

interface PollPoint {
  week: number;
  term?: number;
  percentages: Record<string, number>;
  approval?: number;
  governmentPollingShare?: number;
  playerPartyChange?: PollingSnapshot['playerPartyChange'];
}

interface GeoShare {
  key: string;
  label: string;
  colour?: string;
  share: number;
}

interface GeoUnit {
  name: string;
  kind: 'regions' | 'states';
  shares: GeoShare[];
}

interface ClosestContestEntry {
  name: string;
  margin: number;
  winner: string;
  runnerUp: string;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function compareText(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: 'base' });
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase();
}

function formatPercent(value: number): string {
  return finite(value) ? `${value.toFixed(1)}%` : '—';
}

function formatPp(value: number, signed = false): string {
  if (!finite(value)) return '—';
  const sign = value > 0 ? (signed ? '+' : '') : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1)} pp`;
}

function formatSeatDelta(value: number): string {
  if (!finite(value)) return '—';
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  const noun = Math.abs(rounded) === 1 ? 'seat' : 'seats';
  return `${sign}${Math.abs(rounded)} ${noun}`;
}

function formatSeats(seats: number, total: number): string {
  return `${Math.round(seats)} of ${Math.round(total)} seats`;
}

function formatVoteCount(rawVotes: number, scale: number): string {
  if (!finite(rawVotes)) return '0';
  const safeScale = finite(scale) && scale > 0 ? scale : 1;
  return COUNT_FORMAT.format(Math.round(Math.abs(rawVotes) * safeScale));
}

function unitLabel(count: number, plural: string): string {
  if (count === 1) return plural.endsWith('ies') ? `${plural.slice(0, -3)}y` : plural.endsWith('s') ? plural.slice(0, -1) : plural;
  return plural;
}

function formatDuration(weeks: number): string {
  if (!finite(weeks) || weeks <= 0) return 'Under 1 week';
  const total = Math.round(weeks);
  const years = Math.floor(total / WEEKS_PER_CAMPAIGN_YEAR);
  const remainder = total % WEEKS_PER_CAMPAIGN_YEAR;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
  if (remainder > 0 || years === 0) parts.push(`${remainder} ${remainder === 1 ? 'week' : 'weeks'}`);
  return parts.join(' ');
}

function formatCareerDuration(weeks: number): string {
  if (!finite(weeks) || weeks <= 0) return '0 weeks';
  return formatDuration(weeks);
}

function termDate(term: number | undefined, week: number | undefined): string {
  const date = finite(week) && week >= 1 ? campaignDate(week) : undefined;
  const termLabel = finite(term) ? `Term ${term}` : undefined;
  return [termLabel, date].filter(Boolean).join(' · ') || 'Campaign history';
}

function pollDate(point: PollPoint): string {
  return termDate(point.term, point.week);
}

function metricSet(defs: MetricDef[]): MetricSet {
  const map = new Map(defs.map(def => [def.id, { ...def, entries: [] as MetricEntry[] }]));
  return {
    map,
    add(id, entry) {
      const metric = map.get(id);
      if (!metric) return;
      const comparison = entry.comparison
        ?? `${entry.valueText}${entry.term !== undefined ? ` (Term ${entry.term})` : ''}`;
      metric.entries.push({ ...entry, comparison });
    },
    list() {
      return defs.map(def => map.get(def.id)!).filter(metric => metric.entries.length > 0);
    },
  };
}

function sortElections(elections: readonly ArchivedElection[]): ArchivedElection[] {
  return [...elections]
    .filter(election => election && typeof election === 'object' && Array.isArray(election.parties))
    .map((election, index) => ({ election, index }))
    .sort((left, right) =>
      (finite(left.election.week) ? left.election.week : 0) - (finite(right.election.week) ? right.election.week : 0)
      || (finite(left.election.term) ? left.election.term : 0) - (finite(right.election.term) ? right.election.term : 0)
      || left.index - right.index)
    .map(item => item.election);
}

function resolvePresidentialSystem(presidential: PresidentialElectionState | undefined): PresidentialSystem {
  if (!presidential) return 'plurality';
  if (presidential.system) return presidential.system;
  if (presidential.thirdRound) return 'plurality-spread';
  if (presidential.firstRound.states?.unit === 'electoral-votes') return 'electoral-college';
  if (presidential.secondRound || presidential.runoff) return 'two-round';
  return 'plurality';
}

function systemLabelForElection(election: ArchivedElection): string {
  if (election.presidential) {
    const system = resolvePresidentialSystem(election.presidential);
    return PRESIDENTIAL_SYSTEM_LABELS[system] ?? 'Presidential';
  }
  try {
    return electionModeLabel(election.country, election.mode)
      ?? MODE_FALLBACK_LABELS[election.mode]
      ?? String(election.mode ?? 'Election');
  } catch {
    return MODE_FALLBACK_LABELS[election.mode] ?? String(election.mode ?? 'Election');
  }
}

function voteStageNote(election: ArchivedElection): string | undefined {
  if (!election.presidential) return undefined;
  const presidential = election.presidential;
  if (presidential.runoff || presidential.secondRound || presidential.thirdRound) return 'first round';
  return undefined;
}

function rowFromArchivedParty(party: ArchivedParty, index: number): ElectionRow | undefined {
  if (!party || typeof party.party !== 'string' || !finite(party.percentage)) return undefined;
  return {
    ...(finite(party.id) ? { id: party.id } : {}),
    party: party.party,
    leader: typeof party.leader === 'string' ? party.leader : '',
    colour: typeof party.colour === 'string' ? party.colour : '',
    votes: finite(party.votes) ? party.votes : 0,
    percentage: party.percentage,
    ...(finite(party.seats) ? { seats: Math.max(0, Math.round(party.seats)) } : {}),
    isPlayer: Boolean(party.isPlayer),
    order: index,
  };
}

function rowFromPresidentialResult(row: PresidentialResultRow, index: number): ElectionRow | undefined {
  if (!row || typeof row.party !== 'string' || !finite(row.percentage)) return undefined;
  return {
    id: row.candidateId,
    party: row.party,
    leader: typeof row.leader === 'string' ? row.leader : '',
    colour: typeof row.colour === 'string' ? row.colour : '',
    votes: finite(row.votes) ? row.votes : 0,
    percentage: row.percentage,
    isPlayer: Boolean(row.isPlayer),
    order: index,
  };
}

function rankVoteRows(rows: ElectionRow[]): ElectionRow[] {
  return [...rows].sort((left, right) =>
    (right.percentage - left.percentage)
    || (right.votes - left.votes)
    || (left.order - right.order));
}

function rankSeatRows(rows: ElectionRow[]): ElectionRow[] {
  return [...rows].sort((left, right) =>
    ((right.seats ?? 0) - (left.seats ?? 0))
    || (right.percentage - left.percentage)
    || (right.votes - left.votes)
    || (left.order - right.order));
}

function buildElectionSummary(election: ArchivedElection, index: number): ElectionSummary {
  const presidential = election.presidential;
  const kind: ElectionKind = presidential ? 'presidential' : 'parliamentary';
  const partyRows = (Array.isArray(election.parties) ? election.parties : [])
    .map(rowFromArchivedParty)
    .filter((row): row is ElectionRow => !!row);
  const voteRows = rankVoteRows(partyRows);

  const firstRoundRows = presidential
    ? rankVoteRows((presidential.firstRound?.results ?? [])
      .map(rowFromPresidentialResult)
      .filter((row): row is ElectionRow => !!row))
    : voteRows;

  const finalRound: PresidentialRoundResult | undefined = presidential
    ? presidential.thirdRound ?? presidential.secondRound ?? presidential.firstRound
    : undefined;
  const finalRows = presidential
    ? rankVoteRows((finalRound?.results ?? [])
      .map(rowFromPresidentialResult)
      .filter((row): row is ElectionRow => !!row))
    : voteRows;

  const topVote = voteRows[0];
  const runnerUpVote = voteRows[1];
  const lead = topVote && runnerUpVote ? Math.max(0, topVote.percentage - runnerUpVote.percentage) : undefined;

  const declaredTotal = finite(election.totalSeats) && election.totalSeats > 0
    ? Math.round(election.totalSeats)
    : 0;
  const seatSum = partyRows.reduce((sum, row) => sum + (row.seats ?? 0), 0);
  const totalSeats = declaredTotal || seatSum;
  const hasSeats = totalSeats > 0 && partyRows.some(row => typeof row.seats === 'number');
  const majorityThreshold = hasSeats ? Math.floor(totalSeats / 2) + 1 : undefined;
  const seatLeader = hasSeats ? rankSeatRows(partyRows).find(row => (row.seats ?? 0) > 0 || partyRows.length === 1) : undefined;
  const majorityParty = hasSeats && seatLeader && majorityThreshold !== undefined
    && (seatLeader.seats ?? 0) >= majorityThreshold
    ? seatLeader
    : undefined;

  let winner: ElectionRow | undefined;
  if (presidential) {
    const winnerId = presidential.winnerId;
    winner = finalRows.find(row => row.id === winnerId)
      ?? firstRoundRows.find(row => row.id === winnerId)
      ?? voteRows.find(row => row.id === winnerId)
      ?? finalRows[0];
  } else {
    winner = hasSeats ? seatLeader : topVote;
  }

  const playerRow = partyRows.find(row => row.isPlayer)
    ?? (presidential ? firstRoundRows.find(row => row.isPlayer) ?? finalRows.find(row => row.isPlayer) : undefined);
  const playerWin = Boolean(winner && (winner.isPlayer
    || (playerRow && winner.party === playerRow.party && winner.leader === playerRow.leader)));

  const week = finite(election.week) && election.week >= 0 ? election.week : 1;
  return {
    election,
    index,
    term: finite(election.term) && election.term >= 0 ? election.term : index + 1,
    week,
    date: campaignDate(week),
    kind,
    ...(presidential ? { presidential } : {}),
    partyRows,
    voteRows,
    firstRoundRows,
    finalRows,
    ...(topVote ? { topVote } : {}),
    ...(runnerUpVote ? { runnerUpVote } : {}),
    ...(lead !== undefined ? { lead } : {}),
    hasSeats,
    totalSeats,
    ...(majorityThreshold !== undefined ? { majorityThreshold } : {}),
    ...(seatLeader ? { seatLeader } : {}),
    ...(majorityParty ? { majorityParty } : {}),
    ...(winner ? { winner } : {}),
    ...(playerRow ? { playerRow } : {}),
    playerWin,
    systemLabel: systemLabelForElection(election),
  };
}

function summarizeElections(elections: readonly ArchivedElection[]): ElectionSummary[] {
  return sortElections(elections).map((election, index) => buildElectionSummary(election, index));
}

function rowDisplayName(row: ElectionRow, presidential: boolean): string {
  return presidential ? `${row.leader} (${row.party})` : row.party;
}

function rowHolderWithLeader(row: ElectionRow, presidential: boolean): string {
  return presidential
    ? `${row.leader} (${row.party})`
    : row.leader ? `${row.party} · ${row.leader}` : row.party;
}

function partySeatCount(row: ElectionRow, summary: ElectionSummary): number | undefined {
  if (!summary.hasSeats) return undefined;
  return typeof row.seats === 'number' && finite(row.seats) ? Math.max(0, Math.round(row.seats)) : 0;
}

function sameComparisonGroup(previous: ElectionSummary, current: ElectionSummary): boolean {
  return previous.election.country === current.election.country
    && previous.kind === current.kind
    && previous.election.mode === current.election.mode;
}

function transitionChangedParties(events: readonly PoliticalEvent[], previousWeek: number, currentWeek: number): Set<string> {
  const changed = new Set<string>();
  for (const event of events) {
    if (!STRUCTURAL_KINDS.has(event.kind)) continue;
    if (!(event.week > previousWeek && event.week <= currentWeek)) continue;
    for (const name of event.before ?? []) if (typeof name === 'string') changed.add(name);
    for (const name of event.after ?? []) if (typeof name === 'string') changed.add(name);
  }
  return changed;
}

function safeModeConfig(country: string, mode: ElectionMode) {
  try {
    return getCountryDistrictsForMode(country, mode);
  } catch {
    return undefined;
  }
}

function districtWord(country: string, mode: ElectionMode): string {
  const config = safeModeConfig(country, mode);
  return config?.unitWords?.district?.many
    ?? config?.unitWords?.region?.many
    ?? 'districts';
}

function resolvePresidentialUnitName(election: ArchivedElection, key: string): string {
  const config = safeModeConfig(election.country, election.mode);
  if (!config) return key;
  const unit = config.presidentialUnit;
  for (const district of config.districts) {
    if (unit === 'district') {
      if (district.id === key) return district.name || district.id;
      continue;
    }
    if (unit === 'nation') {
      if (district.nation === key) return district.nation;
      continue;
    }
    if (unit === 'region') {
      if (district.region === key) return district.region;
      continue;
    }
    if (district.region === key) return district.region;
    if (district.nation === key) return district.nation;
    if (district.id === key) return district.name || district.id;
  }
  const byName = config.districts.find(district => district.name === key);
  return byName?.name ?? key;
}

function geoUnitsForElection(election: ArchivedElection, summary: ElectionSummary): GeoUnit[] {
  const partyMeta = new Map<string, ElectionRow>();
  for (const row of summary.partyRows) partyMeta.set(row.party, row);
  const units: GeoUnit[] = [];
  if (Array.isArray(election.regions) && election.regions.length) {
    const unitKind: GeoUnit['kind'] = election.presidential?.firstRound?.states ? 'states' : 'regions';
    for (const region of election.regions) {
      if (!region || typeof region.name !== 'string' || !region.shares) continue;
      const shares: GeoShare[] = Object.entries(region.shares)
        .filter(([, value]) => finite(value) && value >= 0)
        .map(([party, share]) => {
          const meta = partyMeta.get(party);
          return {
            key: party,
            label: party,
            ...(meta?.colour ? { colour: meta.colour } : {}),
            share,
          };
        })
        .sort((left, right) => right.share - left.share || compareText(left.label, right.label));
      if (shares.length) units.push({ name: region.name, kind: unitKind, shares });
    }
    if (units.length) return units;
  }
  const presidential = election.presidential;
  if (!presidential) return units;

  const rounds = [presidential.thirdRound, presidential.secondRound, presidential.firstRound]
    .filter((round): round is PresidentialRoundResult => !!round);
  const rowById = new Map<number, ElectionRow>();
  for (const round of rounds) {
    for (const row of round.results ?? []) {
      if (finite(row.candidateId)) rowById.set(row.candidateId, rowFromPresidentialResult(row, row.candidateId) ?? {
        id: row.candidateId, party: row.party, leader: row.leader, colour: row.colour,
        votes: row.votes, percentage: row.percentage, isPlayer: row.isPlayer, order: 0,
      });
    }
  }
  const round = [...rounds].reverse().find(item => item.states || item.regions);
  if (!round) return units;
  const kind: GeoUnit['kind'] = round.states ? 'states' : 'regions';
  const sharesByUnit = round.states?.shares ?? round.regions?.shares ?? {};
  for (const [key, rawShares] of Object.entries(sharesByUnit)) {
    const shares: GeoShare[] = Object.entries(rawShares ?? {})
      .filter(([, value]) => finite(value) && value >= 0)
      .map(([candidateKey, share]) => {
        const id = Number(candidateKey);
        const row = finite(id) ? rowById.get(id) : undefined;
        const label = row ? `${row.leader} (${row.party})` : `Candidate ${candidateKey}`;
        return {
          key: candidateKey,
          label,
          ...(row?.colour ? { colour: row.colour } : {}),
          share,
        };
      })
      .sort((left, right) => right.share - left.share || compareText(left.label, right.label));
    if (!shares.length) continue;
    units.push({ name: resolvePresidentialUnitName(election, key), kind, shares });
  }
  return units;
}

function closestContestsForElection(election: ArchivedElection, units: GeoUnit[]): ClosestContestEntry[] {
  if (Array.isArray(election.closest) && election.closest.length) {
    return election.closest
      .filter(contest => contest
        && typeof contest.name === 'string'
        && typeof contest.winner === 'string'
        && typeof contest.runnerUp === 'string'
        && finite(contest.margin))
      .map(contest => ({
        name: contest.name,
        margin: Math.max(0, contest.margin),
        winner: contest.winner,
        runnerUp: contest.runnerUp,
      }));
  }
  return units.flatMap(unit => {
    const [leader, runnerUp] = unit.shares;
    if (!leader || !runnerUp) return [];
    return [{
      name: unit.name,
      margin: Math.max(0, leader.share - runnerUp.share),
      winner: leader.label,
      runnerUp: runnerUp.label,
    }];
  });
}

function buildElectionMetrics(
  summaries: ElectionSummary[],
  events: readonly PoliticalEvent[] = [],
): RecordMetric[] {
  const metrics = metricSet([
    { id: 'turnout-high', label: 'Highest turnout', direction: 'max' },
    { id: 'turnout-low', label: 'Lowest turnout', direction: 'min' },
    { id: 'vote-share', label: 'Largest vote share', direction: 'max' },
    { id: 'most-votes', label: 'Most votes', direction: 'max' },
    { id: 'vote-lead', label: 'Largest lead over runner-up', direction: 'max' },
    { id: 'closest-national', label: 'Closest national result', direction: 'min' },
    { id: 'seat-share', label: 'Largest seat share', direction: 'max' },
    { id: 'majority', label: 'Largest majority', direction: 'max' },
    { id: 'vote-gain', label: 'Biggest vote gain', direction: 'max' },
    { id: 'vote-loss', label: 'Biggest vote loss', direction: 'min' },
    { id: 'seat-gain', label: 'Biggest seat gain', direction: 'max' },
    { id: 'seat-loss', label: 'Biggest seat loss', direction: 'min' },
    { id: 'closest-contest', label: 'Closest contest', direction: 'min' },
    { id: 'strongest-region', label: 'Strongest region result', direction: 'max' },
    { id: 'most-districts-led', label: 'Most districts led', direction: 'max' },
    { id: 'most-regions-led', label: 'Most regions led', direction: 'max' },
    { id: 'most-states-won', label: 'Most states won', direction: 'max' },
    { id: 'party-wins', label: 'Most election wins by a party', direction: 'max' },
    { id: 'leader-wins', label: 'Most election wins by a leader', direction: 'max' },
  ]);

  const partyWinCounts = new Map<string, { count: number; colour: string; leader: string }>();
  const leaderWinCounts = new Map<string, { count: number; name: string; party: string; colour: string }>();

  for (const summary of summaries) {
    const election = summary.election;
    const turnout = finite(election.turnout) ? election.turnout : undefined;
    if (turnout !== undefined) {
      for (const id of ['turnout-high', 'turnout-low'] as const) {
        const label = id === 'turnout-high' ? 'Highest turnout' : 'Lowest turnout';
        metrics.add(id, {
          id: `${id}:${summary.term}`,
          electionIndex: summary.index,
          value: turnout,
          term: summary.term,
          week: summary.week,
          electionTerm: summary.term,
          valueText: formatPercent(turnout),
          holder: `Term ${summary.term} election`,
          detail: `${summary.date} · ${summary.systemLabel}`,
          report: `${label}: ${formatPercent(turnout)} — Term ${summary.term}, ${summary.date}`,
          comparison: `${formatPercent(turnout)} (Term ${summary.term})`,
        });
      }
    }

    const stageNote = voteStageNote(election);
    const stageSuffix = stageNote ? `, ${stageNote}` : '';
    for (const row of summary.voteRows) {
      const label = 'Largest vote share';
      const holder = rowDisplayName(row, summary.kind === 'presidential');
      const detail = [
        stageNote,
        summary.kind === 'parliamentary' && row.leader ? row.leader : undefined,
        `${summary.date} · ${summary.systemLabel}`,
      ].filter(Boolean).join(' · ');
      metrics.add('vote-share', {
        id: `vote-share:${summary.term}:${row.party}:${row.leader}`,
        electionIndex: summary.index,
        value: row.percentage,
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
        valueText: formatPercent(row.percentage),
        holder,
        detail,
        ...(row.colour ? { colour: row.colour } : {}),
        report: `${label}: ${formatPercent(row.percentage)} — ${holder}${summary.kind === 'parliamentary' && row.leader ? `, ${row.leader}` : ''} (Term ${summary.term}, ${summary.date}${stageSuffix})`,
        comparison: `${formatPercent(row.percentage)} (Term ${summary.term})`,
      });
      if (finite(row.votes) && row.votes > 0) {
        const scale = finite(election.scale) && election.scale > 0 ? election.scale : 1;
        const votesNumber = formatVoteCount(row.votes, scale);
        const votesText = `${votesNumber} votes`;
        metrics.add('most-votes', {
          id: `most-votes:${summary.term}:${row.party}:${row.leader}`,
          electionIndex: summary.index,
          value: Math.abs(row.votes) * scale,
          term: summary.term,
          week: summary.week,
          electionTerm: summary.term,
          valueText: votesText,
          holder,
          detail,
          ...(row.colour ? { colour: row.colour } : {}),
          report: `Most votes: ${votesNumber} — ${holder}${summary.kind === 'parliamentary' && row.leader ? `, ${row.leader}` : ''} (Term ${summary.term}, ${summary.date}${stageSuffix})`,
          comparison: `${votesText} (Term ${summary.term})`,
        });
      }
    }

    if (summary.topVote && summary.runnerUpVote && summary.lead !== undefined) {
      const top = summary.topVote;
      const second = summary.runnerUpVote;
      const topName = rowDisplayName(top, summary.kind === 'presidential');
      const secondName = rowDisplayName(second, summary.kind === 'presidential');
      const common = {
        electionIndex: summary.index,
        value: summary.lead,
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
        valueText: `${summary.lead.toFixed(1)} pp`,
        holder: topName,
        ...(top.colour ? { colour: top.colour } : {}),
        comparison: `${summary.lead.toFixed(1)} pp (Term ${summary.term})`,
      };
      metrics.add('vote-lead', {
        ...common,
        id: `vote-lead:${summary.term}`,
        detail: [stageNote, `Ahead of ${secondName}`, summary.date].filter(Boolean).join(' · '),
        report: `Largest lead over runner-up: ${summary.lead.toFixed(1)} pp — ${topName} ahead of ${secondName} (Term ${summary.term}, ${summary.date}${stageSuffix})`,
      });
      metrics.add('closest-national', {
        ...common,
        id: `closest-national:${summary.term}`,
        detail: [stageNote, `Ahead of ${secondName} by ${summary.lead.toFixed(1)} pp`, summary.date].filter(Boolean).join(' · '),
        report: `Closest national result: ${summary.lead.toFixed(1)} pp — ${topName} ahead of ${secondName} (Term ${summary.term}, ${summary.date}${stageSuffix})`,
      });
    }

    if (summary.hasSeats && summary.totalSeats > 0) {
      for (const row of rankSeatRows(summary.partyRows)) {
        const seats = partySeatCount(row, summary);
        if (seats === undefined || seats <= 0) continue;
        const sharePercent = seats / summary.totalSeats * 100;
        metrics.add('seat-share', {
          id: `seat-share:${summary.term}:${row.party}`,
          electionIndex: summary.index,
          value: sharePercent,
          term: summary.term,
          week: summary.week,
          electionTerm: summary.term,
          valueText: `${formatSeats(seats, summary.totalSeats)} (${sharePercent.toFixed(1)}%)`,
          holder: row.party,
          detail: [
            row.leader ? row.leader : undefined,
            `${summary.date} · ${summary.systemLabel}`,
          ].filter(Boolean).join(' · '),
          ...(row.colour ? { colour: row.colour } : {}),
          report: `Largest seat share: ${formatSeats(seats, summary.totalSeats)} (${sharePercent.toFixed(1)}%) — ${row.party}${row.leader ? `, ${row.leader}` : ''} (Term ${summary.term}, ${summary.date})`,
          comparison: `${formatSeats(seats, summary.totalSeats)} (Term ${summary.term})`,
        });
        if (summary.majorityThreshold !== undefined && seats >= summary.majorityThreshold) {
          const majority = seats - (summary.totalSeats - seats);
          metrics.add('majority', {
            id: `majority:${summary.term}:${row.party}`,
            electionIndex: summary.index,
            value: sharePercent,
            term: summary.term,
            week: summary.week,
            electionTerm: summary.term,
            valueText: `${formatSeats(seats, summary.totalSeats)} (${sharePercent.toFixed(1)}%)`,
            holder: row.party,
            detail: [
              row.leader ? row.leader : undefined,
              `Majority of ${majority} over all other seats`,
              summary.date,
            ].filter(Boolean).join(' · '),
            ...(row.colour ? { colour: row.colour } : {}),
            report: `Largest majority: ${formatSeats(seats, summary.totalSeats)} (${sharePercent.toFixed(1)}%, majority ${majority}) — ${row.party}${row.leader ? `, ${row.leader}` : ''} (Term ${summary.term}, ${summary.date})`,
            comparison: `${formatSeats(seats, summary.totalSeats)} (Term ${summary.term})`,
          });
        }
      }
    }

    const units = geoUnitsForElection(election, summary);
    const contests = closestContestsForElection(election, units);
    for (const contest of contests) {
      const colour = summary.partyRows.find(row => row.party === contest.winner || row.leader === contest.winner)?.colour;
      metrics.add('closest-contest', {
        id: `closest-contest:${summary.term}:${contest.name}:${contest.winner}`,
        electionIndex: summary.index,
        value: contest.margin,
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
        valueText: `${contest.margin.toFixed(1)} pp`,
        holder: contest.winner,
        detail: `${contest.name} · Ahead of ${contest.runnerUp} · ${summary.date}`,
        ...(colour ? { colour } : {}),
        report: `Closest contest: ${contest.margin.toFixed(1)} pp — ${contest.winner} ahead of ${contest.runnerUp} in ${contest.name} (Term ${summary.term}, ${summary.date})`,
        comparison: `${contest.margin.toFixed(1)} pp (Term ${summary.term})`,
      });
    }

    for (const unit of units) {
      for (const share of unit.shares) {
        metrics.add('strongest-region', {
          id: `strongest-region:${summary.term}:${unit.name}:${share.key}`,
          electionIndex: summary.index,
          value: share.share,
          term: summary.term,
          week: summary.week,
          electionTerm: summary.term,
          valueText: formatPercent(share.share),
          holder: share.label,
          detail: `${unit.name} · ${summary.date}`,
          ...(share.colour ? { colour: share.colour } : {}),
          report: `Strongest region result: ${formatPercent(share.share)} — ${share.label} in ${unit.name} (Term ${summary.term}, ${summary.date})`,
          comparison: `${formatPercent(share.share)} (Term ${summary.term})`,
        });
      }
    }

    if (units.length) {
      for (const kind of ['regions', 'states'] as const) {
        const kindUnits = units.filter(unit => unit.kind === kind);
        if (!kindUnits.length) continue;
        const counts = new Map<string, { count: number; leader: GeoShare }>();
        for (const unit of kindUnits) {
          const leader = unit.shares[0];
          if (!leader) continue;
          const existing = counts.get(leader.key);
          if (existing) existing.count += 1;
          else counts.set(leader.key, { count: 1, leader });
        }
        const total = kindUnits.length;
        const metricId = kind === 'states' ? 'most-states-won' : 'most-regions-led';
        const label = kind === 'states' ? 'Most states won' : 'Most regions led';
        const word = kind === 'states' ? 'states' : 'regions';
        const totalText = `${total} ${unitLabel(total, word)}`;
        const sortedCounts = [...counts.values()].sort((left, right) =>
          right.count - left.count || compareText(left.leader.label, right.leader.label));
        for (const item of sortedCounts) {
          metrics.add(metricId, {
            id: `${metricId}:${summary.term}:${item.leader.key}`,
            electionIndex: summary.index,
            value: item.count / total,
            term: summary.term,
            week: summary.week,
            electionTerm: summary.term,
            valueText: `${item.count} of ${totalText}`,
            holder: item.leader.label,
            detail: `${item.count} of ${totalText} led · ${summary.date}`,
            ...(item.leader.colour ? { colour: item.leader.colour } : {}),
            report: `${label}: ${item.count} of ${totalText} — ${item.leader.label} (Term ${summary.term}, ${summary.date})`,
            comparison: `${item.count} of ${totalText} (Term ${summary.term})`,
          });
        }
      }
    }

    if (!election.presidential && election.holders && Object.keys(election.holders).length) {
      const partyById = new Map<number, ArchivedParty>();
      for (const party of Array.isArray(election.parties) ? election.parties : []) {
        if (finite(party.id)) partyById.set(party.id, party);
      }
      const counts = new Map<number, number>();
      for (const [districtId, partyId] of Object.entries(election.holders)) {
        if (typeof districtId !== 'string' || !finite(partyId)) continue;
        counts.set(partyId, (counts.get(partyId) ?? 0) + 1);
      }
      const word = districtWord(election.country, election.mode);
      const total = (() => {
        const config = safeModeConfig(election.country, election.mode);
        const configured = config?.districts?.length ?? 0;
        return configured > 0 ? configured : Object.keys(election.holders).length;
      })();
      if (total > 0) {
        const totalText = `${total} ${unitLabel(total, word)}`;
        const sorted = [...counts.entries()].sort((left, right) =>
          right[1] - left[1] || (finite(left[0]) ? left[0] : 0) - (finite(right[0]) ? right[0] : 0));
        for (const [partyId, count] of sorted) {
          const meta = partyById.get(partyId);
          const holder = meta?.party ?? `Party ${partyId}`;
          const colour = meta?.colour;
          metrics.add('most-districts-led', {
            id: `most-districts-led:${summary.term}:${partyId}`,
            electionIndex: summary.index,
            value: count / total,
            term: summary.term,
            week: summary.week,
            electionTerm: summary.term,
            valueText: `${count} of ${totalText}`,
            holder,
            detail: `${count} of ${totalText} led · ${summary.date}`,
            ...(colour ? { colour } : {}),
            report: `Most ${word} led: ${count} of ${totalText} — ${holder} (Term ${summary.term}, ${summary.date})`,
            comparison: `${count} of ${totalText} (Term ${summary.term})`,
          });
        }
      }
    }

    if (summary.winner) {
      const winner = summary.winner;
      const partyRecord = partyWinCounts.get(winner.party) ?? { count: 0, colour: winner.colour, leader: winner.leader };
      partyRecord.count += 1;
      partyRecord.colour = winner.colour || partyRecord.colour;
      partyRecord.leader = winner.leader || partyRecord.leader;
      partyWinCounts.set(winner.party, partyRecord);
      const partyWins = partyRecord.count;
      metrics.add('party-wins', {
        id: `party-wins:${summary.term}:${winner.party}`,
        electionIndex: summary.index,
        value: partyWins,
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
        valueText: `${partyWins} ${partyWins === 1 ? 'win' : 'wins'}`,
        holder: winner.party,
        detail: [
          winner.leader ? winner.leader : undefined,
          `Latest win: ${summary.date}`,
        ].filter(Boolean).join(' · '),
        ...(winner.colour ? { colour: winner.colour } : {}),
        report: `Most election wins by a party: ${partyWins} ${partyWins === 1 ? 'win' : 'wins'} — ${winner.party} (Term ${summary.term}, ${summary.date})`,
        comparison: `${partyWins} ${partyWins === 1 ? 'win' : 'wins'} (Term ${summary.term})`,
      });

      const leaderKey = normalizeName(winner.leader);
      // Track each winner's cumulative wins so a re-election can be marked as a new mark.
      const leaderRecord = leaderWinCounts.get(leaderKey)
        ?? { count: 0, name: winner.leader, party: winner.party, colour: winner.colour };
      leaderRecord.count += 1;
      leaderRecord.name = winner.leader || leaderRecord.name;
      leaderRecord.party = winner.party;
      leaderRecord.colour = winner.colour || leaderRecord.colour;
      leaderWinCounts.set(leaderKey, leaderRecord);
      const leaderWins = leaderRecord.count;
      metrics.add('leader-wins', {
        id: `leader-wins:${summary.term}:${leaderKey}`,
        electionIndex: summary.index,
        value: leaderWins,
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
        valueText: `${leaderWins} ${leaderWins === 1 ? 'win' : 'wins'}`,
        holder: `${winner.leader} (${winner.party})`,
        detail: `Latest win: ${summary.date}`,
        ...(winner.colour ? { colour: winner.colour } : {}),
        report: `Most election wins by a leader: ${leaderWins} ${leaderWins === 1 ? 'win' : 'wins'} — ${winner.leader} (${winner.party}) (Term ${summary.term}, ${summary.date})`,
        comparison: `${leaderWins} ${leaderWins === 1 ? 'win' : 'wins'} (Term ${summary.term})`,
      });
    }
  }

  for (let index = 1; index < summaries.length; index += 1) {
    const previous = summaries[index - 1];
    const current = summaries[index];
    if (!sameComparisonGroup(previous, current)) continue;
    const changed = transitionChangedParties(events, previous.week, current.week);
    const presidential = current.kind === 'presidential';

    for (const row of current.voteRows) {
      const previousRow = previous.voteRows.find(candidate =>
        candidate.party === row.party && (!presidential || candidate.leader === row.leader));
      if (!previousRow) continue;
      if (changed.has(row.party)) continue;
      const delta = row.percentage - previousRow.percentage;
      if (!finite(delta) || Math.abs(delta) < MIN_SWING) continue;
      const holder = rowDisplayName(row, presidential);
      const direction = delta > 0 ? 'gain' : 'loss';
      const metricId = delta > 0 ? 'vote-gain' : 'vote-loss';
      const label = delta > 0 ? 'Biggest vote gain' : 'Biggest vote loss';
      metrics.add(metricId, {
        id: `${metricId}:${previous.term}:${current.term}:${row.party}`,
        electionIndex: current.index,
        value: delta,
        term: current.term,
        week: current.week,
        electionTerm: current.term,
        valueText: formatPp(delta, true),
        holder,
        detail: [
          presidential ? undefined : row.leader,
          `From ${formatPercent(previousRow.percentage)} in Term ${previous.term}`,
          current.date,
        ].filter(Boolean).join(' · '),
        ...(row.colour ? { colour: row.colour } : {}),
        report: `${label}: ${formatPp(delta, true)} — ${holder} (Term ${current.term}, ${current.date}; from ${formatPercent(previousRow.percentage)} in Term ${previous.term})`,
        comparison: `${formatPp(delta, true)} (Term ${current.term})`,
        tone: direction === 'gain' ? 'up' : 'down',
      });
    }

    if (previous.hasSeats && current.hasSeats
      && previous.totalSeats === current.totalSeats
      && previous.election.country === current.election.country
      && previous.election.mode === current.election.mode
      && previous.kind === current.kind) {
      for (const row of current.partyRows) {
        const previousRow = previous.partyRows.find(candidate => candidate.party === row.party);
        if (!previousRow) continue;
        if (changed.has(row.party)) continue;
        const currentSeats = partySeatCount(row, current);
        const previousSeats = partySeatCount(previousRow, previous);
        if (currentSeats === undefined || previousSeats === undefined) continue;
        const delta = currentSeats - previousSeats;
        if (!delta) continue;
        const metricId = delta > 0 ? 'seat-gain' : 'seat-loss';
        const label = delta > 0 ? 'Biggest seat gain' : 'Biggest seat loss';
        metrics.add(metricId, {
          id: `${metricId}:${previous.term}:${current.term}:${row.party}`,
          electionIndex: current.index,
          value: delta,
          term: current.term,
          week: current.week,
          electionTerm: current.term,
          valueText: formatSeatDelta(delta),
          holder: row.party,
          detail: [
            row.leader ? row.leader : undefined,
            `From ${previousSeats} to ${currentSeats} seats`,
            current.date,
          ].filter(Boolean).join(' · '),
          ...(row.colour ? { colour: row.colour } : {}),
          report: `${label}: ${formatSeatDelta(delta)} — ${row.party}${row.leader ? `, ${row.leader}` : ''} (Term ${current.term}, ${current.date}; from ${previousSeats} seats in Term ${previous.term})`,
          comparison: `${formatSeatDelta(delta)} (Term ${current.term})`,
          tone: delta > 0 ? 'up' : 'down',
        });
      }
    }
  }

  return metrics.list();
}

function selectBest(
  metric: RecordMetric,
  latestIndex?: number,
): { best: MetricEntry; previous?: MetricEntry; ties: MetricEntry[]; atLatest: boolean } | undefined {
  if (!metric.entries.length) return undefined;
  const isBetter = (candidate: MetricEntry, incumbent: MetricEntry) =>
    metric.direction === 'max'
      ? candidate.value > incumbent.value + EPSILON
      : candidate.value < incumbent.value - EPSILON;
  const isEqual = (candidate: MetricEntry, incumbent: MetricEntry) =>
    Math.abs(candidate.value - incumbent.value) <= EPSILON;
  let best = metric.entries[0];
  for (const entry of metric.entries) {
    if (isBetter(entry, best)) best = entry;
  }
  const ties: MetricEntry[] = [];
  const tiedHolders = new Set<string>([best.holder]);
  for (const entry of metric.entries) {
    if (entry === best || !isEqual(entry, best) || tiedHolders.has(entry.holder)) continue;
    tiedHolders.add(entry.holder);
    ties.push(entry);
  }
  if (latestIndex === undefined) return { best, ties, atLatest: false };
  const atLatest = best.electionIndex === latestIndex;
  if (!atLatest) return { best, ties, atLatest: false };
  let previous: MetricEntry | undefined;
  for (const entry of metric.entries) {
    if (entry.electionIndex === undefined || entry.electionIndex >= latestIndex) continue;
    if (!previous || isBetter(entry, previous)) previous = entry;
  }
  return { best, previous, ties, atLatest: true };
}

/**
 * Concise marks set by the last election in the list, compared with earlier
 * elections. Returns an empty array when the last election broke no record.
 * With a single election, returns the baseline marks it set.
 */
export function electionRecords(elections: ArchivedElection[]): string[] {
  const summaries = summarizeElections(elections);
  if (!summaries.length) return [];
  const latestIndex = summaries.length - 1;
  const metrics = buildElectionMetrics(summaries);
  const lines: string[] = [];
  const singleElection = summaries.length === 1;
  for (const metric of metrics) {
    const selection = selectBest(metric, latestIndex);
    if (!selection?.atLatest) continue;
    if (singleElection) {
      if (metric.id === 'turnout-low' || metric.id === 'closest-national') continue;
      if ((metric.id === 'party-wins' || metric.id === 'leader-wins') && selection.best.value < 2) continue;
    }
    const base = selection.best.report.replace(/\.$/, '');
    const tieNote = selection.ties.length
      ? ` (tied with ${selection.ties.map(entry => entry.holder).join(', ')})`
      : '';
    lines.push(selection.previous
      ? `${base}${tieNote}, breaking the previous ${selection.previous.comparison}.`
      : `${base}${tieNote}.`);
  }
  return lines;
}

function collectPollPoints(state: GameState, summaries: ElectionSummary[]): PollPoint[] {
  const currentTerm = state.campaignTerm ?? 1;
  const currentStart = campaignWeekAt(state.completedCampaignWeeks ?? 0, 1);
  interface Bucket { term: number; startWeek?: number; polls: PollingSnapshot[]; order: number }
  const past = state.pastPollingTerms ?? [];
  const buckets: Bucket[] = [];
  past.forEach((term, index) => {
    if (!Array.isArray(term?.polls) || !term.polls.length) return;
    const inferredTerm = finite(term.term) && term.term > 0
      ? term.term
      : Math.max(1, currentTerm - (past.length - index));
    buckets.push({
      term: inferredTerm,
      startWeek: finite(term.startWeek) && term.startWeek > 0 ? term.startWeek : undefined,
      polls: term.polls,
      order: index,
    });
  });
  buckets.push({ term: currentTerm, startWeek: currentStart, polls: state.pollingHistory ?? [], order: past.length });
  buckets.sort((left, right) => left.term - right.term || left.order - right.order);

  const points = new Map<number, { point: PollPoint; priority: number }>();
  const addPoint = (point: PollPoint, priority: number) => {
    if (!finite(point.week) || point.week <= 0) return;
    const existing = points.get(point.week);
    if (existing && existing.priority > priority) return;
    points.set(point.week, { point, priority });
  };

  let cursor = 1;
  for (const bucket of buckets) {
    const start = bucket.startWeek && bucket.startWeek > 0 ? bucket.startWeek : cursor;
    let maxLocal = 0;
    bucket.polls.forEach((poll, index) => {
      if (!poll || typeof poll !== 'object') return;
      const localWeek = finite(poll.week) && poll.week > 0 ? poll.week : index + 1;
      maxLocal = Math.max(maxLocal, localWeek);
      const week = start - 1 + localWeek;
      const percentages: Record<string, number> = {};
      for (const [party, value] of Object.entries(poll.percentages ?? {})) {
        if (typeof party === 'string' && party && finite(value)) percentages[party] = value;
      }
      const approval = finite(poll.approval) ? poll.approval : undefined;
      const governmentPollingShare = finite(poll.governmentPollingShare) ? poll.governmentPollingShare : undefined;
      if (!Object.keys(percentages).length && approval === undefined && governmentPollingShare === undefined) return;
      addPoint({
        week,
        term: bucket.term,
        percentages,
        ...(approval !== undefined ? { approval } : {}),
        ...(governmentPollingShare !== undefined ? { governmentPollingShare } : {}),
        ...(poll.playerPartyChange ? { playerPartyChange: poll.playerPartyChange } : {}),
      }, bucket.term === currentTerm ? 2 : 1);
    });
    cursor = Math.max(cursor, start + maxLocal);
  }

  const inferTerm = (week: number): number | undefined => {
    if (!summaries.length) return undefined;
    const nextElection = summaries.find(summary => week <= summary.week);
    if (nextElection) return nextElection.term;
    return summaries.at(-1)!.term + 1;
  };

  for (const old of state.olderPolls ?? []) {
    if (!old || !finite(old.week) || old.week <= 0) continue;
    if (points.has(old.week)) continue;
    const percentages: Record<string, number> = {};
    for (const [party, value] of Object.entries(old.percentages ?? {})) {
      if (typeof party === 'string' && party && finite(value)) percentages[party] = value;
    }
    const approval = finite(old.approval) ? old.approval : undefined;
    if (!Object.keys(percentages).length && approval === undefined) continue;
    const term = inferTerm(old.week);
    addPoint({
      week: old.week,
      ...(term !== undefined ? { term } : {}),
      percentages,
      ...(approval !== undefined ? { approval } : {}),
    }, 0);
  }

  return [...points.values()]
    .map(item => item.point)
    .sort((left, right) => left.week - right.week);
}

function buildTenureData(state: GameState): TenureData {
  const currentWeek = Math.max(0, Math.round(campaignWeekAt(state.completedCampaignWeeks ?? 0, state.currentPoll)));
  const raw = (state.governmentTenures ?? [])
    .map((entry, index) => ({ entry, index }))
    .filter(item => item.entry && finite(item.entry.week))
    .sort((left, right) => left.entry.week - right.entry.week || left.index - right.index)
    .map(item => item.entry);

  const spans: TenureSpan[] = raw.map((entry, index) => {
    const start = Math.max(0, Math.round(entry.week));
    const nextStart = index + 1 < raw.length ? Math.max(start, Math.round(raw[index + 1].week)) : currentWeek;
    const end = Math.max(start, nextStart);
    const ongoing = index === raw.length - 1 && (state.phase === 'campaign' || state.phase === 'coalition');
    return { entry, index, start, end, weeks: end - start, ongoing };
  });

  const groups: TenureSpan[][] = [];
  const sameAdmin = (previous: TenureSpan, current: TenureSpan): boolean => {
    if (previous.entry.caretaker !== current.entry.caretaker) return false;
    const previousHead = previous.entry.head?.name ? normalizeName(previous.entry.head.name) : '';
    const currentHead = current.entry.head?.name ? normalizeName(current.entry.head.name) : '';
    if (previousHead !== currentHead) return false;
    if (previous.entry.parties.join('\u0000') !== current.entry.parties.join('\u0000')) return false;
    return true;
  };
  for (const span of spans) {
    const group = groups.at(-1);
    if (group && sameAdmin(group.at(-1)!, span)) group.push(span);
    else groups.push([span]);
  }

  const administrations: Administration[] = groups.map(group => {
    const first = group[0];
    const last = group[group.length - 1];
    const parties = last.entry.parties ?? [];
    const head = last.entry.head;
    const terms = [...new Set(group.map(span => span.entry.term))];
    const leadParty = parties[0];
    const colour = leadParty
      ? last.entry.partyColours?.[leadParty] ?? first.entry.partyColours?.[leadParty]
      : undefined;
    return {
      spans: group,
      start: first.start,
      end: last.end,
      weeks: group.reduce((sum, span) => sum + span.weeks, 0),
      parties,
      ...(head ? { head } : {}),
      caretaker: last.entry.caretaker,
      ongoing: last.ongoing && group === groups.at(-1),
      terms: terms.filter(term => finite(term)),
      ...(colour ? { colour } : {}),
    };
  });

  return { spans, administrations, currentWeek };
}

function electionColourLookup(summaries: ElectionSummary[]): (party: string, week: number) => string | undefined {
  const entries: { party: string; week: number; colour: string }[] = [];
  for (const summary of summaries) {
    for (const row of [...summary.partyRows, ...summary.firstRoundRows, ...summary.finalRows]) {
      if (row.colour) entries.push({ party: row.party, week: summary.week, colour: row.colour });
    }
  }
  return (party, week) => {
    let best: { colour: string; distance: number } | undefined;
    for (const entry of entries) {
      if (entry.party !== party) continue;
      const distance = Math.abs(entry.week - week);
      if (!best || distance < best.distance) best = { colour: entry.colour, distance };
    }
    if (best) return best.colour;
    return [...entries].reverse().find(entry => entry.party === party)?.colour;
  };
}

function governmentLabel(span: TenureSpan | undefined, fallback: string): string {
  if (!span) return fallback;
  if (span.entry.caretaker) return 'Caretaker administration';
  if (span.entry.head?.name) return span.entry.head.name;
  if (span.entry.parties?.length) return span.entry.parties.join(' · ');
  return fallback;
}

function activeTenureAt(tenureData: TenureData, week: number): TenureSpan | undefined {
  let active: TenureSpan | undefined;
  for (const span of tenureData.spans) {
    if (span.start <= week) active = span;
  }
  return active;
}

function buildPollingMetrics(
  state: GameState,
  summaries: ElectionSummary[],
  tenureData: TenureData,
  events: readonly PoliticalEvent[],
): RecordMetric[] {
  const points = collectPollPoints(state, summaries);
  if (!points.length) return [];
  const metrics = metricSet([
    { id: 'poll-high', label: 'Highest party poll', direction: 'max' },
    { id: 'poll-low', label: 'Lowest party poll', direction: 'min' },
    { id: 'poll-rise', label: 'Biggest weekly poll rise', direction: 'max' },
    { id: 'poll-fall', label: 'Biggest weekly poll fall', direction: 'min' },
    { id: 'gov-share-high', label: 'Highest government polling', direction: 'max' },
    { id: 'gov-share-low', label: 'Lowest government polling', direction: 'min' },
    { id: 'approval-high', label: 'Highest government approval', direction: 'max' },
    { id: 'approval-low', label: 'Lowest government approval', direction: 'min' },
    { id: 'approval-rise', label: 'Biggest weekly approval rise', direction: 'max' },
    { id: 'approval-fall', label: 'Biggest weekly approval fall', direction: 'min' },
  ]);
  const archiveColour = electionColourLookup(summaries);
  const partyColour = (party: string, week: number): string | undefined => {
    const archived = archiveColour(party, week);
    if (archived) return archived;
    const live = state.candidates?.find(candidate => candidate.party === party)?.colour;
    if (live) return live;
    for (const tenure of [...(state.governmentTenures ?? [])].reverse()) {
      const colour = tenure.partyColours?.[party];
      if (colour) return colour;
    }
    return undefined;
  };
  const governmentContext = (week: number) => {
    const span = activeTenureAt(tenureData, week);
    const holder = governmentLabel(span, 'Government');
    const parties = span && !span.entry.caretaker ? span.entry.parties ?? [] : [];
    const leadParty = parties[0];
    const colour = leadParty ? span?.entry.partyColours?.[leadParty] ?? partyColour(leadParty, week) : undefined;
    return {
      holder,
      parties,
      ...(colour ? { colour } : {}),
    };
  };

  for (const point of points) {
    const date = pollDate(point);
    const parties = Object.entries(point.percentages)
      .sort((left, right) => right[1] - left[1] || compareText(left[0], right[0]));
    for (const [party, percentage] of parties) {
      for (const id of ['poll-high', 'poll-low'] as const) {
        const label = id === 'poll-high' ? 'Highest party poll' : 'Lowest party poll';
        const colour = partyColour(party, point.week);
        metrics.add(id, {
          id: `${id}:${point.week}:${party}`,
          value: percentage,
          ...(point.term !== undefined ? { term: point.term } : {}),
          week: point.week,
          valueText: formatPercent(percentage),
          holder: party,
          detail: date,
          ...(colour ? { colour } : {}),
          report: `${label}: ${formatPercent(percentage)} — ${party} (${date})`,
          comparison: `${formatPercent(percentage)}${point.term !== undefined ? ` (Term ${point.term})` : ''}`,
        });
      }
    }
    const government = governmentContext(point.week);
    if (point.governmentPollingShare !== undefined) {
      for (const id of ['gov-share-high', 'gov-share-low'] as const) {
        const label = id === 'gov-share-high' ? 'Highest government polling' : 'Lowest government polling';
        metrics.add(id, {
          id: `${id}:${point.week}`,
          value: point.governmentPollingShare,
          ...(point.term !== undefined ? { term: point.term } : {}),
          week: point.week,
          valueText: formatPercent(point.governmentPollingShare),
          holder: government.holder,
          detail: [government.parties.join(' · ') || undefined, date].filter(Boolean).join(' · '),
          ...(government.colour ? { colour: government.colour } : {}),
          report: `${label}: ${formatPercent(point.governmentPollingShare)} — ${government.holder} (${date})`,
          comparison: `${formatPercent(point.governmentPollingShare)}${point.term !== undefined ? ` (Term ${point.term})` : ''}`,
        });
      }
    }
    if (point.approval !== undefined) {
      for (const id of ['approval-high', 'approval-low'] as const) {
        const label = id === 'approval-high' ? 'Highest government approval' : 'Lowest government approval';
        metrics.add(id, {
          id: `${id}:${point.week}`,
          value: point.approval,
          ...(point.term !== undefined ? { term: point.term } : {}),
          week: point.week,
          valueText: formatPercent(point.approval),
          holder: government.holder,
          detail: [government.parties.join(' · ') || undefined, date].filter(Boolean).join(' · '),
          ...(government.colour ? { colour: government.colour } : {}),
          report: `${label}: ${formatPercent(point.approval)} — ${government.holder} (${date})`,
          comparison: `${formatPercent(point.approval)}${point.term !== undefined ? ` (Term ${point.term})` : ''}`,
        });
      }
    }
  }

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    if (current.week - previous.week !== 1) continue;
    if (previous.term === undefined || current.term === undefined || previous.term !== current.term) continue;
    if (summaries.some(summary => summary.week >= previous.week && summary.week < current.week)) continue;
    const changed = transitionChangedParties(events, previous.week, current.week);
    const change = current.playerPartyChange;
    if (change) {
      for (const name of [...(change.predecessors ?? []), ...(change.successors ?? [])]) changed.add(name);
    }
    const previousDate = pollDate(previous);
    const currentDate = pollDate(current);
    const range = `${previousDate} → ${currentDate}`;

    const parties = [...new Set([...Object.keys(previous.percentages), ...Object.keys(current.percentages)])];
    for (const party of parties) {
      if (changed.has(party)) continue;
      const before = previous.percentages[party];
      const after = current.percentages[party];
      if (!finite(before) || !finite(after)) continue;
      const delta = after - before;
      if (Math.abs(delta) < MIN_SWING) continue;
      const id = delta > 0 ? 'poll-rise' : 'poll-fall';
      const label = delta > 0 ? 'Biggest weekly poll rise' : 'Biggest weekly poll fall';
      const colour = partyColour(party, current.week);
      metrics.add(id, {
        id: `${id}:${previous.week}:${current.week}:${party}`,
        value: delta,
        term: current.term,
        week: current.week,
        valueText: formatPp(delta, true),
        holder: party,
        detail: `From ${formatPercent(before)} to ${formatPercent(after)} · ${range}`,
        ...(colour ? { colour } : {}),
        report: `${label}: ${formatPp(delta, true)} — ${party} (${range})`,
        comparison: `${formatPp(delta, true)} (Term ${current.term})`,
        tone: delta > 0 ? 'up' : 'down',
      });
    }

    if (previous.approval !== undefined && current.approval !== undefined) {
      const delta = current.approval - previous.approval;
      if (Math.abs(delta) >= MIN_SWING) {
        const id = delta > 0 ? 'approval-rise' : 'approval-fall';
        const label = delta > 0 ? 'Biggest weekly approval rise' : 'Biggest weekly approval fall';
        const government = governmentContext(current.week);
        const sign = delta > 0 ? '+' : '−';
        metrics.add(id, {
          id: `${id}:${previous.week}:${current.week}`,
          value: delta,
          term: current.term,
          week: current.week,
          valueText: `${sign}${Math.abs(delta).toFixed(1)} pts`,
          holder: government.holder,
          detail: `From ${formatPercent(previous.approval)} to ${formatPercent(current.approval)} · ${range}`,
          ...(government.colour ? { colour: government.colour } : {}),
          report: `${label}: ${sign}${Math.abs(delta).toFixed(1)} pts — ${government.holder} (${range})`,
          comparison: `${sign}${Math.abs(delta).toFixed(1)} pts (Term ${current.term})`,
          tone: delta > 0 ? 'up' : 'down',
        });
      }
    }
  }

  return metrics.list();
}

function administrationHolder(admin: Administration): string {
  if (admin.head?.name) return admin.head.name;
  if (admin.parties.length) return admin.parties.join(' · ');
  return 'Government';
}

function administrationDetail(admin: Administration): string {
  return [
    admin.parties.join(' · ') || undefined,
    admin.terms.length ? `Term ${admin.terms.join(', ')}` : undefined,
    admin.start > 0 ? campaignDate(admin.start) : undefined,
    admin.ongoing ? 'ongoing' : undefined,
  ].filter(Boolean).join(' · ');
}

function buildGovernmentMetrics(
  state: GameState,
  tenureData: TenureData,
  summaries: ElectionSummary[],
): RecordMetric[] {
  const headTitle = state.campaignType === 'presidential' ? 'President' : getHeadOfGovernmentTitle(state.countryData);
  const metrics = metricSet([
    { id: 'govt-longest', label: 'Longest-serving government', direction: 'max' },
    { id: 'govt-shortest', label: 'Shortest completed government', direction: 'min' },
    { id: 'coalition-longest', label: 'Longest-serving coalition', direction: 'max' },
    { id: 'coalition-largest', label: 'Largest coalition', direction: 'max' },
    { id: 'mandate-strongest', label: 'Strongest recorded mandate', direction: 'max' },
    { id: 'mandate-weakest', label: 'Weakest recorded mandate', direction: 'min' },
    { id: 'leader-longest', label: `Longest-serving ${headTitle}`, direction: 'max' },
  ]);
  const archiveColour = electionColourLookup(summaries);
  const nonCaretaker = tenureData.administrations.filter(admin => !admin.caretaker);
  for (const admin of nonCaretaker) {
    const startDate = admin.start > 0 ? campaignDate(admin.start) : undefined;
    const holder = administrationHolder(admin);
    const detail = administrationDetail(admin);
    const colour = admin.colour ?? (admin.head?.party ? archiveColour(admin.head.party, admin.start) : undefined);
    const base = {
      value: admin.weeks,
      term: admin.terms.at(-1),
      week: admin.start > 0 ? admin.start : undefined,
      holder,
      detail,
      ...(colour ? { colour } : {}),
    };
    const durationText = `${formatDuration(admin.weeks)}${admin.ongoing ? ' so far' : ''}`;
    const longReport = `Longest-serving government: ${durationText} — ${holder}${startDate ? ` since ${startDate}` : ''}`;
    metrics.add('govt-longest', {
      ...base,
      id: `govt-longest:${admin.start}:${admin.terms.join('-')}`,
      valueText: durationText,
      report: longReport,
      comparison: `${formatDuration(admin.weeks)}${admin.terms.length ? ` (Term ${admin.terms[0]})` : ''}`,
    });
    if (!admin.ongoing) {
      metrics.add('govt-shortest', {
        ...base,
        id: `govt-shortest:${admin.start}:${admin.terms.join('-')}`,
        valueText: formatDuration(admin.weeks),
        report: `Shortest completed government: ${formatDuration(admin.weeks)} — ${holder}${startDate ? ` from ${startDate}` : ''}`,
        comparison: `${formatDuration(admin.weeks)}${admin.terms.length ? ` (Term ${admin.terms[0]})` : ''}`,
      });
    }
    if (admin.parties.length > 1) {
      metrics.add('coalition-longest', {
        ...base,
        id: `coalition-longest:${admin.start}:${admin.terms.join('-')}`,
        valueText: durationText,
        report: `Longest-serving coalition: ${durationText} — ${admin.parties.join(' · ')}${startDate ? ` since ${startDate}` : ''}`,
        comparison: `${formatDuration(admin.weeks)}${admin.terms.length ? ` (Term ${admin.terms[0]})` : ''}`,
      });
      metrics.add('coalition-largest', {
        ...base,
        value: admin.parties.length,
        id: `coalition-largest:${admin.start}:${admin.terms.join('-')}`,
        valueText: `${admin.parties.length} parties`,
        holder: admin.parties.join(' · '),
        report: `Largest coalition: ${admin.parties.length} parties — ${admin.parties.join(' · ')}${admin.head?.name ? ` under ${admin.head.name}` : ''}${startDate ? ` (${startDate})` : ''}`,
        comparison: `${admin.parties.length} parties${admin.terms.length ? ` (Term ${admin.terms[0]})` : ''}`,
      });
    }
  }

  for (const span of tenureData.spans) {
    if (span.entry.caretaker) continue;
    const mandateEntry = span.entry.mandatePercent;
    if (!finite(mandateEntry)) continue;
    const mandateText = formatPercent(mandateEntry);
    const holder = span.entry.head?.name ?? (span.entry.parties.join(' · ') || 'Government');
    const detail = [
      span.entry.parties.join(' · ') || undefined,
      `Term ${span.entry.term}`,
      span.start > 0 ? campaignDate(span.start) : undefined,
    ].filter(Boolean).join(' · ');
    const colour = span.entry.partyColours?.[span.entry.parties[0] ?? '']
      ?? (span.entry.head?.party ? archiveColour(span.entry.head.party, span.start) : undefined);
    const mandateBase = {
      value: mandateEntry,
      term: span.entry.term,
      week: span.start > 0 ? span.start : undefined,
      holder,
      detail,
      ...(colour ? { colour } : {}),
      valueText: mandateText,
      comparison: `${mandateText} (Term ${span.entry.term})`,
    };
    metrics.add('mandate-strongest', {
      ...mandateBase,
      id: `mandate-strongest:${span.entry.term}:${span.start}`,
      report: `Strongest recorded mandate: ${mandateText} — ${holder} (${detail})`,
    });
    metrics.add('mandate-weakest', {
      ...mandateBase,
      id: `mandate-weakest:${span.entry.term}:${span.start}`,
      report: `Weakest recorded mandate: ${mandateText} — ${holder} (${detail})`,
    });
  }

  const leaders = new Map<string, {
    name: string;
    parties: Set<string>;
    terms: Set<number>;
    weeks: number;
    firstStart: number;
    colour?: string;
    ongoing: boolean;
  }>();
  for (const span of tenureData.spans) {
    if (span.entry.caretaker || !span.entry.head?.name) continue;
    const name = span.entry.head.name.trim();
    if (!name) continue;
    const key = normalizeName(name);
    const party = span.entry.head.party ?? span.entry.parties[0];
    const existing = leaders.get(key) ?? {
      name,
      parties: new Set<string>(),
      terms: new Set<number>(),
      weeks: 0,
      firstStart: span.start,
      colour: party ? span.entry.partyColours?.[party] ?? archiveColour(party, span.start) : undefined,
      ongoing: false,
    };
    existing.name = name;
    existing.weeks += span.weeks;
    if (finite(span.entry.term)) existing.terms.add(span.entry.term);
    if (party) existing.parties.add(party);
    if (!existing.colour && party) existing.colour = span.entry.partyColours?.[party] ?? archiveColour(party, span.start);
    existing.ongoing = existing.ongoing || span.ongoing;
    leaders.set(key, existing);
  }
  for (const [key, leader] of leaders) {
    const parties = [...leader.parties];
    const partyText = parties.join(' · ');
    const termText = leader.terms.size ? `Term ${[...leader.terms].join(', ')}` : undefined;
    const durationText = `${formatDuration(leader.weeks)}${leader.ongoing ? ' so far' : ''}`;
    metrics.add('leader-longest', {
      id: `leader-longest:${key}`,
      value: leader.weeks,
      ...(leader.terms.size ? { term: Math.max(...leader.terms) } : {}),
      week: leader.firstStart > 0 ? leader.firstStart : undefined,
      valueText: durationText,
      holder: leader.name,
      detail: [
        partyText || undefined,
        termText,
        leader.firstStart > 0 ? campaignDate(leader.firstStart) : undefined,
        leader.ongoing ? 'ongoing' : undefined,
      ].filter(Boolean).join(' · '),
      ...(leader.colour ? { colour: leader.colour } : {}),
      report: `Longest-serving ${headTitle}: ${durationText} — ${leader.name}${partyText ? ` (${partyText})` : ''}`,
      comparison: `${formatDuration(leader.weeks)}${leader.terms.size ? ` (Term ${Math.min(...leader.terms)})` : ''}`,
    });
  }

  return metrics.list();
}

function buildPlayerCareer(
  state: GameState,
  summaries: ElectionSummary[],
  tenureData: TenureData,
): PlayerCareer | null {
  const currentPlayer = state.playerCandidate ?? state.candidates?.find(candidate => candidate.is_player);
  const playerElections = summaries.flatMap(summary => {
    const row = summary.playerRow;
    return row ? [{ summary, row, win: summary.playerWin }] : [];
  });
  const latestPlayerRow = playerElections.at(-1)?.row;
  const latestTenurePlayer = [...(state.governmentTenures ?? [])]
    .reverse()
    .map(tenure => tenure.playerParty)
    .find((party): party is string => typeof party === 'string' && party.length > 0);
  const name = currentPlayer?.name ?? latestPlayerRow?.leader ?? 'Player';
  const party = currentPlayer?.party ?? latestPlayerRow?.party ?? latestTenurePlayer ?? 'Independent';
  const colour = currentPlayer?.colour ?? latestPlayerRow?.colour;

  let bestVote: PlayerCareerBest | undefined;
  let bestVoteNumber = -Infinity;
  let bestSeats: PlayerCareerBest | undefined;
  let bestSeatNumber = -Infinity;
  for (const { summary, row } of playerElections) {
    if (finite(row.percentage) && row.percentage > bestVoteNumber) {
      bestVoteNumber = row.percentage;
      const stageNote = voteStageNote(summary.election);
      bestVote = {
        value: formatPercent(row.percentage),
        detail: [
          row.party,
          row.leader && summary.kind === 'parliamentary' ? row.leader : undefined,
          stageNote,
          termDate(summary.term, summary.week),
        ].filter(Boolean).join(' · '),
        term: summary.term,
        week: summary.week,
        electionTerm: summary.term,
      };
    }
    if (summary.hasSeats) {
      const seats = partySeatCount(row, summary);
      if (seats !== undefined && seats > bestSeatNumber) {
        bestSeatNumber = seats;
        bestSeats = {
          value: formatSeats(seats, summary.totalSeats),
          detail: termDate(summary.term, summary.week),
          term: summary.term,
          week: summary.week,
          electionTerm: summary.term,
        };
      }
    }
  }

  let governmentWeeks = 0;
  let oppositionWeeks = 0;
  let caretakerWeeks = 0;
  let unknownWeeks = 0;
  let nonCaretakerTenures = 0;
  let missingPlayerParty = 0;
  const governmentTerms = new Set<number>();
  const oppositionTerms = new Set<number>();
  for (const span of tenureData.spans) {
    const weeks = Math.max(0, span.weeks);
    if (span.entry.caretaker) {
      caretakerWeeks += weeks;
      continue;
    }
    nonCaretakerTenures += 1;
    if (!span.entry.playerParty) {
      missingPlayerParty += 1;
      unknownWeeks += weeks;
      continue;
    }
    if (span.entry.parties.includes(span.entry.playerParty)) {
      governmentWeeks += weeks;
      if (finite(span.entry.term)) governmentTerms.add(span.entry.term);
    } else {
      oppositionWeeks += weeks;
      if (finite(span.entry.term)) oppositionTerms.add(span.entry.term);
    }
  }

  const partyMap = new Map<string, PlayerCareerParty>();
  const addParty = (partyName: string, colourValue?: string, term?: number) => {
    if (!partyName) return;
    const existing = partyMap.get(partyName);
    if (existing) {
      if (!existing.colour && colourValue) existing.colour = colourValue;
      if (finite(term)) {
        existing.firstTerm = existing.firstTerm === undefined ? term : Math.min(existing.firstTerm, term);
        existing.lastTerm = existing.lastTerm === undefined ? term : Math.max(existing.lastTerm, term);
      }
      return;
    }
    partyMap.set(partyName, {
      party: partyName,
      ...(colourValue ? { colour: colourValue } : {}),
      ...(finite(term) ? { firstTerm: term, lastTerm: term } : {}),
    });
  };
  for (const { summary, row } of playerElections) {
    addParty(row.party, row.colour, summary.term);
  }
  for (const span of tenureData.spans) {
    const tenureParty = span.entry.playerParty;
    if (!tenureParty) continue;
    const archivedColour = summaries.flatMap(summary => summary.partyRows)
      .filter(row => row.party === tenureParty && row.colour)
      .at(-1)?.colour;
    const colourValue = archivedColour
      ?? span.entry.partyColours?.[tenureParty]
      ?? (currentPlayer?.party === tenureParty ? currentPlayer.colour : undefined);
    addParty(tenureParty, colourValue, span.entry.term);
  }
  const parties = [...partyMap.values()].sort((left, right) =>
    (left.firstTerm ?? Number.MAX_SAFE_INTEGER) - (right.firstTerm ?? Number.MAX_SAFE_INTEGER)
    || compareText(left.party, right.party));

  if (!currentPlayer && !latestPlayerRow && !parties.length) return null;

  return {
    name,
    party,
    ...(colour ? { colour } : {}),
    contested: playerElections.length,
    wins: playerElections.filter(item => item.win).length,
    ...(bestVote ? { bestVote } : {}),
    ...(bestSeats ? { bestSeats } : {}),
    governmentWeeks,
    oppositionWeeks,
    caretakerWeeks,
    unknownWeeks,
    governmentTime: formatCareerDuration(governmentWeeks),
    oppositionTime: formatCareerDuration(oppositionWeeks),
    caretakerTime: formatCareerDuration(caretakerWeeks),
    termsInGovernment: governmentTerms.size,
    termsInOpposition: oppositionTerms.size,
    timeComplete: nonCaretakerTenures > 0 && missingPlayerParty === 0,
    hasTenureRecords: nonCaretakerTenures > 0,
    parties,
  };
}

function buildElectionLinks(summaries: ElectionSummary[]): LegacyElectionLink[] {
  const latestIndex = summaries.length - 1;
  return [...summaries].reverse().map(summary => {
    const election = summary.election;
    const winner = summary.winner;
    const winnerName = winner
      ? summary.kind === 'presidential'
        ? `${winner.leader} (${winner.party})`
        : `${winner.party}${winner.leader ? ` · ${winner.leader}` : ''}`
      : 'Result not recorded';
    const turnoutText = finite(election.turnout) ? `Turnout ${formatPercent(election.turnout)}` : undefined;
    const seatsText = summary.hasSeats && winner
      ? `${partySeatCount(winner, summary) ?? 0} of ${summary.totalSeats} seats${summary.majorityThreshold !== undefined ? ` · Majority ${summary.majorityThreshold}` : ''}`
      : undefined;
    const voteText = winner && finite(winner.percentage) ? formatPercent(winner.percentage) : undefined;
    const playerText = summary.playerRow
      ? `Player: ${formatPercent(summary.playerRow.percentage)}${summary.hasSeats ? ` · ${partySeatCount(summary.playerRow, summary) ?? 0} seats` : ''}`
      : undefined;
    const stageNote = voteStageNote(election);
    const resultText = seatsText ?? voteText;
    const detail = [
      resultText && summary.kind === 'presidential' ? `Winner ${resultText}` : resultText,
      turnoutText,
      summary.playerRow && playerText
        ? (stageNote ? `Player (${stageNote}): ${formatPercent(summary.playerRow.percentage)}${summary.hasSeats ? ` · ${partySeatCount(summary.playerRow, summary) ?? 0} seats` : ''}` : playerText)
        : undefined,
    ].filter(Boolean).join(' · ');
    return {
      term: summary.term,
      week: summary.week,
      date: summary.date,
      title: `Term ${summary.term} · ${summary.date}`,
      system: summary.systemLabel,
      winner: winnerName,
      ...(winner && summary.kind === 'parliamentary' && winner.leader ? { winnerDetail: winner.leader } : {}),
      ...(winner?.colour ? { colour: winner.colour } : {}),
      detail,
      early: Boolean(election.early),
      presidential: summary.kind === 'presidential',
      latest: summary.index === latestIndex,
      ...(summary.playerRow ? { playerWon: summary.playerWin } : {}),
    };
  });
}

function buildEventViews(events: readonly PoliticalEvent[]): LegacyEventView[] {
  return events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => event
      && typeof event === 'object'
      && typeof event.title === 'string'
      && typeof event.kind === 'string'
      && finite(event.week))
    .sort((left, right) =>
      right.event.week - left.event.week
      || (right.event.term ?? 0) - (left.event.term ?? 0)
      || right.index - left.index)
    .map(({ event, index }) => {
      const before = Array.isArray(event.before) ? event.before.filter((name): name is string => typeof name === 'string' && !!name) : [];
      const after = Array.isArray(event.after) ? event.after.filter((name): name is string => typeof name === 'string' && !!name) : [];
      return {
        id: `${event.week}:${event.term}:${event.kind}:${index}`,
        week: event.week,
        term: finite(event.term) ? event.term : 1,
        date: campaignDate(Math.max(1, event.week)),
        kind: event.kind,
        kindLabel: EVENT_KIND_LABELS[event.kind] ?? 'Political event',
        title: event.title,
        before,
        after,
      };
    });
}

function metricSelectionToRecord(
  metric: RecordMetric,
  selection: NonNullable<ReturnType<typeof selectBest>>,
): LegacyRecord {
  const { best, previous, ties, atLatest } = selection;
  const status: LegacyRecordStatus = atLatest ? (previous ? 'new' : 'first') : 'standing';
  return {
    id: metric.id,
    label: metric.label,
    value: best.valueText,
    holder: ties.length ? `${best.holder} (tied with ${ties.map(entry => entry.holder).join(', ')})` : best.holder,
    ...(best.detail ? { detail: best.detail } : {}),
    ...(best.term !== undefined ? { term: best.term } : {}),
    ...(best.week !== undefined ? { week: best.week } : {}),
    ...(best.electionTerm !== undefined ? { electionTerm: best.electionTerm } : {}),
    ...(best.colour ? { colour: best.colour } : {}),
    status,
    ...(previous ? { previous: previous.comparison } : {}),
    ...(best.tone ? { tone: best.tone } : {}),
  };
}

function metricsToRecords(
  metrics: RecordMetric[],
  ids: ReadonlySet<string>,
  latestIndex?: number,
  options: { includeLatestStatus?: boolean } = {},
): LegacyRecord[] {
  const records: LegacyRecord[] = [];
  for (const metric of metrics) {
    if (!ids.has(metric.id)) continue;
    const selection = selectBest(metric, options.includeLatestStatus ? latestIndex : undefined);
    if (!selection) continue;
    const record = metricSelectionToRecord(metric, selection);
    if (!options.includeLatestStatus) record.status = 'standing';
    records.push(record);
  }
  return records;
}

export function buildLegacyRecordData(state: GameState): LegacyRecordData {
  const summaries = summarizeElections(state.elections ?? []);
  const latestIndex = summaries.length > 0 ? summaries.length - 1 : undefined;
  const events = buildEventViews(state.politicalEvents ?? []);
  const tenureData = buildTenureData(state);
  const electionMetrics = buildElectionMetrics(summaries, state.politicalEvents ?? []);
  const pollingMetrics = buildPollingMetrics(state, summaries, tenureData, state.politicalEvents ?? []);
  const governmentMetrics = buildGovernmentMetrics(state, tenureData, summaries);

  const electionIds = new Set([
    'turnout-high', 'turnout-low', 'vote-share', 'most-votes', 'vote-lead', 'closest-national',
    'seat-share', 'majority', 'vote-gain', 'vote-loss', 'seat-gain', 'seat-loss',
  ]);
  const geographyIds = new Set([
    'closest-contest', 'strongest-region', 'most-districts-led', 'most-regions-led', 'most-states-won',
  ]);
  const winsIds = new Set(['party-wins', 'leader-wins']);
  const pollingIds = new Set(pollingMetrics.map(metric => metric.id));

  const sections: LegacyRecordSection[] = [];
  const electionRecordsList = metricsToRecords(electionMetrics, electionIds, latestIndex, { includeLatestStatus: true });
  if (electionRecordsList.length) {
    sections.push({
      id: 'elections',
      title: 'Election records',
      ...(summaries.length === 1 ? { note: 'First archived election — baseline marks.' } : {}),
      records: electionRecordsList,
    });
  }
  const pollingRecords = metricsToRecords(pollingMetrics, pollingIds);
  if (pollingRecords.length) {
    sections.push({
      id: 'polling',
      title: 'Polling and approval',
      note: 'Weekly party polls and recorded government approval.',
      records: pollingRecords,
    });
  }
  const governmentRecordsList = [
    ...metricsToRecords(governmentMetrics, new Set(governmentMetrics.map(metric => metric.id))),
    ...metricsToRecords(electionMetrics, winsIds, latestIndex, { includeLatestStatus: true }),
  ];
  if (governmentRecordsList.length) {
    sections.push({
      id: 'government',
      title: 'Governments and leaders',
      records: governmentRecordsList,
    });
  }
  const geographyRecords = metricsToRecords(electionMetrics, geographyIds, latestIndex, { includeLatestStatus: true });
  if (geographyRecords.length) {
    sections.push({
      id: 'geography',
      title: 'Geographic records',
      note: 'Recorded where district, region or state breakdowns exist.',
      records: geographyRecords,
    });
  }

  const career = buildPlayerCareer(state, summaries, tenureData);
  const nonCaretakerGovernments = tenureData.administrations.filter(admin => !admin.caretaker).length;
  const summaryParts = [
    `${summaries.length} ${summaries.length === 1 ? 'election' : 'elections'}`,
    `${nonCaretakerGovernments} ${nonCaretakerGovernments === 1 ? 'government' : 'governments'}`,
    events.length ? `${events.length} political ${events.length === 1 ? 'event' : 'events'}` : undefined,
  ].filter(Boolean);

  return {
    summary: summaryParts.join(' · '),
    sections,
    elections: buildElectionLinks(summaries),
    events,
    career,
    empty: sections.length === 0 && summaries.length === 0 && events.length === 0,
  };
}


