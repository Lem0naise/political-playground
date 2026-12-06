import { VALUES, type BlocAnchors, type BlocStatistics, type Country, type VoterBloc } from '@/types/game';

export const BLOC_REVIEW_INTERVAL = 4;
const MAX_MOVEMENT_SHARE = 0.0075;
const AFFINITY_MARGIN = 225;
const INDEPENDENT_MARGIN = 100;
const INDEPENDENT = -1;
const NO_INTENTION = -2;

export function captureBlocAnchors(country: Country): BlocAnchors | undefined {
  if (!country.blocs?.length) return undefined;
  return {
    national: { ...country.vals },
    byBloc: Object.fromEntries(country.blocs.map(bloc => [bloc.id, { ...bloc.center }])),
  };
}

export function observedBlocs(country: Country, stats?: readonly BlocStatistics[]) {
  return (country.blocs ?? []).flatMap(bloc => {
    const centre = stats?.find(row => row.blocId === bloc.id)?.memberValues;
    return centre ? [{ ...bloc, center: centre }] : [];
  });
}

export function summarizeBlocMemberValues(
  data: number[][], blocs: readonly VoterBloc[], membership: readonly number[] | null,
  includesVoter?: (voter: number) => boolean,
) {
  const averages = new Map<string, VoterBloc['center']>();
  if (!blocs.length || !membership?.length
    || !VALUES.every((_, axis) => Array.isArray(data[axis]) && data[axis].length === membership.length)) {
    return averages;
  }

  const totals = blocs.map(() => ({ members: 0, axes: VALUES.map(() => 0) }));
  for (let voter = 0; voter < membership.length; voter++) {
    if (includesVoter && !includesVoter(voter)) continue;
    const index = membership[voter];
    if (!Number.isInteger(index) || index < 0 || index >= blocs.length) continue;
    const total = totals[index];
    total.members++;
    for (let axis = 0; axis < VALUES.length; axis++) total.axes[axis] += data[axis][voter];
  }

  blocs.forEach((bloc, index) => {
    const { members, axes } = totals[index];
    if (!members || !axes.every(Number.isFinite)) return;
    const average = { ...bloc.center };
    VALUES.forEach((key, axis) => { average[key] = axes[axis] / members; });
    averages.set(bloc.id, average);
  });
  return averages;
}

export function reviewBlocMembership(
  data: number[][], blocs: VoterBloc[], anchors: BlocAnchors, membership: number[] | null,
  priorIntentions: number[] | null, review: boolean
) {
  const population = data[0]?.length ?? 0;
  const profiles = blocs.map(bloc => VALUES.map(axis => anchors.byBloc[bloc.id]?.[axis] ?? bloc.center[axis]));
  const independent = VALUES.map(axis => anchors.national[axis]);
  const rebuild = !membership || membership.length !== population
    || membership.some(id => !Number.isInteger(id) || id < INDEPENDENT || id >= blocs.length);

  function score(voter: number, bloc: number) {
    const profile = bloc === INDEPENDENT ? independent : profiles[bloc];
    let distance = 0;
    for (let axis = 0; axis < VALUES.length; axis++) {
      const difference = data[axis][voter] - profile[axis];
      distance += difference * difference;
    }
    return distance / VALUES.length + (bloc === INDEPENDENT ? INDEPENDENT_MARGIN : 0);
  }

  function bestMatch(voter: number) {
    let bloc = INDEPENDENT;
    let distance = score(voter, bloc);
    for (let index = 0; index < profiles.length; index++) {
      const next = score(voter, index);
      if (next < distance) {
        bloc = index;
        distance = next;
      }
    }
    return { bloc, distance };
  }

  let ids = rebuild ? Array.from({ length: population }, (_, voter) => bestMatch(voter).bloc) : membership;
  const previousIntentions = priorIntentions?.length === population ? priorIntentions : null;
  let intentions = previousIntentions;
  if (rebuild) intentions = null;
  if (review && !rebuild) {
    intentions = new Array<number>(population).fill(NO_INTENTION);
    const moves: { voter: number; gain: number }[] = [];
    for (let voter = 0; voter < population; voter++) {
      const best = bestMatch(voter);
      if (best.bloc === ids[voter]) continue;
      const gain = score(voter, ids[voter]) - best.distance;
      if (gain < AFFINITY_MARGIN) continue;
      intentions[voter] = best.bloc;
      if (previousIntentions?.[voter] === best.bloc) moves.push({ voter, gain });
    }
    moves.sort((a, b) => b.gain - a.gain || a.voter - b.voter);
    const budget = Math.floor(population * MAX_MOVEMENT_SHARE);
    // Keep each voter index in place so voting and loyalty histories remain valid.
    if (budget > 0 && moves.length) ids = [...ids];
    for (const { voter } of moves.slice(0, budget)) {
      ids[voter] = intentions[voter];
      intentions[voter] = NO_INTENTION;
    }
  }

  const counts = new Array<number>(blocs.length).fill(0);
  for (const id of ids) {
    if (id >= 0) counts[id]++;
  }
  return {
    membership: ids,
    intentions,
    blocs: blocs.map((bloc, index) => ({ ...bloc, weight: population > 0 ? counts[index] / population : 0 })),
  };
}
