/**
 * Country-picker ordering: a fresh random draw each browser session blended
 * with the last 30 days' global campaign popularity (when analytics is
 * available). Popular countries rise statistically but never become a fixed
 * leaderboard, and the ordering stays stable within a session.
 */

export type CountryPopularity = Readonly<Record<string, number>>;

const SEED_KEY = 'pp.countryOrder.seed';

function hashString(text: string): number {
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed: number, key: string): number {
  let value = (seed ^ hashString(key)) >>> 0;
  value = (value + 0x6d2b79f5) >>> 0;
  let mixed = Math.imul(value ^ (value >>> 15), value | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return Math.max(1e-12, Math.min(1 - 1e-12, ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296));
}

function popularityFor(key: string, popularity?: CountryPopularity): number {
  if (!popularity) return 0;
  const raw = popularity[key] ?? popularity[key.toUpperCase()] ?? popularity[key.toLowerCase()] ?? 0;
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/**
 * Weight each country as `1 + its share of recent starts × country count`.
 * With no popularity data every country has equal weight, producing a pure
 * random permutation. The exponential-race key below samples a weighted
 * random order without replacement.
 */
export function countryOrderWeights(keys: readonly string[], popularity?: CountryPopularity): number[] {
  const counts = keys.map(key => popularityFor(key, popularity));
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0 || keys.length === 0) return keys.map(() => 1);
  return counts.map(count => 1 + (count / total) * keys.length);
}

export function orderCountryEntries<T>(
  entries: readonly (readonly [string, T])[],
  popularity: CountryPopularity | undefined,
  seed: number,
): Array<[string, T]> {
  if (entries.length <= 1) return entries.map(([key, value]) => [key, value]);
  const weights = countryOrderWeights(entries.map(([key]) => key), popularity);
  return entries
    .map(([key, value], index) => ({
      key,
      value,
      priority: -Math.log(seededUnit(seed, key)) / weights[index],
    }))
    .sort((a, b) => a.priority - b.priority || a.key.localeCompare(b.key))
    .map(({ key, value }) => [key, value]);
}

/** Stable per-tab session seed so returning from party selection does not reshuffle the list. */
export function getCountryOrderSeed(): number {
  if (typeof window === 'undefined') return 0x9e3779b9;
  try {
    const existing = window.sessionStorage.getItem(SEED_KEY);
    if (existing !== null) {
      const parsed = Number.parseInt(existing, 10);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed >>> 0;
    }
    const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
    window.sessionStorage.setItem(SEED_KEY, String(seed));
    return seed;
  } catch {
    return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  }
}
