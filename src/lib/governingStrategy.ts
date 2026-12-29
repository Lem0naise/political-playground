import { coalitionMandate, mandateShare } from '@/lib/coalitionStability';
import { enterCaretaker } from '@/lib/governmentConfidence';
import { newsItem } from '@/lib/newsroom';
import { applyApprovalDelta, getGovernmentParties, getPlayerRole } from '@/lib/roleEngine';
import {
  MAJORITY_THRESHOLD,
  STANDING_CLAMP,
  VALUES,
  type AgendaCampaign,
  type Candidate,
  type DecisionFeedback,
  type Fundamentals,
  type FundamentalsModifiers,
  type GameState,
  type GoverningPriority,
  type NewsItem,
  type PoliticalValueKey,
  type PoliticalValues,
} from '@/types/game';

export const NO_CONFIDENCE_COOLDOWN = 12;
export const OWNERSHIP_CLAMP = 100;
export const OWNERSHIP_DECAY = 0.992;
export const OWNERSHIP_UTILITY_CLAMP = 240;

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
    modifiers: { economy: 0.55, services: -0.2 },
    coalitionAxis: { axis: 'soc_cap', sign: 1 },
  },
  services: {
    id: 'services',
    label: 'Services',
    summary: 'Services ▲ · Economy ▼',
    modifiers: { services: 0.55, economy: -0.2 },
    coalitionAxis: { axis: 'soc_cap', sign: -1 },
  },
  security: {
    id: 'security',
    label: 'Security',
    summary: 'Security ▲ · Economy/Services ▼',
    modifiers: { security: 0.55, economy: -0.1, services: -0.1 },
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

/** Lightweight AI priority selection when an AI party leads the government. */
export function chooseAiGoverningPriority(
  current: GoverningPriority | undefined,
  pmCandidate: Candidate | undefined,
  fundamentals: Fundamentals | undefined,
): GoverningPriority {
  if (!pmCandidate) return 'balanced';
  const cur = current && isGoverningPriority(current) ? current : 'balanced';
  if (fundamentals) {
    // Respond when a fundamental clearly sags, with hysteresis so AI doesn't flicker every week
    const lowest = (['economy', 'services', 'security'] as const)
      .map(key => ({ key, val: fundamentals[key] }))
      .sort((a, b) => a.val - b.val)[0];
    if (lowest.val < 42) {
      return lowest.key === 'economy' ? 'growth' : lowest.key;
    }
    if (cur !== 'balanced') {
      const activeKey = cur === 'growth' ? 'economy' : cur;
      if (fundamentals[activeKey] < 54) return cur;
    }
  }
  const socCap = pmCandidate.vals[VALUES.indexOf('soc_cap')] ?? 0;
  const authAna = pmCandidate.vals[VALUES.indexOf('auth_ana')] ?? 0;
  if (authAna <= -35) return 'security';
  if (socCap >= 25) return 'growth';
  if (socCap <= -25) return 'services';
  return 'balanced';
}

// ─── Party Reputation & Issue Ownership ──────────────────────────────────────

function clampOwnership(value: number): number {
  const clamped = Math.max(-OWNERSHIP_CLAMP, Math.min(OWNERSHIP_CLAMP, value));
  return Math.abs(clamped) < 1.5 ? 0 : clamped;
}

function adjustOwnership(candidate: Candidate, axis: PoliticalValueKey, delta: number): void {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) return;
  const map = { ...(candidate.issueOwnership ?? {}) };
  const next = clampOwnership((map[axis] ?? 0) + delta);
  if (next === 0) delete map[axis];
  else map[axis] = next;
  candidate.issueOwnership = Object.keys(map).length ? map : undefined;
}

/**
 * Advance durable per-axis issue ownership across all parties each poll:
 * - Slow geometric decay (0.992/wk) so reputations endure across terms.
 * - Governing parties earn/lose ownership from real Fundamentals performance.
 * - Active Agenda Setter push builds ownership on the pushed axis (when aligned with mood).
 */
export function advanceIssueOwnership(
  candidates: Candidate[],
  governmentParties: readonly string[],
  fundamentals: Fundamentals | undefined,
  activeAgenda: AgendaCampaign | null | undefined,
  mood: PoliticalValues | undefined,
): void {
  const econGap = fundamentals ? fundamentals.economy - 50 : 0;
  const servGap = fundamentals ? fundamentals.services - 50 : 0;
  const secGap = fundamentals ? fundamentals.security - 50 : 0;

  for (const candidate of candidates) {
    // 1. Slow decay of existing issue ownership
    if (candidate.issueOwnership) {
      const nextMap: Partial<Record<PoliticalValueKey, number>> = {};
      for (const axis of VALUES) {
        const val = candidate.issueOwnership[axis];
        if (typeof val === 'number' && Number.isFinite(val)) {
          const decayed = clampOwnership(val * OWNERSHIP_DECAY);
          if (decayed !== 0) nextMap[axis] = decayed;
        }
      }
      candidate.issueOwnership = Object.keys(nextMap).length ? nextMap : undefined;
    }

    // 2. Governing fundamentals performance -> durable issue ownership
    const govIdx = governmentParties.indexOf(candidate.party);
    if (govIdx >= 0 && fundamentals) {
      const share = govIdx === 0 ? 1 : 0.55;
      if (Math.abs(econGap) >= 4) {
        adjustOwnership(candidate, 'soc_cap', Math.max(-3.2, Math.min(2.6, econGap * 0.25)) * share);
      }
      if (Math.abs(servGap) >= 4) {
        adjustOwnership(candidate, 'env_eco', Math.max(-2.6, Math.min(2.2, servGap * 0.2)) * share);
        adjustOwnership(candidate, 'soc_cap', Math.max(-1.2, Math.min(1.0, servGap * 0.1)) * share);
      }
      if (Math.abs(secGap) >= 4) {
        adjustOwnership(candidate, 'pac_mil', Math.max(-2.8, Math.min(2.4, secGap * 0.22)) * share);
        adjustOwnership(candidate, 'auth_ana', Math.max(-2.4, Math.min(2.0, secGap * 0.18)) * share);
      }
    }

    // 3. Player's active Agenda push builds ownership on that axis if reasonably aligned with mood
    if (candidate.is_player && activeAgenda && activeAgenda.weeksRemaining > 0) {
      const axisIdx = VALUES.indexOf(activeAgenda.axis);
      const moodVal = mood ? (mood[activeAgenda.axis] ?? 0) : 0;
      const dist = axisIdx >= 0 ? Math.abs((candidate.vals[axisIdx] ?? 0) - moodVal) : 30;
      if (dist <= 45) {
        adjustOwnership(candidate, activeAgenda.axis, dist <= 20 ? 5.5 : 3.0);
      }
    }
  }
}

/** Update issue ownership after a policy announcement or event choice (penalized on U-turn). */
export function recordIssueOwnershipAction(
  candidate: Candidate,
  effect: Partial<PoliticalValues> | undefined,
  uTurnPenalty: number,
): void {
  if (!effect) return;
  for (const axis of VALUES) {
    const val = effect[axis];
    if (typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) < 5) continue;
    adjustOwnership(candidate, axis, uTurnPenalty < 0 ? -16 : 6);
  }
}

/** Salience-weighted utility bonus from a party's durable issue ownership (bounded ±240). */
export function issueOwnershipUtility(
  candidate: Pick<Candidate, 'issueOwnership'>,
  weights: readonly number[],
): number {
  const map = candidate.issueOwnership;
  if (!map) return 0;
  let total = 0;
  for (let i = 0; i < VALUES.length; i++) {
    const own = map[VALUES[i]];
    if (typeof own === 'number' && Number.isFinite(own) && own !== 0) {
      total += (weights[i] / VALUES.length) * own * 2.2;
    }
  }
  return Math.max(-OWNERSHIP_UTILITY_CLAMP, Math.min(OWNERSHIP_UTILITY_CLAMP, total));
}

// ─── Parliamentary Motion of No Confidence (Opposition Action) ───────────────

export interface NoConfidenceAssessment {
  visible: boolean;
  canTable: boolean;
  vulnerable: boolean;
  passChance: number;
  oddsLabel: 'Likely' | 'Close' | 'Long shot';
  reason?: string;
}

export function assessNoConfidenceMotion(state: GameState): NoConfidenceAssessment {
  const presidential = state.campaignType === 'presidential';
  const role = getPlayerRole(state);
  const gov = getGovernmentParties(state);
  const visible = !presidential && state.phase === 'campaign' && state.currentPoll > 0 && role === 'opposition' && gov.length > 0 && !state.governmentCollapse;
  if (!visible) {
    return { visible: false, canTable: false, vulnerable: false, passChance: 0, oddsLabel: 'Long shot' };
  }

  const approval = state.governmentApproval ?? 50;
  const maxTension = Math.max(0, ...gov.slice(1).map(p => state.coalitionTension?.[p] ?? 0));
  const mandate = coalitionMandate(state);
  const govSeatsShare = mandateShare(mandate, [...gov, ...(state.confidenceSupport ?? [])]);
  const isMinority = govSeatsShare <= MAJORITY_THRESHOLD;
  const vulnerable = approval < 38 || maxTension >= 10 || isMinority;

  let passChance = 0.08;
  if (isMinority) passChance += 0.52;
  if (maxTension >= 14) passChance += 0.42;
  else if (maxTension >= 10) passChance += 0.24;
  if (approval < 38) passChance += (38 - approval) * 0.024;
  passChance = Math.max(0.12, Math.min(0.88, passChance));

  const oddsLabel: NoConfidenceAssessment['oddsLabel'] = passChance >= 0.58
    ? 'Likely'
    : passChance >= 0.34
      ? 'Close'
      : 'Long shot';

  if (state.pendingPlayerEvent) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, reason: 'Resolve this week’s decision first.' };
  }
  if (state.snapElection) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, reason: 'An early election is already scheduled.' };
  }
  if ((state.noConfidenceCooldown ?? 0) > 0) {
    const w = state.noConfidenceCooldown!;
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, reason: `Available in ${w} ${w === 1 ? 'week' : 'weeks'}.` };
  }
  if (!vulnerable) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, reason: 'Requires approval under 38%, coalition strain, or minority government.' };
  }
  return { visible, canTable: true, vulnerable, passChance, oddsLabel };
}

export function resolveNoConfidenceMotion(
  state: GameState,
  rand: () => number = Math.random,
): { state: GameState; passed: boolean; feedback: DecisionFeedback; news: NewsItem } | null {
  const assessment = assessNoConfidenceMotion(state);
  if (!assessment.canTable) return null;
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
  const gov = getGovernmentParties(state);
  const pmParty = gov[0];
  if (!player || !pmParty) return null;

  const passed = rand() < assessment.passChance;
  const candidates = state.candidates.map(c => {
    if (c.id === player.id) {
      const delta = passed ? 140 : -90;
      return { ...c, base_utility_modifier: Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, (c.base_utility_modifier ?? 0) + delta)) };
    }
    if (c.party === pmParty) {
      const delta = passed ? -140 : 110;
      return { ...c, base_utility_modifier: Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, (c.base_utility_modifier ?? 0) + delta)) };
    }
    return c;
  });
  const updatedPlayer = candidates.find(c => c.id === player.id) ?? state.playerCandidate;

  if (passed) {
    const collapsed = enterCaretaker(
      { ...state, candidates, playerCandidate: updatedPlayer, noConfidenceCooldown: NO_CONFIDENCE_COOLDOWN },
      { week: state.currentPoll, reason: 'confidence-lost' },
    );
    const news = newsItem(`GOVERNMENT FALLS: ${player.party} wins no-confidence vote against ${pmParty}`, {
      id: `no-confidence-pass:${state.currentPoll}`,
      category: 'government',
      priority: 'critical',
      detail: `Parliament voted no confidence in ${pmParty}. A caretaker administration takes over ahead of an early election.`,
    });
    const feedback: DecisionFeedback = {
      week: state.currentPoll,
      kind: 'strategy',
      summary: 'No-confidence motion passed',
      signals: [
        { label: 'Government fell', tone: 'positive' },
        { label: 'Snap election', tone: 'neutral' },
        { label: 'Standing ▲', tone: 'positive' },
      ],
    };
    return {
      state: { ...collapsed, governingPriority: 'balanced', lastDecisionFeedback: feedback },
      passed: true,
      feedback,
      news,
    };
  }

  const nextApproval = applyApprovalDelta(state.governmentApproval, 4);
  const easedTension = state.coalitionTension
    ? Object.fromEntries(Object.entries(state.coalitionTension).map(([k, v]) => [k, Math.max(0, v - 3)]))
    : undefined;
  const news = newsItem(`${pmParty} survives ${player.party} no-confidence vote`, {
    id: `no-confidence-fail:${state.currentPoll}`,
    category: 'government',
    priority: 'high',
    detail: `The government rallied its benches to defeat the motion, boosting ${pmParty} in the short term.`,
  });
  const feedback: DecisionFeedback = {
    week: state.currentPoll,
    kind: 'strategy',
    summary: 'No-confidence motion defeated',
    signals: [
      { label: 'Gov rallied', tone: 'negative' },
      { label: 'Standing ▼', tone: 'negative' },
    ],
  };
  return {
    state: {
      ...state,
      candidates,
      playerCandidate: updatedPlayer,
      governmentApproval: nextApproval,
      coalitionTension: easedTension,
      noConfidenceCooldown: NO_CONFIDENCE_COOLDOWN,
      lastDecisionFeedback: feedback,
    },
    passed: false,
    feedback,
    news,
  };
}

export function buildGoverningPriorityFeedback(week: number, priority: GoverningPriority): DecisionFeedback {
  const cfg = GOVERNING_PRIORITIES[priority];
  return {
    week,
    kind: 'strategy',
    summary: `Governing priority · ${cfg.label}`,
    signals: priority === 'balanced'
      ? [{ label: 'Balanced focus', tone: 'neutral' }]
      : [{ label: cfg.summary, tone: 'neutral' }],
  };
}
