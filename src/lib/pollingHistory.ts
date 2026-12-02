import type { GameState } from '@/types/game';
import { getGovernmentParties } from '@/lib/roleEngine';
import { recordedGovernmentVoteShare } from '@/lib/governmentConfidence';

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
  if (latest.approval === approval && latest.governmentVoteShare === governmentVoteShare
    && events.size === (latest.governmentEvents?.length ?? 0)
    && (latest.governmentEvents ?? []).every(event => events.has(event))) return state;
  return {
    ...state, pollingHistory: [...state.pollingHistory.slice(0, -1), {
      ...latest, approval, governmentVoteShare, governmentEvents: [...events],
    }],
  };
}
