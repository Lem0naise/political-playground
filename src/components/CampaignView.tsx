import DeskPollingGraph from './desk/DeskPollingGraph';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import ConfirmDialog from './ConfirmDialog';
import { useDeskPreference } from '@/hooks/useDeskPreference';
import WeeklyBriefing from './desk/WeeklyBriefing';
import CampaignSummary from './desk/CampaignSummary';
import { useEffect, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { EventChoice, type PoliticalValueKey } from '@/types/game';
import CampaignDeskBar from './desk/CampaignDeskBar';
import CampaignStage from './desk/CampaignStage';
import CampaignSidebarTabs from './desk/CampaignSidebarTabs';
import CampaignDebugMenu from './CampaignDebugMenu';
import EventModal from './EventModal';
import NewsFeed from './NewsFeed';
import PolicyAnnouncementDialog from './PolicyAnnouncementDialog';
import AgendaDialog from './AgendaDialog';
import ContrastDialog from './ContrastDialog';
import MergerDialog from './MergerDialog';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import { getEventDeckStatus } from '@/lib/eventDeck';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { getGovernmentParties, getPlayerRole, ROLE_META } from '@/lib/roleEngine';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { getElectionWeek, SNAP_ELECTION_DELAY } from '@/lib/snapElection';
import { governmentPollingShare } from '@/lib/governmentConfidence';
import { isDistrictMode } from '@/lib/districts';
import { canQueueCampaignPolicy } from '@/lib/campaignPolicies';
import { canLaunchAgenda, canLaunchContrast } from '@/lib/campaignStrategy';
import { assessNoConfidenceMotion } from '@/lib/governingStrategy';
import {
  presidentialCampaignSummary,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  usElectoralCollegeSummary,
} from '@/lib/presidentialElection';
import type { AtlasColorMode } from '@/lib/resultsAtlas';

export default function CampaignView() {
  const { state, actions } = useGame();
  const [confirmation, setConfirmation] = useState<'snap' | 'withdraw' | 'no-confidence'>();
  const [graphView, setGraphView] = useState<GraphView>();
  const [showPolicyDialog, setShowPolicyDialog] = useState(false);
  const [policyAxis, setPolicyAxis] = useState<PoliticalValueKey | undefined>(undefined);
  const [showAgendaDialog, setShowAgendaDialog] = useState(false);
  const [showContrastDialog, setShowContrastDialog] = useState(false);
  const [showMergerDialog, setShowMergerDialog] = useState(false);
  const [stageMode, setStageMode] = useDeskPreference<AtlasColorMode>('map', ['winner', 'share', 'lead'], 'winner');
  const [stagePartyKey, setStagePartyKey] = useState<string | null>(null);
  const [stageHighlightPartyKey, setStageHighlightPartyKey] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();
  const [mobileView, setMobileView] = useState<'news' | 'map' | 'manage'>('news');

  const leaderTitle = getHeadOfGovernmentTitle(state.countryData);
  const electionWeek = getElectionWeek(state);
  const electionDate = campaignDate(campaignWeekAt(state.completedCampaignWeeks, electionWeek));

  // Events are chosen by the reducer (`calculateNextPollState`) so they survive
  // save/load and stay linked to the story that caused them.
  const currentEvent = state.pendingPlayerEvent ?? null;
  const eventContext = state.pendingEventContext ?? null;
  const playerRole = getPlayerRole(state);
  const roleMeta = ROLE_META[playerRole];
  const eventsError = getEventDeckStatus() === 'error'
    ? 'Could not load the event deck. Story decisions still work; filler events are paused.'
    : null;

  const governingParties = getGovernmentParties(state);
  const hasGovernment = governingParties.length > 0;
  const governingPollingShare = governmentPollingShare(state.pollResults, governingParties);
  const strainedPartner = governingParties.slice(1).find(party => (state.coalitionTension?.[party] ?? 0) >= 10);
  const approval = state.governmentApproval;
  const approvalDelta = approval !== undefined && state.previousApproval !== undefined
    ? approval - state.previousApproval
    : 0;
  const leader = state.candidates.find(candidate => candidate.party === governingParties[0]);
  const presidential = state.campaignType === 'presidential';
  const usElectoralInfo = usElectoralCollegeSummary();
  const roleLabel = presidential
    ? 'PRESIDENTIAL'
    : state.governmentCollapse
      ? 'CARETAKER'
      : !hasGovernment
        ? 'CAMPAIGN'
        : roleMeta.label;

  const canViewPollingGraph = state.pollingHistory.length > 0 || !!state.governmentTenures?.length;
  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const notice = state.governmentCollapse ? (
    <>
      <strong>{state.governmentCollapse.reason === 'confidence-lost' ? 'Government lost confidence.' : 'Government fell.'}</strong>{' '}
      A caretaker administration is in place until the {state.snapElection ? 'snap election' : 'election'} on {electionDate}.
    </>
  ) : state.snapElection ? (
    <>
      <strong>Snap election on {electionDate}.</strong>{' '}
      {leaderTitle} {state.snapElection.leader} ({state.snapElection.party}){' '}
      {state.snapElection.reason === 'leadership-challenge'
        ? 'called an early election amid a leadership challenge.'
        : state.snapElection.reason === 'fresh-mandate' ? 'called an early election to seek a fresh mandate.'
          : state.snapElection.reason === 'confidence-lost' ? 'remains in office until the election after losing confidence.'
          : 'resigned, calling an early election.'}
    </>
  ) : null;

  const scrollToTop = () => {
    window.scrollTo({ top: 0 });
  };

  const handlePrimaryAction = () => {
    if (state.currentPoll === 0) actions.startCampaign();
    else actions.nextPoll();
  };

  // Number keys preview a response. Explicit activation prevents accidental decisions.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey
        || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.isContentEditable
        || target.closest('input, textarea, select, [role="textbox"], [role="slider"]')) return;
      if (document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]')) return;
      if (currentEvent && /^[1-9]$/.test(event.key)) {
        const choice = document.querySelectorAll<HTMLButtonElement>('#campaign-decision .desk-choice')[Number(event.key) - 1];
        if (!choice?.getClientRects().length) return;
        event.preventDefault();
        choice.focus();
        return;
      }
      if (currentEvent || (event.key !== ' ' && event.key.toLowerCase() !== 'c')) return;
      if (event.key === ' ' && target.closest('button, a, summary, [tabindex], [role="button"]')) return;
      event.preventDefault();
      handlePrimaryAction();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, currentEvent, state.currentPoll]);

  const switchMobileView = (view: typeof mobileView) => {
    setMobileView(view);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };

  const handleJumpToDecision = () => {
    setMobileView('news');
    requestAnimationFrame(() => {
      const el = document.getElementById('campaign-decision');
      el?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
      el?.focus({ preventScroll: true });
    });
  };

  const handleEventChoice = (choice: EventChoice) => {
    if (!currentEvent) return;
    actions.handleEvent(currentEvent, choice);
    scrollToTop();
  };

  const handleInspectBattlegrounds = () => {
    setStageMode('lead');
    setStageHighlightPartyKey(null);
    setMobileView('map');
    requestAnimationFrame(() => {
      document.getElementById('campaign-stage')?.scrollIntoView({
        behavior: reducedMotion ? 'instant' : 'smooth',
        block: 'start',
      });
    });
  };

  const handleShowOnMap = (candidateId: number) => {
    if (!state.candidates.some(candidate => candidate.id === candidateId)) return;
    setStageHighlightPartyKey(null);
    setStagePartyKey(String(candidateId));
    setStageMode('share');
    setMobileView('map');
    requestAnimationFrame(() => {
      document.getElementById('campaign-stage')?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
    });
  };

  return (
    <div className="desk">
      <CampaignDeskBar
        state={state}
        currentEvent={!!currentEvent}
        onPrimaryAction={handlePrimaryAction}
        onJumpToDecision={handleJumpToDecision}
        mobileTabs={(
          <div className="desk-mobile-tabs" role="group" aria-label="Campaign desk view">
            <button
              type="button"
              className="desk-mobile-tab"
              aria-pressed={mobileView === 'news'}
              onClick={() => switchMobileView('news')}
            >
              News
              {currentEvent && (
                <>
                  <span className="desk-mobile-tab-dot" aria-hidden="true" />
                  <span className="desk-sidebar-sr-only"> decision pending</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="desk-mobile-tab"
              aria-pressed={mobileView === 'map'}
              onClick={() => switchMobileView('map')}
            >
              {districtMode || presidential ? 'Map' : 'Projection'}
            </button>
            <button
              type="button"
              className="desk-mobile-tab"
              aria-pressed={mobileView === 'manage'}
              onClick={() => switchMobileView('manage')}
            >
              Polls & party
            </button>
          </div>
        )}
      />

      <CampaignSummary state={state} onParliament={() => setGraphView('Parliament')} />
      <WeeklyBriefing state={state} onInspectBattlegrounds={handleInspectBattlegrounds} />

      {notice && (
        <p role="status" className="desk-notice site-notice-amber">
          {notice}
        </p>
      )}
      {eventsError && (
        <div role="alert" className="desk-notice site-notice-danger font-medium">
          {eventsError}
        </div>
      )}

      <div
        className={`desk-grid${currentEvent ? ' has-decision' : ''}`}
        data-mobile-view={mobileView}
      >
        {currentEvent && (
          <div className="desk-decision-slot">
            <EventModal
              event={currentEvent}
              context={eventContext}
              role={playerRole}
              onChoice={handleEventChoice}
            />
          </div>
        )}

        <div className="desk-stage-column">
          <CampaignStage
            state={state}
            onOpenGraph={setGraphView}
            mapMode={stageMode}
            onMapModeChange={setStageMode}
            mapPartyKey={stagePartyKey}
            onMapPartyKeyChange={setStagePartyKey}
            highlightPartyKey={stageHighlightPartyKey}
            onHighlightPartyKeyChange={setStageHighlightPartyKey}
          />

          {!presidential && (
          <div className="desk-status">
            <button type="button" className="desk-history-link"
              aria-label={`Open ${leaderTitle} history`} title={`${leaderTitle} history`}
              onClick={() => setGraphView('Government history')} />
            <div className="desk-status-main">
              <span
                className={`desk-status-role${
                  state.governmentCollapse
                    ? ' is-caretaker'
                    : playerRole === 'government'
                      ? ' is-government'
                      : playerRole === 'opposition'
                        ? ' is-opposition'
                        : ''
                }`}
              >
                {roleLabel}
              </span>
              {hasGovernment ? (
                <span className="desk-status-leader">
                  <strong>{leaderTitle}: {leader?.name || 'Unknown'}</strong>
                  <span className="desk-status-party">({governingParties[0]})</span>
                </span>
              ) : (
                <span className="desk-status-leader">
                  {state.governmentCollapse ? 'Caretaker administration in place' : 'Campaign under way'}
                </span>
              )}
            </div>

            <div className="desk-status-figures">
              {hasGovernment && approval !== undefined && (
                <span
                  className="desk-status-stat"
                  title="Approval affects the next poll. Low approval can also make some government supporters stay home."
                >
                  <span className="desk-status-stat-label">Approval</span>
                  <span className="desk-status-stat-value">
                    <strong>{Math.round(approval)}%</strong>
                    {Math.abs(approvalDelta) >= 0.05 && (
                      <span className={approvalDelta > 0 ? 'is-gain' : 'is-loss'}>
                        {approvalDelta > 0 ? '▲' : '▼'}{Math.abs(approvalDelta).toFixed(1)}
                      </span>
                    )}
                  </span>
                </span>
              )}
              {governingPollingShare !== undefined && (
                <span
                  className="desk-status-stat"
                  title="Combined polling vote share of the governing parties in the latest poll."
                >
                  <span className="desk-status-stat-label">Gov. vote share</span>
                  <span className="desk-status-stat-value">
                    <strong>{governingPollingShare.toFixed(1)}%</strong>
                  </span>
                </span>
              )}
            </div>

            {(strainedPartner || !!state.confidenceSupport?.length || (hasGovernment && (state.governmentShockThisWeek ?? 0) > 0)) && (
              <div className="desk-status-notes">
                {hasGovernment && (state.governmentShockThisWeek ?? 0) > 0 && (
                  <p className="desk-status-note">Government turmoil cost {state.governmentShockThisWeek} approval points this week.</p>
                )}
                {strainedPartner && (
                  <p className="desk-status-note is-warning">Coalition relations with {strainedPartner} are strained.</p>
                )}
                {!!state.confidenceSupport?.length && (
                  <p className="desk-status-note">Outside support from {state.confidenceSupport.join(' and ')}.</p>
                )}
              </div>
            )}
          </div>
          )}

          <CampaignSidebarTabs
            onOpenGraph={setGraphView}
            canViewGraph={canViewPollingGraph}
            onOpenPolicyDialog={(axis?: PoliticalValueKey) => {
              setPolicyAxis(axis);
              setShowPolicyDialog(true);
            }}
            onOpenAgendaDialog={() => setShowAgendaDialog(true)}
            onOpenContrastDialog={() => setShowContrastDialog(true)}
            onOpenMergerDialog={() => setShowMergerDialog(true)}
            onCallSnapElection={() => setConfirmation('snap')}
            onTableNoConfidence={() => setConfirmation('no-confidence')}
            onWithdrawPresidential={presidential ? () => setConfirmation('withdraw') : undefined}
          />
        </div>

        <div className={`desk-news${currentEvent ? ' is-decision-pending' : ''}`}>
          {state.lastDecisionFeedback && (!currentEvent || state.lastDecisionFeedback.kind === 'policy' || state.lastDecisionFeedback.kind === 'strategy') && (
            <aside className="desk-receipt" aria-label="Recent decision summary">
              <span className="desk-receipt-label">
                {state.lastDecisionFeedback.kind === 'policy'
                  ? 'Policy scheduled'
                  : state.lastDecisionFeedback.kind === 'strategy'
                    ? 'Strategy'
                    : 'Decision'}
              </span>
              <span className="desk-receipt-summary" title={state.lastDecisionFeedback.summary}>
                {state.lastDecisionFeedback.summary}
              </span>
              <button
                type="button"
                className="desk-receipt-dismiss"
                aria-label="Dismiss decision summary"
                onClick={() => actions.dismissDecisionFeedback()}
              >
                <span aria-hidden="true">×</span>
              </button>
              {state.lastDecisionFeedback.signals.length > 0 && (
                <ul className="desk-receipt-signals" aria-label="Effects">
                  {state.lastDecisionFeedback.signals.map((signal, index) => (
                    <li key={`${signal.label}-${index}`} className={`desk-receipt-chip is-${signal.tone}`}>
                      {signal.label}
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          )}
          <NewsFeed
            onReviewMerger={() => setShowMergerDialog(true)}
            onShowOnMap={districtMode ? handleShowOnMap : undefined}
          />
          <DeskPollingGraph location="news" onExpand={() => setGraphView('Party polling')} />
          {import.meta.env.DEV && <CampaignDebugMenu />}
        </div>
      </div>

      {confirmation && (() => {
        const noConf = confirmation === 'no-confidence' ? assessNoConfidenceMotion(state) : null;
        return (
          <ConfirmDialog
            title={confirmation === 'snap'
              ? 'Call a snap election?'
              : confirmation === 'no-confidence'
                ? 'Table a no-confidence motion?'
                : 'Withdraw from the race?'}
            description={confirmation === 'snap'
              ? `The election will take place in ${SNAP_ELECTION_DELAY} weeks. Your government stays in office until then.`
              : confirmation === 'no-confidence'
                ? `Parliamentary outlook: ${noConf?.oddsLabel ?? 'Close'}. ${
                    noConf?.triggersEarlyElection
                      ? 'Passing brings down the government and triggers an early election; defeat rallies the government.'
                      : 'Passing replaces the cabinet with a caretaker administration until election day; defeat rallies the government.'
                  }`
                : 'Your presidential campaign will end. The election will go ahead without you.'}
            action={confirmation === 'snap'
              ? 'Call election'
              : confirmation === 'no-confidence'
                ? 'Table motion'
                : 'Withdraw'}
            onCancel={() => setConfirmation(undefined)}
            onConfirm={() => {
              const kind = confirmation;
              setConfirmation(undefined);
              if (kind === 'snap') actions.callElection();
              else if (kind === 'no-confidence') actions.tableNoConfidence();
              else actions.withdrawPresidential();
            }}
          />
        );
      })()}
      {showPolicyDialog && canQueueCampaignPolicy(state) && (
        <PolicyAnnouncementDialog state={state} onQueue={actions.queuePolicy}
          initialAxis={policyAxis}
          onClose={() => {
            setShowPolicyDialog(false);
            setPolicyAxis(undefined);
          }} />
      )}
      {showAgendaDialog && canLaunchAgenda(state) && (
        <AgendaDialog
          state={state}
          onLaunch={actions.launchAgenda}
          onClose={() => setShowAgendaDialog(false)}
        />
      )}
      {showContrastDialog && canLaunchContrast(state) && (
        <ContrastDialog
          state={state}
          onLaunch={actions.launchContrast}
          onClose={() => setShowContrastDialog(false)}
        />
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
