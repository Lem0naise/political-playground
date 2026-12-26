import { CABINET_POSITIONS, type Candidate, type GameState } from '@/types/game';
import type { LocalNominee } from '@/types/localElections';

export function successorGovernment(government: readonly string[], names: ReadonlyMap<string, string>) {
  return [...new Set(government.map(party => names.get(party) ?? party))];
}

export function successorCabinet(
  cabinet: GameState['incumbentCabinet'], names: ReadonlyMap<string, string>, government: readonly string[],
) {
  if (!cabinet) return;
  const updated: NonNullable<GameState['incumbentCabinet']> = {};
  for (const [office, holders] of Object.entries(cabinet)) {
    const mapped = [...new Set(holders.map(party => names.get(party) ?? party).filter(party =>
      government.includes(party) && (office !== 'Deputy Prime Minister' || party !== government[0])))];
    const capped = mapped.slice(0, CABINET_POSITIONS[office]?.max_slots ?? mapped.length);
    if (capped.length) updated[office] = capped;
  }
  return updated;
}

export function successorLocalAffiliations(
  local: GameState['localElections'], before: Candidate[], after: Candidate[], names: ReadonlyMap<string, string>,
): GameState['localElections'] {
  if (!local) return;
  const sources = new Map(before.map(party => [party.id, party.party]));
  const byName = new Map(after.map(party => [party.party, party]));
  function affiliate(nominee: LocalNominee): LocalNominee {
    const successor = nominee.partyId !== undefined && sources.get(nominee.partyId) === nominee.party
      ? byName.get(names.get(nominee.party) ?? '') : undefined;
    return successor ? { ...nominee, id: `party:${successor.id}`, partyId: successor.id,
      party: successor.party, colour: /^#[0-9a-f]{6}$/i.test(successor.colour) ? successor.colour : nominee.colour } : nominee;
  }
  const mayors = Object.fromEntries(Object.entries(local.mayors).map(([city, mayor]) => [city, affiliate(mayor)]));
  const race = local.race;
  if (!race) return { ...local, mayors };
  // A joint party keeps one slate. Prefer the player's registered nominee, even when another
  // slate appears first. The original nomination continues through a split or party rename.
  const ordered = [...race.nominees].sort((a, b) => Number(b.id === race.playerNomineeId) - Number(a.id === race.playerNomineeId));
  const nominees = new Map<string, LocalNominee>();
  const opening: Record<string, number> = {};
  const replacements = new Map<string, string>();
  for (const before of ordered) {
    const after = affiliate(before);
    replacements.set(before.id, after.id);
    if (!nominees.has(after.id)) nominees.set(after.id, after);
    // When several slates merge into one successor, keep all of their opening
    // support instead of dropping everything after the first slate.
    opening[after.id] = (opening[after.id] ?? 0) + (race.opening[before.id] ?? 0);
  }
  const playerNomineeId = race.playerNomineeId ? replacements.get(race.playerNomineeId) : undefined;
  const endorsed = race.entry?.type === 'endorse' ? replacements.get(race.entry.nomineeId) : undefined;
  const entry = race.entry?.type === 'nominate' ? race.entry
    : endorsed && endorsed !== playerNomineeId ? { type: 'endorse' as const, nomineeId: endorsed } : undefined;
  const total = Object.values(opening).reduce((sum, value) => sum + value, 0);
  const normalized = nominees.size < race.nominees.length && total > 0
    ? Object.fromEntries(Object.entries(opening).map(([id, value]) => [id, value / total * 100])) : opening;
  return { ...local, mayors, race: { ...race, nominees: [...nominees.values()], opening: normalized, playerNomineeId, entry } };
}
