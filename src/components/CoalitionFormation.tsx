import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useGame } from '@/contexts/GameContext';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import {
  allocateCoalitionCabinet, assessPackage, assessPartner, assignCabinetPackage, availableCabinetPositions,
  cabinetWeight, formationApprovalImpact, preferredMinistries, TOTAL_CABINET_WEIGHT,
} from '@/lib/coalitionEngine';
import { nextMandateParty } from '@/lib/coalitionFlow';
import { calculateWeightedIdeology, getIdeologyProfile } from '@/lib/ideologyProfiler';
import { formatCabinetPosition, getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { getElectionWeek } from '@/lib/snapElection';
import { MAJORITY_THRESHOLD, type Candidate, type CoalitionOffer, type CoalitionState, type PollResult } from '@/types/game';
import { isDistrictMode } from '@/lib/districts';
import { mandateScores } from '@/lib/electoralSystems';
import CabinetView from './CabinetView';
import '../app/paper-ui.css';

// Smallest one-decimal increase that puts the total strictly above 50%.
function pointsNeeded(share: number) {
  const tenths = Math.floor((MAJORITY_THRESHOLD - share) * 10 + 1e-8) + 1;
  return (Math.max(0, tenths) / 10).toFixed(1);
}

function coalitionSeatInfo(coalition: CoalitionState, pollResults: PollResult[]) {
  const total = pollResults.find(result => typeof result.seatTotal === 'number')?.seatTotal
    ?? pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0);
  const won = coalition.coalitionPartners.reduce((sum, party) =>
    sum + (pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0), 0);
  return { total, won };
}

function CoalitionStrength({ coalition, pollResults, projected = false }: { coalition: CoalitionState; pollResults: PollResult[]; projected?: boolean }) {
  const percentages = Object.fromEntries(pollResults.map(result => [result.candidate.party, result.percentage]));
  const districtMode = pollResults.some(result => result.seats !== undefined);
  const mandate = mandateScores(pollResults);
  const ideology = calculateWeightedIdeology(coalition.coalitionPartners, percentages);
  const current = coalition.currentCoalitionPercentage;
  const seats = coalitionSeatInfo(coalition, pollResults);
  const majoritySeats = Math.floor(seats.total / 2) + 1;
  const seatsNeeded = Math.max(0, majoritySeats - seats.won);
  const secured = current > MAJORITY_THRESHOLD;
  const minority = !secured && !!coalition.minorityMandate;
  const statusValue = secured ? 'Majority secured'
    : minority ? 'Minority government possible'
      : districtMode ? `${seatsNeeded} ${seatsNeeded === 1 ? 'seat' : 'seats'} short` : `${pointsNeeded(current)} pp short`;
  const meterLabel = districtMode
    ? `${seats.won} of ${seats.total} ${projected ? 'projected ' : ''}seats for the coalition. Majority is ${majoritySeats} seats.`
    : `${current.toFixed(1)}% for the coalition. Majority is over 50%.`;

  return (
    <section className="site-card paper-section" aria-label="Coalition strength">
      <div className="coalition-strength-head">
        <div>
          <h2 className="paper-kicker">{projected ? 'Projected coalition' : 'Current coalition'}</h2>
          <strong className="coalition-strength-value">
            {districtMode
              ? <>{seats.won} <span>/ {seats.total} {projected ? 'projected ' : ''}seats</span></>
              : `${current.toFixed(1)}%`}
          </strong>
        </div>
        <div className={`coalition-status ${secured ? 'is-secured' : minority ? 'is-minority' : 'is-short'}`}>
          <strong className="coalition-status-value">{statusValue}</strong>
        </div>
      </div>
      <div className="coalition-meter" role="img" aria-label={meterLabel}>
        {coalition.coalitionPartners.map(party => (
          <div key={party.id} style={{ width: `${mandate[party.party] ?? 0}%`, backgroundColor: party.colour }} />
        ))}
        <div className="coalition-meter-mid" />
      </div>
      <div className="coalition-meter-scale" aria-hidden="true">
        <span>0</span>
        <span>{districtMode ? `${majoritySeats} majority` : 'Majority above 50%'}</span>
        <span>{districtMode ? `${seats.total} seats` : '100%'}</span>
      </div>
      <ul className="coalition-legend">
        {coalition.coalitionPartners.map(party => {
          const partySeats = pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0;
          return (
            <li key={party.id} className="coalition-legend-item">
              <span className="paper-swatch" style={{ backgroundColor: party.colour, marginRight: 0 }} aria-hidden="true" />
              <span>{party.party}</span>
              <span className="coalition-legend-value">{districtMode
                ? `${partySeats} ${partySeats === 1 ? 'seat' : 'seats'}${projected ? ' (proj.)' : ''}`
                : `${(percentages[party.party] ?? 0).toFixed(1)}%`}</span>
            </li>
          );
        })}
      </ul>
      <div className="paper-ideology">
        <h3 className="paper-subhead">Coalition ideology</h3>
        <div className="site-ink-plate paper-ideology-plate">
          {getIdeologyProfile(ideology, 'inline')}
        </div>
      </div>
    </section>
  );
}

interface PackageEditorProps {
  coalition: CoalitionState;
  partner: Candidate;
  pollResults: PollResult[];
  officeTitle: string;
  projected?: boolean;
  offer?: CoalitionOffer;
  initial?: string[];
  onClose: () => void;
  onSend: (positions: string[]) => void;
}

function PackageEditor({ coalition, partner, pollResults, officeTitle, projected = false, offer, initial = [], onClose, onSend }: PackageEditorProps) {
  const dialog = useDialogBehavior(onClose);
  const [positions, setPositions] = useState(initial);
  const counter = !!offer;
  const districtMode = pollResults.some(result => result.seats !== undefined);
  const lead = coalition.coalitionPartners[0];
  const fit = assessPackage(coalition, partner, pollResults, positions);
  const preferences = preferredMinistries(partner);
  const weight = fit.weight;
  const initialWeight = cabinetWeight(initial);
  const hasChanges = [...positions].sort().join('|') !== [...initial].sort().join('|');
  const expectedShare = Math.round(fit.partnerBargainingShare * 100);
  const partnerSeats = pollResults.find(result => result.candidate.id === partner.id)?.seats ?? 0;
  const offeredShare = Math.round(weight / TOTAL_CABINET_WEIGHT * 100);
  const available = availableCabinetPositions(coalition.cabinetAllocations);
  const proposedCoalition = positions.length ? {
    ...coalition,
    coalitionPartners: [...coalition.coalitionPartners, partner],
    cabinetAllocations: assignCabinetPackage(coalition.cabinetAllocations, partner.party, positions),
  } : undefined;
  const approvalImpact = proposedCoalition && formationApprovalImpact({
    ...proposedCoalition,
    cabinetAllocations: allocateCoalitionCabinet(proposedCoalition, pollResults),
  });
  const verdict = counter
    ? fit.affordable
      ? { tone: 'good' as const, label: 'Lead likely to accept', detail: undefined }
      : { tone: 'warn' as const, label: 'Lead may hold firm', detail: 'The lead party is unlikely to concede this much cabinet control.' }
    : positions.length === 0
      ? { tone: 'neutral' as const, label: 'Select posts', detail: undefined }
      : fit.redLine
        ? { tone: 'danger' as const, label: 'Likely refused', detail: `${partner.party} rules out a deal over ${fit.objectionIssue}.` }
        : fit.acceptable
          ? { tone: 'good' as const, label: 'Likely to accept', detail: undefined }
          : { tone: 'warn' as const, label: 'Counteroffer likely', detail: fit.fair
            ? `This package may not bridge differences over ${fit.issue}.`
            : `${partner.party} may ask for a larger share of the cabinet.` };
  const approvalReasons = [
    approvalImpact?.ideology ? 'policy differences' : '',
    approvalImpact?.cabinet ? 'unbalanced cabinet concessions' : '',
  ].filter(Boolean).join(' and ');

  function updatePosition(name: string, change: number) {
    if (change > 0) setPositions(current => [...current, name]);
    else setPositions(current => current.filter((_, index) => index !== current.indexOf(name)));
  }

  return (
    <div className="paper-modal-backdrop coalition-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="package-title"
        className="paper-modal coalition-modal"
        onClick={event => event.stopPropagation()}
      >
        <div className="coalition-modal-head">
          <div>
            <p className="site-eyebrow">{counter ? 'Counteroffer' : 'Cabinet offer'}</p>
            <h2 id="package-title" className="paper-modal-title">
              {counter ? `Counteroffer to ${lead.party}` : `Offer to ${partner.party}`}
            </h2>
          </div>
          <button type="button" className="coalition-modal-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="coalition-modal-body">
          <div className="coalition-package-summary">
            <p className="coalition-package-fit">
              <strong>{fit.compatibility.toFixed(0)}% policy fit</strong> with {lead.party} · Main disagreement: {fit.issue}
            </p>
            <p className="coalition-package-prefs">
              {partner.party} prioritises {preferences.map(name => formatCabinetPosition(name, officeTitle)).join(', ')}.
            </p>
            <div className="coalition-metrics" aria-live="polite">
              <div className="coalition-metric">
                <span className="coalition-metric-label">Posts</span>
                <strong className="coalition-metric-value">{positions.length}</strong>
              </div>
              <div className="coalition-metric">
                <span className="coalition-metric-label">Cabinet share</span>
                <strong className="coalition-metric-value">{offeredShare}%</strong>
              </div>
              <div className="coalition-metric">
                <span className="coalition-metric-label">Partner brings</span>
                <strong className="coalition-metric-value">
                  {districtMode
                    ? `${partnerSeats} ${projected ? 'proj. ' : ''}${partnerSeats === 1 ? 'seat' : 'seats'}`
                    : `${fit.partnerShare.toFixed(1)}% vote`}
                </strong>
              </div>
              <div className="coalition-metric">
                <span className="coalition-metric-label" title="Share of cabinet influence reflecting the votes or seats this party brings.">Suggested share</span>
                <strong className="coalition-metric-value">{expectedShare}%</strong>
              </div>
            </div>
            <div className="coalition-tag-row">
              {positions.length > 0 && <span className={`coalition-tag is-${verdict.tone}`}>{verdict.label}</span>}
              {positions.length > 0 && (
                <span className={`coalition-tag ${fit.pivotal ? 'is-good' : 'is-neutral'}`}>
                  {fit.pivotal ? 'Secures a majority' : coalition.minorityMandate ? 'Minority coalition' : 'No majority yet'}
                </span>
              )}
              {counter && (
                <span className="coalition-tag is-neutral">
                  Original offer: {Math.round(initialWeight / TOTAL_CABINET_WEIGHT * 100)}%
                </span>
              )}
            </div>
            {verdict.detail && (
              <p className={`coalition-callout is-${verdict.tone}`}>{verdict.detail}</p>
            )}
          </div>
          {!counter && positions.length > 0 && !fit.affordable && (
            <p className="coalition-callout is-warn">
              This exceeds the cabinet share budgeted for {partner.party}.
            </p>
          )}
          {approvalImpact && approvalImpact.total > 0 && (
            <p className="coalition-callout is-warn">
              <strong>Starting approval −{approvalImpact.total} points.</strong>{' '}
              {approvalReasons && `${approvalReasons}.`}
              {approvalImpact.cabinet > 0 && ` ${lead.party} would hold ${Math.round(approvalImpact.leadShare * 100)}% of cabinet posts.`}
            </p>
          )}
          <h3 className="coalition-subhead">Cabinet posts</h3>
          <ul className="paper-option-grid coalition-option-grid">
            {available.map(office => {
              const count = positions.filter(position => position === office.name).length;
              const label = formatCabinetPosition(office.name, officeTitle);
              const selected = count > 0;
              const title = (
                <span className="paper-option-title">
                  {label}
                  <span className="paper-option-meta">{office.importance} weight{preferences.includes(office.name) && ' · Priority'}</span>
                </span>
              );
              return (
                <li key={office.name}>
                  {office.slots > 1 ? (
                    <div className={`paper-option is-static${selected ? ' is-selected' : ''}`}>
                      {title}
                      <div className="paper-stepper" role="group" aria-label={`${label} slots`}>
                        <button
                          type="button"
                          className="paper-btn-secondary paper-step-btn coalition-step-btn"
                          disabled={!count}
                          aria-label={`Remove ${label}`}
                          onClick={() => updatePosition(office.name, -1)}
                        >−</button>
                        <span className="site-tabular" aria-live="polite">{count} / {office.slots}</span>
                        <button
                          type="button"
                          className="paper-btn-secondary paper-step-btn coalition-step-btn"
                          disabled={count >= office.slots}
                          aria-label={`Add ${label}`}
                          onClick={() => updatePosition(office.name, 1)}
                        >+</button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`paper-option${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => updatePosition(office.name, selected ? -1 : 1)}
                    >
                      {title}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="coalition-modal-footer">
          <p className="coalition-action-hint" aria-live="polite">
            {!positions.length
              ? 'Select at least one post.'
              : !hasChanges
                ? 'Change the package to send.'
                : `${positions.length} ${positions.length === 1 ? 'post' : 'posts'} · ${offeredShare}% of cabinet.`}
          </p>
          <div className="coalition-modal-actions coalition-package-actions">
            <button type="button" className="paper-btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="paper-btn-primary"
              disabled={!positions.length || !hasChanges}
              onClick={() => onSend(positions)}
            >{counter ? 'Send counteroffer' : 'Send offer'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CabinetOfferDialogProps {
  eyebrow: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}

function CabinetOfferDialog({ eyebrow, title, onClose, children, footer }: CabinetOfferDialogProps) {
  const dialog = useDialogBehavior(onClose);
  return (
    <div className="paper-modal-backdrop coalition-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cabinet-offer-title"
        className="paper-modal coalition-modal coalition-offer-modal"
        onClick={event => event.stopPropagation()}
      >
        <div className="coalition-modal-head">
          <div>
            <p className="site-eyebrow">{eyebrow}</p>
            <h2 id="cabinet-offer-title" className="paper-modal-title">{title}</h2>
          </div>
          <button type="button" className="coalition-modal-close" aria-label="Close offer" onClick={onClose}>×</button>
        </div>
        <div className="coalition-modal-body" tabIndex={0} role="region" aria-label="Cabinet terms">{children}</div>
        <div className="coalition-modal-footer">{footer}</div>
      </div>
    </div>
  );
}

/** Coalition formation screen: paper-and-ink layout in both light and dark themes. */
export default function CoalitionFormation() {
  const { state, actions: { negotiate, resumeCampaign, setGamePhase } } = useGame();
  const coalition = state.coalitionState;
  const officeTitle = getHeadOfGovernmentTitle(state.countryData);
  const [partnerSort, setPartnerSort] = useState<'usefulness' | 'compatibility' | 'votes'>('usefulness');
  const [editingPartner, setEditingPartner] = useState<number | null>(null);
  const [dismissedOffer, setDismissedOffer] = useState<CoalitionOffer>();
  const phase = coalition?.negotiationPhase;
  const reviewAt = coalition?.review?.revealAt;
  const automated = phase === 'partner-selection' && !!coalition && !coalition.isPlayerLead && !coalition.offer;
  const headlineId = coalition?.headlines.at(-1)?.id;

  useEffect(() => {
    if (!automated && reviewAt === undefined) return;
    const delay = reviewAt === undefined ? 1000 : Math.max(0, reviewAt - Date.now()) + 15;
    const timeout = window.setTimeout(() => negotiate({ type: 'advance' }), delay);
    return () => window.clearTimeout(timeout);
  }, [automated, reviewAt, headlineId, negotiate]);

  if (!coalition) return null;
  const lead = coalition.coalitionPartners[0];
  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const seats = coalitionSeatInfo(coalition, state.pollResults);
  const openingElection = Boolean(coalition.openingElection);
  const inCampaign = state.currentPoll < getElectionWeek(state);
  const projected = inCampaign && !openingElection;
  const hasMajority = coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD;
  const latest = coalition.headlines.at(-1);

  if (phase === 'complete') {
    return (
      <div className="paper-results coalition-page">
        <div className="paper-results-inner coalition-shell">
          <header className="coalition-complete-head">
            <h1 className="site-display paper-hero-title">
              {hasMajority ? 'Majority coalition formed' : 'Minority government formed'}
            </h1>
            <p className="site-ink-secondary coalition-complete-copy">
              {lead.party} leads with {districtMode
                ? `${seats.won} of ${seats.total} ${projected ? 'projected ' : ''}seats`
                : `${coalition.currentCoalitionPercentage.toFixed(1)}% combined ${projected ? 'polling ' : ''}support`}.
            </p>
            {latest?.detail && <p className="site-muted coalition-complete-copy text-sm">{latest.detail}</p>}
          </header>
          <div className="site-ink-plate paper-plate">
            <CabinetView cabinetAllocations={coalition.cabinetAllocations} winningParty={lead} candidates={state.candidates}
              headOfGovernmentTitle={officeTitle} />
          </div>
          <section className="site-card paper-section">
            <h2 className="paper-subhead">Coalition ideology</h2>
            <div className="site-ink-plate paper-ideology-plate">
              {getIdeologyProfile(calculateWeightedIdeology(coalition.coalitionPartners,
                Object.fromEntries(state.pollResults.map(result => [result.candidate.party, result.percentage]))), 'inline')}
            </div>
          </section>
          <div className="paper-actions">
            <button type="button" className="site-btn-primary" onClick={inCampaign ? resumeCampaign : () => setGamePhase('results')}>
              {openingElection ? 'Start campaign' : inCampaign ? 'Return to campaign' : 'View results'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handoff = phase === 'mandate-failed';
  const nextParty = handoff ? nextMandateParty(state) : undefined;
  const offer = coalition.offer;
  const offeredPartner = coalition.availablePartners.find(partner => partner.id === offer?.partnerId);
  const offerFit = offeredPartner && assessPartner(coalition, offeredPartner, state.pollResults);
  const editorPartner = coalition.availablePartners.find(partner => partner.id === editingPartner);
  const canPropose = coalition.isPlayerLead && phase === 'partner-selection' && !offer;
  const partners = coalition.availablePartners.map(partner => ({ partner, fit: assessPartner(coalition, partner, state.pollResults) }));
  const largestPartnerShare = Math.max(1, ...partners.map(({ fit }) => fit.partnerShare));
  const usefulness = (fit: ReturnType<typeof assessPartner>) =>
    0.6 * fit.combinedFit + 40 * fit.partnerShare / largestPartnerShare;
  partners.sort((a, b) => {
    const fitDifference = b.fit.combinedFit - a.fit.combinedFit;
    const voteDifference = b.fit.partnerShare - a.fit.partnerShare;
    if (partnerSort === 'votes') return voteDifference || fitDifference;
    if (partnerSort === 'compatibility') return fitDifference || voteDifference;
    return usefulness(b.fit) - usefulness(a.fit) || fitDifference || voteDifference;
  });
  const earlierHeadlines = coalition.headlines.slice(-7, -1).reverse();
  const availableWeight = TOTAL_CABINET_WEIGHT - cabinetWeight(Object.entries(coalition.cabinetAllocations)
    .flatMap(([office, holders]) => holders.map(() => office)));
  const majoritySeats = Math.floor(seats.total / 2) + 1;
  const offerCabinetShare = offer ? Math.round(cabinetWeight(offer.positions) / TOTAL_CABINET_WEIGHT * 100) : 0;
  const busy = phase === 'reviewing' || automated;
  const canFastForwardAi = !coalition.isPlayerLead && !offer && (busy || (handoff && !nextParty?.is_player));
  const sortOptions: Array<{ value: typeof partnerSort; label: string }> = [
    { value: 'usefulness', label: 'Usefulness' },
    { value: 'compatibility', label: 'Compatibility' },
    { value: 'votes', label: districtMode ? (projected ? 'Projected seats' : 'Seats') : 'Vote share' },
  ];

  return (
    <div className="paper-results coalition-page">
      <div className="paper-results-inner coalition-shell">
        <header className="coalition-head">
          <div>
            <h1 className="site-display paper-hero-title">
              {openingElection ? 'Opening parliament' : 'Coalition talks'}
            </h1>
            <p className="site-ink-secondary coalition-head-sub">
              {handoff
                ? 'Negotiations have ended.'
                : openingElection
                  ? (coalition.isPlayerLead
                    ? 'No party won a majority in the opening election. You lead coalition talks.'
                    : `No party won a majority in the opening election. ${lead.party} leads coalition talks.`)
                  : coalition.isPlayerLead ? 'You lead the talks.' : `${lead.party} leads the talks.`}
            </p>
          </div>
        </header>
        <CoalitionStrength coalition={coalition} pollResults={state.pollResults} projected={projected} />
        <div className="coalition-grid">
          <section
            className={`site-card paper-section${handoff ? '' : coalition.isPlayerLead ? ' coalition-order-second' : ' coalition-order-last'}`}
            aria-labelledby="coalition-news-heading"
          >
            <h2 id="coalition-news-heading" className="paper-subhead">Coalition news</h2>
            <div role="status" aria-atomic="true">
              {latest && (
                <article className="coalition-latest">
                  <p className="coalition-paper">{latest.paperName}</p>
                  <h3 className="site-display coalition-latest-title">{latest.text}</h3>
                  {latest.detail && <p className="site-ink-secondary mt-1 text-sm">{latest.detail}</p>}
                </article>
              )}
            </div>
            {handoff && (
              <button type="button" className="site-btn-primary mt-4 coalition-continue-btn" onClick={() => negotiate({ type: 'continue' })}>
                {nextParty ? `Continue to ${nextParty.party}` : 'Return mandate to largest party'}
              </button>
            )}
            {earlierHeadlines.length > 0 && (
              <ul className="coalition-headlines">
                {earlierHeadlines.map(item => <li key={item.id}>{item.text}</li>)}
              </ul>
            )}
          </section>
          <section className="site-card paper-section" aria-labelledby="coalition-partners-heading">
            {!handoff ? (
              <>
                <div className="coalition-section-head">
                  <div>
                    <h2 id="coalition-partners-heading" className="paper-subhead">{coalition.isPlayerLead ? 'Potential partners' : 'Remaining parties'}</h2>
                    <p className="coalition-influence">
                      {Math.round(availableWeight / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence unassigned
                    </p>
                  </div>
                  {partners.length > 1 && (
                    <div className="coalition-sort" role="group" aria-label="Sort potential partners">
                      <span className="coalition-sort-label" aria-hidden="true">Sort</span>
                      {sortOptions.map(option => (
                        <button
                          key={option.value}
                          type="button"
                          className="coalition-sort-btn"
                          aria-pressed={partnerSort === option.value}
                          onClick={() => setPartnerSort(option.value)}
                        >{option.label}</button>
                      ))}
                    </div>
                  )}
                </div>
                {canPropose && availableWeight <= 0 && (
                  <p className="coalition-callout is-warn">All cabinet posts have been promised.</p>
                )}
                {!coalition.cabinetAllocations['Deputy Prime Minister']?.length && (
                  <details className="paper-disclosure coalition-rule">
                    <summary>Deputy post rule</summary>
                    <p>{districtMode
                      ? 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the seats.'
                      : 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the vote.'}</p>
                  </details>
                )}
                {busy && (
                  <div className="coalition-status-banner" role="status">
                    <span className="coalition-status-dot" aria-hidden="true" />
                    <span>{phase === 'reviewing' ? 'The parties are reviewing the terms…' : 'Negotiations are underway…'}</span>
                    {canFastForwardAi && (
                      <button
                        type="button"
                        className="site-btn-secondary paper-chip coalition-skip-btn"
                        onClick={() => negotiate({ type: 'fast-forward' })}
                      >
                        Finish AI talks
                      </button>
                    )}
                  </div>
                )}
                {offer && offeredPartner && dismissedOffer === offer && (
                  <div className="coalition-offer-banner">
                    <span>Cabinet offer from {lead.party} is waiting.</span>
                    <button type="button" className="site-btn-primary paper-chip" onClick={() => setDismissedOffer(undefined)}>
                      View cabinet offer
                    </button>
                  </div>
                )}
                {partners.length > 0 ? (
                  <ul className="coalition-partners">
                    {partners.map(({ partner, fit }) => {
                      const partnerSeats = state.pollResults.find(result => result.candidate.id === partner.id)?.seats ?? 0;
                      const combinedSeats = seats.won + partnerSeats;
                      const seatGap = Math.max(0, majoritySeats - combinedSeats);
                      return (
                        <li
                          key={partner.id}
                          className={`coalition-partner${partner.is_player ? ' is-player' : ''}`}
                          style={{ '--party-colour': partner.colour } as CSSProperties}
                        >
                          <div className="coalition-partner-main">
                            <div className="coalition-partner-head">
                              <span className="coalition-partner-name">
                                <span className="paper-swatch" style={{ backgroundColor: partner.colour }} aria-hidden="true" />
                                {partner.party}{partner.is_player && ' · You'}
                              </span>
                              <span className="coalition-tag-row">
                                {fit.pivotal && <span className="coalition-tag is-good">Secures majority</span>}
                                {fit.redLine && <span className="coalition-tag is-danger">Red line</span>}
                              </span>
                            </div>
                            <p className="coalition-partner-meta">
                              <span>{districtMode
                                ? `${partnerSeats} ${projected ? 'projected ' : ''}${partnerSeats === 1 ? 'seat' : 'seats'}`
                                : `${fit.partnerShare.toFixed(1)}% vote`}</span>
                              <span className={fit.pivotal ? 'is-majority' : undefined}>
                                {districtMode
                                  ? `Combined ${combinedSeats}/${seats.total}${fit.pivotal ? '' : ` · ${seatGap} short`}`
                                  : `Combined ${fit.combinedShare.toFixed(1)}%${fit.pivotal ? '' : ` · ${pointsNeeded(fit.combinedShare)} pp short`}`}
                              </span>
                            </p>
                            <div className="coalition-fit-row">
                              <span className="coalition-fit-label">Policy fit</span>
                              <span className="coalition-fit-track" aria-hidden="true">
                                <span className="coalition-fit-fill" style={{ width: `${Math.max(0, Math.min(100, fit.combinedFit))}%` }} />
                              </span>
                              <span className="coalition-fit-value site-tabular">{fit.combinedFit.toFixed(0)}%</span>
                            </div>
                            {fit.redLine && (
                              <p className="coalition-partner-note">Major disagreement over {fit.objectionIssue}</p>
                            )}
                          </div>
                          {canPropose && availableWeight > 0 && (
                            <button
                              type="button"
                              className="site-btn-secondary coalition-offer-btn"
                              aria-haspopup="dialog"
                              onClick={() => setEditingPartner(partner.id)}
                            >
                              Make offer<span className="sr-only"> to {partner.party}</span>
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="coalition-empty">No parties remain to approach.</p>
                )}
                {canPropose && (
                  <div className="coalition-pass-row">
                    <p>{coalition.minorityMandate
                      ? 'You can also govern without a majority.'
                      : 'This passes the mandate to the next party.'}</p>
                    <button type="button" className="site-btn-secondary" onClick={() => negotiate({ type: 'pass' })}>
                      {coalition.minorityMandate ? 'Form minority government' : 'End mandate'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <h2 id="coalition-partners-heading" className="paper-subhead">What happens next</h2>
                <p className="site-ink-secondary mt-2 text-sm">{nextParty
                  ? `${nextParty.party} is next in line for the mandate.`
                  : 'The largest party can try again and form a minority government.'}</p>
              </>
            )}
          </section>
        </div>
      </div>
      {offer && offeredPartner && dismissedOffer !== offer && !editorPartner && (
        <CabinetOfferDialog
          eyebrow={offer.final ? 'Final terms' : 'Incoming offer'}
          title={offer.final ? 'Final cabinet terms' : `Cabinet offer from ${lead.party}`}
          onClose={() => setDismissedOffer(offer)}
          footer={(
            <>
              <div className="coalition-modal-actions coalition-offer-actions">
                <button
                  type="button"
                  className="paper-btn-primary coalition-primary-action"
                  onClick={() => negotiate({ type: 'respond', offer, response: 'accept' })}
                >Accept offer</button>
                {!offer.final && !coalition.isPlayerLead && (
                  <button type="button" className="paper-btn-secondary" onClick={() => setEditingPartner(offeredPartner.id)}>
                    Counteroffer
                  </button>
                )}
                <button
                  type="button"
                  className="paper-btn-secondary"
                  onClick={() => negotiate({ type: 'respond', offer, response: 'decline' })}
                >Decline</button>
                <button type="button" className="paper-btn-secondary" onClick={() => setDismissedOffer(offer)}>Review later</button>
              </div>
            </>
          )}
        >
          <div className="coalition-offer-summary">
            <div className="coalition-metrics">
              <div className="coalition-metric">
                <span className="coalition-metric-label">Cabinet share</span>
                <strong className="coalition-metric-value">{offerCabinetShare}%</strong>
              </div>
              <div className="coalition-metric">
                <span className="coalition-metric-label">Posts</span>
                <strong className="coalition-metric-value">{offer.positions.length}</strong>
              </div>
              {offerFit && (
                <div className="coalition-metric">
                  <span className="coalition-metric-label">Policy fit</span>
                  <strong className="coalition-metric-value">{offerFit.compatibility.toFixed(0)}%</strong>
                </div>
              )}
            </div>
            {offerFit && (
              <p className="coalition-package-fit">
                Main disagreement: {offerFit.issue}.
                {offerFit.pivotal && ' Accepting would secure a majority.'}
              </p>
            )}
            {offerFit?.redLine && (
              <p className="coalition-callout is-danger">
                {offeredPartner.party} has a red line over {offerFit.objectionIssue}.
              </p>
            )}
          </div>
          <h3 className="coalition-subhead">Cabinet posts for {offeredPartner.party}</h3>
          <ul className="coalition-offer-posts">
            {[...new Set(offer.positions)].map(office => {
              const count = offer.positions.filter(position => position === office).length;
              return (
                <li key={office} className="coalition-offer-post">
                  {formatCabinetPosition(office, officeTitle)}{count > 1 && ` ×${count}`}
                </li>
              );
            })}
          </ul>
        </CabinetOfferDialog>
      )}
      {editorPartner && (canPropose || offer?.partnerId === editorPartner.id) && (
        <PackageEditor coalition={coalition} partner={editorPartner} pollResults={state.pollResults} officeTitle={officeTitle} projected={projected}
          initial={offer?.positions} offer={offer} onClose={() => setEditingPartner(null)}
          onSend={positions => {
            if (offer) negotiate({ type: 'counter', offer, positions });
            else negotiate({ type: 'propose', partnerId: editorPartner.id, positions });
            setEditingPartner(null);
          }} />
      )}
    </div>
  );
}
