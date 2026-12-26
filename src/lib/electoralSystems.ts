import type { PollResult } from '@/types/game';
import type {
  CountryDistricts, DistrictElectionResult, DistrictGroupResult, DistrictResult, DistrictTally, ElectionMode,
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

/** Highest-averages allocation over arbitrary string keys (Länder, regions). */
function allocateHighestAveragesByKey(
  votes: Record<string, number>,
  keys: string[],
  seats: number,
  method: 'sainte-lague' | 'd-hondt' = 'sainte-lague',
): Record<string, number> {
  const allocation: Record<string, number> = Object.fromEntries(keys.map(key => [key, 0]));
  const eligible = keys.filter(key => (votes[key] ?? 0) > 0);
  const rank = new Map(keys.map((key, index) => [key, index]));
  for (let seat = 0; seat < seats; seat++) {
    let best: string | undefined;
    let bestQuotient = -1;
    for (const key of eligible) {
      const won = allocation[key] ?? 0;
      const divisor = method === 'd-hondt' ? won + 1 : 2 * won + 1;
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

function tallyPerDistrict(tallies: DistrictTally[], candidateIds: number[], districts: CountryDistricts): Map<string, Record<string, number>> {
  const byDistrict = new Map(tallies.map(tally => [tally.districtId, tally.votes]));
  return new Map(districts.districts.map(district => {
    const raw = byDistrict.get(district.id) ?? {};
    return [district.id, Object.fromEntries(candidateIds.map(id => [String(id), raw[String(id)] ?? 0]))];
  }));
}

function positiveRecord(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).filter(([, count]) => count > 0));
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

/**
 * Fixed-size mixed-member proportional allocation (e.g. the Bundestag after the
 * 2023 reform):
 * 1. First votes elect one constituency winner per district (with the game's
 *    tactical squeeze, mirroring the FPTP district mode).
 * 2. Second votes are allocated nationally among parties passing the list
 *    threshold or the constituency-win alternative by highest averages.
 * 3. Each party's seats are distributed across list groups (Länder) by its
 *    second votes there; constituency winners in each group are seated in
 *    descending first-vote share order only up to the group entitlement.
 * 4. Remaining group seats become list seats. Excess constituency winners are
 *    not seated, so the chamber size stays fixed with no overhang or balance
 *    seats.
 */
export function allocateMixedMemberSeats(
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
  secondTallies?: DistrictTally[],
): DistrictElectionResult {
  const mixed = districts.mixedMember;
  const totalSeats = Math.max(0, Math.floor(mixed?.totalSeats ?? 0));
  const thresholdPercent = mixed?.thresholdPercent ?? 5;
  const thresholdConstituencyWins = mixed?.thresholdConstituencyWins ?? 3;
  const firstTallies = sanitizeTallies(tallies, candidateIds, districts);
  const listTallies = secondTallies ? sanitizeTallies(secondTallies, candidateIds, districts) : firstTallies;
  const candidateKeys = candidateIds.map(id => String(id));

  const districtResults: DistrictResult[] = [];
  const firstVoteWinners = new Map<string, { candidate: number; share: number; votes: number }>();
  for (const district of districts.districts) {
    const raw = firstTallies.get(district.id) ?? {};
    const { votes, squeezed, race } = applyTacticalSqueeze(raw, candidateIds);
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
      rawVotes: raw,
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

  return {
    mode: 'mixed-member-pr',
    districts: districtResults,
    groups: groupResults,
    seatsByParty,
    listSeatsByParty,
    constituencySeatsByParty,
    totalSeats,
  };
}

export function allocateDistrictSeats(
  mode: Exclude<ElectionMode, 'national-pr'>,
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidateIds: number[],
  secondTallies?: DistrictTally[],
): DistrictElectionResult {
  if (mode === 'mixed-member-pr') {
    return allocateMixedMemberSeats(districts, tallies, candidateIds, secondTallies);
  }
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
    for (const group of districts.groups) {
      const votes: Record<string, number> = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
      for (const districtId of group.districtIds) {
        const districtVotes = votesByDistrict.get(districtId) ?? {};
        for (const id of candidateIds) {
          votes[String(id)] += districtVotes[String(id)] ?? 0;
        }
      }
      const seats = allocateHighestAverages(votes, candidateIds, group.seats, group.allocation ?? 'sainte-lague');
      addSeats(seats);
      groupResults.push({ groupId: group.id, votes, seats });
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
