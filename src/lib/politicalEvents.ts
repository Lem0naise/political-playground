import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { NEW_PARTY_NASCENT_PENALTY, type Candidate, type GameState } from '@/types/game';
import type { PoliticalEvent } from '@/types/legacy';

const SETUP_PHASES = new Set<GameState['phase']>(['setup', 'party-selection', 'partyMerging', 'player-selection']);
const STRUCTURAL_KINDS = new Set<PoliticalEvent['kind']>(['foundation', 'dissolution', 'merger', 'split', 'breakaway']);

const KIND_ORDER: Record<PoliticalEvent['kind'], number> = {
  leadership: 0,
  dissolution: 1,
  foundation: 2,
  split: 3,
  breakaway: 4,
  merger: 5,
  collapse: 6,
  snap: 7,
};

function unique(values: readonly (string | undefined | null)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function eventIdentity(
  kind: PoliticalEvent['kind'],
  week: number,
  term: number,
  before: readonly string[],
  after: readonly string[],
): string {
  return [
    kind, week, term,
    [...before].sort().join('\u0001'),
    [...after].sort().join('\u0001'),
  ].join('\u0002');
}

function snapKey(snap: GameState['snapElection']): string {
  if (!snap) return '';
  return [snap.calledWeek, snap.electionWeek, snap.party, snap.leader, snap.reason ?? ''].join('\u0001');
}

function collapseKey(collapse: GameState['governmentCollapse']): string {
  if (!collapse) return '';
  return `${collapse.week}:${collapse.reason}`;
}

function recentSplitKey(split: GameState['recentPartySplit']): string {
  if (!split) return '';
  return [split.week, split.parent, ...split.parties].join('\u0001');
}

function playerChangeKey(change: NonNullable<GameState['pollingHistory'][number]['playerPartyChange']>): string {
  return [change.kind, ...change.predecessors, '->', ...change.successors].join('\u0001');
}

/**
 * True when the two states are adjacent snapshots of the same campaign.
 *
 * Setup, a country/roster switch, a reset or a backwards jump are not campaign
 * transitions and must never manufacture political events.
 */
function isSameCampaignTransition(previous: GameState, next: GameState): boolean {
  if (previous === next) return false;
  if (!previous.country || previous.country !== next.country) return false;
  if ((previous.partyList ?? '') !== (next.partyList ?? '')) return false;
  if ((previous.campaignType ?? 'parliamentary') !== (next.campaignType ?? 'parliamentary')) return false;
  if (SETUP_PHASES.has(previous.phase) || SETUP_PHASES.has(next.phase)) return false;

  const previousTerm = previous.campaignTerm ?? 1;
  const nextTerm = next.campaignTerm ?? 1;
  if (nextTerm < previousTerm || nextTerm > previousTerm + 1) return false;

  const previousCompleted = previous.completedCampaignWeeks ?? 0;
  const nextCompleted = next.completedCampaignWeeks ?? 0;
  if (nextCompleted < previousCompleted) return false;

  if (nextTerm === previousTerm) {
    const delta = next.currentPoll - previous.currentPoll;
    if (delta < 0 || delta > 1) return false;
    if (nextCompleted !== previousCompleted) return false;
  } else if (next.currentPoll > 1) {
    // A new term starts at poll 0 (CONTINUE_CAMPAIGN) or poll 1 (START_CAMPAIGN).
    return false;
  }

  return true;
}

function isNewPartyCandidate(candidate: Candidate | undefined): boolean {
  return !!candidate
    && candidate.nascent_penalty === NEW_PARTY_NASCENT_PENALTY
    && (candidate.poll_percentage ?? 0) === 0;
}

function averagePlatformDistance(left: Candidate, right: Candidate, target: Candidate): number {
  return target.vals.reduce(
    (sum, value, index) => sum + Math.abs(Math.round(((left.vals[index] ?? 0) + (right.vals[index] ?? 0)) / 2) - value),
    0,
  );
}

function pickPairForMerger(
  removed: readonly string[],
  prevByName: ReadonlyMap<string, Candidate>,
  target: Candidate,
): [string, string] {
  if (removed.length === 2) return [removed[0], removed[1]];
  let best: [string, string] = [removed[0], removed[1]];
  let bestScore = Infinity;
  for (let i = 0; i < removed.length; i++) {
    for (let j = i + 1; j < removed.length; j++) {
      const left = prevByName.get(removed[i]);
      const right = prevByName.get(removed[j]);
      if (!left || !right) continue;
      const score = averagePlatformDistance(left, right, target);
      if (score < bestScore) {
        bestScore = score;
        best = [removed[i], removed[j]];
      }
    }
  }
  return best;
}

function pickAbsorptionPartner(
  changedName: string,
  removed: readonly string[],
  prevByName: ReadonlyMap<string, Candidate>,
  nextByName: ReadonlyMap<string, Candidate>,
): string | undefined {
  const survivorBefore = prevByName.get(changedName);
  const survivorAfter = nextByName.get(changedName);
  if (!survivorBefore || !survivorAfter) return removed[0];
  let best = removed[0];
  let bestScore = Infinity;
  for (const name of removed) {
    const partner = prevByName.get(name);
    if (!partner) continue;
    const score = averagePlatformDistance(survivorBefore, partner, survivorAfter);
    if (score < bestScore) {
      bestScore = score;
      best = name;
    }
  }
  return best;
}

function structuralTitle(
  kind: PoliticalEvent['kind'],
  before: readonly string[],
  after: readonly string[],
  leader?: string,
): string {
  switch (kind) {
    case 'foundation':
      return leader ? `${after[0]} founded under ${leader}` : `${after[0]} founded`;
    case 'dissolution':
      return `${before[0]} dissolved`;
    case 'split':
      return `${before[0]} splits into ${joinNames(after)}`;
    case 'breakaway':
      return `${after[0]} breaks away from ${joinNames(before)}`;
    case 'merger':
      return after.length === 1
        ? `${joinNames(before)} merge as ${after[0]}`
        : `${joinNames(before)} merge into ${joinNames(after)}`;
    default:
      return '';
  }
}

/**
 * Compare two adjacent campaign states and return only the factual political
 * events that happened in that transition.
 *
 * The weekly pipeline records roster events at their exact mutation sites and
 * puts them on `next.politicalEvents`; those records are treated as
 * authoritative and are never duplicated here. This comparison adds changes
 * that happen outside that pipeline (player party changes, leadership changes,
 * snap elections and government collapses) and still detects roster diffs for
 * standalone callers that have no pre-recorded events.
 */
export function politicalEventsBetween(previous: GameState, next: GameState): PoliticalEvent[] {
  if (!isSameCampaignTransition(previous, next)) return [];

  const term = next.campaignTerm ?? 1;
  const week = campaignWeekAt(next.completedCampaignWeeks, next.currentPoll);
  const prevCandidates = previous.candidates ?? [];
  const nextCandidates = next.candidates ?? [];

  const prevById = new Map(prevCandidates.map(candidate => [candidate.id, candidate]));
  const nextById = new Map(nextCandidates.map(candidate => [candidate.id, candidate]));
  const prevByName = new Map(prevCandidates.map(candidate => [candidate.party, candidate]));
  const nextByName = new Map(nextCandidates.map(candidate => [candidate.party, candidate]));

  const existingEvents = next.politicalEvents ?? [];
  const existingSignatures = new Set(existingEvents.map(event =>
    eventIdentity(event.kind, event.week, event.term, event.before ?? [], event.after ?? [])));
  const previousSignatures = new Set((previous.politicalEvents ?? []).map(event =>
    eventIdentity(event.kind, event.week, event.term, event.before ?? [], event.after ?? [])));
  const hasNewRecordedEvents = existingEvents.some(event => {
    const identity = eventIdentity(event.kind, event.week, event.term, event.before ?? [], event.after ?? []);
    return !previousSignatures.has(identity) && event.week === week && event.term === term
      && STRUCTURAL_KINDS.has(event.kind);
  });

  const events: PoliticalEvent[] = [];
  const seen = new Set<string>();
  const addEvent = (
    kind: PoliticalEvent['kind'],
    title: string,
    before?: string[],
    after?: string[],
    eventWeek = week,
    eventTerm = term,
  ) => {
    const cleanBefore = unique(before ?? []);
    const cleanAfter = unique(after ?? []);
    const identity = eventIdentity(kind, eventWeek, eventTerm, cleanBefore, cleanAfter);
    if (existingSignatures.has(identity)) return;
    if (seen.has(identity)) return;
    seen.add(identity);
    events.push({
      week: eventWeek,
      term: eventTerm,
      kind,
      title,
      ...(cleanBefore.length ? { before: cleanBefore } : {}),
      ...(cleanAfter.length ? { after: cleanAfter } : {}),
    });
  };

  // Leadership: the same candidate record (id + party) now has a new leader.
  for (const before of prevCandidates) {
    const after = nextById.get(before.id);
    if (!after || after.party !== before.party || after.name === before.name) continue;
    addEvent('leadership', `${before.party} replaces ${before.name} with ${after.name}`, [before.name], [after.name]);
  }

  const claimedRemoved = new Set<string>();
  const claimedAdded = new Set<string>();
  const structural = new Set<string>();

  const addStructural = (
    kind: PoliticalEvent['kind'],
    before: readonly string[],
    after: readonly string[],
  ) => {
    const beforeNames = unique(before);
    const afterNames = unique(after);
    if (!STRUCTURAL_KINDS.has(kind)) return;
    if (kind === 'foundation' && !afterNames.length) return;
    if (kind === 'dissolution' && !beforeNames.length) return;
    if (kind === 'split' && (!beforeNames.length || !afterNames.length)) return;
    if (kind === 'breakaway' && (!beforeNames.length || !afterNames.length)) return;
    if (kind === 'merger' && (!beforeNames.length || !afterNames.length)) return;

    const signature = [kind, beforeNames.join('\u0001'), afterNames.join('\u0001')].join('\u0002');
    if (structural.has(signature)) return;
    structural.add(signature);

    const leader = kind === 'foundation' ? nextByName.get(afterNames[0])?.name : undefined;
    addEvent(kind, structuralTitle(kind, beforeNames, afterNames, leader), beforeNames, afterNames);
  };

  // Exact player party-change history appended with the poll.
  const snapshotAdvanced = (next.pollingHistory?.length ?? 0) > (previous.pollingHistory?.length ?? 0);
  const lastSnapshot = next.pollingHistory?.at(-1);
  const playerChange = snapshotAdvanced && lastSnapshot?.week === next.currentPoll
    ? lastSnapshot.playerPartyChange
    : undefined;
  const previousPlayerChange = previous.pollingHistory?.at(-1)?.playerPartyChange;
  if (playerChange && (!previousPlayerChange || playerChangeKey(previousPlayerChange) !== playerChangeKey(playerChange))) {
    const before = unique(playerChange.predecessors);
    const successors = unique(playerChange.successors);
    if (playerChange.kind === 'merger') {
      for (const name of before) if (!nextByName.has(name)) claimedRemoved.add(name);
      for (const name of successors) if (!prevByName.has(name)) claimedAdded.add(name);
      addStructural('merger', before, successors);
    } else if (playerChange.kind === 'breakaway') {
      const newParties = successors.filter(name => !before.includes(name));
      const after = newParties.length ? newParties : successors;
      for (const name of after) if (!prevByName.has(name)) claimedAdded.add(name);
      addStructural('breakaway', before, after);
    } else {
      for (const name of before) if (!nextByName.has(name)) claimedRemoved.add(name);
      for (const name of successors) if (!prevByName.has(name)) claimedAdded.add(name);
      addStructural('split', before, successors);
    }
  }

  // Recent split/breakaway record set by the weekly pipeline.
  const nextRecent = next.recentPartySplit;
  const previousRecent = previous.recentPartySplit;
  if (nextRecent && recentSplitKey(nextRecent) !== recentSplitKey(previousRecent)) {
    const parent = nextRecent.parent;
    const parties = unique(nextRecent.parties);
    const parentSurvives = nextByName.has(parent) && !parties.includes(parent);
    if (parentSurvives) {
      const newParties = parties.filter(name => name !== parent);
      for (const name of newParties) if (!prevByName.has(name)) claimedAdded.add(name);
      addStructural('breakaway', [parent], newParties);
    } else {
      if (!nextByName.has(parent)) claimedRemoved.add(parent);
      for (const name of parties) if (!prevByName.has(name)) claimedAdded.add(name);
      addStructural('split', [parent], parties);
    }
  }

  // When the pipeline supplied freshly recorded roster events for this poll,
  // trust those exact mutation-site records and do not re-derive them from the
  // net roster diff (which can merge several changes into one ambiguous diff).
  if (!hasNewRecordedEvents) {
    const remainingRemoved = new Set(
      [...prevByName.keys()].filter(name => !nextByName.has(name) && !claimedRemoved.has(name)),
    );
    const remainingAdded = new Set(
      [...nextByName.keys()].filter(name => !prevByName.has(name) && !claimedAdded.has(name)),
    );

    // Merger absorption: the survivor keeps its name but receives a fresh candidate ID.
    for (const name of prevByName.keys()) {
      if (!nextByName.has(name)) continue;
      if (prevByName.get(name)?.id === nextByName.get(name)?.id) continue;
      if (!remainingRemoved.size) continue;
      const partner = pickAbsorptionPartner(name, [...remainingRemoved], prevByName, nextByName);
      if (!partner) continue;
      remainingRemoved.delete(partner);
      addStructural('merger', [name, partner], [name]);
    }

    // New-party foundations have a distinctive blank nascent candidate. Pull
    // them out first so simultaneous mergers/dissolutions stay distinct.
    if (remainingRemoved.size > 0) {
      for (const name of [...remainingAdded]) {
        if (!isNewPartyCandidate(nextByName.get(name))) continue;
        remainingAdded.delete(name);
        addStructural('foundation', [], [name]);
      }
    }

    while (remainingAdded.size > 0) {
      const addedName = [...remainingAdded][0];
      const addedCandidate = nextByName.get(addedName);
      if (!addedCandidate) {
        remainingAdded.delete(addedName);
        continue;
      }

      if (remainingRemoved.size >= 2) {
        const pair = pickPairForMerger([...remainingRemoved], prevByName, addedCandidate);
        for (const name of pair) remainingRemoved.delete(name);
        remainingAdded.delete(addedName);
        addStructural('merger', pair, [addedName]);
      } else if (remainingRemoved.size === 1 && remainingAdded.size >= 2) {
        const parent = [...remainingRemoved][0];
        remainingRemoved.delete(parent);
        const children = [...remainingAdded];
        for (const name of children) remainingAdded.delete(name);
        addStructural('split', [parent], children);
      } else if (remainingRemoved.size === 1 && remainingAdded.size === 1) {
        const removedName = [...remainingRemoved][0];
        remainingRemoved.delete(removedName);
        remainingAdded.delete(addedName);
        addStructural('dissolution', [removedName], []);
        addStructural('foundation', [], [addedName]);
      } else if (remainingRemoved.size === 0) {
        remainingAdded.delete(addedName);
        addStructural('foundation', [], [addedName]);
      } else {
        // Defensive fallback: pair the first removed name with this entrant
        // instead of emitting a malformed event.
        const removedName = [...remainingRemoved][0];
        remainingRemoved.delete(removedName);
        remainingAdded.delete(addedName);
        addStructural('dissolution', [removedName], []);
        addStructural('foundation', [], [addedName]);
      }
    }

    for (const removedName of remainingRemoved) {
      addStructural('dissolution', [removedName], []);
    }
  }

  // Government collapse and snap-election calls are explicit state records.
  const nextCollapse = next.governmentCollapse;
  if (nextCollapse && collapseKey(nextCollapse) !== collapseKey(previous.governmentCollapse)) {
    const collapseWeek = campaignWeekAt(next.completedCampaignWeeks, nextCollapse.week);
    addEvent(
      'collapse',
      nextCollapse.reason === 'confidence-lost' ? 'Government loses a confidence vote' : 'Government collapses',
      undefined,
      undefined,
      collapseWeek,
    );
  }

  const nextSnap = next.snapElection;
  if (nextSnap && snapKey(nextSnap) !== snapKey(previous.snapElection)) {
    const calledWeek = campaignWeekAt(next.completedCampaignWeeks, nextSnap.calledWeek);
    const electionWeek = campaignWeekAt(next.completedCampaignWeeks, nextSnap.electionWeek);
    const caller = nextSnap.leader && nextSnap.party
      ? ` by ${nextSnap.leader} (${nextSnap.party})`
      : nextSnap.leader ? ` by ${nextSnap.leader}` : nextSnap.party ? ` for ${nextSnap.party}` : '';
    addEvent('snap', `Snap election called${caller} for ${campaignDate(electionWeek)}`, undefined, undefined, calledWeek);
  }

  return events.sort((left, right) =>
    left.week - right.week || KIND_ORDER[left.kind] - KIND_ORDER[right.kind]);
}
