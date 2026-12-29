import { useEffect, useState, type ReactNode } from 'react';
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
  const majorityGap = Math.max(0, MAJORITY_THRESHOLD + 0.05 - current).toFixed(1);
  const seats = coalitionSeatInfo(coalition, pollResults);
  const majoritySeats = Math.floor(seats.total / 2) + 1;
  const seatsNeeded = Math.max(0, majoritySeats - seats.won);
  return (
    <section className="site-card paper-section" aria-label="Coalition strength">
      <div className="coalition-strength-head">
        <div>
          <h2 className="paper-kicker">{projected ? 'Projected coalition' : 'Current coalition'} {districtMode ? 'seats' : 'strength'}</h2>
          <strong className="coalition-strength-value">
            {districtMode
              ? <>{seats.won} <span>/ {seats.total} {projected ? 'projected ' : ''}seats</span></>
              : `${current.toFixed(1)}%`}
          </strong>
        </div>
        <p className="site-ink-secondary text-sm">
          {current > MAJORITY_THRESHOLD ? 'Majority secured'
            : coalition.minorityMandate ? 'Minority government permitted'
              : districtMode ? `${seatsNeeded} more ${seatsNeeded === 1 ? 'seat' : 'seats'} needed for a majority${projected ? ' (projected from the current poll)' : ''}`
                : `${majorityGap} percentage points needed to pass 50% of votes`}
        </p>
      </div>
      <div className="coalition-meter" aria-hidden="true">
        {coalition.coalitionPartners.map(party => (
          <div key={party.id} style={{ width: `${mandate[party.party] ?? 0}%`, backgroundColor: party.colour }} />
        ))}
        <div className="coalition-meter-mid" />
      </div>
      <div className="coalition-legend">
        {coalition.coalitionPartners.map(party => {
          const partySeats = pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0;
          return (
            <span key={party.id} className="coalition-legend-item">
              <span className="paper-swatch" style={{ backgroundColor: party.colour, marginRight: 0 }} aria-hidden="true" />
              {party.party} · {districtMode
                ? `${partySeats} ${partySeats === 1 ? 'seat' : 'seats'}${projected ? ' (projected)' : ''}`
                : `${(percentages[party.party] ?? 0).toFixed(1)}%`}
            </span>
          );
        })}
      </div>
      <div className="paper-ideology">
        <h3 className="paper-subhead">Current coalition ideology</h3>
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

  function updatePosition(name: string, change: number) {
    if (change > 0) setPositions(current => [...current, name]);
    else setPositions(current => current.filter((_, index) => index !== current.indexOf(name)));
  }

  return (
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="package-title"
        className="paper-modal"
        onClick={event => event.stopPropagation()}
      >
        <h2 id="package-title" className="paper-modal-title">
          {counter ? `Counteroffer to ${lead.party}` : `Cabinet offer to ${partner.party}`}
        </h2>
        <p className="paper-modal-text mt-2">
          {fit.compatibility.toFixed(0)}% policy compatibility with {lead.party}. Biggest disagreement is over {fit.issue}.
          {fit.pivotal && ' A deal would secure a majority.'}
        </p>
        {!counter && fit.redLine && (
          <p className="paper-warning mt-2">
            {partner.party} is likely to refuse over differences on {fit.objectionIssue}.
          </p>
        )}
        <p className="paper-modal-text mt-2">
          {partner.party} prioritises {preferences.map(name => formatCabinetPosition(name, officeTitle)).join(', ')}.
        </p>
        <div className="paper-stat-box mt-3">
          <p><strong>{positions.length} {positions.length === 1 ? 'post' : 'posts'} · {offeredShare}% of cabinet influence</strong></p>
          <p>
            {districtMode
              ? `${partnerSeats} ${projected ? 'projected ' : ''}${partnerSeats === 1 ? 'seat' : 'seats'} ${coalition.minorityMandate || fit.pivotal
                ? 'in the proposed coalition'
                : 'toward the majority threshold'}.`
              : `${expectedShare}% of ${coalition.minorityMandate || fit.pivotal
                ? 'the proposed coalition’s votes'
                : 'the vote share needed for a majority'}.`}
          </p>
          {counter && <p>Original offer gave you {Math.round(initialWeight / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence.</p>}
          {!counter && !fit.redLine && positions.length > 0 && !fit.fair && (
            <p className="paper-warning mt-1">{partner.party} is likely to turn down this share of the cabinet.</p>
          )}
          {!fit.affordable && (
            <p className="paper-warning mt-1">{counter
              ? 'The lead party is unlikely to concede this much cabinet control.'
              : 'Offering too many positions may give this party too much power in your coalition.'}</p>
          )}
          {approvalImpact && approvalImpact.total > 0 && (
            <p className="paper-warning mt-1">
              If the government is formed with this cabinet, starting approval would fall by {approvalImpact.total} {approvalImpact.total === 1 ? 'point' : 'points'}
              {approvalImpact.ideology > 0 && approvalImpact.cabinet > 0 ? ' for policy differences and unbalanced cabinet concessions'
                : approvalImpact.ideology > 0 ? ' for policy differences' : ' for unbalanced cabinet concessions'}.
              {approvalImpact.cabinet > 0 && ` ${lead.party} would hold ${Math.round(approvalImpact.leadShare * 100)}% of cabinet posts.`}
            </p>
          )}
        </div>
        <ul className="paper-option-grid mt-3">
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
                    <div className="paper-stepper">
                      <button
                        type="button"
                        className="paper-btn-secondary paper-step-btn"
                        disabled={!count}
                        aria-label={`Remove ${label}`}
                        onClick={() => updatePosition(office.name, -1)}
                      >−</button>
                      <span className="site-tabular">{count} / {office.slots}</span>
                      <button
                        type="button"
                        className="paper-btn-secondary paper-step-btn"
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
        <div className="paper-modal-actions">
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
  );
}

function CabinetOfferDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const dialog = useDialogBehavior(onClose);
  return (
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cabinet-offer-title"
        className="paper-modal paper-modal-offer"
        onClick={event => event.stopPropagation()}
      >
        {children}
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
  const inCampaign = state.currentPoll < getElectionWeek(state);
  const hasMajority = coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD;
  const latest = coalition.headlines.at(-1);

  if (phase === 'complete') {
    return (
      <div className="paper-results coalition-page">
        <div className="paper-results-inner coalition-shell">
          <header className="coalition-complete-head">
            <p className="site-eyebrow">Coalition talks concluded</p>
            <h1 className="site-display paper-hero-title">
              {hasMajority ? 'Coalition Government Formed' : 'Minority Government'}
            </h1>
            <p className="site-ink-secondary mt-2">
              {lead.party} leads with {districtMode
                ? `${seats.won} of ${seats.total} ${inCampaign ? 'projected ' : ''}seats${inCampaign ? ' if an election were held today' : ''}`
                : `${coalition.currentCoalitionPercentage.toFixed(1)}% combined ${inCampaign ? 'polling ' : ''}support`}.
            </p>
            {inCampaign && (
              <p className="site-muted mt-2 text-sm">Based on the current poll projection; no election has been held yet.</p>
            )}
            {latest?.detail && <p className="site-muted mt-2 text-sm">{latest.detail}</p>}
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
              {inCampaign ? 'Return to Campaign' : 'View Final Results'}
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

  return (
    <div className="paper-results coalition-page">
      <div className="paper-results-inner coalition-shell">
        <header className="coalition-head">
          <h1 className="site-display paper-hero-title">Coalition Formation</h1>
          <p className="site-ink-secondary mt-1 text-sm">
            {handoff ? 'Negotiations have ended' : coalition.isPlayerLead ? 'You are leading negotiations' : `${lead.party} is leading negotiations`}
          </p>
        </header>
        <CoalitionStrength coalition={coalition} pollResults={state.pollResults} projected={inCampaign} />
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
              <button type="button" className="site-btn-primary mt-4" onClick={() => negotiate({ type: 'continue' })}>
                {nextParty ? `Continue to ${nextParty.party}` : 'Return mandate to largest party'}
              </button>
            )}
            {earlierHeadlines.length > 0 && (
              <ul className="coalition-headlines">
                {earlierHeadlines.map(item => <li key={item.id}>{item.text}</li>)}
              </ul>
            )}
          </section>
          <section className="site-card paper-section">
            {!handoff ? (
              <>
                <h2 className="paper-subhead">{coalition.isPlayerLead ? 'Potential partners' : 'Remaining parties'}</h2>
                <p className="site-ink-secondary text-sm">
                  {Math.round(availableWeight / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence unassigned.
                </p>
                {canPropose && availableWeight <= 0 && <p className="paper-warning mt-1">All cabinet posts have been promised.</p>}
                {!coalition.cabinetAllocations['Deputy Prime Minister']?.length && (
                  <p className="site-muted mt-1 text-xs">
                    {districtMode
                      ? 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the seats.'
                      : 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the vote.'}
                  </p>
                )}
                {offer && offeredPartner && dismissedOffer === offer && (
                  <button type="button" className="site-btn-primary mt-3" onClick={() => setDismissedOffer(undefined)}>
                    View cabinet offer
                  </button>
                )}
                {phase === 'reviewing' && <p className="paper-warning mt-2">The parties are reviewing the terms.</p>}
                {coalition.availablePartners.length > 1 && (
                  <label className="site-ink-secondary mt-3 flex items-center gap-2 text-sm">
                    Sort by
                    <select
                      className="site-input paper-select"
                      value={partnerSort}
                      onChange={event => setPartnerSort(event.target.value as typeof partnerSort)}
                    >
                      <option value="usefulness">Usefulness</option>
                      <option value="compatibility">Compatibility</option>
                      <option value="votes">{districtMode ? (inCampaign ? 'Projected seats' : 'Seats') : 'Vote share'}</option>
                    </select>
                  </label>
                )}
                <ul className="coalition-partners">
                  {partners.map(({ partner, fit }) => {
                    const partnerSeats = state.pollResults.find(result => result.candidate.id === partner.id)?.seats ?? 0;
                    return (
                      <li key={partner.id} className="coalition-partner">
                        <div>
                          <span className="coalition-partner-name">
                            <span className="paper-swatch" style={{ backgroundColor: partner.colour }} aria-hidden="true" />
                            {partner.party}{partner.is_player && ' · You'}
                          </span>
                          <p className="site-ink-secondary mt-0.5 text-xs">
                            {districtMode
                              ? `${partnerSeats} ${inCampaign ? 'projected ' : ''}${partnerSeats === 1 ? 'seat' : 'seats'}`
                              : `${fit.partnerShare.toFixed(1)}% vote`} · {fit.combinedFit.toFixed(0)}% policy fit
                            {fit.redLine && ` · Major disagreement over ${fit.objectionIssue}`}
                            {fit.pivotal && ' · Could secure a majority'}
                          </p>
                        </div>
                        {canPropose && availableWeight > 0 && (
                          <button type="button" className="site-btn-secondary paper-chip" onClick={() => setEditingPartner(partner.id)}>
                            Make offer<span className="sr-only"> to {partner.party}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {canPropose && (
                  <button type="button" className="site-btn-secondary paper-chip mt-3" onClick={() => negotiate({ type: 'pass' })}>
                    {coalition.minorityMandate ? 'Form minority government' : 'End mandate'}
                  </button>
                )}
              </>
            ) : (
              <>
                <h2 className="paper-subhead">What happens next</h2>
                <p className="site-ink-secondary mt-2 text-sm">{nextParty
                  ? `${nextParty.party} will receive the mandate when you continue.`
                  : 'The largest party can try again and form a minority government with or without coalition partners.'}</p>
              </>
            )}
          </section>
        </div>
      </div>
      {offer && offeredPartner && dismissedOffer !== offer && !editorPartner && (
        <CabinetOfferDialog onClose={() => setDismissedOffer(offer)}>
          <h2 id="cabinet-offer-title" className="paper-modal-title">
            {offer.final ? 'Final cabinet terms' : `Cabinet offer from ${lead.party}`}
          </h2>
          <p className="paper-modal-text mt-2">
            {offeredPartner.party} would receive {Math.round(cabinetWeight(offer.positions) / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence.
          </p>
          {offerFit && (
            <p className="paper-modal-text mt-1">
              {offerFit.compatibility.toFixed(0)}% policy fit · Biggest disagreement is over {offerFit.issue}.
              {offerFit.pivotal && ' Accepting would secure a majority.'}
            </p>
          )}
          <ul className="paper-offer-posts">
            {[...new Set(offer.positions)].map(office => {
              const count = offer.positions.filter(position => position === office).length;
              return (
                <li key={office} className="paper-offer-post">
                  {formatCabinetPosition(office, officeTitle)}{count > 1 && ` ×${count}`}
                </li>
              );
            })}
          </ul>
          <div className="paper-modal-actions paper-modal-actions-rule">
            <button type="button" className="paper-btn-primary" onClick={() => negotiate({ type: 'respond', offer, response: 'accept' })}>Accept offer</button>
            {!offer.final && !coalition.isPlayerLead && (
              <button type="button" className="paper-btn-secondary" onClick={() => setEditingPartner(offeredPartner.id)}>Counteroffer</button>
            )}
            <button type="button" className="paper-btn-secondary" onClick={() => negotiate({ type: 'respond', offer, response: 'decline' })}>Decline</button>
            <button type="button" className="paper-btn-secondary" onClick={() => setDismissedOffer(offer)}>Review later</button>
          </div>
        </CabinetOfferDialog>
      )}
      {editorPartner && (canPropose || offer?.partnerId === editorPartner.id) && (
        <PackageEditor coalition={coalition} partner={editorPartner} pollResults={state.pollResults} officeTitle={officeTitle} projected={inCampaign}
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
