import rawData from '@/data/districts.json';
import type { CountryDistricts, ElectionMode } from '@/types/districts';

interface DistrictDataFile {
  version: number;
  countries: Record<string, CountryDistricts>;
}

const data = rawData as unknown as DistrictDataFile;

export const ELECTION_MODE_LABELS: Record<ElectionMode, string> = {
  'national-pr': 'National vote share',
  'district-fptp': 'First Past the Post',
  'district-pr': 'District proportional',
};

export const ELECTION_MODE_DESCRIPTIONS: Record<ElectionMode, string> = {
  'national-pr': 'The existing national campaign: the party or coalition with more than 50% of the national vote forms a government.',
  'district-fptp': 'The country is split into single-member districts. The highest-polling party in each district wins its seat. Tactical squeeze pushes support from third-place parties to the top two. A majority of seats forms a government.',
  'district-pr': 'Each region elects several MPs in proportion to the vote there. Seats are shared using highest averages (Sainte-Laguë). A majority of seats forms a government.',
};

export function getCountryDistricts(country: string): CountryDistricts | undefined {
  return data.countries[country];
}

export function availableElectionModes(country: string): ElectionMode[] {
  const config = getCountryDistricts(country);
  if (!config) return ['national-pr'];
  return config.modes?.length ? config.modes : ['national-pr', 'district-fptp', 'district-pr'];
}

/** Whether a party with an optional scope contests this district. */
export function districtAllowsParty(district: { nation?: string; region?: string }, party: { scope?: unknown }): boolean {
  if (!Array.isArray(party.scope) || party.scope.length === 0) return true;
  return party.scope.some(place => typeof place === 'string' && (place === district.nation || place === district.region));
}


export function isDistrictMode(mode: ElectionMode | undefined): mode is Exclude<ElectionMode, 'national-pr'> {
  return mode === 'district-fptp' || mode === 'district-pr';
}

export function districtSeatCount(country: string, mode: ElectionMode): number {
  const districts = getCountryDistricts(country);
  if (!districts || mode === 'national-pr') return 0;
  if (mode === 'district-fptp') return districts.districts.length;
  return districts.groups.reduce((total, group) => total + group.seats, 0);
}

export function modeSummary(country: string, mode: ElectionMode): string {
  if (mode === 'national-pr') return 'Vote share decides the result';
  if (mode === 'district-fptp') {
    const districts = getCountryDistricts(country);
    return `${districts?.districts.length ?? 0} single-member districts · ${districts?.districts.length ?? 0} seats`;
  }
  return `${districtSeatCount(country, mode)} seats across ${getCountryDistricts(country)?.groups.length ?? 0} regions`;
}
