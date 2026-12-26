import type { PollResult } from '@/types/game';
import type {
  CountryDistricts, DistrictElectionResult, DistrictGroupResult, DistrictResult, DistrictTally, ElectionMode,
  SeatAllocationMethod,
} from '@/types/districts';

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

function allocateHighestAverages(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
  method: 'sainte-lague' | 'd-hondt' = 'sainte-lague',
): Record<string, number> {
  const allocation: Record<string, number> = {};
  const eligible = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  // Exhausted ballots still count toward the total vote in game elections, so
  // every seat is allocated from the initial eligible list.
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

/**
 * Hare quota with largest-remainder seats. Used by the Italian Chamber law
 * (Law 180/2026) and available to any group configured with allocation
 * `hare-largest-remainder`. Ties break by remainder, then votes, then ID.
 */
function allocateLargestRemainder(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
): Record<string, number> {
  const allocation: Record<string, number> = {};
  const eligible = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  if (seats <= 0 || eligible.length === 0) return allocation;
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (total <= 0) return allocation;
  const quota = total / seats;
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
  let remaining = seats - assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let index = 0;
  // With a positive quota, `remaining` is normally smaller than the number of
  // eligible lists; the cycle guards floating-point corner cases.
  while (remaining > 0 && remainders.length > 0) {
    const entry = remainders[index % remainders.length];
    allocation[String(entry.id)] = (allocation[String(entry.id)] ?? 0) + 1;
    remaining -= 1;
    index += 1;
  }
  return allocation;
}

function allocateByMethod(
  votes: Record<string, number>,
  candidateIds: number[],
  seats: number,
  method: SeatAllocationMethod = 'sainte-lague',
): Record<string, number> {
  return method === 'hare-largest-remainder'
    ? allocateLargestRemainder(votes, candidateIds, seats)
    : allocateHighestAverages(votes, candidateIds, seats, method);
}

function sumVotes(votes: Record<string, number>): number {
  return Object.values(votes).reduce((sum, value) => sum + value, 0);
}

function tallyPerDistrict(tallies: DistrictTally[], candidateIds: number[], districts: CountryDistricts): Map<string, Record<string, number>> {
  const byDistrict = new Map(tallies.map(tally => [tally.districtId, tally.votes]));
  return new Map(districts.districts.map(district => {
    const raw = byDistrict.get(district.id) ?? {};
    return [district.id, Object.fromEntries(candidateIds.map(id => [String(id), raw[String(id)] ?? 0]))];
  }));
}

export function allocateDistrictSeats(
  mode: Exclude<ElectionMode, 'national-pr'>,
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
): DistrictElectionResult {
  const votesByDistrict = tallyPerDistrict(tallies, candidateIds, districts);
  const districtResults: DistrictResult[] = [];
  const groupResults: DistrictGroupResult[] = [];
  const seatsByParty: Record<string, number> = {};

  const addSeats = (seats: Record<string, number>) => {
    for (const [partyId, count] of Object.entries(seats)) {
      seatsByParty[partyId] = (seatsByParty[partyId] ?? 0) + count;
    }
  };

  if (mode === 'district-fptp') {
    for (const district of districts.districts) {
      const raw = votesByDistrict.get(district.id) ?? {};
      const { votes, squeezed, race } = applyTacticalSqueeze(raw, candidateIds);
      const ordered = rankedCandidates(votes, candidateIds);
      const hasPositiveVote = ordered.length > 0 && (votes[String(ordered[0])] ?? 0) > 0;
      const winner = hasPositiveVote ? ordered[0] : undefined;
      const seats = winner === undefined ? {} : { [String(winner)]: 1 };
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
  } else {
    for (const district of districts.districts) {
      const votes = votesByDistrict.get(district.id) ?? {};
      const ordered = rankedCandidates(votes, candidateIds);
      districtResults.push({
        districtId: district.id,
        votes,
        squeezed: [],
        race: [],
        winners: ordered[0] === undefined ? [] : [ordered[0]],
        seats: {},
      });
    }

    const groupVotes = new Map<string, Record<string, number>>();
    for (const group of districts.groups) {
      const votes: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
      for (const districtId of group.districtIds) {
        const districtVotes = votesByDistrict.get(districtId) ?? {};
        for (const id of candidateIds) {
          votes[String(id)] += districtVotes[String(id)] ?? 0;
        }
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
    const groupResultMap = new Map<string, DistrictGroupResult>();
    // Groups without a bonus are allocated first so a bonus group can check
    // the separately elected groups against its total seat cap.
    const orderedGroups = [...districts.groups].sort(
      (a, b) => Number(!!a.majorityBonus) - Number(!!b.majorityBonus),
    );
    for (const group of orderedGroups) {
      const ownVotes = groupVotes.get(group.id) ?? {};
      const thresholdVotes = votesAcrossGroups(group.thresholdVoteGroupIds, group.id);
      const thresholdTotal = sumVotes(thresholdVotes);
      let admitted = candidateIds;
      if (group.thresholdPct !== undefined && group.thresholdPct > 0) {
        admitted = candidateIds.filter(id => thresholdTotal > 0
          && ((thresholdVotes[String(id)] ?? 0) / thresholdTotal) * 100 >= group.thresholdPct! - 1e-9);
        // Safeguard for synthetic/edge ballots: if no list clears the threshold,
        // fall back to the lists with votes in this group rather than leaving
        // the group's seats unallocated.
        if (!admitted.some(id => (ownVotes[String(id)] ?? 0) > 0)) {
          admitted = candidateIds.filter(id => (ownVotes[String(id)] ?? 0) > 0);
        }
      }

      let seats: Record<string, number>;
      const bonus = group.majorityBonus;
      if (bonus) {
        const bonusVotes = votesAcrossGroups(bonus.voteGroupIds, group.id);
        const bonusTotal = sumVotes(bonusVotes);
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
          const bonusSeats = Math.max(0, Math.min(group.seats, Math.floor(bonus.seats)));
          const proportionalSeats = group.seats - bonusSeats;
          const admittedSet = new Set(admitted);
          admittedSet.add(leader);
          const proportional = allocateByMethod(ownVotes, [...admittedSet], proportionalSeats, group.allocation);
          seats = { ...proportional };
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
            const reallocated = allocateByMethod(ownVotes, others, remainingSeats, group.allocation);
            seats = { ...reallocated };
            if (capped > 0) seats[String(leader)] = capped;
          }
        } else {
          seats = allocateByMethod(ownVotes, admitted, group.seats, group.allocation);
        }
      } else {
        seats = allocateByMethod(ownVotes, admitted, group.seats, group.allocation);
      }
      groupResultMap.set(group.id, { groupId: group.id, votes: ownVotes, seats });
      addSeats(seats);
    }
    for (const group of districts.groups) {
      const groupResult = groupResultMap.get(group.id);
      if (groupResult) groupResults.push(groupResult);
    }
  }

  return {
    mode,
    districts: districtResults,
    groups: groupResults,
    seatsByParty,
    totalSeats: mode === 'district-fptp' ? districts.districts.length : districts.groups.reduce((sum, group) => sum + group.seats, 0),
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
  return b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id;
}

export function sortResultsByMandate(results: PollResult[]): PollResult[] {
  return hasSeatResults(results)
    ? [...results].sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || comparePollResults(a, b))
    : [...results].sort(comparePollResults);
}
