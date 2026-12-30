import { newsItem } from '@/lib/newsroom';
import {
  VALUES,
  type ActiveTrend,
  type Candidate,
  type Fundamentals,
  type FundamentalsModifiers,
  type NewsItem,
  type PoliticalValueKey,
  type PoliticalValues,
} from '@/types/game';

export const FUNDAMENTALS_START = 50;
export const FUNDAMENTALS_MIN = 0;
export const FUNDAMENTALS_MAX = 100;
export const FUNDAMENTALS_BOOM_THRESHOLD = 62;
export const FUNDAMENTALS_STRAIN_THRESHOLD = 38;

export const TRUST_CLAMP = 450;
export const RECORD_CLAMP = 500;
export const TRUST_DECAY = 0.97;
export const RECORD_DECAY = 0.96;

const FUNDAMENTALS_KEYS: readonly (keyof Fundamentals)[] = ['economy', 'services', 'security'];
const FUNDAMENTALS_REVERSION = 0.03;
const FUNDAMENTALS_THERMOSTAT_STRENGTH = 0.001;
const FUNDAMENTALS_TREND_SATURATION_SPAN = 45;
const FUNDAMENTALS_NOISE_SCALE = 0.35;
const POLICY_MODIFIER_DECAY = 0.86;
const POLICY_MODIFIER_FLOOR = 0.03;
const POLICY_MODIFIER_CLAMP = 2.0;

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
    [-1]: { economy: -0.35, services: -0.25 },
    [1]: { economy: 0.5 },
  },
  soc_cap: {
    [-1]: { economy: -0.5, services: -0.35 },
    [1]: { economy: 0.55, services: -0.15 },
  },
  nat_glob: {
    [-1]: { security: -0.4, economy: -0.25 },
    [1]: { economy: 0.4, security: -0.15 },
  },
  pac_mil: {
    [1]: { security: -0.75 },
    [-1]: { security: 0.25 },
  },
  auth_ana: {
    [-1]: { security: -0.65 },
    [1]: { services: -0.2 },
  },
};

/**
 * Symmetric policy/event trade-off map: how a governing party's ideological
 * shift on each axis nudges real-world Economy, Services, and Security.
 * Every direction carries a realistic trade-off rather than partisan bias.
 */
const AXIS_FUNDAMENTALS_TRADEOFF: Partial<Record<PoliticalValueKey, Partial<Fundamentals>>> = {
  // +soc_cap (market/tax-cut) boosts Economy with a Services funding trade-off; -soc_cap (public spending) reverses it.
  soc_cap: { economy: 1.0, services: -0.75 },
  // +env_eco (growth/deregulation) boosts Economy with mild environmental/health drag on Services; -env_eco reverses it.
  env_eco: { economy: 0.65, services: -0.35 },
  // +nat_glob (open trade/visas) boosts Economy with mild border/integration strain on Security; -nat_glob reverses it.
  nat_glob: { economy: 0.55, security: -0.4 },
  // +pac_mil (defence build-up) boosts Security with a fiscal trade-off on Services; -pac_mil reverses it.
  pac_mil: { security: 0.9, services: -0.45 },
  // -auth_ana (stronger policing powers) boosts Security; +auth_ana (civil-liberties expansion) relaxes Security slightly with civic Services upside.
  auth_ana: { security: -0.65, services: 0.2 },
};

/**
 * Compute an immediate nudge and a decaying multi-week drift on national
 * fundamentals from a governing party's event decision or policy pledge.
 * Only call when the acting party is actually in government.
 */
export function computeGoverningFundamentalsNudge(
  effect: Partial<PoliticalValues> | undefined,
  options?: { isPolicy?: boolean; competenceDelta?: number },
): { immediate: FundamentalsModifiers; ongoing: FundamentalsModifiers } | null {
  if (!effect) return null;
  const immediate: FundamentalsModifiers = {};
  const ongoing: FundamentalsModifiers = {};
  const scale = options?.isPolicy ? 1.15 : 0.85;
  let hasAny = false;

  for (const axis of VALUES) {
    const shift = effect[axis];
    if (typeof shift !== 'number' || !Number.isFinite(shift) || Math.abs(shift) < 2) continue;
    const map = AXIS_FUNDAMENTALS_TRADEOFF[axis];
    if (!map) continue;
    // Normalize shift onto roughly [-1.25, +1.25] (typical event shift ~10-20, policy ~15-25)
    const normalized = Math.max(-1.25, Math.min(1.25, shift / 20)) * scale;
    for (const key of FUNDAMENTALS_KEYS) {
      const weight = map[key];
      if (!weight) continue;
      immediate[key] = (immediate[key] ?? 0) + normalized * weight * 2.2;
      ongoing[key] = (ongoing[key] ?? 0) + normalized * weight * 0.36;
      hasAny = true;
    }
  }

  // Competent / weak governing crisis handling nudges the directly affected meter(s)
  const comp = options?.competenceDelta ?? 0;
  if (hasAny && comp !== 0) {
    for (const key of FUNDAMENTALS_KEYS) {
      if (immediate[key] !== undefined) {
        immediate[key] = (immediate[key] ?? 0) + comp;
      }
    }
  }

  if (!hasAny) return null;
  for (const key of FUNDAMENTALS_KEYS) {
    if (immediate[key] !== undefined) {
      immediate[key] = Math.max(-4, Math.min(4, immediate[key]!));
    }
    if (ongoing[key] !== undefined) {
      ongoing[key] = Math.max(-0.75, Math.min(0.75, ongoing[key]!));
    }
  }
  return { immediate, ongoing };
}

/** Apply an immediate governing decision nudge to Economy / Services / Security. */
export function applyFundamentalsDelta(
  current: Fundamentals | undefined,
  delta: FundamentalsModifiers | undefined,
): Fundamentals {
  const base = normalizeFundamentals(current);
  if (!delta) return base;
  return {
    economy: clampNumber(base.economy + (delta.economy ?? 0), FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
    services: clampNumber(base.services + (delta.services ?? 0), FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
    security: clampNumber(base.security + (delta.security ?? 0), FUNDAMENTALS_MIN, FUNDAMENTALS_MAX, FUNDAMENTALS_START),
  };
}

/** Merge a new lasting governing policy/event drift into `state.fundamentalsModifiers`. */
export function mergeFundamentalsModifiers(
  current: FundamentalsModifiers | undefined,
  addition: FundamentalsModifiers | undefined,
): FundamentalsModifiers | undefined {
  if (!addition) return normalizeFundamentalsModifiers(current);
  const out: FundamentalsModifiers = {};
  let hasAny = false;
  for (const key of FUNDAMENTALS_KEYS) {
    const val = (current?.[key] ?? 0) + (addition[key] ?? 0);
    if (Math.abs(val) >= POLICY_MODIFIER_FLOOR) {
      out[key] = Math.max(-POLICY_MODIFIER_CLAMP, Math.min(POLICY_MODIFIER_CLAMP, val));
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

/** Decay lasting policy/event fundamentals drift each campaign week so effects fade over ~8–12 weeks. */
export function decayFundamentalsModifiers(
  current: FundamentalsModifiers | undefined,
): FundamentalsModifiers | undefined {
  if (!current) return undefined;
  const out: FundamentalsModifiers = {};
  let hasAny = false;
  for (const key of FUNDAMENTALS_KEYS) {
    const raw = current[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const next = raw * POLICY_MODIFIER_DECAY;
    if (Math.abs(next) >= POLICY_MODIFIER_FLOOR) {
      out[key] = next;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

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

const FUNDAMENTALS_HEADLINES = {
  'economy:high': [
    'Economic indicators strengthen under {gov}',
    'Growth picks up as {gov} gains economic headroom',
    'Consumer confidence rises on {gov}’s watch',
    'Economy beats forecasts, easing pressure on {gov}',
    'Wages outpace prices as {gov} points to recovery',
    'Jobs report beats expectations, boosting {gov}',
    'Business investment climbs, lifting {leader}’s economic case',
    'Inflation eases as {gov} gains room to spend',
  ],
  'economy:low': [
    'Economic slowdown deepens, raising pressure on {gov}',
    'Cost of living crisis deepens, raising pressure on {leader}',
    'Household bills climb as slowdown tests {gov}',
    'Growth stalls, putting {gov} on the defensive',
    'Unemployment creeps up as {gov} defends its record',
    'Inflation bites into pay packets, rattling {leader}',
    'Factory orders slump, adding to pressure on {gov}',
    'High street slowdown raises doubts over {gov}’s economy',
  ],
  'services:high': [
    'Public services show steady improvement',
    'Wait times fall as public services recover under {gov}',
    'Hospitals and schools report turnaround under {gov}',
    'Services improve, giving {gov} a lift on the doorstep',
    'Recruitment drive eases staffing gaps, boosting {gov}',
    'Patients see faster care as services recover under {leader}',
    'Local services improve, brightening {gov}’s local standing',
    'Frontline investment pays off for {gov} on services',
  ],
  'services:low': [
    'Strains mount across public services',
    'Third strike this month tests {gov} over public services',
    'Hospital waiting lists build as services strain under {gov}',
    'Schools and hospitals under pressure as {gov} faces services crisis',
    'Ambulance delays mount as {leader} faces services backlash',
    'Teacher shortages leave {gov} facing classroom anger',
    'Councils warn of cuts as services strain under {gov}',
    'Patients turned away as winter pressure hits {gov}’s services',
  ],
  'security:high': [
    'Public confidence in national security rises',
    'Crime figures fall as {gov} tightens its grip on security',
    'Calmer streets and steadier borders lift {gov} on security',
    'Security outlook improves, bolstering {gov}',
    'Police recruitment drive pays off for {gov}',
    'Crime rates drop to new low under {gov}',
    'Border checks tighten as {leader} hails security gains',
    'Communities feel safer as {gov} touts security record',
  ],
  'security:low': [
    'Security concerns sharpen across the country',
    'Rising crime and terror alerts put {gov} on the defensive',
    'Border and policing failures test {gov} on security',
    'Public unease grows over security under {gov}',
    'Violent crime spike puts {leader} under security scrutiny',
    'Police numbers row undermines {gov} on public safety',
    'Border breaches spark alarm as {gov} faces questions',
    'Terror warning raises heat on {gov} over security',
  ],
} as const;

type FundamentalsHeadlineKey = keyof typeof FUNDAMENTALS_HEADLINES;

/** Deterministic variant rotation per week/axis so reloads and saves stay stable. */
function pickFundamentalsHeadline(
  key: FundamentalsHeadlineKey,
  week: number,
  gov: string,
  leader: string,
): string {
  const variants = FUNDAMENTALS_HEADLINES[key];
  let hash = Math.imul(week + 17, 2654435761);
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  }
  const template = variants[(hash >>> 0) % variants.length];
  return template.replaceAll('{gov}', gov).replaceAll('{leader}', leader);
}

/**
 * Emit crisp wire headlines when Economy, Services, or Security cross into
 * sustained Boom (>= 62) or Strain (<= 38) territory. Fires only on threshold
 * crossings so it never spams the feed.
 */
export function fundamentalsCrossingNews(
  previous: Fundamentals | undefined,
  next: Fundamentals | undefined,
  week: number,
  leadParty?: string,
  pmName?: string,
): NewsItem[] {
  if (!previous || !next) return [];
  const prev = normalizeFundamentals(previous);
  const curr = normalizeFundamentals(next);
  const gov = leadParty || 'the government';
  const leader = pmName || gov;
  const items: NewsItem[] = [];
  const headline = (key: FundamentalsHeadlineKey) => pickFundamentalsHeadline(key, week, gov, leader);

  if (prev.economy < FUNDAMENTALS_BOOM_THRESHOLD && curr.economy >= FUNDAMENTALS_BOOM_THRESHOLD) {
    items.push(newsItem(headline('economy:high'), {
      id: `fundamentals:economy:high:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Stronger growth and employment are bolstering confidence in ${gov}’s record (Economy ${Math.round(curr.economy)}/100).`,
    }));
  } else if (prev.economy > FUNDAMENTALS_STRAIN_THRESHOLD && curr.economy <= FUNDAMENTALS_STRAIN_THRESHOLD) {
    items.push(newsItem(headline('economy:low'), {
      id: `fundamentals:economy:low:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Sluggish growth and rising household strain are weighing on government approval (Economy ${Math.round(curr.economy)}/100).`,
    }));
  }

  if (prev.services < FUNDAMENTALS_BOOM_THRESHOLD && curr.services >= FUNDAMENTALS_BOOM_THRESHOLD) {
    items.push(newsItem(headline('services:high'), {
      id: `fundamentals:services:high:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Improved capacity across hospitals, schools, and transport is strengthening ${gov}’s standing (Services ${Math.round(curr.services)}/100).`,
    }));
  } else if (prev.services > FUNDAMENTALS_STRAIN_THRESHOLD && curr.services <= FUNDAMENTALS_STRAIN_THRESHOLD) {
    items.push(newsItem(headline('services:low'), {
      id: `fundamentals:services:low:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Hospitals, schools, and local services are under visible pressure, testing ${gov} (Services ${Math.round(curr.services)}/100).`,
    }));
  }

  if (prev.security < FUNDAMENTALS_BOOM_THRESHOLD && curr.security >= FUNDAMENTALS_BOOM_THRESHOLD) {
    items.push(newsItem(headline('security:high'), {
      id: `fundamentals:security:high:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Calmer conditions at home and abroad are steadying ${gov}’s standing (Security ${Math.round(curr.security)}/100).`,
    }));
  } else if (prev.security > FUNDAMENTALS_STRAIN_THRESHOLD && curr.security <= FUNDAMENTALS_STRAIN_THRESHOLD) {
    items.push(newsItem(headline('security:low'), {
      id: `fundamentals:security:low:${week}`,
      category: 'government',
      priority: 'high',
      detail: `Growing unease over defence and public order is putting ${gov} on the defensive (Security ${Math.round(curr.security)}/100).`,
    }));
  }

  return items;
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
