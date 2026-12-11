import { VALUES, type BlocAnchors, type BlocReferences, type BlocStatistics, type Candidate, type Country, type PoliticalValues, type UnaffiliatedVoterStatistics, type VoterBloc, type VoterSample } from '@/types/game';
import { normalizedSalienceWeights, POOR_FIT_DISTANCE, weightedIdeologyLoss } from '@/lib/partyPlatform';

export const BLOC_REVIEW_INTERVAL = 4;
const MAX_MOVEMENT_SHARE = 0.0075;
const AFFINITY_MARGIN = 225;
const INDEPENDENT_MARGIN = 100;
const INDEPENDENT = -1;
const NO_INTENTION = -2;
const FORMER_MEMBER_REVIEWS = 6;
const NATIONAL_FOLLOW = 0.4;
const LOCAL_FOLLOW = 0.5;
const DEFINING_LIMIT = 16;
const OTHER_LIMIT = 40;
const DEFINING_STEP = 0.75;
const OTHER_STEP = 1.5;

export function summarizeUnaffiliatedVoters(
  choices: readonly number[] | null | undefined, membership: readonly number[] | null | undefined,
  candidates: readonly Candidate[], data: number[][],
): UnaffiliatedVoterStatistics | undefined {
  if (!choices?.length || membership?.length !== choices.length) return;
  const player = candidates.find(candidate => candidate.is_player && VALUES.every((_, axis) => Number.isFinite(candidate.vals?.[axis])));
  const canAnalyse = player && VALUES.every((_, axis) => Array.isArray(data[axis]) && data[axis].length === choices.length);
  const weights = normalizedSalienceWeights();
  const supporters = { size: 0, sums: VALUES.map(() => 0) };
  const nearby = { size: 0, sums: VALUES.map(() => 0) };
  const votes = new Map<number, number>();
  let electorate = 0;
  let participants = 0;
  for (let voter = 0; voter < membership.length; voter++) {
    if (membership[voter] !== INDEPENDENT) continue;
    electorate++;
    const choice = choices[voter];
    if (choice >= 0) {
      participants++;
      votes.set(choice, (votes.get(choice) ?? 0) + 1);
    }
    if (canAnalyse) {
      const values = VALUES.map((_, axis) => data[axis][voter]);
      const sample = choice === player.id ? supporters
        : weightedIdeologyLoss(values, player.vals, weights) < POOR_FIT_DISTANCE ** 2 ? nearby : undefined;
      if (sample) {
        sample.size++;
        values.forEach((value, axis) => { sample.sums[axis] += value; });
      }
    }
  }
  if (!electorate) return;
  const finishSample = ({ size, sums }: typeof supporters): VoterSample => {
    if (!size) return { size };
    const values = {} as PoliticalValues;
    VALUES.forEach((axis, i) => { values[axis] = sums[i] / size; });
    return { size, values };
  };
  return {
    electorate,
    weight: electorate / membership.length,
    turnout: participants / electorate,
    percentages: Object.fromEntries(candidates.map(({ id, party }) => [party, 100 * (votes.get(id) ?? 0) / electorate])),
    analysis: canAnalyse ? { supporters: finishSample(supporters), nearby: finishSample(nearby) } : undefined,
  };
}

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

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function sustainedChange(now: number, previous: number): number {
  return now * previous > 0 ? Math.sign(now) * Math.min(Math.abs(now), Math.abs(previous)) : 0;
}

function moveReference(current: number, anchor: number, offset: number, defining = false): number {
  const limit = defining ? DEFINING_LIMIT : OTHER_LIMIT;
  const step = defining ? DEFINING_STEP : OTHER_STEP;
  const target = clamp(anchor + clamp(offset, -limit, limit), -100, 100);
  return current + clamp(target - current, -step, step);
}

export function advanceBlocReferences(
  data: number[][], country: Country, anchors: BlocAnchors, previous: BlocReferences | undefined,
  membership: readonly number[], recentOrigins: readonly number[] | null,
): BlocReferences {
  const blocs = country.blocs ?? [];
  const cohorts = blocs.map(bloc => {
    const anchor = anchors.byBloc[bloc.id] ?? bloc.center;
    const defining = VALUES.map((axis, index) => ({ index, gap: anchor[axis] - anchors.national[axis], salience: bloc.salience?.[axis] ?? 1 }))
      .sort((a, b) => Math.abs(b.gap) * b.salience - Math.abs(a.gap) * a.salience).slice(0, 2);
    return { anchor, defining, size: 0, aligned: 0, sums: VALUES.map(() => 0) };
  });
  for (let voter = 0; voter < membership.length; voter++) {
    const bloc = membership[voter] >= 0 ? membership[voter] : Math.floor((recentOrigins?.[voter] ?? -1) / FORMER_MEMBER_REVIEWS);
    const cohort = cohorts[bloc];
    if (!cohort) continue;
    cohort.size++;
    if (!cohort.defining.every(({ index, gap }) => Math.abs(gap) < 15
      || Math.sign(gap) * (data[index][voter] - anchors.national[VALUES[index]]) >= -4)) continue;
    cohort.aligned++;
    for (let axis = 0; axis < VALUES.length; axis++) cohort.sums[axis] += data[axis][voter];
  }

  const national = { ...anchors.national };
  const shared = { ...anchors.national };
  for (const axis of VALUES) {
    // National trends move the actual electorate together. Residual changes can come from a bloc's own voters.
    const observed = country.vals[axis] - anchors.national[axis];
    shared[axis] = NATIONAL_FOLLOW * sustainedChange(observed, (previous?.observedMood[axis] ?? anchors.national[axis]) - anchors.national[axis]);
    national[axis] = moveReference(previous?.national[axis] ?? anchors.national[axis], anchors.national[axis], shared[axis]);
  }

  const byBloc = Object.fromEntries(blocs.map(bloc => [bloc.id, { ...(previous?.byBloc[bloc.id] ?? anchors.byBloc[bloc.id] ?? bloc.center) }]));
  const localDisplacements: BlocReferences['localDisplacements'] = {};
  blocs.forEach((bloc, index) => {
    const { anchor, defining, size, aligned, sums } = cohorts[index];
    const hasCohort = aligned >= 12 && aligned >= size * 0.6;
    const local: PoliticalValues = { ...anchor };
    for (let i = 0; i < VALUES.length; i++) {
      const axis = VALUES[i];
      const expected = clamp(anchor[axis] + country.vals[axis] - anchors.national[axis], -100, 100);
      local[axis] = hasCohort ? sums[i] / aligned - expected : 0;
      const localOffset = LOCAL_FOLLOW * sustainedChange(local[axis], previous?.localDisplacements[bloc.id]?.[axis] ?? 0);
      byBloc[bloc.id][axis] = moveReference(byBloc[bloc.id][axis], anchor[axis], shared[axis] + localOffset,
        defining.some(issue => issue.index === i));
    }
    localDisplacements[bloc.id] = local;
  });
  return { national, byBloc, observedMood: { ...country.vals }, localDisplacements };
}

export function reviewBlocMembership(
  data: number[][], blocs: VoterBloc[], references: BlocAnchors, membership: number[] | null,
  priorIntentions: number[] | null, review: boolean, priorOrigins: number[] | null = null,
) {
  const population = data[0]?.length ?? 0;
  const profiles = blocs.map(bloc => VALUES.map(axis => references.byBloc[bloc.id]?.[axis] ?? bloc.center[axis]));
  const independent = VALUES.map(axis => references.national[axis]);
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
  let recentOrigins = !rebuild && Array.isArray(priorOrigins) && priorOrigins.length === population ? priorOrigins : null;
  if (rebuild) intentions = null;
  if (review && !rebuild) {
    // Each code stores the former bloc index and the number of reviews it remains eligible for.
    recentOrigins = recentOrigins?.map(code => code >= 0 && code % FORMER_MEMBER_REVIEWS > 0 ? code - 1 : -1) ?? null;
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
      if (intentions[voter] === INDEPENDENT && ids[voter] >= 0) {
        recentOrigins ??= new Array<number>(population).fill(-1);
        recentOrigins[voter] = (ids[voter] + 1) * FORMER_MEMBER_REVIEWS - 1;
      } else if (recentOrigins) recentOrigins[voter] = -1;
      ids[voter] = intentions[voter];
      intentions[voter] = NO_INTENTION;
    }
    if (recentOrigins && !recentOrigins.some(code => code >= 0)) recentOrigins = null;
  }

  const counts = new Array<number>(blocs.length).fill(0);
  for (const id of ids) {
    if (id >= 0) counts[id]++;
  }
  return {
    membership: ids,
    intentions,
    recentOrigins,
    blocs: blocs.map((bloc, index) => ({ ...bloc, weight: population > 0 ? counts[index] / population : 0 })),
  };
}
