import countryData from '../../public/data/countries.json';
import poolData from '@/data/leaderNames.json';

type NamePool = {
  firstNames: readonly string[];
  lastNames: readonly string[];
  order?: 'family-first';
} | { fullNames: readonly string[] };

const pools = poolData as Record<string, NamePool>;
const countries: Record<string, { leaderNameWeights: Record<string, number> }> = countryData;
const nameKey = (name: string) => name.trim().normalize('NFC').toLowerCase();

function formatName(pool: Extract<NamePool, { firstNames: readonly string[] }>, first: string, last: string) {
  return pool.order === 'family-first' ? `${last} ${first}` : `${first} ${last}`;
}

export function generateLeaderName(country: string, reserved: readonly string[] = [], random = Math.random): string {
  const weights = Object.entries(countries[country]?.leaderNameWeights ?? { anglo: 1 });
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let draw = random() * total;
  const id = weights.find(([, weight]) => (draw -= weight) < 0)?.[0] ?? weights.at(-1)?.[0];
  const pool = (id && pools[id]) || pools.anglo;
  const used = new Set(reserved.map(nameKey));
  const pick = (items: readonly string[]) => items[Math.floor(random() * items.length)];

  // Keep the selected tradition even when a sampled name is already in use.
  for (let attempt = 0; attempt < 12; attempt++) {
    if ('fullNames' in pool) {
      const name = pick(pool.fullNames);
      if (!used.has(nameKey(name))) return name;
    } else {
      const first = pick(pool.firstNames);
      const last = pick(pool.lastNames);
      const name = formatName(pool, first, last);
      if (nameKey(first) !== nameKey(last) && !used.has(nameKey(name))) return name;
    }
  }
  if ('fullNames' in pool) return pool.fullNames.find(name => !used.has(nameKey(name))) ?? pool.fullNames[0];
  for (const first of pool.firstNames) {
    for (const last of pool.lastNames) {
      const name = formatName(pool, first, last);
      if (nameKey(first) !== nameKey(last) && !used.has(nameKey(name))) return name;
    }
  }
  return formatName(pool, pool.firstNames[0], pool.lastNames[0]);
}
