export type ElectionMode =
  | 'national-pr'
  | 'district-fptp'
  | 'district-pr'
  | 'district-block'
  | 'parallel-mixed'
  | 'mixed-member-pr';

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
  /**
   * Intra-district seat rule. Defaults to `fptp`: one seat to the highest
   * polling candidate. `sntv` is single non-transferable vote in a multi-member
   * district: each voter casts one vote and the top `seats` candidates win one
   * seat each (used by Taiwan's indigenous constituencies in parallel-mixed).
   */
  method?: DistrictMethod;
  /**
   * Optional presidential map/projection unit override for non-geographic
   * districts whose `region` is omitted or unsuitable (for example Taiwan's
   * nationwide indigenous constituencies, anchored to a county/city only for
   * the presidential map). Does not change the district's legislative region.
   */
  presidentialMapRegion?: string;
  /** Local share of each country bloc. Shares for a district sum to 1. */
  blocs: Record<string, number>;
  path: string;
  label: [number, number];
}

export type DistrictMethod = 'fptp' | 'sntv';

/**
 * Majority bonus applied to a district-PR group (for example the Italian
 * Chamber's 42% / 70-seat / 220-seat cap rule).
 */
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
  /**
   * Minimum share of valid votes (percentage, 0–100) a list needs to win
   * seats in this group. Omitted means no threshold. Applied before seat
   * allocation; parties below it keep their votes in the valid-vote total but
   * win no seats.
   */
  threshold?: number;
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

export interface DistrictThresholds {
  /** Nationwide vote share (%) a party list needs to win seats. */
  party: number;
  /** Nationwide vote share (%) a coalition list needs; defaults to party. */
  coalition?: number;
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
  /** Optional national vote-share thresholds applied before district-PR allocation. */
  thresholds?: DistrictThresholds;
  /** Rules for the mixed-member-pr mode. */
  mixedMember?: MixedMemberConfig;
  /** Set when district-pr allocates at least one group across a national list even with separate exception groups. */
  nationalList?: boolean;
  /**
   * Field used to aggregate districts into presidential map/projection units.
   * Defaults to 'region' (France regions, Poland voivodeships, Indonesian
   * provinces, etc.). 'district' uses each district itself (e.g. Brazil's 27
   * states); 'nation' groups by district.nation (e.g. Mexico's states or
   * Turkey's provinces).
   */
  presidentialUnit?: 'region' | 'district' | 'nation';
  /** Optional display words for presidential map units. Defaults region/regions. */
  presidentialUnitLabels?: { one: string; many: string };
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
  /**
   * Seated winners. In mixed-member mode an unseated first-vote winner is
   * omitted. SNTV districts list every elected candidate (one seat each).
   */
  winners: number[];
  /** First-vote constituency winner in mixed-member mode, even if not seated. */
  firstVoteWinner?: number;
  /** Seats awarded. In district-block, the winning candidate receives district.seats (default 1). */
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
