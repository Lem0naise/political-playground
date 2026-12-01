import { GameState, PlayerRole, EventChoice, APPROVAL_MAX, APPROVAL_MIN, APPROVAL_START } from '@/types/game';

const APPROVAL_UTILITY_PER_POINT = 45;
const LOW_APPROVAL_THRESHOLD = 40;
const LOW_APPROVAL_PENALTY_PER_POINT = 40;
const MAX_APPROVAL_BONUS = 1350;
const MAX_APPROVAL_PENALTY = 2250;
const MAX_INCUMBENT_ABSTENTION = 0.12;
export const MAX_GOVERNMENT_SHOCK_PER_WEEK = 12;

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

/** Approval influences choice among parties for this ballot only. */
export function getGovernmentVoteAdjustments(
  state: Pick<GameState, 'governmentApproval' | 'incumbentGovernment' | 'candidates'>
): ReadonlyMap<number, number> | undefined {
  const approval = state.governmentApproval ?? 50;
  const lowApprovalPenalty = Math.max(0, LOW_APPROVAL_THRESHOLD - approval) * LOW_APPROVAL_PENALTY_PER_POINT;
  const utility = (approval - 50) * APPROVAL_UTILITY_PER_POINT - lowApprovalPenalty;
  const adjustment = Math.max(-MAX_APPROVAL_PENALTY, Math.min(MAX_APPROVAL_BONUS, utility));
  if (!Number.isFinite(adjustment) || adjustment === 0 || !state.incumbentGovernment?.length) return undefined;
  const government = new Set(getGovernmentParties(state));
  const adjustments = new Map<number, number>();
  for (const candidate of state.candidates) {
    if (government.has(candidate.party)) adjustments.set(candidate.id, adjustment);
  }
  return adjustments.size > 0 ? adjustments : undefined;
}

/** Additional abstention after a voter has picked an incumbent. */
export function getGovernmentTurnoutPenalties(
  state: Pick<GameState, 'governmentApproval' | 'incumbentGovernment' | 'candidates'>
): ReadonlyMap<number, number> | undefined {
  const risk = Math.min(MAX_INCUMBENT_ABSTENTION, (LOW_APPROVAL_THRESHOLD - (state.governmentApproval ?? 50)) * 0.005);
  if (!Number.isFinite(risk) || risk <= 0 || !state.incumbentGovernment?.length) return undefined;
  const government = getGovernmentParties(state);
  return new Map(state.candidates.filter(candidate => government.includes(candidate.party)).map(candidate => [candidate.id, risk]));
}

export function resignationShock(government: readonly string[], party: string, shares: Record<string, number>): number {
  if (government[0] === party) return 9;
  if (!government.includes(party)) return 0;
  const governmentShare = government.reduce((sum, member) => sum + (shares[member] ?? 0), 0);
  const contribution = governmentShare > 0 ? (shares[party] ?? 0) / governmentShare : 1 / government.length;
  return Math.min(5, 2 + Math.round(6 * contribution));
}

export function splitShock(government: readonly string[], party: string, shares: Record<string, number>, breakaway: boolean) {
  if (government[0] === party) return breakaway ? 5 : 10;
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

/**
 * Weekly approval evolution. Mean-reverting, with a honeymoon window and
 * governing fatigue, and a drag while national crises (trends) are running.
 * Returns the clamped value and the signed delta for the ▲▼ display.
 */
export function evolveApproval(
  approval: number,
  weeksInGovernment: number,
  activeTrendCount: number,
  rand: () => number = Math.random
): { approval: number; delta: number } {
  const meanReversion = 0.06 * (50 - approval);
  const honeymoon = weeksInGovernment < 4
    ? 0.9
    : weeksInGovernment > 8
      ? -(0.2 + 0.012 * Math.min(weeksInGovernment, 20))
      : 0;
  const crisisDrag = -0.25 * activeTrendCount;
  // Two uniforms → a cheap, bounded approximation of N(0, 1.0).
  const noise = (rand() + rand() - 1) * 1.0;

  const raw = approval + meanReversion + honeymoon + crisisDrag + noise;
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
    const pressure = choice.boost >= 10 ? -1.5 : choice.boost >= 5 ? -0.5 : 0;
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
    return stance === 'strong' ? -2 : stance === 'moderate' ? -1 : 0;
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
