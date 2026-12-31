#!/usr/bin/env node
// Deterministic verification for Kenya's 47-county presidential campaign:
// Constitution art. 138 (strict >50% national and >=25% in at least 24 of 47
// counties, else top-two fresh election within 30 days), IEBC 2022 county data,
// geoBoundaries KEN ADM1 map, curated five-bloc heuristic, projection/reveal
// mechanics and presidential save/continuation round-trips.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const referenceFile = path.join(root, 'scripts/data/kenya-counties-2022.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Kenya presidential verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, partiesFile, countriesFile, referenceFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfoForCountry,
  presidentialSpreadStatus,
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  projectPresidentialRegions,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import {
  availableElectionModes,
  getCountryDistricts,
  getCountryDistrictsForMode,
  isNationalListMode,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.PRESIDENTIAL_VERIFY_ROOT;
const snapshot = JSON.parse(readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));
const countries = JSON.parse(readFileSync(${JSON.stringify(countriesFile)}, 'utf8'));
const partyCatalog = JSON.parse(readFileSync(${JSON.stringify(partiesFile)}, 'utf8'));
const country = countries.KENYA;
const allPresets = partyCatalog.KENYA ?? [];
assert(allPresets.length === 5, 'KENYA expanded roster should have five parties');
const presets = allPresets.slice(0, 4);
const BLOC_IDS = ['hustler_nation_loyalists', 'gen_z_tribeless_activists', 'mount_kenya_pragmatists', 'broad_based_coalitionists', 'marginalized_pastoralists'];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. Framework registration, law copy and spread configuration.
assert(country, 'KENYA country definition is missing');
assert(presets.length === 4, 'KENYA fixture roster should have four parties');
assert(supportsPresidentialCampaign('KENYA'), 'KENYA should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('KENYA'), 'PRESIDENTIAL_COUNTRIES should include KENYA');
assert(presidentialSystemForCountry('KENYA') === 'two-round', 'KENYA should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'KENYA') === 'two-round',
  'legacy KENYA presidential results should default to two-round');
assert(presidentialSystemLabel('KENYA') === 'Two-round national vote', 'KENYA system label should be two-round');
assert(displayCountryName('KENYA') === 'Kenya', 'displayCountryName should title-case KENYA');

const config = getCountryDistricts('KENYA');
assert(config, 'KENYA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'KENYA mapKind should be admin');
assert(JSON.stringify(config.modes) === JSON.stringify(['parallel-mixed', 'national-pr']),
  'KENYA modes should offer the National Assembly parallel-mixed mode and national-pr');
assert(JSON.stringify(availableElectionModes('KENYA')) === JSON.stringify(['parallel-mixed', 'national-pr']),
  'availableElectionModes(KENYA) should return parallel-mixed and national-pr');
assert(JSON.stringify(getCountryDistrictsForMode('KENYA', 'national-pr').districts.map(d => d.id))
  === JSON.stringify(config.districts.map(d => d.id)),
  'KENYA national-pr must preserve the 47-county base layer');
assert(!isNationalListMode('KENYA', 'national-pr'), 'KENYA national-pr is not a district-PR national list');
assert(config.presidentialUnit === 'region', 'KENYA presidential unit should be region');
assert(config.presidentialUnitLabels?.one === 'county' && config.presidentialUnitLabels?.many === 'counties',
  'KENYA presidential unit labels should be county/counties');
assert(JSON.stringify(config.presidentialSpread) === JSON.stringify({ thresholdPercent: 25, minRegions: 24 }),
  'KENYA presidentialSpread should be { thresholdPercent: 25, minRegions: 24 }');

const spreadInfo = presidentialSpreadInfoForCountry('KENYA');
assert(spreadInfo, 'KENYA spread info should be defined');
assert(spreadInfo.thresholdPercent === 25 && spreadInfo.minRegions === 24 && spreadInfo.totalRegions === 47,
  'KENYA spread info should expose 25% in 24 of 47 counties');
assert(spreadInfo.unitOne === 'county' && spreadInfo.unitMany === 'counties',
  'KENYA spread info should use county/counties words');
assert(/more than 50%/.test(spreadInfo.conditionText) && /at least 25%/.test(spreadInfo.conditionText)
  && /24 of 47 counties/.test(spreadInfo.conditionText),
  'KENYA spread condition copy mismatch: ' + spreadInfo.conditionText);
assert(/>50%/.test(spreadInfo.shortText) && /≥25%/.test(spreadInfo.shortText) && /counties/.test(spreadInfo.shortText),
  'KENYA spread short copy mismatch: ' + spreadInfo.shortText);

const summary = presidentialCampaignSummary('KENYA');
assert(/Two-round national vote/.test(summary) && />50%/.test(summary) && /24 of 47 counties/.test(summary),
  'KENYA campaign summary should mention >50% and 24 of 47 counties, got ' + summary);
const card = presidentialCampaignCardDescription('KENYA');
assert(/more than 50%/.test(card) && /at least 25%/.test(card) && /24 of the 47 counties/.test(card)
  && /30 days/.test(card) && /top two/.test(card) && /party’s leader/.test(card),
  'KENYA campaign card should explain the 50% + 25% in 24 of 47 counties rule, 30-day runoff and leader abstraction');
const explainer = presidentialCampaignExplainer('KENYA');
assert(/Kenya/.test(explainer) && /Article 138/.test(explainer) && /more than half/.test(explainer)
  && /25%/.test(explainer) && /at least 24 counties/.test(explainer) && /47 counties/.test(explainer)
  && /fresh election/.test(explainer) && /30 days/.test(explainer) && /electoral college/.test(explainer)
  && /party’s leader/.test(explainer) && /running mate|deputy-president/.test(explainer)
  && /not modelled/.test(explainer) && /Parliamentary seats/.test(explainer)
  && /Blank and rejected ballots/.test(explainer),
  'KENYA campaign explainer should describe art. 138, county spread, runoff, map role and leader abstraction');
const candidateExplainer = presidentialCandidateExplainer('KENYA');
assert(/party’s leader/.test(candidateExplainer) && /more than 50%/.test(candidateExplainer)
  && /at least 25%/.test(candidateExplainer) && /at least 24 of the 47 counties/.test(candidateExplainer)
  && /within 30 days/.test(candidateExplainer) && /running mate/.test(candidateExplainer),
  'KENYA candidate explainer should describe the county-spread rule, runoff and candidate abstraction');
assert(!/provinces/.test(explainer) && !/provinces/.test(card),
  'KENYA copy should use counties, not provinces');

// 2. Official 2022 snapshot integrity (checked against the IEBC PDF).
assert(snapshot.counties.length === 47, 'KENYA reference snapshot must contain 47 counties');
assert(snapshot.blocs.join(',') === BLOC_IDS.join(','), 'KENYA snapshot bloc order mismatch');
const knownBlocIds = (country.blocs ?? []).map(bloc => bloc.id);
assert(knownBlocIds.join(',') === BLOC_IDS.join(','), 'countries.json KENYA blocs mismatch');
assert(snapshot.national.registeredVoters === 22120458, 'national registered voters should be 22,120,458');
assert(snapshot.national.countyRegisteredVoters === 22110015, 'county registered voters should be 22,110,015');
assert(snapshot.national.diasporaRegisteredVoters === 10443, 'Diaspora registered voters should be 10,443');
assert(snapshot.counties.reduce((sum, entry) => sum + entry.registeredVoters, 0) === 22110015,
  '47-county registered voters must sum to 22,110,015');
assert(snapshot.national.diasporaValidVotes === 5988, 'Diaspora valid votes should be 5,988');
assert(snapshot.national.rejectedBallots === 113614, 'national rejected ballots should be 113,614');
for (const key of ['ruto', 'odinga', 'wajackoyah', 'waihiga']) {
  const countySum = snapshot.counties.reduce((sum, entry) => sum + entry.votes[key], 0);
  assert(countySum + snapshot.diaspora.votes[key] === snapshot.national.candidateVotes[key],
    '2022 candidate total mismatch for ' + key);
}
assert(snapshot.national.candidateVotes.ruto === 7176141
  && snapshot.national.candidateVotes.odinga === 6942930
  && snapshot.national.candidateVotes.wajackoyah === 61969
  && snapshot.national.candidateVotes.waihiga === 31987,
  'official 2022 national candidate totals mismatch');
for (const [candidate, expected] of [['ruto', 39], ['odinga', 34]]) {
  const count = snapshot.counties.filter(entry => {
    const total = Object.values(entry.votes).reduce((sum, value) => sum + value, 0);
    return entry.votes[candidate] / total * 100 >= 25 - 1e-9;
  }).length;
  assert(count === expected, candidate + ' should have ' + expected + ' counties at >=25%, got ' + count);
  assert(snapshot.national.countiesAtLeast25Percent[candidate] === expected,
    'snapshot count mismatch for ' + candidate);
}

// 3. Curated five-bloc heuristic matches the documented formula and geography.
const MT_CORE = new Set(['Kiambu', "Murang'a", 'Kirinyaga', 'Nyeri', 'Nyandarua', 'Embu', 'Tharaka-Nithi', 'Meru']);
const MT_FRINGE = new Set(['Nakuru', 'Laikipia']);
const ASAL = new Set(['Turkana', 'Marsabit', 'Mandera', 'Wajir', 'Garissa', 'Isiolo', 'Samburu',
  'West Pokot', 'Baringo', 'Laikipia', 'Narok', 'Kajiado', 'Tana River']);
const URBAN = {
  Nairobi: 1.0, Mombasa: 0.9, Kisumu: 0.65, Nakuru: 0.55, 'Uasin Gishu': 0.5, Kiambu: 0.5,
  Machakos: 0.4, Kajiado: 0.35, Kilifi: 0.35, Kakamega: 0.25, Meru: 0.2, Bungoma: 0.2,
  Kisii: 0.2, Laikipia: 0.2, Nyeri: 0.2, 'Trans Nzoia': 0.2, Busia: 0.15, 'Homa Bay': 0.15,
  Migori: 0.15, Kwale: 0.15, 'Taita Taveta': 0.15, Siaya: 0.1, Lamu: 0.1, Marsabit: 0.1,
  Isiolo: 0.1, Garissa: 0.15, Wajir: 0.1, Mandera: 0.1, Turkana: 0.1,
};
function deriveBlocs(entry) {
  const total = Object.values(entry.votes).reduce((sum, value) => sum + value, 0);
  const ruto = entry.votes.ruto / total;
  const odinga = entry.votes.odinga / total;
  const minor = 1 - ruto - odinga;
  const name = entry.name;
  const mt = MT_CORE.has(name) ? 1 : (MT_FRINGE.has(name) ? 0.35 : 0);
  const asal = ASAL.has(name) ? 1 : 0;
  const urban = URBAN[name] ?? 0.05;
  const values = {
    hustler_nation_loyalists: ruto * (1 - (0.02 + 0.55 * mt) - (0.01 + 0.16 * asal)
      - (0.05 + 0.12 * urban) - 0.03) + odinga * 0.03 + minor * 0.12,
    gen_z_tribeless_activists: ruto * (0.05 + 0.12 * urban) + odinga * (0.10 + 0.45 * urban) + minor * 0.55,
    mount_kenya_pragmatists: ruto * (0.02 + 0.55 * mt) + odinga * (0.02 + 0.10 * mt) + minor * 0.03,
    broad_based_coalitionists: ruto * 0.03 + odinga * (1 - (0.02 + 0.10 * mt) - (0.18 * asal)
      - (0.10 + 0.45 * urban) - 0.03) + minor * 0.20,
    marginalized_pastoralists: ruto * (0.01 + 0.16 * asal) + odinga * (0.18 * asal) + minor * 0.10,
  };
  for (const id of BLOC_IDS) if (values[id] < 0.01) values[id] = 0.01;
  const grand = Object.values(values).reduce((sum, value) => sum + value, 0);
  const rounded = {};
  for (const id of BLOC_IDS.slice(0, -1)) rounded[id] = Math.round(values[id] / grand * 10000) / 10000;
  rounded[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1)
    .reduce((sum, id) => sum + rounded[id], 0)) * 10000) / 10000;
  return rounded;
}

// 4. Map geometry and units.
assert(config.districts.length === 47, 'KENYA map must have 47 county districts, found ' + config.districts.length);
assert(config.groups.length === 1, 'KENYA should have one dormant metadata group');
assert(config.groups[0].districtIds.length === 47 && new Set(config.groups[0].districtIds).size === 47,
  'KENYA metadata group should cover every county once');
assert(config.groups[0].seats === 47, 'KENYA metadata group seat metadata mismatch');
assert(config.districts.every(district => district.nation === 'Kenya' && district.region === district.name),
  'each KENYA district should carry nation Kenya and region equal to its county name');
const snapshotByName = new Map(snapshot.counties.map(entry => [entry.name, entry]));
const districtByName = new Map();
const districtById = new Map();
let totalWeight = 0;
for (const district of config.districts) {
  assert(!districtByName.has(district.name), 'duplicate KENYA county ' + district.name);
  districtByName.set(district.name, district);
  districtById.set(district.id, district);
  const ref = snapshotByName.get(district.name);
  assert(ref, 'KENYA map county not in official snapshot: ' + district.name);
  assert(district.weight === ref.registeredVoters,
    district.name + ' weight should equal 2022 IEBC registered voters');
  totalWeight += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && /^[MLZ0-9.\\- ]+$/.test(district.path) && district.path.length > 100,
    district.name + ' has an invalid SVG path');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g).map(Number);
  assert(numbers.length >= 6 && numbers.length % 2 === 0, district.name + ' path has odd coordinates');
  for (let i = 0; i < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.name + ' path leaves the 1000x700 canvas');
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value) && value >= 0)
    && district.label[0] <= 1000 && district.label[1] <= 700,
    district.name + ' has an invalid label anchor');
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5 && BLOC_IDS.every(id => typeof blocs[id] === 'number'),
    district.name + ' must carry all five game blocs');
  const blocTotal = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocTotal - 1) < 0.001, district.name + ' bloc shares sum to ' + blocTotal);
  assert(Object.values(blocs).every(value => Number.isFinite(value) && value > 0 && value < 1),
    district.name + ' has an invalid bloc share');
  const expected = deriveBlocs(ref);
  for (const id of BLOC_IDS) {
    assert(Math.abs(blocs[id] - expected[id]) <= 0.00011,
      district.name + ' bloc ' + id + ' does not match the documented heuristic: '
      + blocs[id] + ' vs ' + expected[id]);
  }
}
assert(districtByName.size === 47 && snapshotByName.size === 47, 'all 47 counties must be covered');
assert(totalWeight === 22110015, 'KENYA county weights must sum to 22,110,015');
for (const county of snapshot.counties) {
  assert(districtById.has(county.id), 'missing KENYA district id ' + county.id);
  assert(districtById.get(county.id).name === county.name, 'county id/name mismatch for ' + county.id);
}

const weightedMix = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const id of BLOC_IDS) weightedMix[id] += district.blocs[id] * district.weight;
}
for (const id of BLOC_IDS) weightedMix[id] /= totalWeight;
const expectedMix = {
  hustler_nation_loyalists: 0.3304,
  gen_z_tribeless_activists: 0.173,
  mount_kenya_pragmatists: 0.1205,
  broad_based_coalitionists: 0.3439,
  marginalized_pastoralists: 0.0322,
};
for (const id of BLOC_IDS) {
  assert(Math.abs(weightedMix[id] - expectedMix[id]) < 0.001,
    'weighted national mix mismatch for ' + id + ': ' + weightedMix[id] + ' vs ' + expectedMix[id]);
}
assert(districtByName.get('Nairobi').blocs.gen_z_tribeless_activists > 0.35
  && districtByName.get('Nairobi').blocs.gen_z_tribeless_activists > districtByName.get('Nairobi').blocs.hustler_nation_loyalists,
  'Nairobi should lean to the gen_Z tribeless activists bloc');
assert(districtByName.get('Nyeri').blocs.mount_kenya_pragmatists > 0.45,
  'Nyeri should lean to the Mount Kenya pragmatists bloc');
assert(districtByName.get('Mandera').blocs.marginalized_pastoralists > 0.15
  && districtByName.get('Mandera').blocs.marginalized_pastoralists
    > districtByName.get('Nairobi').blocs.marginalized_pastoralists,
  'Mandera should have a stronger marginalized pastoralists bloc than Nairobi');
assert(districtByName.get('Siaya').blocs.broad_based_coalitionists > 0.7,
  'Siaya should lean to the broad-based coalitionists bloc');

// Upright map (north up, west left) and source attribution.
const labelOf = name => districtByName.get(name).label;
for (const [north, south] of [
  ['Mandera', 'Nairobi'],
  ['Turkana', 'Kwale'],
  ['Marsabit', 'Mombasa'],
  ['Garissa', 'Kwale'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['Busia', 'Mandera'],
  ['Kisumu', 'Nairobi'],
  ['Turkana', 'Garissa'],
  ['Nakuru', 'Nairobi'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}
assert(/geoBoundaries KEN ADM1/.test(config.source?.source ?? '')
  && /IEBC/.test(config.source?.source ?? '')
  && /Constitution of Kenya/.test(config.source?.source ?? ''),
  'KENYA source attribution should cite geoBoundaries KEN ADM1, IEBC and the Constitution');
assert(config.source?.url?.includes('geoboundaries.org/api/current/gbOpen/KEN/ADM1'),
  'KENYA source URL should point to geoBoundaries KEN ADM1 metadata');
assert(/Public Domain/.test(config.source?.license ?? ''), 'KENYA licence should record Public Domain');
assert(/not official/i.test(config.source?.note ?? '') && /Diaspora/i.test(config.source?.note ?? '')
  && /curated heuristic/i.test(config.source?.note ?? ''),
  'KENYA source note should disclose admin geometry, excluded Diaspora votes and heuristic blocs');

// 5. Real-county projection, weights, map units and reveal.
const partyNames = presets.map(preset => preset.party);
const fixturePercentages = [
  [42, 35, 15, 8],
  [62, 18, 8, 12],
  [16, 34, 40, 10],
  [38, 14, 8, 40],
  [15, 58, 20, 7],
  [35, 40, 15, 10],
];
const presRows = partyNames.map((party, index) => {
  const preset = presets[index];
  return {
    candidateId: index + 1,
    party,
    leader: preset.name,
    colour: preset.colour,
    isPlayer: index === 0,
    votes: Math.round(fixturePercentages[0][index] * 100),
    percentage: fixturePercentages[0][index],
  };
});
const presBlocStats = (country.blocs ?? []).map((bloc, index) => ({
  blocId: bloc.id,
  blocName: bloc.id,
  week: 1,
  weight: bloc.weight,
  size: 1000,
  percentages: Object.fromEntries(partyNames.map((party, partyIndex) => [
    party, fixturePercentages[index + 1][partyIndex],
  ])),
  leadingParty: partyNames[0],
  leadingPercentage: 42,
  turnout: 0.9,
  expectedVoters: 1000,
  actualVoters: 900,
  electorate: 1000,
}));

const regionWeights = presidentialRegionWeights('KENYA');
assert(regionWeights && Object.keys(regionWeights).length === 47, 'KENYA weights should cover 47 counties');
assert(Math.abs(Object.values(regionWeights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'KENYA county weights should sum to 1');
assert(regionWeights.Nairobi > regionWeights.Lamu, 'Nairobi should outweigh Lamu');

const projection = projectPresidentialRegions('KENYA', presBlocStats, presRows);
assert(projection, 'KENYA presidential projection should resolve over 47 counties');
const projectionCounties = Object.keys(projection.leaders);
assert(projectionCounties.length === 47, 'KENYA projection should have 47 counties, found ' + projectionCounties.length);
assert(projectionCounties.every(key => districtByName.has(key)), 'projection keys should be county names');
assert(new Set(Object.values(projection.leaders)).size > 1, 'KENYA county leaders should vary');
const profiles = new Set(projectionCounties.map(key => Object.values(projection.shares[key])
  .map(value => value.toFixed(1)).join('/')));
assert(profiles.size > 1, 'KENYA county share profiles should differ');
for (const countyName of projectionCounties) {
  const shares = projection.shares[countyName];
  assert(shares, 'missing shares for ' + countyName);
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    countyName + ' has an invalid projected share');
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, countyName + ' shares should sum to 100, got ' + sum);
  let bestId = presRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of presRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(projection.leaders[countyName] === bestId, countyName + ' leader should match its top share');
}
for (const row of presRows) {
  let aggregated = 0;
  for (const countyName of projectionCounties) {
    aggregated += regionWeights[countyName] * (projection.shares[countyName]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'KENYA weighted county average for ' + row.party + ' should match national result, got ' + aggregated);
}

const mapUnits = presidentialMapUnits(config, projection);
assert(mapUnits.length === 47, 'KENYA presidential map units should be 47 counties');
assert(mapUnits.every(unit => projection.leaders[unit.key] !== undefined
  && presidentialMapUnitLabel(config, unit.key) === unit.key),
  'KENYA map units should label each county with its name');
assert(mapUnits.every((unit, index) => index === 0 || mapUnits[index - 1].name.localeCompare(unit.name) <= 0),
  'KENYA map units should be sorted by name');
const mappedKeys = new Set();
for (const district of config.districts) {
  const key = presidentialMapUnitKey(district, projection, config);
  assert(key && projection.leaders[key] !== undefined, district.id + ' should map to a county unit');
  mappedKeys.add(key);
}
assert(mappedKeys.size === 47, 'all 47 county paths should map to a presidential unit');

const revealPlan = buildPresidentialRevealPlan(config, projection);
assert(revealPlan, 'KENYA presidential reveal plan should build');
assert(revealPlan.steps.length === 47, 'KENYA reveal should have 47 steps, found ' + revealPlan.steps.length);
assert(new Set(revealPlan.regionOrder).size === 47, 'KENYA reveal should declare each county once');
assert(revealPlan.totalMs >= 10000, 'KENYA reveal should last at least 10 seconds');
assert(revealPlan.lastRegion === revealPlan.regionOrder[46], 'KENYA reveal last region mismatch');
const declaredAll = presidentialDeclaredShares(projection, revealPlan.regionOrder, regionWeights);
for (const row of presRows) {
  assert(Math.abs(declaredAll[row.candidateId] - row.percentage) < 0.05,
    'fully declared KENYA shares should converge on the national result for ' + row.party);
}
const declaredOne = presidentialDeclaredShares(projection, ['Nairobi'], regionWeights);
for (const row of presRows) {
  assert(Math.abs(declaredOne[row.candidateId] - projection.shares.Nairobi[String(row.candidateId)]) < 1e-9,
    'single declared county should show that county share for ' + row.party);
}
const highlights = summarizePresidentialUnits(presRows, projection);
assert(highlights && highlights.byCandidate.length === 4
  && highlights.byCandidate.every(candidate => candidate.totalUnits === 47),
  'KENYA unit highlights should cover all 47 counties and all candidates');
assert(highlights.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 47,
  'KENYA county wins should sum to 47');

// 6. Rule boundaries on a deterministic 47-county fixture.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const fixtureCandidates = [
  { ...createCandidate(1, 'Leader A', 'Party A', 30, -20, 15, 5, 0, -10, -5, '#112233'), is_player: true },
  { ...createCandidate(2, 'Leader B', 'Party B', -20, 15, -10, -5, 0, 10, 5, '#445566') },
];
const fixtureCountryData = {
  vals,
  pop: 120,
  scale: 1,
  hos: 'President',
  headOfGovernmentTitle: 'President',
  blocs: [],
};
resetEngineState();
const fixtureVotingData = generateVotingData(fixtureCountryData);

function buildSpreadFixture(sharesA, rule = { thresholdPercent: 25, minRegions: 24 }) {
  assert(sharesA.length === 47, 'KENYA spread fixture should define 47 counties');
  const districts = [];
  const blocStats = [];
  let sumA = 0;
  for (let index = 0; index < sharesA.length; index += 1) {
    const shareA = sharesA[index];
    assert(shareA >= 0 && shareA <= 100, 'spread fixture share must be 0..100');
    const county = 'Test County ' + String(index + 1).padStart(2, '0');
    const blocId = 'test_bloc_' + index;
    districts.push({
      id: 'test-county-' + index,
      name: county,
      nation: 'Kenya',
      region: county,
      weight: 1,
      blocs: { [blocId]: 1 },
      path: 'M0 0Z',
      label: [0, 0],
    });
    blocStats.push({
      blocId,
      blocName: blocId,
      week: 1,
      weight: 1 / sharesA.length,
      size: 100,
      percentages: { 'Party A': shareA, 'Party B': 100 - shareA },
      leadingParty: 'Party A',
      leadingPercentage: shareA,
      turnout: 0.9,
      expectedVoters: 100,
      actualVoters: 90,
      electorate: 100,
    });
    sumA += shareA;
  }
  const avgA = sumA / sharesA.length;
  const results = fixtureCandidates.map((candidate, index) => ({
    candidate,
    votes: Math.round((index === 0 ? avgA : 100 - avgA) * 1000),
    percentage: index === 0 ? avgA : 100 - avgA,
  }));
  return {
    config: {
      mapKind: 'synthetic',
      presidentialUnit: 'region',
      presidentialUnitLabels: { one: 'county', many: 'counties' },
      presidentialSpread: rule,
      districts,
      groups: [],
    },
    blocStats,
    results,
    avgA,
  };
}

function finalizeSpreadFixture(fixture, pollNumber = 10) {
  return finalizePresidentialElection({
    country: 'KENYA',
    results: fixture.results,
    blocStats: fixture.blocStats,
    votingData: fixtureVotingData,
    countryData: fixtureCountryData,
    candidates: fixtureCandidates,
    pollNumber,
    districtConfig: fixture.config,
  });
}

// Exact 50% nationally: fails the strict >50% test even with the spread met.
const fixtureExact50 = buildSpreadFixture(new Array(47).fill(50));
assert(Math.abs(fixtureExact50.avgA - 50) < 1e-9, 'exact 50 fixture must average 50%');
const resultExact50 = finalizeSpreadFixture(fixtureExact50);
assert(resultExact50 && resultExact50.runoff === true && resultExact50.secondRound,
  'exactly 50% national vote must not win round one; runoff required');
assert(resultExact50.firstRound.results[0].percentage === 50,
  'exact 50 fixture should preserve a 50% first-round result');
const statusExact50 = presidentialSpreadStatus(resultExact50.firstRound.regions, 1, config.presidentialSpread);
assert(statusExact50.met === true && statusExact50.qualifyingRegions === 47
  && statusExact50.totalRegions === 47,
  'exact 50 fixture should still satisfy 25% in all 47 counties');

// 24 qualifying counties with the 24th at exactly 25% (inclusive) and >50% nationally.
const fixture24 = buildSpreadFixture([
  ...new Array(23).fill(100), 25, ...new Array(23).fill(2),
]);
assert(fixture24.avgA > 50, '24-county fixture should have a national majority, got ' + fixture24.avgA);
const result24 = finalizeSpreadFixture(fixture24);
assert(result24 && result24.runoff === false && result24.winnerId === 1,
  'national majority plus 24 qualifying counties (including exact 25%) should win round one');
assert(Object.keys(result24.firstRound.regions.leaders).length === 47,
  'no-runoff fixture should retain all 47 county regions');
const status24 = presidentialSpreadStatus(result24.firstRound.regions, 1, config.presidentialSpread);
assert(status24.qualifyingRegions === 24 && status24.met === true && status24.totalRegions === 47,
  'exact 25% county must be included: expected 24 qualifying counties, got ' + JSON.stringify(status24));
const boundaryShare = result24.firstRound.regions.shares['Test County 24']?.['1'];
assert(typeof boundaryShare === 'number' && Math.abs(boundaryShare - 25) < 1e-6,
  'Test County 24 should project exactly 25% for the leader, got ' + boundaryShare);

// 23 qualifying counties with >50% nationally: spread fails and forces a runoff.
const fixture23 = buildSpreadFixture([
  ...new Array(22).fill(100), 25, ...new Array(24).fill(10),
]);
assert(fixture23.avgA > 50, '23-county fixture should have a national majority');
const result23 = finalizeSpreadFixture(fixture23);
assert(result23 && result23.runoff === true && result23.secondRound
  && result23.secondRound.results.length === 2,
  '23 qualifying counties must fail the 24-county spread and trigger a runoff despite >50% national');
assert(result23.firstRound.results[0].percentage > 50,
  '23-county fixture should retain a >50% first-round leader');
const status23 = presidentialSpreadStatus(result23.firstRound.regions, 1, config.presidentialSpread);
assert(status23.qualifyingRegions === 23 && status23.met === false,
  '23 qualifying counties should fail spread: got ' + JSON.stringify(status23));

// Exactly 50% with only 23 qualifying counties: both tests fail, runoff required.
const fixture50Fail = buildSpreadFixture([
  ...new Array(23).fill(100), ...new Array(24).fill(50 / 24),
]);
assert(Math.abs(fixture50Fail.avgA - 50) < 1e-9, '50% spread-failure fixture must average 50%');
const result50Fail = finalizeSpreadFixture(fixture50Fail);
assert(result50Fail && result50Fail.runoff === true
  && Math.abs(result50Fail.firstRound.results[0].percentage - 50) < 1e-9,
  'exact 50% with only 23 qualifying counties should go to a runoff');
const status50Fail = presidentialSpreadStatus(result50Fail.firstRound.regions, 1, config.presidentialSpread);
assert(status50Fail.qualifyingRegions === 23 && status50Fail.met === false,
  '50% spread-failure fixture should count 23 qualifying counties');
assert(presidentialSpreadStatus(undefined, 1, config.presidentialSpread).met === false,
  'missing regional breakdown should fail the spread rule closed');

// 7. Withdrawals and continuation work with the Kenya roster.
const withdrawalCandidates = presets.map((preset, index) => ({
  ...createCandidate(index + 1, preset.name, preset.party,
    preset.prog_cons, preset.nat_glob, preset.env_eco, preset.soc_cap,
    preset.pac_mil, preset.auth_ana, preset.rel_sec, preset.colour),
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[1].party;
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: {
    [withdrawalCandidates[0].party]: 70,
    [lowParty]: 4,
    [withdrawalCandidates[2].party]: 26,
  },
}));
const lowCurrent = {
  [withdrawalCandidates[0].party]: 70,
  [lowParty]: 4,
  [withdrawalCandidates[2].party]: 26,
};
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'KENYA low-polling candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 3
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'KENYA withdrawal should leave three candidates including the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'KENYA withdrawal endorsement should pick the closest remaining ideological ally');

// 8. Presidential save normalization, round-trip and continuation with 47 counties.
const saveCandidates = presets.map((preset, index) => ({
  id: index + 1,
  name: preset.name,
  party: preset.party,
  colour: preset.colour,
  vals: [preset.prog_cons, preset.nat_glob, preset.env_eco, preset.soc_cap,
    preset.pac_mil, preset.auth_ana, preset.rel_sec],
  ...(index === 0 ? { is_player: true } : {}),
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const firstRoundRows = toPresidentialResultRows(presets.map((preset, index) => ({
  candidate: saveCandidates[index],
  votes: Math.round(fixturePercentages[0][index] * 100),
  percentage: fixturePercentages[0][index],
})));
const actualFirstRound = {
  round: 1,
  results: firstRoundRows,
  regions: projection,
};
const secondRoundProjection = projectPresidentialRegions('KENYA', presBlocStats, [
  { ...presRows[0], votes: 5500, percentage: 55 },
  { ...presRows[1], votes: 4500, percentage: 45 },
]);
assert(secondRoundProjection, 'KENYA second-round projection should resolve');
const baseRawSave = {
  country: 'KENYA',
  phase: 'results',
  totalPolls: 16,
  currentPoll: 16,
  completedCampaignWeeks: 16,
  countryData: structuredClone(country),
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  pollResults: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', totalSeats: 999 },
  presidentialWithdrawals: [{
    candidateId: 99,
    party: 'Minor Party',
    leader: 'Withdrawn Leader',
    colour: '#999999',
    week: 3,
    voteShare: 2.5,
  }],
};

const noRunoffSave = structuredClone(baseRawSave);
noRunoffSave.presidential = {
  system: 'two-round',
  firstRound: actualFirstRound,
  winnerId: firstRoundRows[0].candidateId,
  runoff: false,
};
const normalizedNoRunoff = normalizeGameState(noRunoffSave);
assert(normalizedNoRunoff, 'KENYA no-runoff presidential save should normalize');
assert(normalizedNoRunoff.campaignType === 'presidential',
  'KENYA presidential campaign type should survive save normalization');
assert(normalizedNoRunoff.electoralSystem?.mode === 'national-pr',
  'KENYA presidential save must force national-pr');
assert(normalizedNoRunoff.districtResults === undefined,
  'KENYA presidential save must clear district results');
assert(normalizedNoRunoff.presidential?.system === 'two-round'
  && normalizedNoRunoff.presidential?.runoff === false && !normalizedNoRunoff.presidential?.secondRound,
  'KENYA no-runoff save should preserve the two-round system and runoff=false');
assert(Object.keys(normalizedNoRunoff.presidential?.firstRound.regions?.leaders ?? {}).length === 47,
  'KENYA no-runoff save should preserve all 47 first-round counties');
assert(normalizedNoRunoff.presidential?.firstRound.regions?.leaders?.Nairobi === projection.leaders.Nairobi,
  'KENYA save should preserve the Nairobi county projection');
assert(normalizedNoRunoff.candidates.every(candidate => candidate.scope === undefined),
  'KENYA presidential save should strip foreign party scopes');
assert(normalizedNoRunoff.playerCandidate?.id === 1, 'KENYA save should preserve the player candidate');
assert(normalizedNoRunoff.presidentialWithdrawals?.length === 1
  && normalizedNoRunoff.presidentialWithdrawals[0].leader === 'Withdrawn Leader',
  'KENYA save should preserve withdrawal records');

const runoffSave = structuredClone(baseRawSave);
runoffSave.presidential = {
  system: 'two-round',
  firstRound: actualFirstRound,
  secondRound: {
    round: 2,
    results: [
      { ...firstRoundRows[0], votes: 5500, percentage: 55 },
      { ...firstRoundRows[1], votes: 4500, percentage: 45 },
    ],
    regions: secondRoundProjection,
  },
  winnerId: firstRoundRows[0].candidateId,
  finalistIds: [firstRoundRows[0].candidateId, firstRoundRows[1].candidateId],
  runoff: true,
};
const normalizedRunoff = normalizeGameState(runoffSave);
assert(normalizedRunoff, 'KENYA runoff presidential save should normalize');
assert(normalizedRunoff.presidential?.runoff === true && !!normalizedRunoff.presidential.secondRound,
  'KENYA runoff save should preserve the second round');
assert(normalizedRunoff.presidential?.finalistIds?.length === 2
  && normalizedRunoff.presidential.finalistIds[0] === 1
  && normalizedRunoff.presidential.finalistIds[1] === 2,
  'KENYA runoff save should preserve finalist IDs');
assert(Object.keys(normalizedRunoff.presidential?.firstRound.regions?.leaders ?? {}).length === 47
  && Object.keys(normalizedRunoff.presidential?.secondRound?.regions?.leaders ?? {}).length === 47,
  'KENYA runoff save should preserve 47-county first- and second-round breakdowns');
assert(presidentialRevealKey({ country: 'KENYA', campaignTerm: 1, completedCampaignWeeks: 16, currentPoll: 16 },
  normalizedNoRunoff.presidential)
  !== presidentialRevealKey({ country: 'KENYA', campaignTerm: 1, completedCampaignWeeks: 16, currentPoll: 16 },
    normalizedRunoff.presidential),
  'KENYA presidential reveal keys should distinguish no-runoff and runoff results');

const legacySave = structuredClone(noRunoffSave);
legacySave.presidential = {
  firstRound: actualFirstRound,
  winnerId: 1,
  runoff: false,
};
const normalizedLegacy = normalizeGameState(legacySave);
assert(normalizedLegacy?.presidential?.system === 'two-round',
  'legacy KENYA presidential save without a system should normalize to two-round');
assert(normalizedLegacy?.presidential?.firstRound.regions
  && Object.keys(normalizedLegacy.presidential.firstRound.regions.leaders).length === 47,
  'legacy KENYA save should preserve its 47-county breakdown');

// Continuation: previous winner becomes incumbent, roster/totalPolls preserved.
assert(canContinuePresidentialElection(normalizedNoRunoff),
  'KENYA presidential result should allow continuing into another term');
const continued = continuePresidentialElection(normalizedNoRunoff);
assert(continued.campaignType === 'presidential' && continued.country === 'KENYA'
  && continued.phase === 'campaign' && continued.currentPoll === 0,
  'KENYA continuation should start a new presidential campaign at week 0');
assert(continued.campaignTerm === 2 && continued.totalPolls === 16,
  'KENYA continuation should advance the term and preserve campaign length');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'KENYA continuation should clear the prior result and withdrawals');
assert(continued.incumbentGovernment?.includes(firstRoundRows[0].party),
  'KENYA continuation should record the previous winner as incumbent president');
assert(continued.playerCandidate?.id === 1 && continued.candidates.length === saveCandidates.length,
  'KENYA continuation should keep the roster and player candidate');
assert(continued.candidates.every(candidate => candidate.scope === undefined),
  'KENYA continuation should keep foreign scopes stripped');

console.log('Kenya presidential verification');
console.log('  47 counties · official IEBC 2022 weights 22,110,015 registered voters · geoBoundaries KEN ADM1');
console.log('  Rule: >50% nationally and >=25% in >=24 of 47 counties, else top-two fresh election within 30 days');
console.log('  Rule fixtures: exact 50% runoff · exact 25% included · 24 wins vs 23 runoff · 50%+23 runoff');
console.log('  Map: 47 units · 47-step reveal · five-bloc curated profiles · projection anchored to national result');
console.log('  Presidential save round-trip: no-runoff, runoff, 47-county breakdowns, withdrawals and continuation');
console.log('Assertions passed: copy, snapshot, blocs, geometry, projection, reveal, rule boundaries, saves, continuation.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kenya-presidential-'));
try {
  const entry = path.join(tempDir, 'verify-kenya-presidential.ts');
  const bundle = path.join(tempDir, 'verify-kenya-presidential.mjs');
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
  execFileSync(process.execPath, [bundle], { cwd: root, env: { ...process.env, PRESIDENTIAL_VERIFY_ROOT: root }, stdio: 'inherit' });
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
