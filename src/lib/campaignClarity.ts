import { getCampaignPolicy } from '@/lib/campaignPolicies';
import { COALITION_TENSION_LIMIT } from '@/lib/coalitionStability';
import { isDistrictMode } from '@/lib/districts';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { getGovernmentParties } from '@/lib/roleEngine';
import {
  VALUES,
  type Candidate,
  type DecisionFeedback,
  type DecisionFeedbackSignal,
  type EventChoice,
  type Fundamentals,
  type FundamentalsModifiers,
  type GameState,
  type PoliticalValueKey,
  type VoterBloc,
} from '@/types/game';

const DIRECTION_LABELS: Record<PoliticalValueKey, [string, string]> = {
  prog_cons: ['progressive', 'conservative'],
  nat_glob: ['nationalist', 'internationalist'],
  env_eco: ['environmentalist', 'growth-oriented'],
  soc_cap: ['economically left', 'market-oriented'],
  pac_mil: ['pacifist', 'hawkish'],
  auth_ana: ['authoritarian', 'libertarian'],
  rel_sec: ['religious', 'secular'],
};

export const SHORT_ISSUE_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'Social',
  nat_glob: 'Borders',
  env_eco: 'Environment',
  soc_cap: 'Economy',
  pac_mil: 'Defence',
  auth_ana: 'Liberties',
  rel_sec: 'Religion',
};

export function axisDirectionLabel(axis: PoliticalValueKey, sign: number): string {
  return DIRECTION_LABELS[axis][sign > 0 ? 1 : 0];
}

export interface StandingSignal {
  direction: 'up' | 'down';
  strength: 1 | 2 | 3;
  label: string;
}

/** Qualitative party standing signal derived from `base_utility_modifier` without exposing internal utility units. */
export function standingSignal(
  candidate: Pick<Candidate, 'base_utility_modifier' | 'poll_percentage' | 'nascent_penalty'> | null | undefined,
): StandingSignal | null {
  const value = candidate?.base_utility_modifier ?? 0;
  if (!Number.isFinite(value) || Math.abs(value) < 120) return null;
  const up = value > 0;
  if (up) {
    const share = candidate?.poll_percentage;
    if (
      (share !== undefined && Number.isFinite(share) && share < 1)
      || (candidate?.nascent_penalty ?? 0) >= value
    ) {
      return null;
    }
  }
  const mag = Math.abs(value);
  const strength: 1 | 2 | 3 = mag >= 650 ? 3 : mag >= 320 ? 2 : 1;
  const label = up
    ? strength === 3 ? 'Strong tailwind' : strength === 2 ? 'Tailwind' : 'Slight tailwind'
    : strength === 3 ? 'Strong headwind' : strength === 2 ? 'Headwind' : 'Slight headwind';
  return { direction: up ? 'up' : 'down', strength, label };
}

export function approvalEffectSignals(
  candidate: Pick<Candidate, 'approvalVoteEffect' | 'approvalTurnoutEffect'> | null | undefined,
): DecisionFeedbackSignal[] {
  if (!candidate) return [];
  const signals: DecisionFeedbackSignal[] = [];
  const vote = candidate.approvalVoteEffect ?? 0;
  const turnout = candidate.approvalTurnoutEffect ?? 0;
  if (Number.isFinite(vote) && vote >= 160) {
    signals.push({ label: 'Approval boost', tone: 'positive' });
  } else if (Number.isFinite(vote) && vote <= -160) {
    signals.push({ label: 'Approval drag', tone: 'negative' });
  }
  if (Number.isFinite(turnout) && turnout >= 0.015) {
    signals.push({ label: 'Turnout drag', tone: 'negative' });
  }
  return signals;
}

/** Qualitative Trust and Governing Record chips (omitted when near neutral). */
export function valenceSignals(
  candidate: Pick<Candidate, 'trust' | 'record'> | null | undefined,
): DecisionFeedbackSignal[] {
  if (!candidate) return [];
  const signals: DecisionFeedbackSignal[] = [];
  const trust = candidate.trust ?? 0;
  const record = candidate.record ?? 0;
  if (Number.isFinite(trust) && trust >= 120) {
    signals.push({ label: 'High trust', tone: 'positive' });
  } else if (Number.isFinite(trust) && trust <= -120) {
    signals.push({ label: 'Low trust', tone: 'negative' });
  }
  if (Number.isFinite(record) && record >= 120) {
    signals.push({ label: 'Strong record', tone: 'positive' });
  } else if (Number.isFinite(record) && record <= -120) {
    signals.push({ label: 'Weak record', tone: 'negative' });
  }
  return signals;
}

/** Qualitative chips for a party's strongest earned/lost issue reputations. */
export function issueOwnershipSignals(
  candidate: Pick<Candidate, 'issueOwnership'> | null | undefined,
  limit = 2,
): DecisionFeedbackSignal[] {
  const map = candidate?.issueOwnership;
  if (!map) return [];
  return VALUES
    .map(axis => ({ axis, val: map[axis] ?? 0 }))
    .filter(item => Number.isFinite(item.val) && Math.abs(item.val) >= 24)
    .sort((a, b) => Math.abs(b.val) - Math.abs(a.val))
    .slice(0, limit)
    .map(item => ({
      label: `${item.val > 0 ? 'Trusted' : 'Weak'} on ${SHORT_ISSUE_LABELS[item.axis]}`,
      tone: item.val > 0 ? 'positive' : 'negative',
    }));
}

export interface FundamentalBar {
  key: keyof Fundamentals;
  label: string;
  value: number;
  level: 'secure' | 'neutral' | 'danger';
  trend: 'up' | 'down' | 'flat';
}

const FUNDAMENTAL_LABELS: Record<keyof Fundamentals, string> = {
  economy: 'Economy',
  services: 'Services',
  security: 'Security',
};

/** Three compact glanceable condition bars for Economy, Services, and Security. */
export function fundamentalsIndicators(
  current: Fundamentals | undefined,
  previous: Fundamentals | undefined,
  activeModifiers?: FundamentalsModifiers,
): FundamentalBar[] {
  if (!current) return [];
  return (['economy', 'services', 'security'] as const).map(key => {
    const value = Math.max(0, Math.min(100, current[key]));
    const prev = previous ? previous[key] : value;
    const delta = value - prev;
    const drift = activeModifiers?.[key] ?? 0;
    const level: FundamentalBar['level'] = value >= 56 ? 'secure' : value <= 42 ? 'danger' : 'neutral';
    const trend: FundamentalBar['trend'] = delta >= 0.35
      ? 'up'
      : delta <= -0.35
        ? 'down'
        : drift >= 0.18
          ? 'up'
          : drift <= -0.18
            ? 'down'
            : 'flat';
    return { key, label: FUNDAMENTAL_LABELS[key], value, level, trend };
  });
}

export interface PartyTrendChip {
  label: string;
  weeks: number;
  tone: 'positive' | 'negative';
}

export function partyTrendSignal(candidate: Pick<Candidate, 'trend'> | null | undefined): PartyTrendChip | null {
  const trend = candidate?.trend;
  if (!trend || !Number.isFinite(trend.weeksRemaining) || trend.weeksRemaining <= 0) return null;
  return {
    label: trend.type === 'scandal' ? 'Scandal' : 'Momentum',
    weeks: Math.ceil(trend.weeksRemaining),
    tone: trend.type === 'scandal' ? 'negative' : 'positive',
  };
}

export interface IdeologyShiftChip {
  axis: PoliticalValueKey;
  label: string;
  weeks: number;
}

export function ideologyShiftSignals(
  candidate: Pick<Candidate, 'eventDrifts' | 'ideologyDrift'> | null | undefined,
  pendingPolicyId?: string,
): IdeologyShiftChip[] {
  const byAxis = new Map<PoliticalValueKey, { sign: number; weeks: number; mag: number }>();
  const add = (axis: PoliticalValueKey, shift: number, weeks: number) => {
    if (!Number.isFinite(shift) || Math.abs(shift) < 0.05 || weeks <= 0) return;
    const prev = byAxis.get(axis);
    const mag = Math.abs(shift) * weeks;
    if (!prev || mag > prev.mag) {
      byAxis.set(axis, { sign: shift > 0 ? 1 : -1, weeks: Math.ceil(weeks), mag });
    }
  };
  for (const drift of candidate?.eventDrifts ?? []) {
    add(drift.axisKey, drift.weeklyShift, drift.weeksRemaining);
  }
  if (candidate?.ideologyDrift) {
    add(candidate.ideologyDrift.axisKey, candidate.ideologyDrift.weeklyShift, candidate.ideologyDrift.weeksRemaining);
  }
  const pendingPolicy = getCampaignPolicy(pendingPolicyId);
  if (pendingPolicy && !byAxis.has(pendingPolicy.axis)) {
    add(pendingPolicy.axis, pendingPolicy.effect, 1);
  }
  return [...byAxis.entries()]
    .sort((a, b) => b[1].mag - a[1].mag)
    .slice(0, 2)
    .map(([axis, info]) => ({
      axis,
      label: `Shifting → ${axisDirectionLabel(axis, info.sign)}`,
      weeks: info.weeks,
    }));
}

export interface ActiveTrendChip {
  id: string;
  title: string;
  direction: string;
  weeks: number;
}

export function activeTrendSignals(state: Pick<GameState, 'activeTrend'>): ActiveTrendChip[] {
  return (state.activeTrend ?? [])
    .filter(trend => Number.isFinite(trend.remainingWeeks) && trend.remainingWeeks > 0)
    .map(trend => ({
      id: trend.id,
      title: trend.shortTitle || trend.title,
      direction: trend.directionLabel,
      weeks: Math.ceil(trend.remainingWeeks),
    }));
}

export interface BattlegroundPulse {
  total: number;
  ahead: number;
  behind: number;
  thresholdPoints: number;
}

/** Counts close districts (<= 3 pp margin) where the player leads or is runner-up. */
export function battlegroundPulse(
  state: Pick<GameState, 'campaignType' | 'electoralSystem' | 'districtResults' | 'playerCandidate'>,
  thresholdPoints = 3,
): BattlegroundPulse | null {
  if (state.campaignType === 'presidential' || !isDistrictMode(state.electoralSystem?.mode)) return null;
  const player = state.playerCandidate;
  const districts = state.districtResults?.districts;
  if (!player || !districts?.length) return null;
  const playerKey = String(player.id);
  let ahead = 0;
  let behind = 0;
  for (const district of districts) {
    const entries = Object.entries(district.votes ?? {})
      .filter(([, count]) => Number.isFinite(count) && count > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (entries.length < 2) continue;
    const totalVotes = entries.reduce((sum, [, count]) => sum + count, 0);
    if (totalVotes <= 0) continue;
    const [firstId, firstVotes] = entries[0];
    const [secondId, secondVotes] = entries[1];
    const margin = ((firstVotes - secondVotes) / totalVotes) * 100;
    if (margin > thresholdPoints) continue;
    if (firstId === playerKey) ahead += 1;
    else if (secondId === playerKey) behind += 1;
  }
  const total = ahead + behind;
  return total > 0 ? { total, ahead, behind, thresholdPoints } : null;
}

export interface LeadershipSecurity {
  level: 'secure' | 'watch' | 'danger';
  label: string;
  /** Ratio of current polling to leadership baseline, clamped to 0..1 for bar display. */
  ratio: number;
}

/** Mirrors `checkForLeadershipChanges` drop & cooldown thresholds without exposing raw probabilities. */
export function leadershipSecurity(
  state: Pick<GameState, 'campaignType' | 'currentPoll' | 'initialPollResults' | 'pollResults'>,
  candidate: Candidate | null | undefined,
): LeadershipSecurity | null {
  if (!candidate || state.campaignType === 'presidential' || state.currentPoll < 2) return null;
  const baseline = candidate.leadershipBaseline ?? state.initialPollResults?.[candidate.party];
  if (baseline === undefined || !Number.isFinite(baseline) || baseline < 1) return null;
  const current = state.pollResults.find(row => row.candidate.id === candidate.id)?.percentage
    ?? candidate.poll_percentage;
  if (current === undefined || !Number.isFinite(current)) return null;
  const ratio = Math.max(0, Math.min(1, current / baseline));
  if ((candidate.leaderCooldown ?? 0) > 5) {
    return { level: 'secure', label: 'Protected', ratio };
  }
  const dropRatio = Math.max(0, (baseline - current) / baseline);
  if (dropRatio >= 0.45) return { level: 'danger', label: 'At risk', ratio };
  if (dropRatio >= 0.25) return { level: 'watch', label: 'Under scrutiny', ratio };
  return { level: 'secure', label: 'Secure', ratio };
}

export interface PartnerCohesion {
  party: string;
  level: 'secure' | 'watch' | 'danger';
  label: string;
  /** Normalized 0..1 tension fill for a compact bar. */
  fill: number;
}

export function coalitionCohesion(
  state: Pick<GameState, 'incumbentGovernment' | 'candidates' | 'coalitionTension'>,
): PartnerCohesion[] {
  const juniors = getGovernmentParties(state).slice(1);
  if (!juniors.length) return [];
  return juniors.map(party => {
    const tension = Math.max(0, Math.min(COALITION_TENSION_LIMIT, state.coalitionTension?.[party] ?? 0));
    const level: PartnerCohesion['level'] = tension >= 14 ? 'danger' : tension >= 7 ? 'watch' : 'secure';
    const label = level === 'danger' ? 'Brink' : level === 'watch' ? 'Strained' : 'Steady';
    return { party, level, label, fill: tension / COALITION_TENSION_LIMIT };
  });
}

/**
 * Top elevated issue axes for a voter bloc.
 * Only call/render for blocs the player has actually analysed (targetingWeeksActive >= 4).
 */
export function blocSalienceTags(bloc: Pick<VoterBloc, 'salience'> | undefined, limit = 2): string[] {
  const salience = bloc?.salience;
  if (!salience) return [];
  return VALUES
    .map(axis => ({ axis, weight: salience[axis] ?? 1 }))
    .filter(item => Number.isFinite(item.weight) && item.weight > 1.05)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map(item => SHORT_ISSUE_LABELS[item.axis]);
}

export function partyRecentSeries(
  state: Pick<GameState, 'pollingHistory' | 'currentPoll' | 'pollResults'>,
  partyName: string,
  maxPoints = 8,
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (const snapshot of state.pollingHistory ?? []) {
    const value = snapshot.percentages?.[partyName];
    if (typeof value === 'number' && Number.isFinite(value)) {
      points.push([snapshot.week, value]);
    }
  }
  const latest = state.pollResults.find(row => row.candidate.party === partyName)?.percentage;
  if (typeof latest === 'number' && Number.isFinite(latest) && state.currentPoll > 0) {
    if (points.at(-1)?.[0] !== state.currentPoll) {
      points.push([state.currentPoll, latest]);
    }
  }
  return points.slice(-maxPoints);
}

export function approvalRecentSeries(
  state: Pick<GameState, 'pollingHistory' | 'currentPoll' | 'governmentApproval'>,
  maxPoints = 12,
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (const snapshot of state.pollingHistory ?? []) {
    if (typeof snapshot.approval === 'number' && Number.isFinite(snapshot.approval)) {
      points.push([snapshot.week, snapshot.approval]);
    }
  }
  if (
    typeof state.governmentApproval === 'number'
    && Number.isFinite(state.governmentApproval)
    && state.currentPoll > 0
    && points.at(-1)?.[0] !== state.currentPoll
  ) {
    points.push([state.currentPoll, state.governmentApproval]);
  }
  return points.slice(-maxPoints);
}

export function partyLifecycleTag(
  state: Pick<GameState, 'candidates' | 'politicalEvents' | 'completedCampaignWeeks' | 'currentPoll'>,
  partyName: string,
): string | null {
  const candidate = state.candidates.find(entry => entry.party === partyName);
  if ((candidate?.nascent_penalty ?? 0) > 0) return 'New party';
  const currentCampaignWeek = campaignWeekAt(state.completedCampaignWeeks, Math.max(1, state.currentPoll));
  const recent = [...(state.politicalEvents ?? [])]
    .reverse()
    .find(event =>
      currentCampaignWeek - event.week <= 6
      && (event.after?.includes(partyName) ?? false)
      && (event.kind === 'split' || event.kind === 'breakaway' || event.kind === 'merger' || event.kind === 'foundation'),
    );
  if (!recent) return null;
  if (recent.kind === 'merger') return 'Merged';
  if (recent.kind === 'breakaway') return 'Breakaway';
  if (recent.kind === 'split') return 'Split';
  return 'New party';
}

function strongestEffectAxis(effect: EventChoice['effect'] | undefined): { axis: PoliticalValueKey; sign: number } | null {
  if (!effect) return null;
  let best: { axis: PoliticalValueKey; sign: number; mag: number } | null = null;
  for (const axis of VALUES) {
    const val = effect[axis];
    if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 0) {
      const mag = Math.abs(val);
      if (!best || mag > best.mag) best = { axis, sign: val > 0 ? 1 : -1, mag };
    }
  }
  return best ? { axis: best.axis, sign: best.sign } : null;
}

/** Builds a factual, compact post-decision receipt from the exact state transition produced by `HANDLE_EVENT`. */
export function buildDecisionFeedback(
  previous: GameState,
  next: GameState,
  choiceText: string,
  choice?: EventChoice,
): DecisionFeedback {
  const signals: DecisionFeedbackSignal[] = [];
  const prevPlayer = previous.playerCandidate;
  const nextPlayer = next.playerCandidate;

  if (prevPlayer && nextPlayer) {
    const standingDelta = (nextPlayer.base_utility_modifier ?? 0) - (prevPlayer.base_utility_modifier ?? 0);
    if (standingDelta >= 80) signals.push({ label: 'Standing ▲', tone: 'positive' });
    else if (standingDelta <= -80) signals.push({ label: 'Standing ▼', tone: 'negative' });

    const trustDelta = (nextPlayer.trust ?? 0) - (prevPlayer.trust ?? 0);
    if (trustDelta <= -50) signals.push({ label: 'Trust ▼ · U-turn', tone: 'negative' });
    else if (trustDelta >= 50) signals.push({ label: 'Trust ▲', tone: 'positive' });

    if (prevPlayer.name !== nextPlayer.name) {
      signals.push({ label: `New leader: ${nextPlayer.name}`, tone: 'neutral' });
    }
  }

  if (typeof previous.governmentApproval === 'number' && typeof next.governmentApproval === 'number') {
    const approvalDelta = next.governmentApproval - previous.governmentApproval;
    if (Math.abs(approvalDelta) >= 0.5) {
      const rounded = Math.round(Math.abs(approvalDelta));
      const sign = approvalDelta > 0 ? '+' : '−';
      signals.push({
        label: `Approval ${sign}${rounded}`,
        tone: approvalDelta > 0 ? 'positive' : 'negative',
      });
    }
  }

  const effectAxis = choice && !choice.internalAction ? strongestEffectAxis(choice.effect) : null;
  if (effectAxis) {
    signals.push({
      label: `Shifting → ${axisDirectionLabel(effectAxis.axis, effectAxis.sign)}`,
      tone: 'neutral',
    });
  } else if (nextPlayer && (nextPlayer.eventDrifts?.length ?? 0) > (prevPlayer?.eventDrifts?.length ?? 0)) {
    const added = nextPlayer.eventDrifts!.at(-1);
    if (added) {
      signals.push({
        label: `Shifting → ${axisDirectionLabel(added.axisKey, added.weeklyShift)}`,
        tone: 'neutral',
      });
    }
  }

  // Check coalition partner tension or walkout
  const prevGov = getGovernmentParties(previous);
  const nextGov = getGovernmentParties(next);
  if (next.governmentCollapse && !previous.governmentCollapse) {
    signals.push({ label: 'Government fell', tone: 'negative' });
  } else if (nextGov.length < prevGov.length) {
    signals.push({ label: 'Partner walked out', tone: 'negative' });
  } else {
    let maxTensionRise = 0;
    let maxTensionDrop = 0;
    for (const partner of nextGov.slice(1)) {
      const delta = (next.coalitionTension?.[partner] ?? 0) - (previous.coalitionTension?.[partner] ?? 0);
      if (delta > maxTensionRise) maxTensionRise = delta;
      if (delta < maxTensionDrop) maxTensionDrop = delta;
    }
    if (maxTensionRise >= 2) signals.push({ label: 'Coalition strain', tone: 'negative' });
    else if (maxTensionDrop <= -2) signals.push({ label: 'Coalition eased', tone: 'positive' });
  }

  // Check opposition pressure on governing parties
  if (prevPlayer && nextPlayer && !prevGov.includes(prevPlayer.party) && prevGov.length > 0) {
    const govHit = prevGov.some(party => {
      const before = previous.candidates.find(c => c.party === party)?.base_utility_modifier ?? 0;
      const after = next.candidates.find(c => c.party === party)?.base_utility_modifier ?? 0;
      return after - before <= -80;
    });
    if (govHit) signals.push({ label: 'Gov under pressure', tone: 'positive' });
  }

  if (next.snapElection && !previous.snapElection) {
    signals.push({ label: 'Snap election called', tone: 'neutral' });
  }

  if (!signals.length) {
    signals.push({ label: 'Recorded', tone: 'neutral' });
  }

  return {
    week: previous.currentPoll,
    kind: 'decision',
    summary: choiceText,
    signals: signals.slice(0, 4),
  };
}

export function buildPolicyFeedback(
  state: Pick<GameState, 'currentPoll'>,
  policy: { title: string; axis: PoliticalValueKey; effect: number },
): DecisionFeedback {
  return {
    week: state.currentPoll,
    kind: 'policy',
    summary: policy.title,
    signals: [
      { label: `Shifting → ${axisDirectionLabel(policy.axis, policy.effect)}`, tone: 'neutral' },
      { label: 'Next week', tone: 'neutral' },
    ],
  };
}
