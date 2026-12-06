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
  auth_ana: ['Order', 'Liberty'],
  rel_sec: ['Faith', 'Secular'],
};

const ISSUE_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'social policy',
  nat_glob: 'foreign relations and immigration',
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

function cleanName(name: string): string {
  const words = name.trim().normalize('NFC').replace(/[.,;:]+$/g, '').split(/\s+/);
  const seen = new Set<string>();
  return words.filter(word => {
    const key = word.toLowerCase();
    if (!word || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(' ');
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

function nameSignature(name: string): string {
  const words = name.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const core = coreWordsOf(words.join(' '));
  return [...new Set(core.length ? core : words)].sort().join(' ');
}

/** Retry names that differ only in word order or generic terms such as League and Union. */
export function pickUniqueName(ctx: PartyNameContext, compose: (attempt: number) => string,
  fallbackName = 'New Political Alliance', keepParentBrand = false): string {
  const parent = ctx.parentName?.toLowerCase();
  const signatures = new Set([...ctx.used, ...(parent ? [parent] : [])]
    .filter(name => !keepParentBrand || name !== parent).map(nameSignature));
  const accept = (candidate: string) => {
    const key = candidate.toLowerCase();
    if (!key || candidate.length > PARTY_NAME_MAX_LENGTH || key === parent || ctx.used.has(key)
      || signatures.has(nameSignature(candidate))) return false;
    ctx.used.add(key);
    return true;
  };
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = cleanName(compose(attempt));
    if (accept(candidate)) return candidate;
  }
  for (const candidate of [fallbackName, 'Common Ground', 'Civic Renewal', 'Public Voice']) {
    if (accept(candidate)) return candidate;
  }
  for (let suffix = 2; ; suffix++) {
    const candidate = `Civic Voice N${suffix}`;
    if (accept(candidate)) return candidate;
  }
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

const ISSUE_NAMES: Record<PoliticalValueKey, [string[], string[]]> = {
  prog_cons: [['Equal Rights', 'Social Reform', 'Progressive'], ['Tradition', 'Family Values', 'Conservative']],
  nat_glob: [['Sovereignty', 'Self-Government', 'National Independence'], ['International Cooperation', 'Open Society', 'Internationalist']],
  env_eco: [['Clean Industry', 'Climate Action', 'Green'], ['Jobs and Growth', 'Industrial Development', 'Enterprise']],
  soc_cap: [['Pensions and Solidarity', 'Workers’ Rights', 'Social Justice'], ['Free Enterprise', 'Fiscal Reform', 'Free-Market']],
  pac_mil: [['Peace and Disarmament', 'Peace', 'Neutrality'], ['National Defence', 'Security', 'Preparedness']],
  auth_ana: [['Law and Order', 'Public Order', 'Civic Duty'], ['Civil Liberties', 'Democratic Reform', 'Liberty']],
  rel_sec: [['Faith and Community', 'Faith', 'Religious Freedom'], ['Secular Reform', 'Secular', 'Freedom of Conscience']],
};

function issueNames(fracture: FractureAxis) {
  return ISSUE_NAMES[fracture.axisKey][fracture.direction < 0 ? 0 : 1];
}

function issuePartyName(lexicon: PartyNameLexicon, fracture: FractureAxis) {
  const themes = issueNames(fracture);
  const theme = pick(themes);
  const noun = pick(lexicon.nouns);
  return theme.includes(' and ') && Math.random() < 0.5 ? theme : `${theme} ${noun}`;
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
  const shortCore = coreWords.find(word => word.length <= 17);
  const mantleBase = shortCore ? `Renewed ${shortCore}` : 'Renewed Alliance';
  const mantle = pickUniqueName(withParent, () => {
    const noun = pick(lexicon.nouns);
    const options = [`Renewed ${core} ${noun}`, `${core} ${noun}`, `${shortCore ?? core} ${noun}`, `Renewed ${parentName}`];
    const valid = options.filter(name => name.length <= PARTY_NAME_MAX_LENGTH);
    return valid.length ? pick(valid) : mantleBase;
  }, mantleBase, true);
  const rebel = pickUniqueName(withParent, () => issuePartyName(lexicon, fracture));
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
  const name = pickUniqueName(withParent, () => issuePartyName(lexicon, fracture));
  return { name, issue, wing };
}

export function generateNewPartyName(
  ctx: PartyNameContext, platform: FractureAxis, place?: string, localCause?: string,
): string {
  const lexicon = resolvePartyNameLexicon(ctx.country);
  if (place && localCause) {
    const noun = pick(lexicon.nouns);
    if (place.startsWith('the ')) return `${localCause} ${noun} for ${place}`;
    return `${place} ${localCause} ${noun}`;
  }
  return issuePartyName(lexicon, platform);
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
