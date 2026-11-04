import { PoliticalValueKey, VALUES, PARTY_NAME_MAX_LENGTH } from '@/types/game';

/**
 * Country-specific party naming.
 *
 * Splinter and new parties used to be named from a single global English pool
 * ("New Real Alliance", and occasionally the same name twice). This module
 * composes names from a per-country lexicon loaded from
 * `public/data/party_names.json`; the deck is a module-level cache (like
 * `events.json` and `stories.json`) so it never enters `GameState` or saves, and
 * every entry falls back to a generic pool when the country is unknown or the
 * deck has not loaded.
 */

export interface PartyNameLexicon {
  /** Ideological / regional adjectives that read naturally in that country. */
  modifiers: string[];
  /** Structural nouns: Party, Movement, Alliance, Union, Initiative… */
  nouns: string[];
  /** Abstract values used by the "{A} and {B}" formula. */
  themes: string[];
  /** Historic or defunct party names worth echoing. */
  legacy: string[];
}

export interface PartyNameDeck {
  generic: PartyNameLexicon;
  countries: Record<string, PartyNameLexicon>;
}

const FALLBACK_LEXICON: PartyNameLexicon = {
  modifiers: ['Civic', 'National', 'Social', 'Liberal', 'Democratic', 'Independent'],
  nouns: ['Party', 'Movement', 'Alliance', 'Union', 'Initiative', 'Forum'],
  themes: ['Justice', 'Freedom', 'Reform', 'Progress'],
  legacy: [],
};

let deck: PartyNameDeck = { generic: FALLBACK_LEXICON, countries: {} };
let status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const word = entry.trim().replace(/\s+/g, ' ');
    if (!word || word.length > 28) continue;
    if (seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
  }
  return out;
}

function normalizeLexicon(value: unknown): PartyNameLexicon | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const modifiers = cleanList(raw.modifiers);
  const nouns = cleanList(raw.nouns);
  if (modifiers.length === 0 || nouns.length === 0) return null;
  return {
    modifiers,
    nouns,
    themes: cleanList(raw.themes),
    legacy: cleanList(raw.legacy),
  };
}

/** Parses and installs the deck; malformed entries are dropped, not fatal. */
export function setPartyNameDeck(raw: unknown): void {
  const source = raw as { generic?: unknown; countries?: unknown } | null;
  const generic = normalizeLexicon(source?.generic) ?? FALLBACK_LEXICON;
  const countries: Record<string, PartyNameLexicon> = {};
  const rawCountries = source?.countries;
  if (rawCountries && typeof rawCountries === 'object') {
    for (const [country, value] of Object.entries(rawCountries as Record<string, unknown>)) {
      const lexicon = normalizeLexicon(value);
      if (lexicon) countries[country] = lexicon;
    }
  }
  deck = { generic, countries };
  status = Object.keys(countries).length > 0 ? 'ready' : 'error';
}

export function getPartyNameDeckStatus(): typeof status {
  return status;
}

export function resetPartyNameDeck(): void {
  deck = { generic: FALLBACK_LEXICON, countries: {} };
  status = 'idle';
}

export async function loadPartyNameDeck(path: string = '/data/party_names.json'): Promise<void> {
  if (status === 'ready') return;
  status = 'loading';
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setPartyNameDeck(await response.json());
  } catch (error) {
    status = 'error';
    console.error('Failed to load the party-name deck:', error);
  }
}

/** Country lexicon, falling back to the generic pool. */
export function resolvePartyNameLexicon(country: string): PartyNameLexicon {
  const entry = deck.countries[country];
  if (!entry) return deck.generic;
  return {
    modifiers: entry.modifiers.length > 0 ? entry.modifiers : deck.generic.modifiers,
    nouns: entry.nouns.length > 0 ? entry.nouns : deck.generic.nouns,
    themes: entry.themes.length > 0 ? entry.themes : deck.generic.themes,
    legacy: entry.legacy.length > 0 ? entry.legacy : deck.generic.legacy,
  };
}

// ─── Wing / issue vocabulary ─────────────────────────────────────────────────

/** [negative pole, positive pole] in VALUES order. */
const WING_LABELS: Record<PoliticalValueKey, [string, string]> = {
  prog_cons: ['Progressive', 'Traditional'],
  nat_glob: ['Sovereign', 'Open'],
  env_eco: ['Green', 'Growth'],
  soc_cap: ['Social', 'Free-Market'],
  pac_mil: ['Peace', 'Defence'],
  auth_ana: ['Liberty', 'Order'],
  rel_sec: ['Faith', 'Secular'],
};

const ISSUE_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'social policy',
  nat_glob: 'Europe and immigration',
  env_eco: 'energy and the environment',
  soc_cap: 'the economy',
  pac_mil: 'defence',
  auth_ana: 'law and order',
  rel_sec: 'religion',
};

export function wingLabel(axis: PoliticalValueKey, direction: number): string {
  const pair = WING_LABELS[axis] ?? WING_LABELS.prog_cons;
  return direction >= 0 ? pair[1] : pair[0];
}

export function issueLabel(axis: PoliticalValueKey): string {
  return ISSUE_LABELS[axis] ?? 'ideology';
}

// ─── Composition helpers ─────────────────────────────────────────────────────

export interface PartyNameContext {
  country: string;
  eventVariables?: { countrySpecific?: Record<string, Record<string, string[]>>; generic?: Record<string, string[]> } | null;
  /** Lowercase names already in play (or reserved, e.g. the splitting parent). */
  used: Set<string>;
  parentName?: string;
}

const STRUCTURAL_WORDS = new Set([
  'party', 'alliance', 'front', 'union', 'league', 'movement', 'coalition', 'democrats',
  'forum', 'initiative', 'congress', 'camp', 'bloc', 'list', 'pact', 'platform',
  'association', 'society', 'organisation', 'organization', 'federation', 'assembly',
  'council', 'order', 'republic',
]);

const STOPWORDS = new Set(['the', 'and', 'of', 'for', 'a', 'an', 'in', 'on', 'to', 'is', 'by', 'or', 'no', 'not', 'new', 'real']);

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function unique<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}

/** Drops repeated words, collapses whitespace, caps length at a word boundary. */
function cleanName(name: string): string {
  const words = name.trim().replace(/[.,;:]+$/g, '').split(/\s+/).filter(Boolean);
  const deduped: string[] = [];
  for (const word of words) {
    if (deduped.length > 0 && deduped[deduped.length - 1].toLowerCase() === word.toLowerCase()) continue;
    // Never repeat a word anywhere in the name ("Civic Civic Alliance").
    if (deduped.some(w => w.toLowerCase() === word.toLowerCase())) continue;
    deduped.push(word);
  }
  let out = deduped.join(' ');
  if (out.length > PARTY_NAME_MAX_LENGTH) {
    const trimmed: string[] = [];
    for (const word of deduped) {
      if ([...trimmed, word].join(' ').length > PARTY_NAME_MAX_LENGTH) break;
      trimmed.push(word);
    }
    out = trimmed.length > 0 ? trimmed.join(' ') : out.slice(0, PARTY_NAME_MAX_LENGTH);
  }
  return out;
}

/** Meaningful words of a party name ("Civic Democratic Party" → ["Civic", "Democratic"]). */
export function coreWordsOf(name: string): string[] {
  return name
    .split(/[\s\-/]+/)
    .filter(word => {
      const lower = word.toLowerCase();
      return word.length > 1
        && !STOPWORDS.has(lower)
        && !STRUCTURAL_WORDS.has(lower)
        && !/^\d+$/.test(word);
    });
}

function placePool(ctx: PartyNameContext): { prefix: string[]; phrase: string[] } {
  const vars = ctx.eventVariables;
  const countryVars = vars?.countrySpecific?.[ctx.country] ?? {};
  const regions = unique([...(countryVars.region ?? []), ...(vars?.generic?.region ?? [])]);
  const cities = unique([...(countryVars.city ?? []), ...(vars?.generic?.city ?? [])]);
  return {
    // "North Green Union" works, "the Midlands Party" does not: only bare names
    // go in prefix position.
    prefix: unique([...regions.filter(place => !/^the\s/i.test(place)), ...cities]).filter(p => p.length > 2),
    // "Party for Pune" and "Movement for the Midlands" both read correctly; a bare
    // region noun after "for" ("for North") does not.
    phrase: unique([...regions.filter(place => /^the\s/i.test(place)), ...cities]).filter(p => p.length > 2),
  };
}

/**
 * Returns a name not already used. Retries the composition (so a small lexicon
 * still yields distinct names) and only then falls back to a numeric suffix.
 */
export function pickUniqueName(ctx: PartyNameContext, compose: () => string, attempts: number = 8): string {
  for (let i = 0; i < attempts; i++) {
    const candidate = cleanName(compose());
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    if (ctx.used.has(key)) continue;
    if (ctx.parentName && key === ctx.parentName.toLowerCase()) continue;
    ctx.used.add(key);
    return candidate;
  }
  const base = cleanName(compose()) || 'New Party';
  let suffix = 2;
  let candidate = base;
  while (ctx.used.has(candidate.toLowerCase())) candidate = `${base} (${suffix++})`;
  ctx.used.add(candidate.toLowerCase());
  return candidate;
}

// ─── Name generation ─────────────────────────────────────────────────────────

export interface FractureAxis {
  axisKey: PoliticalValueKey;
  /** The pole the rebellious wing occupies. */
  direction: 1 | -1;
}

export interface SplitNames {
  mantle: string;
  rebel: string;
  issue: string;
  wing: string;
}

function mantleName(lexicon: PartyNameLexicon, core: string): string {
  const noun = pick(lexicon.nouns);
  const strategies = [
    () => `${core} ${noun}`,
    () => `${core} ${pick(lexicon.nouns)}`,
    () => `${pick(lexicon.modifiers)} ${noun}`,
  ];
  return pick(strategies)();
}

function rebelName(ctx: PartyNameContext, lexicon: PartyNameLexicon, wing: string): string {
  const { prefix, phrase } = placePool(ctx);
  const noun = pick(lexicon.nouns);
  const strategies: Array<() => string> = [
    () => `${wing} ${noun}`,
    () => `${wing} ${pick(lexicon.nouns)}`,
    () => `${pick(lexicon.modifiers)} ${noun}`,
  ];
  if (prefix.length > 0) strategies.push(() => `${pick(prefix)} ${wing} ${noun}`);
  if (phrase.length > 0) strategies.push(() => `${noun} for ${pick(phrase)}`);
  return pick(strategies)();
}

export function generateSplitNames(
  ctx: PartyNameContext,
  parentName: string,
  fracture: FractureAxis
): SplitNames {
  const lexicon = resolvePartyNameLexicon(ctx.country);
  const coreWords = coreWordsOf(parentName);
  const core = coreWords.length > 0 ? coreWords.slice(0, 2).join(' ') : pick(lexicon.modifiers);
  const wing = wingLabel(fracture.axisKey, fracture.direction);
  const issue = issueLabel(fracture.axisKey);

  const withParent = { ...ctx, parentName };
  const mantle = pickUniqueName(withParent, () => mantleName(lexicon, core));
  const rebel = pickUniqueName(withParent, () => rebelName(withParent, lexicon, wing));
  return { mantle, rebel, issue, wing };
}

export function generateBreakawayName(
  ctx: PartyNameContext,
  parentName: string,
  fracture: FractureAxis
): { name: string; issue: string; wing: string } {
  const lexicon = resolvePartyNameLexicon(ctx.country);
  const wing = wingLabel(fracture.axisKey, fracture.direction);
  const issue = issueLabel(fracture.axisKey);
  const withParent = { ...ctx, parentName };
  const name = pickUniqueName(withParent, () => rebelName(withParent, lexicon, wing));
  return { name, issue, wing };
}

/** Ideological adjective for a party whose values are known. */
function dominantAxis(vals: number[] | PoliticalValuesLike): { axisKey: PoliticalValueKey; direction: 1 | -1 } {
  let bestIndex = 0;
  let bestMagnitude = -1;
  for (let i = 0; i < VALUES.length; i++) {
    const value = Math.abs((vals as number[])[i] ?? 0);
    if (value > bestMagnitude) {
      bestMagnitude = value;
      bestIndex = i;
    }
  }
  const value = (vals as number[])[bestIndex] ?? 0;
  return {
    axisKey: VALUES[bestIndex],
    direction: (value === 0 ? 1 : (value > 0 ? 1 : -1)) as 1 | -1,
  };
}

type PoliticalValuesLike = Partial<Record<PoliticalValueKey, number>>;

export function generateNewPartyName(
  ctx: PartyNameContext,
  vals: number[] | PoliticalValuesLike
): string {
  const lexicon = resolvePartyNameLexicon(ctx.country);
  const dominant = dominantAxis(vals);
  const wing = wingLabel(dominant.axisKey, dominant.direction);
  const { prefix, phrase } = placePool(ctx);
  const noun = pick(lexicon.nouns);
  const themes = lexicon.themes.length >= 2 ? lexicon.themes : FALLBACK_LEXICON.themes;

  const strategies: Array<() => string> = [
    () => `${wing} ${noun}`,
    () => `${pick(lexicon.modifiers)} ${noun}`,
    () => `${pick(lexicon.modifiers)} ${wing} ${pick(lexicon.nouns)}`,
  ];
  if (prefix.length > 0) strategies.push(() => `${pick(prefix)} ${noun}`);
  if (phrase.length > 0) strategies.push(() => `${noun} for ${pick(phrase)}`);
  if (themes.length >= 2) {
    // Two *distinct* themes; picking the same one twice leaves "Country and" after dedupe.
    strategies.push(() => {
      const first = pick(themes);
      const rest = themes.filter(theme => theme !== first);
      return `${first} and ${pick(rest)}`;
    });
  }
  if (lexicon.legacy.length > 0) strategies.push(() => pick(lexicon.legacy));

  // The bloc is named in the news copy, not in the party's name.
  return cleanName(pick(strategies)());
}

// ─── Colours ─────────────────────────────────────────────────────────────────

function hexToHue(hex: string): number | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let hue: number;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue *= 60;
  return hue < 0 ? hue + 360 : hue;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** A colour visibly different from the ones already on the board. */
export function generateDistinctColour(existing: string[]): string {
  const hues = existing.map(hexToHue).filter((hue): hue is number => hue !== null);
  if (hues.length === 0) {
    return hslToHex(Math.floor(Math.random() * 360), 70, 50);
  }
  let bestHue = 0;
  let bestDistance = -1;
  for (let i = 0; i < 24; i++) {
    const candidate = i * 15;
    const nearest = Math.min(...hues.map(hue => {
      const diff = Math.abs(hue - candidate) % 360;
      return Math.min(diff, 360 - diff);
    }));
    if (nearest > bestDistance) {
      bestDistance = nearest;
      bestHue = candidate;
    }
  }
  const jitter = Math.random() * 6 - 3;
  return hslToHex((bestHue + jitter + 360) % 360, 70, 48);
}
