export type ElectionMode = 'national-pr' | 'district-fptp' | 'district-pr' | 'mixed-member-pr';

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

/**
 * Fixed-size mixed-member proportional rules (for example the Bundestag after
 * the 2023 reform): single-member constituency winners are seated only within
 * their party's proportional second-vote entitlement. Seats are allocated by
 * highest averages among eligible parties, then distributed across the list
 * groups (Länder) before constituency winners are covered in each group.
 */
export interface MixedMemberConfig {
  /** Fixed chamber size, including both constituency and list seats. */
  totalSeats: number;
  /** National list-vote threshold percentage (inclusive). Defaults to 5. */
  thresholdPercent?: number;
  /** Constituency wins that also qualify a party (inclusive). Defaults to 3. */
  thresholdConstituencyWins?: number;
  /**
   * Distribute each party's seats across groups (Länder) before covering
   * constituency winners. Defaults to true when groups cover every district.
   */
  regionalLists?: boolean;
}

export interface CountryDistricts {
  mapKind: DistrictMapKind;
  /** Election modes offered for this country. Omitted means all modes. */
  modes?: ElectionMode[];
  /** Country-specific electoral system labels and copy. */
  modeInfo?: Partial<Record<ElectionMode, ElectionModeInfo>>;
  /** Rules for the mixed-member-pr mode. */
  mixedMember?: MixedMemberConfig;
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
  /** Second-vote tallies in mixed-member modes, when recorded. */
  secondVotes?: Record<string, number>;
  /** Candidates affected by tactical squeeze, or empty in district PR. */
  squeezed: number[];
  /** Top two candidates when the race is close enough to be a squeeze race. */
  race: number[];
  /** Seated winners. In mixed-member mode an unseated first-vote winner is omitted. */
  winners: number[];
  /** First-vote constituency winner in mixed-member mode, even if not seated. */
  firstVoteWinner?: number;
  seats: Record<string, number>;
}

export interface DistrictGroupResult {
  groupId: string;
  votes: Record<string, number>;
  seats: Record<string, number>;
  /** Mixed-member mode: seats won from the group/Land list. */
  listSeats?: Record<string, number>;
  /** Mixed-member mode: constituency winners seated in the group/Land. */
  constituencySeats?: Record<string, number>;
}

export interface DistrictElectionResult {
  mode: Exclude<ElectionMode, 'national-pr'>;
  districts: DistrictResult[];
  groups: DistrictGroupResult[];
  seatsByParty: Record<string, number>;
  /** Mixed-member mode: seats won on party lists by candidate ID. */
  listSeatsByParty?: Record<string, number>;
  /** Mixed-member mode: constituency seats actually seated by candidate ID. */
  constituencySeatsByParty?: Record<string, number>;
  totalSeats: number;
}
