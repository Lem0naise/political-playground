import { campaignWeekAt } from '@/lib/campaignCalendar';
import type { GameState, GovernmentTenure } from '@/types/game';
import { calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { getGovernmentParties } from '@/lib/roleEngine';
import { mandateShare } from '@/lib/coalitionStability';
import {
  governmentPollingShare as computeGovernmentPollingShare,
  governmentProjectedSeats as computeGovernmentProjectedSeats,
  recordedGovernmentVoteShare,
} from '@/lib/governmentConfidence';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function departureReason(previous: GameState, state: GameState, ended: GovernmentTenure): string | undefined {
  const term = state.campaignTerm ?? 1;
  const termAdvanced = term > (previous.campaignTerm ?? 1);
  if (ended.caretaker) return termAdvanced ? 'Election' : 'Government formed';
  const collapse = state.governmentCollapse && !previous.governmentCollapse ? state.governmentCollapse : undefined;
  if (collapse) return collapse.reason === 'confidence-lost' ? 'Confidence lost' : 'Government collapsed';
  if (termAdvanced) {
    const snap = previous.snapElection ?? state.snapElection;
    if (!snap) return 'General election';
    if (snap.reason === 'confidence-lost') return 'Snap election after confidence lost';
    if (snap.reason === 'government-collapse') return 'Snap election after government collapse';
    if (snap.reason === 'leadership-challenge') return 'Snap election after leadership challenge';
    if (snap.reason === 'fresh-mandate') return 'Snap election for fresh mandate';
    return 'Snap election';
  }
  const nextParties = getGovernmentParties(state);
  const removed = ended.parties.filter(party => !nextParties.includes(party));
  const added = nextParties.filter(party => !ended.parties.includes(party));
  if (removed.length && added.length) return 'Coalition changed';
  if (removed.length) return 'Coalition partner left';
  if (added.length) return 'Coalition expanded';
  if (ended.head?.name && state.incumbentGovernment?.[0] && ended.head.name !== state.candidates.find(candidate => candidate.party === state.incumbentGovernment![0])?.name) {
    return 'Leadership change';
  }
  return 'Government changed';
}

function snapshotCabinet(cabinet: Record<string, string[]> | undefined): Record<string, string[]> | undefined {
  if (!cabinet) return undefined;
  const entries = Object.entries(cabinet)
    .filter(([, holders]) => Array.isArray(holders) && holders.length > 0)
    .map(([office, holders]): [string, string[]] => [office, [...holders]]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function recordGovernmentHistory(previous: GameState, state: GameState): GameState {
  const latest = state.pollingHistory.at(-1);
  if (!latest || latest.week !== state.currentPoll) return state;
  const government = getGovernmentParties(state);
  const formed = government.length > 0 && (previous.incumbentGovernment?.length ?? 0) === 0 && previous.country === state.country;
  const collapsed = state.governmentCollapse?.week === state.currentPoll;
  const snapCalled = state.snapElection?.calledWeek === state.currentPoll;
  const events = new Set(latest.governmentEvents ?? []);
  if (formed) events.add(`Government formed · ${government.join(', ')}`);
  if (collapsed) events.add('Caretaker administration begins');
  if (snapCalled) events.add(`Snap election called for week ${state.snapElection!.electionWeek}`);
  if ((state.governmentShockThisWeek ?? 0) >= 5) {
    for (const event of events) if (event.startsWith('Government turmoil')) events.delete(event);
    events.add(`Government turmoil · −${state.governmentShockThisWeek} approval points`);
  }
  const approval = government.length ? state.governmentApproval ?? null : null;
  const governmentVoteShare = formed || latest.governmentVoteShare === undefined
    ? recordedGovernmentVoteShare(state, government) ?? null : latest.governmentVoteShare;
  const governmentPollingShare = government.length
    ? computeGovernmentPollingShare(state.pollResults, government) ?? null : null;
  const governmentSeats = government.length
    ? computeGovernmentProjectedSeats(state.pollResults, government) ?? null : null;
  if (latest.approval === approval && latest.governmentVoteShare === governmentVoteShare
    && (latest.governmentPollingShare ?? null) === governmentPollingShare
    && (latest.governmentSeats ?? null) === governmentSeats
    && events.size === (latest.governmentEvents?.length ?? 0)
    && (latest.governmentEvents ?? []).every(event => events.has(event))) return state;
  return {
    ...state, pollingHistory: [...state.pollingHistory.slice(0, -1), {
      ...latest, approval, governmentVoteShare, governmentPollingShare, governmentSeats, governmentEvents: [...events],
    }],
  };
}

export function recordGovernmentTenure(previous: GameState, state: GameState): GameState {
  const history = state.governmentTenures ?? [];
  const latest = history.at(-1);
  const term = state.campaignTerm ?? 1;
  const parties = getGovernmentParties(state);
  const caretaker = Boolean(state.governmentCollapse);
  if (!parties.length && !caretaker) return state;
  const cabinet = previous.coalitionState?.negotiationPhase === 'complete' && !state.coalitionState
    ? previous.coalitionState.cabinetAllocations : undefined;
  const recordedCabinet = cabinet ?? state.incumbentCabinet;
  const previousDeputy = latest?.term === term ? latest.deputy?.party : undefined;
  const change = state.pollingHistory.at(-1)?.playerPartyChange;
  const deputySuccessor = previousDeputy && Array.isArray(change?.predecessors) && Array.isArray(change?.successors)
    && change.predecessors.includes(previousDeputy) ? change.successors[0] : undefined;
  const deputyParty = recordedCabinet ? recordedCabinet['Deputy Prime Minister']?.[0]
    : deputySuccessor ?? previousDeputy;
  const findLeader = (party: string | undefined) => {
    const candidate = state.candidates.find(candidate => candidate.party === party);
    return candidate && { party: candidate.party, name: candidate.name };
  };
  const head = findLeader(parties[0]);
  const deputy = deputyParty && deputyParty !== parties[0] && parties.includes(deputyParty)
    ? findLeader(deputyParty) : undefined;
  const changed = !latest || latest.caretaker !== caretaker || latest.parties.join('\0') !== parties.join('\0')
    || latest.head?.name !== head?.name || latest.deputy?.name !== deputy?.name || latest.deputy?.party !== deputy?.party;
  if (!changed && latest.term === term) {
    const firstPoll = state.pollingHistory.at(-1);
    if (latest.changed && previous.currentPoll === 0 && state.currentPoll === 1 && firstPoll?.week === 1) {
      return { ...state, pollingHistory: [{ ...firstPoll, governmentChanged: true }] };
    }
    return state;
  }
  const week = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);
  const members = state.candidates.filter(candidate => parties.includes(candidate.party));
  const partyColours = Object.fromEntries(members.map(candidate => [candidate.party, candidate.colour]));
  const pollResults = state.currentPoll === 0 ? previous.pollResults : state.pollResults;
  const shares = Object.fromEntries(members.map(member => [
    member.party, pollResults.find(result => result.candidate.id === member.id)?.percentage ?? member.poll_percentage ?? 0,
  ]));
  const ideology = members.length === 1 ? [...members[0].vals]
    : members.some(member => shares[member.party] > 0) ? calculateWeightedIdeology(members, shares) : undefined;
  const termStartWeek = campaignWeekAt(state.completedCampaignWeeks, 1);
  const mandate = state.governmentMandate;
  const mandatePercent = !caretaker && state.campaignType !== 'presidential' && mandate &&
    parties.every(party => Object.hasOwn(mandate, party)) ? mandateShare(mandate, parties) : undefined;
  const playerParty = state.playerCandidate?.party ?? state.candidates.find(candidate => candidate.is_player)?.party;
  const previousApproval = finite(previous.governmentApproval) ? previous.governmentApproval
    : finite(previous.pollingHistory.at(-1)?.approval) ? previous.pollingHistory.at(-1)!.approval! : undefined;
  let updatedHistory = history;
  if (latest) {
    const endApproval = latest.endApproval ?? (!latest.caretaker && previousApproval !== undefined ? previousApproval : undefined);
    const departure = latest.departure ?? departureReason(previous, state, latest);
    if (endApproval !== latest.endApproval || departure !== latest.departure) {
      updatedHistory = [...history.slice(0, -1), {
        ...latest,
        ...(endApproval !== undefined ? { endApproval } : {}),
        ...(departure ? { departure } : {}),
      }];
    }
  }
  const tenure: GovernmentTenure = {
    term, termStartWeek, week, parties, partyColours, ideology, caretaker, head, deputy, changed,
    cabinet: snapshotCabinet(recordedCabinet),
    ...(mandatePercent !== undefined && finite(mandatePercent) ? { mandatePercent } : {}),
    ...(!caretaker && parties.length && finite(state.governmentApproval) ? { startApproval: state.governmentApproval } : {}),
    ...(playerParty ? { playerParty } : {}),
  };
  const poll = state.pollingHistory.at(-1);
  return {
    ...state,
    governmentTenures: [...updatedHistory, tenure],
    pollingHistory: changed && poll?.week === state.currentPoll && previous !== state
      ? [...state.pollingHistory.slice(0, -1), { ...poll, governmentChanged: true }]
      : state.pollingHistory,
  };
}
