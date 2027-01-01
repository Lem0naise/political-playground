import type { GameState, GovernmentCollapse, PollResult } from '@/types/game';
import { getGovernmentParties } from '@/lib/roleEngine';
import { getElectionWeek, scheduleCollapseElection } from '@/lib/snapElection';
import { mandateShareForParties } from '@/lib/electoralSystems';

const CONFIDENCE_APPROVAL = 20;
const EMERGENCY_APPROVAL = 30;
const EMERGENCY_VOTE_SHARE = 5;
const LOW_CONFIDENCE_WEEKS = 2;

export function governmentShareAtPoll(results: PollResult[], government: readonly string[]) {
  return mandateShareForParties(results, government);
}

/** Combined current polling vote share (%) of the governing parties. */
export function governmentPollingShare(results: PollResult[], government: readonly string[]) {
  if (!government.length) return undefined;
  const rows = results.filter(result => government.includes(result.candidate.party));
  if (!rows.length) return undefined;
  return rows.reduce((sum, result) => sum + (Number.isFinite(result.percentage) ? result.percentage : 0), 0);
}

/** Projected governing-party seat count if an election were held today (district modes). */
export function governmentProjectedSeats(results: PollResult[], government: readonly string[]) {
  if (!government.length || !results.some(result => result.seats !== undefined)) return undefined;
  return results.reduce((sum, result) => government.includes(result.candidate.party)
    ? sum + Math.max(0, Math.round(result.seats ?? 0)) : sum, 0);
}

/** Existing seats held by the governing parties in the sitting parliament baseline. */
export function sittingGovernmentSeats(
  state: Pick<GameState, 'sittingParliament'>, government: readonly string[]
) {
  const parliament = state.sittingParliament;
  if (!government.length || !parliament || parliament.mode === 'national-pr' || parliament.totalSeats <= 0) return undefined;
  const seats = government.reduce((sum, party) => sum + Math.max(0, Math.round(parliament.seatsByParty[party] ?? 0)), 0);
  return { seats, total: parliament.totalSeats };
}

export function recordedGovernmentVoteShare(
  state: Pick<GameState, 'pollResults' | 'governmentVoteShare'>, government: readonly string[]
) {
  if (!government.length) return undefined;
  return state.governmentVoteShare ?? (government.every(party => state.pollResults.some(result => result.candidate.party === party))
    ? governmentShareAtPoll(state.pollResults, government) : undefined);
}

export function hasEmergencyLossOfConfidence(approval: number | undefined, voteShare: number | undefined) {
  return approval !== undefined && approval < EMERGENCY_APPROVAL && voteShare !== undefined && voteShare < EMERGENCY_VOTE_SHARE;
}

export function checkGovernmentConfidence({
  week, approval, voteShare, previousLowPolls, hasGovernment, governmentVacated,
}: {
  week: number; approval: number; voteShare: number; previousLowPolls: number;
  hasGovernment: boolean; governmentVacated: boolean;
}): { lowConfidencePolls: number; collapse?: GovernmentCollapse } {
  if (governmentVacated) return { lowConfidencePolls: 0, collapse: { week, reason: 'government-collapse' } };
  const lowConfidencePolls = hasGovernment && approval < CONFIDENCE_APPROVAL ? previousLowPolls + 1 : 0;
  if (hasGovernment && (lowConfidencePolls >= LOW_CONFIDENCE_WEEKS || hasEmergencyLossOfConfidence(approval, voteShare))) {
    return { lowConfidencePolls: 0, collapse: { week, reason: 'confidence-lost' } };
  }
  return { lowConfidencePolls };
}

export function enterCaretaker(state: GameState, collapse: GovernmentCollapse): GameState {
  const party = state.incumbentGovernment?.[0];
  const leader = state.candidates.find(candidate => candidate.party === party)
    ?? state.pollResults.find(result => result.candidate.party === party)?.candidate;
  const obsoleteChallenge = state.pendingPlayerEvent?.choices?.some(choice => choice.internalAction?.type === 'CALL_SNAP_ELECTION');
  return {
    ...state,
    incumbentGovernment: [],
    incumbentCabinet: undefined,
    coalitionTension: undefined,
    confidenceSupport: undefined,
    governmentVoteShare: undefined,
    lowConfidencePolls: 0,
    weeksInGovernment: 0,
    cabinetTenureWeeks: undefined,
    governmentCollapse: collapse,
    ...(obsoleteChallenge ? { pendingPlayerEvent: null, pendingEventContext: null } : {}),
    snapElection: scheduleCollapseElection(state, collapse, party, leader?.name),
  };
}

export function scheduleConfidenceElection(state: GameState, week: number) {
  const party = getGovernmentParties(state)[0];
  const leader = state.candidates.find(candidate => candidate.party === party);
  return leader
    ? scheduleCollapseElection(state, { week, reason: 'confidence-lost' }, party, leader.name)
    : state.snapElection;
}

/** Repair pre-collapse saves that still have a cabinet on paper or have lost it mid-term. */
export function recoverCaretaker(state: GameState): GameState {
  if (state.campaignType === 'presidential') return state;
  if (state.phase !== 'campaign' || state.currentPoll < 2 || state.currentPoll >= getElectionWeek(state) || state.governmentCollapse) return state;
  const government = getGovernmentParties(state);
  const formerLead = state.incumbentGovernment?.[0];
  const lostCabinet = formerLead ? !government.includes(formerLead)
    : government.length === 0 && (state.currentPoll > 2 || !!state.weeksInGovernment);
  if (lostCabinet) return enterCaretaker(state, { week: state.currentPoll, reason: 'government-collapse' });
  if (!state.snapElection && hasEmergencyLossOfConfidence(state.governmentApproval, recordedGovernmentVoteShare(state, government))) {
    return enterCaretaker(state, { week: state.currentPoll, reason: 'confidence-lost' });
  }
  return state;
}
