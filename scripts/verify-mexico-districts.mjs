#!/usr/bin/env node
// Deterministic verification for the Mexico Chamber of Deputies map, current-law
// 500-seat mixed system (300 district FPTP + 200 national-pool PR across five
// 40-seat circumscriptions), and save/Atlas/reveal plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/mexico-districts-2023.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const placesFile = path.join(root, 'src/data/places.json');
const eventVariablesFile = path.join(root, 'public/data/event_variables.json');
const leaderNamesFile = path.join(root, 'src/data/leaderNames.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Mexico district verification failed: ${message}`);
  process.exit(1);
}

for (const file of [
  districtsFile, referenceFile, countriesFile, partiesFile, placesFile,
  eventVariablesFile, leaderNamesFile,
]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}


if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import {
  allocateDistrictSeats,
  allocateNationalPrSeats,
  mandateShareForCandidate,
  mandateShareForParties,
  mandateScores,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import {
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import reference from ${JSON.stringify(referenceFile)};
import countriesData from ${JSON.stringify(countriesFile)};
import partiesData from ${JSON.stringify(partiesFile)};
import placesData from ${JSON.stringify(placesFile)};
import eventVariablesData from ${JSON.stringify(eventVariablesFile)};
import leaderNamesData from ${JSON.stringify(leaderNamesFile)};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Official 2023 federal apportionment (INE/CG875/2022, retained for 2026-2027
// by INE/CG526/2026): 300 single-member districts across 32 states.
const STATE_COUNTS = {
  Aguascalientes: 3, 'Baja California': 9, 'Baja California Sur': 2, Campeche: 2,
  Coahuila: 8, Colima: 2, Chiapas: 13, Chihuahua: 9, 'Mexico City': 22, Durango: 4,
  Guanajuato: 15, Guerrero: 8, Hidalgo: 7, Jalisco: 20, 'State of Mexico': 40,
  'Michoacán': 11, Morelos: 5, Nayarit: 3, 'Nuevo León': 14, Oaxaca: 10, Puebla: 16,
  'Querétaro': 6, 'Quintana Roo': 4, 'San Luis Potosí': 7, Sinaloa: 7, Sonora: 7,
  Tabasco: 6, Tamaulipas: 8, Tlaxcala: 3, Veracruz: 19, 'Yucatán': 6, Zacatecas: 4,
};
const CIRCUMSCRIPTIONS = {
  'Circunscripción 1': {
    states: ['Baja California', 'Baja California Sur', 'Chihuahua', 'Durango', 'Jalisco', 'Nayarit', 'Sinaloa', 'Sonora'],
    districts: 61,
  },
  'Circunscripción 2': {
    states: ['Aguascalientes', 'Coahuila', 'Guanajuato', 'Nuevo León', 'San Luis Potosí', 'Tamaulipas', 'Zacatecas'],
    districts: 59,
  },
  'Circunscripción 3': {
    states: ['Campeche', 'Chiapas', 'Oaxaca', 'Quintana Roo', 'Tabasco', 'Veracruz', 'Yucatán'],
    districts: 60,
  },
  'Circunscripción 4': {
    states: ['Mexico City', 'Guerrero', 'Hidalgo', 'Morelos', 'Puebla', 'Tlaxcala'],
    districts: 61,
  },
  'Circunscripción 5': {
    states: ['Colima', 'State of Mexico', 'Michoacán', 'Querétaro'],
    districts: 59,
  },
};
const BLOC_IDS = [
  'morena_populists', 'catholic_conservatives', 'institutional_pragmatists',
  'urban_progressives', 'informal_working_poor',
];

const config = getCountryDistricts('MEXICO');
assert(config, 'MEXICO is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'Mexico should use official INE district boundaries');
assert(config.districts.length === 300, 'expected 300 single-member districts, found ' + config.districts.length);
assert(config.groups.length === 5, 'expected 5 plurinominal circumscriptions, found ' + config.groups.length);
assert(reference.districts.length === 300, 'reference must list 300 districts');
assert(reference.districts.reduce((sum, d) => sum + d.weight, 0) === 98214289,
  'reference 2024 nominal-list weights should sum to 98,214,289');
assert(Object.keys(STATE_COUNTS).length === 32, 'state reference must cover 32 states');
assert(Object.values(STATE_COUNTS).reduce((sum, n) => sum + n, 0) === 300, 'state counts must sum to 300');
assert(Object.values(CIRCUMSCRIPTIONS).reduce((sum, c) => sum + c.districts, 0) === 300,
  'circumscription district counts must sum to 300');
assert(Object.values(CIRCUMSCRIPTIONS).reduce((sum, c) => sum + c.states.length, 0) === 32,
  'circumscription state coverage must partition 32 states');

// Legal configuration: 500 seats, 300 + 200, five 40-seat circumscriptions.
assert(availableElectionModes('MEXICO').includes('parallel-mixed'), 'parallel-mixed mode is not offered');
assert(availableElectionModes('MEXICO').includes('national-pr'), 'national-pr mode is not offered');
assert(availableElectionModes('MEXICO').length === 2, 'Mexico should offer exactly national-pr and parallel-mixed');
assert(!availableElectionModes('MEXICO').includes('district-fptp'), 'Mexico should not offer standalone district-fptp');
assert(!availableElectionModes('MEXICO').includes('district-pr'), 'Mexico should not offer standalone district-pr');
assert(isDistrictMode('parallel-mixed'), 'parallel-mixed must count as a district mode');
assert(!isNationalListMode('MEXICO', 'parallel-mixed'), 'Mexico is not a single national-list district-pr mode');
assert(districtSeatCount('MEXICO', 'parallel-mixed') === 500,
  'districtSeatCount should be 500, got ' + districtSeatCount('MEXICO', 'parallel-mixed'));
assert(config.parallelMixed && config.parallelMixed.nationalPr === true, 'parallelMixed.nationalPr must be true');
assert(config.parallelMixed.thresholdPercent === 3, 'PR threshold must be 3%');
assert(config.parallelMixed.maxTotalSeats === 300, 'maxTotalSeats must be 300');
assert(config.parallelMixed.maxOverrepresentationPoints === 8, 'overrepresentation cap must be 8 points');
assert(electionModeLabel('MEXICO', 'parallel-mixed') === 'Chamber of Deputies', 'Mexico mode label override missing');
const description = electionModeDescription('MEXICO', 'parallel-mixed');
for (const token of ['500-seat', '300', '200', 'five', '3%', '8 percentage points', '251']) {
  assert(description.includes(token), 'mode description missing ' + token);
}
const summary = modeSummary('MEXICO', 'parallel-mixed');
for (const token of ['500 seats', '300 district FPTP', '200 PR', '5 circumscriptions', '3% threshold', '8-pt cap']) {
  assert(summary.includes(token), 'mode summary missing ' + token);
}
assert(/INE\\/CG875\\/2022/.test(config.source?.source ?? ''), 'source should cite INE/CG875/2022');
assert(/2026/.test(config.source?.note ?? '') && /2027/.test(config.source?.note ?? ''),
  'source note should state current-law date and 2027 applicability');
assert(/500-seat/.test(config.source?.note ?? '') && /CG745\\/2026/.test(config.source?.note ?? ''),
  'source note should state the 500-seat system and INE/CG745/2026 rules');

// Reference data joins, names, weights, bloc shares.
const referenceById = new Map(reference.districts.map(d => [d.id, d]));
const countryBlocIds = (countriesData.MEXICO.blocs ?? []).map(b => b.id);
assert(countryBlocIds.length === 5 && BLOC_IDS.every(id => countryBlocIds.includes(id)),
  'MEXICO country blocs must be the five expected IDs: ' + countryBlocIds.join(', '));

// ---- Country data depth: officeholder, eight-party roster, names, places ----
assert(countriesData.MEXICO.headOfGovernmentTitle === 'President',
  'Mexico headOfGovernmentTitle should remain President');
assert(countriesData.MEXICO.hos === 'Claudia Sheinbaum Pardo',
  'Mexico head of state/government should be Claudia Sheinbaum Pardo as of 27 Dec 2026, got '
    + countriesData.MEXICO.hos);
const nameWeights = countriesData.MEXICO.leaderNameWeights ?? {};
const nameWeightEntries = Object.entries(nameWeights);
assert(nameWeightEntries.length >= 2, 'Mexico leaderNameWeights should use more than one pool');
assert(nameWeightEntries.every(([pool, weight]) => Object.hasOwn(leaderNamesData, pool)
  && typeof weight === 'number' && Number.isFinite(weight) && weight > 0),
  'Mexico leaderNameWeights must reference positive existing leader-name pools');
assert(Math.abs(nameWeightEntries.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-9,
  'Mexico leaderNameWeights should sum to 1');
assert((nameWeights.hispanic ?? 0) > 0.5,
  'Mexico leaderNameWeights should remain majority hispanic');

const mexicoParties = partiesData.MEXICO;
const expectedMexicoParties = {
  MORENA: 'Ariadna Montiel Reyes',
  PAN: 'Jorge Romero Herrera',
  PRI: 'Alejandro Moreno Cárdenas',
  PVEM: 'Karen Castrejón Trujillo',
  PT: 'Alberto Anaya Gutiérrez',
  "Citizens' Movement": 'Jorge Álvarez Máynez',
  SOMOS: 'Guadalupe Acosta Naranjo',
  PAZ: 'Hugo Eric Flores Cervantes',
};
assert(Array.isArray(mexicoParties) && mexicoParties.length === 8,
  'Mexico roster should contain the eight INE-registered national parties, found '
    + (Array.isArray(mexicoParties) ? mexicoParties.length : typeof mexicoParties));
assert(mexicoParties.every(entry => entry && expectedMexicoParties[entry.party] === entry.name),
  'Mexico party leaders should match the 27 Dec 2026 INE/party rosters');
assert(Object.keys(expectedMexicoParties).every(party => mexicoParties.some(entry => entry.party === party)),
  'Mexico roster is missing one of the eight registered national parties');
assert(!mexicoParties.some(entry => /Broad Front/i.test(entry.party)),
  'Mexico roster must not use the 2024 Broad Front coalition as a party');
assert(!mexicoParties.some(entry => entry.party === 'PRD'),
  'PRD lost its national registration in 2024 and must not be on the federal roster');
assert(new Set(mexicoParties.map(entry => entry.party)).size === mexicoParties.length,
  'Mexico party names must be unique');
assert(new Set(mexicoParties.map(entry => entry.colour.toLowerCase())).size === mexicoParties.length,
  'Mexico party colours must be unique');
assert(mexicoParties.every(entry => entry.id >= 0 && entry.id < 8),
  'Mexico party ids must be 0-7');
assert(mexicoParties.every(entry => ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec']
  .every(axis => typeof entry[axis] === 'number' && entry[axis] >= -100 && entry[axis] <= 100)),
  'Mexico party platforms must supply all seven numeric axes within -100..100');

const mexicoPlaces = placesData.MEXICO;
const mexicoRegions = eventVariablesData.countrySpecific?.MEXICO?.region ?? [];
const mexicoCities = eventVariablesData.countrySpecific?.MEXICO?.city ?? [];
assert(Array.isArray(mexicoPlaces) && mexicoPlaces.length >= 5 && mexicoPlaces.length <= 7,
  'Mexico should have 5-7 curated places, found ' + (Array.isArray(mexicoPlaces) ? mexicoPlaces.length : typeof mexicoPlaces));
assert(new Set(mexicoPlaces.map(place => place.id)).size === mexicoPlaces.length
  && new Set(mexicoPlaces.map(place => place.city)).size === mexicoPlaces.length,
  'Mexico places need unique ids and cities');
assert(mexicoPlaces.every(place => typeof place.region === 'string' && place.region.trim()
  && mexicoRegions.includes(place.region)),
  'every Mexico place needs a region from the Mexico event-variable region bank');
assert(mexicoPlaces.every(place => mexicoCities.includes(place.city)),
  'every Mexico place city must exist in the Mexico city bank');
assert(mexicoPlaces.every(place => Array.isArray(place.tags) && place.tags.length > 0),
  'every Mexico place needs at least one place tag');
assert(mexicoPlaces.every(place => Array.isArray(place.blocs) && place.blocs.length > 0
  && place.blocs.every(id => countryBlocIds.includes(id))),
  'every Mexico place needs valid bloc links');
const veracruzPlace = mexicoPlaces.find(place => place.id === 'veracruz');
assert(veracruzPlace?.region === 'the Gulf Coast' && mexicoRegions.includes('the Gulf Coast'),
  'Veracruz should have the Gulf Coast region in both places and event variables');
assert(new Set(mexicoPlaces.flatMap(place => place.blocs)).size === BLOC_IDS.length,
  'Mexico curated places should cover all five country blocs');
const districtIds = new Set();
const stateCounts = Object.fromEntries(Object.keys(STATE_COUNTS).map(name => [name, 0]));
const circCounts = Object.fromEntries(Object.keys(CIRCUMSCRIPTIONS).map(name => [name, 0]));
const circStates = Object.fromEntries(Object.keys(CIRCUMSCRIPTIONS).map(name => [name, new Set()]));
let totalWeight = 0;
let weightedBlocs = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  const ref = referenceById.get(district.id);
  assert(ref, 'district missing from reference: ' + district.id);
  const expectedName = ref.state + ' ' + ref.district + ' — ' + ref.head;
  assert(district.name === expectedName, district.id + ' name mismatch: ' + district.name);
  assert(district.weight === ref.weight && Number.isInteger(district.weight) && district.weight > 0,
    district.id + ' weight mismatch');
  assert(district.nation === ref.state, district.id + ' state mismatch');
  assert(district.region === 'Circunscripción ' + ref.circumscription, district.id + ' circumscription mismatch');
  assert(district.nation in STATE_COUNTS, district.id + ' unknown state ' + district.nation);
  assert(district.region in CIRCUMSCRIPTIONS, district.id + ' unknown circumscription ' + district.region);
  assert(CIRCUMSCRIPTIONS[district.region].states.includes(district.nation),
    district.id + ' state is not a member of its circumscription');
  stateCounts[district.nation] += 1;
  circCounts[district.region] += 1;
  circStates[district.region].add(district.nation);
  totalWeight += district.weight;
  const blocIds = Object.keys(district.blocs ?? {});
  assert(blocIds.length === 5 && BLOC_IDS.every(id => blocIds.includes(id)),
    district.id + ' must list all five Mexico blocs');
  let blocSum = 0;
  for (const [id, value] of Object.entries(district.blocs)) {
    assert(BLOC_IDS.includes(id), district.id + ' unknown bloc ' + id);
    assert(Number.isFinite(value) && value > 0, district.id + ' non-positive bloc ' + id);
    blocSum += value;
    weightedBlocs[id] += value * district.weight;
  }
  assert(Math.abs(blocSum - 1) < 0.01, district.id + ' bloc shares sum to ' + blocSum);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.includes('L') && district.path.length > 20, district.id + ' invalid SVG path');
  assert(Array.isArray(district.label) && district.label.length === 2, district.id + ' invalid label');
  const [lx, ly] = district.label;
  assert(Number.isFinite(lx) && Number.isFinite(ly) && lx > 0 && lx < 1000 && ly > 0 && ly < 700,
    district.id + ' label outside 1000x700 canvas');
  // Every path coordinate must stay inside the shared north-up viewBox.
  const nums = district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? [];
  assert(nums.length >= 6 && nums.length % 2 === 0, district.id + ' path has too few coordinates');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    assert(x >= 0 && x <= 1000 && y >= 0 && y <= 700, district.id + ' path coordinate outside canvas: ' + x + ',' + y);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  assert(maxX - minX > 0.2 && maxY - minY > 0.2, district.id + ' degenerate path bounds');
}
assert(districtIds.size === 300 && referenceById.size === 300, 'district and reference coverage must be 300');
assert(totalWeight === 98214289, 'district weights should equal the 2024 nominal list total, got ' + totalWeight);
for (const [state, expected] of Object.entries(STATE_COUNTS)) {
  assert(stateCounts[state] === expected, state + ' expected ' + expected + ' districts, got ' + stateCounts[state]);
}
for (const [name, info] of Object.entries(CIRCUMSCRIPTIONS)) {
  assert(circCounts[name] === info.districts, name + ' expected ' + info.districts + ' districts, got ' + circCounts[name]);
  assert(circStates[name].size === info.states.length && info.states.every(state => circStates[name].has(state)),
    name + ' state composition mismatch');
}
for (const id of BLOC_IDS) {
  const share = weightedBlocs[id] / totalWeight;
  assert(share > 0.05 && share < 0.5, 'national weighted ' + id + ' share implausible: ' + share.toFixed(3));
}
assert(weightedBlocs.morena_populists / totalWeight > weightedBlocs.catholic_conservatives / totalWeight,
  '2024-derived profile should keep Morena-leaning bloc largest');
assert(weightedBlocs.catholic_conservatives / totalWeight > weightedBlocs.informal_working_poor / totalWeight,
  '2024-derived profile should keep conservative bloc above informal-poor bloc');

const groupIds = new Set();
const covered = new Set();
let prSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.name in CIRCUMSCRIPTIONS, 'unexpected group name ' + group.name);
  assert(group.seats === 40, group.name + ' must have 40 PR seats, found ' + group.seats);
  assert(group.allocation === 'hare-largest-remainder', group.name + ' should use Hare largest remainder');
  assert(Array.isArray(group.districtIds) && group.districtIds.length === CIRCUMSCRIPTIONS[group.name].districts,
    group.name + ' district count mismatch');
  for (const id of group.districtIds) {
    assert(districtIds.has(id), group.name + ' references unknown district ' + id);
    assert(!covered.has(id), 'district belongs to multiple groups: ' + id);
    covered.add(id);
    const d = config.districts.find(entry => entry.id === id);
    assert(d && d.region === group.name, id + ' region must equal its group name');
  }
  prSeats += group.seats;
}
assert(prSeats === 200, 'PR seats total ' + prSeats + ', expected 200');
assert(covered.size === 300 && config.districts.every(d => covered.has(d.id)),
  'every district must belong to exactly one circumscription');

// Map orientation: north up, west left (SVG y grows down).
const byId = id => config.districts.find(d => d.id === id);
assert(byId('mx-02-01') && byId('mx-07-01') && byId('mx-31-01') && byId('mx-26-01') && byId('mx-23-01'),
  'expected reference districts missing');
assert(byId('mx-02-01').label[1] < byId('mx-07-01').label[1], 'map upside down: Baja California above Chiapas');
assert(byId('mx-02-01').label[1] < byId('mx-31-01').label[1], 'map upside down: Baja California above Yucatán');
assert(byId('mx-08-01').label[1] < byId('mx-20-01').label[1], 'map upside down: Chihuahua above Oaxaca');
assert(byId('mx-02-01').label[0] < byId('mx-31-01').label[0], 'map mirrored: Baja California should be west of Yucatán');
assert(byId('mx-26-01').label[0] < byId('mx-23-01').label[0], 'map mirrored: Sonora should be west of Quintana Roo');
assert(byId('mx-15-01').label[1] < byId('mx-07-01').label[1], 'map upside down: State of Mexico above Chiapas');
assert(byId('mx-01-01').name.includes('Jesús María') && byId('mx-15-01').name.includes('Jilotepec'),
  'expected official district head names');

// ---- National PR pool helper fixtures ----

// Official 2024 Cómputos Distritales party votes (PRD below the 3% barrier) and
// the INE's effective-affiliation district-win counts used for the cap check.
// Source: INE/CG2129/2024 as revised after TEPJF SUP-REC-3505/2024; the final
// 2024 allocation gave PAN 40, PRI 26, PVEM 20, PT 13, MC 26 and Morena 75 PR
// seats (200 total). Effective MR counts sum to 298 because PRD and one
// independent also won districts; totalMrSeats stays at 300.
const VOTES_2024 = {
  1: 10046629, 2: 6622242, 3: 4992286, 4: 3253564, 5: 6495521, 6: 24277957, 7: 1449176,
};
const MR_2024_EFFECTIVE = { 1: 31, 2: 10, 3: 40, 4: 34, 5: 1, 6: 182 };
const official2024 = allocateNationalPrSeats(VOTES_2024, MR_2024_EFFECTIVE, [1, 2, 3, 4, 5, 6, 7], {
  thresholdPercent: 3, maxTotalSeats: 300, maxOverrepresentationPoints: 8,
  totalMrSeats: 300, prSeats: 200,
});
assert(!official2024.eligible.includes(7), 'PRD (2.53%) must be excluded by the 3% threshold');
assert(official2024.capped.length === 1 && official2024.capped[0] === 6, 'only Morena should hit a cap in 2024');
assert(official2024.nationalPr['6'] === 75, 'Morena 2024 PR should cap at 75, got ' + official2024.nationalPr['6']);
assert(official2024.nationalPr['1'] === 40, 'PAN 2024 PR should be 40');
assert(official2024.nationalPr['2'] === 26, 'PRI 2024 PR should be 26');
assert(official2024.nationalPr['3'] === 20, 'PVEM 2024 PR should be 20');
assert(official2024.nationalPr['4'] === 13, 'PT 2024 PR should be 13');
assert(official2024.nationalPr['5'] === 26, 'MC 2024 PR should be 26');
assert(official2024.nationalPr['7'] === undefined, 'below-threshold PRD must receive no PR seats');
assert(Object.values(official2024.nationalPr).reduce((sum, n) => sum + n, 0) === 200,
  '2024 national PR allocation must fill 200 seats');
assert(182 + 75 === 257 && 257 <= Math.floor(500 * (24277957 / 55688199 + 0.08) + 1e-9),
  'Morena 2024 total must respect the 8-point cap (257)');

// Inclusive 3% threshold on valid votes.
const atThreshold = allocateNationalPrSeats({ 1: 300, 2: 9700 }, {}, [1, 2], {
  thresholdPercent: 3, totalMrSeats: 0, prSeats: 100,
});
assert(atThreshold.eligible.includes(1), 'exactly 3% of valid votes must qualify');
assert(atThreshold.nationalPr['1'] === 3 && atThreshold.nationalPr['2'] === 97,
  'exactly-3% fixture should allocate 3-97 seats');
const belowThreshold = allocateNationalPrSeats({ 1: 299.9, 2: 9700.1 }, {}, [1, 2], {
  thresholdPercent: 3, totalMrSeats: 0, prSeats: 100,
});
assert(!belowThreshold.eligible.includes(1), 'below 3% must be excluded');
assert(belowThreshold.nationalPr['1'] === undefined && belowThreshold.nationalPr['2'] === 100,
  'below-threshold party must win no PR seats and be excluded from the allocation pool');

// 300-seat absolute cap.
const cap300 = allocateNationalPrSeats({ 1: 600, 2: 400 }, { 1: 280, 2: 20 }, [1, 2], {
  thresholdPercent: 0, maxTotalSeats: 300, maxOverrepresentationPoints: 8,
  totalMrSeats: 300, prSeats: 200,
});
assert(cap300.nationalPr['1'] === 20 && cap300.nationalPr['2'] === 180,
  '300-seat cap fixture expected PR 20-180, got ' + JSON.stringify(cap300.nationalPr));

// 8-point overrepresentation cap, with excess re-apportioned by natural quota.
const cap8 = allocateNationalPrSeats({ 1: 400, 2: 350, 3: 250 }, { 1: 180, 2: 80, 3: 40 }, [1, 2, 3], {
  thresholdPercent: 0, maxTotalSeats: 300, maxOverrepresentationPoints: 8,
  totalMrSeats: 300, prSeats: 200,
});
assert(cap8.nationalPr['1'] === 60 && cap8.nationalPr['2'] === 82 && cap8.nationalPr['3'] === 58,
  '8-point cap fixture expected 60-82-58, got ' + JSON.stringify(cap8.nationalPr));
assert(cap8.capped.length === 1 && cap8.capped[0] === 1, 'only party 1 should be capped in the 8-point fixture');

// Exception: district wins alone already exceed vote share + 8 points.
const exception = allocateNationalPrSeats({ 1: 300, 2: 700 }, { 1: 200, 2: 100 }, [1, 2], {
  thresholdPercent: 0, maxTotalSeats: 300, maxOverrepresentationPoints: 8,
  totalMrSeats: 300, prSeats: 200,
});
assert(exception.nationalPr['1'] === 60 && exception.nationalPr['2'] === 140,
  'MR exception fixture should leave PR 60-140, got ' + JSON.stringify(exception.nationalPr));
assert(exception.capped.length === 0, 'party 1 must be exempt from the 8-point cap when district wins exceed it');

// Boundary: MR percentage exactly equals vote share + 8 points -> cap applies.
const boundary = allocateNationalPrSeats({ 1: 300, 2: 400, 3: 300 }, { 1: 190, 2: 80, 3: 30 }, [1, 2, 3], {
  thresholdPercent: 0, maxTotalSeats: 300, maxOverrepresentationPoints: 8,
  totalMrSeats: 300, prSeats: 200,
});
assert(boundary.nationalPr['1'] === undefined, 'party exactly on the 8-point boundary must be capped to zero PR seats');
assert(boundary.nationalPr['2'] === 114 && boundary.nationalPr['3'] === 86,
  'boundary redistribution expected 114-86, got ' + JSON.stringify(boundary.nationalPr));

// Two successive capped parties.
const doubleCap = allocateNationalPrSeats(
  { 1: 400, 2: 300, 3: 150, 4: 150 },
  { 1: 175, 2: 125, 3: 0, 4: 0 },
  [1, 2, 3, 4],
  { thresholdPercent: 0, maxTotalSeats: 300, maxOverrepresentationPoints: 8, totalMrSeats: 300, prSeats: 200 },
);
assert(doubleCap.capped.includes(1) && doubleCap.capped.includes(2), 'both over-represented parties must be capped');
assert(doubleCap.nationalPr['1'] === 65 && doubleCap.nationalPr['2'] === 65
  && doubleCap.nationalPr['3'] === 35 && doubleCap.nationalPr['4'] === 35,
  'double-cap fixture expected 65-65-35-35, got ' + JSON.stringify(doubleCap.nationalPr));

// If every party misses the threshold, the defensive fallback fills seats from
// positive-vote parties (the game chamber is never left with zero PR seats).
const fallback = allocateNationalPrSeats({ 1: 40, 2: 30, 3: 30 }, {}, [1, 2, 3], {
  thresholdPercent: 60, totalMrSeats: 0, prSeats: 5,
});
assert(fallback.eligible.length === 3, 'all-miss fallback should admit positive-vote parties');
assert(Object.values(fallback.nationalPr).reduce((sum, n) => sum + n, 0) === 5,
  'all-miss fallback must still allocate all 5 seats');
const empty = allocateNationalPrSeats({}, {}, [1, 2], {
  thresholdPercent: 3, totalMrSeats: 0, prSeats: 5,
});
assert(Object.keys(empty.nationalPr).length === 0, 'zero-vote national PR must allocate no seats');

// ---- Parallel-mixed national-pool geographic distribution ----
const smallConfig = {
  mapKind: 'synthetic',
  modes: ['national-pr', 'parallel-mixed'],
  parallelMixed: {
    nationalPr: true, thresholdPercent: 3, maxTotalSeats: 6, maxOverrepresentationPoints: 8,
  },
  districts: [
    { id: 'a', name: 'A', weight: 1, region: 'G1', blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, region: 'G1', blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'c', name: 'C', weight: 1, region: 'G2', blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'd', name: 'D', weight: 1, region: 'G2', blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
  ],
  groups: [
    { id: 'g1', name: 'G1', districtIds: ['a', 'b'], seats: 5, allocation: 'hare-largest-remainder' },
    { id: 'g2', name: 'G2', districtIds: ['c', 'd'], seats: 3, allocation: 'hare-largest-remainder' },
  ],
};
const smallResult = allocateDistrictSeats('parallel-mixed', smallConfig, [
  { districtId: 'a', votes: { 1: 50, 2: 30, 3: 20 } },
  { districtId: 'b', votes: { 1: 50, 2: 30, 3: 20 } },
  { districtId: 'c', votes: { 1: 25, 2: 55, 3: 20 } },
  { districtId: 'd', votes: { 1: 25, 2: 55, 3: 20 } },
], [1, 2, 3]);
assert(smallResult.totalSeats === 12, 'small national parallel config should total 12 seats');
assert(smallResult.districts.length === 4 && smallResult.groups.length === 2, 'small result shape mismatch');
assert(smallResult.seatsByParty['1'] === 5 && smallResult.seatsByParty['2'] === 5 && smallResult.seatsByParty['3'] === 2,
  'small fixture district 2-2 + PR 3-3-2 should yield 5-5-2, got ' + JSON.stringify(smallResult.seatsByParty));
const smallG1 = smallResult.groups.find(g => g.groupId === 'g1');
const smallG2 = smallResult.groups.find(g => g.groupId === 'g2');
assert(smallG1 && smallG1.seats['1'] === 2 && smallG1.seats['2'] === 1 && smallG1.seats['3'] === 2,
  'small G1 expected 2-1-2, got ' + JSON.stringify(smallG1?.seats));
assert(smallG2 && smallG2.seats['1'] === 1 && smallG2.seats['2'] === 2 && (smallG2.seats['3'] ?? 0) === 0,
  'small G2 expected 1-2-0, got ' + JSON.stringify(smallG2?.seats));
for (const group of smallResult.groups) {
  const def = smallConfig.groups.find(g => g.id === group.groupId);
  assert(Object.values(group.seats).reduce((sum, n) => sum + n, 0) === def.seats,
    group.groupId + ' must total ' + def.seats + ' seats');
}

// ---- Mexico config full-chamber fixtures ----
const mexicoIds = [1, 2, 3];

// Uniform vote: party 1 sweeps 300 districts, hits the 300-seat ceiling, and
// receives no PR seats; parties 2 and 3 split the 200-seat PR pool 117-83.
const uniformResult = allocateDistrictSeats('parallel-mixed', config,
  config.districts.map(d => ({ districtId: d.id, votes: { 1: 4000, 2: 3500, 3: 2500 } })),
  mexicoIds);
assert(uniformResult.totalSeats === 500, 'Mexico result totalSeats must be 500');
assert(uniformResult.districts.length === 300 && uniformResult.groups.length === 5, 'Mexico result shape mismatch');
assert(uniformResult.districts.every(d => d.winners.length === 1 && d.winners[0] === 1 && d.seats['1'] === 1),
  'uniform fixture should elect party 1 in all 300 districts');
assert(uniformResult.seatsByParty['1'] === 300, 'party 1 should be capped at 300 total seats, got '
  + uniformResult.seatsByParty['1']);
assert(uniformResult.seatsByParty['2'] === 117 && uniformResult.seatsByParty['3'] === 83,
  'PR 117-83 expected, got ' + JSON.stringify(uniformResult.seatsByParty));
assert(Object.values(uniformResult.seatsByParty).reduce((sum, n) => sum + n, 0) === 500,
  'uniform Mexico result must sum to 500 seats');
let groupPrTotal = 0;
for (const group of uniformResult.groups) {
  const total = Object.values(group.seats).reduce((sum, n) => sum + n, 0);
  assert(total === 40, group.groupId + ' must award 40 PR seats, got ' + total);
  assert(!group.seats['1'], 'capped party 1 must receive no PR seats in ' + group.groupId);
  groupPrTotal += total;
}
assert(groupPrTotal === 200, 'Mexico PR groups must total 200 seats');

// Split districts: party 1 wins 200 districts, party 2 wins 100. Party 1 is
// capped at 223 total seats (43.67% -> 8 points above its 36.67% vote share),
// leaving 23 PR seats distributed across circumscriptions; parties 2 and 3
// split the other 177 (93-84).
const splitResult = allocateDistrictSeats('parallel-mixed', config,
  config.districts.map((d, index) => ({
    districtId: d.id,
    votes: index < 200 ? { 1: 4000, 2: 3000, 3: 3000 } : { 1: 3000, 2: 4000, 3: 3000 },
  })),
  mexicoIds);
assert(splitResult.districts.filter(d => d.winners[0] === 1).length === 200, 'split fixture MR wins for party 1 mismatch');
assert(splitResult.districts.filter(d => d.winners[0] === 2).length === 100, 'split fixture MR wins for party 2 mismatch');
assert(splitResult.seatsByParty['1'] === 223, 'split fixture party 1 total should be 223, got ' + splitResult.seatsByParty['1']);
assert(splitResult.seatsByParty['2'] === 193, 'split fixture party 2 total should be 193, got ' + splitResult.seatsByParty['2']);
assert(splitResult.seatsByParty['3'] === 84, 'split fixture party 3 total should be 84, got ' + splitResult.seatsByParty['3']);
assert(Object.values(splitResult.seatsByParty).reduce((sum, n) => sum + n, 0) === 500,
  'split fixture must sum to 500 seats');
let splitPr1 = 0;
let splitPr2 = 0;
let splitPr3 = 0;
for (const group of splitResult.groups) {
  const total = Object.values(group.seats).reduce((sum, n) => sum + n, 0);
  assert(total === 40, 'split fixture ' + group.groupId + ' must award 40 seats, got ' + total);
  splitPr1 += group.seats['1'] ?? 0;
  splitPr2 += group.seats['2'] ?? 0;
  splitPr3 += group.seats['3'] ?? 0;
}
assert(splitPr1 === 23 && splitPr2 === 93 && splitPr3 === 84,
  'split fixture PR totals should be 23-93-84, got ' + splitPr1 + '-' + splitPr2 + '-' + splitPr3);

// Below-threshold party: 2.9% of valid votes wins zero PR seats and is excluded
// from the PR pool even though it contests every district.
const belowResult = allocateDistrictSeats('parallel-mixed', config,
  config.districts.map(d => ({ districtId: d.id, votes: { 1: 3890, 2: 3300, 3: 2520, 4: 290 } })),
  [1, 2, 3, 4]);
assert(belowResult.seatsByParty['1'] === 300, 'below-threshold fixture: party 1 should keep 300 MR seats');
assert((belowResult.seatsByParty['4'] ?? 0) === 0, '2.9% party must win zero seats in this fixture');
assert(belowResult.seatsByParty['2'] === 113 && belowResult.seatsByParty['3'] === 87,
  'below-threshold pool expected 113-87, got ' + JSON.stringify(belowResult.seatsByParty));
assert(Object.values(belowResult.seatsByParty).reduce((sum, n) => sum + n, 0) === 500,
  'below-threshold fixture must still sum to 500 seats');

// Zero votes: no seats anywhere, but chamber size remains 500.
const zeroResult = allocateDistrictSeats('parallel-mixed', config,
  config.districts.map(d => ({ districtId: d.id, votes: {} })), mexicoIds);
assert(zeroResult.totalSeats === 500, 'zero-vote Mexico election should still report 500 seats');
assert(Object.values(zeroResult.seatsByParty).reduce((sum, n) => sum + n, 0) === 0,
  'zero-vote Mexico election must award no seats');
assert(zeroResult.districts.every(d => d.winners.length === 0), 'zero-vote districts must have no winner');
assert(zeroResult.groups.every(g => Object.values(g.seats).reduce((sum, n) => sum + n, 0) === 0),
  'zero-vote PR groups must award no seats');

// ---- Save normalization round-trip and corruption rejection ----
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'President' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'MEXICO', phase: 'campaign', totalPolls: 10, currentPoll: 10, countryData,
  candidates: [
    candidate(1, 'Alpha', { is_player: true }),
    candidate(2, 'Beta'),
    candidate(3, 'Gamma'),
  ],
  playerCandidate: candidate(1, 'Alpha', { is_player: true }),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: splitResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Mexico parallel-mixed save should normalize');
assert(normalized.electoralSystem?.mode === 'parallel-mixed', 'parallel-mixed mode must survive save normalization');
assert(normalized.districtResults?.mode === 'parallel-mixed', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 500, 'save districtResults totalSeats should be 500');
assert(normalized.districtResults?.districts.length === 300, 'save should keep 300 district results');
assert(normalized.districtResults?.groups.length === 5, 'save should keep 5 circumscription results');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(splitResult.seatsByParty),
  'save should preserve 500-seat totals');
const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...wrongTotal.districtResults, totalSeats: 465 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  '500-seat Mexico save must reject a 465-seat total (old 300-seat reform is not in force)');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = missingGroup.districtResults.groups.slice(0, 4);
assert(normalizeGameState(missingGroup)?.districtResults === undefined,
  'Mexico save missing a circumscription must be rejected');
const badGroupTotal = structuredClone(rawSave);
const firstGroup = badGroupTotal.districtResults.groups[0];
const firstSeatKey = Object.keys(firstGroup.seats).find(key => firstGroup.seats[key] > 0);
firstGroup.seats[firstSeatKey] -= 1;
if (firstGroup.seats[firstSeatKey] === 0) delete firstGroup.seats[firstSeatKey];
assert(normalizeGameState(badGroupTotal)?.districtResults === undefined,
  'Mexico save whose circumscription does not sum to 40 must be rejected');
const badPartySum = structuredClone(rawSave);
badPartySum.districtResults.seatsByParty = { 1: 499 };
assert(normalizeGameState(badPartySum)?.districtResults === undefined,
  'Mexico save with inconsistent seatsByParty total must be rejected');

// ---- Atlas, mandate helpers and Declaration Night reveal ----
const state = normalized;
state.pollResults = state.candidates.map((c, index) => ({
  candidate: c,
  votes: 300 - index * 50,
  percentage: (3 - index) * 20,
  seats: splitResult.seatsByParty[String(c.id)] ?? 0,
}));
state.initialPollResults = Object.fromEntries(state.pollResults.map(r => [r.candidate.party, r.percentage]));
state.previousPollResults = { ...state.initialPollResults };
const model = buildAtlasModel(state);
assert(model, 'Atlas model should build for Mexico parallel-mixed results');
assert(model.isParallelMixed && model.isFptp && !model.nationalList && !model.mixedMember,
  'Atlas flags should identify national-pool parallel mixed');
assert(model.totalSeats === 500 && model.majoritySeats === 251,
  'Atlas majority should be 251 of 500, got ' + model.majoritySeats + ' of ' + model.totalSeats);
assert(model.regions.length === 5, 'Atlas should expose 5 circumscriptions, found ' + model.regions.length);
assert(model.nations.length === 32, 'Atlas should expose 32 states, found ' + model.nations.length);
assert(model.regions.every(region => region.totalSeats === region.members.length + 40),
  'each circumscription total should equal its district winners plus 40 PR seats');
assert(model.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 500,
  'circumscription aggregates should total 500 seats');
const region1 = model.regions.find(region => region.name === 'Circunscripción 1');
const region3 = model.regions.find(region => region.name === 'Circunscripción 3');
const region5 = model.regions.find(region => region.name === 'Circunscripción 5');
assert(region1 && region1.members.length === 61 && region1.totalSeats === 101,
  'Circunscripción 1 should have 61 districts and 101 total seats');
assert(region3 && region3.members.length === 60 && region3.totalSeats === 100,
  'Circunscripción 3 should have 60 districts and 100 total seats');
assert(region5 && region5.members.length === 59 && region5.totalSeats === 99,
  'Circunscripción 5 should have 59 districts and 99 total seats');
assert(model.nations.every(nation => nation.totalSeats === nation.members.length),
  'state aggregates should show district winners only (no PR seats)');
assert(model.nationMap.get('Aguascalientes')?.totalSeats === 3, 'Aguascalientes should aggregate 3 district seats');
assert(model.nationMap.get('State of Mexico')?.totalSeats === 40, 'State of Mexico should aggregate 40 district seats');
assert(model.nationMap.get('Mexico City')?.totalSeats === 22, 'Mexico City should aggregate 22 district seats');
assert(model.districtMap.size === 300, 'Atlas should expose 300 district units');
const sampleDistrict = model.districtMap.get('mx-01-01');
assert(sampleDistrict && sampleDistrict.winnerId && sampleDistrict.groupName === 'Circunscripción 2',
  'sample district should carry its circumscription group');
assert(sampleDistrict.groupSeats
  && Object.values(sampleDistrict.groupSeats).reduce((sum, n) => sum + n, 0) === 40,
  'sample district should show the 40-seat PR allocation of its circumscription');
assert(model.unitWords.district.label === 'Districts'
  && model.unitWords.region.label === 'Circumscriptions'
  && model.unitWords.nation.label === 'States', 'Mexico Atlas unit words mismatch');
assert(model.prRegionNoun === 'PR circumscription', 'Mexico PR tier noun should be PR circumscription');
assert(model.seatAllocationLevel === 'region', 'Mexico seat allocation table should be labelled by circumscription');
assert(model.parties.find(p => p.key === '1').seats === 223, 'Atlas party 1 seat total should be 223');
assert(Math.abs(mandateShareForCandidate(state.pollResults, 'Alpha') - 44.6) < 0.01,
  'Alpha mandate share should be 223/500 = 44.6%');
assert(Math.abs(mandateShareForParties(state.pollResults, ['Beta', 'Gamma']) - 55.4) < 0.01,
  'Beta+Gamma mandate share should be 277/500 = 55.4%');
const seatScores = mandateScores(state.pollResults);
assert(Math.abs(seatScores.Alpha - 44.6) < 0.01 && Math.abs(seatScores.Beta - 38.6) < 0.01,
  'mandateScores should use seat shares');
assert(sortResultsByMandate(state.pollResults)[0].candidate.party === 'Alpha',
  'seat-based poll ordering should put 223-seat Alpha first');
const reveal = buildAtlasRevealPlan(model);
assert(reveal, 'Declaration Night reveal plan should build for Mexico');
assert(reveal.steps.length === 305, 'reveal should have 300 district steps + 5 PR steps, got ' + reveal.steps.length);
assert(reveal.steps.slice(0, 300).every(step => step.districtIds.length === 1 && step.seatsCount === 1),
  'first 300 reveal steps should declare one district seat each');
assert(reveal.steps.slice(300).every(step => step.districtIds.length === 0 && step.seatsCount === 40),
  'last 5 reveal steps should declare one 40-seat PR circumscription each');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 500,
  'reveal plan should declare 500 seats in total');
assert(reveal.totalSeats === 500 && reveal.districtOrder.length === 300,
  'reveal plan totalSeats/districtOrder mismatch');

// ---- Presidential election: single-round national plurality ----
assert(supportsPresidentialCampaign('MEXICO'), 'Mexico should offer the presidential campaign type');
assert(presidentialSystemForCountry('MEXICO') === 'plurality', 'Mexico should use plurality');
assert(presidentialSystemLabel('MEXICO') === 'Single-round national vote · plurality',
  'Mexico presidential label should be single-round plurality, got ' + presidentialSystemLabel('MEXICO'));
assert(presidentialCampaignSummary('MEXICO').includes('Single-round')
  && !presidentialCampaignSummary('MEXICO').includes('Two-round'),
  'Mexico presidential summary should describe single-round voting');
assert(presidentialCampaignCardDescription('MEXICO').includes('single nationwide vote')
  && !presidentialCampaignCardDescription('MEXICO').includes('two-round'),
  'Mexico presidential card should describe one nationwide vote');
assert(presidentialCampaignExplainer('MEXICO').includes('no runoff')
  && !presidentialCampaignExplainer('MEXICO').includes('two-round'),
  'Mexico presidential explainer should state there is no runoff');
assert(config.presidentialUnit === 'nation', 'Mexico presidential units must be keyed by state (nation)');
assert(config.presidentialUnitLabels?.one === 'state' && config.presidentialUnitLabels?.many === 'states',
  'Mexico presidential unit labels must be state/states');

const presWeights = presidentialRegionWeights('MEXICO');
assert(presWeights, 'Mexico presidential state weights should resolve');
const presStateKeys = Object.keys(presWeights).sort();
assert(presStateKeys.length === 32 && Object.keys(STATE_COUNTS).every(state => presStateKeys.includes(state)),
  'Mexico presidential weights should cover all 32 states');
const presWeightSum = presStateKeys.reduce((sum, state) => sum + presWeights[state], 0);
assert(Math.abs(presWeightSum - 1) < 1e-9, 'Mexico presidential weights should sum to 1, got ' + presWeightSum);

const presParties = ['MORENA', 'PAN', 'PRI', "Citizens' Movement"];
const presRows = [
  { candidateId: 1, party: presParties[0], leader: 'Ana Ruiz', colour: '#9e5353', isPlayer: true, votes: 4600000, percentage: 36 },
  { candidateId: 2, party: presParties[1], leader: 'Luis Vega', colour: '#2563eb', isPlayer: false, votes: 4350000, percentage: 34 },
  { candidateId: 3, party: presParties[2], leader: 'Marta Sol', colour: '#0d9488', isPlayer: false, votes: 2550000, percentage: 20 },
  { candidateId: 4, party: presParties[3], leader: 'Jorge Nava', colour: '#ea580c', isPlayer: false, votes: 1300000, percentage: 10 },
];
const presPollResults = presRows.map(row => ({
  candidate: {
    id: row.candidateId, name: row.leader, party: row.party, colour: row.colour, is_player: row.isPlayer,
  },
  votes: row.votes,
  percentage: row.percentage,
}));
const presBlocSupport = [
  [34, 24, 25, 17],
  [22, 48, 20, 10],
  [28, 34, 26, 12],
  [36, 26, 18, 20],
  [46, 18, 14, 22],
];
const presBlocStats = (countriesData.MEXICO.blocs ?? []).map((bloc, index) => ({
  blocId: bloc.id,
  blocName: bloc.id,
  week: 1,
  weight: bloc.weight,
  size: 1000,
  percentages: Object.fromEntries(presParties.map((party, partyIndex) => [
    party,
    presBlocSupport[index % presBlocSupport.length][partyIndex],
  ])),
  leadingParty: presParties[0],
  leadingPercentage: 34,
  turnout: 0.9,
  expectedVoters: 1000,
  actualVoters: 900,
  electorate: 1000,
}));
assert(presBlocStats.length === 5, 'Mexico presidential fixture should use the five country blocs');

const presProjection = projectPresidentialRegions('MEXICO', presBlocStats, presRows);
assert(presProjection, 'Mexico presidential projection should resolve');
const presStates = Object.keys(presProjection.leaders).sort();
assert(presStates.length === 32 && Object.keys(STATE_COUNTS).every(state => presStates.includes(state)),
  'Mexico presidential projection should have all 32 state units, got ' + presStates.length);
const presProfiles = new Set(presStates.map(state => Object.values(presProjection.shares[state])
  .map(value => value.toFixed(1)).join('/')));
assert(presProfiles.size > 1, 'Mexico state projections should vary by local bloc composition');
assert(new Set(Object.values(presProjection.leaders)).size > 1,
  'Mexico state projection should produce more than one state leader');
for (const state of presStates) {
  const shares = presProjection.shares[state];
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    'Mexico state ' + state + ' has an invalid projected share');
  const shareSum = values.reduce((sum, value) => sum + value, 0);
  assert(Math.abs(shareSum - 100) < 0.01,
    'Mexico state ' + state + ' shares should sum to 100, got ' + shareSum);
  let bestId = presRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of presRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(presProjection.leaders[state] === bestId,
    'Mexico state ' + state + ' leader should match its top projected share');
}
for (const row of presRows) {
  let aggregated = 0;
  for (const state of presStates) {
    aggregated += (presWeights[state] ?? 0) * (presProjection.shares[state]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'Mexico weighted state projection for ' + row.party + ' should match national ' + row.percentage
      + ', got ' + aggregated.toFixed(3));
}

const presUnits = presidentialMapUnits(config, presProjection);
assert(presUnits.length === 32, 'Mexico map should expose 32 state units, got ' + presUnits.length);
assert(presUnits.every(unit => unit.key in STATE_COUNTS && unit.name === unit.key),
  'Mexico map units should be the 32 states with matching labels');
const presUnitNames = presUnits.map(unit => unit.name);
assert(JSON.stringify(presUnitNames) === JSON.stringify([...presUnitNames].sort((a, b) => a.localeCompare(b))),
  'Mexico map units should be sorted by state name');
for (const district of config.districts) {
  const key = presidentialDistrictUnitKey(district, config);
  assert(key === district.nation && key in STATE_COUNTS,
    'Mexico district ' + district.id + ' should route to its state');
  assert(presidentialMapUnitKey(district, presProjection, config) === district.nation,
    'Mexico map routing failed for ' + district.id);
  assert(presidentialMapUnitLabel(config, district.nation) === district.nation,
    'Mexico map label failed for ' + district.id);
}

const presPlan = buildPresidentialRevealPlan(config, presProjection);
assert(presPlan, 'Mexico presidential Declaration Night plan should build');
assert(presPlan.steps.length === 32 && presPlan.regionOrder.length === 32,
  'Mexico Declaration Night should have 32 state steps, got ' + presPlan.steps.length);
assert(new Set(presPlan.regionOrder).size === 32 && presPlan.regionOrder.every(state => state in STATE_COUNTS),
  'Mexico Declaration Night steps should cover each of the 32 states once');
assert(presPlan.steps.every((step, index) => index === 0 || step.atMs >= presPlan.steps[index - 1].atMs),
  'Mexico Declaration Night state steps should be chronological');
assert(presPlan.totalMs === presPlan.steps[31].atMs && presPlan.lastRegion === presPlan.regionOrder[31],
  'Mexico Declaration Night total/last state mismatch');

const presFinalized = finalizePresidentialElection({
  country: 'MEXICO',
  results: presPollResults,
  blocStats: presBlocStats,
  votingData: [],
  countryData: countriesData.MEXICO,
  candidates: presPollResults.map(row => row.candidate),
  pollNumber: 10,
});
assert(presFinalized, 'Mexico presidential finalize should return a result');
assert(presFinalized.system === 'plurality', 'Mexico result should record the plurality system');
assert(presFinalized.runoff === false, 'Mexico plurality must not schedule a runoff');
assert(presFinalized.secondRound === undefined, 'Mexico plurality must not include a second round');
assert(presFinalized.finalistIds === undefined, 'Mexico plurality must not record runoff finalists');
assert(presFinalized.firstRound.round === 1 && presFinalized.firstRound.results.length === 4,
  'Mexico first round should retain all four candidates');
const presFirstSorted = [...presFinalized.firstRound.results].sort((a, b) =>
  b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
assert(presFirstSorted[0].candidateId === 1 && presFinalized.winnerId === 1,
  'Mexico winner should be the first-place candidate, got ' + presFinalized.winnerId);
assert(presFirstSorted[0].percentage < 50 && presFirstSorted[0].percentage === 36
  && presFirstSorted[0].votes === 4600000,
  'Mexico winner must be elected with the most votes below 50%');
assert(presFirstSorted[0].percentage > presFirstSorted[1].percentage,
  'Mexico fixture winner should lead the runner-up');
assert(presFinalized.firstRound.regions
  && Object.keys(presFinalized.firstRound.regions.leaders).length === 32
  && Object.keys(presFinalized.firstRound.regions.shares).length === 32,
  'Mexico finalized first round should retain 32 state projections');
for (const state of presStates) {
  assert(presFinalized.firstRound.regions.leaders[state] === presProjection.leaders[state],
    'Mexico finalized state leader differs from campaign projection for ' + state);
  for (const row of presRows) {
    const expected = presProjection.shares[state][String(row.candidateId)];
    const actual = presFinalized.firstRound.regions.shares[state]?.[String(row.candidateId)];
    assert(actual !== undefined && Math.abs(actual - expected) < 1e-9,
      'Mexico finalized shares differ from campaign projection for ' + state + '/' + row.party);
  }
}
const presCampaignRows = toPresidentialResultRows(presPollResults);
assert(presCampaignRows.length === 4 && presCampaignRows[0].candidateId === 1,
  'Mexico poll rows should sort by share');
const presCampaignProjection = projectPresidentialRegions('MEXICO', presBlocStats, presCampaignRows);
assert(JSON.stringify(presCampaignProjection) === JSON.stringify(presFinalized.firstRound.regions),
  'Mexico campaign projection helper should match the finalized first-round breakdown');
const presRevealState = { country: 'MEXICO', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10 };
const presReveal = presidentialRevealKey(presRevealState, presFinalized);
assert(presReveal.startsWith('presidential|MEXICO|') && presReveal.includes('|first|'),
  'Mexico presidential reveal key should identify a first-round plurality result');

const presCandidates = [
  candidate(1, 'MORENA', { name: 'Ana Ruiz', colour: '#9e5353', is_player: true }),
  candidate(2, 'PAN', { name: 'Luis Vega', colour: '#2563eb' }),
  candidate(3, 'PRI', { name: 'Marta Sol', colour: '#0d9488' }),
  candidate(4, "Citizens' Movement", { name: 'Jorge Nava', colour: '#ea580c' }),
];
const presRawSave = {
  country: 'MEXICO',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData,
  candidates: presCandidates,
  playerCandidate: presCandidates[0],
  campaignType: 'presidential',
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: splitResult,
  presidential: presFinalized,
};
const presNormalized = normalizeGameState(presRawSave);
assert(presNormalized, 'valid Mexico presidential save should normalize');
assert(presNormalized.campaignType === 'presidential', 'Mexico presidential campaign type must survive save normalization');
assert(presNormalized.electoralSystem?.mode === 'national-pr',
  'Mexico presidential save must force national-pr');
assert(presNormalized.districtResults === undefined,
  'Mexico presidential save must clear district results');
assert(presNormalized.presidential?.system === 'plurality',
  'Mexico presidential system must round-trip as plurality');
assert(presNormalized.presidential?.runoff === false && presNormalized.presidential.secondRound === undefined,
  'Mexico plurality save must round-trip without a runoff');
assert(presNormalized.presidential?.winnerId === 1
  && presNormalized.presidential.firstRound.results.length === 4,
  'Mexico presidential winner and candidate rows must round-trip');
assert(Object.keys(presNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 32,
  'Mexico presidential save must retain 32 state leaders');
for (const state of presStates) {
  assert(presNormalized.presidential.firstRound.regions.leaders[state] === presProjection.leaders[state],
    'Mexico presidential save leader mismatch for ' + state);
  for (const row of presRows) {
    const expected = presProjection.shares[state][String(row.candidateId)];
    const actual = presNormalized.presidential.firstRound.regions.shares[state]?.[String(row.candidateId)];
    assert(actual !== undefined && Math.abs(actual - expected) < 1e-9,
      'Mexico presidential save shares mismatch for ' + state + '/' + row.party);
  }
}

console.log('Mexico district verification');
console.log('  300 districts · 32 states · 5 circumscriptions (61/59/60/61/59) · 300 district FPTP + 200 national-pool PR = 500 seats (251 majority)');
console.log('  Official 2024 national fixture: threshold excludes PRD; 8-pt cap cuts Morena PR 87→75; redistribution 40/26/20/13/26 = 200');
console.log('  Full-chamber fixtures: 300-seat cap, 8-pt cap with nonzero PR, below-3% party, zero votes; small geographic fixture 2-1-2 + 1-2-0');
console.log('  Saved 500-seat round-trip, rejection of 465/missing/tampered groups, 5 circumscription regions, 32 states, 305-step reveal passed.');
console.log('  Presidential: plurality system, 32-state routing/projection, 32-step reveal, <50% winner elected without runoff, save round-trip');
console.log('  Data depth: Claudia Sheinbaum Pardo, 8-party INE roster/leaders, multi-pool leader names, 7 places with regions/blocs.');
console.log('Assertions passed: current-law 500-seat mixed Chamber, INE geometry upright, blocs, national PR caps/threshold, save/Atlas plumbing, Mexico presidential plurality, current country data.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mexico-districts-'));
try {
  const entry = path.join(tempDir, 'verify-mexico-districts.ts');
  const bundle = path.join(tempDir, 'verify-mexico-districts.mjs');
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
  if (error?.status) process.exitCode = error.status;
  else if (error?.stderr) {
    console.error(String(error.stderr));
    process.exitCode = 1;
  } else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
