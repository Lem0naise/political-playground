import type {
  BlocStatistics,
  Candidate,
  Country,
  GameState,
  PollResult,
  PresidentialDistrictBreakdown,
  PresidentialElectionState,
  PresidentialProjection,
  PresidentialRegionBreakdown,
  PresidentialResultRow,
  PresidentialRoundResult,
  PresidentialStateBreakdown,
  PresidentialSystem,
  PresidentialTransferEntry,
  RegionalEffect,
} from '@/types/game';
import type { CountryDistricts, DistrictDefinition, DistrictTally, PresidentialFirstRoundRule, PresidentialSpreadRule } from '@/types/districts';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { cloneCandidate, conductPoll, getEngineState } from '@/lib/gameEngine';
import {
  districtAllowsParty,
  getCountryDistricts,
  getPresidentialDistrictConfig,
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialUnitCount,
  type PresidentialMapUnit,
} from '@/lib/districts';

export {
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialUnitCount,
  type PresidentialMapUnit,
} from '@/lib/districts';
import { displayCountryName } from '@/lib/resultsAtlas';

/** Countries currently offering the standalone presidential campaign type. */
export const PRESIDENTIAL_COUNTRIES = ['FRANCE', 'USA', 'BRAZIL', 'TURKEY', 'POLAND', 'ARGENTINA', 'INDONESIA', 'KENYA', 'MEXICO', 'SOUTH KOREA', 'TAIWAN', 'CHILE', 'FINLAND', 'PORTUGAL', 'CZECHIA', 'NIGERIA', 'COLOMBIA', 'EGYPT', 'AUSTRIA', 'UKRAINE', 'IRELAND', 'SINGAPORE', 'RUSSIA', 'URUGUAY', 'IRAN', 'SORDLAND'] as const;

const PRESIDENTIAL_SYSTEMS: Record<string, PresidentialSystem> = {
  FRANCE: 'two-round',
  USA: 'electoral-college',
  POLAND: 'two-round',
  BRAZIL: 'two-round',
  ARGENTINA: 'two-round',
  INDONESIA: 'two-round',
  KENYA: 'two-round',
  TURKEY: 'two-round',
  MEXICO: 'plurality',
  'SOUTH KOREA': 'plurality',
  TAIWAN: 'plurality',
  CHILE: 'two-round',
  FINLAND: 'two-round',
  PORTUGAL: 'two-round',
  CZECHIA: 'two-round',
  NIGERIA: 'plurality-spread',
  COLOMBIA: 'two-round',
  EGYPT: 'two-round',
  AUSTRIA: 'two-round',
  UKRAINE: 'two-round',
  SINGAPORE: 'plurality',
  RUSSIA: 'two-round',
  URUGUAY: 'two-round',
  IRAN: 'two-round',
  SORDLAND: 'plurality',
};

/**
 * The US Electoral College: 435 House seats allocated by the 2020 Census
 * apportionment plus two Senate seats per state, plus the District of
 * Columbia's three electoral votes (one House seat + two Senate seats). The
 * territories are excluded, so the total is 538 and 270 are needed for a
 * majority.
 */
export const US_ELECTORAL_COLLEGE_TOTAL = 538;
export const US_ELECTORAL_COLLEGE_MAJORITY = 270;

export function supportsPresidentialCampaign(country: string): boolean {
  return (PRESIDENTIAL_COUNTRIES as readonly string[]).includes(country);
}

export function isPresidentialCampaign(state: Pick<GameState, 'campaignType'>): boolean {
  return state.campaignType === 'presidential';
}

export function presidentialSystemForCountry(country: string): PresidentialSystem {
  return PRESIDENTIAL_SYSTEMS[country] ?? 'two-round';
}

export function presidentialSystemForResult(
  presidential: Pick<PresidentialElectionState, 'system'> | undefined,
  country: string,
): PresidentialSystem {
  return presidential?.system ?? presidentialSystemForCountry(country);
}

export interface PresidentialSpreadInfo {
  thresholdPercent: number;
  minRegions: number;
  totalRegions: number;
  unitOne: string;
  unitMany: string;
  /** Scope phrase used in condition copy, e.g. "state and FCT units". */
  scopeText: string;
  /** Full first-round condition, e.g. "more than 50% ... and at least 20% ...". */
  conditionText: string;
  /** Compact form for setup summaries. */
  shortText: string;
}

function formatPresidentialPercent(value: number): string {
  if (!Number.isFinite(value)) return '0%';
  return `${Number.isInteger(value) ? value : Number(value.toFixed(2))}%`;
}

function formatPresidentialNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return `${Number.isInteger(value) ? value : Number(value.toFixed(2))}`;
}

const SPREAD_STATE_MAJORITY_EPSILON = 1e-9;

/**
 * Count presidential units in which a candidate has a strict majority of the
 * votes cast (more than half, not merely a plurality). Used by Nigeria's
 * section 134(3)(b) rule selecting the second-election challenger among the
 * remaining candidates with "a majority of votes in the highest number of
 * States". Units with invalid/missing shares do not count.
 */
export function presidentialStateMajorityCount(
  regions: Pick<PresidentialRegionBreakdown, 'leaders' | 'shares'> | undefined,
  candidateId: number,
): number {
  if (!regions) return 0;
  const keys = new Set([...Object.keys(regions.leaders ?? {}), ...Object.keys(regions.shares ?? {})]);
  let count = 0;
  for (const key of keys) {
    const share = regions.shares?.[key]?.[String(candidateId)];
    if (typeof share === 'number' && Number.isFinite(share) && share > 50 + SPREAD_STATE_MAJORITY_EPSILON) count += 1;
  }
  return count;
}

export interface PresidentialSecondElectionSelection {
  firstId: number;
  secondId: number;
  firstStateMajorities: number;
  secondStateMajorities: number;
}

/**
 * Choose the two candidates for Nigeria's second election under section
 * 134(3): (a) the candidate with the highest number of votes cast in the first
 * election; and (b) among the remaining candidates, the one with a majority of
 * votes in the highest number of states, breaking a tie on state majorities by
 * highest total votes at the first election. The game's final deterministic
 * fallback is the lower candidate ID (documented simplification; INEC
 * Regulation 70 would order a fresh election for an exact vote tie).
 */
export function selectPresidentialSecondElectionCandidates(
  results: readonly Pick<PresidentialResultRow, 'candidateId' | 'percentage' | 'votes'>[],
  regions: Pick<PresidentialRegionBreakdown, 'leaders' | 'shares'> | undefined,
): PresidentialSecondElectionSelection | undefined {
  if (results.length < 2) return undefined;
  const byVotes = (a: Pick<PresidentialResultRow, 'candidateId' | 'percentage' | 'votes'>, b: typeof a) =>
    b.votes - a.votes
    || (Number.isFinite(b.percentage) && Number.isFinite(a.percentage) ? b.percentage - a.percentage : 0)
    || a.candidateId - b.candidateId;
  const sorted = [...results].sort(byVotes);
  const first = sorted[0];
  if (results.length === 2) {
    const second = sorted[1];
    return {
      firstId: first.candidateId,
      secondId: second.candidateId,
      firstStateMajorities: presidentialStateMajorityCount(regions, first.candidateId),
      secondStateMajorities: presidentialStateMajorityCount(regions, second.candidateId),
    };
  }
  const remaining = sorted.slice(1).map(row => ({
    row,
    stateMajorities: presidentialStateMajorityCount(regions, row.candidateId),
  })).sort((a, b) =>
    b.stateMajorities - a.stateMajorities
    || byVotes(a.row, b.row));
  const challenger = remaining[0]?.row;
  if (!challenger) return undefined;
  return {
    firstId: first.candidateId,
    secondId: challenger.candidateId,
    firstStateMajorities: presidentialStateMajorityCount(regions, first.candidateId),
    secondStateMajorities: remaining[0].stateMajorities,
  };
}

/** Strict majority of votes cast among the supplied first-election results. */
function hasMajorityOfVotesCast(candidateId: number, results: readonly Pick<PresidentialResultRow, 'candidateId' | 'votes'>[]): boolean {
  const total = results.reduce((sum, row) => sum + (Number.isFinite(row.votes) && row.votes > 0 ? row.votes : 0), 0);
  if (total <= 0) return false;
  const votes = results.find(row => row.candidateId === candidateId)?.votes ?? 0;
  return votes * 2 > total;
}

export interface PresidentialFirstRoundInfo {
  outrightPercent: number;
  minimumPercent?: number;
  leadPercent?: number;
  /** True when a country-specific rule is configured instead of the generic >50% majority. */
  custom: boolean;
  /** Full first-round condition, e.g. "more than 45% ... or at least 40% ...". */
  conditionText: string;
  /** Compact form for setup summaries. */
  shortText: string;
}

/**
 * Resolve a country's first-round presidential win rule. Omitted config keeps
 * the generic rule: strictly more than 50% of the national vote wins round one.
 */
export function presidentialFirstRoundInfo(
  config: Pick<CountryDistricts, 'presidentialFirstRound'> | undefined,
): PresidentialFirstRoundInfo {
  const rule = config?.presidentialFirstRound;
  const outrightPercent = rule?.outrightPercent ?? MAJORITY_THRESHOLD;
  if (!rule) {
    return {
      outrightPercent,
      custom: false,
      conditionText: `more than ${formatPresidentialPercent(outrightPercent)}% of valid affirmative votes`,
      shortText: `>${formatPresidentialPercent(outrightPercent)}%`,
    };
  }
  if (rule.minimumPercent !== undefined && rule.leadPercent !== undefined) {
    const minimumPercent = rule.minimumPercent;
    const leadPercent = rule.leadPercent;
    return {
      outrightPercent,
      minimumPercent,
      leadPercent,
      custom: true,
      conditionText: `more than ${formatPresidentialPercent(outrightPercent)}% of valid affirmative votes, or at least ${formatPresidentialPercent(minimumPercent)}% with a lead of more than ${formatPresidentialNumber(leadPercent)} percentage points over the runner-up`,
      shortText: `>${formatPresidentialPercent(outrightPercent)}% or ≥${formatPresidentialPercent(minimumPercent)}% with >${formatPresidentialNumber(leadPercent)} pt lead`,
    };
  }
  return {
    outrightPercent,
    custom: true,
    conditionText: `more than ${formatPresidentialPercent(outrightPercent)}% of valid affirmative votes`,
    shortText: `>${formatPresidentialPercent(outrightPercent)}%`,
  };
}

export function presidentialFirstRoundInfoForCountry(country: string): PresidentialFirstRoundInfo {
  return presidentialFirstRoundInfo(getCountryDistricts(country));
}

export interface PresidentialFirstRoundStatus {
  met: boolean;
  outright: boolean;
  leadQualified: boolean;
  /** Percentage-point margin over the runner-up. */
  lead: number;
}

const FIRST_ROUND_EPSILON = 1e-9;

/**
 * Evaluate a candidate's first-round win condition against the runner-up.
 * The outright share is strictly greater than its threshold; the fallback
 * minimum share is inclusive and its required lead is strictly greater.
 * Missing blank/null ballot rows are not modelled: percentages are already
 * shares of valid affirmative candidate votes.
 */
export function presidentialFirstRoundStatus(
  percentage: number,
  runnerUpPercentage: number | undefined,
  rule: PresidentialFirstRoundRule | undefined,
): PresidentialFirstRoundStatus {
  const share = Number.isFinite(percentage) ? percentage : 0;
  const hasRunnerUp = typeof runnerUpPercentage === 'number' && Number.isFinite(runnerUpPercentage);
  const runnerUp = hasRunnerUp ? runnerUpPercentage : 0;
  const lead = hasRunnerUp ? share - runnerUp : 0;
  const outright = share > (rule?.outrightPercent ?? MAJORITY_THRESHOLD) + FIRST_ROUND_EPSILON;
  const hasLeadRule = rule?.minimumPercent !== undefined && rule?.leadPercent !== undefined;
  const leadQualified = hasRunnerUp && hasLeadRule
    && share + FIRST_ROUND_EPSILON >= rule!.minimumPercent!
    && lead > rule!.leadPercent! + FIRST_ROUND_EPSILON;
  return { met: outright || leadQualified, outright, leadQualified, lead };
}

/** Human-readable spread-rule copy for any country configured with presidentialSpread. */
export function presidentialSpreadInfo(config: CountryDistricts | undefined): PresidentialSpreadInfo | undefined {
  const rule = config?.presidentialSpread;
  if (!config || !rule) return undefined;
  const labels = config.presidentialUnitLabels ?? { one: 'region', many: 'regions' };
  const totalRegions = presidentialUnitCount(config);
  const threshold = formatPresidentialPercent(rule.thresholdPercent);
  const highestNationalVotes = rule.nationalRule === 'highest';
  const scopeUnits = rule.scopeLabel?.trim() || labels.many;
  const scope = totalRegions > 0
    ? `${rule.minRegions} of ${totalRegions} ${scopeUnits}${rule.minRegions * 2 > totalRegions ? ' (more than half)' : ''}`
    : `${rule.minRegions} ${scopeUnits}`;
  if (highestNationalVotes) {
    return {
      thresholdPercent: rule.thresholdPercent,
      minRegions: rule.minRegions,
      totalRegions,
      unitOne: labels.one,
      unitMany: labels.many,
      scopeText: scopeUnits,
      conditionText: `the highest number of votes cast nationally (a majority of votes cast if there are only two candidates) and at least ${threshold} of the votes cast in at least ${scope}`,
      shortText: `highest votes + ≥${threshold} in ${rule.minRegions} of ${totalRegions || '?'} ${labels.many}`,
    };
  }
  return {
    thresholdPercent: rule.thresholdPercent,
    minRegions: rule.minRegions,
    totalRegions,
    unitOne: labels.one,
    unitMany: labels.many,
    scopeText: scopeUnits,
    conditionText: `more than ${MAJORITY_THRESHOLD}% of the national vote and at least ${threshold} in at least ${scope}`,
    shortText: `>${MAJORITY_THRESHOLD}% national and ≥${threshold} in ${rule.minRegions}+ ${labels.many}`,
  };
}

export function presidentialSpreadInfoForCountry(country: string): PresidentialSpreadInfo | undefined {
  return presidentialSpreadInfo(getCountryDistricts(country));
}

export interface PresidentialSpreadStatus {
  met: boolean;
  qualifyingRegions: number;
  totalRegions: number;
}

/**
 * Evaluate a presidential spread rule for one candidate's regional breakdown.
 * The per-region share threshold is inclusive (>= thresholdPercent); tiny
 * floating-point rounding is tolerated so an exact boundary such as 20% counts.
 */
export function presidentialSpreadStatus(
  regions: Pick<PresidentialRegionBreakdown, 'leaders' | 'shares'> | undefined,
  candidateId: number,
  rule: Pick<PresidentialSpreadRule, 'thresholdPercent' | 'minRegions'>,
): PresidentialSpreadStatus {
  if (!regions) return { met: false, qualifyingRegions: 0, totalRegions: 0 };
  const keys = new Set([...Object.keys(regions.leaders ?? {}), ...Object.keys(regions.shares ?? {})]);
  let qualifyingRegions = 0;
  for (const key of keys) {
    const share = regions.shares?.[key]?.[String(candidateId)];
    if (typeof share === 'number' && Number.isFinite(share) && share + 1e-9 >= rule.thresholdPercent) {
      qualifyingRegions += 1;
    }
  }
  return {
    met: qualifyingRegions >= rule.minRegions,
    qualifyingRegions,
    totalRegions: keys.size,
  };
}

function usaElectoralVoteInfo(config: CountryDistricts): {
  total: number;
  majority: number;
  byDistrict: Map<string, number>;
} {
  const houseByDistrict = new Map<string, number>();
  for (const group of config.groups) {
    for (const districtId of group.districtIds) {
      houseByDistrict.set(districtId, (houseByDistrict.get(districtId) ?? 0) + group.seats);
    }
  }
  const byDistrict = new Map(config.districts.map(district => [
    district.id,
    (houseByDistrict.get(district.id) ?? 0) + 2,
  ]));
  const total = [...byDistrict.values()].reduce((sum, value) => sum + value, 0);
  return { total, majority: Math.floor(total / 2) + 1, byDistrict };
}

export function usElectoralCollegeSummary(): { total: number; majority: number } {
  const config = getCountryDistricts('USA');
  if (!config) {
    return { total: US_ELECTORAL_COLLEGE_TOTAL, majority: US_ELECTORAL_COLLEGE_MAJORITY };
  }
  const { total, majority } = usaElectoralVoteInfo(config);
  return { total, majority };
}

export function presidentialCampaignSummary(country: string): string {
  if (country === 'IRELAND') return 'Approx. two-round only · real system: STV/IRV';
  if (presidentialSystemForCountry(country) === 'electoral-college') {
    const { total, majority } = usElectoralCollegeSummary();
    return `Electoral College · ${total} electoral votes · ${majority} to win`;
  }
  if (country === 'SORDLAND') {
    return 'Single-round national vote · most votes wins · four-year term';
  }
  if (presidentialSystemForCountry(country) === 'plurality') {
    return 'Single-round national vote · most votes wins';
  }
  if (presidentialSystemForCountry(country) === 'plurality-spread') {
    const spread = presidentialSpreadInfoForCountry(country);
    if (spread) {
      return `Qualified plurality · ${spread.thresholdPercent}% in ${spread.minRegions} of ${spread.totalRegions} state/FCT units`;
    }
    return 'Qualified plurality · highest votes + state spread';
  }
  if (country === 'KENYA') {
    return 'Two-round national vote · >50% and ≥25% in 24 of 47 counties';
  }
  if (country === 'EGYPT') return 'Two-round national vote · 27 governorates';
  if (country === 'AUSTRIA') return 'Two-round national vote · 6-year term';
  if (country === 'UKRAINE') return 'Two-round national vote · 27 regions';
  if (country === 'RUSSIA') return 'Two-round national vote · 6-year term';
  if (country === 'IRAN') {
    return 'Two-round national vote · Guardian Council vets candidates';
  }
  const spread = presidentialSpreadInfoForCountry(country);
  if (spread) return `Two-round national vote · ${spread.shortText}`;
  const firstRound = presidentialFirstRoundInfoForCountry(country);
  if (firstRound.custom) return `Two-round national vote · ${firstRound.shortText}`;
  return 'Two-round national vote';
}

export function presidentialSystemLabel(systemOrCountry: string): string {
  if (systemOrCountry === 'IRELAND') return 'Approx. two-round (real: STV/IRV)';
  const system = systemOrCountry === 'two-round'
    || systemOrCountry === 'electoral-college'
    || systemOrCountry === 'plurality'
    || systemOrCountry === 'plurality-spread'
    ? systemOrCountry
    : presidentialSystemForCountry(systemOrCountry);
  if (system === 'electoral-college') return 'Electoral College';
  if (system === 'plurality') return 'Single-round national vote · plurality';
  if (system === 'plurality-spread') return 'Qualified plurality · 25% spread';
  return 'Two-round national vote';
}

export function presidentialCampaignCardDescription(country: string): string {
  if (presidentialSystemForCountry(country) === 'electoral-college') {
    const { total, majority } = usElectoralCollegeSummary();
    return `Each party’s leader stands in the general election. States award their electoral votes to the state winner, with Maine and Nebraska splitting one vote per congressional district and two statewide; ${majority} of ${total} win the presidency.`;
  }
  if (country === 'SORDLAND') {
    return 'Fictional lore-based model: each party’s leader stands in a single nationwide vote; the candidate with the most votes becomes president for a four-year term.';
  }
  if (presidentialSystemForCountry(country) === 'plurality') {
    if (country === 'SINGAPORE') {
      return 'Each party’s leader stands in a single nationwide vote for a six-year term; the candidate with the most votes becomes President. The President is a non-executive head of state with custodial veto powers, while the Prime Minister leads the Government.';
    }
    return 'Each party’s leader stands in a single nationwide vote; the candidate with the most votes becomes president.';
  }
  if (country === 'NIGERIA') {
    return 'Each party’s leader stands in a single nationwide presidential election. A candidate wins the first election with the highest number of votes cast (a majority if there are exactly two candidates) and at least 25% of the votes cast in at least 25 of the 37 state/FCT units (the 36 states plus the Federal Capital Territory); otherwise a second election is held between the leading candidate and the rival with a majority in the most states, and a third election by simple majority if needed.';
  }
  if (country === 'IRAN') {
    return 'Each party’s leader stands in a two-round national vote for a four-year term. A candidate who wins an absolute majority (more than 50%) of votes cast in round one becomes president; otherwise the top two contest a runoff on the following Friday. The Supreme Leader is the head of state, the Guardian Council vets and can disqualify candidates, and the electoral environment is not free or fair.';
  }
  if (country === 'CHILE') {
    return 'Each party’s leader stands in a direct two-round national vote. More than 50% of valid votes wins round one (blank and null ballots count as not cast); otherwise the top two contest a runoff on the fourth Sunday, where the most votes wins. The 16-region map is a local projection layer only.';
  }
  if (country === 'FINLAND') {
    return 'Each party’s leader stands in a two-round direct national vote; a candidate who wins more than 50% of valid (approved) votes in round one becomes president, otherwise the top two meet two weeks later.';
  }
  if (country === 'UKRAINE') {
    return 'Each party’s leader stands in a direct two-round vote for a five-year term. A candidate who wins more than 50% of votes cast becomes President; otherwise the top two advance to a repeat vote on the third Sunday after election day. The game models the election as if held: national elections are currently suspended under martial law.';
  }
  if (country === 'PORTUGAL') {
    return 'Each party’s leader stands in a two-round national vote. A candidate wins in round one only with more than 50% of validly expressed votes (blank ballots excluded); otherwise the top two advance to a runoff.';
  }
  if (country === 'COLOMBIA') {
    return 'Each party’s leader stands in Colombia’s direct two-round presidential vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff three weeks later and the candidate with the most votes wins.';
  }
  if (country === 'KENYA') {
    return 'Each party’s leader stands in a two-round national vote. A candidate wins in round one only with more than 50% of the votes cast nationally and at least 25% of the votes cast in at least 24 of the 47 counties; otherwise the top two contest a fresh election within 30 days, where the most votes wins.';
  }
  if (country === 'EGYPT') {
    return 'Each party’s leader stands in a direct two-round presidential vote. A candidate who wins an absolute majority (more than 50%) of valid votes in round one becomes president; otherwise the top two contest a runoff. The 27 governorates are a projection layer only.';
  }
  if (country === 'AUSTRIA') {
    return 'Each party’s leader stands in a direct two-round vote for a six-year term. A candidate who wins more than 50% of all valid votes is elected in round one; otherwise the top two contest a second ballot, with the nine states shown only as a projection.';
  }
  if (country === 'IRELAND') {
    return 'Each party’s leader stands as a candidate. This game approximates Ireland’s election as a two-round runoff vote, which is not accurate: the President is directly elected for a seven-year term (maximum two terms) by single-seat proportional representation by means of the single transferable vote (PR-STV), i.e. instant-runoff voting. Voters rank candidates; if no one reaches the quota (50% of valid votes + 1), the lowest candidate is eliminated and their ballots transfer until a winner emerges. A single valid nomination is a walkover. The President’s role is largely ceremonial.';
  }
  if (country === 'RUSSIA') {
    return 'Each party’s leader stands in a six-year, two-round direct national vote. A candidate who wins more than 50% of votes cast becomes president; otherwise the top two contest a runoff 21 days later. The game treats the ballot as a normal two-round contest, but Russian elections are held under severe state control and repression with candidate-registration and media restrictions; those conditions and the 2020 constitutional term reset are not modelled.';
  }
  if (country === 'URUGUAY') {
    return 'Each party’s leader stands in Uruguay’s two-round presidential vote. The President and Vice-President are elected jointly for five years; a candidacy wins in round one only with an absolute majority of voters (blank and null ballots count towards that majority), and if none does, the two most-voted candidacies meet in a second election on the last Sunday of November. The game models a win with more than 50% of valid candidate votes and a top-two runoff; the joint ticket and party primaries are not modelled.';
  }
  const spread = presidentialSpreadInfoForCountry(country);
  if (spread) {
    return `Each party’s leader stands in a two-round national vote. A candidate wins in round one only with ${spread.conditionText}; otherwise the top two advance to a runoff.`;
  }
  const firstRound = presidentialFirstRoundInfoForCountry(country);
  if (firstRound.custom) {
    return `Each party’s leader stands in a two-round national vote. A candidate wins in round one with ${firstRound.conditionText}; otherwise the top two advance to a runoff.`;
  }
  return 'Each party’s leader stands as a candidate in a two-round national vote.';
}

export function presidentialCampaignExplainer(country: string): string {
  if (presidentialSystemForCountry(country) === 'electoral-college') {
    const { total, majority } = usElectoralCollegeSummary();
    return `Voters in all 50 states and the District of Columbia choose one candidate. Each state awards its electoral votes — its 2020 House seats plus two Senators — to the state’s top candidate, except Maine and Nebraska, which award two votes statewide and one to the winner of each congressional district; DC awards its three electoral votes (one House seat plus two Senators), giving ${total} electoral votes in total. The territories sit outside the map. A candidate who wins ${majority} electoral votes becomes president. If no candidate reaches ${majority}, the top two by electoral votes go to a contingent election decided by the 50 state delegations. Parliamentary seats are not used in this campaign.`;
  }
  if (country === 'SORDLAND') {
    return 'This is a fictional, lore-based model of the Republic of Sordland from Suzerain (Torpor Games). All voters across Sordland choose one candidate in a single nationwide round; the candidate with the most votes becomes President for a four-year term, with no runoff. The 250-seat Grand National Assembly and its seat linkage are not used in this campaign. Each party’s leader stands as its presidential candidate; the real-game Vice-President/running mate, constitutional amendment mechanics, party nomination rules and the 10% Assembly threshold are not modelled. The seven regions on the map show local projections only and do not elect the President. Suzerain lore checked 27 December 2026.';
  }
  if (presidentialSystemForCountry(country) === 'plurality') {
    if (country === 'SINGAPORE') {
      return 'All voters across Singapore choose one candidate in a single nationwide round. The candidate with the most votes becomes President for a six-year term; there is no runoff and no 50% threshold (Tony Tan won the four-way 2011 election with 35.20%, and Tharman Shanmugaratnam won the three-way 2023 election with 70.41%). The President is a non-executive head of state with custodial powers, including vetoes over draws on past reserves and key public service appointments, while the Prime Minister and Cabinet lead the Government. The 33 SMCs and GRCs on the map are an analytical local projection only: they do not elect the President and are not an electoral college. In real law the President cannot be a member of a political party on nomination day, candidates must be certified by the Presidential Elections Committee (Constitution Art. 19), an election is reserved for a community that has not held the office for five terms (Constitution Art. 19B), and an uncontested sole candidate is returned without a poll; these eligibility, reserved-election and walkover rules are not modelled. Each party’s leader stands as its candidate. Parliamentary seats are not used in this campaign.';
    }
    return `All voters across ${displayCountryName(country)} choose one candidate. The candidate with the most votes nationwide becomes president in a single round; there is no runoff. Parliamentary seats are not used in this campaign.`;
  }
  if (country === 'NIGERIA') {
    return 'All voters across Nigeria choose one candidate under section 134 of the 1999 Constitution (as amended). A candidate is elected in the first election only with the highest number of votes cast nationally (a majority when there are exactly two candidates) and at least 25% of the votes cast in at least two-thirds of the 36 states and the Federal Capital Territory, counted as 25 of 37 state-equivalent units following the Supreme Court’s 2023 decision and INEC guidance. If no candidate meets both tests, a second election is held within 21 days between the national vote leader and the remaining candidate with a majority of votes in the highest number of states (ties on state majorities go to the candidate with more national votes); the second election again requires a majority of votes cast and the 25% spread. If neither candidate qualifies, a third election between the same two candidates is held within 21 days and a simple majority of votes cast decides the presidency. The 36 states and FCT on the map show local projections only and are not an electoral college. Each party’s leader stands as its presidential candidate; a vice-presidential running mate, party primaries and INEC nomination or eligibility rules are not modelled. Parliamentary seats are not used in this campaign; the next election is scheduled for 16 January 2027.';
  }
  if (country === 'IRAN') {
    return 'All voters across Iran choose one candidate in a two-round national vote for a four-year presidential term. A candidate who wins an absolute majority (more than 50%) of votes cast in round one becomes president; if no candidate does, the top two contest a runoff on the following Friday. The Supreme Leader is the head of state and the President is the highest official after the Leader; the Guardian Council vets and filters candidates and supervises the election, and the electoral environment is not free or fair. Candidate vetting, disqualifications and the theocratic structure are not modelled. Each party’s leader stands as its presidential candidate; there is no running mate on the ballot. The 31 provinces on the map show local projections only and do not elect the president. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'CHILE') {
    return 'All voters across Chile choose one candidate in a direct national vote. A candidate who wins more than 50% of valid votes in round one becomes president; blank and null ballots count as not cast. If no candidate clears that bar, the top two advance to a runoff on the fourth Sunday after the first round, where the candidate with the most votes wins. Chile’s 16 administrative regions are shown on the map as a local projection layer built from regional bloc profiles and anchored to the national vote; they are reporting units, not constituencies or an electoral college. Each party’s leader stands as its presidential candidate; a running mate, primaries, nomination patronage and eligibility rules are not modelled. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'POLAND') {
    return 'All voters across Poland choose one candidate in a single nationwide constituency. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a second round two weeks later. The 16 voivodeships on the map show regional projections only and do not elect the president. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'FINLAND') {
    return 'All voters across Finland choose one candidate in a single nationwide constituency. A candidate who wins more than 50% of valid (approved) votes in round one becomes president; otherwise the top two advance to a second round two weeks later. Presidential elections are held every six years on the fourth Sunday of January. The president is the head of state and directs foreign policy together with the government, while the prime minister leads the government. The 13 vaalipiirit on the map show how the vote is counted and projected regionally; they do not elect the president. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'UKRAINE') {
    return 'All voters across Ukraine choose one candidate in a single nationwide constituency. A candidate who wins more than 50% of votes cast in round one becomes President for a five-year term; otherwise the top two advance to a repeat vote on the third Sunday after election day, won by the candidate with more votes. In law the first-round threshold is measured against voters who took part, including invalid ballots; the game has no separate invalid-ballot row, so its percentages are shares of votes cast for candidates. The 27 regions on the map (24 oblasts, the Autonomous Republic of Crimea, and the cities of Kyiv and Sevastopol) show local projections only and do not elect the President; they keep Ukraine’s internationally recognised territory, including Crimea and Sevastopol, and do not model occupation or war administration. Each party’s leader stands as its presidential candidate; Ukraine has no vice-president and no running mate is modelled, and nomination rules, eligibility requirements, the two-consecutive-term limit and blank or invalid ballots are not modelled. The game models the two-round election as if it were held: martial law has been in force since 24 February 2022 and national elections are suspended while it remains in force, so the regular 2024 presidential election did not take place. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'PORTUGAL') {
    return 'All voters across Portugal, including voters abroad, choose one candidate in a single nationwide constituency. A candidate who wins more than 50% of validly expressed votes in round one — blank ballots excluded — becomes President; otherwise the top two advance to a second round on the 21st day after the first ballot. The President serves a five-year term. The 22 constituencies on the map (18 mainland districts, Azores, Madeira, Europe and Rest of World) show local projections only and do not elect the President. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'CZECHIA') {
    return 'All voters across Czechia choose one candidate in a single nationwide electoral district. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a second round 14 days after the first. The 14 regions on the map show regional projections only and do not elect the president. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'AUSTRIA') {
    return 'All voters across Austria choose one candidate for Federal President by equal, direct, personal, free and secret suffrage. A candidate who wins more than 50% of all valid votes in round one is elected for a six-year term; otherwise the top two candidates contest a second ballot on the fourth Sunday after the first ballot (or the fifth Sunday if the first ballot is not held on a Sunday), and the candidate with the most valid votes wins. A president may be re-elected only once for the immediately following term, limiting a person to two consecutive six-year terms. The nine Bundesländer (states) on the map — Burgenland, Kärnten, Niederösterreich, Oberösterreich, Salzburg, Steiermark, Tirol, Vorarlberg and Wien — are the presidential Landeswahlkreise used for reporting and regional projections; they do not elect the president. Each party’s leader stands as its presidential candidate; Austria’s 6,000-signature nomination requirement, independent candidacies, the age-35 eligibility rule, running mates and term-limit enforcement are not modelled. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'URUGUAY') {
    return 'All voters across Uruguay choose one candidacy in a direct national vote. Under Constitution Article 151 the President and Vice-President are elected jointly and directly for a five-year term by an absolute majority of voters; if no candidacy obtains that majority on the last Sunday of October, a second election is held on the last Sunday of November between the two most-voted candidacies. Corte Electoral rules count blank and null ballots when determining whether a candidacy has that majority, so the real first-round bar is an absolute majority of all votes cast; the game has no blank or null ballots and treats more than 50% of valid candidate votes as a round-one win, otherwise the top two advance to a simulated runoff. Real Uruguay uses a double simultaneous vote and party primaries to select each party’s single presidential candidacy and elects a President–Vice-President ticket; the game does not model the double simultaneous vote, party primaries or the joint Vice-President ticket — each party’s leader stands as its presidential candidate. The 19 departments on the map show local projections only and are not an electoral college; the national popular vote decides the presidency. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'ARGENTINA') {
    const firstRound = presidentialFirstRoundInfoForCountry(country);
    return `All voters across Argentina choose one candidate in a single nationwide district. A candidate wins the presidency in round one with ${firstRound.conditionText}; otherwise the top two advance to a second round within 30 days. Blank and spoilt ballots are excluded from the valid affirmative vote in law and are not modelled separately in the game. Each party’s leader stands as its presidential candidate; the Vice-President, running mates and nomination rules are not modelled. The 24 districts on the map show provincial projections only and do not elect the president. Parliamentary seats are not used in this campaign.`;
  }
  if (country === 'COLOMBIA') {
    return 'All voters across Colombia choose a President–Vice-President formula in a national popular vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a second round three weeks later, where the candidate with the most votes wins. The 33 departments on the map show how the vote is projected locally; they are not an electoral college and do not elect the president. Each party’s leader stands as its presidential candidate; the Vice-President, running mates, blank ballots, coalition tickets, primaries and eligibility rules are not modelled. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'KENYA') {
    return 'All voters across Kenya choose one candidate. Under Article 138 of the Constitution, a candidate is declared President only by receiving more than half of all the votes cast in the election and at least 25% of the votes cast in each of more than half of the 47 counties — at least 24 counties. If no candidate meets both conditions, a fresh election is held within 30 days between the top two candidates, and the candidate with the most votes wins. The 47 counties are the constitutional spread units and the results map; they do not choose the President separately like an electoral college. Each party’s leader stands as its presidential candidate; a deputy-president running mate, coalition tickets, primaries, nomination rules and the two-term limit are not modelled. Blank and rejected ballots are not separately modelled in the game. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'EGYPT') {
    return 'All voters across Egypt choose one candidate in a direct secret ballot for a six-year term (maximum two consecutive terms). A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff held at least seven days later, where the candidate with the most valid votes wins. The 27 governorates on the map are analytical projection and reporting units, not an electoral college or separate presidential constituencies; the national popular vote decides the presidency. Each party’s leader stands as its presidential candidate; candidate nomination and vetting, state dominance of the media and campaign field, a vice-presidential running mate and term limits are not modelled. Local governorate profiles are curated approximations, not official polling. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'IRELAND') {
    return 'All voters across Ireland elect the President (Uachtarán na hÉireann) for a seven-year term, with a maximum of two terms, by direct vote under Article 12 of the Constitution. This game approximates the election as a two-round national vote, which is not accurate: the real system is proportional representation by means of the single transferable vote in a single-seat contest (PR-STV, effectively instant-runoff voting). Voters rank candidates by preference; a candidate who reaches the quota of 50% of valid votes plus one is elected, otherwise the lowest candidate is eliminated and their votes transfer to the next remaining preference until a candidate is elected. A single valid nomination is a walkover with no ballot. Candidates must be Irish citizens aged at least 35 and are nominated by 20 Oireachtas members, four local authorities, or a retiring President’s own nomination; the office is largely ceremonial. In the 24 October 2025 election, Catherine Connolly was elected on the first count with 63.36% of valid first preferences (914,143 votes) on a 45.83% turnout. The 26 counties on the map show local projections only and do not elect the President. Each party’s leader stands as its presidential candidate; ranked ballots, transfers, nominations, term limits and the largely ceremonial role of the President are not simulated. Parliamentary seats are not used in this campaign.';
  }
  if (country === 'RUSSIA') {
    return 'All voters across Russia choose one candidate in a single nationwide constituency. Under the Constitution the President is elected for a six-year term by universal, equal, direct and secret ballot; a candidate who wins more than 50% of votes cast in round one is elected, otherwise the two highest-placed candidates contest a repeat vote 21 days later. The 50% turnout threshold was abolished in 2006. In practice, Russian elections are held under severe state control and repression: independent opposition and anti-war candidates are barred or unable to register, media and campaigning are tightly restricted, and independent observation and civil society are suppressed. The game models the formal two-round rule while noting that the real electoral environment is not free or fair; the 2020 constitutional term reset covering Vladimir Putin’s prior terms, candidate-registration, eligibility, campaign-finance and media rules are not modelled. Each party’s leader stands as its presidential candidate. The 83 internationally recognised federal subjects on the map are a projection layer only and do not elect the President; the map excludes Crimea, Sevastopol and the four Ukrainian regions claimed or occupied since 2014 and 2022. Parliamentary seats are not used in this campaign.';
  }
  const spread = presidentialSpreadInfoForCountry(country);
  if (spread) {
    const label = country === 'INDONESIA' ? 'Indonesia' : displayCountryName(country);
    return `All voters across ${label} choose one candidate. A presidential ticket wins in round one only with ${spread.conditionText}; if no ticket meets both conditions, the top two advance to a second-round runoff. Each party’s leader stands as its presidential candidate; a vice-presidential running mate and party nomination rules are not modelled. Parliamentary seats are not used in this campaign.`;
  }
  return `All voters across ${displayCountryName(country)} choose one candidate. A candidate who wins more than 50% in round one becomes president; otherwise the top two advance to a second round. Parliamentary seats are not used in this campaign.`;
}

export function presidentialCandidateExplainer(country: string): string {
  if (presidentialSystemForCountry(country) === 'electoral-college') {
    const { total, majority } = usElectoralCollegeSummary();
    return `Each party’s leader stands in the general election. Each state awards its electoral votes to its top candidate, with Maine and Nebraska splitting one vote per congressional district and two statewide; ${majority} of ${total} electoral votes win the presidency, otherwise a contingent election is decided by state delegations.`;
  }
  if (country === 'SORDLAND') {
    return 'Each party’s leader stands as its presidential candidate in this fictional Sordland lore-based model. The candidate with the most votes nationwide wins the presidency in a single round for a four-year term. The Vice-President/running mate, constitutional amendment mechanics and Grand National Assembly seat linkage are not modelled.';
  }
  if (presidentialSystemForCountry(country) === 'plurality') {
    if (country === 'SINGAPORE') {
      return 'Each party’s leader stands as its presidential candidate in a single nationwide vote for a six-year term; the candidate with the most votes wins with no runoff. The elected President is a non-executive head of state with custodial veto powers, while the Prime Minister leads the Government. Presidential Elections Committee eligibility certification, the non-party membership rule, the reserved-community mechanism under Constitution Art. 19B, and walkovers when only one candidate qualifies are not modelled.';
    }
    return 'Each party’s leader stands as its presidential candidate. The candidate with the most votes nationwide wins the presidency in a single round.';
  }
  if (country === 'NIGERIA') {
    return 'Each party’s leader stands as its presidential candidate. To win the first election, a candidate needs the highest number of votes cast nationally (a majority when there are exactly two candidates) and at least 25% of the votes cast in at least 25 of the 37 state/FCT units (the 36 states plus the Federal Capital Territory); otherwise the leading candidate and the rival with a majority in the most states contest a second election, where a majority plus the 25% spread is required, followed by a third election decided by simple majority if needed. A Vice-President running mate, primaries and nomination rules are not modelled.';
  }
  if (country === 'IRAN') {
    return 'Each party’s leader stands as its presidential candidate in a two-round national vote. A candidate who wins more than 50% of votes cast in round one becomes president; otherwise the top two contest a runoff on the following Friday. The Supreme Leader is the head of state, the Guardian Council vets and can disqualify candidates, and the electoral environment is not free or fair; candidate vetting, disqualifications and the theocratic structure are not modelled. No running mate, primaries, eligibility tests, four-year term or one-re-election limit are modelled.';
  }
  if (country === 'CHILE') {
    return 'Each party’s leader stands as its presidential candidate in Chile’s direct two-round vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff on the fourth Sunday after the first round, where the candidate with the most votes wins. The 16 regions on the map show local projections only and do not elect the president. No running mate, primary, nomination patronage, eligibility test or term-limit enforcement is modelled.';
  }
  if (country === 'POLAND') {
    return 'Each party’s leader stands as its presidential candidate in a nationwide two-round vote. A candidate who wins more than 50% in round one becomes president; otherwise the top two advance to a runoff.';
  }
  if (country === 'FINLAND') {
    return 'Each party’s leader stands as its presidential candidate in a nationwide direct two-round vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a second round two weeks later. In Finnish law candidates are nominated by a parliamentary party or a constituency association of at least 20,000 eligible voters.';
  }
  if (country === 'UKRAINE') {
    return 'Each party’s leader stands as its presidential candidate in a direct nationwide two-round vote. A candidate who wins more than 50% of votes cast in round one becomes President for a five-year term; otherwise the top two contest a repeat vote on the third Sunday after election day. Eligibility rules (Ukrainian citizenship, age 35, ten years’ residence and command of Ukrainian), nomination requirements, the two-consecutive-term limit, a running mate (Ukraine has no vice-president) and blank or invalid ballots are not modelled. The game models the election as if held; national elections are currently suspended under martial law, so the regular 2024 presidential election did not take place.';
  }
  if (country === 'PORTUGAL') {
    return 'Each party’s leader stands as its presidential candidate in a nationwide two-round vote. A candidate who wins more than 50% of validly expressed votes in round one — blank ballots excluded — becomes President; otherwise the top two advance to a second round.';
  }
  if (country === 'CZECHIA') {
    return 'Each party’s leader stands as its presidential candidate in a single nationwide two-round vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff 14 days later.';
  }
  if (country === 'COLOMBIA') {
    return 'Each party’s leader stands as its presidential candidate in Colombia’s direct two-round vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff three weeks later, where the candidate with the most votes wins. No running mate, blank-ballot repeat rule, coalition ticket, primary or eligibility test is modelled.';
  }
  if (country === 'KENYA') {
    return 'Each party’s leader stands as its presidential candidate in Kenya’s two-round national vote. To win in round one, a candidate needs more than 50% of the votes cast nationally and at least 25% of the votes cast in at least 24 of the 47 counties; if no candidate meets both conditions, the top two contest a fresh election within 30 days, in which the candidate with the most votes wins. A running mate, primaries and nomination rules are not modelled.';
  }
  if (country === 'EGYPT') {
    return 'Each party’s leader stands as its presidential candidate in Egypt’s direct two-round vote. A candidate who wins more than 50% of valid votes in round one becomes president; otherwise the top two advance to a runoff, where the candidate with the most valid votes wins. Candidate nomination and vetting, state dominance, a vice-presidential running mate, primaries, eligibility rules and two-term limits are not modelled.';
  }
  if (country === 'AUSTRIA') {
    return 'Each party’s leader stands as its presidential candidate in Austria’s direct two-round national vote. A candidate who wins more than 50% of all valid votes becomes Federal President; otherwise the top two advance to a second ballot. There is no running mate, and independent candidacies, the 6,000-signature nomination requirement, the age-35 eligibility rule and term-limit enforcement are not modelled.';
  }
  if (country === 'IRELAND') {
    return 'Each party’s leader stands as Ireland’s presidential candidate. This game uses an inaccurate two-round approximation of the real system: the President is directly elected by single-seat proportional representation by means of the single transferable vote (PR-STV, instant-runoff voting), in which voters rank candidates and the lowest candidate is eliminated and ballots transferred until a candidate reaches the quota (50% of valid votes + 1) or is the last remaining. A sole valid nomination is a walkover. The President serves a seven-year term, renewable once; candidates must be Irish citizens aged 35 or over nominated by 20 Oireachtas members or four local authorities. Running mates, party primaries, ranked-ballot transfers, eligibility and term-limit enforcement are not modelled.';
  }
  if (country === 'RUSSIA') {
    return 'Each party’s leader stands as its presidential candidate in Russia’s formal two-round national vote. A candidate who wins more than 50% of votes cast in round one becomes president; otherwise the top two advance to a repeat vote 21 days later. No running mate (the Prime Minister is appointed separately), primaries, nomination signatures, candidate-registration rules, eligibility tests, the 2020 constitutional term reset or the severe state control, repression, media restrictions and candidate exclusions of the real electoral environment are modelled.';
  }
  if (country === 'URUGUAY') {
    return 'Each party’s leader stands as its presidential candidate in Uruguay’s direct two-round national vote. The President and Vice-President are elected jointly for a five-year term; a candidacy needs an absolute majority of voters in round one (blank and null ballots count towards that majority under Corte Electoral rules), otherwise the two most-voted candidacies contest a second election on the last Sunday of November. The game models more than 50% of valid candidate votes as a round-one win and otherwise a top-two runoff. A joint Vice-President ticket, party primaries and the double simultaneous vote are not modelled, and neither are the natural-citizen and age-35 eligibility rules or the five-year wait before re-election.';
  }
  const spread = presidentialSpreadInfoForCountry(country);
  if (spread) {
    return `Each party’s leader stands as its presidential candidate. To win in round one, a candidate needs ${spread.conditionText}; otherwise the top two advance to a runoff.`;
  }
  const firstRound = presidentialFirstRoundInfoForCountry(country);
  if (firstRound.custom) {
    return `Each party’s leader stands as its presidential candidate in a nationwide two-round vote. A candidate wins in round one with ${firstRound.conditionText}; otherwise the top two advance to a runoff.`;
  }
  return 'Each party’s leader stands as its presidential candidate. If nobody wins more than 50% in round one, the top two advance to a runoff.';
}

export function buildPresidentialResultRows(results: PollResult[]): PresidentialResultRow[] {
  return [...results]
    .sort((a, b) => b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id)
    .map(result => ({
      candidateId: result.candidate.id,
      party: result.candidate.party,
      leader: result.candidate.name,
      colour: result.candidate.colour || '#64748b',
      isPlayer: !!result.candidate.is_player,
      votes: result.votes,
      percentage: result.percentage,
    }));
}

export function toPresidentialResultRows(results: PollResult[]): PresidentialResultRow[] {
  return buildPresidentialResultRows(results);
}

/**
 * Population weight of each region in the district model, normalised to sum
 * to 1. Used to aggregate regional projections back to the national vote.
 */
export function presidentialRegionWeights(country: string): Record<string, number> | undefined {
  const config = getCountryDistricts(country);
  if (!config) return undefined;
  const totals = new Map<string, number>();
  for (const district of config.districts) {
    const region = presidentialDistrictUnitKey(district, config);
    if (!region) continue;
    totals.set(region, (totals.get(region) ?? 0) + Math.max(1, district.weight));
  }
  const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
  if (grand <= 0) return undefined;
  return Object.fromEntries([...totals].map(([region, value]) => [region, value / grand]));
}

/**
 * Declared-unit popular share for a presidential region breakdown. Used by
 * the live Declaration Night race bars so shares grow from 0% as regions
 * report and converge on the national result once every region is declared.
 */
export function presidentialDeclaredShares(
  regions: Pick<PresidentialRegionBreakdown, 'shares'>,
  declared: Iterable<string>,
  weights?: Record<string, number>,
): Record<number, number> {
  const seen = new Set<string>();
  const totals = new Map<number, number>();
  let totalWeight = 0;
  for (const region of declared) {
    if (seen.has(region)) continue;
    seen.add(region);
    const shares = regions.shares[region];
    if (!shares) continue;
    const rawWeight = weights?.[region];
    const weight = rawWeight !== undefined && Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 1;
    totalWeight += weight;
    for (const [candidateId, value] of Object.entries(shares)) {
      if (!Number.isFinite(value)) continue;
      const id = Number(candidateId);
      if (!Number.isFinite(id)) continue;
      totals.set(id, (totals.get(id) ?? 0) + weight * value);
    }
  }
  const result: Record<number, number> = {};
  if (totalWeight <= 0) return result;
  for (const [id, total] of totals) result[id] = total / totalWeight;
  return result;
}

export interface PresidentialUnitHighlight {
  unit: string;
  leader: { candidateId: number; leader: string; party: string; share: number };
  runnerUp: { candidateId: number; leader: string; party: string; share: number };
  margin: number;
}

export interface PresidentialCandidateUnitHighlight {
  candidateId: number;
  leader: string;
  party: string;
  colour: string;
  isPlayer: boolean;
  unitsWon: number;
  totalUnits: number;
  bestUnit?: { unit: string; share: number };
  closestWin?: PresidentialUnitHighlight;
  closestMiss?: PresidentialUnitHighlight;
}

export interface PresidentialUnitSummary {
  closest?: PresidentialUnitHighlight;
  biggest?: PresidentialUnitHighlight;
  byCandidate: PresidentialCandidateUnitHighlight[];
}

/**
 * Per-candidate and overall state/region highlights for a presidential round:
 * the closest and most one-sided unit, plus for every candidate their strongest
 * unit (highest projected share), units won, and closest win (or closest miss
 * when they did not carry a unit). Pure and deterministic for tests.
 */
export function summarizePresidentialUnits(
  rows: readonly PresidentialResultRow[],
  breakdown: Pick<PresidentialRegionBreakdown, 'leaders' | 'shares'> | undefined,
): PresidentialUnitSummary | undefined {
  if (!breakdown || !rows.length) return undefined;
  const unitNames = Object.keys(breakdown.shares).sort((a, b) => a.localeCompare(b));
  if (!unitNames.length) return undefined;

  const shareFor = (unit: string, candidateId: number): number => {
    const value = breakdown.shares[unit]?.[String(candidateId)];
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  };

  const unitHighlights: PresidentialUnitHighlight[] = [];
  for (const unit of unitNames) {
    const ranked = rows
      .map(row => ({ row, share: shareFor(unit, row.candidateId) }))
      .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId);
    const first = ranked[0];
    const second = ranked[1];
    if (!first || !second) continue;
    unitHighlights.push({
      unit,
      leader: {
        candidateId: first.row.candidateId,
        leader: first.row.leader,
        party: first.row.party,
        share: first.share,
      },
      runnerUp: {
        candidateId: second.row.candidateId,
        leader: second.row.leader,
        party: second.row.party,
        share: second.share,
      },
      margin: Math.max(0, first.share - second.share),
    });
  }
  if (!unitHighlights.length) return undefined;

  const closest = unitHighlights.reduce((best, item) =>
    item.margin < best.margin || (item.margin === best.margin && item.unit.localeCompare(best.unit) < 0) ? item : best);
  const biggest = unitHighlights.reduce((best, item) =>
    item.margin > best.margin || (item.margin === best.margin && item.unit.localeCompare(best.unit) < 0) ? item : best);

  const byCandidate = rows.map(row => {
    let bestUnit: { unit: string; share: number } | undefined;
    const wins: PresidentialUnitHighlight[] = [];
    const misses: PresidentialUnitHighlight[] = [];
    for (const highlight of unitHighlights) {
      const share = shareFor(highlight.unit, row.candidateId);
      if (!bestUnit || share > bestUnit.share || (share === bestUnit.share && highlight.unit.localeCompare(bestUnit.unit) < 0)) {
        bestUnit = { unit: highlight.unit, share };
      }
      if (highlight.leader.candidateId === row.candidateId) wins.push(highlight);
      else if (highlight.runnerUp.candidateId === row.candidateId) misses.push(highlight);
    }
    const closestWin = wins.length
      ? wins.reduce((best, item) =>
          item.margin < best.margin || (item.margin === best.margin && item.unit.localeCompare(best.unit) < 0) ? item : best)
      : undefined;
    const closestMiss = !wins.length && misses.length
      ? misses.reduce((best, item) =>
          item.margin < best.margin || (item.margin === best.margin && item.unit.localeCompare(best.unit) < 0) ? item : best)
      : undefined;
    return {
      candidateId: row.candidateId,
      leader: row.leader,
      party: row.party,
      colour: row.colour,
      isPlayer: row.isPlayer,
      unitsWon: wins.length,
      totalUnits: unitHighlights.length,
      ...(bestUnit ? { bestUnit } : {}),
      ...(closestWin ? { closestWin } : {}),
      ...(closestMiss ? { closestMiss } : {}),
    };
  });

  return { closest, biggest, byCandidate };
}

/**
 * Project a national presidential vote onto each region using the region's
 * local voter-bloc composition and the per-bloc party support observed in the
 * round's bloc statistics. Returns undefined when the country has no district
 * geometry or bloc data.
 *
 * The local bloc mix supplies the relative regional profile (which parties
 * run ahead where). A final uniform shift per candidate anchors the
 * population-weighted regional average to the national result, so the regions
 * always aggregate back to the same national vote shares that decide the
 * presidency. Every region's shares still sum to 100.
 */
export function projectPresidentialRegions(
  country: string,
  blocStats: BlocStatistics[] | undefined,
  rows: PresidentialResultRow[],
  configOverride?: CountryDistricts,
): PresidentialRegionBreakdown | undefined {
  const config = configOverride ?? getCountryDistricts(country);
  if (!config || !blocStats?.length || !rows.length) return undefined;
  const blocById = new Map(blocStats.map(bloc => [bloc.blocId, bloc]));
  const rawByRegion = new Map<string, Map<number, number>>();
  const weightsByRegion = new Map<string, number>();
  for (const district of config.districts) {
    const region = presidentialDistrictUnitKey(district, config);
    if (!region) continue;
    weightsByRegion.set(region, (weightsByRegion.get(region) ?? 0) + Math.max(1, district.weight));
    let totals = rawByRegion.get(region);
    if (!totals) {
      totals = new Map<number, number>();
      rawByRegion.set(region, totals);
    }
    for (const row of rows) {
      let support = 0;
      for (const [blocId, localShare] of Object.entries(district.blocs ?? {})) {
        const bloc = blocById.get(blocId);
        if (!bloc) continue;
        support += localShare * ((bloc.percentages[row.party] ?? 0) / 100);
      }
      if (support > 0) {
        totals.set(row.candidateId, (totals.get(row.candidateId) ?? 0) + support * Math.max(1, district.weight));
      }
    }
  }
  if (!rawByRegion.size) return undefined;

  // Raw local shares per region before national anchoring.
  const rawShares = new Map<string, Map<number, number>>();
  const weightTotal = [...rawByRegion.keys()].reduce((sum, region) => sum + (weightsByRegion.get(region) ?? 0), 0);
  const regionWeight = (region: string) => {
    if (weightTotal <= 0) return 1 / rawByRegion.size;
    return (weightsByRegion.get(region) ?? 0) / weightTotal;
  };
  for (const [region, totals] of rawByRegion) {
    const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
    if (grand <= 0) continue;
    const shares = new Map<number, number>();
    for (const row of rows) {
      shares.set(row.candidateId, ((totals.get(row.candidateId) ?? 0) / grand) * 100);
    }
    rawShares.set(region, shares);
  }
  if (!rawShares.size) return undefined;

  // Target national shares from the round's published result rows.
  const totalPct = rows.reduce((sum, row) => sum + (Number.isFinite(row.percentage) && row.percentage > 0 ? row.percentage : 0), 0);
  const targetByCandidate = new Map<number, number>();
  for (const row of rows) {
    targetByCandidate.set(
      row.candidateId,
      totalPct > 0
        ? ((Number.isFinite(row.percentage) && row.percentage > 0 ? row.percentage : 0) / totalPct) * 100
        : 0,
    );
  }

  // Population-weighted average of the raw regional shares, then a uniform
  // correction per candidate so the weighted regional average matches the
  // national result exactly. The shift sums to zero across candidates, so
  // each region's shares remain a 100% distribution.
  const weightedRaw = new Map<number, number>();
  for (const row of rows) {
    let aggregate = 0;
    for (const [region, shares] of rawShares) {
      aggregate += regionWeight(region) * (shares.get(row.candidateId) ?? 0);
    }
    weightedRaw.set(row.candidateId, aggregate);
  }
  const delta = new Map<number, number>();
  for (const row of rows) {
    const target = totalPct > 0 ? targetByCandidate.get(row.candidateId) ?? 0 : weightedRaw.get(row.candidateId) ?? 0;
    delta.set(row.candidateId, target - (weightedRaw.get(row.candidateId) ?? 0));
  }

  const leaders: Record<string, number> = {};
  const shares: Record<string, Record<string, number>> = {};
  for (const [region, raw] of rawShares) {
    const adjusted = new Map<number, number>();
    let grand = 0;
    for (const row of rows) {
      const value = Math.max(0, (raw.get(row.candidateId) ?? 0) + (delta.get(row.candidateId) ?? 0));
      adjusted.set(row.candidateId, value);
      grand += value;
    }
    if (grand <= 0) continue;
    const shareMap: Record<string, number> = {};
    let leaderId = rows[0].candidateId;
    let leaderValue = -Infinity;
    for (const row of rows) {
      const value = grand > 0 ? ((adjusted.get(row.candidateId) ?? 0) / grand) * 100 : 0;
      shareMap[String(row.candidateId)] = value;
      if (value > leaderValue || (value === leaderValue && row.candidateId < leaderId)) {
        leaderValue = value;
        leaderId = row.candidateId;
      }
    }
    shares[region] = shareMap;
    leaders[region] = leaderId;
  }
  return { leaders, shares };
}

function projectStateShares(
  district: DistrictDefinition,
  results: PollResult[],
  blocById: Map<string, BlocStatistics>,
): Record<string, number> {
  const allowed = results.filter(result => districtAllowsParty(district, result.candidate));
  const support = new Map<number, number>();
  let grand = 0;
  for (const result of allowed) {
    let value = 0;
    for (const [blocId, localShare] of Object.entries(district.blocs ?? {})) {
      const bloc = blocById.get(blocId);
      if (!bloc) continue;
      value += localShare * ((bloc.percentages[result.candidate.party] ?? 0) / 100);
    }
    support.set(result.candidate.id, value);
    grand += value;
  }
  // Old or partial saves may lack bloc statistics; fall back to the national
  // ballot shares so state projections remain deterministic instead of empty.
  if (grand <= 0) {
    grand = 0;
    for (const result of allowed) {
      const value = result.percentage / 100;
      support.set(result.candidate.id, value);
      grand += value;
    }
  }
  if (grand <= 0) {
    for (const result of allowed) support.set(result.candidate.id, 1);
    grand = Math.max(1, allowed.length);
  }
  const shares: Record<string, number> = {};
  for (const result of results) {
    shares[String(result.candidate.id)] = ((support.get(result.candidate.id) ?? 0) / grand) * 100;
  }
  return shares;
}

/**
 * Project the USA presidential general election onto the 50 states. Each state
 * is its own bloc-composed electorate; the state's top candidate wins its
 * electoral votes (2020 House apportionment + two Senate seats).
 */
export function projectElectoralCollegeStates(
  country: string,
  blocStats: BlocStatistics[] | undefined,
  results: PollResult[],
): PresidentialStateBreakdown | undefined {
  if (presidentialSystemForCountry(country) !== 'electoral-college') return undefined;
  const config = getCountryDistricts(country);
  if (!config || !results.length) return undefined;
  const info = usaElectoralVoteInfo(config);
  const blocById = new Map((blocStats ?? []).map(bloc => [bloc.blocId, bloc]));
  const leaders: Record<string, number> = {};
  const shares: Record<string, Record<string, number>> = {};
  const electoralVotes: Record<string, number> = {};
  const totals: Record<string, number> = {};
  for (const result of results) totals[String(result.candidate.id)] = 0;
  for (const district of config.districts) {
    const stateShares = projectStateShares(district, results, blocById);
    shares[district.id] = stateShares;
    let leaderId: number | undefined;
    let leaderShare = -Infinity;
    for (const result of results) {
      const value = stateShares[String(result.candidate.id)] ?? 0;
      if (value > leaderShare || (value === leaderShare && (leaderId === undefined || result.candidate.id < leaderId))) {
        leaderShare = value;
        leaderId = result.candidate.id;
      }
    }
    if (leaderId === undefined) continue;
    const ev = info.byDistrict.get(district.id) ?? 0;
    leaders[district.id] = leaderId;
    electoralVotes[district.id] = ev;
    totals[String(leaderId)] = (totals[String(leaderId)] ?? 0) + ev;
  }
  if (!Object.keys(leaders).length) return undefined;
  const totalUnits = Object.values(electoralVotes).reduce((sum, value) => sum + value, 0);
  return {
    unit: 'electoral-votes',
    leaders,
    shares,
    electoralVotes,
    totals,
    totalUnits,
    majorityUnits: Math.floor(totalUnits / 2) + 1,
  };
}

/**
 * Aggregate simulated district voter tallies into presidential map units.
 * This is the live rather than post-hoc path: shares, leaders, Electoral
 * College votes and spread-rule regions all come from the same voter tallies.
 */
/**
 * Preserve the local district tallies that feed a presidential map unit. The
 * state/region projection is derived from these; keeping them on the
 * breakdown makes every presidential map unit inspectable at local level and
 * gives the display adapter a single source of truth.
 */
export function buildPresidentialDistrictBreakdowns(
  country: string,
  districtVotes: readonly DistrictTally[] | undefined,
  configOverride?: CountryDistricts,
): PresidentialDistrictBreakdown[] | undefined {
  if (!districtVotes?.length) return undefined;
  const config = configOverride ?? getPresidentialDistrictConfig(country) ?? getCountryDistricts(country);
  if (!config?.districts?.length) return undefined;
  const tallyById = new Map(districtVotes.map(tally => [tally.districtId, tally]));
  const districts: PresidentialDistrictBreakdown[] = [];
  for (const district of config.districts) {
    const tally = tallyById.get(district.id);
    if (!tally) continue;
    const unitKey = presidentialDistrictUnitKey(district, config);
    if (!unitKey) continue;
    const votes: Record<string, number> = {};
    let totalVotes = 0;
    for (const [rawId, rawVotes] of Object.entries(tally.votes)) {
      const candidateId = Number(rawId);
      if (!Number.isFinite(candidateId) || !Number.isFinite(rawVotes) || rawVotes <= 0) continue;
      votes[rawId] = rawVotes;
      totalVotes += rawVotes;
    }
    if (totalVotes <= 0) continue;
    const shares: Record<string, number> = {};
    for (const [id, rawVotes] of Object.entries(votes)) {
      shares[id] = (rawVotes / totalVotes) * 100;
    }
    const order = Object.entries(votes)
      .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
      .map(([id]) => id);
    const leaderId = order[0] !== undefined ? Number(order[0]) : null;
    const runnerUpId = order[1] !== undefined ? Number(order[1]) : null;
    districts.push({
      districtId: district.id,
      districtName: district.name,
      unitKey,
      votes,
      shares,
      totalVotes,
      leaderId,
      ...(runnerUpId !== null ? { runnerUpId } : {}),
    });
  }
  return districts.length ? districts : undefined;
}

export function projectPresidentialBreakdownFromDistrictVotes(
  country: string,
  districtVotes: readonly DistrictTally[] | undefined,
  configOverride?: CountryDistricts,
): PresidentialProjection | undefined {
  if (!districtVotes?.length) return undefined;
  const config = configOverride ?? getPresidentialDistrictConfig(country) ?? getCountryDistricts(country);
  if (!config?.districts?.length) return undefined;
  const localDistricts = buildPresidentialDistrictBreakdowns(country, districtVotes, config);
  const tallyById = new Map(districtVotes.map(tally => [tally.districtId, tally]));
  const unitVotes = new Map<string, Map<number, number>>();
  for (const district of config.districts) {
    const tally = tallyById.get(district.id);
    if (!tally) continue;
    const unit = presidentialDistrictUnitKey(district, config);
    if (!unit) continue;
    let totals = unitVotes.get(unit);
    if (!totals) {
      totals = new Map<number, number>();
      unitVotes.set(unit, totals);
    }
    for (const [rawId, rawVotes] of Object.entries(tally.votes)) {
      const candidateId = Number(rawId);
      if (!Number.isFinite(candidateId) || !Number.isFinite(rawVotes) || rawVotes <= 0) continue;
      totals.set(candidateId, (totals.get(candidateId) ?? 0) + rawVotes);
    }
  }
  if (!unitVotes.size) return undefined;

  const leaders: Record<string, number> = {};
  const shares: Record<string, Record<string, number>> = {};
  for (const [unit, totals] of unitVotes) {
    const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
    if (grand <= 0) continue;
    const shareMap: Record<string, number> = {};
    let leaderId: number | undefined;
    let leaderValue = -Infinity;
    for (const [candidateId, votes] of totals) {
      const share = (votes / grand) * 100;
      shareMap[String(candidateId)] = share;
      if (share > leaderValue || (share === leaderValue && (leaderId === undefined || candidateId < leaderId))) {
        leaderValue = share;
        leaderId = candidateId;
      }
    }
    if (leaderId === undefined) continue;
    shares[unit] = shareMap;
    leaders[unit] = leaderId;
  }
  if (!Object.keys(leaders).length) return undefined;

  if (presidentialSystemForCountry(country) === 'electoral-college') {
    const baseConfig = getCountryDistricts(country) ?? config;
    const info = usaElectoralVoteInfo(baseConfig);
    const electoralVotes: Record<string, number> = {};
    const electoralVoteAllocations: Record<string, Record<string, number>> = {};
    const totals: Record<string, number> = {};
    let totalUnits = 0;
    // Maine and Nebraska award two electoral votes to the statewide winner and
    // one to the winner of each congressional district; every other state and
    // DC remains winner-take-all.
    const districtMethodStates = new Set(['maine', 'nebraska']);
    for (const [unit, leaderId] of Object.entries(leaders)) {
      const ev = info.byDistrict.get(unit) ?? 0;
      electoralVotes[unit] = ev;
      totalUnits += ev;
      const allocation = new Map<number, number>();
      const unitDistricts = localDistricts?.filter(district => district.unitKey === unit) ?? [];
      const splitByDistrict = districtMethodStates.has(unit)
        && unitDistricts.length > 0
        && unitDistricts.length === ev - 2;
      if (splitByDistrict) {
        allocation.set(leaderId, 2);
        for (const district of unitDistricts) {
          if (district.leaderId === null) continue;
          allocation.set(district.leaderId, (allocation.get(district.leaderId) ?? 0) + 1);
        }
      } else {
        allocation.set(leaderId, ev);
      }
      const allocationRecord: Record<string, number> = {};
      for (const [candidateId, votes] of allocation) {
        allocationRecord[String(candidateId)] = votes;
        totals[String(candidateId)] = (totals[String(candidateId)] ?? 0) + votes;
      }
      electoralVoteAllocations[unit] = allocationRecord;
    }
    if (totalUnits <= 0) return undefined;
    return {
      states: {
        unit: 'electoral-votes',
        leaders,
        shares,
        electoralVotes,
        electoralVoteAllocations,
        totals,
        totalUnits,
        majorityUnits: Math.floor(totalUnits / 2) + 1,
        ...(localDistricts ? { districts: localDistricts } : {}),
      },
    };
  }
  return { regions: { leaders, shares, ...(localDistricts ? { districts: localDistricts } : {}) } };
}

function attachElectoralTotals(
  rows: PresidentialResultRow[],
  states: PresidentialStateBreakdown,
): PresidentialResultRow[] {
  const statesWon: Record<string, number> = {};
  for (const winnerId of Object.values(states.leaders)) {
    statesWon[String(winnerId)] = (statesWon[String(winnerId)] ?? 0) + 1;
  }
  return rows.map(row => ({
    ...row,
    electoralVotes: states.totals[String(row.candidateId)] ?? 0,
    statesWon: statesWon[String(row.candidateId)] ?? 0,
  }));
}

function sortElectoralRows(rows: PresidentialResultRow[]): PresidentialResultRow[] {
  return [...rows].sort((a, b) =>
    (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0)
    || b.votes - a.votes
    || a.candidateId - b.candidateId);
}

export interface FinalizePresidentialInput {
  country: string;
  results: PollResult[];
  blocStats?: BlocStatistics[];
  votingData: number[][];
  countryData: Country;
  candidates: Candidate[];
  pollNumber: number;
  approvalVote?: ReadonlyMap<number, number>;
  approvalTurnout?: ReadonlyMap<number, number>;
  /** Simulated district/state tally from the final poll (preferred over legacy projection). */
  districtVotes?: DistrictTally[];
  /** Optional config override for deterministic fixtures; runtime uses the bundled country map. */
  districtConfig?: CountryDistricts;
  /** Active regional effects to carry into simulated runoff polls. */
  regionalEffects?: Record<string, Record<string, RegionalEffect>>;
  /** Ballot-only national opportunity cost while a regional ground game is focused. */
  regionalFocusPenalty?: number;
}

function presidentialRunoffOptions(input: FinalizePresidentialInput) {
  return {
    recordChoices: true,
    ...(input.regionalEffects ? { regionalEffects: input.regionalEffects } : {}),
    ...(input.regionalFocusPenalty ? { regionalFocusPenalty: input.regionalFocusPenalty } : {}),
  };
}

/** Legacy fixture/old-save finalization uses the anchored projection path unless district tallies were supplied. */
function runoffDistrictConfig(input: FinalizePresidentialInput): CountryDistricts | undefined {
  if (!input.districtVotes) return undefined;
  return input.districtConfig ?? getPresidentialDistrictConfig(input.country) ?? getCountryDistricts(input.country);
}

function roundResult(
  round: 1 | 2 | 3,
  results: PollResult[],
  blocStats: BlocStatistics[] | undefined,
  country: string,
  districtConfig?: CountryDistricts,
  districtVotes?: DistrictTally[],
): { snapshot: PresidentialRoundResult; rows: PresidentialResultRow[] } {
  const rows = buildPresidentialResultRows(results);
  const projection = projectPresidentialBreakdownFromDistrictVotes(country, districtVotes, districtConfig);
  const regions = projection?.regions
    ?? projectPresidentialRegions(country, blocStats, rows, districtConfig);
  return {
    snapshot: { round, results: rows, ...(regions ? { regions } : {}) },
    rows,
  };
}

function finalizeElectoralCollegeElection(input: FinalizePresidentialInput): PresidentialElectionState | undefined {
  const { country, results, blocStats } = input;
  const states = projectPresidentialBreakdownFromDistrictVotes(country, input.districtVotes, input.districtConfig)?.states
    ?? projectElectoralCollegeStates(country, blocStats, results);
  if (!states) return undefined;
  const config = getCountryDistricts(country);
  const rows = sortElectoralRows(attachElectoralTotals(buildPresidentialResultRows(results), states));
  const firstRound: PresidentialRoundResult = { round: 1, results: rows, states };
  const majorityWinner = rows.find(row => (row.electoralVotes ?? 0) >= states.majorityUnits);
  if (majorityWinner) {
    return {
      system: 'electoral-college',
      firstRound,
      winnerId: majorityWinner.candidateId,
      runoff: false,
    };
  }

  // No electoral-vote majority: the top two advance to a contingent election in
  // which each of the 50 state delegations casts one vote for the finalist
  // with the higher state share (DC does not vote in a contingent election).
  // 26 of 50 state delegations are needed to win.
  const finalists = [...rows]
    .sort((a, b) =>
      (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0)
      || (b.statesWon ?? 0) - (a.statesWon ?? 0)
      || b.votes - a.votes
      || a.candidateId - b.candidateId)
    .slice(0, 2);
  const firstFinalist = finalists[0];
  const secondFinalist = finalists[1];
  if (!firstFinalist || !secondFinalist) {
    return { system: 'electoral-college', firstRound, winnerId: rows[0].candidateId, runoff: false };
  }
  const firstId = firstFinalist.candidateId;
  const secondId = secondFinalist.candidateId;
  const delegationLeaders: Record<string, number> = {};
  const delegationShares: Record<string, Record<string, number>> = {};
  const delegationTotals: Record<string, number> = { [String(firstId)]: 0, [String(secondId)]: 0 };
  const districtIds = config
    ? config.districts
      .filter(district => district.name !== 'District of Columbia')
      .map(district => district.id)
      .filter(id => states.leaders[id] !== undefined)
    : Object.keys(states.leaders).sort((a, b) => a.localeCompare(b));
  for (const districtId of districtIds) {
    const stateShares = states.shares[districtId] ?? {};
    const firstShare = stateShares[String(firstId)] ?? 0;
    const secondShare = stateShares[String(secondId)] ?? 0;
    const sum = firstShare + secondShare;
    const normalizedFirst = sum > 0 ? (firstShare / sum) * 100 : 50;
    const normalizedSecond = 100 - normalizedFirst;
    let winnerId: number;
    if (firstShare > secondShare) winnerId = firstId;
    else if (secondShare > firstShare) winnerId = secondId;
    else if (firstFinalist.votes !== secondFinalist.votes) {
      winnerId = firstFinalist.votes > secondFinalist.votes ? firstId : secondId;
    } else {
      winnerId = firstId < secondId ? firstId : secondId;
    }
    delegationLeaders[districtId] = winnerId;
    delegationShares[districtId] = {
      [String(firstId)]: normalizedFirst,
      [String(secondId)]: normalizedSecond,
    };
    delegationTotals[String(winnerId)] = (delegationTotals[String(winnerId)] ?? 0) + 1;
  }
  const totalUnits = Object.values(delegationTotals).reduce((sum, value) => sum + value, 0);
  const majorityUnits = Math.floor(totalUnits / 2) + 1;
  let winnerId: number;
  if ((delegationTotals[String(firstId)] ?? 0) >= majorityUnits) winnerId = firstId;
  else if ((delegationTotals[String(secondId)] ?? 0) >= majorityUnits) winnerId = secondId;
  else if ((firstFinalist.electoralVotes ?? 0) !== (secondFinalist.electoralVotes ?? 0)) {
    winnerId = (firstFinalist.electoralVotes ?? 0) > (secondFinalist.electoralVotes ?? 0) ? firstId : secondId;
  } else if (firstFinalist.votes !== secondFinalist.votes) {
    winnerId = firstFinalist.votes > secondFinalist.votes ? firstId : secondId;
  } else {
    winnerId = firstId < secondId ? firstId : secondId;
  }
  const secondRows: PresidentialResultRow[] = finalists.map(row => {
    const count = delegationTotals[String(row.candidateId)] ?? 0;
    return {
      candidateId: row.candidateId,
      party: row.party,
      leader: row.leader,
      colour: row.colour,
      isPlayer: row.isPlayer,
      votes: count,
      percentage: totalUnits > 0 ? (count / totalUnits) * 100 : 0,
      statesWon: count,
    };
  }).sort((a, b) => b.votes - a.votes || a.candidateId - b.candidateId);
  const secondStates: PresidentialStateBreakdown = {
    unit: 'state-delegations',
    leaders: delegationLeaders,
    shares: delegationShares,
    electoralVotes: states.electoralVotes,
    totals: delegationTotals,
    totalUnits,
    majorityUnits,
  };
  return {
    system: 'electoral-college',
    firstRound,
    secondRound: { round: 2, results: secondRows, states: secondStates },
    winnerId,
    finalistIds: [firstId, secondId],
    runoff: true,
  };
}

function buildRunoffTransfers(
  firstChoices: readonly number[] | undefined,
  runoffChoices: readonly number[] | undefined,
): PresidentialTransferEntry[] | undefined {
  if (!firstChoices?.length || !runoffChoices?.length || firstChoices.length !== runoffChoices.length) return undefined;
  const flows = new Map<string, PresidentialTransferEntry>();
  for (let voter = 0; voter < firstChoices.length; voter++) {
    const rawFrom = firstChoices[voter];
    const rawTo = runoffChoices[voter];
    const fromCandidateId = Number.isSafeInteger(rawFrom) && rawFrom >= 0 ? rawFrom : null;
    const toCandidateId = Number.isSafeInteger(rawTo) && rawTo >= 0 ? rawTo : null;
    const key = `${fromCandidateId ?? 'abstain'}->${toCandidateId ?? 'abstain'}`;
    const existing = flows.get(key);
    if (existing) existing.count += 1;
    else flows.set(key, { fromCandidateId, toCandidateId, count: 1 });
  }
  return [...flows.values()].sort((a, b) =>
    b.count - a.count
    || (a.fromCandidateId ?? Number.MAX_SAFE_INTEGER) - (b.fromCandidateId ?? Number.MAX_SAFE_INTEGER)
    || (a.toCandidateId ?? Number.MAX_SAFE_INTEGER) - (b.toCandidateId ?? Number.MAX_SAFE_INTEGER));
}

/**
 * Resolve Nigeria's section 134 presidential election (1999 Constitution, as
 * amended). First election: the candidate with the highest number of votes
 * cast must also have at least one-quarter of the votes cast in at least
 * two-thirds of the 36 states and the FCT (counted as 25 of 37 units). With
 * only two candidates the national condition is a strict majority of votes
 * cast (section 134(1)). If nobody qualifies, section 134(3)–(4) holds a
 * second election within 21 days between the vote leader and the remaining
 * candidate with a majority of votes in the highest number of states (ties
 * broken by total votes), requiring a majority of votes cast and the same
 * 25% spread. If neither qualifies, section 134(5) holds a third election
 * within 21 days between the same two candidates, decided by a simple majority
 * of votes cast. The game simulates the second and third elections from the
 * actual electorate's preferences between the two candidates, with no
 * separate campaign weeks in between.
 */
function finalizePluralitySpreadElection(
  input: FinalizePresidentialInput,
  districtConfig: CountryDistricts | undefined,
): PresidentialElectionState | undefined {
  const { country, results, votingData, countryData, candidates, pollNumber } = input;
  const firstRound = roundResult(1, results, input.blocStats, country, districtConfig, input.districtVotes);
  const firstRows = firstRound.snapshot.results;
  if (!firstRows.length) return undefined;
  const sortedByVotes = [...firstRows].sort((a, b) =>
    b.votes - a.votes
    || (Number.isFinite(b.percentage) && Number.isFinite(a.percentage) ? b.percentage - a.percentage : 0)
    || a.candidateId - b.candidateId);
  const leader = sortedByVotes[0];
  if (!leader) return undefined;
  if (sortedByVotes.length < 2) {
    return {
      system: 'plurality-spread',
      firstRound: firstRound.snapshot,
      winnerId: leader.candidateId,
      runoff: false,
    };
  }

  const spreadRule = districtConfig?.presidentialSpread;
  const firstSpreadMet = !spreadRule
    || presidentialSpreadStatus(firstRound.snapshot.regions, leader.candidateId, spreadRule).met;
  // More than two candidates: the national test is the highest number of
  // votes cast (section 134(2)). Exactly two candidates: a majority of votes
  // cast is required (section 134(1)).
  const firstNationalMet = sortedByVotes.length > 2 || hasMajorityOfVotesCast(leader.candidateId, firstRows);
  if (firstNationalMet && firstSpreadMet) {
    return {
      system: 'plurality-spread',
      firstRound: firstRound.snapshot,
      winnerId: leader.candidateId,
      runoff: false,
    };
  }

  const selection = selectPresidentialSecondElectionCandidates(firstRows, firstRound.snapshot.regions);
  if (!selection) return undefined;
  const pair = [selection.firstId, selection.secondId].map(candidateId => {
    const live = candidates.find(candidate => candidate.id === candidateId);
    return live ? cloneCandidate(live) : undefined;
  });
  const firstFinalist = pair[0];
  const secondFinalist = pair[1];
  if (!firstFinalist || !secondFinalist) return undefined;
  const finalistPairs = [firstFinalist, secondFinalist] as [Candidate, Candidate];

  const firstRoundChoices = getEngineState().lastChoices
    ? [...getEngineState().lastChoices!]
    : undefined;
  const secondPoll = conductPoll(
    votingData.map(row => [...row]),
    finalistPairs.map(candidate => cloneCandidate(candidate)),
    pollNumber + 1,
    countryData,
    true,
    input.approvalVote,
    input.approvalTurnout,
    undefined,
    runoffDistrictConfig(input),
    presidentialRunoffOptions(input),
  );
  const secondTransfers = buildRunoffTransfers(firstRoundChoices, secondPoll.voterChoices);
  const secondRound = roundResult(2, secondPoll.results, secondPoll.blocStats, country, districtConfig, secondPoll.districtVotes);
  if (secondTransfers) secondRound.snapshot.transfers = secondTransfers;

  const secondWinner = secondRound.snapshot.results.find(row => {
    const majority = hasMajorityOfVotesCast(row.candidateId, secondRound.snapshot.results);
    const spread = !spreadRule
      || presidentialSpreadStatus(secondRound.snapshot.regions, row.candidateId, spreadRule).met;
    return majority && spread;
  });
  const finalistIds: [number, number] = [firstFinalist.id, secondFinalist.id];
  if (secondWinner) {
    return {
      system: 'plurality-spread',
      firstRound: firstRound.snapshot,
      secondRound: secondRound.snapshot,
      winnerId: secondWinner.candidateId,
      finalistIds,
      runoff: true,
    };
  }

  // Section 134(5): another election between the same two candidates within
  // 21 days; a simple majority of votes cast decides the presidency.
  const thirdPoll = conductPoll(
    votingData.map(row => [...row]),
    finalistPairs.map(candidate => cloneCandidate(candidate)),
    pollNumber + 2,
    countryData,
    true,
    input.approvalVote,
    input.approvalTurnout,
    undefined,
    runoffDistrictConfig(input),
    presidentialRunoffOptions(input),
  );
  const thirdRound = roundResult(3, thirdPoll.results, thirdPoll.blocStats, country, districtConfig, thirdPoll.districtVotes);
  const thirdRows = thirdRound.snapshot.results;
  const majorityWinner = thirdRows.find(row => hasMajorityOfVotesCast(row.candidateId, thirdRows));
  const fallbackWinner = [...thirdRows].sort((a, b) =>
    b.votes - a.votes
    || (Number.isFinite(b.percentage) && Number.isFinite(a.percentage) ? b.percentage - a.percentage : 0)
    || a.candidateId - b.candidateId)[0];
  const thirdWinner = majorityWinner ?? fallbackWinner;
  if (!thirdWinner) return undefined;
  return {
    system: 'plurality-spread',
    firstRound: firstRound.snapshot,
    secondRound: secondRound.snapshot,
    thirdRound: thirdRound.snapshot,
    winnerId: thirdWinner.candidateId,
    finalistIds,
    runoff: true,
  };
}

/**
 * Resolve a presidential election at the final first-round poll.
 *
 * Two-round countries (France, Brazil, Turkey, Poland, Argentina, Portugal,
 * Indonesia, Chile, Finland, Czechia and Colombia) use this path: a candidate who meets
 * the first-round win rule wins outright, otherwise the top two advance and the
 * runoff is simulated from the actual electorate's preferences between them.
 * The default rule is more than 50%; a country config can supply
 * `presidentialFirstRound` (Argentina: more than 45% of valid affirmative votes,
 * or at least 40% with a lead of more than 10 percentage points over the
 * runner-up). Indonesia additionally requires its configured provincial spread
 * (at least 20% in at least 20 of 38 provinces). Brazil uses its 27 states,
 * Turkey its 81 provinces, Argentina its 24 provincial districts, Poland its 16
 * voivodeships, Portugal its 22 Assembly constituencies, Finland its 13
 * vaalipiirit, Czechia its 14 regions, Chile its 16 administrative regions
 * and Colombia its 33 departments as map layers.
 *
 * Nigeria uses 'plurality-spread': a qualified-plurality first election with
 * the section 134 spread requirement and special second/third elections.
 * (at least 20% in at least 20 of 38 provinces) and Kenya requires at least 25%
 * in at least 24 of its 47 counties. Brazil uses its 27 states, Turkey its 81
 * provinces, Argentina its 24 provincial districts, Kenya its 47 counties,
 * Poland its 16 voivodeships, Portugal its 22 Assembly constituencies, Finland
 * its 13 vaalipiirit and Czechia its 14 regions as map layers. Chile's
 * presidential breakdown uses the 16-region base layer; its 28 Chamber
 * districts live in a separate district-pr mode layer.
 *
 * The USA uses the Electoral College projected onto the 50-state + DC map:
 * each state's top candidate wins its electoral votes (2020 House seats + two
 * Senators; DC has three), 270 of 538 win the presidency, and a contingent
 * election between the top two electoral-vote finishers resolves a hung
 * college by the 50 state delegations.
 */
export function finalizePresidentialElection(input: FinalizePresidentialInput): PresidentialElectionState | undefined {
  const { country, results, votingData, countryData, candidates, pollNumber } = input;
  if (!results.length) return undefined;
  if (presidentialSystemForCountry(country) === 'electoral-college') {
    return finalizeElectoralCollegeElection(input);
  }
  const districtConfig = input.districtConfig ?? getPresidentialDistrictConfig(country) ?? getCountryDistricts(country);
  if (presidentialSystemForCountry(country) === 'plurality-spread') {
    return finalizePluralitySpreadElection(input, districtConfig);
  }
  const firstRound = roundResult(1, results, input.blocStats, country, districtConfig, input.districtVotes);
  const sorted = [...results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id);
  const first = sorted[0];
  if (!first) return undefined;

  if (presidentialSystemForCountry(country) === 'plurality') {
    return {
      system: 'plurality',
      firstRound: firstRound.snapshot,
      winnerId: first.candidate.id,
      runoff: false,
    };
  }

  const spreadRule = districtConfig?.presidentialSpread;
  const meetsSpread = !spreadRule
    || presidentialSpreadStatus(firstRound.snapshot.regions, first.candidate.id, spreadRule).met;
  const firstRoundStatus = presidentialFirstRoundStatus(
    first.percentage,
    sorted[1]?.percentage,
    districtConfig?.presidentialFirstRound,
  );
  if (sorted.length < 2 || (firstRoundStatus.met && meetsSpread)) {
    return {
      system: 'two-round',
      firstRound: firstRound.snapshot,
      winnerId: first.candidate.id,
      runoff: false,
    };
  }

  const finalistPairs = sorted.slice(0, 2).map(row => {
    const live = candidates.find(candidate => candidate.id === row.candidate.id);
    return cloneCandidate(live ?? row.candidate);
  });
  const firstRoundChoices = getEngineState().lastChoices
    ? [...getEngineState().lastChoices!]
    : undefined;
  const runoff = conductPoll(
    votingData.map(row => [...row]),
    finalistPairs,
    pollNumber + 1,
    countryData,
    true,
    input.approvalVote,
    input.approvalTurnout,
    undefined,
    runoffDistrictConfig(input),
    presidentialRunoffOptions(input),
  );
  const transfers = buildRunoffTransfers(firstRoundChoices, runoff.voterChoices);
  const secondRound = roundResult(2, runoff.results, runoff.blocStats, country, districtConfig, runoff.districtVotes);
  if (transfers) secondRound.snapshot.transfers = transfers;
  const secondSorted = [...runoff.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidate.id - b.candidate.id);
  const winner = secondSorted[0];
  const runnerUp = secondSorted[1];
  if (!winner || !runnerUp) return undefined;

  return {
    system: 'two-round',
    firstRound: firstRound.snapshot,
    secondRound: secondRound.snapshot,
    winnerId: winner.candidate.id,
    finalistIds: [finalistPairs[0].id, finalistPairs[1].id] as [number, number],
    runoff: true,
  };
}
