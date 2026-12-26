import type { PollResult } from '@/types/game';
import type {
  CountryDistricts, DistrictElectionResult, DistrictGroupResult, DistrictResult, DistrictTally,
  ElectionMode, SeatAllocationMethod,
} from '@/types/districts';
import { districtSeatsAtStake } from '@/lib/districts';

// Tactical-voting constants adapted from Electland. A third party below the
// district's second place by more than the floor loses support to the top two.
export const TACTICAL_GAP_FLOOR = 5;
export const TACTICAL_GAP_SCALE = 15;
export const TACTICAL_LOSS_RATE = 0.15;
export const TACTICAL_RACE_MARGIN_MAX = 10;
export const TACTICAL_DISPLAY_INTENSITY_MIN = 0.2;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function tacticalGapIntensity(secondPlaceShare: number, partyShare: number): number {
  return clamp((secondPlaceShare - partyShare - TACTICAL_GAP_FLOOR) / TACTICAL_GAP_SCALE, 0, 1);
}

export function tacticalSqueezeLoss(partyShare: number, secondPlaceShare: number, pressure = 1): number {
  return partyShare * TACTICAL_LOSS_RATE * tacticalGapIntensity(secondPlaceShare, partyShare) * pressure;
}

export interface DistrictCandidateMeta {
  id: number;
  /** True when the list is a coalition for threshold purposes. */
  coalition?: boolean;
}

export type DistrictCandidateInput = number | DistrictCandidateMeta;

function totalVotes(votes: Record<string, number>): number {
  return Object.values(votes).reduce((sum, value) => sum + value, 0);
}

function rankedCandidates(votes: Record<string, number>, candidateIds: number[]): number[] {
  return [...candidateIds].sort((a, b) => (votes[String(b)] ?? 0) - (votes[String(a)] ?? 0) || a - b);
}

/**
 * Move support from squeezed third parties to the district's top two, mirroring
 * Electland's seat-level tactical squeeze. The total vote is conserved.
 */
export function applyTacticalSqueeze(
  rawVotes: Record<string, number>, candidateIds: number[],
): { votes: Record<string, number>; squeezed: number[]; race: number[] } {
  const votes = Object.fromEntries(candidateIds.map(id => [String(id), rawVotes[String(id)] ?? 0]));
  const total = totalVotes(votes);
  if (total <= 0 || candidateIds.length < 3) return { votes, squeezed: [], race: [] };
  const ordered = rankedCandidates(votes, candidateIds);
  const share = (id: number) => (votes[String(id)] ?? 0) / total * 100;
  const secondShare = share(ordered[1]);
  const squeezed: number[] = [];
  let moved = 0;
  for (let index = 2; index < ordered.length; index++) {
    const id = ordered[index];
    const partyShare = share(id);
    if (partyShare <= 0) continue;
    const intensity = tacticalGapIntensity(secondShare, partyShare);
    if (intensity >= TACTICAL_DISPLAY_INTENSITY_MIN) squeezed.push(id);
    const loss = (votes[String(id)] ?? 0) * TACTICAL_LOSS_RATE * intensity;
    if (loss > 0) {
      votes[String(id)] -= loss;
      moved += loss;
    }
  }
  if (moved > 0) {
    const topTwo = [ordered[0], ordered[1]];
    const topTwoVotes = topTwo.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
    for (const id of topTwo) {
      const weight = topTwoVotes > 0 ? (votes[String(id)] ?? 0) / topTwoVotes : 0.5;
      votes[String(id)] += moved * weight;
    }
  }
  const margin = share(ordered[0]) - share(ordered[1]);
  const race = squeezed.length && margin <= TACTICAL_RACE_MARGIN_MAX ? ordered.slice(0, 2) : [];
  return { votes, squeezed, race };
}

/**
 * Filter list candidates by a vote-share threshold (percentage, 0–100).
 * The threshold is measured on `thresholdVotes`; seats are allocated from
 * `ownVotes`. Lists that miss the threshold keep their votes in the valid-vote
 * total but win no seats. If every list misses, fall back to the positive-vote
 * lists in this allocation area so the seats still fill.
 */
function filterCandidatesByThreshold(
  thresholdVotes: Record<string, number>,
  ownVotes: Record<string, number>,
  candidateIds: number[],
  thresholdPercent?: number,
): number[] {
  if (thresholdPercent === undefined || !Number.isFinite(thresholdPercent) || thresholdPercent <= 0) {
    return candidateIds;
  }
  const ownPositive = candidateIds.filter(id => (ownVotes[String(id)] ?? 0) > 0);
  const total = totalVotes(thresholdVotes);
  if (total <= 0) return ownPositive;
  const passing = candidateIds.filter(id =>
    ((thresholdVotes[String(id)] ?? 0) / total) * 100 >= thresholdPercent - 1e-9);
  return passing.some(id => ownPositive.includes(id)) ? passing : ownPositive;
}

/**
 * Country-wide threshold eligibility for district-PR: each list's share is
 * pooled across every district and checked against the party or coalition
 * threshold. Returns undefined when no country-wide threshold is configured.
 */
function countryThresholdEligibleIds(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  coalitionIds: ReadonlySet<number>,
): Set<number> | undefined {
  const thresholds = districts.thresholds;
  if (!thresholds) return undefined;
  const totals: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
  let grandTotal = 0;
  for (const district of districts.districts) {
    const votes = votesByDistrict.get(district.id) ?? {};
    for (const id of candidateIds) {
      const value = votes[String(id)] ?? 0;
      totals[String(id)] += value;
      grandTotal += value;
    }
  }
  const eligible = new Set<number>();
  if (grandTotal <= 0) return eligible;
  for (const id of candidateIds) {
    const share = totals[String(id)] / grandTotal * 100;
    const required = coalitionIds.has(id) && thresholds.coalition !== undefined
      ? thresholds.coalition
      : thresholds.party;
    if (share + 1e-9 >= required) eligible.add(id);
  }
  return eligible;
}

function allocateHighestAverages(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
  method: Exclude<SeatAllocationMethod, 'hare-largest-remainder'> = 'sainte-lague',
): Record<string, number> {
  const allocation: Record<string, number> = {};
  const eligible = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  // Exhausted ballots still count toward the total vote in game elections, so
  // every seat is allocated from the initial eligible list. D'Hondt is the
  // Bader–Ofer method's highest-averages rule; statutory surplus-vote
  // agreements between pairs of lists are not modelled by the game.
  for (let seat = 0; seat < seats; seat++) {
    let best: number | undefined;
    let bestQuotient = -1;
    for (const id of eligible) {
      const won = allocation[String(id)] ?? 0;
      const divisor = method === 'd-hondt' ? won + 1 : 2 * won + 1;
      const quotient = (votes[String(id)] ?? 0) / divisor;
      if (quotient > bestQuotient || (quotient === bestQuotient && best !== undefined
        && ((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0)
          || ((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestQuotient = quotient;
      }
    }
    if (best === undefined) break;
    allocation[String(best)] = (allocation[String(best)] ?? 0) + 1;
  }
  return allocation;
}

function tallyPerDistrict(tallies: DistrictTally[], candidateIds: number[], districts: CountryDistricts): Map<string, Record<string, number>> {
  const byDistrict = new Map(tallies.map(tally => [tally.districtId, tally.votes]));
  return new Map(districts.districts.map(district => {
    const raw = byDistrict.get(district.id) ?? {};
    return [district.id, Object.fromEntries(candidateIds.map(id => [String(id), raw[String(id)] ?? 0]))];
  }));
}

function allocateWinnerTakeAllDistrictResults(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  addSeats: (seats: Record<string, number>) => void,
  seatCountFor: (district: CountryDistricts['districts'][number]) => number,
): DistrictResult[] {
  const districtResults: DistrictResult[] = [];
  for (const district of districts.districts) {
    const raw = votesByDistrict.get(district.id) ?? {};
    const { votes, squeezed, race } = applyTacticalSqueeze(raw, candidateIds);
    const ordered = rankedCandidates(votes, candidateIds);
    const hasPositiveVote = ordered.length > 0 && (votes[String(ordered[0])] ?? 0) > 0;
    const winner = hasPositiveVote ? ordered[0] : undefined;
    const seatCount = Math.max(1, Math.floor(seatCountFor(district)));
    const seats = winner === undefined ? {} : { [String(winner)]: seatCount };
    addSeats(seats);
    districtResults.push({
      districtId: district.id,
      votes,
      rawVotes: raw,
      squeezed,
      race,
      winners: winner === undefined ? [] : [winner],
      seats,
    });
  }
  return districtResults;
}

function allocateDistrictPrGroups(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  coalitionIds: ReadonlySet<number>,
  addSeats: (seats: Record<string, number>) => void,
): DistrictGroupResult[] {
  const countryEligible = countryThresholdEligibleIds(districts, votesByDistrict, candidateIds, coalitionIds);
  const groupResults: DistrictGroupResult[] = [];
  for (const group of districts.groups) {
    const votes: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
    for (const districtId of group.districtIds) {
      const districtVotes = votesByDistrict.get(districtId) ?? {};
      for (const id of candidateIds) {
        votes[String(id)] += districtVotes[String(id)] ?? 0;
      }
    }
    let eligible = filterCandidatesByThreshold(votes, votes, candidateIds, group.threshold);
    if (countryEligible) eligible = eligible.filter(id => countryEligible.has(id));
    const method = group.allocation === 'd-hondt' ? 'd-hondt' : 'sainte-lague';
    const seats = allocateHighestAverages(votes, eligible, group.seats, method);
    addSeats(seats);
    groupResults.push({ groupId: group.id, votes, seats });
  }
  return groupResults;
}

export function allocateDistrictSeats(
  mode: Exclude<ElectionMode, 'national-pr'>,
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidates: DistrictCandidateInput[],
): DistrictElectionResult {
  const candidateIds = candidates.map(candidate => typeof candidate === 'number' ? candidate : candidate.id);
  const coalitionIds = new Set(candidates.flatMap(candidate =>
    typeof candidate === 'number' || !candidate.coalition ? [] : [candidate.id]));
  const votesByDistrict = tallyPerDistrict(tallies, candidateIds, districts);
  const seatsByParty: Record<string, number> = {};
  const addSeats = (seats: Record<string, number>) => {
    for (const [partyId, count] of Object.entries(seats)) {
      seatsByParty[partyId] = (seatsByParty[partyId] ?? 0) + count;
    }
  };

  if (mode === 'district-fptp') {
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, () => 1,
    );
    return { mode, districts: districtResults, groups: [], seatsByParty, totalSeats: districts.districts.length };
  }

  if (mode === 'district-block') {
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, district => districtSeatsAtStake(district),
    );
    return {
      mode,
      districts: districtResults,
      groups: [],
      seatsByParty,
      totalSeats: districts.districts.reduce((sum, district) => sum + districtSeatsAtStake(district), 0),
    };
  }

  if (mode === 'parallel-mixed') {
    // Parallel mixed-member majoritarian: district FPTP seats and PR group
    // seats are elected on separate tiers and simply added. The party-list
    // tier aggregates the unsqueezed local vote projection.
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, () => 1,
    );
    const groups = allocateDistrictPrGroups(districts, votesByDistrict, candidateIds, coalitionIds, addSeats);
    return {
      mode,
      districts: districtResults,
      groups,
      seatsByParty,
      totalSeats: districts.districts.length + districts.groups.reduce((sum, group) => sum + group.seats, 0),
    };
  }

  // District proportional: local vote leaders are recorded per district, while
  // seats are allocated in the configured groups.
  const districtResults: DistrictResult[] = districts.districts.map(district => {
    const votes = votesByDistrict.get(district.id) ?? {};
    const ordered = rankedCandidates(votes, candidateIds);
    return {
      districtId: district.id,
      votes,
      squeezed: [],
      race: [],
      winners: ordered[0] === undefined ? [] : [ordered[0]],
      seats: {},
    };
  });
  const groups = allocateDistrictPrGroups(districts, votesByDistrict, candidateIds, coalitionIds, addSeats);
  return {
    mode,
    districts: districtResults,
    groups,
    seatsByParty,
    totalSeats: districts.groups.reduce((sum, group) => sum + group.seats, 0),
  };
}

export function hasSeatResults(results: PollResult[]): boolean {
  return results.some(result => result.seats !== undefined);
}

/** Share used for majority tests: seat share in district modes, vote share otherwise. */
export function mandateShareForParties(results: PollResult[], parties: readonly string[]): number {
  if (hasSeatResults(results)) {
    const total = results.reduce((sum, result) => sum + (result.seats ?? 0), 0);
    const won = results.reduce((sum, result) => parties.includes(result.candidate.party) ? sum + (result.seats ?? 0) : sum, 0);
    return total > 0 ? won / total * 100 : 0;
  }
  return results.reduce((sum, result) => parties.includes(result.candidate.party) ? sum + result.percentage : sum, 0);
}

export function mandateShareForCandidate(results: PollResult[], partyName: string): number {
  if (hasSeatResults(results)) {
    const total = results.reduce((sum, result) => sum + (result.seats ?? 0), 0);
    const won = results.find(result => result.candidate.party === partyName)?.seats ?? 0;
    return total > 0 ? won / total * 100 : 0;
  }
  return results.find(result => result.candidate.party === partyName)?.percentage ?? 0;
}

export function mandateScores(results: PollResult[]): Record<string, number> {
  if (hasSeatResults(results)) {
    const total = results.reduce((sum, result) => sum + (result.seats ?? 0), 0);
    return Object.fromEntries(results.map(result => [result.candidate.party,
      total > 0 ? (result.seats ?? 0) / total * 100 : 0]));
  }
  return Object.fromEntries(results.map(result => [result.candidate.party, result.percentage]));
}

/** Stable poll order: share is the only defining measure, then votes and ID. */
export function comparePollResults(a: PollResult, b: PollResult): number {
  return b.percentage - a.percentage || b.votes - a.votes || b.candidate.id - b.candidate.id;
}

export function sortResultsByMandate(results: PollResult[]): PollResult[] {
  return hasSeatResults(results)
    ? [...results].sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || comparePollResults(a, b))
    : [...results].sort(comparePollResults);
}
