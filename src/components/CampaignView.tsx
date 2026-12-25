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
    <div className="min-h-full">
      {/* Compact campaign timeline strip below shared SiteHeader */}
      <div className="site-campaign-bar">
        <div className="site-container-wide py-2.5 sm:py-3">
          <div className="site-card-muted px-3 py-2.5 sm:px-4">
            <div className="site-progress-track mb-2" role="progressbar" aria-valuenow={Math.round(progressPercent)} aria-valuemin={0} aria-valuemax={100} aria-label="Campaign progress toward election day">
              <div
                className="site-progress-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="site-tabular flex items-center justify-between gap-2 font-mono text-xs">
              <span className="site-pill-date whitespace-nowrap">
                {campaignDate(campaignWeekAt(state.completedCampaignWeeks, Math.max(1, state.currentPoll)))}
              </span>
              <span className="site-pill-countdown whitespace-nowrap text-right uppercase">
                Election in {weeksUntilElection} {weeksUntilElection === 1 ? 'week' : 'weeks'}
              </span>
            </div>
          </div>
        </div>
      </div>


      <div className="site-container-wide py-3 sm:py-4">
        {state.governmentCollapse ? (
          <p role="status" className="site-notice-amber mb-3 px-3.5 py-2.5 text-sm">
            <strong>{state.governmentCollapse.reason === 'confidence-lost' ? 'Government lost confidence.' : 'Government fell.'}</strong>{' '}
            A caretaker administration is in place until the {state.snapElection ? 'snap election' : 'election'} on {electionDate}.
          </p>
        ) : state.snapElection && (
          <p role="status" className="site-notice-amber mb-3 px-3.5 py-2.5 text-sm">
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
              <div role="alert" className="site-notice-danger px-3 py-2 text-xs font-medium">
                {eventsError}
              </div>
            )}

            <NewsFeed onReviewMerger={() => setShowMergerDialog(true)} />
            <div className="site-ink-plate empty:hidden [&:not(:has(*))]:hidden p-1 empty:p-0">
              <LocalElectionsPanel />
            </div>
            {import.meta.env.DEV && (
              <div className="site-ink-plate p-1">
                <CampaignDebugMenu />
              </div>
            )}

            {/* Next Poll Button */}
            {!currentEvent && (
              <div className="site-card-flat p-3.5 text-center sm:p-4">
                {state.currentPoll === 0 ? (
                  <button
                    onClick={() => {
                      actions.startCampaign();
                      scrollToTop();
                    }}
                    className="site-cta-launch w-full px-6 py-2.5 text-sm sm:w-auto sm:px-8 sm:text-base"
                  >
                    LAUNCH CAMPAIGN
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      actions.nextPoll();
                      scrollToTop();
                    }}
                    className="site-cta-continue w-full px-6 py-2.5 text-sm sm:w-auto sm:px-8 sm:text-base"
                  >
                    {state.currentPoll === electionWeek - 1 ? 'FINAL POLLING' : 'CONTINUE >'}
                  </button>
                )}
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
            <div className="site-card p-3 sm:p-4 lg:sticky lg:top-16">
              <div className="mb-2.5 border-b border-[var(--site-border)] pb-2 text-center text-xs font-bold sm:text-sm">
                {hasGovernment ? (
                  <div>
                    <span className="site-accent-text mr-2 truncate font-bold">
                      {leaderTitle}: {state.candidates.find(c => c.party === governingParties[0])?.name || 'Unknown'}
                    </span>
                    <span className="site-muted truncate text-xs">({governingParties[0]})</span>
                  </div>
                ) : (
                  <span className="site-eyebrow">Campaign Status</span>
                )}
              </div>
              {/* Who you are, and how the government of the day is doing */}
              <div className="site-card-muted mb-3 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest ${
                      playerRole === 'government'
                        ? 'text-[var(--site-success-ink)]'
                        : playerRole === 'opposition'
                          ? 'text-[var(--site-amber-ink)]'
                          : 'site-muted'
                    }`}
                  >
                    {roleMeta.label}
                  </span>
                  {hasGovernment && approval !== undefined ? (
                    <span className="site-tabular site-ink-secondary font-mono text-[11px] font-semibold" title="Approval affects the next poll. Low approval can also make some government supporters stay home.">
                      APPROVAL {Math.round(approval)}%
                      {Math.abs(approvalDelta) >= 0.05 && (
                        <span className={approvalDelta > 0 ? 'ml-1 text-[var(--site-success-ink)]' : 'ml-1 text-[var(--site-danger-ink)]'}>
                          {approvalDelta > 0 ? '▲' : '▼'}{Math.abs(approvalDelta).toFixed(1)}
                        </span>
                      )}
                    </span>
                  ) : null}
                </div>
                {governingVoteShare !== undefined && (
                  <div className="site-tabular site-muted mt-1 flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span>{isDistrictMode(state.electoralSystem?.mode) ? 'GOVERNMENT SEAT SHARE' : 'GOVERNMENT VOTE SHARE'}</span>
                    <span className="font-semibold text-[var(--site-ink)]">{governingVoteShare.toFixed(1)}%</span>
                  </div>
                )}
                {hasGovernment && (state.governmentShockThisWeek ?? 0) > 0 && (
                  <p className="site-ink-secondary mt-1 text-[11px]">Government turmoil cost {state.governmentShockThisWeek} approval points this week.</p>
                )}
                {strainedPartner && <p className="mt-1 text-[11px] font-medium text-[var(--site-amber-ink)]">Coalition relations with {strainedPartner} are strained.</p>}
                {!!state.confidenceSupport?.length && <p className="site-ink-secondary mt-1 text-[11px]">
                  Outside support from {state.confidenceSupport.join(' and ')}.
                </p>}
              </div>

              <div className="site-ink-plate p-1.5 sm:p-2">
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
