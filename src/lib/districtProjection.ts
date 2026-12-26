import type { DistrictDefinition } from '@/types/districts';

export interface DistrictBlocCalibrationOptions {
  /** Maximum number of IPF iterations. */
  maxIterations?: number;
  /** Stop when every weighted bloc share is within this tolerance of target. */
  tolerance?: number;
}

export interface DistrictBlocCalibrationResult {
  /** Effective local bloc shares (aligned with `blocIds`) keyed by district ID. */
  sharesByDistrictId: Map<string, number[]>;
  /** Electorate-weighted average of the calibrated local shares. */
  weightedMix: number[];
  iterations: number;
  converged: boolean;
}

/**
 * Reconcile a district map's local bloc profiles with the live national (or
 * allowed-group) bloc composition using iterative proportional fitting (raking).
 *
 * The raw map profiles supply the relative geographic pattern (which districts
 * lean urban/rural/etc); IPF then adjusts bloc column margins so that the
 * electorate-weighted average across districts equals `targetShares`, while
 * every district row continues to sum to 1. This preserves relative local
 * differences without letting a stale or miscalibrated map composition bias
 * aggregate district votes away from the national poll.
 */
export function calibrateDistrictBlocShares(
  districts: readonly Pick<DistrictDefinition, 'id' | 'weight' | 'blocs'>[],
  blocIds: readonly string[],
  targetShares: readonly number[],
  options: DistrictBlocCalibrationOptions = {},
): DistrictBlocCalibrationResult {
  const maxIterations = Math.max(1, Math.floor(options.maxIterations ?? 100));
  const tolerance = Math.max(1e-12, options.tolerance ?? 1e-10);
  const blocCount = blocIds.length;
  const districtCount = districts.length;
  const sharesByDistrictId = new Map<string, number[]>();
  if (!blocCount || !districtCount) {
    return { sharesByDistrictId, weightedMix: [], iterations: 0, converged: true };
  }

  // Normalise targets to a valid distribution. Missing/negative targets become 0.
  const target = blocIds.map((_, index) => {
    const value = targetShares[index];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  });
  let targetSum = target.reduce((sum, value) => sum + value, 0);
  if (targetSum <= 0) {
    target.fill(1 / blocCount);
    targetSum = 1;
  } else if (Math.abs(targetSum - 1) > 1e-12) {
    for (let b = 0; b < blocCount; b++) target[b] /= targetSum;
  }

  const weights = districts.map(district => {
    const weight = Number(district.weight);
    return Number.isFinite(weight) && weight > 0 ? weight : 1;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;

  // Initial matrix: raw local bloc shares, each row normalised to sum 1.
  const matrix: number[][] = districts.map(district => {
    const row = blocIds.map(blocId => {
      const value = district.blocs?.[blocId];
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
    });
    const rowSum = row.reduce((sum, value) => sum + value, 0);
    if (rowSum > 0) return row.map(value => value / rowSum);
    return target.slice();
  });

  // If a bloc has a live target but no presence in the raw map, seed it evenly
  // across districts so IPF can still satisfy the margin constraint.
  for (let b = 0; b < blocCount; b++) {
    if (target[b] <= 0) {
      for (let d = 0; d < districtCount; d++) matrix[d][b] = 0;
      continue;
    }
    let columnWeighted = 0;
    for (let d = 0; d < districtCount; d++) columnWeighted += weights[d] * matrix[d][b];
    if (columnWeighted <= 1e-15) {
      for (let d = 0; d < districtCount; d++) matrix[d][b] = 1;
    }
  }
  // Ensure every row has at least one positive entry.
  for (let d = 0; d < districtCount; d++) {
    const rowSum = matrix[d].reduce((sum, value) => sum + value, 0);
    if (rowSum > 0) {
      matrix[d] = matrix[d].map(value => value / rowSum);
    } else {
      matrix[d] = target.slice();
    }
  }

  const columnMargins = (): number[] => {
    const margins = new Array<number>(blocCount).fill(0);
    for (let d = 0; d < districtCount; d++) {
      const weightShare = weights[d] / totalWeight;
      for (let b = 0; b < blocCount; b++) margins[b] += weightShare * matrix[d][b];
    }
    return margins;
  };

  let iterations = 0;
  let converged = false;
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    iterations = iteration + 1;
    // Column scaling to the live target shares.
    const margins = columnMargins();
    for (let b = 0; b < blocCount; b++) {
      if (target[b] <= 0) {
        for (let d = 0; d < districtCount; d++) matrix[d][b] = 0;
        continue;
      }
      if (margins[b] <= 1e-15) {
        for (let d = 0; d < districtCount; d++) matrix[d][b] = 1;
        continue;
      }
      const factor = target[b] / margins[b];
      for (let d = 0; d < districtCount; d++) matrix[d][b] *= factor;
    }
    // Row scaling so each district remains a valid composition summing to 1.
    for (let d = 0; d < districtCount; d++) {
      const rowSum = matrix[d].reduce((sum, value) => sum + value, 0);
      if (rowSum > 1e-15) {
        for (let b = 0; b < blocCount; b++) matrix[d][b] /= rowSum;
      } else {
        matrix[d] = target.slice();
      }
    }
    const after = columnMargins();
    let maxError = 0;
    for (let b = 0; b < blocCount; b++) {
      maxError = Math.max(maxError, Math.abs(after[b] - target[b]));
    }
    if (maxError <= tolerance) {
      converged = true;
      break;
    }
  }

  const weightedMix = columnMargins();
  districts.forEach((district, index) => {
    sharesByDistrictId.set(district.id, matrix[index].slice());
  });
  return { sharesByDistrictId, weightedMix, iterations, converged };
}
