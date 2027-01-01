import { coalitionPolicyGap, fillCabinet } from '@/lib/coalitionEngine';
import { priorityCoalitionDelta } from '@/lib/governingPriority';
import { enterCaretaker, governmentShareAtPoll } from '@/lib/governmentConfidence';
import { newsItem } from '@/lib/newsroom';
import { applyGovernmentShock, getGovernmentParties } from '@/lib/roleEngine';
import { APPROVAL_START, MAJORITY_THRESHOLD, STANDING_CLAMP, VALUES, type Candidate, type Event, type GameState, type PoliticalValues } from '@/types/game';

export const COALITION_TENSION_LIMIT = 36;
const WALKOUT_TENSION = 14;

export function coalitionMandate(state: GameState) {
  return state.governmentMandate ?? (Object.keys(state.initialPollResults).length > 0
    ? state.initialPollResults : state.previousPollResults);
}

export function remapCoalitionScores(scores: Record<string, number>, names: ReadonlyMap<string, string>, merge: 'sum' | 'max') {
  const next = new Map<string, number>();
  for (const [party, score] of Object.entries(scores)) {
    const successor = names.get(party) ?? party;
    const current = next.get(successor) ?? 0;
    next.set(successor, merge === 'sum' ? current + score : Math.max(current, score));
  }
  return Object.fromEntries(next);
}

export function mandateShare(mandate: Record<string, number>, parties: readonly string[]) {
  return [...new Set(parties)].reduce((sum, party) => sum + (Object.hasOwn(mandate, party) ? mandate[party] : 0), 0);
}

export interface CoalitionContext {
  /** Weeks the cabinet has been in office (or the continuing lead's tenure). */
  tenureWeeks?: number;
  latestShares?: Record<string, number>;
  pollingHistory?: readonly { percentages: Record<string, number> }[];
}

const COALITION_CONTAGION_UTILITY = 900;
const COALITION_WALKOUT_LEAD_CRISIS_TENSION = 5;
const COALITION_WALKOUT_LEAD_CRISIS_CHANCE = 0.30;
const COALITION_STANDING_FLOOR = 80;
const COALITION_STANDING_SPAN = 900;
const COALITION_POLL_LOOKBACK = 12;
const COALITION_POLL_COLLAPSE_DEADBAND = 3;
const COALITION_POLL_COLLAPSE_SPAN = 12;

/** How acute a governing party's own crisis is (0–1), from standing, scandals and polling collapse. */
export function partyCrisisLevel(
  candidate: Pick<Candidate, 'party' | 'base_utility_modifier' | 'trend' | 'poll_percentage'>,
  context: CoalitionContext = {},
): number {
  const standing = Math.max(0, -(candidate.base_utility_modifier ?? 0));
  let level = Math.max(0, (standing - COALITION_STANDING_FLOOR) / COALITION_STANDING_SPAN);
  if (candidate.trend?.type === 'scandal') level = Math.max(level, 0.45);
  const latest = context.latestShares?.[candidate.party] ?? candidate.poll_percentage ?? 0;
  if (latest > 0 && context.pollingHistory?.length) {
    let peak = latest;
    for (const row of context.pollingHistory.slice(-COALITION_POLL_LOOKBACK)) {
      const share = row.percentages?.[candidate.party];
      if (typeof share === 'number' && share > peak) peak = share;
    }
    const drop = peak - latest;
    if (drop > COALITION_POLL_COLLAPSE_DEADBAND) {
      level = Math.max(level, Math.min(0.9, (drop - COALITION_POLL_COLLAPSE_DEADBAND) / COALITION_POLL_COLLAPSE_SPAN));
    }
  }
  return Math.max(0, Math.min(1, level));
}

/**
 * Per-ballot utility penalties for sitting in cabinet: dynamic junior wear plus
 * contagion from any partner's crisis. Returned keyed by candidate id so the
 * ballot can apply it without knowing coalition internals.
 */
export function coalitionBallotUtility(
  candidates: readonly Candidate[],
  government: readonly string[],
  context: CoalitionContext = {},
): Map<number, number> {
  const utility = new Map<number, number>();
  const cabinet = candidates.filter(candidate => government.includes(candidate.party));
  if (cabinet.length < 2) return utility;
  const cappedTenure = Math.min(52, Math.max(0, context.tenureWeeks ?? 0));
  const distress = new Map(cabinet.map(candidate => [candidate.party, partyCrisisLevel(candidate, context)]));
  for (const candidate of cabinet) {
    const junior = government.indexOf(candidate.party) > 0;
    const ownWear = junior ? 100 + 4 * cappedTenure : 40 + 2 * cappedTenure;
    const partnerCrisis = Math.max(0, ...cabinet
      .filter(partner => partner.party !== candidate.party)
      .map(partner => distress.get(partner.party) ?? 0));
    const contagion = COALITION_CONTAGION_UTILITY * partnerCrisis;
    utility.set(candidate.id, -(ownWear + contagion));
  }
  return utility;
}

/** Apply a one-time association shock from a governing party's crisis to its cabinet partners. */
export function applyCoalitionContagion(
  candidates: readonly Candidate[],
  government: readonly string[],
  sourceParty: string,
  magnitude: number,
): Candidate[] {
  if (magnitude <= 0 || government.length < 2 || !government.includes(sourceParty)) return [...candidates];
  const partners = government.filter(party => party !== sourceParty);
  const perPartner = magnitude / partners.length;
  return candidates.map(candidate => {
    if (!partners.includes(candidate.party)) return candidate;
    const current = candidate.base_utility_modifier ?? 0;
    return {
      ...candidate,
      base_utility_modifier: Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, current - perPartner)),
    };
  });
}

export function reviewCoalition(state: GameState, before: Candidate[], random = Math.random) {
  const government = getGovernmentParties(state);
  const cabinet = state.candidates.filter(party => government.includes(party.party));
  const previous = new Map(before.map(party => [party.id, party.vals]));
  const approval = state.governmentApproval ?? APPROVAL_START;
  // Unpopular governments place steady strain on junior partners fearing voter backlash.
  const approvalStress = Math.min(0.85, Math.max(0, (48 - approval) / 40));
  const latestShares = Object.fromEntries((state.pollResults ?? []).map(result => [result.candidate.party, result.percentage]));
  const leadCandidate = cabinet.find(party => party.party === government[0]);
  const leadCrisis = leadCandidate
    ? partyCrisisLevel(leadCandidate, { latestShares, pollingHistory: state.pollingHistory ?? [] })
    : 0;
  let largestWidening = 0;
  const tension = Object.fromEntries(government.slice(1).map(name => {
    const party = cabinet.find(party => party.party === name);
    if (!party) return [name, state.coalitionTension?.[name] ?? 0];
    const prior = previous.get(party.id);
    const counterparts = cabinet.filter(other => other.id !== party.id && previous.has(other.id));
    const liveCounterparts = cabinet.filter(other => other.id !== party.id);
    const change = prior && counterparts.length ? counterparts.reduce((sum, other) => {
      const old = previous.get(other.id)!;
      return sum + party.vals.reduce((delta, value, axis) =>
        delta + Math.abs(value - other.vals[axis]) - Math.abs(prior[axis] - old[axis]), 0);
    }, 0) / counterparts.length : 0;
    const avgCompatibility = liveCounterparts.length
      ? liveCounterparts.reduce((sum, other) => sum + coalitionPolicyGap(party, other).compatibility, 0) / liveCounterparts.length
      : 100;
    // Chronic friction from sitting in government with ideologically distant partners
    // plus alignment/friction from the active governing priority and lead-party crisis.
    const incompatibilityPressure = Math.max(0, 62 - avgCompatibility) * 0.025;
    const priorityDelta = priorityCoalitionDelta(state.governingPriority, party);
    largestWidening = Math.max(largestWidening, change);
    const nextTension = (state.coalitionTension?.[name] ?? 0)
      - 0.75 + incompatibilityPressure + approvalStress + priorityDelta + change * 0.6
      + leadCrisis * COALITION_WALKOUT_LEAD_CRISIS_TENSION;
    return [name, Math.max(0, Math.min(COALITION_TENSION_LIMIT, nextTension))];
  }));
  const strained = Object.entries(tension).sort((a, b) => b[1] - a[1])[0];
  const brinkThreshold = Math.max(8, WALKOUT_TENSION - leadCrisis * 6);
  const brink = strained && strained[1] >= brinkThreshold
    && random() < Math.min(0.65, Math.max(0, (strained[1] - 10) / 110) + leadCrisis * COALITION_WALKOUT_LEAD_CRISIS_CHANCE)
    ? strained[0] : undefined;
  const shock = largestWidening >= 5 ? Math.min(4, Math.floor(largestWidening / 2)) : 0;
  return { tension, shock, brink };
}

/**
 * Nudge coalition partner tension immediately when a governing party takes a
 * sharp event decision or policy pledge that cuts against (or aligns strongly
 * with) its cabinet partners' core ideological positions.
 */
export function applyPolicyCoalitionTension(
  state: Pick<GameState, 'incumbentGovernment' | 'candidates' | 'coalitionTension'>,
  actorParty: string,
  effect: Partial<PoliticalValues> | undefined,
): Record<string, number> | undefined {
  if (!effect) return undefined;
  const government = getGovernmentParties(state);
  if (government.length < 2 || !government.includes(actorParty)) return undefined;

  const isLead = government[0] === actorParty;
  const targets = isLead ? government.slice(1) : [actorParty];
  const leadCandidate = state.candidates.find(c => c.party === government[0]);
  const nextTension: Record<string, number> = { ...(state.coalitionTension ?? {}) };
  let changed = false;

  for (const partnerName of targets) {
    const counterpart = isLead
      ? state.candidates.find(c => c.party === partnerName)
      : leadCandidate;
    if (!counterpart) continue;

    let delta = 0;
    for (let i = 0; i < VALUES.length; i++) {
      const shift = effect[VALUES[i]];
      if (typeof shift !== 'number' || !Number.isFinite(shift) || Math.abs(shift) < 4) continue;
      const stance = counterpart.vals[i] ?? 0;
      if (Math.abs(stance) < 18) continue;
      const shiftScale = Math.min(1, Math.abs(shift) / 20);
      const stanceScale = Math.min(1, Math.abs(stance) / 50);
      if (Math.sign(shift) !== Math.sign(stance)) {
        delta += 2.6 * shiftScale * stanceScale;
      } else {
        delta -= 1.2 * shiftScale * stanceScale;
      }
    }

    if (Math.abs(delta) < 0.15) continue;
    const boundedDelta = Math.max(-1.8, Math.min(3.5, delta));
    const current = nextTension[partnerName] ?? 0;
    const updated = Math.max(0, Math.min(COALITION_TENSION_LIMIT, current + boundedDelta));
    if (Math.abs(updated - current) >= 0.05) {
      nextTension[partnerName] = updated;
      changed = true;
    }
  }

  return changed ? nextTension : undefined;
}

export function coalitionExitEvent(partner: string, lead: string): Event {
  return {
    title: 'A decision on the coalition',
    description: `${lead} is standing firm despite ${partner}’s objections. Will your party stay in government or give up its cabinet posts?`,
    choices: [
      { text: 'Stay in the coalition and keep negotiating.', effect: {}, boost: 0, internalAction: { type: 'STAY_IN_COALITION' } },
      { text: 'Walk out of the coalition.', effect: {}, boost: 0, internalAction: { type: 'LEAVE_COALITION' } },
    ],
  };
}

export function answerCoalitionUltimatum(state: GameState, partner: string, response: 'concede' | 'dare' | 'leak' | 'stay', random = Math.random) {
  const government = getGovernmentParties(state);
  if (!government.slice(1).includes(partner)) return { state, walks: false };
  const tension = state.coalitionTension?.[partner] ?? 0;
  const delta = { concede: -8, dare: 12, leak: 7, stay: -6 }[response];
  const next = Math.max(0, Math.min(COALITION_TENSION_LIMIT, tension + delta));
  const approval = applyGovernmentShock(state.governmentApproval ?? APPROVAL_START,
    response === 'dare' ? 3 : response === 'leak' ? 2 : 0, state.governmentShockThisWeek);
  const approvalPressure = Math.max(0, 45 - approval.approval) / 125;
  const walks = response === 'dare' && random() < Math.min(0.80, 0.15 + next / 75 + approvalPressure);
  return { state: { ...state, governmentApproval: approval.approval, governmentShockThisWeek: approval.governmentShockThisWeek,
    coalitionTension: { ...state.coalitionTension, [partner]: next } }, walks };
}

export function collapseAfterWalkout(state: GameState) {
  const approval = applyGovernmentShock(state.governmentApproval ?? APPROVAL_START, 14, state.governmentShockThisWeek);
  return enterCaretaker({ ...state, governmentApproval: approval.approval, governmentShockThisWeek: approval.governmentShockThisWeek },
    { week: state.currentPoll, reason: 'government-collapse' });
}

export function leaveCoalition(state: GameState, partner: string, random = Math.random) {
  const government = getGovernmentParties(state);
  if (!government.slice(1).includes(partner)) return;
  const remaining = government.filter(party => party !== partner);
  const lead = state.candidates.find(party => party.party === remaining[0])!;
  const mandate = coalitionMandate(state);
  const supporters = (state.confidenceSupport ?? []).filter(party => party !== partner && !remaining.includes(party)
    && state.candidates.some(candidate => candidate.party === party));
  if (mandateShare(mandate, [...remaining, ...supporters]) <= MAJORITY_THRESHOLD) {
    const potential = state.candidates.filter(party => !party.is_player && party.party !== partner
      && !remaining.includes(party.party) && !supporters.includes(party.party)
      && mandateShare(mandate, [...remaining, ...supporters, party.party]) > MAJORITY_THRESHOLD)
      .map(party => ({ party: party.party, compatibility: coalitionPolicyGap(lead, party).compatibility }))
      .filter(deal => deal.compatibility >= 65).sort((a, b) => b.compatibility - a.compatibility)[0];
    if (potential && random() < potential.compatibility / 160) supporters.push(potential.party);
  }
  const survives = mandateShare(mandate, [...remaining, ...supporters]) > MAJORITY_THRESHOLD;
  const cabinet = Object.fromEntries(Object.entries(state.incumbentCabinet ?? {}).map(([office, holders]) =>
    [office, holders.filter(party => remaining.includes(party))]));
  if (remaining[1]) cabinet['Deputy Prime Minister'] = [remaining[1]];
  const approval = applyGovernmentShock(state.governmentApproval ?? APPROVAL_START, supporters.length ? 8 : 7,
    state.governmentShockThisWeek);
  const next = survives ? { ...state, incumbentGovernment: remaining, incumbentCabinet: fillCabinet(cabinet, lead.party),
    coalitionTension: Object.fromEntries(Object.entries(state.coalitionTension ?? {}).filter(([party]) => remaining.slice(1).includes(party))),
    confidenceSupport: supporters, governmentApproval: approval.approval, governmentShockThisWeek: approval.governmentShockThisWeek,
    governmentVoteShare: governmentShareAtPoll(state.pollResults, remaining) } : collapseAfterWalkout(state);
  const detail = !survives ? 'The remaining parties could not secure backing for a majority. A caretaker administration takes over.'
    : supporters.length ? `${supporters.join(' and ')} will back the government on confidence votes from outside the cabinet.`
      : 'The remaining parties still hold a majority under the current mandate.';
  return { state: next, item: newsItem(`${partner} walks out of the coalition`, {
    id: `coalition-walkout:${state.currentPoll}:${partner}`, category: 'government', priority: 'critical', detail,
  }) };
}
