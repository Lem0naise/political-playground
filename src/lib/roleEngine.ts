import { Candidate, GameState, PlayerRole, EventChoice, APPROVAL_MAX, APPROVAL_MIN, APPROVAL_START, type Fundamentals } from '@/types/game';
import { fundamentalsApprovalFeedback } from '@/lib/fundamentals';

const APPROVAL_UTILITY_PER_POINT = 45;
const LOW_APPROVAL_THRESHOLD = 40;
const LOW_APPROVAL_CURVATURE = 2;
const MAX_APPROVAL_BONUS = 1350;
const MAX_APPROVAL_PENALTY = 2250;
const MAX_INCUMBENT_ABSTENTION = 0.12;
const OUT_OF_OFFICE_VOTE_RECOVERY = 0.10;
const OUT_OF_OFFICE_TURNOUT_RECOVERY = 0.20;
export const MAX_GOVERNMENT_SHOCK_PER_WEEK = 16;

/**
 * The parties that actually hold office right now. Intersected with the live
 * candidate list so a dissolved/merged government party cannot dangle.
 */
export function getGovernmentParties(state: Pick<GameState, 'incumbentGovernment' | 'candidates'>): string[] {
  const listed = state.incumbentGovernment ?? [];
  if (listed.length === 0) return [];
  const live = new Set(state.candidates.map(c => c.party));
  return [...new Set(listed.filter(party => live.has(party)))];
}

type ApprovalState = Pick<GameState, 'governmentApproval' | 'incumbentGovernment' | 'consecutiveLeadWeeks'>;

function approvalTargets(approval: number) {
  const shortfall = Math.max(0, LOW_APPROVAL_THRESHOLD - approval);
  // A smooth quadratic penalty below the low-approval threshold avoids a kink
  // in marginal effect while still assembling roughly the same penalty at the
  // bottom of the scale.
  const utility = (approval - 50) * APPROVAL_UTILITY_PER_POINT
    - shortfall * shortfall * LOW_APPROVAL_CURVATURE;
  return {
    vote: Math.max(-MAX_APPROVAL_PENALTY, Math.min(MAX_APPROVAL_BONUS, utility)),
    turnout: Math.min(MAX_INCUMBENT_ABSTENTION, shortfall * 0.005),
  };
}

function previousEffect(value: number | undefined, fallback: number, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

/** Advance party effects once, on the same candidate copies used for the ballot. */
export function advancePartyApproval(candidates: Candidate[], state: ApprovalState) {
  const govList = state.incumbentGovernment ?? [];
  const government = new Set(govList);
  const targets = approvalTargets(state.governmentApproval ?? 50);
  const vote = new Map<number, number>();
  const turnout = new Map<number, number>();

  for (const party of candidates) {
    const governing = government.has(party.party);
    // Every cabinet member carries the same approval target: coalition
    // partners share responsibility for the government's record.
    const targetVote = governing ? targets.vote : 0;
    const targetTurnout = governing ? targets.turnout : 0;
    const oldVote = previousEffect(party.approvalVoteEffect, targetVote, -MAX_APPROVAL_PENALTY, MAX_APPROVAL_BONUS);
    const oldTurnout = previousEffect(party.approvalTurnoutEffect, targetTurnout, 0, MAX_INCUMBENT_ABSTENTION);
    const nextVote = oldVote + (targetVote - oldVote) * (governing ? 0.2 : OUT_OF_OFFICE_VOTE_RECOVERY);
    const nextTurnout = oldTurnout + (targetTurnout - oldTurnout) * (governing ? 0.4 : OUT_OF_OFFICE_TURNOUT_RECOVERY);
    party.approvalVoteEffect = Math.abs(nextVote) < 1 && targetVote === 0 ? 0 : nextVote;
    party.approvalTurnoutEffect = nextTurnout < 0.0001 && targetTurnout === 0 ? 0 : nextTurnout;
    if (party.approvalVoteEffect) vote.set(party.id, party.approvalVoteEffect);
    if (party.approvalTurnoutEffect) turnout.set(party.id, party.approvalTurnoutEffect);
  }
  return { vote, turnout };
}

export interface GovernmentContinuityOptions {
  /** Outgoing parties' weights (usually their governing mandate vote shares). */
  outgoingWeights?: Record<string, number>;
  /** Incoming parties' weights (usually the new election's vote shares). */
  incomingWeights?: Record<string, number>;
  /** Map outgoing party names to successor names after mergers or renames. */
  successorNames?: ReadonlyMap<string, string>;
}

function normalizeContinuityWeights(
  parties: readonly string[],
  weights: Record<string, number> | undefined,
  successorNames?: ReadonlyMap<string, string>,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const party of parties) {
    const key = successorNames?.get(party) ?? party;
    const raw = weights?.[party];
    const weight = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 1;
    result.set(key, (result.get(key) ?? 0) + weight);
  }
  return result;
}

/**
 * How much of the outgoing government continues in the incoming one (0–1).
 * Uses a weighted overlap (weighted Jaccard) over the governing parties, where
 * each party's weight is its mandate or vote share. That makes a small junior
 * partner count less than the lead party, keeps a coalition with the same
 * parties and weights at 1 even if the premiership changes, and treats a party
 * merger through successor names as continuous. A genuinely disjoint
 * government scores 0.
 */
export function governmentContinuity(
  outgoing: readonly string[] | undefined,
  incoming: readonly string[],
  options: GovernmentContinuityOptions = {},
): number {
  if (!outgoing?.length || !incoming.length) return 0;
  const outgoingWeights = normalizeContinuityWeights(outgoing, options.outgoingWeights, options.successorNames);
  const incomingWeights = normalizeContinuityWeights(incoming, options.incomingWeights);
  const parties = new Set([...outgoingWeights.keys(), ...incomingWeights.keys()]);
  let overlap = 0;
  let total = 0;
  for (const party of parties) {
    const before = outgoingWeights.get(party) ?? 0;
    const after = incomingWeights.get(party) ?? 0;
    overlap += Math.min(before, after);
    total += Math.max(before, after);
  }
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, overlap / total));
}

/** Per-party cabinet tenure helper: existing map entries win, otherwise fall back. */
export function cabinetTenureForParty(
  party: string,
  tenures: Readonly<Record<string, number>> | undefined,
  fallbackWeeks: number,
): number {
  const raw = tenures?.[party];
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : fallbackWeeks;
}

/** Start a new cabinet: continuing parties keep their own tenure, new partners start at week 0. */
export function carryCabinetTenures(
  outgoing: readonly string[] | undefined,
  incoming: readonly string[],
  previous: Readonly<Record<string, number>> | undefined,
  fallbackWeeks: number,
): Record<string, number> {
  const outgoingSet = new Set(outgoing ?? []);
  const next: Record<string, number> = {};
  for (const party of new Set(incoming)) {
    next[party] = outgoingSet.has(party) ? cabinetTenureForParty(party, previous, fallbackWeeks) : 0;
  }
  return next;
}

/** Remap per-party tenure across a rename, merger or split (merged parties keep the longest tenure). */
export function remapCabinetTenures(
  tenures: Readonly<Record<string, number>>,
  names: ReadonlyMap<string, string>,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [party, weeks] of Object.entries(tenures)) {
    const successor = names.get(party) ?? party;
    if (!Number.isFinite(weeks)) continue;
    next[successor] = Math.max(next[successor] ?? 0, weeks);
  }
  return next;
}

/** Advance cabinet tenure after one completed poll; a newly seated partner starts from 0. */
export function advanceCabinetTenures(
  government: readonly string[],
  previous: Readonly<Record<string, number>> | undefined,
  fallbackWeeks: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const party of new Set(government)) {
    next[party] = Object.hasOwn(previous ?? {}, party)
      ? cabinetTenureForParty(party, previous, fallbackWeeks) + 1
      : 0;
  }
  return next;
}

/** Older saves can reach a government change before running a poll with party effects. */
export function seedMissingPartyApproval(candidates: Candidate[], state: ApprovalState): Candidate[] {
  const government = new Set(state.incumbentGovernment ?? []);
  const targets = approvalTargets(state.governmentApproval ?? 50);
  return candidates.map(party => ({
    ...party,
    approvalVoteEffect: party.approvalVoteEffect ?? (government.has(party.party) ? targets.vote : 0),
    approvalTurnoutEffect: party.approvalTurnoutEffect ?? (government.has(party.party) ? targets.turnout : 0),
  }));
}

export function resignationShock(government: readonly string[], party: string, shares: Record<string, number>): number {
  if (government[0] === party) return 11;
  if (!government.includes(party)) return 0;
  const governmentShare = government.reduce((sum, member) => sum + (shares[member] ?? 0), 0);
  const contribution = governmentShare > 0 ? (shares[party] ?? 0) / governmentShare : 1 / government.length;
  return Math.min(7, 3 + Math.round(7 * contribution));
}

export function leadershipSurvivalShock(government: readonly string[], party: string): number {
  return government[0] === party ? 3 : government.includes(party) ? 1 : 0;
}

export function splitShock(government: readonly string[], party: string, shares: Record<string, number>, breakaway: boolean) {
  if (government[0] === party) return breakaway ? 7 : 12;
  const shock = resignationShock(government, party, shares);
  return shock > 0 ? shock + (breakaway ? -1 : 1) : 0;
}

export function applyGovernmentShock(approval: number, shock: number, charged = 0) {
  const governmentShockThisWeek = Math.min(MAX_GOVERNMENT_SHOCK_PER_WEEK, charged + shock);
  return {
    approval: applyApprovalDelta(approval, charged - governmentShockThisWeek),
    governmentShockThisWeek,
  };
}

/** The party that leads the government (first entry of the incumbent list). */
export function getLeadGovernmentParty(state: Pick<GameState, 'incumbentGovernment' | 'candidates'>): string | null {
  const gov = getGovernmentParties(state);
  if (gov.length === 0) return null;
  return gov[0];
}

/**
 * Which side of the chamber the player is on.
 * `challenger` means no government is seated yet (the opening weeks of a term,
 * before the week-2 caretaker decision resolves).
 */
export function getPlayerRole(
  state: Pick<GameState, 'incumbentGovernment' | 'candidates' | 'playerCandidate'>
): PlayerRole {
  const gov = getGovernmentParties(state);
  if (gov.length === 0) return 'challenger';
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player) ?? null;
  if (!player) return 'challenger';
  return gov.includes(player.party) ? 'government' : 'opposition';
}

/**
 * Factual status labels only. The game used to narrate the player's role back to
 * them ("your answer is a demand, not a decree", ENACT/DEMAND tags); that read as
 * AI exposition rather than news, so the mechanical differences are now left to
 * speak for themselves.
 */
export const ROLE_META: Record<PlayerRole, { label: string }> = {
  government: { label: 'GOVERNMENT' },
  opposition: { label: 'OPPOSITION' },
  challenger: { label: 'CARETAKER' },
};

/** The choice wording to show for this role: a role override if authored, else the base text. */
export function displayChoiceText(choice: EventChoice, role: PlayerRole): string {
  if (role === 'government' && choice.governmentText) return choice.governmentText;
  if (role === 'opposition' && choice.oppositionText) return choice.oppositionText;
  if (role === 'challenger' && choice.challengerText) return choice.challengerText;
  return choice.text;
}

/** Whether an event is eligible for this role. */
export function eventEligibleForRole(
  event: { role?: PlayerRole | 'any' },
  role: PlayerRole
): boolean {
  if (!event.role || event.role === 'any') return true;
  // A caretaker period (no government) may still show government-role content:
  // the player is campaigning to hold office. Only the opposition pool is barred.
  if (role === 'challenger') return event.role !== 'opposition';
  return event.role === role;
}

export function stanceFromBoost(boost: number): 'strong' | 'moderate' | 'soft' {
  if (boost >= 15) return 'strong';
  if (boost >= 5) return 'moderate';
  return 'soft';
}

/** Smooth diminishing-returns governing-fatigue curve: no penalty for the
 * opening eight weeks, then a gradual approach to a -0.50/wk multi-term cap. */
export function governingFatiguePerWeek(tenureWeeks: number): number {
  if (tenureWeeks <= 8) return 0;
  const weeks = tenureWeeks - 8;
  return -0.5 * (1 - Math.exp(-weeks / 55));
}

export interface ApprovalEvolutionOptions {
  /** Continuous weeks the current lead party has held office across consecutive terms. */
  consecutiveLeadWeeks?: number;
  /** Remaining weeks (0..2) of a modest post-election bounce for a crisis-free returning government. */
  returningBounce?: number;
  /** Current vs baseline combined polling vote share for the sitting government. */
  pollingGap?: { currentShare: number; baselineShare: number };
}

/**
 * Compute a bounded approval equilibrium shift from how far the sitting
 * government's combined polling has moved from its opening/elected share.
 * Prevents a government whose vote share has collapsed from rubber-banding
 * back up to 50% approval when fundamentals are flat, while capping the shift
 * so approval cannot enter an unbounded death spiral.
 */
export function pollingApprovalTargetShift(
  pollingGap: ApprovalEvolutionOptions['pollingGap'],
): number {
  if (!pollingGap) return 0;
  const { currentShare, baselineShare } = pollingGap;
  if (!Number.isFinite(currentShare) || !Number.isFinite(baselineShare) || baselineShare < 5) return 0;
  const absGap = currentShare - baselineShare;
  if (absGap < -3) {
    const excessAbs = Math.max(0, -absGap - 3);
    const relDrop = -absGap / Math.max(15, baselineShare);
    const excessRel = Math.max(0, relDrop - 0.12);
    return -Math.min(18, excessAbs * 0.75 + excessRel * 16);
  }
  if (absGap > 3) {
    return Math.min(6, (absGap - 3) * 0.45);
  }
  return 0;
}

/**
 * Weekly approval evolution. Mean-reverting, with a honeymoon window and
 * governing fatigue, a drag while national crises (trends) are running, and
 * bounded feedback from major shifts in the government's polling support.
 * Returns the clamped value and the signed delta for the ▲▼ display.
 */
export function evolveApproval(
  approval: number,
  weeksInGovernment: number,
  activeTrendCount: number,
  rand: () => number = Math.random,
  fundamentals?: Fundamentals,
  options?: ApprovalEvolutionOptions,
): { approval: number; delta: number } {
  const feedback = fundamentals ? fundamentalsApprovalFeedback(approval, fundamentals) : null;
  const pollTargetShift = pollingApprovalTargetShift(options?.pollingGap);
  const adjustedTarget = (feedback ? feedback.target : 50) + pollTargetShift;
  const meanReversion = feedback
    ? 0.06 * (adjustedTarget - approval) + feedback.thermostaticFeedback
    : 0.06 * (adjustedTarget - approval);
  const pollDrag = pollTargetShift < 0 && approval > adjustedTarget ? 0.025 * pollTargetShift : 0;
  const consecutiveWeeks = Math.max(weeksInGovernment, options?.consecutiveLeadWeeks ?? weeksInGovernment);
  const isReturningLead = consecutiveWeeks > weeksInGovernment;
  const returningBounce = options?.returningBounce ?? 0;
  const honeymoon = isReturningLead
    ? (returningBounce > 0 ? 0.3 : governingFatiguePerWeek(consecutiveWeeks))
    : (weeksInGovernment < 4 ? 0.9 : governingFatiguePerWeek(weeksInGovernment));
  // When fundamentals are tracked, only impose crisis drag when conditions are
  // actually adverse (avoiding penalising a sustained economic boom as a crisis).
  const crisisDrag = feedback
    ? (feedback.composite < -1 ? -0.2 * activeTrendCount : -0.05 * activeTrendCount)
    : -0.25 * activeTrendCount;
  // Two uniforms → a cheap, bounded approximation of N(0, 1.0).
  const noise = (rand() + rand() - 1) * 1.0;

  const raw = approval + meanReversion + pollDrag + honeymoon + crisisDrag + noise;
  const next = Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX, raw));
  return { approval: next, delta: next - approval };
}

/** Approval moved by answering an event. */
export function approvalFromChoice(
  role: PlayerRole,
  choice: { approval?: number; boost: number }
): number {
  if (role === 'challenger') return 0;
  const explicit = choice.approval ?? 0;
  if (role === 'opposition') {
    // An opposition response never governs; its lever is pressure on the government.
    const pressure = choice.boost >= 10 ? -0.5 : 0;
    return clampApprovalDelta(explicit + pressure);
  }
  return clampApprovalDelta(explicit);
}

/** Approval moved by a story resolution, based on how convincing the answer was. */
export function approvalFromResolution(role: PlayerRole, stance: 'strong' | 'moderate' | 'soft'): number {
  if (role === 'government') {
    return stance === 'strong' ? 2 : stance === 'moderate' ? 0 : -1;
  }
  if (role === 'opposition') {
    return stance === 'strong' ? -1 : stance === 'moderate' ? -0.5 : 0;
  }
  return 0;
}

/** Never let one answer swing the dial more than a few points. */
export function clampApprovalDelta(delta: number): number {
  return Math.max(-4, Math.min(4, delta));
}

export function applyApprovalDelta(current: number | undefined, delta: number): number {
  const base = current ?? APPROVAL_START;
  return Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX, base + delta));
}
