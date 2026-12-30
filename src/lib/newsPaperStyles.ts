export interface NewsPaperStyle {
  key: string;
  name: string;
  fontFamily: string;
  headlineFont: string;
  bodyFont: string;
  cardBg: string;
  cardFg: string;
  accent: string;
  headerBg: string;
  headerFg: string;
  headerFont: string;
  style: 'broadsheet' | 'broadcaster' | 'tabloid' | 'wire' | 'magazine' | 'local';
  logoText: string;
  /** Variation: some cards have a top bar, some a bottom bar, some full-header */
  headerLayout: 'topBar' | 'fullHeader' | 'bottomBar' | 'inline';
  /** Whether headline should be uppercase */
  uppercase: boolean;
}

const UI_FONT = 'var(--site-font-ui)';
const EDITORIAL_FONT = 'var(--site-font-editorial)';

const BASE_STYLES: NewsPaperStyle[] = [
  {
    key: 'nyt', name: 'The New York Times',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#121212', accent: '#1c2025',
    headerBg: '#1c2025', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadsheet', logoText: 'The New York Times',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'guardian', name: 'The Guardian',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#052962', cardFg: '#FFFFFF', accent: '#1d4ed8',
    headerBg: '#1d4ed8', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadsheet', logoText: 'The Guardian',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'bbc', name: 'BBC News',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#141414', accent: '#a61b29',
    headerBg: '#a61b29', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadcaster', logoText: 'BBC News',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'fox', name: 'Fox News',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#F8F8F8', cardFg: '#111111', accent: '#2c4a7c',
    headerBg: '#2c4a7c', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadcaster', logoText: 'Fox News',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'cnn', name: 'CNN',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#0C0C0C', cardFg: '#FFFFFF', accent: '#b91c1c',
    headerBg: '#b91c1c', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadcaster', logoText: 'CNN',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'reuters', name: 'Reuters',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFDF5', cardFg: '#333333', accent: '#b45309',
    headerBg: '#FFFFFF', headerFg: '#b45309', headerFont: UI_FONT,
    style: 'wire', logoText: 'Reuters',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'nypost', name: 'New York Post',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#111111', accent: '#a61b29',
    headerBg: '#a61b29', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'tabloid', logoText: 'New York Post',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'economist', name: 'The Economist',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFDF4', cardFg: '#121212', accent: '#a61b29',
    headerBg: '#1c2025', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'magazine', logoText: 'The Economist',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'dailymail', name: 'Daily Mail',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#111111', accent: '#2563eb',
    headerBg: '#2563eb', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'tabloid', logoText: 'Daily Mail',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'wsj', name: 'Wall Street Journal',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FDFDF9', cardFg: '#222222', accent: '#4b6b84',
    headerBg: '#FAFAFA', headerFg: '#222222', headerFont: UI_FONT,
    style: 'broadsheet', logoText: 'The Wall Street Journal',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'spiegel', name: 'Der Spiegel',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#111111', accent: '#b91c1c',
    headerBg: '#b91c1c', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'broadsheet', logoText: 'Der Spiegel',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'lemonde', name: 'Le Monde',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFFFF', cardFg: '#1A1A1A', accent: '#3e4852',
    headerBg: '#F5F5F5', headerFg: '#1A1A1A', headerFont: UI_FONT,
    style: 'broadsheet', logoText: 'Le Monde',
    headerLayout: 'inline', uppercase: false,
  },
  {
    key: 'local', name: 'Local Gazette',
    fontFamily: UI_FONT, headlineFont: EDITORIAL_FONT, bodyFont: UI_FONT,
    cardBg: '#FFFEF8', cardFg: '#2D2D2D', accent: '#7c5333',
    headerBg: '#7c5333', headerFg: '#FFFFFF', headerFont: UI_FONT,
    style: 'local', logoText: 'Local Gazette',
    headerLayout: 'inline', uppercase: false,
  },
];

export interface PaperAssignment {
  name: string;
  style: NewsPaperStyle;
  lean: PaperLean;
}

/**
 * Editorial lean, used to pick between a story beat's neutral, left and right
 * headline variants. It is a narrative device (the same event reads differently
 * in different papers), not a claim about the real outlets.
 */
export type PaperLean = 'left' | 'centre' | 'right';

const STYLE_LEAN: Record<string, PaperLean> = {
  nyt: 'centre',
  guardian: 'left',
  bbc: 'centre',
  fox: 'right',
  cnn: 'centre',
  reuters: 'centre',
  nypost: 'right',
  economist: 'centre',
  dailymail: 'right',
  telegraph: 'right',
  wsj: 'right',
  spiegel: 'left',
  lemonde: 'left',
  local: 'centre',
};

/** Outlets whose lean is worth pinning explicitly (they share a visual style with others). */
const NAME_LEAN_OVERRIDES: [RegExp, PaperLean][] = [
  [/^(the observer|the age|the sydney morning herald|de volkskrant|dagens nyheter|la repubblica|el país|la stampa democratica)$/i, 'left'],
  [/^(the australian|herald sun|bild|de telegraaf|aftonbladet|the sun|national post)$/i, 'right'],
  [/^(právo|deník n|mladá fronta dnes)$/i, 'centre'],
  [/^(hospodářské noviny|lidové noviny)$/i, 'right'],
  [/^(haaretz|novaya gazeta)$/i, 'left'],
  [/^(pravda|global times|people'?s daily|china daily)$/i, 'right'],
];

export function matchPaperLean(name: string, styleKey: string): PaperLean {
  const trimmed = (name ?? '').trim();
  for (const [regex, lean] of NAME_LEAN_OVERRIDES) {
    if (regex.test(trimmed)) return lean;
  }
  return STYLE_LEAN[styleKey] ?? 'centre';
}

const NAME_TO_STYLE: [RegExp, string][] = [
  [/^The New York Times$/i, 'nyt'],
  [/^The Washington Post$/i, 'nypost'],
  [/^The Wall Street Journal$/i, 'wsj'],
  [/^USA Today$/i, 'cnn'],
  [/^Los Angeles Times$/i, 'nyt'],
  [/^The Guardian$/i, 'guardian'],
  [/^The Observer$/i, 'guardian'],
  [/^BBC News$/i, 'bbc'],
  [/^Fox News$/i, 'fox'],
  [/^CNN$/i, 'cnn'],
  [/^Reuters$/i, 'reuters'],
  [/^The Economist$/i, 'economist'],
  [/^The Daily Mail$/i, 'dailymail'],
  [/^The Telegraph$/i, 'telegraph'],
  [/^Daily Telegraph$/i, 'telegraph'],
  [/^Der Spiegel$/i, 'spiegel'],
  [/^Le Monde$/i, 'lemonde'],
  [/^Le Figaro$/i, 'lemonde'],
  [/^The Times$/i, 'nyt'],
  [/^Financial Times$/i, 'wsj'],
  [/^The Sun$/i, 'nypost'],
  [/^Metro$/i, 'bbc'],
  [/^New York Post$/i, 'nypost'],
  [/^The Sydney Morning Herald$/i, 'guardian'],
  [/^The Age$/i, 'guardian'],
  [/^The Australian$/i, 'guardian'],
  [/^Herald Sun$/i, 'fox'],
  [/^The Globe and Mail$/i, 'guardian'],
  [/^Toronto Star$/i, 'cnn'],
  [/^National Post$/i, 'nypost'],
  [/^South China Morning Post$/i, 'nyt'],
  [/^China Daily$/i, 'fox'],
  [/^The Japan Times$/i, 'nyt'],
  [/^The Nikkei$/i, 'wsj'],
  [/^The Korea Times$/i, 'nyt'],
  [/^The Korea Herald$/i, 'guardian'],
  [/^The Jerusalem Post$/i, 'guardian'],
  [/^The Times of India$/i, 'nyt'],
  [/^The Hindu$/i, 'guardian'],
  [/^Hindustan Times$/i, 'cnn'],
  [/^The Indian Express$/i, 'guardian'],
  [/^The Economic Times$/i, 'wsj'],
  [/^People'?s Daily$/i, 'fox'],
  [/^Global Times$/i, 'fox'],
  [/^Pravda$/i, 'fox'],
  [/^Izvestia$/i, 'wsj'],
  [/^Kommersant$/i, 'wsj'],
  [/^Novaya Gazeta$/i, 'spiegel'],
  [/^Süddeutsche Zeitung$/i, 'spiegel'],
  [/^Frankfurter Allgemeine$/i, 'wsj'],
  [/^Die Zeit$/i, 'economist'],
  [/^Die Welt$/i, 'guardian'],
  [/^Bild$/i, 'dailymail'],
  [/^Postimees$/i, 'cnn'],
  [/^Õhtuleht$/i, 'nypost'],
  [/^Eesti Päevaleht$/i, 'guardian'],
  [/^Äripäev$/i, 'wsj'],
  [/^ERR Uudised$/i, 'bbc'],
  [/^Delfi$/i, 'reuters'],
  [/^Maaleht$/i, 'local'],
  [/^Lääne Elu$/i, 'local'],
  [/^Virumaa Teataja$/i, 'local'],
  [/^Pärnu Postimees$/i, 'cnn'],
  [/^Corriere della Sera$/i, 'spiegel'],
  [/^La Repubblica$/i, 'guardian'],
  [/^La Stampa$/i, 'nyt'],
  [/^Il Sole 24 Ore$/i, 'economist'],
  [/^El País$/i, 'guardian'],
  [/^El Mundo$/i, 'spiegel'],
  [/^Le Soir$/i, 'lemonde'],
  [/^De Standaard$/i, 'lemonde'],
  [/^De Telegraaf$/i, 'dailymail'],
  [/^de Volkskrant$/i, 'guardian'],
  [/^NRC Handelsblad$/i, 'nyt'],
  [/^Dagens Nyheter$/i, 'guardian'],
  [/^Aftonbladet$/i, 'dailymail'],
  [/^Helsingin Sanomat$/i, 'nyt'],
  [/^Ilta-Sanomat$/i, 'dailymail'],
  [/^Jyllands-Posten$/i, 'nyt'],
  [/^Politiken$/i, 'guardian'],
  [/^Yomiuri Shimbun$/i, 'nyt'],
  [/^Asahi Shimbun$/i, 'guardian'],
  [/^Mainichi Shimbun$/i, 'cnn'],
  [/^Kathimerini$/i, 'nyt'],
  [/^Hürriyet$/i, 'fox'],
  [/^Haaretz$/i, 'guardian'],
  [/^Chosun Ilbo$/i, 'nyt'],
  [/^JoongAng Ilbo$/i, 'guardian'],
  [/^Al-Ahram$/i, 'fox'],
  [/^Kyiv Independent$/i, 'cnn'],
  [/^Kyiv Post$/i, 'guardian'],
  [/^Folha de S.Paulo$/i, 'guardian'],
  [/^O Globo$/i, 'spiegel'],
  [/^La Nación$/i, 'nyt'],
  [/^Clarín$/i, 'dailymail'],
  [/^El Universal$/i, 'fox'],
  [/^Kyiv Independent$/i, 'cnn'],
  [/^Gazeta Wyborcza$/i, 'guardian'],
  [/^Rzeczpospolita$/i, 'nyt'],
  [/^Aftenposten$/i, 'nyt'],
  [/^Verdens Gang$/i, 'cnn'],
  [/^Dagbladet$/i, 'dailymail'],
  [/^El Mercurio$/i, 'nyt'],
  [/^La Tercera$/i, 'guardian'],
];

function hashToStyle(name: string): NewsPaperStyle {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash) + name.charCodeAt(i);
    hash |= 0;
  }
  return BASE_STYLES[Math.abs(hash) % BASE_STYLES.length];
}

/** Style lookup by the key stored on a feed item (falls back to the outlet name). */
export function getPaperStyle(key: string | undefined, name: string | undefined): NewsPaperStyle {
  if (key) {
    const match = BASE_STYLES.find(style => style.key === key);
    if (match) return match;
  }
  return matchPaperStyle(name ?? 'The Daily News');
}

export function matchPaperStyle(name: string): NewsPaperStyle {
  const lower = name.trim().toLowerCase();
  for (const [regex, key] of NAME_TO_STYLE) {
    if (regex.test(lower)) {
      return BASE_STYLES.find(s => s.key === key) || BASE_STYLES[0];
    }
  }
  return hashToStyle(name);
}

export function getPaperAssignment(
  eventVariables: any,
  country: string | undefined,
  seed: string,
  excludedNames?: ReadonlySet<string>
): PaperAssignment {
  const countryKey = country ?? '';
  let countryPapers: string[] = [];

  if (eventVariables?.countrySpecific?.[countryKey]?.newspaper?.length > 0) {
    countryPapers = [...eventVariables.countrySpecific[countryKey].newspaper];
  }

  const genericFallback = eventVariables?.generic?.newspaper?.length > 0
    ? eventVariables.generic.newspaper
    : ['The Daily News', 'The Times', 'The Gazette', 'The Herald', 'The Post'];

  // Pad with generic papers to ensure at least 13 names (one per visual style)
  while (countryPapers.length < 13) {
    for (const gp of genericFallback) {
      if (!countryPapers.includes(gp)) {
        countryPapers.push(gp);
        if (countryPapers.length >= 13) break;
      }
    }
    // If still < 13 (all generics are already in), break to avoid infinite loop
    if (countryPapers.length < 13) break;
  }

  // Deterministic per headline/event, so the paper does not change on re-render.
  let hash = 2166136261;
  const key = `${countryKey}|${seed}`;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unused = excludedNames ? countryPapers.filter(name => !excludedNames.has(name)) : countryPapers;
  const pool = unused.length ? unused : countryPapers;
  const name = pool[Math.abs(hash) % pool.length];
  const style = matchPaperStyle(name);
  return { name, style, lean: matchPaperLean(name, style.key) };
}

export function getPriorityBadge(priority: string): { label: string; color: string; bg: string } | null {
  if (priority !== 'critical') return null;
  return { label: 'BREAKING', color: '#DC2626', bg: '#7F1D1D' };
}
