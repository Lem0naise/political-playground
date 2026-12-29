#!/usr/bin/env node
// Deterministic verification for the BRAZIL Chamber of Deputies map, 513-seat
// apportionment across 27 federative units, D'Hondt with the 80%-of-quotient
// sobras gate, presidential two-round mode over the 27 states, Atlas
// integration and save round-trips.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Brazil district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
  mandateScores,
  mandateShareForCandidate,
  mandateShareForParties,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
  quotientThresholdLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel, partyHighlightDistricts, displayCountryName, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialDeclaredShares,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { buildPresidentialRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import {
  buildPreviousElection,
  buildSittingParliament,
} from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const root = process.env.BRAZIL_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));

// Official 2026 Chamber apportionment: 513 seats across 26 states + DF,
// maintained for 2026 by the STF (ADO 38); LC 78/1993.
const EXPECTED_SEATS = {
  AC: 8, AL: 9, AP: 8, AM: 8, BA: 39, CE: 22, DF: 8, ES: 10, GO: 17,
  MA: 18, MG: 53, MS: 8, MT: 8, PA: 17, PB: 12, PE: 25, PI: 10, PR: 30,
  RJ: 46, RN: 8, RO: 8, RR: 8, RS: 31, SC: 16, SE: 8, SP: 70, TO: 8,
};
const EXPECTED_REGIONS = {
  AC: 'North', AL: 'Northeast', AP: 'North', AM: 'North', BA: 'Northeast',
  CE: 'Northeast', DF: 'Central-West', ES: 'Southeast', GO: 'Central-West',
  MA: 'Northeast', MG: 'Southeast', MS: 'Central-West', MT: 'Central-West',
  PA: 'North', PB: 'Northeast', PE: 'Northeast', PI: 'Northeast', PR: 'South',
  RJ: 'Southeast', RN: 'Northeast', RO: 'North', RR: 'North', RS: 'South',
  SC: 'South', SE: 'Northeast', SP: 'Southeast', TO: 'North',
};
const STATE_NAMES = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia',
  CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás',
  MA: 'Maranhão', MG: 'Minas Gerais', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso',
  PA: 'Pará', PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí', PR: 'Paraná',
  RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima',
  RS: 'Rio Grande do Sul', SC: 'Santa Catarina', SE: 'Sergipe', SP: 'São Paulo',
  TO: 'Tocantins',
};
const EXPECTED_SEATS_BY_NAME = Object.fromEntries(Object.entries(EXPECTED_SEATS).map(([uf, seats]) => [STATE_NAMES[uf], seats]));
const EXPECTED_REGIONS_BY_NAME = Object.fromEntries(Object.entries(EXPECTED_REGIONS).map(([uf, region]) => [STATE_NAMES[uf], region]));
const EXPECTED_STATE_COUNT = 27;
const EXPECTED_SEAT_TOTAL = 513;
const BLOC_IDS = [
  'lulista_loyalists',
  'bolsonarista_faithful',
  'urban_southeast_moderates',
  'agrobusiness_nationalists',
  'evangelical_moralists',
];

assert(Object.keys(EXPECTED_SEATS).length === EXPECTED_STATE_COUNT, 'reference must cover 27 UFs');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === EXPECTED_SEAT_TOTAL,
  'reference apportionment must sum to 513');
assert(Object.values(EXPECTED_SEATS).filter(seats => seats === 8).length === 11,
  '11 UFs elect the 8-seat constitutional minimum');

// 1. Map, coverage, apportionment and metadata.
const config = getCountryDistricts('BRAZIL');
assert(config, 'BRAZIL is missing from src/data/districts.json');
assert(config.mapKind === 'admin', \`expected admin mapKind for state boundaries, found \${config.mapKind}\`);
assert(config.districts.length === EXPECTED_STATE_COUNT,
  \`expected 27 federative units, found \${config.districts.length}\`);
assert(config.groups.length === EXPECTED_STATE_COUNT,
  \`expected 27 seat groups, found \${config.groups.length}\`);
assert(config.thresholds === undefined,
  'Brazil has no country-wide seat threshold: the 2026 performance clause does not gate seats and must not be modelled as thresholds');
assert(!config.nationalList, 'Brazil must not be a national-list mode');
assert(config.presidentialUnit === 'district',
  'Brazil presidential campaigns should use the 27 district-level states, not the 5 macro-regions');
assert(config.presidentialUnitLabels?.one === 'state' && config.presidentialUnitLabels?.many === 'states',
  'Brazil presidential unit labels should be state/states');
assert(config.source?.source?.includes('geoBoundaries') && /TSE/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and TSE');
assert(/Creative Commons Attribution 2.5/.test(config.source?.license ?? ''),
  'source licence should record CC BY 2.5');
assert(/not modelled/i.test(config.source?.note ?? ''), 'source note should state what is not modelled');

const districtIds = new Set();
const districtById = new Map();
let totalPopulation = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.name in EXPECTED_SEATS_BY_NAME, \`unexpected district name \${district.name}\`);
  assert(district.nation === 'Brazil', \`\${district.id} nation should be Brazil, found \${district.nation}\`);
  assert(district.region === EXPECTED_REGIONS_BY_NAME[district.name],
    \`\${district.name} region expected \${EXPECTED_REGIONS_BY_NAME[district.name]}, found \${district.region}\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 canvas\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, \`\${district.id} has no SVG path\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid population weight\`);
  totalPopulation += district.weight;
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    \`\${district.id} must use all five Brazil blocs with positive shares\`);
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), \`\${district.id} uses an unknown bloc\`);
  const total = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.001, \`\${district.id} bloc shares sum to \${total}\`);
}
assert(totalPopulation > 200000000, 'population weights should use current Brazilian state populations');

const groupByName = new Map();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupByName.has(group.name), \`duplicate group name \${group.name}\`);
  groupByName.set(group.name, group);
  assert(group.districtIds.length === 1, \`group \${group.name} must be one state\`);
  const district = districtById.get(group.districtIds[0]);
  assert(district && district.name === group.name, \`group \${group.id} should match its state district name\`);
  assert(group.seats === EXPECTED_SEATS_BY_NAME[group.name],
    \`\${group.name}: expected \${EXPECTED_SEATS_BY_NAME[group.name]} seats, found \${group.seats}\`);
  assert(group.seats >= 8 && group.seats <= 70, \`\${group.name} seats outside constitutional 8-70 range\`);
  assert(group.allocation === 'd-hondt', \`\${group.name} should use D'Hondt\`);
  assert(group.threshold === undefined,
    \`\${group.name} should use the statutory rounded-quotient gate, not a rounded vote-share threshold\`);
  assert(group.quotientThreshold?.percent === 80 && group.quotientThreshold?.rounding === 'half-down',
    \`\${group.name}: quotientThreshold should be 80% of the half-down rounded electoral quotient, found \${JSON.stringify(group.quotientThreshold)}\`);
  totalSeats += group.seats;
}
assert(totalSeats === EXPECTED_SEAT_TOTAL, \`expected 513 Chamber seats, found \${totalSeats}\`);
assert(groupByName.get('São Paulo').seats === 70 && groupByName.get('Minas Gerais').seats === 53
  && groupByName.get('Rio de Janeiro').seats === 46 && groupByName.get('Bahia').seats === 39
  && groupByName.get('Rondônia').seats === 8 && groupByName.get('Distrito Federal').seats === 8,
  'key 2026 state apportionment values mismatch');
for (const name of Object.keys(EXPECTED_SEATS_BY_NAME)) {
  assert(groupByName.has(name), \`missing seat group for \${name}\`);
}
assert(new Set(config.districts.map(district => district.region)).size === 5,
  'expected five macro-regions for Atlas aggregates');
assert(config.districts.every(district => districtIds.has(district.id)), 'district coverage mismatch');

// Mode copy and labels.
assert(JSON.stringify(availableElectionModes('BRAZIL')) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Brazil modes \${JSON.stringify(availableElectionModes('BRAZIL'))}\`);
assert(!availableElectionModes('BRAZIL').includes('district-fptp'), 'Brazil should not offer FPTP');
assert(!isNationalListMode('BRAZIL', 'district-pr'), 'Brazil is 27 state constituencies, not one national list');
assert(districtSeatCount('BRAZIL', 'district-pr') === 513, 'districtSeatCount for Brazil should be 513');
assert(electionModeLabel('BRAZIL', 'district-pr') === 'Chamber of Deputies', 'Brazil mode label override missing');
const description = electionModeDescription('BRAZIL', 'district-pr');
assert(/D.Hondt/.test(description), 'mode description should mention D’Hondt');
assert(/80%/.test(description), 'mode description should mention the 80% electoral-quotient gate');
assert(/rounded to the nearest integer with \.5 rounded down/.test(description),
  'mode description should explain the half-down rounded electoral quotient');
assert(/257/.test(description), 'mode description should mention the 257-seat majority');
assert(/27/.test(description) && /open-list/.test(description), 'mode description should mention 27 units and open-list PR');
assert(/not simulated|not modelled/i.test(description), 'mode description should state candidate-level rules are not simulated');
const summary = modeSummary('BRAZIL', 'district-pr');
assert(/513 seats/.test(summary) && /27 states/.test(summary) && /80%/.test(summary),
  \`unexpected Brazil summary: \${summary}\`);
assert(quotientThresholdLabel(config.groups.find(group => group.seats === 8).quotientThreshold.percent) === '80% of QE',
  '8-seat state quotient gate should display as 80% of QE');
assert(config.groups.every(group => group.quotientThreshold?.percent === 80
  && group.quotientThreshold?.rounding === 'half-down' && group.threshold === undefined),
  'all 27 state groups should carry the same statutory quotient gate');
assert(displayCountryName('BRAZIL') === 'Brazil', 'display country name should be Brazil');
assert(unitWordsForCountry('BRAZIL').district.one === 'state' && unitWordsForCountry('BRAZIL').district.many === 'states',
  'Brazil district unit word should be state');
assert(unitWordsForCountry('BRAZIL').region.many === 'regions', 'Brazil region unit word should be region');

// North must be up and west left. Labels use SVG coordinates.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['roraima', 'rio-grande-do-sul'],
  ['amapa', 'bahia'],
  ['amazonas', 'sao-paulo'],
  ['para', 'santa-catarina'],
  ['maranhao', 'rio-de-janeiro'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], \`map is upside down: \${north} should be above \${south}\`);
}
for (const [west, east] of [
  ['acre', 'alagoas'],
  ['amazonas', 'paraiba'],
  ['rondonia', 'sergipe'],
  ['mato-grosso', 'bahia'],
  ['sao-paulo', 'rio-de-janeiro'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], \`map is mirrored: \${west} should be left of \${east}\`);
}

// Reference party-level Brazilian allocation: electoral quotient (nearest,
// half down), party quotients, then sobras by highest averages with the 80%
// party gate; if no list qualifies for sobras, all positive lists compete.
// Candidate-level 10%/20% rules are deliberately absent, matching the game.
function referenceBrazil(votes, candidateIds, seats) {
  const result = Object.fromEntries(candidateIds.map(id => [String(id), 0]));
  const total = candidateIds.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = candidateIds.filter(id => (votes[String(id)] ?? 0) > 0);
  if (total <= 0 || seats <= 0) return result;
  const quotient = Math.floor(total / seats + 0.5 - 1e-9);
  let filled = 0;
  for (const id of positive) {
    const partyQuotient = Math.floor((votes[String(id)] ?? 0) / quotient);
    result[String(id)] = partyQuotient;
    filled += partyQuotient;
  }
  let remaining = seats - filled;
  const phaseOne = positive.filter(id => (votes[String(id)] ?? 0) * 100 >= 80 * quotient);
  let eligible = phaseOne.length ? phaseOne : positive;
  while (remaining > 0 && eligible.length) {
    let best;
    let bestAverage = -1;
    for (const id of eligible) {
      const average = (votes[String(id)] ?? 0) / (result[String(id)] + 1);
      if (average > bestAverage + 1e-9
        || (Math.abs(average - bestAverage) <= 1e-9 && best !== undefined
          && ((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0)
            || ((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestAverage = average;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
    remaining -= 1;
  }
  return result;
}

const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
const ids = [1, 2, 3, 4, 5];
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));

// 2. The worked example from official 2026 explanations: 10 seats, 500k valid
// votes, 800k? No: parties A..F = 190/130/90/60/20/10k. QE = 50k; A4 B3 C2 D1,
// E/F excluded by the 80% QE floor (40k).
const exampleConfig = {
  ...config,
  districts: [{ id: 'example', name: 'Example', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] }],
  groups: [{
    id: 'example', name: 'Example', districtIds: ['example'], seats: 10, allocation: 'd-hondt',
    quotientThreshold: { percent: 80, rounding: 'half-down' },
  }],
};
const exampleVotes = { 1: 190000, 2: 130000, 3: 90000, 4: 60000, 5: 20000, 6: 10000 };
const exampleResult = allocateDistrictSeats('district-pr', exampleConfig,
  [{ districtId: 'example', votes: exampleVotes }], [1, 2, 3, 4, 5, 6]);
const exampleSeats = exampleResult.groups[0].seats;
assert(exampleSeats['1'] === 4 && exampleSeats['2'] === 3 && exampleSeats['3'] === 2 && exampleSeats['4'] === 1,
  \`official worked example expected 4-3-2-1, found \${JSON.stringify(exampleSeats)}\`);
assert((exampleSeats['5'] ?? 0) === 0 && (exampleSeats['6'] ?? 0) === 0,
  'parties below 80% of the electoral quotient must win no sobras seats');
const exampleExpected = referenceBrazil(exampleVotes, [1, 2, 3, 4, 5, 6], 10);
for (const id of [1, 2, 3, 4, 5, 6]) {
  assert((exampleSeats[String(id)] ?? 0) === exampleExpected[String(id)],
    \`worked example party \${id}: expected \${exampleExpected[String(id)]}, found \${exampleSeats[String(id)] ?? 0}\`);
}

// Exact 80%-of-quotient boundary qualifies; just below is excluded.
// 10 seats, 1,000,000 valid votes => QE 100,000; 80% QE = 80,000 votes = 8%.
const boundaryBase = { 1: 450000, 2: 250000, 3: 140000, 5: 80000 };
const exactVotes = { ...boundaryBase, 4: 80000 };
const shortVotes = { ...boundaryBase, 4: 79999 };
const boundaryConfig = {
  ...exampleConfig,
};
const exactResult = allocateDistrictSeats('district-pr', boundaryConfig,
  [{ districtId: 'example', votes: exactVotes }], [1, 2, 3, 4, 5]);
const shortResult = allocateDistrictSeats('district-pr', boundaryConfig,
  [{ districtId: 'example', votes: shortVotes }], [1, 2, 3, 4, 5]);
assert((exactResult.groups[0].seats['4'] ?? 0) > 0, 'list on exactly 80% of the quotient must qualify for sobras');
assert((shortResult.groups[0].seats['4'] ?? 0) === 0, 'list just below 80% of the quotient must be excluded');
assert((shortResult.groups[0].seats['5'] ?? 0) > 0,
  'the remaining list on exactly 80% of the quotient must take the last sobra when the other falls below the gate');
for (const [name, votes, actual] of [
  ['exact', exactVotes, exactResult.groups[0].seats],
  ['short', shortVotes, shortResult.groups[0].seats],
]) {
  const expected = referenceBrazil(votes, [1, 2, 3, 4, 5], 10);
  for (const id of [1, 2, 3, 4, 5]) {
    assert((actual[String(id)] ?? 0) === expected[String(id)],
      \`\${name} boundary party \${id}: expected \${expected[String(id)]}, found \${actual[String(id)] ?? 0}\`);
  }
}

// If no list reaches 80% of the rounded quotient, all positive lists compete
// (the "sobra das sobras" fallback after the 2024 STF ruling). With 10 seats
// the gate is 80% of 1/10 of valid votes = 8%, so 16 lists all below 8% test
// the actual fallback (a handful of large lists would not).
const fallbackIds = Array.from({ length: 16 }, (_, index) => index + 1);
const fallbackVotes = Object.fromEntries(fallbackIds.map(id => [String(id), 1000 + id]));
const fallbackTotal = Object.values(fallbackVotes).reduce((sum, votes) => sum + votes, 0);
const fallbackQuotient = Math.floor(fallbackTotal / 10 + 0.5 - 1e-9);
assert(Math.max(...Object.values(fallbackVotes)) < 0.8 * fallbackQuotient,
  'fallback fixture must place every list below 80% of the rounded quotient');
const fallbackResult = allocateDistrictSeats('district-pr', boundaryConfig,
  [{ districtId: 'example', votes: fallbackVotes }], fallbackIds);
assert(sumSeats(fallbackResult.groups[0].seats) === 10, 'sobra-das-sobras fallback must fill all 10 seats');
assert(Object.keys(fallbackResult.groups[0].seats).length >= 5, 'fallback should seat multiple small lists');
const fallbackExpected = referenceBrazil(fallbackVotes, fallbackIds, 10);
for (const id of fallbackIds) {
  assert((fallbackResult.groups[0].seats[String(id)] ?? 0) === fallbackExpected[String(id)],
    \`fallback party \${id} mismatch\`);
}

// Statutory boundary regressions:
// Alagoas: 9 seats, 900 valid votes => QE 100, 80% QE = 80. A list on exactly
// 80 votes qualifies and wins the ninth sobra; rounding the percentage to
// 8.8889% would wrongly exclude it (producing 3-3-3 instead of 3-3-2-1).
const alagoasGroup = config.groups.find(group => group.name === 'Alagoas');
const alagoasConfig = {
  ...config,
  districts: config.districts.filter(district => alagoasGroup.districtIds.includes(district.id)),
  groups: [alagoasGroup],
};
const alagoasIds = [1, 2, 3, 4];
const alagoasVotes = { 1: 300, 2: 300, 3: 220, 4: 80 };
const alagoasResult = allocateDistrictSeats('district-pr', alagoasConfig,
  [{ districtId: alagoasGroup.districtIds[0], votes: alagoasVotes }], alagoasIds);
const alagoasSeats = alagoasResult.groups[0].seats;
assert((alagoasSeats['4'] ?? 0) === 1,
  'Alagoas list on exactly 80% of QE (80/900 = 8.888888...%) must qualify and win a sobra');
const alagoasExpected = referenceBrazil(alagoasVotes, alagoasIds, 9);
for (const id of alagoasIds) {
  assert((alagoasSeats[String(id)] ?? 0) === alagoasExpected[String(id)],
    \`Alagoas regression party \${id}: expected \${alagoasExpected[String(id)]}, found \${alagoasSeats[String(id)] ?? 0}\`);
}
// Acre: 8 seats, 84 valid votes => exact 10.5, statutory QE 10 (half down),
// 80% QE = 8 votes. A list with 8 votes qualifies; the old continuous 10% gate
// (8.4 votes) wrongly excluded it. At 7 votes it is excluded.
const acreGroup = config.groups.find(group => group.name === 'Acre');
const acreConfig = {
  ...config,
  districts: config.districts.filter(district => acreGroup.districtIds.includes(district.id)),
  groups: [acreGroup],
};
const acreIds = [1, 2, 3, 4];
for (const [partyOneVotes, expectedPartyOne] of [[8, 1], [7, 0]]) {
  const acreVotes = { 1: partyOneVotes, 2: 23, 3: 23, 4: 84 - partyOneVotes - 46 };
  const acreResult = allocateDistrictSeats('district-pr', acreConfig,
    [{ districtId: acreGroup.districtIds[0], votes: acreVotes }], acreIds);
  const acreSeats = acreResult.groups[0].seats;
  assert((acreSeats['1'] ?? 0) === expectedPartyOne,
    \`Acre QE half-down regression with \${partyOneVotes} votes: expected party 1 to win \${expectedPartyOne}, found \${acreSeats['1'] ?? 0}\`);
  const acreExpected = referenceBrazil(acreVotes, acreIds, 8);
  for (const id of acreIds) {
    assert((acreSeats[String(id)] ?? 0) === acreExpected[String(id)],
      \`Acre QE regression (\${partyOneVotes}) party \${id}: expected \${acreExpected[String(id)]}, found \${acreSeats[String(id)] ?? 0}\`);
  }
}

// 3. Full 513-seat fixture across the real 27 state groups.
const fullVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr' && fullResult.totalSeats === 513, 'full fixture must total 513 seats');
assert(fullResult.groups.length === 27, \`expected 27 group results, found \${fullResult.groups.length}\`);
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const actual = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actual, \`missing group result \${group.id}\`);
  assert(sumSeats(actual.seats) === group.seats, \`\${group.id} seat total mismatch\`);
  const expected = referenceBrazil(fullVotes, ids, group.seats);
  for (const id of ids) {
    assert((actual.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.id} party \${id}: expected \${expected[String(id)]}, found \${actual.seats[String(id)] ?? 0}\`);
    fullExpected[String(id)] += expected[String(id)];
  }
  assert((actual.seats['1'] ?? 0) > 0 && (actual.seats['2'] ?? 0) > 0 && (actual.seats['3'] ?? 0) > 0,
    'top three lists should win seats in every state');
  // A 7% list clears the 80/QE gate when seats >= 12 (80/7 = 11.43); a 3%
  // list clears it when seats >= 27 (80/3 = 26.67). Lists below the gate
  // must win zero seats; clearing the gate does not guarantee a seat.
  if (group.seats < 12) {
    assert((actual.seats['4'] ?? 0) === 0, \`party 4 at 7% should be below the \${group.id} gate\`);
  }
  if (group.seats < 27) {
    assert((actual.seats['5'] ?? 0) === 0, \`party 5 at 3% should be below the \${group.id} gate\`);
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    \`party \${id}: expected \${fullExpected[String(id)]} seats, found \${fullResult.seatsByParty[String(id)] ?? 0}\`);
}
assert(sumSeats(fullResult.seatsByParty) === 513, 'full fixture seat totals must sum to 513');
assert((fullResult.seatsByParty['4'] ?? 0) > 0 && (fullResult.seatsByParty['5'] ?? 0) > 0,
  'largest states should seat the smaller lists that clear their 80% QE gate');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// Removing the 80% QE gate changes the outcome in an 8-seat state: 9% lists
// are excluded with the gate (10% of valid votes) but can win seats without it.
const gateVotes = { 1: 30000, 2: 20000, 3: 10000, 4: 9000, 5: 9000, 6: 9000, 7: 8000, 8: 5000 };
const gateIds = [1, 2, 3, 4, 5, 6, 7, 8];
const gateConfig = {
  ...exampleConfig,
  groups: [{
    id: 'example', name: 'Example', districtIds: ['example'], seats: 8, allocation: 'd-hondt',
    quotientThreshold: { percent: 80, rounding: 'half-down' },
  }],
};
const gated = allocateDistrictSeats('district-pr', gateConfig,
  [{ districtId: 'example', votes: gateVotes }], gateIds);
const ungated = allocateDistrictSeats('district-pr',
  { ...gateConfig, groups: [{ ...gateConfig.groups[0], quotientThreshold: undefined }] },
  [{ districtId: 'example', votes: gateVotes }], gateIds);
assert((gated.seatsByParty['4'] ?? 0) === 0 && (gated.seatsByParty['5'] ?? 0) === 0,
  '9% lists must be excluded by the 80%-of-quotient gate in an 8-seat state');
assert((ungated.seatsByParty['4'] ?? 0) + (ungated.seatsByParty['5'] ?? 0) > 0,
  'without the gate a 9% list wins a seat in the 8-seat fixture');
const gatedExpected = referenceBrazil(gateVotes, gateIds, 8);
for (const id of gateIds) {
  assert((gated.seatsByParty[String(id)] ?? 0) === gatedExpected[String(id)],
    \`gated 8-seat fixture party \${id} mismatch\`);
}

// D'Hondt must differ from Sainte-Laguë on the same tallies.
const methodVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 };
const methodConfig = {
  ...exampleConfig,
  groups: [{ id: 'example', name: 'Example', districtIds: ['example'], seats: 5, allocation: 'd-hondt' }],
};
const dHondtResult = allocateDistrictSeats('district-pr', methodConfig,
  [{ districtId: 'example', votes: methodVotes }], ids);
const sainteResult = allocateDistrictSeats('district-pr',
  { ...methodConfig, groups: [{ ...methodConfig.groups[0], allocation: 'sainte-lague' }] },
  [{ districtId: 'example', votes: methodVotes }], ids);
assert(JSON.stringify(dHondtResult.groups[0].seats) !== JSON.stringify(sainteResult.groups[0].seats),
  'fixture should distinguish D’Hondt from Sainte-Laguë');

// Zero-vote states award no seats, keeping the configured chamber size.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote states must award no seats');
assert(zeroResult.totalSeats === 513, 'configured chamber size should remain 513');

// 4. Mandate helpers use seat shares, including the 257-seat majority.
const partyName = id => \`Party \${id}\`;
const fixturePolls = ids.map(id => ({
  candidate: {
    id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 2,
  },
  votes: fullVotes[id],
  percentage: fullVotes[id] / 1000,
  seats: fullResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 513 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)]) - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by seat totals');

// 5. Atlas aggregates 27 states into 5 macro-regions totalling 513 seats.
const atlasCandidates = ids.map(id => ({
  id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false,
}));
const atlasPolls = ids.map(id => ({
  candidate: atlasCandidates.find(candidate => candidate.id === id),
  votes: fullVotes[id] * 1000,
  percentage: fullVotes[id] / 1000,
  seats: fullResult.seatsByParty[String(id)] ?? 0,
}));
const atlasState = {
  country: 'BRAZIL',
  countryData: { pop: 1000000, scale: 1, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: atlasPolls,
  districtResults: fullResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Brazil district results');
assert(atlas.totalSeats === 513 && atlas.majoritySeats === 257, 'Atlas majority should be 257 of 513');
assert(atlas.districts.length === 27 && atlas.districts.every(district => district.hasResult),
  'Atlas should show all 27 states');
assert(atlas.regions.length === 5, \`Atlas should group states into 5 macro-regions, found \${atlas.regions.length}\`);
assert(atlas.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 513,
  'Atlas macro-region seat totals should sum to 513');
assert(atlas.levels.includes('district') && atlas.levels.includes('region') && !atlas.levels.includes('nation'),
  \`unexpected Atlas levels \${JSON.stringify(atlas.levels)}\`);
assert(atlas.seatAllocationLevel === 'district', 'Brazil seat allocation table should be labelled by state');
assert(atlas.unitWords.district.one === 'state' && atlas.regionAnchors.length === 5,
  'Atlas should expose state units and five region anchors');
const highlighted = atlas.seatParties.flatMap(party => {
  const states = partyHighlightDistricts(atlas, party.key);
  assert(states.every(state => state.winnerId === party.key), 'Legend should match each state’s mapped leader');
  return states.map(state => state.id);
});
assert(highlighted.length === 27 && new Set(highlighted).size === 27, 'Legend should highlight all 27 states exactly once');
const saoPaulo = atlas.districtMap.get('sao-paulo');
assert(saoPaulo && saoPaulo.groupName === 'São Paulo'
  && saoPaulo.groupQuotientThreshold?.percent === 80 && saoPaulo.groupQuotientThreshold?.rounding === 'half-down'
  && saoPaulo.groupThreshold === undefined,
  'Atlas state detail should carry its 80%-of-rounded-QE gate, not a rounded vote-share threshold');
assert(sumSeats(saoPaulo.groupSeats) === 70, 'São Paulo groupSeats should sum to 70');
assert(atlas.thresholdSummary === null, 'Brazil has no national seat threshold summary');
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// Declaration Night declares 27 state waves summing to 513 seats.
const plan = buildAtlasRevealPlan(atlas);
assert(plan, 'Brazil should build a reveal plan');
assert(plan.steps.length === 27, \`expected 27 state reveal steps, found \${plan.steps.length}\`);
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 513, 'reveal steps must declare 513 seats');
assert(plan.districtOrder.length === 27 && plan.totalSeats === 513, 'reveal must cover all 27 states');

// Multi-member PR states have no single district-level seat holder: local vote
// leaders must not leak into previousElection.districtHolders metadata.
const previousFromPr = buildPreviousElection({
  ...atlasState,
  electoralSystem: { mode: 'district-pr' },
  candidates: atlasCandidates,
  pollResults: atlasPolls,
  campaignTerm: 1,
});
assert(previousFromPr && previousFromPr.mode === 'district-pr', 'Brazil PR previous election should be captured');
assert(previousFromPr.districtHolders === undefined,
  'Brazil state-wide PR vote leaders must not be stored as single district holders');
const sittingFromPr = buildSittingParliament('district-pr', atlasPolls, fullResult, { term: 1 });
assert(sittingFromPr && sittingFromPr.districtHolders === undefined,
  'Brazil sitting parliament must not invent single district holders for multi-member states');

// 6. Save round-trip and malformed save rejection.
const rawSave = {
  country: 'BRAZIL', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: { vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 }, pop: 1000000, scale: 1, headOfGovernmentTitle: 'President' },
  candidates: atlasCandidates.map((candidate, index) => ({ ...candidate, is_player: index === 0 })),
  playerCandidate: atlasCandidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Brazil district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Brazil district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Brazil districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 513, 'Brazil totalSeats must survive');
assert(normalized.districtResults?.districts.length === 27, 'Brazil 27 districts must survive');
assert(normalized.districtResults?.groups.length === 27, 'Brazil 27 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(fullResult.seatsByParty),
  'Brazil seatsByParty must survive save round-trip');
const badTotal = structuredClone(rawSave);
badTotal.districtResults = { ...fullResult, totalSeats: 512 };
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'inconsistent Brazil totalSeats should be dropped during save normalization');
const badGroupSeats = structuredClone(rawSave);
badGroupSeats.districtResults.groups[0].seats = { 1: 7 };
assert(normalizeGameState(badGroupSeats)?.districtResults === undefined,
  'a Brazil state group with the wrong seat total should be rejected');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = missingGroup.districtResults.groups.slice(1);
assert(normalizeGameState(missingGroup)?.districtResults === undefined,
  'a Brazil save missing a state group should be rejected');

// Legacy/national-pr save still loads.
const nationalSave = structuredClone(rawSave);
nationalSave.electoralSystem = { mode: 'national-pr' };
delete nationalSave.districtResults;
assert(normalizeGameState(nationalSave)?.electoralSystem?.mode === 'national-pr',
  'Brazil national-pr saves must keep working');

// 7. Presidential mode: two-round national vote with a 27-state map layer.
assert(supportsPresidentialCampaign('BRAZIL'), 'Brazil should offer the presidential campaign type');
assert(presidentialSystemForCountry('BRAZIL') === 'two-round', 'Brazil presidential system should be two-round');
assert(presidentialSystemLabel('BRAZIL') === 'Two-round national vote', 'Brazil presidential system label mismatch');
assert(presidentialCampaignSummary('BRAZIL') === 'Two-round national vote', 'Brazil presidential summary mismatch');
assert(/two-round national vote/i.test(presidentialCampaignCardDescription('BRAZIL')),
  'Brazil presidential card description should mention the two-round national vote');
assert(/more than 50%/.test(presidentialCampaignExplainer('BRAZIL'))
  && /second round/.test(presidentialCampaignExplainer('BRAZIL')),
  'Brazil presidential explainer should describe the 50% threshold and runoff');
assert(presidentialCampaignExplainer('BRAZIL').includes('Brazil'),
  'Brazil presidential explainer should use the display country name');

const brazilCountry = countries.BRAZIL;
const brazilPresets = partyCatalog.BRAZIL;
assert(brazilCountry && Array.isArray(brazilPresets) && brazilPresets.length === 4,
  'BRAZIL country definition and four-party roster are required for the presidential fixture');

seedRandom(20261004);
resetEngineState();
const brazilCandidates = brazilPresets.map((party, index) => createCandidate(
  index + 1,
  party.name,
  party.party,
  party.prog_cons,
  party.nat_glob,
  party.env_eco,
  party.soc_cap,
  party.pac_mil,
  party.auth_ana,
  party.rel_sec,
  party.colour,
  party.swing,
  party.nascent_penalty,
  party.scope,
));
const brazilVotingData = generateVotingData(brazilCountry);
assignVoterDistricts('BRAZIL', brazilCountry);
const brazilPoll = conductPoll(brazilVotingData, brazilCandidates, 1, brazilCountry, false);
assert(brazilPoll.blocStats?.length, 'Brazil presidential fixture poll should include bloc statistics');
const brazilFinalized = finalizePresidentialElection({
  country: 'BRAZIL',
  results: brazilPoll.results,
  blocStats: brazilPoll.blocStats,
  votingData: brazilVotingData,
  countryData: brazilCountry,
  candidates: brazilCandidates,
  pollNumber: 1,
});
assert(brazilFinalized, 'Brazil presidential finalize should return a result');
assert(brazilFinalized.system === 'two-round', 'Brazil presidential result should record the two-round system');
assert(brazilFinalized.runoff === true && !!brazilFinalized.secondRound,
  'Brazil two-round fixture should advance to a runoff');
assert(brazilFinalized.finalistIds?.length === 2, 'Brazil runoff should record two finalists');
assert(brazilFinalized.secondRound.results.length === 2, 'Brazil runoff should contain two finalist rows');
assert(brazilFinalized.firstRound.results.every(row => typeof row.leader === 'string' && row.leader.length > 0),
  'Brazil presidential rows should be person-first with candidate names');

const brazilWeights = presidentialRegionWeights('BRAZIL');
assert(brazilWeights, 'Brazil presidential state weights should be defined');
const weightKeys = Object.keys(brazilWeights);
assert(weightKeys.length === 27, 'Brazil presidential weights should cover 27 states, found ' + weightKeys.length);
assert(weightKeys.every(key => districtIds.has(key)), 'Brazil presidential weights should use state district ids');
const weightSum = weightKeys.reduce((sum, key) => sum + brazilWeights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'Brazil presidential state weights should sum to 1, got ' + weightSum);

function checkBrazilPresidentialBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': state breakdown is missing');
  const states = Object.keys(breakdown.leaders);
  assert(states.length === 27, label + ': expected 27 state units, found ' + states.length);
  assert(new Set(states).size === 27, label + ': state keys must be unique');
  assert(states.every(state => districtIds.has(state)),
    label + ': every presidential state key should match a district id');
  assert(states.every(state => breakdown.shares[state]),
    label + ': every declared state needs share values');
  for (const state of states) {
    const shares = breakdown.shares[state];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + state + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + state + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[state] === bestId,
      label + ': ' + state + ' leader ' + breakdown.leaders[state] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let weighted = 0;
    for (const state of states) {
      weighted += (brazilWeights[state] ?? 0) * (breakdown.shares[state]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(weighted - row.percentage) < 0.05,
      label + ': ' + row.party + ' weighted state average ' + weighted.toFixed(3) + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 27, label + ': map units should yield 27 states, found ' + units.length);
  assert(units.every(unit => districtIds.has(unit.key)), label + ': map unit keys should be district ids');
  const expectedNames = new Set(Object.values(STATE_NAMES));
  assert(units.every(unit => expectedNames.has(unit.name)), label + ': map unit names should be state names');
  assert(new Set(units.map(unit => unit.name)).size === 27, label + ': map unit names should be unique');
}

checkBrazilPresidentialBreakdown('round 1', brazilFinalized.firstRound.regions, brazilFinalized.firstRound.results);
checkBrazilPresidentialBreakdown('round 2', brazilFinalized.secondRound.regions, brazilFinalized.secondRound.results);
const brazilCampaignProjection = projectPresidentialRegions(
  'BRAZIL',
  brazilPoll.blocStats,
  toPresidentialResultRows(brazilPoll.results),
);
assert(JSON.stringify(brazilCampaignProjection) === JSON.stringify(brazilFinalized.firstRound.regions),
  'Brazil campaign state projection should match the finalized first-round breakdown');

// Live runoff race bars: all 27 states declared converge on the national runoff shares.
const runoffStateKeys = Object.keys(brazilFinalized.secondRound.regions.leaders);
const runoffRace = presidentialDeclaredShares(
  brazilFinalized.secondRound.regions,
  runoffStateKeys,
  brazilWeights,
);
for (const row of brazilFinalized.secondRound.results) {
  assert(Math.abs(runoffRace[row.candidateId] - row.percentage) < 0.05,
    'Brazil runoff race share for ' + row.party + ' should converge to ' + row.percentage + '%, got ' + runoffRace[row.candidateId]);
}

const presidentialPlan = buildPresidentialRevealPlan(config, brazilFinalized.firstRound.regions);
assert(presidentialPlan, 'Brazil presidential result should build a reveal plan');
assert(presidentialPlan.steps.length === 27, 'Brazil presidential reveal should have 27 steps, found ' + presidentialPlan.steps.length);
assert(new Set(presidentialPlan.steps.map(step => step.region)).size === 27,
  'Brazil presidential reveal should declare 27 distinct states');
assert(presidentialPlan.steps.every(step => districtIds.has(step.region)),
  'Brazil presidential reveal steps should map onto the 27 state paths');
assert(presidentialPlan.regionOrder.length === 27, 'Brazil presidential reveal order should include all states');
const runoffPlan = buildPresidentialRevealPlan(config, brazilFinalized.secondRound.regions);
assert(runoffPlan && runoffPlan.steps.length === 27,
  'Brazil runoff reveal should also have 27 state steps');

// Save round-trip for a Brazil presidential snapshot.
const presidentialSave = {
  country: 'BRAZIL',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: {
    ...brazilCountry,
    headOfGovernmentTitle: 'President',
  },
  candidates: brazilCandidates.map((candidate, index) => ({ ...candidate, is_player: index === 0 })),
  playerCandidate: { ...brazilCandidates[0], is_player: true },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
  presidential: brazilFinalized,
};
const normalizedPresidential = normalizeGameState(JSON.parse(JSON.stringify(presidentialSave)));
assert(normalizedPresidential, 'Brazil presidential save should normalize');
assert(normalizedPresidential.campaignType === 'presidential', 'Brazil presidential campaign type must survive');
assert(normalizedPresidential.electoralSystem?.mode === 'national-pr',
  'Brazil presidential saves should use the national ballot');
assert(normalizedPresidential.districtResults === undefined,
  'Brazil presidential saves should drop parliamentary district residue');
assert(normalizedPresidential.presidential?.system === 'two-round',
  'Brazil presidential system should survive save normalization');
assert(normalizedPresidential.presidential?.winnerId === brazilFinalized.winnerId,
  'Brazil presidential winner should survive save normalization');
assert(normalizedPresidential.presidential?.runoff === true
  && !!normalizedPresidential.presidential?.secondRound,
  'Brazil presidential runoff should survive save normalization');
assert(normalizedPresidential.presidential?.finalistIds?.length === 2,
  'Brazil presidential finalist ids should survive save normalization');
assert(Object.keys(normalizedPresidential.presidential?.firstRound.regions?.leaders ?? {}).length === 27,
  'Brazil presidential first-round 27-state breakdown should survive');
assert(Object.keys(normalizedPresidential.presidential?.secondRound?.regions?.leaders ?? {}).length === 27,
  'Brazil presidential runoff 27-state breakdown should survive');
assert(JSON.stringify(normalizedPresidential.presidential?.firstRound.regions) === JSON.stringify(brazilFinalized.firstRound.regions),
  'Brazil presidential first-round state shares should survive unchanged');
assert(JSON.stringify(normalizedPresidential.presidential?.secondRound?.regions) === JSON.stringify(brazilFinalized.secondRound.regions),
  'Brazil presidential runoff state shares should survive unchanged');

console.log('Brazil district verification');
console.log(\`  \${config.districts.length} federative units · \${config.groups.length} D’Hondt groups · \${totalSeats} seats · 80%-of-quotient sobras gate\`);
console.log('  Apportionment: SP 70 · MG 53 · RJ 46 · BA 39 · RS 31 · PR 30 · PE 25 · CE 22 · MA 18 · GO/PA 17 · SC 16 · PB 12 · ES/PI 10 · AL 9 · 11 units × 8');
console.log(\`  Official 10-seat example: A \${exampleSeats['1']} · B \${exampleSeats['2']} · C \${exampleSeats['3']} · D \${exampleSeats['4']} · E/F 0\`);
console.log(\`  Full 513-seat fixture: \${ids.map(id => \`party \${id} \${fullResult.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log('  Atlas: 27 states → 5 macro-regions summing to 513; 27 reveal steps; save round-trip and rejection cases pass.');
console.log('  Presidential: two-round runoff over 27 local state units; shares sum to 100, weighted average matches national,');
console.log('    27-step Declaration Night reveal, runoff race convergence, and presidential save round-trip pass.');
`;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brazil-districts-'));
try {
  const entry = path.join(tempDir, 'verify-brazil-districts.ts');
  const bundle = path.join(tempDir, 'verify-brazil-districts.mjs');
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
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, BRAZIL_VERIFY_ROOT: root },
  });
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
