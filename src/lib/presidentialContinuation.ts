import type { GameState, Candidate } from '@/types/game';
import { APPROVAL_START, STORY_FIRST_WEEK } from '@/types/game';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { cloneCandidate } from '@/lib/gameEngine';

/** Whether the presidential result screen can start another presidential term. */
export function canContinuePresidentialElection(state: GameState): boolean {
  return state.campaignType === 'presidential'
    && state.phase === 'results'
    && !!state.presidential
    && state.candidates.length > 0
    && state.candidates.some(candidate => candidate.id === state.presidential!.winnerId);
}

/**
 * Prepare the next presidential election with the same country, roster and
 * player candidate. The winner of the previous election becomes the incumbent
 * president: they are recorded as the incumbent government (for the existing
 * approval/role mechanics), fresh approval/term state is seeded, and the
 * campaign returns to its pre-campaign week 0 for the regular launch action.
 */
export function continuePresidentialElection(state: GameState): GameState {
  if (!canContinuePresidentialElection(state)) return state;
  const presidential = state.presidential!;
  const winner = state.candidates.find(candidate => candidate.id === presidential.winnerId)
    ?? state.candidates.find(candidate =>
      candidate.party === presidential.firstRound.results.find(row => row.candidateId === presidential.winnerId)?.party)
    ?? state.candidates.find(candidate =>
      candidate.party === presidential.secondRound?.results.find(row => row.candidateId === presidential.winnerId)?.party)
    ?? state.candidates.find(candidate =>
      candidate.party === presidential.thirdRound?.results.find(row => row.candidateId === presidential.winnerId)?.party);
  if (!winner) return state;

  const candidates: Candidate[] = state.candidates.map(candidate => {
    const next = cloneCandidate(candidate);
    delete next.withdrawn;
    delete next.approvalVoteEffect;
    delete next.approvalTurnoutEffect;
    return next;
  });
  const playerCandidate = state.playerCandidate
    ? candidates.find(candidate => candidate.id === state.playerCandidate!.id) ?? candidates.find(candidate => candidate.is_player) ?? null
    : candidates.find(candidate => candidate.is_player) ?? null;
  const currentTerm = state.campaignTerm ?? 1;
  const completedCampaignWeeks = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);
  const initialPolls = Object.fromEntries(presidential.firstRound.results.map(row => [row.party, row.percentage]));
  const approval = APPROVAL_START + 2;
  const pollingHistory = state.pollingHistory ?? [];

  return {
    ...state,
    phase: 'campaign',
    campaignTerm: currentTerm + 1,
    completedCampaignWeeks,
    currentPoll: 0,
    candidates,
    playerCandidate,
    incumbentGovernment: [winner.party],
    incumbentCabinet: undefined,
    governmentApproval: approval,
    previousApproval: approval,
    governmentShockThisWeek: 0,
    governmentVoteShare: undefined,
    governmentMandate: undefined,
    coalitionTension: undefined,
    confidenceSupport: undefined,
    weeksInGovernment: 0,
    consecutiveLeadWeeks: 0,
    cabinetTenureWeeks: undefined,
    returningGovernmentBounce: 0,
    lowConfidencePolls: 0,
    snapElection: undefined,
    governmentCollapse: undefined,
    campaignType: 'presidential',
    electoralSystem: { mode: 'national-pr' },
    presidential: undefined,
    presidentialProjection: undefined,
    presidentialWithdrawals: undefined,
    districtResults: undefined,
    previousElection: undefined,
    sittingParliament: undefined,
    pollResults: [],
    previousPollResults: initialPolls,
    initialPollResults: initialPolls,
    pollingHistory: [],
    pastPollingTerms: [
      ...(state.pastPollingTerms ?? []),
      ...(pollingHistory.length ? [{
        polls: pollingHistory,
        blocs: state.blocStatsHistory,
        term: currentTerm,
        startWeek: campaignWeekAt(state.completedCampaignWeeks, 1),
      }] : []),
    ].slice(-5),
    politicalNews: [],
    playerEventNews: [],
    pendingNews: [],
    pendingPlayerEvent: null,
    pendingEventContext: null,
    pendingPolicyId: undefined,
    policyCooldown: undefined,
    playerPartyPolitics: undefined,
    postElectionStats: undefined,
    activeStories: [],
    nextStoryPoll: STORY_FIRST_WEEK,
    lastEventWeek: 0,
    lastDecisionWeek: 0,
    recentEventTitles: [],
    recentPartySplit: undefined,
    nextTrendPoll: state.nextTrendPoll !== null && state.nextTrendPoll !== undefined
      ? Math.max(1, state.nextTrendPoll - state.currentPoll) : null,
    targetedBlocId: null,
    targetingStartWeek: null,
    targetingWeeksActive: 0,
    blocStatsHistory: [],
    previousBlocStats: state.blocStats,
    initialBlocStats: state.blocStats,
  };
}
