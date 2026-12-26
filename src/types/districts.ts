export type ElectionMode = 'national-pr' | 'district-fptp' | 'district-pr' | 'district-block';

export type DistrictMapKind = 'official' | 'admin' | 'synthetic';

export interface DistrictDefinition {
  id: string;
  name: string;
  weight: number;
  nation?: string;
  region?: string;
  /** Seat label for winner-take-all divisions, e.g. SMC or 4-member GRC. */
  kind?: string;
  /** Winner-take-all seats awarded to the district winner in district-block mode. Defaults to 1. */
  seats?: number;
  /** Local share of each country bloc. Shares for a district sum to 1. */
  blocs: Record<string, number>;
  path: string;
  label: [number, number];
}

export interface DistrictGroup {
  id: string;
  name: string;
  districtIds: string[];
  seats: number;
  /** Highest-averages seat allocation method. Defaults to sainte-lague. */
  allocation?: SeatAllocationMethod;
}

export type SeatAllocationMethod = 'sainte-lague' | 'd-hondt';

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
  /** Winning party/candidate. In district-block a single winner takes every seat in the district. */
  winners: number[];
  /** Seats awarded. In district-block, the winning candidate receives district.seats (default 1). */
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
