import { VALUES, type Candidate, type GameState, type PollResult, type PresidentialElectionState, type VoterTransferEntry } from '@/types/game';
import type { CountryDistricts, DistrictDefinition, DistrictElectionResult, ElectionMode } from '@/types/districts';
import type { ArchivedElection, ArchivedParty } from '@/types/legacy';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { getCountryDistrictsForMode, isDistrictMode } from '@/lib/districts';
import { presidentialMapUnitKey, presidentialMapUnitLabel } from '@/lib/presidentialElection';

const FALLBACK_COLOUR = '#64748b';
const MAX_CLOSEST = 8;
const TIE_EPSILON = 1e-9;

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonNegative(value: unknown): number {
  return Math.max(0, finite(value));
}

function cloneIdeology(candidate: Candidate | undefined): number[] | undefined {
  const vals = candidate?.vals;
  if (!Array.isArray(vals) || !vals.length || !vals.every(value => typeof value === 'number' && Number.isFinite(value))) {
    return undefined;
  }
  return [...vals];
}

function cloneTransfers(transfers: VoterTransferEntry[] | undefined): VoterTransferEntry[] | undefined {
  if (!transfers?.length) return undefined;
  const cloned = transfers
    .filter(entry => entry && typeof entry.from === 'string' && typeof entry.to === 'string'
      && Number.isFinite(entry.count) && entry.count > 0)
    .map(entry => ({
      from: entry.from,
      to: entry.to,
      count: entry.count,
      fromTotal: finite(entry.fromTotal),
      percentage: finite(entry.percentage),
    }));
  return cloned.length ? cloned : undefined;
}

function archiveParliamentaryParties(
  results: PollResult[],
  seatMode: boolean,
  districtResult: DistrictElectionResult | undefined,
): ArchivedParty[] {
  const parties = results.map(result => {
    const candidate = result.candidate;
    const ideology = cloneIdeology(candidate);
    const seats = seatMode
      ? Math.max(0, Math.round(finite(result.seats ?? districtResult?.seatsByParty[String(candidate.id)], 0)))
      : undefined;
    return {
      id: candidate.id,
      party: candidate.party,
      leader: candidate.name,
      colour: candidate.colour || FALLBACK_COLOUR,
      votes: nonNegative(result.votes),
      percentage: nonNegative(result.percentage),
      ...(seats !== undefined ? { seats } : {}),
      isPlayer: !!candidate.is_player,
      ...(ideology ? { ideology } : {}),
    } satisfies ArchivedParty;
  });
  return parties.sort((a, b) => {
    if (seatMode) {
      const seatDifference = (b.seats ?? 0) - (a.seats ?? 0);
      if (seatDifference) return seatDifference;
    }
    return b.percentage - a.percentage || b.votes - a.votes || a.id - b.id;
  });
}

function archivePresidentialParties(
  state: GameState,
  presidential: PresidentialElectionState,
  candidateById: Map<number, Candidate>,
): ArchivedParty[] {
  return presidential.firstRound.results
    .map(row => {
      const candidate = candidateById.get(row.candidateId);
      const ideology = cloneIdeology(candidate);
      return {
        id: row.candidateId,
        party: row.party,
        leader: row.leader || candidate?.name || row.party,
        colour: row.colour || candidate?.colour || FALLBACK_COLOUR,
        votes: nonNegative(row.votes),
        percentage: nonNegative(row.percentage),
        isPlayer: !!row.isPlayer || !!candidate?.is_player,
        ...(ideology ? { ideology } : {}),
      } satisfies ArchivedParty;
    })
    .sort((a, b) => b.percentage - a.percentage || b.votes - a.votes || a.id - b.id);
}

function districtRegionName(district: Pick<DistrictDefinition, 'id' | 'name' | 'region' | 'nation'>, useNation: boolean): string {
  return district.region || (useNation ? district.nation : undefined) || district.name || district.id;
}

function regionNameResolver(config: CountryDistricts | undefined): (district: Pick<DistrictDefinition, 'id' | 'name' | 'region' | 'nation'>) => string {
  const districts = config?.districts ?? [];
  const nations = new Set(districts.map(district => district.nation).filter(Boolean));
  const useNation = !districts.some(district => district.region) && nations.size > 1;
  return district => districtRegionName(district, useNation);
}

function archiveFromDistrictResults(
  config: CountryDistricts | undefined,
  parties: ArchivedParty[],
  districtResult: DistrictElectionResult,
): Pick<ArchivedElection, 'holders' | 'closest' | 'regions'> {
  const partyById = new Map(parties.map(party => [String(party.id), party]));
  const resultById = new Map(districtResult.districts.map(district => [district.districtId, district]));
  const regionName = regionNameResolver(config);
  const mapDefinitions = config?.districts ?? [];
  const definitions: Array<Pick<DistrictDefinition, 'id' | 'name' | 'region' | 'nation' | 'weight'>> =
    mapDefinitions.some(district => resultById.has(district.id))
      ? mapDefinitions
      : districtResult.districts.map(district => ({ id: district.districtId, name: district.districtId, weight: 1 }));

  const holders: Record<string, number> = {};
  const closest: NonNullable<ArchivedElection['closest']> = [];
  const regionVotes = new Map<string, Map<string, number>>();

  for (const definition of definitions) {
    const result = resultById.get(definition.id);
    if (!result) continue;
    const entries = Object.entries(result.votes ?? {})
      .filter(([id, votes]) => partyById.has(id) && Number.isFinite(votes) && votes > 0)
      .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
    if (!entries.length) continue;

    const region = regionName(definition);
    let tallies = regionVotes.get(region);
    if (!tallies) {
      tallies = new Map();
      regionVotes.set(region, tallies);
    }
    for (const [id, votes] of entries) {
      tallies.set(id, (tallies.get(id) ?? 0) + votes);
    }

    const totalVotes = entries.reduce((sum, [, votes]) => sum + votes, 0);
    const top = entries[0];
    const second = entries[1];
    if (totalVotes <= 0) continue;
    const isTie = !!second && Math.abs(top[1] - second[1]) <= TIE_EPSILON;
    if (!isTie) {
      const holderParty = partyById.get(top[0]);
      if (holderParty) holders[definition.id] = holderParty.id;
    }
    if (second && !isTie) {
      const winner = partyById.get(top[0]);
      const runnerUp = partyById.get(second[0]);
      if (winner && runnerUp) {
        const margin = ((top[1] - second[1]) / totalVotes) * 100;
        closest.push({
          name: definition.name || definition.id,
          margin,
          winner: winner.party,
          runnerUp: runnerUp.party,
        });
      }
    }
  }

  closest.sort((a, b) => a.margin - b.margin || a.name.localeCompare(b.name));

  const regions = [...regionVotes.entries()]
    .map(([name, tallies]) => {
      const total = [...tallies.values()].reduce((sum, votes) => sum + votes, 0);
      if (total <= 0) return undefined;
      const shares: Record<string, number> = {};
      for (const party of parties) {
        const votes = tallies.get(String(party.id));
        if (votes && votes > 0) shares[party.party] = (votes / total) * 100;
      }
      return { name, shares };
    })
    .filter((region): region is { name: string; shares: Record<string, number> } => !!region && Object.keys(region.shares).length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    ...(Object.keys(holders).length ? { holders } : {}),
    ...(closest.length ? { closest: closest.slice(0, MAX_CLOSEST) } : {}),
    ...(regions.length ? { regions } : {}),
  };
}

function archivePresidentialRegions(
  state: GameState,
  config: CountryDistricts | undefined,
  presidential: PresidentialElectionState,
): Pick<ArchivedElection, 'regions'> | undefined {
  const firstRound = presidential.firstRound;
  const partyByCandidateId = new Map(firstRound.results.map(row => [row.candidateId, row.party]));
  for (const candidate of state.candidates) {
    if (!partyByCandidateId.has(candidate.id)) partyByCandidateId.set(candidate.id, candidate.party);
  }
  const breakdown = firstRound.states ?? firstRound.regions;
  if (breakdown) {
    const regions = Object.entries(breakdown.shares)
      .map(([key, candidateShares]) => {
        const name = config ? presidentialMapUnitLabel(config, key) : key;
        const shares: Record<string, number> = {};
        for (const [candidateId, value] of Object.entries(candidateShares)) {
          const party = partyByCandidateId.get(Number(candidateId));
          if (!party || !Number.isFinite(value) || value <= 0) continue;
          shares[party] = (shares[party] ?? 0) + value;
        }
        return { name, shares };
      })
      .filter(region => Object.keys(region.shares).length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (regions.length) return { regions };
  }
}

function incumbentParties(state: GameState): string[] {
  const current = [...new Set((state.incumbentGovernment ?? []).filter((party): party is string =>
    typeof party === 'string' && party.trim().length > 0))];
  if (current.length) return current;
  if (state.governmentCollapse || state.snapElection) {
    const previous = [...(state.governmentTenures ?? [])].reverse()
      .find(tenure => !tenure.caretaker && tenure.parties?.length);
    if (previous) return [...new Set(previous.parties.filter(party => typeof party === 'string' && party.trim().length > 0))];
  }
  return [];
}

function archivedMood(state: GameState): number[] | undefined {
  const values = state.countryData?.vals ?? state.blocReferences?.observedMood;
  if (!values) return undefined;
  const mood = VALUES.map(axis => values[axis]);
  return mood.every(value => typeof value === 'number' && Number.isFinite(value)) ? mood : undefined;
}

export interface ArchiveElectionOptions {
  /** Override the term number (opening elections are Term 0). */
  term?: number;
  /** Override the campaign-wide week (opening elections are Week 0). */
  week?: number;
  /** Override the early-election flag (opening elections are scheduled, not early). */
  early?: boolean;
  /** Override the incumbent parties recorded with the result. */
  incumbents?: string[];
}

/**
 * Snapshot a completed election for the political history archive. The result is
 * independent of the live GameState and omits electorate rows and map geometry.
 */
export function archiveElection(state: GameState, options: ArchiveElectionOptions = {}): ArchivedElection {
  const presidentialState = state.campaignType !== 'parliamentary' && state.presidential
    ? structuredClone(state.presidential)
    : undefined;
  const isPresidential = !!presidentialState;
  const mode: ElectionMode = isPresidential
    ? 'national-pr'
    : state.electoralSystem?.mode ?? state.districtResults?.mode ?? 'national-pr';
  const districtMode = !isPresidential && isDistrictMode(mode);
  const districtResult = districtMode && state.districtResults?.mode === mode ? state.districtResults : undefined;
  const districtConfig = getCountryDistrictsForMode(state.country, mode);

  const candidateById = new Map<number, Candidate>();
  for (const candidate of state.candidates) candidateById.set(candidate.id, candidate);
  for (const result of state.pollResults) candidateById.set(result.candidate.id, result.candidate);
  if (state.playerCandidate) candidateById.set(state.playerCandidate.id, state.playerCandidate);

  const parties = isPresidential
    ? archivePresidentialParties(state, presidentialState!, candidateById)
    : archiveParliamentaryParties(state.pollResults, districtMode, districtResult);

  const votesCast = parties.reduce((sum, party) => sum + nonNegative(party.votes), 0);
  const electorate = nonNegative(state.countryData?.pop);
  const turnout = electorate > 0 ? (votesCast / electorate) * 100 : 0;
  const scale = finite(state.countryData?.scale, 1);
  const week = options.week ?? campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);

  // Preserve only reported geography. Never invent a district result for national PR.
  const mapFields: Pick<ArchivedElection, 'holders' | 'closest' | 'regions'> = districtResult
    ? archiveFromDistrictResults(districtConfig, parties, districtResult)
    : {};
  if (presidentialState) {
    mapFields.regions = archivePresidentialRegions(state, districtConfig, presidentialState)?.regions;
    const final = presidentialState.thirdRound ?? presidentialState.secondRound ?? presidentialState.firstRound;
    const breakdown = final.states ?? final.regions;
    if (breakdown && districtConfig) {
      const holders: Record<string, number> = {};
      for (const district of districtConfig.districts) {
        const key = presidentialMapUnitKey(district, breakdown, districtConfig);
        if (key) holders[district.id] = breakdown.leaders[key];
      }
      if (Object.keys(holders).length) mapFields.holders = holders;
    }
  }

  const totalSeats = districtMode
    ? districtResult?.totalSeats && districtResult.totalSeats > 0
      ? districtResult.totalSeats
      : parties.reduce((sum, party) => sum + (party.seats ?? 0), 0)
    : undefined;
  const transfers = cloneTransfers(state.postElectionStats?.voterTransfers);
  const mood = archivedMood(state);
  const blocs = state.blocStats?.map(stat => ({
    name: stat.blocName,
    percentages: { ...stat.percentages },
  }));
  const early = options.early ?? (Boolean(state.snapElection) || (state.totalPolls > 0 && state.currentPoll < state.totalPolls));

  return {
    term: options.term ?? state.campaignTerm ?? 1,
    week,
    country: state.country,
    mode,
    early,
    scale: scale > 0 ? scale : 1,
    electorate,
    turnout,
    parties,
    ...(totalSeats && totalSeats > 0 ? { totalSeats } : {}),
    ...(presidentialState ? { presidential: presidentialState } : {}),
    ...mapFields,
    ...(transfers ? { transfers } : {}),
    ...(blocs?.length ? { blocs } : {}),
    ...(mood ? { mood } : {}),
    incumbents: options.incumbents ?? incumbentParties(state),
  };
}
