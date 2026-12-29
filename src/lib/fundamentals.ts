import {
  VALUES,
  type ActiveTrend,
  type Candidate,
  type Fundamentals,
  type FundamentalsModifiers,
  type PoliticalValueKey,
  type PoliticalValues,
} from '@/types/game';

export const FUNDAMENTALS_START = 50;
export const FUNDAMENTALS_MIN = 0;
export const FUNDAMENTALS_MAX = 100;

export const TRUST_CLAMP = 450;
export const RECORD_CLAMP = 500;
export const TRUST_DECAY = 0.97;
export const RECORD_DECAY = 0.96;

const FUNDAMENTALS_KEYS: readonly (keyof Fundamentals)[] = ['economy', 'services', 'security'];
const FUNDAMENTALS_REVERSION = 0.04;
const FUNDAMENTALS_THERMOSTAT_STRENGTH = 0.0012;
const FUNDAMENTALS_TREND_SATURATION_SPAN = 40;
const FUNDAMENTALS_NOISE_SCALE = 0.4;

const FUNDAMENTALS_WEIGHTS: Record<keyof Fundamentals, number> = {
  economy: 0.45,
  services: 0.35,
  security: 0.2,
};

const APPROVAL_MEAN_REVERSION = 0.06;
const APPROVAL_TARGET_SHIFT_PER_POINT = 0.75;
const APPROVAL_TARGET_SHIFT_MAX = 16;
const APPROVAL_THERMOSTAT_DEADBAND = 6;
const APPROVAL_THERMOSTAT_RATE = 0.02;

const UTURN_WINDOW_WEEKS = 16;
const UTURN_MIN_SHIFT = 8;

type TrendSignal = Pick<ActiveTrend, 'valueKey' | 'direction'>;

/** Per-week pressure exerted by active national trends on real-world conditions. */
const TREND_FUNDAMENTALS_IMPACT: Partial<Record<ActiveTrend['valueKey'], Partial<Record<1 | -1, Partial<Fundamentals>>>>> = {
  env_eco: {
    [-1]: { services: -0.65, economy: -0.3 },
    [1]: { economy: 0.7 },
  },
  soc_cap: {
    [-1]: { services: -0.55, economy: -0.4 },
    [1]: { economy: 0.85 },
  },
  nat_glob: {
    [-1]: { security: -0.45, services: -0.25 },
    [1]: { economy: 0.55 },
  },
  pac_mil: {
    [1]: { security: -1.0 },
    [-1]: { security: -0.2 },
  },
  auth_ana: {
    [-1]: { security: -0.85 },
    [1]: { services: -0.25, security: -0.2 },
  },
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function createDefaultFundamentals(): Fundamentals {
  return {
    economy: FUNDAMENTALS_START,
    services: FUNDAMENTALS_START,
    security: FUNDAMENTALS_START,
  };
}

export function normalizeFundamentals(raw: unknown): Fundamentals {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultFundamentals();
  }
  const record = raw as Partial<Record<keyof Fundamentals, unknown>>;
  return {
    economy: clampNumber(record.economy, FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
    services: clampNumber(record.services, FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
    security: clampNumber(record.security, FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
  };
}

export function normalizeFundamentalsModifiers(raw: unknown): FundamentalsModifiers | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Partial<Record<keyof Fundamentals, unknown>>;
  const out: FundamentalsModifiers = {};
  let hasAny = false;
  for (const key of FUNDAMENTALS_KEYS) {
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 1e-6) {
      out[key] = Math.max(-5, Math.min(5, val));
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

/**
 * Advance persistent economy/services/security fundamentals for one poll.
 * Combines trend pressure, optional policy/economic-slider modifiers (future
 * groundwork), slow mean reversion, a soft quadratic thermostatic pull back
 * toward balance, and low-amplitude weekly noise.
 */
export function advanceFundamentals(
  current: Fundamentals | undefined,
  activeTrends: readonly TrendSignal[],
  modifiers?: FundamentalsModifiers,
  rand: () => number = Math.random,
): Fundamentals {
  const base = normalizeFundamentals(current);
  const delta: Fundamentals = {
    economy: modifiers?.economy ?? 0,
    services: modifiers?.services ?? 0,
    security: modifiers?.security ?? 0,
  };

  for (const trend of activeTrends) {
    const impact = TREND_FUNDAMENTALS_IMPACT[trend.valueKey]?.[trend.direction];
    if (!impact) continue;
    for (const key of FUNDAMENTALS_KEYS) {
      delta[key] += impact[key] ?? 0;
    }
  }

  const next = createDefaultFundamentals();
  for (const key of FUNDAMENTALS_KEYS) {
    const value = base[key];
    const gap = value - FUNDAMENTALS_START;
    const rawPush = delta[key];
    const pushingOutward = rawPush !== 0 && gap !== 0 && Math.sign(rawPush) === Math.sign(gap);
    const saturation = pushingOutward
      ? Math.max(0.25, 1 - Math.abs(gap) / FUNDAMENTALS_TREND_SATURATION_SPAN)
      : 1;
    const reversion = -FUNDAMENTALS_REVERSION * gap;
    const thermostat = -FUNDAMENTALS_THERMOSTAT_STRENGTH * gap * Math.abs(gap);
    const noise = (rand() + rand() - 1) * FUNDAMENTALS_NOISE_SCALE;
    next[key] = clampNumber(
      value + rawPush * saturation + reversion + thermostat + noise,
      FUNDAMENTALS_MIN,
      FUNDAMENTALS_MAX,
      FUNDAMENTALS_START,
    );
  }
  return next;
}

/** Weighted deviation of fundamentals from the neutral 50 baseline. */
export function fundamentalsComposite(fundamentals: Fundamentals | undefined): number {
  const norm = normalizeFundamentals(fundamentals);
  return FUNDAMENTALS_KEYS.reduce(
    (sum, key) => sum + (norm[key] - FUNDAMENTALS_START) * FUNDAMENTALS_WEIGHTS[key],
    0,
  );
}

export interface FundamentalsApprovalFeedback {
  composite: number;
  target: number;
  meanReversion: number;
  thermostaticFeedback: number;
}

/**
 * Translate persistent fundamentals into an equilibrium approval target and
 * measured thermostatic damping when approval drifts beyond a small deadband.
 */
export function fundamentalsApprovalFeedback(
  approval: number,
  fundamentals: Fundamentals | undefined,
): FundamentalsApprovalFeedback {
  const composite = fundamentalsComposite(fundamentals);
  const shift = Math.max(
    -APPROVAL_TARGET_SHIFT_MAX,
    Math.min(APPROVAL_TARGET_SHIFT_MAX, composite * APPROVAL_TARGET_SHIFT_PER_POINT),
  );
  const target = FUNDAMENTALS_START + shift;
  const meanReversion = APPROVAL_MEAN_REVERSION * (target - approval);
  const gap = approval - target;
  const excess = Math.sign(gap) * Math.max(0, Math.abs(gap) - APPROVAL_THERMOSTAT_DEADBAND);
  const thermostaticFeedback = -APPROVAL_THERMOSTAT_RATE * excess;
  return { composite, target, meanReversion, thermostaticFeedback };
}

/**
 * Advance each candidate's Trust (slow decay) and Governing Record (driven by
 * fundamentals while in government, slow decay out of office).
 */
export function advanceValenceChannels(
  candidates: Candidate[],
  governmentParties: readonly string[],
  fundamentals: Fundamentals | undefined,
  traitMultiplier?: (candidate: Candidate) => { recordRate: number; trustResilience: number },
): void {
  const composite = fundamentalsComposite(fundamentals);
  for (const candidate of candidates) {
    const mult = traitMultiplier ? traitMultiplier(candidate) : { recordRate: 1, trustResilience: 1 };
    // Trust decays gently toward 0 each poll (higher trustResilience recovers negative trust faster)
    const trust = candidate.trust ?? 0;
    const decay = trust < 0 ? Math.max(0.90, TRUST_DECAY - (mult.trustResilience - 1) * 0.08) : TRUST_DECAY;
    const nextTrust = Math.abs(trust * decay) < 4 ? 0 : trust * decay;
    candidate.trust = Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, nextTrust));

    // Governing Record: grows/erodes with fundamentals while in government
    const govIndex = governmentParties.indexOf(candidate.party);
    const currentRecord = candidate.record ?? 0;
    if (govIndex >= 0) {
      const share = govIndex === 0 ? 1 : 0.55;
      const rate = composite >= 0 ? mult.recordRate : 1 / Math.max(0.75, mult.recordRate);
      const weeklyDelta = Math.max(-22, Math.min(22, composite * 1.1 * rate)) * share;
      candidate.record = Math.max(-RECORD_CLAMP, Math.min(RECORD_CLAMP, currentRecord * 0.98 + weeklyDelta));
    } else {
      const decayed = currentRecord * RECORD_DECAY;
      candidate.record = Math.abs(decayed) < 4 ? 0 : decayed;
    }
  }
}

/**
 * Track recent platform shifts on `candidate.recentAxisHistory` and penalize
 * sharp U-turns (reversing >= 8 points within 16 weeks on the same axis).
 * Returns the applied trust penalty (negative number or 0).
 */
export function applyAxisHistoryAndUTurn(
  candidate: Candidate,
  effect: Partial<PoliticalValues> | undefined,
  currentWeek: number,
  trustResilience = 1,
): number {
  if (!effect) return 0;
  const history = { ...(candidate.recentAxisHistory ?? {}) };
  let totalPenalty = 0;

  for (const axis of VALUES) {
    const rawDelta = effect[axis];
    if (typeof rawDelta !== 'number' || !Number.isFinite(rawDelta) || Math.abs(rawDelta) < 2) continue;
    const prev = history[axis];
    const age = prev ? currentWeek - prev.week : -1;
    if (
      prev
      && age >= 0
      && age <= UTURN_WINDOW_WEEKS
      && Math.abs(prev.delta) >= UTURN_MIN_SHIFT
      && Math.abs(rawDelta) >= UTURN_MIN_SHIFT
      && Math.sign(prev.delta) !== Math.sign(rawDelta)
    ) {
      const magnitude = Math.min(Math.abs(prev.delta), Math.abs(rawDelta));
      const recency = 1 - age / (UTURN_WINDOW_WEEKS + 4);
      const penalty = -Math.round(Math.min(180, Math.max(70, magnitude * 7.5 * recency)));
      totalPenalty += penalty;
    }
    history[axis] = { delta: rawDelta, week: currentWeek };
  }

  // Prune stale or invalid (e.g. legacy term-relative future) axis history entries
  for (const axis of VALUES) {
    const entry = history[axis];
    if (entry && (currentWeek - entry.week > UTURN_WINDOW_WEEKS || currentWeek - entry.week < 0)) {
      delete history[axis];
    }
  }

  candidate.recentAxisHistory = Object.keys(history).length ? history : undefined;

  if (totalPenalty < 0) {
    const scaled = Math.round(totalPenalty / Math.max(0.75, trustResilience));
    const clampedPenalty = Math.max(-220, scaled);
    candidate.trust = Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, (candidate.trust ?? 0) + clampedPenalty));
    return clampedPenalty;
  }
  return 0;
}
