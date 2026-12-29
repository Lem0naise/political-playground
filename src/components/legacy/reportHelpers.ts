import { displayCountryName } from '@/lib/resultsAtlas';
import type { ElectionMode } from '@/types/districts';
import type { ArchivedElection, ArchivedParty } from '@/types/legacy';
import type {
  PresidentialElectionState,
  PresidentialResultRow,
  PresidentialRoundResult,
  PresidentialSystem,
  VoterTransferEntry,
} from '@/types/game';

const COUNT_FORMAT = new Intl.NumberFormat('en-US');

const MODE_LABELS: Record<ElectionMode, string> = {
  'national-pr': 'National proportional representation',
  'district-fptp': 'District first-past-the-post',
  'district-pr': 'District proportional representation',
  'district-block': 'District block vote',
  'parallel-mixed': 'Parallel mixed system',
  'mixed-member-pr': 'Mixed-member proportional',
  'semi-linked-mixed': 'Semi-linked mixed system',
  'compensatory-pr': 'Compensatory proportional representation',
};

const PRESIDENTIAL_SYSTEM_LABELS: Record<PresidentialSystem, string> = {
  'two-round': 'Two-round presidential election',
  'electoral-college': 'Electoral College election',
  plurality: 'Single-round presidential election',
  'plurality-spread': 'Qualified plurality presidential election',
};

export function formatCount(value: number): string {
  return Number.isFinite(value) ? COUNT_FORMAT.format(Math.round(value)) : '0';
}

/** Format a raw vote count using the archive's display scale. */
export function formatVoteCount(rawVotes: number, scale = 1): string {
  if (!Number.isFinite(rawVotes)) return '0';
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return formatCount(Math.abs(rawVotes) * safeScale);
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatPp(value: number | undefined, digits = 1): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${Math.abs(value).toFixed(digits)} pp`;
}

export function formatSignedInt(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  return `${sign}${Math.abs(rounded)}`;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function modeLabel(mode: ElectionMode): string {
  return MODE_LABELS[mode] ?? 'Election';
}

export function resolvePresidentialSystem(presidential: PresidentialElectionState | undefined): PresidentialSystem {
  if (!presidential) return 'plurality';
  if (presidential.system) return presidential.system;
  if (presidential.thirdRound) return 'plurality-spread';
  if (presidential.firstRound.states?.unit === 'electoral-votes') return 'electoral-college';
  if (presidential.secondRound || presidential.runoff) return 'two-round';
  return 'plurality';
}

export function presidentialSystemLabel(system: PresidentialSystem): string {
  return PRESIDENTIAL_SYSTEM_LABELS[system];
}

export interface PresidentialRoundView {
  round: 1 | 2 | 3;
  title: string;
  shortTitle: string;
  results: PresidentialResultRow[];
  totalVotes: number;
  isFinal: boolean;
  winnerId?: number;
  finalistIds?: [number, number];
  hasEv: boolean;
  evUnit: 'electoral-votes' | 'state-delegations';
  evTotals: Record<string, number>;
  statesWon: Record<string, number>;
  evTotalUnits?: number;
  evMajority?: number;
  transfers?: PresidentialRoundResult['transfers'];
}

function roundTitle(round: 1 | 2 | 3, system: PresidentialSystem): string {
  if (round === 1) return system === 'electoral-college' ? 'General election' : 'First round';
  if (round === 2) return system === 'plurality-spread' ? 'Second election' : 'Runoff';
  return 'Third election';
}

export function buildPresidentialRounds(presidential: PresidentialElectionState): PresidentialRoundView[] {
  const system = resolvePresidentialSystem(presidential);
  const entries: Array<[1 | 2 | 3, PresidentialRoundResult | undefined]> = [
    [1, presidential.firstRound],
    [2, presidential.secondRound],
    [3, presidential.thirdRound],
  ];
  const present = entries.filter((entry): entry is [1 | 2 | 3, PresidentialRoundResult] => !!entry[1]);
  const finalRoundNumber = present[present.length - 1]?.[0] ?? 1;

  return present.map(([roundNumber, round]) => {
    const results = [...round.results].sort(
      (a, b) =>
        b.votes - a.votes
        || b.percentage - a.percentage
        || a.candidateId - b.candidateId,
    );
    const totalVotes = results.reduce((sum, row) => sum + (Number.isFinite(row.votes) ? row.votes : 0), 0);
    const states = round.states;
    const hasElectoralVotes = results.some(row => typeof row.electoralVotes === 'number' && Number.isFinite(row.electoralVotes));
    const hasEv = !!states || hasElectoralVotes;
    const evUnit = states?.unit ?? 'electoral-votes';
    const evTotals: Record<string, number> = {};
    if (states) {
      for (const [id, total] of Object.entries(states.totals)) {
        if (Number.isFinite(total)) evTotals[id] = total;
      }
    } else if (hasElectoralVotes) {
      for (const row of results) {
        if (typeof row.electoralVotes === 'number' && Number.isFinite(row.electoralVotes)) {
          evTotals[String(row.candidateId)] = row.electoralVotes;
        }
      }
    }
    const statesWon: Record<string, number> = {};
    for (const row of results) {
      if (typeof row.statesWon === 'number' && Number.isFinite(row.statesWon)) {
        statesWon[String(row.candidateId)] = row.statesWon;
      }
    }
    if (states && Object.keys(statesWon).length === 0) {
      for (const winnerId of Object.values(states.leaders)) {
        const key = String(winnerId);
        statesWon[key] = (statesWon[key] ?? 0) + 1;
      }
    }
    const totalFromTotals = Object.values(evTotals).reduce((sum, value) => sum + value, 0);
    const evTotalUnits = states?.totalUnits ?? (hasEv && totalFromTotals > 0 ? Math.round(totalFromTotals) : undefined);
    const evMajority = states?.majorityUnits ?? (evTotalUnits ? Math.floor(evTotalUnits / 2) + 1 : undefined);
    const isFinal = roundNumber === finalRoundNumber;
    const title = roundTitle(roundNumber, system);
    return {
      round: roundNumber,
      title,
      shortTitle: title,
      results,
      totalVotes,
      isFinal,
      ...(isFinal ? { winnerId: presidential.winnerId } : {}),
      ...(!isFinal && presidential.finalistIds ? { finalistIds: presidential.finalistIds } : {}),
      hasEv,
      evUnit,
      evTotals,
      statesWon,
      ...(evTotalUnits !== undefined ? { evTotalUnits } : {}),
      ...(evMajority !== undefined ? { evMajority } : {}),
      ...(round.transfers?.length ? { transfers: round.transfers } : {}),
    };
  });
}

export function presidentialRoundNote(round: PresidentialRoundView, system: PresidentialSystem): string {
  const notes: string[] = [];
  if (round.hasEv && round.evTotalUnits !== undefined && round.evMajority !== undefined) {
    const unit = round.evUnit === 'state-delegations' ? 'state delegations' : 'electoral votes';
    notes.push(`${formatCount(round.evTotalUnits)} ${unit} · ${formatCount(round.evMajority)} to win`);
  }
  if (!round.isFinal) {
    const advancing = (round.finalistIds ?? [])
      .map(id => round.results.find(row => row.candidateId === id))
      .filter((row): row is PresidentialResultRow => !!row);
    if (advancing.length === 2) {
      const label = system === 'plurality-spread' ? 'Second election' : 'Runoff';
      notes.push(`${label}: ${advancing[0].leader} vs ${advancing[1].leader}`);
    } else {
      notes.push(system === 'plurality-spread' ? 'Advances to the second election' : 'Advances to the runoff');
    }
  } else if (round.round > 1) {
    notes.push('Final result');
  } else if (system === 'two-round') {
    notes.push('Decided in the first round');
  } else if (system === 'plurality') {
    notes.push('Single round · highest vote wins');
  } else if (system === 'plurality-spread') {
    notes.push('First election');
  } else if (system === 'electoral-college') {
    notes.push('Final electoral result');
  }
  return notes.join(' · ');
}

export interface PartyComparisonRow {
  party: ArchivedParty;
  voteSwing?: number;
  seatSwing?: number;
  isNew: boolean;
}

function hasSeatNumbers(parties: ArchivedParty[]): boolean {
  return parties.some(party => typeof party.seats === 'number' && Number.isFinite(party.seats));
}

function sortPartyRows(rows: PartyComparisonRow[], preferSeats: boolean): PartyComparisonRow[] {
  return [...rows].sort((a, b) => {
    if (preferSeats) {
      const seatDiff = (b.party.seats ?? 0) - (a.party.seats ?? 0);
      if (seatDiff) return seatDiff;
    }
    return (
      (b.party.percentage ?? 0) - (a.party.percentage ?? 0)
      || (b.party.votes ?? 0) - (a.party.votes ?? 0)
      || a.party.party.localeCompare(b.party.party)
    );
  });
}

export function compareParties(current: ArchivedParty[], previous?: ArchivedParty[]): PartyComparisonRow[] {
  const previousByName = new Map((previous ?? []).map(party => [party.party, party]));
  const rows: PartyComparisonRow[] = current.map(party => {
    const old = previousByName.get(party.party);
    const voteSwing = old && Number.isFinite(party.percentage) && Number.isFinite(old.percentage)
      ? party.percentage - old.percentage
      : undefined;
    const seatSwing = old
      && typeof party.seats === 'number' && Number.isFinite(party.seats)
      && typeof old.seats === 'number' && Number.isFinite(old.seats)
      ? party.seats - old.seats
      : undefined;
    return {
      party,
      ...(voteSwing !== undefined ? { voteSwing } : {}),
      ...(seatSwing !== undefined ? { seatSwing } : {}),
      isNew: !old,
    };
  });
  return sortPartyRows(rows, hasSeatNumbers(current));
}

export interface Mover {
  row: PartyComparisonRow;
  delta: number;
  basis: 'seats' | 'votes';
}

export interface MoverSummary {
  basis: 'seats' | 'votes';
  gains: Mover[];
  losses: Mover[];
}

export function biggestMovers(rows: PartyComparisonRow[], limit = 3): MoverSummary {
  const seatMoves = rows.filter(row => typeof row.seatSwing === 'number' && Math.abs(row.seatSwing) > 1e-9);
  const basis: 'seats' | 'votes' = seatMoves.length ? 'seats' : 'votes';
  const movers: Mover[] = rows.flatMap(row => {
    const delta = basis === 'seats' ? row.seatSwing : row.voteSwing;
    if (delta === undefined || !Number.isFinite(delta) || Math.abs(delta) <= 1e-9) return [];
    return [{ row, delta, basis }];
  });
  const gains = movers
    .filter(mover => mover.delta > 0)
    .sort((a, b) => b.delta - a.delta || b.row.party.percentage - a.row.party.percentage)
    .slice(0, limit);
  const losses = movers
    .filter(mover => mover.delta < 0)
    .sort((a, b) => a.delta - b.delta || a.row.party.percentage - b.row.party.percentage)
    .slice(0, limit);
  return { basis, gains, losses };
}

export interface CoalitionOption {
  parties: ArchivedParty[];
  seats: number;
  surplus: number;
}

export interface MajorityAnalysis {
  hasSeats: boolean;
  totalSeats: number;
  majority: number;
  leading?: ArchivedParty;
  majorityParty?: ArchivedParty;
  coalitions: CoalitionOption[];
  voteLeader?: ArchivedParty;
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [[]];
  if (size > items.length) return [];
  const out: T[][] = [];
  for (let index = 0; index <= items.length - size; index++) {
    const head = items[index];
    for (const tail of combinations(items.slice(index + 1), size - 1)) {
      out.push([head, ...tail]);
    }
  }
  return out;
}

export function buildMajorityAnalysis(election: ArchivedElection): MajorityAnalysis {
  const withSeats = election.parties
    .filter(party => typeof party.seats === 'number' && Number.isFinite(party.seats) && party.seats > 0)
    .sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || b.percentage - a.percentage || a.party.localeCompare(b.party));
  const seatSum = withSeats.reduce((sum, party) => sum + Math.round(party.seats ?? 0), 0);
  const declaredTotal = typeof election.totalSeats === 'number' && Number.isFinite(election.totalSeats) && election.totalSeats > 0
    ? Math.round(election.totalSeats)
    : 0;
  const totalSeats = declaredTotal || seatSum;
  const hasSeats = totalSeats > 0 && withSeats.length > 0;
  const majority = hasSeats ? Math.floor(totalSeats / 2) + 1 : 0;
  const voteLeader = [...election.parties].sort(
    (a, b) => b.percentage - a.percentage || b.votes - a.votes || a.party.localeCompare(b.party),
  )[0];
  if (!hasSeats) {
    return {
      hasSeats: false,
      totalSeats: 0,
      majority: 0,
      ...(voteLeader ? { voteLeader } : {}),
      coalitions: [],
    };
  }

  const majorityParty = withSeats.find(party => (party.seats ?? 0) >= majority);
  let coalitions: CoalitionOption[] = [];
  if (!majorityParty) {
    const pool = withSeats.slice(0, 10);
    let found: CoalitionOption[] = [];
    for (let size = 2; size <= Math.min(4, pool.length); size++) {
      for (const group of combinations(pool, size)) {
        const seats = group.reduce((sum, party) => sum + Math.round(party.seats ?? 0), 0);
        if (seats >= majority) found.push({ parties: group, seats, surplus: seats - majority });
      }
      if (found.length) break;
    }
    if (!found.length && pool.length > 1) {
      const all = [...pool].sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0));
      const group: ArchivedParty[] = [];
      let seats = 0;
      for (const party of all) {
        group.push(party);
        seats += Math.round(party.seats ?? 0);
        if (seats >= majority) break;
      }
      if (seats >= majority) found = [{ parties: group, seats, surplus: seats - majority }];
    }
    coalitions = found
      .sort(
        (a, b) =>
          a.parties.length - b.parties.length
          || a.surplus - b.surplus
          || b.seats - a.seats
          || a.parties[0].party.localeCompare(b.parties[0].party),
      )
      .slice(0, 4);
  }

  return {
    hasSeats: true,
    totalSeats,
    majority,
    leading: withSeats[0],
    ...(majorityParty ? { majorityParty } : {}),
    coalitions,
    ...(voteLeader ? { voteLeader } : {}),
  };
}

export interface TurnoutSummary {
  turnout: number;
  turnoutSwing?: number;
  eligibleRaw: number;
  votesCastRaw: number;
  eligibleDisplay: string;
  votesCastDisplay: string;
  previousTurnout?: number;
}

export function buildTurnout(election: ArchivedElection, previous?: ArchivedElection): TurnoutSummary {
  const partyVotes = election.parties.reduce(
    (sum, party) => sum + (Number.isFinite(party.votes) ? Math.max(0, party.votes) : 0),
    0,
  );
  const electorate = Number.isFinite(election.electorate) ? Math.max(0, election.electorate) : 0;
  const fallbackVotes = electorate * (Number.isFinite(election.turnout) ? election.turnout : 0) / 100;
  const votesCastRaw = partyVotes > 0 ? partyVotes : fallbackVotes;
  const computedTurnout = electorate > 0 ? (votesCastRaw / electorate) * 100 : 0;
  const turnout = Number.isFinite(election.turnout) ? election.turnout : computedTurnout;
  const previousTurnout = previous && Number.isFinite(previous.turnout) ? previous.turnout : undefined;
  return {
    turnout,
    ...(previousTurnout !== undefined ? { turnoutSwing: turnout - previousTurnout, previousTurnout } : {}),
    eligibleRaw: electorate,
    votesCastRaw,
    eligibleDisplay: formatVoteCount(electorate, election.scale),
    votesCastDisplay: formatVoteCount(votesCastRaw, election.scale),
  };
}

export interface ReportHeadline {
  title: string;
  standfirst: string;
  winner?: {
    party: string;
    leader: string;
    colour: string;
    stat: string;
    statLabel: string;
    note?: string;
  };
}

export function buildReportHeadline(
  election: ArchivedElection,
  rows: PartyComparisonRow[],
  majority: MajorityAnalysis,
  rounds: PresidentialRoundView[] = [],
): ReportHeadline {
  if (election.presidential && rounds.length) {
    const finalRound = rounds[rounds.length - 1];
    const winner = finalRound.results.find(row => row.candidateId === finalRound.winnerId) ?? finalRound.results[0];
    if (winner) {
      const ev = finalRound.evTotals[String(winner.candidateId)];
      const hasWinnerEv = finalRound.hasEv && typeof ev === 'number' && Number.isFinite(ev);
      const unitShort = finalRound.evUnit === 'state-delegations' ? 'delegations' : 'EV';
      const unitLong = finalRound.evUnit === 'state-delegations' ? 'state delegations' : 'electoral votes';
      const runnerUp = finalRound.results.find(row => row.candidateId !== winner.candidateId);
      const delta = runnerUp ? winner.percentage - runnerUp.percentage : undefined;
      const stage = finalRound.round > 1 ? ` in the ${finalRound.shortTitle.toLowerCase()}` : '';
      const electoral = hasWinnerEv ? ` and ${formatCount(ev)} ${unitLong}` : '';
      const noteParts: string[] = [];
      if (delta !== undefined && runnerUp) {
        if (delta > 0.05) noteParts.push(`${delta.toFixed(1)} pts ahead of ${runnerUp.leader}`);
        else if (delta < -0.05) noteParts.push(`${Math.abs(delta).toFixed(1)} pts behind ${runnerUp.leader} in popular vote`);
        else noteParts.push(`Level on popular vote with ${runnerUp.leader}`);
      }
      if (hasWinnerEv && finalRound.evMajority !== undefined) {
        noteParts.push(`${formatCount(finalRound.evMajority)} ${finalRound.evUnit === 'state-delegations' ? 'delegations' : 'EV'} needed for a majority`);
      }
      if (!hasWinnerEv) noteParts.push(`${formatVoteCount(winner.votes, election.scale)} votes`);
      return {
        title: `${winner.leader} wins the presidency`,
        standfirst: `${winner.party}'s ${winner.leader} prevails${stage} with ${formatPercent(winner.percentage)} of the vote${electoral}.`,
        winner: {
          party: winner.party,
          leader: winner.leader,
          colour: winner.colour,
          stat: hasWinnerEv ? `${formatCount(ev)} ${unitShort}` : formatPercent(winner.percentage),
          statLabel: hasWinnerEv ? (finalRound.evUnit === 'state-delegations' ? 'State delegations won' : 'Electoral votes won') : 'Share of the vote',
          ...(noteParts.length ? { note: noteParts.join(' · ') } : {}),
        },
      };
    }
  }

  if (majority.hasSeats && rows.length) {
    const leadingRow = rows[0];
    if (majority.majorityParty) {
      const party = majority.majorityParty;
      const runnerUp = rows.find(row => row.party.party !== party.party);
      const noteBits: string[] = [];
      if (runnerUp && typeof party.seats === 'number') {
        const margin = party.seats - (runnerUp.party.seats ?? 0);
        if (margin > 0) noteBits.push(`${margin} seats ahead of ${runnerUp.party.party}`);
      }
      return {
        title: `${party.party} wins an outright majority`,
        standfirst: `${party.leader} leads ${party.party} to ${formatCount(party.seats ?? 0)} of ${formatCount(majority.totalSeats)} seats — ${formatCount(majority.majority)} needed for a majority.`,
        winner: {
          party: party.party,
          leader: party.leader,
          colour: party.colour,
          stat: formatCount(party.seats ?? 0),
          statLabel: `Seats won of ${formatCount(majority.totalSeats)}`,
          ...(noteBits.length ? { note: noteBits.join(' · ') } : {}),
        },
      };
    }
    const leader = majority.leading ?? leadingRow.party;
    const leaderSeats = leader.seats ?? 0;
    const tiedLeaders = rows
      .filter(row => (row.party.seats ?? 0) === leaderSeats)
      .map(row => row.party);
    if (tiedLeaders.length > 1) {
      const names = tiedLeaders.map(party => party.party).join(' and ');
      return {
        title: `No overall majority as ${names} tie`,
        standfirst: `${names} are level on ${formatCount(leaderSeats)} seats each, short of the ${formatCount(majority.majority)} needed for a majority in the ${formatCount(majority.totalSeats)}-seat chamber.`,
        winner: {
          party: names,
          leader: tiedLeaders.map(party => party.leader).join(' / '),
          colour: leader.colour,
          stat: formatCount(leaderSeats),
          statLabel: `Tied for largest bloc · ${formatCount(majority.majority)} needed`,
          note: `${formatPercent(leader.percentage)} top share`,
        },
      };
    }
    return {
      title: `No overall majority as ${leader.party} leads`,
      standfirst: `${leader.leader}'s ${leader.party} has the largest bloc with ${formatCount(leaderSeats)} seats, but ${formatCount(majority.majority)} are needed for a majority in the ${formatCount(majority.totalSeats)}-seat chamber.`,
      winner: {
        party: leader.party,
        leader: leader.leader,
        colour: leader.colour,
        stat: formatCount(leaderSeats),
        statLabel: `Largest bloc · ${formatCount(majority.majority)} needed for a majority`,
        note: `${formatPercent(leader.percentage)} of the vote`,
      },
    };
  }

  const top = rows[0]?.party ?? majority.voteLeader;
  if (!top) {
    return {
      title: `${displayCountryName(election.country)} election result`,
      standfirst: 'No candidate results are recorded for this election.',
    };
  }
  const tiedVoteLeaders = rows
    .filter(row => row.party.votes === top.votes && Math.abs(row.party.percentage - top.percentage) < 1e-9)
    .map(row => row.party);
  if (tiedVoteLeaders.length > 1) {
    const names = tiedVoteLeaders.map(party => party.party).join(' and ');
    return {
      title: `${names} tie on the national vote`,
      standfirst: `${names} finish level on ${formatPercent(top.percentage)} of the vote (${formatVoteCount(top.votes, election.scale)} votes each).`,
      winner: {
        party: names,
        leader: tiedVoteLeaders.map(party => party.leader).join(' / '),
        colour: top.colour,
        stat: formatPercent(top.percentage),
        statLabel: 'Tied share of the vote',
        note: `${formatVoteCount(top.votes, election.scale)} votes each`,
      },
    };
  }
  const wonVoteMajority = top.percentage > 50 + 1e-9;
  return {
    title: wonVoteMajority ? `${top.party} wins a majority of the vote` : `${top.party} wins the national vote`,
    standfirst: `${top.leader} leads ${top.party} to ${formatPercent(top.percentage)} of the vote, with ${formatVoteCount(top.votes, election.scale)} votes.`,
    winner: {
      party: top.party,
      leader: top.leader,
      colour: top.colour,
      stat: formatPercent(top.percentage),
      statLabel: 'Share of the vote',
      note: `${formatVoteCount(top.votes, election.scale)} votes`,
    },
  };
}

export interface RegionalInsight {
  name: string;
  leader: string;
  party: string;
  colour?: string;
  share: number;
  runnerUp?: string;
  runnerUpColour?: string;
  runnerUpShare?: number;
  margin?: number;
}

export interface PartyStrength {
  party: string;
  colour?: string;
  regionsWon: number;
  bestRegion: string;
  bestShare: number;
}

export interface RegionalSummary {
  regions: RegionalInsight[];
  partyStrengths: PartyStrength[];
}

function buildPartyStrengths(regions: RegionalInsight[]): PartyStrength[] {
  const byParty = new Map<string, PartyStrength>();
  for (const region of regions) {
    const existing = byParty.get(region.party);
    if (!existing) {
      byParty.set(region.party, {
        party: region.party,
        ...(region.colour ? { colour: region.colour } : {}),
        regionsWon: 1,
        bestRegion: region.name,
        bestShare: region.share,
      });
      continue;
    }
    existing.regionsWon += 1;
    if (region.share > existing.bestShare) {
      existing.bestRegion = region.name;
      existing.bestShare = region.share;
    }
    if (!existing.colour && region.colour) existing.colour = region.colour;
  }
  return [...byParty.values()].sort(
    (a, b) => b.regionsWon - a.regionsWon || b.bestShare - a.bestShare || a.party.localeCompare(b.party),
  );
}

function regionalFromPresidential(election: ArchivedElection): RegionalInsight[] {
  const presidential = election.presidential;
  if (!presidential) return [];
  const rawRounds = [presidential.firstRound, presidential.secondRound, presidential.thirdRound]
    .filter((round): round is PresidentialRoundResult => !!round);
  const roundWithMap = [...rawRounds].reverse().find(round => !!round.regions || !!round.states);
  if (!roundWithMap) return [];
  const states = roundWithMap.states;
  const breakdown = states
    ? { leaders: states.leaders, shares: states.shares }
    : roundWithMap.regions
      ? { leaders: roundWithMap.regions.leaders, shares: roundWithMap.regions.shares }
      : undefined;
  if (!breakdown) return [];

  const candidateRows = new Map<string, PresidentialResultRow>();
  for (const round of rawRounds) {
    for (const row of round.results) candidateRows.set(String(row.candidateId), row);
  }
  const nameFor = (id: string): { label: string; party: string; colour?: string } => {
    const row = candidateRows.get(id);
    if (!row) return { label: `Candidate ${id}`, party: `Candidate ${id}` };
    return { label: `${row.leader} (${row.party})`, party: row.party, colour: row.colour };
  };

  const regions: RegionalInsight[] = [];
  for (const [name, shares] of Object.entries(breakdown.shares)) {
    const entries = Object.entries(shares)
      .filter(([, share]) => typeof share === 'number' && Number.isFinite(share))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!entries.length) continue;
    const leaderKey = String(breakdown.leaders?.[name] ?? entries[0][0]);
    const leaderInfo = nameFor(leaderKey);
    const runnerEntry = entries.find(([id]) => id !== leaderKey) ?? entries[1];
    const runnerInfo = runnerEntry ? nameFor(runnerEntry[0]) : undefined;
    const leaderShare = shares[leaderKey] ?? entries[0][1];
    const margin = runnerEntry && runnerEntry[0] !== leaderKey
      ? Math.max(0, leaderShare - runnerEntry[1])
      : undefined;
    regions.push({
      name,
      leader: leaderInfo.label,
      party: leaderInfo.party,
      ...(leaderInfo.colour ? { colour: leaderInfo.colour } : {}),
      share: leaderShare,
      ...(runnerInfo && runnerEntry && runnerEntry[0] !== leaderKey
        ? {
            runnerUp: runnerInfo.label,
            ...(runnerInfo.colour ? { runnerUpColour: runnerInfo.colour } : {}),
            runnerUpShare: runnerEntry[1],
          }
        : {}),
      ...(margin !== undefined ? { margin } : {}),
    });
  }
  return regions;
}

export function buildRegionalSummary(election: ArchivedElection): RegionalSummary | undefined {
  const partyByName = new Map(election.parties.map(party => [party.party, party]));
  const regions: RegionalInsight[] = [];
  for (const region of election.regions ?? []) {
    const entries = Object.entries(region.shares ?? {})
      .filter(([, share]) => typeof share === 'number' && Number.isFinite(share) && share >= 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!entries.length) continue;
    const [leaderParty, leaderShare] = entries[0];
    const runner = entries[1];
    const leaderMeta = partyByName.get(leaderParty);
    const runnerMeta = runner ? partyByName.get(runner[0]) : undefined;
    const margin = runner ? Math.max(0, leaderShare - runner[1]) : undefined;
    regions.push({
      name: region.name,
      leader: leaderParty,
      party: leaderParty,
      ...(leaderMeta?.colour ? { colour: leaderMeta.colour } : {}),
      share: leaderShare,
      ...(runner
        ? {
            runnerUp: runner[0],
            ...(runnerMeta?.colour ? { runnerUpColour: runnerMeta.colour } : {}),
            runnerUpShare: runner[1],
          }
        : {}),
      ...(margin !== undefined ? { margin } : {}),
    });
  }
  const resolved = regions.length ? regions : regionalFromPresidential(election);
  if (!resolved.length) return undefined;
  return { regions: resolved, partyStrengths: buildPartyStrengths(resolved) };
}

export interface ClosestContest {
  name: string;
  margin: number;
  winner: string;
  runnerUp: string;
}

export function buildClosestContests(election: ArchivedElection, regional?: RegionalSummary): ClosestContest[] {
  if (election.closest?.length) {
    return [...election.closest]
      .filter(contest => contest && contest.name && Number.isFinite(contest.margin))
      .sort((a, b) => a.margin - b.margin || a.name.localeCompare(b.name));
  }
  if (!regional) return [];
  return regional.regions
    .flatMap(region => {
      if (region.margin === undefined || !Number.isFinite(region.margin) || !region.runnerUp) return [];
      return [{
        name: region.name,
        margin: region.margin,
        winner: region.leader,
        runnerUp: region.runnerUp,
      }];
    })
    .sort((a, b) => a.margin - b.margin || a.name.localeCompare(b.name));
}

export function topVoterTransfers(transfers: VoterTransferEntry[] | undefined, limit = 6): VoterTransferEntry[] {
  return [...(transfers ?? [])]
    .filter(entry => entry && entry.from && entry.to && Number.isFinite(entry.count) && entry.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count
        || (b.percentage ?? 0) - (a.percentage ?? 0)
        || a.from.localeCompare(b.from)
        || a.to.localeCompare(b.to),
    )
    .slice(0, limit);
}

export interface PresidentialFlow {
  from: string;
  to: string;
  count: number;
  fromColour?: string;
  toColour?: string;
}

export function buildPresidentialFlows(election: ArchivedElection, limit = 5): PresidentialFlow[] {
  const presidential = election.presidential;
  if (!presidential) return [];
  const rounds = [presidential.firstRound, presidential.secondRound, presidential.thirdRound]
    .filter((round): round is PresidentialRoundResult => !!round);
  const roundWithTransfers = [...rounds].reverse().find(round => !!round.transfers?.length);
  if (!roundWithTransfers?.transfers?.length) return [];

  const rowsById = new Map<number, PresidentialResultRow>();
  for (const round of rounds) {
    for (const row of round.results) rowsById.set(row.candidateId, row);
  }
  const labelFor = (id: number | null, direction: 'from' | 'to'): string => {
    if (id === null) return direction === 'from' ? 'Did not vote in round one' : 'Did not vote in the later round';
    const row = rowsById.get(id);
    return row ? `${row.leader} (${row.party})` : `Candidate ${id}`;
  };
  const aggregated = new Map<string, PresidentialFlow>();
  for (const entry of roundWithTransfers.transfers) {
    if (!Number.isFinite(entry.count) || entry.count <= 0) continue;
    const key = `${entry.fromCandidateId ?? 'none'}>${entry.toCandidateId ?? 'none'}`;
    const existing = aggregated.get(key);
    if (existing) {
      existing.count += entry.count;
      continue;
    }
    const fromRow = entry.fromCandidateId !== null ? rowsById.get(entry.fromCandidateId) : undefined;
    const toRow = entry.toCandidateId !== null ? rowsById.get(entry.toCandidateId) : undefined;
    aggregated.set(key, {
      from: labelFor(entry.fromCandidateId, 'from'),
      to: labelFor(entry.toCandidateId, 'to'),
      count: entry.count,
      ...(fromRow?.colour ? { fromColour: fromRow.colour } : {}),
      ...(toRow?.colour ? { toColour: toRow.colour } : {}),
    });
  }
  return [...aggregated.values()]
    .sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
    .slice(0, limit);
}
