export type ElectionMode =
  | 'national-pr'
  | 'district-fptp'
  | 'district-pr'
  | 'district-block'
  | 'parallel-mixed'
  | 'mixed-member-pr'
  | 'semi-linked-mixed'
  | 'compensatory-pr';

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
   * `pr` allocates a district-block district's `seats` proportionally by
   * D'Hondt instead of winner-take-all (used by Switzerland's PR Council of
   * States cantons: Jura and Neuchâtel).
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

export type DistrictMethod = 'fptp' | 'sntv' | 'pr';

/**
 * Optional sliding majority bonus. The base `MajorityBonusRule.seats` is the
 * bonus at `thresholdPct`; for each full `stepPct` above the threshold the
 * bonus increases by `seatsPerStep`, capped at `maxSeats` (inclusive). Used by
 * Greece's Law 4654/2020: 20 seats at 25%, +1 seat per full 0.5 point, max
 * 50 seats from 40%.
 */
export interface MajorityBonusSlidingRule {
  /** Percentage-point interval per additional bonus step (e.g. 0.5). */
  stepPct: number;
  /** Bonus seats added per full step above `thresholdPct`. */
  seatsPerStep: number;
  /** Maximum bonus seats awarded (inclusive, at or above the capped share). */
  maxSeats: number;
}

/**
 * Majority bonus applied to a district-PR group (for example the Italian
 * Chamber's 42% / 70-seat / 220-seat cap rule, or Greece's sliding bonus).
 */
export interface MajorityBonusRule {
  /** National vote share (percent) the leading list needs for the bonus. */
  thresholdPct: number;
  /** Extra seats reserved for the leading qualifying list and taken from this group's pool (the minimum when `sliding` is set). */
  seats: number;
  /** Maximum total seats for the bonus winner across `capGroupIds`, excluding overseas groups. */
  capSeats: number;
  /** Groups summed to measure national votes / ranking. Defaults to the bonus group. */
  voteGroupIds?: string[];
  /** Groups whose seats count toward `capSeats`. Defaults to the bonus group. */
  capGroupIds?: string[];
  /** Optional sliding scale above `thresholdPct` (e.g. Greece 4654/2020). */
  sliding?: MajorityBonusSlidingRule;
}

/**
 * Optional regional exception to a group's threshold (for example Italy's
 * 20% linguistic-minority qualification in a special-statute region). A list
 * presented only in `regionalGroupId` and winning at least `thresholdPercent`
 * of valid votes there qualifies for this group's seats even below `threshold`.
 */
export interface GroupThresholdException {
  /** Group whose votes determine the regional share and regional-only test. */
  regionalGroupId: string;
  /** Minimum share of valid votes (percentage, inclusive) in that group. */
  thresholdPercent: number;
  /**
   * Require the list to have no votes in any other group (default true).
   * Set false to exempt any list reaching the regional share regardless of votes elsewhere.
   */
  regionalOnly?: boolean;
}

/**
 * Optional threshold measured against a rounded electoral quotient rather than
 * a share of valid votes (for example Brazil's sobras gate: lists need at
 * least 80% of the state electoral quotient, where the quotient is valid votes
 * divided by seats rounded to the nearest integer with exactly .5 rounded down).
 */
export interface QuotientThreshold {
  /** Minimum share (%) of the rounded electoral quotient (e.g. 80). */
  percent: number;
  /** How valid votes / seats is rounded before applying `percent`. */
  rounding: 'half-down';
}

export interface DistrictGroup {
  id: string;
  name: string;
  districtIds: string[];
  seats: number;
  /**
   * Seat allocation method. Defaults to sainte-lague. `block` gives every
   * seat in the group to the highest-polling eligible list (winner-take-all
   * closed-list constituency, e.g. Egypt's House of Representatives).
   */
  allocation?: SeatAllocationMethod;
  /**
   * Optional first divisor for modified Sainte-Laguë (e.g. 1.2 in Sweden or
   * 1.4 in Norway). When set with `sainte-lague`, a party's first seat divides
   * its vote by this value; later seats divide by 3, 5, 7, ... as usual.
   * Defaults to 1 (classic Sainte-Laguë).
   */
  firstDivisor?: number;
  /**
   * Hare quota rounding for `hare-largest-remainder`. Defaults to an exact
   * quota (`total / seats`). Set true to ignore the fractional part of the
   * quota (integer floor quotient) before dividing each list's votes, as in
   * Italian electoral law; remaining seats still go by largest remainder.
   */
  integerQuota?: boolean;
  /**
   * Minimum share of valid votes (percentage, 0–100) a list needs to win
   * seats in this group. Omitted means no threshold. Applied before seat
   * allocation; parties below it keep their votes in the valid-vote total but
   * win no seats.
   */
  threshold?: number;
  /**
   * Optional threshold measured against the group's rounded electoral
   * quotient instead of a percentage of valid votes. Mutually exclusive with
   * `threshold`. If no list clears the gate, positive-vote lists still fill
   * the seats (for example Brazil's second sobras phase).
   */
  quotientThreshold?: QuotientThreshold;
  /** Groups summed to measure the threshold vote. Defaults to this group. */
  thresholdVoteGroupIds?: string[];
  /** Optional regional-only list exception to `threshold`. */
  thresholdException?: GroupThresholdException;
  /** Optional majority bonus applied when allocating this group's seats. */
  majorityBonus?: MajorityBonusRule;
  /**
   * Minimum seats each admitted list receives before the remaining group
   * seats are allocated proportionally (for example Ukraine's 9 guaranteed
   * national-list seats for each party clearing the 5% threshold). Omitted or
   * 0 means no guarantee. Only applies to groups without a majority bonus.
   */
  guaranteedSeats?: number;
}

export type SeatAllocationMethod = 'sainte-lague' | 'd-hondt' | 'hare-largest-remainder' | 'droop-largest-remainder' | 'block';

export interface ElectionModeInfo {
  label?: string;
  /** Compact label for country cards and tags. */
  shortLabel?: string;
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
 * Optional first-round vote-spread requirement for a two-round presidential
 * election (for example Indonesia's 20% in more than half of the provinces).
 * Threshold shares are inclusive: a region at exactly thresholdPercent counts.
 */
export interface PresidentialSpreadRule {
  /** Minimum vote share (percentage, inclusive) in each qualifying region. */
  thresholdPercent: number;
  /** Minimum number of presidential regions that must meet thresholdPercent. */
  minRegions: number;
  /**
   * National vote condition paired with the spread test. Defaults to
   * 'majority' (strictly more than 50%, used by Indonesia's two-round first
   * round). 'highest' is used by Nigeria's single-election qualified plurality:
   * the candidate only needs the highest number of votes cast nationally.
   */
  nationalRule?: 'majority' | 'highest';
  /**
   * Optional display phrase naming the unit set in spread-rule copy, e.g.
   * "states and the Federal Capital Territory" for Nigeria. Defaults to the
   * country's presidentialUnitLabels.many.
   */
  scopeLabel?: string;
}

/**
 * Optional first-round win rule for a two-round presidential election.
 * Omitted means the generic text requires strictly more than 50% of the
 * national vote. Argentina's Constitution arts. 97–98 and Código Electoral
 * Nacional art. 149 use more than 45% of valid affirmative votes, or at least
 * 40% with a lead of more than 10 percentage points over the runner-up.
 */
export interface PresidentialFirstRoundRule {
  /** Strictly more than this share (%) of valid affirmative votes wins outright. */
  outrightPercent: number;
  /** At least this share (%) also wins when paired with leadPercent. */
  minimumPercent?: number;
  /** Strictly greater lead over the runner-up in percentage points (used with minimumPercent). */
  leadPercent?: number;
}

/**
 * Mixed-member proportional rules. Germany's post-2023 reform is the
 * fixed-size variant: constituency winners are seated only within their
 * party's proportional entitlement and excess winners are not seated.
 * New Zealand's MMP uses overhang expansion: every electorate winner is seated
 * and a party with more wins than its entitlement keeps the extra seats,
 * enlarging the chamber. Seats are allocated by highest averages among
 * eligible parties, then distributed across the list groups (Länder) before
 * constituency winners are covered in each group.
 */
export interface MixedMemberConfig {
  /** Nominal chamber size, including both constituency and list seats. */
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
  /**
   * How electorate/constituency wins beyond a party's nominal entitlement are
   * handled: `unseat` (default, Germany) refuses to seat excess winners and
   * keeps the chamber fixed; `expand` (New Zealand) seats every winner and
   * adds overhang seats, returning the enlarged total. `expand` requires a
   * nationwide list (`regionalLists: false`).
   */
  overhang?: 'unseat' | 'expand';
  /** Optional display labels for the two ballots (defaults first/second vote). */
  voteLabels?: { first: string; second: string };
}

/**
 * National-pool rules for `parallel-mixed` (for example Mexico's Chamber of
 * Deputies: one ballot for 300 district seats and a 200-seat national PR pool
 * distributed across five circumscriptions with a 3% threshold and per-party
 * 300-seat / 8-point overrepresentation caps). Omit `nationalPr` to keep the
 * default per-group PR allocation used by Japan.
 */
export interface ParallelMixedConfig {
  /** Allocate the PR tier from one national pool and distribute it across groups. */
  nationalPr?: boolean;
  /** National PR threshold percentage on all valid votes (inclusive). */
  thresholdPercent?: number;
  /** Maximum total seats a party may hold across both tiers. */
  maxTotalSeats?: number;
  /** Maximum overrepresentation in chamber percentage points above national vote share. */
  maxOverrepresentationPoints?: number;
  /** Optional display labels for the two tiers (defaults District / PR). */
  tierLabels?: { first: string; second: string };
  /** Optional noun for the second-tier groups in results copy (defaults PR block). */
  prRegionNoun?: string;
  /**
   * Statutory district seats that are not represented on the map and elect no
   * members in the model (for example Russia's 11 constituencies in occupied
   * Ukrainian territory excluded from the 83-subject scope). They still count
   * toward the chamber total and the majority threshold.
   */
  vacantDistrictSeats?: number;
}

/**
 * Semi-linked mixed-member rules (for example South Korea's National Assembly):
 * single-member constituencies elect FPTP MPs, while a separate nationwide
 * party-list tier distributes a fixed number of PR seats using a linkage
 * percentage applied to each qualifying party's seat deficit. Unlike the
 * fixed-size mixed-member-pr mode, constituency winners always keep their
 * seats and the PR chamber tier is capped at `prSeats`.
 */
export interface SemiLinkedConfig {
  /** Fixed chamber size, including constituency and PR list seats. */
  totalSeats: number;
  /** Party-list PR seats allocated nationwide. */
  prSeats: number;
  /** Percentage (0–100) of each party's seat deficit converted into linked seats. Defaults to 50. */
  linkagePercent?: number;
  /** Optional national PR vote threshold percentage (inclusive). Omitted or 0 = no threshold. */
  thresholdPercent?: number;
  /** Optional alternative qualification: constituency wins (inclusive). Omitted or 0 = no alternative. */
  thresholdConstituencyWins?: number;
}

/**
 * Two-tier compensatory list PR (for example South Africa's National Assembly):
 * regional seats are allocated inside each group by Droop quota and largest
 * remainder, while the overall chamber entitlement is allocated to parties from
 * both ballots and reduced by their regional seats to give the national list.
 */
export interface CompensatoryPrConfig {
  /** Fixed chamber size, including regional and national list seats. */
  totalSeats: number;
  /** National compensatory list seats. Sum of group seats is the regional tier. */
  nationalListSeats: number;
  /** Maximum national seats awarded by largest remainder before highest averages. Defaults to 5. */
  maxRemainderSeats?: number;
}

/** A region grouping fixed-seat districts for Danish-style leveling placement. */
export interface LevelingRegion {
  id: string;
  name?: string;
  districtIds: string[];
  /** Fixed number of leveling seats this region receives (Denmark's landsdele). */
  levelingSeats: number;
}

/**
 * Estonian Riigikogu two-tier allocation (Riigikogu Election Act § 62):
 * 1. Within each electoral district, qualifying parties (at least
 *    `thresholdPercent` of all valid votes nationwide) win one district seat
 *    for each full simple quota (valid district votes / district seats) and
 *    one more when the remaining votes are at least
 *    `districtQuotaRemainderPercent` of the quota. Personal mandates won by
 *    candidates are included in their party's district total at party level.
 * 2. Seats not distributed in districts are shared nationally among the same
 *    qualifying parties by modified D'Hondt divisors
 *    1, 2^divisorExponent, 3^divisorExponent, ..., skipping one leading
 *    divisor for every district seat the party already won.
 * Candidate-level open-list personal voting and national-list placement are
 * not modelled.
 */
export interface EstonianConfig {
  /** Fixed chamber size (101 for the Riigikogu). */
  totalSeats: number;
  /** Nationwide threshold percentage on all valid votes (inclusive). */
  thresholdPercent: number;
  /** Remainder percentage of the simple quota that earns one extra district seat (75). */
  districtQuotaRemainderPercent: number;
  /** Exponent applied to divisors 2, 3, 4, … in the compensation D'Hondt series (0.9). */
  divisorExponent: number;
  /** Optional Atlas tier labels (district vs compensation seats). */
  tierLabels?: { first: string; second: string };
}

/**
 * Two-tier district seats plus national leveling seats (for example Sweden's
 * Riksdag, Norway's Storting and Denmark's Folketing). `groups[]` hold the
 * fixed district seats (one group per district); `levelingSeats` are allocated
 * nationally and then placed into the district groups.
 */
export interface LevelingConfig {
  /** Fixed chamber size: sum(groups[].seats) + levelingSeats. */
  totalSeats: number;
  /** Nationwide leveling / adjustment seats allocated above district seats. */
  levelingSeats: number;
  /** National threshold percentage (inclusive) on all valid votes. */
  thresholdPercent: number;
  /** Modified Sainte-Laguë first divisor used for national and placement calculations. */
  firstDivisor: number;
  /**
   * Optional per-district eligibility exception: a party below the national
   * threshold may win that district's fixed seats if it reaches this share of
   * district votes (Sweden's 12% rule). Such a party receives no leveling seats.
   */
  districtThresholdPercent?: number;
  /**
   * How fixed seats beyond a party's national entitlement are handled:
   * - `return-surplus`: return lowest-quotient fixed seats and redistribute
   *   them to under-represented parties in the same district (Sweden).
   * - `exclude-overhang`: keep the district seats, exclude the party from the
   *   national allocation and recalculate among the remaining parties (Norway,
   *   Denmark).
   */
  overhang: 'return-surplus' | 'exclude-overhang';
  /**
   * How leveling seats are placed into district groups:
   * - `comparison-number`: each party places its seats in the districts where
   *   its next odd-number comparison number is highest (Sweden).
   * - `weighted-quotient`: one leveling seat per district, awarded by weighted
   *   mandate quotient (Norway; requires `onePerDistrict`).
   * - `danish-regions`: first place each party's leveling seats across
   *   `regions` by Sainte-Laguë (1, 3, 5… skips fixed seats), respecting each
   *   region's fixed leveling-seat total, then across each region's districts
   *   with Danish divisors (1, 4, 7… skips fixed seats) (Denmark; requires
   *   `regions`).
   */
  placement: 'comparison-number' | 'weighted-quotient' | 'danish-regions';
  /** True when every district must receive exactly one leveling seat (Norway). */
  onePerDistrict?: boolean;
  /**
   * National total entitlement method. Defaults to modified Sainte-Laguë;
   * `hare-largest-remainder` uses the Hare quota on qualifying parties' votes
   * (Denmark's Folketing, Folketingsvalgloven §77).
   */
  nationalAllocation?: 'sainte-lague' | 'hare-largest-remainder';
  /**
   * When true, winning at least one fixed constituency seat also qualifies a
   * party for the national/leveling allocation even below the national
   * threshold (Denmark's Folketingsvalgloven §77(1)).
   */
  constituencyWinQualifies?: boolean;
  /** Region-leveling groupings and fixed seat totals for `danish-regions` placement. */
  regions?: LevelingRegion[];
  /** Optional Atlas tier labels (district/fixed vs leveling seats). */
  tierLabels?: { first: string; second: string };
}

export interface DistrictUnitWords {
  one: string;
  many: string;
  label: string;
}

export interface DistrictUnitWordsConfig {
  district?: DistrictUnitWords;
  region?: DistrictUnitWords;
  nation?: DistrictUnitWords;
}

/**
 * Optional nationwide list tier split out of a single-group `district-pr`
 * national allocation (Greece's 15 State-list seats under Article 100(1)-(3)
 * of PD 26/2012). The tier is apportioned from national votes among the
 * qualifying parties with the integer electoral measure `floor(total / seats)`
 * and largest unused remainders; the rest of each party's national seats are
 * reported as the first (constituency) tier. No local seats are invented.
 */
export interface NationalListTierRule {
  /** Nationwide list seats carved out of the group's seats (e.g. 15 State seats). */
  seats: number;
  /** Optional Atlas tier column labels. Defaults Constituency / List. */
  labels?: { first: string; second: string };
}

/**
 * Optional alternate geometry/seat layer for one election mode. The top-level
 * `districts`/`groups` stay the default layer (for example the USA's 50-state
 * Senate and presidential Electoral College map); a mode layer can swap in a
 * different geometry (for example 435 congressional districts for the House).
 */
export interface ElectionLayer {
  districts: DistrictDefinition[];
  groups: DistrictGroup[];
  unitWords?: DistrictUnitWordsConfig;
  source?: CountryDistricts['source'];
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
  /** Rules for the national-pool variant of parallel-mixed. */
  parallelMixed?: ParallelMixedConfig;
  /** Rules for the semi-linked-mixed mode. */
  semiLinked?: SemiLinkedConfig;
  /** Rules for the compensatory-pr mode. */
  compensatoryPr?: CompensatoryPrConfig;
  /**
   * District seats plus national leveling seats for `district-pr` (Sweden,
   * Norway). Requires one single-district group per district.
   */
  leveling?: LevelingConfig;
  /**
   * Estonian Riigikogu quota districts plus national modified-D'Hondt
   * compensation seats for `district-pr`. Requires one single-district group
   * per district; `groups[].seats` is the district's apportioned seat count.
   */
  estonian?: EstonianConfig;
  /** Set when district-pr allocates at least one group across a national list even with separate exception groups. */
  nationalList?: boolean;
  /** Optional nationwide list tier split within a single national district-pr group (Greece State list). */
  listTier?: NationalListTierRule;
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
  /**
   * Optional first-round regional-spread requirement for a two-round
   * presidential campaign. When present, a candidate must beat 50% nationally
   * and meet thresholdPercent in at least minRegions presidential units;
   * otherwise the top two advance to a runoff.
   */
  presidentialSpread?: PresidentialSpreadRule;
  /**
   * Optional first-round win rule for a two-round presidential campaign.
   * Omitted means a candidate must win more than 50% of the national vote.
   */
  presidentialFirstRound?: PresidentialFirstRoundRule;
  source?: { source: string; url: string; license: string; note?: string; mapNote?: string };
  /** Optional district/region/nation word overrides for the base layer. */
  unitWords?: DistrictUnitWordsConfig;
  /** Optional per-mode geometry/seat layers; omitted modes use the base layer. */
  modeLayers?: Partial<Record<ElectionMode, ElectionLayer>>;
  districts: DistrictDefinition[];
  groups: DistrictGroup[];
}

export interface DistrictTacticalTransfers {
  /** Candidate ID key ranked first in the district's raw projection. */
  leaderId: string;
  /** Candidate ID key ranked second in the district's raw projection. */
  runnerUpId: string;
  /**
   * Candidate ID key -> share (0..1) of that candidate's voters whose second
   * choice between the top two is leaderId; the remainder prefer runnerUpId.
   */
  toLeader: Record<string, number>;
}

export interface DistrictTally {
  districtId: string;
  /** Candidate ID -> raw votes. */
  votes: Record<string, number>;
  /** Optional voter-second-choice data used by tactical squeeze. */
  tacticalTransfers?: DistrictTacticalTransfers;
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
   * omitted. SNTV districts list every elected candidate (one seat each), and
   * `district-block` districts with `method: "pr"` list every party that won
   * one or more seats.
   */
  winners: number[];
  /** First-vote constituency winner in mixed-member mode, even if not seated. */
  firstVoteWinner?: number;
  /** Seats awarded. In district-block, the winning candidate receives district.seats (default 1); with `method: "pr"`, seats are split proportionally by D'Hondt. */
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
  /** Mixed-member mode or configured `listTier`: party-list seats (Greece: State-list seats) by candidate ID. */
  listSeatsByParty?: Record<string, number>;
  /** Mixed-member mode or configured `listTier`: constituency seats by candidate ID (Greece: party-level remainder, not assigned to individual constituencies). */
  constituencySeatsByParty?: Record<string, number>;
  /** Compensatory-pr mode: national list (compensatory) seats by candidate ID. */
  nationalListSeatsByParty?: Record<string, number>;
  /** Leveling-seat mode: national leveling adjustments won by candidate ID. */
  levelingSeatsByParty?: Record<string, number>;
  /** Estonian mode: national compensation mandates won by candidate ID. */
  compensationSeatsByParty?: Record<string, number>;
  totalSeats: number;
}
