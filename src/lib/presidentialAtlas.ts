import type { Candidate, GameState, PollResult, PresidentialDistrictBreakdown, PresidentialRegionBreakdown, PresidentialResultRow, PresidentialStateBreakdown } from '@/types/game';
import type { CountryDistricts, DistrictDefinition } from '@/types/districts';
import {
  getCountryDistricts,
  getPresidentialDistrictConfig,
  presidentialDistrictUnitKey,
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
  type AtlasPresidentialInfo,
} from '@/lib/resultsAtlas';

export type PresidentialBreakdown = PresidentialStateBreakdown | PresidentialRegionBreakdown;

export interface PresidentialAtlasInput {
  country: string;
  breakdown: PresidentialBreakdown;
  rows: readonly PresidentialResultRow[];
  candidates: readonly Candidate[];
  countryData?: GameState['countryData'];
  pollResults?: readonly PollResult[];
  /** Live voter-bloc shares by local district id (overrides curated baseline profiles). */
  liveDistrictBlocs?: Record<string, Record<string, number>>;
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

function addShares(target: Record<string, number>, source: Record<string, number>, weight: number) {
  for (const [id, share] of Object.entries(source)) {
    if (!Number.isFinite(share) || share <= 0) continue;
    target[id] = (target[id] ?? 0) + share * weight;
  }
}

function weightedBlocs(
  members: readonly DistrictDefinition[],
  sourceFor: (member: DistrictDefinition) => Record<string, number>,
): Record<string, number> {
  const totals: Record<string, number> = {};
  let weightSum = 0;
  for (const member of members) {
    const weight = Number.isFinite(member.weight) && member.weight > 0 ? member.weight : 1;
    weightSum += weight;
    addShares(totals, sourceFor(member), weight);
  }
  if (weightSum <= 0) return {};
  return Object.fromEntries(Object.entries(totals).map(([id, value]) => [id, value / weightSum]));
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

function presidentialInfoFor(
  config: CountryDistricts,
  breakdown: PresidentialBreakdown,
): AtlasPresidentialInfo {
  if ('unit' in breakdown) {
    if (breakdown.unit === 'state-delegations') {
      const total = breakdown.totalUnits || Object.keys(breakdown.leaders).length;
      return {
        kind: 'state-delegations',
        metric: { one: 'state delegation', many: 'state delegations' },
        metricTotal: total,
        metricMajority: breakdown.majorityUnits || Math.floor(total / 2) + 1,
      };
    }
    return {
      kind: 'electoral-college',
      metric: { one: 'electoral vote', many: 'electoral votes' },
      metricTotal: breakdown.totalUnits,
      metricMajority: breakdown.majorityUnits,
    };
  }
  const labels = config.presidentialUnitLabels ?? { one: 'region', many: 'regions' };
  return {
    kind: 'regional',
    metric: labels,
  };
}

/**
 * Adapt a presidential state/region breakdown into the shared interactive
 * Atlas map model. One map unit is created per presidential unit; multi-district
 * units combine their geometry into one selectable path and aggregate local
 * blocs by population weight (or live district voter blocs when supplied).
 *
 * Presidential map units are not parliamentary seats: the model is marked
 * `presidential`, carries its own award metric (electoral votes, state
 * delegations or map units), and leaves seat-only fields empty.
 */
export function buildPresidentialAtlasModel(input: PresidentialAtlasInput): AtlasModel | null {
  const { country, breakdown, rows, candidates } = input;
  const config = getCountryDistricts(country);
  if (!config?.districts?.length) return null;
  const presidential = presidentialInfoFor(config, breakdown);
  const localConfig = getPresidentialDistrictConfig(country) ?? config;
  const localMembersByUnit = new Map<string, DistrictDefinition[]>();
  for (const district of localConfig.districts) {
    const unitKey = presidentialDistrictUnitKey(district, localConfig);
    if (!unitKey) continue;
    const list = localMembersByUnit.get(unitKey) ?? [];
    list.push(district);
    localMembersByUnit.set(unitKey, list);
  }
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
  const localDistricts = breakdown.districts ?? [];
  const standingIds = new Set(rows.map(row => String(row.candidateId)));
  for (const shares of Object.values(breakdown.shares)) {
    for (const id of Object.keys(shares)) standingIds.add(id);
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
    const localMembers = localMembersByUnit.get(key) ?? members;
    const liveMembers = input.liveDistrictBlocs
      ? localMembers.filter(member => input.liveDistrictBlocs?.[member.id])
      : [];
    const blocs = liveMembers.length
      ? weightedBlocs(localMembers, member => input.liveDistrictBlocs?.[member.id] ?? member.blocs ?? {})
      : weightedBlocs(members, member => member.blocs ?? {});
    const weight = members.reduce((sum, member) => sum + (Number.isFinite(member.weight) && member.weight > 0 ? member.weight : 1), 0);
    const unitDistricts = localDistricts.filter(district => district.unitKey === key);
    const totalVotes = unitDistricts.reduce((sum, district) => sum + district.totalVotes, 0);
    const metricValue = 'unit' in breakdown
      ? (breakdown.unit === 'state-delegations' ? 1 : breakdown.electoralVotes[key] ?? 0)
      : 1;
    districts.push({
      level: 'district',
      id: key,
      name: presidentialMapUnitLabel(config, key),
      method: 'presidential',
      seatsAtStake: 0,
      winnerSeats: 0,
      winnerIds: [],
      winnerSeatCounts: {},
      weight,
      path,
      anchor: weightedAnchor(members),
      bbox: atlasPathBounds(path),
      blocs,
      hasResult: !!leaderId && leaderId !== null,
      totalVotes,
      rawTotalVotes: totalVotes,
      shares,
      rawShares: shares,
      order,
      winnerId: leaderId,
      firstVoteWinnerId: null,
      leaderId,
      runnerUpId,
      lead: leaderId ? Math.max(0, leaderShare - runnerUpShare) : 0,
      squeezed: [],
      race: [],
      groupSeats: null,
      standing: new Set(standingIds),
      metricValue,
    });
  }

  if (!districts.length) return null;
  districts.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  const bounds = mergeBounds(districts.map(district => district.bbox));

  const parties: AtlasPartyInfo[] = rows.map(row => {
    const key = String(row.candidateId);
    const seeded = input.pollResults?.find(result => result.candidate.id === row.candidateId);
    const unitsWon = unitsWonByCandidate.get(key) ?? row.statesWon ?? 0;
    const metricValue = presidential.kind === 'electoral-college'
      ? row.electoralVotes ?? unitsWon
      : unitsWon;
    return {
      id: row.candidateId,
      key,
      party: row.party,
      short: row.leader,
      colour: row.colour || '#64748b',
      isPlayer: row.isPlayer,
      seats: 0,
      metricValue,
      voteShare: row.percentage,
      nationalVotes: row.votes,
      displayedVotes: seeded?.votes ?? row.votes,
      isNewParty: false,
    };
  });
  const partyMap = new Map(parties.map(party => [party.key, party]));
  const metricWinners = parties
    .filter(party => (party.metricValue ?? 0) > 0)
    .sort((a, b) => (b.metricValue ?? 0) - (a.metricValue ?? 0) || b.voteShare - a.voteShare || a.id - b.id);
  const seatParties = metricWinners.length ? metricWinners : [...parties].sort((a, b) =>
    b.voteShare - a.voteShare || a.id - b.id);
  const topVote = [...rows].sort((a, b) => b.percentage - a.percentage || a.candidateId - b.candidateId)[0];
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
    mode: 'presidential',
    presidential,
    isFptp: false,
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
    hasRawVotes: districts.some(district => district.totalVotes > 0),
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
    totalSeats: 0,
    majoritySeats: 0,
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
