import type { GameState, GovernmentCollapse, SnapElection } from '@/types/game';
import { campaignWeekAt } from '@/lib/campaignCalendar';

type ElectionSchedule = Pick<GameState, 'totalPolls' | 'snapElection'>;
type SnapElectionContext = ElectionSchedule & Pick<GameState, 'currentPoll' | 'weeksInGovernment'>;

const MIN_WEEKS_IN_GOVERNMENT = 6;
const MIN_POLLS_REMAINING = 4;
const SNAP_ELECTION_DELAY = 2;
const MIN_MANDATE_POLLS = 8;
const MANDATE_COOLDOWN = 16;
const LOW_APPROVAL = 35;
const SNAP_ELECTION_CHANCE = 0.10;
const LOW_APPROVAL_SNAP_CHANCE = 0.25;

export function getElectionWeek(state: ElectionSchedule): number {
  return state.snapElection?.electionWeek ?? state.totalPolls;
}

export function scheduleCollapseElection(
  state: ElectionSchedule, collapse: GovernmentCollapse, party = '', leader = ''
): SnapElection | undefined {
  if (state.snapElection) return state.snapElection;
  const electionWeek = collapse.week + SNAP_ELECTION_DELAY;
  if (electionWeek >= state.totalPolls) return undefined;
  return { calledWeek: collapse.week, electionWeek, party, leader, reason: collapse.reason };
}

type SnapElectionCaller = ElectionSchedule & Pick<GameState, 'currentPoll' | 'phase' | 'weeksInGovernment'
  | 'completedCampaignWeeks' | 'lastMandateCallWeek'>;

export function canScheduleEarlyElection(state: SnapElectionCaller): boolean {
  return state.phase === 'campaign' && !state.snapElection
    && Number.isSafeInteger(state.currentPoll) && state.currentPoll > 0
    && state.currentPoll + SNAP_ELECTION_DELAY < state.totalPolls;
}

export function mandateWait(state: SnapElectionCaller): number {
  const week = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);
  const cooldown = state.lastMandateCallWeek === undefined ? 0 : state.lastMandateCallWeek + MANDATE_COOLDOWN - week;
  return Math.max(0, MIN_MANDATE_POLLS - (state.weeksInGovernment ?? 0), cooldown);
}

export function canCallSnapElection(state: SnapElectionCaller): boolean {
  return canScheduleEarlyElection(state) && mandateWait(state) === 0;
}

export function callSnapElection(
  state: SnapElectionCaller,
  caller: Pick<SnapElection, 'party' | 'leader'>,
  reason: 'leadership-challenge' | 'fresh-mandate' = 'leadership-challenge',
): SnapElection | undefined {
  if (!(reason === 'fresh-mandate' ? canCallSnapElection(state) : canScheduleEarlyElection(state))) return undefined;
  return {
    ...caller,
    reason,
    calledWeek: state.currentPoll,
    electionWeek: state.currentPoll + SNAP_ELECTION_DELAY,
  };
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

/** An AI incumbent can gamble on a favourable national poll. */
export function considerMandateElection(
  state: SnapElectionCaller & Pick<GameState, 'governmentCollapse'>,
  caller: Pick<SnapElection, 'party' | 'leader'>,
  polling: { approval: number; share: number; openingShare: number; leadShare: number; openingLeadShare: number },
  random = Math.random,
): SnapElection | undefined {
  if (state.governmentCollapse || !canCallSnapElection(state)
    || state.totalPolls - state.currentPoll < 6 || polling.approval < 45) return;
  const gain = polling.share - polling.openingShare;
  const leadGain = polling.leadShare - polling.openingLeadShare;
  const outrightMajority = polling.leadShare >= 51 && polling.openingLeadShare < 50;
  if (!outrightMajority && (gain < 4 || leadGain < 1 || polling.share < 42)) return;
  const chance = outrightMajority || gain >= 8 ? 0.025 : 0.012;
  if (random() < chance) return callSnapElection(state, caller, 'fresh-mandate');
}
