// Keep aliases keyed by the country picker data so they never change save IDs.
export const COUNTRY_SEARCH_ALIASES: Readonly<Partial<Record<string, readonly string[]>>> = {
  UK: ['United Kingdom', 'Great Britain', 'Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland', 'British', 'GB'],
  USA: ['United States', 'United States of America', 'America', 'American', 'US'],
  CANADA: ['Canadian', 'Dominion of Canada'],
  AUSTRALIA: ['Commonwealth of Australia', 'Australian', 'Aussie', 'Oz'],
  BRAZIL: ['Brasil', 'Brazilian', 'Federative Republic of Brazil'],
  ARGENTINA: ['Argentine Republic', 'Argentine', 'Argentinian'],
  CHILE: ['Republic of Chile', 'Chilean'],
  GERMANY: ['Deutschland', 'German', 'Federal Republic of Germany'],
  FRANCE: ['République française', 'French Republic', 'French'],
  ITALY: ['Italia', 'Italian Republic', 'Italian'],
  SPAIN: ['España', 'Kingdom of Spain', 'Spanish'],
  POLAND: ['Polska', 'Polish'],
  SWEDEN: ['Sverige', 'Swedish'],
  SORDLAND: ['Republic of Sordland', 'Suzerain', 'Sordish'],
  NORWAY: ['Norge', 'Noreg', 'Norwegian'],
  MEXICO: ['México', 'Mexican', 'United Mexican States'],
  FINLAND: ['Suomi', 'Finnish'],
  DENMARK: ['Danmark', 'Danish'],
  BELGIUM: ['België', 'Belgique', 'Belgien', 'Belgian'],
  NETHERLANDS: ['Holland', 'Nederland', 'Dutch'],
  SWITZERLAND: ['Swiss', 'Swiss Confederation', 'Schweiz', 'Suisse', 'Svizzera', 'Helvetia'],
  IRELAND: ['Éire', 'Republic of Ireland', 'Irish'],
  AUSTRIA: ['Österreich', 'Austrian'],
  GREECE: ['Hellas', 'Ellada', 'Hellenic Republic', 'Greek'],
  MALTA: ['Republic of Malta', 'Repubblika ta’ Malta', 'Maltese'],
  PORTUGAL: ['Portuguese Republic', 'Portuguese'],
  EU: ['European Union', 'Europe', 'European'],
  RUSSIA: ['Russian Federation', 'Rossiya', 'Russian'],
  UKRAINE: ['Ukraina', 'Ukrainian'],
  CHINA: ['People’s Republic of China', 'PRC', 'Mainland China', 'Chinese', 'Zhongguo'],
  INDIA: ['Bharat', 'Hindustan', 'Indian'],
  JAPAN: ['Nihon', 'Nippon', 'Japanese'],
  'SOUTH KOREA': ['Republic of Korea', 'ROK', 'Korea South', 'South Korean'],
  INDONESIA: ['Republic of Indonesia', 'Indonesian'],
  TURKEY: ['Türkiye', 'Republic of Türkiye', 'Turkish'],
  IRAN: ['Islamic Republic of Iran', 'Persia', 'Iranian', 'Persian'],
  'SAUDI ARABIA': ['Kingdom of Saudi Arabia', 'Saudi', 'KSA'],
  ISRAEL: ['State of Israel', 'Yisrael', 'Israeli'],
  EGYPT: ['Arab Republic of Egypt', 'Misr', 'Egyptian'],
  'SOUTH AFRICA': ['Republic of South Africa', 'RSA', 'Mzansi', 'South African'],
  NIGERIA: ['Federal Republic of Nigeria', 'Nigerian'],
  KENYA: ['Republic of Kenya', 'Kenyan'],
  SOMALIA: ['Federal Republic of Somalia', 'Soomaaliya', 'Somali'],
  'NORTH KOREA': ['Democratic People’s Republic of Korea', 'DPRK', 'Korea North', 'North Korean'],
  'SOVIET UNION 1925': ['USSR 1925', 'Union of Soviet Socialist Republics', '1925 USSR'],
  'SOVIET UNION 1991': ['USSR 1991', 'Union of Soviet Socialist Republics', '1991 USSR'],
  'ROMAN EMPIRE 117 AD': ['Rome', 'Imperial Rome', 'Ancient Rome', 'Roman Empire 117 CE'],
  'AIRSTRIP ONE': ['Oceania', 'Nineteen Eighty-Four', '1984'],
  'KRESIMIRIA, REPUBLIC OF': ['Republic of Krešimiria', 'Kresimirian'],
  'YUGOSLAVIA 1990': ['Socialist Federal Republic of Yugoslavia', 'SFRY', 'Yugoslav'],
  ESTONIA: ['Eesti', 'Republic of Estonia', 'Estonian'],
  CZECHIA: ['Czech Republic', 'Česko', 'Czech'],
  URUGUAY: ['Oriental Republic of Uruguay', 'Uruguayan'],
  TAIWAN: ['Republic of China', 'ROC', 'Formosa', 'Taiwanese'],
  SINGAPORE: ['Republic of Singapore', 'Singapura', 'Singaporean'],
  HUNGARY: ['Magyarország', 'Hungarian', 'Republic of Hungary', 'Magyar Köztársaság', 'Magyars'],
};

export function normalizeCountrySearch(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function matchesCountrySearch(key: string, leader: string, query: string): boolean {
  return [key, leader, ...(COUNTRY_SEARCH_ALIASES[key] ?? [])]
    .some(name => normalizeCountrySearch(name).includes(query));
}
