export type CountryCategory = 'modern' | 'historical' | 'fictional';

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
