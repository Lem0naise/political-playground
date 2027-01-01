import type { LocalElectionsState } from './localElections';
import type { DistrictElectionResult, ElectionMode } from './districts';
export interface PoliticalValues {
  prog_cons: number;     // Progressive(-) to Conservative(+)
  nat_glob: number;      // Nationalist(-) to Globalist(+)
  env_eco: number;       // Environmental(-) to Economic(+)
  soc_cap: number;       // Socialist(-) to Capitalist(+)
  pac_mil: number;       // Pacifist(-) to Militaristic(+)
  auth_ana: number;      // Authoritarian(-) to Anarchist(+)
  rel_sec: number;       // Religious(-) to Secular(+)
}

export interface TrendDefinition {
  id: string;
  titles: string[];
  shortTitles: string[];
  descriptions: string[];
  valueKey: PoliticalValueKey;
  direction: 1 | -1;
  directionLabel: string;
  axisLabel: string;
  shiftRange: [number, number];
  durationRange: [number, number];
  startTemplates: string[];
  completionTemplates: string[];
}

export interface ActiveTrend extends Omit<TrendDefinition, 'titles' | 'shortTitles' | 'descriptions'> {
  /** Resolved title chosen at spawn time */
  title: string;
  /** Resolved short title chosen at spawn time */
  shortTitle: string;
  /** Resolved description chosen at spawn time */
  description: string;
  totalShift: number;
  weeklyShift: number;
  duration: number;
  remainingWeeks: number;
  appliedShift: number;
  startWeek: number;
  endWeek: number;
}

export interface PartyTrend {
  type: 'scandal' | 'boost';
  topic: string; // Used to template follow-up news items
  duration: number; // Total duration in weeks
  weeksRemaining: number;
  weeklyEffect: number; // Positive for boost, negative for scandal
}

/**
 * Models a gradual ideology shift over `totalWeeks` polls.
 * Event and policy shifts can taper as `weeksRemaining` approaches zero.
 */
export interface IdeologyDrift {
  axisKey: PoliticalValueKey;
  axisIndex: number;
  weeklyShift: number;   // Average shift per poll (signed)
  decelerates?: boolean; // Omitted for legacy drifts with a constant rate
  weeksRemaining: number;
  totalWeeks: number;
}

export interface AxisShiftRecord {
  delta: number;
  week: number;
}

export interface Fundamentals {
  economy: number;
  services: number;
  security: number;
}

/** Optional per-week modifiers to fundamentals (groundwork for future economic/budget sliders). */
export interface FundamentalsModifiers {
  economy?: number;
  services?: number;
  security?: number;
}

export interface RegionalEffect {
  /** Signed utility offset for voters living in this region. */
  utility: number;
  /** Optional signed turnout probability modifier for voters living in this region. */
  turnout?: number;
  /** Remaining campaign weeks before expiring. */
  weeks: number;
  /** Optional origin tag ('mayor' | 'story' | 'campaign'). */
  source?: string;
}

export type LeaderTrait = 'campaigner' | 'technocrat' | 'populist' | 'statesman' | 'communicator';
export type GoverningPriority = 'balanced' | 'growth' | 'services' | 'security';

export interface AgendaCampaign {
  axis: PoliticalValueKey;
  weeksRemaining: number;
  totalWeeks: number;
  /** Base salience boost above 1.0 (e.g. 0.50 -> 1.50x weight at launch). */
  strength: number;
}

export interface ContrastCampaign {
  targetParty: string;
  targetId: number;
  axis: PoliticalValueKey;
  weeksRemaining: number;
  totalWeeks: number;
}

export interface RegionalFocusState {
  region: string;
  weeksActive: number;
  /** Last committed region/weeks from the previous poll (prevents same-week A->B->A fatigue reset). */
  committedRegion?: string;
  committedWeeks?: number;
}

export interface Candidate {
  id: number;
  /** Optional place scope (nation or region names). Omitted means contests everywhere. */
  scope?: string[];
  /** True when this list is a coalition for district-PR threshold purposes. */
  coalition?: boolean;
  name: string;
  party: string;
  /** Leader archetype trait affecting campaign mechanics. */
  leaderTrait?: LeaderTrait;
  base_utility_modifier?: number;
  /** Slow-moving credibility/integrity valence channel (-450..+450), hit by scandals and U-turns. */
  trust?: number;
  /** Slow-moving governing competence/record valence channel (-500..+500), driven by fundamentals. */
  record?: number;
  /** Recent significant axis shifts for U-turn credibility detection. */
  recentAxisHistory?: Partial<Record<PoliticalValueKey, AxisShiftRecord>>;
  /** Durable issue-ownership reputation per axis (-100..+100), persists across terms. */
  issueOwnership?: Partial<Record<PoliticalValueKey, number>>;
  poll_percentage?: number;
  vals: number[];
  colour: string;
  approvalVoteEffect?: number;
  approvalTurnoutEffect?: number;
  swing?: number;
  is_player: boolean;
  momentum?: number;
  previous_popularity?: number;
  trend?: PartyTrend;
  ideologyDrift?: IdeologyDrift;
  /** Active event-driven ideology drifts (player + AI). Multiple axes can drift simultaneously. */
  eventDrifts?: IdeologyDrift[];
  leaderCooldown?: number;
  leadershipBaseline?: number;
  nascent_penalty?: number;
  /** Campaign week until which this AI party cannot trigger another split or breakaway. */
  splitCooldownUntil?: number;
  /** True once a presidential candidate has withdrawn from the race. */
  withdrawn?: boolean;
}

export interface PartyPreset extends PoliticalValues {
  /** Optional place scope (nation or region names). Omitted means contests everywhere. */
  scope?: string[];
  /** True when this list is a coalition for district-PR threshold purposes. */
  coalition?: boolean;
  party: string;
  name: string;
  colour: string;
  swing?: number;
  nascent_penalty?: number;
}

export interface VoterBloc {
  id: string;
  weight: number; // 0..1, sums to <= 1; remainder = independents
  center: PoliticalValues; // starting profile for voter generation and membership
  variance?: number | Partial<PoliticalValues>; // uniform std or per-axis stddev
  salience?: Partial<PoliticalValues>; // optional per-axis weights
}

export interface BlocAnchors {
  national: PoliticalValues;
  byBloc: Record<string, PoliticalValues>;
}

export interface BlocReferences extends BlocAnchors {
  observedMood: PoliticalValues;
  localDisplacements: Record<string, PoliticalValues>;
}

export interface Country {
  pop: number;
  vals: PoliticalValues;
  scale: number;
  hos: string;
  /** Optional baseline civic participation ceiling (0..1, e.g. 0.94 compulsory, 0.70 voluntary). Defaults to BASE_PARTICIPATION. */
  participation?: number;
  leaderNameWeights?: Record<string, number>;
  /** Office held by the winning party leader, e.g. "Prime Minister", "President", "Chancellor". */
  headOfGovernmentTitle?: string;
  blocs?: VoterBloc[]
}

export interface Event {
  modern?: boolean;
  title: string;
  description: string;
  choices: EventChoice[];
  /** Subject axes used for trend weighting. */
  categories?: PoliticalValueKey[];
  /** Restrict this event to a player role. Absent or 'any' = always eligible. */
  role?: PlayerRole | 'any';
}

export interface EventChoice {
  text: string;
  /** Role-specific rewording, shown instead of `text` when present. */
  governmentText?: string;
  oppositionText?: string;
  challengerText?: string;
  effect: Partial<PoliticalValues>;
  boost: number;
  /** One-off adjustment to the government's approval (no-op without a government). */
  approval?: number;
  coalitionResponse?: 'concede' | 'dare' | 'leak';
  internalAction?: {
    type: 'CHANGE_LEADER' | 'STAY_LEADER' | 'CALL_SNAP_ELECTION' | 'START_COALITION' | 'AUTO_FORM_GOVERNMENT'
      | 'STAY_IN_COALITION' | 'LEAVE_COALITION';
    newName?: string;
    oldName?: string;
  };
}

export interface PollResult {
  candidate: Candidate;
  votes: number;
  percentage: number;
  change?: number;
  /** Seats won under a district electoral system. Absent for national vote-share elections. */
  seats?: number;
  /** Total statutory chamber seats used for majority calculations when vacant seats exist. */
  seatTotal?: number;
}

export interface ElectoralSystemState {
  mode: ElectionMode;
}

export interface GovernmentTenure {
  cabinet?: Record<string, string[]>;
  mandatePercent?: number;
  startApproval?: number;
  endApproval?: number;
  departure?: string;
  playerParty?: string;
  partyColours?: Record<string, string>;
  ideology?: number[];
  changed?: boolean;
  term: number;
  termStartWeek?: number;
  week: number;
  caretaker: boolean;
  parties: string[];
  head?: { party: string; name: string };
  deputy?: { party: string; name: string };
}

export interface PollingSnapshot {
  governmentChanged?: boolean;
  partyColours?: Record<string, string>;
  week: number;
  percentages: Record<string, number>;
  reportedPollingTrends?: Record<number, 1 | -1>; // candidate ID and direction of published sustained changes
  approval?: number | null;
  /** Mandate share used by confidence checks (seat share in district modes, vote share otherwise). */
  governmentVoteShare?: number | null;
  /** Projected governing-party seats if an election were held at this poll (district modes). */
  governmentSeats?: number | null;
  /** Combined polling vote share of the governing parties at this poll, 0–100. */
  governmentPollingShare?: number | null;
  governmentEvents?: string[];
  playerPartyChange?: { kind: 'merger' | 'split' | 'breakaway'; predecessors: string[]; successors: string[] };
  /** Presidential candidates who withdrew on or before this poll. */
  withdrawals?: PresidentialWithdrawal[];
}

export interface PartyMergerOffer {
  playerId: number;
  playerParty: string;
  partnerId: number;
  partnerParty: string;
  name: string;
  platform: number[];
  stage: 'requested' | 'offered' | 'agreed';
  week: number;
  expires: number;
}

export interface PartyFactionDispute {
  partyId: number;
  axis: PoliticalValueKey;
  direction: -1 | 1;
  week: number;
  cause: 'policy' | 'blocs';
  outcome: 'settle' | 'breakaway' | 'split';
  debug?: boolean;
  due?: number;
}

export interface PlayerPartyPolitics {
  merger?: PartyMergerOffer;
  dispute?: PartyFactionDispute;
  nextMergerWeek?: number;
  nextDisputeWeek?: number;
  recentApproaches?: { partyId: number; week: number }[];
}

export interface VoterGroupStatistics {
  weight: number;
  percentages: Record<string, number>; // party name -> share of all group members, as a percentage
  turnout: number; // share of group members who voted (0–1)
  electorate?: number; // total members, including abstainers
  memberValues?: PoliticalValues; // mean ballot positions of all current members
}

export interface BlocStatistics extends VoterGroupStatistics {
  week?: number;
  blocId: string;
  blocName: string;
  size: number;
  leadingParty: string;
  leadingPercentage: number;
  expectedVoters: number; // expected voters based on weight
  actualVoters: number; // actual voters who participated
  poorFitShare?: number; // fraction of members far from every party's platform
}

export interface PendingAiPolicy {
  partyId: number;
  party: string;
  leader: string;
  week: number; // campaign-wide week, including across term boundaries
}

export interface BlocSwingData {
  blocId: string;
  blocName: string;
  party: string;
  initialPercentage: number;
  finalPercentage: number;
  swing: number;
}

export interface PartyBlocSupport {
  party: string;
  strongestBloc: string;
  strongestBlocName: string;
  strongestBlocPercentage: number;
  weakestBloc: string;
  weakestBlocName: string;
  weakestBlocPercentage: number;
}

export interface VoterTransferEntry {
  from: string;   // party name at poll 1
  to: string;     // party name at final poll
  count: number;  // number of voters who made this transfer
  fromTotal: number; // total voters who voted for the from-party at poll 1
  percentage: number; // percentage of from-party voters who made this transfer
}

export interface PostElectionStats {
  partySwings: Array<{
    party: string;
    initialPercentage: number;
    finalPercentage: number;
    swing: number;
  }>;
  blocSwings: BlocSwingData[];
  partyBlocSupport: PartyBlocSupport[];
  voterTransfers?: VoterTransferEntry[];
  biggestTurnoutIncrease?: {
    blocId: string;
    blocName: string;
    initialTurnout: number;
    finalTurnout: number;
    increase: number;
  };
  biggestTurnoutDecrease?: {
    blocId: string;
    blocName: string;
    initialTurnout: number;
    finalTurnout: number;
    decrease: number;
  };
}

export type NewsItemCategory =
  | 'policy' | 'local-election'
  | 'dissolution' | 'withdrawal' | 'leadership' | 'split' | 'merger' | 'formation' | 'coalition'
  | 'polling' | 'trend' | 'event' | 'gaffe' | 'boost' | 'government' | 'drift'
  | 'flavor' | 'story' | 'outcome' | 'ambient';

export interface NewsItem {
  /** Stable identity for React keys and paper assignment. */
  id: string;
  text: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  category?: NewsItemCategory;
  /** The factual basis for the headline — rendered small under it. */
  detail?: string;
  /** Place dateline, e.g. 'PLZEŇ'. */
  dateline?: string;
  /** Outlet assigned when the feed is assembled, so it never reshuffles. */
  paperName?: string;
  paperKey?: string;
  storyId?: string;
  storyTitle?: string;
  storyWeek?: number;
  storyTotalWeeks?: number;
  /** Which player role this item is framed for, when it matters. */
  role?: PlayerRole;
}

// ─── Roles (government / opposition) ─────────────────────────────────────────

export type PlayerRole = 'government' | 'opposition' | 'challenger';

// ─── Developing stories ──────────────────────────────────────────────────────

export type StoryKind =
  | 'crisis' | 'scandal' | 'economy' | 'sport' | 'culture' | 'foreign' | 'disaster' | 'policy';

export interface StoryBeat {
  /** Headline variants. Always present, at least one. */
  headlines: string[];
  /** Preferred by left-leaning outlets (falls back to `headlines`). */
  leftHeadlines?: string[];
  /** Preferred by right-leaning outlets (falls back to `headlines`). */
  rightHeadlines?: string[];
  /** Factual captions rendered under the headline ("the basis"). */
  details?: string[];
  priority?: NewsItem['priority'];
}

export interface StoryChoice extends EventChoice {
  governmentText?: string;
  oppositionText?: string;
  approval?: number;
}

export interface StoryClimax {
  /** Beat index that carries the decision. */
  beat: number;
  event: Event;
  choiceAftermath?: StoryBeat[][];
}

export type PlaceTag = 'port' | 'housing' | 'industry' | 'border';

export interface NewsStoryDefinition {
  id: string;
  /** Short display name used in the feed rail, e.g. 'Border Crisis'. */
  title: string;
  kind: StoryKind;
  role: PlayerRole | 'any';
  countries?: string[];
  modern?: boolean;
  fixedVariables?: Record<string, string>;
  placeTag?: PlaceTag;
  requires?: 'coalition' | 'pivotal-partner' | 'turnout-drop' | 'party-split';
  categories: PoliticalValueKey[];
  /** Variable keys frozen at spawn ({city}, {region}, {company}, …). */
  variables: string[];
  beats: StoryBeat[];
  climax: StoryClimax;
  aftermath: {
    /** Response boost >= 15 */
    strong: StoryBeat[];
    /** Response boost 5..14 */
    moderate: StoryBeat[];
    /** Response boost < 5, or negative */
    soft: StoryBeat[];
  };
}

export interface StoryResolution {
  coalitionOutcome?: 'stayed' | 'walked' | 'collapsed';
  choiceIndex?: number;
  choiceText: string;
  boost: number;
  week: number;
  approvalDelta: number;
  stance: 'strong' | 'moderate' | 'soft';
}

export interface RunningStory {
  /** `${definitionId}#${startWeek}` */
  id: string;
  definitionId: string;
  title: string;
  variables: Record<string, string>;
  startWeek: number;
  endWeek: number;
  beatIndex: number;
  resolved: boolean;
  resolution?: StoryResolution;
  /** Outlets used so far (most recent last), to avoid repeating a masthead. */
  papersUsed: string[];
  /** Every headline this story has published, for the "story so far" panel. */
  coverage: string[];
}

/** Mood signals from the voter simulation, used to weight story spawns. */
export interface AmbientSignals {
  economicAnxiety: number;
  polarization: boolean;
}

export interface DecisionFeedbackSignal {
  label: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface DecisionFeedback {
  week: number;
  kind: 'decision' | 'policy' | 'strategy';
  summary: string;
  signals: DecisionFeedbackSignal[];
}

export interface PendingEventContext {
  source: 'story' | 'crisis' | 'formation' | 'random' | 'faction' | 'coalition';
  storyId?: string;
  storyTitle?: string;
  storyWeek?: number;
  storyTotalWeeks?: number;
  paperName?: string;
  /** Previous coverage of this story, newest last. */
  headlines?: string[];
}

export type GovernmentCollapseReason = 'confidence-lost' | 'government-collapse';

export interface GovernmentCollapse {
  week: number;
  reason: GovernmentCollapseReason;
}

export interface SnapElection {
  calledWeek: number;
  electionWeek: number;
  party: string;
  /** The head of government cited in the announcement. */
  leader: string;
  reason?: 'leadership-challenge' | 'fresh-mandate' | GovernmentCollapseReason;
}

export type CampaignType = 'parliamentary' | 'presidential';

/**
 * Two-round runoff (with optional country spread rule), US Electoral College,
 * single-round nationwide plurality, or Nigeria's qualified plurality with a
 * constitutional state-spread requirement and special second/third elections.
 */
export type PresidentialSystem = 'two-round' | 'electoral-college' | 'plurality' | 'plurality-spread';

export interface PresidentialResultRow {
  candidateId: number;
  party: string;
  leader: string;
  colour: string;
  isPlayer: boolean;
  votes: number;
  percentage: number;
  /** Electoral votes won in a US presidential general election round. */
  electoralVotes?: number;
  /** States carried (or state delegations won in a contingent election). */
  statesWon?: number;
}

/** Local district tally beneath a presidential map unit (state, region etc.). */
export interface PresidentialDistrictBreakdown {
  districtId: string;
  /** Human-readable local district name when the config provides one. */
  districtName?: string;
  /** Presidential map/projection unit key this district belongs to. */
  unitKey: string;
  /** Candidate id string -> projected local votes. */
  votes: Record<string, number>;
  /** Candidate id string -> local vote share (0–100). */
  shares: Record<string, number>;
  totalVotes: number;
  leaderId: number | null;
  runnerUpId?: number | null;
}

export interface PresidentialRegionBreakdown {
  /** Region name -> winning candidate ID. */
  leaders: Record<string, number>;
  /** Region name -> candidate ID -> projected share (0–100). */
  shares: Record<string, Record<string, number>>;
  /** Optional local district tallies beneath the regional units. */
  districts?: PresidentialDistrictBreakdown[];
}

export interface PresidentialStateBreakdown {
  /** Electoral votes in the general election, or state delegations in a contingent election. */
  unit: 'electoral-votes' | 'state-delegations';
  /** State district ID -> winning candidate ID. */
  leaders: Record<string, number>;
  /** State district ID -> candidate ID -> projected share (0–100). */
  shares: Record<string, Record<string, number>>;
  /** State district ID -> electoral votes at stake in that state. */
  electoralVotes: Record<string, number>;
  /** Candidate ID string -> units won (electoral votes or state delegations). */
  totals: Record<string, number>;
  totalUnits: number;
  majorityUnits: number;
  /** Candidate id -> electoral votes won in each state (Maine and Nebraska split by district). */
  electoralVoteAllocations?: Record<string, Record<string, number>>;
  /** Optional local district tallies beneath the state units. */
  districts?: PresidentialDistrictBreakdown[];
}

/** Live presidential map projection derived from simulated district/state voter tallies. */
export interface PresidentialProjection {
  regions?: PresidentialRegionBreakdown;
  states?: PresidentialStateBreakdown;
}

export interface PresidentialTransferEntry {
  /** First-round candidate id, or null for voters who did not vote in round one. */
  fromCandidateId: number | null;
  /** Runoff candidate id, or null for voters who did not vote in the runoff. */
  toCandidateId: number | null;
  /** Number of voters making this choice. */
  count: number;
}

export interface PresidentialRoundResult {
  round: 1 | 2 | 3;
  results: PresidentialResultRow[];
  regions?: PresidentialRegionBreakdown;
  states?: PresidentialStateBreakdown;
  /** Optional voter-flow matrix for a simulated runoff or second election (round 2+). */
  transfers?: PresidentialTransferEntry[];
}

export interface PresidentialWithdrawalEndorsement {
  candidateId: number;
  party: string;
  leader: string;
}

export interface PresidentialWithdrawal {
  candidateId: number;
  party: string;
  leader: string;
  colour: string;
  week: number;
  voteShare: number;
  lowPolls?: number;
  isPlayer?: boolean;
  endorsement?: PresidentialWithdrawalEndorsement;
}

export interface PresidentialElectionState {
  /** Defaults to the country's system for legacy saves. */
  system?: PresidentialSystem;
  firstRound: PresidentialRoundResult;
  secondRound?: PresidentialRoundResult;
  /**
   * Nigeria's section 134(5) third election: held only when neither candidate
   * met the majority-plus-spread test in the second election. Decided by a
   * simple majority of votes cast.
   */
  thirdRound?: PresidentialRoundResult;
  winnerId: number;
  finalistIds?: [number, number];
  runoff: boolean;
}

/**
 * Seat totals from the election that formed the current term, kept so the next
 * election can show each party's seat swing against the last election.
 */
export interface PreviousElection {
  /** Seats won at the previous election by party name (including zero-seat contestants). */
  seatsByParty: Record<string, number>;
  /** Every party that contested the previous election. */
  parties: string[];
  mode: Exclude<ElectionMode, 'national-pr'>;
  term?: number;
  /** Party holding each district seat in the sitting parliament, keyed by district ID. */
  districtHolders?: Record<string, string>;
}

/**
 * Baseline parliament shown by the Parliament graph during a campaign.
 *
 * Terms after the first record the previous election result. The first term
 * has no real prior election in the simulation, so it snapshots the opening
 * poll's allocation (district seats, or a 100-dot largest-remainder vote-share diagram of the opening national vote) as a documented baseline.
 * Party names keep this stable across candidate-ID and roster changes.
 */
export interface SittingParliament {
  /** Seats held by party name at the baseline. */
  seatsByParty: Record<string, number>;
  /** Vote shares by party name at the baseline, when recorded. */
  sharesByParty?: Record<string, number>;
  parties?: string[];
  totalSeats: number;
  mode: ElectionMode;
  term?: number;
  /** True when term 1 has no prior election and the opening poll is used. */
  openingBaseline?: boolean;
  /** Party holding each district seat at the baseline, keyed by district ID. */
  districtHolders?: Record<string, string>;
}

export interface GameState {
  olderPolls?: Pick<PollingSnapshot, 'week' | 'approval' | 'percentages'>[];
  elections?: import('./legacy').ArchivedElection[];
  politicalEvents?: import('./legacy').PoliticalEvent[];
  country: string;
  countryData: Country;
  blocAnchors?: BlocAnchors;
  blocReferences?: BlocReferences;
  partyList: string;
  candidates: Candidate[];
  playerCandidate: Candidate | null;
  currentPoll: number;
  totalPolls: number;
  /** Earlier election deadline for this term, when called. */
  snapElection?: SnapElection;
  lastMandateCallWeek?: number; // campaign-wide week, including across terms
  pollResults: PollResult[];
  previousPollResults: Record<string, number>;
  initialPollResults: Record<string, number>;
  politicalNews: NewsItem[];
  playerEventNews: string[];
  votingData: number[][];
  pendingParties?: any[];
  coalitionState?: CoalitionState;
  incumbentGovernment?: string[];
  incumbentCabinet?: Record<string, string[]>;
  governmentMandate?: Record<string, number>; // vote shares that established the current mandate
  coalitionTension?: Record<string, number>;
  confidenceSupport?: string[]; // parties that back the government without cabinet posts
  campaignTerm?: number;
  completedCampaignWeeks?: number;
  governmentTenures?: GovernmentTenure[];
  plannedLeaderRetirement?: { partyId: number; leader: string };
  localElections?: LocalElectionsState;
  electoralSystem?: ElectoralSystemState;
  /** Parliamentary election (existing modes) or a standalone presidential contest. */
  campaignType?: CampaignType;
  /** Result snapshot for a presidential campaign. */
  presidential?: PresidentialElectionState;
  /** Live presidential state/region projection derived from simulated voter tallies. */
  presidentialProjection?: PresidentialProjection;
  /** Presidential candidates who withdrew during the campaign. */
  presidentialWithdrawals?: PresidentialWithdrawal[];
  districtResults?: DistrictElectionResult;
  /** Previous election's seat totals, for the next election's seat swing. */
  previousElection?: PreviousElection;
  /** Sitting parliament baseline for the Parliament graph during a campaign. */
  sittingParliament?: SittingParliament;
  phase: 'setup' | 'party-selection' | 'partyMerging' | 'player-selection' | 'campaign' | 'results' | 'coalition';
  pollingHistory: PollingSnapshot[];
  pastPollingTerms?: { polls: PollingSnapshot[]; blocs?: BlocStatistics[][]; term?: number; startWeek?: number }[];
  activeTrend: ActiveTrend[];
  trendHistory: ActiveTrend[];
  nextTrendPoll: number | null;
  /**
   * Accumulated direction of the public mood, per axis. Trends that agree with
   * the established direction are much more likely to spawn; this turns the
   * mood from a mean-zero random walk into a one-way shift parties must chase.
   */
  trendMomentum?: Partial<Record<PoliticalValueKey, number>>;
  /** National axis values at campaign launch, for the "public mood has moved" readout. */
  initialMoodValues?: PoliticalValues;
  /** Real-world conditions (0–100) anchoring governing approval and record. */
  fundamentals?: Fundamentals;
  previousFundamentals?: Fundamentals;
  /** Optional weekly modifiers to fundamentals (groundwork for future economic sliders). */
  fundamentalsModifiers?: FundamentalsModifiers;
  /** Active governing priority stance shaping fundamentals & coalition dynamics (8.5b). */
  governingPriority?: GoverningPriority;
  /** Polls remaining before an opposition player can table another no-confidence motion. */
  noConfidenceCooldown?: number;
  /** Active localized utility/turnout effects keyed by region/nation name -> party name. */
  regionalEffects?: Record<string, Record<string, RegionalEffect>>;
  /** Active regional ground-game focus chosen by the player (8.5a). */
  regionalFocus?: RegionalFocusState | null;
  /** Active national agenda salience push chosen by the player (8.5a). */
  agendaCampaign?: AgendaCampaign | null;
  /** Polls remaining before the player can launch another agenda push. */
  agendaCooldown?: number;
  /** Active contrast/attack campaign targeting a rival party (8.5a). */
  contrastCampaign?: ContrastCampaign | null;
  /** Polls remaining before the player can launch another contrast campaign. */
  contrastCooldown?: number;
  blocStats?: BlocStatistics[];
  unaffiliatedVoters?: VoterGroupStatistics;
  previousBlocStats?: BlocStatistics[];
  initialBlocStats?: BlocStatistics[];
  blocStatsHistory?: BlocStatistics[][];
  postElectionStats?: PostElectionStats;
  eventVariables?: any | null;
  targetedBlocId?: string | null;
  targetingStartWeek?: number | null;
  /** How many polls have elapsed while this bloc is actively targeted. Resets to 0 when targeting stops. */
  targetingWeeksActive?: number;
  /** Policy commitment scheduled to publish at the next poll. */
  pendingPolicyId?: string;
  pendingAiPolicies?: PendingAiPolicy[];
  /** Polls remaining before the player can schedule another policy. */
  policyCooldown?: number;
  /** Optional custom event queued for the player, e.g. a leadership crisis */
  pendingPlayerEvent?: Event | null;
  /** Where the queued event came from, plus its developing-story context. */
  pendingEventContext?: PendingEventContext | null;
  /**
   * Week the last standalone deck decision was offered. Story climaxes do not
   * touch this, so the generic deck keeps its own cadence underneath the arcs.
   */
  lastEventWeek?: number;
  /** Last answered decision, independent of the standalone event interval. */
  lastDecisionWeek?: number;
  /** Transient receipt shown right after answering a decision or scheduling a policy; cleared next poll. */
  lastDecisionFeedback?: DecisionFeedback;
  /** Titles of deck events used recently (decisions and quiet-week coverage). */
  recentEventTitles?: string[];
  /** Rich news items (event outcomes) to publish in the next weekly feed. */
  pendingNews?: NewsItem[];
  /** Developing stories currently running. */
  activeStories?: RunningStory[];
  recentPartySplit?: { week: number; parent: string; parties: string[] };
  playerPartyPolitics?: PlayerPartyPolitics;
  /** Week the next story should spawn. */
  nextStoryPoll?: number | null;
  /** Recently run story definition ids, most recent first. */
  recentStoryIds?: string[];
  recentStoryPlaces?: string[];
  /** Approval of the government of the day, 0–100. */
  governmentApproval?: number;
  /** Previous week's approval, for the ▲▼ delta. */
  previousApproval?: number;
  /** Approval points charged to political turmoil this poll, including player decisions. */
  governmentShockThisWeek?: number;
  /** Mandate share used by confidence checks: seat share in district modes, vote share otherwise. */
  governmentVoteShare?: number;
  lowConfidencePolls?: number;
  governmentCollapse?: GovernmentCollapse;
  /** Polls since the current government took office (current mandate clock; used by snap elections). */
  weeksInGovernment?: number;
  /** Continuous polls the current lead party has held office across consecutive terms (for multi-term wear). */
  consecutiveLeadWeeks?: number;
  /** Continuous weeks each current cabinet party has held office (for per-party coalition wear). */
  cabinetTenureWeeks?: Record<string, number>;
  /** Remaining weeks (0..2) of a brief post-election bounce for a crisis-free returning lead party. */
  returningGovernmentBounce?: number;
}

export interface CoalitionOffer {
  partnerId: number;
  positions: string[];
  final: boolean;
}

export interface CoalitionReview {
  offer: CoalitionOffer;
  outcome: 'accepted' | 'declined' | 'offer';
  detail: string;
  revealAt: number;
}

export interface CoalitionState {
  coalitionPartners: Candidate[];
  currentCoalitionPercentage: number;
  availablePartners: Candidate[];
  cabinetAllocations: Record<string, string[]>;
  isPlayerLead: boolean;
  negotiationPhase: 'partner-selection' | 'reviewing' | 'mandate-failed' | 'complete';
  attemptingPartyIndex: number;
  minorityMandate?: boolean;
  openingElection?: boolean;
  approaches: number;
  headlines: NewsItem[];
  offer?: CoalitionOffer;
  review?: CoalitionReview;
}

export interface CabinetPosition {
  importance: number;
  max_slots: number;
  description: string;
}

export const VALUES = [
  "prog_cons",
  "nat_glob",
  "env_eco",
  "soc_cap",
  "pac_mil",
  "auth_ana",
  "rel_sec"
] as const;

export const CABINET_POSITIONS: Record<string, CabinetPosition> = {
  "Deputy Prime Minister": { importance: 35, max_slots: 1, description: "Second-in-command of the government" },
  "Finance": { importance: 28, max_slots: 1, description: "Controls economic policy and budget" },
  "Foreign": { importance: 27, max_slots: 1, description: "Leads international relations and diplomacy" },
  "Defence": { importance: 20, max_slots: 1, description: "Oversees military and national security" },
  "Interior": { importance: 20, max_slots: 1, description: "Manages domestic security and law enforcement" },
  "Health": { importance: 15, max_slots: 1, description: "Oversees healthcare system and public health" },
  "Education": { importance: 15, max_slots: 1, description: "Manages education policy and schools" },
  "Environment": { importance: 15, max_slots: 1, description: "Handles environmental policy and climate action" },
  "Justice": { importance: 15, max_slots: 1, description: "Oversees legal system and courts" },
  "Transport": { importance: 12, max_slots: 1, description: "Manages transportation infrastructure" },
  "Agriculture": { importance: 12, max_slots: 1, description: "Manages farming, food production, and rural affairs" },
  "Energy": { importance: 12, max_slots: 1, description: "Oversees energy production and grid management" },
  "Labour": { importance: 12, max_slots: 1, description: "Oversees employment, labor rights, and workforce policy" },
  "Housing": { importance: 10, max_slots: 1, description: "Manages housing development and urban planning" },
  "Culture": { importance: 8, max_slots: 1, description: "Responsible for arts, culture, and national heritage" },
  "Technology": { importance: 8, max_slots: 1, description: "Oversees research, development, and digital innovation" },
  "Junior Ministers": { importance: 5, max_slots: 8, description: "Supporting ministerial roles" },
};

// Game configuration constants
export const DEBUG = false;
export const TOO_FAR_DISTANCE = 140; // ideological alienation reference scale
export const BASE_PARTICIPATION = 0.80; // default civic turnout ceiling before ideological apathy/mobilization
export const VOTE_MANDATE = false;
// A party/coalition needs a strict majority of the vote share; exactly 50% is not a majority.
export const MAJORITY_THRESHOLD = 50;
export const EVENT_EFFECT_MULTIPLIER = 0.8;

export const EVENT_DRIFT_WEEKS = 4; // Event and policy ideology shifts spread over four polls
// Voting behaviour configuration
// Enable probabilistic choice via softmax; when false, deterministic max-utility is used
export const PROBABILISTIC_VOTING = true;
// Softmax temperature (beta): higher => crisper choices, lower => smoother
export const SOFTMAX_BETA = 0.0008;
// Loyalty bonus added to utility when voter sticks with previous choice
export const LOYALTY_UTILITY = 1200; // 800 is roughly equivalent to a candidate being 11 units closer on all 7 ideologies than they actually are

// ── Standing (popularity) ────────────────────────────────────────────────────
// `Candidate.base_utility_modifier` is the party's standing: a signed utility
// offset earned by decisions, scandals and governing record. It used to be fed
// in units so small (boost / 12, ~1 point) that a decision moved the vote share
// by 0.1 pp — inside the weekly noise. Calibration on the live model (25 polls
// averaged) is roughly 350 utility per percentage point of vote share:
//   +300 → +1.1 pp, +400 → +1.5 pp, +600 → +2.2 pp, +900 → +3.2 pp,
//   −300 → −1.1 pp, −600 → −2.0 pp.
// So one strong decision is worth about a point and a half, and fades over a
// quarter rather than vanishing before the vote is counted.
/** Utility per point of choice `boost` (boost 18 → ~400 utility ≈ +1.4 pp). */
export const EVENT_BOOST_TO_UTILITY = 22;
/** Hard ceiling on standing, in utility (±1200 ≈ ±4 pp). */
export const STANDING_CLAMP = 1200;
/** Standing decays geometrically each poll (half-life ≈ 9.5 weeks). */
export const STANDING_DECAY = 0.93;
/** Below this, standing snaps to zero. */
export const STANDING_FLOOR = 8;
/** Multiplier applied to per-poll political dynamics (fatigue, momentum, noise). */
export const POLITICAL_DYNAMICS_UTILITY_SCALE = 20;
/** Utility per point of a party-trend scandal/boost per week. */
export const TREND_UTILITY_SCALE = 18;
/** Opposition pressure applied to each government party, per point of boost. */
export const ROLE_PRESSURE_UTILITY = 10;
/** Credit a governing party shares with its coalition partners, per point of boost. */
export const ROLE_CREDIT_UTILITY = 6;
/** Standing granted to a new leader after a change. */
export const LEADER_RESET_UTILITY = 80;
/** Utility per percentage point, for displaying standing as an estimated vote effect. */
export const STANDING_PER_POINT = 350;

// ── Public mood (trend momentum) ─────────────────────────────────────────────
/** Shift ranges are multiplied by this (a modest increase in trend strength). */
export const TREND_MAGNITUDE_SCALE = 1.2;
/** Per-poll decay of the accumulated mood direction. */
export const TREND_MOMENTUM_DECAY = 0.94;
/** Spawn weight for a trend that agrees with the established mood. */
export const TREND_MOMENTUM_ALIGN_WEIGHT = 1.9;
/** Spawn weight for a trend that pushes against it. */
export const TREND_MOMENTUM_OPPOSE_WEIGHT = 0.6;
/** Cap on accumulated momentum per axis. */
export const TREND_MOMENTUM_MAX = 8;
/** Divider converting a party's distance from the public mood into drift probability. */
export const ADAPTATION_MISMATCH_DIVISOR = 400;

// ── Party life cycle ─────────────────────────────────────────────────────────
/** A bloc is "under-represented" below this leading-party share, which can spawn a new party. */
export const NEW_PARTY_MAX_LEADING_SHARE = 24;
export const NEW_PARTY_NASCENT_PENALTY = 14500;
/** A bloc with turnout below this can also spawn a new party (kept low; turnout is usually 0.6–0.9). */
export const NEW_PARTY_MIN_TURNOUT = 0.55;
/** Wing displacement on the fracture axis when a party splits. */
export const SPLIT_WING_OFFSET_MIN = 12;
export const SPLIT_WING_OFFSET_MAX = 24;
/** Noise on the non-fracture axes, so the two wings differ on one issue only. */
export const SPLIT_OTHER_AXIS_NOISE = 5;
/** Weeks of polling history used to judge whether a party is in decline. */
export const SPLIT_TREND_WINDOW = 4;
/** Applied to each split roll after its size, decline and collapse adjustments. */
export const SPLIT_CHANCE_MULTIPLIER = 0.65;
/** Fallback chance an AI absorption keeps the surviving party's name instead of a generated one. */
export const MERGER_KEEP_NAME_CHANCE = 0.75;
/** Longest generated party name (existing names run 3–40 characters, averaging 16). */
export const PARTY_NAME_MAX_LENGTH = 36;

// ── Developing stories ───────────────────────────────────────────────────────
/** How many stories may run at the same time. */
export const MAX_ACTIVE_STORIES = 2;
/** Gap (in weeks) between story spawns: breathing room between plot lines. */
export const STORY_INTERVAL_MIN = 3;
export const STORY_INTERVAL_MAX = 6;
/** First story spawns this early so a campaign opens with a running story. */
export const STORY_FIRST_WEEK = 2;
/** Headlines per story per week. */
export const MAX_STORY_ITEMS_PER_WEEK = 2;
/** Total feed length. */
export const UNAFFILIATED_ANALYSIS_ID = 'unaffiliated-voters';

export const MAX_FEED_ITEMS = 5;

// ── Event cadence ────────────────────────────────────────────────────────────
/**
 * Minimum weeks between standalone deck events. Only a standalone event resets
 * this timer — a story climax does not push it back — so the 299-event deck runs
 * on its own rhythm underneath the developing stories instead of being squeezed
 * out by them.
 */
export const STANDALONE_EVENT_INTERVAL = 3;
/** Chance a standalone deck event fires once the interval has elapsed. */
export const STANDALONE_EVENT_CHANCE = 0.45;
/**
 * Chance a week with no decision still runs a deck event as coverage only. Keeps
 * the 299-event deck visible between story arcs without adding another modal.
 */
export const AMBIENT_EVENT_CHANCE = 0.7;
/** How many recently used event titles are remembered to avoid repeats. */
export const EVENT_TITLE_MEMORY = 30;

// ── Government approval ──────────────────────────────────────────────────────
export const APPROVAL_START = 55;
export const APPROVAL_MIN = 5;
export const APPROVAL_MAX = 95;

// Optional persistent electorate structure for generating once at game start
export interface Electorate {
  votingData: number[][];
  lastChoices: number[]; // -1 if never voted yet
  blocIndex?: number[];  // optional: per-voter bloc assignment (index into country.blocs)
}

export type PoliticalValueKey = keyof PoliticalValues;


// increase loyalty to fix the wild swings, test australia. currently want to add an option to form coalition at the very start, as an event option?
