import { ensureUniquePartyNames } from '@/lib/partyMerger';
import { VALUES, type Candidate, type Country, type PartyPreset } from '@/types/game';

export type PartyCatalog = Record<string, PartyPreset[]>;
export type RosterMode = 'country' | 'mix';

export interface SetupParty extends PartyPreset {
  draftId: string;
}

export function collectSetupParties(catalog: PartyCatalog, keys: string[]): SetupParty[] {
  return ensureUniquePartyNames(keys.flatMap(key => (catalog[key] ?? []).map((party, index) => ({
    ...party,
    draftId: JSON.stringify([key, index]),
  }))));
}

export function setupPartyFromCandidate(candidate: Candidate): SetupParty {
  const [prog_cons, nat_glob, env_eco, soc_cap, pac_mil, auth_ana, rel_sec] = candidate.vals;
  return {
    prog_cons, nat_glob, env_eco, soc_cap, pac_mil, auth_ana, rel_sec,
    draftId: `saved-${candidate.id}`,
    party: candidate.party,
    name: candidate.name,
    colour: candidate.colour,
    swing: candidate.swing,
    nascent_penalty: candidate.nascent_penalty,
    ...(candidate.scope?.length ? { scope: [...candidate.scope] } : {}),
    ...(candidate.coalition ? { coalition: true } : {}),
  };
}

export function prepareCountry(country: Country): Country {
  const vals = { ...country.vals };
  for (const axis of VALUES) {
    vals[axis] = Math.max(-100, Math.min(100, vals[axis] + Math.round(10 * (Math.random() - 0.5))));
  }
  return { ...country, vals };
}

export const PLATFORM_PRESETS = [
  { label: 'Social democrat', values: { prog_cons: -55, nat_glob: 35, env_eco: -30, soc_cap: -60, pac_mil: -15, auth_ana: 20, rel_sec: 55 } },
  { label: 'Green progressive', values: { prog_cons: -80, nat_glob: 50, env_eco: -90, soc_cap: -45, pac_mil: -60, auth_ana: 35, rel_sec: 65 } },
  { label: 'Market liberal', values: { prog_cons: -35, nat_glob: 65, env_eco: 20, soc_cap: 65, pac_mil: 0, auth_ana: 45, rel_sec: 40 } },
  { label: 'Social conservative', values: { prog_cons: 70, nat_glob: -45, env_eco: 25, soc_cap: 30, pac_mil: 35, auth_ana: -35, rel_sec: -65 } },
  { label: 'Democratic socialist', values: { prog_cons: -60, nat_glob: 30, env_eco: -50, soc_cap: -85, pac_mil: -40, auth_ana: 25, rel_sec: 50 } },
  { label: 'Christian democrat', values: { prog_cons: 35, nat_glob: 20, env_eco: -15, soc_cap: 10, pac_mil: 10, auth_ana: -10, rel_sec: -60 } },
];
