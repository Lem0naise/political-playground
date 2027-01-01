import rawData from '@/data/districts.json';
import type { CountryDistricts, DistrictDefinition, ElectionMode } from '@/types/districts';
import type { CampaignType } from '@/types/game';

interface DistrictDataFile {
  loadCountry?: (country: string) => Promise<void>;
  version: number;
  countries: Record<string, CountryDistricts>;
}

const data = rawData as unknown as DistrictDataFile;

export const ELECTION_MODE_LABELS: Record<ElectionMode, string> = {
  'national-pr': 'National vote share',
  'district-fptp': 'First Past the Post',
  'district-pr': 'District proportional',
  'district-block': 'Block vote',
  'parallel-mixed': 'Parallel mixed-member',
  'mixed-member-pr': 'Mixed-member proportional',
  'semi-linked-mixed': 'Semi-linked mixed-member',
  'compensatory-pr': 'Compensatory list PR',
};

export const ELECTION_MODE_DESCRIPTIONS: Record<ElectionMode, string> = {
  'national-pr': 'The existing national campaign: the party or coalition with more than 50% of the national vote forms a government.',
  'district-fptp': 'The country is split into single-member districts. The highest-polling party in each district wins its seat. A majority of seats forms a government.',
  'district-pr': 'Multi-member areas elect MPs in proportion to the vote there. Seats are shared using highest averages (Sainte-Laguë by default, or D’Hondt where configured), with any configured vote thresholds applied before seats are allocated. A majority of seats forms a government.',
  'district-block': 'Districts elect one or more MPs as a block. The highest-polling party in each district takes every seat there, whether the district is single-member or multi-member. A majority of seats forms a government.',
  'parallel-mixed': 'Voters elect single-member districts by first past the post (and any multi-member SNTV districts by single non-transferable vote) alongside multi-member areas by party-list proportional representation on separate tiers. Seats from the tiers are added together with no compensation; a majority of seats forms a government.',
  'mixed-member-pr': 'Voters elect single-member constituency MPs and a party-list vote decides the chamber’s proportional makeup. By default constituency winners are seated only within their party’s proportional entitlement (no overhang seats); configured systems such as New Zealand’s seat every winner and add overhang seats.',
  'semi-linked-mixed': 'Voters elect single-member constituencies by first past the post and a separate nationwide party-list tier allocates PR seats using a linkage percentage applied to each party’s seat deficit. Constituency winners keep their seats, and the PR allocation is adjusted or topped up to the fixed PR seat total; a majority of seats forms a government.',
  'compensatory-pr': 'Voters elect regional list seats in multi-member regions and national list seats compensate across the whole chamber. Regional seats use a Droop quota and largest remainder; overall party entitlements pool both ballots so the chamber is proportional, with national list seats filling each party’s entitlement minus its regional seats.',
};

/** Winner-take-all seats per district (1 unless the division elects a team/block or SNTV seats). */
export function districtSeatsAtStake(district: { seats?: number; method?: string }): number {
  const seats = district.seats;
  return typeof seats === 'number' && Number.isInteger(seats) && seats > 0 ? seats : 1;
}

/** Intra-district seat rule; single-member FPTP unless configured as SNTV or PR. */
export function districtMethod(district: Pick<DistrictDefinition, 'method'>): 'fptp' | 'sntv' | 'pr' {
  if (district.method === 'sntv') return 'sntv';
  if (district.method === 'pr') return 'pr';
  return 'fptp';
}

export function isSntvDistrict(district: Pick<DistrictDefinition, 'method'>): boolean {
  return district.method === 'sntv';
}

/** True when a district-block district's seats are split by PR instead of winner-take-all. */
export function isPrDistrict(district: Pick<DistrictDefinition, 'method'>): boolean {
  return district.method === 'pr';
}

/** Await before previewing, simulating or restoring a country in the browser. */
export async function loadCountryMap(country: string) {
  await data.loadCountry?.(country);
}

export function getCountryDistricts(country: string): CountryDistricts | undefined {
  return data.countries[country];
}

/**
 * Resolve the map key for a district in a presidential map breakdown. France
 * keys projections by region; the USA keys them by state district ID, with
 * name fallbacks for robustness. Countries may opt into district- or
 * nation-keyed presidential units via `CountryDistricts.presidentialUnit`.
 */
export function presidentialDistrictUnitKey(
  district: Pick<DistrictDefinition, 'id' | 'name' | 'region' | 'nation' | 'presidentialMapRegion'>,
  config: Pick<CountryDistricts, 'presidentialUnit'> | undefined,
): string | undefined {
  if (config?.presidentialUnit === 'district') return district.id;
  if (config?.presidentialUnit === 'nation') return district.nation || undefined;
  if (config?.presidentialUnit === 'region') return district.region || district.presidentialMapRegion || undefined;
  return district.region || district.presidentialMapRegion || district.id || district.name;
}

export function presidentialMapUnitKey(
  district: Pick<DistrictDefinition, 'id' | 'name' | 'region' | 'nation' | 'presidentialMapRegion'>,
  breakdown: { leaders: Record<string, number> },
  config?: Pick<CountryDistricts, 'presidentialUnit'>,
): string | undefined {
  if (config?.presidentialUnit) {
    const key = presidentialDistrictUnitKey(district, config);
    return key && Object.hasOwn(breakdown.leaders, key) ? key : undefined;
  }
  if (district.region && Object.hasOwn(breakdown.leaders, district.region)) return district.region;
  if (Object.hasOwn(breakdown.leaders, district.id)) return district.id;
  if (district.name && Object.hasOwn(breakdown.leaders, district.name)) return district.name;
  return undefined;
}

export function presidentialMapUnitLabel(config: CountryDistricts | undefined, key: string): string {
  if (!config) return key;
  const unit = config.presidentialUnit;
  for (const district of config.districts) {
    if (unit === 'district') {
      if (district.id === key) return district.name || district.id;
      continue;
    }
    if (unit === 'nation') {
      if (district.nation === key) return district.nation;
      continue;
    }
    if (district.region === key) return district.region;
    if (!unit && (district.id === key || district.name === key)) return district.name;
  }
  if (unit === 'district') {
    const match = config.districts.find(district => district.id === key || district.name === key);
    if (match) return match.name;
  }
  return key;
}

export interface PresidentialMapUnit {
  key: string;
  name: string;
  electoralVotes?: number;
}

export function presidentialMapUnits(
  config: CountryDistricts | undefined,
  breakdown: { leaders: Record<string, number>; electoralVotes?: Record<string, number> },
): PresidentialMapUnit[] {
  if (!config) return [];
  const units = new Map<string, PresidentialMapUnit>();
  for (const district of config.districts) {
    const key = presidentialMapUnitKey(district, breakdown, config);
    if (!key || units.has(key)) continue;
    const electoralVotes = breakdown.electoralVotes?.[key];
    units.set(key, {
      key,
      name: presidentialMapUnitLabel(config, key),
      ...(electoralVotes !== undefined ? { electoralVotes } : {}),
    });
  }
  for (const key of Object.keys(breakdown.leaders)) {
    if (units.has(key)) continue;
    const electoralVotes = breakdown.electoralVotes?.[key];
    units.set(key, {
      key,
      name: presidentialMapUnitLabel(config, key),
      ...(electoralVotes !== undefined ? { electoralVotes } : {}),
    });
  }
  return [...units.values()].sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

/** Number of distinct presidential projection/map units defined by a country config. */
export function presidentialUnitCount(
  config: Pick<CountryDistricts, 'districts' | 'presidentialUnit'> | undefined,
): number {
  if (!config?.districts?.length) return 0;
  const keys = new Set<string>();
  for (const district of config.districts) {
    const key = presidentialDistrictUnitKey(district, config);
    if (key) keys.add(key);
  }
  return keys.size;
}

const presidentialConfigCache = new WeakMap<CountryDistricts, CountryDistricts>();

function normalizePlaceName(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Base map layer with each district's `region` set to its presidential unit
 * key. This makes the standard district polling pipeline (voter assignment,
 * local utility/turnout tables, regional reconciliation and breakdowns) treat
 * states/regions as first-class geographic units in presidential elections.
 *
 * For the USA the base layer is the 50-state + DC Electoral College map, but
 * the local polling layer uses the 435 congressional districts plus DC so
 * presidential results have the same district-level fidelity as a House
 * election. Every House district carries its state in `region`, so the
 * projection still rolls up to the 51 state/federal-district units.
 */
export function getPresidentialDistrictConfig(country: string): CountryDistricts | undefined {
  const base = getCountryDistricts(country);
  if (!base?.districts?.length) return undefined;
  const cached = presidentialConfigCache.get(base);
  if (cached) return cached;
  if (country === 'USA') {
    const house = base.modeLayers?.['district-fptp'];
    if (house?.districts?.length) {
      const stateIdByName = new Map(base.districts.map(district => [normalizePlaceName(district.name), district.id]));
      const districtIds = new Set<string>();
      const districts = house.districts.map(district => {
        const stateId = (district.region ? stateIdByName.get(normalizePlaceName(district.region)) : undefined)
          ?? (district.name ? stateIdByName.get(normalizePlaceName(district.name.replace(/\s+at[- ]large$/i, ''))) : undefined)
          ?? (district.id.split('-')[0] ?? district.id);
        districtIds.add(district.id);
        return district.region === stateId ? district : { ...district, region: stateId };
      });
      const dc = base.districts.find(district =>
        !districtIds.has(district.id)
        && normalizePlaceName(district.name) === 'district of columbia');
      if (dc) {
        districts.push({ ...dc, region: dc.id });
        districtIds.add(dc.id);
      }
      const derived: CountryDistricts = {
        ...base,
        presidentialUnit: 'region',
        districts,
        groups: [
          ...house.groups,
          ...(dc ? [{ id: dc.id, name: dc.name, districtIds: [dc.id], seats: 1 }] : []),
        ],
      };
      presidentialConfigCache.set(base, derived);
      return derived;
    }
  }
  const districts = base.districts.map(district => {
    const unit = presidentialDistrictUnitKey(district, base);
    if (!unit || district.region === unit) return district;
    return { ...district, region: unit };
  });
  const derived: CountryDistricts = { ...base, districts };
  presidentialConfigCache.set(base, derived);
  return derived;
}

const modeLayerCache = new WeakMap<CountryDistricts, Partial<Record<ElectionMode, CountryDistricts>>>();

/**
 * Resolve the effective district config for an election mode. Most countries
 * have one geometry; countries with `modeLayers` (the USA House map) swap in
 * that mode's districts/groups while leaving the base 50-state layer intact
 * for other modes and the presidential Electoral College.
 */
export function getCountryDistrictsForMode(country: string, mode?: ElectionMode): CountryDistricts | undefined {
  const base = getCountryDistricts(country);
  if (!base) return undefined;
  if (!mode) return base;
  const layer = base.modeLayers?.[mode];
  if (!layer) return base;
  let cache = modeLayerCache.get(base);
  if (!cache) {
    cache = {};
    modeLayerCache.set(base, cache);
  }
  const cached = cache[mode];
  if (cached) return cached;
  const merged: CountryDistricts = {
    ...base,
    districts: layer.districts,
    groups: layer.groups,
    ...(base.unitWords || layer.unitWords
      ? { unitWords: { ...(base.unitWords ?? {}), ...(layer.unitWords ?? {}) } }
      : {}),
    ...(layer.source ? { source: layer.source } : {}),
  };
  cache[mode] = merged;
  return merged;
}

/** Every district ID across a country's base and mode layers (for save validation). */
export function getAllDistrictIds(country: string): Set<string> | undefined {
  const base = getCountryDistricts(country);
  if (!base) return undefined;
  const ids = new Set<string>();
  for (const district of base.districts) ids.add(district.id);
  for (const layer of Object.values(base.modeLayers ?? {})) {
    for (const district of layer.districts) ids.add(district.id);
  }
  return ids;
}

export function availableElectionModes(country: string): ElectionMode[] {
  const config = getCountryDistricts(country);
  if (!config) return ['national-pr'];
  return config.modes?.length ? config.modes : ['national-pr', 'district-fptp', 'district-pr'];
}

/** True when district-PR includes a nationwide list spanning all map districts. */
export function isNationalListMode(country: string, mode: ElectionMode | undefined): boolean {
  if (mode !== 'district-pr') return false;
  const config = getCountryDistrictsForMode(country, mode);
  if (!config) return false;
  if (config.nationalList) return true;
  if (config.groups.length !== 1) return false;
  const group = config.groups[0];
  return config.districts.length > 1 && group.districtIds.length === config.districts.length;
}

export function electionModeLabel(country: string, mode: ElectionMode): string {
  return getCountryDistricts(country)?.modeInfo?.[mode]?.label ?? ELECTION_MODE_LABELS[mode];
}

export function electionModeDescription(country: string, mode: ElectionMode): string {
  return getCountryDistricts(country)?.modeInfo?.[mode]?.description ?? ELECTION_MODE_DESCRIPTIONS[mode];
}

const districtPlaceCache = new WeakMap<CountryDistricts, Set<string>>();

function normalizeScopeEntries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((entry): entry is string =>
    typeof entry === 'string' && entry.trim().length > 0).map(entry => entry.trim()))];
}

function districtPlaces(config: CountryDistricts): Set<string> {
  let places = districtPlaceCache.get(config);
  if (!places) {
    places = new Set<string>();
    for (const district of config.districts) {
      if (typeof district.nation === 'string' && district.nation) places.add(district.nation);
      if (typeof district.region === 'string' && district.region) places.add(district.region);
    }
    districtPlaceCache.set(config, places);
  }
  return places;
}

/**
 * Keep only scope entries that name a nation/region in the given district
 * config. Returns undefined when no entry applies (party contests everywhere).
 */
export function sanitizeScopeForDistricts(rawScope: unknown, config: CountryDistricts): string[] | undefined {
  const entries = normalizeScopeEntries(rawScope);
  if (!entries.length) return undefined;
  const places = districtPlaces(config);
  const scoped = entries.filter(place => places.has(place));
  return scoped.length ? scoped : undefined;
}

export interface PartyScopeOptions {
  nations: string[];
  regions: string[];
}

/**
 * Distinct nations and regions a party can be scoped to in a country's district
 * map. Omits a single value covering 100% of districts and deduplicates regions
 * that already appear as nations (e.g. Scotland/Wales/Northern Ireland in UK).
 */
export function availablePartyScopes(country: string, mode?: ElectionMode): PartyScopeOptions {
  const config = getCountryDistrictsForMode(country, mode) ?? getCountryDistricts(country);
  if (!config?.districts?.length) return { nations: [], regions: [] };
  const nationSet = new Set<string>();
  const regionSet = new Set<string>();
  for (const district of config.districts) {
    if (typeof district.nation === 'string' && district.nation.trim()) {
      nationSet.add(district.nation.trim());
    }
    if (typeof district.region === 'string' && district.region.trim()) {
      regionSet.add(district.region.trim());
    }
  }
  const nations = nationSet.size >= 2
    ? [...nationSet].sort((a, b) => a.localeCompare(b))
    : [];
  const nationLookup = new Set(nations);
  const regions = regionSet.size >= 2
    ? [...regionSet].filter(region => !nationLookup.has(region)).sort((a, b) => a.localeCompare(b))
    : [];
  return { nations, regions };
}

/**
 * Resolve a party's scope for a country and campaign type. Presidential
 * campaigns are nationwide, and scopes only mean something in the country whose
 * districts define those places, so foreign/presidential scopes are ignored.
 */
export function sanitizePartyScope(
  rawScope: unknown,
  country: string,
  campaignType?: CampaignType,
  mode?: ElectionMode,
): string[] | undefined {
  if (campaignType === 'presidential') return undefined;
  const config = getCountryDistrictsForMode(country, mode) ?? getCountryDistricts(country);
  if (!config) return undefined;
  return sanitizeScopeForDistricts(rawScope, config);
}

/** Whether a candidate has a scope that affects districts in this context. */
export function hasApplicableScope(party: { scope?: unknown }, country: string, campaignType?: CampaignType): boolean {
  return !!sanitizePartyScope(party.scope, country, campaignType);
}

/**
 * Whether a party with an optional scope contests this district. When a full
 * district config is supplied, scopes matching none of its nations/regions are
 * treated as unscoped so foreign party scopes never zero out a ballot.
 */
export function districtAllowsParty(
  district: { nation?: string; region?: string },
  party: { scope?: unknown },
  config?: CountryDistricts,
): boolean {
  const scope = config ? sanitizeScopeForDistricts(party.scope, config) : normalizeScopeEntries(party.scope);
  if (!scope?.length) return true;
  return scope.some(place => place === district.nation || place === district.region);
}

export function isDistrictMode(mode: ElectionMode | undefined): mode is Exclude<ElectionMode, 'national-pr'> {
  return mode === 'district-fptp' || mode === 'district-pr' || mode === 'district-block'
    || mode === 'parallel-mixed' || mode === 'mixed-member-pr' || mode === 'semi-linked-mixed' || mode === 'compensatory-pr';
}

export function isMixedMemberMode(mode: ElectionMode | undefined): boolean {
  return mode === 'mixed-member-pr';
}

/** Display labels for the two ballots in a mixed-member country. */
export function mixedMemberVoteLabels(country: string): { first: string; second: string } {
  const labels = getCountryDistricts(country)?.mixedMember?.voteLabels;
  return labels ?? { first: 'first vote', second: 'second vote' };
}

export function isSemiLinkedMode(mode: ElectionMode | undefined): boolean {
  return mode === 'semi-linked-mixed';
}

export function isCompensatoryPrMode(mode: ElectionMode | undefined): boolean {
  return mode === 'compensatory-pr';
}

export function districtSeatCount(country: string, mode: ElectionMode): number {
  const districts = getCountryDistrictsForMode(country, mode);
  if (!districts || mode === 'national-pr') return 0;
  if (mode === 'district-fptp') return districts.districts.length;
  if (mode === 'district-block') {
    return districts.districts.reduce((total, district) => total + districtSeatsAtStake(district), 0);
  }
  if (mode === 'district-pr' && districts.leveling) return districts.leveling.totalSeats;
  if (mode === 'district-pr' && districts.estonian) return districts.estonian.totalSeats;
  if (mode === 'mixed-member-pr') return districts.mixedMember?.totalSeats ?? 0;
  if (mode === 'semi-linked-mixed') return districts.semiLinked?.totalSeats ?? 0;
  if (mode === 'compensatory-pr') return districts.compensatoryPr?.totalSeats ?? 0;
  const districtSeats = districts.districts.reduce((total, district) => total + districtSeatsAtStake(district), 0);
  const prSeats = districts.groups.reduce((total, group) => total + group.seats, 0);
  const vacantSeats = Math.max(0, Math.floor(districts.parallelMixed?.vacantDistrictSeats ?? 0));
  return mode === 'parallel-mixed' ? districtSeats + prSeats + vacantSeats : prSeats;
}

/** Human-readable label for a district-group vote threshold percentage (3 -> "3%"). */
export function thresholdPercentLabel(threshold: number): string {
  const percent = Math.round(threshold * 100) / 100;
  return `${percent}%`;
}

/** Human-readable label for a share of the rounded electoral quotient (80 -> "80% of QE"). */
export function quotientThresholdLabel(percent: number): string {
  const rounded = Math.round(percent * 100) / 100;
  return `${rounded}% of QE`;
}

export function modeSummary(country: string, mode: ElectionMode): string {
  const config = getCountryDistrictsForMode(country, mode);
  const override = config?.modeInfo?.[mode]?.summary;
  if (override) return override;
  if (mode === 'national-pr') return 'Vote share decides the result';
  if (mode === 'district-fptp') {
    return `${config?.districts.length ?? 0} single-member districts · ${config?.districts.length ?? 0} seats`;
  }
  if (mode === 'district-block') {
    return `${districtSeatCount(country, mode)} seats across ${config?.districts.length ?? 0} districts · winner takes all`;
  }
  if (mode === 'mixed-member-pr') {
    const seats = config?.mixedMember?.totalSeats ?? 0;
    if (config?.mixedMember?.regionalLists === false) {
      const overhang = config.mixedMember.overhang === 'expand' ? ' (+ overhang)' : '';
      return `${seats} seats${overhang} · ${config?.districts.length ?? 0} single-member districts + national list`;
    }
    const listCount = config?.groups.length ?? 0;
    return `${seats} seats · ${config?.districts.length ?? 0} single-member districts + ${listCount} list ${listCount === 1 ? 'region' : 'regions'}`;
  }
  if (mode === 'semi-linked-mixed') {
    const linked = config?.semiLinked;
    const seats = linked?.totalSeats ?? 0;
    const prSeats = linked?.prSeats ?? 0;
    const linkage = linked?.linkagePercent ?? 50;
    return `${seats} seats · ${config?.districts.length ?? 0} constituency FPTP + ${prSeats} national PR list${linkage ? ` (${linkage}% linkage)` : ''}`;
  }
  if (mode === 'compensatory-pr') {
    const seats = config?.compensatoryPr?.totalSeats ?? 0;
    const national = config?.compensatoryPr?.nationalListSeats ?? 0;
    const regional = config?.groups.reduce((sum, group) => sum + group.seats, 0) ?? 0;
    return `${seats} seats · ${regional} regional list + ${national} national list`;
  }
  if (mode === 'district-pr' && config?.leveling) {
    const fixed = config.groups.reduce((total, entry) => total + entry.seats, 0);
    return `${config.leveling.totalSeats} seats · ${fixed} district seats + ${config.leveling.levelingSeats} leveling seats`;
  }
  if (mode === 'district-pr' && config?.estonian) {
    const districts = config.groups.reduce((total, entry) => total + entry.seats, 0);
    return `${config.estonian.totalSeats} seats · ${config.groups.length} electoral districts (${districts} apportioned) · ${config.estonian.thresholdPercent}% threshold · quota districts + modified D’Hondt compensation`;
  }
  const groupCount = config?.groups.length ?? 0;
  if (mode === 'parallel-mixed') {
    const districtSeats = config?.districts.reduce((total, district) => total + districtSeatsAtStake(district), 0) ?? 0;
    const sntvDistricts = config?.districts.filter(isSntvDistrict).length ?? 0;
    const prSeats = config?.groups.reduce((total, group) => total + group.seats, 0) ?? 0;
    const vacantSeats = Math.max(0, Math.floor(config?.parallelMixed?.vacantDistrictSeats ?? 0));
    if (sntvDistricts > 0) {
      const sntvSeats = config!.districts.filter(isSntvDistrict)
        .reduce((total, district) => total + districtSeatsAtStake(district), 0);
      return `${districtSeats + prSeats + vacantSeats} seats · ${districtSeats - sntvSeats} district FPTP + ${sntvSeats} SNTV (${sntvDistricts} multi-seat ${sntvDistricts === 1 ? 'district' : 'districts'}) + ${prSeats} PR (${groupCount} ${groupCount === 1 ? 'list' : 'lists'})${vacantSeats ? ` + ${vacantSeats} excluded district ${vacantSeats === 1 ? 'seat' : 'seats'}` : ''}`;
    }
    return `${districtSeats + prSeats + vacantSeats} seats · ${districtSeats} district FPTP + ${prSeats} PR (${groupCount} ${groupCount === 1 ? 'block' : 'blocks'})${vacantSeats ? ` + ${vacantSeats} excluded district ${vacantSeats === 1 ? 'seat' : 'seats'}` : ''}`;
  }
  if (isNationalListMode(country, mode)) {
    return `${districtSeatCount(country, mode)} seats · national list across ${config?.districts.length ?? 0} districts`;
  }
  const singleDistrictGroups = groupCount > 0 && config?.groups.every(group => group.districtIds.length === 1);
  const areaWord = singleDistrictGroups ? 'district' : 'region';
  return `${districtSeatCount(country, mode)} seats across ${groupCount} ${groupCount === 1 ? areaWord : `${areaWord}s`}`;
}
