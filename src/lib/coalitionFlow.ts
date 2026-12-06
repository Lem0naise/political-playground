import {
  allocateCoalitionCabinet, assessPackage, assessPartner, assignCabinetPackage,
  buildCabinetCounteroffer, buildCabinetOffer, fillCabinet, formationApprovalImpact, isValidPackage,
} from '@/lib/coalitionEngine';
import { newsItem } from '@/lib/newsroom';
import { getPaperAssignment } from '@/lib/newsPaperStyles';
import { getElectionWeek } from '@/lib/snapElection';
import { APPROVAL_START, MAJORITY_THRESHOLD, type Candidate, type CoalitionOffer, type CoalitionReview, type CoalitionState, type GameState } from '@/types/game';

const MAX_AI_APPROACHES = 4;
const REVIEW_TIME = 1100;

export type CoalitionCommand =
  | { type: 'advance' }
  | { type: 'pass' }
  | { type: 'continue' }
  | { type: 'propose'; partnerId: number; positions: string[] }
  | { type: 'respond'; offer: CoalitionOffer; response: 'accept' | 'decline' }
  | { type: 'counter'; offer: CoalitionOffer; positions: string[] };

function rankedResults(state: GameState) {
  const live = new Map(state.candidates.map(candidate => [candidate.id, candidate]));
  return state.pollResults.flatMap(result => {
    const candidate = live.get(result.candidate.id);
    return candidate?.party === result.candidate.party ? [{ ...result, candidate }] : [];
  }).sort((a, b) => b.percentage - a.percentage);
}

function publish(state: GameState, coalition: CoalitionState, text: string, detail?: string): CoalitionState {
  const previousId = coalition.headlines.at(-1)?.id;
  const sequence = previousId ? Number(previousId.split(':').at(-1)) + 1 : 1;
  const id = `coalition:${state.currentPoll}:${sequence}`;
  const paper = getPaperAssignment(state.eventVariables, state.country, id);
  return {
    ...coalition,
    headlines: [...coalition.headlines, {
      ...newsItem(text, { id, detail, category: 'coalition', priority: 'high' }),
      paperName: paper.name, paperKey: paper.style.key,
    }].slice(-24),
  };
}

function beginMandate(state: GameState, index: number, headlines: CoalitionState['headlines'] = [], minorityMandate = false): CoalitionState {
  const results = rankedResults(state);
  const { candidate, percentage } = results[index];
  return publish(state, {
    coalitionPartners: [candidate],
    currentCoalitionPercentage: percentage,
    availablePartners: results.filter(result => result.candidate.id !== candidate.id).map(result => result.candidate),
    cabinetAllocations: {},
    isPlayerLead: !!candidate.is_player,
    negotiationPhase: 'partner-selection',
    attemptingPartyIndex: index,
    minorityMandate,
    approaches: 0,
    headlines,
  }, `${candidate.party} given the mandate to form a government`,
  minorityMandate ? 'The largest party returns to the table and can take office with a minority coalition.'
    : index === 0 ? 'No party won a majority. The largest party opens talks.' : 'The previous mandate ended without a deal.');
}

export function startGovernmentFormation(state: GameState): GameState {
  if (state.phase !== 'campaign' && state.phase !== 'results') return state;
  const winner = rankedResults(state)[0];
  if (!winner) return state;
  if (winner.percentage > MAJORITY_THRESHOLD) {
    if (state.phase === 'results') return state;
    const announcement = newsItem(`${winner.candidate.party} takes office with a majority`, { category: 'government', priority: 'high' });
    return {
      ...state, incumbentGovernment: [winner.candidate.party],
      incumbentCabinet: fillCabinet({}, winner.candidate.party),
      governmentMandate: Object.fromEntries(state.pollResults.map(row => [row.candidate.party, row.percentage])),
      coalitionTension: undefined, confidenceSupport: undefined,
      governmentApproval: APPROVAL_START, previousApproval: APPROVAL_START,
      governmentVoteShare: winner.percentage, lowConfidencePolls: 0, governmentCollapse: undefined,
      governmentShockThisWeek: 0, weeksInGovernment: 0,
      politicalNews: [announcement, ...state.politicalNews].slice(0, 12),
    };
  }
  return { ...state, phase: 'coalition', coalitionState: beginMandate(state, 0) };
}

export function restoreCoalitionState(state: GameState): GameState {
  const legacyOpening = state.phase === 'campaign' && state.currentPoll === 2 && !state.incumbentGovernment?.length
    && (state.pendingEventContext?.source === 'formation' || state.pendingPlayerEvent?.choices.some(choice =>
      choice.internalAction?.type === 'START_COALITION' || choice.internalAction?.type === 'AUTO_FORM_GOVERNMENT'));
  if (legacyOpening) return startGovernmentFormation({ ...state, pendingPlayerEvent: null, pendingEventContext: null });
  if (state.phase !== 'coalition' && state.phase !== 'results') return state;
  const coalition = state.coalitionState;
  if (!coalition) {
    if (state.phase !== 'coalition') return state;
    return startGovernmentFormation({ ...state, phase: state.currentPoll < getElectionWeek(state) ? 'campaign' : 'results' });
  }
  if (coalition.headlines) return state;

  const legacy = coalition as CoalitionState & { coalitionLog?: string[]; playerOffer?: { offeredPositions: string[] } };
  const oldOffer = legacy.playerOffer;
  const playerPartner = coalition.availablePartners.find(partner => partner.is_player);
  const normalized: CoalitionState = {
    ...coalition,
    attemptingPartyIndex: Math.max(0, rankedResults(state).findIndex(result => result.candidate.id === coalition.coalitionPartners[0]?.id)),
    negotiationPhase: coalition.negotiationPhase === 'complete' ? 'complete' : 'partner-selection',
    approaches: 0,
    headlines: [],
    offer: oldOffer && playerPartner && coalition.negotiationPhase !== 'complete'
      && isValidPackage(oldOffer.offeredPositions, coalition.cabinetAllocations)
      ? { partnerId: playerPartner.id, positions: oldOffer.offeredPositions, final: false } : undefined,
  };
  return { ...state, coalitionState: (legacy.coalitionLog ?? []).slice(-8)
    .reduce((current, headline) => publish(state, current, headline), normalized) };
}

function finish(state: GameState, coalition: CoalitionState, minority: boolean): CoalitionState {
  const winner = coalition.coalitionPartners[0];
  const complete: CoalitionState = {
    ...coalition,
    availablePartners: [],
    cabinetAllocations: allocateCoalitionCabinet(coalition, state.pollResults),
    offer: undefined, review: undefined,
    negotiationPhase: 'complete',
  };
  const impact = formationApprovalImpact(complete);
  const reasons = [
    impact.ideology ? `${impact.ideology} for policy differences` : '',
    impact.cabinet ? `${impact.cabinet} because ${winner.party} holds only ${Math.round(impact.leadShare * 100)}% of cabinet posts` : '',
  ].filter(Boolean);
  return publish(state, complete, minority ? `${winner.party} to lead a minority government` : `${winner.party} reaches coalition agreement`,
    impact.total ? `The deal costs ${impact.total} ${impact.total === 1 ? 'point' : 'points'} of starting approval (${reasons.join(' and ')}).` : undefined);
}

export function nextMandateParty(state: GameState) {
  const nextIndex = (state.coalitionState?.attemptingPartyIndex ?? 0) + 1;
  return nextIndex < 3 ? rankedResults(state)[nextIndex]?.candidate : undefined;
}

function failedMandate(state: GameState, coalition: CoalitionState): CoalitionState {
  const next = nextMandateParty(state);
  return publish(state, { ...coalition, negotiationPhase: 'mandate-failed', offer: undefined, review: undefined },
    `${coalition.coalitionPartners[0].party} fails to form a government`,
    next ? `${next.party} is next in line for the mandate.` : 'The largest party will receive a second mandate and can form a minority coalition.');
}

function closeTalks(coalition: CoalitionState, partner: Candidate): CoalitionState {
  return {
    ...coalition, offer: undefined, review: undefined, negotiationPhase: 'partner-selection',
    availablePartners: coalition.availablePartners.filter(candidate => candidate.id !== partner.id),
  };
}

function acceptPackage(state: GameState, coalition: CoalitionState, partner: Candidate, positions: string[], detail?: string): CoalitionState {
  if (!isValidPackage(positions, coalition.cabinetAllocations)) return coalition;
  const cabinetAllocations = assignCabinetPackage(coalition.cabinetAllocations, partner.party, positions);
  const partnerVote = state.pollResults.find(result => result.candidate.id === partner.id)?.percentage ?? 0;
  const joined = publish(state, {
    ...closeTalks(coalition, partner),
    coalitionPartners: [...coalition.coalitionPartners, partner], cabinetAllocations,
    currentCoalitionPercentage: coalition.currentCoalitionPercentage + partnerVote,
  }, `${partner.party} agrees to join ${coalition.coalitionPartners[0].party} in government`, detail);
  return joined.currentCoalitionPercentage > MAJORITY_THRESHOLD ? finish(state, joined, false) : joined;
}

function queueReview(state: GameState, coalition: CoalitionState, offer: CoalitionOffer,
  outcome: CoalitionReview['outcome'], detail: string, now: number, headline: string): CoalitionState {
  return publish(state, {
    ...coalition, offer: undefined, negotiationPhase: 'reviewing',
    review: { offer, outcome, detail, revealAt: now + REVIEW_TIME },
  }, headline);
}

function revealReview(state: GameState, coalition: CoalitionState, now: number): CoalitionState {
  const review = coalition.review;
  if (!review || now < review.revealAt) return coalition;
  const partner = coalition.availablePartners.find(candidate => candidate.id === review.offer.partnerId);
  if (!partner) return { ...coalition, negotiationPhase: 'partner-selection', review: undefined };
  const lead = coalition.coalitionPartners[0].party;
  switch (review.outcome) {
    case 'accepted':
      return acceptPackage(state, coalition, partner, review.offer.positions, review.detail);
    case 'declined':
      return publish(state, closeTalks(coalition, partner), `Coalition talks break down between ${lead} and ${partner.party}`, review.detail);
    case 'offer':
      return publish(state, { ...coalition, negotiationPhase: 'partner-selection', review: undefined, offer: review.offer },
        review.offer.final ? `Final cabinet terms emerge in talks between ${lead} and ${partner.party}`
          : `${lead} offers ${partner.party} a place in government`, review.detail);
  }
}

function rejectionDetail(partner: Candidate, terms: ReturnType<typeof assessPackage>) {
  if (terms.redLine) return `${partner.party} ruled out a deal over differences on ${terms.objectionIssue}.`;
  return terms.fair ? `${partner.party} judged the ministries on offer insufficient to bridge differences over ${terms.issue}.`
    : `${partner.party} said the package gave it too little influence for the votes it brings.`;
}

function chooseAiOffer(state: GameState, coalition: CoalitionState, approachesLeft: number) {
  const prospects = coalition.availablePartners.flatMap(partner => {
    const fit = assessPartner(coalition, partner, state.pollResults);
    if (!fit.canApproach) return [];
    const positions = buildCabinetOffer(coalition, partner, state.pollResults);
    if (!positions) return [];
    const terms = assessPackage(coalition, partner, state.pollResults, positions);
    return [{ partner, positions, terms, plausible: !!partner.is_player || terms.acceptable }];
  }).sort((a, b) => b.terms.rank - a.terms.rank);
  const likelyDeals = prospects.filter(prospect => prospect.plausible);
  const byVotes = [...likelyDeals].sort((a, b) => b.terms.partnerShare - a.terms.partnerShare);
  // Prefer a route to a majority but allow talks even if that route is uncertain.
  const majorityRoute = likelyDeals.find(prospect => byVotes
    .filter(other => other.partner.id !== prospect.partner.id).slice(0, approachesLeft - 1)
    .reduce((share, other) => share + other.terms.partnerShare, prospect.terms.combinedShare) > MAJORITY_THRESHOLD);
  return majorityRoute ?? likelyDeals[0] ?? prospects[0];
}

function advanceAiTalks(state: GameState, coalition: CoalitionState, now: number) {
  if (coalition.isPlayerLead || coalition.offer) return coalition;
  const approachesLeft = MAX_AI_APPROACHES - coalition.approaches;
  const proposal = approachesLeft > 0 ? chooseAiOffer(state, coalition, approachesLeft) : undefined;
  if (!proposal) return coalition.minorityMandate ? finish(state, coalition, true) : failedMandate(state, coalition);
  const { partner, positions, terms } = proposal;
  const offer = { partnerId: partner.id, positions, final: false };
  return queueReview(state, { ...coalition, approaches: coalition.approaches + 1 }, offer,
    partner.is_player ? 'offer' : terms.acceptable ? 'accepted' : 'declined',
    partner.is_player ? 'The party has sent you a cabinet package.' : terms.acceptable
      ? 'The parties reached agreement on the distribution of ministries.' : rejectionDetail(partner, terms),
    now, `${coalition.coalitionPartners[0].party} opens talks with ${partner.party}`);
}

function proposePackage(state: GameState, coalition: CoalitionState, partner: Candidate, positions: string[], now: number) {
  if (!isValidPackage(positions, coalition.cabinetAllocations)) return coalition;
  const terms = assessPackage(coalition, partner, state.pollResults, positions);
  const offer = { partnerId: partner.id, positions, final: false };
  const headline = `${coalition.coalitionPartners[0].party} puts cabinet terms to ${partner.party}`;
  if (terms.acceptable) return queueReview(state, coalition, offer, 'accepted', `${partner.party} agreed to the proposed distribution of ministries.`, now, headline);
  const counter = terms.redLine ? undefined : buildCabinetCounteroffer(coalition, partner, state.pollResults, positions);
  if (counter) {
    return queueReview(state, coalition, { ...offer, positions: counter, final: true }, 'offer',
      `${partner.party} is asking for a share of the cabinet that reflects the votes it brings.`, now, headline);
  }
  return queueReview(state, coalition, offer, 'declined', rejectionDetail(partner, terms), now, headline);
}

function counterPackage(state: GameState, coalition: CoalitionState, partner: Candidate, offer: CoalitionOffer, positions: string[], now: number) {
  if (offer.final || coalition.isPlayerLead || !isValidPackage(positions, coalition.cabinetAllocations)) return coalition;
  const terms = assessPackage(coalition, partner, state.pollResults, positions);
  const original = assessPackage(coalition, partner, state.pollResults, offer.positions);
  const headline = `${partner.party} seeks revised cabinet terms from ${coalition.coalitionPartners[0].party}`;
  if (terms.affordable) return queueReview(state, coalition, { ...offer, positions, final: true }, 'accepted',
    `The lead party agreed to the revised ministries while retaining enough cabinet control.`, now, headline);
  if (terms.weight <= original.budget + 28) {
    return queueReview(state, coalition, { ...offer, final: true }, 'offer',
      'The lead party is standing by its original package to retain enough cabinet control.', now, headline);
  }
  return queueReview(state, coalition, offer, 'declined', 'The lead party rejected the extra cabinet demands.', now, headline);
}

export function advanceCoalition(state: GameState, command: CoalitionCommand, now: number): GameState {
  if (state.phase !== 'coalition' || !state.coalitionState) return state;
  const coalition = state.coalitionState;
  let next = coalition;
  if (coalition.negotiationPhase === 'reviewing' && command.type === 'advance') {
    next = revealReview(state, coalition, now);
  } else if (coalition.negotiationPhase === 'mandate-failed' && command.type === 'continue') {
    next = nextMandateParty(state)
      ? beginMandate(state, coalition.attemptingPartyIndex + 1, coalition.headlines)
      : beginMandate(state, 0, coalition.headlines, true);
  } else if (coalition.negotiationPhase === 'partner-selection') {
    if (command.type === 'advance') next = advanceAiTalks(state, coalition, now);
    if (command.type === 'pass' && coalition.isPlayerLead && !coalition.offer) {
      next = coalition.minorityMandate ? finish(state, coalition, true) : failedMandate(state, coalition);
    }
    if (command.type === 'propose' && coalition.isPlayerLead && !coalition.offer) {
      const partner = coalition.availablePartners.find(candidate => candidate.id === command.partnerId);
      if (partner) next = proposePackage(state, coalition, partner, command.positions, now);
    }
    if ((command.type === 'respond' || command.type === 'counter') && coalition.offer === command.offer) {
      const partner = coalition.availablePartners.find(candidate => candidate.id === command.offer.partnerId);
      if (partner && (coalition.isPlayerLead || partner.is_player)) {
        if (command.type === 'counter') next = counterPackage(state, coalition, partner, command.offer, command.positions, now);
        else if (command.response === 'accept') next = acceptPackage(state, coalition, partner, command.offer.positions);
        else next = publish(state, closeTalks(coalition, partner),
          `${coalition.isPlayerLead ? coalition.coalitionPartners[0].party : partner.party} declines finalising the coalition deal`);
      }
    }
  }
  return next === coalition ? state : { ...state, coalitionState: next };
}
