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

/**
 * Fixed-size mixed-member proportional allocation (e.g. the Bundestag after the
 * 2023 reform):
 * 1. First votes elect one constituency winner per district (with tactical squeeze).
 * 2. Second votes are allocated nationally among parties passing the list
 *    threshold or the constituency-win alternative by highest averages.
 * 3. Each party's seats are distributed across list groups (Länder) by its
 *    second votes there; constituency winners are seated only up to the group
 *    entitlement.
 * 4. Remaining group seats become list seats; excess constituency winners are
 *    not seated, keeping the chamber size fixed with no overhang/balance seats.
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
  const candidateKeys = candidateIds.map(id => String(id));
  const zeroVotes = () => Object.fromEntries(candidateKeys.map(key => [key, 0])) as Record<string, number>;
  const seatsByParty: Record<string, number> = {};
  const addSeats = (seats: Record<string, number>) => {
    for (const [partyId, count] of Object.entries(seats)) {
      seatsByParty[partyId] = (seatsByParty[partyId] ?? 0) + count;
    }
  };

  const districtResults = allocateWinnerTakeAllDistrictResults(
    districts, firstTallies, candidateIds, addSeats, () => 1,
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

  const groupResultMap = new Map<string, DistrictGroupResult>();
  // Groups without a bonus are allocated first so a bonus group can check
  // separately elected groups against its cap.
  const orderedGroups = [...districts.groups].sort(
    (a, b) => Number(!!a.majorityBonus) - Number(!!b.majorityBonus),
  );
  for (const group of orderedGroups) {
    const ownVotes = groupVotes.get(group.id) ?? {};
    let admitted = filterCandidatesByThreshold(
      votesAcrossGroups(group.thresholdVoteGroupIds, group.id),
      ownVotes,
      candidateIds,
      group.threshold,
    );
    if (countryEligible) admitted = admitted.filter(id => countryEligible.has(id));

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
        const bonusSeats = Math.max(0, Math.min(group.seats, Math.floor(bonus.seats)));
        const proportionalSeats = group.seats - bonusSeats;
        const admittedSet = new Set(admitted);
        admittedSet.add(leader);
        seats = allocateByMethod(ownVotes, [...admittedSet], proportionalSeats, group.allocation);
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
  return districts.groups.flatMap(group => {
    const result = groupResultMap.get(group.id);
    return result ? [result] : [];
  });
}

export function allocateDistrictSeats(
  mode: Exclude<ElectionMode, 'national-pr'>,
  districts: CountryDistricts,
  tallies: DistrictTally[],
  candidates: DistrictCandidateInput[],
  secondTallies?: DistrictTally[],
): DistrictElectionResult {
  const candidateIds = candidates.map(candidate => typeof candidate === 'number' ? candidate : candidate.id);
  if (mode === 'mixed-member-pr') {
    return allocateMixedMemberSeats(districts, tallies, candidateIds, secondTallies);
  }
  if (mode === 'semi-linked-mixed') {
    return allocateSemiLinkedMixedSeats(districts, tallies, candidateIds, secondTallies);
  }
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
  return b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id;
}

export function sortResultsByMandate(results: PollResult[]): PollResult[] {
  return hasSeatResults(results)
    ? [...results].sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || comparePollResults(a, b))
    : [...results].sort(comparePollResults);
}
