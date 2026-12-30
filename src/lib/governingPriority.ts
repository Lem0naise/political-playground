import {
  VALUES,
  type Candidate,
  type FundamentalsModifiers,
  type GoverningPriority,
  type PoliticalValueKey,
} from '@/types/game';

export interface GoverningPriorityConfig {
  id: GoverningPriority;
  label: string;
  /** Short 3–5 word tooltip trade-off summary. */
  summary: string;
  modifiers: FundamentalsModifiers;
  /** Axis + direction that coalition partners judge this priority against. */
  coalitionAxis?: { axis: PoliticalValueKey; sign: 1 | -1 };
}

export const GOVERNING_PRIORITY_LIST: readonly GoverningPriority[] = [
  'balanced',
  'growth',
  'services',
  'security',
];

export const GOVERNING_PRIORITIES: Record<GoverningPriority, GoverningPriorityConfig> = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    summary: 'Steady posture, no trade-off',
    modifiers: {},
  },
  growth: {
    id: 'growth',
    label: 'Economy',
    summary: 'Economy ▲ · Services ▼',
    modifiers: { economy: 0.65, services: -0.22 },
    coalitionAxis: { axis: 'soc_cap', sign: 1 },
  },
  services: {
    id: 'services',
    label: 'Services',
    summary: 'Services ▲ · Economy ▼',
    modifiers: { services: 0.65, economy: -0.22 },
    coalitionAxis: { axis: 'soc_cap', sign: -1 },
  },
  security: {
    id: 'security',
    label: 'Security',
    summary: 'Security ▲ · Economy/Services ▼',
    modifiers: { security: 0.65, economy: -0.12, services: -0.12 },
    coalitionAxis: { axis: 'auth_ana', sign: -1 },
  },
};

export function isGoverningPriority(value: unknown): value is GoverningPriority {
  return typeof value === 'string' && (GOVERNING_PRIORITY_LIST as readonly string[]).includes(value);
}

/** Combine the active governing priority with any custom fundamentalsModifiers. */
export function effectiveFundamentalsModifiers(
  priority: GoverningPriority | undefined,
  extra: FundamentalsModifiers | undefined,
): FundamentalsModifiers | undefined {
  const base = priority && isGoverningPriority(priority) ? GOVERNING_PRIORITIES[priority].modifiers : {};
  const economy = (base.economy ?? 0) + (extra?.economy ?? 0);
  const services = (base.services ?? 0) + (extra?.services ?? 0);
  const security = (base.security ?? 0) + (extra?.security ?? 0);
  if (Math.abs(economy) < 1e-6 && Math.abs(services) < 1e-6 && Math.abs(security) < 1e-6) {
    return undefined;
  }
  return {
    ...(Math.abs(economy) >= 1e-6 ? { economy } : {}),
    ...(Math.abs(services) >= 1e-6 ? { services } : {}),
    ...(Math.abs(security) >= 1e-6 ? { security } : {}),
  };
}

/**
 * Weekly coalition tension nudge from the active governing priority.
 * Junior partners ideologically aligned with the priority relax (-0.30/wk);
 * partners strongly opposed chafe (+0.45/wk).
 */
export function priorityCoalitionDelta(
  priority: GoverningPriority | undefined,
  partner: Pick<Candidate, 'vals'>,
): number {
  if (!priority || priority === 'balanced') return 0;
  const cfg = GOVERNING_PRIORITIES[priority];
  if (!cfg.coalitionAxis) return 0;
  const idx = VALUES.indexOf(cfg.coalitionAxis.axis);
  if (idx < 0) return 0;
  const stance = (partner.vals[idx] ?? 0) * cfg.coalitionAxis.sign;
  if (stance >= 20) return -0.3;
  if (stance <= -20) return 0.45;
  return 0;
}
