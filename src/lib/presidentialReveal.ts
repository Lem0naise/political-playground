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
}

export const PRESIDENTIAL_REVEAL_SETTLE_MS = 380;

const OPENING_BEAT_MS = 350;
const REVEAL_SPREAD_MS = 2700;

function regionTimes(count: number): number[] {
  if (count <= 0) return [];
  const spread = Math.min(REVEAL_SPREAD_MS, Math.max(1200, count * 115));
  return Array.from({ length: count }, (_, index) => {
    const u = (index + 1) / count;
    return OPENING_BEAT_MS + spread * Math.pow(u, 0.9);
  });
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
  ];
  if (presidential.firstRound.states || presidential.secondRound?.states) {
    parts.push(
      presidential.system ?? 'electoral-college',
      stateSummary(presidential.firstRound),
      stateSummary(presidential.secondRound),
      roundStateTotals(presidential.firstRound.states),
      roundStateTotals(presidential.secondRound?.states),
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
 * closest, so the most competitive unit lands last. The map geometry supplies
 * all paths belonging to each unit; no extra per-constituency data is invented.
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

  const times = regionTimes(entities.length);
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
  };
}
