import { PARTY_NAME_MAX_LENGTH, VALUES, PoliticalValues } from '@/types/game';

export interface Party {
  party: string;
  name: string;
  colour: string;
  poll_percentage?: number;
  [key: string]: any;
}

export interface MergeCandidate<T extends Party = Party> {
  party1: T;
  party2: T;
  similarityScore: number;
}

/** Make party names unique within a list. Persisted poll data is keyed by
 *  party name, so duplicates from selecting multiple party lists would collide. */
export function ensureUniquePartyNames<T extends { party: string }>(parties: T[]): T[] {
  const used = new Set<string>();
  return parties.map(party => {
    const base = (party.party ?? '').trim() || 'Unnamed Party';
    let name = base;
    let suffix = 2;
    while (used.has(name.toLowerCase())) {
      name = `${base} (${suffix++})`;
    }
    used.add(name.toLowerCase());
    return name === party.party ? party : { ...party, party: name };
  });
}

/**
 * Reads a party's seven axes whether it carries them as named fields (raw
 * `parties.json` entries, the merge UI) or as a `vals` tuple (live `Candidate`s).
 *
 * This used to read only the named fields. `createCandidate` stores values in
 * `vals` and never sets the named ones, so every live party pair scored 0 %
 * similarity and `checkForPartyMerger` could never fire — mergers were dead code.
 */
function axisValues(party: Party): number[] {
  const named = VALUES.map(key => party[key]);
  if (named.every(value => typeof value === 'number')) return named as number[];
  const vals = party.vals;
  if (Array.isArray(vals) && vals.length === VALUES.length) {
    return vals.map(value => (typeof value === 'number' ? value : 0));
  }
  return named.map(value => (typeof value === 'number' ? value : 0));
}

export function calculateIdeologySimilarity(party1: Party, party2: Party): number {
  const a = axisValues(party1);
  const b = axisValues(party2);
  let totalSimilarity = 0;
  for (let i = 0; i < VALUES.length; i++) {
    totalSimilarity += (100 - Math.abs(a[i] - b[i])) / 100;
  }
  return totalSimilarity / VALUES.length;
}

export function findMergeCandidates<T extends Party>(parties: T[], threshold: number = 0.7): MergeCandidate<T>[] {
  const candidates: MergeCandidate<T>[] = [];

  for (let i = 0; i < parties.length; i++) {
    for (let j = i + 1; j < parties.length; j++) {
      const similarity = calculateIdeologySimilarity(parties[i], parties[j]);
      if (similarity >= threshold) {
        candidates.push({
          party1: parties[i],
          party2: parties[j],
          similarityScore: similarity
        });
      }
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore);
}

export function mergeParties(party1: Party, party2: Party, newName: string, selectedLeader: Party): Party {
  const mergedValues: Record<string, number> = {};
  for (const key of VALUES) {
    if (party1[key] !== undefined && party2[key] !== undefined) {
      mergedValues[key] = Math.round((party1[key] + party2[key]) / 2);
    } else if (party1[key] !== undefined) {
      mergedValues[key] = party1[key];
    } else if (party2[key] !== undefined) {
      mergedValues[key] = party2[key];
    }
  }

  const mergedScope = selectedLeader.scope?.length && party1.scope?.length && party2.scope?.length
    ? [...new Set([...selectedLeader.scope, ...party1.scope, ...party2.scope])]
    : undefined;
  return {
    ...selectedLeader,
    ...(mergedScope ? { scope: mergedScope } : { scope: undefined }),
    party: newName,
    name: selectedLeader.name,
    colour: selectedLeader.colour,
    poll_percentage: (party1.poll_percentage || 0) + (party2.poll_percentage || 0),
    ...mergedValues,
    swing: selectedLeader.swing || 0,
    merged: true,
    originalParties: [party1.party, party2.party]
  };
}

// ─── Ideology-aware name generation ───────────────────────────────────────────

/**
 * Word banks keyed by axis and direction. Entries are [adjective, noun] pairs.
 * Negative axis value = left of axis label, positive = right.
 */
const IDEOLOGY_WORDS: Record<string, { negative: [string, string][]; positive: [string, string][] }> = {
  prog_cons: {
    negative: [
      ['Progressive', 'Front'],
      ['Reform', 'Movement'],
      ['New', 'Democrats'],
      ['Liberal', 'Alliance'],
      ['Forward', 'Coalition'],
      ['Modern', 'League'],
    ],
    positive: [
      ['Conservative', 'Party'],
      ['Traditional', 'Alliance'],
      ['Heritage', 'Union'],
      ['Civic', 'Order'],
      ['National', 'Covenant'],
      ['Unity', 'Front'],
    ],
  },
  nat_glob: {
    negative: [
      ['National', 'Alliance'],
      ['Patriot', 'Front'],
      ['Sovereign', 'League'],
      ['Homeland', 'Movement'],
      ['Republican', 'Guard'],
      ['Independence', 'Party'],
    ],
    positive: [
      ['International', 'Democrats'],
      ['Open', 'Alliance'],
      ['Cosmopolitan', 'League'],
      ['Global', 'Forum'],
      ['Unity', 'Pact'],
      ['Civic', 'Union'],
    ],
  },
  env_eco: {
    negative: [
      ['Green', 'Party'],
      ['Ecology', 'Alliance'],
      ['Earth', 'Front'],
      ['Sustainable', 'League'],
      ['Environmental', 'Union'],
      ['Climate', 'Coalition'],
    ],
    positive: [
      ['Growth', 'Alliance'],
      ['Prosperity', 'Party'],
      ['Enterprise', 'Front'],
      ['Industrial', 'League'],
      ['Development', 'Union'],
      ['Commerce', 'Coalition'],
    ],
  },
  soc_cap: {
    negative: [
      ["People's", 'Party'],
      ['Democratic', 'Front'],
      ['Labour', 'Alliance'],
      ['Workers', 'League'],
      ['Social', 'Democrats'],
      ['Solidarity', 'Union'],
    ],
    positive: [
      ['Free Market', 'Alliance'],
      ['Enterprise', 'Party'],
      ['Liberty', 'Union'],
      ['Economic', 'League'],
      ['Capital', 'Forum'],
      ['Opportunity', 'Front'],
    ],
  },
  pac_mil: {
    negative: [
      ['Peace', 'Alliance'],
      ['Civic', 'Front'],
      ['Concord', 'League'],
      ['Harmony', 'Union'],
      ['Reconciliation', 'Party'],
      ['Accord', 'Coalition'],
    ],
    positive: [
      ['Defence', 'Alliance'],
      ['Security', 'Front'],
      ['Strength', 'League'],
      ['Shield', 'Coalition'],
      ['Sentinel', 'Party'],
      ['Guard', 'Union'],
    ],
  },
  auth_ana: {
    negative: [
      ['Order', 'Alliance'],
      ['Authority', 'Front'],
      ['Structured', 'League'],
      ['Constitutional', 'Order'],
      ['Governance', 'Union'],
      ['Discipline', 'Party'],
    ],
    positive: [
      ['Liberty', 'Front'],
      ['Freedom', 'Alliance'],
      ['Autonomous', 'League'],
      ['Civil', 'Union'],
      ['Liberation', 'Party'],
      ['Individual', 'Coalition'],
    ],
  },
  rel_sec: {
    negative: [
      ['Faith', 'Alliance'],
      ['Christian', 'Democrats'],
      ['Moral', 'League'],
      ['Tradition', 'Party'],
      ['Values', 'Union'],
      ['Covenant', 'Front'],
    ],
    positive: [
      ['Secular', 'Alliance'],
      ['Rational', 'Democrats'],
      ['Civic', 'League'],
      ['Scientific', 'Party'],
      ['Enlightenment', 'Union'],
      ['Reason', 'Coalition'],
    ],
  },
};

const STRUCTURAL_SUFFIXES = [
  'Party',
  'Alliance',
  'Front',
  'Union',
  'League',
  'Movement',
  'Coalition',
  'Democrats',
  'Forum',
];

function pick<T>(arr: T[], random = Math.random): T {
  return arr[Math.floor(random() * arr.length)];
}

function shuffle<T>(arr: T[], random = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const STOPWORDS = new Set(['the', 'and', 'of', 'for', 'a', 'an', 'in', 'on', 'to', 'is', 'by', 'or', 'no', 'not', 'new']);
const STRUCTURAL_WORDS = new Set(STRUCTURAL_SUFFIXES.map(s => s.toLowerCase()));

function extractSignificantWords(name: string): string[] {
  return name.split(/[\s-]+/).filter(w => {
    const lower = w.toLowerCase();
    return !STOPWORDS.has(lower) && w.length > 1;
  });
}

function extractCoreWords(name: string): string[] {
  return extractSignificantWords(name).filter(w => !STRUCTURAL_WORDS.has(w.toLowerCase()));
}

function longestWord(words: string[]): string | null {
  return words.length > 0 ? words.reduce((a, b) => a.length >= b.length ? a : b) : null;
}

/**
 * Generate ideology-aware name suggestions for two merging parties.
 * Produces up to 10 varied, realistic names seeded from averaged political values
 * and actual word combinations from both party names.
 */
export function generateMergedPartyNames(party1: Party, party2: Party, nouns?: string[], random = Math.random, platform?: readonly number[]): string[] {
  const structuralNouns = nouns && nouns.length > 0 ? nouns : STRUCTURAL_SUFFIXES;
  const avgVals: Record<string, number> = {};
  const first = axisValues(party1);
  const second = axisValues(party2);
  VALUES.forEach((key, index) => { avgVals[key] = platform?.[index] ?? (first[index] + second[index]) / 2; });

  const ranked = VALUES
    .map(key => ({ key, abs: Math.abs(avgVals[key] ?? 0) }))
    .sort((a, b) => b.abs - a.abs)
    .slice(0, 3);

  const ideologyPairs: [string, string][] = [];
  for (const { key, abs } of ranked) {
    if (abs < 20) continue;
    const bank = IDEOLOGY_WORDS[key];
    if (!bank) continue;
    const direction = (avgVals[key] ?? 0) < 0 ? 'negative' : 'positive';
    ideologyPairs.push(...bank[direction]);
  }

  const core1 = longestWord(extractCoreWords(party1.party));
  const core2 = longestWord(extractCoreWords(party2.party));
  const distinctRoots = core1 && core2 && core1.toLowerCase() !== core2.toLowerCase();
  const suffix = pick(structuralNouns, random);
  const vocabulary = ideologyPairs.length ? ideologyPairs : [
    ['Civic', 'Movement'], ['Common Ground', 'Alliance'], ['Reform', 'Party'],
  ];
  const shuffled = shuffle(vocabulary, random);
  const [ideology, institution] = shuffled[0];
  const factionLabels: Record<string, string> = {
    liberal: 'Liberals', conservative: 'Conservatives', socialist: 'Socialists',
    democratic: 'Democrats', progressive: 'Progressives', green: 'Greens',
    nationalist: 'Nationalists', labour: 'Labour',
  };

  let faction: string | undefined;
  if (distinctRoots) {
    const label1 = factionLabels[core1.toLowerCase()];
    const label2 = factionLabels[core2.toLowerCase()];
    if (label1 || label2) faction = label1 ? `${core2} ${label1}` : `${core1} ${label2}`;
  }
  const brand = core1 ?? core2;
  const brandIdeology = [core1, core2].find(root => root && factionLabels[root.toLowerCase()]
    && root.toLowerCase() !== ideology.toLowerCase());
  const branded = brandIdeology ?? brand;
  const suggestions = [
    distinctRoots ? `${core1} and ${core2} ${suffix}` : undefined,
    faction,
    `${ideology} ${institution}`,
    branded && branded.toLowerCase() !== ideology.toLowerCase() ? `${ideology} ${branded} ${suffix}` : undefined,
    ...shuffled.slice(1, 5).map(([adjective, noun]) => `${adjective} ${noun}`),
    brand ? `United ${brand} ${suffix}` : undefined,
  ];

  const names = [party1.party, party2.party];
  const used = new Set(names.map(name => name.toLowerCase()));
  for (const suggestion of suggestions) {
    if (!suggestion || suggestion.length > PARTY_NAME_MAX_LENGTH || used.has(suggestion.toLowerCase())) continue;
    names.push(suggestion);
    used.add(suggestion.toLowerCase());
  }
  return names;
}

/**
 * Generate a single new party name based purely on an ideology vector.
 */
export function generateNewPartyName(vals: PoliticalValues): string {
  // Average the political values
  const avgVals: Record<string, number> = {};
  for (const key of VALUES) {
    avgVals[key] = vals[key] ?? 0;
  }

  // Find top 3 dominant axes (by absolute value)
  const ranked = VALUES
    .map(key => ({ key, abs: Math.abs(avgVals[key] ?? 0) }))
    .sort((a, b) => b.abs - a.abs)
    .slice(0, 3);

  // Collect ideology words from dominant axes
  const ideologyPairs: [string, string][] = [];
  for (const { key, abs } of ranked) {
    if (abs < 20) continue; // Ignore near-neutral axes
    const bank = IDEOLOGY_WORDS[key];
    if (!bank) continue;
    const direction = (avgVals[key] ?? 0) < 0 ? 'negative' : 'positive';
    ideologyPairs.push(...bank[direction]);
  }

  const suggestions: string[] = [];
  const shuffledPairs = shuffle(ideologyPairs);

  if (shuffledPairs.length === 0) {
    return `New ${pick(STRUCTURAL_SUFFIXES)}`;
  }

  // Strategy A: adjective + noun from ideology banks
  for (const [adj, noun] of shuffledPairs.slice(0, 3)) {
    suggestions.push(`${adj} ${noun}`);
  }

  // Strategy B: mix adjective from one axis + noun from another
  if (shuffledPairs.length >= 2) {
    const { 0: adj } = shuffledPairs[0];
    const { 1: noun } = shuffledPairs[1];
    suggestions.push(`${adj} ${noun}`);
  }

  // Strategy C: prefix + ideology noun
  const prefixes = ['New', 'Democratic', 'Progressive', 'National', 'Popular', 'Free', 'Independent'];
  if (shuffledPairs.length > 0) {
    const { 1: noun } = shuffledPairs[0];
    suggestions.push(`${pick(prefixes)} ${noun}`);
  }

  // Strategy D: adjective + suffix
  if (shuffledPairs.length > 0) {
    const { 0: adj } = shuffledPairs[0];
    suggestions.push(`${adj} ${pick(STRUCTURAL_SUFFIXES)}`);
  }

  const allSuggestions = Array.from(new Set(suggestions.filter(Boolean)));
  return pick(allSuggestions);
}
