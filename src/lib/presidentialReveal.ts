import type { CountryDistricts } from '@/types/districts';
import type { GameState, PresidentialElectionState, PresidentialRegionBreakdown, PresidentialRoundResult, PresidentialStateBreakdown } from '@/types/game';
import { presidentialMapUnitKey } from '@/lib/presidentialElection';

export interface PresidentialRevealStep {
  region: string;
  /** Milliseconds after the reveal starts, including the opening suspense beat. */
  atMs: number;
}

export interface PresidentialRevealPlan {
  steps: PresidentialRevealStep[];
  totalMs: number;
  regionOrder: string[];
  lastRegion: string | null;
  /** Weighted national closeness (0 = landslide, 1 = dead heat) used to pace the reveal. */
  closeness?: number;
}

export const PRESIDENTIAL_REVEAL_BASE_MS = 10500;
export const PRESIDENTIAL_REVEAL_MIN_MS = 10000;
export const PRESIDENTIAL_REVEAL_UNIT_EXTRA_MS = 35;
export const PRESIDENTIAL_REVEAL_MAX_UNIT_EXTRA_MS = 2800;
export const PRESIDENTIAL_REVEAL_CLOSE_EXTRA_MS = 4000;
export const PRESIDENTIAL_REVEAL_SETTLE_MS = 650;

const OPENING_BEAT_MS = 800;

function regionTimes(count: number, totalMs: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [totalMs];
  const spread = Math.max(1, totalMs - OPENING_BEAT_MS);
  return Array.from({ length: count }, (_, index) => {
    const u = (index + 1) / count;
    return OPENING_BEAT_MS + spread * Math.pow(u, 1.12);
  });
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function nationalCloseness(
  config: CountryDistricts,
  breakdown: PresidentialRegionBreakdown | PresidentialStateBreakdown,
  entities: Array<{ region: string; lead: number }>,
): number {
  const weights = new Map<string, number>();
  for (const district of config.districts) {
    const key = presidentialMapUnitKey(district, breakdown, config);
    if (!key || breakdown.leaders[key] === undefined) continue;
    const weight = Number.isFinite(district.weight) && district.weight > 0 ? district.weight : 1;
    weights.set(key, (weights.get(key) ?? 0) + weight);
  }
  const totals = new Map<string, number>();
  let totalWeight = 0;
  for (const { region } of entities) {
    const weight = weights.get(region) ?? 1;
    totalWeight += weight;
    for (const [candidateId, share] of Object.entries(breakdown.shares[region] ?? {})) {
      if (!Number.isFinite(share)) continue;
      totals.set(candidateId, (totals.get(candidateId) ?? 0) + weight * share);
    }
  }
  const aggregate = [...totals.values()]
    .map(value => value / Math.max(1, totalWeight))
    .sort((a, b) => b - a);
  const nationalMargin = aggregate.length >= 2 ? aggregate[0] - aggregate[1] : aggregate[0] ?? 0;
  const competitiveUnits = entities.length
    ? entities.filter(entity => entity.lead <= 5).length / entities.length
    : 0;
  return Math.max(clamp01((10 - nationalMargin) / 10), clamp01(competitiveUnits * 1.5));
}

function roundSummary(round: PresidentialRoundResult | undefined): string {
  if (!round) return '';
  return round.results.map(row => `${row.candidateId}:${Math.round(row.votes)}`).join(',');
}

function stateSummary(round: PresidentialRoundResult | undefined): string {
  if (!round?.states) return '';
  return Object.entries(round.states.leaders)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([state, candidateId]) => `${state}:${candidateId}`)
    .join(',');
}

/** Browser-session fingerprint: a settled presidential result does not replay on remount. */
export function presidentialRevealKey(
  state: Pick<GameState, 'country' | 'campaignTerm' | 'completedCampaignWeeks' | 'currentPoll'>,
  presidential: PresidentialElectionState,
): string {
  const parts = [
    'presidential',
    state.country,
    state.campaignTerm ?? 1,
    state.completedCampaignWeeks ?? 0,
    state.currentPoll,
    presidential.runoff ? 'runoff' : 'first',
    presidential.winnerId,
    roundSummary(presidential.firstRound),
    roundSummary(presidential.secondRound),
    roundSummary(presidential.thirdRound),
  ];
  if (presidential.firstRound.states || presidential.secondRound?.states || presidential.thirdRound?.states) {
    parts.push(
      presidential.system ?? 'electoral-college',
      stateSummary(presidential.firstRound),
      stateSummary(presidential.secondRound),
      stateSummary(presidential.thirdRound),
      roundStateTotals(presidential.firstRound.states),
      roundStateTotals(presidential.secondRound?.states),
      roundStateTotals(presidential.thirdRound?.states),
    );
  }
  return parts.join('|');
}

function roundStateTotals(states: PresidentialStateBreakdown | undefined): string {
  if (!states) return '';
  return Object.entries(states.totals)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([candidateId, total]) => `${candidateId}:${total}`)
    .join(',');
}

/**
 * Build the Declaration Night reveal order for one presidential round.
 *
 * Regions or states are declared from widest vote lead over the runner-up to
 * closest, so the most competitive unit lands last. Each reveal lasts at least
 * 10 seconds; a close national race (or many competitive units) stretches the
 * pace further for suspense. The map geometry supplies all paths belonging to
 * each unit; no extra per-constituency data is invented.
 */
export function buildPresidentialRevealPlan(
  config: CountryDistricts | undefined,
  breakdown: PresidentialRegionBreakdown | PresidentialStateBreakdown | undefined,
): PresidentialRevealPlan | null {
  if (!config || !breakdown) return null;
  const pathCounts = new Map<string, number>();
  for (const district of config.districts) {
    const key = presidentialMapUnitKey(district, breakdown, config);
    if (!key || breakdown.leaders[key] === undefined) continue;
    pathCounts.set(key, (pathCounts.get(key) ?? 0) + 1);
  }
  if (!pathCounts.size) return null;

  const entities = [...pathCounts.entries()].map(([region, paths]) => {
    const shares = Object.values(breakdown.shares[region] ?? {})
      .filter(value => Number.isFinite(value))
      .sort((a, b) => b - a);
    const lead = shares.length >= 2 ? shares[0] - shares[1] : shares[0] ?? 0;
    return { region, lead, paths };
  });
  entities.sort((a, b) =>
    b.lead - a.lead
    || b.paths - a.paths
    || a.region.localeCompare(b.region));

  const closeness = nationalCloseness(config, breakdown, entities);
  const unitExtra = Math.min(PRESIDENTIAL_REVEAL_MAX_UNIT_EXTRA_MS, entities.length * PRESIDENTIAL_REVEAL_UNIT_EXTRA_MS);
  const totalMs = Math.max(
    PRESIDENTIAL_REVEAL_MIN_MS + 500,
    PRESIDENTIAL_REVEAL_BASE_MS + unitExtra + closeness * PRESIDENTIAL_REVEAL_CLOSE_EXTRA_MS,
  );
  const times = regionTimes(entities.length, totalMs);
  const steps: PresidentialRevealStep[] = entities.map((entity, index) => ({
    region: entity.region,
    atMs: times[index],
  }));
  const regionOrder = steps.map(step => step.region);
  return {
    steps,
    totalMs: times[times.length - 1] ?? 0,
    regionOrder,
    lastRegion: regionOrder[regionOrder.length - 1] ?? null,
    closeness,
  };
}
