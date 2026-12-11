import {
  NewsItem,
  NewsStoryDefinition,
  RunningStory,
  AmbientSignals,
  StoryBeat,
  StoryKind,
  StoryResolution,
  StoryChoice,
  PlayerRole,
  PoliticalValueKey,
  Event,
  MAX_STORY_ITEMS_PER_WEEK,
} from '@/types/game';
import { EventVariables, resolveCountryVariable } from '@/lib/eventTemplates';
import { getPaperAssignment, PaperLean, PaperAssignment } from '@/lib/newsPaperStyles';
import { placesIn, selectCampaignPlace } from '@/lib/places';
import { matchesCampaignSetting } from '@/lib/campaignSetting';

/**
 * Developing stories.
 *
 * A story is a named, week-by-week news arc (Border Crisis, Betting Scandal, …)
 * with its own frozen cast of place variables. Each week it publishes one or two
 * headlines at different outlets; at its climax beat it hands the player a
 * decision (the event modal); once answered, it publishes aftermath coverage that
 * quotes the decision back. Events therefore never happen "out of nowhere":
 * an event is the decision point of a story the feed has already been running.
 *
 * Everything here is pure and React-free. Randomness is read from Math.random
 * (the simulation is already impure — see `calculateNextPollState`).
 */

// ─── Deck loading (mirrors `eventDeck`) ──────────────────────────────────────

let deck: NewsStoryDefinition[] = [];
let status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';

export function getStoryDeck(): NewsStoryDefinition[] {
  return deck;
}

/** Seeds the deck directly (used by tests and by callers that already parsed it). */
export function setStoryDeck(definitions: NewsStoryDefinition[]): void {
  deck = Array.isArray(definitions) ? definitions : [];
  status = deck.length > 0 ? 'ready' : 'error';
}

export function getStoryDeckStatus(): typeof status {
  return status;
}

export function resetStoryDeck(): void {
  deck = [];
  status = 'idle';
}

export async function loadStoryDeck(path: string = '/data/stories.json'): Promise<NewsStoryDefinition[]> {
  if (status === 'ready') return deck;
  status = 'loading';
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    deck = parseStoryDefinitions(raw);
    status = deck.length > 0 ? 'ready' : 'error';
    if (deck.length === 0) console.warn('stories.json contained no usable story definitions.');
    return deck;
  } catch (error) {
    status = 'error';
    console.error('Failed to load the story deck:', error);
    return [];
  }
}

/** Normalises the raw JSON into definitions, dropping anything malformed. */
export function parseStoryDefinitions(raw: unknown): NewsStoryDefinition[] {
  const container = raw as { stories?: unknown } | null;
  const list = Array.isArray(container?.stories)
    ? container!.stories
    : Array.isArray(raw) ? raw : [];
  const out: NewsStoryDefinition[] = [];
  for (const entry of list) {
    const def = entry as Partial<NewsStoryDefinition> | null;
    if (!def || typeof def.id !== 'string' || typeof def.title !== 'string') continue;
    if (!Array.isArray(def.beats) || def.beats.length === 0) continue;
    const climax = def.climax as { beat?: number; event?: Event } | undefined;
    if (!climax || typeof climax.beat !== 'number' || !climax.event) continue;
    if (!Array.isArray(climax.event.choices) || climax.event.choices.length === 0) continue;
    out.push({
      id: def.id,
      title: def.title,
      kind: (def.kind ?? 'policy') as StoryKind,
      role: (def.role ?? 'any') as PlayerRole | 'any',
      countries: Array.isArray(def.countries) ? def.countries : undefined,
      modern: def.modern === true,
      fixedVariables: def.fixedVariables,
      requires: def.requires,
      categories: Array.isArray(def.categories) ? def.categories : [],
      variables: Array.isArray(def.variables) ? def.variables : [],
      beats: def.beats,
      climax: { beat: climax.beat, event: climax.event, choiceAftermath: def.climax?.choiceAftermath },
      aftermath: {
        strong: def.aftermath?.strong ?? [],
        moderate: def.aftermath?.moderate ?? [],
        soft: def.aftermath?.soft ?? [],
      },
    });
  }
  return out;
}

// ─── Contexts ────────────────────────────────────────────────────────────────

export interface StoryContext {
  week: number;
  country: string;
  eventVariables: EventVariables | null;
  playerParty: string;
  playerName: string;
  /** Lead party of the government of the day, if one is seated. */
  leadParty: string | null;
  govParties: string[];
  leadTitle: string;
  leadName?: string;
  approval?: number;
  facts?: StoryFacts;
  recentPlaces?: readonly string[];
  /** False when another event is already queued this week; the climax waits. */
  allowClimax: boolean;
}

type StoryFacts = Partial<Record<'turnout_bloc' | 'turnout_drop' | 'split_parent' | 'split_parties' | 'pivotal_partner', string>>;

function requiresCoalition(def: NewsStoryDefinition) {
  return def.id === 'coalition_fracture' || def.requires === 'coalition' || def.requires === 'pivotal-partner';
}

export interface StoryPickContext {
  country: string;
  facts?: StoryFacts;
  role: PlayerRole;
  recentIds: string[];
  govParties: string[];
  trendAxes: PoliticalValueKey[];
  ambientSignals: AmbientSignals;
}

// ─── Variable substitution ───────────────────────────────────────────────────

/** Tokens the engine supplies at render time (in addition to the JSON variables). */
export const RUNTIME_TOKENS = [
  'player_party',
  'player_name',
  'gov_party',
  'gov_list',
  'lead_party',
  'lead_title',
  'lead_officeholder',
  'newspaper',
  'role_word',
  'junior_partner',
  'week',
  'approval',
  'approval_clause',
  'turnout_bloc', 'turnout_drop', 'split_parent', 'split_parties', 'choice_text',
] as const;

function buildVars(story: RunningStory, ctx: StoryContext): Record<string, string> {
  const govList = ctx.govParties.length > 0
    ? ctx.govParties.join(' and ')
    : 'the government';
  return {
    ...story.variables,
    player_party: ctx.playerParty,
    player_name: ctx.playerName,
    choice_text: story.resolution?.choiceText ?? '',
    gov_party: ctx.leadParty ?? 'the government',
    gov_list: govList,
    lead_party: ctx.leadParty ?? 'the government',
    lead_title: ctx.leadTitle,
    lead_officeholder: ctx.leadParty && ctx.leadName ? `${ctx.leadTitle} ${ctx.leadName}` : 'The government',
    role_word: ctx.leadParty ? 'the government' : 'the campaign',
    week: String(ctx.week),
    approval: ctx.approval !== undefined ? `${Math.round(ctx.approval)}%` : 'unrecorded',
    // Expands to a grammatical clause, or to nothing when no government is seated.
    approval_clause: ctx.approval !== undefined
      ? `, with government approval at ${Math.round(ctx.approval)}%`
      : '',
    junior_partner: story.variables.junior_partner ?? ctx.govParties[1] ?? '',
  };
}

/**
 * Substitutes {token}s; unknown tokens are stripped so a stray placeholder can't
 * reach the player. Doubled articles are collapsed because place values may
 * already carry one ("the Midlands") while a template also supplies "the".
 */
function fill(template: string, vars: Record<string, string>): string {
  const withPossessives = template.replace(/\{(\w+)\}'s/g, (_match, key: string) => {
    const value = vars[key];
    if (!value) return '';
    return /s$/i.test(value.trim()) ? `${value.trim()}'` : `${value.trim()}'s`;
  });
  const cleaned = withPossessives
    .replace(/\{(\w+)\}/g, (_match, key: string) => vars[key] ?? '')
    .replace(/\b([Tt])he\s+the\b/g, (_match, article: string) => `${article}he`)
    .replace(/\bthe\s+([Tt])he\b/g, (_match, article: string) => `${article}he`)
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Place values may begin with a lowercase article ("the Deccan Plateau"),
  // so capitalise the first letter rather than trusting the template's casing.
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// ─── Headline / paper selection ──────────────────────────────────────────────

function chooseHeadline(beat: StoryBeat, lean: PaperLean, rng: () => number): string {
  const pool = lean === 'left' && beat.leftHeadlines?.length
    ? beat.leftHeadlines
    : lean === 'right' && beat.rightHeadlines?.length
      ? beat.rightHeadlines
      : beat.headlines;
  if (!pool || pool.length === 0) return '';
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

function pickPaper(
  ctx: StoryContext,
  seed: string,
  avoid: string[]
): PaperAssignment {
  let assignment = getPaperAssignment(ctx.eventVariables, ctx.country, seed);
  for (let attempt = 1; attempt < 5 && avoid.includes(assignment.name); attempt++) {
    assignment = getPaperAssignment(ctx.eventVariables, ctx.country, `${seed}|${attempt}`);
  }
  return assignment;
}

function storyDateline(story: RunningStory): string | undefined {
  const place = story.variables.city ?? story.variables.region;
  return place ? place.toUpperCase() : undefined;
}

function storyItemId(story: RunningStory, week: number, beatIndex: number, slot: number): string {
  return `${week}:${story.id}:${beatIndex}:${slot}`;
}

/**
 * Builds the feed items for one beat. One headline always; a second one if the
 * coin lands and different copy exists for another outlet.
 */
function buildBeatItems(
  story: RunningStory,
  beat: StoryBeat,
  beatIndex: number,
  ctx: StoryContext,
  tag: 'story' | 'outcome'
): NewsItem[] {
  if (!beat || !Array.isArray(beat.headlines) || beat.headlines.length === 0) return [];

  const totalWeeks = story.resolution
    ? story.resolution.week - story.startWeek + 3
    : story.endWeek - story.startWeek + 1;
  const vars = buildVars(story, ctx);

  const wantSecond = beat.headlines.length > 1
    || (beat.leftHeadlines?.length ?? 0) > 1
    || (beat.rightHeadlines?.length ?? 0) > 1;
  const count = wantSecond && Math.random() < 0.55 ? 2 : 1;
  const usedPapers: string[] = [];
  const items: NewsItem[] = [];
  const leanPool: PaperLean[] = ['left', 'centre', 'right'];

  for (let slot = 0; slot < Math.min(count, MAX_STORY_ITEMS_PER_WEEK); slot++) {
    const paper = pickPaper(ctx, `${story.id}:${beatIndex}:${slot}`, usedPapers);
    usedPapers.push(paper.name);
    const lean = paper.lean ?? leanPool[slot % leanPool.length];

    let text = '';
    // A second card in the same week must say something different.
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = chooseHeadline(beat, lean, Math.random);
      if (!raw) break;
      text = fill(raw, { ...vars, newspaper: paper.name });
      if (text && !items.some(item => item.text === text)) break;
      text = '';
    }
    if (!text) continue;

    // Only the lead card of a beat carries the basis line; a second card in the
    // same week would otherwise repeat it word for word.
    const detail = slot === 0 && beat.details?.length
      ? fill(beat.details[(beatIndex + slot) % beat.details.length], { ...vars, newspaper: paper.name })
      : '';

    items.push({
      id: storyItemId(story, ctx.week, beatIndex, slot),
      text,
      priority: beat.priority ?? 'medium',
      category: tag,
      detail: detail || undefined,
      dateline: storyDateline(story),
      paperName: paper.name,
      paperKey: paper.style.key,
      storyId: story.id,
      storyTitle: story.title,
      storyWeek: ctx.week - story.startWeek + 1,
      storyTotalWeeks: Math.max(totalWeeks, 1),
    });
  }
  return items;
}

// ─── Spawning ────────────────────────────────────────────────────────────────

function roleEligible(defRole: PlayerRole | 'any', role: PlayerRole): boolean {
  if (defRole === 'any') return true;
  return defRole === role;
}

function storyHasRequiredPlace(def: NewsStoryDefinition, country: string) {
  const tag = def.placeTag;
  return !tag || placesIn(country).some(place => place.tags.includes(tag)
    && (!def.variables.includes('region') || !!place.region)
    && (!def.fixedVariables?.city || place.city === def.fixedVariables.city)
    && (!def.fixedVariables?.region || place.region === def.fixedVariables.region));
}

export function pickStoryDefinition(
  defs: NewsStoryDefinition[],
  ctx: StoryPickContext
): NewsStoryDefinition | null {
  const roleCandidates = defs.filter(def => roleEligible(def.role, ctx.role)
    && matchesCampaignSetting(def, ctx.country)
    && storyHasRequiredPlace(def, ctx.country)
    && (!requiresCoalition(def) || ctx.govParties.length > 1)
    && (def.requires !== 'pivotal-partner' || !!ctx.facts?.pivotal_partner)
    && (def.requires !== 'turnout-drop' || !!ctx.facts?.turnout_bloc)
    && (def.requires !== 'party-split' || !!ctx.facts?.split_parties));
  if (roleCandidates.length === 0) return null;

  // Prefer stories that haven't run recently; if every archetype has been used,
  // allow the ones that ran longest ago rather than going silent forever.
  let candidates = roleCandidates.filter(def => !ctx.recentIds.includes(def.id));
  if (candidates.length === 0) {
    candidates = roleCandidates.filter(def => !ctx.recentIds.slice(0, 2).includes(def.id));
  }
  if (candidates.length === 0) candidates = roleCandidates;

  const weights = candidates.map(def => {
    let weight = 1;
    if (def.categories.some(cat => ctx.trendAxes.includes(cat))) weight *= 4;
    if (def.kind === 'economy' && ctx.ambientSignals.economicAnxiety > 1.4) weight *= 3;
    if (def.kind === 'culture' && ctx.ambientSignals.polarization) weight *= 2.5;
    if (def.role === ctx.role) weight *= 2;
    if (def.requires) weight *= 2.5;
    return weight;
  });

  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;
  let pick = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

export function startStory(
  def: NewsStoryDefinition,
  ctx: StoryContext
): { story: RunningStory; items: NewsItem[] } {
  const variables: Record<string, string> = { ...ctx.facts };
  if (ctx.eventVariables) {
    for (const key of def.variables) {
      variables[key] = resolveCountryVariable(key, ctx.eventVariables, ctx.country);
    }
  }
  Object.assign(variables, def.fixedVariables);

  if (def.variables.includes('city')) {
    const place = selectCampaignPlace(ctx.country, {
      cities: ctx.eventVariables?.countrySpecific?.[ctx.country]?.city,
      city: def.fixedVariables?.city, region: def.fixedVariables?.region,
      paired: def.variables.includes('region'), tag: def.placeTag, recent: ctx.recentPlaces,
    });
    if (place) {
      variables.city = place.city;
      if (place.region && def.variables.includes('region')) variables.region = place.region;
    }
  }

  if (requiresCoalition(def) && ctx.govParties[1]) {
    variables.junior_partner = def.requires === 'pivotal-partner' ? ctx.facts?.pivotal_partner ?? ctx.govParties[1] : ctx.govParties[1];
    variables.lead_party = ctx.govParties[0];
  }

  const story: RunningStory = {
    id: `${def.id}#${ctx.week}`,
    definitionId: def.id,
    title: def.title,
    variables,
    startWeek: ctx.week,
    // Beats at start+0 … start+n-1, then up to two aftermath beats.
    endWeek: ctx.week + def.beats.length + 1,
    beatIndex: 0,
    resolved: false,
    papersUsed: [],
    coverage: [],
  };

  const items = buildBeatItems(story, def.beats[0], 0, ctx, 'story');
  story.papersUsed = items.map(item => item.paperName ?? '');
  story.coverage = items.map(item => item.text);
  return { story, items };
}

// ─── Weekly tick ─────────────────────────────────────────────────────────────

function aftermathBeats(def: NewsStoryDefinition | undefined, resolution: StoryResolution): StoryBeat[] {
  if (!def) return [];
  if (resolution.coalitionOutcome === 'collapsed') return [{ headlines: [
    'Caretaker administration takes charge after the coalition collapses',
    'Election preparations begin after the coalition walkout',
  ] }];
  if (resolution.coalitionOutcome === 'walked') return [{ headlines: [
    'Remaining ministers regroup following the coalition walkout',
    'Government reshuffles its cabinet after {junior_partner} leaves',
  ] }];
  if (resolution.coalitionOutcome === 'stayed') return [{ headlines: [
    '{junior_partner} stays in government as negotiations continue',
    'Coalition partners return to talks after the ultimatum',
  ] }];
  return def.aftermath?.[resolution.stance] ?? [];
}

function instantiateEvent(
  def: NewsStoryDefinition,
  story: RunningStory,
  ctx: StoryContext,
  paperName?: string
): Event {
  // The modal is printed as the outlet that carried the story, so {newspaper}
  // must resolve to that same masthead here — not to an empty string.
  const vars = { ...buildVars(story, ctx), newspaper: paperName ?? '' };
  const base = def.climax.event;
  const choices: StoryChoice[] = base.choices.map(choice => ({
    ...choice,
    text: fill(choice.text, vars),
    governmentText: choice.governmentText ? fill(choice.governmentText, vars) : undefined,
    oppositionText: choice.oppositionText ? fill(choice.oppositionText, vars) : undefined,
    challengerText: choice.challengerText ? fill(choice.challengerText, vars) : undefined,
  }));
  return {
    ...base,
    title: fill(base.title, vars),
    description: fill(base.description, vars),
    choices,
    categories: base.categories ?? def.categories,
    role: def.role,
  };
}

export interface StoryTickResult {
  stories: RunningStory[];
  items: NewsItem[];
  climax: { story: RunningStory; event: Event } | null;
}

/**
 * Advances every running story by one week: publishes the next beat, fires the
 * climax decision, or runs the aftermath after a resolution.
 */
export function tickStories(
  stories: RunningStory[],
  defs: NewsStoryDefinition[],
  ctx: StoryContext
): StoryTickResult {
  const byId = new Map(defs.map(def => [def.id, def]));
  const nextStories: RunningStory[] = [];
  const items: NewsItem[] = [];
  let climax: { story: RunningStory; event: Event } | null = null;

  for (const story of stories) {
    const def = byId.get(story.definitionId);
    if (!def) continue;
    if (!story.resolved && requiresCoalition(def)) {
      const partner = story.variables.junior_partner ?? ctx.govParties[1];
      if (!partner || !ctx.govParties.slice(1).includes(partner)
        || (story.variables.lead_party && ctx.leadParty !== story.variables.lead_party)) continue;
    }

    // ── Resolved: publish aftermath coverage, then retire the story.
    if (story.resolved && story.resolution) {
      const beats = def.climax.choiceAftermath?.[story.resolution.choiceIndex ?? -1] ?? aftermathBeats(def, story.resolution);
      const index = ctx.week - story.resolution.week - 1;
      if (index >= 0 && index < beats.length) {
        const published = buildBeatItems(story, beats[index], def.beats.length + index, ctx, 'outcome');
        items.push(...published);
        nextStories.push({
          ...story,
          coverage: [...(story.coverage ?? []), ...published.map(item => item.text)].slice(-8),
        });
      }
      continue;
    }

    // ── Unresolved: advance one beat.
    const role = !ctx.leadParty ? 'challenger' : ctx.govParties.includes(ctx.playerParty) ? 'government' : 'opposition';
    if (!roleEligible(def.role, role)) continue;
    const expectedBeat = ctx.week - story.startWeek;
    const nextBeatIndex = story.beatIndex + 1;

    if (nextBeatIndex <= expectedBeat && nextBeatIndex < def.beats.length) {
      if (nextBeatIndex === def.climax.beat) {
        if (!ctx.allowClimax || climax) {
          // Another event is already queued this week — hold the decision.
          nextStories.push(story);
          continue;
        }
        const published = buildBeatItems(story, def.beats[nextBeatIndex], nextBeatIndex, ctx, 'story');
        items.push(...published);
        const advanced: RunningStory = { ...story, beatIndex: nextBeatIndex };
        advanced.papersUsed = [...story.papersUsed, ...published.map(item => item.paperName ?? '')].slice(-6);
        advanced.coverage = [...(story.coverage ?? []), ...published.map(item => item.text)].slice(-8);
        nextStories.push(advanced);
        climax = { story: advanced, event: instantiateEvent(def, advanced, ctx, published[0]?.paperName) };
        continue;
      }

      const published = buildBeatItems(story, def.beats[nextBeatIndex], nextBeatIndex, ctx, 'story');
      items.push(...published);
      const advanced: RunningStory = { ...story, beatIndex: nextBeatIndex };
      advanced.papersUsed = [...story.papersUsed, ...published.map(item => item.paperName ?? '')].slice(-6);
      advanced.coverage = [...(story.coverage ?? []), ...published.map(item => item.text)].slice(-8);
      nextStories.push(advanced);
      continue;
    }

    // ── Nothing published this week; keep the story alive until its window closes.
    if (ctx.week <= story.endWeek) {
      nextStories.push(story);
    }
  }

  return { stories: nextStories, items, climax };
}

/** Marks a story resolved and records what the player answered. */
export function resolveStory(
  stories: RunningStory[],
  storyId: string,
  resolution: StoryResolution
): RunningStory[] {
  return stories.map(story => {
    if (story.id !== storyId || story.resolved) return story;
    return { ...story, resolved: true, resolution };
  });
}
