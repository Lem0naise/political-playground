#!/usr/bin/env node
// Deterministic verification for the SPAIN Congress of Deputies map, 2026
// apportionment, D'Hondt per-constituency allocation and 3% threshold.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Spain district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(partiesFile)) fail('public/data/parties.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

// Party scope checks against the shipped roster.
const parties = JSON.parse(fs.readFileSync(partiesFile, 'utf8'));
const spainParties = parties.SPAIN ?? [];
for (const [partyName, expectedScope] of [
  ['Junts', 'Catalonia'],
  ['ERC', 'Catalonia'],
  ['PNV', 'Basque Country'],
]) {
  const party = spainParties.find(entry => entry.party === partyName);
  if (!party) fail(`SPAIN roster is missing ${partyName}`);
  if (!Array.isArray(party.scope) || party.scope.length !== 1 || party.scope[0] !== expectedScope) {
    fail(`${partyName} scope should be [${expectedScope}], found ${JSON.stringify(party.scope)}`);
  }
}
for (const partyName of ['PSOE', "People's Party", 'Vox', 'Frente Amplio']) {
  const party = spainParties.find(entry => entry.party === partyName);
  if (!party) fail(`SPAIN roster is missing ${partyName}`);
  if (party.scope !== undefined) fail(`${partyName} should be national (no scope), found ${JSON.stringify(party.scope)}`);
}

const harness = `
import {
  allocateDistrictSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtAllowsParty,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
  thresholdPercentLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Official 29 November 2026 Congress apportionment (BOE Real Decreto 806/2026).
const APPORTIONMENT_2026 = {
  alava: 4, albacete: 4, alicante: 12, almeria: 6, asturias: 7, avila: 3,
  badajoz: 5, 'balearic-islands': 8, barcelona: 32, bizkaia: 8, burgos: 4,
  caceres: 4, cadiz: 8, cantabria: 5, castellon: 5, 'ciudad-real': 5,
  cordoba: 6, 'a-coruna': 8, cuenca: 3, gipuzkoa: 6, girona: 6, granada: 7,
  guadalajara: 3, huelva: 5, huesca: 3, jaen: 5, 'la-rioja': 4,
  'las-palmas': 8, leon: 4, lleida: 4, lugo: 4, madrid: 38, malaga: 11,
  murcia: 10, navarra: 5, ourense: 4, palencia: 3, pontevedra: 7,
  salamanca: 4, 'santa-cruz-de-tenerife': 7, segovia: 3, sevilla: 12,
  soria: 2, tarragona: 6, teruel: 3, toledo: 6, valencia: 16, valladolid: 5,
  zamora: 3, zaragoza: 7, ceuta: 1, melilla: 1,
};
const EXPECTED_REGIONS = {
  alava: 'Basque Country', albacete: 'Castilla-La Mancha', alicante: 'Valencian Community',
  almeria: 'Andalusia', asturias: 'Asturias', avila: 'Castile and León', badajoz: 'Extremadura',
  'balearic-islands': 'Balearic Islands', barcelona: 'Catalonia', bizkaia: 'Basque Country',
  burgos: 'Castile and León', caceres: 'Extremadura', cadiz: 'Andalusia', cantabria: 'Cantabria',
  castellon: 'Valencian Community', 'ciudad-real': 'Castilla-La Mancha', cordoba: 'Andalusia',
  'a-coruna': 'Galicia', cuenca: 'Castilla-La Mancha', gipuzkoa: 'Basque Country',
  girona: 'Catalonia', granada: 'Andalusia', guadalajara: 'Castilla-La Mancha',
  huelva: 'Andalusia', huesca: 'Aragon', jaen: 'Andalusia', 'la-rioja': 'La Rioja',
  'las-palmas': 'Canary Islands', leon: 'Castile and León', lleida: 'Catalonia',
  lugo: 'Galicia', madrid: 'Madrid', malaga: 'Andalusia', murcia: 'Murcia',
  navarra: 'Navarre', ourense: 'Galicia', palencia: 'Castile and León',
  pontevedra: 'Galicia', salamanca: 'Castile and León', 'santa-cruz-de-tenerife': 'Canary Islands',
  segovia: 'Castile and León', sevilla: 'Andalusia', soria: 'Castile and León',
  tarragona: 'Catalonia', teruel: 'Aragon', toledo: 'Castilla-La Mancha',
  valencia: 'Valencian Community', valladolid: 'Castile and León', zamora: 'Castile and León',
  zaragoza: 'Aragon', ceuta: 'Ceuta', melilla: 'Melilla',
};

const config = getCountryDistricts('SPAIN');
assert(config, 'SPAIN is missing from src/data/districts.json');
assert(config.mapKind === 'admin', \`expected admin mapKind for INE province geometry, found \${config.mapKind}\`);
assert(config.districts.length === 52, \`expected 52 constituencies, found \${config.districts.length}\`);
assert(config.groups.length === 52, \`expected 52 seat groups, found \${config.groups.length}\`);
assert(Object.keys(APPORTIONMENT_2026).length === 52, 'reference apportionment must cover 52 constituencies');
assert(Object.values(APPORTIONMENT_2026).reduce((sum, seats) => sum + seats, 0) === 350, 'reference apportionment must sum to 350');

const districtIds = new Set();
const districtById = new Map();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in APPORTIONMENT_2026, \`unexpected constituency \${district.id}\`);
  assert(district.nation === 'Spain', \`\${district.id} nation should be Spain, found \${district.nation}\`);
  assert(district.region === EXPECTED_REGIONS[district.id],
    \`\${district.id} region expected \${EXPECTED_REGIONS[district.id]}, found \${district.region}\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 canvas\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    \`\${district.id} has no SVG path\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid population weight\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.02, \`\${district.id} bloc shares sum to \${total}\`);
  assert(Object.values(district.blocs ?? {}).every(value => value >= 0 && value <= 1), \`\${district.id} has invalid bloc share\`);
  const knownBlocs = new Set(['social_democratic_loyalists', 'conservative_traditionalists', 'peripheral_nationalists', 'right_wing_populists', 'urban_metropolitan_left']);
  assert(Object.keys(district.blocs ?? {}).every(id => knownBlocs.has(id)), \`\${district.id} uses an unknown bloc\`);
}

const seatById = new Map();
const groupIds = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.id in APPORTIONMENT_2026, \`unexpected group \${group.id}\`);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, \`group \${group.id} must map one constituency\`);
  assert(group.seats === APPORTIONMENT_2026[group.id],
    \`\${group.id}: expected \${APPORTIONMENT_2026[group.id]} seats, found \${group.seats}\`);
  assert(group.allocation === 'd-hondt', \`\${group.id} should use D'Hondt\`);
  assert(group.threshold === 3, \`\${group.id} should use a 3% threshold, found \${group.threshold}\`);
  seatById.set(group.id, group.seats);
  totalSeats += group.seats;
}
assert(totalSeats === 350, \`expected 350 Congress seats, found \${totalSeats}\`);
assert(seatById.get('madrid') === 38 && seatById.get('barcelona') === 32, 'Madrid/Barcelona apportionment mismatch');
assert(seatById.get('cadiz') === 8 && seatById.get('soria') === 2 && seatById.get('ceuta') === 1 && seatById.get('melilla') === 1,
  'Cádiz/Soria/Ceuta/Melilla apportionment mismatch');
assert(districtById.get('madrid').weight > districtById.get('barcelona').weight
  && districtById.get('barcelona').weight > districtById.get('soria').weight, 'population weights are out of order');
assert(config.districts.every(district => groupIds.has(district.id)), 'every constituency needs a seat group');

// Modes and copy.
assert(JSON.stringify(availableElectionModes('SPAIN')) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Spain modes \${JSON.stringify(availableElectionModes('SPAIN'))}\`);
assert(!availableElectionModes('SPAIN').includes('district-fptp'), 'Spain should not offer FPTP');
assert(!isNationalListMode('SPAIN', 'district-pr'), 'Spain should be 52 separate constituency groups, not one national list');
assert(districtSeatCount('SPAIN', 'district-pr') === 350, 'districtSeatCount for Spain should be 350');
assert(electionModeLabel('SPAIN', 'district-pr') === 'Congress of Deputies', 'Spain mode label override missing');
assert(/D.Hondt/.test(electionModeDescription('SPAIN', 'district-pr')), 'mode description should mention D’Hondt');
assert(/3%/.test(electionModeDescription('SPAIN', 'district-pr')), 'mode description should mention the 3% threshold');
assert(/176/.test(electionModeDescription('SPAIN', 'district-pr')), 'mode description should mention the 176-seat majority');
assert(/350 seats/.test(modeSummary('SPAIN', 'district-pr')), 'mode summary should mention 350 seats');
assert(/52 constituencies/.test(modeSummary('SPAIN', 'district-pr')), 'mode summary should mention 52 constituencies');
assert(/3% threshold/.test(modeSummary('SPAIN', 'district-pr')), 'mode summary should mention the 3% threshold');
assert(thresholdPercentLabel(3) === '3%' && thresholdPercentLabel(3.5) === '3.5%'
  && thresholdPercentLabel(3.25) === '3.25%', 'threshold label formatting mismatch');
assert(unitWordsForCountry('SPAIN').district.one === 'constituency', 'Spain district unit word should be constituency');
assert(unitWordsForCountry('SPAIN').region.one === 'community', 'Spain region unit word should be community');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /INE/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and INE');
assert(config.source?.source?.includes('Real Decreto 806/2026'), 'source attribution should cite the 2026 apportionment decree');

// Party scopes: Catalonia and Basque Country are the only matching regions.
for (const id of ['barcelona', 'girona', 'lleida', 'tarragona']) {
  assert(districtAllowsParty(config.districts.find(d => d.id === id), { scope: ['Catalonia'] }),
    \`Catalonia scope should contest \${id}\`);
  assert(!districtAllowsParty(config.districts.find(d => d.id === id), { scope: ['Basque Country'] }),
    \`Basque scope should not contest \${id}\`);
}
for (const id of ['alava', 'bizkaia', 'gipuzkoa']) {
  assert(districtAllowsParty(config.districts.find(d => d.id === id), { scope: ['Basque Country'] }),
    \`Basque Country scope should contest \${id}\`);
  assert(!districtAllowsParty(config.districts.find(d => d.id === id), { scope: ['Catalonia'] }),
    \`Catalonia scope should not contest \${id}\`);
}
assert(!districtAllowsParty(config.districts.find(d => d.id === 'madrid'), { scope: ['Catalonia'] }),
  'Catalonia scope should not contest Madrid');
assert(districtAllowsParty(config.districts.find(d => d.id === 'madrid'), { scope: ['Spain'] }),
  'Spain-wide scope should contest every constituency');
assert(districtAllowsParty(config.districts.find(d => d.id === 'madrid'), {}),
  'unscoped national parties should contest every constituency');

// North must be up on the main map (lower SVG y means further north) and west left.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [['a-coruna', 'cadiz'], ['asturias', 'sevilla'], ['barcelona', 'almeria'], ['huesca', 'cadiz'], ['soria', 'malaga']]) {
  assert(labelOf(north)[1] < labelOf(south)[1], \`map is upside down: \${north} should be above \${south}\`);
}
for (const [west, east] of [['a-coruna', 'barcelona'], ['huelva', 'valencia'], ['badajoz', 'zaragoza']]) {
  assert(labelOf(west)[0] < labelOf(east)[0], \`map is mirrored: \${west} should be left of \${east}\`);
}
// Inset sanity: Canaries sit in the bottom-right inset and Ceuta/Melilla in the top-right.
assert(labelOf('santa-cruz-de-tenerife')[0] > 650 && labelOf('santa-cruz-de-tenerife')[1] > 480
  && labelOf('las-palmas')[0] > 650 && labelOf('las-palmas')[1] > 480, 'Canary Islands inset is misplaced');
assert(labelOf('ceuta')[0] > 850 && labelOf('ceuta')[1] < 120
  && labelOf('melilla')[0] > 850 && labelOf('melilla')[1] < 160, 'Ceuta/Melilla insets are misplaced');

// Reference D'Hondt + threshold allocation (threshold is a percentage 0–100).
function referenceDHondt(votes, ids, seats, threshold = 0) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const eligible = threshold > 0 && total > 0
    ? positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-12)
    : positive;
  const candidates = eligible.length ? eligible : positive;
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of candidates) {
      const won = result[String(id)];
      const q = (votes[String(id)] ?? 0) / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0)
          || ((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

// Threshold matters: 100 seats, 2.9% party excluded; exact 3% party included.
const thresholdConfig = {
  ...config,
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [
    { id: 'a', name: 'A', districtIds: ['a'], seats: 100, allocation: 'd-hondt', threshold: 3 },
    { id: 'b', name: 'B', districtIds: ['b'], seats: 100, allocation: 'd-hondt', threshold: 3 },
  ],
};
const ids = [1, 2, 3, 4, 5];
const belowVotes = { 1: 400000, 2: 300000, 3: 200000, 4: 71000, 5: 29000 };
const exactVotes = { 1: 400000, 2: 300000, 3: 200000, 4: 70000, 5: 30000 };
const thresholdTallies = [
  { districtId: 'a', votes: belowVotes },
  { districtId: 'b', votes: exactVotes },
];
const thresholdResult = allocateDistrictSeats('district-pr', thresholdConfig, thresholdTallies, ids);
assert(thresholdResult.totalSeats === 200, \`expected 200 fixture seats, found \${thresholdResult.totalSeats}\`);
const groupA = thresholdResult.groups.find(group => group.groupId === 'a');
const groupB = thresholdResult.groups.find(group => group.groupId === 'b');
assert((groupA?.seats['5'] ?? 0) === 0, 'party below 3% must win no seat in group A');
assert((groupB?.seats['5'] ?? 0) > 0, 'party exactly on 3% must remain eligible in group B');
const expectedA = referenceDHondt(belowVotes, ids, 100, 3);
const expectedB = referenceDHondt(exactVotes, ids, 100, 3);
for (const id of ids) {
  assert((groupA?.seats[String(id)] ?? 0) === expectedA[String(id)],
    \`group A party \${id}: expected \${expectedA[String(id)]}, found \${groupA?.seats[String(id)] ?? 0}\`);
  assert((groupB?.seats[String(id)] ?? 0) === expectedB[String(id)],
    \`group B party \${id}: expected \${expectedB[String(id)]}, found \${groupB?.seats[String(id)] ?? 0}\`);
}
// Without a threshold the below-3% party would win seats (proving the filter).
const noThresholdConfig = {
  ...thresholdConfig,
  groups: thresholdConfig.groups.map(group => ({ ...group, threshold: undefined })),
};
const noThresholdResult = allocateDistrictSeats('district-pr', noThresholdConfig, thresholdTallies, ids);
assert((noThresholdResult.groups.find(group => group.groupId === 'a')?.seats['5'] ?? 0) > 0,
  'without a threshold party 5 should win some of the 100 seats');
// D'Hondt vs Sainte-Laguë on a 5-seat fixture.
const smallVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 };
const smallConfig = {
  ...thresholdConfig,
  groups: [
    { id: 'a', name: 'A', districtIds: ['a'], seats: 5, allocation: 'd-hondt' },
    { id: 'b', name: 'B', districtIds: ['b'], seats: 5, allocation: 'sainte-lague' },
  ],
};
const smallResult = allocateDistrictSeats('district-pr', smallConfig, [
  { districtId: 'a', votes: smallVotes }, { districtId: 'b', votes: smallVotes },
], ids);
const smallD = smallResult.groups.find(group => group.groupId === 'a').seats;
const smallS = smallResult.groups.find(group => group.groupId === 'b').seats;
assert(JSON.stringify(smallD) !== JSON.stringify(smallS), 'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((smallD['1'] ?? 0) > (smallS['1'] ?? 0), 'D’Hondt should reward the largest party more than Sainte-Laguë');
// Zero-vote constituencies award no seats.
const zeroResult = allocateDistrictSeats('district-pr', config, config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(Object.values(zeroResult.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'zero-vote constituencies must award no seats');

// Full 350-seat fixture for every Spanish constituency using the real groups.
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const uniformTallies = config.districts.map(district => ({ districtId: district.id, votes: uniformVotes }));
const uniform = allocateDistrictSeats('district-pr', config, uniformTallies, ids);
assert(uniform.mode === 'district-pr', 'Spain allocation mode mismatch');
assert(uniform.totalSeats === 350, \`expected totalSeats 350, found \${uniform.totalSeats}\`);
assert(uniform.groups.length === 52, \`expected 52 group allocations, found \${uniform.groups.length}\`);
for (const group of uniform.groups) {
  const definition = config.groups.find(entry => entry.id === group.groupId);
  const expected = referenceDHondt(uniformVotes, ids, definition.seats, 3);
  for (const id of ids) {
    assert((group.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.groupId} party \${id}: expected \${expected[String(id)]}, found \${group.seats[String(id)] ?? 0}\`);
  }
  assert(Object.values(group.seats).reduce((sum, count) => sum + count, 0) === definition.seats,
    \`\${group.groupId} seat total mismatch\`);
}
assert(Object.values(uniform.seatsByParty).reduce((sum, count) => sum + count, 0) === 350,
  'Spain seat totals must sum to 350');
assert(uniform.seatsByParty['1'] > uniform.seatsByParty['2']
  && uniform.seatsByParty['2'] > uniform.seatsByParty['3']
  && uniform.seatsByParty['4'] > uniform.seatsByParty['5'], 'D’Hondt fixture ordering looks wrong');
// Party 5 sits exactly on 3% in uniformVotes and should win a few seats.
assert((uniform.seatsByParty['5'] ?? 0) > 0, 'exact-3% party should win seats in the uniform fixture');

// Save round-trip for Spanish district results.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = ids.map(id => ({
  id, party: \`Party \${id}\`, name: \`Leader \${id}\`, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
  ...(id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'SPAIN', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: uniform,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Spain district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Spain district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Spain districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 350, 'Spain totalSeats must survive');
assert(normalized.districtResults?.districts.length === 52, 'Spain 52 districts must survive');
assert(normalized.districtResults?.groups.length === 52, 'Spain 52 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(uniform.seatsByParty),
  'Spain seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...uniform, totalSeats: 349 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'inconsistent Spain totalSeats should be dropped during save normalization');

console.log('Spain district verification');
console.log(\`  \${config.districts.length} constituencies · \${config.groups.length} D’Hondt groups · \${totalSeats} seats · 3% threshold\`);
console.log(\`  Official 2026 apportionment: Madrid 38 · Barcelona 32 · Cádiz 8 · Soria 2 · Ceuta/Melilla 1 each\`);
console.log(\`  Uniform 350-seat fixture: \${ids.map(id => \`party \${id} \${uniform.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log('  Threshold fixture: below-3% party excluded; exact-3% party eligible; no-threshold control awards it seats');
console.log('Assertions passed: 52 constituencies, 350 seats, 2026 apportionment, regional scopes, upright map, threshold D’Hondt, save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spain-districts-'));
try {
  const entry = path.join(tempDir, 'verify-spain-districts.ts');
  const bundle = path.join(tempDir, 'verify-spain-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--define:import.meta.env={"VITE_ANALYTICS_URL":""}',
    `--outfile=${bundle}`,
    `--alias:@=${path.join(root, 'src')}`,
  ], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, [bundle], { cwd: root, stdio: 'inherit' });
} catch (error) {
  if (error?.stderr?.length) console.error(String(error.stderr));
  if (error?.stdout?.length) console.error(String(error.stdout));
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
