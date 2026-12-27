import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import {
  Event,
  MAX_FEED_ITEMS,
  STANDING_PER_POINT,
  NewsItem,
  NewsItemCategory,
  PlayerRole,
  PollResult,
  SnapElection,
  type GameState,
} from '@/types/game';
import type { BlocStatistics, PollingSnapshot } from '@/types/game';
import type { PartyDissolutionNotice } from '@/lib/gameEngine';
import type { PresidentialWithdrawalNotice } from '@/lib/presidentialWithdrawals';
import type { EventVariables } from '@/lib/eventTemplates';
import { getPaperAssignment } from '@/lib/newsPaperStyles';
import { getElectionWeek } from '@/lib/snapElection';
import {
  SURGE_MESSAGES,
  LOSE_MESSAGES,
  STEADY_MESSAGES,
  MIXED_MESSAGES,
  OVERTAKE_TEMPLATES,
  PRESIDENTIAL_OVERTAKE_TEMPLATES,
  HEAD_OF_GOVERNMENT_POLLING_TEMPLATES,
  COALITION_PARTNER_POLLING_TEMPLATES,
  OPPOSITION_SURGE_TEMPLATES,
  OPPOSITION_LOSE_TEMPLATES,
} from '@/lib/newsTemplates';

/**
 * The weekly newsroom.
 *
 * Everything that composes the feed lives here: substitution, factual `detail`
 * lines, outlet assignment, ordering and caps. The reducer's job is to work out
 * *what happened*; this module decides how it is printed. Keeping it separate
 * stops `reducerLogic` (already >1000 lines) growing any further.
 */

const PRIORITY_ORDER: Record<NewsItem['priority'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

// ─── Substitution ────────────────────────────────────────────────────────────

/** "Civic Democratic Party's" / "Liberal Democrats'" — correct English possessive. */
export function possessive(name: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return '';
  return /s$/i.test(trimmed) ? `${trimmed}'` : `${trimmed}'s`;
}

/**
 * Replaces {placeholders} with explicit vars first, then with country/generic
 * event variables. Anything unresolvable is left intact for the caller to spot.
 */
export function substituteNewsVariables(
  template: string,
  vars: Record<string, string>,
  eventVars: EventVariables | null,
  country: string
): string {
  let text = template;
  Object.keys(vars).forEach(key => {
    if (!vars[key]) return;
    // {party}'s must become "Liberal Democrats'" rather than "Liberal Democrats's".
    text = text.replace(new RegExp(`\\{${key}\\}'s`, 'g'), possessive(vars[key]));
    const re = new RegExp(`\\{${key}\\}`, 'g');
    text = text.replace(re, vars[key]);
  });

  if (text.includes('{country}')) {
    text = text.replace(/\{country\}/g, country);
  }

  if (eventVars) {
    text = text.replace(/\{(\w+)\}/g, (match, key) => {
      if (vars[key] !== undefined) return vars[key];
      if (key === 'country') return country;

      const countryVars = eventVars.countrySpecific?.[country];
      const hasCountry = countryVars && countryVars[key] && countryVars[key].length > 0;
      const hasGeneric = eventVars.generic?.[key] && eventVars.generic[key].length > 0;

      if (hasCountry) {
        return countryVars[key][Math.floor(Math.random() * countryVars[key].length)];
      }
      if (hasGeneric) {
        return eventVars.generic[key][Math.floor(Math.random() * eventVars.generic[key].length)];
      }
      return match;
    });
  }

  return text;
}

// ─── Item construction ───────────────────────────────────────────────────────

let fallbackCounter = 0;

/** Builds a NewsItem with a stable id when the caller has nothing better. */
export function newsItem(
  text: string,
  options: {
    priority?: NewsItem['priority'];
    category?: NewsItemCategory;
    detail?: string;
    dateline?: string;
    id?: string;
    role?: PlayerRole;
    storyId?: string;
    storyTitle?: string;
    storyWeek?: number;
    storyTotalWeeks?: number;
  } = {}
): NewsItem {
  const detail = options.detail?.trim();
  return {
    id: options.id ?? `n${++fallbackCounter}:${text.slice(0, 48)}`,
    text,
    priority: options.priority ?? 'medium',
    category: options.category,
    detail: detail ? detail : undefined,
    dateline: options.dateline,
    role: options.role,
    storyId: options.storyId,
    storyTitle: options.storyTitle,
    storyWeek: options.storyWeek,
    storyTotalWeeks: options.storyTotalWeeks,
  };
}

function coverageShare(share: number): string {
  if (share > 0 && share < 0.1) return 'less than 0.1%';
  return `${share.toFixed(1)}%`;
}

export function partyDissolutionCoverage(
  notice: PartyDissolutionNotice, week: number,
  openingShares: Record<string, number>, blocs: readonly BlocStatistics[] = [],
): NewsItem {
  const { party, leader, voteShare, lowPolls, dissolved, seats, seatMode } = notice;
  const openingShare = openingShares[party];
  const quietExit = voteShare < 0.5 && !(openingShare >= 8);
  const headlines = !dissolved
    ? [`${party} struggles to reach voters`, `Polling slump continues for ${party}`]
    : quietExit ? [`${party} quietly winds down`, `${leader} closes down ${party} after support dwindles`]
      : [`${party} disbands after a prolonged polling slump`, `${leader} announces the end of ${party}`];
  const latest = seatMode
    ? `The party holds ${seats ?? 0} seats and polled ${coverageShare(voteShare)} nationally.`
    : voteShare === 0 ? 'The party received no votes in the latest poll.'
      : voteShare >= 2.95 ? 'The party came in just under 3% in the latest poll.'
        : `The party polled ${coverageShare(voteShare)} nationally.`;
  const streak = seatMode
    ? dissolved ? 'It had been below 3% with no projected seats for at least 15 consecutive polls.'
      : `It has been below 3% with no projected seats for ${lowPolls} consecutive polls.`
    : dissolved ? 'It had been below 3% for at least 15 consecutive polls.'
      : `It has been below 3% for ${lowPolls} consecutive polls.`;
  let context = openingShare >= 8
    ? `It opened the term on ${coverageShare(openingShare)}.` : '';
  if (dissolved && voteShare > 0 && !context) {
    const strongest = blocs.reduce<BlocStatistics | undefined>((best, bloc) => {
      const support = bloc.percentages[party] ?? 0;
      return bloc.weight >= 0.04 && support >= 8 && (!best || support > best.percentages[party]) ? bloc : best;
    }, undefined);
    if (strongest) context = `Support still reached ${coverageShare(strongest.percentages[party])} among ${strongest.blocName} bloc members.`;
  }
  return newsItem(headlines[(week + notice.id) % headlines.length], {
    id: `dissolution:${week}:${notice.id}`, category: 'dissolution',
    priority: dissolved && !quietExit ? 'high' : 'medium',
    detail: [latest, streak, context].filter(Boolean).join(' '),
  });
}

export function presidentialWithdrawalCoverage(
  notice: PresidentialWithdrawalNotice, week: number,
  openingShares: Record<string, number>, blocs: readonly BlocStatistics[] = [],
): NewsItem {
  const { party, leader, voteShare, lowPolls, withdrawn, endorsement } = notice;
  const threshold = notice.threshold ?? 5;
  const openingShare = openingShares[party];
  const headlines = !withdrawn
    ? [
        `${leader} faces pressure to stand down`,
        `${party} campaign struggles to break ${threshold}%`,
        `${leader} urged to reconsider presidential bid`,
      ]
    : endorsement
      ? [
          `${leader} drops out and backs ${endorsement.leader}`,
          `${party} candidate withdraws, endorses ${endorsement.party}`,
          `${leader} ends presidential bid and endorses ${endorsement.leader}`,
        ]
      : [
          `${leader} withdraws from presidential race`,
          `${party} presidential bid ends as ${leader} drops out`,
          `${leader} ends presidential campaign without an endorsement`,
        ];
  const latest = `The ${party} candidate polled ${coverageShare(voteShare)} in the latest poll.`;
  const streak = withdrawn
    ? `They had been below ${threshold}% for at least ${lowPolls} consecutive polls.`
    : `They have been below ${threshold}% for ${lowPolls} consecutive polls.`;
  const parts = [latest, streak];
  if (openingShare !== undefined && openingShare >= threshold) {
    parts.push(`They opened the campaign on ${coverageShare(openingShare)}.`);
  }
  if (withdrawn) {
    parts.push(endorsement
      ? `They endorsed ${endorsement.leader} (${endorsement.party}).`
      : 'No endorsement was made.');
    const strongest = blocs.reduce<BlocStatistics | undefined>((best, bloc) => {
      const support = bloc.percentages[party] ?? 0;
      return bloc.weight >= 0.04 && support >= 8 && (!best || support > best.percentages[party]) ? bloc : best;
    }, undefined);
    if (!endorsement && strongest) {
      parts.push(`Support still reached ${coverageShare(strongest.percentages[party])} among ${strongest.blocName} bloc members.`);
    }
  }
  return newsItem(headlines[(week + notice.candidateId) % headlines.length], {
    id: `withdrawal:${week}:${notice.candidateId}`,
    category: 'withdrawal',
    priority: withdrawn ? 'high' : 'medium',
    detail: parts.join(' '),
  });
}

export function partySplitDetail(party: string, votes: number | undefined, governing: boolean, breakaway: boolean): string {
  const share = votes === undefined ? '' : `${party} polled ${coverageShare(votes)} before the split.`;
  const aftermath = breakaway
    ? (governing ? 'The parent party remains in government.' : 'The parent party continues under its existing leadership.')
    : (governing ? 'The recognised successor takes the party’s place in government.' : 'Both wings now campaign separately.');
  return [share, aftermath].filter(Boolean).join(' ');
}

export function partyMergerDetail(first: string, second: string, shares: Record<string, number>): string | undefined {
  if (shares[first] === undefined || shares[second] === undefined) return;
  return `Before the merger, ${first} polled ${coverageShare(shares[first])} and ${second} polled ${coverageShare(shares[second])}.`;
}

export function governmentCollapseAnnouncement(state: Pick<GameState, 'governmentCollapse' | 'snapElection' | 'totalPolls' | 'completedCampaignWeeks'>): NewsItem | undefined {
  const collapse = state.governmentCollapse;
  if (!collapse) return undefined;
  const electionWeek = getElectionWeek(state);
  const electionDate = campaignDate(campaignWeekAt(state.completedCampaignWeeks, electionWeek));
  const election = state.snapElection ? 'snap election' : 'election';
  return newsItem(collapse.reason === 'confidence-lost'
    ? `Government loses confidence and enters caretaker status ahead of the ${election} on ${electionDate}`
    : `Government falls as caretaker administration takes over ahead of the ${election} on ${electionDate}`, {
    id: `caretaker:${collapse.week}`, category: 'government', priority: 'critical',
  });
}

export function snapElectionAnnouncement(election: SnapElection, officeTitle: string, completedCampaignWeeks?: number): NewsItem {
  const electionDate = campaignDate(campaignWeekAt(completedCampaignWeeks, election.electionWeek));
  const headline = election.reason === 'leadership-challenge'
    ? `${officeTitle} ${election.leader} calls snap election for ${electionDate} amid leadership challenge`
    : election.reason === 'fresh-mandate'
      ? `${officeTitle} ${election.leader} calls snap election for ${electionDate} to seek a fresh mandate`
      : election.reason === 'confidence-lost'
      ? `Snap election called for ${electionDate} after ${election.party} government loses confidence`
      : `Snap election called for ${electionDate} after ${officeTitle} ${election.leader} steps down`;
  return newsItem(
    headline,
    { priority: 'critical', category: 'government', id: `snap-election:${election.calledWeek}` }
  );
}

export function governmentPressureNews(
  previousApproval: number, approval: number, leadParty: string, week: number
): NewsItem | undefined {
  const severe = previousApproval >= 20 && approval < 20;
  if (!severe && !(previousApproval >= 30 && approval < 30)) return undefined;
  return newsItem(
    severe
      ? `Calls for a confidence vote mount as ${leadParty} government approval sinks below 20%`
      : `Opposition calls on ${leadParty} government to resign as approval falls below 30%`,
    {
      priority: severe ? 'critical' : 'high',
      category: 'government',
      detail: `Government approval fell from ${previousApproval.toFixed(1)}% to ${approval.toFixed(1)}%.`,
      id: `government-pressure:${week}:${severe ? 20 : 30}`,
    }
  );
}

/** `+1.8` / `-0.4`, for detail lines. */
export function signed(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(digits)}`;
}

/** The bloc where a party is strongest, if bloc data is available. */
export function strongestBlocForParty(
  party: string,
  blocStats: BlocStatistics[] | undefined
): { blocName: string; percentage: number } | null {
  if (!blocStats || blocStats.length === 0) return null;
  let best: { blocName: string; percentage: number } | null = null;
  for (const bloc of blocStats) {
    const pct = bloc.percentages?.[party];
    if (typeof pct !== 'number') continue;
    if (!best || pct > best.percentage) {
      best = { blocName: bloc.blocName, percentage: pct };
    }
  }
  return best;
}

/**
 * The factual basis for a polling headline: the national figure and change,
 * plus the bloc where the party is strongest. Never invents a number.
 */
export function pollingDetail(
  result: PollResult,
  blocStats: BlocStatistics[] | undefined
): string {
  const national = `National ${result.percentage.toFixed(1)}% (${signed(result.change ?? 0)} pp)`;
  const bloc = strongestBlocForParty(result.candidate.party, blocStats);
  // Standing is the accumulated effect of the campaign's decisions; showing it
  // makes an action's consequence visible in the coverage itself.
  const standing = (result.candidate.base_utility_modifier ?? 0) / STANDING_PER_POINT;
  const standingNote = Math.abs(standing) >= 0.25
    ? `Standing ${standing > 0 ? '+' : ''}${standing.toFixed(1)}`
    : '';
  const parts = [standingNote, bloc ? `${bloc.blocName} bloc ${bloc.percentage.toFixed(1)}%` : '', national].filter(Boolean);
  return parts.join(' · ');
}

// ─── Polling coverage ────────────────────────────────────────────────────────

const POLLING_TREND_WINDOW = 10;
const MIN_TREND_POLLS = 5;

interface PollingNewsInput {
  results: Array<PollResult & { change: number }>;
  incumbentParties: readonly string[];
  eventVariables: EventVariables | null;
  country: string;
  leaderTitle: string;
  week: number;
  blocStats?: BlocStatistics[];
  history: Pick<GameState, 'pollingHistory' | 'pastPollingTerms'>;
  changedParties?: readonly string[];
  /** Presidential races foreground candidate names over party labels. */
  presidential?: boolean;
}

function sustainedPollingChange(result: PollResult, previous: PollingSnapshot[], isHead: boolean) {
  const { candidate: { id, party }, percentage } = result;
  const observations: { share: number; reported?: 1 | -1 }[] = [];
  for (const poll of previous) {
    const share = poll?.percentages?.[party];
    if (!Number.isFinite(share)) break;
    observations.push({ share, reported: poll.reportedPollingTrends?.[id] });
    if (Array.isArray(poll.playerPartyChange?.successors) && poll.playerPartyChange.successors.includes(party)) break;
  }
  if (observations.length < MIN_TREND_POLLS) return;

  const minimum = isHead ? 4 : 5;
  const recent = (observations[0].share + observations[1].share) / 2;
  let strongest: { start: number; change: number; span: number; direction: 1 | -1 } | undefined;
  for (let index = observations.length - 1; index >= MIN_TREND_POLLS - 1; index--) {
    const start = observations[index].share;
    const change = percentage - start;
    const direction = change > 0 ? 1 : -1;
    if (Math.abs(change) < minimum || (!isHead && Math.max(start, percentage) < 8)) continue;
    // Confirm the move before the latest poll and against two earlier readings.
    if (Math.min((recent - start) * direction, (recent - observations[index - 1].share) * direction) < minimum / 2) continue;
    const lastReport = observations.findIndex(observation => observation.reported === direction);
    if (lastReport >= 0 && (lastReport < 3 || (percentage - observations[lastReport].share) * direction < 3)) continue;
    if (!strongest || Math.abs(change) > Math.abs(strongest.change)) strongest = { start, change, span: index + 1, direction };
  }
  return strongest;
}

/** Report durable moves prominently and use the remaining slots for single-week polling. */
export function buildPollingCoverage(input: PollingNewsInput) {
  const { results, incumbentParties, eventVariables, country, leaderTitle, blocStats, week, history, presidential = false } = input;
  const leadParty = incumbentParties[0];
  const previous = [
    ...(history.pastPollingTerms ?? []).flatMap(term => term.polls.slice(-POLLING_TREND_WINDOW)),
    ...history.pollingHistory.slice(-POLLING_TREND_WINDOW),
  ].slice(-POLLING_TREND_WINDOW).reverse();

  const trends = results.flatMap(result => {
    const { id, party, name } = result.candidate;
    if (input.changedParties?.includes(party)) return [];
    const isHead = party === leadParty;
    const movement = sustainedPollingChange(result, previous, isHead);
    if (!movement) return [];
    const { start, change, span, direction } = movement;
    const inGovernment = incumbentParties.includes(party);
    const rising = direction > 0;
    const actor = presidential ? name : party;
    const headline = !rising && inGovernment ? `What's gone wrong for ${actor} in government?`
      : `${actor} ${rising ? 'builds support' : 'loses ground'} over ${span} polls`;
    const subject = presidential
      ? `${name} (${party})`
      : isHead ? `Support for ${possessive(`${leaderTitle} ${name}`)} party` : 'National support';
    const from = start.toFixed(1);
    const to = result.percentage.toFixed(1);
    const detail = `${subject} ${rising ? 'rose' : 'fell'} from ${from}% to ${to}% over ${span} polls (${signed(Number(to) - Number(from))} pp).`;
    return [{ id, direction, importance: Math.abs(change) + (isHead ? 2 : 0), item: newsItem(headline, {
      id: `polling-trend:${week}:${id}`,
      priority: Math.abs(change) >= 8 ? 'critical' : 'high',
      category: 'polling', detail, role: inGovernment ? 'government' : incumbentParties.length ? 'opposition' : undefined,
    }) }];
  }).sort((a, b) => b.importance - a.importance).slice(0, 2);

  const trendSubjects = new Set(trends.map(trend => trend.id));
  const weekly = results.filter(result => {
    const magnitude = Math.abs(result.change);
    if (magnitude <= 0.5 || trendSubjects.has(result.candidate.id)) return false;
    const isHead = result.candidate.party === leadParty;
    const probability = 0.05 + result.percentage * 0.015 + (magnitude > 1 ? 0.3 : 0) + (isHead ? 0.25 : 0);
    return magnitude >= 2 || (isHead && magnitude >= 1) || Math.random() < probability;
  }).sort((a, b) => (Math.abs(b.change) + Number(b.candidate.party === leadParty))
    - (Math.abs(a.change) + Number(a.candidate.party === leadParty))).slice(0, 3).map(result => {
    const { id, party, name } = result.candidate;
    const isHead = party === leadParty;
    const isGovParty = incumbentParties.includes(party);
    const rising = result.change > 0;
    const direction = rising ? 'rising' : 'falling';
    // Presidential coverage leads with the candidate's name, but not always:
    // party labels still appear often enough to keep the race recognisable.
    const newsTitle = presidential
      ? (Math.random() < 0.8 ? name : party)
      : isGovParty || Math.random() < 0.7 ? party : name;
    const useOppositionPool = !presidential && !isGovParty && incumbentParties.length > 0 && Math.random() < 0.85;
    const pool = isHead ? HEAD_OF_GOVERNMENT_POLLING_TEMPLATES[direction]
      : isGovParty ? COALITION_PARTNER_POLLING_TEMPLATES[direction]
      : Math.abs(result.change) <= 1 ? (rising ? STEADY_MESSAGES : MIXED_MESSAGES)
      : useOppositionPool ? (rising ? OPPOSITION_SURGE_TEMPLATES : OPPOSITION_LOSE_TEMPLATES)
      : rising ? SURGE_MESSAGES : LOSE_MESSAGES;
    const template = pool[Math.floor(Math.random() * pool.length)];
    const text = substituteNewsVariables(template, { newsTitle, party, officeholder: isHead ? `${leaderTitle} ${name}` : '' },
      eventVariables, country).trim();

    return newsItem(text, {
      id: `polling-week:${week}:${id}`,
      priority: Math.abs(result.change) >= (isHead ? 1.5 : 2) ? 'high' : 'medium',
      category: 'polling',
      detail: pollingDetail(result, blocStats),
      role: isGovParty ? 'government' : incumbentParties.length ? 'opposition' : undefined,
    });
  });
  return { trends, weekly };
}

/** Headlines for a party overtaking another in the rankings. */
export function buildOvertakeItems(
  sortedResults: PollResult[],
  previousResults: Record<string, number>,
  eventVariables: EventVariables | null,
  country: string,
  presidential = false,
): NewsItem[] {
  const items: NewsItem[] = [];
  const minimumShare = presidential ? 5 : 8;
  for (let i = 0; i < sortedResults.length - 1; i++) {
    const partyA = sortedResults[i];
    const partyB = sortedResults[i + 1];
    if (partyA.percentage < minimumShare || partyB.percentage < minimumShare) continue;

    const prevPctA = previousResults[partyA.candidate.party] ?? 0;
    const prevPctB = previousResults[partyB.candidate.party] ?? 0;
    if (prevPctA >= prevPctB) continue;
    if (!presidential && Math.random() >= 0.6) continue;

    const templates = presidential ? PRESIDENTIAL_OVERTAKE_TEMPLATES : OVERTAKE_TEMPLATES;
    const template = templates[Math.floor(Math.random() * templates.length)];
    const actorA = presidential ? partyA.candidate.name : partyA.candidate.party;
    const actorB = presidential ? partyB.candidate.name : partyB.candidate.party;
    const text = substituteNewsVariables(
      template,
      { partyA: actorA, partyB: actorB },
      eventVariables,
      country
    ).trim();
    if (!text) continue;

    const detailA = presidential ? `${partyA.candidate.name} (${partyA.candidate.party})` : partyA.candidate.party;
    const detailB = presidential ? `${partyB.candidate.name} (${partyB.candidate.party})` : partyB.candidate.party;
    items.push(newsItem(text, {
      priority: presidential ? (i === 0 ? 'critical' : 'high') : 'medium',
      category: 'polling',
      detail: `${presidential ? 'Presidential race · ' : ''}${detailA} ${partyA.percentage.toFixed(1)}% (${signed(partyA.percentage - prevPctA)} pp) · ${detailB} ${partyB.percentage.toFixed(1)}% (${signed(partyB.percentage - prevPctB)} pp)`,
    }));
  }
  return items;
}

// ─── Event coverage ─────────────────────────────────────────────────────────

/**
 * The card that guarantees an event is never published without a story behind
 * it: the event's own headline plus the paper it will be read in.
 */
export function buildEventCoverage(
  event: Event,
  options: {
    eventVariables: EventVariables | null;
    country: string;
    role: PlayerRole;
    detail?: string;
    seed?: string;
  }
): NewsItem[] {
  const paper = getPaperAssignment(options.eventVariables, options.country, options.seed ?? event.title);
  const title = event.title.trim();
  if (!title) return [];

  const item = newsItem(title, {
    priority: 'high',
    category: 'event',
    detail: options.detail,
    role: options.role,
    id: `event-${options.seed ?? title}`,
  });
  item.paperName = paper.name;
  item.paperKey = paper.style.key;
  return [item];
}

/** First sentence of a long description, cut at a word boundary. */
function firstSentence(text: string, limit = 150): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const stop = cleaned.search(/[.!?](\s|$)/);
  const sentence = stop >= 0 ? cleaned.slice(0, stop + 1) : cleaned;
  if (sentence.length <= limit) return sentence;
  const cut = sentence.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[,;:]$/, '')}…`;
}

/**
 * A deck event reported as coverage only — no decision attached. Used on quiet
 * weeks so the generic deck still appears between story arcs; the headline often
 * reads as a preview of a decision the player gets later.
 */
export function buildAmbientEventCoverage(event: Event): NewsItem | null {
  const title = event.title.trim();
  if (!title) return null;
  return newsItem(title, {
    priority: 'medium',
    category: 'ambient',
    detail: firstSentence(event.description),
    id: `ambient-${title}`,
  });
}

// ─── Assembly ───────────────────────────────────────────────────────────────

export interface WeeklyFeedInput {
  country: string;
  eventVariables: EventVariables | null;
  week: number;
  priority: NewsItem[];
  event: NewsItem[];
  outcome: NewsItem[];
  story: NewsItem[];
  role: NewsItem[];
  polling: NewsItem[];
  trend: NewsItem[];
  ambient: NewsItem[];
  /** Only used to top the feed up to a readable minimum. */
  fallback?: NewsItem[];
}

/**
 * Orders, de-duplicates, assigns outlets and caps the week's feed.
 *
 * Group order is the tiebreaker inside a priority tier, so a story beat always
 * outranks a generic polling line of the same priority.
 */
export function buildWeeklyFeed(input: WeeklyFeedInput): NewsItem[] {
  const groups: Array<[NewsItem[], number]> = [
    [input.priority, 0],
    [input.event, 1],
    [input.outcome, 2],
    [input.story, 3],
    [input.role, 4],
    [input.trend, 5],
    [input.ambient, 6],
    [input.polling, 7],
    [input.fallback ?? [], 8],
  ];

  const flattened = groups.flatMap(([items, groupIndex]) =>
    items.map((item, index) => ({ item, groupIndex, index }))
  );

  flattened.sort((a, b) => {
    const byPriority = PRIORITY_ORDER[a.item.priority] - PRIORITY_ORDER[b.item.priority];
    if (byPriority !== 0) return byPriority;
    if (a.groupIndex !== b.groupIndex) return a.groupIndex - b.groupIndex;
    return a.index - b.index;
  });

  const MIN_FEED_ITEMS = 3;
  const fallback = flattened.filter(entry => entry.groupIndex === 8);
  const content = flattened.filter(entry => entry.groupIndex !== 8);

  const seen = new Set<string>();
  const output: NewsItem[] = [];

  const accept = (item: NewsItem): boolean => {
    const normalised = item.text.trim().toLowerCase();
    if (!normalised || seen.has(normalised)) return false;
    seen.add(normalised);

    if (!item.paperName) {
      const paper = getPaperAssignment(input.eventVariables, input.country, item.id);
      item.paperName = paper.name;
      item.paperKey = paper.style.key;
    }
    output.push(item);
    return true;
  };

  for (const entry of content) {
    if (accept(entry.item) && output.length >= MAX_FEED_ITEMS) return output;
  }

  // A sparse week reads as a broken screen; top it up with the fallback lines.
  if (output.length < MIN_FEED_ITEMS) {
    for (const entry of fallback) {
      if (accept(entry.item) && output.length >= MIN_FEED_ITEMS) break;
    }
  }

  return output;
}
