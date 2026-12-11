import { TOO_FAR_DISTANCE, VALUES, type Candidate, type VoterBloc } from '@/types/game';

export const POOR_FIT_DISTANCE = TOO_FAR_DISTANCE * 0.75;
export const MIN_ENTRANT_SHARE = 0.10;
const MIN_DISTANCE_IMPROVEMENT = 20;

export function minimumEntrantReach(electorate: number): number {
  return Math.max(12, Math.ceil(electorate * MIN_ENTRANT_SHARE));
}

/** Use the ballot's salience convention: one per unspecified axis, scaled to seven in total. */
export function normalizedSalienceWeights(salience?: VoterBloc['salience']): number[] {
  const weights = VALUES.map(axis => {
    const value = salience?.[axis];
    return value !== undefined && Number.isFinite(value) ? Math.max(0, value) : 1;
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return weights.fill(1);
  const scale = VALUES.length / total;
  for (let i = 0; i < weights.length; i++) weights[i] *= scale;
  return weights;
}

export function weightedIdeologyLoss(voter: readonly number[], platform: readonly number[], weights: readonly number[]) {
  let loss = 0;
  for (let axis = 0; axis < VALUES.length; axis++) loss += weights[axis] * (voter[axis] - platform[axis]) ** 2;
  return loss;
}

export function findEntrantPlatform(
  members: number[][], electorate: number, candidates: readonly Pick<Candidate, 'vals'>[], salience?: VoterBloc['salience'],
) {
  const weights = normalizedSalienceWeights(salience);
  const underserved = members.map(values => ({ values, distance: Math.sqrt(candidates.reduce((best, candidate) =>
    Math.min(best, weightedIdeologyLoss(values, candidate.vals, weights)), Infinity)) }))
    .filter(voter => voter.distance >= POOR_FIT_DISTANCE);
  const minimumReach = minimumEntrantReach(electorate);
  if (underserved.length < minimumReach) return;

  const mean = (group: typeof underserved) => VALUES.map((_, axis) =>
    group.reduce((total, voter) => total + voter.values[axis], 0) / group.length);
  const centre = mean(underserved);
  const spread = VALUES.map((_, axis) => weights[axis] * underserved.reduce((sum, voter) =>
    sum + (voter.values[axis] - centre[axis]) ** 2, 0));
  const axis = spread.indexOf(Math.max(...spread));
  // Try each side of the main disagreement as well as the whole group.
  const groups = [underserved, underserved.filter(voter => voter.values[axis] < centre[axis]),
    underserved.filter(voter => voter.values[axis] >= centre[axis])];
  const measureReach = (values: number[]) => underserved.filter(voter => {
    const distance = Math.sqrt(weightedIdeologyLoss(voter.values, values, weights));
    return distance < POOR_FIT_DISTANCE && voter.distance - distance >= MIN_DISTANCE_IMPROVEMENT;
  }).length;
  let best: { target: number[]; baseline: number[]; definingAxes: number[]; reach: number } | undefined;
  for (const group of groups) {
    if (group.length < minimumReach) continue;
    const target = mean(group);
    const nearest = candidates.reduce<Pick<Candidate, 'vals'> | undefined>((best, candidate) =>
      !best || weightedIdeologyLoss(target, candidate.vals, weights) < weightedIdeologyLoss(target, best.vals, weights)
        ? candidate : best, undefined);
    const baseline = nearest?.vals ?? target;
    const definingAxes = VALUES.map((_, index) => ({ index, gap: weights[index] * (target[index] - baseline[index]) ** 2 }))
      .sort((a, b) => b.gap - a.gap).slice(0, 2).map(issue => issue.index);
    const reach = measureReach(target);
    if (reach >= minimumReach && (!best || reach > best.reach)) best = { target, baseline, definingAxes, reach };
  }
  if (!best) return;

  const { target, baseline, definingAxes } = best;
  const values = target.map((value, index) => {
    const defining = definingAxes.includes(index);
    const progress = defining ? 0.75 + Math.random() * 0.15 : 0.20 + Math.random() * 0.35;
    const variation = defining ? 0 : (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 16);
    const position = baseline[index] + (value - baseline[index]) * progress + variation;
    return Math.max(-100, Math.min(100, Math.round(position)));
  });
  const reach = measureReach(values);
  if (reach >= minimumReach) {
    const issues = definingAxes.map(axis => axis * 2 + Number(target[axis] > baseline[axis]));
    return { values, reach, issues };
  }
}
