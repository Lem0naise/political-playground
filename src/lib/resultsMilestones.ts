import type {
  GameState,
  PresidentialRegionBreakdown,
  PresidentialResultRow,
  PresidentialSystem,
  PresidentialStateBreakdown,
} from '@/types/game';
import type { AtlasModel } from '@/lib/resultsAtlas';
import type { AtlasRevealProgress } from '@/lib/atlasReveal';
import type { PresidentialUnitSummary } from '@/lib/presidentialElection';
import { isDistrictMode } from '@/lib/districts';
import { sortResultsByMandate } from '@/lib/electoralSystems';
import { MAJORITY_THRESHOLD } from '@/types/game';

export interface ResultMilestone {
  id: string;
  label: string;
  text: string;
  colour?: string;
}

export function appendMilestones(
  current: ResultMilestone[],
  next: ResultMilestone[],
  limit = 4,
): ResultMilestone[] {
  if (!next.length) return current;
  const seen = new Set(current.map(item => item.id));
  const additions = next.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  if (!additions.length) return current;
  return [...current, ...additions].slice(-limit);
}

function seatWord(count: number): string {
  return count === 1 ? 'seat' : 'seats';
}

/* --------------------------------------------------------------------------
 * Parliamentary Atlas: live Declaration Night milestones
 * -------------------------------------------------------------------------- */

export interface AtlasMilestoneContext {
  parties: Array<{ key: string; party: string; colour: string }>;
  totalSeats: number;
  majoritySeats: number;
  unitOne: string;
  unitMany: string;
  hasPreviousElection: boolean;
  previousParties: Set<string>;
  previousSeatsByParty: Record<string, number>;
  incumbentParties: string[];
}

export function atlasMilestoneContext(
  model: AtlasModel,
  state: Pick<GameState, 'incumbentGovernment' | 'previousElection'>,
): AtlasMilestoneContext {
  const previous = state.previousElection;
  return {
    parties: model.parties.map(party => ({ key: party.key, party: party.party, colour: party.colour })),
    totalSeats: model.totalSeats,
    majoritySeats: model.majoritySeats,
    unitOne: model.unitWords.district.one,
    unitMany: model.unitWords.district.many,
    hasPreviousElection: !!previous,
    previousParties: new Set([...(previous?.parties ?? []), ...Object.keys(previous?.seatsByParty ?? {})]),
    previousSeatsByParty: previous?.seatsByParty ?? {},
    incumbentParties: state.incumbentGovernment ?? [],
  };
}

export interface AtlasMilestoneTracker {
  seats: Record<string, number>;
  declaredSeatTotal: number;
  declaredCount: number;
  leaderKey: string | null;
  emitted: string[];
}

export function createAtlasMilestoneTracker(): AtlasMilestoneTracker {
  return { seats: {}, declaredSeatTotal: 0, declaredCount: 0, leaderKey: null, emitted: [] };
}

function declaredSeats(seats: Record<string, number>, key: string): number {
  const value = seats[key];
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function advanceAtlasMilestones(
  context: AtlasMilestoneContext,
  tracker: AtlasMilestoneTracker,
  progress: AtlasRevealProgress,
): { tracker: AtlasMilestoneTracker; milestones: ResultMilestone[] } {
  const seats = progress.seats;
  const declared = Math.max(0, Math.round(progress.declaredSeatTotal));
  const count = Math.max(0, Math.round(progress.declaredCount));
  const remaining = Math.max(0, context.totalSeats - declared);
  const emitted = new Set(tracker.emitted);
  const milestones: ResultMilestone[] = [];
  const partyByName = new Map(context.parties.map(party => [party.party, party]));
  const currentSeats = (key: string) => declaredSeats(seats, key);
  const previousSeats = (key: string) => declaredSeats(tracker.seats, key);

  if (tracker.declaredCount === 0 && count > 0 && !emitted.has('first-unit')) {
    emitted.add('first-unit');
    const increases = context.parties
      .map(party => ({
        party,
        added: currentSeats(party.key) - previousSeats(party.key),
      }))
      .filter(entry => entry.added > 0)
      .sort((a, b) => b.added - a.added || a.party.key.localeCompare(b.party.key));
    const topIncrease = increases[0];
    let text = `Counting begins in the ${context.unitMany}.`;
    if (topIncrease) {
      const total = currentSeats(topIncrease.party.key);
      if (count === 1 && increases.length === 1 && total === 1) {
        text = `${topIncrease.party.party} takes the first declared ${context.unitOne}.`;
      } else if (count === 1 && increases.length === 1) {
        text = `${topIncrease.party.party} takes the first declared ${context.unitOne} with ${total} ${seatWord(total)}.`;
      } else {
        text = `${topIncrease.party.party} leads the first declared ${context.unitMany} with ${total} ${seatWord(total)}.`;
      }
    } else if (declared > 0) {
      const leader = context.parties
        .map(party => ({ party, seats: currentSeats(party.key) }))
        .filter(entry => entry.seats > 0)
        .sort((a, b) => b.seats - a.seats || a.party.key.localeCompare(b.party.key))[0];
      if (leader) {
        text = `${leader.party.party} leads the first declared ${context.unitMany} with ${leader.seats} ${seatWord(leader.seats)}.`;
      }
    }
    milestones.push({
      id: 'first-unit',
      label: `First ${context.unitOne}`,
      text,
      ...(topIncrease ? { colour: topIncrease.party.colour } : {}),
    });
  }

  if (context.hasPreviousElection) {
    for (const party of context.parties) {
      const current = currentSeats(party.key);
      const previous = previousSeats(party.key);
      const isNew = !context.previousParties.has(party.party);
      const baseline = context.previousSeatsByParty[party.party] ?? 0;
      if (isNew && current > 0 && previous === 0 && !emitted.has(`entry:${party.key}`)) {
        emitted.add(`entry:${party.key}`);
        milestones.push({
          id: `entry:${party.key}`,
          label: 'New entry',
          text: `${party.party} enters with its first declared ${seatWord(1)}.`,
          colour: party.colour,
        });
      } else if (!isNew && current > baseline && previous <= baseline && !emitted.has(`gain:${party.key}`)) {
        emitted.add(`gain:${party.key}`);
        const gain = current - baseline;
        milestones.push({
          id: `gain:${party.key}`,
          label: 'Seat gain',
          text: baseline === 0
            ? `${party.party} gains its first declared seat vs last election.`
            : `${party.party} passes its ${baseline}-seat last-election total with ${current} declared (+${gain}).`,
          colour: party.colour,
        });
      }
    }
  }

  const ranking = context.parties
    .map(party => ({ party, seats: currentSeats(party.key) }))
    .sort((a, b) => b.seats - a.seats || a.party.key.localeCompare(b.party.key));
  const top = ranking[0];
  const second = ranking[1];

  if (declared > 0 && top && top.seats >= context.majoritySeats && !emitted.has('majority')) {
    emitted.add('majority');
    milestones.push({
      id: 'majority',
      label: 'Majority',
      text: `${top.party.party} reaches ${top.seats} ${seatWord(top.seats)}, passing the ${context.majoritySeats}-seat majority threshold.`,
      colour: top.party.colour,
    });
  }

  let nextLeaderKey = tracker.leaderKey;
  const hasUniqueLeader = !!top && top.seats > 0 && (!second || top.seats > second.seats);
  if (hasUniqueLeader && top) {
    if (nextLeaderKey !== top.party.key) {
      const canAnnounce = tracker.declaredSeatTotal > 0 || (tracker.declaredCount > 0 && count > 1);
      if (canAnnounce && !emitted.has(`largest:${top.party.key}`)) {
        emitted.add(`largest:${top.party.key}`);
        milestones.push({
          id: `largest:${top.party.key}`,
          label: 'Largest party',
          text: `${top.party.party} becomes the largest declared party with ${top.seats} ${seatWord(top.seats)}.`,
          colour: top.party.colour,
        });
      }
      nextLeaderKey = top.party.key;
    }
  } else if (declared > 0) {
    nextLeaderKey = null;
  }

  if (declared > 0 && top && !emitted.has('hung')) {
    const maxPossible = top.seats + remaining;
    if (maxPossible < context.majoritySeats) {
      emitted.add('hung');
      milestones.push({
        id: 'hung',
        label: 'Hung parliament',
        text: remaining > 0
          ? `No party can reach ${context.majoritySeats} seats with ${remaining} left; the largest declared has ${top.seats}.`
          : `No party reaches ${context.majoritySeats} seats; ${top.party.party} is largest with ${top.seats}.`,
      });
    }
  }

  if (context.hasPreviousElection && context.incumbentParties.length) {
    for (const name of context.incumbentParties) {
      const baseline = context.previousSeatsByParty[name] ?? 0;
      if (baseline <= 0 || emitted.has(`incumbent:${name}`)) continue;
      const party = partyByName.get(name);
      const current = party ? currentSeats(party.key) : 0;
      const maxPossible = current + remaining;
      if (maxPossible < baseline) {
        emitted.add(`incumbent:${name}`);
        const lost = baseline - maxPossible;
        milestones.push({
          id: `incumbent:${name}`,
          label: 'Incumbent loss',
          text: `${name} cannot match its ${baseline}-seat last-election total (at least ${lost} ${seatWord(lost)} lost).`,
          ...(party ? { colour: party.colour } : {}),
        });
      }
    }
  }

  return {
    tracker: {
      seats: { ...seats },
      declaredSeatTotal: declared,
      declaredCount: count,
      leaderKey: nextLeaderKey,
      emitted: [...emitted],
    },
    milestones,
  };
}

export function buildAtlasFinalMilestones(
  model: AtlasModel,
  state: Pick<GameState, 'incumbentGovernment' | 'previousElection'>,
): ResultMilestone[] {
  const top = model.seatParties[0];
  if (!top) return [];
  const milestones: ResultMilestone[] = [];
  if (top.seats >= model.majoritySeats) {
    milestones.push({
      id: 'final-outcome',
      label: 'Majority',
      text: `${top.party} wins ${top.seats} of ${model.totalSeats} seats (${model.majoritySeats} needed).`,
      colour: top.colour,
    });
  } else {
    milestones.push({
      id: 'final-outcome',
      label: 'Hung parliament',
      text: `${top.party} is largest with ${top.seats} of ${model.totalSeats} seats; ${model.majoritySeats} needed for a majority.`,
      colour: top.colour,
    });
  }

  const previous = state.previousElection;
  if (previous) {
    const previousParties = new Set([...previous.parties, ...Object.keys(previous.seatsByParty)]);
    const partyByName = new Map(model.parties.map(party => [party.party, party]));
    let gainer: { party: string; gain: number; colour: string } | undefined;
    for (const party of model.parties) {
      if (!previousParties.has(party.party)) continue;
      const previousSeats = previous.seatsByParty[party.party] ?? 0;
      const gain = party.seats - previousSeats;
      if (gain > 0 && (!gainer || gain > gainer.gain || (gain === gainer.gain && party.party.localeCompare(gainer.party) < 0))) {
        gainer = { party: party.party, gain, colour: party.colour };
      }
    }
    if (gainer) {
      milestones.push({
        id: 'final-gain',
        label: 'Seat gain',
        text: `${gainer.party} +${gainer.gain} ${seatWord(gainer.gain)} vs last election.`,
        colour: gainer.colour,
      });
    }

    const entrants = model.parties
      .filter(party => !previousParties.has(party.party) && party.seats > 0)
      .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));
    if (entrants.length) {
      const first = entrants[0];
      const text = entrants.length === 1
        ? `${first.party} enters with ${first.seats} ${seatWord(first.seats)}.`
        : `${entrants.slice(0, 2).map(entry => `${entry.party} (${entry.seats})`).join(', ')}${entrants.length > 2 ? ` and ${entrants.length - 2} more` : ''} enter.`;
      milestones.push({
        id: 'final-entry',
        label: 'New entrant',
        text,
        colour: first.colour,
      });
    }

    const losses = (state.incumbentGovernment ?? [])
      .map(name => {
        const previousSeats = previous.seatsByParty[name] ?? 0;
        if (previousSeats <= 0) return null;
        const party = partyByName.get(name);
        const lost = previousSeats - (party?.seats ?? 0);
        if (lost <= 0) return null;
        return { name, lost, colour: party?.colour };
      })
      .filter((entry): entry is { name: string; lost: number; colour: string | undefined } => !!entry)
      .sort((a, b) => b.lost - a.lost || a.name.localeCompare(b.name));
    if (losses.length) {
      milestones.push({
        id: 'final-incumbent',
        label: 'Incumbent loss',
        text: `${losses.map(entry => `${entry.name} −${entry.lost} ${seatWord(entry.lost)}`).join(', ')} vs last election.`,
        ...(losses[0].colour ? { colour: losses[0].colour } : {}),
      });
    }
  }

  let swinger: { party: string; swing: number; colour: string } | undefined;
  for (const party of model.parties) {
    if (party.swing === undefined || !Number.isFinite(party.swing) || Math.abs(party.swing) < 0.05) continue;
    if (!swinger || Math.abs(party.swing) > Math.abs(swinger.swing)) {
      swinger = { party: party.party, swing: party.swing, colour: party.colour };
    }
  }
  if (swinger) {
    milestones.push({
      id: 'final-swing',
      label: 'Largest swing',
      text: `${swinger.party} ${swinger.swing > 0 ? '+' : '−'}${Math.abs(swinger.swing).toFixed(1)} pp vs opening poll.`,
      colour: swinger.colour,
    });
  }

  return milestones.slice(0, 5);
}

/* --------------------------------------------------------------------------
 * Presidential Declaration Night milestones
 * -------------------------------------------------------------------------- */

export interface PresidentialMilestoneContext {
  rows: PresidentialResultRow[];
  breakdown?: PresidentialRegionBreakdown | PresidentialStateBreakdown;
  unitOne: string;
  unitMany: string;
  unitLabel: (key: string) => string;
}

export interface PresidentialMilestoneTracker {
  declared: string[];
  emitted: string[];
  leaderId: number | null;
}

export function createPresidentialMilestoneTracker(): PresidentialMilestoneTracker {
  return { declared: [], emitted: [], leaderId: null };
}

function isStateBreakdown(
  breakdown: PresidentialRegionBreakdown | PresidentialStateBreakdown | undefined,
): breakdown is PresidentialStateBreakdown {
  return !!breakdown && 'electoralVotes' in breakdown;
}

export function advancePresidentialMilestones(
  context: PresidentialMilestoneContext,
  tracker: PresidentialMilestoneTracker,
  declaredKeys: ReadonlySet<string>,
): { tracker: PresidentialMilestoneTracker; milestones: ResultMilestone[] } {
  const declared = [...declaredKeys];
  const same = declared.length === tracker.declared.length
    && declared.every((key, index) => key === tracker.declared[index]);
  if (same) return { tracker, milestones: [] };

  const previousDeclared = new Set(tracker.declared);
  const breakdown = context.breakdown;
  if (!breakdown) {
    return {
      tracker: { ...tracker, declared },
      milestones: [],
    };
  }

  const emitted = new Set(tracker.emitted);
  const milestones: ResultMilestone[] = [];
  const rowById = new Map(context.rows.map(row => [row.candidateId, row]));
  const leaderCounts = new Map<number, number>();
  const electoralVotes = new Map<number, number>();
  const stateBreakdown = isStateBreakdown(breakdown) ? breakdown : undefined;

  for (const key of declared) {
    const leaderId = breakdown.leaders[key];
    if (leaderId === undefined) continue;
    leaderCounts.set(leaderId, (leaderCounts.get(leaderId) ?? 0) + 1);
    if (stateBreakdown?.unit === 'electoral-votes') {
      const votes = stateBreakdown.electoralVotes?.[key] ?? 0;
      electoralVotes.set(leaderId, (electoralVotes.get(leaderId) ?? 0) + votes);
    }
  }

  if (tracker.declared.length === 0 && declared.length > 0) {
    const firstKey = declared.find(key => !previousDeclared.has(key)) ?? declared[0];
    const leaderId = breakdown.leaders[firstKey];
    const row = leaderId !== undefined ? rowById.get(leaderId) : undefined;
    const unitName = context.unitLabel(firstKey);
    milestones.push({
      id: 'first-unit',
      label: `First ${context.unitOne}`,
      text: row ? `${unitName} is declared for ${row.leader} (${row.party}).` : `${unitName} is declared.`,
      ...(row ? { colour: row.colour } : {}),
    });
    emitted.add('first-unit');
  }

  const candidateIds = new Set<number>([...leaderCounts.keys(), ...context.rows.map(row => row.candidateId)]);
  const ranked = [...candidateIds]
    .map(candidateId => ({
      candidateId,
      row: rowById.get(candidateId),
      units: leaderCounts.get(candidateId) ?? 0,
      electoralVotes: electoralVotes.get(candidateId) ?? 0,
      metric: stateBreakdown?.unit === 'electoral-votes'
        ? (electoralVotes.get(candidateId) ?? 0)
        : (leaderCounts.get(candidateId) ?? 0),
    }))
    .sort((a, b) => b.metric - a.metric || b.units - a.units || a.candidateId - b.candidateId);

  if (stateBreakdown?.unit === 'electoral-votes') {
    const threshold = stateBreakdown.majorityUnits > 0
      ? stateBreakdown.majorityUnits
      : Math.floor((stateBreakdown.totalUnits || 0) / 2) + 1;
    const leader = ranked.find(entry => entry.row && entry.metric >= threshold);
    if (leader?.row) {
      const key = `majority:${leader.candidateId}`;
      if (!emitted.has(key)) {
        emitted.add(key);
        milestones.push({
          id: key,
          label: 'Majority',
          text: `${leader.row.leader} reaches ${leader.metric} electoral votes, passing the ${threshold}-vote majority threshold.`,
          colour: leader.row.colour,
        });
      }
    }
  } else if (stateBreakdown?.unit === 'state-delegations') {
    const totalUnits = stateBreakdown.totalUnits || Object.keys(breakdown.leaders).length;
    const threshold = stateBreakdown.majorityUnits > 0
      ? stateBreakdown.majorityUnits
      : Math.floor(totalUnits / 2) + 1;
    const leader = ranked.find(entry => entry.row && entry.units >= threshold);
    if (leader?.row) {
      const key = `majority:${leader.candidateId}`;
      if (!emitted.has(key)) {
        emitted.add(key);
        milestones.push({
          id: key,
          label: 'Majority',
          text: `${leader.row.leader} reaches ${leader.units} of ${totalUnits} state delegations, passing the ${threshold}-delegation majority.`,
          colour: leader.row.colour,
        });
      }
    }
  }

  const top = ranked[0];
  const second = ranked[1];
  const uniqueTop = top && top.row && top.metric > 0 && (!second || top.metric > second.metric) ? top : null;
  let nextLeaderId = tracker.leaderId;
  if (uniqueTop && uniqueTop.row) {
    if (nextLeaderId !== uniqueTop.candidateId) {
      const canAnnounce = tracker.declared.length > 0 || declared.length > 1;
      const key = `lead:${uniqueTop.candidateId}`;
      if (canAnnounce && !emitted.has(key)) {
        emitted.add(key);
        let text: string;
        if (stateBreakdown?.unit === 'electoral-votes') {
          text = `${uniqueTop.row.leader} leads with ${uniqueTop.metric} electoral votes from ${uniqueTop.units} ${uniqueTop.units === 1 ? context.unitOne : context.unitMany}.`;
        } else if (stateBreakdown?.unit === 'state-delegations') {
          text = `${uniqueTop.row.leader} leads with ${uniqueTop.units} state delegations.`;
        } else {
          text = `${uniqueTop.row.leader} leads with ${uniqueTop.units} of ${declared.length} declared ${context.unitMany}.`;
        }
        milestones.push({
          id: key,
          label: 'Declared lead',
          text,
          colour: uniqueTop.row.colour,
        });
      }
      nextLeaderId = uniqueTop.candidateId;
    }
  } else {
    nextLeaderId = null;
  }

  return {
    tracker: {
      declared,
      emitted: [...emitted],
      leaderId: nextLeaderId,
    },
    milestones,
  };
}

export interface PresidentialSettledContext {
  system: PresidentialSystem;
  activeRound: 1 | 2 | 3;
  isFinalStage: boolean;
  rows: PresidentialResultRow[];
  breakdown?: PresidentialRegionBreakdown | PresidentialStateBreakdown;
  unitMany: string;
  winner: PresidentialResultRow;
  finalists?: readonly [PresidentialResultRow, PresidentialResultRow];
  nextStageLabel?: string;
  winnerDelegations?: number;
  electoralMajority?: number;
  unitSummary?: PresidentialUnitSummary;
}

export function buildPresidentialSettledMilestones(context: PresidentialSettledContext): ResultMilestone[] {
  if (!context.isFinalStage) {
    if (!context.nextStageLabel) return [];
    const label = context.nextStageLabel;
    const pairRow = context.finalists;
    const pair = pairRow && pairRow.length >= 2
      ? `${pairRow[0].leader} (${pairRow[0].party}) and ${pairRow[1].leader} (${pairRow[1].party})`
      : 'The top two candidates';
    if (context.system === 'electoral-college') {
      const threshold = isStateBreakdown(context.breakdown) && context.breakdown.majorityUnits > 0
        ? context.breakdown.majorityUnits
        : context.electoralMajority;
      return [{
        id: 'runoff',
        label: 'Contingent election',
        text: `No candidate reaches ${threshold ?? 'the'} electoral votes; ${pair} advance to the ${label.toLowerCase()}.`,
      }];
    }
    if (context.system === 'plurality-spread') {
      return [{
        id: 'runoff',
        label,
        text: `No candidate qualifies outright; ${pair} advance to the ${label.toLowerCase()}.`,
      }];
    }
    return [{
      id: 'runoff',
      label: 'Runoff',
      text: `${pair} advance to the ${label.toLowerCase()}.`,
    }];
  }

  const winner = context.winner;
  const milestones: ResultMilestone[] = [];
  let victoryText: string;
  if (context.system === 'electoral-college' && context.activeRound === 2) {
    const delegations = context.winnerDelegations ?? winner.votes;
    victoryText = `${winner.leader} (${winner.party}) wins the contingent election with ${delegations} state delegations.`;
  } else if (context.system === 'electoral-college' && winner.electoralVotes !== undefined) {
    const statesText = winner.statesWon !== undefined
      ? ` from ${winner.statesWon} ${winner.statesWon === 1 ? 'state' : 'states'}`
      : '';
    victoryText = `${winner.leader} (${winner.party}) wins ${winner.electoralVotes} electoral votes${statesText}.`;
  } else {
    victoryText = `${winner.leader} (${winner.party}) is elected with ${winner.percentage.toFixed(1)}% of the vote.`;
  }
  milestones.push({ id: 'victory', label: 'Elected', text: victoryText, colour: winner.colour });

  const others = context.rows.filter(row => row.candidateId !== winner.candidateId);
  if (others.length) {
    if (context.system === 'electoral-college' && context.activeRound === 2) {
      const runnerUp = [...others].sort((a, b) =>
        b.votes - a.votes || b.percentage - a.percentage || a.candidateId - b.candidateId)[0];
      if (runnerUp) {
        const margin = Math.max(0, winner.votes - runnerUp.votes);
        milestones.push({
          id: 'margin',
          label: 'Margin',
          text: `${runnerUp.leader} (${runnerUp.party}) took ${runnerUp.votes} ${runnerUp.votes === 1 ? 'delegation' : 'delegations'}; margin ${margin} ${margin === 1 ? 'delegation' : 'delegations'}.`,
          colour: runnerUp.colour,
        });
      }
    } else if (context.system === 'electoral-college' && winner.electoralVotes !== undefined) {
      const runnerUp = [...others].sort((a, b) =>
        (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0)
        || b.percentage - a.percentage
        || a.candidateId - b.candidateId)[0];
      if (runnerUp) {
        const margin = Math.max(0, winner.electoralVotes - (runnerUp.electoralVotes ?? 0));
        milestones.push({
          id: 'margin',
          label: 'Margin',
          text: `${runnerUp.leader} (${runnerUp.party}) took ${runnerUp.electoralVotes ?? 0} electoral votes; margin ${margin} electoral ${margin === 1 ? 'vote' : 'votes'}.`,
          colour: runnerUp.colour,
        });
      }
    } else {
      const runnerUp = [...others].sort((a, b) =>
        b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId)[0];
      if (runnerUp) {
        const margin = Math.max(0, winner.percentage - runnerUp.percentage);
        milestones.push({
          id: 'margin',
          label: 'Margin',
          text: `${runnerUp.leader} (${runnerUp.party}) took ${runnerUp.percentage.toFixed(1)}%; margin ${margin.toFixed(1)} pp.`,
          colour: runnerUp.colour,
        });
      }
    }
  }

  if (context.unitSummary && !(context.system === 'electoral-college' && context.activeRound === 2)) {
    const unitRecord = context.unitSummary.byCandidate.find(item => item.candidateId === winner.candidateId);
    if (unitRecord && unitRecord.totalUnits > 0) {
      milestones.push({
        id: 'units-won',
        label: 'Units won',
        text: `${winner.leader} carried ${unitRecord.unitsWon} of ${unitRecord.totalUnits} ${context.unitMany}.`,
        colour: winner.colour,
      });
    }
  }

  return milestones.slice(0, 4);
}

/* --------------------------------------------------------------------------
 * National vote-share Briefing: final records
 * -------------------------------------------------------------------------- */

export function buildBriefingFinalMilestones(state: GameState): ResultMilestone[] {
  if (!state.pollResults.length) return [];
  const ranked = sortResultsByMandate(state.pollResults);
  const top = ranked[0];
  if (!top) return [];
  const milestones: ResultMilestone[] = [];
  const district = isDistrictMode(state.electoralSystem?.mode ?? 'national-pr');
  const totalSeats = state.pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0);

  if (district && totalSeats > 0) {
    const majoritySeats = Math.floor(totalSeats / 2) + 1;
    const topSeats = top.seats ?? 0;
    if (topSeats >= majoritySeats) {
      milestones.push({
        id: 'outcome',
        label: 'Majority',
        text: `${top.candidate.party} wins ${topSeats} of ${totalSeats} seats (${majoritySeats} needed).`,
        colour: top.candidate.colour,
      });
    } else {
      milestones.push({
        id: 'outcome',
        label: 'Hung parliament',
        text: `${top.candidate.party} is largest with ${topSeats} of ${totalSeats} seats; ${majoritySeats} needed for a majority.`,
        colour: top.candidate.colour,
      });
    }
  } else if (top.percentage > MAJORITY_THRESHOLD) {
    milestones.push({
      id: 'outcome',
      label: 'Majority',
      text: `${top.candidate.party} wins ${top.percentage.toFixed(1)}% of the vote.`,
      colour: top.candidate.colour,
    });
  } else {
    milestones.push({
      id: 'outcome',
      label: 'No majority',
      text: `${top.candidate.party} is largest with ${top.percentage.toFixed(1)}% of the vote.`,
      colour: top.candidate.colour,
    });
  }

  const previous = state.previousElection;
  if (previous) {
    const previousParties = new Set([...previous.parties, ...Object.keys(previous.seatsByParty)]);
    const seatsByName = new Map(state.pollResults.map(result => [result.candidate.party, result.seats ?? 0]));
    const entrants = state.pollResults
      .filter(result => !previousParties.has(result.candidate.party) && (result.seats ?? 0) > 0)
      .sort((a, b) => (b.seats ?? 0) - (a.seats ?? 0) || a.candidate.party.localeCompare(b.candidate.party));
    if (entrants[0]) {
      const seats = entrants[0].seats ?? 0;
      milestones.push({
        id: 'entry',
        label: 'New entrant',
        text: `${entrants[0].candidate.party} enters with ${seats} ${seatWord(seats)}.`,
        colour: entrants[0].candidate.colour,
      });
    }

    if (district) {
      let gainer: { party: string; gain: number; colour: string } | undefined;
      for (const result of state.pollResults) {
        if (!previousParties.has(result.candidate.party)) continue;
        const previousSeats = previous.seatsByParty[result.candidate.party] ?? 0;
        const gain = (result.seats ?? 0) - previousSeats;
        if (gain > 0 && (!gainer || gain > gainer.gain || (gain === gainer.gain && result.candidate.party.localeCompare(gainer.party) < 0))) {
          gainer = { party: result.candidate.party, gain, colour: result.candidate.colour };
        }
      }
      if (gainer) {
        milestones.push({
          id: 'gain',
          label: 'Seat gain',
          text: `${gainer.party} +${gainer.gain} ${seatWord(gainer.gain)} vs last election.`,
          colour: gainer.colour,
        });
      }
    }

    const losses = (state.incumbentGovernment ?? [])
      .map(name => {
        const previousSeats = previous.seatsByParty[name] ?? 0;
        if (previousSeats <= 0) return null;
        const result = state.pollResults.find(item => item.candidate.party === name);
        const lost = previousSeats - (seatsByName.get(name) ?? result?.seats ?? 0);
        if (lost <= 0) return null;
        return { name, lost, colour: result?.candidate.colour };
      })
      .filter((entry): entry is { name: string; lost: number; colour: string | undefined } => !!entry)
      .sort((a, b) => b.lost - a.lost || a.name.localeCompare(b.name));
    if (losses.length) {
      milestones.push({
        id: 'incumbent',
        label: 'Incumbent loss',
        text: `${losses.map(entry => `${entry.name} −${entry.lost} ${seatWord(entry.lost)}`).join(', ')} vs last election.`,
        ...(losses[0].colour ? { colour: losses[0].colour } : {}),
      });
    }
  }

  let swinger: { party: string; swing: number; colour: string } | undefined;
  for (const result of state.pollResults) {
    const opening = state.initialPollResults[result.candidate.party];
    if (opening === undefined) continue;
    const swing = result.percentage - opening;
    if (Math.abs(swing) < 0.05) continue;
    if (!swinger || Math.abs(swing) > Math.abs(swinger.swing)) {
      swinger = { party: result.candidate.party, swing, colour: result.candidate.colour };
    }
  }
  if (swinger) {
    milestones.push({
      id: 'swing',
      label: 'Largest swing',
      text: `${swinger.party} ${swinger.swing > 0 ? '+' : '−'}${Math.abs(swinger.swing).toFixed(1)} pp vs opening poll.`,
      colour: swinger.colour,
    });
  }

  return milestones.slice(0, 5);
}
