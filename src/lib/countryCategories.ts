export type CountryCategory = 'modern' | 'historical' | 'fictional';

export type CountryCategoryFilter = CountryCategory | 'all';

export interface CountryCategoryMeta {
  id: CountryCategoryFilter;
  label: string;
  description: string;
}

export const COUNTRY_CATEGORIES: readonly CountryCategoryMeta[] = [
  { id: 'all', label: 'All', description: 'Every playable country and setting.' },
  { id: 'modern', label: 'Modern', description: 'Contemporary real-world countries and the European Union.' },
  { id: 'historical', label: 'Historical', description: 'Past states and earlier snapshots of countries.' },
  { id: 'fictional', label: 'Fictional', description: 'Invented or literary settings.' },
] as const;

/**
 * Explicit category overrides. Every other country key in `countries.json`
 * defaults to `modern` (including the EU), so categories are never guessed
 * from names or keywords.
 */
export const COUNTRY_CATEGORY_OVERRIDES: Readonly<Record<string, Exclude<CountryCategory, 'modern'>>> = {
  'ROMAN EMPIRE 117 AD': 'historical',
  'SOVIET UNION 1925': 'historical',
  'SOVIET UNION 1991': 'historical',
  'YUGOSLAVIA 1990': 'historical',
  SORDLAND: 'fictional',
  'KRESIMIRIA, REPUBLIC OF': 'fictional',
  'AIRSTRIP ONE': 'fictional',
};

export function countryCategory(country: string): CountryCategory {
  return COUNTRY_CATEGORY_OVERRIDES[country] ?? 'modern';
}

export function matchesCountryCategory(country: string, filter: CountryCategoryFilter): boolean {
  return filter === 'all' || countryCategory(country) === filter;
}
