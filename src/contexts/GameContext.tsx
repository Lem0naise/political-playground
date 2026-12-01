import React, { createContext, useContext, useCallback, useState, useEffect, useRef } from 'react';
import { GameState, Candidate, PollResult, Event, EventChoice, CoalitionState, PollingSnapshot, VoterTransferEntry, NewsItem, VALUES, MAJORITY_THRESHOLD, STORY_FIRST_WEEK, APPROVAL_START, APPROVAL_MAX, APPROVAL_MIN, LEADER_RESET_UTILITY, ROLE_PRESSURE_UTILITY, ROLE_CREDIT_UTILITY, STANDING_CLAMP } from '@/types/game';
import {
  generateVotingData,
  conductPoll,
  applyEventEffect,
  cloneCandidate,
  createCandidate,
  resetEngineState,
  snapshotInitialChoices,
  scheduleNextTrendPoll,
  checkPostElectionLeadershipChanges
} from '@/lib/gameEngine';
import { calculatePartyCompatibility, autoAllocateUnfilledCabinetPositions } from '@/lib/coalitionEngine';
import { loadEventVariables, EventVariables } from '@/lib/eventTemplates';
import { getIdeologyDescriptors, calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { ensureUniquePartyNames } from '@/lib/partyMerger';
import { governmentPressureNews, newsItem, snapElectionAnnouncement } from '@/lib/newsroom';
import { loadEventDeck } from '@/lib/eventDeck';
import { loadStoryDeck, resolveStory } from '@/lib/storyEngine';
import { loadPartyNameDeck } from '@/lib/partyNames';
import {
  getGovernmentParties,
  getGovernmentVoteAdjustments,
  resignationShock,
  applyGovernmentShock,
  getPlayerRole,
  displayChoiceText,
  approvalFromChoice,
  approvalFromResolution,
  applyApprovalDelta,
  stanceFromBoost,
} from '@/lib/roleEngine';

import { calculateNextPollState } from '@/lib/reducerLogic';
import { callSnapElection, getElectionWeek, scheduleSnapElection } from '@/lib/snapElection';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import type { Country, PartyPreset, PlayerCoalitionOffer } from '@/types/game';
import { isCampaignPhase, readCampaign } from '@/lib/campaignSaves';
import { decodeSave, restoreSaveMemory, type LoadedSave } from '@/lib/saveManager';
import { useCampaignAutosave, type AutosaveStatus } from '@/hooks/useCampaignAutosave';

interface GameContextType {
  state: GameState;
  autosaveStatus: AutosaveStatus;
  actions: {
    setCountry: (country: string, countryData: Country, totalPolls: number) => void;
    setPartyList: (partyList: string, parties: PartyPreset[]) => void;
    startCampaign: (candidateId?: number) => boolean;
    nextPoll: () => void;
    continueCampaign: () => void;
    loadState: (save: LoadedSave) => boolean;
    resumeSavedCampaign: (id: string) => Promise<boolean>;
    handleEvent: (event: Event, choice: EventChoice) => void;
    resetGame: () => void;
    setGamePhase: (phase: GameState['phase']) => void;
    startCoalitionFormation: () => void;
    setPlayerCoalitionOffer: (offer: PlayerCoalitionOffer) => void;
    addCoalitionPartner: (partner: Candidate, positions?: string[]) => void;
    removePotentialPartner: (partner: Candidate) => void;
    allocateCabinetPosition: (position: string, party: string) => void;
    completeCoalitionFormation: () => void;
    setTargetedBloc: (blocId: string | null) => void;
    setTargetedAxis: (axis: string | null) => void;
    nextCoalitionAttempt: () => void;
    logCoalitionEvent: (message: string) => void;
    resumeCampaign: () => void;
  };
}

type GameAction =
  | { type: 'SET_COUNTRY'; payload: { country: string; countryData: Country; totalPolls: number } }
  | { type: 'SET_PARTY_LIST'; payload: { partyList: string; parties: PartyPreset[] } }
  | { type: 'START_CAMPAIGN'; candidateId?: number }
  | { type: 'NEXT_POLL' }
  | { type: 'HANDLE_EVENT'; payload: { event: Event; choice: EventChoice } }
  | { type: 'RESET_GAME' }
  | { type: 'SET_GAME_PHASE'; payload: { phase: GameState['phase'] } }
  | { type: 'START_COALITION_FORMATION' }
  | { type: 'SET_PLAYER_COALITION_OFFER'; payload: PlayerCoalitionOffer }
  | { type: 'ADD_COALITION_PARTNER'; payload: { partner: Candidate; positions?: string[] } }
  | { type: 'REMOVE_POTENTIAL_PARTNER'; payload: { partner: Candidate } }
  | { type: 'ALLOCATE_CABINET_POSITION'; payload: { position: string; party: string } }
  | { type: 'COMPLETE_COALITION_FORMATION' }
  | { type: 'SET_EVENT_VARIABLES'; payload: { eventVariables: EventVariables } }
  | { type: 'SET_TARGETED_BLOC'; payload: { blocId: string | null } }
  | { type: 'SET_TARGETED_AXIS'; payload: { axis: string | null } }
  | { type: 'NEXT_COALITION_ATTEMPT' }
  | { type: 'CONTINUE_CAMPAIGN' }
  | { type: 'RESUME_CAMPAIGN' }
  | { type: 'LOAD_STATE'; payload: { savedState: GameState } }
  | { type: 'LOG_COALITION_EVENT'; payload: { message: string } };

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
  targetedAxis: null,
  targetingCooldown: 0,
  targetingStartWeek: null,
  targetingWeeksActive: 0,
  initialBlocStats: undefined,
  blocStatsHistory: [],
  postElectionStats: undefined,
  activeStories: [],
  nextStoryPoll: null,
  recentStoryIds: [],
  lastEventWeek: 0,
  pendingEventContext: null,
  weeksInGovernment: 0
};

function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'SET_COUNTRY':
      if (state.country === action.payload.country) {
        return { ...state, totalPolls: action.payload.totalPolls };
      }
      return {
        ...initialState,
        eventVariables: state.eventVariables,
        country: action.payload.country,
        countryData: action.payload.countryData,
        totalPolls: action.payload.totalPolls,
        phase: 'party-selection',
      };

    case 'SET_PARTY_LIST': {
      if (!state.country || action.payload.parties.length === 0) return state;
      const parties = ensureUniquePartyNames(action.payload.parties);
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
          party.nascent_penalty
        )
      );

      const votingData = state.votingData && state.votingData.length > 0
        ? state.votingData
        : generateVotingData(state.countryData);

      const { results } = conductPoll(votingData, candidates, 0, state.countryData, true);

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
      const candidates = state.candidates.map(candidate => ({
        ...cloneCandidate(candidate),
        is_player: candidate.id === playerId,
      }));

      const { results, blocStats } = conductPoll(
        votingData, candidates, 1, state.countryData, false, getGovernmentVoteAdjustments(state)
      );

      // Store initial poll results
      const initialResults: Record<string, number> = {};
      results.forEach(result => {
        initialResults[result.candidate.party] = result.percentage;
      });

      const initialPollingSnapshot: PollingSnapshot = {
        week: 1,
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
        votingData,
        candidates,
        playerCandidate: candidates.find(candidate => candidate.is_player) ?? state.playerCandidate,
        pollResults: results.map(r => ({ ...r, change: 0 })),
        initialPollResults: initialResults,
        previousPollResults: initialResults,
        currentPoll: 1,
        governmentShockThisWeek: 0,
        // Keep any government-formation headlines queued by CONTINUE_CAMPAIGN.
        politicalNews: [seasonNews, ...state.politicalNews].slice(0, 8),
        pollingHistory: [initialPollingSnapshot],
        activeTrend: state.activeTrend !== undefined ? state.activeTrend : [],
        trendHistory: state.trendHistory || [],
        nextTrendPoll: state.nextTrendPoll !== null && state.nextTrendPoll !== undefined
          ? state.nextTrendPoll
          : scheduleNextTrendPoll(1),
        blocStats,
        previousBlocStats: blocStats,
        initialBlocStats: blocStats,
        blocStatsHistory: blocStats ? [blocStats] : [],
        // A fresh campaign opens with a story already running (first spawn eligible
        // from STORY_FIRST_WEEK) so the feed is never empty of narrative.
        activeStories: [],
        nextStoryPoll: STORY_FIRST_WEEK,
        recentStoryIds: state.recentStoryIds ?? [],
        lastEventWeek: 0,
        pendingEventContext: null,
        // A new campaign opens with no established mood and a fresh baseline
        // for the "public mood has moved" readout.
        trendMomentum: {},
        initialMoodValues: { ...state.countryData.vals }
      };
      // Snapshot voter choices at poll 1 for transfer analysis (side-effect: safe in reducer)
      snapshotInitialChoices();
      return nextState;

    case 'NEXT_POLL':
      if (state.phase !== 'campaign' || state.currentPoll >= getElectionWeek(state)) return state;

      const stateWithCooldown = state.targetingCooldown
        ? { ...state, targetingCooldown: Math.max(0, state.targetingCooldown - 1) }
        : state;

      return calculateNextPollState(stateWithCooldown);

    case 'HANDLE_EVENT':
      if (!state.playerCandidate) return state;
      const change = action.payload.choice.internalAction;
      if (change?.type === 'CHANGE_LEADER' && state.pendingPlayerEvent !== action.payload.event) return state;

      // Create a deep-enough copy of the player candidate to modify
      const updatedPlayerCandidate = cloneCandidate(state.playerCandidate);

      const actorRole = getPlayerRole(state);
      const govParties = getGovernmentParties(state);
      if (change?.type === 'CALL_SNAP_ELECTION') {
        if (govParties[0] !== state.playerCandidate.party || state.pendingEventContext?.source !== 'crisis'
          || state.pendingPlayerEvent !== action.payload.event
          || !state.pendingPlayerEvent.choices.includes(action.payload.choice)) return state;
        const snapElection = callSnapElection(state, {
          party: state.playerCandidate.party,
          leader: state.playerCandidate.name,
        });
        if (!snapElection) return state;

        const announcement = snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData));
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
        state.countryData,
        bestBoost
      );

      const eventNewsToPass = [...eventNews];
      const resigned = change?.type === 'CHANGE_LEADER'
        && Boolean(change.newName) && change.newName !== state.playerCandidate.name;
      if (resigned && change.newName) {
        updatedPlayerCandidate.name = change.newName;
        updatedPlayerCandidate.leaderCooldown = 15; // Long cooldown after change

        // Reset the utility penalty slightly to give them a fighting chance (matches AI behavior)
        updatedPlayerCandidate.base_utility_modifier = Math.max(0, (updatedPlayerCandidate.base_utility_modifier || 0) + LEADER_RESET_UTILITY);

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
          newsOptions.push(
            `Following election losses, ${oldName} resigns as leader of ${updatedPlayerCandidate.party}`,
            `ELECTION: ${updatedPlayerCandidate.party} shakeup:  ${oldName} replaced by ${newName}`,
            `LOSS: ${newName} ousts ${oldName} as leader of ${updatedPlayerCandidate.party}`,
            `${updatedPlayerCandidate.party} leadership race ends - ${newName} takes over after ${oldName} resigns due to election loss`
          );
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
      } else if (action.payload.choice.internalAction?.type === 'STAY_LEADER') {
        updatedPlayerCandidate.leaderCooldown = 10; // Moderate reprieve after surviving a challenge
      } else if (action.payload.choice.internalAction?.type === 'START_COALITION') {
        // Kick off a coalition formation minigame mid-campaign based on current (week 2) polling
        const sortedResults = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
        const leadingParty = sortedResults[0].candidate;

        let initialCabinetAllocations: Record<string, string[]> = {};

        return {
          ...state,
          playerCandidate: updatedPlayerCandidate,
          candidates: state.candidates.map(candidate =>
            candidate.id === updatedPlayerCandidate.id ? updatedPlayerCandidate : candidate
          ),
          pendingPlayerEvent: null,
          pendingEventContext: null,
          votingData: state.votingData,
          phase: 'coalition',
          coalitionState: {
            coalitionPartners: [leadingParty],
            currentCoalitionPercentage: sortedResults[0].percentage,
            availablePartners: sortedResults.slice(1).map(r => r.candidate),
            cabinetAllocations: initialCabinetAllocations,
            isPlayerLead: leadingParty.is_player,
            negotiationPhase: 'partner-selection',
            attemptingPartyIndex: 0,
            coalitionLog: ['Election concluded. Mandate given to largest party...']
          }
        };
      } else if (action.payload.choice.internalAction?.type === 'AUTO_FORM_GOVERNMENT') {
        // Automatically make the largest party the incumbent gov without a coalition
        const sortedResults = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
        const leadingParty = sortedResults[0].candidate;
        return {
          ...state,
          playerCandidate: updatedPlayerCandidate,
          candidates: state.candidates.map(candidate =>
            candidate.id === updatedPlayerCandidate.id ? updatedPlayerCandidate : candidate
          ),
          pendingPlayerEvent: null,
          pendingEventContext: null,
          votingData: state.votingData,
          incumbentGovernment: [leadingParty.party],
          governmentApproval: APPROVAL_START,
          previousApproval: APPROVAL_START,
          governmentShockThisWeek: 0,
          weeksInGovernment: 0
        };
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
      if (eventContext?.source === 'story' && eventContext.storyId) {
        const stance = stanceFromBoost(boost);
        const resolutionDelta = approvalFromResolution(actorRole, stance);
        approvalTotalDelta += resolutionDelta;
        storiesAfterEvent = resolveStory(storiesAfterEvent, eventContext.storyId, {
          choiceText,
          boost,
          week: state.currentPoll,
          approvalDelta: resolutionDelta,
          stance,
        });
        // The aftermath beats already report the decision, so no extra
        // role-narrated line is queued here.
      }
      const shock = resigned ? resignationShock(govParties, updatedPlayerCandidate.party) : 0;
      const approvalAfterChoice = state.governmentApproval !== undefined || shock > 0
        ? applyApprovalDelta(state.governmentApproval, approvalTotalDelta)
        : undefined;
      const governmentShockThisWeek = state.governmentShockThisWeek ?? 0;
      const turmoil = approvalAfterChoice === undefined
        ? { approval: undefined, governmentShockThisWeek }
        : applyGovernmentShock(approvalAfterChoice, shock, governmentShockThisWeek);
      const snapElection = state.snapElection ?? (
        resigned && govParties[0] === updatedPlayerCandidate.party && turmoil.approval !== undefined
          ? scheduleSnapElection(state, {
              party: updatedPlayerCandidate.party,
              leader: state.playerCandidate.name,
            }, turmoil.approval)
          : undefined
      );
      const snapNews = snapElection && !state.snapElection
        ? [snapElectionAnnouncement(snapElection, getHeadOfGovernmentTitle(state.countryData))]
        : [];
      const pressure = govParties[0] && turmoil.approval !== undefined
        ? governmentPressureNews(state.governmentApproval ?? APPROVAL_START, turmoil.approval, govParties[0], state.currentPoll)
        : undefined;
      const governmentNews = pressure ? [...snapNews, pressure] : snapNews;
      const resignationNews = resigned ? [newsItem(eventNewsToPass[eventNewsToPass.length - 1], {
        priority: 'critical',
        category: 'leadership',
        id: `leadership:${state.currentPoll}`,
      })] : [];

      return {
        ...state,
        playerCandidate: updatedPlayerCandidate,
        candidates: candidatesAfterEvent,
        playerEventNews: eventNewsToPass,
        politicalNews: [...governmentNews, ...state.politicalNews, ...resignationNews],
        pendingNews: [...(state.pendingNews ?? []), ...governmentNews],
        pendingPlayerEvent: null,
        pendingEventContext: null,
        activeStories: storiesAfterEvent,
        governmentApproval: turmoil.approval,
        governmentShockThisWeek: turmoil.governmentShockThisWeek,
        snapElection,
        targetedAxis: null,
        targetingCooldown: 3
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
      const sortedResults = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
      const winningParty = sortedResults[0].candidate;
      const winningPercentage = sortedResults[0].percentage;

      // Check if coalition is needed
      if (winningPercentage > MAJORITY_THRESHOLD) {
        return {
          ...state,
          phase: 'results' // Skip coalition if majority achieved
        };
      }

      // Determine available partners (excluding the winning party)
      const availablePartners = sortedResults
        .slice(1)
        .map(result => result.candidate)
        .filter(candidate => candidate.id !== winningParty.id);

      // Sort by compatibility with winning party
      const partnersWithCompatibility = availablePartners.map(partner => ({
        ...partner,
        compatibility: calculatePartyCompatibility(winningParty, partner)
      })).sort((a, b) => b.compatibility - a.compatibility);

      return {
        ...state,
        phase: 'coalition',
        coalitionState: {
          coalitionPartners: [winningParty],
          currentCoalitionPercentage: winningPercentage,
          availablePartners: partnersWithCompatibility,
          cabinetAllocations: {},
          isPlayerLead: winningParty.is_player,
          negotiationPhase: 'partner-selection',
          attemptingPartyIndex: 0,
          coalitionLog: []
        }
      };

    case 'RESUME_CAMPAIGN':
      // Return to campaign from a mid-game coalition sequence with the newly formed government
      if (state.phase !== 'coalition' || state.currentPoll >= getElectionWeek(state)
        || state.coalitionState?.negotiationPhase !== 'complete') return state;
      return {
        ...state,
        phase: 'campaign',
        incumbentGovernment: state.coalitionState?.coalitionPartners.map(p => p.party) || [],
        governmentApproval: APPROVAL_START,
        previousApproval: APPROVAL_START,
        governmentShockThisWeek: 0,
        weeksInGovernment: 0,
        pendingEventContext: null,
        coalitionState: undefined // Clear miniscreen state
      };

    case 'CONTINUE_CAMPAIGN': {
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
        const winner = [...state.pollResults].sort((a, b) => b.percentage - a.percentage)[0];
        newGovCandidates = [winner.candidate];
        governmentParties = [winner.candidate.party];
      }

      const currentPollResults = state.pollResults;
      const initialPolls: Record<string, number> = {};
      currentPollResults.forEach(r => {
        initialPolls[r.candidate.party] = r.percentage;
      });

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
        const govType = isCoalition ? "coalition government" : "government";
        let headline = "";
        if (previousGov && previousGov.length > 0) {
          if (previousGov[0] !== newLeadParty) {
            const changeTemplates = [
              `BREAKING: ${previousGov[0]} government falls, ${newLeadParty} forms new ${govDescriptor} ${govType}`,
              `BREAKING: ${newLeadParty} ousts ${previousGov[0]} to form new ${govDescriptor} ${govType}`,
              `BREAKING: Power shift as ${newLeadParty} replaces ${previousGov[0]} administration with new ${govDescriptor} ${govType}.`,
              `BREAKING: ${newLeadParty} takes control from ${previousGov[0]} in new ${govDescriptor} ${govType}`
            ];
            govNews.push(changeTemplates[Math.floor(Math.random() * changeTemplates.length)]);
            govNews.push(changeTemplates[Math.floor(Math.random() * changeTemplates.length)]);
            govNews.push(changeTemplates[Math.floor(Math.random() * changeTemplates.length)]);

          } else {
            const continueTemplates = [
              `BREAKING: ${newLeadParty}'s ${govDescriptor} ${govType} survives election`,
              `BREAKING: ${newLeadParty} secures another term in power with ${govDescriptor} administration`,
              `BREAKING: ${newLeadParty} retains control with ${govDescriptor} ${govType}`,
              `BREAKING: ${newLeadParty} continues to govern with ${govDescriptor} ${govType}`
            ];
            govNews.push(continueTemplates[Math.floor(Math.random() * continueTemplates.length)]);
            govNews.push(continueTemplates[Math.floor(Math.random() * continueTemplates.length)]);
            govNews.push(continueTemplates[Math.floor(Math.random() * continueTemplates.length)]);
          }
        } else {
          const initialTemplates = [
            `BREAKING: ${newLeadParty} forms new ${govDescriptor} ${govType}`,
            `BREAKING: ${newLeadParty} takes office to lead new ${govDescriptor} administration`,
            `BREAKING: New era begins as ${newLeadParty} forms ${govDescriptor} ${govType}`,
            `BREAKING: ${newLeadParty} successfully forms ${govDescriptor} ${govType}`
          ];
          govNews.push(initialTemplates[Math.floor(Math.random() * initialTemplates.length)]);
          govNews.push(initialTemplates[Math.floor(Math.random() * initialTemplates.length)]);
          govNews.push(initialTemplates[Math.floor(Math.random() * initialTemplates.length)]);
        }

      }

      const postElecChanges = checkPostElectionLeadershipChanges(
        state.candidates,
        state.initialPollResults,
        initialPolls,
        state.incumbentGovernment,
        governmentParties,
        state.eventVariables,
        state.country || 'USA',
        getHeadOfGovernmentTitle(state.countryData)
      );

      const allGovNews: import('@/types/game').NewsItem[] = [
        ...govNews.map((text, index) => newsItem(text, {
          priority: 'high',
          category: 'government',
          id: `gov-formation:${governmentParties[0] ?? 'none'}:${index}`,
        })),
        ...postElecChanges.news.map((text, index) => newsItem(text, {
          priority: 'critical',
          category: 'leadership',
          id: `post-election:${governmentParties[0] ?? 'none'}:${index}`,
        }))
      ];

      // A returning government carries a little of its old standing; a change of
      // lead party starts from a clean slate.
      const previousLead = (state.incumbentGovernment ?? [])[0];
      const newLead = governmentParties[0];
      const continuingGovernment = !!previousLead && previousLead === newLead;
      const seededApproval = continuingGovernment
        ? Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX, 50 + 0.3 * ((state.governmentApproval ?? APPROVAL_START) - 50)))
        : 52;
      const incomingShock = postElecChanges.resignations.reduce(
        (shock, resignation) => shock + resignationShock(governmentParties, resignation.party),
        0
      );
      const turmoil = applyGovernmentShock(seededApproval, incomingShock);

      return {
        ...state,
        phase: 'campaign',
        candidates: postElecChanges.candidates,
        playerCandidate: postElecChanges.candidates.find(c => c.is_player) ?? state.playerCandidate,
        pendingPlayerEvent: postElecChanges.playerCrisisEvent ?? null,
        incumbentGovernment: governmentParties,
        currentPoll: 0,
        pollResults: [],
        pollingHistory: [],
        initialPollResults: initialPolls,
        previousPollResults: initialPolls,
        politicalNews: allGovNews,
        playerEventNews: [],
        pendingNews: [],
        activeTrend: state.activeTrend,
        trendHistory: state.trendHistory,
        nextTrendPoll: state.nextTrendPoll !== null ? Math.max(1, state.nextTrendPoll - state.currentPoll) : null,
        coalitionState: undefined,
        blocStatsHistory: [],
        postElectionStats: undefined,
        blocStats: state.blocStats, // Keep the final bloc stats as the new baseline
        previousBlocStats: state.blocStats,
        initialBlocStats: state.blocStats,
        // The below properties are cleared on a new campaign
        eventVariables: state.eventVariables, // Keep custom event variable logic
        targetedBlocId: state.targetedBlocId,
        targetedAxis: state.targetedAxis,
        targetingCooldown: state.targetingCooldown ?? 0,
        targetingStartWeek: state.targetingStartWeek != null ? state.targetingStartWeek - state.currentPoll : null,
        targetingWeeksActive: state.targetingWeeksActive ?? 0,
        // A new term starts a new news cycle: old stories belong to the last one.
        activeStories: [],
        nextStoryPoll: STORY_FIRST_WEEK,
        lastEventWeek: 0,
        pendingEventContext: null,
        trendMomentum: {},
        initialMoodValues: { ...state.countryData.vals },
        governmentApproval: turmoil.approval,
        previousApproval: seededApproval,
        governmentShockThisWeek: turmoil.governmentShockThisWeek,
        snapElection: undefined,
        weeksInGovernment: 0,
      };
    }

    case 'LOAD_STATE': {
      const loaded = action.payload.savedState;
      return {
        ...loaded,
        // Saves made before event variables were persisted still get working news.
        eventVariables: loaded.eventVariables ?? state.eventVariables,
        activeStories: loaded.activeStories ?? [],
        nextStoryPoll: loaded.nextStoryPoll ?? STORY_FIRST_WEEK,
        trendMomentum: loaded.trendMomentum ?? {},
        initialMoodValues: loaded.initialMoodValues ?? { ...loaded.countryData.vals },
        recentStoryIds: loaded.recentStoryIds ?? [],
        lastEventWeek: loaded.lastEventWeek ?? loaded.currentPoll ?? 0,
        pendingEventContext: loaded.pendingEventContext ?? null,
        weeksInGovernment: loaded.weeksInGovernment ?? 0,
      };
    }

    case 'NEXT_COALITION_ATTEMPT': {
      if (!state.coalitionState) return state;
      const sortedResultsForAttempt = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
      const nextAttemptIndex = state.coalitionState.attemptingPartyIndex + 1;
      const prevLeaderName = state.coalitionState.coalitionPartners[0]?.party ?? 'First party';
      // Only allow up to third-largest party (index 2), then pass back to first party (index 3)
      if (nextAttemptIndex === 3) {
        // Pass back to the first party, allowing them to try again. If they fail, they form a minority government.
        const exhaustMsg = `${prevLeaderName} and all other parties failed to reach a majority. The mandate returns to ${sortedResultsForAttempt[0].candidate.party} for a final attempt.`;
        const nextLeader = sortedResultsForAttempt[0].candidate;
        const nextLeaderPercentage = sortedResultsForAttempt[0].percentage;
        const nextAvailablePartners = sortedResultsForAttempt
          .filter(r => r.candidate.id !== nextLeader.id)
          .map(r => r.candidate);
        const nextPartnersWithCompatibility = nextAvailablePartners.map(partner => ({
          ...partner,
          compatibility: calculatePartyCompatibility(nextLeader, partner)
        })).sort((a, b) => b.compatibility - a.compatibility);

        return {
          ...state,
          coalitionState: {
            ...state.coalitionState,
            coalitionPartners: [nextLeader],
            currentCoalitionPercentage: nextLeaderPercentage,
            availablePartners: nextPartnersWithCompatibility,
            cabinetAllocations: {}, // Clear allocations for the retried attempt
            isPlayerLead: nextLeader.is_player,
            negotiationPhase: 'partner-selection',
            attemptingPartyIndex: nextAttemptIndex,
            coalitionLog: [...state.coalitionState.coalitionLog, exhaustMsg]
          }
        };
      } else if (nextAttemptIndex > 3 || nextAttemptIndex >= sortedResultsForAttempt.length) {
        // Fallback for safety
        const exhaustMsg = `A minority government will be formed by ${sortedResultsForAttempt[0].candidate.party}.`;
        return {
          ...state,
          coalitionState: {
            ...state.coalitionState,
            coalitionPartners: [sortedResultsForAttempt[0].candidate],
            currentCoalitionPercentage: sortedResultsForAttempt[0].percentage,
            negotiationPhase: 'complete',
            coalitionLog: [...state.coalitionState.coalitionLog, exhaustMsg]
          }
        };
      }
      const nextLeader = sortedResultsForAttempt[nextAttemptIndex].candidate;
      const nextLeaderPercentage = sortedResultsForAttempt[nextAttemptIndex].percentage;
      const nextAvailablePartners = sortedResultsForAttempt
        .filter((_, i) => i !== nextAttemptIndex)
        .map(r => r.candidate)
        .filter(c => c.id !== nextLeader.id);
      const nextPartnersWithCompatibility = nextAvailablePartners.map(partner => ({
        ...partner,
        compatibility: calculatePartyCompatibility(nextLeader, partner)
      })).sort((a, b) => b.compatibility - a.compatibility);
      const mandateMsg = `${prevLeaderName} failed to secure a majority. The mandate now passes to ${nextLeader.party}.`;
      return {
        ...state,
        coalitionState: {
          coalitionPartners: [nextLeader],
          currentCoalitionPercentage: nextLeaderPercentage,
          availablePartners: nextPartnersWithCompatibility,
          cabinetAllocations: {},
          isPlayerLead: nextLeader.is_player,
          negotiationPhase: 'partner-selection',
          attemptingPartyIndex: nextAttemptIndex,
          coalitionLog: [...state.coalitionState.coalitionLog, mandateMsg]
        }
      };
    }

    case 'SET_PLAYER_COALITION_OFFER':
      if (!state.coalitionState || state.coalitionState.playerOffer) return state;
      return { ...state, coalitionState: { ...state.coalitionState, playerOffer: action.payload } };

    case 'ADD_COALITION_PARTNER': {
      if (!state.coalitionState) return state;

      const partnerResult = state.pollResults.find(r => r.candidate.id === action.payload.partner.id);
      const partnerPercentage = partnerResult ? partnerResult.percentage : 0;
      const newTotalPercentage = state.coalitionState.currentCoalitionPercentage + partnerPercentage;

      const nextCabinetAllocations = { ...state.coalitionState.cabinetAllocations };

      // Add offered positions if any
      if (action.payload.positions) {
        action.payload.positions.forEach(pos => {
          if (!nextCabinetAllocations[pos]) {
            nextCabinetAllocations[pos] = [];
          }
          nextCabinetAllocations[pos].push(action.payload.partner.party);
        });
      }

      const isNowComplete = newTotalPercentage > MAJORITY_THRESHOLD;
      if (isNowComplete) {
        const leadPartyId = state.coalitionState.coalitionPartners[0]?.party;
        if (leadPartyId) {
          autoAllocateUnfilledCabinetPositions(nextCabinetAllocations, leadPartyId);
        }
      }

      return {
        ...state,
        coalitionState: {
          ...state.coalitionState,
          playerOffer: action.payload.partner.is_player ? undefined : state.coalitionState.playerOffer,
          coalitionPartners: [...state.coalitionState.coalitionPartners, action.payload.partner],
          currentCoalitionPercentage: newTotalPercentage,
          availablePartners: state.coalitionState.availablePartners.filter(p => p.id !== action.payload.partner.id),
          cabinetAllocations: nextCabinetAllocations,
          // If we reach 50%+, mark as complete instead of cabinet-negotiation
          negotiationPhase: isNowComplete ? 'complete' : 'partner-selection'
        }
      };
    }

    case 'REMOVE_POTENTIAL_PARTNER':
      if (!state.coalitionState) return state;
      // Don't allow removing the lead party (first in coalitionPartners) from availablePartners
      if (action.payload.partner.id === state.coalitionState.coalitionPartners[0].id) return state;
      const updatedAvailablePartners = state.coalitionState.availablePartners.filter(
        p => p.id !== action.payload.partner.id
      );
      return {
        ...state,
        coalitionState: {
          ...state.coalitionState,
          playerOffer: action.payload.partner.is_player ? undefined : state.coalitionState.playerOffer,
          availablePartners: updatedAvailablePartners,
          negotiationPhase: 'partner-selection'
        }
      };

    case 'ALLOCATE_CABINET_POSITION':
      if (!state.coalitionState) return state;

      const currentAllocations = { ...state.coalitionState.cabinetAllocations };
      if (!currentAllocations[action.payload.position]) {
        currentAllocations[action.payload.position] = [];
      }
      currentAllocations[action.payload.position].push(action.payload.party);

      return {
        ...state,
        coalitionState: {
          ...state.coalitionState,
          cabinetAllocations: currentAllocations
        }
      };

    case 'COMPLETE_COALITION_FORMATION': {
      if (!state.coalitionState) return state;
      const currentAllocations = { ...state.coalitionState.cabinetAllocations };
      const leadPartyId = state.coalitionState.coalitionPartners[0]?.party;
      if (leadPartyId) {
        autoAllocateUnfilledCabinetPositions(currentAllocations, leadPartyId);
      }
      return {
        ...state,
        coalitionState: {
          ...state.coalitionState,
          cabinetAllocations: currentAllocations,
          negotiationPhase: 'complete'
        }
      };
    }

    case 'LOG_COALITION_EVENT':
      if (!state.coalitionState) return state;
      return {
        ...state,
        coalitionState: {
          ...state.coalitionState,
          coalitionLog: [...state.coalitionState.coalitionLog, action.payload.message]
        }
      };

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

    case 'SET_TARGETED_AXIS':
      return {
        ...state,
        targetedAxis: action.payload.axis as GameState['targetedAxis']
      };

    default:
      return state;
  }
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GameState>(initialState);
  const stateRef = useRef(state);
  const { status: autosaveStatus, attach, detach, checkpoint, flush } = useCampaignAutosave();

  // Run the reducer once per action, outside React's reducer path. The poll
  // pipeline calls impure engine functions (polling, trends, party lifecycle),
  // and React StrictMode double-invokes reducer functions in development.
  const apply = useCallback((action: GameAction) => {
    const previous = stateRef.current;
    const next = gameReducer(previous, action);
    stateRef.current = next;
    setState(next);
    if (next !== previous && isCampaignPhase(next.phase)
      && action.type !== 'SET_EVENT_VARIABLES' && action.type !== 'LOAD_STATE') {
      checkpoint(next);
    }
    return next;
  }, [checkpoint]);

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
    setCountry: useCallback((country: string, countryData: Country, totalPolls: number) => {
      if (stateRef.current.country !== country) resetEngineState();
      apply({ type: 'SET_COUNTRY', payload: { country, countryData, totalPolls } });
    }, [apply]),

    setPartyList: useCallback((partyList: string, parties: PartyPreset[]) => {
      apply({ type: 'SET_PARTY_LIST', payload: { partyList, parties } });
    }, [apply]),

    startCampaign: useCallback((candidateId?: number) => {
      const before = stateRef.current;
      return apply({ type: 'START_CAMPAIGN', candidateId }) !== before;
    }, [apply]),

    nextPoll: useCallback(() => {
      apply({ type: 'NEXT_POLL' });
    }, [apply]),

    handleEvent: useCallback((event: Event, choice: EventChoice) => {
      apply({ type: 'HANDLE_EVENT', payload: { event, choice } });
    }, [apply]),

    resetGame: useCallback(() => {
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

    setPlayerCoalitionOffer: useCallback((offer: PlayerCoalitionOffer) => {
      apply({ type: 'SET_PLAYER_COALITION_OFFER', payload: offer });
    }, [apply]),

    addCoalitionPartner: useCallback((partner: Candidate, positions?: string[]) => {
      apply({ type: 'ADD_COALITION_PARTNER', payload: { partner, positions } });
    }, [apply]),

    removePotentialPartner: useCallback((partner: Candidate) => {
      apply({ type: 'REMOVE_POTENTIAL_PARTNER', payload: { partner } });
    }, [apply]),

    allocateCabinetPosition: useCallback((position: string, party: string) => {
      apply({ type: 'ALLOCATE_CABINET_POSITION', payload: { position, party } });
    }, [apply]),

    completeCoalitionFormation: useCallback(() => {
      apply({ type: 'COMPLETE_COALITION_FORMATION' });
    }, [apply]),

    setTargetedBloc: useCallback((blocId: string | null) => {
      apply({ type: 'SET_TARGETED_BLOC', payload: { blocId } });
    }, [apply]),

    setTargetedAxis: useCallback((axis: string | null) => {
      apply({ type: 'SET_TARGETED_AXIS', payload: { axis } });
    }, [apply]),

    nextCoalitionAttempt: useCallback(() => {
      apply({ type: 'NEXT_COALITION_ATTEMPT' });
    }, [apply]),

    continueCampaign: useCallback(() => {
      apply({ type: 'CONTINUE_CAMPAIGN' });
    }, [apply]),

    resumeCampaign: useCallback(() => {
      apply({ type: 'RESUME_CAMPAIGN' });
    }, [apply]),

    loadState: useCallback((save: LoadedSave) => {
      if (isCampaignPhase(stateRef.current.phase)) return false;
      detach();
      restoreSaveMemory(save);
      const loaded = apply({ type: 'LOAD_STATE', payload: { savedState: save.gameState } });
      if (isCampaignPhase(loaded.phase)) checkpoint(loaded);
      return true;
    }, [apply, checkpoint, detach]),

    resumeSavedCampaign: useCallback(async (id: string) => {
      await flush();
      const record = await readCampaign(id);
      const save = record && decodeSave(record.save);
      if (!record || !save || !save.engineState || !isCampaignPhase(save.gameState.phase)
        || isCampaignPhase(stateRef.current.phase)) return false;
      attach(id, record.summary.revision);
      restoreSaveMemory(save);
      apply({ type: 'LOAD_STATE', payload: { savedState: save.gameState } });
      return true;
    }, [apply, attach, flush]),

    logCoalitionEvent: useCallback((message: string) => {
      apply({ type: 'LOG_COALITION_EVENT', payload: { message } });
    }, [apply])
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
