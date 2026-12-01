import type { GameState, SnapElection } from '@/types/game';

type ElectionSchedule = Pick<GameState, 'totalPolls' | 'snapElection'>;
type SnapElectionContext = ElectionSchedule & Pick<GameState, 'currentPoll' | 'weeksInGovernment'>;

const MIN_WEEKS_IN_GOVERNMENT = 6;
const MIN_POLLS_REMAINING = 4;
const SNAP_ELECTION_DELAY = 2;
const LOW_APPROVAL = 35;
const SNAP_ELECTION_CHANCE = 0.10;
const LOW_APPROVAL_SNAP_CHANCE = 0.25;

export function getElectionWeek(state: ElectionSchedule): number {
  return state.snapElection?.electionWeek ?? state.totalPolls;
}

/** Called once in response to an actual resignation by the head of government. */
export function scheduleSnapElection(
  state: SnapElectionContext,
  trigger: Pick<SnapElection, 'party' | 'leader'>,
  postShockApproval: number,
  random: () => number = Math.random
): SnapElection | undefined {
  const { currentPoll, totalPolls, weeksInGovernment, snapElection } = state;
  if (
    snapElection || currentPoll <= 0 || !Number.isSafeInteger(currentPoll)
    || (weeksInGovernment ?? 0) < MIN_WEEKS_IN_GOVERNMENT
    || totalPolls - currentPoll < MIN_POLLS_REMAINING
    || !trigger.leader.trim() || !trigger.party.trim()
    || !Number.isFinite(postShockApproval)
  ) return undefined;

  const chance = postShockApproval < LOW_APPROVAL ? LOW_APPROVAL_SNAP_CHANCE : SNAP_ELECTION_CHANCE;
  if (random() >= chance) return undefined;

  return {
    ...trigger,
    calledWeek: currentPoll,
    electionWeek: currentPoll + SNAP_ELECTION_DELAY,
  };
}
