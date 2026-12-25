import CampaignDebugMenu from './CampaignDebugMenu';
import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { EventChoice } from '@/types/game';
import PollResults from './PollResults';
import EventModal from './EventModal';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import PolicyAnnouncementDialog from './PolicyAnnouncementDialog';
import NewsFeed from './NewsFeed';
import LocalElectionsPanel from './LocalElectionsPanel';
import { getEventDeckStatus } from '@/lib/eventDeck';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { ROLE_META, getGovernmentParties, getPlayerRole } from '@/lib/roleEngine';
import { canQueueCampaignPolicy, getCampaignPolicy } from '@/lib/campaignPolicies';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { canCallSnapElection, getElectionWeek, mandateWait, SNAP_ELECTION_DELAY } from '@/lib/snapElection';
import { recordedGovernmentVoteShare } from '@/lib/governmentConfidence';
import { isDistrictMode } from '@/lib/districts';
import { mergerPartners } from '@/lib/playerPartyPolitics';
import MergerDialog from './MergerDialog';


export default function CampaignView() {
  const { state, actions } = useGame();
  const leaderTitle = getHeadOfGovernmentTitle(state.countryData);
  const electionWeek = getElectionWeek(state);
  const [graphView, setGraphView] = useState<GraphView>();
  const electionDate = campaignDate(campaignWeekAt(state.completedCampaignWeeks, electionWeek));
  const weeksUntilElection = Math.max(0, electionWeek - state.currentPoll);
  const publicationWeek = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  const [showPolicyDialog, setShowPolicyDialog] = useState(false);
  const [showMergerDialog, setShowMergerDialog] = useState(false);
  const merger = state.playerPartyPolitics?.merger;
  const canExploreMerger = !merger && mergerPartners(state).length > 0;
  const queuedPolicy = getCampaignPolicy(state.pendingPolicyId);
  const canAnnounce = canQueueCampaignPolicy(state);

  // Events are chosen by the reducer (`calculateNextPollState`) so they survive
  // save/load and stay linked to the story that caused them. The component only
  // renders the queued decision.
  const currentEvent = state.pendingPlayerEvent ?? null;
  const eventContext = state.pendingEventContext ?? null;
  const playerRole = getPlayerRole(state);
  const roleMeta = ROLE_META[playerRole];
  const eventsError = getEventDeckStatus() === 'error'
    ? 'Could not load the event deck. Story decisions still work; filler events are paused.'
    : null;
  const governingParties = getGovernmentParties(state);
  const hasGovernment = governingParties.length > 0;
  const isHead = hasGovernment && governingParties[0] === state.playerCandidate?.party && !state.governmentCollapse;
  const canCallElection = isHead && !currentEvent && canCallSnapElection(state);
  const snapWait = mandateWait(state);
  const governingVoteShare = recordedGovernmentVoteShare(state, governingParties);
  const strainedPartner = governingParties.slice(1).find(party => (state.coalitionTension?.[party] ?? 0) >= 10);
  const approval = state.governmentApproval;
  const approvalDelta = approval !== undefined && state.previousApproval !== undefined
    ? approval - state.previousApproval
    : 0;

  const scrollToTop = () => {
    window.scrollTo({ top: 0 });
  };

  const handleEventChoice = (choice: EventChoice) => {
    if (!currentEvent) return;
    actions.handleEvent(currentEvent, choice);
    scrollToTop();
  };

  const progressPercent = electionWeek > 1
    ? Math.max(0, Math.min(100, ((state.currentPoll - 1) / (electionWeek - 1)) * 100))
    : 0;
  const canViewPollingGraph = state.pollingHistory.length > 0 || !!state.governmentTenures?.length;

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)' }}>
      {/* Newspaper Header Banner */}
      <div className="bg-slate-900 text-white border-b-2 border-red-700 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-red-900/20 to-blue-900/20"></div>
        <div className="relative max-w-[100rem] mx-auto px-2 sm:px-4 py-1 sm:py-2">
          <div className="text-center mb-1 sm:mb-2">
            <h1 className="border-b border-red-500 pb-2 newspaper-header text-2xl sm:text-3xl font-black text-white mb-1 tracking-tight inline-block">
              THE POLITICAL PLAYGROUND
            </h1>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-0">
            <div className="campaign-board w-full p-3 sm:p-4 rounded-lg text-white">
              <div className="w-full bg-slate-600 rounded-full h-2 mb-2 border border-slate-500">
                <div
                  className="bg-gradient-to-r from-green-500 to-green-400 h-2 rounded-full transition-all duration-500 relative overflow-hidden"
                  style={{ width: `${progressPercent}%` }}
                >
                  <div className="absolute inset-0 bg-white/20"></div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-300 font-mono">
                <span className="whitespace-nowrap bg-green-600 px-1 py-0.5 rounded font-bold">
                  {campaignDate(campaignWeekAt(state.completedCampaignWeeks, Math.max(1, state.currentPoll)))}
                </span>
                <span className="whitespace-nowrap rounded bg-red-600 px-1 py-0.5 text-right uppercase">
                  Election in {weeksUntilElection} {weeksUntilElection === 1 ? 'week' : 'weeks'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>


      <div className="max-w-[100rem] mx-auto px-2 sm:px-4 py-3 sm:py-4">
        {state.governmentCollapse ? (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
            <strong>{state.governmentCollapse.reason === 'confidence-lost' ? 'Government lost confidence.' : 'Government fell.'}</strong>{' '}
            A caretaker administration is in place until the {state.snapElection ? 'snap election' : 'election'} on {electionDate}.
          </p>
        ) : state.snapElection && (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
            <strong>Snap election on {electionDate}.</strong>{' '}
            {leaderTitle} {state.snapElection.leader} ({state.snapElection.party}){' '}
            {state.snapElection.reason === 'leadership-challenge'
              ? 'called an early election amid a leadership challenge.'
              : state.snapElection.reason === 'fresh-mandate' ? 'called an early election to seek a fresh mandate.'
                : state.snapElection.reason === 'confidence-lost' ? 'remains in office until the election after losing confidence.'
                : 'resigned, calling an early election.'}
          </p>
        )}
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
          {/* Main Content - Newspaper Style */}
          <div className="min-w-0 space-y-3 sm:space-y-4">
            {eventsError && (
              <div role="alert" className="text-xs text-red-300 border border-red-500/40 bg-red-900/20 rounded-lg px-3 py-2">
                {eventsError}
              </div>
            )}

            <NewsFeed onReviewMerger={() => setShowMergerDialog(true)} />
            <LocalElectionsPanel />
            {import.meta.env.DEV && <CampaignDebugMenu />}

            {/* Next Poll Button - Campaign HQ Style */}
            {!currentEvent && (
              <div className="campaign-board p-3 sm:p-4 rounded-lg text-center relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-blue-900/20 to-red-900/20"></div>
                <div className="relative">
                  {state.currentPoll === 0 ? (
                    <button
                      onClick={() => {
                        actions.startCampaign();
                        scrollToTop();
                      }}
                      className="px-6 sm:px-8 py-2 bg-gradient-to-r from-green-600 to-green-500 hover:from-green-700 hover:to-green-600 text-white font-bold rounded-lg transition-all duration-300 transform hover:scale-105 campaign-status text-sm sm:text-base shadow-lg w-full sm:w-auto"
                    >
                      LAUNCH CAMPAIGN
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        actions.nextPoll();
                        scrollToTop();
                      }}
                      className="px-6 sm:px-8 py-2 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white font-bold rounded-lg transition-all duration-300 transform hover:scale-105 campaign-status text-sm sm:text-base shadow-lg w-full sm:w-auto"
                    >
                      {state.currentPoll === electionWeek - 1 ? 'FINAL POLLING' : 'CONTINUE >'}
                    </button>
                  )}
                </div>
              </div>)}

            {/* Event Modal - the week's decision, printed as the paper that ran it */}
            {currentEvent && (
              <EventModal
                event={currentEvent}
                context={eventContext}
                role={playerRole}
                onChoice={handleEventChoice}
              />
            )}
          </div>

          {/* Sidebar - Campaign Status Board */}
          <div className="min-w-0">
            <div className="campaign-board p-2 sm:p-3 rounded-lg lg:sticky lg:top-4">
              <div className="campaign-status text-xs sm:text-sm font-bold text-yellow-400 mb-2 text-center border-b border-slate-600 pb-1">
                {hasGovernment ? (
                  <div>
                    <span className="font-bold text-xs truncate mr-2">
                      {leaderTitle}: {state.candidates.find(c => c.party === governingParties[0])?.name || 'Unknown'}
                    </span>
                    <span className="text-slate-400 text-xs truncate">({governingParties[0]})</span>
                  </div>
                ) : (
                  <span className="text-slate-400 uppercase tracking-widest">Campaign Status</span>
                )}
              </div>
              {/* Who you are, and how the government of the day is doing */}
              <div className="mb-2 rounded border border-slate-600 bg-slate-800/50 px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest ${
                      playerRole === 'government'
                        ? 'text-green-400'
                        : playerRole === 'opposition'
                          ? 'text-orange-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {roleMeta.label}
                  </span>
                  {hasGovernment && approval !== undefined ? (
                    <span className="font-mono text-[11px] text-slate-200" title="Approval affects the next poll. Low approval can also make some government supporters stay home.">
                      APPROVAL {Math.round(approval)}%
                      {Math.abs(approvalDelta) >= 0.05 && (
                        <span className={approvalDelta > 0 ? 'text-green-400 ml-1' : 'text-red-400 ml-1'}>
                          {approvalDelta > 0 ? '▲' : '▼'}{Math.abs(approvalDelta).toFixed(1)}
                        </span>
                      )}
                    </span>
                  ) : null}
                </div>
                {governingVoteShare !== undefined && (
                  <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-slate-300">
                    <span>{isDistrictMode(state.electoralSystem?.mode) ? 'GOVERNMENT SEAT SHARE' : 'GOVERNMENT VOTE SHARE'}</span>
                    <span>{governingVoteShare.toFixed(1)}%</span>
                  </div>
                )}
                {hasGovernment && (state.governmentShockThisWeek ?? 0) > 0 && (
                  <p className="mt-1 text-[11px] text-slate-300">Government turmoil cost {state.governmentShockThisWeek} approval points this week.</p>
                )}
                {strainedPartner && <p className="mt-1 text-[11px] text-amber-200">Coalition relations with {strainedPartner} are strained.</p>}
                {!!state.confidenceSupport?.length && <p className="mt-1 text-[11px] text-slate-300">
                  Outside support from {state.confidenceSupport.join(' and ')}.
                </p>}
              </div>

              <PollResults onViewGraph={setGraphView} canViewGraph={canViewPollingGraph} partyActions={
              state.currentPoll > 0 && state.playerCandidate && (
                <div className="mt-3 border-t border-slate-600 pt-3">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="campaign-secondary" aria-disabled={!canAnnounce}
                      onClick={() => { if (canAnnounce) setShowPolicyDialog(true); }}>
                      Announce a policy
                    </button>
                    {isHead && (
                      <button type="button" className="campaign-secondary" disabled={!canCallElection}
                        title={snapWait > 0 ? `A discretionary call is available in ${snapWait} polls if time remains in the term.` : undefined}
                        onClick={() => {
                          if (window.confirm(`Call an election in ${SNAP_ELECTION_DELAY} weeks? Your government stays in office until the election.`)) actions.callElection();
                        }}>Call snap election</button>
                    )}
                    {(merger || (!currentEvent && canExploreMerger)) && (
                      <button type="button" className="campaign-secondary" onClick={() => setShowMergerDialog(true)}>
                        {merger?.stage === 'offered' ? 'Review merger offer' : merger ? 'Merger talks' : 'Explore a merger'}
                      </button>
                    )}
                  </div>
                  {merger && merger.stage !== 'offered' && <p role="status" className="mt-2 text-sm text-slate-300">
                    {merger.stage === 'agreed' ? `Merger with ${merger.partnerParty} agreed for the next poll.`
                      : `Merger proposal sent to ${merger.partnerParty}.`}
                  </p>}
                  {queuedPolicy ? (
                    <p role="status" className="mt-2 text-sm text-slate-300">
                      Scheduled for {campaignDate(publicationWeek)} · {queuedPolicy.title}
                    </p>
                  ) : !!state.policyCooldown && (
                    <p className="mt-2 text-sm text-slate-400">
                      Schedule another in {state.policyCooldown} {state.policyCooldown === 1 ? 'week' : 'weeks'}.
                    </p>
                  )}
                </div>
              )}
              />
            </div>
          </div>
        </div>

      </div>
      {showPolicyDialog && canAnnounce && (
        <PolicyAnnouncementDialog state={state} onQueue={actions.queuePolicy}
          onClose={() => setShowPolicyDialog(false)} />
      )}
      {showMergerDialog && <MergerDialog onClose={() => setShowMergerDialog(false)} />}
      <PollingGraphModal
          open={!!graphView}
          initialView={graphView}
          onClose={() => setGraphView(undefined)}
          state={state}
        />
    </div>
  );
}
