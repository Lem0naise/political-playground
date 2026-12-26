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
  'mixed-member-pr': 'Mixed-member proportional',
};

export const ELECTION_MODE_DESCRIPTIONS: Record<ElectionMode, string> = {
  'national-pr': 'The existing national campaign: the party or coalition with more than 50% of the national vote forms a government.',
  'district-fptp': 'The country is split into single-member districts. The highest-polling party in each district wins its seat. A majority of seats forms a government.',
  'district-pr': 'Multi-member areas elect MPs in proportion to the vote there. Seats are shared using highest averages (Sainte-Laguë by default, or D’Hondt where configured). A majority of seats forms a government.',
  'mixed-member-pr': 'Voters elect single-member constituency MPs and a party-list vote decides the chamber’s proportional makeup. Constituency winners are seated only within their party’s proportional entitlement; there are no overhang or balance seats.',
};

export function getCountryDistricts(country: string): CountryDistricts | undefined {
  return data.countries[country];
}

export function availableElectionModes(country: string): ElectionMode[] {
  const config = getCountryDistricts(country);
  if (!config) return ['national-pr'];
  return config.modes?.length ? config.modes : ['national-pr', 'district-fptp', 'district-pr'];
}

/** True when district-PR is one nationwide list spanning all map districts. */
export function isNationalListMode(country: string, mode: ElectionMode | undefined): boolean {
  if (mode !== 'district-pr') return false;
  const config = getCountryDistricts(country);
  if (!config || config.groups.length !== 1) return false;
  const group = config.groups[0];
  return config.districts.length > 1 && group.districtIds.length === config.districts.length;
}

export function electionModeLabel(country: string, mode: ElectionMode): string {
  return getCountryDistricts(country)?.modeInfo?.[mode]?.label ?? ELECTION_MODE_LABELS[mode];
}

export function electionModeDescription(country: string, mode: ElectionMode): string {
  return getCountryDistricts(country)?.modeInfo?.[mode]?.description ?? ELECTION_MODE_DESCRIPTIONS[mode];
}

/** Whether a party with an optional scope contests this district. */
export function districtAllowsParty(district: { nation?: string; region?: string }, party: { scope?: unknown }): boolean {
  if (!Array.isArray(party.scope) || party.scope.length === 0) return true;
  return party.scope.some(place => typeof place === 'string' && (place === district.nation || place === district.region));
}


export function isDistrictMode(mode: ElectionMode | undefined): mode is Exclude<ElectionMode, 'national-pr'> {
  return mode === 'district-fptp' || mode === 'district-pr' || mode === 'mixed-member-pr';
}

export function isMixedMemberMode(mode: ElectionMode | undefined): boolean {
  return mode === 'mixed-member-pr';
}

export function districtSeatCount(country: string, mode: ElectionMode): number {
  const districts = getCountryDistricts(country);
  if (!districts || mode === 'national-pr') return 0;
  if (mode === 'district-fptp') return districts.districts.length;
  if (mode === 'mixed-member-pr') return districts.mixedMember?.totalSeats ?? 0;
  return districts.groups.reduce((total, group) => total + group.seats, 0);
}

export function modeSummary(country: string, mode: ElectionMode): string {
  const config = getCountryDistricts(country);
  const override = config?.modeInfo?.[mode]?.summary;
  if (override) return override;
  if (mode === 'national-pr') return 'Vote share decides the result';
  if (mode === 'district-fptp') {
    return `${config?.districts.length ?? 0} single-member districts · ${config?.districts.length ?? 0} seats`;
  }
  if (mode === 'mixed-member-pr') {
    const seats = config?.mixedMember?.totalSeats ?? 0;
    const listCount = config?.groups.length ?? 0;
    return `${seats} seats · ${config?.districts.length ?? 0} single-member districts + ${listCount} list ${listCount === 1 ? 'region' : 'regions'}`;
  }
  const groupCount = config?.groups.length ?? 0;
  if (isNationalListMode(country, mode)) {
    return `${districtSeatCount(country, mode)} seats · national list across ${config?.districts.length ?? 0} districts`;
  }
  const singleDistrictGroups = groupCount > 0 && config?.groups.every(group => group.districtIds.length === 1);
  const areaWord = singleDistrictGroups ? 'district' : 'region';
  return `${districtSeatCount(country, mode)} seats across ${groupCount} ${groupCount === 1 ? areaWord : `${areaWord}s`}`;
}
