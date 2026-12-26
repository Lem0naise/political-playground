export type ElectionMode = 'national-pr' | 'district-fptp' | 'district-pr';

export type DistrictMapKind = 'official' | 'admin' | 'synthetic';

export interface DistrictDefinition {
  id: string;
  name: string;
  weight: number;
  nation?: string;
  region?: string;
  /** Local share of each country bloc. Shares for a district sum to 1. */
  blocs: Record<string, number>;
  path: string;
  label: [number, number];
}

export interface MajorityBonusRule {
  /** National vote share (percent) the leading list needs for the bonus. */
  thresholdPct: number;
  /** Extra seats reserved for the leading qualifying list and taken from this group's pool. */
  seats: number;
  /** Maximum total seats for the bonus winner across `capGroupIds`, excluding overseas groups. */
  capSeats: number;
  /** Groups summed to measure national votes / ranking. Defaults to the bonus group. */
  voteGroupIds?: string[];
  /** Groups whose seats count toward `capSeats`. Defaults to the bonus group. */
  capGroupIds?: string[];
}

export interface DistrictGroup {
  id: string;
  name: string;
  districtIds: string[];
  seats: number;
  /** Seat allocation method. Defaults to sainte-lague. */
  allocation?: SeatAllocationMethod;
  /** Minimum national vote share (percent) for a list to win seats in this group. */
  thresholdPct?: number;
  /** Groups summed to measure the threshold vote. Defaults to this group. */
  thresholdVoteGroupIds?: string[];
  /** Optional majority bonus applied when allocating this group's seats. */
  majorityBonus?: MajorityBonusRule;
}

export type SeatAllocationMethod = 'sainte-lague' | 'd-hondt' | 'hare-largest-remainder';

export interface ElectionModeInfo {
  label?: string;
  description?: string;
  summary?: string;
}

export interface CountryDistricts {
  mapKind: DistrictMapKind;
  /** Election modes offered for this country. Omitted means all modes. */
  modes?: ElectionMode[];
  /** Country-specific electoral system labels and copy. */
  modeInfo?: Partial<Record<ElectionMode, ElectionModeInfo>>;
  /** Set when district-pr allocates at least one group across a national list even with separate exception groups. */
  nationalList?: boolean;
  source?: { source: string; url: string; license: string; note?: string };
  districts: DistrictDefinition[];
  groups: DistrictGroup[];
}

export interface DistrictTally {
  districtId: string;
  /** Candidate ID -> raw votes. */
  votes: Record<string, number>;
}

export interface DistrictResult {
  districtId: string;
  /** Votes after tactical squeeze (or raw votes in district PR). */
  votes: Record<string, number>;
  /** Raw votes before tactical squeeze, when available. */
  rawVotes?: Record<string, number>;
  /** Candidates affected by tactical squeeze, or empty in district PR. */
  squeezed: number[];
  /** Top two candidates when the race is close enough to be a squeeze race. */
  race: number[];
  winners: number[];
  seats: Record<string, number>;
}

export interface DistrictGroupResult {
  groupId: string;
  votes: Record<string, number>;
  seats: Record<string, number>;
}

export interface DistrictElectionResult {
  mode: Exclude<ElectionMode, 'national-pr'>;
  districts: DistrictResult[];
  groups: DistrictGroupResult[];
  seatsByParty: Record<string, number>;
  totalSeats: number;
}
