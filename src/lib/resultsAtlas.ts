import type { Candidate, GameState, PollResult, PreviousElection } from '@/types/game';
import { MAJORITY_THRESHOLD } from '@/types/game';
import type {
  CountryDistricts, DistrictDefinition, DistrictElectionResult, DistrictGroup, QuotientThreshold,
} from '@/types/districts';
import { districtAllowsParty, districtSeatsAtStake, getCountryDistrictsForMode, isNationalListMode } from '@/lib/districts';
import { comparePollResults, mandateShareForParties, sortResultsByMandate } from '@/lib/electoralSystems';

export type AtlasDetailLevel = 'district' | 'region' | 'nation';
export type AtlasColorMode = 'winner' | 'share' | 'lead';
export type AtlasTab = 'map' | 'results' | 'blocs' | 'places';

export interface AtlasBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}

export interface AtlasPoint {
  x: number;
  y: number;
}

export interface AtlasUnitWords {
  one: string;
  many: string;
  label: string;
}

export interface AtlasPartyInfo {
  id: number;
  key: string;
  party: string;
  short: string;
  colour: string;
  isPlayer: boolean;
  seats: number;
  voteShare: number;
  nationalVotes: number;
  /** Deterministic display vote total matching the Briefing standings table. */
  displayedVotes: number;
  opening?: number;
  /** Vote swing versus the opening poll; undefined when the party is new or has no baseline. */
  swing?: number;
  /** Seats won at the previous election, when one is recorded. */
  previousSeats?: number;
  /** Net seat change versus the previous election (undefined for new parties or no history). */
  seatChange?: number;
  /** True when the party did not contest the previous election. */
  isNewParty: boolean;
  /** Presidential map metric won (electoral votes or map units); 0 or undefined when seats are used. */
  metricValue?: number;
  /** Seat split for mixed/parallel/semi-linked/compensatory systems (first and second tier). */
  tierSeats?: { first: number; second: number };
}

export interface AtlasDistrictUnit {
  level: 'district';
  id: string;
  name: string;
  nation?: string;
  region?: string;
  kind?: string;
  /** Intra-district rule: FPTP (default), SNTV multi-member, block vote (winner-take-all), PR, or a presidential map unit. */
  method: 'fptp' | 'sntv' | 'block' | 'pr' | 'presidential';
  /** Total winner-take-all seats at stake in this district (1 for SMCs/FPTP). */
  seatsAtStake: number;
  /** Seats awarded to winnerId in this district (1 for FPTP; district.seats in block mode). */
  winnerSeats: number;
  /** Every seated winner in this district (SNTV can elect several, one seat each). */
  winnerIds: string[];
  /** Seats won in this district by party key (empty for district-PR local snapshots). */
  winnerSeatCounts: Record<string, number>;
  groupId?: string;
  groupName?: string;
  weight: number;
  path: string;
  anchor: AtlasPoint;
  bbox: AtlasBounds;
  blocs: Record<string, number>;
  hasResult: boolean;
  totalVotes: number;
  rawTotalVotes: number;
  /** Final post-squeeze shares (0..100) keyed by candidate id string. */
  shares: Record<string, number>;
  /** First-choice raw shares (0..100) keyed by candidate id string. */
  rawShares: Record<string, number>;
  /** Candidate IDs sorted by final vote descending. */
  order: string[];
  /** Elected/assigned seat winner (FPTP: district winner; PR: group seat leader; mixed-member: seated constituency MP or null). */
  winnerId: string | null;
  /** Mixed-member first-vote constituency winner, even when not seated. */
  firstVoteWinnerId: string | null;
  /** Local vote leader. */
  leaderId: string | null;
  runnerUpId: string | null;
  /** Lead in percentage points between top two final shares. */
  lead: number;
  /** Squeezed candidate IDs (FPTP only; subtle note when non-empty). */
  squeezed: number[];
  /** Close race pair (FPTP only). */
  race: number[];
  /** Regional seat map for district PR. */
  groupSeats: Record<string, number> | null;
  /** Optional group vote threshold percentage (0–100, e.g. 3 for 3%). */
  groupThreshold?: number;
  /** Optional group threshold measured against the rounded electoral quotient. */
  groupQuotientThreshold?: QuotientThreshold;
  /** Whether candidate id is on the ballot in this district. */
  standing: Set<string>;
  /** Presidential units: metric at stake in this unit (electoral votes or 1 unit). */
  metricValue?: number;
}

export interface AtlasAggregateUnit {
  level: 'region' | 'nation';
  id: string;
  name: string;
  displayLabel: string;
  members: AtlasDistrictUnit[];
  anchor: AtlasPoint;
  bbox: AtlasBounds;
  hasResult: boolean;
  /** Seat totals keyed by candidate id string. Never uses UK groups[].seats in FPTP. */
  seats: Record<string, number>;
  totalSeats: number;
  seatLeaderId: string | null;
  /** Final vote totals summed across members. */
  votes: Record<string, number>;
  rawVotes: Record<string, number>;
  totalVotes: number;
  rawTotalVotes: number;
  /** Final vote shares (0..100). */
  shares: Record<string, number>;
  /** First-choice raw shares (0..100). */
  rawShares: Record<string, number>;
  voteLeaderId: string | null;
  runnerUpId: string | null;
  /** Vote lead across summed final votes in percentage points. */
  lead: number;
  /** Whether candidate id stood in at least one member district. */
  standing: Set<string>;
  nations: string[];
}

export type AtlasUnit = AtlasDistrictUnit | AtlasAggregateUnit;

export interface AtlasHighlight {
  id: string;
  tag: string;
  name: string;
  stat: string;
  colour?: string;
  title: string;
  meta: string;
}

export interface AtlasLabelAnchor {
  id: string;
  name: string;
  label: string;
  x: number;
  y: number;
  priority: number;
}

export interface AtlasSearchItem {
  id: string;
  name: string;
  norm: string;
  level: AtlasDetailLevel;
  meta: string;
}

export interface AtlasPresidentialInfo {
  kind: 'electoral-college' | 'state-delegations' | 'regional';
  /** Metric awarded to the winning candidate in each map unit. */
  metric: { one: string; many: string };
  /** Total metric available across the map and the winning threshold, when fixed. */
  metricTotal?: number;
  metricMajority?: number;
}

export interface AtlasModel {
  country: string;
  countryTitle: string;
  config: CountryDistricts;
  /** Parliamentary result data; omitted for presidential display models. */
  result?: DistrictElectionResult;
  mode: DistrictElectionResult['mode'] | 'presidential';
  /** Present when the map is a presidential display model rather than a parliamentary allocation. */
  presidential?: AtlasPresidentialInfo;
  isFptp: boolean;
  /** Multi-member winner-take-all block voting (SMC/GRC model). */
  isBlockVote: boolean;
  /** Parallel mixed-member: district FPTP plus separate block PR seats. */
  isParallelMixed: boolean;
  /** Noun for the parallel-mixed PR tier area ("PR block" or "PR circumscription"). */
  prRegionNoun: string;
  /** Semi-linked mixed-member: FPTP constituencies plus a nationwide linked PR list. */
  isSemiLinked: boolean;
  /** Parallel mixed-member with a single nationwide party-list PR tier (Taiwan). */
  prNationalList: boolean;
  /** True when at least one district is elected by multi-member SNTV. */
  hasSntv: boolean;
  /** Fixed-size mixed-member proportional mode. */
  mixedMember: boolean;
  /** Two-tier regional + compensatory national list PR mode. */
  isCompensatoryPr: boolean;
  /** District seats plus national leveling seats (Sweden, Norway). */
  isLeveling: boolean;
  /** Summary of the leveling rules, when configured. */
  levelingSummary: string | null;
  /** Estonian quota districts plus national compensation mandates. */
  isEstonian: boolean;
  /** Summary of the Estonian district quota / compensation rules, when configured. */
  estonianSummary: string | null;
  /** Summary of the compensatory two-tier allocation, when configured. */
  compensatorySummary: string | null;
  /** District-PR with one nationwide seat allocation across all districts. */
  nationalList: boolean;
  /** Threshold shown for a nationwide district-PR list, when configured. */
  nationalListThreshold: number | undefined;
  /** Unit level used by the per-group seat allocation table. */
  seatAllocationLevel: 'district' | 'region';
  hasRawVotes: boolean;
  bounds: AtlasBounds;
  districts: AtlasDistrictUnit[];
  districtMap: Map<string, AtlasDistrictUnit>;
  regions: AtlasAggregateUnit[];
  regionMap: Map<string, AtlasAggregateUnit>;
  nations: AtlasAggregateUnit[];
  nationMap: Map<string, AtlasAggregateUnit>;
  levels: AtlasDetailLevel[];
  unitWords: Record<AtlasDetailLevel, AtlasUnitWords>;
  regionAnchors: AtlasLabelAnchor[];
  nationAnchors: AtlasLabelAnchor[];
  byWeight: AtlasDistrictUnit[];
  parties: AtlasPartyInfo[];
  partyMap: Map<string, AtlasPartyInfo>;
  seatParties: AtlasPartyInfo[];
  playerParty: AtlasPartyInfo | null;
  defaultSharePartyKey: string | null;
  totalSeats: number;
  majoritySeats: number;
  needsTalks: boolean;
  /** National vote-share threshold summary for district-PR, when configured. */
  thresholdSummary: string | null;
  /** Labels for the two-tier seat breakdown on mixed/two-tier systems. */
  tierLabels?: { first: string; second: string };
  /** Country vote-count scale factor used to display raw vote totals. */
  scale: number;
  rankedResults: PollResult[];
  mandateRanked: PollResult[];
  totalVotes: number;
  turnoutPct: number;
  previousElection: PreviousElection | null;
  /** Display name of the baseline used for seat swing (`last election` or `opening-poll baseline`). */
  seatSwingLabel: string;
  /** Compact column label for the seat swing baseline. */
  seatSwingShortLabel: string;
  highlights: AtlasHighlight[];
  searchItems: AtlasSearchItem[];
}

export const LEAD_MAX = 30;
export const PAPER_RGB_LIGHT: [number, number, number] = [244, 242, 236];
export const PAPER_RGB_DARK: [number, number, number] = [30, 38, 49];
export const INK_RAMP_LIGHT: [number, number, number] = [26, 46, 76];
export const INK_RAMP_DARK: [number, number, number] = [142, 189, 238];

const COUNTRY_DISPLAY_NAMES: Record<string, string> = {
  UK: 'United Kingdom',
  USA: 'United States',
  BRAZIL: 'Brazil',
  NETHERLANDS: 'Netherlands',
  JAPAN: 'Japan',
  GERMANY: 'Germany',
  ITALY: 'Italy',
  GREECE: 'Greece',
  SWEDEN: 'Sweden',
  NORWAY: 'Norway',
  DENMARK: 'Denmark',
  INDIA: 'India',
  AUSTRALIA: 'Australia',
  CANADA: 'Canada',
  INDONESIA: 'Indonesia',
  MEXICO: 'Mexico',
  'SOUTH AFRICA': 'South Africa',
  TAIWAN: 'Taiwan',
  MALTA: 'Malta',
  'NEW ZEALAND': 'New Zealand',
  SWITZERLAND: 'Switzerland',
  HUNGARY: 'Hungary',
  COLOMBIA: 'Colombia',
  MALAYSIA: 'Malaysia',
};

const ATLAS_UNIT_LABELS: Record<string, Partial<Record<AtlasDetailLevel, AtlasUnitWords>>> = {
  UK: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  },
  FRANCE: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  },
  BELGIUM: {
    district: { one: 'province', many: 'provinces', label: 'Provinces' },
  },
  ISRAEL: {
    district: { one: 'district', many: 'districts', label: 'Districts' },
  },
  SINGAPORE: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
  },
  USA: {
    district: { one: 'state', many: 'states', label: 'States' },
  },
  NETHERLANDS: {
    district: { one: 'kieskring', many: 'kieskringen', label: 'Kieskringen' },
  },
  GERMANY: {
    district: { one: 'Wahlkreis', many: 'Wahlkreise', label: 'Wahlkreise' },
    region: { one: 'Land', many: 'Länder', label: 'Länder' },
  },
  JAPAN: {
    district: { one: 'district', many: 'districts', label: 'Districts' },
    region: { one: 'PR block', many: 'PR blocks', label: 'PR blocks' },
    nation: { one: 'prefecture', many: 'prefectures', label: 'Prefectures' },
  },
  'SOUTH KOREA': {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'region', many: 'regions', label: 'Provinces & regions' },
  },
  SPAIN: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'community', many: 'communities', label: 'Autonomous communities' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  },
  POLAND: {
    district: { one: 'okręg', many: 'okręgi', label: 'Okręgi wyborcze' },
    region: { one: 'voivodeship', many: 'voivodeships', label: 'Voivodeships' },
  },
  PORTUGAL: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
  },
  ITALY: {
    district: { one: 'region', many: 'regions', label: 'Regions' },
  },
  GREECE: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
  },
  SWEDEN: {
    district: { one: 'valkrets', many: 'valkretsar', label: 'Valkretsar' },
  },
  NORWAY: {
    district: { one: 'valgdistrikt', many: 'valgdistrikter', label: 'Valgdistrikter' },
  },
  SWITZERLAND: {
    district: { one: 'canton', many: 'cantons', label: 'Cantons' },
  },
  DENMARK: {
    district: { one: 'storkreds', many: 'storkredse', label: 'Storkredse' },
  },
  INDIA: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'state/UT', many: 'states and UTs', label: 'State / UT' },
  },
  CANADA: {
    district: { one: 'riding', many: 'ridings', label: 'Ridings' },
    region: { one: 'province or territory', many: 'provinces and territories', label: 'Provinces & territories' },
  },
  AUSTRALIA: {
    district: { one: 'division', many: 'divisions', label: 'Divisions' },
    region: { one: 'state or territory', many: 'states and territories', label: 'States & territories' },
  },
  BRAZIL: {
    district: { one: 'state', many: 'states', label: 'States' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
  },
  TURKEY: {
    district: { one: 'electoral district', many: 'electoral districts', label: 'Electoral districts' },
    region: { one: 'geographic region', many: 'geographic regions', label: 'Geographic regions' },
    nation: { one: 'province', many: 'provinces', label: 'Provinces' },
  },
  INDONESIA: {
    district: { one: 'dapil', many: 'dapil', label: 'Electoral districts (dapil)' },
    region: { one: 'province', many: 'provinces', label: 'Provinces' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  },
  MEXICO: {
    district: { one: 'district', many: 'districts', label: 'Districts' },
    region: { one: 'circumscription', many: 'circumscriptions', label: 'Circumscriptions' },
    nation: { one: 'state', many: 'states', label: 'States' },
  },
  'SOUTH AFRICA': {
    district: { one: 'province', many: 'provinces', label: 'Provinces' },
  },
  FINLAND: {
    district: { one: 'vaalipiiri', many: 'vaalipiirit', label: 'Vaalipiirit' },
  },
  UKRAINE: {
    district: { one: 'region', many: 'regions', label: 'Regions' },
  },
  MALTA: {
    district: { one: 'electoral division', many: 'electoral divisions', label: 'Electoral divisions' },
  },
  'NEW ZEALAND': {
    district: { one: 'electorate', many: 'electorates', label: 'Electorates' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
  },
  HUNGARY: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'county or Budapest', many: 'counties and Budapest', label: 'Counties & Budapest' },
  },
  COLOMBIA: {
    district: { one: 'department', many: 'departments', label: 'Departments' },
    region: { one: 'natural region', many: 'natural regions', label: 'Natural regions' },
  },
  MALAYSIA: {
    district: { one: 'state or federal territory', many: 'states and federal territories', label: 'States and federal territories' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
  },
  TAIWAN: {
    district: { one: 'constituency', many: 'constituencies', label: 'Constituencies' },
    region: { one: 'county or city', many: 'counties and cities', label: 'Counties and cities' },
    nation: { one: 'nation', many: 'nations', label: 'Nations' },
  },
  CHILE: {
    district: { one: 'region', many: 'regions', label: 'Regions' },
    region: { one: 'region', many: 'regions', label: 'Regions' },
  },
  EGYPT: {
    district: { one: 'governorate', many: 'governorates', label: 'Governorates' },
  },
  AUSTRIA: {
    district: { one: 'state', many: 'states', label: 'States' },
  },
};

const DEFAULT_UNIT_WORDS: Record<AtlasDetailLevel, AtlasUnitWords> = {
  district: { one: 'district', many: 'districts', label: 'Districts' },
  region: { one: 'region', many: 'regions', label: 'Regions' },
  nation: { one: 'nation', many: 'nations', label: 'Nations' },
};

/** Country-specific place words (e.g. kieskringen, states, constituencies). */
export function unitWordsForCountry(country: string, mode?: import('@/types/districts').ElectionMode): Record<AtlasDetailLevel, AtlasUnitWords> {
  const overrides = getCountryDistrictsForMode(country, mode)?.unitWords ?? ATLAS_UNIT_LABELS[country] ?? {};
  return {
    district: overrides.district ?? DEFAULT_UNIT_WORDS.district,
    region: overrides.region ?? DEFAULT_UNIT_WORDS.region,
    nation: overrides.nation ?? DEFAULT_UNIT_WORDS.nation,
  };
}

const UK_REGION_OVERRIDES: Record<string, { x: number; y: number; label: string }> = {
  Scotland: { x: 488, y: 300, label: 'Scotland' },
  Wales: { x: 496, y: 556, label: 'Wales' },
  'Northern Ireland': { x: 399, y: 396, label: 'Northern Ireland' },
  'North East': { x: 594, y: 391, label: 'North East' },
  'North West': { x: 484, y: 446, label: 'North West' },
  'Yorkshire and the Humber': { x: 597, y: 437, label: 'Yorkshire & Humber' },
  'East Midlands': { x: 584, y: 508, label: 'East Midlands' },
  'West Midlands': { x: 548, y: 531, label: 'West Midlands' },
  'East of England': { x: 640, y: 558, label: 'East of England' },
  London: { x: 614, y: 591, label: 'London' },
  'South East': { x: 607, y: 614, label: 'South East' },
  'South West': { x: 517, y: 618, label: 'South West' },
};

const UK_REGION_PRIORITY = [
  'Scotland',
  'Wales',
  'Northern Ireland',
  'South West',
  'East of England',
  'South East',
  'West Midlands',
  'East Midlands',
  'Yorkshire and the Humber',
  'North West',
  'North East',
  'London',
];

const UK_NATION_ORDER = ['England', 'Scotland', 'Wales', 'Northern Ireland'];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function displayCountryName(country: string): string {
  if (COUNTRY_DISPLAY_NAMES[country]) return COUNTRY_DISPLAY_NAMES[country];
  if (country === country.toUpperCase() && country.length > 2) {
    return country
      .toLowerCase()
      .split(/[\s_-]+/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
  return country;
}

export function partyHighlightDistricts(model: AtlasModel, partyKey: string) {
  if (model.presidential) {
    return model.districts.filter(unit => unit.hasResult && unit.winnerId === partyKey);
  }
  // PR seats are allocated to groups. Match the map colour, including local
  // vote leaders on national lists. Multi-winner ballots keep every seat won.
  const byLeader = model.mode === 'district-pr' || model.mode === 'compensatory-pr';
  return model.districts.filter(unit => unit.hasResult && (byLeader
    ? unit.winnerId === partyKey
    : (unit.winnerSeatCounts[partyKey] ?? 0) > 0));
}

export function winnerModeNoun(model: Pick<AtlasModel, 'country' | 'isFptp' | 'isParallelMixed' | 'nationalList' | 'mixedMember' | 'isSemiLinked' | 'isCompensatoryPr' | 'hasSntv' | 'presidential'>): string {
  if (model.presidential) return 'winner';
  if (model.hasSntv) return 'elected member';
  if (model.isParallelMixed) return 'district winner';
  if (model.isSemiLinked) return 'constituency winner';
  if (model.isFptp) return model.country === 'INDIA' || model.country === 'AUSTRALIA' ? 'MP' : 'winner';
  if (model.mixedMember) return 'elected MP';
  if (model.isCompensatoryPr) return 'regional list leader';
  return model.nationalList ? 'local vote leader' : 'seat leader';
}

export function leadText(value: number): string {
  return value < 0.1 ? '<0.1' : value.toFixed(1);
}

export function leadStatText(value: number): string {
  return value < 0.1 ? value.toFixed(2) : value.toFixed(1);
}

export function prettifyBloc(id: string): string {
  const text = id.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shortPartyName(party: string): string {
  const map: Record<string, string> = {
    'Colombian Liberal Party': 'Liberal',
    'Colombian Conservative Party': 'Conservative',
    'Party of the U': 'La U',
    'Green Alliance': 'Green',
    'Defenders of the Homeland': 'Defenders',
    'Liberal Democrats': 'Lib Dem',
    'Green Party': 'Green',
    'Reform UK': 'Reform',
    'Independent': 'Ind',
  };
  return map[party] ?? party;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#64748b').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 100,
    Number.isFinite(g) ? g : 116,
    Number.isFinite(b) ? b : 139,
  ];
}

export function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function rgbCss(rgb: [number, number, number]): string {
  return `rgb(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])})`;
}

export function relativeLuminance(hex: string): number {
  const lin = (c: number) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastWithPaperText(hex: string): { color: '#ffffff' | '#14181c'; ratio: number } {
  const lum = relativeLuminance(hex);
  const whiteRatio = 1.05 / (lum + 0.05);
  const inkRatio = (lum + 0.05) / (relativeLuminance('#14181c') + 0.05);
  return whiteRatio >= inkRatio
    ? { color: '#ffffff', ratio: whiteRatio }
    : { color: '#14181c', ratio: inkRatio };
}

function bboxFromPath(d: string): AtlasBounds {
  const nums = d.match(/-?\d+(?:\.\d+)?/g) ?? [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 1000, maxY: 700, w: 1000, h: 700 };
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function atlasPathBounds(path: string): AtlasBounds {
  return bboxFromPath(path);
}

function mergeBounds(items: AtlasBounds[]): AtlasBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of items) {
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 1000, maxY: 700, w: 1000, h: 700 };
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function topSeatLeader(seats: Record<string, number>, votes: Record<string, number>): string | null {
  const entries = Object.entries(seats).filter(([, count]) => count > 0);
  if (!entries.length) return null;
  entries.sort((a, b) => b[1] - a[1] || (votes[b[0]] ?? 0) - (votes[a[0]] ?? 0) || Number(a[0]) - Number(b[0]));
  return entries[0][0];
}

function weightedCentroid(members: AtlasDistrictUnit[]): AtlasPoint {
  let wSum = 0;
  let xSum = 0;
  let ySum = 0;
  for (const m of members) {
    const w = Math.max(1, m.weight);
    wSum += w;
    xSum += m.anchor.x * w;
    ySum += m.anchor.y * w;
  }
  return wSum > 0 ? { x: xSum / wSum, y: ySum / wSum } : { x: 500, y: 350 };
}

function buildDistrictUnit(
  def: DistrictDefinition,
  result: DistrictElectionResult,
  resultById: Map<string, DistrictElectionResult['districts'][number]>,
  groupByDistrict: Map<string, DistrictGroup>,
  groupResultById: Map<string, DistrictElectionResult['groups'][number]>,
  candidates: Candidate[],
  nationalList: boolean,
  config: CountryDistricts,
  mixedMember: boolean,
  liveDistrictBlocs?: Record<string, Record<string, number>>,
): AtlasDistrictUnit {
  const res = resultById.get(def.id);
  const group = groupByDistrict.get(def.id);
  const groupRes = group ? groupResultById.get(group.id) : undefined;
  const standing = new Set<string>();
  for (const candidate of candidates) {
    if (districtAllowsParty(def, candidate, config)) standing.add(String(candidate.id));
  }

  const finalVotes = res?.votes ?? {};
  const rawVotes = res?.rawVotes ?? finalVotes;
  const totalVotes = Object.values(finalVotes).reduce((sum, v) => sum + v, 0);
  const rawTotalVotes = Object.values(rawVotes).reduce((sum, v) => sum + v, 0);

  const shares: Record<string, number> = {};
  const rawShares: Record<string, number> = {};
  if (totalVotes > 0) {
    for (const [id, v] of Object.entries(finalVotes)) {
      if (v > 0) shares[id] = (v / totalVotes) * 100;
    }
  }
  if (rawTotalVotes > 0) {
    for (const [id, v] of Object.entries(rawVotes)) {
      if (v > 0) rawShares[id] = (v / rawTotalVotes) * 100;
    }
  }

  const order = Object.entries(shares)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .map(([id]) => id);

  const leaderId = order[0] ?? null;
  const runnerUpId = order[1] ?? null;
  const lead = leaderId && runnerUpId ? Math.max(0, (shares[leaderId] ?? 0) - (shares[runnerUpId] ?? 0)) : leaderId ? 100 : 0;
  const firstVoteWinnerId = mixedMember
    ? (res?.firstVoteWinner !== undefined ? String(res.firstVoteWinner) : res?.winners[0] !== undefined ? String(res.winners[0]) : leaderId)
    : null;

  let winnerId: string | null = null;
  if ((result.mode === 'district-pr' || result.mode === 'compensatory-pr') && groupRes) {
    // A nationwide list fills the whole chamber, so district polygons show the
    // local vote leader while the national allocation stays in groupSeats.
    // Compensatory PR shows the province's regional list seat leader and keeps
    // national list seats in result.nationalListSeatsByParty.
    winnerId = nationalList ? leaderId : topSeatLeader(groupRes.seats, groupRes.votes) ?? leaderId;
  } else if (mixedMember) {
    // Only covered constituency winners take a seat; an orphaned Wahlkreis has
    // a first-vote winner but no seated MP.
    winnerId = res && res.winners[0] !== undefined ? String(res.winners[0]) : null;
  } else if (res && res.winners[0] !== undefined) {
    winnerId = String(res.winners[0]);
  } else {
    winnerId = leaderId;
  }
  const rawSeats = res && result.mode !== 'district-pr' ? res.seats : {};
  const winnerSeatCounts: Record<string, number> = {};
  for (const [key, count] of Object.entries(rawSeats)) {
    if (count > 0) winnerSeatCounts[key] = count;
  }
  const winnerIds: string[] = [];
  for (const id of res && result.mode !== 'district-pr' ? res.winners : []) {
    const key = String(id);
    if ((winnerSeatCounts[key] ?? 0) > 0 && !winnerIds.includes(key)) winnerIds.push(key);
  }
  for (const key of Object.keys(winnerSeatCounts)) {
    if (!winnerIds.includes(key)) winnerIds.push(key);
  }
  const fptpLike = result.mode === 'district-fptp' || result.mode === 'district-block'
    || result.mode === 'parallel-mixed' || result.mode === 'semi-linked-mixed';
  const winnerSeats = winnerId && res && fptpLike
    ? (res.seats[winnerId] ?? 1)
    : 0;
  const method: AtlasDistrictUnit['method'] = result.mode === 'district-pr'
    ? 'pr'
    : result.mode === 'district-block'
      ? (def.method === 'pr' ? 'pr' : districtSeatsAtStake(def) > 1 ? 'block' : 'fptp')
      : def.method === 'sntv'
        ? 'sntv'
        : 'fptp';

  const hasResult = !!res && totalVotes > 0 && (mixedMember
    ? (!!winnerId || !!firstVoteWinnerId)
    : !!winnerId);

  return {
    level: 'district',
    id: def.id,
    name: def.name,
    nation: def.nation,
    region: def.region,
    kind: def.kind,
    method,
    seatsAtStake: districtSeatsAtStake(def),
    winnerSeats,
    winnerIds: hasResult ? winnerIds : [],
    winnerSeatCounts: hasResult ? winnerSeatCounts : {},
    groupId: group?.id,
    groupName: group?.name,
    weight: def.weight,
    path: def.path,
    anchor: { x: def.label[0], y: def.label[1] },
    bbox: bboxFromPath(def.path),
    blocs: liveDistrictBlocs?.[def.id] ?? def.blocs ?? {},
    hasResult,
    totalVotes,
    rawTotalVotes,
    shares,
    rawShares,
    order,
    winnerId: hasResult ? winnerId : null,
    firstVoteWinnerId: hasResult ? firstVoteWinnerId : null,
    leaderId: hasResult ? leaderId : null,
    runnerUpId: hasResult ? runnerUpId : null,
    lead: hasResult ? lead : 0,
    squeezed: res?.squeezed ?? [],
    race: res?.race ?? [],
    groupSeats: (result.mode === 'district-pr' || result.mode === 'parallel-mixed' || mixedMember
      || result.mode === 'compensatory-pr') && groupRes
      ? groupRes.seats
      : null,
    ...(group?.threshold !== undefined ? { groupThreshold: group.threshold } : {}),
    ...(group?.quotientThreshold !== undefined ? { groupQuotientThreshold: group.quotientThreshold } : {}),
    standing,
  };
}

function buildAggregateUnit(
  level: 'region' | 'nation',
  id: string,
  name: string,
  members: AtlasDistrictUnit[],
  isFptp: boolean,
  isParallelMixed: boolean,
  groupMatch: DistrictElectionResult['groups'][number] | undefined,
  country: string,
  config?: CountryDistricts,
  derivedSeats?: Record<string, number>,
): AtlasAggregateUnit {
  const seats: Record<string, number> = {};
  const votes: Record<string, number> = {};
  const rawVotes: Record<string, number> = {};
  const standing = new Set<string>();
  const nationSet = new Set<string>();

  let totalVotes = 0;
  let rawTotalVotes = 0;
  let hasAnyResult = false;

  for (const m of members) {
    if (m.nation) nationSet.add(m.nation);
    for (const key of m.standing) standing.add(key);
    if (!m.hasResult) continue;
    hasAnyResult = true;

    totalVotes += m.totalVotes;
    rawTotalVotes += m.rawTotalVotes;
    for (const [k, s] of Object.entries(m.shares)) {
      votes[k] = (votes[k] ?? 0) + (m.totalVotes * s) / 100;
    }
    for (const [k, s] of Object.entries(m.rawShares)) {
      rawVotes[k] = (rawVotes[k] ?? 0) + (m.rawTotalVotes * s) / 100;
    }
    if (isFptp) {
      for (const [key, count] of Object.entries(m.winnerSeatCounts)) {
        if (count > 0) seats[key] = (seats[key] ?? 0) + count;
      }
    }
  }

  // PR groups use official groupResult.seats; pure FPTP/block never reads
  // groups[].seats. Parallel mixed adds the separate PR tier on top of district
  // winners; district PR replaces the local leaders with the group allocation.
  const addGroupSeats = (source: Record<string, number> | undefined, add: boolean) => {
    if (!source) return;
    for (const [k, count] of Object.entries(source)) {
      if (count > 0) seats[k] = add ? (seats[k] ?? 0) + count : count;
    }
  };
  if (isParallelMixed) {
    // National-pool/parallel mixed PR seats belong to the PR-tier groups, not
    // to smaller nation aggregates (for example Mexico's states or Japan's
    // prefectures): only the matching region group adds its PR seats on top of
    // district winners.
    if (groupMatch) {
      addGroupSeats(groupMatch.seats, true);
    } else if (derivedSeats) {
      addGroupSeats(derivedSeats, true);
    }
  } else if (!isFptp) {
    if (groupMatch) {
      addGroupSeats(groupMatch.seats, false);
    } else if (derivedSeats) {
      addGroupSeats(derivedSeats, false);
    } else {
      // Composite regions/nations without a single matching group sum their
      // members' distinct group allocations (one group per province, etc.).
      // Skip groups that extend beyond these members: a nationwide party-list
      // tier (Taiwan) or a regional PR block bigger than a prefecture/county
      // must not be credited to every sub-area.
      const memberIds = new Set(members.map(member => member.id));
      const countedGroups = new Set<string>();
      const combined: Record<string, number> = {};
      for (const m of members) {
        if (!m.hasResult || !m.groupId || !m.groupSeats || countedGroups.has(m.groupId)) continue;
        const groupDef = config?.groups.find(group => group.id === m.groupId);
        if (groupDef && !groupDef.districtIds.every(id => memberIds.has(id))) continue;
        countedGroups.add(m.groupId);
        for (const [k, count] of Object.entries(m.groupSeats)) {
          if (count > 0) combined[k] = (combined[k] ?? 0) + count;
        }
      }
      addGroupSeats(combined, false);
    }
  }

  const shares: Record<string, number> = {};
  const rawShares: Record<string, number> = {};
  if (totalVotes > 0) {
    for (const [k, v] of Object.entries(votes)) {
      if (v > 0) shares[k] = (v / totalVotes) * 100;
    }
  }
  if (rawTotalVotes > 0) {
    for (const [k, v] of Object.entries(rawVotes)) {
      if (v > 0) rawShares[k] = (v / rawTotalVotes) * 100;
    }
  }

  const voteOrder = Object.entries(shares)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
  const voteLeaderId = voteOrder[0]?.[0] ?? null;
  const runnerUpId = voteOrder[1]?.[0] ?? null;
  const lead = voteLeaderId && runnerUpId
    ? Math.max(0, (shares[voteLeaderId] ?? 0) - (shares[runnerUpId] ?? 0))
    : voteLeaderId ? 100 : 0;

  const totalSeats = Object.values(seats).reduce((sum, n) => sum + n, 0);
  const seatLeaderId = topSeatLeader(seats, votes) ?? voteLeaderId;
  const override = country === 'UK' && level === 'region' ? UK_REGION_OVERRIDES[name] : undefined;

  return {
    level,
    id,
    name,
    displayLabel: override?.label ?? name,
    members,
    anchor: override ? { x: override.x, y: override.y } : weightedCentroid(members),
    bbox: mergeBounds(members.map(m => m.bbox)),
    hasResult: hasAnyResult && !!seatLeaderId,
    seats,
    totalSeats,
    seatLeaderId: hasAnyResult ? seatLeaderId : null,
    votes,
    rawVotes,
    totalVotes,
    rawTotalVotes,
    shares,
    rawShares,
    voteLeaderId,
    runnerUpId,
    lead,
    standing,
    nations: [...nationSet],
  };
}

export function buildAtlasModel(
  state: GameState,
  options?: { liveDistrictBlocs?: Record<string, Record<string, number>> },
): AtlasModel | null {
  const result = state.districtResults;
  if (!result) return null;
  const config = getCountryDistrictsForMode(state.country, result.mode);
  if (!config) return null;

  const isParallelMixed = result.mode === 'parallel-mixed';
  const prRegionNoun = config.parallelMixed?.prRegionNoun
    ?? (state.country === 'MEXICO' ? 'PR circumscription' : 'PR block');
  const isBlockMode = result.mode === 'district-block';
  // A block-vote config whose divisions all elect one seat by plurality is
  // functionally a First Past the Post map (for example USA's 50-state Senate).
  const isBlockVote = isBlockMode
    && config.districts.some(district => districtSeatsAtStake(district) > 1 || district.method === 'pr');
  const mixedMember = result.mode === 'mixed-member-pr';
  const isSemiLinked = result.mode === 'semi-linked-mixed';
  const isCompensatoryPr = result.mode === 'compensatory-pr';
  const isLeveling = result.mode === 'district-pr' && !!config.leveling;
  const isEstonian = result.mode === 'district-pr' && !!config.estonian;
  const isFptp = result.mode === 'district-fptp' || isBlockMode || isParallelMixed || isSemiLinked;
  const hasSntv = config.districts.some(district => district.method === 'sntv');
  const prNationalList = isParallelMixed && config.groups.length === 1
    && config.groups[0].districtIds.length === config.districts.length;
  const nationalList = isNationalListMode(state.country, result.mode);
  const nationalListThreshold = nationalList ? config.groups[0]?.threshold : undefined;
  const resultById = new Map(result.districts.map(d => [d.districtId, d]));
  const groupByDistrict = new Map<string, DistrictGroup>();
  for (const group of config.groups) {
    for (const districtId of group.districtIds) groupByDistrict.set(districtId, group);
  }
  const groupResultById = new Map(result.groups.map(g => [g.groupId, g]));
  const groupResultByName = new Map<string, DistrictElectionResult['groups'][number]>();
  for (const g of config.groups) {
    const gr = groupResultById.get(g.id);
    if (gr) groupResultByName.set(normalizeText(g.name), gr);
  }

  const districts = config.districts.map(def =>
    buildDistrictUnit(def, result, resultById, groupByDistrict, groupResultById, state.candidates, nationalList, config, mixedMember, options?.liveDistrictBlocs),
  );
  const districtMap = new Map(districts.map(d => [d.id, d]));
  const bounds = mergeBounds(districts.map(d => d.bbox));
  const hasRawVotes = result.districts.some(d => !!d.rawVotes);

  // Derive available detail levels generically from data.
  const regionGroups = new Map<string, AtlasDistrictUnit[]>();
  const nationGroups = new Map<string, AtlasDistrictUnit[]>();
  for (const d of districts) {
    if (d.region) {
      const list = regionGroups.get(d.region) ?? [];
      list.push(d);
      regionGroups.set(d.region, list);
    }
    if (d.nation) {
      const list = nationGroups.get(d.nation) ?? [];
      list.push(d);
      nationGroups.set(d.nation, list);
    }
  }

  const levels: AtlasDetailLevel[] = ['district'];
  const regions: AtlasAggregateUnit[] = [];
  const derivedSeatsFor = (members: AtlasDistrictUnit[]): Record<string, number> | undefined => {
    if (mixedMember && config.mixedMember?.regionalLists === false) {
      // New Zealand MMP has one nationwide list; region aggregates show the
      // electorate seats won inside the region, not a regional list share.
      const electorateSeats: Record<string, number> = {};
      for (const member of members) {
        for (const [key, count] of Object.entries(member.winnerSeatCounts)) {
          if (count > 0) electorateSeats[key] = (electorateSeats[key] ?? 0) + count;
        }
      }
      return Object.keys(electorateSeats).length ? electorateSeats : undefined;
    }
    const memberIds = new Set(members.map(member => member.id));
    const seats: Record<string, number> = {};
    for (const group of config.groups) {
      if (!group.districtIds.length || !group.districtIds.every(id => memberIds.has(id))) continue;
      const groupRes = groupResultById.get(group.id);
      if (!groupRes) continue;
      for (const [key, count] of Object.entries(groupRes.seats)) {
        if (count > 0) seats[key] = (seats[key] ?? 0) + count;
      }
    }
    return Object.keys(seats).length ? seats : undefined;
  };
  if (regionGroups.size >= 2) {
    levels.push('region');
    for (const [regionName, members] of regionGroups.entries()) {
      const groupMatch = groupResultByName.get(normalizeText(regionName));
      regions.push(buildAggregateUnit('region', regionName, regionName, members, isFptp, isParallelMixed, groupMatch, state.country, config,
        groupMatch ? undefined : derivedSeatsFor(members)));
    }
    regions.sort((a, b) => a.name.localeCompare(b.name));
  }
  const regionMap = new Map(regions.map(r => [r.id, r]));

  const nations: AtlasAggregateUnit[] = [];
  if (nationGroups.size >= 2) {
    levels.push('nation');
    for (const [nationName, members] of nationGroups.entries()) {
      nations.push(buildAggregateUnit('nation', nationName, nationName, members, isFptp, isParallelMixed, undefined, state.country, config));
    }
    if (state.country === 'UK') {
      nations.sort((a, b) => {
        const ia = UK_NATION_ORDER.indexOf(a.name);
        const ib = UK_NATION_ORDER.indexOf(b.name);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.name.localeCompare(b.name);
      });
    } else {
      nations.sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  const nationMap = new Map(nations.map(n => [n.id, n]));

  const unitOverrides = config.unitWords ?? ATLAS_UNIT_LABELS[state.country] ?? {};
  const unitWords: Record<AtlasDetailLevel, AtlasUnitWords> = {
    district: unitOverrides.district ?? DEFAULT_UNIT_WORDS.district,
    region: unitOverrides.region ?? DEFAULT_UNIT_WORDS.region,
    nation: unitOverrides.nation ?? DEFAULT_UNIT_WORDS.nation,
  };


  // Label anchors with priority ordering.
  const regionAnchors: AtlasLabelAnchor[] = regions.map(r => {
    const idx = state.country === 'UK' ? UK_REGION_PRIORITY.indexOf(r.name) : -1;
    return {
      id: r.id,
      name: r.name,
      label: r.displayLabel,
      x: r.anchor.x,
      y: r.anchor.y,
      priority: idx === -1 ? 50 : idx,
    };
  }).sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  const nationAnchors: AtlasLabelAnchor[] = nations.map((n, idx) => ({
    id: n.id,
    name: n.name,
    label: n.name,
    x: n.anchor.x,
    y: n.anchor.y,
    priority: idx,
  }));

  const byWeight = [...districts].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));

  // Parties & standings.
  const rankedResults = [...state.pollResults].sort(comparePollResults);
  const mandateRanked = sortResultsByMandate(state.pollResults);
  const pollById = new Map(state.pollResults.map(r => [r.candidate.id, r]));

  const totalVotes = rankedResults.reduce((sum, r) => sum + r.votes, 0);
  const turnoutPct = state.countryData.pop ? (totalVotes / state.countryData.pop) * 100 : 0;
  const scale = state.countryData.scale || 1;
  const tierLabels: AtlasModel['tierLabels'] = isLeveling
    ? (config.leveling?.tierLabels ?? { first: 'District', second: 'Leveling' })
    : isEstonian
      ? (config.estonian?.tierLabels ?? { first: 'District', second: 'Compensation' })
    : result.mode === 'mixed-member-pr' || result.mode === 'semi-linked-mixed'
    ? { first: result.mode === 'mixed-member-pr' && config.mixedMember?.regionalLists === false ? 'Electorate' : 'Constituency', second: 'List' }
    : result.mode === 'parallel-mixed'
      ? (config.parallelMixed?.tierLabels ?? { first: 'District', second: 'PR' })
      : result.mode === 'compensatory-pr'
        ? { first: 'Regional', second: 'National' }
        : result.mode === 'district-pr' && config.listTier
          ? {
              first: config.listTier.labels?.first ?? 'Constituency',
              second: config.listTier.labels?.second ?? 'List',
            }
          : undefined;
  const tierSeatsByParty = new Map<string, { first: number; second: number }>();
  if (tierLabels) {
    const addTier = (source: Record<string, number> | undefined, slot: 'first' | 'second') => {
      for (const [key, value] of Object.entries(source ?? {})) {
        if (!Number.isFinite(value) || value <= 0) continue;
        const entry = tierSeatsByParty.get(key) ?? { first: 0, second: 0 };
        entry[slot] += Math.round(value);
        tierSeatsByParty.set(key, entry);
      }
    };
    if (result.mode === 'mixed-member-pr' || result.mode === 'semi-linked-mixed') {
      addTier(result.constituencySeatsByParty, 'first');
      addTier(result.listSeatsByParty, 'second');
    } else if (result.mode === 'parallel-mixed') {
      for (const district of result.districts) addTier(district.seats, 'first');
      for (const group of result.groups) addTier(group.seats, 'second');
    } else if (result.mode === 'compensatory-pr') {
      for (const group of result.groups) addTier(group.seats, 'first');
      addTier(result.nationalListSeatsByParty, 'second');
    } else if (isLeveling) {
      addTier(result.constituencySeatsByParty, 'first');
      addTier(result.levelingSeatsByParty, 'second');
    } else if (result.mode === 'district-pr' && config.listTier) {
      addTier(result.constituencySeatsByParty, 'first');
      addTier(result.listSeatsByParty, 'second');
    } else if (isEstonian) {
      addTier(result.constituencySeatsByParty, 'first');
      addTier(result.compensationSeatsByParty, 'second');
    }
  }
  // Same deterministic display-vote nudge as the old Briefing standings table,
  // so the Result tab shows the same vote totals as before the merge.
  const displayedVoteList = rankedResults.map(r => Math.round(r.votes * scale));
  for (let i = 1; i < rankedResults.length; i++) {
    const limit = Math.floor(Math.min(scale / 2, displayedVoteList[i] * 0.00005, displayedVoteList[i - 1] * 0.00005));
    if (!limit) continue;
    const offset = hashString(`${state.country}:${state.campaignTerm ?? 1}:${rankedResults[i].candidate.party}:${rankedResults[i].votes}`) % (limit * 2 + 1) - limit;
    displayedVoteList[i] += offset;
    displayedVoteList[i - 1] -= offset;
  }
  if (displayedVoteList.length) {
    displayedVoteList[0] += Math.round(totalVotes * scale) - displayedVoteList.reduce((sum, votes) => sum + votes, 0);
  }
  const displayedVotesByCandidateId = new Map(rankedResults.map((r, i) => [r.candidate.id, displayedVoteList[i]]));

  // Seat swing compares the result with the previous election when one is
  // recorded. On a fresh first term there is no earlier election, so the
  // opening-poll baseline (the opening allocation) stands in until the player
  // continues to a new term. Snap elections in later terms still have the last
  // election record.
  const sittingBaseline = !state.previousElection
    && state.sittingParliament
    && state.sittingParliament.mode !== 'national-pr'
    && state.sittingParliament.totalSeats === result.totalSeats
    && Object.keys(state.sittingParliament.seatsByParty).length > 0
    ? {
        seatsByParty: state.sittingParliament.seatsByParty,
        parties: state.sittingParliament.parties?.length
          ? state.sittingParliament.parties
          : Object.keys(state.sittingParliament.seatsByParty),
        mode: state.sittingParliament.mode,
        term: state.sittingParliament.term,
        ...(state.sittingParliament.districtHolders ? { districtHolders: state.sittingParliament.districtHolders } : {}),
      } satisfies PreviousElection
    : null;
  const previousElection = state.previousElection ?? sittingBaseline;
  const seatSwingLabel = state.previousElection
    ? 'last election'
    : state.sittingParliament?.openingBaseline ? 'opening-poll baseline' : 'opening election';
  const seatSwingShortLabel = state.previousElection ? 'last' : 'opening';
  const previousSeatsByParty = previousElection?.seatsByParty ?? {};
  const previousParties = new Set(previousElection?.parties ?? []);
  for (const party of Object.keys(previousSeatsByParty)) previousParties.add(party);

  const parties: AtlasPartyInfo[] = state.candidates.map(c => {
    const poll = pollById.get(c.id);
    const key = String(c.id);
    const seats = result.seatsByParty[key] ?? poll?.seats ?? 0;
    const voteShare = poll?.percentage ?? 0;
    const opening = state.initialPollResults[c.party];
    const inPreviousElection = !!previousElection && previousParties.has(c.party);
    const previousSeats = previousElection && inPreviousElection ? previousSeatsByParty[c.party] ?? 0 : undefined;
    return {
      id: c.id,
      key,
      party: c.party,
      short: shortPartyName(c.party),
      colour: c.colour || '#64748b',
      isPlayer: c.is_player,
      seats,
      voteShare,
      nationalVotes: poll?.votes ?? 0,
      displayedVotes: displayedVotesByCandidateId.get(c.id) ?? Math.round((poll?.votes ?? 0) * scale),
      opening,
      swing: opening === undefined ? undefined : voteShare - opening,
      previousSeats,
      seatChange: previousElection && inPreviousElection ? seats - (previousSeats ?? 0) : undefined,
      isNewParty: !!previousElection && !inPreviousElection,
      ...(tierLabels ? { tierSeats: tierSeatsByParty.get(key) ?? { first: 0, second: 0 } } : {}),
    };
  }).sort((a, b) => b.seats - a.seats || b.voteShare - a.voteShare || a.id - b.id);

  const partyMap = new Map(parties.map(p => [p.key, p]));
  const seatParties = parties.filter(p => p.seats > 0);
  const playerParty = parties.find(p => p.isPlayer) ?? null;

  const defaultSharePartyKey = playerParty && districts.some(d => d.standing.has(playerParty.key))
    ? playerParty.key
    : seatParties[0]?.key ?? parties[0]?.key ?? null;

  const totalSeats = result.totalSeats || seatParties.reduce((s, p) => s + p.seats, 0);
  const majoritySeats = Math.floor(totalSeats / 2) + 1;
  const thresholds = result.mode === 'district-pr' ? config.thresholds : undefined;
  const formatThreshold = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
  const compensatorySummary = isCompensatoryPr && config.compensatoryPr
    ? `${config.compensatoryPr.totalSeats} seats: ${config.groups.reduce((sum, group) => sum + group.seats, 0)} regional list seats by Droop quota and largest remainder + ${config.compensatoryPr.nationalListSeats} compensatory national list seats`
    : null;
  const levelingRules = isLeveling ? config.leveling : undefined;
  const levelingSummary = levelingRules
    ? (() => {
      const fixedSeats = config.groups.reduce((sum, group) => sum + group.seats, 0);
      const firstLabel = (levelingRules.tierLabels?.first ?? 'district').toLowerCase();
      const secondLabel = (levelingRules.tierLabels?.second ?? 'leveling').toLowerCase();
      const thresholdNote = `${formatThreshold(levelingRules.thresholdPercent)} national threshold${levelingRules.districtThresholdPercent !== undefined ? ` (or ${formatThreshold(levelingRules.districtThresholdPercent)} in a ${unitWords.district.one} for fixed seats only)` : ''}${levelingRules.constituencyWinQualifies ? ' (constituency winners also qualify)' : ''}`;
      if (levelingRules.nationalAllocation === 'hare-largest-remainder') {
        const fixedMethod = config.groups.every(group => group.allocation === 'd-hondt')
          ? 'D’Hondt'
          : `modified Sainte-Laguë (first divisor ${levelingRules.firstDivisor})`;
        const placementNote = levelingRules.placement === 'danish-regions'
          ? '; leveling seats placed across regions by Sainte-Laguë (1-3-5) and districts by Danish divisors (1-4-7)'
          : '';
        return `${levelingRules.totalSeats} seats: ${fixedSeats} ${firstLabel} seats + ${levelingRules.levelingSeats} ${secondLabel} seats; ${thresholdNote}; Hare quota / largest remainder national allocation (${fixedSeats} ${firstLabel} seats by ${fixedMethod})${placementNote}.`;
      }
      return `${levelingRules.totalSeats} seats: ${fixedSeats} ${firstLabel} seats + ${levelingRules.levelingSeats} ${secondLabel} seats; ${thresholdNote}; modified Sainte-Laguë (first divisor ${levelingRules.firstDivisor}).`;
    })()
    : null;
  const estonianRules = isEstonian ? config.estonian : undefined;
  const estonianSummary = estonianRules
    ? (() => {
      const apportionedSeats = config.groups.reduce((sum, group) => sum + group.seats, 0);
      const firstLabel = (estonianRules.tierLabels?.first ?? 'district').toLowerCase();
      const secondLabel = (estonianRules.tierLabels?.second ?? 'compensation').toLowerCase();
      return `${estonianRules.totalSeats} seats: ${apportionedSeats} seats apportioned across ${config.groups.length} ${unitWords.district.many}; parties at or above ${formatThreshold(estonianRules.thresholdPercent)} nationally win ${firstLabel} seats by simple quota plus one when the remainder reaches ${formatThreshold(estonianRules.districtQuotaRemainderPercent)} of the quota; remaining ${secondLabel} mandates use modified D’Hondt divisors 1, 2^${estonianRules.divisorExponent}, 3^${estonianRules.divisorExponent}… skipping district seats already won.`;
    })()
    : null;
  const thresholdSummary = thresholds
    ? `National threshold: ${formatThreshold(thresholds.party)} for parties${thresholds.coalition !== undefined
      ? ` · ${formatThreshold(thresholds.coalition)} for coalitions` : ''}`
    : estonianRules
      ? `National threshold: ${formatThreshold(estonianRules.thresholdPercent)} of valid votes`
    : isParallelMixed && config.groups.some(group => group.threshold !== undefined)
      ? `Party-list threshold: ${config.groups.filter(group => group.threshold !== undefined)
        .map(group => formatThreshold(group.threshold as number)).join(' / ')} of valid votes`
      : null;

  const coalitionComplete = state.coalitionState?.negotiationPhase === 'complete';
  const topMandateParty = mandateRanked[0]?.candidate.party ?? '';
  const needsTalks = !coalitionComplete && mandateShareForParties(state.pollResults, [topMandateParty]) <= MAJORITY_THRESHOLD;

  // Computed key seats / areas (deduplicated, election-night priority).
  const highlights = computeHighlights(
    districts,
    partyMap,
    playerParty?.key ?? null,
    isFptp,
    mixedMember,
    previousElection?.districtHolders,
  );

  // Search index across all available detail levels.
  const searchItems: AtlasSearchItem[] = [];
  for (const d of districts) {
    searchItems.push({
      id: d.id,
      name: d.name,
      norm: normalizeText(d.name),
      level: 'district',
      meta: d.kind ?? d.region ?? d.nation ?? unitWords.district.label,
    });
  }
  for (const r of regions) {
    searchItems.push({
      id: r.id,
      name: r.name,
      norm: normalizeText(r.name),
      level: 'region',
      meta: `Region · ${r.members.length} ${r.members.length === 1 ? unitWords.district.one : unitWords.district.many}`,
    });
  }
  for (const n of nations) {
    searchItems.push({
      id: n.id,
      name: n.name,
      norm: normalizeText(n.name),
      level: 'nation',
      meta: `Nation · ${n.members.length} ${n.members.length === 1 ? unitWords.district.one : unitWords.district.many}`,
    });
  }

  const singleDistrictGroups = config.groups.length > 0
    && config.groups.every(group => group.districtIds.length === 1);
  const seatAllocationLevel: 'district' | 'region' = !singleDistrictGroups && levels.includes('region')
    ? 'region' : 'district';

  return {
    country: state.country,
    countryTitle: displayCountryName(state.country),
    config,
    result,
    mode: result.mode,
    isFptp,
    isBlockVote,
    isParallelMixed,
    prRegionNoun,
    isSemiLinked,
    prNationalList,
    hasSntv,
    mixedMember,
    isCompensatoryPr,
    isLeveling,
    levelingSummary,
    isEstonian,
    estonianSummary,
    compensatorySummary,
    nationalList,
    nationalListThreshold,
    seatAllocationLevel,
    hasRawVotes,
    bounds,
    districts,
    districtMap,
    regions,
    regionMap,
    nations,
    nationMap,
    levels,
    unitWords,
    regionAnchors,
    nationAnchors,
    byWeight,
    parties,
    partyMap,
    seatParties,
    playerParty,
    defaultSharePartyKey,
    totalSeats,
    majoritySeats,
    needsTalks,
    thresholdSummary,
    ...(tierLabels ? { tierLabels } : {}),
    scale,
    rankedResults,
    mandateRanked,
    totalVotes,
    turnoutPct,
    previousElection,
    seatSwingLabel,
    seatSwingShortLabel,
    highlights,
    searchItems,
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function minBy<T>(arr: T[], fn: (item: T) => number): T | null {
  let best: T | null = null;
  let bestVal = Infinity;
  for (const item of arr) {
    const val = fn(item);
    if (val < bestVal) {
      best = item;
      bestVal = val;
    }
  }
  return best;
}

function maxBy<T>(arr: T[], fn: (item: T) => number): T | null {
  let best: T | null = null;
  let bestVal = -Infinity;
  for (const item of arr) {
    const val = fn(item);
    if (val > bestVal) {
      best = item;
      bestVal = val;
    }
  }
  return best;
}

function computeHighlights(
  districts: AtlasDistrictUnit[],
  partyMap: Map<string, AtlasPartyInfo>,
  playerKey: string | null,
  isFptp: boolean,
  mixedMember: boolean,
  previousHolders?: Record<string, string>,
): AtlasHighlight[] {
  const raceMode = isFptp || mixedMember;
  const valid = districts.filter(d => d.hasResult && d.winnerId && d.runnerUpId && d.leaderId);
  const out: AtlasHighlight[] = [];
  const used = new Set<string>();
  const partyByName = new Map([...partyMap.values()].map(party => [party.party, party]));
  const shortForName = (name: string) => partyByName.get(name)?.short ?? name;

  const push = (item: AtlasHighlight) => {
    if (used.has(item.id) || out.length >= 4) return;
    used.add(item.id);
    out.push(item);
  };

  // 1. Key gain / flip (FPTP & mixed modes when a prior holder map exists)
  if (raceMode && previousHolders) {
    const flips = valid.filter(d => {
      const prev = previousHolders[d.id];
      const winner = d.winnerId ? partyMap.get(d.winnerId) : undefined;
      return Boolean(prev && winner && prev !== winner.party);
    });
    const playerGains = playerKey ? flips.filter(d => d.winnerId === playerKey) : [];
    const featuredFlip = playerGains.length
      ? maxBy(playerGains, d => d.lead)
      : maxBy(flips, d => d.lead);
    if (featuredFlip && featuredFlip.winnerId) {
      const winner = partyMap.get(featuredFlip.winnerId);
      const prevName = previousHolders[featuredFlip.id];
      if (winner && prevName) {
        const tag = featuredFlip.winnerId === playerKey ? 'Your gain' : 'Gain';
        const meta = `${winner.short} from ${shortForName(prevName)}`;
        const stat = `+${leadText(featuredFlip.lead)} pts`;
        push({
          id: featuredFlip.id,
          tag,
          name: featuredFlip.name,
          stat,
          colour: winner.colour,
          title: `${tag}: ${featuredFlip.name}`,
          meta,
        });
      }
    }
  }

  // 2. Closest race overall (unused seat)
  const closest = minBy(valid.filter(d => !used.has(d.id)), d => d.lead);
  if (closest && closest.leaderId && closest.runnerUpId) {
    const leader = partyMap.get(closest.leaderId);
    const ru = partyMap.get(closest.runnerUpId);
    const tag = 'Closest';
    const meta = leader && ru ? `${leader.short} over ${ru.short}` : 'Tightest margin';
    const stat = `+${leadText(closest.lead)} pts`;
    push({
      id: closest.id,
      tag,
      name: closest.name,
      stat,
      colour: leader?.colour,
      title: `${tag}: ${closest.name}`,
      meta,
    });
  }

  // 3. Player's narrowest loss (near miss) — actionable even when player wins many seats
  if (playerKey) {
    const player = partyMap.get(playerKey);
    const runnerUpRaces = valid.filter(d => !used.has(d.id) && d.runnerUpId === playerKey);
    const nearMiss = minBy(runnerUpRaces, d => d.lead);
    if (nearMiss && nearMiss.leaderId) {
      const winner = partyMap.get(nearMiss.leaderId);
      const tag = 'Near miss';
      const meta = winner ? `Behind ${winner.short}` : 'Narrow second';
      const stat = `−${leadText(nearMiss.lead)} pts`;
      push({
        id: nearMiss.id,
        tag,
        name: nearMiss.name,
        stat,
        colour: winner?.colour,
        title: `${tag}: ${nearMiss.name}`,
        meta,
      });
    } else if (player) {
      // Fallback: player's closest win if they had no runner-up races
      const playerWins = valid.filter(d => !used.has(d.id) && (raceMode ? d.winnerId : d.leaderId) === playerKey);
      const closestWin = minBy(playerWins, d => d.lead);
      if (closestWin && closestWin.runnerUpId) {
        const ru = partyMap.get(closestWin.runnerUpId);
        const tag = 'Closest win';
        const meta = ru ? `Over ${ru.short}` : 'Narrow hold';
        const stat = `+${leadText(closestWin.lead)} pts`;
        push({
          id: closestWin.id,
          tag,
          name: closestWin.name,
          stat,
          colour: player.colour,
          title: `${tag}: ${closestWin.name}`,
          meta,
        });
      }
    }

    // 4. Player's stronghold (highest vote share, unused)
    const standing = districts.filter(d => d.hasResult && !used.has(d.id) && d.standing.has(playerKey));
    const playerBest = player ? maxBy(standing, d => d.shares[playerKey] ?? 0) : null;
    if (player && playerBest) {
      const share = (playerBest.shares[playerKey] ?? 0).toFixed(1);
      push({
        id: playerBest.id,
        tag: 'Stronghold',
        name: playerBest.name,
        stat: `${share}%`,
        colour: player.colour,
        title: `Stronghold: ${playerBest.name}`,
        meta: `${player.short} best`,
      });
    }
  }

  // Fallback slot if fewer than 4 unique highlights: widest margin overall
  if (out.length < 4) {
    const safest = maxBy(valid.filter(d => !used.has(d.id)), d => d.lead);
    if (safest && safest.leaderId) {
      const leader = partyMap.get(safest.leaderId);
      const share = (safest.shares[safest.leaderId] ?? 0).toFixed(1);
      push({
        id: safest.id,
        tag: 'Safest',
        name: safest.name,
        stat: `${share}%`,
        colour: leader?.colour,
        title: `Safest: ${safest.name}`,
        meta: leader ? `${leader.short} +${safest.lead.toFixed(0)} pts` : `+${safest.lead.toFixed(0)} pts`,
      });
    }
  }

  return out;
}

export function unitsForLevel(model: AtlasModel, level: AtlasDetailLevel): AtlasUnit[] {
  if (level === 'district') return model.districts;
  if (level === 'region') return model.regions;
  return model.nations;
}

export function unitById(model: AtlasModel, level: AtlasDetailLevel, id: string | null): AtlasUnit | null {
  if (!id) return null;
  if (level === 'district') return model.districtMap.get(id) ?? null;
  if (level === 'region') return model.regionMap.get(id) ?? null;
  return model.nationMap.get(id) ?? null;
}

export function memberPaths(model: AtlasModel, level: AtlasDetailLevel, id: string | null): string[] {
  const unit = unitById(model, level, id);
  if (!unit) return [];
  if (unit.level === 'district') return [unit.path];
  return unit.members.map(m => m.path);
}

export function firstChoiceShare(unit: AtlasUnit, partyKey: string): number | null {
  if (!unit.hasResult) return null;
  if (!unit.standing.has(partyKey)) return null;
  return unit.rawShares[partyKey] ?? 0;
}

export function computeShareScale(model: AtlasModel, level: AtlasDetailLevel, partyKey: string | null): number {
  if (!partyKey) return 50;
  let max = 0;
  for (const unit of unitsForLevel(model, level)) {
    const val = firstChoiceShare(unit, partyKey);
    if (val !== null && val > max) max = val;
  }
  return Math.max(50, Math.ceil(max / 25) * 25);
}

export function ticksForShareScale(scale: number): string[] {
  const step = scale / 3;
  return [0, 1, 2, 3].map(i => String(Math.round(step * i)));
}

export function fillForUnit(
  unit: AtlasUnit,
  mode: AtlasColorMode,
  partyKey: string | null,
  shareScale: number,
  partyMap: Map<string, AtlasPartyInfo>,
  isDark: boolean,
): string {
  const paper = isDark ? PAPER_RGB_DARK : PAPER_RGB_LIGHT;
  const inkRamp = isDark ? INK_RAMP_DARK : INK_RAMP_LIGHT;
  if (!unit.hasResult) return 'url(#atlas-hatch)';

  if (mode === 'winner') {
    const leaderKey = unit.level === 'district' ? unit.winnerId : unit.seatLeaderId;
    const info = leaderKey ? partyMap.get(leaderKey) : undefined;
    if (!info) return 'url(#atlas-hatch)';
    const t = 0.5 + 0.5 * clamp(unit.lead / LEAD_MAX, 0, 1);
    return rgbCss(mixRgb(paper, hexToRgb(info.colour), t));
  }

  if (mode === 'share') {
    if (!partyKey) return 'url(#atlas-hatch)';
    const info = partyMap.get(partyKey);
    if (!info) return 'url(#atlas-hatch)';
    const share = firstChoiceShare(unit, partyKey);
    if (share === null) return 'url(#atlas-hatch)';
    const t = 0.08 + 0.92 * clamp(share / Math.max(1, shareScale), 0, 1);
    return rgbCss(mixRgb(paper, hexToRgb(info.colour), t));
  }

  // Lead mode: single ink ramp.
  const t = 0.08 + 0.92 * clamp(unit.lead / LEAD_MAX, 0, 1);
  return rgbCss(mixRgb(paper, inkRamp, t));
}

export function findNeighborUnit(
  units: AtlasUnit[],
  currentId: string | null,
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
  fallbackCenter: AtlasPoint,
): AtlasUnit | null {
  if (!units.length) return null;
  const current = currentId ? units.find(u => u.id === currentId) : null;
  const origin = current ? current.anchor : fallbackCenter;
  const dxDir = direction === 'ArrowRight' ? 1 : direction === 'ArrowLeft' ? -1 : 0;
  const dyDir = direction === 'ArrowDown' ? 1 : direction === 'ArrowUp' ? -1 : 0;

  let best: AtlasUnit | null = null;
  let bestScore = Infinity;

  for (const unit of units) {
    if (current && unit.id === current.id) continue;
    const vx = unit.anchor.x - origin.x;
    const vy = unit.anchor.y - origin.y;
    const forward = vx * dxDir + vy * dyDir;
    if (forward <= 0.05) continue;
    const perp = Math.abs(vx * dyDir - vy * dxDir);
    const score = forward + 2.4 * perp;
    if (score < bestScore) {
      bestScore = score;
      best = unit;
    }
  }

  if (best) return best;
  if (!current) {
    return minBy(units, u => Math.hypot(u.anchor.x - fallbackCenter.x, u.anchor.y - fallbackCenter.y));
  }
  return current;
}

export function filterSearchItems(model: AtlasModel, query: string): {
  districts: AtlasSearchItem[];
  regions: AtlasSearchItem[];
  nations: AtlasSearchItem[];
  flat: AtlasSearchItem[];
} {
  const q = normalizeText(query);
  if (!q) return { districts: [], regions: [], nations: [], flat: [] };

  const score = (item: AtlasSearchItem) => (item.norm.startsWith(q) ? 0 : 1);
  const matching = model.searchItems.filter(item => item.norm.includes(q));

  const districts = matching
    .filter(item => item.level === 'district')
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
    .slice(0, 8);
  const regions = matching
    .filter(item => item.level === 'region')
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
    .slice(0, 4);
  const nations = matching
    .filter(item => item.level === 'nation')
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
    .slice(0, 3);

  return {
    districts,
    regions,
    nations,
    flat: [...districts, ...regions, ...nations],
  };
}
