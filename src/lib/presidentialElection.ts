import type {
  BlocStatistics,
  Candidate,
  Country,
  GameState,
  PollResult,
  PresidentialElectionState,
  PresidentialRegionBreakdown,
  PresidentialResultRow,
  PresidentialRoundResult,
} from '@/types/game';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { cloneCandidate, conductPoll } from '@/lib/gameEngine';
import { getCountryDistricts } from '@/lib/districts';

/** Countries currently offering the standalone presidential campaign type. */
export const PRESIDENTIAL_COUNTRIES = ['FRANCE'] as const;

export function supportsPresidentialCampaign(country: string): boolean {
  return (PRESIDENTIAL_COUNTRIES as readonly string[]).includes(country);
}

export function isPresidentialCampaign(state: Pick<GameState, 'campaignType'>): boolean {
  return state.campaignType === 'presidential';
}

export function toPresidentialResultRows(results: PollResult[]): PresidentialResultRow[] {
  return [...results]
    .sort((a, b) => b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id)
    .map(result => ({
      candidateId: result.candidate.id,
      party: result.candidate.party,
      leader: result.candidate.name,
      colour: result.candidate.colour || '#64748b',
      isPlayer: !!result.candidate.is_player,
      votes: result.votes,
      percentage: result.percentage,
    }));
}

/**
 * Population weight of each region in the district model, normalised to sum
 * to 1. Used to aggregate regional projections back to the national vote.
 */
export function presidentialRegionWeights(country: string): Record<string, number> | undefined {
  const config = getCountryDistricts(country);
  if (!config) return undefined;
  const totals = new Map<string, number>();
  for (const district of config.districts) {
    const region = district.region;
    if (!region) continue;
    totals.set(region, (totals.get(region) ?? 0) + Math.max(1, district.weight));
  }
  const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
  if (grand <= 0) return undefined;
  return Object.fromEntries([...totals].map(([region, value]) => [region, value / grand]));
}

/**
 * Project a national presidential vote onto each region using the region's
 * local voter-bloc composition and the per-bloc party support observed in the
 * round's bloc statistics. Returns undefined when the country has no district
 * geometry or bloc data.
 *
 * The local bloc mix supplies the relative regional profile (which parties
 * run ahead where). A final uniform shift per candidate anchors the
 * population-weighted regional average to the national result, so the regions
 * always aggregate back to the same national vote shares that decide the
 * presidency. Every region's shares still sum to 100.
 */
export function projectPresidentialRegions(
  country: string,
  blocStats: BlocStatistics[] | undefined,
  rows: PresidentialResultRow[],
): PresidentialRegionBreakdown | undefined {
  const config = getCountryDistricts(country);
  if (!config || !blocStats?.length || !rows.length) return undefined;
  const blocById = new Map(blocStats.map(bloc => [bloc.blocId, bloc]));
  const rawByRegion = new Map<string, Map<number, number>>();
  const weightsByRegion = new Map<string, number>();
  for (const district of config.districts) {
    const region = district.region;
    if (!region) continue;
    weightsByRegion.set(region, (weightsByRegion.get(region) ?? 0) + Math.max(1, district.weight));
    let totals = rawByRegion.get(region);
    if (!totals) {
      totals = new Map<number, number>();
      rawByRegion.set(region, totals);
    }
    for (const row of rows) {
      let support = 0;
      for (const [blocId, localShare] of Object.entries(district.blocs ?? {})) {
        const bloc = blocById.get(blocId);
        if (!bloc) continue;
        support += localShare * ((bloc.percentages[row.party] ?? 0) / 100);
      }
      if (support > 0) {
        totals.set(row.candidateId, (totals.get(row.candidateId) ?? 0) + support * Math.max(1, district.weight));
      }
    }
  }
  if (!rawByRegion.size) return undefined;

  // Raw local shares per region before national anchoring.
  const rawShares = new Map<string, Map<number, number>>();
  const weightTotal = [...rawByRegion.keys()].reduce((sum, region) => sum + (weightsByRegion.get(region) ?? 0), 0);
  const regionWeight = (region: string) => {
    if (weightTotal <= 0) return 1 / rawByRegion.size;
    return (weightsByRegion.get(region) ?? 0) / weightTotal;
  };
  for (const [region, totals] of rawByRegion) {
    const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
    if (grand <= 0) continue;
    const shares = new Map<number, number>();
    for (const row of rows) {
      shares.set(row.candidateId, ((totals.get(row.candidateId) ?? 0) / grand) * 100);
    }
    rawShares.set(region, shares);
  }
  if (!rawShares.size) return undefined;

  // Target national shares from the round's published result rows.
  const totalPct = rows.reduce((sum, row) => sum + (Number.isFinite(row.percentage) && row.percentage > 0 ? row.percentage : 0), 0);
  const targetByCandidate = new Map<number, number>();
  for (const row of rows) {
    targetByCandidate.set(
      row.candidateId,
      totalPct > 0
        ? ((Number.isFinite(row.percentage) && row.percentage > 0 ? row.percentage : 0) / totalPct) * 100
        : 0,
    );
  }

  // Population-weighted average of the raw regional shares, then a uniform
  // correction per candidate so the weighted regional average matches the
  // national result exactly. The shift sums to zero across candidates, so
  // each region's shares remain a 100% distribution.
  const weightedRaw = new Map<number, number>();
  for (const row of rows) {
    let aggregate = 0;
    for (const [region, shares] of rawShares) {
      aggregate += regionWeight(region) * (shares.get(row.candidateId) ?? 0);
    }
    weightedRaw.set(row.candidateId, aggregate);
  }
  const delta = new Map<number, number>();
  for (const row of rows) {
    const target = totalPct > 0 ? targetByCandidate.get(row.candidateId) ?? 0 : weightedRaw.get(row.candidateId) ?? 0;
    delta.set(row.candidateId, target - (weightedRaw.get(row.candidateId) ?? 0));
  }

  const leaders: Record<string, number> = {};
  const shares: Record<string, Record<string, number>> = {};
  for (const [region, raw] of rawShares) {
    const adjusted = new Map<number, number>();
    let grand = 0;
    for (const row of rows) {
      const value = Math.max(0, (raw.get(row.candidateId) ?? 0) + (delta.get(row.candidateId) ?? 0));
      adjusted.set(row.candidateId, value);
      grand += value;
    }
    if (grand <= 0) continue;
    const shareMap: Record<string, number> = {};
    let leaderId = rows[0].candidateId;
    let leaderValue = -Infinity;
    for (const row of rows) {
      const value = grand > 0 ? ((adjusted.get(row.candidateId) ?? 0) / grand) * 100 : 0;
      shareMap[String(row.candidateId)] = value;
      if (value > leaderValue || (value === leaderValue && row.candidateId < leaderId)) {
        leaderValue = value;
        leaderId = row.candidateId;
      }
    }
    shares[region] = shareMap;
    leaders[region] = leaderId;
  }
  return { leaders, shares };
}

export interface FinalizePresidentialInput {
  country: string;
  results: PollResult[];
  blocStats?: BlocStatistics[];
  votingData: number[][];
  countryData: Country;
  candidates: Candidate[];
  pollNumber: number;
  approvalVote?: ReadonlyMap<number, number>;
  approvalTurnout?: ReadonlyMap<number, number>;
}

function roundResult(
  round: 1 | 2,
  results: PollResult[],
  blocStats: BlocStatistics[] | undefined,
  country: string,
): { snapshot: PresidentialRoundResult; rows: PresidentialResultRow[] } {
  const rows = toPresidentialResultRows(results);
  const regions = projectPresidentialRegions(country, blocStats, rows);
  return {
    snapshot: { round, results: rows, ...(regions ? { regions } : {}) },
    rows,
  };
}

/**
 * Resolve a presidential election at the final first-round poll.
 *
 * A candidate over 50% wins in round one. Otherwise the top two advance and
 * the runoff is simulated directly from the actual electorate's preferences
 * between those two candidates (each voter choosing among the finalists). This
 * keeps the two-round system playable without adding a second campaign length
 * to every save; the first-round campaign is the player-facing campaign.
 */
export function finalizePresidentialElection(input: FinalizePresidentialInput): PresidentialElectionState | undefined {
  const { country, results, votingData, countryData, candidates, pollNumber } = input;
  if (!results.length) return undefined;
  const firstRound = roundResult(1, results, input.blocStats, country);
  const sorted = [...results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id);
  const first = sorted[0];
  if (!first) return undefined;

  if (sorted.length < 2 || first.percentage > MAJORITY_THRESHOLD) {
    return {
      firstRound: firstRound.snapshot,
      winnerId: first.candidate.id,
      runoff: false,
    };
  }

  const finalistPairs = sorted.slice(0, 2).map(row => {
    const live = candidates.find(candidate => candidate.id === row.candidate.id);
    return cloneCandidate(live ?? row.candidate);
  });
  const runoff = conductPoll(
    votingData.map(row => [...row]),
    finalistPairs,
    pollNumber + 1,
    countryData,
    true,
    input.approvalVote,
    input.approvalTurnout,
  );
  const secondRound = roundResult(2, runoff.results, runoff.blocStats, country);
  const secondSorted = [...runoff.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id);
  const winner = secondSorted[0];
  const runnerUp = secondSorted[1];
  if (!winner || !runnerUp) return undefined;

  return {
    firstRound: firstRound.snapshot,
    secondRound: secondRound.snapshot,
    winnerId: winner.candidate.id,
    finalistIds: [finalistPairs[0].id, finalistPairs[1].id] as [number, number],
    runoff: true,
  };
}
