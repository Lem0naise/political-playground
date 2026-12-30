import { coalitionMandate, mandateShare } from '@/lib/coalitionStability';
import {
  effectiveFundamentalsModifiers,
  GOVERNING_PRIORITIES,
  GOVERNING_PRIORITY_LIST,
  isGoverningPriority,
  priorityCoalitionDelta,
  type GoverningPriorityConfig,
} from '@/lib/governingPriority';
import { enterCaretaker } from '@/lib/governmentConfidence';
import { newsItem } from '@/lib/newsroom';
import { applyApprovalDelta, getGovernmentParties, getLeadGovernmentParty, getPlayerRole } from '@/lib/roleEngine';
import { scheduleCollapseElection } from '@/lib/snapElection';
import {
  MAJORITY_THRESHOLD,
  STANDING_CLAMP,
  VALUES,
  type AgendaCampaign,
  type Candidate,
  type DecisionFeedback,
  type Fundamentals,
  type GameState,
  type GoverningPriority,
  type NewsItem,
  type PoliticalValueKey,
  type PoliticalValues,
} from '@/types/game';

export {
  effectiveFundamentalsModifiers,
  GOVERNING_PRIORITIES,
  GOVERNING_PRIORITY_LIST,
  isGoverningPriority,
  priorityCoalitionDelta,
  type GoverningPriorityConfig,
};

export const NO_CONFIDENCE_COOLDOWN = 12;
export const OWNERSHIP_CLAMP = 100;
export const OWNERSHIP_DECAY = 0.992;
export const OWNERSHIP_UTILITY_CLAMP = 240;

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
  return Math.abs(clamped) < 0.01 ? 0 : clamped;
}

/** Apply diminishing returns to same-direction ownership gains so parties don't permanently pin at ±100. */
function applyDiminishingGain(current: number, delta: number): number {
  if (delta === 0) return current;
  const sameDirection = current !== 0 && Math.sign(current) === Math.sign(delta);
  const scale = sameDirection ? Math.max(0.12, 1 - Math.abs(current) / 110) : 1;
  return clampOwnership(current + delta * scale);
}

/** Scale an ownership map uniformly (used when a party splits or breaks away). */
export function scaleOwnership(
  map: Candidate['issueOwnership'],
  factor: number,
): Candidate['issueOwnership'] {
  if (!map || !Number.isFinite(factor) || factor <= 0) return undefined;
  const out: Partial<Record<PoliticalValueKey, number>> = {};
  for (const axis of VALUES) {
    const val = map[axis];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const scaled = clampOwnership(val * factor);
      if (Math.abs(scaled) >= 0.05) out[axis] = scaled;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Vote-weighted merge of two parties' durable issue ownership maps. */
export function mergeOwnership(
  first: Candidate['issueOwnership'],
  firstWeight: number,
  second: Candidate['issueOwnership'],
  secondWeight: number,
): Candidate['issueOwnership'] {
  if (!first && !second) return undefined;
  const total = firstWeight + secondWeight;
  const w1 = total > 0 ? firstWeight / total : 0.5;
  const w2 = total > 0 ? secondWeight / total : 0.5;
  const out: Partial<Record<PoliticalValueKey, number>> = {};
  for (const axis of VALUES) {
    const v1 = first?.[axis] ?? 0;
    const v2 = second?.[axis] ?? 0;
    const combined = clampOwnership(v1 * w1 + v2 * w2);
    if (Math.abs(combined) >= 0.05) out[axis] = combined;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Advance durable per-axis issue ownership across all parties each poll:
 * - Accumulates all weekly deltas per axis before applying diminishing returns,
 *   slow decay (0.992/wk), and a single clamp (zero dead-zone truncation!).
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
  const pmCandidate = governmentParties.length > 0
    ? candidates.find(c => c.party === governmentParties[0])
    : undefined;

  const axisIdxMap: Record<PoliticalValueKey, number> = {
    prog_cons: VALUES.indexOf('prog_cons'),
    nat_glob: VALUES.indexOf('nat_glob'),
    env_eco: VALUES.indexOf('env_eco'),
    soc_cap: VALUES.indexOf('soc_cap'),
    pac_mil: VALUES.indexOf('pac_mil'),
    auth_ana: VALUES.indexOf('auth_ana'),
    rel_sec: VALUES.indexOf('rel_sec'),
  };

  for (const candidate of candidates) {
    const deltas: Partial<Record<PoliticalValueKey, number>> = {};
    const add = (axis: PoliticalValueKey, delta: number) => {
      if (!Number.isFinite(delta) || Math.abs(delta) < 1e-6) return;
      deltas[axis] = (deltas[axis] ?? 0) + delta;
    };

    // 1. Governing fundamentals performance -> durable issue ownership
    const govIdx = governmentParties.indexOf(candidate.party);
    if (govIdx >= 0 && fundamentals) {
      const share = govIdx === 0 ? 1 : 0.55;
      if (Math.abs(econGap) >= 3) {
        add('soc_cap', Math.max(-1.8, Math.min(1.5, econGap * 0.14)) * share);
      }
      if (Math.abs(servGap) >= 3) {
        // Public services map thematically to social-welfare / economic stewardship (not environment)
        add('prog_cons', Math.max(-1.3, Math.min(1.1, servGap * 0.10)) * share);
        add('soc_cap', Math.max(-0.8, Math.min(0.7, servGap * 0.07)) * share);
      }
      if (Math.abs(secGap) >= 3) {
        add('pac_mil', Math.max(-1.6, Math.min(1.4, secGap * 0.13)) * share);
        add('auth_ana', Math.max(-1.4, Math.min(1.2, secGap * 0.11)) * share);
      }
    } else if (govIdx < 0 && fundamentals && pmCandidate) {
      // 1b. Opposition credibility opening when a national fundamental is strained (<= 42).
      // Completely symmetric: any opposition party offering a clear ideological contrast
      // with the sitting PM (and within reach of the public mood) gradually builds credibility
      // on the government's weak spot, amplified when pushing an active Agenda on that issue.
      const contrastEligible = (axis: PoliticalValueKey) => {
        const idx = axisIdxMap[axis];
        const candVal = candidate.vals[idx] ?? 0;
        const pmVal = pmCandidate.vals[idx] ?? 0;
        if (Math.abs(candVal - pmVal) < 20) return false;
        if (mood && Math.abs(candVal - (mood[axis] ?? 0)) > 50) return false;
        return true;
      };
      if (econGap <= -8) {
        const severity = Math.min(1, (-econGap - 6) / 14);
        if (contrastEligible('soc_cap')) add('soc_cap', 0.45 * severity);
        if (candidate.is_player && activeAgenda && activeAgenda.weeksRemaining > 0
          && (activeAgenda.axis === 'soc_cap' || activeAgenda.axis === 'env_eco')) {
          add(activeAgenda.axis, 1.4 * severity);
        }
      }
      if (servGap <= -8) {
        const severity = Math.min(1, (-servGap - 6) / 14);
        if (contrastEligible('prog_cons')) add('prog_cons', 0.35 * severity);
        if (contrastEligible('soc_cap')) add('soc_cap', 0.25 * severity);
        if (candidate.is_player && activeAgenda && activeAgenda.weeksRemaining > 0
          && (activeAgenda.axis === 'prog_cons' || activeAgenda.axis === 'soc_cap')) {
          add(activeAgenda.axis, 1.2 * severity);
        }
      }
      if (secGap <= -8) {
        const severity = Math.min(1, (-secGap - 6) / 14);
        if (contrastEligible('pac_mil')) add('pac_mil', 0.35 * severity);
        if (contrastEligible('auth_ana')) add('auth_ana', 0.3 * severity);
        if (candidate.is_player && activeAgenda && activeAgenda.weeksRemaining > 0
          && (activeAgenda.axis === 'pac_mil' || activeAgenda.axis === 'auth_ana')) {
          add(activeAgenda.axis, 1.2 * severity);
        }
      }
    }

    // 2. Player's active Agenda push builds ownership on that axis if reasonably aligned with mood
    if (candidate.is_player && activeAgenda && activeAgenda.weeksRemaining > 0) {
      const axisIdx = VALUES.indexOf(activeAgenda.axis);
      const moodVal = mood ? (mood[activeAgenda.axis] ?? 0) : 0;
      const dist = axisIdx >= 0 ? Math.abs((candidate.vals[axisIdx] ?? 0) - moodVal) : 30;
      if (dist <= 45) {
        add(activeAgenda.axis, dist <= 20 ? 4.0 : 2.2);
      }
    }

    // 3. Apply slow decay + accumulated deltas once per axis with diminishing returns
    const nextMap: Partial<Record<PoliticalValueKey, number>> = {};
    for (const axis of VALUES) {
      const existing = candidate.issueOwnership?.[axis] ?? 0;
      const decayed = existing * OWNERSHIP_DECAY;
      const delta = deltas[axis] ?? 0;
      const nextVal = delta !== 0 ? applyDiminishingGain(decayed, delta) : clampOwnership(decayed);
      if (Math.abs(nextVal) >= 0.05) {
        nextMap[axis] = nextVal;
      }
    }
    candidate.issueOwnership = Object.keys(nextMap).length ? nextMap : undefined;
  }
}

/** Update issue ownership after a policy announcement or event choice (penalized on U-turn). */
export function recordIssueOwnershipAction(
  candidate: Candidate,
  effect: Partial<PoliticalValues> | undefined,
  uTurnPenalty: number,
): void {
  if (!effect) return;
  const map = { ...(candidate.issueOwnership ?? {}) };
  let changed = false;
  for (const axis of VALUES) {
    const val = effect[axis];
    if (typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) < 5) continue;
    const current = map[axis] ?? 0;
    const next = uTurnPenalty < 0
      ? clampOwnership(current - 16)
      : applyDiminishingGain(current, 5.5);
    if (Math.abs(next) < 0.05) delete map[axis];
    else map[axis] = next;
    changed = true;
  }
  if (changed) {
    candidate.issueOwnership = Object.keys(map).length ? map : undefined;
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
  triggersEarlyElection: boolean;
  reason?: string;
}

export function assessNoConfidenceMotion(state: GameState): NoConfidenceAssessment {
  const presidential = state.campaignType === 'presidential';
  const role = getPlayerRole(state);
  const gov = getGovernmentParties(state);
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
  const visible = !presidential
    && state.phase === 'campaign'
    && state.currentPoll > 0
    && role === 'opposition'
    && gov.length > 0
    && !state.governmentCollapse
    && !!player;
  if (!visible || !player) {
    return {
      visible: false,
      canTable: false,
      vulnerable: false,
      passChance: 0,
      oddsLabel: 'Long shot',
      triggersEarlyElection: false,
    };
  }

  const mandate = coalitionMandate(state);
  const playerMandate = mandateShare(mandate, [player.party]);
  // If the sponsoring party was providing confidence-and-supply, it withdraws its own backing.
  const remainingSupport = (state.confidenceSupport ?? []).filter(p => p !== player.party);
  const effectiveGovShare = mandateShare(mandate, [...gov, ...remainingSupport]);
  const isMinority = effectiveGovShare <= MAJORITY_THRESHOLD;
  const majorityMargin = Math.max(0, effectiveGovShare - MAJORITY_THRESHOLD);

  const approval = state.governmentApproval ?? 50;
  // Estimate potential parliamentary defections from strained junior partners + low-approval backbenchers.
  let strainedPartnerShare = 0;
  let maxTension = 0;
  for (const partner of gov.slice(1)) {
    const t = state.coalitionTension?.[partner] ?? 0;
    if (t > maxTension) maxTension = t;
    if (t >= 10) {
      const pShare = mandateShare(mandate, [partner]);
      const defectWeight = t >= 14 ? 0.95 : 0.45 + ((t - 10) / 4) * 0.45;
      strainedPartnerShare += pShare * defectWeight;
    }
  }
  const pmShare = mandateShare(mandate, [gov[0]]);
  // Backbench revolt scales when approval is genuinely dire (< 36%), with a modest
  // panic boost if the governing bloc's current polling has collapsed well below its sitting mandate.
  const govPollShare = state.pollResults
    .filter(row => gov.includes(row.candidate.party))
    .reduce((sum, row) => sum + row.percentage, 0);
  const pollDrop = Math.max(0, effectiveGovShare - govPollShare);
  const pollPanic = approval < 36 && pollDrop > 15 ? Math.min(0.06, (pollDrop - 15) * 0.002) : 0;
  const revoltFraction = approval < 36 ? Math.min(0.26, (36 - approval) * 0.011 + pollPanic) : 0;
  const expectedDefections = strainedPartnerShare + pmShare * revoltFraction;
  const arithmeticSurplus = expectedDefections - majorityMargin;
  const vulnerable = isMinority || maxTension >= 10 || approval < 36;

  let passChance: number;
  if (isMinority) {
    const shortfall = Math.max(0, MAJORITY_THRESHOLD - effectiveGovShare);
    passChance = 0.62 + Math.min(0.24, shortfall * 0.015) + Math.max(0, (44 - approval) * 0.008);
  } else {
    // Logistic response around arithmeticSurplus = 0 (defections needed to erase majority margin)
    passChance = 1 / (1 + Math.exp(-arithmeticSurplus * 0.35));
  }
  passChance = Math.max(0.05, Math.min(0.88, passChance));

  const oddsLabel: NoConfidenceAssessment['oddsLabel'] = passChance >= 0.58
    ? 'Likely'
    : passChance >= 0.34
      ? 'Close'
      : 'Long shot';

  const pmParty = getLeadGovernmentParty(state) ?? gov[0];
  const pmLeader = state.candidates.find(c => c.party === pmParty)?.name;
  const triggersEarlyElection = !!scheduleCollapseElection(
    state,
    { week: state.currentPoll, reason: 'confidence-lost' },
    pmParty,
    pmLeader,
  );

  if (playerMandate <= 0) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, triggersEarlyElection, reason: 'Requires parliamentary representation to table a motion.' };
  }
  if (state.pendingPlayerEvent) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, triggersEarlyElection, reason: 'Resolve this week’s decision first.' };
  }
  if (state.snapElection) {
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, triggersEarlyElection, reason: 'An early election is already scheduled.' };
  }
  if ((state.noConfidenceCooldown ?? 0) > 0) {
    const w = state.noConfidenceCooldown!;
    return { visible, canTable: false, vulnerable, passChance, oddsLabel, triggersEarlyElection, reason: `Available in ${w} ${w === 1 ? 'week' : 'weeks'}.` };
  }
  if (!vulnerable) {
    return {
      visible,
      canTable: false,
      vulnerable,
      passChance,
      oddsLabel,
      triggersEarlyElection,
      reason: 'Requires minority government, coalition strain, or approval under 36%.',
    };
  }
  return { visible, canTable: true, vulnerable, passChance, oddsLabel, triggersEarlyElection };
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
    const hasEarlyElection = !!collapsed.snapElection;
    const news = newsItem(`GOVERNMENT FALLS: ${player.party} wins no-confidence vote against ${pmParty}`, {
      id: `no-confidence-pass:${state.currentPoll}`,
      category: 'government',
      priority: 'critical',
      detail: hasEarlyElection
        ? `Parliament voted no confidence in ${pmParty}. A caretaker administration takes over ahead of an early election.`
        : `Parliament voted no confidence in ${pmParty}. A caretaker administration will serve until election day.`,
    });
    const feedback: DecisionFeedback = {
      week: state.currentPoll,
      kind: 'strategy',
      summary: 'No-confidence motion passed',
      signals: [
        { label: 'Government fell', tone: 'positive' },
        { label: hasEarlyElection ? 'Snap election' : 'Caretaker until election', tone: 'neutral' },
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
  const remainingSupport = state.confidenceSupport?.filter(p => p !== player.party);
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
      confidenceSupport: remainingSupport,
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
