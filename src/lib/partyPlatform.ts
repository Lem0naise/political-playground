import { VALUES, type Candidate, type Country, type VoterBloc } from '@/types/game';

const ENTRANT_DISTANCE_MIN = 72;
const ENTRANT_DISTANCE_MAX = 88;
const MAX_ENTRANT_DISTANCE = 119;
const MAX_AXIS_SHIFT = 67;
const MIN_COMPROMISE_SHIFT = 8;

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

export function buildEntrantPlatform(
  country: Country,
  host: VoterBloc,
  candidates: readonly Pick<Candidate, 'vals'>[],
  random = Math.random
): number[] {
  const weights = normalizedSalienceWeights(host.salience);
  const hostValues = VALUES.map(axis => Math.max(-100, Math.min(100, host.center[axis] ?? 0)));
  const axes = VALUES.map((key, index) => ({
    index,
    importance: weights[index] * Math.abs(hostValues[index] - country.vals[key]) ** 2,
  }));
  const signature = axes.sort((a, b) => b.importance - a.importance).slice(0, 2).map(axis => axis.index);

  let nearest = country.vals;
  let nearestLoss = Infinity;
  for (const bloc of country.blocs ?? []) {
    if (bloc.id === host.id) continue;
    const loss = VALUES.reduce((sum, key, index) => sum + weights[index] * (bloc.center[key] - hostValues[index]) ** 2, 0);
    if (loss > 0 && loss < nearestLoss) {
      nearest = bloc.center;
      nearestLoss = loss;
    }
  }

  const offsets = VALUES.map((key, index) => {
    if (signature.includes(index)) return 0;
    const centre = hostValues[index];
    const compromise = (nearest[key] - centre) * 0.45 + (random() * 2 - 1) * 14;
    const preferredDirection = compromise < 0 ? -1 : 1;
    const direction = 100 - preferredDirection * centre >= MAX_AXIS_SHIFT ? preferredDirection : -preferredDirection;
    return direction * Math.max(MIN_COMPROMISE_SHIFT, Math.abs(compromise));
  });

  // A bloc whose nearest party is far away can still be receptive to an
  // imperfect platform. Keep the entrant competitive without giving it a
  // large automatic advantage across the whole bloc.
  const closestPartyDistance = Math.sqrt(candidates.reduce((closest, { vals }) => {
    const loss = hostValues.reduce((sum, centre, index) => sum + weights[index] * (vals[index] - centre) ** 2, 0);
    return Math.min(closest, loss);
  }, Infinity));
  const baseline = ENTRANT_DISTANCE_MIN + random() * (ENTRANT_DISTANCE_MAX - ENTRANT_DISTANCE_MIN);
  const competitiveDistance = Number.isFinite(closestPartyDistance) ? closestPartyDistance - 4 : baseline;
  const target = Math.min(MAX_ENTRANT_DISTANCE, Math.max(baseline, competitiveDistance));
  const shift = (offset: number, scale: number) => Math.min(Math.abs(offset) * scale, MAX_AXIS_SHIFT);
  let low = 0;
  let high = MAX_AXIS_SHIFT / MIN_COMPROMISE_SHIFT;
  for (let i = 0; i < 12; i++) {
    const scale = (low + high) / 2;
    const distanceSquared = offsets.reduce((sum, offset, index) => sum + weights[index] * shift(offset, scale) ** 2, 0);
    if (distanceSquared < target ** 2) low = scale;
    else high = scale;
  }

  return hostValues.map((centre, index) =>
    Math.round(centre + Math.sign(offsets[index]) * shift(offsets[index], high))
  );
}
