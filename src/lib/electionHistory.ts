import type { GameState, PollResult, PreviousElection, SittingParliament } from '@/types/game';
import type { DistrictElectionResult, ElectionMode } from '@/types/districts';
import { isDistrictMode } from '@/lib/districts';

function buildDistrictHolders(
  result: DistrictElectionResult | undefined,
  partyByCandidateId: Map<string, string>,
): Record<string, string> | undefined {
  if (!result) return undefined;
  const holders: Record<string, string> = {};
  for (const district of result.districts) {
    const seatWinners = Object.entries(district.seats ?? {})
      .map(([id, seats]) => [id, Number(seats)] as const)
      .filter(([, seats]) => Number.isFinite(seats) && seats > 0)
      .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
    // Only record a district holder when the district's own seat allocation
    // names a single party. PR districts have no district-level seats (their
    // seats live in groups), and split multi-member districts have no single
    // holder; the local vote leader is not a seat holder there.
    const winnerId = seatWinners[0]?.[0];
    if (winnerId === undefined) continue;
    const party = partyByCandidateId.get(winnerId);
    if (!party) continue;
    if (seatWinners.some(([id]) => partyByCandidateId.get(id) !== party)) continue;
    holders[district.districtId] = party;
  }
  return Object.keys(holders).length ? holders : undefined;
}

/**
 * Capture the current district election's seat totals by party name.
 *
 * Called when a new term begins, before districtResults is cleared. Keying by
 * party name lets the next election compare parties even if candidate IDs
 * change; a party that did not contest the previous election is treated as new.
 */
export function buildPreviousElection(state: GameState): PreviousElection | undefined {
  const result = state.districtResults;
  if (!result || result.totalSeats <= 0) return undefined;
  if (!state.electoralSystem || !isDistrictMode(state.electoralSystem.mode)) return undefined;

  const partyByCandidateId = new Map<string, string>();
  for (const candidate of state.candidates) {
    partyByCandidateId.set(String(candidate.id), candidate.party);
  }
  for (const poll of state.pollResults) {
    partyByCandidateId.set(String(poll.candidate.id), poll.candidate.party);
  }

  const parties = new Set<string>();
  for (const candidate of state.candidates) parties.add(candidate.party);
  for (const poll of state.pollResults) parties.add(poll.candidate.party);

  const seatsByParty: Record<string, number> = {};
  for (const [candidateId, seats] of Object.entries(result.seatsByParty)) {
    const party = partyByCandidateId.get(candidateId);
    if (!party || !Number.isFinite(seats) || seats <= 0) continue;
    seatsByParty[party] = (seatsByParty[party] ?? 0) + Math.round(seats);
    parties.add(party);
  }
  for (const party of parties) {
    if (!(party in seatsByParty)) seatsByParty[party] = 0;
  }

  const districtHolders = buildDistrictHolders(result, partyByCandidateId);
  return {
    seatsByParty,
    parties: [...parties].sort((a, b) => a.localeCompare(b)),
    mode: result.mode,
    term: state.campaignTerm ?? 1,
    ...(districtHolders ? { districtHolders } : {}),
  };
}

/**
 * Allocate a fixed chamber size (100 dots for the national vote graph) from
 * party shares with largest remainders, including zero-seat contestants.
 */
export function allocateDotSeats(sharesByParty: Record<string, number>, totalSeats = 100): Record<string, number> {
  const entries = Object.entries(sharesByParty).filter(([, share]) => Number.isFinite(share) && share > 0);
  const seatsByParty: Record<string, number> = Object.fromEntries(Object.keys(sharesByParty).map(party => [party, 0]));
  if (!entries.length || totalSeats <= 0) return seatsByParty;
  const total = entries.reduce((sum, [, share]) => sum + share, 0);
  const quotas = entries.map(([party, share]) => {
    const exact = share / total * totalSeats;
    const seats = Math.floor(exact);
    seatsByParty[party] = seats;
    return { party, remainder: exact - seats };
  });
  const assigned = quotas.reduce((sum, quota) => sum + (seatsByParty[quota.party] ?? 0), 0);
  let remaining = totalSeats - assigned;
  for (const quota of quotas.sort((a, b) => b.remainder - a.remainder || a.party.localeCompare(b.party))) {
    if (remaining <= 0) break;
    seatsByParty[quota.party] += 1;
    remaining -= 1;
  }
  return seatsByParty;
}

function partyShares(results: PollResult[]): Record<string, number> {
  const shares: Record<string, number> = {};
  for (const result of results) {
    const party = result.candidate.party;
    if (!party || !Number.isFinite(result.percentage)) continue;
    shares[party] = (shares[party] ?? 0) + result.percentage;
  }
  return shares;
}

/**
 * Snapshot the sitting parliament used by the Parliament graph during a
 * campaign. District modes keep the district election's seat totals; national
 * PR allocates a 100-dot vote-share diagram from the vote shares. The first term
 * passes openingBaseline because the simulation has no earlier election, so
 * the opening poll stands in as the documented baseline.
 */
export function buildSittingParliament(
  mode: ElectionMode | undefined,
  results: PollResult[],
  districtResult: DistrictElectionResult | undefined,
  options: { term?: number; openingBaseline?: boolean } = {},
): SittingParliament | undefined {
  if (!results.length) return undefined;
  const resolvedMode = mode ?? 'national-pr';
  const sharesByParty = partyShares(results);
  const parties = [...new Set([
    ...Object.keys(sharesByParty),
    ...results.map(result => result.candidate.party),
  ])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  if (!parties.length) return undefined;

  if (isDistrictMode(resolvedMode)) {
    if (!districtResult || districtResult.totalSeats <= 0) return undefined;
    const partyByCandidateId = new Map<string, string>();
    for (const result of results) partyByCandidateId.set(String(result.candidate.id), result.candidate.party);
    const seatsByParty: Record<string, number> = Object.fromEntries(parties.map(party => [party, 0]));
    for (const [candidateId, seats] of Object.entries(districtResult.seatsByParty)) {
      const party = partyByCandidateId.get(candidateId);
      if (!party || !Number.isFinite(seats) || seats <= 0) continue;
      seatsByParty[party] = (seatsByParty[party] ?? 0) + Math.round(seats);
    }
    const districtHolders = buildDistrictHolders(districtResult, partyByCandidateId);
    const totalSeats = districtResult.totalSeats
      || Object.values(seatsByParty).reduce((sum, seats) => sum + seats, 0);
    if (totalSeats <= 0) return undefined;
    return {
      seatsByParty,
      sharesByParty,
      parties,
      totalSeats,
      mode: resolvedMode,
      term: options.term,
      ...(options.openingBaseline ? { openingBaseline: true } : {}),
      ...(districtHolders ? { districtHolders } : {}),
    };
  }

  const totalSeats = 100;
  const seatsByParty = allocateDotSeats(sharesByParty, totalSeats);
  for (const party of parties) if (!(party in seatsByParty)) seatsByParty[party] = 0;
  return {
    seatsByParty,
    sharesByParty,
    parties,
    totalSeats,
    mode: resolvedMode,
    term: options.term,
    ...(options.openingBaseline ? { openingBaseline: true } : {}),
  };
}
