import type { GraphView } from '@/components/PollingGraphModal';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import {
  approvalEffectSignals,
  approvalRecentSeries,
  coalitionCohesion,
  fundamentalsIndicators,
  ideologyShiftSignals,
  issueOwnershipSignals,
  leadershipSecurity,
  standingSignal,
  valenceSignals,
} from '@/lib/campaignClarity';
import {
  canLaunchAgenda,
  canLaunchContrast,
  campaignRegionLabel,
  eligibleCampaignRegions,
  resolveLeaderTrait,
  STRATEGY_AXIS_LABELS,
} from '@/lib/campaignStrategy';
import {
  assessNoConfidenceMotion,
  effectiveFundamentalsModifiers,
  GOVERNING_PRIORITIES,
  GOVERNING_PRIORITY_LIST,
} from '@/lib/governingStrategy';
import { canQueueCampaignPolicy, getCampaignPolicy } from '@/lib/campaignPolicies';
import { isDistrictMode } from '@/lib/districts';
import { governmentPollingShare, sittingGovernmentSeats } from '@/lib/governmentConfidence';
import { getIdeologyDescriptors } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { mergerPartners } from '@/lib/playerPartyPolitics';
import { getGovernmentParties, getPlayerRole } from '@/lib/roleEngine';
import { canCallSnapElection, mandateWait } from '@/lib/snapElection';
import type { PoliticalValueKey } from '@/types/game';
import '../../app/party-clarity.css';

const SPARK_WIDTH = 52;
const SPARK_HEIGHT = 16;

function sparklineGeometry(series: Array<[number, number]>) {
  const values = series.map(([, value]) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 1.75;
  const innerWidth = SPARK_WIDTH - pad * 2;
  const innerHeight = SPARK_HEIGHT - pad * 2;
  const coords = series.map(([, value], index) => {
    const x = series.length > 1
      ? pad + (index / (series.length - 1)) * innerWidth
      : SPARK_WIDTH / 2;
    const y = pad + (1 - (value - min) / span) * innerHeight;
    return [x, y] as const;
  });
  return {
    points: coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '),
    last: coords[coords.length - 1],
  };
}

export interface PartyTabPanelProps {
  /** Opens the parent's PolicyAnnouncementDialog. The action is disabled unless a policy can be queued. */
  onOpenPolicyDialog?: (axis?: PoliticalValueKey) => void;
  /** Opens the parent's AgendaDialog for a 4-week issue salience push. */
  onOpenAgendaDialog?: () => void;
  /** Opens the parent's ContrastDialog for a 3-week rival attack campaign. */
  onOpenContrastDialog?: () => void;
  /** Opens the parent's MergerDialog for an existing offer/agreed merger or to explore partners. */
  onOpenMergerDialog?: () => void;
  /** The parent shows its confirmation and calls actions.callElection(). */
  onCallSnapElection?: () => void;
  /** The parent shows its confirmation and calls actions.tableNoConfidence(). */
  onTableNoConfidence?: () => void;
  /** The parent shows its confirmation and calls actions.walkOutOfCoalition(). */
  onWalkOutOfCoalition?: () => void;
  /** The parent shows its confirmation and ends the presidential campaign. */
  onWithdrawPresidential?: () => void;
  /** Opens the shared polling graph modal on a specific view. */
  onOpenGraph?: (view: GraphView) => void;
  /** Jumps straight to the Map tab to pick a ground-game region. */
  onInspectMap?: () => void;
}

/**
 * Role-aware player-party hub for the campaign sidebar.
 * Owns no dialogs or confirmations: parent callbacks open the existing
 * PolicyAnnouncementDialog / MergerDialog / snap-election confirmation.
 */
export default function PartyTabPanel({
  onOpenPolicyDialog,
  onOpenAgendaDialog,
  onOpenContrastDialog,
  onOpenMergerDialog,
  onCallSnapElection,
  onTableNoConfidence,
  onWalkOutOfCoalition,
  onWithdrawPresidential,
  onOpenGraph,
  onInspectMap,
}: PartyTabPanelProps) {
  const { state, actions } = useGame();
  const player = state.playerCandidate ?? state.candidates.find(candidate => candidate.is_player) ?? null;

  if (!player) {
    return (
      <p className="desk-sidebar-empty">
        {state.campaignType === 'presidential'
          ? 'Select a candidate to see their platform and campaign actions.'
          : 'Select a party to see its platform and campaign actions.'}
      </p>
    );
  }

  const governmentParties = getGovernmentParties(state);
  const hasGovernment = governmentParties.length > 0;
  const presidential = state.campaignType === 'presidential';
  const role = getPlayerRole(state);
  const inGovernment = !presidential && role === 'government';
  const isHead = inGovernment && hasGovernment && governmentParties[0] === player.party && !state.governmentCollapse;
  const deciding = !!state.pendingPlayerEvent;
  const merger = state.playerPartyPolitics?.merger;
  const canExploreMerger = !presidential && !merger && mergerPartners(state).length > 0;
  const showMergerAction = !presidential && (!!merger || canExploreMerger);
  const canAnnounce = canQueueCampaignPolicy(state);
  const queuedPolicy = getCampaignPolicy(state.pendingPolicyId);
  const publicationWeek = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  const snapWait = mandateWait(state);
  const canCallSnap = isHead && !deciding && canCallSnapElection(state);

  const approval = state.governmentApproval;
  const approvalDelta = approval !== undefined && state.previousApproval !== undefined
    ? approval - state.previousApproval
    : 0;
  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const governingPollingShare = inGovernment && hasGovernment
    ? governmentPollingShare(state.pollResults, governmentParties)
    : undefined;
  const governmentSeats = inGovernment && hasGovernment && districtMode
    ? sittingGovernmentSeats(state, governmentParties)
    : undefined;

  const descriptors = getIdeologyDescriptors(player.vals).slice(0, 4);
  const showActions = state.currentPoll > 0;
  const trait = resolveLeaderTrait(player);
  const campaignRegions = showActions ? eligibleCampaignRegions(state) : [];
  const activeRegion = state.regionalFocus?.region && campaignRegions.includes(state.regionalFocus.region)
    ? state.regionalFocus.region
    : '';
  const agendaOpen = canLaunchAgenda(state);
  const contrastOpen = canLaunchContrast(state);
  const agendaTitle = state.agendaCampaign
    ? `Pushing ${STRATEGY_AXIS_LABELS[state.agendaCampaign.axis]} (${state.agendaCampaign.weeksRemaining}w left).`
    : state.agendaCooldown
      ? `Available in ${state.agendaCooldown} ${state.agendaCooldown === 1 ? 'week' : 'weeks'}.`
      : deciding
        ? 'Resolve this week’s decision first.'
        : 'Elevate one issue in voter salience for 4 weeks.';
  const contrastTitle = state.contrastCampaign
    ? `Targeting ${state.contrastCampaign.targetParty} (${state.contrastCampaign.weeksRemaining}w left).`
    : state.contrastCooldown
      ? `Available in ${state.contrastCooldown} ${state.contrastCooldown === 1 ? 'week' : 'weeks'}.`
      : deciding
        ? 'Resolve this week’s decision first.'
        : 'Launch a 3-week contrast campaign against a rival.';

  const playerPollPct = state.pollResults.find(row => row.candidate.id === player.id)?.percentage
    ?? player.poll_percentage;
  const approvalSeries = inGovernment ? approvalRecentSeries(state, 12) : [];
  const leadership = leadershipSecurity(state, player);
  const showLeadership = !!leadership && (leadership.level !== 'secure' || leadership.label === 'Protected');
  const cohesion = inGovernment ? coalitionCohesion(state) : [];
  const strainedPartners = cohesion.filter(partner => partner.level !== 'secure');
  const steadyPartners = cohesion.filter(partner => partner.level === 'secure');

  const standing = standingSignal({ ...player, poll_percentage: playerPollPct });
  const approvalSignals = approvalEffectSignals(player);
  const valence = valenceSignals(player);
  const ownershipChips = issueOwnershipSignals(player, 2);
  const ideologyShifts = ideologyShiftSignals(player, state.pendingPolicyId);

  const partySignals: Array<{ key: string; label: string; tone: 'positive' | 'negative' | 'neutral' }> = [];
  if (standing) {
    const pips = (standing.direction === 'up' ? '▲' : '▼').repeat(standing.strength);
    partySignals.push({
      key: 'standing',
      label: `${standing.label} ${pips}`,
      tone: standing.direction === 'up' ? 'positive' : 'negative',
    });
  }
  approvalSignals.forEach((signal, index) => {
    partySignals.push({ key: `approval-${index}`, label: signal.label, tone: signal.tone });
  });
  valence.forEach((signal, index) => {
    partySignals.push({ key: `valence-${index}`, label: signal.label, tone: signal.tone });
  });
  ownershipChips.forEach((signal, index) => {
    partySignals.push({ key: `own-${index}`, label: signal.label, tone: signal.tone });
  });
  ideologyShifts.forEach(shift => {
    partySignals.push({ key: `shift-${shift.axis}`, label: shift.label, tone: 'neutral' });
  });

  const activePriority = state.governingPriority ?? 'balanced';
  const activeFundamentalsDrift = inGovernment && state.currentPoll > 0
    ? effectiveFundamentalsModifiers(activePriority, state.fundamentalsModifiers)
    : undefined;
  const fundamentals = inGovernment && state.currentPoll > 0
    ? fundamentalsIndicators(state.fundamentals, state.previousFundamentals, activeFundamentalsDrift)
    : [];
  const canSetPriority = isHead && state.currentPoll > 0;
  const isJuniorPartner = inGovernment && !isHead && !state.governmentCollapse && state.currentPoll > 0;
  const noConfidence = assessNoConfidenceMotion(state);

  const showGovSection = inGovernment && (
    approval !== undefined
    || governmentSeats !== undefined
    || governingPollingShare !== undefined
    || fundamentals.length > 0
    || cohesion.length > 0
  );
  const showPartyStatus = showLeadership || partySignals.length > 0;

  const sparkGeometry = approvalSeries.length >= 2 ? sparklineGeometry(approvalSeries) : null;
  const sparkline = sparkGeometry && (
    <svg viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`} aria-hidden="true" focusable="false">
      <polyline points={sparkGeometry.points} />
      <circle cx={sparkGeometry.last[0].toFixed(2)} cy={sparkGeometry.last[1].toFixed(2)} r="1.5" />
    </svg>
  );

  const policyDisabled = !canAnnounce || !onOpenPolicyDialog;
  const policyTitle = !canAnnounce
    ? queuedPolicy
      ? 'A policy announcement is already scheduled.'
      : state.policyCooldown
        ? `Schedule another policy in ${state.policyCooldown} ${state.policyCooldown === 1 ? 'week' : 'weeks'}.`
        : 'Policies can only be announced during the campaign.'
    : !onOpenPolicyDialog
      ? 'Policy announcements are unavailable here.'
      : undefined;

  const mergerDisabled = !onOpenMergerDialog || (!merger && deciding);
  const mergerLabel = merger?.stage === 'offered'
    ? 'Review merger offer'
    : merger
      ? 'Merger talks'
      : 'Explore a merger';
  const mergerTitle = !onOpenMergerDialog
    ? 'Merger talks are unavailable here.'
    : (!merger && deciding)
      ? 'Resolve this week’s decision before opening merger talks.'
      : undefined;

  let snapTitle: string | undefined;
  if (snapWait > 0) {
    snapTitle = `A discretionary call is available in ${snapWait} polls if time remains in the term.`;
  } else if (deciding) {
    snapTitle = 'Resolve this week’s decision before calling an election.';
  } else if (state.snapElection) {
    snapTitle = 'A snap election is already scheduled.';
  } else if (!onCallSnapElection) {
    snapTitle = 'Calling an election is unavailable here.';
  } else if (!canCallSnapElection(state)) {
    snapTitle = 'An early election cannot be called this week.';
  }

  const headTitle = getHeadOfGovernmentTitle(state.countryData);

  return (
    <div className="desk-sidebar-party">
      <div className="desk-sidebar-party-id">
        <div className="desk-sidebar-party-meta">
          <h3 className="desk-sidebar-party-name">{presidential ? player.name : player.party}</h3>
          <p className="desk-sidebar-party-leader">
            <span>{presidential ? player.party : player.name}</span>
            <span className="party-trait-sep" aria-hidden="true">·</span>
            <span className="party-trait-text" title={trait.summary}>{trait.label}</span>
          </p>
        </div>
      </div>

      {showGovSection && (
        <section className="party-section party-gov-section" aria-label="In government">
          <h4 className="desk-sidebar-heading">In government</h4>

          {(approval !== undefined || governmentSeats !== undefined || governingPollingShare !== undefined) && (
            <dl className="desk-sidebar-facts">
              {approval !== undefined && (
                <div className="desk-sidebar-fact party-approval-fact">
                  <dt>Gov. approval</dt>
                  <dd title="Government approval affects the next poll. Low approval can also make some government supporters stay home.">
                    <span className="party-fact-value">
                      {Math.round(approval)}%
                      {Math.abs(approvalDelta) >= 0.05 && (
                        <span
                          className={`desk-sidebar-fact-delta ${approvalDelta > 0 ? 'is-up' : 'is-down'}`}
                          title={`${approvalDelta > 0 ? 'Up' : 'Down'} ${Math.abs(approvalDelta).toFixed(1)} points from last week`}
                        >
                          {approvalDelta > 0 ? '▲' : '▼'}{Math.abs(approvalDelta).toFixed(1)}
                        </span>
                      )}
                    </span>
                    {sparkline && (onOpenGraph ? (
                      <button
                        type="button"
                        className="party-spark-btn"
                        onClick={() => onOpenGraph('Government')}
                        aria-label="Open approval history graph"
                        title="Open approval history graph"
                      >
                        {sparkline}
                      </button>
                    ) : (
                      <span className="party-spark" aria-hidden="true">{sparkline}</span>
                    ))}
                  </dd>
                </div>
              )}
              {governmentSeats !== undefined ? (
                <div className="desk-sidebar-fact">
                  <dt>Gov. seats</dt>
                  <dd title="Seats held by the governing parties in the sitting parliament.">
                    {governmentSeats.seats} / {governmentSeats.total}
                  </dd>
                </div>
              ) : governingPollingShare !== undefined && (
                <div className="desk-sidebar-fact">
                  <dt>Gov. vote share</dt>
                  <dd title="Combined polling vote share of the governing parties in the latest poll.">
                    {governingPollingShare.toFixed(1)}%
                  </dd>
                </div>
              )}
            </dl>
          )}

          {fundamentals.length > 0 && (
            <div className="party-fundamentals-wrap">
              <div className="party-fundamentals" role="group" aria-label="National conditions">
                {fundamentals.map(bar => {
                  const drift = activeFundamentalsDrift?.[bar.key] ?? 0;
                  const driftNote = drift >= 0.18 ? ' · Active policy/priority tailwind'
                    : drift <= -0.18 ? ' · Active policy/priority drag'
                      : '';
                  return (
                    <div key={bar.key} className="party-fund-item" title={`${bar.label}: ${Math.round(bar.value)}/100${driftNote}`}>
                      <div className="party-fund-head">
                        <span className="party-fund-label">{bar.label}</span>
                        {bar.trend !== 'flat' && (
                          <span
                            className={`party-fund-arrow is-${bar.trend}`}
                            aria-hidden="true"
                          >
                            {bar.trend === 'up' ? '▲' : '▼'}
                          </span>
                        )}
                      </div>
                      <span className="party-health-meter" aria-hidden="true">
                        <span
                          className={`party-meter-fill is-${bar.level}`}
                          style={{ width: `${Math.round(bar.value)}%` }}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
              {canSetPriority && (
                <div className="party-priority-bar" role="group" aria-label="Governing priority">
                  {GOVERNING_PRIORITY_LIST.map(id => {
                    const cfg = GOVERNING_PRIORITIES[id];
                    const selected = activePriority === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`party-priority-btn${selected ? ' is-active' : ''}`}
                        aria-pressed={selected}
                        title={cfg.summary}
                        onClick={() => actions.setGoverningPriority(id)}
                      >
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {isJuniorPartner && (
                <p className="party-priority-readonly" title={GOVERNING_PRIORITIES[activePriority].summary}>
                  Cabinet priority · <strong>{GOVERNING_PRIORITIES[activePriority].label}</strong>
                </p>
              )}
            </div>
          )}

          {cohesion.length > 0 && (
            <div className="party-coalition-group" role="group" aria-label="Coalition cohesion">
              <span className="party-health-kicker">Coalition</span>
              {strainedPartners.map(partner => (
                <div key={partner.party} className="party-health-row" title={`Coalition cohesion with ${partner.party}`}>
                  <span className="party-health-label">{partner.party}</span>
                  <span className="party-health-meter" aria-hidden="true">
                    <span
                      className={`party-meter-fill is-${partner.level}`}
                      style={{ width: `${Math.round(Math.max(0, Math.min(1, partner.fill)) * 100)}%` }}
                    />
                  </span>
                  <span className={`party-status-tag is-${partner.level}`}>{partner.label}</span>
                </div>
              ))}
              {steadyPartners.length > 0 && (
                <p className="party-coalition-steady">
                  <span className="party-status-tag is-secure">Steady</span>
                  <span className="party-signal-sep" aria-hidden="true">·</span>
                  <span>{steadyPartners.map(partner => partner.party).join(', ')}</span>
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {showPartyStatus && (
        <div className="party-section party-health" role="group" aria-label="Party status">
          {showLeadership && leadership && (
            <div className="party-health-row" title="Leadership security">
              <span className="party-health-label">Leadership</span>
              <span className="party-health-meter" aria-hidden="true">
                <span
                  className={`party-meter-fill is-${leadership.level}`}
                  style={{ width: `${Math.round(leadership.ratio * 100)}%` }}
                />
              </span>
              <span className={`party-status-tag is-${leadership.level}`}>{leadership.label}</span>
            </div>
          )}

          {partySignals.length > 0 && (
            <p className="party-signals-line" aria-label="Active party signals">
              {partySignals.map((signal, index) => (
                <span key={signal.key} className="party-signal-entry">
                  {index > 0 && <span className="party-signal-sep" aria-hidden="true">·</span>}
                  <span className={`party-signal is-${signal.tone}`}>{signal.label}</span>
                </span>
              ))}
            </p>
          )}
        </div>
      )}

      <div className="party-section desk-sidebar-ideology">
        <h3 className="desk-sidebar-ideology-title">Overall view of {presidential ? player.name : player.party}</h3>
        {descriptors.length > 0 ? (
          <ol className="desk-sidebar-ideology-list">
            {descriptors.map((descriptor, idx) => (
              <li
                key={descriptor.key}
                className={`desk-sidebar-ideology-item${idx === 0 ? ' is-first' : idx === 1 ? ' is-second' : ''}`}
              >
                {descriptor.desc}
              </li>
            ))}
          </ol>
        ) : (
          <p className="desk-sidebar-hint">No strong ideological leanings recorded.</p>
        )}
      </div>

      {showActions ? (
        <div className="party-section desk-sidebar-actions-section">
          <h3 className="desk-sidebar-heading">Strategy</h3>
          <div className="desk-sidebar-actions">
            {campaignRegions.length >= 2 && (
              <div className="party-region-focus">
                <div className="party-region-head">
                  <label className="party-region-label" htmlFor="party-region-select">
                    Ground game
                    {activeRegion && (
                      <span
                        className="party-region-active"
                        title="Temporary ballot-only national opportunity cost while focused"
                      >
                        {' '}· {state.regionalFocus?.weeksActive ?? 0}w
                      </span>
                    )}
                  </label>
                  {onInspectMap && (
                    <button
                      type="button"
                      className="party-region-map-btn"
                      onClick={onInspectMap}
                    >
                      Pick on map
                    </button>
                  )}
                </div>
                <select
                  id="party-region-select"
                  className="site-input party-region-select"
                  value={activeRegion}
                  aria-label="Regional ground game focus"
                  onChange={event => actions.setRegionalFocus(event.target.value || null)}
                >
                  <option value="">National (balanced)</option>
                  {campaignRegions.map(region => (
                    <option key={region} value={region}>{campaignRegionLabel(state.country, state.campaignType, region)}</option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              className="desk-sidebar-action-btn is-accent"
              disabled={policyDisabled}
              title={policyTitle}
              onClick={() => {
                if (canAnnounce) onOpenPolicyDialog?.();
              }}
            >
              {queuedPolicy
                ? 'Policy queued'
                : state.policyCooldown
                  ? `Announce policy (${state.policyCooldown}w)`
                  : 'Announce a policy'}
            </button>

            <div className="party-strategy-grid">
              <button
                type="button"
                className="desk-sidebar-action-btn"
                disabled={!agendaOpen || !onOpenAgendaDialog}
                title={agendaTitle}
                onClick={() => {
                  if (agendaOpen) onOpenAgendaDialog?.();
                }}
              >
                {state.agendaCampaign
                  ? `Agenda: ${STRATEGY_AXIS_LABELS[state.agendaCampaign.axis]} · ${state.agendaCampaign.weeksRemaining}w`
                  : state.agendaCooldown
                    ? `Agenda (${state.agendaCooldown}w)`
                    : 'Push agenda'}
              </button>
              <button
                type="button"
                className="desk-sidebar-action-btn"
                disabled={!contrastOpen || !onOpenContrastDialog}
                title={contrastTitle}
                onClick={() => {
                  if (contrastOpen) onOpenContrastDialog?.();
                }}
              >
                {state.contrastCampaign
                  ? `Vs ${state.contrastCampaign.targetParty} · ${state.contrastCampaign.weeksRemaining}w`
                  : state.contrastCooldown
                    ? `Contrast (${state.contrastCooldown}w)`
                    : 'Contrast rival'}
              </button>
            </div>

            {queuedPolicy ? (
              <p role="status" className="desk-sidebar-status">
                Scheduled for {campaignDate(publicationWeek)} · {queuedPolicy.title}
              </p>
            ) : !!state.policyCooldown ? (
              <p className="desk-sidebar-hint">
                Schedule another in {state.policyCooldown} {state.policyCooldown === 1 ? 'week' : 'weeks'}.
              </p>
            ) : null}

            {policyDisabled && !queuedPolicy && !state.policyCooldown && <p className="desk-sidebar-hint">{policyTitle}</p>}
            {isHead && (
              <button
                type="button"
                className="desk-sidebar-action-btn"
                disabled={!canCallSnap || !onCallSnapElection}
                title={snapTitle}
                onClick={() => {
                  if (canCallSnap) onCallSnapElection?.();
                }}
              >
                Call snap election
              </button>
            )}
            {isHead && snapWait > 0 && (
              <p className="desk-sidebar-hint">
                {headTitle} can call a discretionary election in {snapWait} {snapWait === 1 ? 'poll' : 'polls'} if time remains in the term.
              </p>
            )}

            {isHead && snapWait <= 0 && snapTitle && <p className="desk-sidebar-hint">{snapTitle}</p>}
            {noConfidence.visible && (
              <button
                type="button"
                className="desk-sidebar-action-btn"
                disabled={!noConfidence.canTable || !onTableNoConfidence}
                title={noConfidence.reason ?? `Odds: ${noConfidence.oddsLabel}`}
                onClick={() => {
                  if (noConfidence.canTable) onTableNoConfidence?.();
                }}
              >
                {noConfidence.canTable
                  ? `Table no-confidence vote (${noConfidence.oddsLabel})`
                  : 'Table no-confidence vote'}
              </button>
            )}
            {noConfidence.visible && !noConfidence.canTable && noConfidence.reason && (
              <p className="desk-sidebar-hint">{noConfidence.reason}</p>
            )}
            {isJuniorPartner && (
              <button
                type="button"
                className="desk-sidebar-action-btn is-danger"
                disabled={deciding || !onWalkOutOfCoalition}
                title={deciding
                  ? 'Resolve this week’s decision before leaving the coalition.'
                  : !onWalkOutOfCoalition
                    ? 'Leaving the coalition is unavailable here.'
                    : 'Leave the cabinet and sit in opposition.'}
                onClick={() => {
                  if (!deciding && onWalkOutOfCoalition) onWalkOutOfCoalition();
                }}
              >
                Leave the coalition
              </button>
            )}
            {showMergerAction && (
              <button
                type="button"
                className="desk-sidebar-action-btn"
                disabled={mergerDisabled}
                title={mergerTitle}
                onClick={() => {
                  if (!mergerDisabled) onOpenMergerDialog?.();
                }}
              >
                {mergerLabel}
              </button>
            )}
            {showMergerAction && mergerDisabled && <p className="desk-sidebar-hint">{mergerTitle}</p>}
            {merger && (
              <p role="status" className="desk-sidebar-status">
                {merger.stage === 'agreed'
                  ? `Merger with ${merger.partnerParty} agreed for the next poll.`
                  : merger.stage === 'offered'
                    ? `Merger offer from ${merger.partnerParty} open until ${campaignDate(merger.expires)}.`
                    : `Merger proposal sent to ${merger.partnerParty}.`}
              </p>
            )}

            {presidential && (
              <>
                <button
                  type="button"
                  className="desk-sidebar-action-btn is-danger"
                  disabled={deciding || !onWithdrawPresidential}
                  title={deciding
                    ? 'Resolve this week’s decision before withdrawing from the race.'
                    : !onWithdrawPresidential ? 'Withdrawing is unavailable here.' : undefined}
                  onClick={() => {
                    if (!deciding && onWithdrawPresidential) onWithdrawPresidential();
                  }}
                >
                  Withdraw from the race
                </button>
                <p className="desk-sidebar-hint">
                  {deciding ? 'Resolve this week’s decision before withdrawing.' : 'End your campaign and let the election go ahead without you.'}
                </p>
              </>
            )}
          </div>
        </div>
      ) : (
        <p className="desk-sidebar-hint">Campaign actions unlock when the campaign launches.</p>
      )}
    </div>
  );
}
