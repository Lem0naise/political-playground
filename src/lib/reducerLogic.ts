import type { PoliticalEvent } from '@/types/legacy';
import { UNAFFILIATED_ANALYSIS_ID } from '@/types/game';
import { advanceLocalElections } from '@/lib/localElections';
import { advanceAiLeadershipPolicies, retainAiLeadershipPolicies, scheduleAiLeadershipPolicies } from '@/lib/aiLeadershipPolicies';
import { planLeaderRetirement } from '@/lib/leaderRetirement';
import { finalizePresidentialElection, presidentialSystemForCountry, projectPresidentialBreakdownFromDistrictVotes } from '@/lib/presidentialElection';
import { checkForPresidentialWithdrawals, presidentialWithdrawalOptionsForSystem } from '@/lib/presidentialWithdrawals';
import { applyPolicyCoalitionTension, coalitionBallotUtility, coalitionExitEvent, coalitionMandate, collapseAfterWalkout, leaveCoalition, mandateShare, remapCoalitionScores, reviewCoalition } from '@/lib/coalitionStability';
import type { BlocStatistics } from '@/types/game';
import { GameState, PoliticalValues, PostElectionStats, BlocSwingData, PartyBlocSupport, PresidentialWithdrawal, NewsItem, PendingEventContext, Event, RunningStory, MAX_ACTIVE_STORIES, STORY_INTERVAL_MIN, STORY_INTERVAL_MAX, STORY_FIRST_WEEK, STANDALONE_EVENT_INTERVAL, STANDALONE_EVENT_CHANCE, AMBIENT_EVENT_CHANCE, EVENT_TITLE_MEMORY, APPROVAL_START, TREND_UTILITY_SCALE, STANDING_CLAMP, ADAPTATION_MISMATCH_DIVISOR, MAJORITY_THRESHOLD, MAX_FEED_ITEMS } from '@/types/game';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { instantiateEvent } from '@/lib/eventTemplates';
import {
  applyTrendStep,
  applyThermostaticMomentum,
  scheduleIdeologyEffects,
  advanceIdeologyEffects,
  conductPoll,
  refreshVoterBlocs,
  decayTrendMomentum,
  bumpTrendMomentum,
  cloneCandidate,
  carryVoterAttachments,
  createTrend,
  formatTrendStartHeadline,
  scheduleNextTrendPoll,
  getVoterTransferMatrix,
  ensureVoterDistricts,
  MAX_ACTIVE_TRENDS,
  checkForLeadershipChanges,
  checkForPartyDissolution,
  checkForNewPartyFormation,
  checkForPartySplit,
  checkForPartyMerger
} from '@/lib/gameEngine';
import {
  advanceFundamentals,
  advanceValenceChannels,
  applyAxisHistoryAndUTurn,
  applyFundamentalsDelta,
  computeGoverningFundamentalsNudge,
  decayFundamentalsModifiers,
  fundamentalsCrossingNews,
  mergeFundamentalsModifiers,
  normalizeFundamentals,
  TRUST_CLAMP,
} from '@/lib/fundamentals';
import {
  advanceContrastCampaign,
  agendaFocusForPoll,
  eligibleCampaignRegions,
  mergeRegionalFocusIntoEffects,
  reconcileContrastCampaign,
  REGIONAL_FOCUS_OPPORTUNITY_COST,
  resolveLeaderTrait,
  tickAgendaState,
} from '@/lib/campaignStrategy';
import {
  advanceIssueOwnership,
  chooseAiGoverningPriority,
  effectiveFundamentalsModifiers,
  GOVERNING_PRIORITIES,
  recordIssueOwnershipAction,
} from '@/lib/governingStrategy';
import {
  ONGOING_SCANDAL_TEMPLATES,
  ONGOING_BOOST_TEMPLATES,
  GAFFE_TEMPLATES,
  POSITIVE_TEMPLATES,
  POSITION_SHIFT_TEMPLATES,
  IDEOLOGY_DRIFT_ONGOING_TEMPLATES,
  IDEOLOGY_DRIFT_COMPLETE_TEMPLATES,
  APPROVAL_TEMPLATES
} from '@/lib/newsTemplates';
import {
  substituteNewsVariables,
  newsItem,
  signed,
  buildPollingCoverage,
  buildOvertakeItems,
  buildEventCoverage,
  buildAmbientEventCoverage,
  buildWeeklyFeed,
  pollingDetail,
  snapElectionAnnouncement,
  governmentPressureNews,
  governmentCollapseAnnouncement,
  partyDissolutionCoverage,
  presidentialWithdrawalCoverage,
  partySplitDetail,
  partyMergerDetail,
} from '@/lib/newsroom';
import {
  getPlayerRole,
  getGovernmentParties,
  advancePartyApproval,
  resignationShock,
  leadershipSurvivalShock,
  splitShock,
  applyGovernmentShock,
  evolveApproval,
  eventEligibleForRole,
  advanceCabinetTenures,
  cabinetTenureForParty,
  remapCabinetTenures,
} from '@/lib/roleEngine';
import {
  getStoryDeck,
  tickStories,
  startStory,
  pickStoryDefinition,
  type StoryContext,
} from '@/lib/storyEngine';
import { getEventDeck } from '@/lib/eventDeck';
import { matchesCampaignSetting } from '@/lib/campaignSetting';
import { canScheduleEarlyElection, considerMandateElection, getElectionWeek, scheduleSnapElection } from '@/lib/snapElection';
import { checkGovernmentConfidence, enterCaretaker, scheduleConfidenceElection, governmentShareAtPoll } from '@/lib/governmentConfidence';
import { getCampaignPolicy, tickPolicyCooldown } from '@/lib/campaignPolicies';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { captureBlocAnchors, observedBlocs } from '@/lib/voterBlocs';
import { successorCabinet, successorGovernment, successorLocalAffiliations } from '@/lib/partyContinuity';
import { advancePlayerPartyPolitics, openPlayerPartyPolitics } from '@/lib/playerPartyPolitics';
import { getPaperAssignment } from '@/lib/newsPaperStyles';
import { allocateDistrictSeats, comparePollResults } from '@/lib/electoralSystems';
import { getCountryDistrictsForMode, getPresidentialDistrictConfig, hasApplicableScope, isDistrictMode, sanitizePartyScope } from '@/lib/districts';

export { substituteNewsVariables };

const AXIS_KEYS: (keyof PoliticalValues)[] = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];

/** Human-readable axis label for detail lines. */
const AXIS_LABELS: Record<keyof PoliticalValues, string> = {
  prog_cons: 'social values',
  nat_glob: 'national/global outlook',
  env_eco: 'economy',
  soc_cap: 'economic model',
  pac_mil: 'security policy',
  auth_ana: 'state authority',
  rel_sec: 'religion in public life',
};

/** Minimum axis movement before a party is said to have "adopted a platform". */
const POSITION_SHIFT_MIN_AXIS_DELTA = 4;

// SUBSTITUTION MOVED to newsroom.ts; re-exported above for existing callers.

/** Uniformly random gap between story spawns. */
function storyGap(): number {
  return STORY_INTERVAL_MIN + Math.floor(Math.random() * (STORY_INTERVAL_MAX - STORY_INTERVAL_MIN + 1));
}

/** Decade bucket of an approval value — a band change is worth a headline. */
function approvalBand(value: number): number {
  return Math.floor(value / 10);
}

function pickWeighted<T>(items: T[], weights: number[]): T | null {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (items.length === 0 || total <= 0) return null;
  let pick = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return items[i];
  }
  return items[items.length - 1];
}

// Calculate post-election statistics
export function calculatePostElectionStats(
  finalResults: any[],
  initialPollResults: Record<string, number>,
  initialBlocStats: BlocStatistics[] | undefined,
  finalBlocStats: BlocStatistics[] | undefined
): PostElectionStats {
  // Calculate party swings
  const partySwings = finalResults.map(result => {
    const initialPercentage = initialPollResults[result.candidate.party] || 0;
    return {
      party: result.candidate.party,
      initialPercentage,
      finalPercentage: result.percentage,
      swing: result.percentage - initialPercentage
    };
  }).sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));

  // Calculate bloc swings (biggest swing for each bloc across all parties)
  const blocSwings: BlocSwingData[] = [];
  if (initialBlocStats && finalBlocStats) {
    const initialBlocById = new Map(initialBlocStats.map(bloc => [bloc.blocId, bloc]));
    finalBlocStats.forEach(finalBloc => {
      const initialBloc = initialBlocById.get(finalBloc.blocId);
      if (!initialBloc) return;

      // Find the party with the biggest swing in this bloc
      let biggestSwing = 0;
      let biggestSwingParty = '';
      let initialPct = 0;
      let finalPct = 0;

      Object.keys(finalBloc.percentages).forEach(party => {
        const final = finalBloc.percentages[party] || 0;
        const initial = initialBloc.percentages[party] || 0;
        const swing = final - initial;

        if (Math.abs(swing) > Math.abs(biggestSwing)) {
          biggestSwing = swing;
          biggestSwingParty = party;
          initialPct = initial;
          finalPct = final;
        }
      });

      if (biggestSwingParty) {
        blocSwings.push({
          blocId: finalBloc.blocId,
          blocName: finalBloc.blocName,
          party: biggestSwingParty,
          initialPercentage: initialPct,
          finalPercentage: finalPct,
          swing: biggestSwing
        });
      }
    });
  }

  // Sort bloc swings by absolute swing magnitude
  blocSwings.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));

  // Calculate party bloc support (strongest and weakest blocs for each party)
  const partyBlocSupport: PartyBlocSupport[] = [];
  if (finalBlocStats) {
    const parties = new Set(finalResults.map(r => r.candidate.party));

    parties.forEach(party => {
      let strongestBloc = '';
      let strongestBlocName = '';
      let strongestPct = -1;
      let weakestBloc = '';
      let weakestBlocName = '';
      let weakestPct = 101;

      finalBlocStats.forEach(bloc => {
        const pct = bloc.percentages[party] || 0;
        if (pct > strongestPct) {
          strongestPct = pct;
          strongestBloc = bloc.blocId;
          strongestBlocName = bloc.blocName;
        }
        if (pct < weakestPct && pct > 0) {
          weakestPct = pct;
          weakestBloc = bloc.blocId;
          weakestBlocName = bloc.blocName;
        }
      });

      if (strongestBloc && weakestBloc) {
        partyBlocSupport.push({
          party,
          strongestBloc,
          strongestBlocName,
          strongestBlocPercentage: strongestPct,
          weakestBloc,
          weakestBlocName,
          weakestBlocPercentage: weakestPct
        });
      }
    });
  }

  // Calculate turnout changes
  let biggestTurnoutIncrease: PostElectionStats['biggestTurnoutIncrease'];
  let biggestTurnoutDecrease: PostElectionStats['biggestTurnoutDecrease'];

  if (initialBlocStats && finalBlocStats) {
    const initialBlocById = new Map(initialBlocStats.map(bloc => [bloc.blocId, bloc]));
    let maxIncrease = 0;
    let maxDecrease = 0;

    finalBlocStats.forEach(finalBloc => {
      const initialBloc = initialBlocById.get(finalBloc.blocId);
      if (!initialBloc) return;

      const change = finalBloc.turnout - initialBloc.turnout;

      if (change > maxIncrease) {
        maxIncrease = change;
        biggestTurnoutIncrease = {
          blocId: finalBloc.blocId,
          blocName: finalBloc.blocName,
          initialTurnout: initialBloc.turnout,
          finalTurnout: finalBloc.turnout,
          increase: change
        };
      }

      if (change < maxDecrease) {
        maxDecrease = change;
        biggestTurnoutDecrease = {
          blocId: finalBloc.blocId,
          blocName: finalBloc.blocName,
          initialTurnout: initialBloc.turnout,
          finalTurnout: finalBloc.turnout,
          decrease: Math.abs(change)
        };
      }
    });
  }

  return {
    partySwings,
    blocSwings,
    partyBlocSupport,
    biggestTurnoutIncrease,
    biggestTurnoutDecrease
  };
}

function decayRegionalEffects(
  effects: GameState['regionalEffects'],
): GameState['regionalEffects'] {
  if (!effects) return undefined;
  const next: NonNullable<GameState['regionalEffects']> = {};
  let hasAny = false;
  for (const [region, parties] of Object.entries(effects)) {
    const clean: NonNullable<GameState['regionalEffects']>[string] = {};
    let hasRegion = false;
    for (const [party, eff] of Object.entries(parties)) {
      if (eff.weeks > 1) {
        clean[party] = { ...eff, weeks: eff.weeks - 1 };
        hasRegion = true;
      }
    }
    if (hasRegion) {
      next[region] = clean;
      hasAny = true;
    }
  }
  return hasAny ? next : undefined;
}

export function calculateNextPollState(state: GameState, partyOverride?: ReturnType<typeof advancePlayerPartyPolitics>): GameState {
  const nextPollNum = state.currentPoll + 1;
  const electionWeek = getElectionWeek(state);
  const presidentialCampaign = state.campaignType === 'presidential';
  const leaderTitle = getHeadOfGovernmentTitle(state.countryData);
  const globalTrendNews: string[] = [];
  let activeTrends = state.activeTrend;
  let trendHistory = state.trendHistory;
  let nextTrendPoll = state.nextTrendPoll;
  let updatedCountryValues = state.countryData.vals;
  // The public mood's established direction decays slowly, so a campaign's
  // drift compounds instead of oscillating back to where it began.
  let trendMomentum = decayTrendMomentum(state.trendMomentum);
  // Work on copies: the engine mutates candidates and voter data in place.
  const partyStep: ReturnType<typeof advancePlayerPartyPolitics> = presidentialCampaign
    ? { politics: state.playerPartyPolitics, news: [] }
    : (partyOverride ?? advancePlayerPartyPolitics(state, nextPollNum));
  const partyChange = partyStep.change;
  const candidates = (partyChange?.candidates ?? state.candidates).map(candidate => {
    const cloned = cloneCandidate(candidate);
    const scope = sanitizePartyScope(cloned.scope, state.country, state.campaignType);
    if (scope) cloned.scope = scope;
    else delete cloned.scope;
    return cloned;
  });
  const votingDataRef = state.votingData.map(row => [...row]);
  const originalGovernment = getGovernmentParties(state);
  const governmentAtPoll = partyChange ? successorGovernment(originalGovernment, partyChange.names) : originalGovernment;
  let finalIncumbentGovernment = governmentAtPoll;
  let governmentMandate = coalitionMandate(state);
  let coalitionTension = state.coalitionTension ?? {};
  let confidenceSupport = state.confidenceSupport ?? [];
  const fallbackTenure = Math.max(state.weeksInGovernment ?? 0, state.consecutiveLeadWeeks ?? 0);
  let cabinetTenuresAtPoll = Object.fromEntries(governmentAtPoll.map((party, index) => [
    party,
    cabinetTenureForParty(
      party,
      state.cabinetTenureWeeks,
      index === 0 ? fallbackTenure : state.weeksInGovernment ?? 0,
    ),
  ]));
  const remapCoalition = (names: ReadonlyMap<string, string>) => {
    governmentMandate = remapCoalitionScores(governmentMandate, names, 'sum');
    coalitionTension = remapCoalitionScores(coalitionTension, names, 'max');
    confidenceSupport = successorGovernment(confidenceSupport, names);
    cabinetTenuresAtPoll = remapCabinetTenures(cabinetTenuresAtPoll, names);
  };
  if (partyChange) remapCoalition(partyChange.names);
  let incumbentCabinet = partyChange ? successorCabinet(state.incumbentCabinet, partyChange.names, governmentAtPoll)
    : state.incumbentCabinet;

  // Step each active trend; collect completed ones
  const stillActiveTrends: typeof activeTrends = [];
  for (const trend of activeTrends) {
    const stepResult = applyTrendStep(trend, updatedCountryValues, votingDataRef);
    updatedCountryValues = stepResult.values;
    if (stepResult.completionNews) globalTrendNews.push(stepResult.completionNews);
    if (stepResult.completedTrend) {
      trendHistory = [...trendHistory, stepResult.completedTrend];
      trendMomentum = bumpTrendMomentum(
        trendMomentum,
        stepResult.completedTrend.valueKey,
        Math.sign(stepResult.completedTrend.totalShift)
      );
    } else if (stepResult.trend) {
      stillActiveTrends.push(stepResult.trend);
    }
  }
  activeTrends = stillActiveTrends;

  // Maybe spawn a new trend (if the poll timer has triggered and cap not reached)
  if (nextTrendPoll !== null && nextPollNum >= nextTrendPoll && nextPollNum < electionWeek) {
    if (activeTrends.length < MAX_ACTIVE_TRENDS) {
      // Compounding is allowed only in the established direction (see createTrend).
      const newTrend = createTrend(nextPollNum, undefined, {
        momentum: trendMomentum,
        activeTrends: activeTrends.map(t => ({
          valueKey: t.valueKey,
          direction: Math.sign(t.totalShift) as 1 | -1,
        })),
      });
      trendMomentum = bumpTrendMomentum(trendMomentum, newTrend.valueKey, Math.sign(newTrend.totalShift));
      globalTrendNews.push(formatTrendStartHeadline(newTrend));
      const stepResult = applyTrendStep(newTrend, updatedCountryValues, votingDataRef);
      updatedCountryValues = stepResult.values;
      if (stepResult.completionNews) globalTrendNews.push(stepResult.completionNews);
      if (stepResult.completedTrend) {
        trendHistory = [...trendHistory, stepResult.completedTrend];
        trendMomentum = bumpTrendMomentum(
          trendMomentum,
          stepResult.completedTrend.valueKey,
          Math.sign(stepResult.completedTrend.totalShift)
        );
      } else if (stepResult.trend) {
        activeTrends = [...activeTrends, stepResult.trend];
      }
    }
    // Always reschedule next spawn (even if capped, so we retry on the next interval)
    nextTrendPoll = scheduleNextTrendPoll(nextPollNum);
  }

  const blocAnchors = state.blocAnchors ?? captureBlocAnchors(state.countryData);
  const { country: countryDataAfterTrend, references: blocReferences } = refreshVoterBlocs(votingDataRef, {
    ...state.countryData,
    vals: updatedCountryValues,
  }, blocAnchors, campaignWeekAt(state.completedCampaignWeeks, nextPollNum), state.blocReferences);

  const policy = getCampaignPolicy(state.pendingPolicyId);
  const announcingParty = policy ? candidates.find(party => party.is_player) : undefined;
  const policyNews = policy && announcingParty
    ? newsItem(`${policy.title} — new pledge from ${announcingParty.party}`, {
        id: `policy:${nextPollNum}:${policy.id}`, category: 'policy', priority: 'critical',
      })
    : undefined;
  if (policy && announcingParty) {
    scheduleIdeologyEffects(announcingParty, { [policy.axis]: policy.effect });
    const policyUTurn = applyAxisHistoryAndUTurn(
      announcingParty,
      { [policy.axis]: policy.effect },
      campaignWeekAt(state.completedCampaignWeeks, nextPollNum),
      resolveLeaderTrait(announcingParty).trustResilience,
    );
    recordIssueOwnershipAction(announcingParty, { [policy.axis]: policy.effect }, policyUTurn);
  }

  const aiPolicies = advanceAiLeadershipPolicies(state, candidates, votingDataRef, countryDataAfterTrend);
  candidates.forEach(advanceIdeologyEffects);

  // Determine governing priority (ONLY the lead government party / PM sets it; AI PM adapts when AI leads).
  const previousFundamentals = normalizeFundamentals(state.fundamentals);
  let fundamentalsBase = previousFundamentals;
  let activeFundamentalsModifiers = state.fundamentalsModifiers;
  if (policy && announcingParty && governmentAtPoll.includes(announcingParty.party) && !state.governmentCollapse) {
    const policyEffect = { [policy.axis]: policy.effect };
    const policyNudge = computeGoverningFundamentalsNudge(policyEffect, { isPolicy: true });
    if (policyNudge) {
      fundamentalsBase = applyFundamentalsDelta(fundamentalsBase, policyNudge.immediate);
      activeFundamentalsModifiers = mergeFundamentalsModifiers(activeFundamentalsModifiers, policyNudge.ongoing);
    }
    const nudgedTension = applyPolicyCoalitionTension(
      { incumbentGovernment: governmentAtPoll, candidates, coalitionTension },
      announcingParty.party,
      policyEffect,
    );
    if (nudgedTension) coalitionTension = nudgedTension;
  }
  const playerAtPoll = candidates.find(c => c.is_player);
  const pmAtPoll = governmentAtPoll.length > 0
    ? candidates.find(c => c.party === governmentAtPoll[0])
    : undefined;
  const playerLeadsGovAtPoll = !!(playerAtPoll && governmentAtPoll[0] === playerAtPoll.party);
  const activePriority = !governmentAtPoll.length || state.governmentCollapse
    ? 'balanced'
    : playerLeadsGovAtPoll
      ? (state.governingPriority ?? 'balanced')
      : chooseAiGoverningPriority(state.governingPriority, pmAtPoll, fundamentalsBase);
  const aiPriorityNews = !playerLeadsGovAtPoll && pmAtPoll && activePriority !== (state.governingPriority ?? 'balanced') && activePriority !== 'balanced'
    ? newsItem(`${pmAtPoll.party} pivots government focus to ${GOVERNING_PRIORITIES[activePriority].label.toLowerCase()}`, {
        id: `ai-priority:${nextPollNum}:${activePriority}`,
        category: 'government',
        priority: 'medium',
        detail: `${pmAtPoll.name} sets ${GOVERNING_PRIORITIES[activePriority].label.toLowerCase()} as the cabinet's top priority.`,
      })
    : undefined;

  // Advance persistent national fundamentals (Economy / Services / Security),
  // update slow valence channels (Trust + Governing Record), durable issue ownership,
  // and apply Wlezien thermostatic mood pull.
  const nextFundamentals = advanceFundamentals(
    fundamentalsBase,
    activeTrends,
    effectiveFundamentalsModifiers(activePriority, activeFundamentalsModifiers),
  );
  const nextFundamentalsModifiers = decayFundamentalsModifiers(activeFundamentalsModifiers);
  advanceValenceChannels(candidates, governmentAtPoll, nextFundamentals, resolveLeaderTrait);
  advanceIssueOwnership(candidates, governmentAtPoll, nextFundamentals, state.agendaCampaign, countryDataAfterTrend.vals);
  if (governmentAtPoll.length > 0) {
    const govCandidates = candidates.filter(c => governmentAtPoll.includes(c.party));
    trendMomentum = applyThermostaticMomentum(trendMomentum, govCandidates, countryDataAfterTrend.vals);
  }
  // Validate regionalFocus against actual polling eligibility (clear invalid focus before applying any cost).
  const validFocusRegions = eligibleCampaignRegions({
    country: state.country,
    campaignType: state.campaignType,
    electoralSystem: state.electoralSystem,
    candidates,
    playerCandidate: playerAtPoll ?? null,
  });
  const activeRegionalFocus = state.regionalFocus && playerAtPoll && validFocusRegions.includes(state.regionalFocus.region)
    ? state.regionalFocus
    : null;
  // Poll with current regionalEffects BEFORE decaying them so a k-week bonus runs all k polls!
  const pollRegionalEffects = mergeRegionalFocusIntoEffects(
    state.regionalEffects,
    activeRegionalFocus,
    playerAtPoll,
  );
  const decayedRegionalEffects = decayRegionalEffects(state.regionalEffects);
  const nextRegionalFocus = activeRegionalFocus
    ? {
        region: activeRegionalFocus.region,
        weeksActive: activeRegionalFocus.weeksActive + 1,
        committedRegion: activeRegionalFocus.region,
        committedWeeks: activeRegionalFocus.weeksActive + 1,
      }
    : null;

  // Apply active contrast campaign before the ballot so pressure shows up this week
  const contrastStep = advanceContrastCampaign(state, candidates, nextPollNum);
  const activeAgendaFocus = agendaFocusForPoll(state.agendaCampaign, playerAtPoll);
  const agendaStep = tickAgendaState(state.agendaCampaign, state.agendaCooldown);

  const storyDefsForAgenda = getStoryDeck();
  const storyAgendaAxes = (state.activeStories ?? []).flatMap(story =>
    storyDefsForAgenda.find(def => def.id === story.definitionId)?.categories ?? []
  );
  const agendaAxes = [...new Set([...activeTrends.map(t => t.valueKey), ...storyAgendaAxes])];

  const mode = state.electoralSystem?.mode;
  const presidentialDistrictConfig = presidentialCampaign ? getPresidentialDistrictConfig(state.country) : undefined;
  const districtConfig = presidentialCampaign ? presidentialDistrictConfig : getCountryDistrictsForMode(state.country, mode);
  const districtMode = isDistrictMode(mode);
  const incumbentPartiesByDistrict = state.previousElection?.districtHolders
    ?? state.sittingParliament?.districtHolders;
  const districtAllocationOptions = incumbentPartiesByDistrict
    ? { incumbentPartiesByDistrict }
    : undefined;
  // Presidential campaigns use the base state/region map for local voter
  // contexts and tallies even though the national vote decides the presidency.
  const usesDistricts = !!districtConfig && (presidentialCampaign || districtMode
    || candidates.some(candidate => hasApplicableScope(candidate, state.country, state.campaignType)));
  if (usesDistricts && districtConfig) {
    ensureVoterDistricts(state.country, countryDataAfterTrend, districtConfig);
  }
  const approvalEffects = advancePartyApproval(candidates, { ...state, incumbentGovernment: governmentAtPoll });
  const coalitionUtility = coalitionBallotUtility(candidates, governmentAtPoll, {
    tenureWeeks: fallbackTenure,
    partyTenureWeeks: cabinetTenuresAtPoll,
    latestShares: state.previousPollResults,
    pollingHistory: state.pollingHistory,
  });
  const { results: newResults, blocStats: newBlocStats, unaffiliatedVoters, signals, districtVotes } = conductPoll(
    votingDataRef, candidates, nextPollNum, countryDataAfterTrend, false,
    approvalEffects.vote, approvalEffects.turnout, partyChange?.loyalty,
    usesDistricts ? districtConfig : undefined,
    {
      government: governmentAtPoll,
      coalitionUtility,
      agenda: agendaAxes,
      agendaFocus: activeAgendaFocus,
      outreach: state.targetedBlocId,
      outreachWeeks: state.targetingWeeksActive,
      regionalEffects: pollRegionalEffects,
      regionalFocusPenalty: activeRegionalFocus ? REGIONAL_FOCUS_OPPORTUNITY_COST : 0,
      electoralMode: mode,
    },
  );
  const presidentialProjection = presidentialCampaign
    ? projectPresidentialBreakdownFromDistrictVotes(state.country, districtVotes, districtConfig)
    : undefined;
  // Ambient mood signals steer which stories are likely to break (replacing the
  // old practice of printing vague "economic anxiety" flavour headlines).
  const ambientSignals = signals ?? { economicAnxiety: 1, polarization: false };


  // --- BEGIN: Apply bloc targeting ideology shift ---
  let updatedTargetedBlocId = state.targetedBlocId ?? null;
  let updatedTargetingStartWeek = state.targetingStartWeek ?? null;
  let updatedTargetingWeeksActive = state.targetingWeeksActive ?? 0;

  if (updatedTargetedBlocId && candidates.some(candidate => candidate.is_player)
    && (updatedTargetedBlocId === UNAFFILIATED_ANALYSIS_ID
      ? !!unaffiliatedVoters?.memberValues
      : countryDataAfterTrend.blocs?.some(bloc => bloc.id === updatedTargetedBlocId))) {
    updatedTargetingWeeksActive += 1;
  }
  // --- END: Apply bloc targeting ideology shift ---


  // Update previous poll results
  let newPreviousResults: Record<string, number> = {};
  newResults.forEach(result => {
    newPreviousResults[result.candidate.party] = result.percentage;
  });

  // --- BEGIN: Check for AI Leadership Changes ---
  let activeCandidates = candidates;
  // Track which final candidate inherits each ballot's votes when post-poll
  // dissolutions, splits, or mergers replace candidate IDs.
  const voteTargets = new Map<number, number | null>();
  const redirectVotes = (fromId: number, toId: number | null) => {
    for (const [source, target] of voteTargets) {
      if (target === fromId) voteTargets.set(source, toId);
    }
    voteTargets.set(fromId, toId);
  };
  let leadershipNews: string[] = [];
  let pendingAiPolicies = aiPolicies.pending;
  let playerCrisisEvent: Event | null = null;
  let governmentShock = partyChange?.shock ?? 0;
  let headResignation: { party: string; leader: string } | undefined;
  // Keep the exact participants even when several roster changes happen in one poll.
  const events: PoliticalEvent[] = [];
  function record(kind: PoliticalEvent['kind'], title: string, before: string[], after: string[]) {
    events.push({ kind, title, before, after, term: state.campaignTerm ?? 1,
      week: campaignWeekAt(state.completedCampaignWeeks, nextPollNum) });
  }
  const partyDissolutionNews: NewsItem[] = [];
  const presidentialWithdrawalNews: NewsItem[] = [];
  const presidentialWithdrawalRecords: PresidentialWithdrawal[] = [];
  const partyMergerNews: NewsItem[] = [];
  const partyFormationNews: NewsItem[] = [];
  let splitNews: NewsItem[] = [];
  let recentPartySplit = state.recentPartySplit && nextPollNum - state.recentPartySplit.week <= 4
    ? state.recentPartySplit : undefined;
  if (partyChange && partyChange.history.kind !== 'merger') {
    recentPartySplit = { week: nextPollNum, parent: partyChange.history.predecessors[0],
      parties: partyChange.history.kind === 'breakaway' ? partyChange.history.successors.slice(1) : partyChange.history.successors };
  }

  if (!presidentialCampaign && nextPollNum < electionWeek) {
    const changes = checkForLeadershipChanges(
      activeCandidates,
      state.initialPollResults,
      newPreviousResults,
      state.country,
      governmentAtPoll,
      leaderTitle,
    );
    pendingAiPolicies = scheduleAiLeadershipPolicies(pendingAiPolicies, activeCandidates, changes.candidates,
      campaignWeekAt(state.completedCampaignWeeks, nextPollNum));
    activeCandidates = changes.candidates;
    leadershipNews = changes.news;
    playerCrisisEvent = changes.playerCrisisEvent || null;
    for (const resignation of changes.resignations) {
      const shock = resignationShock(governmentAtPoll, resignation.party, state.previousPollResults);
      governmentShock += shock;
      if (resignation.party === governmentAtPoll[0]) headResignation = resignation;
    }
    for (const party of changes.retainedLeaders) governmentShock += leadershipSurvivalShock(governmentAtPoll, party);
  }

  // Check for structural party lifecycle changes during campaign weeks.
  if (!presidentialCampaign && nextPollNum < electionWeek && !partyChange) {
    // --- BEGIN: Check for Party Dissolution ---
    if (!state.governmentCollapse) {
      const dissolutionSeats = districtMode && districtConfig && districtVotes
        ? allocateDistrictSeats(
            mode, districtConfig, districtVotes, activeCandidates, undefined, districtAllocationOptions,
          ).seatsByParty
        : undefined;
      const dissolutionResult = checkForPartyDissolution(
        activeCandidates, state.pollingHistory, newPreviousResults, governmentAtPoll,
        districtMode ? { seatMode: true, seatsByParty: dissolutionSeats } : undefined,
      );
      const survivingIds = new Set(dissolutionResult.candidates.map(candidate => candidate.id));
      for (const removed of activeCandidates) {
        if (!survivingIds.has(removed.id)) {
          redirectVotes(removed.id, null);
          record('dissolution', `${removed.party} dissolved`, [removed.party], []);
        }
      }
      activeCandidates = dissolutionResult.candidates;
      partyDissolutionNews.push(...dissolutionResult.notices.map(notice =>
        partyDissolutionCoverage(notice, nextPollNum, state.initialPollResults, newBlocStats)));
    }
    // --- END: Check for Party Dissolution ---

    // --- BEGIN: Check for New Party Formation ---
    const currentCampaignWeek = campaignWeekAt(state.completedCampaignWeeks, nextPollNum);
    if (newBlocStats && newBlocStats.length > 0) {
      const formationResult = checkForNewPartyFormation(
        newBlocStats,
        activeCandidates,
        state.country,
        countryDataAfterTrend,
        votingDataRef,
        { mode, campaignWeek: currentCampaignWeek },
      );
      if (formationResult.newCandidate) {
        activeCandidates.push(formationResult.newCandidate);
        const { party, name } = formationResult.newCandidate;
        record('foundation', `${party} founded under ${name}`, [], [party]);
      }
      partyFormationNews.push(...formationResult.news.map((text, index) => newsItem(text, {
        category: 'formation', priority: index === 0 ? 'critical' : 'high',
        dateline: index === 0 ? formationResult.dateline : undefined,
        detail: index === 0 ? formationResult.detail : undefined,
      })));
    }
    // --- END: Check for New Party Formation ---

    // --- BEGIN: Check for Party Splits ---
    {
      const splitResult = checkForPartySplit(
        activeCandidates,
        state.pollingHistory,
        newPreviousResults,
        state.country,
        newBlocStats,
        countryDataAfterTrend,
        votingDataRef,
        { mode, campaignWeek: currentCampaignWeek },
      );
      const split = splitResult.splitInfo;
      const splitOldCandidate = split ? activeCandidates.find(party => party.party === split.oldParty) : undefined;
      if (split && !split.isBreakaway) {
        const predecessor = activeCandidates.find(party => party.party === split.oldParty)!;
        const successor = splitResult.candidates.find(party => party.party === split.successorParty)!;
        carryVoterAttachments(new Map([[predecessor.id, new Map([[successor.id, 0.7]])]]));
        if (splitOldCandidate) redirectVotes(splitOldCandidate.id, successor.id);
      }
      activeCandidates = splitResult.candidates;
      if (split) {
        recentPartySplit = { week: nextPollNum, parent: split.oldParty, parties: split.newParties };
        if (split.isBreakaway) record('breakaway', `${split.newParties[0]} breaks away from ${split.oldParty}`, [split.oldParty], split.newParties);
        else record('split', `${split.oldParty} splits into ${split.newParties.join(' and ')}`, [split.oldParty], split.newParties);
      }
      if (split && finalIncumbentGovernment.includes(split.oldParty)) {
        governmentShock += splitShock(governmentAtPoll, split.oldParty, state.previousPollResults, split.isBreakaway);
        if (!split.isBreakaway) {
          const names = new Map([[split.oldParty, split.successorParty]]);
          remapCoalition(names);
          finalIncumbentGovernment = successorGovernment(finalIncumbentGovernment, names);
          incumbentCabinet = successorCabinet(incumbentCabinet, names, finalIncumbentGovernment);
        }
      }
      if (split) {
        const detail = partySplitDetail(split.oldParty, newPreviousResults[split.oldParty],
          governmentAtPoll.includes(split.oldParty), split.isBreakaway);
        splitNews = splitResult.news.map((text, index) => newsItem(text, {
          category: 'split', priority: index === 0 ? 'critical' : 'high',
          detail: index === 0 ? detail : undefined,
        }));
      }
    }
    // --- END: Check for Party Splits ---

    // --- BEGIN: Check for Party Mergers ---
    {
      const mergerResult = checkForPartyMerger(
        activeCandidates,
        newPreviousResults,
        state.country,
        mode,
      );
      const merger = mergerResult.mergerInfo;
      const mergedSuccessor = merger ? mergerResult.candidates.find(party => party.party === merger.newParty) : undefined;
      const mergedOutIds = merger
        ? activeCandidates.filter(party => merger.oldParties.includes(party.party)).map(party => party.id)
        : [];
      if (merger) {
        const successor = mergerResult.candidates.find(party => party.party === merger.newParty)!;
        carryVoterAttachments(new Map(merger.oldParties.map((name, index) => [
          activeCandidates.find(party => party.party === name)!.id, new Map([[successor.id, index === 0 ? 0.85 : 0.55]])
        ])));
        const names = new Map(merger.oldParties.map(party => [party, merger.newParty]));
        remapCoalition(names);
        finalIncumbentGovernment = successorGovernment(finalIncumbentGovernment, names);
        incumbentCabinet = successorCabinet(incumbentCabinet, names, finalIncumbentGovernment);
      }
      activeCandidates = mergerResult.candidates;
      if (merger && mergedSuccessor) {
        for (const oldId of mergedOutIds) redirectVotes(oldId, mergedSuccessor.id);
      }
      if (merger) {
        const [first, second] = merger.oldParties;
        record('merger', `${first} and ${second} merge as ${merger.newParty}`, merger.oldParties, [merger.newParty]);
        const detail = partyMergerDetail(first, second, newPreviousResults);
        partyMergerNews.push(...mergerResult.news.map((text, index) => newsItem(text, {
          category: 'merger', priority: index === 0 ? 'high' : 'medium',
          detail: index === 0 ? detail : undefined,
        })));
      }
    }
    // --- END: Check for Party Mergers ---
  }

  // Presidential campaigns have no party mergers/splits/dissolutions; instead,
  // low-polling AI candidates can face pressure to stand down and withdraw.
  if (presidentialCampaign && nextPollNum < electionWeek) {
    const system = presidentialSystemForCountry(state.country);
    const withdrawal = checkForPresidentialWithdrawals(
      activeCandidates,
      state.pollingHistory,
      newPreviousResults,
      Math.random,
      presidentialWithdrawalOptionsForSystem(system),
    );
    const survivingIds = new Set(withdrawal.candidates.map(candidate => candidate.id));
    for (const removed of activeCandidates) {
      if (survivingIds.has(removed.id)) continue;
      redirectVotes(removed.id, null);
      const notice = withdrawal.notices.find(entry => entry.candidateId === removed.id && entry.withdrawn);
      if (notice?.endorsement) {
        carryVoterAttachments(new Map([[removed.id, new Map([[notice.endorsement.candidateId, 0.55]])]]));
      }
    }
    activeCandidates = withdrawal.candidates;
    for (const notice of withdrawal.notices) {
      presidentialWithdrawalNews.push(presidentialWithdrawalCoverage(
        notice, nextPollNum, state.initialPollResults, newBlocStats,
      ));
      if (notice.withdrawn) {
        presidentialWithdrawalRecords.push({
          candidateId: notice.candidateId,
          party: notice.party,
          leader: notice.leader,
          colour: notice.colour,
          week: nextPollNum,
          voteShare: notice.voteShare,
          lowPolls: notice.lowPolls,
          ...(notice.endorsement ? { endorsement: notice.endorsement } : {}),
        });
      }
    }
  }

  // --- END: Check for AI Leadership Changes ---

  // Re-map results to the post-lifecycle roster. Votes of a merged or split
  // party transfer to its successor; dissolved parties drop their ballots;
  // new parties enter with zero votes until the next poll.
  const finalCandidatesMap = new Map(activeCandidates.map(c => [c.id, c]));
  const voteTarget = (oldId: number): number | null =>
    voteTargets.has(oldId) ? voteTargets.get(oldId) ?? null : oldId;
  const mappedPollVotes = new Map<number, { votes: number; percentage: number }>();
  let mappedTotalVotes = 0;
  for (const result of newResults) {
    const targetId = voteTarget(result.candidate.id);
    if (targetId === null || !finalCandidatesMap.has(targetId)) continue;
    const current = mappedPollVotes.get(targetId) ?? { votes: 0, percentage: 0 };
    current.votes += result.votes;
    current.percentage += result.percentage;
    mappedPollVotes.set(targetId, current);
    mappedTotalVotes += result.votes;
  }
  const finalNewResults = activeCandidates.map(candidate => {
    const tally = mappedPollVotes.get(candidate.id);
    const votes = tally?.votes ?? 0;
    const percentage = mappedTotalVotes > 0 ? votes / mappedTotalVotes * 100 : 0;
    return { candidate, votes, percentage };
  });
  newPreviousResults = Object.fromEntries(finalNewResults.map(result => [result.candidate.party, result.percentage]));

  // Seat tallies are produced every week so coalition talks and the dot
  // parliament use the current seat projection, not only the final count.
  const mappedDistrictVotes = districtVotes?.map(tally => {
    const votes: Record<string, number> = {};
    for (const [oldId, value] of Object.entries(tally.votes)) {
      const targetId = voteTarget(Number(oldId));
      if (targetId === null || !finalCandidatesMap.has(targetId)) continue;
      const key = String(targetId);
      votes[key] = (votes[key] ?? 0) + value;
    }
    return {
      districtId: tally.districtId,
      votes,
      ...(voteTargets.size === 0 && tally.tacticalTransfers ? { tacticalTransfers: tally.tacticalTransfers } : {}),
    };
  });
  const districtResult = districtMode && districtConfig && mappedDistrictVotes
    ? allocateDistrictSeats(
        mode, districtConfig, mappedDistrictVotes, activeCandidates, undefined, districtAllocationOptions,
      )
    : undefined;

  // Calculate changes from previous poll
  const resultsWithChange = finalNewResults.map(result => ({
    ...result,
    change: result.percentage - (state.previousPollResults[result.candidate.party] ?? result.percentage),
    ...(districtResult ? {
      seats: districtResult.seatsByParty[String(result.candidate.id)] ?? 0,
      seatTotal: districtResult.totalSeats,
    } : {}),
  }));
  const resultsByCandidateId = new Map(resultsWithChange.map(result => [result.candidate.id, result]));

  // --- BEGIN: Party Polling Trends (Gaffes / Positive Events) ---
  const partyTrendItems: NewsItem[] = [];

  // We process ALL candidates (including player)
  activeCandidates.forEach(candidate => {
    // 1) Evaluate if they have an active PartyTrend
    if (candidate.trend && candidate.trend.weeksRemaining > 0) {
      candidate.trend.weeksRemaining -= 1;

      // Apply polling impact (using STANDING_CLAMP, plus gentle trust erosion during scandals)
      candidate.base_utility_modifier = Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, (candidate.base_utility_modifier || 0) + candidate.trend.weeklyEffect));
      if (candidate.trend.type === 'scandal') {
        candidate.trust = Math.max(-TRUST_CLAMP, (candidate.trust ?? 0) - 20);
      }

      // Every week of a trend has a 40% chance of generating a follow-up news story
      if (Math.random() < 0.4) {
        const templates = candidate.trend.type === 'scandal' ? ONGOING_SCANDAL_TEMPLATES : ONGOING_BOOST_TEMPLATES;
        const template = templates[Math.floor(Math.random() * templates.length)];
        const useLeaderName = Math.random() < 0.5;
        const newsText = substituteNewsVariables(
          template,
          {
            candidate_name: candidate.name,
            party: candidate.party,
            leader_name: useLeaderName ? candidate.name : candidate.party,
            topic: candidate.trend.topic
          },
          state.eventVariables,
          state.country
        );
        const result = resultsByCandidateId.get(candidate.id);
        partyTrendItems.push(newsItem(newsText, {
          priority: 'medium',
          category: candidate.trend.type === 'scandal' ? 'gaffe' : 'boost',
          detail: result
            ? `${candidate.party} ${result.percentage.toFixed(1)}% (${signed(result.change)} this week, ${candidate.trend.weeksRemaining}w of coverage left)`
            : undefined,
        }));
      }

      // Clear if finished
      if (candidate.trend.weeksRemaining <= 0) {
        candidate.trend = undefined;
      }
    } else {
      // 2) If no active trend, there is a chance to spawn a new one
      const candidateResult = resultsByCandidateId.get(candidate.id);
      const currentPolling = candidateResult ? candidateResult.percentage : 0;
      const currentSwing = candidateResult ? candidateResult.change : 0;

      if (Math.abs(currentSwing) < 0.3) {
        return; // Only show events if there is a polling shift to explain it
      }

      let eventProbability = 0.04;
      eventProbability += (currentPolling / 100) * 0.6;
      eventProbability += Math.abs(currentSwing) * 0.15; // the bigger the swing, the more likely an event

      if (Math.random() < eventProbability) {
        const isGaffe = currentSwing < 0;
        const templates = isGaffe ? GAFFE_TEMPLATES : POSITIVE_TEMPLATES;
        const template = templates[Math.floor(Math.random() * templates.length)];
        const useLeaderName = Math.random() < 0.5;
        const rawHeadline = substituteNewsVariables(
          template,
          {
            candidate_name: candidate.name,
            party: candidate.party,
            leader_name: useLeaderName ? candidate.name : candidate.party
          },
          state.eventVariables,
          state.country
        );

        // Announce the outbreak of the trend
        partyTrendItems.push(newsItem(`BREAKING: ${rawHeadline}`, {
          priority: 'high',
          category: isGaffe ? 'gaffe' : 'boost',
          detail: `${candidate.party} ${currentPolling.toFixed(1)}% (${signed(currentSwing)} this week) — the story is now running`,
        }));

        // Derive a "topic" from the headline (first 5 words) to reference later.
        const topic = rawHeadline.split(' ').slice(0, 5).join(' ') + '...';

        candidate.trend = {
          type: isGaffe ? 'scandal' : 'boost',
          duration: 2 + Math.floor(Math.random() * 3), // 2 to 4 weeks
          weeksRemaining: 2 + Math.floor(Math.random() * 3),
          // Scaled into standing units: a scandal is worth roughly half a point
          // of vote share over its run; a boost a little less.
          weeklyEffect: (isGaffe ? -(1 + Math.random() * 1.5) : (0.5 + Math.random() * 1.0)) * TREND_UTILITY_SCALE,
          topic: topic
        };

        // Apply first week's effect immediately
        candidate.trend.weeksRemaining -= 1;
        candidate.base_utility_modifier = Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, (candidate.base_utility_modifier || 0) + candidate.trend.weeklyEffect));
      }
    }
  });

  const DRIFT_WEEKS = 5;          // polls over which total shift is applied
  const DRIFT_TOTAL_MIN = 8;      // minimum total shift (points on axis) — reduced to be less dramatic
  const DRIFT_TOTAL_MAX = 18;     // maximum total shift — reduced to be less dramatic
  const positionShiftItems: NewsItem[] = [];

  /**
   * Picks a drift axis and direction for a non-player candidate.
   * ~85% of the time: targets the nearest promising growth bloc and closes
   * the biggest gap on a single axis (so a right-wing party drifts right toward
   * moderate-right blocs, never randomly jumping leftward).
   * ~15% of the time: random axis + gravity-toward-center (leadership mistake).
   */
  function chooseDriftTarget(
    candidate: (typeof activeCandidates)[0],
    blocs: NonNullable<typeof state.countryData.blocs>,
    candidateShares: Map<string, number> // blocId -> candidate's share in that bloc
  ): { axisKey: keyof PoliticalValues; direction: 1 | -1 } | null {
    // 15% chance: erratic leadership mistake — random axis, gravity-toward-center direction
    if (Math.random() < 0.15) {
      const axisKey = AXIS_KEYS[Math.floor(Math.random() * AXIS_KEYS.length)];
      const axisIndex = AXIS_KEYS.indexOf(axisKey);
      const currentValue = candidate.vals[axisIndex];
      const direction = (Math.random() < (0.5 - currentValue / 200)) ? 1 : -1;
      return { axisKey, direction };
    }

    // Score each bloc by growth potential:
    //   potential = weight * (1 - currentShare) — large blocs where we're weak
    // Filter out blocs that are too ideologically distant (no point chasing them)
    const MAX_VIABLE_DISTANCE = 120; // Euclidean distance threshold across all 7 axes

    let bestBloc: (typeof blocs)[0] | null = null;
    let bestScore = -Infinity;

    for (const bloc of blocs) {
      // Compute Euclidean distance between candidate and bloc center
      const dist = Math.sqrt(
        AXIS_KEYS.reduce((sum, key, i) => {
          const diff = candidate.vals[i] - bloc.center[key];
          return sum + diff * diff;
        }, 0)
      );
      if (dist > MAX_VIABLE_DISTANCE) continue;

      const share = candidateShares.get(bloc.id) ?? 50; // default 50% if unknown
      const potential = bloc.weight * (1 - share / 100);
      if (potential > bestScore) {
        bestScore = potential;
        bestBloc = bloc;
      }
    }

    if (!bestBloc) return null;

    // Among all axes, find the one with the largest gap to the target bloc's center.
    // Only consider axes where the gap is at least 3 points (meaningful movement).
    let bestAxisKey: keyof PoliticalValues | null = null;
    let bestGap = 2; // minimum threshold

    for (const key of AXIS_KEYS) {
      const axisIndex = AXIS_KEYS.indexOf(key);
      const gap = bestBloc.center[key] - candidate.vals[axisIndex];
      if (Math.abs(gap) > bestGap) {
        bestGap = Math.abs(gap);
        bestAxisKey = key;
      }
    }

    if (!bestAxisKey) return null;

    const axisIndex = AXIS_KEYS.indexOf(bestAxisKey);
    const targetValue = bestBloc.center[bestAxisKey];
    const direction = targetValue > candidate.vals[axisIndex] ? 1 : -1;
    return { axisKey: bestAxisKey, direction };
  }

  const nonPlayerCandidates = activeCandidates.filter(c => !c.is_player);
  const pollingBlocs = newBlocStats ?? [];
  const currentBlocs = observedBlocs(countryDataAfterTrend, pollingBlocs);
  nonPlayerCandidates.forEach(candidate => {
    const targetCandidate = activeCandidates.find(c => c.id === candidate.id);
    if (!targetCandidate) return;

    // 1) Tick any in-progress drift first
    if (targetCandidate.ideologyDrift && targetCandidate.ideologyDrift.weeksRemaining > 0) {
      const drift = targetCandidate.ideologyDrift;
      drift.weeksRemaining -= 1;
      drift.axisIndex = AXIS_KEYS.indexOf(drift.axisKey); // safety: ensure index in sync
      targetCandidate.vals[drift.axisIndex] = Math.max(
        -100,
        Math.min(100, targetCandidate.vals[drift.axisIndex] + drift.weeklyShift)
      );

      const isPositiveDrift = drift.weeklyShift > 0;
      const useLeaderName = Math.random() < 0.5;

      const driftTotal = drift.weeklyShift * drift.totalWeeks;
      const driftDetail = `${candidate.party}: ${AXIS_LABELS[drift.axisKey]} now ${Math.round(targetCandidate.vals[drift.axisIndex])} (${signed(driftTotal)} over ${drift.totalWeeks}w)`;

      // Clear drift once complete
      if (drift.weeksRemaining <= 0) {
        targetCandidate.ideologyDrift = undefined;

        // A platform change is only reported as one when the party actually moved
        // a meaningful distance. Small adjustments stay quiet.
        if (Math.abs(driftTotal) >= POSITION_SHIFT_MIN_AXIS_DELTA) {
          const completionTemplates = IDEOLOGY_DRIFT_COMPLETE_TEMPLATES[drift.axisKey];
          const completionArray = isPositiveDrift ? completionTemplates.positive : completionTemplates.negative;
          const completionTemplate = completionArray[Math.floor(Math.random() * completionArray.length)];
          positionShiftItems.push(newsItem(substituteNewsVariables(
            completionTemplate,
            {
              candidate_name: candidate.name,
              party: candidate.party,
              leader_name: useLeaderName ? candidate.name : candidate.party
            },
            state.eventVariables,
            state.country
          ), {
            priority: 'high',
            category: 'drift',
            detail: driftDetail,
          }));
        }
      } else {
        // ~40% chance each mid-drift week to generate a follow-up "still shifting" story
        if (Math.random() < 0.4) {
          const ongoingTemplates = IDEOLOGY_DRIFT_ONGOING_TEMPLATES[drift.axisKey];
          const ongoingArray = isPositiveDrift ? ongoingTemplates.positive : ongoingTemplates.negative;
          const ongoingTemplate = ongoingArray[Math.floor(Math.random() * ongoingArray.length)];
          positionShiftItems.push(newsItem(substituteNewsVariables(
            ongoingTemplate,
            {
              candidate_name: candidate.name,
              party: candidate.party,
              leader_name: useLeaderName ? candidate.name : candidate.party
            },
            state.eventVariables,
            state.country
          ), {
            priority: 'medium',
            category: 'drift',
            detail: driftDetail,
          }));
        }
      }

      return; // don't evaluate a new drift while one is active
    }

    if (targetCandidate.eventDrifts?.length) return;

    // 2) Decide whether to commit a new drift this poll.
    //    Probability is deliberately low — big ideological moves are rare.
    const candidateResult = resultsByCandidateId.get(candidate.id);
    if (!candidateResult) return;
    const currentPolling = candidateResult.percentage;
    const currentSwing = candidateResult.change;

    // Base 2%, scaled slightly by size and swing — max ~12% in dramatic circumstances
    let driftProbability = 0.02;
    driftProbability += (currentPolling / 100) * 0.06;
    if (Math.abs(currentSwing) > 2.0) driftProbability += 0.04;

    // Parties genuinely have to adapt: the further a party sits from the public
    // mood, the more likely it is to shift its platform toward it.
    const mood = countryDataAfterTrend.vals;
    const mismatch = AXIS_KEYS.reduce(
      (sum, key, i) => sum + Math.abs(targetCandidate.vals[i] - mood[key]),
      0
    ) / AXIS_KEYS.length;
    driftProbability += Math.min(0.10, mismatch / ADAPTATION_MISMATCH_DIVISOR);

    if (Math.random() < driftProbability) {
      const candidateBlocShares = new Map(pollingBlocs.map(stats => [stats.blocId, stats.percentages[candidate.party] ?? 0]));
      const driftTarget = currentBlocs.length > 0
        ? chooseDriftTarget(targetCandidate, currentBlocs, candidateBlocShares)
        : null;

      // If no viable target found (e.g. party already close to all blocs), skip this cycle
      if (!driftTarget) return;

      const { axisKey: axisToShift, direction } = driftTarget;
      const axisIndex = AXIS_KEYS.indexOf(axisToShift);

      // Clamp total shift so it doesn't overshoot the target bloc's center value
      // (prevents a party from blowing past its intended destination)
      let totalShift = (DRIFT_TOTAL_MIN + Math.random() * (DRIFT_TOTAL_MAX - DRIFT_TOTAL_MIN)) * direction;
      const currentVal = targetCandidate.vals[axisIndex];
      if (direction > 0 && currentVal + totalShift > 100) totalShift = 100 - currentVal;
      if (direction < 0 && currentVal + totalShift < -100) totalShift = -100 - currentVal;

      const weeklyShift = totalShift / DRIFT_WEEKS;

      // Commit the drift — first week applied immediately
      targetCandidate.ideologyDrift = {
        axisKey: axisToShift,
        axisIndex,
        weeklyShift,
        weeksRemaining: DRIFT_WEEKS - 1, // already applying week 1 now
        totalWeeks: DRIFT_WEEKS,
      };
      targetCandidate.vals[axisIndex] = Math.max(
        -100,
        Math.min(100, targetCandidate.vals[axisIndex] + weeklyShift)
      );

      // Generate news on the poll that kicks off the drift
      const isPositiveShift = direction > 0;
      const templates = POSITION_SHIFT_TEMPLATES[axisToShift];
      const templateArray = isPositiveShift ? templates.positive : templates.negative;
      const template = templateArray[Math.floor(Math.random() * templateArray.length)];
      const useLeaderName = Math.random() < 0.5;
      const newsText = substituteNewsVariables(
        template,
        {
          candidate_name: candidate.name,
          party: candidate.party,
          leader_name: useLeaderName ? candidate.name : candidate.party
        },
        state.eventVariables,
        state.country
      );
      positionShiftItems.push(newsItem(newsText, {
        priority: 'high',
        category: 'drift',
        detail: `${candidate.party}: ${AXIS_LABELS[axisToShift]} ${Math.round(currentVal)} → ${Math.round(currentVal + totalShift)} over ${DRIFT_WEEKS}w`,
      }));
    }
  });
  // --- END: Gradual ideology drift for non-player parties ---

  // Calculate post-election stats if this is the final poll
  let postElectionStats: PostElectionStats | undefined = undefined;
  if (nextPollNum >= electionWeek) {
    // Compute voter transfers from initial poll to final poll
    const rawTransfers = getVoterTransferMatrix(activeCandidates);
    // Keep all transfers >=1% of the from-party's own voters (includes Not Voting on both sides)
    const significantTransfers = rawTransfers.filter(
      t => t.percentage >= 1.0
    );
    postElectionStats = calculatePostElectionStats(
      resultsWithChange,
      state.initialPollResults,
      state.initialBlocStats,
      newBlocStats
    );
    if (postElectionStats) {
      postElectionStats.voterTransfers = significantTransfers;
    }
  }

  // Add current bloc stats to history
  const updatedBlocStatsHistory = [...(state.blocStatsHistory || [])];
  if (newBlocStats) {
    updatedBlocStatsHistory.push(newBlocStats);
  }

  // Produce a new candidates array with fresh `vals` references so that React's
  // reference-equality check detects the per-poll ideology changes (drift, bloc
  // targeting, etc.) and re-renders components like IdeologyScatterPlot.
  const freshCandidates = activeCandidates.map(c => {
    const measured = resultsByCandidateId.get(c.id);
    const measuredShare = measured?.candidate.party === c.party ? measured.percentage : undefined;
    const baseline = c.leadershipBaseline ?? state.initialPollResults[c.party];
    return {
      ...c,
      vals: [...c.vals],
      poll_percentage: measuredShare ?? c.poll_percentage,
      eventDrifts: c.eventDrifts ? c.eventDrifts.map(d => ({ ...d })) : undefined,
      leaderCooldown: c.leaderCooldown ? Math.max(0, c.leaderCooldown - 1) : 0,
      leadershipBaseline: baseline === undefined || (baseline < 1 && (measuredShare ?? 0) >= 1)
        ? measuredShare : c.leadershipBaseline,
    };
  });

  const syncedPlayerCandidate = freshCandidates.find(c => c.is_player) ?? candidates.find(c => c.is_player) ?? state.playerCandidate;


  // ─── Role and government approval ─────────────────────────────────────────
  let cabinetState: GameState = {
    ...state, currentPoll: nextPollNum, candidates: freshCandidates, pollResults: resultsWithChange,
    incumbentGovernment: finalIncumbentGovernment, incumbentCabinet, governmentMandate, coalitionTension, confidenceSupport,
    governingPriority: activePriority,
  };
  let govPartiesLive = getGovernmentParties(cabinetState);
  const canReviewCoalition = !presidentialCampaign && !state.governmentCollapse && nextPollNum < electionWeek;
  confidenceSupport = confidenceSupport.filter(party => !govPartiesLive.includes(party)
    && freshCandidates.some(candidate => candidate.party === party));
  cabinetState = { ...cabinetState, confidenceSupport };
  const stability = canReviewCoalition ? reviewCoalition(cabinetState, state.candidates) : undefined;
  const previousApproval = state.governmentApproval ?? APPROVAL_START;
  let weeksInGovernment = govPartiesLive.length ? (state.weeksInGovernment ?? 0) + 1 : 0;
  const consecutiveLeadWeeks = govPartiesLive.length
    ? (state.consecutiveLeadWeeks ?? state.weeksInGovernment ?? 0) + 1
    : (state.consecutiveLeadWeeks ?? 0);
  const currentReturningBounce = state.returningGovernmentBounce ?? 0;
  const returningGovernmentBounce = govPartiesLive.length ? Math.max(0, currentReturningBounce - 1) : 0;
  const govCurrentPollShare = govPartiesLive.reduce((sum, party) => sum + (newPreviousResults[party] ?? 0), 0);
  const govBaselinePollShare = govPartiesLive.reduce((sum, party) => sum + (state.initialPollResults[party] ?? 0), 0);
  const evolved = govPartiesLive.length
    ? evolveApproval(
        previousApproval,
        weeksInGovernment,
        activeTrends.length,
        Math.random,
        nextFundamentals,
        {
          consecutiveLeadWeeks,
          returningBounce: currentReturningBounce,
          ...(govBaselinePollShare >= 5 ? { pollingGap: { currentShare: govCurrentPollShare, baselineShare: govBaselinePollShare } } : {}),
        },
      ).approval
    : previousApproval;
  const turmoil = applyGovernmentShock(evolved, governmentShock + (stability?.shock ?? 0));
  cabinetState = { ...cabinetState, governmentApproval: turmoil.approval, governmentShockThisWeek: turmoil.governmentShockThisWeek,
    coalitionTension: stability?.tension ?? coalitionTension };
  const threatenedParty = stability?.brink;
  const coalitionEvent = threatenedParty && threatenedParty === syncedPlayerCandidate?.party && !playerCrisisEvent
    ? coalitionExitEvent(threatenedParty, govPartiesLive[0]) : null;
  const outsideBackingLost = canReviewCoalition && (state.confidenceSupport?.length ?? 0) > 0
    && mandateShare(governmentMandate, [...govPartiesLive, ...confidenceSupport]) <= MAJORITY_THRESHOLD;
  const departure = !outsideBackingLost && threatenedParty && threatenedParty !== syncedPlayerCandidate?.party
    ? leaveCoalition(cabinetState, threatenedParty) : undefined;
  const coalitionCollapse = outsideBackingLost ? collapseAfterWalkout(cabinetState)
    : departure?.state.governmentCollapse ? departure.state : undefined;
  cabinetState = coalitionCollapse ?? departure?.state ?? cabinetState;
  finalIncumbentGovernment = govPartiesLive = getGovernmentParties(cabinetState);
  incumbentCabinet = cabinetState.incumbentCabinet;
  const hasGovernment = govPartiesLive.length > 0;
  let playerRole = getPlayerRole({ ...cabinetState, playerCandidate: syncedPlayerCandidate });
  const governmentApproval = cabinetState.governmentApproval ?? previousApproval;
  const governmentShockThisWeek = cabinetState.governmentShockThisWeek ?? 0;
  const roleItems: NewsItem[] = [];

  if (hasGovernment) {
    const pressure = governmentPressureNews(previousApproval, governmentApproval, govPartiesLive[0], nextPollNum);
    if (pressure) {
      roleItems.push(pressure);
    } else if (approvalBand(previousApproval) !== approvalBand(governmentApproval)) {
      const approvalDelta = governmentApproval - previousApproval;
      const rising = approvalDelta > 0;
      const pool = rising ? APPROVAL_TEMPLATES.rising : APPROVAL_TEMPLATES.falling;
      const template = pool[Math.floor(Math.random() * pool.length)];
      const headline = substituteNewsVariables(template, {
        gov_party: govPartiesLive[0],
        approval: `${Math.round(governmentApproval)}%`,
        deltaAbs: Math.abs(approvalDelta).toFixed(1),
      }, state.eventVariables, state.country);
      roleItems.push(newsItem(headline, {
        priority: 'medium',
        category: 'government',
        role: playerRole,
        detail: consecutiveLeadWeeks > weeksInGovernment
          ? `Approval ${Math.round(previousApproval)}% → ${Math.round(governmentApproval)}% (${signed(approvalDelta)}) · ${weeksInGovernment}w this term (${consecutiveLeadWeeks}w total)`
          : `Approval ${Math.round(previousApproval)}% → ${Math.round(governmentApproval)}% (${signed(approvalDelta)}) · ${weeksInGovernment}w in office`,
      }));
    }
  }

  const shareAtPoll = governmentShareAtPoll(resultsWithChange, govPartiesLive);
  const originalLead = state.incumbentGovernment?.[0];
  const formerLead = originalLead && (partyChange?.names.get(originalLead) ?? originalLead);
  const confidence = checkGovernmentConfidence({
    week: nextPollNum,
    approval: governmentApproval,
    voteShare: shareAtPoll,
    previousLowPolls: state.lowConfidencePolls ?? 0,
    hasGovernment: hasGovernment && !presidentialCampaign && !state.governmentCollapse && !state.snapElection && nextPollNum < electionWeek,
    governmentVacated: !presidentialCampaign && !state.governmentCollapse && nextPollNum < electionWeek
      && (formerLead ? !governmentAtPoll.includes(formerLead) : !hasGovernment && nextPollNum > 2),
  });
  const scheduledElection = confidence.collapse
    ? confidence.collapse.reason === 'confidence-lost'
      ? scheduleConfidenceElection(cabinetState, nextPollNum)
      : state.snapElection
    : state.snapElection;
  const earlyElection = scheduledElection ?? (headResignation && hasGovernment
    ? scheduleSnapElection({ ...state, currentPoll: nextPollNum, weeksInGovernment }, headResignation, governmentApproval)
    : undefined);
  const caretaker = coalitionCollapse ?? (confidence.collapse || (headResignation && earlyElection)
    ? enterCaretaker({ ...cabinetState, snapElection: earlyElection },
      confidence.collapse ?? { week: nextPollNum, reason: 'government-collapse' }) : undefined);
  if (caretaker) {
    finalIncumbentGovernment = govPartiesLive = [];
    incumbentCabinet = undefined;
    playerRole = 'challenger';
    weeksInGovernment = 0;
    playerCrisisEvent = null;
    roleItems.length = 0;
  }
  const nextCabinetTenures = govPartiesLive.length
    ? advanceCabinetTenures(govPartiesLive, cabinetTenuresAtPoll, 0)
    : undefined;
  const head = freshCandidates.find(party => party.party === govPartiesLive[0]);
  const seatResultsTotal = resultsWithChange.find(result => typeof result.seatTotal === 'number' && result.seatTotal > 0)?.seatTotal
    ?? resultsWithChange.reduce((sum, result) => sum + (result.seats ?? 0), 0);
  const baselineSeats = state.sittingParliament?.totalSeats ?? 0;
  const seatShareOf = (seatsByParty: Record<string, number> | undefined, parties: readonly string[], chamberSeats?: number) => {
    const total = chamberSeats && chamberSeats > 0
      ? chamberSeats
      : Object.values(seatsByParty ?? {}).reduce((sum, seats) => sum + seats, 0);
    return total > 0 ? parties.reduce((sum, party) => sum + (seatsByParty?.[party] ?? 0), 0) / total * 100 : 0;
  };
  const currentHeadResult = head ? resultsWithChange.find(result => result.candidate.party === head.party) : undefined;
  const currentMandateShare = districtMode
    ? seatResultsTotal > 0
      ? govPartiesLive.reduce((sum, party) => sum + (resultsWithChange.find(result => result.candidate.party === party)?.seats ?? 0), 0) / seatResultsTotal * 100
      : 0
    : governmentShareAtPoll(resultsWithChange, govPartiesLive);
  const openingMandateShare = districtMode
    ? baselineSeats > 0 ? seatShareOf(state.sittingParliament?.seatsByParty, govPartiesLive, baselineSeats) : 0
    : govPartiesLive.reduce((total, party) => total + (state.initialPollResults[party] ?? 0), 0);
  const mandateLeadShare = districtMode
    ? seatResultsTotal > 0 ? (currentHeadResult?.seats ?? 0) / seatResultsTotal * 100 : 0
    : head ? newPreviousResults[head.party] ?? 0 : 0;
  const openingLeadShare = districtMode
    ? baselineSeats > 0 && head ? (state.sittingParliament?.seatsByParty[head.party] ?? 0) / baselineSeats * 100 : 0
    : head ? state.initialPollResults[head.party] ?? 0 : 0;
  const mandateElection = !earlyElection && !confidence.collapse && !headResignation && !partyChange && head && !head.is_player
    && govPartiesLive.every(party => Object.hasOwn(state.initialPollResults, party) && Object.hasOwn(newPreviousResults, party))
    ? considerMandateElection({ ...state, currentPoll: nextPollNum, weeksInGovernment },
      { party: head.party, leader: head.name }, {
        approval: governmentApproval,
        share: currentMandateShare,
        openingShare: openingMandateShare,
        leadShare: mandateLeadShare,
        openingLeadShare,
      }) : undefined;
  const snapElection = caretaker?.snapElection ?? earlyElection ?? mandateElection;
  const lastMandateCallWeek = mandateElection ? campaignWeekAt(state.completedCampaignWeeks, mandateElection.calledWeek) : state.lastMandateCallWeek;
  const finalPoll = getElectionWeek({ totalPolls: state.totalPolls, snapElection });
  const pollingSnapshot: GameState['pollingHistory'][number] = {
    week: nextPollNum,
    partyColours: Object.fromEntries(newResults.map(({ candidate }) => [candidate.party, candidate.colour])),
    percentages: { ...newPreviousResults },
    playerPartyChange: partyChange?.history,
    ...(presidentialWithdrawalRecords.length ? { withdrawals: presidentialWithdrawalRecords } : {}),
  };
  const pollingHistory = [...state.pollingHistory, pollingSnapshot];
  const partyPolitics = !presidentialCampaign && !coalitionEvent && !partyChange && nextPollNum < finalPoll ? openPlayerPartyPolitics({
    ...state, candidates: freshCandidates, playerCandidate: syncedPlayerCandidate, currentPoll: nextPollNum,
    pollingHistory, previousPollResults: newPreviousResults, blocStats: newBlocStats, countryData: countryDataAfterTrend,
    votingData: votingDataRef,
    incumbentGovernment: finalIncumbentGovernment, incumbentCabinet, snapElection,
    governmentCollapse: caretaker?.governmentCollapse ?? state.governmentCollapse, playerPartyPolitics: partyStep.politics,
    pendingEventContext: playerCrisisEvent ? { source: 'crisis' } : null,
  }, state, !playerCrisisEvent) : undefined;
  const factionEvent = partyPolitics?.event;

  // ─── Developing stories ───────────────────────────────────────────────────
  const storyDefinitions = getStoryDeck();
  const previousTurnout = new Map(state.blocStats?.map(bloc => [bloc.blocId, bloc.turnout]));
  const turnoutDrops = (newBlocStats ?? []).map(bloc => ({
    name: bloc.blocName,
    drop: (previousTurnout.get(bloc.blocId) ?? bloc.turnout) - bloc.turnout,
    weight: bloc.weight,
  })).filter(bloc => bloc.weight >= 0.03 && bloc.drop >= 0.025)
    .sort((a, b) => b.drop - a.drop);
  const turnout = turnoutDrops[0];
  const governmentPartyShare = (party: string) => {
    if (!districtMode) return newPreviousResults[party] ?? 0;
    return seatResultsTotal > 0
      ? (resultsWithChange.find(result => result.candidate.party === party)?.seats ?? 0) / seatResultsTotal * 100
      : 0;
  };
  const governmentSupport = govPartiesLive.reduce((total, party) => total + governmentPartyShare(party), 0);
  const pivotalPartner = governmentSupport > 50
    ? govPartiesLive.slice(1).find(party => governmentSupport - governmentPartyShare(party) <= 50)
    : undefined;
  let recentStoryPlaces = state.recentStoryPlaces ?? [];
  // Leave one poll free of ordinary decisions. Urgent political events retain priority.
  const newsDecisionAllowed = !state.lastDecisionWeek || nextPollNum > state.lastDecisionWeek + 1;
  const storyContext: StoryContext = {
    recentPlaces: recentStoryPlaces,
    facts: {
      ...(recentPartySplit ? { split_parent: recentPartySplit.parent, split_parties: recentPartySplit.parties.join(' and ') } : {}),
      pivotal_partner: pivotalPartner,
      ...(turnout ? { turnout_bloc: turnout.name, turnout_drop: (turnout.drop * 100).toFixed(1) } : {}),
    },
    week: nextPollNum,
    country: state.country,
    eventVariables: state.eventVariables,
    playerParty: syncedPlayerCandidate?.party ?? '',
    playerName: syncedPlayerCandidate?.name ?? '',
    leadParty: govPartiesLive[0] ?? null,
    govParties: govPartiesLive,
    leadTitle: leaderTitle,
    leadName: head?.name,
    approval: govPartiesLive.length ? governmentApproval : undefined,
    allowClimax: newsDecisionAllowed && !playerCrisisEvent && !coalitionEvent && !factionEvent && !caretaker,
  };

  const isCampaignWeek = nextPollNum < finalPoll;
  const storyTick = storyDefinitions.length > 0 && isCampaignWeek
    ? tickStories(state.activeStories ?? [], storyDefinitions, storyContext)
    : { stories: [...(state.activeStories ?? [])], items: [] as NewsItem[], climax: null as { story: RunningStory; event: Event } | null };

  let activeStories = storyTick.stories;
  let storyItems = storyTick.items;
  const storyClimax = storyTick.climax;

  let nextStoryPoll = state.nextStoryPoll ?? null;
  let recentStoryIds = state.recentStoryIds ?? [];
  if (
    storyDefinitions.length > 0 &&
    isCampaignWeek &&
    nextStoryPoll !== null &&
    nextPollNum >= nextStoryPoll &&
    nextPollNum <= finalPoll - 3 &&
    activeStories.length < MAX_ACTIVE_STORIES
  ) {
    const definition = pickStoryDefinition(storyDefinitions, {
      role: playerRole,
      country: state.country,
      facts: storyContext.facts,
      govParties: govPartiesLive,
      recentIds: recentStoryIds,
      trendAxes: [...activeTrends.map(trend => trend.valueKey), ...(activeAgendaFocus ? [activeAgendaFocus.axis] : [])],
      ambientSignals,
    });
    if (definition) {
      const started = startStory(definition, storyContext);
      activeStories = [...activeStories, started.story];
      storyItems = [...storyItems, ...started.items];
      recentStoryIds = [definition.id, ...recentStoryIds].slice(0, 8);
      const city = started.story.variables.city;
      if (city) recentStoryPlaces = [city, ...recentStoryPlaces.filter(place => place !== city)].slice(0, 6);
      nextStoryPoll = nextPollNum + storyGap();
    } else {
      // Nothing eligible — try again next week rather than stalling for a full interval.
      nextStoryPoll = nextPollNum + 1;
    }
  }

  // ─── This week's decision ─────────────────────────────────────────────────
  let pendingPlayerEvent: Event | null = isCampaignWeek ? playerCrisisEvent ?? (!caretaker ? coalitionEvent : null) ?? factionEvent ?? null : null;
  if (pendingPlayerEvent?.choices.some(choice => choice.internalAction?.type === 'STAY_LEADER')
    && syncedPlayerCandidate?.party === govPartiesLive[0]
    && canScheduleEarlyElection({ ...state, currentPoll: nextPollNum, snapElection })) {
    pendingPlayerEvent = {
      ...pendingPlayerEvent,
      choices: [...pendingPlayerEvent.choices, {
        text: 'Hold a snap election instead.',
        effect: {},
        boost: 0,
        internalAction: { type: 'CALL_SNAP_ELECTION' },
      }],
    };
  }
  let pendingEventContext: PendingEventContext | null = null;
  const eventItems: NewsItem[] = [];
  const recentEventTitles = [...(state.recentEventTitles ?? [])];
  const activeTrendAxes = new Set([
    ...activeTrends.map(trend => trend.valueKey),
    ...(activeAgendaFocus ? [activeAgendaFocus.axis] : []),
  ]);
  const pickDeckEvent = (trendWeight: number) => {
    const deck = getEventDeck().filter(event => eventEligibleForRole(event, playerRole) && matchesCampaignSetting(event, state.country));
    const unused = deck.filter(event => !recentEventTitles.includes(event.title));
    const pool = unused.length > 0 ? unused : deck;
    const weights = pool.map(event =>
      event.categories?.some(category => activeTrendAxes.has(category)) ? trendWeight : 1
    );
    return pickWeighted(pool, weights);
  };
  const renderDeckEvent = (event: Event) => instantiateEvent(event, state.eventVariables, state.country, {
    gov_party: govPartiesLive[0] ?? 'the government',
  });

  if (pendingPlayerEvent) {
    pendingEventContext = pendingPlayerEvent === coalitionEvent ? { source: 'coalition' } : factionEvent && partyPolitics
      ? { source: 'faction', paperName: getPaperAssignment(state.eventVariables, state.country, partyPolitics.news.id).name }
      : { source: 'crisis' };
  } else if (storyClimax) {
    const junior = storyClimax.story.variables.junior_partner;
    pendingPlayerEvent = storyClimax.story.definitionId === 'coalition_fracture'
      && junior === syncedPlayerCandidate?.party && govPartiesLive.slice(1).includes(junior)
      ? coalitionExitEvent(junior, govPartiesLive[0]) : storyClimax.event;
    const climaxItems = storyItems.filter(item => item.storyId === storyClimax.story.id);
    pendingEventContext = {
      source: 'story',
      storyId: storyClimax.story.id,
      storyTitle: storyClimax.story.title,
      storyWeek: nextPollNum - storyClimax.story.startWeek + 1,
      storyTotalWeeks: Math.max(storyClimax.story.endWeek - storyClimax.story.startWeek + 1, 1),
      paperName: climaxItems[0]?.paperName,
      // The story so far, excluding the beat printed this week (the cards above
      // already show it).
      headlines: (() => {
        const coverage = storyClimax.story.coverage ?? [];
        const prior = coverage.slice(0, -2);
        return (prior.length >= 2 ? prior : coverage).slice(-4);
      })(),
    };
  } else if (newsDecisionAllowed && isCampaignWeek && !caretaker) {
    const weeksSinceEvent = nextPollNum - (state.lastEventWeek ?? -99);
    if (weeksSinceEvent >= STANDALONE_EVENT_INTERVAL && Math.random() < STANDALONE_EVENT_CHANCE) {
      const chosen = pickDeckEvent(8);
      if (chosen) {
        recentEventTitles.push(chosen.title);
        const instantiated = renderDeckEvent(chosen);
        pendingPlayerEvent = instantiated;
        const coverage = buildEventCoverage(instantiated, {
          eventVariables: state.eventVariables,
          country: state.country,
          role: playerRole,
          seed: instantiated.title,
          detail: playerRole === 'government'
            ? 'A decision that lands on the government this week.'
            : playerRole === 'opposition'
              ? 'A decision the opposition can turn into pressure this week.'
              : 'A decision on the campaign trail this week.',
        });
        eventItems.push(...coverage);
        pendingEventContext = {
          source: 'random',
          paperName: coverage[0]?.paperName,
        };
      }
    }
  }

  // ─── Quiet-week coverage ──────────────────────────────────────────────────
  const ambientEvent = isCampaignWeek && !caretaker && !pendingPlayerEvent && Math.random() < AMBIENT_EVENT_CHANCE
    ? pickDeckEvent(4)
    : null;
  const ambientItem = ambientEvent ? buildAmbientEventCoverage(renderDeckEvent(ambientEvent)) : null;

  // ─── The week's feed ──────────────────────────────────────────────────────
  const byShare = [...resultsWithChange].sort(comparePollResults);
  const polling = buildPollingCoverage({
    results: byShare,
    incumbentParties: govPartiesLive,
    eventVariables: state.eventVariables,
    country: state.country,
    leaderTitle,
    week: campaignWeekAt(state.completedCampaignWeeks, nextPollNum),
    blocStats: newBlocStats,
    history: state,
    changedParties: partyChange?.history.successors,
    presidential: presidentialCampaign,
  });
  // Standings lines are a last resort: the newsroom only uses them to top the
  // feed up to a readable length, so a quiet week still reads as a briefing.
  const standingsItems: NewsItem[] = byShare.slice(0, 2).map((result, index) => newsItem(
    index === 0
      ? `${result.candidate.party} leads the national poll on ${result.percentage.toFixed(1)}%`
      : `${result.candidate.party} ranks second in the national poll on ${result.percentage.toFixed(1)}%`,
    {
      priority: 'low',
      category: 'polling',
      detail: pollingDetail(result, newBlocStats),
    }
  ));

  const trendItems = globalTrendNews.slice(0, 1).map(text =>
    newsItem(text, { priority: 'high', category: 'trend' })
  );

  const outcomeItems = storyItems.filter(item => item.category === 'outcome');
  const storyHeadlineItems = storyItems.filter(item => item.category !== 'outcome');

  const electionNews = caretaker ? governmentCollapseAnnouncement(caretaker)
    : snapElection?.calledWeek === nextPollNum ? snapElectionAnnouncement(snapElection, leaderTitle, state.completedCampaignWeeks) : undefined;

  const retirement = state.plannedLeaderRetirement;
  const retiringLeaderStillInParty = retirement && freshCandidates.some(candidate =>
    candidate.id === retirement.partyId && candidate.name === retirement.leader && !candidate.is_player);
  const newRetirement = !retirement && !snapElection && !caretaker && !state.governmentCollapse
    ? planLeaderRetirement(state, head, nextPollNum) : undefined;
  const retirementNews = newRetirement && head ? newsItem(`${leaderTitle} ${head.name} announces retirement after the election`, {
    id: `leader-retirement:${state.campaignTerm ?? 1}:${head.id}`, priority: 'critical', category: 'leadership',
    detail: `${head.name} will lead ${head.party} into the election and hand over the party leadership when the next government is formed.`,
  }) : undefined;

  const localPaused = !isCampaignWeek || !!snapElection || !!(caretaker?.governmentCollapse ?? state.governmentCollapse);
  const local = advanceLocalElections({
    ...state, currentPoll: nextPollNum, candidates: freshCandidates, playerCandidate: syncedPlayerCandidate,
    pollResults: resultsWithChange, blocStats: newBlocStats,
    regionalEffects: decayedRegionalEffects,
    localElections: partyChange ? successorLocalAffiliations(state.localElections, state.candidates, freshCandidates, partyChange.names)
      : state.localElections,
  }, state.totalPolls < 8 || finalPoll - nextPollNum > 3, localPaused,
  Boolean(state.snapElection || state.governmentCollapse));

  const overtakeItems = buildOvertakeItems(
    byShare, state.previousPollResults, state.eventVariables, state.country, presidentialCampaign,
  );
  const fundamentalsNews = hasGovernment && !caretaker && !presidentialCampaign
    ? fundamentalsCrossingNews(previousFundamentals, nextFundamentals, nextPollNum, govPartiesLive[0], head?.name)
    : [];

  const sortedPoliticalNews = buildWeeklyFeed({
    country: state.country,
    eventVariables: state.eventVariables,
    week: nextPollNum,
    priority: [
      ...(presidentialCampaign ? overtakeItems : []),
      ...(electionNews ? [electionNews] : []),
      ...(departure ? [departure.item] : []),
      ...(retirementNews ? [retirementNews] : []),
      ...fundamentalsNews,
      ...polling.trends.map(trend => trend.item),
      ...(policyNews ? [policyNews] : []),
      ...contrastStep.news,
      ...aiPolicies.news,
      ...(local.news ? [local.news] : []),
      ...partyStep.news,
      ...partyFormationNews,
      ...(partyPolitics?.news ? [partyPolitics.news] : []),
      ...(state.pendingNews ?? []).map(item => ({ ...item })),
      ...splitNews,
      ...partyMergerNews,
      ...leadershipNews.map(text => newsItem(text, { priority: 'critical', category: 'leadership' })),
      ...partyDissolutionNews,
      ...presidentialWithdrawalNews,
      ...polling.weekly.filter(item => item.priority === 'high'),
    ],
    event: eventItems,
    outcome: [
      ...outcomeItems,
      ...state.playerEventNews.map(text => newsItem(text, { priority: 'high', category: 'event' })),
    ],
    story: storyHeadlineItems,
    role: [
      ...roleItems,
      ...(aiPriorityNews ? [aiPriorityNews] : []),
    ],
    polling: [
      ...polling.weekly.filter(item => item.priority !== 'high'),
      ...(presidentialCampaign ? [] : overtakeItems),
    ],
    trend: trendItems,
    ambient: ambientItem ? [ambientItem] : [],
    fallback: standingsItems,
  });
  const publishedTrends = isCampaignWeek ? polling.trends.filter(({ item }) => sortedPoliticalNews.includes(item)) : [];
  if (publishedTrends.length) {
    pollingSnapshot.reportedPollingTrends = Object.fromEntries(publishedTrends.map(({ id, direction }) => [id, direction]));
  }
  if (ambientEvent && ambientItem && sortedPoliticalNews.includes(ambientItem)) {
    recentEventTitles.push(ambientEvent.title);
  }

  const polledState: GameState = {
    ...state,
    politicalEvents: events.length ? [...(state.politicalEvents ?? []), ...events] : state.politicalEvents,
    candidates: local.state.candidates,
    playerCandidate: local.state.playerCandidate,
    localElections: local.state.localElections,
    fundamentals: nextFundamentals,
    fundamentalsModifiers: nextFundamentalsModifiers,
    previousFundamentals,
    governingPriority: hasGovernment ? activePriority : 'balanced',
    noConfidenceCooldown: Math.max(0, (state.noConfidenceCooldown ?? 0) - 1),
    regionalEffects: local.state.regionalEffects,
    regionalFocus: nextRegionalFocus,
    agendaCampaign: agendaStep.agendaCampaign,
    agendaCooldown: agendaStep.agendaCooldown,
    contrastCampaign: reconcileContrastCampaign(contrastStep.contrastCampaign, local.state.candidates, voteTargets),
    contrastCooldown: contrastStep.contrastCooldown,
    currentPoll: nextPollNum,
    votingData: votingDataRef,
    pendingPolicyId: undefined,
    lastDecisionFeedback: undefined,
    pendingAiPolicies: retainAiLeadershipPolicies(pendingAiPolicies, local.state.candidates),
    policyCooldown: tickPolicyCooldown(state.policyCooldown),
    pollResults: resultsWithChange,
    districtResults: districtResult ?? state.districtResults,
    presidentialProjection: presidentialCampaign ? presidentialProjection : undefined,
    previousPollResults: newPreviousResults,
    politicalNews: sortedPoliticalNews,
    pendingNews: [],
    playerEventNews: [],
    countryData: countryDataAfterTrend,
    blocAnchors,
    blocReferences,
    activeTrend: activeTrends,
    trendHistory,
    nextTrendPoll,
    blocStats: newBlocStats,
    unaffiliatedVoters,
    previousBlocStats: state.blocStats,
    blocStatsHistory: updatedBlocStatsHistory,
    postElectionStats,
    pollingHistory,
    phase: isCampaignWeek ? 'campaign' : 'results',
    incumbentGovernment: finalIncumbentGovernment,
    incumbentCabinet,
    governmentMandate,
    coalitionTension: caretaker ? undefined : cabinetState.coalitionTension,
    confidenceSupport: caretaker ? undefined : cabinetState.confidenceSupport,
    plannedLeaderRetirement: retiringLeaderStillInParty ? retirement : newRetirement,
    targetingWeeksActive: updatedTargetingWeeksActive,
    pendingPlayerEvent,
    pendingEventContext,
    governmentApproval,
    previousApproval,
    governmentShockThisWeek,
    governmentVoteShare: govPartiesLive.length && governmentAtPoll.length ? shareAtPoll : undefined,
    governmentCollapse: caretaker?.governmentCollapse ?? state.governmentCollapse,
    lowConfidencePolls: confidence.lowConfidencePolls,
    snapElection,
    lastMandateCallWeek,
    weeksInGovernment,
    consecutiveLeadWeeks,
    cabinetTenureWeeks: nextCabinetTenures,
    returningGovernmentBounce,
    activeStories,
    recentPartySplit,
    playerPartyPolitics: partyPolitics?.politics ?? partyStep.politics,
    nextStoryPoll,
    recentStoryIds,
    recentStoryPlaces,
    trendMomentum,
    // Only a standalone deck event resets the generic-event clock: a story climax
    // must not push the deck out of its own cadence.
    lastEventWeek: pendingEventContext?.source === 'random' ? nextPollNum : (state.lastEventWeek ?? 0),
    recentEventTitles: recentEventTitles.slice(-EVENT_TITLE_MEMORY),
    ...(presidentialWithdrawalRecords.length || state.presidentialWithdrawals?.length ? {
      presidentialWithdrawals: [...(state.presidentialWithdrawals ?? []), ...presidentialWithdrawalRecords],
    } : {}),
  };
  if (presidentialCampaign && !isCampaignWeek) {
    const presidential = finalizePresidentialElection({
      country: state.country,
      results: resultsWithChange,
      blocStats: newBlocStats,
      votingData: votingDataRef,
      countryData: countryDataAfterTrend,
      candidates: activeCandidates,
      pollNumber: nextPollNum,
      approvalVote: approvalEffects.vote,
      approvalTurnout: approvalEffects.turnout,
      districtVotes,
      districtConfig,
      regionalEffects: pollRegionalEffects,
      regionalFocusPenalty: activeRegionalFocus ? REGIONAL_FOCUS_OPPORTUNITY_COST : 0,
    });
    if (presidential) return { ...polledState, presidential };
  }
  return polledState;
}

/**
 * Player-initiated withdrawal from a presidential campaign. The player leaves
 * the ballot and the election is resolved immediately among the remaining
 * candidates using a fresh poll, so the campaign ends cleanly on the results
 * screen with the withdrawing candidate excluded from the tally.
 */
export function withdrawPlayerFromPresidentialRace(state: GameState): GameState {
  if (state.campaignType !== 'presidential' || state.phase !== 'campaign') return state;
  const player = state.playerCandidate ?? state.candidates.find(candidate => candidate.is_player);
  if (!player || !player.is_player) return state;
  const remaining = state.candidates
    .filter(candidate => candidate.id !== player.id)
    .map(candidate => cloneCandidate(candidate));
  if (!remaining.length) return state;

  const votingData = state.votingData.map(row => [...row]);
  const pollNumber = state.currentPoll + 1;
  const priorShare = state.previousPollResults[player.party]
    ?? state.pollResults.find(result => result.candidate.id === player.id)?.percentage
    ?? player.poll_percentage
    ?? 0;
  const districtConfig = getPresidentialDistrictConfig(state.country);
  if (districtConfig) ensureVoterDistricts(state.country, state.countryData, districtConfig);
  const pollRegionalEffects = mergeRegionalFocusIntoEffects(state.regionalEffects, state.regionalFocus, player);
  const poll = conductPoll(votingData, remaining, pollNumber, state.countryData, false,
    undefined, undefined, undefined, districtConfig,
    {
      regionalEffects: pollRegionalEffects,
      regionalFocusPenalty: state.regionalFocus ? REGIONAL_FOCUS_OPPORTUNITY_COST : 0,
    });
  const results = poll.results.map(result => ({
    ...result,
    change: state.previousPollResults[result.candidate.party] !== undefined
      ? result.percentage - state.previousPollResults[result.candidate.party]
      : undefined,
  }));
  const presidential = finalizePresidentialElection({
    country: state.country,
    results,
    blocStats: poll.blocStats,
    votingData,
    countryData: state.countryData,
    candidates: remaining,
    pollNumber,
    districtVotes: poll.districtVotes,
    districtConfig,
    regionalEffects: pollRegionalEffects,
    regionalFocusPenalty: state.regionalFocus ? REGIONAL_FOCUS_OPPORTUNITY_COST : 0,
  });
  if (!presidential) return state;

  const postElectionStats = calculatePostElectionStats(
    results,
    state.initialPollResults,
    state.initialBlocStats,
    poll.blocStats,
  );
  const transfers = getVoterTransferMatrix(remaining).filter(entry => entry.percentage >= 1.0);
  if (transfers.length) postElectionStats.voterTransfers = transfers;

  const withdrawnPlayer = { ...player, withdrawn: true };
  const withdrawal: PresidentialWithdrawal = {
    candidateId: player.id,
    party: player.party,
    leader: player.name,
    colour: player.colour,
    week: pollNumber,
    voteShare: priorShare,
    isPlayer: true,
  };
  const withdrawalNews = newsItem(`${player.name} withdraws from the presidential race`, {
    id: `withdrawal:${pollNumber}:${player.id}`,
    category: 'withdrawal',
    priority: 'high',
    detail: `${player.name} (${player.party}) stood down after polling ${priorShare.toFixed(1)}%. The election was held without them.`,
  });
  const percentages = Object.fromEntries(results.map(result => [result.candidate.party, result.percentage]));
  return {
    ...state,
    candidates: state.candidates.map(candidate => candidate.id === player.id ? withdrawnPlayer : candidate),
    playerCandidate: withdrawnPlayer,
    phase: 'results',
    currentPoll: getElectionWeek(state),
    votingData,
    pollResults: results,
    previousPollResults: percentages,
    politicalNews: [withdrawalNews, ...state.politicalNews].slice(0, MAX_FEED_ITEMS),
    pollingHistory: [...state.pollingHistory, {
      week: pollNumber,
      partyColours: Object.fromEntries(results.map(({ candidate }) => [candidate.party, candidate.colour])),
      percentages,
      withdrawals: [withdrawal],
    }],
    blocStats: poll.blocStats ?? state.blocStats,
    unaffiliatedVoters: poll.unaffiliatedVoters ?? state.unaffiliatedVoters,
    postElectionStats,
    presidential,
    presidentialProjection: districtConfig
      ? projectPresidentialBreakdownFromDistrictVotes(state.country, poll.districtVotes, districtConfig)
      : undefined,
    presidentialWithdrawals: [...(state.presidentialWithdrawals ?? []), withdrawal],
    pendingPolicyId: undefined,
    lastDecisionFeedback: undefined,
    pendingPlayerEvent: null,
    pendingEventContext: null,
  };
}
