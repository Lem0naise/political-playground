import { getCountryDistricts, getCountryDistrictsForMode } from '@/lib/districts';
import { TRUST_CLAMP } from '@/lib/fundamentals';
import { newsItem } from '@/lib/newsroom';
import { getGovernmentParties } from '@/lib/roleEngine';
import {
  STANDING_CLAMP,
  VALUES,
  type AgendaCampaign,
  type Candidate,
  type ContrastCampaign,
  type DecisionFeedback,
  type GameState,
  type LeaderTrait,
  type NewsItem,
  type PoliticalValueKey,
  type RegionalEffect,
  type RegionalFocusState,
} from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import type { AgendaFocus } from '@/lib/ballotContext';

export const AGENDA_DURATION_WEEKS = 4;
export const AGENDA_COOLDOWN_WEEKS = 6;
export const AGENDA_BASE_STRENGTH = 0.5;

export const CONTRAST_DURATION_WEEKS = 3;
export const CONTRAST_COOLDOWN_WEEKS = 8;

export const REGIONAL_FOCUS_BANDWIDTH_COST = 25;

export interface LeaderTraitProfile {
  id: LeaderTrait;
  label: string;
  /** Compact 4–6 word tooltip summary (no prose essays). */
  summary: string;
  regionalBoost: number;
  contrastBacklash: number;
  recordRate: number;
  eventStanding: number;
  trustResilience: number;
  agendaStrength: number;
  outreachBoost: number;
}

export const LEADER_TRAIT_LIST: readonly LeaderTrait[] = [
  'campaigner',
  'technocrat',
  'populist',
  'statesman',
  'communicator',
];

export const LEADER_TRAITS: Record<LeaderTrait, LeaderTraitProfile> = {
  campaigner: {
    id: 'campaigner',
    label: 'Campaigner',
    summary: 'Stronger ground game, lower attack risk',
    regionalBoost: 1.25,
    contrastBacklash: 0.65,
    recordRate: 1.0,
    eventStanding: 1.0,
    trustResilience: 1.0,
    agendaStrength: 1.0,
    outreachBoost: 1.0,
  },
  technocrat: {
    id: 'technocrat',
    label: 'Technocrat',
    summary: 'Stronger governing record, steadier swings',
    regionalBoost: 1.0,
    contrastBacklash: 1.05,
    recordRate: 1.25,
    eventStanding: 0.9,
    trustResilience: 1.05,
    agendaStrength: 1.0,
    outreachBoost: 1.0,
  },
  populist: {
    id: 'populist',
    label: 'Populist',
    summary: 'Bigger campaign swings, sharper backlash',
    regionalBoost: 1.05,
    contrastBacklash: 0.85,
    recordRate: 0.9,
    eventStanding: 1.2,
    trustResilience: 0.85,
    agendaStrength: 1.05,
    outreachBoost: 1.0,
  },
  statesman: {
    id: 'statesman',
    label: 'Statesman',
    summary: 'Higher trust resilience, softer U-turn hit',
    regionalBoost: 0.95,
    contrastBacklash: 1.2,
    recordRate: 1.05,
    eventStanding: 0.95,
    trustResilience: 1.3,
    agendaStrength: 0.9,
    outreachBoost: 1.0,
  },
  communicator: {
    id: 'communicator',
    label: 'Communicator',
    summary: 'Stronger agenda push and bloc outreach',
    regionalBoost: 1.0,
    contrastBacklash: 1.0,
    recordRate: 1.0,
    eventStanding: 1.05,
    trustResilience: 1.0,
    agendaStrength: 1.25,
    outreachBoost: 1.25,
  },
};

export const STRATEGY_AXIS_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'Social',
  nat_glob: 'Borders',
  env_eco: 'Environment',
  soc_cap: 'Economy',
  pac_mil: 'Defence',
  auth_ana: 'Liberties',
  rel_sec: 'Religion',
};

export function isLeaderTrait(value: unknown): value is LeaderTrait {
  return typeof value === 'string' && (LEADER_TRAIT_LIST as readonly string[]).includes(value);
}

/** Deterministic trait assignment from leader name + party so every leader feels distinct without extra data files. */
export function assignLeaderTrait(name: string, party = ''): LeaderTrait {
  const input = `${name.trim().toLowerCase()}\0${party.trim().toLowerCase()}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return LEADER_TRAIT_LIST[h % LEADER_TRAIT_LIST.length];
}

export function resolveLeaderTrait(candidate: Pick<Candidate, 'name' | 'party' | 'leaderTrait'> | null | undefined): LeaderTraitProfile {
  if (!candidate) return LEADER_TRAITS.campaigner;
  const id = isLeaderTrait(candidate.leaderTrait)
    ? candidate.leaderTrait
    : assignLeaderTrait(candidate.name, candidate.party);
  return LEADER_TRAITS[id];
}

/**
 * Unique sorted regions available for regional ground-game focus in this country.
 * Returns `[]` when the country has fewer than 2 distinct regions (e.g. single-district nations).
 */
export function availableCampaignRegions(country: string, mode?: ElectionMode): string[] {
  const config = (mode ? getCountryDistrictsForMode(country, mode) : undefined) ?? getCountryDistricts(country);
  if (!config?.districts?.length) return [];
  const regions = new Set<string>();
  for (const district of config.districts) {
    const label = district.region?.trim() || district.nation?.trim();
    if (label) regions.add(label);
  }
  if (regions.size < 2) return [];
  return [...regions].sort((a, b) => a.localeCompare(b));
}

/** Compute the active regional focus ground-game boost for one poll. */
export function regionalFocusEffect(
  focus: RegionalFocusState | null | undefined,
  player: Pick<Candidate, 'name' | 'party' | 'leaderTrait'> | null | undefined,
): RegionalEffect | null {
  if (!focus?.region || !player) return null;
  const trait = resolveLeaderTrait(player);
  const weeks = Math.max(0, focus.weeksActive);
  // Ramps up over 4 weeks, then softens slightly after 8 weeks so rotating regions pays off.
  const ramp = Math.min(1, 0.45 + (weeks + 1) * 0.16);
  const fatigue = weeks >= 8 ? Math.max(0.55, 1 - (weeks - 7) * 0.05) : 1;
  const mult = ramp * fatigue * trait.regionalBoost;
  return {
    utility: Math.round(250 * mult),
    turnout: Number(Math.min(0.08, 0.036 * mult).toFixed(4)),
    weeks: 1,
    source: 'campaign',
  };
}

/** Overlay the player's active regional ground-game onto existing regional effects without mutating them. */
export function mergeRegionalFocusIntoEffects(
  base: Record<string, Record<string, RegionalEffect>> | undefined,
  focus: RegionalFocusState | null | undefined,
  player: Pick<Candidate, 'name' | 'party' | 'leaderTrait'> | null | undefined,
): Record<string, Record<string, RegionalEffect>> | undefined {
  const boost = regionalFocusEffect(focus, player);
  if (!boost || !focus || !player) return base;
  const regionMap = base?.[focus.region] ?? {};
  const existing = regionMap[player.party];
  const combined: RegionalEffect = {
    utility: Math.max(-600, Math.min(600, (existing?.utility ?? 0) + boost.utility)),
    turnout: Math.max(-0.12, Math.min(0.12, (existing?.turnout ?? 0) + (boost.turnout ?? 0))),
    weeks: Math.max(existing?.weeks ?? 0, 1),
    source: existing?.source ?? 'campaign',
  };
  return {
    ...(base ?? {}),
    [focus.region]: {
      ...regionMap,
      [player.party]: combined,
    },
  };
}

// ─── Agenda Setter ───────────────────────────────────────────────────────────

export function canLaunchAgenda(state: Pick<GameState, 'phase' | 'currentPoll' | 'agendaCampaign' | 'agendaCooldown' | 'pendingPlayerEvent'>): boolean {
  return state.phase === 'campaign'
    && state.currentPoll > 0
    && !state.pendingPlayerEvent
    && !state.agendaCampaign
    && !(state.agendaCooldown && state.agendaCooldown > 0);
}

export function createAgendaCampaign(axis: PoliticalValueKey): AgendaCampaign {
  return {
    axis,
    weeksRemaining: AGENDA_DURATION_WEEKS,
    totalWeeks: AGENDA_DURATION_WEEKS,
    strength: AGENDA_BASE_STRENGTH,
  };
}

/** Compute the salience multiplier payload for `ballotContexts`. */
export function agendaFocusForPoll(
  campaign: AgendaCampaign | null | undefined,
  player: Pick<Candidate, 'name' | 'party' | 'leaderTrait'> | null | undefined,
): AgendaFocus | null {
  if (!campaign || campaign.weeksRemaining <= 0) return null;
  const trait = resolveLeaderTrait(player);
  const progress = campaign.totalWeeks > 0 ? campaign.weeksRemaining / campaign.totalWeeks : 1;
  const strength = campaign.strength * (0.55 + 0.45 * progress) * trait.agendaStrength;
  return { axis: campaign.axis, strength: Math.min(0.6, Math.max(0.1, strength)) };
}

export function tickAgendaState(
  campaign: AgendaCampaign | null | undefined,
  cooldown: number | undefined,
): { agendaCampaign: AgendaCampaign | null; agendaCooldown: number } {
  if (campaign && campaign.weeksRemaining > 1) {
    return {
      agendaCampaign: { ...campaign, weeksRemaining: campaign.weeksRemaining - 1 },
      agendaCooldown: Math.max(0, (cooldown ?? 0) - 1),
    };
  }
  return {
    agendaCampaign: null,
    agendaCooldown: Math.max(0, (cooldown ?? 0) - 1),
  };
}

export interface AxisAdvantage {
  axis: PoliticalValueKey;
  label: string;
  fit: 'favourable' | 'contested' | 'uphill';
  tag: string;
}

/**
 * Qualitative alignment indicator per axis comparing the player's distance to
 * the national mood against the field average. Zero raw numbers.
 */
export function agendaAxisOptions(
  state: Pick<GameState, 'countryData' | 'candidates' | 'playerCandidate'>,
): AxisAdvantage[] {
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
  const mood = state.countryData?.vals;
  const rivals = state.candidates.filter(c => !c.is_player && !c.withdrawn);
  return VALUES.map((axis, idx) => {
    const label = STRATEGY_AXIS_LABELS[axis];
    if (!player || !mood || !rivals.length) {
      return { axis, label, fit: 'contested' as const, tag: 'Contested' };
    }
    const target = mood[axis] ?? 0;
    const playerDist = Math.abs((player.vals[idx] ?? 0) - target);
    const rivalAvg = rivals.reduce((sum, r) => sum + Math.abs((r.vals[idx] ?? 0) - target), 0) / rivals.length;
    const advantage = rivalAvg - playerDist;
    if (advantage >= 10) return { axis, label, fit: 'favourable' as const, tag: 'Favourable' };
    if (advantage <= -10) return { axis, label, fit: 'uphill' as const, tag: 'Uphill' };
    return { axis, label, fit: 'contested' as const, tag: 'Contested' };
  });
}

// ─── Contrast / Attack Campaign ──────────────────────────────────────────────

export function canLaunchContrast(
  state: Pick<GameState, 'phase' | 'currentPoll' | 'contrastCampaign' | 'contrastCooldown' | 'pendingPlayerEvent' | 'candidates'>,
): boolean {
  const hasRival = state.candidates.some(c => !c.is_player && !c.withdrawn);
  return state.phase === 'campaign'
    && state.currentPoll > 0
    && !state.pendingPlayerEvent
    && !state.contrastCampaign
    && !(state.contrastCooldown && state.contrastCooldown > 0)
    && hasRival;
}

/** Pick the sharpest wedge issue between the player and a rival (where player is closer to mood or far apart). */
export function recommendedContrastAxis(
  player: Candidate,
  rival: Candidate,
  mood: GameState['countryData']['vals'] | undefined,
): PoliticalValueKey {
  let bestAxis: PoliticalValueKey = 'soc_cap';
  let bestScore = -Infinity;
  for (let i = 0; i < VALUES.length; i++) {
    const gap = Math.abs((player.vals[i] ?? 0) - (rival.vals[i] ?? 0));
    const m = mood ? (mood[VALUES[i]] ?? 0) : 0;
    const playerCloser = Math.abs((rival.vals[i] ?? 0) - m) - Math.abs((player.vals[i] ?? 0) - m);
    const score = gap * 0.7 + playerCloser * 0.9;
    if (score > bestScore) {
      bestScore = score;
      bestAxis = VALUES[i];
    }
  }
  return bestAxis;
}

export function createContrastCampaign(target: Pick<Candidate, 'id' | 'party'>, axis: PoliticalValueKey): ContrastCampaign {
  return {
    targetId: target.id,
    targetParty: target.party,
    axis,
    weeksRemaining: CONTRAST_DURATION_WEEKS,
    totalWeeks: CONTRAST_DURATION_WEEKS,
  };
}

export interface ContrastStepResult {
  contrastCampaign: ContrastCampaign | null;
  contrastCooldown: number;
  news: NewsItem[];
}

/**
 * Resolve one weekly beat of an active contrast campaign against a rival party.
 * Deals standing/trust pressure to the target, with realistic backlash risk if
 * attacking a high-trust rival or an ideological twin, plus a chance of rival counter-fire.
 */
export function advanceContrastCampaign(
  state: Pick<GameState, 'contrastCampaign' | 'contrastCooldown' | 'governmentApproval' | 'incumbentGovernment'>,
  candidates: Candidate[],
  week: number,
  rand: () => number = Math.random,
): ContrastStepResult {
  const nextCooldown = Math.max(0, (state.contrastCooldown ?? 0) - 1);
  const campaign = state.contrastCampaign;
  if (!campaign || campaign.weeksRemaining <= 0) {
    return { contrastCampaign: null, contrastCooldown: nextCooldown, news: [] };
  }
  const player = candidates.find(c => c.is_player);
  const target = candidates.find(c => c.id === campaign.targetId)
    ?? candidates.find(c => c.party === campaign.targetParty && !c.is_player);
  if (!player || !target) {
    return { contrastCampaign: null, contrastCooldown: nextCooldown, news: [] };
  }

  const trait = resolveLeaderTrait(player);
  const axisIdx = VALUES.indexOf(campaign.axis);
  const axisGap = axisIdx >= 0 ? Math.abs((player.vals[axisIdx] ?? 0) - (target.vals[axisIdx] ?? 0)) : 25;
  const gov = getGovernmentParties({ incumbentGovernment: state.incumbentGovernment, candidates });
  const targetInGov = gov.includes(target.party);
  const lowGovApproval = targetInGov && (state.governmentApproval ?? 50) < 44;

  // Target weakness: stronger hit if target has weak trust/record, is unpopular in office, or has a clear policy gap
  const vulnerability = ((target.trust ?? 0) < -60 ? 45 : 0)
    + ((target.record ?? 0) < -80 ? 35 : 0)
    + (lowGovApproval ? 40 : 0)
    + Math.min(45, axisGap * 0.45);
  const hit = Math.round(115 + vulnerability);
  target.base_utility_modifier = Math.max(
    -STANDING_CLAMP,
    Math.min(STANDING_CLAMP, (target.base_utility_modifier ?? 0) - hit),
  );
  target.trust = Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, (target.trust ?? 0) - 28));

  const news: NewsItem[] = [];
  const axisLabel = STRATEGY_AXIS_LABELS[campaign.axis].toLowerCase();

  // Backlash risk: attacking a high-trust rival, attacking with low trust, or attacking an ideological twin
  const highRisk = (target.trust ?? 0) >= 80 || (player.trust ?? 0) <= -80 || axisGap < 15;
  if (highRisk) {
    const trustCost = Math.round(28 * trait.contrastBacklash);
    player.trust = Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, (player.trust ?? 0) - trustCost));
    player.base_utility_modifier = Math.max(
      -STANDING_CLAMP,
      Math.min(STANDING_CLAMP, (player.base_utility_modifier ?? 0) - Math.round(45 * trait.contrastBacklash)),
    );
    if (campaign.weeksRemaining === campaign.totalWeeks) {
      news.push(newsItem(`Backlash over ${player.party} attack ads against ${target.party}`, {
        id: `contrast-backlash:${week}:${target.id}`,
        category: 'event',
        priority: 'medium',
        detail: `Critics fault ${player.party}'s ${axisLabel} offensive against ${target.party}.`,
      }));
    }
  } else {
    const baseWear = Math.round(10 * trait.contrastBacklash);
    player.trust = Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, (player.trust ?? 0) - baseWear));
  }

  // Mid-campaign rival counter-punch (25% chance on week 2)
  if (campaign.weeksRemaining === campaign.totalWeeks - 1 && rand() < 0.25) {
    player.base_utility_modifier = Math.max(
      -STANDING_CLAMP,
      Math.min(STANDING_CLAMP, (player.base_utility_modifier ?? 0) - 65),
    );
    news.push(newsItem(`${target.party} hits back at ${player.party} over ${axisLabel} record`, {
      id: `contrast-counter:${week}:${target.id}`,
      category: 'event',
      priority: 'high',
      detail: `${target.name} mounts a counter-campaign after ${player.party}'s sustained attack.`,
    }));
  }

  const nextCampaign = campaign.weeksRemaining > 1
    ? { ...campaign, targetParty: target.party, weeksRemaining: campaign.weeksRemaining - 1 }
    : null;

  return {
    contrastCampaign: nextCampaign,
    contrastCooldown: nextCooldown,
    news,
  };
}

// ─── Crisp Strategy Receipts & Headlines ─────────────────────────────────────

export function buildRegionalFocusFeedback(week: number, region: string | null): DecisionFeedback {
  if (!region) {
    return {
      week,
      kind: 'strategy',
      summary: 'National focus restored',
      signals: [{ label: 'Balanced campaign', tone: 'neutral' }],
    };
  }
  return {
    week,
    kind: 'strategy',
    summary: `Ground game · ${region}`,
    signals: [
      { label: `${region} ▲`, tone: 'positive' },
      { label: 'Builds weekly', tone: 'neutral' },
    ],
  };
}

export function buildAgendaFeedback(week: number, axis: PoliticalValueKey): DecisionFeedback {
  const label = STRATEGY_AXIS_LABELS[axis];
  return {
    week,
    kind: 'strategy',
    summary: `Agenda push · ${label}`,
    signals: [
      { label: `${label} salience ▲`, tone: 'positive' },
      { label: `${AGENDA_DURATION_WEEKS}w`, tone: 'neutral' },
    ],
  };
}

export function buildContrastFeedback(
  week: number,
  targetParty: string,
  axis: PoliticalValueKey,
  highRisk: boolean,
): DecisionFeedback {
  const label = STRATEGY_AXIS_LABELS[axis];
  return {
    week,
    kind: 'strategy',
    summary: `Contrast · ${targetParty} (${label})`,
    signals: [
      { label: `${targetParty} ▼`, tone: 'positive' },
      ...(highRisk ? [{ label: 'Backlash risk', tone: 'negative' as const }] : []),
      { label: `${CONTRAST_DURATION_WEEKS}w`, tone: 'neutral' },
    ],
  };
}
