#!/usr/bin/env node
// Deterministic verification for Russia's bundled federal-subject map and
// standalone presidential campaign: 83 internationally recognised subjects,
// documented weights/bloc approximations, map geometry/orientation, modes,
// two-round rule and copy, regional projection anchoring/variation, 83-step
// Declaration Night reveal, withdrawals, continuation and save round-trip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/russia-federal-subjects.json');
const dumaReferenceFile = path.join(root, 'scripts/data/russia-duma-2026.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Russia verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/russia-federal-subjects.json is missing');
if (!fs.existsSync(dumaReferenceFile)) fail('scripts/data/russia-duma-2026.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
  setEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  getCountryDistrictsForMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { allocateDistrictSeats, mandateShareForParties } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { continuePresidentialElection } from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfoForCountry,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  presidentialUnitCount,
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
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.RUSSIA_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const reference = JSON.parse(readFileSync(path.join(root, 'scripts/data/russia-federal-subjects.json'), 'utf8'));
const dumaReference = JSON.parse(readFileSync(path.join(root, 'scripts/data/russia-duma-2026.json'), 'utf8'));
const country = countries.RUSSIA;
const presets = partyCatalog.RUSSIA ?? [];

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

const BLOC_IDS = [
  'state_dependent_loyalists',
  'patriotic_hawks',
  'urban_pragmatists',
  'nostalgic_socialists',
  'ethnic_regionalists',
];

// 1. Map metadata, coverage, provenance, geometry and weights.
assert(country && Array.isArray(country.blocs), 'RUSSIA country definition is missing blocs');
assert(JSON.stringify(country.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'RUSSIA country blocs should match the five expected bloc IDs');
assert(presets.length >= 4, 'RUSSIA presidential roster should have at least four parties');
assert(reference.subjects.length === 83, 'reference table must contain 83 federal subjects');
const excludedTerms = ['crimea', 'sevastopol', 'donetsk', 'luhansk', 'kherson', 'zaporizh'];

const config = getCountryDistricts('RUSSIA');
assert(config, 'RUSSIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'RUSSIA should use mapKind admin');
assert(JSON.stringify(config.modes) === JSON.stringify(['national-pr', 'parallel-mixed']),
  'RUSSIA should offer national-pr and parallel-mixed setup modes');
assert(JSON.stringify(availableElectionModes('RUSSIA')) === JSON.stringify(['national-pr', 'parallel-mixed']),
  'availableElectionModes(RUSSIA) should be national-pr and parallel-mixed');
assert(config.modeLayers && config.modeLayers['parallel-mixed'], 'RUSSIA parallel-mixed mode layer is missing');
assert(electionModeLabel('RUSSIA', 'parallel-mixed') === 'State Duma', 'RUSSIA Duma mode label mismatch');
assert(districtSeatCount('RUSSIA', 'parallel-mixed') === 450,
  'RUSSIA parallel-mixed chamber should be 450 seats, got ' + districtSeatCount('RUSSIA', 'parallel-mixed'));
assert(/450 seats/.test(modeSummary('RUSSIA', 'parallel-mixed'))
  && /214 mapped/.test(modeSummary('RUSSIA', 'parallel-mixed'))
  && /225 national PR/.test(modeSummary('RUSSIA', 'parallel-mixed')),
  'RUSSIA Duma summary should state 450 seats, 214 mapped districts and 225 national PR');
const dumaDescription = electionModeDescription('RUSSIA', 'parallel-mixed');
assert(/5%/.test(dumaDescription) && /226/.test(dumaDescription) && /214/.test(dumaDescription)
  && /11/.test(dumaDescription) && /Crimea/.test(dumaDescription) && /Sevastopol/.test(dumaDescription)
  && /excluded/.test(dumaDescription) && /state control/.test(dumaDescription)
  && /not simulated/.test(dumaDescription),
  'RUSSIA Duma description should cover the system, exclusions and unfree-environment caveat');
assert(config.presidentialUnit === 'district', 'RUSSIA presidentialUnit should be district');
assert(JSON.stringify(config.presidentialUnitLabels) === JSON.stringify({ one: 'federal subject', many: 'federal subjects' }),
  'RUSSIA presidential unit labels mismatch');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'RUSSIA should use the generic two-round >50% rule without spread/custom first-round config');
assert(config.districts.length === 83, 'RUSSIA map should contain exactly 83 federal subjects, found ' + config.districts.length);
assert(config.groups.length === 1 && config.groups[0].seats === 450
  && config.groups[0].districtIds.length === 83,
  'RUSSIA should carry one 450-seat metadata group covering all 83 units');
assert(config.groups[0].allocation === undefined, 'RUSSIA metadata group should not pretend to be a district mode');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /RUS ADM1/.test(config.source?.source ?? '')
  && /Open Database License 1\\.0/.test(config.source?.license ?? '')
  && /2021 Rosstat Census/.test(config.source?.source ?? '')
  && /2024 Russian presidential election/.test(config.source?.source ?? ''),
  'RUSSIA source attribution should document geoBoundaries RUS ADM1, ODbL, 2021 Census and 2024 results');
assert(/83 internationally recognised federal subjects/.test(config.source?.note ?? '')
  && /Crimea/.test(config.source?.note ?? '') && /excluded/.test(config.source?.note ?? '')
  && /curated approximations/.test(config.source?.note ?? '')
  && /unfree/.test(config.source?.note ?? '')
  && /not polling data/.test(config.source?.note ?? ''),
  'RUSSIA source note should document coverage exclusion, curated approximations and unfree-result caveat');

const referenceById = new Map(reference.subjects.map(subject => [subject.id, subject]));
const districtById = new Map();
const districtIds = new Set();
let weightTotal = 0;
let pathTotal = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  assert(!excludedTerms.some(term => district.id.includes(term) || district.name.toLowerCase().includes(term)),
    'occupied Ukrainian territory must not appear as a Russian federal subject: ' + district.id);
  assert(referenceById.has(district.id), 'unexpected district id not in reference: ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const source = referenceById.get(district.id);
  assert(district.name === source.name, 'district name mismatch for ' + district.id);
  assert(district.nation === 'Russia', district.id + ' nation should be Russia');
  assert(Number.isFinite(district.weight) && district.weight === source.population2021,
    district.id + ' weight should match 2021 Census reference population');
  assert(Number.isSafeInteger(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  weightTotal += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, district.id + ' has invalid SVG path');
  pathTotal += district.path.length;
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value))
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify(blocKeys) === JSON.stringify(BLOC_IDS),
    district.id + ' should use all five RUSSIA blocs in order');
  const values = Object.values(district.blocs);
  assert(values.every(value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1),
    district.id + ' should have strictly positive bloc shares below 1');
  assert(Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
    district.id + ' bloc shares should sum to 1');
}
assert(weightTotal === 144699673,
  'RUSSIA weights should sum to the 2021 Census population 144,699,673, found ' + weightTotal);
assert(JSON.stringify([...districtIds].sort()) === JSON.stringify(reference.subjects.map(subject => subject.id).sort()),
  'map district ids must match the 83-subject reference table');
assert(pathTotal > 50000 && pathTotal < 300000, 'RUSSIA path size looks implausible: ' + pathTotal);

// 1b. 2026 State Duma parallel-mixed layer inside the 83-subject scope.
const dumaConfig = getCountryDistrictsForMode('RUSSIA', 'parallel-mixed');
assert(dumaConfig && dumaConfig.districts.length === 214,
  'RUSSIA parallel-mixed layer should contain 214 mapped constituencies, found ' + (dumaConfig ? dumaConfig.districts.length : 'missing'));
assert(dumaConfig.groups.length === 1 && dumaConfig.groups[0].seats === 225
  && dumaConfig.groups[0].districtIds.length === 214,
  'RUSSIA Duma PR tier should be one 225-seat national group covering all 214 mapped constituencies');
assert(dumaConfig.parallelMixed && dumaConfig.parallelMixed.nationalPr === true
  && dumaConfig.parallelMixed.thresholdPercent === 5
  && dumaConfig.parallelMixed.vacantDistrictSeats === 11,
  'RUSSIA parallelMixed should configure nationalPr, 5% threshold and 11 vacant excluded district seats');
assert(getCountryDistrictsForMode('RUSSIA', 'national-pr').districts.length === 83,
  'national-pr should keep the 83-subject base layer');
assert(dumaReference.districts.length === 214 && dumaReference.excludedDistricts.length === 11
  && dumaReference.geometry.featureCount === 225 && dumaReference.geometry.inScopeCount === 214,
  'Duma reference table counts mismatch');
assert(dumaReference.law.electionLaw.includes('20-FZ')
  && dumaReference.law.districtingLaw.includes('107-FZ')
  && dumaReference.election2026.chamberSeats === 450
  && dumaReference.election2026.majority === 226
  && dumaReference.election2026.listThresholdPercent === 5,
  'Duma reference law/2026 election metadata mismatch');
const excludedDumaNrs = dumaReference.excludedDistricts.map(d => d.nr).sort((a, b) => a - b);
assert(JSON.stringify(excludedDumaNrs) === JSON.stringify([13, 14, 15, 22, 23, 24, 25, 26, 93, 187, 219]),
  'Duma excluded constituency numbers mismatch');
assert(dumaReference.excludedDistricts.every(d => /Ukraine/.test(d.reason)),
  'every excluded Duma constituency should state the Ukraine/international-recognition caveat');

const dumaRefByNr = new Map(dumaReference.districts.map(d => [d.nr, d]));
const dumaIds = new Set();
const dumaById = new Map();
let dumaWeightTotal = 0;
let dumaPathTotal = 0;
for (const district of dumaConfig.districts) {
  assert(!dumaIds.has(district.id), 'duplicate Duma district id ' + district.id);
  const excludedDumaTerms = ['crimea', 'sevastopol', 'luhansk', 'zaporizh', 'kherson'];
  assert(!excludedDumaTerms.some(term => district.id.includes(term) || district.name.toLowerCase().includes(term)
    || (district.region ?? '').toLowerCase().includes(term)),
    'excluded territory must not appear in the Duma layer: ' + district.id);
  const nr = Number(/^duma-(\\d+)-/.exec(district.id)?.[1]);
  assert(Number.isInteger(nr) && dumaRefByNr.has(nr), 'unexpected Duma district id ' + district.id);
  const ref = dumaRefByNr.get(nr);
  assert(ref.id === district.id && 'No. ' + nr + ' — ' + ref.name === district.name,
    'Duma district name/id mismatch for ' + district.id);
  assert(district.nation === 'Russia' && district.region === ref.regionName,
    'Duma district region mismatch for ' + district.id);
  assert(district.weight === ref.registeredVoters2026 && Number.isSafeInteger(district.weight) && district.weight > 0,
    'Duma district weight should match 2026 registered voters for ' + district.id);
  assert(JSON.stringify(Object.keys(district.blocs ?? {})) === JSON.stringify(BLOC_IDS),
    district.id + ' should use all five RUSSIA blocs in order');
  const values = Object.values(district.blocs);
  assert(values.every(value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1)
    && Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
    district.id + ' has invalid Duma bloc shares');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, district.id + ' has invalid SVG path');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  dumaIds.add(district.id);
  dumaById.set(district.id, district);
  dumaWeightTotal += district.weight;
  dumaPathTotal += district.path.length;
}
assert(dumaIds.size === 214 && dumaWeightTotal === 106241998,
  'Duma layer weights should sum to 2026 registered voters 106,241,998, found ' + dumaWeightTotal);
assert(dumaPathTotal > 300000 && dumaPathTotal < 700000,
  'Duma path size looks implausible: ' + dumaPathTotal);
assert(new Set(dumaConfig.districts.map(district => district.region)).size === 83,
  'Duma constituencies should cover all 83 federal subjects');
const dumaRegionCounts = new Map();
for (const district of dumaConfig.districts) {
  dumaRegionCounts.set(district.region, (dumaRegionCounts.get(district.region) ?? 0) + 1);
}
assert(dumaRegionCounts.get('Moscow') === 16 && dumaRegionCounts.get('Moscow Oblast') === 12
  && dumaRegionCounts.get('Krasnodar Krai') === 9 && dumaRegionCounts.get('Saint Petersburg') === 8
  && dumaRegionCounts.get('Sverdlovsk Oblast') === 7 && dumaRegionCounts.get('Tatarstan') === 6,
  'Duma district apportionment by subject does not match 107-FZ');
for (let index = 0; index < BLOC_IDS.length; index++) {
  const weighted = dumaConfig.districts.reduce((sum, district) =>
    sum + district.weight * district.blocs[BLOC_IDS[index]], 0) / dumaWeightTotal;
  assert(Math.abs(weighted - country.blocs[index].weight) < 0.02,
    'Duma ' + BLOC_IDS[index] + ' weighted average ' + weighted.toFixed(4)
      + ' drifted from baseline ' + country.blocs[index].weight);
}
const derbent = dumaById.get('duma-12-derbent');
const tushino = dumaById.get('duma-205-tushino');
const sverdlovsk = dumaById.get('duma-169-sverdlovsk');
const chechnyaDuma = dumaById.get('duma-41-chechnya');
const cherepovets = dumaById.get('duma-89-cherepovets');
const kareliaDuma = dumaById.get('duma-20-karelia');
assert(derbent && tushino && sverdlovsk && chechnyaDuma && cherepovets && kareliaDuma,
  'key State Duma constituencies are missing');
assert(derbent.blocs.state_dependent_loyalists > 0.70 && derbent.blocs.urban_pragmatists < 0.02,
  'Derbent should be overwhelmingly state_dependent_loyalists');
assert(tushino.blocs.urban_pragmatists > 0.25 && sverdlovsk.blocs.urban_pragmatists > 0.35,
  'urban Moscow/Sverdlovsk districts should have elevated urban_pragmatists shares');
assert(chechnyaDuma.blocs.state_dependent_loyalists > 0.65 && chechnyaDuma.blocs.urban_pragmatists < 0.02,
  'Chechnya constituency should be overwhelmingly state_dependent_loyalists');
assert(cherepovets.blocs.nostalgic_socialists > 0.25,
  'Cherepovets should have an elevated nostalgic_socialists share');
assert(kareliaDuma.blocs.ethnic_regionalists > 0.18,
  'Karelia should have an elevated ethnic_regionalists share from the subject-type prior');
assert(tushino.blocs.urban_pragmatists > chechnyaDuma.blocs.urban_pragmatists
  && chechnyaDuma.blocs.state_dependent_loyalists > tushino.blocs.state_dependent_loyalists,
  'Duma constituency profiles should vary across the country');
const dumaLabel = id => dumaById.get(id).label;
assert(dumaLabel('duma-130-murmansk')[1] < dumaLabel('duma-218-southern')[1],
  'Duma map should be north-up');
assert(dumaLabel('duma-99-kaliningrad')[0] < dumaLabel('duma-196-kuntsevo')[0]
  && dumaLabel('duma-196-kuntsevo')[0] < dumaLabel('duma-224-chukotka')[0]
  && dumaLabel('duma-95-irkutsk')[0] < dumaLabel('duma-73-khabarovsk')[0],
  'Duma map should be west-to-east without antimeridian wrapping');
assert(dumaLabel('duma-224-chukotka')[0] > 800, 'Chukotka constituency should sit at the far east');
const dumaLayerSource = config.modeLayers['parallel-mixed'].source;
assert(/107-FZ/.test(dumaLayerSource.source) && /OpenStreetMap/.test(dumaLayerSource.source)
  && /Open Database License 1\.0/.test(dumaLayerSource.license)
  && /Rus_MO/.test(dumaLayerSource.license) && /not an official CEC GIS file/.test(dumaLayerSource.mapNote)
  && /excluded/.test(dumaLayerSource.note) && /unfree|state control/.test(dumaLayerSource.note)
  && /not polling data/.test(dumaLayerSource.note),
  'Duma layer source should document reconstruction, licence, exclusions and unfree-result caveat');
assert(/107-FZ/.test(config.source.source) && /2026 State Duma/.test(config.source.source)
  && /excluded/.test(config.source.note) && /vacantDistrictSeats: 11/.test(config.source.note),
  'RUSSIA base source note should mention the Duma layer and excluded seats');

// Allocation fixture: 214 FPTP seats + 225 national PR + 11 excluded = 450 chamber;
// 5% threshold excludes low-polling lists from PR, and a district winner below 5%
// still keeps its single-seat constituency win (parallel, not compensatory).
const dumaTallies = dumaConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { '0': 30000, '1': 5000, '2': 10000, '3': 55000 }
    : { '0': 580000, '1': 270000, '2': 110000, '3': 40000 },
}));
const dumaAllocation = allocateDistrictSeats('parallel-mixed', dumaConfig, dumaTallies, [0, 1, 2, 3]);
assert(dumaAllocation.mode === 'parallel-mixed' && dumaAllocation.totalSeats === 450,
  'Duma allocation should total 450 seats, got ' + dumaAllocation.totalSeats);
assert(dumaAllocation.districts.length === 214 && dumaAllocation.groups.length === 1,
  'Duma allocation should have 214 mapped districts and one national PR group');
assert(dumaAllocation.groups[0].groupId === 'state-duma-national-pr'
  && Object.values(dumaAllocation.groups[0].seats).reduce((sum, count) => sum + count, 0) === 225,
  'Duma allocation should award 225 national PR seats');
assert(Object.values(dumaAllocation.seatsByParty).reduce((sum, count) => sum + count, 0) === 439,
  'Duma allocation should award 439 non-vacant seats (450 minus 11 excluded)');
assert((dumaAllocation.groups[0].seats['3'] ?? 0) === 0
  && (dumaAllocation.seatsByParty['3'] ?? 0) === 1,
  'a district winner below the 5% list threshold should keep its district seat but win no PR seats');
assert(Object.values(dumaAllocation.seatsByParty).every(count => Number.isInteger(count) && count >= 0),
  'Duma seat counts should be non-negative integers');
const majorityCheck = [0, 1, 2, 3].map(id => ({
  candidate: { id, name: 'Candidate ' + id, party: 'Party ' + id, vals: [], colour: '#000000' },
  votes: 1000,
  percentage: 25,
  seats: id === 0 ? 226 : 0,
  seatTotal: 450,
}));
assert(Math.abs(mandateShareForParties(majorityCheck, ['Party 0']) - (226 / 450) * 100) < 1e-9,
  'seatTotal should keep majority share denominated by the 450-seat chamber');
const noMajorityCheck = majorityCheck.map(row => ({ ...row, seats: row.candidate.id === 0 ? 220 : 0 }));
assert(mandateShareForParties(noMajorityCheck, ['Party 0']) <= 50,
  '220 seats should not be a majority of the 450-seat chamber');

// Reference national totals, type counts and bloc behaviour.
assert(reference.weights.total === 144699673 && reference.geometry.featureCount === 83,
  'reference metadata totals mismatch');
assert(reference.excludedOccupiedTerritories.length === 6,
  'reference should list the six excluded occupied-territory rows');
assert(reference.subjects.filter(subject => subject.type === 'republic').length === 21
  && reference.subjects.filter(subject => subject.type === 'krai').length === 9
  && reference.subjects.filter(subject => subject.type === 'oblast').length === 46
  && reference.subjects.filter(subject => subject.type === 'federal city').length === 2
  && reference.subjects.filter(subject => subject.type === 'autonomous okrug').length === 4
  && reference.subjects.filter(subject => subject.type === 'autonomous oblast').length === 1,
  'reference subject-type counts should be 21 republics, 9 krais, 46 oblasts, 2 federal cities, 4 autonomous okrugs and 1 autonomous oblast');

const baseWeights = country.blocs.map(bloc => bloc.weight);
for (let index = 0; index < BLOC_IDS.length; index++) {
  const weighted = config.districts.reduce((sum, district) =>
    sum + district.weight * district.blocs[BLOC_IDS[index]], 0) / weightTotal;
  assert(Math.abs(weighted - baseWeights[index]) < 0.02,
    BLOC_IDS[index] + ' population-weighted map profile ' + weighted.toFixed(4)
      + ' drifted too far from country weight ' + baseWeights[index]);
}
const moscow = districtById.get('moscow');
const chechnya = districtById.get('chechnya');
const oryol = districtById.get('oryol-oblast');
const komi = districtById.get('komi-republic');
const karelia = districtById.get('karelia');
assert(moscow && chechnya && oryol && komi && karelia, 'key federal subjects are missing');
assert(moscow.blocs.urban_pragmatists > 0.25 && moscow.blocs.urban_pragmatists > baseWeights[2],
  'Moscow should have an elevated urban_pragmatists share from its 2024 Davankov vote');
assert(chechnya.blocs.state_dependent_loyalists > 0.65
  && chechnya.blocs.urban_pragmatists < 0.05,
  'Chechnya should be overwhelmingly state_dependent_loyalists');
assert(oryol.blocs.nostalgic_socialists > 0.20,
  'Oryol Oblast should have an elevated nostalgic_socialists share from its 2024 Kharitonov vote');
assert(komi.blocs.ethnic_regionalists > 0.12 && karelia.blocs.ethnic_regionalists > 0.12,
  'republics should have elevated ethnic_regionalists shares from the documented subject-type prior');
assert(moscow.blocs.urban_pragmatists > chechnya.blocs.urban_pragmatists
  && chechnya.blocs.state_dependent_loyalists > moscow.blocs.state_dependent_loyalists,
  'regional bloc profiles should vary between federal subjects');

// Orientation and antimeridian handling (north up, west left, Chukotka contiguous).
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['murmansk-oblast', 'krasnodar-krai'],
  ['saint-petersburg', 'rostov-oblast'],
  ['sakha-republic', 'primorsky-krai'],
  ['kamchatka-krai', 'sakhalin-oblast'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['kaliningrad-oblast', 'moscow'],
  ['moscow', 'sakha-republic'],
  ['sakha-republic', 'chukotka-autonomous-okrug'],
  ['irkutsk-oblast', 'khabarovsk-krai'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored or wrapped incorrectly: ' + west + ' should be left of ' + east);
}
let minPathX = Infinity;
let maxPathX = -Infinity;
for (const district of config.districts) {
  const numbers = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  for (let index = 0; index < numbers.length; index += 2) {
    minPathX = Math.min(minPathX, numbers[index]);
    maxPathX = Math.max(maxPathX, numbers[index]);
  }
}
assert(minPathX >= 0 && maxPathX <= 1000 && maxPathX > 900,
  'projected paths should fill the canvas without antimeridian stretching');
assert(labelOf('chukotka-autonomous-okrug')[0] > 800,
  'Chukotka should sit at the far east of the map after its antimeridian shift');

// 2. Presidential framework registration and country-specific copy.
assert(supportsPresidentialCampaign('RUSSIA'), 'RUSSIA should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('RUSSIA'), 'PRESIDENTIAL_COUNTRIES should include RUSSIA');
assert(presidentialSystemForCountry('RUSSIA') === 'two-round', 'RUSSIA should map to the two-round system');
assert(presidentialSystemLabel('RUSSIA') === 'Two-round national vote', 'RUSSIA system label mismatch');
assert(presidentialCampaignSummary('RUSSIA') === 'Two-round national vote · 6-year term',
  'RUSSIA setup summary should state two-round and six-year term');
assert(displayCountryName('RUSSIA') === 'Russia', 'displayCountryName should title-case RUSSIA');
assert(presidentialSpreadInfoForCountry('RUSSIA') === undefined,
  'RUSSIA should not configure a presidential spread rule');
const card = presidentialCampaignCardDescription('RUSSIA');
assert(/six-year/.test(card) && /more than 50%/.test(card) && /runoff/i.test(card)
  && /severe state control and repression/.test(card) && /candidate-registration and media restrictions/.test(card)
  && /2020 constitutional term reset/.test(card) && /not modelled/.test(card),
  'RUSSIA campaign card should state the formal rule and the unfree-environment caveat');
const explainer = presidentialCampaignExplainer('RUSSIA');
assert(/Russia/.test(explainer) && /universal, equal, direct and secret ballot/.test(explainer)
  && /six-year/.test(explainer) && /more than 50%/.test(explainer) && /21 days later/.test(explainer)
  && /50% turnout threshold was abolished in 2006/.test(explainer)
  && /severe state control and repression/.test(explainer) && /independent opposition/.test(explainer)
  && /media and campaigning/.test(explainer) && /2020 constitutional term reset/.test(explainer)
  && /83 internationally recognised federal subjects/.test(explainer)
  && /projection layer only/.test(explainer) && /Crimea/.test(explainer) && /Sevastopol/.test(explainer),
  'RUSSIA explainer should cover the law, 2006 turnout abolition, repression caveats, term reset and map limits');
const candidateExplainer = presidentialCandidateExplainer('RUSSIA');
assert(/party’s leader/.test(candidateExplainer) && /two-round/.test(candidateExplainer)
  && /more than 50%/.test(candidateExplainer) && /21 days later/.test(candidateExplainer)
  && /running mate/.test(candidateExplainer) && /Prime Minister/.test(candidateExplainer)
  && /registration rules/.test(candidateExplainer) && /2020 constitutional term reset/.test(candidateExplainer)
  && /severe state control, repression, media restrictions/.test(candidateExplainer),
  'RUSSIA candidate explainer should cover the rule and candidate/environment abstractions');

// 3. Regional projection fixture: 83 units, variation, shares sum 100 and
//    population-weighted anchoring back to the national result.
assert(presidentialUnitCount(config) === 83, 'RUSSIA should define 83 presidential map units');
const weights = presidentialRegionWeights('RUSSIA');
assert(weights, 'RUSSIA regional weights should be defined');
assert(Object.keys(weights).length === 83, 'RUSSIA should have 83 weighted federal subjects');
assert(Math.abs(Object.values(weights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'RUSSIA region weights should sum to 1');

const fixtureParties = presets.map(preset => preset.party);
const fixtureRows = presets.map((preset, index) => ({
  candidateId: index + 1,
  party: preset.party,
  leader: preset.name,
  colour: preset.colour,
  isPlayer: index === 0,
  votes: Math.round(([34, 27, 22, 17][index] ?? 10) * 1000),
  percentage: [34, 27, 22, 17][index] ?? 10,
}));
const fixtureBlocSupport = [
  [55, 10, 20, 15],
  [35, 5, 45, 15],
  [20, 45, 15, 20],
  [15, 10, 15, 60],
  [15, 30, 15, 40],
];
const fixtureBlocStats = country.blocs.map((bloc, index) => {
  const percentages = {};
  fixtureParties.forEach((party, partyIndex) => {
    percentages[party] = fixtureBlocSupport[index]?.[partyIndex] ?? 10;
  });
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: fixtureParties[0],
    leadingPercentage: percentages[fixtureParties[0]],
    turnout: 0.8,
    actualVoters: 800,
    expectedVoters: 1000,
    electorate: 1000,
  };
});
const fixtureProjection = projectPresidentialRegions('RUSSIA', fixtureBlocStats, fixtureRows);
assert(fixtureProjection, 'RUSSIA projection fixture returned no regional breakdown');
const fixtureRegions = Object.keys(fixtureProjection.leaders);
assert(fixtureRegions.length === 83, 'RUSSIA projection should cover all 83 federal subjects');
assert(fixtureRegions.every(region => districtById.has(region)),
  'projection unit keys should be federal-subject ids');
assert(new Set(Object.values(fixtureProjection.leaders)).size > 1,
  'projection fixture should produce more than one regional leader');
assert(new Set(fixtureRegions.map(region => Object.values(fixtureProjection.shares[region])
  .map(value => value.toFixed(1)).join('/'))).size > 1,
  'projection fixture should produce distinct regional share profiles');
for (const region of fixtureRegions) {
  const shares = fixtureProjection.shares[region];
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    region + ' has an invalid projected share');
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, region + ' shares should sum to 100, got ' + sum);
  let bestId = fixtureRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of fixtureRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(fixtureProjection.leaders[region] === bestId, region + ' leader does not match its top share');
}
for (const row of fixtureRows) {
  let aggregate = 0;
  for (const region of fixtureRegions) {
    aggregate += (weights[region] ?? 0) * (fixtureProjection.shares[region]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregate - row.percentage) < 0.05,
    'RUSSIA weighted regional average for ' + row.party + ' is ' + aggregate.toFixed(3)
      + ', expected ' + row.percentage);
}
const fixtureUnitList = presidentialMapUnits(config, fixtureProjection);
assert(fixtureUnitList.length === 83 && fixtureUnitList.every(unit => unit.name && unit.name !== unit.key),
  'presidentialMapUnits should label all 83 federal subjects');
const fixtureHighlights = summarizePresidentialUnits(fixtureRows, fixtureProjection);
assert(fixtureHighlights && fixtureHighlights.byCandidate.length === fixtureRows.length
  && fixtureHighlights.byCandidate.every(candidate => candidate.totalUnits === 83)
  && fixtureHighlights.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 83,
  'RUSSIA unit highlights should cover every candidate and all 83 subjects');
const fixturePlan = buildPresidentialRevealPlan(config, fixtureProjection);
assert(fixturePlan && fixturePlan.steps.length === 83 && fixturePlan.regionOrder.length === 83
  && fixturePlan.totalMs >= 10000 && fixturePlan.lastRegion === fixturePlan.regionOrder[82],
  'RUSSIA reveal plan should declare all 83 federal subjects with at least a 10s pace');
assert(fixturePlan.steps.every((step, index) =>
  step.region === fixturePlan.regionOrder[index] && (index === 0 || step.atMs >= fixturePlan.steps[index - 1].atMs)),
  'RUSSIA reveal steps should be chronological');
assert(new Set(fixturePlan.regionOrder).size === 83, 'RUSSIA reveal should declare each subject once');
const emptyDeclared = presidentialDeclaredShares(fixtureProjection, [], weights);
assert(Object.keys(emptyDeclared).length === 0, 'declared shares should start empty');
const allDeclared = presidentialDeclaredShares(fixtureProjection, fixtureRegions, weights);
for (const row of fixtureRows) {
  assert(Math.abs(allDeclared[row.candidateId] - row.percentage) < 0.05,
    'fully declared RUSSIA shares should converge for ' + row.party);
}

// 4. Seeded realistic campaign, 50% boundary and runoff.
function makeCandidates() {
  return presets.map((party, index) => createCandidate(
    index,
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
}
seedRandom(19);
resetEngineState();
const seededCandidates = makeCandidates();
const seededData = generateVotingData(country);
const seededPoll = conductPoll(seededData, seededCandidates, 1, country, false);
assert(seededPoll.blocStats?.length === 5, 'seeded RUSSIA poll should return five bloc statistics');
const seededFinalized = finalizePresidentialElection({
  country: 'RUSSIA',
  results: seededPoll.results,
  blocStats: seededPoll.blocStats,
  votingData: seededData,
  countryData: country,
  candidates: seededCandidates,
  pollNumber: 1,
});
assert(seededFinalized, 'seeded RUSSIA finalize returned no result');
assert(seededFinalized.system === 'two-round', 'RUSSIA finalized system should be two-round');
assert(seededFinalized.firstRound.regions
  && Object.keys(seededFinalized.firstRound.regions.leaders).length === 83,
  'seeded RUSSIA first round should carry an 83-subject breakdown');
assert(seededFinalized.firstRound.states === undefined,
  'RUSSIA should not carry a US-style state breakdown');
const seededRows = toPresidentialResultRows(seededPoll.results);
const campaignProjection = projectPresidentialRegions('RUSSIA', seededPoll.blocStats, seededRows);
assert(JSON.stringify(campaignProjection) === JSON.stringify(seededFinalized.firstRound.regions),
  'RUSSIA campaign projection should match the finalized first-round breakdown');

let runoffFixture;
for (const seed of [7, 42, 2024]) {
  seedRandom(seed);
  resetEngineState();
  const candidates = makeCandidates();
  const data = generateVotingData(country);
  const poll = conductPoll(data, candidates, 1, country, false);
  const finalized = finalizePresidentialElection({
    country: 'RUSSIA',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: data,
    countryData: country,
    candidates,
    pollNumber: 1,
  });
  assert(finalized && finalized.system === 'two-round', 'seed ' + seed + ': RUSSIA finalize failed');
  if (finalized.runoff) {
    assert(finalized.secondRound && finalized.secondRound.results.length === 2,
      'seed ' + seed + ': RUSSIA runoff should have two finalists');
    assert(finalized.secondRound.regions
      && Object.keys(finalized.secondRound.regions.leaders).length === 83,
      'seed ' + seed + ': RUSSIA runoff should carry 83-subject breakdown');
    const runoffRows = finalized.secondRound.regions;
    for (const region of Object.keys(runoffRows.shares)) {
      const values = Object.values(runoffRows.shares[region]);
      assert(Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) < 0.01,
        'seed ' + seed + ': runoff regional shares should sum to 100');
    }
    const transfers = finalized.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0, 'seed ' + seed + ': runoff transfers missing');
    assert(transfers.reduce((sum, entry) => sum + entry.count, 0) === data[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter');
    const secondPlan = buildPresidentialRevealPlan(config, finalized.secondRound.regions);
    assert(secondPlan && secondPlan.steps.length === 83,
      'seed ' + seed + ': runoff reveal plan should declare 83 subjects');
    runoffFixture = finalized;
    if (seed === 42) break;
  }
}
// Controlled >50% and exact-50% boundary fixtures.
const boundaryCandidates = makeCandidates();
const fixtureVotes = [52, 26, 14, 8];
const boundaryData = generateVotingData(country);
const winResult = finalizePresidentialElection({
  country: 'RUSSIA',
  results: boundaryCandidates.map((candidate, index) => ({
    candidate,
    votes: fixtureVotes[index] * 1000,
    percentage: fixtureVotes[index],
  })),
  votingData: boundaryData,
  countryData: country,
  candidates: boundaryCandidates,
  pollNumber: 1,
});
assert(winResult && winResult.system === 'two-round' && winResult.runoff === false
  && winResult.winnerId === boundaryCandidates[0].id && winResult.secondRound === undefined,
  'RUSSIA first-round >50% should win without a runoff');
setEngineState({
  ...getEngineState(),
  lastChoices: boundaryData[0].map((_, index) => boundaryCandidates[index % boundaryCandidates.length].id),
});
const exactHalfResult = finalizePresidentialElection({
  country: 'RUSSIA',
  results: boundaryCandidates.map((candidate, index) => ({
    candidate,
    votes: [50000, 30000, 12000, 8000][index],
    percentage: [50, 30, 12, 8][index],
  })),
  blocStats: seededPoll.blocStats,
  votingData: boundaryData,
  countryData: country,
  candidates: boundaryCandidates,
  pollNumber: 1,
});
assert(exactHalfResult && exactHalfResult.runoff === true && exactHalfResult.secondRound
  && JSON.stringify(exactHalfResult.finalistIds) === JSON.stringify([boundaryCandidates[0].id, boundaryCandidates[1].id]),
  'RUSSIA exact 50% should not win round one and should send the top two to a runoff');
const exactHalfTransfers = exactHalfResult.secondRound.transfers;
assert(Array.isArray(exactHalfTransfers) && exactHalfTransfers.length > 0
  && exactHalfTransfers.reduce((sum, entry) => sum + entry.count, 0) === boundaryData[0].length,
  'RUSSIA exact-50% runoff should record voter transfers covering every voter');
assert(exactHalfResult.secondRound.regions
  && Object.keys(exactHalfResult.secondRound.regions.leaders).length === 83,
  'RUSSIA exact-50% runoff should carry an 83-subject breakdown');
if (!runoffFixture) runoffFixture = exactHalfResult;
assert(runoffFixture.secondRound?.transfers?.length,
  'RUSSIA runoff fixture should carry transfers for save round-trip');

// 5. Withdrawals, reveal key, continuation and save round-trip.
const withdrawCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawCandidates[withdrawCandidates.length - 1].party;
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: {
    [withdrawCandidates[0].party]: 40,
    [withdrawCandidates[1].party]: 30,
    [withdrawCandidates[2].party]: 22,
    [lowParty]: 4,
  },
}));
const lowCurrent = {
  [withdrawCandidates[0].party]: 40,
  [withdrawCandidates[1].party]: 30,
  [withdrawCandidates[2].party]: 22,
  [lowParty]: 4,
};
const withdrawal = checkForPresidentialWithdrawals(withdrawCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'RUSSIA low-polling AI candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 3
  && withdrawal.candidates.some(candidate => candidate.is_player)
  && !withdrawal.candidates.some(candidate => candidate.party === lowParty),
  'RUSSIA withdrawal should remove the candidate and protect the player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawCandidates[withdrawCandidates.length - 1],
  withdrawCandidates.filter(candidate => candidate.party !== lowParty),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'RUSSIA withdrawal endorsement should choose the closest ideological ally');

const revealKey = presidentialRevealKey(
  { country: 'RUSSIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 1 },
  runoffFixture,
);
assert(revealKey.startsWith('presidential|RUSSIA|') && revealKey.includes('|runoff'),
  'RUSSIA presidential reveal key mismatch: ' + revealKey);

const saveCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const rawSave = {
  country: 'RUSSIA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(runoffFixture)),
  presidentialWithdrawals: [{
    candidateId: withdrawCandidates[withdrawCandidates.length - 1].id,
    party: lowParty,
    leader: withdrawCandidates[withdrawCandidates.length - 1].name,
    colour: withdrawCandidates[withdrawCandidates.length - 1].colour,
    week: 4,
    voteShare: 4.2,
    lowPolls: 15,
    endorsement: {
      candidateId: withdrawCandidates[0].id,
      party: withdrawCandidates[0].party,
      leader: withdrawCandidates[0].name,
    },
  }],
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid RUSSIA presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'RUSSIA presidential campaignType should survive');
assert(normalized.electoralSystem?.mode === 'national-pr', 'RUSSIA presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'RUSSIA presidential save must clear district residue');
assert(normalized.presidential?.system === 'two-round', 'RUSSIA presidential system should round-trip');
assert(normalized.presidential?.runoff === true && normalized.presidential.secondRound,
  'RUSSIA runoff should round-trip');
assert(Object.keys(normalized.presidential.firstRound.regions?.leaders ?? {}).length === 83
  && Object.keys(normalized.presidential.secondRound?.regions?.leaders ?? {}).length === 83,
  'RUSSIA saved first- and second-round 83-subject breakdowns should survive');
assert(JSON.stringify(normalized.presidential.firstRound.regions) === JSON.stringify(runoffFixture.firstRound.regions)
  && JSON.stringify(normalized.presidential.secondRound?.regions) === JSON.stringify(runoffFixture.secondRound.regions),
  'RUSSIA regional shares should survive save normalization unchanged');
assert(JSON.stringify(normalized.presidential.secondRound?.transfers)
  === JSON.stringify(runoffFixture.secondRound.transfers),
  'RUSSIA runoff transfers should survive save normalization');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawCandidates[0].id,
  'RUSSIA presidential withdrawals and endorsement should round-trip');
const normalizedAgain = normalizeGameState(JSON.parse(JSON.stringify(normalized)));
assert(normalizedAgain?.presidential?.system === 'two-round'
  && Object.keys(normalizedAgain.presidential?.firstRound.regions?.leaders ?? {}).length === 83,
  'RUSSIA presidential save should round-trip a second time');
const legacySave = JSON.parse(JSON.stringify(rawSave));
delete legacySave.presidential.system;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy RUSSIA presidential saves without a system should default to two-round');
assert(legacyNormalized?.presidential?.firstRound.regions
  && Object.keys(legacyNormalized.presidential.firstRound.regions.leaders).length === 83,
  'legacy RUSSIA save should retain its 83-subject breakdown');
const campaignSave = JSON.parse(JSON.stringify(rawSave));
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'RUSSIA campaign-phase presidential save should normalize without a result');

const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignType === 'presidential',
  'RUSSIA presidential continuation should return to campaign phase');
assert(continued.campaignTerm === (normalized.campaignTerm ?? 1) + 1,
  'RUSSIA continuation should advance the campaign term');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'RUSSIA continuation should clear the previous result and withdrawals');
assert(continued.incumbentGovernment?.length === 1
  && continued.candidates.some(candidate => candidate.party === continued.incumbentGovernment[0]
    && candidate.id === runoffFixture.winnerId),
  'RUSSIA continuation should record the previous winner as incumbent president');

// 6. State Duma parallel-mixed save round-trip with vacant excluded seats.
const dumaSaveCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const dumaPollResults = dumaSaveCandidates.map(candidate => ({
  candidate,
  votes: 1000,
  percentage: 25,
  seats: dumaAllocation.seatsByParty[String(candidate.id)] ?? 0,
  seatTotal: dumaAllocation.totalSeats,
}));
const dumaRawSave = {
  country: 'RUSSIA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: dumaSaveCandidates,
  playerCandidate: dumaSaveCandidates[0],
  votingData: [],
  pollResults: dumaPollResults,
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: JSON.parse(JSON.stringify(dumaAllocation)),
};
const normalizedDuma = normalizeGameState(dumaRawSave);
assert(normalizedDuma, 'valid RUSSIA parallel-mixed save should normalize');
assert(normalizedDuma.electoralSystem?.mode === 'parallel-mixed',
  'RUSSIA Duma save should preserve parallel-mixed mode');
assert(normalizedDuma.districtResults?.mode === 'parallel-mixed'
  && normalizedDuma.districtResults.totalSeats === 450
  && normalizedDuma.districtResults.districts.length === 214
  && normalizedDuma.districtResults.groups.length === 1,
  'RUSSIA Duma district results should round-trip 214 districts, one PR group and 450 total seats');
assert(Object.values(normalizedDuma.districtResults.seatsByParty).reduce((sum, count) => sum + count, 0) === 439,
  'RUSSIA Duma save should retain 439 awarded seats while the chamber totals 450');
const badDumaSave = JSON.parse(JSON.stringify(dumaRawSave));
badDumaSave.districtResults.totalSeats = 439;
assert(normalizeGameState(badDumaSave)?.districtResults === undefined,
  'RUSSIA Duma save with a 439-seat total must not normalize district results; statutory chamber is 450');
const normalizedDumaAgain = normalizeGameState(JSON.parse(JSON.stringify(normalizedDuma)));
assert(normalizedDumaAgain?.districtResults?.totalSeats === 450
  && normalizedDumaAgain.districtResults.mode === 'parallel-mixed',
  'RUSSIA Duma save should round-trip a second time');

console.log('Russia federal-subject map and presidential verification');
console.log('  Map: 83 internationally recognised federal subjects, 2021 Census weights total 144,699,673');
console.log('  Exclusions: no Crimea, Sevastopol or 2022-claimed Ukrainian territory features');
console.log('  Blocs: five Russia blocs, positive shares summing to 1, weighted average near country baseline');
console.log('  Geometry: north-up equirectangular, antimeridian-shifted Chukotka, labels within canvas');
console.log('  Presidential: two-round, 6-year term copy, unfree-environment and term-reset caveats');
console.log('  Projection: 83-subject variation, shares sum to 100, population-weighted national anchoring');
console.log('  Reveal: 83 chronological federal-subject steps, declared shares converge to national result');
console.log('  Runoff: >50% wins round one; exact 50% advances top two; transfers cover every voter');
console.log('  Saves: 83-subject breakdowns, transfers, withdrawals and continuation round-trip; legacy defaults to two-round');
console.log('  State Duma: parallel-mixed 450-seat chamber, 214 mapped constituency FPTP + 225 national PR + 11 excluded vacant seats, 5% threshold, 226 majority');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'russia-verify-'));
try {
  const entry = path.join(tempDir, 'verify-russia.ts');
  const bundle = path.join(tempDir, 'verify-russia.mjs');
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
    env: { ...process.env, RUSSIA_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
