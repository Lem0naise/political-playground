import { availableElectionModes, electionModeLabel, getCountryDistricts, getCountryDistrictsForMode } from '@/lib/districts';
import { supportsPresidentialCampaign } from '@/lib/presidentialElection';
import { countryCategory, type CountryCategory } from '@/lib/countryCategories';

/** Display names used on cards, emblems and setup busy messages. */
export const COUNTRY_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  UK: 'United Kingdom',
  USA: 'United States',
  CANADA: 'Canada',
  AUSTRALIA: 'Australia',
  BRAZIL: 'Brazil',
  ARGENTINA: 'Argentina',
  CHILE: 'Chile',
  GERMANY: 'Germany',
  FRANCE: 'France',
  ITALY: 'Italy',
  SPAIN: 'Spain',
  POLAND: 'Poland',
  SWEDEN: 'Sweden',
  SORDLAND: 'Sordland',
  NORWAY: 'Norway',
  MEXICO: 'Mexico',
  FINLAND: 'Finland',
  DENMARK: 'Denmark',
  BELGIUM: 'Belgium',
  NETHERLANDS: 'Netherlands',
  SWITZERLAND: 'Switzerland',
  IRELAND: 'Ireland',
  AUSTRIA: 'Austria',
  GREECE: 'Greece',
  PORTUGAL: 'Portugal',
  EU: 'European Union',
  RUSSIA: 'Russia',
  UKRAINE: 'Ukraine',
  CHINA: 'China',
  INDIA: 'India',
  JAPAN: 'Japan',
  'SOUTH KOREA': 'South Korea',
  INDONESIA: 'Indonesia',
  TURKEY: 'Türkiye',
  IRAN: 'Iran',
  'SAUDI ARABIA': 'Saudi Arabia',
  ISRAEL: 'Israel',
  EGYPT: 'Egypt',
  'SOUTH AFRICA': 'South Africa',
  NIGERIA: 'Nigeria',
  KENYA: 'Kenya',
  SOMALIA: 'Somalia',
  'NORTH KOREA': 'North Korea',
  'SOVIET UNION 1925': 'Soviet Union (1925)',
  'SOVIET UNION 1991': 'Soviet Union (1991)',
  'ROMAN EMPIRE 117 AD': 'Roman Empire (117 AD)',
  'AIRSTRIP ONE': 'Airstrip One',
  'KRESIMIRIA, REPUBLIC OF': 'Kresimiria, Republic of',
  'YUGOSLAVIA 1990': 'Yugoslavia (1990)',
  ESTONIA: 'Estonia',
  CZECHIA: 'Czechia',
  URUGUAY: 'Uruguay',
  TAIWAN: 'Taiwan',
  SINGAPORE: 'Singapore',
  MALTA: 'Malta',
  'NEW ZEALAND': 'New Zealand',
  COLOMBIA: 'Colombia',
  MALAYSIA: 'Malaysia',
  HUNGARY: 'Hungary',
};

export function countryDisplayName(country: string): string {
  const known = COUNTRY_DISPLAY_NAMES[country];
  if (known) return known;
  return country
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface CountryEmblemData {
  /** Compact monogram shown inside the emblem badge. */
  short: string;
  /** Badge background and text colours. Contrast-checked in `CountryEmblem`. */
  bg: string;
  fg: string;
  accent: string;
}

/**
 * Consistent stylized monogram emblems in country-specific colours. These are
 * deliberately not flag reproductions: fictional, historical and union states
 * share the same badge language, with no external assets or flag emoji.
 */
export const COUNTRY_EMBLEMS: Readonly<Record<string, CountryEmblemData>> = {
  UK: { short: 'UK', bg: '#1e3a8a', fg: '#ffffff', accent: '#dc2626' },
  USA: { short: 'US', bg: '#7f1d1d', fg: '#ffffff', accent: '#f8fafc' },
  CANADA: { short: 'CA', bg: '#9f1239', fg: '#ffffff', accent: '#fca5a5' },
  AUSTRALIA: { short: 'AU', bg: '#0f3d5e', fg: '#ffffff', accent: '#fbbf24' },
  BRAZIL: { short: 'BR', bg: '#14532d', fg: '#ffffff', accent: '#facc15' },
  ARGENTINA: { short: 'AR', bg: '#1d4ed8', fg: '#ffffff', accent: '#fde68a' },
  CHILE: { short: 'CL', bg: '#7f1d1d', fg: '#ffffff', accent: '#bfdbfe' },
  GERMANY: { short: 'DE', bg: '#1f2937', fg: '#ffffff', accent: '#f59e0b' },
  FRANCE: { short: 'FR', bg: '#1e3a8a', fg: '#ffffff', accent: '#ef4444' },
  ITALY: { short: 'IT', bg: '#14532d', fg: '#ffffff', accent: '#f8fafc' },
  SPAIN: { short: 'ES', bg: '#991b1b', fg: '#ffffff', accent: '#facc15' },
  POLAND: { short: 'PL', bg: '#9f1239', fg: '#ffffff', accent: '#f8fafc' },
  SWEDEN: { short: 'SE', bg: '#164e63', fg: '#ffffff', accent: '#facc15' },
  SORDLAND: { short: 'SD', bg: '#4c1d95', fg: '#ffffff', accent: '#c4b5fd' },
  NORWAY: { short: 'NO', bg: '#1e3a8a', fg: '#ffffff', accent: '#ef4444' },
  MEXICO: { short: 'MX', bg: '#166534', fg: '#ffffff', accent: '#fca5a5' },
  FINLAND: { short: 'FI', bg: '#1e3a8a', fg: '#ffffff', accent: '#93c5fd' },
  DENMARK: { short: 'DK', bg: '#9f1239', fg: '#ffffff', accent: '#f8fafc' },
  BELGIUM: { short: 'BE', bg: '#78350f', fg: '#ffffff', accent: '#fbbf24' },
  NETHERLANDS: { short: 'NL', bg: '#ea580c', fg: '#ffffff', accent: '#1e3a8a' },
  SWITZERLAND: { short: 'CH', bg: '#b91c1c', fg: '#ffffff', accent: '#fee2e2' },
  IRELAND: { short: 'IE', bg: '#15803d', fg: '#ffffff', accent: '#fb923c' },
  AUSTRIA: { short: 'AT', bg: '#b91c1c', fg: '#ffffff', accent: '#f8fafc' },
  GREECE: { short: 'GR', bg: '#0e7490', fg: '#ffffff', accent: '#f8fafc' },
  PORTUGAL: { short: 'PT', bg: '#14532d', fg: '#ffffff', accent: '#dc2626' },
  EU: { short: 'EU', bg: '#1e3a8a', fg: '#fde047', accent: '#fde047' },
  RUSSIA: { short: 'RU', bg: '#1e3a5f', fg: '#ffffff', accent: '#dc2626' },
  UKRAINE: { short: 'UA', bg: '#1d4ed8', fg: '#ffffff', accent: '#facc15' },
  CHINA: { short: 'CN', bg: '#991b1b', fg: '#ffffff', accent: '#fbbf24' },
  INDIA: { short: 'IN', bg: '#c2410c', fg: '#ffffff', accent: '#15803d' },
  JAPAN: { short: 'JP', bg: '#1f2937', fg: '#ffffff', accent: '#ef4444' },
  'SOUTH KOREA': { short: 'KR', bg: '#1d4ed8', fg: '#ffffff', accent: '#ef4444' },
  INDONESIA: { short: 'ID', bg: '#991b1b', fg: '#ffffff', accent: '#f8fafc' },
  TURKEY: { short: 'TR', bg: '#b91c1c', fg: '#ffffff', accent: '#f8fafc' },
  IRAN: { short: 'IR', bg: '#166534', fg: '#ffffff', accent: '#fca5a5' },
  'SAUDI ARABIA': { short: 'SA', bg: '#14532d', fg: '#ffffff', accent: '#f8fafc' },
  ISRAEL: { short: 'IL', bg: '#1e40af', fg: '#ffffff', accent: '#f8fafc' },
  EGYPT: { short: 'EG', bg: '#92400e', fg: '#ffffff', accent: '#fde68a' },
  'SOUTH AFRICA': { short: 'ZA', bg: '#166534', fg: '#ffffff', accent: '#fbbf24' },
  NIGERIA: { short: 'NG', bg: '#166534', fg: '#ffffff', accent: '#86efac' },
  KENYA: { short: 'KE', bg: '#7f1d1d', fg: '#ffffff', accent: '#15803d' },
  SOMALIA: { short: 'SO', bg: '#0e7490', fg: '#ffffff', accent: '#f8fafc' },
  'NORTH KOREA': { short: 'KP', bg: '#991b1b', fg: '#ffffff', accent: '#fde047' },
  'SOVIET UNION 1925': { short: 'SU', bg: '#7f1d1d', fg: '#ffffff', accent: '#fbbf24' },
  'SOVIET UNION 1991': { short: 'SU', bg: '#4c1d95', fg: '#ffffff', accent: '#fca5a5' },
  'ROMAN EMPIRE 117 AD': { short: 'SPQR', bg: '#78350f', fg: '#ffffff', accent: '#fbbf24' },
  'AIRSTRIP ONE': { short: 'A1', bg: '#334155', fg: '#ffffff', accent: '#f87171' },
  'KRESIMIRIA, REPUBLIC OF': { short: 'KM', bg: '#115e59', fg: '#ffffff', accent: '#fbbf24' },
  'YUGOSLAVIA 1990': { short: 'YU', bg: '#1e40af', fg: '#ffffff', accent: '#fbbf24' },
  ESTONIA: { short: 'EE', bg: '#1d4ed8', fg: '#ffffff', accent: '#f8fafc' },
  CZECHIA: { short: 'CZ', bg: '#1e3a8a', fg: '#ffffff', accent: '#dc2626' },
  URUGUAY: { short: 'UY', bg: '#0369a1', fg: '#ffffff', accent: '#fde68a' },
  TAIWAN: { short: 'TW', bg: '#14532d', fg: '#ffffff', accent: '#fde047' },
  SINGAPORE: { short: 'SG', bg: '#991b1b', fg: '#ffffff', accent: '#f8fafc' },
  MALTA: { short: 'MT', bg: '#475569', fg: '#ffffff', accent: '#fca5a5' },
  'NEW ZEALAND': { short: 'NZ', bg: '#0f172a', fg: '#ffffff', accent: '#dc2626' },
  COLOMBIA: { short: 'CO', bg: '#facc15', fg: '#111827', accent: '#1d4ed8' },
  MALAYSIA: { short: 'MY', bg: '#1e3a8a', fg: '#ffffff', accent: '#dc2626' },
  HUNGARY: { short: 'HU', bg: '#166534', fg: '#ffffff', accent: '#dc2626' },
};

const FALLBACK_EMBLEM: CountryEmblemData = { short: '?', bg: '#475569', fg: '#ffffff', accent: '#cbd5e1' };

export function countryEmblem(country: string): CountryEmblemData {
  return COUNTRY_EMBLEMS[country] ?? {
    ...FALLBACK_EMBLEM,
    short: country.slice(0, 2).toUpperCase() || '?',
  };
}

const SYSTEM_SHORT_LABELS: Readonly<Record<string, string>> = {
  'national-pr': 'National PR',
  'district-fptp': 'FPTP',
  'district-pr': 'District PR',
  'district-block': 'Block vote',
  'parallel-mixed': 'Parallel mixed',
  'mixed-member-pr': 'MMP',
  'semi-linked-mixed': 'Semi-linked mixed',
  'compensatory-pr': 'Compensatory PR',
};

export function shortElectionModeLabel(country: string, mode: ReturnType<typeof availableElectionModes>[number]): string {
  return getCountryDistricts(country)?.modeInfo?.[mode]?.shortLabel
    ?? SYSTEM_SHORT_LABELS[mode]
    ?? electionModeLabel(country, mode);
}

export interface CountryCardTags {
  category: CountryCategory;
  system: string;
  systemTitle: string;
  hasMap: boolean;
  districtCount: number;
  presidential: boolean;
  presidentialTitle?: string;
}

/**
 * Compact, factual card tags derived from the shipped country/district data.
 * Nothing here is a difficulty score or a projection.
 */
export function countryCardTags(country: string): CountryCardTags {
  const modes = availableElectionModes(country);
  const districtModes = modes.filter(mode => mode !== 'national-pr');
  const primaryModes = districtModes.length > 0 ? districtModes : modes;
  const primaryConfig = getCountryDistrictsForMode(country, primaryModes[0] ?? 'national-pr');
  const system = primaryModes.map(mode => shortElectionModeLabel(country, mode)).join(' · ');
  const systemTitle = primaryModes.map(mode => electionModeLabel(country, mode)).join(' · ');
  const presidential = supportsPresidentialCampaign(country);
  return {
    category: countryCategory(country),
    system,
    systemTitle,
    hasMap: !!primaryConfig && (primaryConfig.districts?.length ?? 0) > 0,
    districtCount: primaryConfig?.districts.length ?? 0,
    presidential,
    presidentialTitle: presidential ? `${countryDisplayName(country)} presidential election` : undefined,
  };
}
