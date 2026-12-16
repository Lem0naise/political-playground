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

function coalitionSeatInfo(coalition: CoalitionState, pollResults: PollResult[]) {
  const total = pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0);
  const won = coalition.coalitionPartners.reduce((sum, party) =>
    sum + (pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0), 0);
  return { total, won };
}
import CabinetView from './CabinetView';

const panel = 'campaign-board rounded-xl p-4 sm:p-5';
const button = 'rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50';
const primary = `${button} bg-yellow-400 text-slate-950 hover:bg-yellow-300`;
const secondary = `${button} border border-slate-600 bg-slate-700 text-slate-100 hover:bg-slate-600`;

function CoalitionStrength({ coalition, pollResults }: { coalition: CoalitionState; pollResults: PollResult[] }) {
  const percentages = Object.fromEntries(pollResults.map(result => [result.candidate.party, result.percentage]));
  const districtMode = pollResults.some(result => result.seats !== undefined);
  const mandate = mandateScores(pollResults);
  const ideology = calculateWeightedIdeology(coalition.coalitionPartners, percentages);
  const current = coalition.currentCoalitionPercentage;
  const majorityGap = (MAJORITY_THRESHOLD + 0.1 - current).toFixed(1);
  const seats = coalitionSeatInfo(coalition, pollResults);
  const majoritySeats = Math.floor(seats.total / 2) + 1;
  const seatsNeeded = Math.max(0, majoritySeats - seats.won);
  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-sm font-medium text-slate-300">Current Coalition {districtMode ? 'Seats' : 'Strength'}</h2>
          <strong className="text-3xl font-bold tabular-nums text-white">
            {districtMode ? <>{seats.won} <span className="text-lg font-medium text-slate-400">/ {seats.total} seats</span></> : `${current.toFixed(1)}%`}
          </strong>
        </div>
        <p className="text-sm text-slate-300">{current > MAJORITY_THRESHOLD ? 'Majority secured'
          : coalition.minorityMandate ? 'Minority government permitted'
            : districtMode ? `${seatsNeeded} more ${seatsNeeded === 1 ? 'seat' : 'seats'} needed for a majority`
              : `${majorityGap} percentage points needed for 50.1% of votes`}</p>
      </div>
      <div className="relative flex h-2.5 overflow-hidden rounded-full bg-slate-700" aria-hidden="true">
        {coalition.coalitionPartners.map(party => (
          <div key={party.id} style={{ width: `${mandate[party.party] ?? 0}%`, backgroundColor: party.colour }} />
        ))}
        <div className="absolute inset-y-0 left-1/2 w-px bg-white" />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
        {coalition.coalitionPartners.map(party => {
          const partySeats = pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0;
          return (
            <span key={party.id} className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: party.colour }} />
              {party.party} · {districtMode
                ? `${partySeats} ${partySeats === 1 ? 'seat' : 'seats'}`
                : `${(percentages[party.party] ?? 0).toFixed(1)}%`}
            </span>
          );
        })}
      </div>
      <div className="mt-4 border-t border-slate-700 pt-3">
        <h3 className="mb-1 text-sm font-semibold text-slate-100">Current coalition ideology</h3>
        {getIdeologyProfile(ideology, 'inline')}
      </div>
    </section>
  );
}

interface PackageEditorProps {
  coalition: CoalitionState;
  partner: Candidate;
  pollResults: PollResult[];
  officeTitle: string;
  offer?: CoalitionOffer;
  initial?: string[];
  onClose: () => void;
  onSend: (positions: string[]) => void;
}

function PackageEditor({ coalition, partner, pollResults, officeTitle, offer, initial = [], onClose, onSend }: PackageEditorProps) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="package-title"
        className={`${panel} max-h-[90vh] w-full max-w-2xl overflow-y-auto`}>
        <h2 id="package-title" className="text-xl font-bold text-white">
          {counter ? `Counteroffer to ${lead.party}` : `Cabinet offer to ${partner.party}`}
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          {fit.compatibility.toFixed(0)}% policy compatibility with {lead.party}. Biggest disagreement is over {fit.issue}.
          {fit.pivotal && ' A deal would secure a majority.'}
        </p>
        {!counter && fit.redLine && <p className="mt-2 text-sm text-amber-200">
          {partner.party} is likely to refuse over differences on {fit.objectionIssue}.
        </p>}
        <p className="mt-2 text-sm text-slate-300">
          {partner.party} prioritises {preferences.map(name => formatCabinetPosition(name, officeTitle)).join(', ')}.
        </p>
        <div className="mt-4 rounded-lg border border-slate-600 bg-slate-950/50 p-3 text-sm text-slate-300">
          <p><strong className="text-slate-100">{positions.length} {positions.length === 1 ? 'post' : 'posts'} · {offeredShare}% of cabinet influence</strong></p>
          <p>
            {expectedShare}% of {coalition.minorityMandate || fit.pivotal ? (districtMode ? 'the proposed coalition’s seats' : 'the proposed coalition’s votes') : (districtMode ? 'the seats needed for a majority' : 'the vote share needed for a majority')}.</p>
          {counter && <p>Original offer gave you {Math.round(initialWeight / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence.</p>}
          {!counter && !fit.redLine && positions.length > 0 && !fit.fair && <p className="mt-1 text-amber-200">{partner.party} is likely to turn down this share of the cabinet.</p>}
          {!fit.affordable && <p className="mt-1 text-amber-200">{counter
            ? 'The lead party is unlikely to concede this much cabinet contorl..'
            : 'Offering too many positions may give this party too much power in your coalition.'}</p>}
          {approvalImpact && approvalImpact.total > 0 && <p className="mt-1 text-amber-200">
            If the government is formed with this cabinet, starting approval would fall by {approvalImpact.total} {approvalImpact.total === 1 ? 'point' : 'points'}
            {approvalImpact.ideology > 0 && approvalImpact.cabinet > 0 ? ' for policy differences and unbalanced cabinet concessions'
              : approvalImpact.ideology > 0 ? ' for policy differences' : ' for unbalanced cabinet concessions'}.
            {approvalImpact.cabinet > 0 && ` ${lead.party} would hold ${Math.round(approvalImpact.leadShare * 100)}% of cabinet posts.`}
          </p>}
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {available.map(office => {
            const count = positions.filter(position => position === office.name).length;
            const label = formatCabinetPosition(office.name, officeTitle);
            const selected = count > 0;
            const tile = `rounded-lg border p-2 ${selected ? 'border-amber-400/70 bg-amber-950/30' : 'border-slate-700 bg-slate-800/50'}`;
            const title = (
              <span className="text-sm text-slate-100">{label}
                <span className="ml-2 text-xs text-slate-400">{office.importance} weight{preferences.includes(office.name) && ' · Priority'}</span>
              </span>
            );
            return (
              <li key={office.name}>
                {office.slots > 1 ? (
                  <div className={`flex h-full items-center justify-between gap-2 ${tile}`}>
                    {title}
                    <div className="flex items-center gap-2">
                      <button type="button" className={secondary} disabled={!count} aria-label={`Remove ${label}`}
                        onClick={() => updatePosition(office.name, -1)}>−</button>
                      <span className="text-sm">{count} / {office.slots}</span>
                      <button type="button" className={secondary} disabled={count >= office.slots} aria-label={`Add ${label}`}
                        onClick={() => updatePosition(office.name, 1)}>+</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className={`h-full min-h-11 w-full cursor-pointer text-left hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-yellow-300 ${tile}`}
                    aria-pressed={selected} onClick={() => updatePosition(office.name, selected ? -1 : 1)}>
                    {title}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap justify-end gap-3">
          <button type="button" className={secondary} onClick={onClose}>Cancel</button>
          <button type="button" className={primary} disabled={!positions.length || !hasChanges}
            onClick={() => onSend(positions)}>{counter ? 'Send counteroffer' : 'Send offer'}</button>
        </div>
      </div>
    </div>
  );
}

function CabinetOfferDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const dialog = useDialogBehavior(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" onClick={onClose}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="cabinet-offer-title"
        className={`${panel} max-h-[90dvh] w-full max-w-xl overflow-auto border border-amber-300/40 shadow-2xl`}
        onClick={event => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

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
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white sm:p-6">
        <div className="mx-auto max-w-5xl space-y-5">
          <header className="text-center">
            <h1 className="campaign-status text-2xl font-bold sm:text-4xl">
              {hasMajority ? 'Coalition Government Formed' : 'Minority Government'}
            </h1>
            <p className="mt-2 text-slate-300">{lead.party} leads with {districtMode
              ? `${seats.won} of ${seats.total} seats (${coalition.currentCoalitionPercentage.toFixed(1)}%)`
              : `${coalition.currentCoalitionPercentage.toFixed(1)}% combined support`}.</p>
            {latest?.detail && <p className="mt-2 text-sm text-slate-300">{latest.detail}</p>}
          </header>
          <CabinetView cabinetAllocations={coalition.cabinetAllocations} winningParty={lead} candidates={state.candidates}
            headOfGovernmentTitle={officeTitle} />
          <section className={panel}>
            <h2 className="mb-2 font-semibold">Coalition ideology</h2>
            {getIdeologyProfile(calculateWeightedIdeology(coalition.coalitionPartners,
              Object.fromEntries(state.pollResults.map(result => [result.candidate.party, result.percentage]))), 'inline')}
          </section>
          <div className="text-center">
            <button type="button" className={primary} onClick={inCampaign ? resumeCampaign : () => setGamePhase('results')}>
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="border-b border-amber-300/35 pb-4">
          <h1 className="newspaper-header text-3xl font-bold sm:text-5xl">Coalition Formation</h1>
          <p className="mt-1 text-sm text-slate-300">
            {handoff ? 'Negotiations have ended' : coalition.isPlayerLead ? 'You are leading negotiations' : `${lead.party} is leading negotiations`}
          </p>
        </header>
        <CoalitionStrength coalition={coalition} pollResults={state.pollResults} />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className={`${panel} ${handoff ? '' : coalition.isPlayerLead ? 'order-2' : 'lg:order-2'}`} aria-labelledby="coalition-news-heading">
            <h2 id="coalition-news-heading" className="font-semibold">Coalition News</h2>
            <div role="status" aria-atomic="true">
              {latest && (
                <article className="mt-3 border-y border-amber-300/35 py-3">
                  <p className="text-xs uppercase tracking-wide text-amber-200">{latest.paperName}</p>
                  <h3 className="newspaper-header mt-1 text-xl leading-tight">{latest.text}</h3>
                  {latest.detail && <p className="mt-1 text-sm text-slate-300">{latest.detail}</p>}
                </article>
              )}
            </div>
            {handoff && (
              <button type="button" className={`mt-4 ${primary}`} onClick={() => negotiate({ type: 'continue' })}>
                {nextParty ? `Continue to ${nextParty.party}` : 'Return mandate to largest party'}
              </button>
            )}
            {earlierHeadlines.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-700 text-sm text-slate-300">
                {earlierHeadlines.map(item => <li key={item.id} className="py-2">{item.text}</li>)}
              </ul>
            )}
          </section>
          <section className={panel}>
            {!handoff ? (
              <>
                <h2 className="font-semibold">{coalition.isPlayerLead ? 'Potential Partners' : 'Remaining Parties'}</h2>
                <p className="mt-1 text-sm text-slate-300">{Math.round(availableWeight / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence unassigned.</p>
                {canPropose && availableWeight <= 0 && <p className="mt-1 text-sm text-amber-200">All cabinet posts have been promised.</p>}
                {!coalition.cabinetAllocations['Deputy Prime Minister']?.length && <p className="mt-1 text-xs text-slate-400">
                  {districtMode ? 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the seats.' : 'If unassigned at formation, the deputy post goes to the largest junior partner with at least 10% of the vote.'}
                </p>}
                {offer && offeredPartner && dismissedOffer === offer && (
                  <button type="button" className={`mt-3 ${primary}`} onClick={() => setDismissedOffer(undefined)}>
                    View cabinet offer
                  </button>
                )}
                {phase === 'reviewing' && <p className="mt-2 text-sm text-amber-200">The parties are reviewing the terms.</p>}
                {coalition.availablePartners.length > 1 && (
                  <label className="mt-3 flex items-center gap-2 text-sm text-slate-300">
                    Sort by
                    <select className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-slate-100"
                      value={partnerSort} onChange={event => setPartnerSort(event.target.value as typeof partnerSort)}>
                      <option value="usefulness">Usefulness</option>
                      <option value="compatibility">Compatibility</option>
                      <option value="votes">{districtMode ? 'Seats' : 'Vote share'}</option>
                    </select>
                  </label>
                )}
                <ul className="mt-3 max-h-96 space-y-2 overflow-auto">
                  {partners
                    .map(({ partner, fit }) => (
                      <li key={partner.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/60 p-3">
                        <div>
                          <span className="font-semibold"><span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: partner.colour }} />{partner.party}{partner.is_player && ' · You'}</span>
                          <p className="text-xs text-slate-300">{fit.partnerShare.toFixed(1)}% {districtMode ? 'of seats' : 'vote'} · {fit.combinedFit.toFixed(0)}% policy fit
                            {fit.redLine && ` · Major disagreement over ${fit.objectionIssue}`}
                            {fit.pivotal && ' · Could secure a majority'}
                          </p>
                        </div>
                        {canPropose && availableWeight > 0 && (
                          <button type="button" className={secondary} onClick={() => setEditingPartner(partner.id)}>
                            Make offer<span className="sr-only"> to {partner.party}</span>
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
                {canPropose && <button type="button" className={`mt-3 ${secondary}`} onClick={() => negotiate({ type: 'pass' })}>{coalition.minorityMandate ? 'Form minority government' : 'End mandate'}</button>}
              </>
            ) : (
              <>
                <h2 className="font-semibold">What happens next</h2>
                <p className="mt-2 text-sm text-slate-300">{nextParty
                  ? `${nextParty.party} will receive the mandate when you continue.` : 'The largest party can try again and form a minority government with or without coalition partners.'}</p>
              </>
            )}
          </section>
        </div>
      </div>
      {offer && offeredPartner && dismissedOffer !== offer && !editorPartner && (
        <CabinetOfferDialog onClose={() => setDismissedOffer(offer)}>
          <h2 id="cabinet-offer-title" className="newspaper-header text-2xl font-bold">{offer.final ? 'Final cabinet terms' : `Cabinet offer from ${lead.party}`}</h2>
          <p className="mt-2 text-sm text-slate-300">
            {offeredPartner.party} would receive {Math.round(cabinetWeight(offer.positions) / TOTAL_CABINET_WEIGHT * 100)}% of cabinet influence.
          </p>
          {offerFit && <p className="mt-1 text-sm text-slate-300">
            {offerFit.compatibility.toFixed(0)}% policy fit · Biggest disagreement is over {offerFit.issue}.
            {offerFit.pivotal && ' Accepting would secure a majority.'}
          </p>}
          <ul className="my-3 flex flex-wrap gap-2 text-sm text-slate-100">
            {[...new Set(offer.positions)].map(office => {
              const count = offer.positions.filter(position => position === office).length;
              return <li key={office} className="rounded border border-slate-600 bg-slate-950/40 px-2 py-1">{formatCabinetPosition(office, officeTitle)}{count > 1 && ` ×${count}`}</li>;
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-700 pt-4">
            <button type="button" className={primary} onClick={() => negotiate({ type: 'respond', offer, response: 'accept' })}>Accept offer</button>
            {!offer.final && !coalition.isPlayerLead && (
              <button type="button" className={secondary} onClick={() => setEditingPartner(offeredPartner.id)}>Counteroffer</button>
            )}
            <button type="button" className={secondary} onClick={() => negotiate({ type: 'respond', offer, response: 'decline' })}>Decline</button>
            <button type="button" className={secondary} onClick={() => setDismissedOffer(offer)}>Review later</button>
          </div>
        </CabinetOfferDialog>
      )}
      {editorPartner && (canPropose || offer?.partnerId === editorPartner.id) && (
        <PackageEditor coalition={coalition} partner={editorPartner} pollResults={state.pollResults} officeTitle={officeTitle}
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
