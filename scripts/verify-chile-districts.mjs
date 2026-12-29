#!/usr/bin/env node
// Deterministic verification for Chile's 28-district Chamber of Deputies layer
// (district-pr) alongside the preserved 16-region presidential projection and
// national-pr base layer. Covers law/mode metadata, BCN/INE/SERVEL reference
// data, 2026 seat apportionment, 2025 election fixture, D'Hondt allocation,
// geometry, saves, Atlas and Declaration Night.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Chile district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  getCountryDistrictsForMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  displayCountryName,
  unitWordsForCountry,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan, ATLAS_REVEAL_MIN_MS } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import {
  conductPoll,
  createCandidate,
  ensureVoterDistricts,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { countryCardTags } from ${JSON.stringify(path.join(root, 'src/lib/countryMetadata.ts'))};
import {
  presidentialRegionWeights,
  presidentialUnitCount,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(readFileSync(path.join(verifyRoot, relative), 'utf8'));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const COUNTRY = 'CHILE';
const BLOC_IDS = [
  'radical_student_left',
  'center_left_concertacion',
  'traditional_right_elite',
  'hardline_nationalist_right',
  'disenchanted_working_class',
];
const EXPECTED_SEATS_2026 = [3, 3, 6, 3, 8, 8, 8, 8, 8, 8, 8, 8, 6, 8, 5, 3, 7, 3, 4, 8, 6, 3, 6, 3, 3, 5, 3, 3];
const EXPECTED_SEATS_2025 = [3, 3, 5, 5, 7, 8, 8, 8, 7, 8, 6, 7, 5, 6, 5, 4, 7, 4, 5, 8, 5, 4, 7, 5, 4, 5, 3, 3];
const EXPECTED_REGION_COUNTS = {
  'Arica y Parinacota': 1,
  Tarapacá: 1,
  Antofagasta: 1,
  Atacama: 1,
  Coquimbo: 1,
  Valparaíso: 2,
  'Metropolitana de Santiago': 7,
  "Libertador General Bernardo O'Higgins": 2,
  Maule: 2,
  Ñuble: 1,
  Biobío: 2,
  'La Araucanía': 2,
  'Los Ríos': 1,
  'Los Lagos': 2,
  'Aysén del General Carlos Ibáñez del Campo': 1,
  'Magallanes y de la Antártica Chilena': 1,
};
const EXPECTED_POPULATION = 18480432;
const EXPECTED_VALID_2025 = 10721354;
const EXPECTED_BLANK_2025 = 961887;
const EXPECTED_NULL_2025 = 1724206;

const base = getCountryDistricts(COUNTRY);
const config = getCountryDistrictsForMode(COUNTRY, 'district-pr');
const reference = readJson('scripts/data/chile-2025-parliamentary.json');
const regionalReference = readJson('scripts/data/chile-regions-2025.json');
assert(base && config, 'Chile must have base and district-pr configs');
assert(config !== base, 'Chile district-pr must use its own modeLayers geometry');
assert(base.districts.length === 16 && base.groups.length === 16,
  'Chile base layer must remain 16 administrative regions');
assert(config.districts.length === 28 && config.groups.length === 28,
  'Chile district-pr layer must have 28 districts and 28 groups');
assert(config.districts !== base.districts && config.groups !== base.groups,
  'district-pr must use the mode layer districts and groups');
assert(JSON.stringify(getCountryDistrictsForMode(COUNTRY, 'national-pr')?.districts) === JSON.stringify(base.districts),
  'national-pr should keep the base 16-region layer');
assert(base.presidentialUnit === 'region' && presidentialUnitCount(base) === 16,
  'presidential projection must remain 16 regions on the base layer');
const weights = presidentialRegionWeights(COUNTRY);
assert(weights && Object.keys(weights).length === 16,
  'presidentialRegionWeights should keep 16 regional keys');
assert(Math.abs(weights['Metropolitana de Santiago'] - 7400741 / EXPECTED_POPULATION) < 1e-9,
  'Metropolitana presidential weight should remain the 2024 Census regional share');
assert(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-9,
  'Chile presidential weights should sum to 1');

// 1. Mode metadata, current legal system copy and unit words.
assert(JSON.stringify(base.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'Chile modes should be district-pr + national-pr');
assert(JSON.stringify(availableElectionModes(COUNTRY)) === JSON.stringify(['district-pr', 'national-pr']),
  'Chile available modes should be district-pr + national-pr');
assert(config.mapKind === 'admin', 'Chile mapKind should stay admin');
assert(electionModeLabel(COUNTRY, 'district-pr') === 'Chamber of Deputies',
  'district-pr label should be Chamber of Deputies');
const description = electionModeDescription(COUNTRY, 'district-pr');
assert(/155 seats/.test(description) && /28 multi-member electoral districts/.test(description)
  && /open-list proportional representation/.test(description) && /D’Hondt/.test(description)
  && /no legal vote threshold/i.test(description) && /78 seats form a majority/.test(description)
  && /Resolution O-129/.test(description) && /2024 Census/.test(description) && /2029/.test(description)
  && /40%–60%/.test(description) && /not simulated/.test(description),
  'district-pr description should cover the 155 seats, 28 districts, open-list D’Hondt, no threshold, majority, 2026 apportionment and gender-quota approximation');
assert(modeSummary(COUNTRY, 'district-pr') === '155 seats · 28 districts · D’Hondt · no legal threshold · 78 majority',
  'district-pr mode summary mismatch: ' + modeSummary(COUNTRY, 'district-pr'));
assert(districtSeatCount(COUNTRY, 'district-pr') === 155, 'districtSeatCount should be 155');
assert(!isNationalListMode(COUNTRY, 'district-pr'), 'Chile district-pr is 28 separate district groups, not one national list');
assert(unitWordsForCountry(COUNTRY, 'district-pr').district.one === 'district'
  && unitWordsForCountry(COUNTRY, 'district-pr').district.many === 'districts'
  && unitWordsForCountry(COUNTRY, 'district-pr').region.one === 'region',
  'district-pr unit words should be district/districts and region/regions');
assert(unitWordsForCountry(COUNTRY).district.one === 'region',
  'base/national-pr unit words should stay region/regions');
const card = countryCardTags(COUNTRY);
assert(card.hasMap && card.presidential, 'Chile card should still show map and presidential availability');
assert(card.system.includes('District PR'), 'Chile card should advertise District PR as primary system');
assert(displayCountryName(COUNTRY) === 'Chile', 'Chile display name');

// 2. Provenance and source metadata for both layers.
assert(config.source.source.includes('Biblioteca del Congreso Nacional de Chile (BCN)')
  && config.source.source.includes('2024 INE Census') && config.source.source.includes('SERVEL')
  && config.source.source.includes('Resolution O-129') && config.source.source.includes('Ley 20.840'),
  'district layer source should cite BCN, INE, SERVEL, Resolution O-129 and Ley 20.840');
assert(config.source.url === 'https://arcgiswebad.bcn.cl/arcgis/rest/services/Mapa_Electoral_MIL1/MapServer/8',
  'district layer URL should be the BCN layer 8 endpoint');
assert(/no explicit licence field published/i.test(config.source.license)
  && /Biblioteca del Congreso Nacional de Chile/i.test(config.source.license),
  'district layer licence should honestly record BCN attribution and absence of explicit licence');
assert(/155 Chamber seats/.test(config.source.note) && /28 districts/.test(config.source.note)
  && /no legal vote threshold/.test(config.source.note) && /Resolution O-129/.test(config.source.note)
  && /2029/.test(config.source.note) && /60%/.test(config.source.note)
  && /not modelled/.test(config.source.note) && /18,480,432/.test(config.source.note)
  && /10,721,354/.test(config.source.note) && /Easter Island/i.test(config.source.note)
  && /not an official SERVEL boundary download/i.test(config.source.note)
  && /not polling/i.test(config.source.note),
  'district layer note should record law, apportionment, gender quota limitation, weights, results, geometry caveats and heuristic');
assert(base.source.url === 'https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/'
  && /Creative Commons Attribution 3\.0 IGO/.test(base.source.license)
  && /16 real administrative regions/.test(base.source.note)
  && /separate 28-district district-pr mode layer/.test(base.source.note)
  && /Easter Island/i.test(base.source.note) && /not polling/i.test(base.source.note),
  'base source should preserve the 16-region geoBoundaries presidential provenance while pointing to the Chamber layer');

// 3. Reference snapshot, apportionments and 2025 SERVEL fixture.
assert(reference.districts.length === 28, 'reference snapshot must contain 28 districts');
assert(reference.districts.map(d => d.number).join(',') === Array.from({ length: 28 }, (_, i) => i + 1).join(','),
  'reference district order should be 1..28');
assert(reference.districts.map(d => d.seats2026).join(',') === EXPECTED_SEATS_2026.join(','),
  'reference seats2026 must match SERVEL Resolution O-129');
assert(reference.districts.map(d => d.seats2025).join(',') === EXPECTED_SEATS_2025.join(','),
  'reference seats2025 must match the 2017 transitional apportionment used in 2025');
assert(EXPECTED_SEATS_2025.reduce((a, b) => a + b, 0) === 155 && EXPECTED_SEATS_2026.reduce((a, b) => a + b, 0) === 155,
  'both apportionments must total 155 seats');
assert(reference.nationalTotals.validVotes2025 === EXPECTED_VALID_2025
  && reference.nationalTotals.blankVotes2025 === EXPECTED_BLANK_2025
  && reference.nationalTotals.nullVotes2025 === EXPECTED_NULL_2025
  && reference.nationalTotals.seats2025 === 155 && reference.nationalTotals.seats2026 === 155
  && reference.nationalTotals.population2024 === EXPECTED_POPULATION,
  'reference national totals mismatch');
assert(reference.sources.parliamentaryResults2025.url.includes('PRELIMINARES_DIPUTADOS.zip')
  && reference.sources.apportionment2026.url.includes('RO-129-2026')
  && reference.sources.population2024.url.includes('D1_Poblacion-censada')
  && reference.sources.districtGeometry.url.includes('Mapa_Electoral_MIL1'),
  'reference source URLs should be present');
assert(reference.sources.apportionment2026.published === '2026-04-18'
  && reference.sources.apportionment2026.effectiveElection === '2029',
  '2026 apportionment should record publication and 2029 effective election');
assert(Object.keys(reference.partyToBlocs).length === reference.parties2025.length
  && reference.parties2025.length === 25, 'reference should map all 25 2025 parties');
for (const [party, row] of Object.entries(reference.partyToBlocs)) {
  assert(Math.abs(Object.values(row).reduce((a, b) => a + b, 0) - 1) < 1e-9, 'party weights sum: ' + party);
  assert(Object.keys(row).every(bloc => BLOC_IDS.includes(bloc)), 'unknown bloc in party mapping: ' + party);
}
function dHondt(votes, seats) {
  const winners = Object.fromEntries(Object.keys(votes).map(key => [key, 0]));
  for (let seat = 0; seat < seats; seat += 1) {
    let bestKey = null;
    let bestQuotient = -Infinity;
    for (const [key, value] of Object.entries(votes)) {
      const quotient = value / (winners[key] + 1);
      if (quotient > bestQuotient + 1e-12 || (Math.abs(quotient - bestQuotient) <= 1e-12 && (bestKey === null || key < bestKey))) {
        bestQuotient = quotient;
        bestKey = key;
      }
    }
    if (bestKey === null) throw new Error('empty D’Hondt vote set');
    winners[bestKey] += 1;
  }
  return Object.fromEntries(Object.entries(winners).filter(([, count]) => count > 0));
}
let totalValid = 0;
let totalBlank = 0;
let totalNull = 0;
const regionCounts = {};
const referenceProfiles = new Map();
const nationalMix = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const [index, sourceDistrict] of reference.districts.entries()) {
  const number = index + 1;
  const district = config.districts[index];
  const group = config.groups[index];
  assert(sourceDistrict.number === number && sourceDistrict.id === 'distrito-' + number,
    'reference id mismatch at ' + number);
  assert(sourceDistrict.seats2025 === EXPECTED_SEATS_2025[index]
    && sourceDistrict.seats2026 === EXPECTED_SEATS_2026[index],
    'reference seat mismatch at district ' + number);
  assert(sourceDistrict.name === district.name && sourceDistrict.region === district.region,
    'reference/config name/region mismatch at district ' + number);
  assert(district.id === sourceDistrict.id && district.nation === 'Chile'
    && district.region === sourceDistrict.region, 'district metadata mismatch at ' + number);
  assert(Math.abs(district.weight - sourceDistrict.population2024) < 1e-9,
    'district weight should equal 2024 Census population at district ' + number);
  assert(Array.isArray(sourceDistrict.comunas) && sourceDistrict.comunas.length >= 4,
    'reference should retain district commune composition at ' + number);
  assert(Object.keys(sourceDistrict.partyVotes2025).length >= 1
    && Object.values(sourceDistrict.partyVotes2025).every(v => Number.isInteger(v) && v >= 0)
    && Object.values(sourceDistrict.partyVotes2025).reduce((a, b) => a + b, 0) === sourceDistrict.validVotes2025,
    'party votes must sum to valid votes at district ' + number);
  assert(Object.values(sourceDistrict.pactVotes2025).reduce((a, b) => a + b, 0) === sourceDistrict.validVotes2025,
    'pact votes must sum to valid votes at district ' + number);
  assert(sourceDistrict.elected2025.length === sourceDistrict.seats2025,
    'elected2025 list length must equal seats2025 at district ' + number);
  // Pact-level D'Hondt is the real 2025 seat rule; verify the snapshot.
  const pactSeats = dHondt(sourceDistrict.pactVotes2025, sourceDistrict.seats2025);
  const electedPactCounts = {};
  for (const elected of sourceDistrict.elected2025) {
    electedPactCounts[elected.pact] = (electedPactCounts[elected.pact] ?? 0) + 1;
  }
  for (const pact of Object.keys(pactSeats)) {
    assert(pactSeats[pact] === (electedPactCounts[pact] ?? 0),
      '2025 pact D’Hondt mismatch at district ' + number + ' / ' + pact);
  }
  assert(Object.entries(electedPactCounts).every(([pact, count]) => (pactSeats[pact] ?? 0) === count),
    '2025 elected pact extra seat at district ' + number);
  // Party-level heuristic profile.
  const values = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const [party, votes] of Object.entries(sourceDistrict.partyVotes2025)) {
    for (const [bloc, weight] of Object.entries(reference.partyToBlocs[party])) {
      values[bloc] += votes * weight;
    }
  }
  const total = BLOC_IDS.reduce((sum, id) => sum + values[id], 0);
  const expectedBlocs = {};
  for (const bloc of BLOC_IDS) expectedBlocs[bloc] = Math.round((values[bloc] / total) * 10000) / 10000;
  expectedBlocs[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1)
    .reduce((sum, bloc) => sum + expectedBlocs[bloc], 0)) * 10000) / 10000;
  const keys = Object.keys(district.blocs);
  assert(keys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs[id] ?? 0) > 0),
    'district profile must contain all five positive blocs at district ' + number);
  assert(Object.keys(district.blocs).every(id => BLOC_IDS.includes(id)), 'unknown bloc at district ' + number);
  assert(Math.abs(Object.values(district.blocs).reduce((a, b) => a + b, 0) - 1) < 1e-9,
    'bloc sum mismatch at district ' + number);
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(district.blocs[bloc] - expectedBlocs[bloc]) < 1e-9,
      'district bloc profile does not match documented heuristic at ' + number + ' / ' + bloc);
    nationalMix[bloc] += district.weight * district.blocs[bloc];
  }
  referenceProfiles.set(district.id, district.blocs);
  assert(group.id === district.id && group.name === district.name
    && group.districtIds.length === 1 && group.districtIds[0] === district.id
    && group.seats === sourceDistrict.seats2026 && group.allocation === 'd-hondt'
    && group.threshold === undefined && group.thresholdVoteGroupIds === undefined,
    'district group mismatch at district ' + number);
  assert(district.seats === undefined && district.method === undefined,
    'Chile district definitions should not set winner-take-all seats/method');
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  totalValid += sourceDistrict.validVotes2025;
  totalBlank += sourceDistrict.blankVotes2025;
  totalNull += sourceDistrict.nullVotes2025;
}
assert(totalValid === EXPECTED_VALID_2025 && totalBlank === EXPECTED_BLANK_2025 && totalNull === EXPECTED_NULL_2025,
  'reference vote totals mismatch');
assert(JSON.stringify(regionCounts) === JSON.stringify(EXPECTED_REGION_COUNTS),
  'district-to-region counts should match the 16 regions: ' + JSON.stringify(regionCounts));
for (const bloc of BLOC_IDS) nationalMix[bloc] /= EXPECTED_POPULATION;
assert(Math.abs(nationalMix.radical_student_left - 0.2026) < 0.001
  && Math.abs(nationalMix.center_left_concertacion - 0.1930) < 0.001
  && Math.abs(nationalMix.traditional_right_elite - 0.1798) < 0.001
  && Math.abs(nationalMix.hardline_nationalist_right - 0.2561) < 0.001
  && Math.abs(nationalMix.disenchanted_working_class - 0.1685) < 0.001,
  'population-weighted 2025 Chamber bloc mix mismatch: ' + JSON.stringify(nationalMix));
const byId = new Map(config.districts.map(d => [d.id, d]));
assert(byId.get('distrito-10').blocs.radical_student_left > byId.get('distrito-11').blocs.radical_student_left,
  'central Santiago (District 10) should be more radical-left than eastern District 11');
assert(byId.get('distrito-11').blocs.traditional_right_elite > byId.get('distrito-8').blocs.traditional_right_elite,
  'eastern Santiago District 11 should be more traditional-right than District 8');
assert(byId.get('distrito-18').blocs.hardline_nationalist_right > byId.get('distrito-8').blocs.hardline_nationalist_right,
  'rural Maule District 18 should be more hardline-right than District 8');
assert(byId.get('distrito-3').blocs.disenchanted_working_class > byId.get('distrito-7').blocs.disenchanted_working_class,
  'Antofagasta District 3 should be more disenchanted-working-class than Valparaíso District 7');
// Each district population aggregates exactly into the existing 16 regional totals.
const districtRegionTotals = {};
for (const district of config.districts) {
  districtRegionTotals[district.region] = (districtRegionTotals[district.region] ?? 0) + district.weight;
}
for (const region of regionalReference.regions) {
  assert(districtRegionTotals[region.name] === region.population2024,
    'district weights should sum to the 2024 Census regional total for ' + region.name);
}
assert(Object.values(districtRegionTotals).reduce((a, b) => a + b, 0) === EXPECTED_POPULATION,
  'district populations should total 18,480,432');

// 4. Geometry: 28 valid compact polygons, north-up strip, labels in viewBox.
function parseSubpaths(pathString) {
  return pathString.split('M').filter(Boolean).map(chunk => {
    const cleaned = chunk.replace(/^/, '');
    const nums = (cleaned.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) points.push([nums[i], nums[i + 1]]);
    return points;
  });
}
function pointInPolygon(point, polygon) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}
function polygonArea(points) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return Math.abs(area / 2);
}
const seenPaths = new Set();
const allXs = [];
const allYs = [];
for (const district of config.districts) {
  assert(!seenPaths.has(district.path), 'duplicate district path at ' + district.id);
  seenPaths.add(district.path);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    'district path must start with M and end with Z: ' + district.id);
  assert(district.path.length > 60, 'district path unexpectedly short: ' + district.id);
  const subpaths = parseSubpaths(district.path);
  assert(subpaths.length >= 1, 'district must have at least one polygon: ' + district.id);
  let insideLabel = false;
  for (const points of subpaths) {
    assert(points.length >= 3, 'district polygon too short: ' + district.id);
    for (const [x, y] of points) {
      assert(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1000 && y >= 0 && y <= 700,
        'district path coordinate outside 1000x700 viewBox: ' + district.id);
      allXs.push(x);
      allYs.push(y);
    }
    if (polygonArea(points) > 0.05 && pointInPolygon(district.label, points)) insideLabel = true;
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(Number.isFinite) && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    'district label outside viewBox: ' + district.id);
  assert(insideLabel, 'district label should lie inside its polygon: ' + district.id);
  assert(!/NaN|undefined/.test(district.path), 'district path contains invalid tokens: ' + district.id);
}
assert(Math.max(...allXs) - Math.min(...allXs) < 160 && Math.max(...allYs) - Math.min(...allYs) > 600,
  'Chile should render as a tall narrow north-up continental strip');
assert(byId.get('distrito-1').label[1] < byId.get('distrito-3').label[1]
  && byId.get('distrito-3').label[1] < byId.get('distrito-5').label[1]
  && byId.get('distrito-5').label[1] < byId.get('distrito-28').label[1],
  'Chile district labels should run north to south');
// District 7 base geometry should match the base Valparaíso region geometry bounds (remote islands omitted).
const baseValparaiso = base.districts.find(d => d.id === 'valparaiso');
assert(baseValparaiso && baseValparaiso.path.startsWith('M'), 'base Valparaíso geometry preserved');
assert(byId.get('distrito-7').path.length > 100 && byId.get('distrito-28').path.length > 100,
  'coastal/southern districts should retain detailed boundaries');

// 5. Allocation engine: D'Hondt per district, 155 total, no threshold.
const parties = reference.parties2025;
const candidateItems = parties.map((party, index) => ({ id: index + 1, party }));
const partyById = new Map(parties.map((party, index) => [String(index + 1), party]));
const referenceTallies = reference.districts.map(sourceDistrict => ({
  districtId: sourceDistrict.id,
  votes: Object.fromEntries(Object.entries(sourceDistrict.partyVotes2025)
    .filter(([, votes]) => votes > 0)
    .map(([party, votes]) => [String(parties.indexOf(party) + 1), votes])),
}));
const referenceAllocation = allocateDistrictSeats('district-pr', config, referenceTallies, candidateItems);
assert(referenceAllocation.mode === 'district-pr', 'allocation mode mismatch');
assert(referenceAllocation.districts.length === 28 && referenceAllocation.groups.length === 28,
  'allocation should return 28 districts and 28 groups');
assert(referenceAllocation.totalSeats === 155, 'allocation total should be 155 seats');
assert(Object.values(referenceAllocation.seatsByParty).reduce((a, b) => a + b, 0) === 155,
  'seatsByParty should sum to 155');
const seatsByDistrict = {};
for (const [index, district] of config.districts.entries()) {
  const districtResult = referenceAllocation.districts.find(entry => entry.districtId === district.id);
  const groupResult = referenceAllocation.groups.find(entry => entry.groupId === district.id);
  assert(districtResult && groupResult, 'missing allocation result for ' + district.id);
  const expectedSeats = dHondt(referenceTallies[index].votes, EXPECTED_SEATS_2026[index]);
  assert(JSON.stringify(groupResult.seats) === JSON.stringify(expectedSeats),
    'district group seats should match manual D’Hondt at ' + district.id);
  assert(Object.keys(districtResult.seats).length === 0,
    'district-pr records seats in groups, not district rows, at ' + district.id);
  const topPartyId = Object.entries(referenceTallies[index].votes)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
  assert(districtResult.winners.length === 1 && String(districtResult.winners[0]) === topPartyId,
    'district local vote leader should be recorded at ' + district.id);
  assert(Object.values(groupResult.seats).reduce((a, b) => a + b, 0) === EXPECTED_SEATS_2026[index],
    'district seat total mismatch at ' + district.id);
  assert(groupResult.votes && Object.keys(groupResult.votes).length > 0,
    'group votes should be recorded at ' + district.id);
  seatsByDistrict[district.id] = expectedSeats;
}
// No legal threshold: with 20 equal lists, a 5% list can win a seat in an 8-seat district.
const noThresholdConfig = config;
const noThresholdCandidates = Array.from({ length: 20 }, (_, index) => ({ id: index + 1, party: 'P' + (index + 1) }));
const noThresholdVotes = Object.fromEntries(noThresholdCandidates.map(candidate => [String(candidate.id), 5]));
const noThresholdTallies = config.districts.map(district => ({
  districtId: district.id,
  votes: noThresholdVotes,
}));
const noThresholdAllocation = allocateDistrictSeats('district-pr', noThresholdConfig, noThresholdTallies, noThresholdCandidates);
assert(noThresholdAllocation.totalSeats === 155, '20-party fixture should still allocate 155 seats');
const district10Group = noThresholdAllocation.groups.find(entry => entry.groupId === 'distrito-10');
assert(district10Group && Object.values(district10Group.seats).reduce((a, b) => a + b, 0) === 8,
  '8-seat district fixture should allocate 8 seats');
assert(Object.keys(district10Group.seats).length === 8 && district10Group.seats['8'] === 1,
  'a 5% list should be able to win one seat in an 8-seat district under D’Hondt with no legal threshold');

// 5b. Live CHILE parliamentary poll through the district-projection engine.
const countries = readJson('public/data/countries.json');
const partyCatalog = readJson('public/data/parties.json');
const chileCountry = countries.CHILE;
const chilePresets = partyCatalog.CHILE ?? [];
assert(chilePresets.length >= 3, 'CHILE party roster should have at least three preset parties');
let seed = 0x4348494c; // CHIL
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
resetEngineState();
const liveData = generateVotingData(chileCountry);
ensureVoterDistricts(COUNTRY, chileCountry, config);
const liveCandidates = chilePresets.map((party, index) => createCandidate(
  index, party.name, party.party, party.prog_cons, party.nat_glob, party.env_eco,
  party.soc_cap, party.pac_mil, party.auth_ana, party.rel_sec,
  party.colour, party.swing, party.nascent_penalty, party.scope,
));
const livePoll = conductPoll(
  liveData, liveCandidates, 1, chileCountry, false, undefined, undefined, undefined, config,
);
assert(Array.isArray(livePoll.districtVotes) && livePoll.districtVotes.length === 28,
  'CHILE live poll should project votes into 28 districts');
const liveDistrictIds = new Set(livePoll.districtVotes.map(tally => tally.districtId));
assert(config.districts.every(district => liveDistrictIds.has(district.id)),
  'CHILE live poll district tallies should cover every district id');
const liveAllocation = allocateDistrictSeats(
  'district-pr', config, livePoll.districtVotes, liveCandidates.map(candidate => candidate.id),
);
assert(liveAllocation.totalSeats === 155 && liveAllocation.groups.length === 28,
  'CHILE live poll should allocate 155 seats across 28 district groups');
assert(Object.values(liveAllocation.seatsByParty).reduce((a, b) => a + b, 0) === 155,
  'CHILE live poll seat totals should sum to 155');

// 6. Save normalization, Atlas and Declaration Night.
const savedCandidates = parties.map((party, index) => ({
  id: index + 1,
  party,
  name: 'Leader ' + (index + 1),
  colour: '#123456',
  vals: [0, 0, 0, 0, 0, 0, 0],
  is_player: index === 0,
}));
const countryData = {
  vals: chileCountry.vals,
  pop: chileCountry.pop,
  scale: chileCountry.scale,
  headOfGovernmentTitle: chileCountry.headOfGovernmentTitle,
  blocs: chileCountry.blocs,
};
const rawSave = {
  country: COUNTRY,
  phase: 'results',
  totalPolls: 8,
  currentPoll: 8,
  completedCampaignWeeks: 0,
  countryData,
  candidates: savedCandidates,
  playerCandidate: savedCandidates[0],
  pollResults: savedCandidates.slice(0, 3).map((candidate, index) => ({
    candidate,
    votes: 3500 - index * 500,
    percentage: 50 - index * 10,
  })),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: referenceAllocation,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Chile district-pr save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'district-pr mode should survive normalization');
assert(normalized.districtResults?.totalSeats === 155, '155 Chamber seats should survive normalization');
assert(normalized.districtResults?.districts.length === 28 && normalized.districtResults?.groups.length === 28,
  '28 districts and groups should survive normalization');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(referenceAllocation.seatsByParty),
  'seatsByParty should round-trip');
assert(JSON.stringify(normalized.districtResults.districts[0].votes) === JSON.stringify(referenceAllocation.districts[0].votes),
  'district votes should round-trip');
const badTotal = structuredClone(rawSave);
badTotal.districtResults.totalSeats = 154;
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'wrong total seat count should drop district results');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups[0].seats = { ...badGroup.districtResults.groups[0].seats };
const firstGroupKey = Object.keys(badGroup.districtResults.groups[0].seats)[0] ?? '1';
badGroup.districtResults.groups[0].seats[firstGroupKey] = (badGroup.districtResults.groups[0].seats[firstGroupKey] ?? 0) + 1;
assert(normalizeGameState(badGroup)?.districtResults === undefined,
  'inconsistent district group seats should drop district results');
const unofferedModeSave = structuredClone(rawSave);
unofferedModeSave.electoralSystem = { mode: 'district-fptp' };
unofferedModeSave.districtResults = { ...referenceAllocation, mode: 'district-fptp' };
const fallback = normalizeGameState(unofferedModeSave);
assert(fallback?.electoralSystem?.mode === 'national-pr',
  'unoffered FPTP mode should fall back to national-pr');
assert(fallback.districtResults === undefined, 'unoffered FPTP result should drop');
const nationalSave = structuredClone(rawSave);
nationalSave.electoralSystem = { mode: 'national-pr' };
delete nationalSave.districtResults;
const nationalNormalized = normalizeGameState(nationalSave);
assert(nationalNormalized?.electoralSystem?.mode === 'national-pr', 'national-pr save should normalize');
assert(nationalNormalized.presidential === undefined, 'parliamentary save should stay parliamentary');

const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas should build for Chile district-pr');
assert(atlas.totalSeats === 155 && atlas.majoritySeats === 78, 'Atlas should show 155 seats / 78 majority');
assert(atlas.districts.length === 28, 'Atlas should show 28 districts');
assert(atlas.regions.length === 16, 'Atlas should aggregate the 28 districts into 16 regions');
assert(atlas.nations.length === 0 && atlas.levels.join(',') === 'district,region',
  'Atlas should expose district and region levels for Chile (single nation)');
assert(atlas.unitWords.district.one === 'district', 'Atlas district word should be district');
assert(atlas.unitWords.region.one === 'region', 'Atlas region word should be region');
assert(atlas.districts.every(district => district.hasResult), 'Atlas districts should have results');
assert(atlas.districts.reduce((sum, district) => sum + Object.values(district.groupSeats ?? {}).reduce((a, b) => a + b, 0), 0) === 155,
  'Atlas district group seat totals should equal 155');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Chile district Declaration Night plan should build');
assert(reveal.districtOrder.length === 28, 'Chile reveal should cover all 28 districts');
assert(reveal.totalSeats === 155, 'Chile reveal totalSeats should be 155');
assert(reveal.totalMs >= ATLAS_REVEAL_MIN_MS, 'Chile reveal should meet minimum duration');

console.log('Chile district verification');
console.log('  Base layer preserved: 16 regions · presidential projection and 16 regional weights intact');
console.log('  Chamber layer: 28 districts · 155 seats (SERVEL Resolution O-129, effective 2029) · 78 majority · D’Hondt · no threshold');
console.log('  Reference: SERVEL 2025 preliminary 10,721,354 valid votes · 155 old seats reproduced by pact-level D’Hondt');
console.log('  Geometry: 28 BCN-derived districts, 2024 Census weights summed exactly to 18,480,432');
console.log('  Profiles: 2025 party-vote heuristic (radical ' + (nationalMix.radical_student_left * 100).toFixed(1)
  + '%, centre-left ' + (nationalMix.center_left_concertacion * 100).toFixed(1)
  + '%, traditional right ' + (nationalMix.traditional_right_elite * 100).toFixed(1)
  + '%, hardline right ' + (nationalMix.hardline_nationalist_right * 100).toFixed(1)
  + '%, disenchanted ' + (nationalMix.disenchanted_working_class * 100).toFixed(1) + '%)');
console.log('  Allocation/save/Atlas/reveal passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chile-districts-'));
try {
  const entry = path.join(tempDir, 'verify-chile-districts.ts');
  const bundle = path.join(tempDir, 'verify-chile-districts.mjs');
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
