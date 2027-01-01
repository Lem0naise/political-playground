import { recordLegacy } from '@/lib/recordLegacy';
import { archiveElection } from '@/lib/archiveElection';
import { UNAFFILIATED_ANALYSIS_ID } from '@/types/game';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { advanceAiLeadershipPolicies, scheduleAiLeadershipPolicies } from '@/lib/aiLeadershipPolicies';
import { advanceLocalElections, chooseLocalAction } from '@/lib/localElections';
import type { LocalCommand } from '@/types/localElections';
import { track, type AnalyticsProperties } from '@/lib/analytics';
import React, { createContext, useContext, useCallback, useState, useEffect, useRef } from 'react';
import { GameState, Candidate, PollResult, Event, EventChoice, PollingSnapshot, VoterTransferEntry, NewsItem, VALUES, MAJORITY_THRESHOLD, STORY_FIRST_WEEK, APPROVAL_START, APPROVAL_MAX, APPROVAL_MIN, LEADER_RESET_UTILITY, ROLE_PRESSURE_UTILITY, ROLE_CREDIT_UTILITY, STANDING_CLAMP, MAX_FEED_ITEMS, type CampaignType } from '@/types/game';
import {
  generateVotingData,
  conductPoll,
  refreshVoterBlocs,
  applyEventEffect,
  advanceIdeologyEffects,
  cloneCandidate,
  createCandidate,
  resetEngineState,
  snapshotInitialChoices,
  scheduleNextTrendPoll,
  checkPostElectionLeadershipChanges,
  pickDistinctTemplates,
} from '@/lib/gameEngine';
import { fillCabinet, formationApprovalImpact } from '@/lib/coalitionEngine';
import { answerCoalitionUltimatum, applyPolicyCoalitionTension, coalitionBallotUtility, leaveCoalition } from '@/lib/coalitionStability';
import { advanceCoalition, restoreCoalitionState, startGovernmentFormation, type CoalitionCommand } from '@/lib/coalitionFlow';
import { loadEventVariables, EventVariables } from '@/lib/eventTemplates';
import { getIdeologyDescriptors, calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { ensureUniquePartyNames } from '@/lib/partyMerger';
import { governmentCollapseAnnouncement, governmentPressureNews, newsItem, snapElectionAnnouncement } from '@/lib/newsroom';
import { enterCaretaker, governmentShareAtPoll, hasEmergencyLossOfConfidence, recordedGovernmentVoteShare, recoverCaretaker, scheduleConfidenceElection } from '@/lib/governmentConfidence';
import { loadEventDeck } from '@/lib/eventDeck';
import { loadStoryDeck, resolveStory } from '@/lib/storyEngine';
import { loadPartyNameDeck } from '@/lib/partyNames';
import {
  getGovernmentParties,
  advancePartyApproval,
  seedMissingPartyApproval,
  resignationShock,
  leadershipSurvivalShock,
  applyGovernmentShock,
  getPlayerRole,
  displayChoiceText,
  approvalFromChoice,
  approvalFromResolution,
  applyApprovalDelta,
  stanceFromBoost,
  governmentContinuity,
  carryCabinetTenures,
} from '@/lib/roleEngine';

import { calculateNextPollState, withdrawPlayerFromPresidentialRace } from '@/lib/reducerLogic';
import { assignVoterDistricts, ensureVoterDistricts } from '@/lib/gameEngine';
import { loadCountryMap, availableElectionModes, getCountryDistrictsForMode, getPresidentialDistrictConfig, hasApplicableScope, isDistrictMode, sanitizePartyScope } from '@/lib/districts';
import { allocateDistrictSeats, mandateScores, sortResultsByMandate } from '@/lib/electoralSystems';
import type { ElectionMode } from '@/types/districts';
import { callSnapElection, canScheduleEarlyElection, getElectionWeek, scheduleSnapElection } from '@/lib/snapElection';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import type { Country, PartyPreset } from '@/types/game';
import { isCampaignPhase, readCampaign } from '@/lib/campaignSaves';
import { decodeSave, restoreSaveMemory, SAVE_VERSION, type LoadedSave } from '@/lib/saveManager';
import { useCampaignAutosave, type AutosaveStatus } from '@/hooks/useCampaignAutosave';
import { captureBlocAnchors, observedBlocs } from '@/lib/voterBlocs';
import { buildPreviousElection, buildSittingParliament } from '@/lib/electionHistory';
import { projectPresidentialBreakdownFromDistrictVotes, supportsPresidentialCampaign } from '@/lib/presidentialElection';
import { canContinuePresidentialElection, continuePresidentialElection } from '@/lib/presidentialContinuation';
import { getPaperAssignment } from '@/lib/newsPaperStyles';
import { campaignPolicyOptions, canQueueCampaignPolicy, getCampaignPolicy, POLICY_COOLDOWN_POLLS, tickPolicyCooldown } from '@/lib/campaignPolicies';
import { recordGovernmentHistory, recordGovernmentTenure } from '@/lib/pollingHistory';
import { buildDecisionFeedback, buildPolicyFeedback } from '@/lib/campaignClarity';
import {
  applyFundamentalsDelta,
  computeGoverningFundamentalsNudge,
  createDefaultFundamentals,
  mergeFundamentalsModifiers,
} from '@/lib/fundamentals';
import {
  AGENDA_COOLDOWN_WEEKS,
  AGENDA_DURATION_WEEKS,
  assessContrastRisk,
  assignLeaderTrait,
  buildAgendaFeedback,
  buildContrastFeedback,
  buildRegionalFocusFeedback,
  canLaunchAgenda,
  canLaunchContrast,
  CONTRAST_COOLDOWN_WEEKS,
  CONTRAST_DURATION_WEEKS,
  createAgendaCampaign,
  createContrastCampaign,
  effectiveRemainingPolls,
  campaignRegionLabel,
  eligibleCampaignRegions,
  STRATEGY_AXIS_LABELS,
} from '@/lib/campaignStrategy';
import {
  buildGoverningPriorityFeedback,
  isGoverningPriority,
  resolveNoConfidenceMotion,
} from '@/lib/governingStrategy';
import type { GoverningPriority } from '@/types/game';
import { factionEvent, factionWarning, negotiatePlayerMerger, resolvePartyFracture, resolvePartyMerger, respondToFaction, type MergerCommand } from '@/lib/playerPartyPolitics';

export type CampaignDebugCommand =
  | { type: 'fracture'; partyId: number; axis: typeof VALUES[number]; direction: -1 | 1; breakaway: boolean }
  | { type: 'merge'; firstId: number; secondId: number }
  | { type: 'snap' }
  | { type: 'approval'; value: number };

interface GameContextType {
  state: GameState;
  autosaveStatus: AutosaveStatus;
  actions: {
    setCountry: (country: string, countryData: Country, totalPolls: number) => void;
    setElectoralMode: (mode: ElectionMode) => void;
    setCampaignType: (campaignType: CampaignType) => void;
    setPartyList: (partyList: string, parties: PartyPreset[]) => void;
    startCampaign: (candidateId?: number, analytics?: AnalyticsProperties) => boolean;
    nextPoll: () => void;
    withdrawPresidential: () => void;
    callElection: () => void;
    debug?: (command: CampaignDebugCommand) => boolean;
    continueCampaign: () => void;
    loadState: (save: LoadedSave) => boolean;
    resumeSavedCampaign: (id: string) => Promise<boolean>;
    handleEvent: (event: Event, choice: EventChoice) => void;
    resetGame: () => void;
    setGamePhase: (phase: GameState['phase']) => void;
    startCoalitionFormation: () => void;
    negotiate: (command: CoalitionCommand) => void;
    setTargetedBloc: (blocId: string | null) => void;
    setRegionalFocus: (region: string | null) => boolean;
    launchAgenda: (axis: typeof VALUES[number]) => boolean;
    launchContrast: (targetId: number, axis: typeof VALUES[number]) => boolean;
    setGoverningPriority: (priority: GoverningPriority) => boolean;
    tableNoConfidence: () => boolean;
    walkOutOfCoalition: () => boolean;
    queuePolicy: (policyId: string) => boolean;
    dismissDecisionFeedback: () => void;
    negotiateMerger: (command: MergerCommand) => boolean;
    chooseLocalAction: (raceKey: string, command: LocalCommand) => void;
    resumeCampaign: () => void;
  };
}

type GameAction =
  | { type: 'SET_COUNTRY'; payload: { country: string; countryData: Country; totalPolls: number } }
  | { type: 'SET_ELECTORAL_MODE'; payload: { mode: ElectionMode } }
  | { type: 'SET_CAMPAIGN_TYPE'; payload: { campaignType: CampaignType } }
  | { type: 'SET_PARTY_LIST'; payload: { partyList: string; parties: PartyPreset[] } }
  | { type: 'START_CAMPAIGN'; candidateId?: number }
  | { type: 'NEXT_POLL' }
  | { type: 'WITHDRAW_PRESIDENTIAL' }
  | { type: 'CALL_SNAP_ELECTION' }
  | { type: 'DEBUG_CAMPAIGN'; command: CampaignDebugCommand }
  | { type: 'HANDLE_EVENT'; payload: { event: Event; choice: EventChoice } }
  | { type: 'RESET_GAME' }
  | { type: 'SET_GAME_PHASE'; payload: { phase: GameState['phase'] } }
  | { type: 'START_COALITION_FORMATION' }
  | { type: 'NEGOTIATE'; payload: { command: CoalitionCommand; now: number } }
  | { type: 'SET_EVENT_VARIABLES'; payload: { eventVariables: EventVariables } }
  | { type: 'SET_TARGETED_BLOC'; payload: { blocId: string | null } }
  | { type: 'SET_REGIONAL_FOCUS'; payload: { region: string | null } }
  | { type: 'LAUNCH_AGENDA'; payload: { axis: typeof VALUES[number] } }
  | { type: 'LAUNCH_CONTRAST'; payload: { targetId: number; axis: typeof VALUES[number] } }
  | { type: 'SET_GOVERNING_PRIORITY'; payload: { priority: GoverningPriority } }
  | { type: 'TABLE_NO_CONFIDENCE' }
  | { type: 'WALK_OUT_OF_COALITION' }
  | { type: 'QUEUE_POLICY'; payload: { policyId: string } }
  | { type: 'DISMISS_DECISION_FEEDBACK' }
  | { type: 'NEGOTIATE_MERGER'; command: MergerCommand }
  | { type: 'CHOOSE_LOCAL_ACTION'; raceKey: string; command: LocalCommand }
  | { type: 'CONTINUE_CAMPAIGN' }
  | { type: 'RESUME_CAMPAIGN' }
  | { type: 'LOAD_STATE'; payload: { savedState: GameState } };

const initialState: GameState = {
  country: '',
  countryData: { pop: 0, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 }, scale: 1, hos: '' },
  partyList: '',
  candidates: [],
  playerCandidate: null,
  currentPoll: 0,
  totalPolls: 52, // 52-week default
  pollResults: [],
  previousPollResults: {},
  initialPollResults: {},
  politicalNews: [],
  playerEventNews: [],
  votingData: [],
  pendingParties: [],
  coalitionState: undefined,
  phase: 'setup',
  pollingHistory: [],
  activeTrend: [],
  trendHistory: [],
  nextTrendPoll: null,
  eventVariables: null,
  targetedBlocId: null,
  policyCooldown: 0,
  targetingStartWeek: null,
  targetingWeeksActive: 0,
  initialBlocStats: undefined,
  blocStatsHistory: [],
  postElectionStats: undefined,
  activeStories: [],
  nextStoryPoll: null,
  recentStoryIds: [],
  lastEventWeek: 0,
  lastDecisionWeek: 0,
  pendingEventContext: null,
  weeksInGovernment: 0,
  consecutiveLeadWeeks: 0,
  returningGovernmentBounce: 0,
  electoralSystem: { mode: 'national-pr' },
  campaignType: 'parliamentary',
};

function reduceGame(state: GameState, action: GameAction): GameState {
  if (import.meta.env.DEV && action.type === 'DEBUG_CAMPAIGN') {
    if (state.phase !== 'campaign' || state.currentPoll < 1 || state.pendingPlayerEvent) return state;
    const command = action.command;
    const head = state.candidates.find(party => party.party === getGovernmentParties(state)[0]);
    if (command.type === 'approval') {
      if (!head || !Number.isFinite(command.value)) return state;
      return { ...state, previousApproval: state.governmentApproval,
        governmentApproval: Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX, command.value)) };
    }
    if (command.type === 'snap') {
      if (!head) return state;
      const snapElection = callSnapElection(state, { party: head.party, leader: head.name });
      if (!snapElection) return state;
      const announcement = snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData), state.completedCampaignWeeks);
      return { ...state, snapElection, politicalNews: [announcement, ...state.politicalNews].slice(0, MAX_FEED_ITEMS) };
    }
    if (state.currentPoll + 1 >= getElectionWeek(state)) return state;
    const politics = state.playerPartyPolitics;
    if (command.type === 'merge') {
      const first = state.candidates.find(party => party.id === command.firstId);
      const second = state.candidates.find(party => party.id === command.secondId);
      if (!first || !second || first === second || state.candidates.length <= 2 || politics?.dispute || politics?.merger) return state;
      const leader = [first, second].find(party => party.is_player)
        ?? [first, second].find(party => party.id === head?.id) ?? first;
      return calculateNextPollState(state, resolvePartyMerger(state, leader, leader === first ? second : first));
    }
    if (!VALUES.includes(command.axis) || (command.direction !== -1 && command.direction !== 1)) return state;
    const party = state.candidates.find(candidate => candidate.id === command.partyId);
    if (!party) return state;
    if (party.is_player) {
      if (politics?.dispute || politics?.merger || state.currentPoll + (command.breakaway ? 1 : 2) >= getElectionWeek(state)) return state;
      const dispute = {
        partyId: party.id, axis: command.axis, direction: command.direction, cause: 'blocs' as const,
        week: campaignWeekAt(state.completedCampaignWeeks, state.currentPoll),
        outcome: command.breakaway ? 'breakaway' as const : 'split' as const, debug: true,
      };
      const warning = factionWarning(party, dispute);
      const paper = getPaperAssignment(state.eventVariables, state.country, warning.id);
      return {
        ...state, playerPartyPolitics: { ...politics, dispute },
        pendingPlayerEvent: factionEvent(party, dispute), pendingEventContext: { source: 'faction', paperName: paper.name },
        politicalNews: [{ ...warning, paperName: paper.name, paperKey: paper.style.key }, ...state.politicalNews].slice(0, MAX_FEED_ITEMS),
      };
    }
    const transition = resolvePartyFracture(state, party, command.axis, command.direction, command.breakaway, true);
    return transition.change ? calculateNextPollState(state, transition) : state;
  }

  switch (action.type) {
    case 'SET_COUNTRY':
      if (state.country === action.payload.country) {
        return { ...state, totalPolls: action.payload.totalPolls };
      }
      return {
        ...initialState,
        electoralSystem: { mode: 'national-pr' },
        eventVariables: state.eventVariables,
        country: action.payload.country,
        countryData: action.payload.countryData,
        blocAnchors: captureBlocAnchors(action.payload.countryData),
        totalPolls: action.payload.totalPolls,
        phase: 'party-selection',
      };

    case 'SET_ELECTORAL_MODE': {
      if (state.campaignType === 'presidential') return state;
      if (!availableElectionModes(state.country).includes(action.payload.mode)) return state;
      if (state.phase !== 'setup' && state.phase !== 'party-selection' && state.phase !== 'player-selection'
        && state.phase !== 'partyMerging') return state;
      return { ...state, electoralSystem: { mode: action.payload.mode } };
    }

    case 'SET_CAMPAIGN_TYPE': {
      if (action.payload.campaignType === 'presidential' && !supportsPresidentialCampaign(state.country)) return state;
      if (state.phase !== 'setup' && state.phase !== 'party-selection' && state.phase !== 'player-selection'
        && state.phase !== 'partyMerging') return state;
      return {
        ...state,
        campaignType: action.payload.campaignType,
        ...(action.payload.campaignType === 'presidential' ? { electoralSystem: { mode: 'national-pr' as const } } : {}),
      };
    }

    case 'SET_PARTY_LIST': {
      if (!state.country || action.payload.parties.length === 0) return state;
      const parties = ensureUniquePartyNames(action.payload.parties);
      const campaignType = state.campaignType ?? 'parliamentary';
      const candidates = parties.map((party, index) =>
        createCandidate(
          index,
          party.name,
          party.party,
          party.prog_cons,
          party.nat_glob,
          party.env_eco,
          party.soc_cap,
          party.pac_mil,
          party.auth_ana,
          party.rel_sec,
          party.colour,
          party.swing,
          party.nascent_penalty,
          sanitizePartyScope(party.scope, state.country, campaignType, state.electoralSystem?.mode),
          party.coalition
        )
      );

      const votingData = state.votingData && state.votingData.length > 0
        ? state.votingData
        : generateVotingData(state.countryData);
      const districtConfig = campaignType === 'presidential'
        ? getPresidentialDistrictConfig(state.country)
        : getCountryDistrictsForMode(state.country, state.electoralSystem?.mode);
      const previewUsesDistricts = !!districtConfig && (campaignType === 'presidential' || isDistrictMode(state.electoralSystem?.mode)
        || candidates.some(candidate => hasApplicableScope(candidate, state.country, campaignType)));
      if (previewUsesDistricts && districtConfig) assignVoterDistricts(state.country, state.countryData, districtConfig);
      const { results } = conductPoll(votingData, candidates, 0, state.countryData, true,
        undefined, undefined, undefined, previewUsesDistricts ? districtConfig : undefined);

      candidates.forEach(cand => {
        const res = results.find(r => r.candidate.id === cand.id);
        if (res) {
          cand.poll_percentage = res.percentage;
        }
      });

      return {
        ...state,
        partyList: action.payload.partyList,
        votingData,
        candidates,
        playerCandidate: null,
        phase: 'player-selection'
      };
    }

    case 'START_CAMPAIGN':
      const phase = action.candidateId === undefined ? 'campaign' : 'player-selection';
      if (state.phase !== phase || state.currentPoll !== 0) return state;
      const playerId = action.candidateId ?? state.playerCandidate?.id;
      if (!state.candidates.some(candidate => candidate.id === playerId)) return state;

      const votingData = state.votingData && state.votingData.length > 0
        ? state.votingData.map(row => [...row])
        : generateVotingData(state.countryData);
      const campaignType = state.campaignType ?? 'parliamentary';
      const presidential = campaignType === 'presidential';
      const candidates = state.candidates.map(candidate => {
        const next = { ...cloneCandidate(candidate), is_player: candidate.id === playerId };
        const scope = sanitizePartyScope(candidate.scope, state.country, campaignType, state.electoralSystem?.mode);
        if (scope) next.scope = scope;
        else delete next.scope;
        return next;
      });

      const blocAnchors = state.blocAnchors ?? captureBlocAnchors(state.countryData);
      const { country: countryData, references: blocReferences } = refreshVoterBlocs(
        votingData, state.countryData, blocAnchors, campaignWeekAt(state.completedCampaignWeeks, 1), state.blocReferences,
      );
      // Launching a campaign from campaign phase with poll 0 is the start of a
      // new term prepared by CONTINUE_CAMPAIGN. Preserve its elected baseline.
      const continuingTerm = state.phase === 'campaign' && state.currentPoll === 0;
      const districtConfig = presidential
        ? getPresidentialDistrictConfig(state.country)
        : getCountryDistrictsForMode(state.country, state.electoralSystem?.mode);
      const useDistricts = !!districtConfig && (presidential || isDistrictMode(state.electoralSystem?.mode)
        || candidates.some(candidate => hasApplicableScope(candidate, state.country, campaignType)));
      if (useDistricts && districtConfig) {
        ensureVoterDistricts(state.country, countryData, districtConfig);
      }
      const aiPolicies = advanceAiLeadershipPolicies(state, candidates, votingData, countryData);
      for (const candidate of candidates) {
        if (!candidate.is_player) advanceIdeologyEffects(candidate);
      }
      const governmentParties = getGovernmentParties({ ...state, candidates });
      const approvalEffects = advancePartyApproval(candidates, state);
      const coalitionUtility = coalitionBallotUtility(candidates, governmentParties, {
        tenureWeeks: Math.max(state.weeksInGovernment ?? 0, state.consecutiveLeadWeeks ?? 0),
        partyTenureWeeks: state.cabinetTenureWeeks,
        latestShares: state.previousPollResults,
        pollingHistory: state.pollingHistory,
      });
      const { results, blocStats, unaffiliatedVoters, districtVotes } = conductPoll(
        votingData, candidates, 1, countryData, false, approvalEffects.vote, approvalEffects.turnout,
        undefined, useDistricts ? districtConfig : undefined,
        {
          government: governmentParties,
          coalitionUtility,
          regionalEffects: state.regionalEffects,
        },
      );
      const initialPresidentialProjection = presidential
        ? projectPresidentialBreakdownFromDistrictVotes(state.country, districtVotes, districtConfig)
        : undefined;
      const incumbentPartiesByDistrict = state.previousElection?.districtHolders
        ?? state.sittingParliament?.districtHolders;
      const initialDistrictResult = !presidential && state.electoralSystem && isDistrictMode(state.electoralSystem.mode)
        && districtConfig && districtVotes
        ? allocateDistrictSeats(
            state.electoralSystem.mode,
            districtConfig,
            districtVotes,
            candidates,
            undefined,
            incumbentPartiesByDistrict ? { incumbentPartiesByDistrict } : undefined,
          )
        : undefined;
      const initialResultsWithSeats = results.map(result => ({
        ...result,
        ...(initialDistrictResult ? {
          seats: initialDistrictResult.seatsByParty[String(result.candidate.id)] ?? 0,
          seatTotal: initialDistrictResult.totalSeats,
        } : {}),
      }));
      // Term 1 opens with a real Week 0 opening election on the launched roster
      // so the sitting parliament and opening government come from an election
      // rather than a mid-campaign Week 2 opinion poll.
      const firstTermSittingParliament = buildSittingParliament(
        state.electoralSystem?.mode, initialResultsWithSeats, initialDistrictResult,
        { term: 1 },
      );

      // Store initial poll results
      const initialResults: Record<string, number> = {};
      results.forEach(result => {
        initialResults[result.candidate.party] = result.percentage;
      });

      const initialPollingSnapshot: PollingSnapshot = {
        week: 1,
        partyColours: Object.fromEntries(results.map(({ candidate }) => [candidate.party, candidate.colour])),
        percentages: { ...initialResults }
      };

      const seasonNews: NewsItem = newsItem('ELECTION SEASON OFFICIALLY BEGINS.', {
        priority: 'medium',
        category: 'government',
        id: 'season:start',
      });

      const nextState: GameState = {
        ...state,
        phase: 'campaign',
        countryData,
        blocAnchors,
        blocReferences,
        votingData,
        candidates,
        playerCandidate: candidates.find(candidate => candidate.is_player) ?? state.playerCandidate,
        pollResults: initialResultsWithSeats.map(r => ({ ...r, change: 0 })),
        initialPollResults: initialResults,
        previousPollResults: initialResults,
        currentPoll: 1,
        pendingAiPolicies: aiPolicies.pending,
        policyCooldown: tickPolicyCooldown(state.policyCooldown),
        governmentShockThisWeek: 0,
        governmentVoteShare: state.incumbentGovernment?.length
          ? governmentShareAtPoll(initialResultsWithSeats, getGovernmentParties({ ...state, candidates })) : undefined,
        // Keep any government-formation headlines queued by CONTINUE_CAMPAIGN.
        politicalNews: [seasonNews, ...aiPolicies.news, ...state.politicalNews].slice(0, MAX_FEED_ITEMS),
        pollingHistory: [initialPollingSnapshot],
        districtResults: initialDistrictResult,
        presidentialProjection: initialPresidentialProjection,
        previousElection: continuingTerm ? state.previousElection : undefined,
        sittingParliament: presidential
          ? undefined
          : continuingTerm ? state.sittingParliament ?? firstTermSittingParliament : firstTermSittingParliament,
        presidential: undefined,
        campaignType: state.campaignType ?? 'parliamentary',
        electoralSystem: presidential ? { mode: 'national-pr' as const } : state.electoralSystem,
        activeTrend: state.activeTrend !== undefined ? state.activeTrend : [],
        trendHistory: state.trendHistory || [],
        nextTrendPoll: state.nextTrendPoll !== null && state.nextTrendPoll !== undefined
          ? state.nextTrendPoll
          : scheduleNextTrendPoll(1),
        blocStats,
        unaffiliatedVoters,
        targetingWeeksActive: (state.targetingWeeksActive ?? 0) + Number(
          state.targetedBlocId === UNAFFILIATED_ANALYSIS_ID ? !!unaffiliatedVoters?.memberValues
            : !!countryData.blocs?.some(bloc => bloc.id === state.targetedBlocId)
        ),
        previousBlocStats: blocStats,
        initialBlocStats: blocStats,
        blocStatsHistory: blocStats ? [blocStats] : [],
        // A fresh campaign opens with a story already running (first spawn eligible
        // from STORY_FIRST_WEEK) so the feed is never empty of narrative.
        activeStories: [],
        nextStoryPoll: STORY_FIRST_WEEK,
        recentStoryIds: state.recentStoryIds ?? [],
        lastEventWeek: 0,
        lastDecisionWeek: 0,
        pendingEventContext: null,
        // A new campaign opens with no established mood and a fresh baseline
        // for the "public mood has moved" readout.
        trendMomentum: {},
        initialMoodValues: { ...state.countryData.vals },
        fundamentals: continuingTerm ? (state.fundamentals ?? createDefaultFundamentals()) : createDefaultFundamentals(),
        previousFundamentals: continuingTerm ? (state.previousFundamentals ?? state.fundamentals) : undefined,
      };
      // The Week 0 opening election is a real archived election: it sits
      // before Term 1 as Term 0 and remains available in Parliament,
      // Governments, Elections, Records and Evolution history.
      const openingElection = !presidential && !continuingTerm
        ? archiveElection({ ...nextState, incumbentGovernment: [] }, {
            term: 0, week: 0, early: false, incumbents: [],
          })
        : undefined;
      const openingState: GameState = openingElection
        ? {
            ...nextState,
            elections: [
              openingElection,
              ...(state.elections ?? []).filter(election => election.term !== 0),
            ],
          }
        : nextState;
      // Snapshot voter choices at poll 1 for transfer analysis (side-effect: safe in reducer)
      snapshotInitialChoices(candidates);
      const attachOpeningLocalElection = (target: GameState): GameState => {
        const paused = !!(target.snapElection || target.governmentCollapse);
        const local = advanceLocalElections(target, target.totalPolls < 8 || getElectionWeek(target) > 4, paused);
        if (!local.news) return local.state;
        const paper = getPaperAssignment(target.eventVariables, target.country, local.news.id);
        return {
          ...local.state,
          politicalNews: [
            { ...local.news, paperName: paper.name, paperKey: paper.style.key },
            ...target.politicalNews,
          ].slice(0, MAX_FEED_ITEMS),
        };
      };
      if (!presidential && !continuingTerm) {
        const formed = startGovernmentFormation(openingState, { openingElection: true });
        return formed.phase === 'coalition' ? formed : attachOpeningLocalElection(formed);
      }
      return attachOpeningLocalElection(openingState);

    case 'CALL_SNAP_ELECTION': {
      const player = state.candidates.find(party => party.is_player);
      if (!player || state.governmentCollapse || state.pendingPlayerEvent || getGovernmentParties(state)[0] !== player.party) return state;
      const snapElection = callSnapElection(state, { party: player.party, leader: player.name }, 'fresh-mandate');
      if (!snapElection) return state;
      const report = snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData), state.completedCampaignWeeks);
      const paper = getPaperAssignment(state.eventVariables, state.country, report.id);
      return { ...state, snapElection, lastMandateCallWeek: campaignWeekAt(state.completedCampaignWeeks, snapElection.calledWeek),
        politicalNews: [{ ...report, paperName: paper.name, paperKey: paper.style.key }, ...state.politicalNews].slice(0, MAX_FEED_ITEMS) };
    }

    case 'NEXT_POLL':
      if (state.phase !== 'campaign' || state.currentPoll >= getElectionWeek(state)
        || state.pendingEventContext?.source === 'faction' || state.pendingEventContext?.source === 'coalition') return state;

      return calculateNextPollState(state);

    case 'WITHDRAW_PRESIDENTIAL':
      if (state.phase !== 'campaign' || state.pendingPlayerEvent) return state;
      return withdrawPlayerFromPresidentialRace(state);

    case 'HANDLE_EVENT':
      if (!state.playerCandidate || state.pendingPlayerEvent !== action.payload.event
        || !state.pendingPlayerEvent.choices.includes(action.payload.choice)) return state;
      if (state.pendingEventContext?.source === 'faction') {
        return respondToFaction(state, state.pendingPlayerEvent.choices.indexOf(action.payload.choice));
      }
      const change = action.payload.choice.internalAction;
      const retainedLeadership = change?.type === 'STAY_LEADER'
        || (!change && action.payload.choice.text === 'Refuse to stand down.'
          && action.payload.event.choices.some(choice => choice.internalAction?.type === 'CHANGE_LEADER'));
      const coalitionDecision = change?.type === 'LEAVE_COALITION' || change?.type === 'STAY_IN_COALITION';

      // Create a deep-enough copy of the player candidate to modify
      const updatedPlayerCandidate = cloneCandidate(state.playerCandidate);

      const actorRole = getPlayerRole(state);
      const govParties = getGovernmentParties(state);
      if (coalitionDecision && !govParties.slice(1).includes(state.playerCandidate.party)) return state;
      if (change?.type === 'CALL_SNAP_ELECTION') {
        if (govParties[0] !== state.playerCandidate.party || state.pendingEventContext?.source !== 'crisis') return state;
        const snapElection = callSnapElection(state, {
          party: state.playerCandidate.party,
          leader: state.playerCandidate.name,
        });
        if (!snapElection) return state;

        const announcement = snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData), state.completedCampaignWeeks);
        const playerCandidate = { ...state.playerCandidate, leaderCooldown: 10 };
        return {
          ...state,
          playerCandidate,
          candidates: state.candidates.map(candidate => candidate.id === playerCandidate.id ? playerCandidate : candidate),
          pendingPlayerEvent: null,
          pendingEventContext: null,
          snapElection,
          politicalNews: [announcement, ...state.politicalNews],
          pendingNews: [...(state.pendingNews ?? []), announcement],
        };
      }
      const choiceText = displayChoiceText(action.payload.choice, actorRole);
      const choiceApprovalDelta = approvalFromChoice(actorRole, action.payload.choice);
      const eventContext = state.pendingEventContext ?? null;

      const bestBoost = action.payload.event.choices.reduce((best, c) =>
        c.internalAction?.type === 'CALL_SNAP_ELECTION' ? best : Math.max(best, c.boost), -Infinity);
      const { newsEvents: eventNews } = applyEventEffect(
        updatedPlayerCandidate,
        action.payload.choice.effect,
        action.payload.choice.boost,
        observedBlocs(state.countryData, state.blocStats),
        bestBoost,
        campaignWeekAt(state.completedCampaignWeeks, state.currentPoll),
      );

      const eventNewsToPass = [...eventNews];
      const resigned = change?.type === 'CHANGE_LEADER'
        && Boolean(change.newName) && change.newName !== state.playerCandidate.name;
      if (resigned && change.newName) {
        updatedPlayerCandidate.name = change.newName;
        updatedPlayerCandidate.leaderTrait = assignLeaderTrait(change.newName, updatedPlayerCandidate.party);
        updatedPlayerCandidate.leaderCooldown = 15; // Long cooldown after change

        // Softly reset standing to give them a fighting chance (matches AI behavior)
        updatedPlayerCandidate.base_utility_modifier = Math.max(
          -STANDING_CLAMP,
          Math.min(STANDING_CLAMP, (updatedPlayerCandidate.base_utility_modifier || 0) * 0.5 + LEADER_RESET_UTILITY)
        );

        // Post-election baseline is the exact result; mid-campaign has a bit of a buffer
        updatedPlayerCandidate.leadershipBaseline = state.currentPoll === 0
          ? (state.previousPollResults[updatedPlayerCandidate.party] || 0)
          : (state.previousPollResults[updatedPlayerCandidate.party] || 0) * 1.2;

        const oldName = change.oldName || state.playerCandidate.name;
        const newName = updatedPlayerCandidate.name;
        const isPostElection = state.currentPoll === 0;

        let newsOptions = [
          `${updatedPlayerCandidate.party} revolt! ${oldName} out, ${newName} in`,
          `${newName} wins leadership of ${updatedPlayerCandidate.party} after ${oldName} resigns`,
          `${updatedPlayerCandidate.party} elects ${newName} as new leader after ${oldName} resigns`,
          `Leadership crisis in ${updatedPlayerCandidate.party} - ${newName} replaces ${oldName}`
        ];

        if (isPostElection) {
          newsOptions.push(`${oldName} steps down as leader of ${updatedPlayerCandidate.party} after the election`);
        } else {
          newsOptions.push(
            `Following nosedive in polls, ${oldName} resigns as leader of ${updatedPlayerCandidate.party}`,
            `${updatedPlayerCandidate.party} shakeup:  ${oldName} resigns, replaced by ${newName}`,
            `${newName} wins ${updatedPlayerCandidate.party} leadership election after ${oldName} resigns`
          );
        }

        // We push multiple headlines — it's major national news
        eventNewsToPass.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
        eventNewsToPass.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
        eventNewsToPass.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
      } else if (retainedLeadership) {
        updatedPlayerCandidate.leaderCooldown = 10; // Moderate reprieve after surviving a challenge
      }

      // applyEventEffect has already applied the polling change to the candidate.
      // Update the candidates array with the modified player candidate
      let candidatesAfterEvent = state.candidates.map(candidate =>
        candidate.id === state.playerCandidate?.id ? updatedPlayerCandidate : candidate
      );

      // Role consequences, in standing units: an opposition answer that lands
      // costs the government parties about 0.5 pp each; a governing answer
      // shares a little credit with coalition partners.
      const boost = action.payload.choice.boost;
      if (boost >= 10 && govParties.length > 0) {
        const shift = actorRole === 'opposition'
          ? -boost * ROLE_PRESSURE_UTILITY
          : actorRole === 'government'
            ? boost * ROLE_CREDIT_UTILITY
            : 0;
        if (shift !== 0) {
          candidatesAfterEvent = candidatesAfterEvent.map(candidate => {
            if (!govParties.includes(candidate.party)) return candidate;
            if (candidate.is_player) return candidate;
            const current = candidate.base_utility_modifier || 0;
            return {
              ...candidate,
              base_utility_modifier: Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, current + shift)),
            };
          });
          const affectedPartner = govParties.find(party => party !== updatedPlayerCandidate.party);
          if (affectedPartner && eventContext?.source !== 'story') {
            eventNewsToPass.push(
              actorRole === 'opposition'
                ? `${affectedPartner} under pressure over "${choiceText}"`
                : `${updatedPlayerCandidate.party} and ${affectedPartner} hold the line over "${choiceText}"`
            );
          }
        }
      }

      // Approval + developing-story resolution. The choice delta and the story
      // resolution delta are applied exactly once, here.
      let approvalTotalDelta = choiceApprovalDelta;
      let storiesAfterEvent = state.activeStories ?? [];
      let regionalEffectsAfterEvent = state.regionalEffects;
      if (eventContext?.source === 'story' && eventContext.storyId) {
        const stance = stanceFromBoost(boost);
        const resolutionDelta = approvalFromResolution(actorRole, stance);
        approvalTotalDelta += resolutionDelta;
        const resolvedStory = storiesAfterEvent.find(item => item.id === eventContext.storyId);
        const storyRegion = resolvedStory?.variables?.region;
        if (storyRegion && stance !== 'moderate') {
          const currentRegion = regionalEffectsAfterEvent?.[storyRegion] ?? {};
          const existing = currentRegion[updatedPlayerCandidate.party];
          const delta = stance === 'strong' ? 160 : -140;
          regionalEffectsAfterEvent = {
            ...(regionalEffectsAfterEvent ?? {}),
            [storyRegion]: {
              ...currentRegion,
              [updatedPlayerCandidate.party]: {
                utility: Math.max(-500, Math.min(500, (existing?.utility ?? 0) + delta)),
                ...(existing?.turnout ? { turnout: existing.turnout } : {}),
                weeks: Math.max(existing?.weeks ?? 0, 6),
                source: 'story',
              },
            },
          };
        }
        storiesAfterEvent = resolveStory(storiesAfterEvent, eventContext.storyId, {
          choiceIndex: action.payload.event.choices.indexOf(action.payload.choice),
          choiceText,
          boost,
          week: state.currentPoll,
          approvalDelta: resolutionDelta,
          stance,
        });
        // The aftermath beats already report the decision, so no extra
        // role-narrated line is queued here.
      }
      const shock = resigned ? resignationShock(govParties, updatedPlayerCandidate.party, state.previousPollResults)
        : retainedLeadership ? leadershipSurvivalShock(govParties, updatedPlayerCandidate.party) : 0;
      const approvalAfterChoice = state.governmentApproval !== undefined || shock > 0
        ? applyApprovalDelta(state.governmentApproval, approvalTotalDelta)
        : undefined;
      const governmentShockThisWeek = state.governmentShockThisWeek ?? 0;
      const turmoil = approvalAfterChoice === undefined
        ? { approval: undefined, governmentShockThisWeek }
        : applyGovernmentShock(approvalAfterChoice, shock, governmentShockThisWeek);
      const emergency = !state.snapElection && state.currentPoll > 0 && state.currentPoll < getElectionWeek(state)
        && hasEmergencyLossOfConfidence(turmoil.approval, recordedGovernmentVoteShare(state, govParties));
      const isHeadResigning = resigned && govParties[0] === updatedPlayerCandidate.party;
      const snapElection = state.snapElection ?? (emergency ? scheduleConfidenceElection(state, state.currentPoll) : undefined)
        ?? (isHeadResigning && turmoil.approval !== undefined ? scheduleSnapElection(state, {
          party: updatedPlayerCandidate.party,
          leader: state.playerCandidate.name,
        }, turmoil.approval) : undefined);
      const caretaker = emergency || (isHeadResigning && snapElection)
        ? enterCaretaker({ ...state, snapElection },
          emergency ? { week: state.currentPoll, reason: 'confidence-lost' } : { week: state.currentPoll, reason: 'government-collapse' })
        : undefined;
      const electionNews = caretaker ? governmentCollapseAnnouncement(caretaker) : snapElection && !state.snapElection
        ? snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData), state.completedCampaignWeeks) : undefined;
      const pressure = govParties[0] && turmoil.approval !== undefined
        ? governmentPressureNews(state.governmentApproval ?? APPROVAL_START, turmoil.approval, govParties[0], state.currentPoll)
        : undefined;
      const governmentNews = [...(electionNews ? [electionNews] : []), ...(pressure ? [pressure] : [])];
      const resignationNews = resigned ? [newsItem(eventNewsToPass[eventNewsToPass.length - 1], {
        priority: 'critical',
        category: 'leadership',
        id: `leadership:${state.currentPoll}`,
      })] : [];
      const survivalNews = retainedLeadership && shock > 0 ? [newsItem(`${updatedPlayerCandidate.name} stays on as leader of ${updatedPlayerCandidate.party}`, {
        priority: 'high', category: 'leadership', id: `leadership-survival:${state.currentPoll}:${updatedPlayerCandidate.id}`,
        detail: 'The leadership challenge has strained the government.',
      })] : [];

      // Governing event choices apply small immediate + decaying multi-week
      // nudges to Economy / Services / Security (with symmetric trade-offs),
      // and nudge coalition partner tension when cutting across cabinet lines.
      let fundamentalsAfterEvent = state.fundamentals;
      let fundamentalsModifiersAfterEvent = state.fundamentalsModifiers;
      let coalitionTensionAfterEvent = state.coalitionTension;
      if (actorRole === 'government' && !caretaker && !state.governmentCollapse) {
        const competenceDelta = eventContext?.source === 'story'
          ? (stanceFromBoost(boost) === 'strong' ? 0.8 : stanceFromBoost(boost) === 'soft' ? -0.8 : 0)
          : (boost >= 12 ? 0.5 : boost < 0 ? -0.5 : 0);
        const nudge = computeGoverningFundamentalsNudge(action.payload.choice.effect, { competenceDelta });
        if (nudge) {
          fundamentalsAfterEvent = applyFundamentalsDelta(state.fundamentals, nudge.immediate);
          fundamentalsModifiersAfterEvent = mergeFundamentalsModifiers(state.fundamentalsModifiers, nudge.ongoing);
        }
        const nudgedTension = applyPolicyCoalitionTension(
          { incumbentGovernment: govParties, candidates: candidatesAfterEvent, coalitionTension: state.coalitionTension },
          updatedPlayerCandidate.party,
          action.payload.choice.effect,
        );
        if (nudgedTension) coalitionTensionAfterEvent = nudgedTension;
      }

      const answered: GameState = {
        ...(caretaker ?? state),
        playerCandidate: updatedPlayerCandidate,
        candidates: candidatesAfterEvent,
        playerEventNews: eventNewsToPass,
        politicalNews: [...governmentNews, ...survivalNews, ...state.politicalNews, ...resignationNews],
        pendingNews: [...(state.pendingNews ?? []), ...governmentNews, ...survivalNews],
        pendingPlayerEvent: null,
        pendingEventContext: null,
        activeStories: storiesAfterEvent,
        regionalEffects: regionalEffectsAfterEvent,
        fundamentals: fundamentalsAfterEvent,
        fundamentalsModifiers: fundamentalsModifiersAfterEvent,
        coalitionTension: caretaker ? undefined : coalitionTensionAfterEvent,
        governmentApproval: turmoil.approval,
        governmentShockThisWeek: turmoil.governmentShockThisWeek,
        snapElection,
      };
      const story = eventContext?.storyId ? state.activeStories?.find(item => item.id === eventContext.storyId) : undefined;
      const legacyResponse = story?.definitionId === 'coalition_fracture'
        ? (['concede', 'dare', 'leak'] as const)[action.payload.event.choices.indexOf(action.payload.choice)] : undefined;
      const response = action.payload.choice.coalitionResponse ?? legacyResponse;
      const coalitionResponse = coalitionDecision ? 'stay' : response;
      const partner = coalitionDecision ? updatedPlayerCandidate.party : story?.variables.junior_partner;
      if (!partner || !getGovernmentParties(answered).slice(1).includes(partner) || actorRole !== 'government'
        || !coalitionResponse || (!coalitionDecision && partner === updatedPlayerCandidate.party)) return answered;

      const reaction = change?.type === 'LEAVE_COALITION' ? { state: answered, walks: true }
        : answerCoalitionUltimatum(answered, partner, coalitionResponse);
      const departure = reaction.walks ? leaveCoalition(reaction.state, partner) : undefined;
      const resolved = departure?.state ?? reaction.state;
      const aftermath = departure ? resolved.governmentCollapse ? 'collapsed' : 'walked'
        : coalitionResponse === 'dare' || coalitionResponse === 'stay' ? 'stayed' : undefined;
      const collapse = departure && resolved.governmentCollapse ? governmentCollapseAnnouncement(resolved) : undefined;
      const walkout = departure ? [departure.item, ...(collapse ? [collapse] : [])] : [];
      return {
        ...resolved,
        activeStories: resolved.activeStories?.map(item => item.id === story?.id && item.resolution
          ? { ...item, resolution: { ...item.resolution, coalitionOutcome: aftermath,
            stance: coalitionResponse === 'leak' ? 'soft' : item.resolution.stance } } : item),
        politicalNews: [...walkout, ...resolved.politicalNews],
        pendingNews: [...(resolved.pendingNews ?? []), ...walkout],
      };

    case 'RESET_GAME':
      // Keep the loaded event variables so news templates keep resolving after "Play Again".
      return { ...initialState, eventVariables: state.eventVariables };

    case 'SET_GAME_PHASE':
      return {
        ...state,
        phase: action.payload.phase
      };

    case 'START_COALITION_FORMATION':
      return state.phase === 'results' && state.campaignType !== 'presidential' && !state.coalitionState
        ? startGovernmentFormation(state) : state;

    case 'NEGOTIATE':
      if (state.campaignType === 'presidential') return state;
      return advanceCoalition(state, action.payload.command, action.payload.now);

    case 'RESUME_CAMPAIGN': {
      if (state.campaignType === 'presidential' || state.phase !== 'coalition' || state.currentPoll >= getElectionWeek(state)
        || state.coalitionState?.negotiationPhase !== 'complete') return state;
      const coalition = state.coalitionState;
      const incomingParties = coalition.coalitionPartners.map(party => party.party);
      const outgoingParties = state.incumbentGovernment ?? [];
      const outgoingWeights = state.governmentMandate ?? state.initialPollResults ?? state.previousPollResults;
      const incomingWeights = mandateScores(state.pollResults);
      const continuity = governmentContinuity(outgoingParties, incomingParties, { outgoingWeights, incomingWeights });
      const sameLead = !!outgoingParties[0] && outgoingParties[0] === incomingParties[0];
      const previousApproval = state.governmentApproval ?? APPROVAL_START;
      const carryTarget = 50 + 0.65 * (previousApproval - 50);
      const baseApproval = APPROVAL_START + continuity * (carryTarget - APPROVAL_START);
      const approval = Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX,
        baseApproval - formationApprovalImpact(coalition).total));
      const priorLeadTenure = Math.max(state.consecutiveLeadWeeks ?? 0, state.weeksInGovernment ?? 0);
      const continuityTenure = sameLead ? priorLeadTenure : 0;
      const cabinetTenureWeeks = carryCabinetTenures(
        outgoingParties, incomingParties, state.cabinetTenureWeeks, priorLeadTenure,
      );
      const formationHeadline = coalition.headlines.at(-1);
      const resumed: GameState = {
        ...state,
        phase: 'campaign',
        candidates: seedMissingPartyApproval(state.candidates, state),
        incumbentGovernment: incomingParties,
        incumbentCabinet: coalition.cabinetAllocations,
        governmentMandate: mandateScores(state.pollResults),
        coalitionTension: undefined, confidenceSupport: undefined,
        governmentVoteShare: coalition.currentCoalitionPercentage,
        governmentCollapse: undefined,
        lowConfidencePolls: 0,
        governingPriority: 'balanced',
        fundamentalsModifiers: undefined,
        noConfidenceCooldown: 0,
        governmentApproval: approval,
        previousApproval: approval,
        governmentShockThisWeek: 0,
        weeksInGovernment: 0,
        consecutiveLeadWeeks: continuityTenure,
        cabinetTenureWeeks,
        returningGovernmentBounce: sameLead ? Math.round(2 * continuity) : 0,
        politicalNews: formationHeadline ? [formationHeadline, ...state.politicalNews].slice(0, MAX_FEED_ITEMS) : state.politicalNews,
        coalitionState: undefined,
      };
      if (!coalition.openingElection) return resumed;
      const paused = !!(resumed.snapElection || resumed.governmentCollapse);
      const local = advanceLocalElections(resumed, resumed.totalPolls < 8 || getElectionWeek(resumed) > 4, paused);
      if (!local.news) return local.state;
      const paper = getPaperAssignment(resumed.eventVariables, resumed.country, local.news.id);
      return {
        ...local.state,
        politicalNews: [
          { ...local.news, paperName: paper.name, paperKey: paper.style.key },
          ...resumed.politicalNews,
        ].slice(0, MAX_FEED_ITEMS),
      };
    }

    case 'CONTINUE_CAMPAIGN': {
      if (state.campaignType === 'presidential') {
        return canContinuePresidentialElection(state) ? continuePresidentialElection(state) : state;
      }
      if (state.phase !== 'results' && (
        state.phase !== 'coalition' || state.currentPoll < getElectionWeek(state)
        || state.coalitionState?.negotiationPhase !== 'complete'
      )) return state;
      // Determine the incumbent government: if coalition is complete, it's the coalition partners, otherwise the single winner
      let governmentParties: string[] = [];
      const isCoalition = state.coalitionState?.negotiationPhase === 'complete';
      let newGovCandidates: Candidate[] = [];

      if (isCoalition && state.coalitionState) {
        newGovCandidates = state.coalitionState.coalitionPartners;
        governmentParties = newGovCandidates.map(p => p.party);
      } else if (state.pollResults.length > 0) {
        // Find single winner
        const winner = sortResultsByMandate(state.pollResults)[0];
        newGovCandidates = [winner.candidate];
        governmentParties = [winner.candidate.party];
      }

      const currentPollResults = state.pollResults;
      // Capture the just-elected parliament before clearing the results; the
      // next campaign's Parliament graph defaults to this sitting chamber.
      const sittingParliament = buildSittingParliament(
        state.electoralSystem?.mode, currentPollResults, state.districtResults,
        { term: state.campaignTerm ?? 1 },
      ) ?? state.sittingParliament;
      const initialPolls: Record<string, number> = {};
      currentPollResults.forEach(r => {
        initialPolls[r.candidate.party] = r.percentage;
      });
      const initialMandate = mandateScores(currentPollResults);

      // Generate Government Formation News
      const govNews: string[] = [];
      if (newGovCandidates.length > 0) {
        const pollResultMap: Record<string, number> = {};
        currentPollResults.forEach(r => pollResultMap[r.candidate.party] = r.percentage);

        const coalitionValues = calculateWeightedIdeology(newGovCandidates, pollResultMap);

        const descriptors = getIdeologyDescriptors(coalitionValues);
        // Descriptors are sorted by most prominent magnitude first
        let govDescriptor = "centrist";
        if (descriptors.length >= 3 && descriptors[0].desc && Math.random() < 0.7) {
          govDescriptor = descriptors[0].desc + ", " + descriptors[1].desc;
        } else if (descriptors.length >= 2 && descriptors[1].desc && Math.random() < 0.3) {
          govDescriptor = descriptors[1].desc;
        }
        else if (descriptors.length > 0 && descriptors[0].desc) {
          govDescriptor = descriptors[0].desc;
        }

        const previousGov = state.incumbentGovernment;
        const newLeadParty = newGovCandidates[0].party;
        const minority = isCoalition && (state.coalitionState?.currentCoalitionPercentage ?? 0) <= MAJORITY_THRESHOLD;
        const govType = governmentParties.length > 1 ? (minority ? "minority coalition" : "coalition government")
          : minority ? "minority government" : "government";
        if (previousGov && previousGov.length > 0) {
          if (previousGov[0] !== newLeadParty) {
            const changeTemplates = [
              `BREAKING: ${previousGov[0]} government falls, with ${newLeadParty} set to lead`,
              `BREAKING: ${newLeadParty} to form a new ${govDescriptor} ${govType} after ${previousGov[0]} loses office`,
              `BREAKING: Power shifts from ${previousGov[0]} to ${newLeadParty} after election.`,
              `BREAKING: ${previousGov[0]} hands power to ${newLeadParty} after election`
            ];
            govNews.push(...pickDistinctTemplates(changeTemplates, 3));

          } else {
            const continueTemplates = [
              `BREAKING: ${newLeadParty}'s ${govDescriptor} ${govType} survives election`,
              `BREAKING: Another term in power for ${newLeadParty} as plans for the administration take shape`,
              `BREAKING: ${newLeadParty} stays in government as a new term begins`,
              `BREAKING: ${newLeadParty} to lead a new ${govDescriptor} ${govType} for another term`
            ];
            govNews.push(...pickDistinctTemplates(continueTemplates, 3));
          }
        } else {
          const initialTemplates = [
            `BREAKING: ${newLeadParty} to form a new ${govDescriptor} ${govType}`,
            `BREAKING: New ${govDescriptor} administration takes office under ${newLeadParty}`,
            `BREAKING: New era begins with ${newLeadParty} in office`,
            `BREAKING: New ${govType} confirmed under ${newLeadParty}`
          ];
          govNews.push(...pickDistinctTemplates(initialTemplates, 3));
        }

      }

      const outgoingGovernment = state.governmentCollapse && !state.incumbentGovernment?.length
        ? state.governmentTenures?.filter(entry => !entry.caretaker).at(-1)?.parties : state.incumbentGovernment;
      const postElecChanges = checkPostElectionLeadershipChanges(
        seedMissingPartyApproval(state.candidates, state),
        state.initialPollResults,
        initialPolls,
        outgoingGovernment,
        governmentParties,
        state.country || 'USA',
        state.plannedLeaderRetirement,
      );

      const allGovNews: import('@/types/game').NewsItem[] = [
        ...govNews.map((text, index) => newsItem(text, {
          priority: 'high',
          category: 'government',
          id: `gov-formation:${governmentParties[0] ?? 'none'}:${index}`,
        })),
        ...[...new Set(postElecChanges.news)].map((text, index) => newsItem(text, {
          priority: 'critical',
          category: 'leadership',
          id: `post-election:${governmentParties[0] ?? 'none'}:${index}`,
        }))
      ];

      const usedPapers = new Set<string>();
      for (const item of allGovNews) {
        const paper = getPaperAssignment(state.eventVariables, state.country, item.id, usedPapers);
        item.paperName = paper.name;
        item.paperKey = paper.style.key;
        usedPapers.add(paper.name);
      }

      const previousLead = outgoingGovernment?.[0] ?? (state.governmentCollapse ? state.snapElection?.party : undefined);
      const sameLead = !!previousLead && previousLead === governmentParties[0];
      const outgoingWeights = state.governmentMandate ?? state.initialPollResults;
      const continuity = governmentContinuity(outgoingGovernment, governmentParties, {
        outgoingWeights,
        incomingWeights: initialMandate,
      });
      const priorLeadTenure = Math.max(state.consecutiveLeadWeeks ?? 0, state.weeksInGovernment ?? 0);
      const cabinetTenureWeeks = carryCabinetTenures(
        outgoingGovernment, governmentParties, state.cabinetTenureWeeks, priorLeadTenure,
      );
      const previousApproval = state.governmentApproval ?? APPROVAL_START;
      const crisisElection = state.snapElection?.reason === 'confidence-lost' || !!state.governmentCollapse;
      const carryover = crisisElection ? 0.8 : 0.65;
      const carryTarget = 50 + carryover * (previousApproval - 50);
      const baseApproval = 52 + continuity * (carryTarget - 52);
      const formationPenalty = state.coalitionState && isCoalition
        ? formationApprovalImpact(state.coalitionState).total : 0;
      const seededApproval = baseApproval - formationPenalty;
      const incomingShock = postElecChanges.resignations.reduce(
        (shock, resignation) => shock + resignationShock(governmentParties, resignation.party, initialPolls),
        postElecChanges.retainedLeaders.reduce((shock, party) => shock + leadershipSurvivalShock(governmentParties, party), 0)
      );
      const turmoil = applyGovernmentShock(seededApproval, incomingShock);
      const completedCampaignWeeks = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);
      const pendingAiPolicies = scheduleAiLeadershipPolicies(state.pendingAiPolicies ?? [], state.candidates,
        postElecChanges.candidates, completedCampaignWeeks);

      return {
        ...state,
        phase: 'campaign',
        candidates: postElecChanges.candidates,
        playerCandidate: postElecChanges.candidates.find(c => c.is_player) ?? state.playerCandidate,
        pendingPlayerEvent: postElecChanges.playerCrisisEvent ?? null,
        plannedLeaderRetirement: undefined,
        pendingAiPolicies,
        incumbentGovernment: governmentParties,
        incumbentCabinet: isCoalition ? state.coalitionState?.cabinetAllocations
          : governmentParties[0] ? fillCabinet({}, governmentParties[0]) : undefined,
        governmentMandate: initialMandate,
        districtResults: undefined,
        previousElection: buildPreviousElection(state) ?? state.previousElection,
        sittingParliament,
        coalitionTension: undefined, confidenceSupport: undefined,
        currentPoll: 0,
        campaignTerm: (state.campaignTerm ?? 1) + 1,
        completedCampaignWeeks,
        pollResults: [],
        pollingHistory: [],
        pastPollingTerms: [...(state.pastPollingTerms ?? []), ...(state.pollingHistory.length
          ? [{ polls: state.pollingHistory, blocs: state.blocStatsHistory, term: state.campaignTerm ?? 1,
            startWeek: campaignWeekAt(state.completedCampaignWeeks, 1) }] : [])].slice(-5),
        initialPollResults: initialPolls,
        previousPollResults: initialPolls,
        politicalNews: allGovNews,
        playerEventNews: [],
        pendingNews: [],
        activeTrend: state.activeTrend,
        trendHistory: state.trendHistory,
        nextTrendPoll: state.nextTrendPoll !== null ? Math.max(1, state.nextTrendPoll - state.currentPoll) : null,
        coalitionState: undefined,
        presidentialProjection: undefined,
        blocStatsHistory: [],
        postElectionStats: undefined,
        blocStats: state.blocStats, // Keep the final bloc stats as the new baseline
        previousBlocStats: state.blocStats,
        initialBlocStats: state.blocStats,
        // The below properties are cleared on a new campaign
        eventVariables: state.eventVariables, // Keep custom event variable logic
        targetedBlocId: state.targetedBlocId,

        targetingStartWeek: state.targetingStartWeek != null ? state.targetingStartWeek - state.currentPoll : null,
        targetingWeeksActive: state.targetingWeeksActive ?? 0,
        // A new term starts a new news cycle: old stories belong to the last one.
        activeStories: [],
        nextStoryPoll: STORY_FIRST_WEEK,
        lastEventWeek: 0,
        lastDecisionWeek: 0,
        recentPartySplit: undefined,
        regionalFocus: null,
        agendaCampaign: null,
        agendaCooldown: 0,
        contrastCampaign: null,
        contrastCooldown: 0,
        governingPriority: 'balanced',
        fundamentalsModifiers: undefined,
        noConfidenceCooldown: 0,
        playerPartyPolitics: state.playerPartyPolitics && {
          ...state.playerPartyPolitics, merger: undefined, dispute: undefined,
        },
        pendingEventContext: null,
        trendMomentum: {},
        initialMoodValues: { ...state.countryData.vals },
        governmentApproval: turmoil.approval,
        previousApproval: seededApproval,
        governmentShockThisWeek: turmoil.governmentShockThisWeek,
        snapElection: undefined,
        governmentCollapse: undefined,
        governmentVoteShare: undefined,
        lowConfidencePolls: 0,
        weeksInGovernment: 0,
        consecutiveLeadWeeks: sameLead ? priorLeadTenure : 0,
        cabinetTenureWeeks,
        returningGovernmentBounce: sameLead && !crisisElection ? Math.round(2 * continuity) : 0,
      };
    }

    case 'LOAD_STATE': {
      const loaded = action.payload.savedState;
      const crisis = loaded.pendingPlayerEvent;
      const restored = restoreCoalitionState({
        ...loaded,
        pendingPlayerEvent: crisis?.choices.some(choice => choice.internalAction?.type === 'CALL_SNAP_ELECTION')
          && !canScheduleEarlyElection(loaded)
          ? { ...crisis, choices: crisis.choices.filter(choice => choice.internalAction?.type !== 'CALL_SNAP_ELECTION') } : crisis,
        // Saves made before event variables were persisted still get working news.
        eventVariables: loaded.eventVariables ?? state.eventVariables,
        activeStories: loaded.activeStories ?? [],
        nextStoryPoll: loaded.nextStoryPoll ?? STORY_FIRST_WEEK,
        trendMomentum: loaded.trendMomentum ?? {},
        initialMoodValues: loaded.initialMoodValues ?? { ...loaded.countryData.vals },
        recentStoryIds: loaded.recentStoryIds ?? [],
        lastEventWeek: loaded.lastEventWeek ?? loaded.currentPoll ?? 0,
        lastDecisionWeek: loaded.lastDecisionWeek ?? 0,
        pendingEventContext: loaded.pendingEventContext ?? null,
        weeksInGovernment: loaded.weeksInGovernment ?? 0,
        consecutiveLeadWeeks: loaded.consecutiveLeadWeeks ?? loaded.weeksInGovernment ?? 0,
        cabinetTenureWeeks: loaded.cabinetTenureWeeks,
        returningGovernmentBounce: loaded.returningGovernmentBounce ?? 0,
      });
      const recovered = recoverCaretaker(restored);
      if (recovered === restored) return restored;
      const announcement = governmentCollapseAnnouncement(recovered) ?? (recovered.snapElection && !restored.snapElection
        ? snapElectionAnnouncement(recovered.snapElection, getHeadOfGovernmentTitle(recovered.countryData), recovered.completedCampaignWeeks) : undefined);
      return announcement ? { ...recovered, politicalNews: [announcement, ...recovered.politicalNews].slice(0, MAX_FEED_ITEMS) } : recovered;
    }

    case 'SET_EVENT_VARIABLES':
      return {
        ...state,
        eventVariables: action.payload.eventVariables
      };

    case 'SET_TARGETED_BLOC':
      // If explicitly untargeting (null), clear state
      if (action.payload.blocId === null) {
        return {
          ...state,
          targetedBlocId: null,
          targetingStartWeek: null,
          targetingWeeksActive: 0
        };
      }

      // Start (or switch to) targeting — reset the weeks counter
      return {
        ...state,
        targetedBlocId: action.payload.blocId,
        targetingStartWeek: state.currentPoll,
        targetingWeeksActive: 0
      };

    case 'CHOOSE_LOCAL_ACTION':
      return chooseLocalAction(state, action.raceKey, action.command);

    case 'NEGOTIATE_MERGER':
      return negotiatePlayerMerger(state, action.command);

    case 'SET_REGIONAL_FOCUS': {
      if (state.phase !== 'campaign' || state.currentPoll <= 0) return state;
      const nextRegion = action.payload.region?.trim() || null;
      if (nextRegion === (state.regionalFocus?.region ?? null)) return state;
      if (nextRegion) {
        const valid = eligibleCampaignRegions(state);
        if (!valid.includes(nextRegion)) return state;
      }
      const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
      const committedRegion = state.regionalFocus?.committedRegion;
      const committedWeeks = state.regionalFocus?.committedWeeks ?? 0;
      // Preserve fatigue if switching back to the region committed at the previous poll (blocks same-week A->B->A reset).
      const restoredWeeks = nextRegion && nextRegion === committedRegion ? committedWeeks : 0;
      // Replace any un-published regional focus news from this same poll week so switching doesn't spam headlines.
      const newsPrefix = `regional-focus:${state.currentPoll}:`;
      const filteredPending = (state.pendingNews ?? []).filter(item => !item.id.startsWith(newsPrefix));
      const nextRegionLabel = nextRegion ? campaignRegionLabel(state.country, state.campaignType, nextRegion) : null;
      const trailItem = nextRegion && nextRegionLabel && player && nextRegion !== committedRegion
        ? newsItem(`${player.name} focuses ${player.party} campaign in ${nextRegionLabel}`, {
            id: `${newsPrefix}${nextRegion}`,
            category: 'event',
            priority: 'medium',
            dateline: nextRegionLabel,
            detail: `Ground organisation stepped up across ${nextRegionLabel}.`,
          })
        : undefined;
      return {
        ...state,
        regionalFocus: nextRegion
          ? {
              region: nextRegion,
              weeksActive: restoredWeeks,
              ...(committedRegion ? { committedRegion, committedWeeks } : {}),
            }
          : committedRegion
            ? null
            : null,
        lastDecisionFeedback: buildRegionalFocusFeedback(state.currentPoll, nextRegionLabel),
        pendingNews: trailItem ? [...filteredPending, trailItem] : filteredPending,
      };
    }

    case 'LAUNCH_AGENDA': {
      if (!canLaunchAgenda(state)) return state;
      const axis = action.payload.axis;
      if (!VALUES.includes(axis)) return state;
      const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
      const label = STRATEGY_AXIS_LABELS[axis];
      const effectiveWeeks = Math.min(AGENDA_DURATION_WEEKS, effectiveRemainingPolls(state));
      const item = player
        ? newsItem(`${player.party} pushes ${label.toLowerCase()} to the top of the campaign agenda`, {
            id: `agenda:${state.currentPoll}:${axis}`,
            category: 'policy',
            priority: 'high',
            detail: `${player.name} aims to make ${label.toLowerCase()} the defining issue over the next ${effectiveWeeks} ${effectiveWeeks === 1 ? 'week' : 'weeks'}.`,
          })
        : undefined;
      return {
        ...state,
        agendaCampaign: createAgendaCampaign(axis),
        agendaCooldown: AGENDA_COOLDOWN_WEEKS,
        lastDecisionFeedback: buildAgendaFeedback(state.currentPoll, axis, effectiveWeeks),
        ...(item ? { pendingNews: [...(state.pendingNews ?? []), item] } : {}),
      };
    }

    case 'LAUNCH_CONTRAST': {
      if (!canLaunchContrast(state)) return state;
      const { targetId, axis } = action.payload;
      if (!VALUES.includes(axis)) return state;
      const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
      const target = state.candidates.find(c => c.id === targetId && !c.is_player && !c.withdrawn);
      if (!player || !target) return state;
      const risk = assessContrastRisk(player, target, axis);
      const effectiveWeeks = Math.min(CONTRAST_DURATION_WEEKS, effectiveRemainingPolls(state));
      const label = STRATEGY_AXIS_LABELS[axis];
      const item = newsItem(`${player.party} launches ${label.toLowerCase()} contrast campaign against ${target.party}`, {
        id: `contrast:${state.currentPoll}:${target.id}:${axis}`,
        category: 'event',
        priority: 'high',
        detail: `${player.name} takes direct aim at ${target.name} over ${label.toLowerCase()}.`,
      });
      return {
        ...state,
        contrastCampaign: createContrastCampaign(target, axis),
        contrastCooldown: CONTRAST_COOLDOWN_WEEKS,
        lastDecisionFeedback: buildContrastFeedback(state.currentPoll, target.party, axis, risk.highRisk, effectiveWeeks),
        pendingNews: [...(state.pendingNews ?? []), item],
      };
    }

    case 'SET_GOVERNING_PRIORITY': {
      if (state.phase !== 'campaign' || state.currentPoll <= 0 || state.campaignType === 'presidential' || state.governmentCollapse) return state;
      const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
      if (!player || getGovernmentParties(state)[0] !== player.party) return state;
      const priority = action.payload.priority;
      if (!isGoverningPriority(priority) || priority === (state.governingPriority ?? 'balanced')) return state;
      return {
        ...state,
        governingPriority: priority,
        lastDecisionFeedback: buildGoverningPriorityFeedback(state.currentPoll, priority),
      };
    }

    case 'TABLE_NO_CONFIDENCE': {
      const outcome = resolveNoConfidenceMotion(state);
      if (!outcome) return state;
      const paper = getPaperAssignment(state.eventVariables, state.country, outcome.news.id);
      const stamped = { ...outcome.news, paperName: paper.name, paperKey: paper.style.key };
      return {
        ...outcome.state,
        politicalNews: [stamped, ...outcome.state.politicalNews].slice(0, MAX_FEED_ITEMS),
        pendingNews: [...(outcome.state.pendingNews ?? []), stamped],
      };
    }

    case 'WALK_OUT_OF_COALITION': {
      if (state.phase !== 'campaign' || state.campaignType === 'presidential'
        || state.governmentCollapse || state.pendingPlayerEvent) return state;
      const player = state.playerCandidate ?? state.candidates.find(candidate => candidate.is_player);
      if (!player) return state;
      const government = getGovernmentParties(state);
      if (!government.slice(1).includes(player.party)) return state;
      const departure = leaveCoalition(state, player.party);
      if (!departure) return state;
      const paper = getPaperAssignment(state.eventVariables, state.country, departure.item.id);
      const item = { ...departure.item, paperName: paper.name, paperKey: paper.style.key };
      return {
        ...departure.state,
        politicalNews: [item, ...departure.state.politicalNews].slice(0, MAX_FEED_ITEMS),
        pendingNews: [...(departure.state.pendingNews ?? []), item],
      };
    }

    case 'QUEUE_POLICY': {
      if (!canQueueCampaignPolicy(state)) return state;
      const policy = getCampaignPolicy(action.payload.policyId);
      if (!policy || !campaignPolicyOptions(state, policy.axis).some(option => option.id === policy.id)) return state;
      return {
        ...state,
        pendingPolicyId: policy.id,
        policyCooldown: POLICY_COOLDOWN_POLLS,
        lastDecisionFeedback: buildPolicyFeedback(state, policy),
      };
    }

    case 'DISMISS_DECISION_FEEDBACK':
      return state.lastDecisionFeedback ? { ...state, lastDecisionFeedback: undefined } : state;

    default:
      return state;
  }
}

function gameReducer(state: GameState, action: GameAction): GameState {
  const reduced = reduceGame(state, action);
  const next = action.type === 'HANDLE_EVENT' && reduced !== state && !reduced.pendingPlayerEvent
    ? {
        ...reduced,
        lastDecisionWeek: state.currentPoll,
        lastDecisionFeedback: buildDecisionFeedback(
          state,
          reduced,
          displayChoiceText(action.payload.choice, getPlayerRole(state)),
          action.payload.choice,
        ),
      }
    : reduced;
  if (next === state || action.type === 'SET_EVENT_VARIABLES') return next;
  const previous = action.type === 'LOAD_STATE' ? next : state;
  const recorded = recordGovernmentTenure(previous, recordGovernmentHistory(previous, next));
  return recordLegacy(previous, recorded, action.type === 'LOAD_STATE');
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GameState>(initialState);
  const stateRef = useRef(state);
  const played = useRef(false);
  const { status: autosaveStatus, attach, detach, checkpoint, flush, getCampaignId } = useCampaignAutosave();

  // Run the reducer once per action, outside React's reducer path. The poll
  // pipeline calls impure engine functions (polling, trends, party lifecycle),
  // and React StrictMode double-invokes reducer functions in development.
  const apply = useCallback((action: GameAction, followUp?: GameAction) => {
    const previous = stateRef.current;
    const reduced = gameReducer(previous, action);
    const electionCalled = !previous.snapElection && !!reduced.snapElection;
    const governmentFell = !previous.governmentCollapse && !!reduced.governmentCollapse;
    const followed = followUp && reduced !== previous && !electionCalled && !governmentFell ? gameReducer(reduced, followUp) : reduced;
    // Preserve a decision receipt generated by HANDLE_EVENT when immediately followed by NEXT_POLL.
    const next = action.type === 'HANDLE_EVENT'
      && followUp?.type === 'NEXT_POLL'
      && reduced.lastDecisionFeedback
      && followed !== reduced
      && followed.phase === 'campaign'
      ? { ...followed, lastDecisionFeedback: { ...reduced.lastDecisionFeedback, week: followed.currentPoll } }
      : followed;
    stateRef.current = next;
    setState(next);
    if (next !== previous && isCampaignPhase(next.phase)
      && action.type !== 'SET_EVENT_VARIABLES' && action.type !== 'LOAD_STATE') {
      checkpoint(next);
      const dimensions = { country: next.country, campaignId: getCampaignId(), term: next.campaignTerm ?? 1, week: next.currentPoll, totalPolls: next.totalPolls };
      if (next.phase === 'campaign' && next.currentPoll === 0 && previous.phase === 'results') {
        played.current = false;
      }
      if (next.currentPoll > previous.currentPoll && previous.currentPoll > 0) {
        if (!played.current) {
          played.current = true;
          track('campaign_played', dimensions);
        }
        if (next.phase === 'results' && previous.phase !== 'results') track('election_result', { ...dimensions, electionType: next.snapElection ? 'snap' : 'scheduled' });
      }
      if (action.type === 'CONTINUE_CAMPAIGN') track('term_start', dimensions);
    }
    return next;
  }, [checkpoint, getCampaignId]);

  // Load event variables, the generic event deck and the story deck on mount.
  // Event/story decks are module-level caches (never part of GameState or saves).
  useEffect(() => {
    loadEventVariables().then(vars => {
      apply({ type: 'SET_EVENT_VARIABLES', payload: { eventVariables: vars } });
    }).catch(err => {
      console.error('Failed to load event variables:', err);
    });
    loadEventDeck().catch(err => console.error('Failed to load the event deck:', err));
    loadStoryDeck().catch(err => console.error('Failed to load the story deck:', err));
    loadPartyNameDeck().catch(err => console.error('Failed to load the party-name deck:', err));
  }, [apply]);

  const actions = {
    ...(import.meta.env.DEV ? { debug: (command: CampaignDebugCommand) => {
      const previous = stateRef.current;
      return apply({ type: 'DEBUG_CAMPAIGN', command }) !== previous;
    } } : {}),
    setCountry: useCallback((country: string, countryData: Country, totalPolls: number) => {
      if (stateRef.current.country !== country) resetEngineState();
      apply({ type: 'SET_COUNTRY', payload: { country, countryData, totalPolls } });
    }, [apply]),

    setElectoralMode: useCallback((mode: ElectionMode) => {
      apply({ type: 'SET_ELECTORAL_MODE', payload: { mode } });
    }, [apply]),

    setCampaignType: useCallback((campaignType: CampaignType) => {
      apply({ type: 'SET_CAMPAIGN_TYPE', payload: { campaignType } });
    }, [apply]),

    setPartyList: useCallback((partyList: string, parties: PartyPreset[]) => {
      apply({ type: 'SET_PARTY_LIST', payload: { partyList, parties } });
    }, [apply]),

    startCampaign: useCallback((candidateId?: number, analytics?: AnalyticsProperties) => {
      const before = stateRef.current;
      const next = apply({ type: 'START_CAMPAIGN', candidateId });
      if (next !== before && candidateId !== undefined) track('campaign_start', {
        ...analytics, country: next.country, campaignId: getCampaignId(), term: next.campaignTerm ?? 1, totalPolls: next.totalPolls, week: 1,
      });
      return next !== before;
    }, [apply, getCampaignId]),

    callElection: useCallback(() => { apply({ type: 'CALL_SNAP_ELECTION' }); }, [apply]),

    nextPoll: useCallback(() => {
      apply({ type: 'NEXT_POLL' });
    }, [apply]),

    withdrawPresidential: useCallback(() => {
      apply({ type: 'WITHDRAW_PRESIDENTIAL' });
    }, [apply]),

    handleEvent: useCallback((event: Event, choice: EventChoice) => {
      const followUp = stateRef.current.currentPoll === 0 ? 'START_CAMPAIGN' : 'NEXT_POLL';
      apply({ type: 'HANDLE_EVENT', payload: { event, choice } }, { type: followUp });
    }, [apply]),

    resetGame: useCallback(() => {
      played.current = false;
      detach();
      resetEngineState();
      apply({ type: 'RESET_GAME' });
    }, [apply, detach]),

    setGamePhase: useCallback((phase: GameState['phase']) => {
      apply({ type: 'SET_GAME_PHASE', payload: { phase } });
    }, [apply]),

    startCoalitionFormation: useCallback(() => {
      apply({ type: 'START_COALITION_FORMATION' });
    }, [apply]),

    negotiate: useCallback((command: CoalitionCommand) => {
      apply({ type: 'NEGOTIATE', payload: { command, now: Date.now() } });
    }, [apply]),

    setTargetedBloc: useCallback((blocId: string | null) => {
      apply({ type: 'SET_TARGETED_BLOC', payload: { blocId } });
    }, [apply]),

    setRegionalFocus: useCallback((region: string | null) => {
      const before = stateRef.current;
      return apply({ type: 'SET_REGIONAL_FOCUS', payload: { region } }) !== before;
    }, [apply]),

    launchAgenda: useCallback((axis: typeof VALUES[number]) => {
      const before = stateRef.current;
      return apply({ type: 'LAUNCH_AGENDA', payload: { axis } }) !== before;
    }, [apply]),

    launchContrast: useCallback((targetId: number, axis: typeof VALUES[number]) => {
      const before = stateRef.current;
      return apply({ type: 'LAUNCH_CONTRAST', payload: { targetId, axis } }) !== before;
    }, [apply]),

    setGoverningPriority: useCallback((priority: GoverningPriority) => {
      const before = stateRef.current;
      return apply({ type: 'SET_GOVERNING_PRIORITY', payload: { priority } }) !== before;
    }, [apply]),

    tableNoConfidence: useCallback(() => {
      const before = stateRef.current;
      return apply({ type: 'TABLE_NO_CONFIDENCE' }) !== before;
    }, [apply]),

    walkOutOfCoalition: useCallback(() => {
      const before = stateRef.current;
      return apply({ type: 'WALK_OUT_OF_COALITION' }) !== before;
    }, [apply]),

    queuePolicy: useCallback((policyId: string) => {
      const before = stateRef.current;
      return apply({ type: 'QUEUE_POLICY', payload: { policyId } }) !== before;
    }, [apply]),

    dismissDecisionFeedback: useCallback(() => {
      apply({ type: 'DISMISS_DECISION_FEEDBACK' });
    }, [apply]),

    negotiateMerger: useCallback((command: MergerCommand) => {
      const before = stateRef.current;
      return apply({ type: 'NEGOTIATE_MERGER', command }) !== before;
    }, [apply]),

    chooseLocalAction: useCallback((raceKey: string, command: LocalCommand) => {
      apply({ type: 'CHOOSE_LOCAL_ACTION', raceKey, command });
    }, [apply]),

    continueCampaign: useCallback(() => {
      apply({ type: 'CONTINUE_CAMPAIGN' });
    }, [apply]),

    resumeCampaign: useCallback(() => {
      apply({ type: 'RESUME_CAMPAIGN' });
    }, [apply]),

    loadState: useCallback((save: LoadedSave) => {
      if (isCampaignPhase(stateRef.current.phase)) return false;
      played.current = false;
      detach();
      restoreSaveMemory(save);
      const loaded = apply({ type: 'LOAD_STATE', payload: { savedState: save.gameState } });
      if (isCampaignPhase(loaded.phase)) checkpoint(loaded);
      track('save_import', { country: loaded.country, week: loaded.currentPoll, totalPolls: loaded.totalPolls });
      return true;
    }, [apply, checkpoint, detach]),

    resumeSavedCampaign: useCallback(async (id: string) => {
      await flush();
      const record = await readCampaign(id);
      if (record) await loadCountryMap(record.save.gameState.country);
      const save = record && decodeSave(record.save);
      if (!record || !save || !save.engineState || !isCampaignPhase(save.gameState.phase)
        || isCampaignPhase(stateRef.current.phase)) return false;
      played.current = false;
      attach(id, record.summary.revision);
      restoreSaveMemory(save);
      const restored = apply({ type: 'LOAD_STATE', payload: { savedState: save.gameState } });
      if (record.save.version !== SAVE_VERSION || restored.governmentCollapse !== save.gameState.governmentCollapse
        || restored.snapElection !== save.gameState.snapElection) checkpoint(restored);
      track('campaign_resume', { campaignId: id, country: restored.country, week: restored.currentPoll, totalPolls: restored.totalPolls });
      return true;
    }, [apply, attach, checkpoint, flush]),
  };

  return (
    <GameContext.Provider value={{ state, actions, autosaveStatus }}>
      {children}
    </GameContext.Provider>
  );
}

export function useGame() {
  const context = useContext(GameContext);
  if (context === undefined) {
    throw new Error('useGame must be used within a GameProvider');
  }
  return context;
}
