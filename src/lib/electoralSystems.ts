import type { PollResult } from '@/types/game';
import type {
  CountryDistricts, DistrictElectionResult, DistrictGroup, DistrictGroupResult, DistrictResult,
  DistrictTacticalTransfers, DistrictTally, ElectionMode, MajorityBonusRule, QuotientThreshold,
  SeatAllocationMethod,
} from '@/types/districts';
import { districtSeatsAtStake } from '@/lib/districts';

// Tactical-voting constants adapted from Electland. A third party below the
// district's second place by more than the floor loses support to the top two.
export const TACTICAL_GAP_FLOOR = 5;
export const TACTICAL_GAP_SCALE = 15;
export const TACTICAL_LOSS_RATE = 0.15;
export const TACTICAL_RACE_MARGIN_MAX = 10;
export const TACTICAL_DISPLAY_INTENSITY_MIN = 0.2;
/** Small local incumbency edge in percentage points of constituency vote share. */
export const INCUMBENT_ADVANTAGE_POINTS = 2;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function tacticalGapIntensity(secondPlaceShare: number, partyShare: number): number {
  return clamp((secondPlaceShare - partyShare - TACTICAL_GAP_FLOOR) / TACTICAL_GAP_SCALE, 0, 1);
}

export function tacticalSqueezeLoss(partyShare: number, secondPlaceShare: number, pressure = 1): number {
  return partyShare * TACTICAL_LOSS_RATE * tacticalGapIntensity(secondPlaceShare, partyShare) * pressure;
}

export interface DistrictCandidateMeta {
  id: number;
  /** Party name, used to match a district's previous holder for incumbency. */
  party?: string;
  /** True when the list is a coalition for threshold purposes. */
  coalition?: boolean;
}

export type DistrictCandidateInput = number | DistrictCandidateMeta;

export interface DistrictAllocationOptions {
  /** Previous holder party name keyed by district ID. */
  incumbentPartiesByDistrict?: Record<string, string>;
  /** Optional candidate ID -> party name lookup; built from candidate meta when omitted. */
  partyByCandidateId?: ReadonlyMap<string, string>;
}

function partyLookupForCandidates(candidates: DistrictCandidateInput[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const candidate of candidates) {
    if (typeof candidate !== 'number' && candidate.party) map.set(String(candidate.id), candidate.party);
  }
  return map;
}

function incumbentCandidateForDistrict(
  districtId: string,
  candidateIds: number[],
  options?: DistrictAllocationOptions,
): number | undefined {
  const holder = options?.incumbentPartiesByDistrict?.[districtId];
  const partyByCandidateId = options?.partyByCandidateId;
  if (!holder || !partyByCandidateId) return undefined;
  return candidateIds.find(id => partyByCandidateId.get(String(id)) === holder);
}

/**
 * Boost the previous holder's constituency vote slightly and take the same
 * amount proportionally from the other candidates. This models a small local
 * incumbency/personal-vote advantage without changing the district's total vote.
 */
export function applyIncumbentAdvantage(
  rawVotes: Record<string, number>,
  candidateIds: number[],
  incumbentId: number | undefined,
  advantagePoints = INCUMBENT_ADVANTAGE_POINTS,
): Record<string, number> {
  if (incumbentId === undefined || !Number.isFinite(advantagePoints) || advantagePoints <= 0) return rawVotes;
  const key = String(incumbentId);
  const incumbentVotes = rawVotes[key] ?? 0;
  if (incumbentVotes <= 0) return rawVotes;
  const total = totalVotes(rawVotes);
  const otherTotal = total - incumbentVotes;
  if (total <= 0 || otherTotal <= 0) return rawVotes;
  const added = Math.min(total * (advantagePoints / 100), otherTotal * 0.5);
  if (added <= 0) return rawVotes;
  const otherScale = (otherTotal - added) / otherTotal;
  const adjusted: Record<string, number> = {};
  for (const id of candidateIds) {
    const idKey = String(id);
    adjusted[idKey] = idKey === key
      ? incumbentVotes + added
      : (rawVotes[idKey] ?? 0) * otherScale;
  }
  return adjusted;
}

function totalVotes(votes: Record<string, number>): number {
  return Object.values(votes).reduce((sum, value) => sum + value, 0);
}

function rankedCandidates(votes: Record<string, number>, candidateIds: number[]): number[] {
  return [...candidateIds].sort((a, b) => (votes[String(b)] ?? 0) - (votes[String(a)] ?? 0) || a - b);
}

/**
 * Move support from every candidate below the top two toward the district's
 * top two, mirroring Electland's seat-level tactical squeeze. The total vote
 * is conserved, and third place and below each lose proportionally to how far
 * they trail second place. Where second-choice data is supplied for that
 * district's top-two pairing, each squeezed candidate's moved voters go to
 * whichever of the top two they prefer; otherwise the move falls back to the
 * historical top-two vote-ratio split.
 */
export function applyTacticalSqueeze(
  rawVotes: Record<string, number>,
  candidateIds: number[],
  transfers?: DistrictTacticalTransfers,
): { votes: Record<string, number>; squeezed: number[]; race: number[] } {
  const votes = Object.fromEntries(candidateIds.map(id => [String(id), rawVotes[String(id)] ?? 0]));
  const total = totalVotes(votes);
  if (total <= 0 || candidateIds.length < 3) return { votes, squeezed: [], race: [] };
  const ordered = rankedCandidates(votes, candidateIds);
  const share = (id: number) => (votes[String(id)] ?? 0) / total * 100;
  const secondShare = share(ordered[1]);
  const leaderKey = String(ordered[0]);
  const runnerUpKey = String(ordered[1]);
  const leaderBaseVotes = votes[leaderKey] ?? 0;
  const runnerUpBaseVotes = votes[runnerUpKey] ?? 0;
  const matchedTransfers = transfers && (
    (transfers.leaderId === leaderKey && transfers.runnerUpId === runnerUpKey)
    || (transfers.leaderId === runnerUpKey && transfers.runnerUpId === leaderKey)
  ) ? transfers : undefined;
  const reversed = !!matchedTransfers && matchedTransfers.leaderId !== leaderKey;
  const squeezed: number[] = [];
  let moved = 0;
  let movedToLeader = 0;
  let movedToRunnerUp = 0;
  let movedProportional = 0;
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
      const rawShareToLeader = matchedTransfers?.toLeader[String(id)];
      if (matchedTransfers && typeof rawShareToLeader === 'number' && Number.isFinite(rawShareToLeader)) {
        const shareToLeader = clamp(reversed ? 1 - rawShareToLeader : rawShareToLeader, 0, 1);
        movedToLeader += loss * shareToLeader;
        movedToRunnerUp += loss * (1 - shareToLeader);
      } else {
        movedProportional += loss;
      }
    }
  }
  if (moved > 0) {
    const topTwo = [ordered[0], ordered[1]];
    votes[leaderKey] = (votes[leaderKey] ?? 0) + movedToLeader;
    votes[runnerUpKey] = (votes[runnerUpKey] ?? 0) + movedToRunnerUp;
    if (movedProportional > 0) {
      const topTwoVotes = leaderBaseVotes + runnerUpBaseVotes;
      votes[leaderKey] = (votes[leaderKey] ?? 0) + movedProportional * (topTwoVotes > 0 ? leaderBaseVotes / topTwoVotes : 0.5);
      votes[runnerUpKey] = (votes[runnerUpKey] ?? 0) + movedProportional * (topTwoVotes > 0 ? runnerUpBaseVotes / topTwoVotes : 0.5);
    }
  }
  const margin = share(ordered[0]) - share(ordered[1]);
  const race = squeezed.length && margin <= TACTICAL_RACE_MARGIN_MAX ? ordered.slice(0, 2) : [];
  return { votes, squeezed, race };
}

/** Round valid votes / seats to the nearest integer, with exactly .5 rounded down. */
function roundElectoralQuotient(value: number): number {
  return Math.floor(value + 0.5 - 1e-9);
}

/**
 * Filter list candidates by a threshold before seat allocation.
 *
 * A percentage threshold is a share of `thresholdVotes` (0–100). A
 * `quotientThreshold` is instead a share of the rounded electoral quotient:
 * `total threshold votes / group seats`, rounded half down, times the
 * configured percentage (for example Brazil's 80%-of-QE sobras gate). The
 * test is measured on `thresholdVotes`; seats are allocated from `ownVotes`.
 * Lists that miss the threshold keep their votes in the valid-vote total but
 * win no seats. If every list misses, fall back to the positive-vote lists in
 * this allocation area so the seats still fill (Brazil's second sobras phase).
 */
function filterCandidatesByThreshold(
  thresholdVotes: Record<string, number>,
  ownVotes: Record<string, number>,
  candidateIds: number[],
  thresholdPercent?: number,
  exemptIds?: ReadonlySet<number>,
  quotientThreshold?: QuotientThreshold,
  seats?: number,
): number[] {
  const ownPositive = candidateIds.filter(id => (ownVotes[String(id)] ?? 0) > 0);
  if (quotientThreshold) {
    const total = totalVotes(thresholdVotes);
    if (total <= 0) return ownPositive;
    const divisor = seats ?? 0;
    if (!Number.isFinite(divisor) || divisor <= 0) return ownPositive;
    const quotient = roundElectoralQuotient(total / divisor);
    if (quotient <= 0 || !Number.isFinite(quotientThreshold.percent)
      || quotientThreshold.percent <= 0) {
      return ownPositive;
    }
    const required = quotient * (quotientThreshold.percent / 100);
    const tolerance = 1e-9 * Math.max(1, required);
    const passing = candidateIds.filter(id =>
      (thresholdVotes[String(id)] ?? 0) + tolerance >= required
      || (exemptIds?.has(id) ?? false));
    return passing.some(id => ownPositive.includes(id)) ? passing : ownPositive;
  }
  if (thresholdPercent === undefined || !Number.isFinite(thresholdPercent) || thresholdPercent <= 0) {
    return candidateIds;
  }
  const total = totalVotes(thresholdVotes);
  if (total <= 0) return ownPositive;
  const passing = candidateIds.filter(id =>
    ((thresholdVotes[String(id)] ?? 0) / total) * 100 >= thresholdPercent - 1e-9
    || (exemptIds?.has(id) ?? false));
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
  firstDivisor = 1,
): Record<string, number> {
  const allocation: Record<string, number> = {};
  const eligible = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  const first = method === 'sainte-lague' && Number.isFinite(firstDivisor) && firstDivisor > 0
    ? firstDivisor
    : 1;
  // Exhausted ballots still count toward the total vote in game elections, so
  // every seat is allocated from the initial eligible list. D'Hondt is the
  // Bader–Ofer method's highest-averages rule; statutory surplus-vote
  // agreements between pairs of lists are not modelled by the game.
  for (let seat = 0; seat < seats; seat++) {
    let best: number | undefined;
    let bestQuotient = -1;
    for (const id of eligible) {
      const won = allocation[String(id)] ?? 0;
      const divisor = method === 'd-hondt' ? won + 1 : won === 0 ? first : 2 * won + 1;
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

/**
 * Hare quota with largest-remainder seats. Used by the Italian Chamber law
 * (Law 180/2026) and available to any group configured with allocation
 * `hare-largest-remainder`. Ties break by remainder, then votes, then ID.
 * With `integerQuota`, the fractional part of `total / seats` is ignored
 * (Italian integer electoral quotient); a floor quotient of zero falls back to
 * the exact quota for degenerate tiny tallies.
 */
function allocateLargestRemainder(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
  integerQuota = false,
): Record<string, number> {
  const eligible = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  if (seats <= 0 || eligible.length === 0) return {};
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (total <= 0) return {};
  const exactQuota = total / seats;
  const floorQuota = Math.floor(exactQuota + 1e-9);
  const build = (quota: number) => {
    const allocation: Record<string, number> = {};
    const remainders: Array<{ id: number; remainder: number; votes: number }> = [];
    let assigned = 0;
    for (const id of eligible) {
      const value = votes[String(id)] ?? 0;
      const exact = value / quota;
      const base = Math.min(seats, Math.floor(exact + 1e-9));
      allocation[String(id)] = base;
      assigned += base;
      remainders.push({ id, remainder: exact - base, votes: value });
    }
    return { allocation, remainders, assigned };
  };
  let quota = integerQuota && floorQuota > 0 ? floorQuota : exactQuota;
  let built = build(quota);
  if (built.assigned > seats && quota !== exactQuota) {
    // The law's integer quotient assumes a quotient larger than the seat
    // count (as in real elections). For tiny synthetic tallies where the
    // floor quotient could over-assign seats, fall back to the exact quota.
    quota = exactQuota;
    built = build(quota);
  }
  const { allocation, remainders } = built;
  let remaining = seats - built.assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let index = 0;
  while (remaining > 0 && remainders.length > 0) {
    const entry = remainders[index % remainders.length];
    allocation[String(entry.id)] = (allocation[String(entry.id)] ?? 0) + 1;
    remaining -= 1;
    index += 1;
  }
  return allocation;
}

export interface NationalPrRules {
  /** National PR threshold percentage on all valid votes (inclusive). */
  thresholdPercent?: number;
  /** Maximum total seats a party may hold across both tiers. */
  maxTotalSeats?: number;
  /** Maximum overrepresentation in chamber percentage points above national vote share. */
  maxOverrepresentationPoints?: number;
  /** Single-member district seats in the chamber (used for the 8-point cap base). */
  totalMrSeats: number;
  /** PR seats to allocate nationally (normally the sum of group seats). */
  prSeats: number;
}

export interface NationalPrAllocation {
  /** Parties eligible for PR seats after the national threshold. */
  eligible: number[];
  /** Parties whose PR entitlement was reduced by a representation cap. */
  capped: number[];
  /** Final national PR seats by candidate ID (positive entries only). */
  nationalPr: Record<string, number>;
}

/**
 * National PR pool allocation used by Mexico's Chamber of Deputies
 * (CPEUM arts. 52-54; LGIPE arts. 15-20):
 * 1. Parties below the national threshold of all valid votes are excluded.
 * 2. National valid votes of eligible parties ("votación nacional emitida")
 *    are apportioned by natural quota and largest remainder among all PR seats.
 * 3. Per-party caps: no more than `maxTotalSeats` (300) across both tiers and
 *    no more than its national vote share plus `maxOverrepresentationPoints`
 *    (8 points) of the chamber, unless its district wins alone already exceed
 *    that percentage (the constitutional exception). Excess PR seats are
 *    removed and the remaining seats are re-apportioned among the other
 *    eligible parties by natural quota and largest remainder using only their
 *    effective votes (LGIPE art. 18.1).
 */
export function allocateNationalPrSeats(
  nationalVotes: Record<string, number>,
  mrWins: Record<string, number>,
  candidateIds: number[],
  rules: NationalPrRules,
): NationalPrAllocation {
  const votesOf = (id: number): number => {
    const value = nationalVotes[String(id)];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  };
  const prSeats = Math.max(0, Math.floor(rules.prSeats));
  const totalMrSeats = Math.max(0, Math.floor(rules.totalMrSeats));
  const totalValid = candidateIds.reduce((sum, id) => sum + votesOf(id), 0);
  const threshold = rules.thresholdPercent ?? 0;
  let eligible = candidateIds.filter(id => votesOf(id) > 0
    && (threshold <= 0 || votesOf(id) * 100 >= threshold * totalValid - 1e-9));
  // Defensive fallback shared with the other threshold implementations: if
  // every party misses the threshold, positive-vote parties still fill seats.
  if (!eligible.length) eligible = candidateIds.filter(id => votesOf(id) > 0);
  if (!eligible.length || prSeats <= 0) return { eligible, capped: [], nationalPr: {} };

  const emittedVotes = eligible.reduce((sum, id) => sum + votesOf(id), 0);
  if (emittedVotes <= 0) return { eligible, capped: [], nationalPr: {} };
  const totalChamber = totalMrSeats + prSeats;
  const allowedPr: Record<string, number> = {};
  for (const id of eligible) {
    const sharePct = votesOf(id) / emittedVotes * 100;
    const mr = Math.max(0, Math.round(mrWins[String(id)] ?? 0));
    let allowedTotal = Number.POSITIVE_INFINITY;
    if (rules.maxTotalSeats !== undefined && Number.isFinite(rules.maxTotalSeats)) {
      allowedTotal = Math.min(allowedTotal, Math.max(0, Math.floor(rules.maxTotalSeats)));
    }
    const overrep = rules.maxOverrepresentationPoints;
    if (overrep !== undefined && Number.isFinite(overrep) && totalChamber > 0) {
      const mrPct = mr * 100 / totalChamber;
      // CPEUM art. 54 V: the overrepresentation limit does not apply to a
      // party whose district wins alone already exceed vote share + margin.
      if (mrPct <= sharePct + overrep + 1e-9) {
        allowedTotal = Math.min(allowedTotal, Math.floor(totalChamber * (sharePct + overrep) / 100 + 1e-9));
      }
    }
    allowedPr[String(id)] = Number.isFinite(allowedTotal)
      ? Math.max(0, Math.min(prSeats, allowedTotal - mr))
      : prSeats;
  }

  const nationalPr: Record<string, number> = {};
  const capped: number[] = [];
  let pool = [...eligible];
  let seatsLeft = prSeats;
  while (pool.length > 0 && seatsLeft > 0) {
    const allocation = allocateLargestRemainder(nationalVotes, pool, seatsLeft);
    const violators = pool.filter(id => (allocation[String(id)] ?? 0) > (allowedPr[String(id)] ?? 0));
    if (!violators.length) {
      for (const id of pool) {
        const count = allocation[String(id)] ?? 0;
        if (count > 0) nationalPr[String(id)] = count;
      }
      seatsLeft = 0;
      break;
    }
    for (const id of violators) {
      const fixed = allowedPr[String(id)] ?? 0;
      if (fixed > 0) nationalPr[String(id)] = fixed;
      capped.push(id);
      seatsLeft -= fixed;
    }
    const violated = new Set(violators);
    pool = pool.filter(id => !violated.has(id));
  }
  // Only reachable if every eligible party is capped below its entitlement
  // (e.g. a one-party chamber): fill residual seats by Hare so the tier is
  // never left short. In ordinary multi-party contests this branch is unused.
  if (seatsLeft > 0) {
    const residual = allocateLargestRemainder(nationalVotes, eligible, seatsLeft);
    for (const id of eligible) {
      const count = residual[String(id)] ?? 0;
      if (count > 0) nationalPr[String(id)] = (nationalPr[String(id)] ?? 0) + count;
    }
  }
  for (const [key, count] of Object.entries(nationalPr)) {
    if (count <= 0) delete nationalPr[key];
  }
  return { eligible, capped: [...new Set(capped)], nationalPr };
}

/**
 * Distribute final national PR seats across the configured groups
 * (circumscriptions) for national-pool parallel-mixed elections:
 * capped parties spread seats by their own group votes (LGIPE art. 17.3);
 * the remaining parties use per-group natural quotas on effective votes
 * (arts. 18.2 / 19), with leftover seats assigned by remainder votes in
 * descending national-vote order so every group keeps its exact seat total.
 */
function allocateNationalParallelMixedGroups(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  nationalVotes: Record<string, number>,
  outcome: NationalPrAllocation,
): DistrictGroupResult[] {
  const zeroVotes = (): Record<string, number> =>
    Object.fromEntries(candidateIds.map(id => [String(id), 0])) as Record<string, number>;
  const groups = districts.groups;
  const groupVotes = new Map<string, Record<string, number>>();
  for (const group of groups) {
    const votes = zeroVotes();
    for (const districtId of group.districtIds) {
      const districtVotes = votesByDistrict.get(districtId) ?? {};
      for (const id of candidateIds) {
        const value = districtVotes[String(id)];
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) votes[String(id)] += value;
      }
    }
    groupVotes.set(group.id, votes);
  }
  const capacity = new Map(groups.map(group => [group.id, Math.max(0, Math.floor(group.seats))]));
  const remainingCapacity = new Map(capacity);
  const used = new Map(groups.map(group => [group.id, zeroVotes()]));
  const placedByParty = new Map<number, number>(candidateIds.map(id => [id, 0]));
  const place = (groupId: string, id: number) => {
    const seats = used.get(groupId)!;
    seats[String(id)] = (seats[String(id)] ?? 0) + 1;
    placedByParty.set(id, (placedByParty.get(id) ?? 0) + 1);
    remainingCapacity.set(groupId, (remainingCapacity.get(groupId) ?? 0) - 1);
  };
  const entitlement = new Map<number, number>();
  for (const id of outcome.eligible) entitlement.set(id, outcome.nationalPr[String(id)] ?? 0);
  const cappedSet = new Set(outcome.capped);

  // 1) Capped parties: own distribution cociente and remainder votes.
  const cappedOrder = [...cappedSet].sort((a, b) =>
    (nationalVotes[String(b)] ?? 0) - (nationalVotes[String(a)] ?? 0) || a - b);
  for (const id of cappedOrder) {
    let need = Math.max(0, (entitlement.get(id) ?? 0) - (placedByParty.get(id) ?? 0));
    if (need <= 0) continue;
    const entries = groups.map((group, index) => ({
      groupId: group.id, index, votes: groupVotes.get(group.id)?.[String(id)] ?? 0,
    }));
    const totalPartyVotes = entries.reduce((sum, entry) => sum + entry.votes, 0);
    const remainders: Array<{ groupId: string; remainder: number; votes: number; index: number }> = [];
    if (totalPartyVotes > 0) {
      const quota = totalPartyVotes / need;
      for (const entry of entries) {
        const exact = entry.votes / quota;
        const room = remainingCapacity.get(entry.groupId) ?? 0;
        const base = Math.min(room, Math.floor(exact + 1e-9));
        for (let seat = 0; seat < base; seat++) place(entry.groupId, id);
        need -= base;
        remainders.push({ groupId: entry.groupId, remainder: entry.votes - base * quota, votes: entry.votes, index: entry.index });
      }
    } else {
      for (const entry of entries) remainders.push({ groupId: entry.groupId, remainder: 0, votes: 0, index: entry.index });
    }
    remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.index - b.index);
    let guard = need * Math.max(1, groups.length) + groups.length;
    while (need > 0 && guard > 0) {
      let assigned = false;
      for (const entry of remainders) {
        if (need <= 0) break;
        if ((remainingCapacity.get(entry.groupId) ?? 0) > 0) {
          place(entry.groupId, id);
          need -= 1;
          assigned = true;
        }
      }
      guard -= 1;
      if (!assigned) break;
    }
  }

  // 2) Non-capped parties: group quotas on effective votes.
  const pool = outcome.eligible.filter(id => !cappedSet.has(id) && (entitlement.get(id) ?? 0) > 0);
  const remainderVotes = new Map<string, Map<number, number>>();
  for (const group of groups) {
    const pending = remainingCapacity.get(group.id) ?? 0;
    const votes = groupVotes.get(group.id)!;
    const rem = new Map<number, number>();
    const effective = pool.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
    if (pending > 0 && effective > 0) {
      const cociente = effective / pending;
      for (const id of pool) {
        const value = votes[String(id)] ?? 0;
        const exact = value / cociente;
        const room = Math.max(0, (entitlement.get(id) ?? 0) - (placedByParty.get(id) ?? 0));
        const base = Math.max(0, Math.min(room, pending, Math.floor(exact + 1e-9)));
        for (let seat = 0; seat < base; seat++) place(group.id, id);
        rem.set(id, value - base * cociente);
      }
    } else {
      for (const id of pool) rem.set(id, votes[String(id)] ?? 0);
    }
    remainderVotes.set(group.id, rem);
  }
  const groupMissing = new Map<string, number>();
  for (const group of groups) {
    const cap = capacity.get(group.id) ?? 0;
    const usedCount = Object.values(used.get(group.id)!).reduce((sum, count) => sum + count, 0);
    groupMissing.set(group.id, Math.max(0, cap - usedCount));
  }
  const partyOrder = [...pool].sort((a, b) =>
    (nationalVotes[String(b)] ?? 0) - (nationalVotes[String(a)] ?? 0) || a - b);
  for (const id of partyOrder) {
    let missing = Math.max(0, (entitlement.get(id) ?? 0) - (placedByParty.get(id) ?? 0));
    if (missing <= 0) continue;
    const orderedGroups = groups.map((group, index) => ({
      groupId: group.id,
      index,
      remainder: remainderVotes.get(group.id)?.get(id) ?? 0,
      votes: groupVotes.get(group.id)?.[String(id)] ?? 0,
    })).sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.index - b.index);
    while (missing > 0) {
      let assigned = false;
      for (const entry of orderedGroups) {
        if (missing <= 0) break;
        if ((groupMissing.get(entry.groupId) ?? 0) > 0) {
          place(entry.groupId, id);
          groupMissing.set(entry.groupId, (groupMissing.get(entry.groupId) ?? 0) - 1);
          missing -= 1;
          assigned = true;
        }
      }
      if (!assigned) break;
    }
  }
  // Defensive fill for a pathological distribution where eligible votes exist
  // but some group seats remain: every group still reports its configured
  // seat total so saved chambers are complete. With zero valid votes no seat
  // is awarded (matching the other allocation modes).
  if (outcome.eligible.length > 0) {
    for (const group of groups) {
      let missing = groupMissing.get(group.id) ?? 0;
      if (missing <= 0) continue;
      const votes = groupVotes.get(group.id)!;
      const voters = candidateIds
        .filter(id => (votes[String(id)] ?? 0) > 0 || outcome.eligible.includes(id))
        .sort((a, b) => (votes[String(b)] ?? 0) - (votes[String(a)] ?? 0) || a - b);
      const order = voters.length ? voters : candidateIds;
      let index = 0;
      while (missing > 0 && order.length > 0) {
        const id = order[index % order.length];
        place(group.id, id);
        groupMissing.set(group.id, missing - 1);
        missing -= 1;
        index += 1;
      }
    }
  }
  return groups.map(group => ({
    groupId: group.id,
    votes: groupVotes.get(group.id)!,
    seats: positiveRecord(used.get(group.id)!),
  }));
}

/** Droop quota: floor(valid votes / (seats + 1)) + 1, disregarding fractions. */
export function droopQuota(totalVotes: number, seats: number): number {
  if (!(totalVotes > 0) || seats <= 0) return 0;
  return Math.floor(totalVotes / (seats + 1) + 1e-9) + 1;
}

/**
 * Droop quota with largest-remainder seats by surplus votes (South African
 * Schedule 1A regional and provincial allocation). Each positive list first
 * receives floor(votes / quota) seats; remaining seats go in sequence of the
 * highest surplus (votes minus quota times seats already awarded). Ties break
 * by votes then lower candidate ID. If an undersized pool leaves more seats
 * than positive lists, the remainder is filled by highest averages so the
 * chamber still fills deterministically.
 */
export function allocateDroopLargestRemainder(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
): Record<string, number> {
  const allocation: Record<string, number> = {};
  if (seats <= 0) return allocation;
  const eligible = [...new Set(candidateIds)].filter(id => (votes[String(id)] ?? 0) > 0);
  if (!eligible.length) return allocation;
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (!(total > 0)) return allocation;
  const quota = droopQuota(total, seats);
  if (quota <= 0) return allocation;
  let assigned = 0;
  for (const id of eligible) {
    const value = votes[String(id)] ?? 0;
    const base = Math.min(seats, Math.floor(value / quota + 1e-9));
    allocation[String(id)] = base;
    assigned += base;
  }
  let remaining = seats - assigned;
  if (remaining <= 0) return allocation;
  const ranked = eligible.map(id => {
    const value = votes[String(id)] ?? 0;
    const base = allocation[String(id)] ?? 0;
    return { id, value, surplus: value - base * quota };
  }).sort((a, b) =>
    b.surplus - a.surplus || b.value - a.value || a.id - b.id);
  for (const entry of ranked) {
    if (remaining <= 0) break;
    allocation[String(entry.id)] = (allocation[String(entry.id)] ?? 0) + 1;
    remaining -= 1;
  }
  // Defensive completion for degenerate tiny electorates with fewer positive
  // lists than remaining seats: continue by highest averages.
  while (remaining > 0) {
    let best: number | undefined;
    let bestQuotient = -1;
    for (const id of eligible) {
      const value = votes[String(id)] ?? 0;
      const won = allocation[String(id)] ?? 0;
      const quotient = value / (won + 1);
      if (quotient > bestQuotient + 1e-12
        || (Math.abs(quotient - bestQuotient) <= 1e-12 && (best === undefined
          || value > (votes[String(best)] ?? 0)
          || (value === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestQuotient = quotient;
      }
    }
    if (best === undefined) break;
    allocation[String(best)] = (allocation[String(best)] ?? 0) + 1;
    remaining -= 1;
  }
  return positiveRecord(allocation);
}

function allocateByMethod(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
  method: SeatAllocationMethod = 'sainte-lague',
  firstDivisor = 1,
  integerQuota = false,
): Record<string, number> {
  if (method === 'droop-largest-remainder') {
    return allocateDroopLargestRemainder(votes, candidateIds, seats);
  }
  return method === 'hare-largest-remainder'
    ? allocateLargestRemainder(votes, candidateIds, seats, integerQuota)
    : allocateHighestAverages(votes, candidateIds, seats, method, firstDivisor);
}

/** Highest-averages allocation over arbitrary string keys (Länder, regions). */
function allocateHighestAveragesByKey(
  votes: Record<string, number>,
  keys: string[],
  seats: number,
  method: 'sainte-lague' | 'd-hondt' = 'sainte-lague',
  firstDivisor = 1,
): Record<string, number> {
  const allocation: Record<string, number> = Object.fromEntries(keys.map(key => [key, 0]));
  const eligible = keys.filter(key => (votes[key] ?? 0) > 0);
  const rank = new Map(keys.map((key, index) => [key, index]));
  const first = method === 'sainte-lague' && Number.isFinite(firstDivisor) && firstDivisor > 0
    ? firstDivisor
    : 1;
  for (let seat = 0; seat < seats; seat++) {
    let best: string | undefined;
    let bestQuotient = -1;
    for (const key of eligible) {
      const won = allocation[key] ?? 0;
      const divisor = method === 'd-hondt' ? won + 1 : won === 0 ? first : 2 * won + 1;
      const quotient = (votes[key] ?? 0) / divisor;
      if (quotient > bestQuotient || (quotient === bestQuotient && best !== undefined
        && ((votes[key] ?? 0) > (votes[best] ?? 0)
          || ((votes[key] ?? 0) === (votes[best] ?? 0)
            && (rank.get(key) ?? 0) < (rank.get(best) ?? 0))))) {
        best = key;
        bestQuotient = quotient;
      }
    }
    if (best === undefined) break;
    allocation[best] += 1;
  }
  return allocation;
}

/**
 * Hare quota with largest remainders over arbitrary string keys (for example
 * Denmark's national 175-seat entitlement). Ties break by remainder, then
 * votes, then the supplied key rank.
 */
function allocateLargestRemainderByKey(
  votes: Record<string, number>,
  keys: string[],
  seats: number,
  keyRank: (key: string) => number,
): Record<string, number> {
  const allocation: Record<string, number> = Object.fromEntries(keys.map(key => [key, 0]));
  const eligible = keys.filter(key => (votes[key] ?? 0) > 0);
  if (seats <= 0 || eligible.length === 0) return allocation;
  const total = eligible.reduce((sum, key) => sum + (votes[key] ?? 0), 0);
  if (total <= 0) return allocation;
  const quota = total / seats;
  const remainders: Array<{ key: string; remainder: number; votes: number }> = [];
  let assigned = 0;
  for (const key of eligible) {
    const value = votes[key] ?? 0;
    const exact = value / quota;
    const base = Math.min(seats, Math.floor(exact + 1e-9));
    allocation[key] = base;
    assigned += base;
    remainders.push({ key, remainder: exact - base, votes: value });
  }
  let remaining = seats - assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes
    || keyRank(a.key) - keyRank(b.key));
  let index = 0;
  while (remaining > 0 && remainders.length > 0) {
    const entry = remainders[index % remainders.length];
    allocation[entry.key] = (allocation[entry.key] ?? 0) + 1;
    remaining -= 1;
    index += 1;
  }
  // Defensive completion for tiny electorates with fewer positive lists than seats.
  while (remaining > 0) {
    let best: string | undefined;
    let bestQuotient = -1;
    for (const key of eligible) {
      const value = votes[key] ?? 0;
      const won = allocation[key] ?? 0;
      const quotient = value / (won + 1);
      if (quotient > bestQuotient + 1e-12
        || (Math.abs(quotient - bestQuotient) <= 1e-12 && (best === undefined
          || value > (votes[best] ?? 0)
          || (value === (votes[best] ?? 0) && keyRank(key) < keyRank(best))))) {
        best = key;
        bestQuotient = quotient;
      }
    }
    if (best === undefined) break;
    allocation[best] += 1;
    remaining -= 1;
  }
  return positiveRecord(allocation);
}

/** Human-readable highest-averages / quota method label for results copy. */
export function allocationMethodLabel(method: SeatAllocationMethod | undefined, firstDivisor?: number): string {
  if (method === 'block') return 'Block vote (winner takes all)';
  if (method === 'hare-largest-remainder') return 'Hare quota · largest remainder';
  if (method === 'd-hondt') return 'D’Hondt';
  if (method === 'droop-largest-remainder') return 'Droop quota · largest remainder';
  if (firstDivisor !== undefined && Number.isFinite(firstDivisor)
    && Math.abs(firstDivisor - 1) > 1e-9) {
    return `Modified Sainte-Laguë (first divisor ${firstDivisor})`;
  }
  return 'Sainte-Laguë';
}

function positiveRecord(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).filter(([, count]) => count > 0));
}

function tallyPerDistrict(tallies: DistrictTally[], candidateIds: number[], districts: CountryDistricts): Map<string, Record<string, number>> {
  const byDistrict = new Map(tallies.map(tally => [tally.districtId, tally.votes]));
  return new Map(districts.districts.map(district => {
    const raw = byDistrict.get(district.id) ?? {};
    return [district.id, Object.fromEntries(candidateIds.map(id => [String(id), raw[String(id)] ?? 0]))];
  }));
}

function sanitizeTallies(
  tallies: DistrictTally[],
  candidateIds: number[],
  districts: CountryDistricts,
): Map<string, Record<string, number>> {
  const raw = tallyPerDistrict(tallies, candidateIds, districts);
  return new Map(districts.districts.map(district => {
    const votes = raw.get(district.id) ?? {};
    return [district.id, Object.fromEntries(candidateIds.map(id => {
      const value = votes[String(id)];
      return [String(id), typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0];
    }))];
  }));
}

function tacticalTransfersByDistrict(tallies: DistrictTally[]): Map<string, DistrictTacticalTransfers> {
  const map = new Map<string, DistrictTacticalTransfers>();
  for (const tally of tallies) {
    if (tally.tacticalTransfers) map.set(tally.districtId, tally.tacticalTransfers);
  }
  return map;
}

/**
 * Mixed-member proportional allocation:
 * 1. First votes elect one constituency winner per district (with tactical squeeze).
 * 2. Second votes are allocated nationally among parties passing the list
 *    threshold or the constituency-win alternative by highest averages.
 * 3. Each party's seats are distributed across list groups (Länder) by its
 *    second votes there; constituency winners are seated only up to the group
 *    entitlement.
 * 4. Remaining group seats become list seats. With the default `overhang:
 *    'unseat'` (Germany) excess constituency winners are not seated, keeping
 *    the chamber size fixed. With `overhang: 'expand'` (New Zealand) every
 *    constituency winner is seated; parties with more wins than their nominal
 *    entitlement keep the extra overhang seats and the returned total grows.
 */
export function allocateMixedMemberSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
  secondTallies?: DistrictTally[],
  options?: DistrictAllocationOptions,
): DistrictElectionResult {
  const mixed = districts.mixedMember;
  const totalSeats = Math.max(0, Math.floor(mixed?.totalSeats ?? 0));
  const thresholdPercent = mixed?.thresholdPercent ?? 5;
  const thresholdConstituencyWins = mixed?.thresholdConstituencyWins ?? 3;
  const firstTallies = sanitizeTallies(tallies, candidateIds, districts);
  const listTallies = secondTallies ? sanitizeTallies(secondTallies, candidateIds, districts) : firstTallies;
  const transfersByDistrict = tacticalTransfersByDistrict(tallies);
  const candidateKeys = candidateIds.map(id => String(id));

  const districtResults: DistrictResult[] = [];
  const firstVoteWinners = new Map<string, { candidate: number; share: number; votes: number }>();
  for (const district of districts.districts) {
    const raw = firstTallies.get(district.id) ?? {};
    const incumbentId = incumbentCandidateForDistrict(district.id, candidateIds, options);
    const adjustedRaw = applyIncumbentAdvantage(raw, candidateIds, incumbentId);
    const { votes, squeezed, race } = applyTacticalSqueeze(
      adjustedRaw, candidateIds, transfersByDistrict.get(district.id),
    );
    const ordered = rankedCandidates(votes, candidateIds);
    const winner = ordered.length > 0 && (votes[String(ordered[0])] ?? 0) > 0 ? ordered[0] : undefined;
    if (winner !== undefined) {
      const total = totalVotes(votes);
      firstVoteWinners.set(district.id, {
        candidate: winner,
        share: total > 0 ? (votes[String(winner)] ?? 0) / total : 0,
        votes: votes[String(winner)] ?? 0,
      });
    }
    const secondVotes = listTallies.get(district.id) ?? {};
    districtResults.push({
      districtId: district.id,
      votes,
      rawVotes: adjustedRaw,
      secondVotes: Object.fromEntries(candidateKeys.map(key => [key, secondVotes[key] ?? 0])),
      squeezed,
      race,
      winners: [],
      ...(winner !== undefined ? { firstVoteWinner: winner } : {}),
      seats: {},
    });
  }

  const zeroVotes = () => Object.fromEntries(candidateKeys.map(key => [key, 0])) as Record<string, number>;
  const nationalSecondVotes = zeroVotes();
  for (const district of districts.districts) {
    const secondVotes = listTallies.get(district.id) ?? {};
    for (const key of candidateKeys) nationalSecondVotes[key] += secondVotes[key] ?? 0;
  }
  const totalSecondVotes = Object.values(nationalSecondVotes).reduce((sum, count) => sum + count, 0);

  const directWins = new Map<number, number>();
  for (const winner of firstVoteWinners.values()) {
    directWins.set(winner.candidate, (directWins.get(winner.candidate) ?? 0) + 1);
  }

  const eligibleIds = candidateIds.filter(id => {
    const votes = nationalSecondVotes[String(id)] ?? 0;
    if (votes <= 0) return false;
    const aboveThreshold = thresholdPercent <= 0
      || votes * 100 >= thresholdPercent * totalSecondVotes;
    const enoughWins = thresholdConstituencyWins > 0
      && (directWins.get(id) ?? 0) >= thresholdConstituencyWins;
    return aboveThreshold || enoughWins;
  });

  const partySeats = totalSecondVotes > 0 && totalSeats > 0 && eligibleIds.length > 0
    ? allocateHighestAverages(nationalSecondVotes, eligibleIds, totalSeats, 'sainte-lague')
    : {};
  if (mixed?.overhang === 'expand') {
    // New Zealand MMP: electorate winners are always seated. A party with
    // more electorate wins than its 120-seat entitlement keeps the extra
    // overhang seats, increasing the total House size.
    for (const id of eligibleIds) {
      const key = String(id);
      partySeats[key] = Math.max(partySeats[key] ?? 0, directWins.get(id) ?? 0);
    }
  }

  const allDistrictsCovered = districts.groups.length > 0 && districts.districts.every(district =>
    districts.groups.filter(group => group.districtIds.includes(district.id)).length === 1);
  const regionalLists = mixed?.regionalLists !== false && allDistrictsCovered;
  const listGroups = regionalLists
    ? districts.groups.map(group => ({ id: group.id, districtIds: [...group.districtIds] }))
    : [{ id: 'national', districtIds: districts.districts.map(district => district.id) }];
  const groupIds = listGroups.map(group => group.id);
  const districtGroup = new Map<string, string>();
  for (const group of listGroups) {
    for (const districtId of group.districtIds) districtGroup.set(districtId, group.id);
  }

  const groupVotes = new Map<string, Record<string, number>>();
  for (const group of listGroups) {
    const votes = zeroVotes();
    for (const districtId of group.districtIds) {
      const secondVotes = listTallies.get(districtId) ?? {};
      for (const key of candidateKeys) votes[key] += secondVotes[key] ?? 0;
    }
    groupVotes.set(group.id, votes);
  }

  const landSeats = new Map<string, Record<string, number>>();
  for (const groupId of groupIds) landSeats.set(groupId, zeroVotes());
  for (const id of eligibleIds) {
    const key = String(id);
    const entitlement = partySeats[key] ?? 0;
    if (entitlement <= 0) continue;
    const groupPartyVotes: Record<string, number> = {};
    for (const group of listGroups) {
      groupPartyVotes[group.id] = groupVotes.get(group.id)?.[key] ?? 0;
    }
    const distributed = allocateHighestAveragesByKey(groupPartyVotes, groupIds, entitlement, 'sainte-lague');
    for (const group of listGroups) {
      const seats = landSeats.get(group.id)!;
      seats[key] += distributed[group.id] ?? 0;
    }
  }

  const seatedDistricts = new Set<string>();
  const groupConstituencySeats = new Map<string, Record<string, number>>();
  const groupListSeats = new Map<string, Record<string, number>>();
  for (const group of listGroups) {
    const constituency = zeroVotes();
    const list = zeroVotes();
    const entitled = landSeats.get(group.id)!;
    const winnersByParty = new Map<number, Array<{ districtId: string; share: number; votes: number }>>();
    for (const district of districts.districts) {
      if (districtGroup.get(district.id) !== group.id) continue;
      const winner = firstVoteWinners.get(district.id);
      if (!winner) continue;
      const listForParty = winnersByParty.get(winner.candidate) ?? [];
      listForParty.push({ districtId: district.id, share: winner.share, votes: winner.votes });
      winnersByParty.set(winner.candidate, listForParty);
    }
    for (const id of candidateIds) {
      const key = String(id);
      const entitlement = entitled[key] ?? 0;
      const winners = (winnersByParty.get(id) ?? []).sort((a, b) =>
        b.share - a.share || b.votes - a.votes || a.districtId.localeCompare(b.districtId));
      const seatedCount = Math.min(entitlement, winners.length);
      for (let index = 0; index < seatedCount; index++) {
        seatedDistricts.add(winners[index].districtId);
        constituency[key] += 1;
      }
      const listCount = Math.max(0, entitlement - seatedCount);
      if (listCount > 0) list[key] += listCount;
    }
    groupConstituencySeats.set(group.id, constituency);
    groupListSeats.set(group.id, list);
  }

  for (const result of districtResults) {
    const winner = result.firstVoteWinner;
    if (winner !== undefined && seatedDistricts.has(result.districtId)) {
      const key = String(winner);
      result.winners = [winner];
      result.seats = { [key]: 1 };
    }
  }

  const groupResults: DistrictGroupResult[] = listGroups.map(group => {
    const constituency = groupConstituencySeats.get(group.id) ?? zeroVotes();
    const list = groupListSeats.get(group.id) ?? zeroVotes();
    const seats = zeroVotes();
    for (const key of candidateKeys) seats[key] = (constituency[key] ?? 0) + (list[key] ?? 0);
    return {
      groupId: group.id,
      votes: groupVotes.get(group.id) ?? zeroVotes(),
      seats: positiveRecord(seats),
      listSeats: positiveRecord(list),
      constituencySeats: positiveRecord(constituency),
    };
  });

  const seatsByParty: Record<string, number> = {};
  const listSeatsByParty: Record<string, number> = {};
  const constituencySeatsByParty: Record<string, number> = {};
  for (const group of groupResults) {
    for (const [key, count] of Object.entries(group.seats)) {
      seatsByParty[key] = (seatsByParty[key] ?? 0) + count;
    }
    for (const [key, count] of Object.entries(group.listSeats ?? {})) {
      listSeatsByParty[key] = (listSeatsByParty[key] ?? 0) + count;
    }
    for (const [key, count] of Object.entries(group.constituencySeats ?? {})) {
      constituencySeatsByParty[key] = (constituencySeatsByParty[key] ?? 0) + count;
    }
  }

  const allocatedTotal = Object.values(seatsByParty).reduce((sum, count) => sum + count, 0);
  return {
    mode: 'mixed-member-pr',
    districts: districtResults,
    groups: groupResults,
    seatsByParty,
    listSeatsByParty,
    constituencySeatsByParty,
    totalSeats: mixed?.overhang === 'expand' && allocatedTotal > 0 ? allocatedTotal : totalSeats,
  };
}

/**
 * Highest-remainders allocation over arbitrary string keys. Quotas are
 * proportional to `weights`; integer seats go first and remaining seats go to
 * the largest fractional remainders, breaking ties by `tieVotes` then key.
 */
function allocateLargestRemainderByKeys(
  weights: Record<string, number>,
  keys: string[],
  seats: number,
  tieVotes: Record<string, number>,
): Record<string, number> {
  const allocation: Record<string, number> = {};
  if (seats <= 0 || keys.length === 0) return allocation;
  const total = keys.reduce((sum, key) => sum + Math.max(0, weights[key] ?? 0), 0);
  if (total <= 0) return allocation;
  const entries = keys.map(key => {
    const value = Math.max(0, weights[key] ?? 0);
    const exact = seats * value / total;
    const base = Math.min(seats, Math.floor(exact + 1e-9));
    return { key, base, remainder: Math.max(0, exact - base), votes: tieVotes[key] ?? 0 };
  });
  let assigned = entries.reduce((sum, entry) => sum + entry.base, 0);
  if (assigned > seats) {
    // Guard against floating-point floors nudging several near-integers up.
    const ordered = [...entries].sort((a, b) => a.remainder - b.remainder || a.votes - b.votes
      || Number(b.key) - Number(a.key));
    for (let index = 0; index < assigned - seats && index < ordered.length; index++) {
      if (ordered[index].base > 0) ordered[index].base -= 1;
    }
    assigned = entries.reduce((sum, entry) => sum + entry.base, 0);
  }
  for (const entry of entries) allocation[entry.key] = entry.base;
  let remaining = seats - assigned;
  const order = [...entries].sort((a, b) => b.remainder - a.remainder || b.votes - a.votes
    || Number(a.key) - Number(b.key));
  let index = 0;
  while (remaining > 0 && order.length > 0) {
    const entry = order[index % order.length];
    allocation[entry.key] = (allocation[entry.key] ?? 0) + 1;
    remaining -= 1;
    index += 1;
  }
  return allocation;
}

/**
 * Semi-linked mixed-member allocation (e.g. South Korea's National Assembly).
 *
 * 1. Single-member constituencies elect one FPTP winner each with tactical squeeze.
 * 2. A separate nationwide party-list vote (the raw district projection, or
 *    `secondTallies` when supplied) is aggregated across all districts.
 * 3. Qualifying parties get linked seats from the statutory formula:
 *      raw = ((totalSeats - constituency winners from non-qualifying parties)
 *             * party PR vote share - party constituency wins) * linkagePercent / 100
 *    rounded half-up, with values below 1 treated as 0. PR vote share is the
 *    party's share among qualifying (seat-allocating) parties, as under
 *    Article 189(3) of the Public Official Election Act.
 * 4. If linked seats sum below prSeats, the balance is distributed by PR vote
 *    share (Hare largest remainder). If they exceed prSeats, seats are scaled
 *    down to prSeats in proportion to each party's linked seats. If a party did
 *    not qualify (e.g. below threshold and fewer constituency wins), its
 *    constituency winners stay seated but its votes are excluded from the
 *    linked calculation and its winners reduce the base used in step 3.
 *
 * Constituency winners always keep their seats; only the fixed PR tier is
 * allocated by this formula. Zero-vote parties never receive seats.
 */
export function allocateSemiLinkedMixedSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
  secondTallies?: DistrictTally[],
  options?: DistrictAllocationOptions,
): DistrictElectionResult {
  const rules = districts.semiLinked;
  if (!rules) {
    return {
      mode: 'semi-linked-mixed',
      districts: districts.districts.map(district => ({
        districtId: district.id,
        votes: {},
        squeezed: [],
        race: [],
        winners: [],
        seats: {},
      })),
      groups: [],
      seatsByParty: {},
      listSeatsByParty: {},
      constituencySeatsByParty: {},
      totalSeats: 0,
    };
  }
  const totalSeats = Math.max(0, Math.floor(rules.totalSeats));
  const prSeats = Math.max(0, Math.floor(rules.prSeats));
  const linkageRatio = Math.max(0, Math.min(100, rules.linkagePercent ?? 50)) / 100;
  const firstTallies = sanitizeTallies(tallies, candidateIds, districts);
  const listTallies = secondTallies ? sanitizeTallies(secondTallies, candidateIds, districts) : firstTallies;
  const transfersByDistrict = tacticalTransfersByDistrict(tallies);
  const candidateKeys = candidateIds.map(id => String(id));
  const zeroVotes = () => Object.fromEntries(candidateKeys.map(key => [key, 0])) as Record<string, number>;
  const seatsByParty: Record<string, number> = {};
  const addSeats = (seats: Record<string, number>) => {
    for (const [partyId, count] of Object.entries(seats)) {
      seatsByParty[partyId] = (seatsByParty[partyId] ?? 0) + count;
    }
  };

  const districtResults = allocateWinnerTakeAllDistrictResults(
    districts, firstTallies, candidateIds, addSeats, () => 1, false, options, transfersByDistrict,
  );
  const districtWins = new Map<number, number>();
  const constituencySeatsByParty: Record<string, number> = {};
  for (const result of districtResults) {
    const winner = result.winners[0];
    if (winner === undefined) continue;
    districtWins.set(winner, (districtWins.get(winner) ?? 0) + 1);
    constituencySeatsByParty[String(winner)] = (constituencySeatsByParty[String(winner)] ?? 0) + 1;
  }

  const nationalVotes = zeroVotes();
  for (const district of districts.districts) {
    const votes = listTallies.get(district.id) ?? {};
    for (const key of candidateKeys) nationalVotes[key] += votes[key] ?? 0;
  }
  const totalPrVotes = Object.values(nationalVotes).reduce((sum, count) => sum + count, 0);
  const thresholdPercent = rules.thresholdPercent !== undefined && Number.isFinite(rules.thresholdPercent)
    && rules.thresholdPercent > 0 ? rules.thresholdPercent : undefined;
  const thresholdConstituencyWins = rules.thresholdConstituencyWins !== undefined
    && Number.isFinite(rules.thresholdConstituencyWins) && rules.thresholdConstituencyWins >= 1
    ? Math.floor(rules.thresholdConstituencyWins) : undefined;

  const qualifying = new Set<number>();
  for (const id of candidateIds) {
    const votes = nationalVotes[String(id)] ?? 0;
    const wins = districtWins.get(id) ?? 0;
    if (thresholdPercent === undefined && thresholdConstituencyWins === undefined) {
      // No eligibility barrier in force: any party with a PR vote or a
      // constituency win is a seat-allocating party.
      if (votes > 0 || wins > 0) qualifying.add(id);
      continue;
    }
    const aboveThreshold = thresholdPercent !== undefined && votes > 0 && totalPrVotes > 0
      && votes * 100 >= thresholdPercent * totalPrVotes - 1e-9;
    const enoughWins = thresholdConstituencyWins !== undefined && wins >= thresholdConstituencyWins;
    if (aboveThreshold || enoughWins) qualifying.add(id);
  }
  const eligibleIds = candidateIds.filter(id => (nationalVotes[String(id)] ?? 0) > 0 && qualifying.has(id));
  const eligibleTotal = eligibleIds.reduce((sum, id) => sum + (nationalVotes[String(id)] ?? 0), 0);
  let nonEligibleDistrictWins = 0;
  for (const [id, wins] of districtWins) {
    if (!qualifying.has(id)) nonEligibleDistrictWins += wins;
  }
  const baseSeats = Math.max(0, totalSeats - nonEligibleDistrictWins);

  const prSeatsByParty: Record<string, number> = {};
  if (eligibleIds.length > 0 && eligibleTotal > 0 && prSeats > 0) {
    const linked: Record<number, number> = {};
    let linkedTotal = 0;
    for (const id of eligibleIds) {
      const share = (nationalVotes[String(id)] ?? 0) / eligibleTotal;
      const raw = (baseSeats * share - (districtWins.get(id) ?? 0)) * linkageRatio;
      let rounded = Math.floor(raw + 0.5 + 1e-9);
      if (rounded < 1) rounded = 0;
      linked[id] = rounded;
      linkedTotal += rounded;
    }
    const allocation: Record<number, number> = Object.fromEntries(eligibleIds.map(id => [id, linked[id] ?? 0]));
    if (linkedTotal < prSeats) {
      const residual = allocateLargestRemainderByKeys(
        nationalVotes, eligibleIds.map(String), prSeats - linkedTotal, nationalVotes,
      );
      for (const id of eligibleIds) allocation[id] += residual[String(id)] ?? 0;
    } else if (linkedTotal > prSeats) {
      const linkedWeights = Object.fromEntries(eligibleIds.map(id => [String(id), linked[id] ?? 0]));
      const adjusted = allocateLargestRemainderByKeys(
        linkedWeights, eligibleIds.map(String), prSeats, nationalVotes,
      );
      for (const id of eligibleIds) allocation[id] = adjusted[String(id)] ?? 0;
    }
    for (const id of eligibleIds) {
      const seats = allocation[id] ?? 0;
      if (seats > 0) prSeatsByParty[String(id)] = seats;
    }
  }
  const listSeatsByParty = positiveRecord(prSeatsByParty);
  for (const [key, count] of Object.entries(listSeatsByParty)) {
    seatsByParty[key] = (seatsByParty[key] ?? 0) + count;
  }
  const groupId = districts.groups[0]?.id ?? 'national-pr';
  const groupResults: DistrictGroupResult[] = [{
    groupId,
    votes: nationalVotes,
    seats: listSeatsByParty,
  }];
  return {
    mode: 'semi-linked-mixed',
    districts: districtResults,
    groups: groupResults,
    seatsByParty: positiveRecord(seatsByParty),
    listSeatsByParty,
    constituencySeatsByParty: positiveRecord(constituencySeatsByParty),
    totalSeats,
  };
}

function allocateWinnerTakeAllDistrictResults(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  addSeats: (seats: Record<string, number>) => void,
  seatCountFor: (district: CountryDistricts['districts'][number]) => number,
  honorSntv = false,
  options?: DistrictAllocationOptions,
  transfersByDistrict?: ReadonlyMap<string, DistrictTacticalTransfers>,
  honorDistrictPr = false,
): DistrictResult[] {
  const districtResults: DistrictResult[] = [];
  for (const district of districts.districts) {
    const raw = votesByDistrict.get(district.id) ?? {};
    const incumbentId = incumbentCandidateForDistrict(district.id, candidateIds, options);
    const adjustedRaw = applyIncumbentAdvantage(raw, candidateIds, incumbentId);
    if (honorDistrictPr && district.method === 'pr') {
      // A district-block district marked PR (Switzerland's Jura/Neuchâtel
      // Council of States cantons) splits its seats by D'Hondt instead of
      // winner-take-all: no tactical squeeze and no local incumbent edge.
      const seatCount = Math.max(1, Math.floor(seatCountFor(district)));
      const seats = positiveRecord(allocateByMethod(raw, candidateIds, seatCount, 'd-hondt'));
      const ordered = rankedCandidates(raw, candidateIds);
      const winners = ordered
        .filter(id => (seats[String(id)] ?? 0) > 0)
        .sort((a, b) => (seats[String(b)] ?? 0) - (seats[String(a)] ?? 0)
          || (raw[String(b)] ?? 0) - (raw[String(a)] ?? 0) || a - b);
      addSeats(seats);
      districtResults.push({
        districtId: district.id,
        votes: { ...raw },
        rawVotes: { ...raw },
        squeezed: [],
        race: [],
        winners,
        seats,
      });
      continue;
    }
    if (honorSntv && district.method === 'sntv') {
      // Single non-transferable vote: no tactical squeeze; the top `seats`
      // candidates with positive votes win one seat each.
      const seatCount = Math.max(1, Math.floor(seatCountFor(district)));
      const ordered = rankedCandidates(adjustedRaw, candidateIds);
      const elected = ordered
        .filter(id => (adjustedRaw[String(id)] ?? 0) > 0)
        .slice(0, seatCount);
      const seats: Record<string, number> = {};
      for (const id of elected) seats[String(id)] = 1;
      addSeats(seats);
      districtResults.push({
        districtId: district.id,
        votes: { ...adjustedRaw },
        rawVotes: adjustedRaw,
        squeezed: [],
        race: [],
        winners: elected,
        seats,
      });
      continue;
    }
    const { votes, squeezed, race } = applyTacticalSqueeze(
      adjustedRaw, candidateIds, transfersByDistrict?.get(district.id),
    );
    const ordered = rankedCandidates(votes, candidateIds);
    const hasPositiveVote = ordered.length > 0 && (votes[String(ordered[0])] ?? 0) > 0;
    const winner = hasPositiveVote ? ordered[0] : undefined;
    const seatCount = Math.max(1, Math.floor(seatCountFor(district)));
    const seats = winner === undefined ? {} : { [String(winner)]: seatCount };
    addSeats(seats);
    districtResults.push({
      districtId: district.id,
      votes,
      rawVotes: adjustedRaw,
      squeezed,
      race,
      winners: winner === undefined ? [] : [winner],
      seats,
    });
  }
  return districtResults;
}

/**
 * Bonus seats due to the leading list for a majority-bonus rule.
 * Fixed rules return `rule.seats` at or above `thresholdPct`; sliding rules
 * add `seatsPerStep` for each full `stepPct` above the threshold, capped at
 * `maxSeats`. Shares are percentages of valid votes; the threshold and all
 * step boundaries are inclusive. Below the threshold no bonus is awarded.
 */
export function majorityBonusSeats(
  rule: Pick<MajorityBonusRule, 'thresholdPct' | 'seats' | 'sliding'>,
  leaderSharePct: number,
): number {
  if (!Number.isFinite(leaderSharePct) || leaderSharePct < rule.thresholdPct - 1e-9) return 0;
  const base = Math.max(0, Math.floor(rule.seats));
  const sliding = rule.sliding;
  if (!sliding) return base;
  const { stepPct, seatsPerStep, maxSeats } = sliding;
  if (!(stepPct > 0) || !(seatsPerStep >= 0) || !(maxSeats >= base)) return base;
  const steps = Math.max(0, Math.floor((leaderSharePct - rule.thresholdPct) / stepPct + 1e-9));
  return Math.min(Math.floor(maxSeats), base + steps * seatsPerStep);
}

/**
 * Nationwide list tier allocation using the integer electoral measure and
 * largest unused remainders of Greece's Article 100(1)-(3) (PD 26/2012 as
 * amended by Law 4654/2020): the measure is `floor(total eligible votes /
 * seats)`; each eligible list first receives `floor(votes / measure)` seats,
 * then unallocated seats go one each to the largest unused remainders
 * (`votes - seats * measure`), breaking ties by votes then candidate ID.
 * `capacities` optionally caps each list at its national seat total so a party
 * can never receive more list seats than the chamber gave it.
 */
export function allocateNationalListTierSeats(
  votes: Record<string, number>,
  eligibleIds: number[],
  seats: number,
  capacities?: Readonly<Record<string, number>>,
): Record<string, number> {
  const seatCount = Math.max(0, Math.floor(seats));
  const allocation: Record<string, number> = {};
  if (seatCount <= 0) return allocation;
  const capacityOf = (id: number): number => {
    if (!capacities) return seatCount;
    const cap = capacities[String(id)];
    return typeof cap === 'number' && Number.isFinite(cap) ? Math.max(0, Math.floor(cap)) : 0;
  };
  const eligible = [...new Set(eligibleIds)].filter(id =>
    (votes[String(id)] ?? 0) > 0 && capacityOf(id) > 0);
  if (!eligible.length) return allocation;
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (!(total > 0)) return allocation;
  const measure = Math.floor(total / seatCount);
  if (measure <= 0) {
    const fallback = allocateLargestRemainder(votes, eligible, seatCount);
    let assignedFallback = 0;
    for (const id of eligible) {
      const capped = Math.min(capacityOf(id), fallback[String(id)] ?? 0);
      if (capped > 0) allocation[String(id)] = capped;
      assignedFallback += capped;
    }
    let missing = seatCount - assignedFallback;
    const byVotes = [...eligible].sort((a, b) =>
      (votes[String(b)] ?? 0) - (votes[String(a)] ?? 0) || a - b);
    let cursor = 0;
    while (missing > 0 && byVotes.length > 0) {
      const id = byVotes[cursor % byVotes.length];
      if ((allocation[String(id)] ?? 0) < capacityOf(id)) {
        allocation[String(id)] = (allocation[String(id)] ?? 0) + 1;
        missing -= 1;
      }
      cursor += 1;
      if (cursor > seatCount * byVotes.length + byVotes.length) break;
    }
    return positiveRecord(allocation);
  }
  const remainders: Array<{ id: number; remainder: number; votes: number }> = [];
  let assigned = 0;
  for (const id of eligible) {
    const value = votes[String(id)] ?? 0;
    const base = Math.min(capacityOf(id), seatCount, Math.floor(value / measure + 1e-9));
    allocation[String(id)] = base;
    assigned += base;
    remainders.push({ id, remainder: value - base * measure, votes: value });
  }
  if (assigned > seatCount) {
    // Defensive guard for tiny synthetic totals where floor rounding can
    // overfill the tier: remove seats from the lowest remainders first.
    const trim = [...remainders].sort((a, b) =>
      a.remainder - b.remainder || a.votes - b.votes || b.id - a.id);
    for (const entry of trim) {
      if (assigned <= seatCount) break;
      while ((allocation[String(entry.id)] ?? 0) > 0 && assigned > seatCount) {
        allocation[String(entry.id)] -= 1;
        assigned -= 1;
      }
    }
  }
  let remaining = seatCount - assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let index = 0;
  let guard = seatCount * Math.max(1, remainders.length) + remainders.length;
  while (remaining > 0 && remainders.length > 0 && guard > 0) {
    const entry = remainders[index % remainders.length];
    if ((allocation[String(entry.id)] ?? 0) < capacityOf(entry.id)) {
      allocation[String(entry.id)] = (allocation[String(entry.id)] ?? 0) + 1;
      remaining -= 1;
    }
    index += 1;
    guard -= 1;
  }
  return positiveRecord(allocation);
}

function allocateDistrictPrGroups(
  districts: CountryDistricts,
  votesByDistrict: Map<string, Record<string, number>>,
  candidateIds: number[],
  coalitionIds: ReadonlySet<number>,
  addSeats: (seats: Record<string, number>) => void,
): DistrictGroupResult[] {
  const countryEligible = countryThresholdEligibleIds(districts, votesByDistrict, candidateIds, coalitionIds);
  const groupVotes = new Map<string, Record<string, number>>();
  for (const group of districts.groups) {
    const votes: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
    for (const districtId of group.districtIds) {
      const districtVotes = votesByDistrict.get(districtId) ?? {};
      for (const id of candidateIds) votes[String(id)] += districtVotes[String(id)] ?? 0;
    }
    groupVotes.set(group.id, votes);
  }
  const votesAcrossGroups = (ids: string[] | undefined, fallbackId: string): Record<string, number> => {
    const sourceIds = ids?.length ? ids : [fallbackId];
    const combined: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
    for (const groupId of sourceIds) {
      const votes = groupVotes.get(groupId);
      if (!votes) continue;
      for (const id of candidateIds) combined[String(id)] += votes[String(id)] ?? 0;
    }
    return combined;
  };

  const thresholdExemptions = (group: DistrictGroup): Set<number> | undefined => {
    const exception = group.thresholdException;
    if (!exception) return undefined;
    const regionalVotes = groupVotes.get(exception.regionalGroupId);
    if (!regionalVotes) return undefined;
    const regionalTotal = totalVotes(regionalVotes);
    if (regionalTotal <= 0) return undefined;
    const exempt = new Set<number>();
    for (const id of candidateIds) {
      const regionalValue = regionalVotes[String(id)] ?? 0;
      if (regionalValue <= 0) continue;
      if (regionalValue / regionalTotal * 100 + 1e-9 < exception.thresholdPercent) continue;
      if (exception.regionalOnly !== false) {
        let outside = 0;
        for (const [groupId, votes] of groupVotes) {
          if (groupId === exception.regionalGroupId) continue;
          outside += votes[String(id)] ?? 0;
        }
        if (outside > 1e-9) continue;
      }
      exempt.add(id);
    }
    return exempt;
  };

  const groupResultMap = new Map<string, DistrictGroupResult>();
  // Groups without a bonus are allocated first so a bonus group can check
  // separately elected groups against its cap.
  const orderedGroups = [...districts.groups].sort(
    (a, b) => Number(!!a.majorityBonus) - Number(!!b.majorityBonus),
  );
  for (const group of orderedGroups) {
    const ownVotes = groupVotes.get(group.id) ?? {};
    const exemptIds = thresholdExemptions(group);
    let admitted = filterCandidatesByThreshold(
      votesAcrossGroups(group.thresholdVoteGroupIds, group.id),
      ownVotes,
      candidateIds,
      group.threshold,
      exemptIds,
      group.quotientThreshold,
      group.seats,
    );
    if (countryEligible) {
      admitted = admitted.filter(id => countryEligible.has(id) || (exemptIds?.has(id) ?? false));
    }
    const integerQuota = group.integerQuota === true;

    if (group.allocation === 'block') {
      // Winner-take-all list/block group (Egypt's closed-list constituencies):
      // every seat in the group goes to the highest-polling eligible list;
      // ties break by candidate ID. Zero-vote groups award no seats.
      const positive = admitted.filter(id => (ownVotes[String(id)] ?? 0) > 0);
      let leader: number | undefined;
      for (const id of positive) {
        if (leader === undefined
          || (ownVotes[String(id)] ?? 0) > (ownVotes[String(leader)] ?? 0)
          || ((ownVotes[String(id)] ?? 0) === (ownVotes[String(leader)] ?? 0) && id < leader)) {
          leader = id;
        }
      }
      const seats = leader === undefined ? {} : { [String(leader)]: group.seats };
      groupResultMap.set(group.id, { groupId: group.id, votes: ownVotes, seats });
      addSeats(seats);
      continue;
    }

    const bonus = group.majorityBonus;
    let seats: Record<string, number>;
    if (bonus) {
      const bonusVotes = votesAcrossGroups(bonus.voteGroupIds, group.id);
      const bonusTotal = totalVotes(bonusVotes);
      let leader: number | undefined;
      for (const id of candidateIds) {
        const value = bonusVotes[String(id)] ?? 0;
        if (value <= 0) continue;
        if (leader === undefined || value > (bonusVotes[String(leader)] ?? 0)
          || (value === (bonusVotes[String(leader)] ?? 0) && id < leader)) {
          leader = id;
        }
      }
      const leaderShare = leader !== undefined && bonusTotal > 0
        ? ((bonusVotes[String(leader)] ?? 0) / bonusTotal) * 100 : 0;
      if (leader !== undefined && leaderShare >= bonus.thresholdPct - 1e-9) {
        const bonusSeats = Math.max(0, Math.min(group.seats, majorityBonusSeats(bonus, leaderShare)));
        const proportionalSeats = group.seats - bonusSeats;
        const admittedSet = new Set(admitted);
        admittedSet.add(leader);
        seats = allocateByMethod(ownVotes, [...admittedSet], proportionalSeats, group.allocation, group.firstDivisor, integerQuota);
        seats[String(leader)] = (seats[String(leader)] ?? 0) + bonusSeats;

        const capGroupIds = bonus.capGroupIds?.length ? bonus.capGroupIds : [group.id];
        let otherCapSeats = 0;
        for (const groupId of capGroupIds) {
          if (groupId === group.id) continue;
          const otherResult = groupResultMap.get(groupId);
          if (otherResult) otherCapSeats += otherResult.seats[String(leader)] ?? 0;
        }
        const maxInGroup = Math.max(0, bonus.capSeats - otherCapSeats);
        const currentInGroup = seats[String(leader)] ?? 0;
        const others = [...admittedSet].filter(id => id !== leader);
        if (currentInGroup > maxInGroup && others.length > 0) {
          const capped = Math.min(group.seats, maxInGroup);
          const remainingSeats = group.seats - capped;
          const reallocated = allocateByMethod(ownVotes, others, remainingSeats, group.allocation, group.firstDivisor, integerQuota);
          seats = { ...reallocated };
          if (capped > 0) seats[String(leader)] = capped;
        }
      } else {
        seats = allocateByMethod(ownVotes, admitted, group.seats, group.allocation, group.firstDivisor, integerQuota);
      }
    } else {
      const guaranteed = Math.max(0, Math.floor(group.guaranteedSeats ?? 0));
      if (guaranteed > 0) {
        // Guaranteed seats per admitted list (Ukraine's 9 national-list seats),
        // then the remaining seats are allocated proportionally among those
        // lists by the group's normal method.
        const pool = admitted.filter(id => (ownVotes[String(id)] ?? 0) > 0);
        const guaranteedPool = pool.length ? pool : admitted;
        const guaranteedTotal = Math.min(group.seats, guaranteed * guaranteedPool.length);
        const perList = guaranteedPool.length ? Math.floor(guaranteedTotal / guaranteedPool.length) : 0;
        seats = {};
        if (perList > 0) {
          for (const id of guaranteedPool) seats[String(id)] = perList;
        }
        const remaining = group.seats - perList * guaranteedPool.length;
        if (remaining > 0) {
          const extra = allocateByMethod(ownVotes, guaranteedPool, remaining, group.allocation, group.firstDivisor, integerQuota);
          for (const id of guaranteedPool) {
            const count = extra[String(id)] ?? 0;
            if (count > 0) seats[String(id)] = (seats[String(id)] ?? 0) + count;
          }
        }
      } else {
        seats = allocateByMethod(ownVotes, admitted, group.seats, group.allocation, group.firstDivisor, integerQuota);
      }
    }
    groupResultMap.set(group.id, { groupId: group.id, votes: ownVotes, seats });
    addSeats(seats);
  }
  return districts.groups.flatMap(group => {
    const result = groupResultMap.get(group.id);
    return result ? [result] : [];
  });
}

/**
 * Two-tier district-PR with national leveling seats (Sweden's Riksdag,
 * Norway's Storting and Denmark's Folketing):
 * 1. Fixed district seats (`groups[].seats`, one group per district) are
 *    allocated inside each district by modified Sainte-Laguë
 *    (`group.firstDivisor`, then 3, 5, 7…) or D'Hondt when the group config
 *    sets `allocation: 'd-hondt'` (Denmark: 1, 2, 3…). Sweden additionally
 *    lets a party below the national threshold contest a district's fixed
 *    seats at `districtThresholdPercent` (12%).
 * 2. Parties' national entitlements are computed from national votes with
 *    either modified Sainte-Laguë (`leveling.firstDivisor`) or
 *    `nationalAllocation: 'hare-largest-remainder'` (Denmark's Hare quota on
 *    qualifying parties' votes), and `constituencyWinQualifies` can add
 *    district-seat winners to the qualifying set below the threshold:
 *    - `return-surplus` (Sweden): distribute `totalSeats - below-threshold
 *      fixed seats` among qualifying parties; a party over its entitlement
 *      returns its lowest-quotient fixed seats to under-represented parties in
 *      the same district (not in districts with fewer than 3 fixed seats); or
 *    - `exclude-overhang` (Norway, Denmark): distribute `totalSeats - outside
 *      fixed seats` among qualifiers; overhanging parties keep their district
 *      seats and drop out, and the remaining seats are recalculated among the
 *      rest.
 * 3. Adjustment/leveling seats (`totalSeats - fixedSeats`) are placed into
 *    districts by `placement`: `comparison-number` continues each party's odd
 *    comparison numbers into the districts (raw votes for a party with no
 *    district seat); `weighted-quotient` gives each district one seat
 *    (Norway) using the weighted mandate quotient; `danish-regions` places
 *    each party's seats across fixed `regions` with Sainte-Laguë divisors
 *    1, 3, 5… (skipping regional fixed seats) and then within each region's
 *    districts with divisors 1, 4, 7… (skipping district fixed seats).
 * Zero-vote elections award no seats; if no list reaches the national
 * threshold, positive-vote lists fill the chamber defensively.
 */
export function allocateLevelingDistrictPrSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
): DistrictElectionResult {
  const rules = districts.leveling;
  if (!rules) {
    return {
      mode: 'district-pr',
      districts: districts.districts.map(district => ({
        districtId: district.id, votes: {}, squeezed: [], race: [], winners: [], seats: {},
      })),
      groups: [],
      seatsByParty: {},
      totalSeats: 0,
    };
  }
  const groups = districts.groups;
  const keys = candidateIds.map(id => String(id));
  const keyRank = (key: string): number => {
    const value = Number(key);
    return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
  };
  const zeroVotes = (): Record<string, number> =>
    Object.fromEntries(keys.map(key => [key, 0])) as Record<string, number>;
  const votesByDistrict = sanitizeTallies(tallies, candidateIds, districts);
  const groupOrder = new Map(groups.map((group, index) => [group.id, index]));
  const groupVotes = new Map<string, Record<string, number>>();
  for (const group of groups) {
    const votes = zeroVotes();
    for (const districtId of group.districtIds) {
      const source = votesByDistrict.get(districtId) ?? {};
      for (const key of keys) votes[key] = (votes[key] ?? 0) + (source[key] ?? 0);
    }
    groupVotes.set(group.id, votes);
  }
  const nationalVotes = zeroVotes();
  for (const district of districts.districts) {
    const votes = votesByDistrict.get(district.id) ?? {};
    for (const key of keys) nationalVotes[key] = (nationalVotes[key] ?? 0) + (votes[key] ?? 0);
  }
  const nationalTotal = totalVotes(nationalVotes);
  const positiveKeys = keys.filter(key => (nationalVotes[key] ?? 0) > 0);
  let nationalEligible = new Set(positiveKeys.filter(key =>
    nationalTotal > 0 && (nationalVotes[key] ?? 0) * 100 >= rules.thresholdPercent * nationalTotal - 1e-9));
  if (nationalEligible.size === 0) nationalEligible = new Set(positiveKeys);

  const eligibleByGroup = new Map<string, string[]>();
  for (const group of groups) {
    const votes = groupVotes.get(group.id) ?? zeroVotes();
    const groupTotal = totalVotes(votes);
    const eligible = positiveKeys.filter(key => (votes[key] ?? 0) > 0 && (
      rules.districtThresholdPercent === undefined
        ? true
        : nationalEligible.has(key)
          || (rules.districtThresholdPercent > 0 && groupTotal > 0
            && (votes[key] ?? 0) * 100 >= rules.districtThresholdPercent * groupTotal - 1e-9)));
    eligibleByGroup.set(group.id, eligible.length
      ? eligible
      : positiveKeys.filter(key => (votes[key] ?? 0) > 0));
  }

  const groupFixedSeats = new Map<string, Record<string, number>>();
  const groupSeatHistory = new Map<string, Array<{ party: string; quotient: number }>>();
  const fixedSeatsByParty = new Map<string, number>(keys.map(key => [key, 0]));
  for (const group of groups) {
    const votes = groupVotes.get(group.id) ?? zeroVotes();
    const allocation = zeroVotes();
    const history: Array<{ party: string; quotient: number }> = [];
    const firstDivisor = group.firstDivisor !== undefined && Number.isFinite(group.firstDivisor)
      && group.firstDivisor > 0 ? group.firstDivisor : rules.firstDivisor;
    const allocationMethod = group.allocation === 'd-hondt' ? 'd-hondt' : 'sainte-lague';
    const contested = (eligibleByGroup.get(group.id) ?? []).filter(key => (votes[key] ?? 0) > 0);
    for (let seat = 0; seat < group.seats; seat++) {
      let best: string | undefined;
      let bestQuotient = -1;
      for (const key of contested) {
        const won = allocation[key] ?? 0;
        const divisor = allocationMethod === 'd-hondt'
          ? won + 1
          : won === 0 ? firstDivisor : 2 * won + 1;
        const quotient = (votes[key] ?? 0) / divisor;
        if (quotient > bestQuotient || (quotient === bestQuotient && best !== undefined
          && ((votes[key] ?? 0) > (votes[best] ?? 0)
            || ((votes[key] ?? 0) === (votes[best] ?? 0) && keyRank(key) < keyRank(best))))) {
          best = key;
          bestQuotient = quotient;
        }
      }
      if (best === undefined) break;
      allocation[best] = (allocation[best] ?? 0) + 1;
      fixedSeatsByParty.set(best, (fixedSeatsByParty.get(best) ?? 0) + 1);
      history.push({ party: best, quotient: bestQuotient });
    }
    groupFixedSeats.set(group.id, allocation);
    groupSeatHistory.set(group.id, history);
  }

  if (rules.constituencyWinQualifies) {
    for (const key of keys) {
      if ((fixedSeatsByParty.get(key) ?? 0) > 0) nationalEligible.add(key);
    }
  }
  const allocateNational = (eligible: Set<string>, pool: number): Record<string, number> => {
    if (pool <= 0 || eligible.size === 0) return {};
    const eligibleKeys = keys.filter(key => eligible.has(key));
    return rules.nationalAllocation === 'hare-largest-remainder'
      ? allocateLargestRemainderByKey(nationalVotes, eligibleKeys, pool, keyRank)
      : allocateHighestAveragesByKey(nationalVotes, eligibleKeys, pool, 'sainte-lague', rules.firstDivisor);
  };
  let nationalAllocation: Record<string, number> = {};
  if (nationalEligible.size > 0 && nationalTotal > 0 && rules.totalSeats > 0) {
    if (rules.overhang === 'exclude-overhang') {
      let remaining = new Set(nationalEligible);
      for (let round = 0; round <= keys.length && remaining.size > 0; round++) {
        const outsideFixed = keys
          .filter(key => !remaining.has(key))
          .reduce((sum, key) => sum + (fixedSeatsByParty.get(key) ?? 0), 0);
        const pool = Math.max(0, rules.totalSeats - outsideFixed);
        if (pool <= 0) break;
        const allocation = allocateNational(remaining, pool);
        const overhang = keys.filter(key => remaining.has(key)
          && (fixedSeatsByParty.get(key) ?? 0) > (allocation[key] ?? 0));
        if (overhang.length === 0) {
          nationalAllocation = allocation;
          break;
        }
        for (const key of overhang) remaining.delete(key);
        if (remaining.size === 0) break;
      }
    } else {
      const belowThresholdFixed = keys
        .filter(key => !nationalEligible.has(key))
        .reduce((sum, key) => sum + (fixedSeatsByParty.get(key) ?? 0), 0);
      const pool = Math.max(0, rules.totalSeats - belowThresholdFixed);
      if (pool > 0) {
        nationalAllocation = allocateNational(nationalEligible, pool);
      }
      let guard = rules.totalSeats * 2 + keys.length * 2;
      while (guard-- > 0) {
        const overParties = keys.filter(key => nationalEligible.has(key)
            && (fixedSeatsByParty.get(key) ?? 0) > (nationalAllocation[key] ?? 0))
          .sort((a, b) => ((fixedSeatsByParty.get(b) ?? 0) - (nationalAllocation[b] ?? 0))
            - ((fixedSeatsByParty.get(a) ?? 0) - (nationalAllocation[a] ?? 0)) || keyRank(a) - keyRank(b));
        const party = overParties[0];
        if (party === undefined) break;
        let chosen: { groupId: string; quotient: number } | undefined;
        for (const group of groups) {
          if (group.seats < 3) continue;
          const partySeats = (groupSeatHistory.get(group.id) ?? []).filter(entry => entry.party === party);
          if (partySeats.length === 0) continue;
          const lowest = partySeats.reduce((min, entry) =>
            entry.quotient < min.quotient ? entry : min, partySeats[0]);
          if (chosen === undefined || lowest.quotient < chosen.quotient - 1e-12
            || (Math.abs(lowest.quotient - chosen.quotient) <= 1e-12
              && (groupOrder.get(group.id) ?? 0) < (groupOrder.get(chosen.groupId) ?? 0))) {
            chosen = { groupId: group.id, quotient: lowest.quotient };
          }
        }
        if (chosen === undefined) break;
        const groupVotesHere = groupVotes.get(chosen.groupId) ?? zeroVotes();
        const fixedHere = groupFixedSeats.get(chosen.groupId) ?? zeroVotes();
        const recipientPool = (eligibleByGroup.get(chosen.groupId) ?? []).filter(key =>
          key !== party && (groupVotesHere[key] ?? 0) > 0
          && (fixedSeatsByParty.get(key) ?? 0) < (nationalAllocation[key] ?? 0));
        const group = groups.find(entry => entry.id === chosen.groupId);
        const firstDivisor = group?.firstDivisor !== undefined && Number.isFinite(group.firstDivisor)
          && group.firstDivisor > 0 ? group.firstDivisor : rules.firstDivisor;
        let recipient: string | undefined;
        let recipientQuotient = -1;
        for (const key of recipientPool) {
          const won = fixedHere[key] ?? 0;
          const divisor = won === 0 ? firstDivisor : 2 * won + 1;
          const quotient = (groupVotesHere[key] ?? 0) / divisor;
          if (quotient > recipientQuotient || (quotient === recipientQuotient && recipient !== undefined
            && ((groupVotesHere[key] ?? 0) > (groupVotesHere[recipient] ?? 0)
              || ((groupVotesHere[key] ?? 0) === (groupVotesHere[recipient] ?? 0)
                && keyRank(key) < keyRank(recipient))))) {
            recipient = key;
            recipientQuotient = quotient;
          }
        }
        if (recipient === undefined) break;
        fixedHere[party] = Math.max(0, (fixedHere[party] ?? 0) - 1);
        fixedSeatsByParty.set(party, Math.max(0, (fixedSeatsByParty.get(party) ?? 0) - 1));
        const history = groupSeatHistory.get(chosen.groupId) ?? [];
        const removable = history.findIndex(entry =>
          entry.party === party && Math.abs(entry.quotient - chosen!.quotient) <= 1e-9);
        if (removable >= 0) history.splice(removable, 1);
        else {
          for (let index = history.length - 1; index >= 0; index--) {
            if (history[index].party === party) {
              history.splice(index, 1);
              break;
            }
          }
        }
        fixedHere[recipient] = (fixedHere[recipient] ?? 0) + 1;
        fixedSeatsByParty.set(recipient, (fixedSeatsByParty.get(recipient) ?? 0) + 1);
      }
    }
  }

  const adjustmentByParty: Record<string, number> = {};
  for (const key of keys) {
    const entitlement = rules.overhang === 'exclude-overhang'
      ? (nationalAllocation[key] ?? 0)
      : nationalEligible.has(key) ? (nationalAllocation[key] ?? 0) : 0;
    const fixed = fixedSeatsByParty.get(key) ?? 0;
    const need = Math.max(0, entitlement - fixed);
    if (need > 0) adjustmentByParty[key] = need;
  }

  const groupFinalSeats = new Map<string, Record<string, number>>();
  const placedByGroup = new Map<string, Record<string, number>>();
  for (const group of groups) {
    groupFinalSeats.set(group.id, { ...(groupFixedSeats.get(group.id) ?? zeroVotes()) });
    placedByGroup.set(group.id, zeroVotes());
  }
  if (rules.placement === 'danish-regions' && rules.regions?.length) {
    const regions = rules.regions;
    const groupByDistrict = new Map<string, string>();
    for (const group of groups) {
      for (const districtId of group.districtIds) groupByDistrict.set(districtId, group.id);
    }
    const regionGroupIds = new Map<string, string[]>();
    for (const region of regions) {
      regionGroupIds.set(region.id, region.districtIds
        .map(districtId => groupByDistrict.get(districtId))
        .filter((groupId): groupId is string => groupId !== undefined));
    }
    const regionVotes = new Map<string, Record<string, number>>();
    const regionFixed = new Map<string, Record<string, number>>();
    const regionLeveling = new Map<string, Record<string, number>>();
    for (const region of regions) {
      const votes = zeroVotes();
      const fixed = zeroVotes();
      for (const groupId of regionGroupIds.get(region.id) ?? []) {
        const groupVote = groupVotes.get(groupId) ?? zeroVotes();
        const groupFixed = groupFixedSeats.get(groupId) ?? zeroVotes();
        for (const key of keys) {
          votes[key] += groupVote[key] ?? 0;
          fixed[key] += groupFixed[key] ?? 0;
        }
      }
      regionVotes.set(region.id, votes);
      regionFixed.set(region.id, fixed);
      regionLeveling.set(region.id, zeroVotes());
    }
    // §78: distribute each party's leveling seats across regions with
    // Sainte-Laguë divisors 1, 3, 5… (fixed seats in the region count as
    // skipped quotients) while respecting each region's fixed leveling total.
    const partyRemaining: Record<string, number> = { ...adjustmentByParty };
    const regionPlaced = new Map<string, number>(regions.map(region => [region.id, 0]));
    const totalAdjustment = keys.reduce((sum, key) => sum + (adjustmentByParty[key] ?? 0), 0);
    let placedLeveling = 0;
    while (placedLeveling < totalAdjustment) {
      let best: { region: string; key: string; quotient: number; votes: number; regionIndex: number } | undefined;
      for (let regionIndex = 0; regionIndex < regions.length; regionIndex++) {
        const region = regions[regionIndex];
        if ((region.levelingSeats - (regionPlaced.get(region.id) ?? 0)) <= 0) continue;
        const votes = regionVotes.get(region.id)!;
        const fixed = regionFixed.get(region.id)!;
        const placed = regionLeveling.get(region.id)!;
        for (const key of keys) {
          if ((partyRemaining[key] ?? 0) <= 0) continue;
          const regionVotesForKey = votes[key] ?? 0;
          if (regionVotesForKey <= 0) continue;
          const current = (fixed[key] ?? 0) + (placed[key] ?? 0);
          const quotient = regionVotesForKey / (1 + 2 * current);
          if (!best || quotient > best.quotient + 1e-12
            || (Math.abs(quotient - best.quotient) <= 1e-12 && (regionVotesForKey > best.votes
              || (regionVotesForKey === best.votes && (keyRank(key) < keyRank(best.key)
                || (keyRank(key) === keyRank(best.key) && regionIndex < best.regionIndex)))))) {
            best = { region: region.id, key, quotient, votes: regionVotesForKey, regionIndex };
          }
        }
      }
      if (!best) {
        // Defensive fallback for parties with no votes in regions that still have capacity.
        let placed = false;
        for (const region of regions) {
          if ((region.levelingSeats - (regionPlaced.get(region.id) ?? 0)) <= 0) continue;
          const key = keys.find(entry => (partyRemaining[entry] ?? 0) > 0);
          if (!key) break;
          regionLeveling.get(region.id)![key] += 1;
          partyRemaining[key] -= 1;
          regionPlaced.set(region.id, (regionPlaced.get(region.id) ?? 0) + 1);
          placedLeveling += 1;
          placed = true;
          break;
        }
        if (!placed) break;
        continue;
      }
      regionLeveling.get(best.region)![best.key] += 1;
      partyRemaining[best.key] -= 1;
      regionPlaced.set(best.region, (regionPlaced.get(best.region) ?? 0) + 1);
      placedLeveling += 1;
    }
    // §79: distribute each party's regional leveling seats across that
    // region's districts with divisors 1, 4, 7… (fixed district seats count
    // as skipped quotients).
    for (const region of regions) {
      const placed = regionLeveling.get(region.id)!;
      for (const key of keys) {
        let remaining = placed[key] ?? 0;
        while (remaining > 0) {
          let bestGroupId: string | undefined;
          let bestQuotient = -1;
          let bestVotes = -1;
          for (const groupId of regionGroupIds.get(region.id) ?? []) {
            const groupVotesHere = groupVotes.get(groupId) ?? zeroVotes();
            const groupFixed = groupFixedSeats.get(groupId) ?? zeroVotes();
            const districtVotes = groupVotesHere[key] ?? 0;
            const current = (groupFixed[key] ?? 0) + (placedByGroup.get(groupId)?.[key] ?? 0);
            const quotient = districtVotes / (1 + 3 * current);
            if (!bestGroupId || quotient > bestQuotient + 1e-12
              || (Math.abs(quotient - bestQuotient) <= 1e-12 && (districtVotes > bestVotes
                || (districtVotes === bestVotes
                  && (groupOrder.get(groupId) ?? 0) < (groupOrder.get(bestGroupId) ?? 0))))) {
              bestGroupId = groupId;
              bestQuotient = quotient;
              bestVotes = districtVotes;
            }
          }
          if (!bestGroupId) break;
          const finalSeats = groupFinalSeats.get(bestGroupId)!;
          finalSeats[key] = (finalSeats[key] ?? 0) + 1;
          const placedHere = placedByGroup.get(bestGroupId)!;
          placedHere[key] = (placedHere[key] ?? 0) + 1;
          remaining -= 1;
        }
      }
    }
  } else if (rules.placement === 'comparison-number') {
    for (const key of keys) {
      const count = adjustmentByParty[key] ?? 0;
      for (let step = 0; step < count; step++) {
        let bestGroupId: string | undefined;
        let bestQuotient = -1;
        let bestVotes = -1;
        for (const group of groups) {
          const votes = groupVotes.get(group.id) ?? zeroVotes();
          const districtVotes = votes[key] ?? 0;
          const current = groupFinalSeats.get(group.id)?.[key] ?? 0;
          const divisor = current === 0 ? 1 : 2 * current + 1;
          const quotient = districtVotes / divisor;
          if (quotient > bestQuotient + 1e-12 || (Math.abs(quotient - bestQuotient) <= 1e-12
            && (bestGroupId === undefined || districtVotes > bestVotes
              || (districtVotes === bestVotes
                && (groupOrder.get(group.id) ?? 0) < (groupOrder.get(bestGroupId) ?? 0))))) {
            bestGroupId = group.id;
            bestQuotient = quotient;
            bestVotes = districtVotes;
          }
        }
        if (bestGroupId === undefined) break;
        const finalSeats = groupFinalSeats.get(bestGroupId)!;
        finalSeats[key] = (finalSeats[key] ?? 0) + 1;
        const placed = placedByGroup.get(bestGroupId)!;
        placed[key] = (placed[key] ?? 0) + 1;
      }
    }
  } else {
    const need: Record<string, number> = { ...adjustmentByParty };
    const candidates: Array<{
      groupId: string; key: string; weighted: number; votes: number; groupIndex: number;
    }> = [];
    for (const group of groups) {
      const votes = groupVotes.get(group.id) ?? zeroVotes();
      const districtTotal = totalVotes(votes);
      const average = group.seats > 0 ? districtTotal / group.seats : 0;
      const fixedHere = groupFixedSeats.get(group.id) ?? zeroVotes();
      for (const key of keys) {
        if ((need[key] ?? 0) <= 0) continue;
        const districtVotes = votes[key] ?? 0;
        const fixedCount = fixedHere[key] ?? 0;
        const mandateQuotient = fixedCount > 0 ? districtVotes / (1 + 2 * fixedCount) : districtVotes;
        candidates.push({
          groupId: group.id,
          key,
          weighted: average > 0 ? mandateQuotient / average : 0,
          votes: districtVotes,
          groupIndex: groupOrder.get(group.id) ?? 0,
        });
      }
    }
    candidates.sort((a, b) => b.weighted - a.weighted || b.votes - a.votes
      || keyRank(a.key) - keyRank(b.key) || a.groupIndex - b.groupIndex);
    const usedGroups = new Set<string>();
    for (const candidate of candidates) {
      if (rules.onePerDistrict && usedGroups.has(candidate.groupId)) continue;
      if ((need[candidate.key] ?? 0) <= 0) continue;
      if (rules.onePerDistrict) usedGroups.add(candidate.groupId);
      need[candidate.key] = (need[candidate.key] ?? 0) - 1;
      const finalSeats = groupFinalSeats.get(candidate.groupId)!;
      finalSeats[candidate.key] = (finalSeats[candidate.key] ?? 0) + 1;
      const placed = placedByGroup.get(candidate.groupId)!;
      placed[candidate.key] = (placed[candidate.key] ?? 0) + 1;
    }
  }

  const groupResults: DistrictGroupResult[] = groups.map(group => {
    const finalSeats = groupFinalSeats.get(group.id) ?? groupFixedSeats.get(group.id) ?? zeroVotes();
    const seats: Record<string, number> = {};
    for (const key of keys) {
      const count = finalSeats[key] ?? 0;
      if (count > 0) seats[key] = count;
    }
    return {
      groupId: group.id,
      votes: groupVotes.get(group.id) ?? zeroVotes(),
      seats,
    };
  });
  const seatsByParty: Record<string, number> = {};
  for (const group of groupResults) {
    for (const [key, count] of Object.entries(group.seats)) {
      seatsByParty[key] = (seatsByParty[key] ?? 0) + count;
    }
  }
  const constituencySeatsByParty: Record<string, number> = {};
  const levelingSeatsByParty: Record<string, number> = {};
  for (const key of keys) {
    const fixed = fixedSeatsByParty.get(key) ?? 0;
    if (fixed > 0) constituencySeatsByParty[key] = fixed;
    const placed = groups.reduce((sum, group) => sum + (placedByGroup.get(group.id)?.[key] ?? 0), 0);
    if (placed > 0) levelingSeatsByParty[key] = placed;
  }
  const districtResults: DistrictResult[] = districts.districts.map(district => {
    const votes = votesByDistrict.get(district.id) ?? zeroVotes();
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
  return {
    mode: 'district-pr',
    districts: districtResults,
    groups: groupResults,
    seatsByParty: positiveRecord(seatsByParty),
    constituencySeatsByParty: positiveRecord(constituencySeatsByParty),
    levelingSeatsByParty: positiveRecord(levelingSeatsByParty),
    totalSeats: rules.totalSeats,
  };
}

/**
 * Estonian Riigikogu two-tier allocation (Riigikogu Election Act § 62):
 * 1. In each electoral district, qualifying parties (at least
 *    `thresholdPercent` of valid votes nationwide) win one district seat per
 *    full simple quota (valid district votes / group seats) plus one when the
 *    remainder is at least `districtQuotaRemainderPercent` of the quota. At
 *    party level, personal mandates are included in their party's district
 *    seats.
 * 2. Remaining compensation seats are distributed nationally among the same
 *    qualifying parties by modified D'Hondt divisors 1, 2^e, 3^e, 4^e, …
 *    skipping one leading divisor per district seat already won.
 * Zero-vote elections award no seats.
 */
export function allocateEstonianDistrictPrSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
): DistrictElectionResult {
  const rules = districts.estonian;
  if (!rules) {
    return {
      mode: 'district-pr',
      districts: districts.districts.map(district => ({
        districtId: district.id, votes: {}, squeezed: [], race: [], winners: [], seats: {},
      })),
      groups: [],
      seatsByParty: {},
      totalSeats: 0,
    };
  }
  const keys = candidateIds.map(id => String(id));
  const keyRank = (key: string): number => {
    const value = Number(key);
    return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
  };
  const zeroVotes = (): Record<string, number> =>
    Object.fromEntries(keys.map(key => [key, 0])) as Record<string, number>;
  const votesByDistrict = sanitizeTallies(tallies, candidateIds, districts);

  const groupVotes = new Map<string, Record<string, number>>();
  const groupDistrictVotes = new Map<string, Map<string, Record<string, number>>>();
  for (const group of districts.groups) {
    const totals = zeroVotes();
    const byDistrict = new Map<string, Record<string, number>>();
    for (const districtId of group.districtIds) {
      const votes = votesByDistrict.get(districtId) ?? zeroVotes();
      byDistrict.set(districtId, votes);
      for (const key of keys) totals[key] = (totals[key] ?? 0) + (votes[key] ?? 0);
    }
    groupVotes.set(group.id, totals);
    groupDistrictVotes.set(group.id, byDistrict);
  }

  const nationalVotes = zeroVotes();
  for (const district of districts.districts) {
    const votes = votesByDistrict.get(district.id) ?? zeroVotes();
    for (const key of keys) nationalVotes[key] = (nationalVotes[key] ?? 0) + (votes[key] ?? 0);
  }
  const nationalTotal = totalVotes(nationalVotes);
  const positiveKeys = keys.filter(key => (nationalVotes[key] ?? 0) > 0);
  let eligible = new Set(positiveKeys.filter(key =>
    nationalTotal > 0 && (nationalVotes[key] ?? 0) * 100 >= rules.thresholdPercent * nationalTotal - 1e-9));
  if (eligible.size === 0) eligible = new Set(positiveKeys);

  const districtSeatsByParty = zeroVotes();
  const groupSeatsByParty = new Map<string, Record<string, number>>();
  if (nationalTotal > 0) {
    const remainderShare = rules.districtQuotaRemainderPercent / 100;
    for (const group of districts.groups) {
      const seats = zeroVotes();
      const byDistrict = groupDistrictVotes.get(group.id) ?? new Map();
      // Estonian districts are configured as one group per district. If a
      // group lists several districts, each uses that district's own quota
      // and the group's apportioned seat count.
      const perDistrictSeats = group.seats;
      for (const districtId of group.districtIds) {
        const votes = byDistrict.get(districtId) ?? zeroVotes();
        const districtTotal = totalVotes(votes);
        if (districtTotal <= 0 || perDistrictSeats <= 0) continue;
        for (const key of eligible) {
          const partyVotes = votes[key] ?? 0;
          if (partyVotes <= 0) continue;
          const raw = (partyVotes * perDistrictSeats) / districtTotal;
          let count = Math.floor(raw + 1e-9);
          const remainder = Math.max(0, raw - count);
          if (remainder >= remainderShare - 1e-9) count += 1;
          if (count > 0) {
            seats[key] = (seats[key] ?? 0) + count;
            districtSeatsByParty[key] = (districtSeatsByParty[key] ?? 0) + count;
          }
        }
      }
      groupSeatsByParty.set(group.id, seats);
    }
  }

  const districtSeatTotal = keys.reduce((sum, key) => sum + (districtSeatsByParty[key] ?? 0), 0);
  const compensationByParty = zeroVotes();
  const totalsByParty = { ...districtSeatsByParty };
  const compensationPool = Math.max(0, rules.totalSeats - districtSeatTotal);
  if (compensationPool > 0 && eligible.size > 0 && nationalTotal > 0) {
    const exponent = rules.divisorExponent;
    for (let seat = 0; seat < compensationPool; seat++) {
      let best: string | undefined;
      let bestQuotient = -1;
      for (const key of eligible) {
        const votes = nationalVotes[key] ?? 0;
        if (votes <= 0) continue;
        const divisorIndex = (totalsByParty[key] ?? 0) + 1;
        const divisor = divisorIndex <= 1 ? 1 : divisorIndex ** exponent;
        const quotient = votes / divisor;
        if (best === undefined || quotient > bestQuotient + 1e-12
          || (Math.abs(quotient - bestQuotient) <= 1e-12
            && (votes > (nationalVotes[best] ?? 0)
              || (votes === (nationalVotes[best] ?? 0) && keyRank(key) < keyRank(best))))) {
          best = key;
          bestQuotient = quotient;
        }
      }
      if (best === undefined) break;
      totalsByParty[best] = (totalsByParty[best] ?? 0) + 1;
      compensationByParty[best] = (compensationByParty[best] ?? 0) + 1;
    }
  }

  const groups: DistrictGroupResult[] = districts.groups.map(group => ({
    groupId: group.id,
    votes: groupVotes.get(group.id) ?? zeroVotes(),
    seats: positiveRecord(groupSeatsByParty.get(group.id) ?? {}),
  }));
  const districtResults: DistrictResult[] = districts.districts.map(district => {
    const votes = votesByDistrict.get(district.id) ?? zeroVotes();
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
  return {
    mode: 'district-pr',
    districts: districtResults,
    groups,
    seatsByParty: positiveRecord(totalsByParty),
    constituencySeatsByParty: positiveRecord(districtSeatsByParty),
    compensationSeatsByParty: positiveRecord(compensationByParty),
    totalSeats: rules.totalSeats,
  };
}

export function allocateDistrictSeats(
  mode: Exclude<ElectionMode, 'national-pr'>,
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidates: DistrictCandidateInput[],
  secondTallies?: DistrictTally[],
  options?: DistrictAllocationOptions,
): DistrictElectionResult {
  const candidateIds = candidates.map(candidate => typeof candidate === 'number' ? candidate : candidate.id);
  const allocationOptions: DistrictAllocationOptions = {
    ...options,
    partyByCandidateId: options?.partyByCandidateId ?? partyLookupForCandidates(candidates),
  };
  if (mode === 'mixed-member-pr') {
    return allocateMixedMemberSeats(districts, tallies, candidateIds, secondTallies, allocationOptions);
  }
  if (mode === 'semi-linked-mixed') {
    return allocateSemiLinkedMixedSeats(districts, tallies, candidateIds, secondTallies, allocationOptions);
  }
  if (mode === 'compensatory-pr') {
    return allocateCompensatoryPrSeats(districts, tallies, candidateIds, secondTallies);
  }
  if (mode === 'district-pr' && districts.estonian) {
    return allocateEstonianDistrictPrSeats(districts, tallies, candidateIds);
  }
  if (mode === 'district-pr' && districts.leveling) {
    return allocateLevelingDistrictPrSeats(districts, tallies, candidateIds);
  }
  const coalitionIds = new Set(candidates.flatMap(candidate =>
    typeof candidate === 'number' || !candidate.coalition ? [] : [candidate.id]));
  const votesByDistrict = tallyPerDistrict(tallies, candidateIds, districts);
  const transfersByDistrict = tacticalTransfersByDistrict(tallies);
  const seatsByParty: Record<string, number> = {};
  const addSeats = (seats: Record<string, number>) => {
    for (const [partyId, count] of Object.entries(seats)) {
      seatsByParty[partyId] = (seatsByParty[partyId] ?? 0) + count;
    }
  };

  if (mode === 'district-fptp') {
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, () => 1, false, allocationOptions, transfersByDistrict,
    );
    return { mode, districts: districtResults, groups: [], seatsByParty, totalSeats: districts.districts.length };
  }

  if (mode === 'district-block') {
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, district => districtSeatsAtStake(district),
      false, allocationOptions, transfersByDistrict, true,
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
    // Parallel mixed-member majoritarian: district seats and PR group seats
    // are elected on separate tiers and simply added. Single-member districts
    // use FPTP with tactical squeeze; SNTV districts elect their top `seats`
    // candidates with one non-transferable vote each. The party-list tier
    // aggregates the unsqueezed local vote projection.
    const districtResults = allocateWinnerTakeAllDistrictResults(
      districts, votesByDistrict, candidateIds, addSeats, district => districtSeatsAtStake(district),
      true, allocationOptions, transfersByDistrict,
    );
    const prSeats = districts.groups.reduce((sum, group) => sum + Math.max(0, Math.floor(group.seats)), 0);
    const districtSeats = districts.districts.reduce((sum, district) => sum + districtSeatsAtStake(district), 0);
    const parallel = districts.parallelMixed;
    const vacantDistrictSeats = Math.max(0, Math.floor(parallel?.vacantDistrictSeats ?? 0));
    let groups: DistrictGroupResult[];
    if (parallel?.nationalPr) {
      // One national PR pool (Mexico): raw district votes form the national
      // party vote, then seats are distributed across the configured groups.
      const nationalVotes: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
      for (const district of districts.districts) {
        const votes = votesByDistrict.get(district.id) ?? {};
        for (const id of candidateIds) {
          const value = votes[String(id)];
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
            nationalVotes[String(id)] += value;
          }
        }
      }
      const mrWins: Record<string, number> = {};
      for (const result of districtResults) {
        for (const [key, count] of Object.entries(result.seats)) {
          if (count > 0) mrWins[key] = (mrWins[key] ?? 0) + count;
        }
      }
      const outcome = allocateNationalPrSeats(nationalVotes, mrWins, candidateIds, {
        thresholdPercent: parallel.thresholdPercent,
        maxTotalSeats: parallel.maxTotalSeats,
        maxOverrepresentationPoints: parallel.maxOverrepresentationPoints,
        totalMrSeats: districts.districts.length + vacantDistrictSeats,
        prSeats,
      });
      groups = allocateNationalParallelMixedGroups(
        districts, votesByDistrict, candidateIds, nationalVotes, outcome,
      );
      for (const group of groups) addSeats(group.seats);
    } else {
      groups = allocateDistrictPrGroups(districts, votesByDistrict, candidateIds, coalitionIds, addSeats);
    }
    return {
      mode,
      districts: districtResults,
      groups,
      seatsByParty,
      totalSeats: districtSeats + prSeats + vacantDistrictSeats,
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
  let listSeatsByParty: Record<string, number> | undefined;
  let constituencySeatsByParty: Record<string, number> | undefined;
  const listTier = districts.listTier;
  if (listTier && districts.groups.length === 1 && groups.length === 1) {
    const groupDefinition = districts.groups[0];
    const nationalVotes: Record<string, number> = Object.fromEntries(
      candidateIds.map(id => [String(id), 0]),
    );
    for (const districtId of groupDefinition.districtIds) {
      const districtVotes = votesByDistrict.get(districtId) ?? {};
      for (const id of candidateIds) nationalVotes[String(id)] += districtVotes[String(id)] ?? 0;
    }
    let admitted = filterCandidatesByThreshold(
      nationalVotes, nationalVotes, candidateIds, groupDefinition.threshold,
      undefined, groupDefinition.quotientThreshold, groupDefinition.seats,
    );
    const countryEligible = countryThresholdEligibleIds(districts, votesByDistrict, candidateIds, coalitionIds);
    if (countryEligible) admitted = admitted.filter(id => countryEligible.has(id));
    const groupSeats = groups[0].seats;
    const listSeats = allocateNationalListTierSeats(nationalVotes, admitted, listTier.seats, groupSeats);
    if (Object.keys(listSeats).length > 0) {
      listSeatsByParty = listSeats;
      const constituencySeats: Record<string, number> = {};
      for (const [key, total] of Object.entries(groupSeats)) {
        const remainder = total - (listSeats[key] ?? 0);
        if (remainder > 0) constituencySeats[key] = remainder;
      }
      constituencySeatsByParty = constituencySeats;
    }
  }
  return {
    mode,
    districts: districtResults,
    groups,
    seatsByParty,
    ...(listSeatsByParty ? { listSeatsByParty } : {}),
    ...(constituencySeatsByParty ? { constituencySeatsByParty } : {}),
    totalSeats: districts.groups.reduce((sum, group) => sum + group.seats, 0),
  };
}

/**
 * South African-style two-tier compensatory list PR (Schedule 1A of the
 * Electoral Act 73 of 1998):
 * 1. Regional list seats in each province/group are allocated by Droop quota
 *    and largest remainder from the regional ballot.
 * 2. Parties' overall entitlements for the whole chamber pool both ballots
 *    (when no separate national ballot tallies are supplied, the same local
 *    projection is used for both). The Droop quota uses
 *    totalSeats + 1 - independent seats (independents are not modelled).
 * 3. Initial floors are topped up by up to `maxRemainderSeats` (5) largest
 *    remainders, then remaining seats by the highest average votes per seat
 *    already awarded.
 * 4. A party's national list seats are its overall entitlement minus its
 *    regional seats. If regional seats ever exceed entitlement (overhang,
 *    which Schedule 1A does not address and the 2024 election did not
 *    produce), the overhang party keeps its regional seats and the other
 *    parties' national seats are scaled by largest remainder so the chamber
 *    stays at its fixed size.
 */
export function allocateCompensatoryPrSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
  secondTallies?: DistrictTally[],
): DistrictElectionResult {
  const cfg = districts.compensatoryPr;
  const totalSeats = Math.max(0, Math.floor(cfg?.totalSeats ?? 0));
  const regionalVotesByDistrict = sanitizeTallies(tallies, candidateIds, districts);
  const nationalVotesByDistrict = secondTallies
    ? sanitizeTallies(secondTallies, candidateIds, districts)
    : regionalVotesByDistrict;
  const zeroVotes = () => Object.fromEntries(candidateIds.map(id => [String(id), 0])) as Record<string, number>;

  const districtResults: DistrictResult[] = districts.districts.map(district => {
    const votes = regionalVotesByDistrict.get(district.id) ?? {};
    const ordered = rankedCandidates(votes, candidateIds);
    const hasVote = ordered.length > 0 && (votes[String(ordered[0])] ?? 0) > 0;
    return {
      districtId: district.id,
      votes,
      squeezed: [],
      race: [],
      winners: hasVote ? [ordered[0]] : [],
      seats: {},
    };
  });

  const regionalSeatsByParty: Record<string, number> = {};
  const groups: DistrictGroupResult[] = districts.groups.map(group => {
    const groupVotes = zeroVotes();
    for (const districtId of group.districtIds) {
      const districtVotes = regionalVotesByDistrict.get(districtId) ?? {};
      for (const id of candidateIds) groupVotes[String(id)] += districtVotes[String(id)] ?? 0;
    }
    const groupTotal = totalVotes(groupVotes);
    const seats = totalSeats > 0 && groupTotal > 0
      ? allocateDroopLargestRemainder(groupVotes, candidateIds, group.seats)
      : {};
    for (const [key, count] of Object.entries(seats)) {
      regionalSeatsByParty[key] = (regionalSeatsByParty[key] ?? 0) + count;
    }
    return { groupId: group.id, votes: groupVotes, seats };
  });

  const regionalTotals = zeroVotes();
  const nationalTotals = zeroVotes();
  for (const district of districts.districts) {
    const regional = regionalVotesByDistrict.get(district.id) ?? {};
    const national = nationalVotesByDistrict.get(district.id) ?? {};
    for (const id of candidateIds) {
      regionalTotals[String(id)] += regional[String(id)] ?? 0;
      nationalTotals[String(id)] += national[String(id)] ?? 0;
    }
  }
  const bothVotes = zeroVotes();
  for (const id of candidateIds) {
    bothVotes[String(id)] = (regionalTotals[String(id)] ?? 0) + (nationalTotals[String(id)] ?? 0);
  }
  const totalBothVotes = totalVotes(bothVotes);
  const nationalListSeatsByParty: Record<string, number> = {};
  const seatsByParty: Record<string, number> = {};
  for (const [key, count] of Object.entries(regionalSeatsByParty)) seatsByParty[key] = count;

  if (totalSeats > 0 && totalBothVotes > 0) {
    const positiveIds = candidateIds.filter(id => (bothVotes[String(id)] ?? 0) > 0);
    const quota = droopQuota(totalBothVotes, totalSeats);
    const overall: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
    let assigned = 0;
    if (quota > 0) {
      for (const id of positiveIds) {
        const key = String(id);
        const base = Math.min(totalSeats, Math.floor((bothVotes[key] ?? 0) / quota + 1e-9));
        overall[key] = base;
        assigned += base;
      }
    }
    let remaining = Math.max(0, totalSeats - assigned);
    if (remaining > 0 && positiveIds.length > 0) {
      const maxRemainder = Math.max(0, Math.floor(cfg?.maxRemainderSeats ?? 5));
      const ranked = positiveIds.map(id => {
        const key = String(id);
        const value = bothVotes[key] ?? 0;
        return { id: key, value, remainder: value - (overall[key] ?? 0) * quota };
      }).sort((a, b) =>
        b.remainder - a.remainder || b.value - a.value || Number(a.id) - Number(b.id));
      const secondCount = Math.min(remaining, maxRemainder, ranked.length);
      for (let index = 0; index < secondCount; index++) {
        overall[ranked[index].id] += 1;
        remaining -= 1;
      }
      // Highest average number of votes per seat already awarded (Schedule 1A
      // item 6(c)); parties with no seat yet cannot have a votes-per-seat
      // average and do not compete in this stage.
      let guard = totalSeats + 8;
      while (remaining > 0 && guard-- > 0) {
        let best: string | undefined;
        let bestAverage = -1;
        let bestVotes = -1;
        for (const [key, value] of Object.entries(bothVotes)) {
          if (value <= 0) continue;
          const won = overall[key] ?? 0;
          if (won <= 0) continue;
          const average = value / won;
          if (average > bestAverage + 1e-12
            || (Math.abs(average - bestAverage) <= 1e-12 && (best === undefined
              || value > bestVotes
              || (value === bestVotes && Number(key) < Number(best))))) {
            best = key;
            bestAverage = average;
            bestVotes = value;
          }
        }
        if (best === undefined) {
          // Degenerate case: no party received an initial or remainder seat.
          const fallback = [...positiveIds].sort((a, b) =>
            (bothVotes[String(b)] ?? 0) - (bothVotes[String(a)] ?? 0) || a - b)[0];
          if (fallback === undefined) break;
          best = String(fallback);
        }
        overall[best] = (overall[best] ?? 0) + 1;
        remaining -= 1;
      }
    }

    const rawNational: Record<string, number> = {};
    let hasOverhang = false;
    for (const id of candidateIds) {
      const key = String(id);
      const raw = (overall[key] ?? 0) - (regionalSeatsByParty[key] ?? 0);
      if (raw < 0) hasOverhang = true;
      rawNational[key] = Math.max(0, raw);
    }
    const sumRegional = Object.values(regionalSeatsByParty).reduce((sum, count) => sum + count, 0);
    const targetNational = Math.max(0, totalSeats - sumRegional);
    const positiveRaw = candidateIds
      .map(id => String(id))
      .filter(key => (rawNational[key] ?? 0) > 0);
    const rawSum = positiveRaw.reduce((sum, key) => sum + (rawNational[key] ?? 0), 0);
    if (!hasOverhang || rawSum <= targetNational) {
      for (const key of positiveRaw) {
        nationalListSeatsByParty[key] = rawNational[key];
      }
    } else if (targetNational > 0 && rawSum > 0) {
      // Overhang: keep regional seats fixed and reduce other parties'
      // national seats proportionally by largest remainder to the available
      // national list pool so the chamber stays at its fixed size.
      const exact = new Map(positiveRaw.map(key => [key, (rawNational[key] ?? 0) * targetNational / rawSum]));
      const floorTotal = positiveRaw.reduce((sum, key) => sum + Math.floor(exact.get(key)! + 1e-9), 0);
      for (const key of positiveRaw) {
        const base = Math.floor(exact.get(key)! + 1e-9);
        if (base > 0) nationalListSeatsByParty[key] = base;
      }
      let remainingNat = targetNational - floorTotal;
      const ranked = positiveRaw.map(key => ({
        key,
        fraction: exact.get(key)! - Math.floor(exact.get(key)! + 1e-9),
        votes: bothVotes[key] ?? 0,
      })).sort((a, b) =>
        b.fraction - a.fraction || b.votes - a.votes || Number(a.key) - Number(b.key));
      let index = 0;
      while (remainingNat > 0 && ranked.length > 0) {
        const key = ranked[index % ranked.length].key;
        nationalListSeatsByParty[key] = (nationalListSeatsByParty[key] ?? 0) + 1;
        remainingNat -= 1;
        index += 1;
      }
    }
  }

  for (const [key, count] of Object.entries(nationalListSeatsByParty)) {
    if (count > 0) seatsByParty[key] = (seatsByParty[key] ?? 0) + count;
  }

  return {
    mode: 'compensatory-pr',
    districts: districtResults,
    groups,
    seatsByParty: positiveRecord(seatsByParty),
    nationalListSeatsByParty: positiveRecord(nationalListSeatsByParty),
    totalSeats,
  };
}

export function hasSeatResults(results: PollResult[]): boolean {
  return results.some(result => result.seats !== undefined);
}

/** Statutory chamber total for seat results, including vacant/excluded seats when declared. */
function seatTotalOf(results: PollResult[]): number {
  const declared = results.find(result => typeof result.seatTotal === 'number'
    && Number.isFinite(result.seatTotal) && result.seatTotal > 0)?.seatTotal;
  return declared ?? results.reduce((sum, result) => sum + (result.seats ?? 0), 0);
}

/** Share used for majority tests: seat share in district modes, vote share otherwise. */
export function mandateShareForParties(results: PollResult[], parties: readonly string[]): number {
  if (hasSeatResults(results)) {
    const total = seatTotalOf(results);
    const won = results.reduce((sum, result) => parties.includes(result.candidate.party) ? sum + (result.seats ?? 0) : sum, 0);
    return total > 0 ? won / total * 100 : 0;
  }
  return results.reduce((sum, result) => parties.includes(result.candidate.party) ? sum + result.percentage : sum, 0);
}

export function mandateShareForCandidate(results: PollResult[], partyName: string): number {
  if (hasSeatResults(results)) {
    const total = seatTotalOf(results);
    const won = results.find(result => result.candidate.party === partyName)?.seats ?? 0;
    return total > 0 ? won / total * 100 : 0;
  }
  return results.find(result => result.candidate.party === partyName)?.percentage ?? 0;
}

export function mandateScores(results: PollResult[]): Record<string, number> {
  if (hasSeatResults(results)) {
    const total = seatTotalOf(results);
    return Object.fromEntries(results.map(result => [result.candidate.party,
      total > 0 ? (result.seats ?? 0) / total * 100 : 0]));
  }
  return Object.fromEntries(results.map(result => [result.candidate.party, result.percentage]));
}

/** Stable poll order: share is the only defining measure, then votes and ID. */
export function comparePollResults(a: PollResult, b: PollResult): number {
  return b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id;
}

export function sortResultsByMandate(results: PollResult[]): PollResult[] {
  return hasSeatResults(results)
    ? [...results].sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || comparePollResults(a, b))
    : [...results].sort(comparePollResults);
}
