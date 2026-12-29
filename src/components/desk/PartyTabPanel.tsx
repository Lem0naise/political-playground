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
  eligibleCampaignRegions,
  resolveLeaderTrait,
  STRATEGY_AXIS_LABELS,
} from '@/lib/campaignStrategy';
import {
  assessNoConfidenceMotion,
  GOVERNING_PRIORITIES,
  GOVERNING_PRIORITY_LIST,
} from '@/lib/governingStrategy';
import { canQueueCampaignPolicy, getCampaignPolicy } from '@/lib/campaignPolicies';
import { isDistrictMode } from '@/lib/districts';
import { governmentPollingShare, sittingGovernmentSeats } from '@/lib/governmentConfidence';
import { getIdeologyDescriptors } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { mergerPartners } from '@/lib/playerPartyPolitics';
import { getGovernmentParties, getPlayerRole, ROLE_META } from '@/lib/roleEngine';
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
  /** The parent shows its confirmation and ends the presidential campaign. */
  onWithdrawPresidential?: () => void;
  /** Opens the shared polling graph modal on a specific view. */
  onOpenGraph?: (view: GraphView) => void;
}

/**
 * Player-party hub for the campaign sidebar.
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
  onWithdrawPresidential,
  onOpenGraph,
}: PartyTabPanelProps) {
  const { state, actions } = useGame();
  const player = state.playerCandidate ?? state.candidates.find(candidate => candidate.is_player) ?? null;

  if (!player) {
    return <p className="desk-sidebar-empty">{state.campaignType === 'presidential' ? 'Select a candidate to see their platform and campaign actions.' : 'Select a party to see its platform and campaign actions.'}</p>;
  }

  const governmentParties = getGovernmentParties(state);
  const hasGovernment = governmentParties.length > 0;
  const presidential = state.campaignType === 'presidential';
  const role = getPlayerRole(state);
  const roleLabel = presidential
    ? 'PRESIDENTIAL'
    : state.governmentCollapse && role === 'government'
      ? 'CARETAKER'
      : ROLE_META[role].label;
  const roleClass = presidential
    ? ' is-presidential'
    : state.governmentCollapse
      ? ''
      : role === 'government'
        ? ' is-government'
        : role === 'opposition'
          ? ' is-opposition'
          : '';
  const isHead = !presidential && hasGovernment && governmentParties[0] === player.party && !state.governmentCollapse;
  const deciding = !!state.pendingPlayerEvent;
  const merger = state.playerPartyPolitics?.merger;
  const canExploreMerger = !presidential && !merger && mergerPartners(state).length > 0;
  const showMergerAction = !presidential && (!!merger || canExploreMerger);
  const canAnnounce = canQueueCampaignPolicy(state);
  const queuedPolicy = getCampaignPolicy(state.pendingPolicyId);
  const publicationWeek = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  const snapWait = mandateWait(state);
  const canCallSnap = isHead && !deciding && canCallSnapElection(state);
  // In a presidential election the player leads a party but no parliamentary
  // government is formed during the campaign; approval/seat figures are absent.
  const approval = state.governmentApproval;
  const approvalDelta = approval !== undefined && state.previousApproval !== undefined
    ? approval - state.previousApproval
    : 0;
  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const governingPollingShare = hasGovernment
    ? governmentPollingShare(state.pollResults, governmentParties)
    : undefined;
  const governmentSeats = hasGovernment && districtMode
    ? sittingGovernmentSeats(state, governmentParties)
    : undefined;
  const descriptors = getIdeologyDescriptors(player.vals).slice(0, 4);
  const showActions = state.currentPoll > 0;
  const trait = resolveLeaderTrait(player);
  const campaignRegions = showActions
    ? eligibleCampaignRegions(state)
    : [];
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
  const approvalSeries = approvalRecentSeries(state, 12);
  const leadership = leadershipSecurity(state, player);
  const cohesion = role === 'government' ? coalitionCohesion(state) : [];
  const standing = standingSignal(player);
  const approvalSignals = approvalEffectSignals(player);
  const valence = valenceSignals(player);
  const ownershipChips = issueOwnershipSignals(player, 2);
  const ideologyShifts = ideologyShiftSignals(player, state.pendingPolicyId);
  const fundamentals = state.currentPoll > 0
    ? fundamentalsIndicators(state.fundamentals, state.previousFundamentals)
    : [];
  const canSetPriority = isHead && state.currentPoll > 0;
  const isJuniorPartner = !presidential && role === 'government' && !isHead && !state.governmentCollapse && state.currentPoll > 0;
  const activePriority = state.governingPriority ?? 'balanced';
  const noConfidence = assessNoConfidenceMotion(state);
  const hasHealth = !!leadership || cohesion.length > 0 || !!standing || approvalSignals.length > 0 || valence.length > 0 || ownershipChips.length > 0 || ideologyShifts.length > 0;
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
        <div>
          <h3 className="desk-sidebar-party-name">{presidential ? player.name : player.party}</h3>
          <p className="desk-sidebar-party-leader">
            <span>{presidential ? player.party : player.name}</span>
            <span className="party-trait-badge" title={trait.summary}>{trait.label}</span>
          </p>
        </div>
        {!presidential && (
          <span className={`desk-sidebar-role-pill${roleClass}`}>{roleLabel}</span>
        )}
      </div>

      {hasGovernment && (approval !== undefined || governingPollingShare !== undefined || governmentSeats !== undefined) && (
        <dl className="desk-sidebar-facts">
          {approval !== undefined && (
            <div className="desk-sidebar-fact party-approval-fact">
              <dt>{presidential ? 'Incumbent approval' : 'Approval'}</dt>
              <dd title="Approval affects the next poll. Low approval can also make some government supporters stay home.">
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
              <dt>Government seats in parliament</dt>
              <dd title="Seats held by the governing parties in the sitting parliament.">
                {governmentSeats.seats} / {governmentSeats.total}
              </dd>
            </div>
          ) : governingPollingShare !== undefined && (
            <div className="desk-sidebar-fact">
              <dt>{presidential ? 'Incumbent vote share' : 'Government vote share'}</dt>
              <dd title="Combined polling vote share of the governing parties in the latest poll.">
                {governingPollingShare.toFixed(1)}%
              </dd>
            </div>
          )}
        </dl>
      )}

      {fundamentals.length > 0 && (
        <div className="party-fundamentals-box">
          <div className="party-fundamentals" role="group" aria-label="National conditions">
            {fundamentals.map(bar => (
              <div key={bar.key} className="party-fund-item" title={`${bar.label}: ${Math.round(bar.value)}/100`}>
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
            ))}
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

      {hasHealth && (
        <div className="party-health" role="group" aria-label="Party health">
          {leadership && (
            <div className="party-health-row" title="Leadership security">
              <span className="party-health-label">Leadership</span>
              <span className="party-health-meter" aria-hidden="true">
                <span
                  className={`party-meter-fill is-${leadership.level}`}
                  style={{ width: `${Math.round(leadership.ratio * 100)}%` }}
                />
              </span>
              <span className={`party-pill is-${leadership.level}`}>{leadership.label}</span>
            </div>
          )}

          {cohesion.length > 0 && (
            <div className="party-health-group">
              <span className="party-health-kicker">Coalition</span>
              {cohesion.map(partner => (
                <div key={partner.party} className="party-health-row" title={`Coalition cohesion with ${partner.party}`}>
                  <span className="party-health-label">{partner.party}</span>
                  <span className="party-health-meter" aria-hidden="true">
                    <span
                      className={`party-meter-fill is-${partner.level}`}
                      style={{ width: `${Math.round(Math.max(0, Math.min(1, partner.fill)) * 100)}%` }}
                    />
                  </span>
                  <span className={`party-pill is-${partner.level}`}>{partner.label}</span>
                </div>
              ))}
            </div>
          )}

          {(standing || approvalSignals.length > 0 || valence.length > 0 || ownershipChips.length > 0 || ideologyShifts.length > 0) && (
            <div className="party-chips">
              {standing && (
                <span className={`party-chip is-${standing.direction === 'up' ? 'positive' : 'negative'}`}>
                  <span className="party-chip-glyph" aria-hidden="true">{standing.direction === 'up' ? '▲' : '▼'}</span>
                  {standing.label}
                </span>
              )}
              {approvalSignals.map((signal, index) => (
                <span
                  key={`${signal.label}-${index}`}
                  className={`party-chip ${signal.tone === 'positive' ? 'is-positive' : signal.tone === 'negative' ? 'is-negative' : 'is-neutral'}`}
                >
                  {signal.label}
                </span>
              ))}
              {valence.map((signal, index) => (
                <span
                  key={`valence-${signal.label}-${index}`}
                  className={`party-chip ${signal.tone === 'positive' ? 'is-positive' : signal.tone === 'negative' ? 'is-negative' : 'is-neutral'}`}
                >
                  {signal.label}
                </span>
              ))}
              {ownershipChips.map((signal, index) => (
                <span
                  key={`own-${signal.label}-${index}`}
                  className={`party-chip ${signal.tone === 'positive' ? 'is-positive' : signal.tone === 'negative' ? 'is-negative' : 'is-neutral'}`}
                >
                  {signal.label}
                </span>
              ))}
              {ideologyShifts.map(chip => (
                <span key={chip.axis} className="party-chip">
                  {chip.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="desk-sidebar-ideology">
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
        <div className="desk-sidebar-actions-section">
          <h3 className="desk-sidebar-heading">Strategy</h3>
          <div className="desk-sidebar-actions">
            {campaignRegions.length >= 2 && (
              <label className="party-region-focus">
                <span className="party-region-label">
                  Ground game
                  {activeRegion && (
                    <span className="party-region-weeks" title="Temporary ballot-only national opportunity cost while focused">
                      {' '}· {state.regionalFocus?.weeksActive ?? 0}w (Local ▲ · Nat −)
                    </span>
                  )}
                </span>
                <select
                  className="site-input party-region-select"
                  value={activeRegion}
                  aria-label="Regional ground game focus"
                  onChange={event => actions.setRegionalFocus(event.target.value || null)}
                >
                  <option value="">National (balanced)</option>
                  {campaignRegions.map(region => (
                    <option key={region} value={region}>{region}</option>
                  ))}
                </select>
              </label>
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
                ? `Policy queued`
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
