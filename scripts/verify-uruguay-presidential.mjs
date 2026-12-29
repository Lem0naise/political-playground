#!/usr/bin/env node
// Deterministic verification for Uruguay's standalone presidential campaign
// and its 19-department projection map: new five-bloc model, map geometry,
// weights and 2024-derived local bloc profiles, Constitution Art. 151
// two-round copy, projection anchoring/variation, Declaration Night reveal,
// withdrawals, continuation and save normalization/legacy defaults.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/uruguay-2024-presidential.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Uruguay presidential verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/uruguay-2024-presidential.json is missing');
if (!fs.existsSync(countriesFile)) fail('public/data/countries.json is missing');
if (!fs.existsSync(partiesFile)) fail('public/data/parties.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const reference = JSON.parse(fs.readFileSync(referenceFile, 'utf8'));
const countries = JSON.parse(fs.readFileSync(countriesFile, 'utf8'));
const partyCatalog = JSON.parse(fs.readFileSync(partiesFile, 'utf8'));
const uruguayBlocs = (countries.URUGUAY?.blocs ?? []).map(bloc => bloc.id);
if (uruguayBlocs.length !== 5) fail(`URUGUAY in countries.json should define five blocs, found ${uruguayBlocs.length}`);
const uruguayPresets = partyCatalog.URUGUAY ?? [];
if (uruguayPresets.length !== 5) fail(`URUGUAY in parties.json should define five party presets, found ${uruguayPresets.length}`);

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
  setEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialDistrictUnitKey,
  presidentialFirstRoundInfo,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfoForCountry,
  presidentialSystemForCountry,
  presidentialSystemForResult,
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
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import { availableElectionModes, getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const REFERENCE = ${JSON.stringify(reference)};
const COUNTRY_BLOCS = ${JSON.stringify(uruguayBlocs)};
const URUGUAY_COUNTRY = ${JSON.stringify(countries.URUGUAY)};
const URUGUAY_PRESETS = ${JSON.stringify(uruguayPresets)};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const EXPECTED_NAMES = {
  artigas: 'Artigas',
  canelones: 'Canelones',
  'cerro-largo': 'Cerro Largo',
  colonia: 'Colonia',
  durazno: 'Durazno',
  flores: 'Flores',
  florida: 'Florida',
  lavalleja: 'Lavalleja',
  maldonado: 'Maldonado',
  montevideo: 'Montevideo',
  paysandu: 'Paysandú',
  'rio-negro': 'Río Negro',
  rivera: 'Rivera',
  rocha: 'Rocha',
  salto: 'Salto',
  'san-jose': 'San José',
  soriano: 'Soriano',
  tacuarembo: 'Tacuarembó',
  'treinta-y-tres': 'Treinta y Tres',
};
const BLOC_IDS = [
  'broad_front_progressives',
  'national_party_traditionalists',
  'colorado_liberals',
  'cabildo_open_nationalists',
  'independent_social_liberals',
];
const BLOC_LEMAS = {
  broad_front_progressives: ['fa', 'ap'],
  national_party_traditionalists: ['pn', 'pcn'],
  colorado_liberals: ['pc'],
  cabildo_open_nationalists: ['ca', 'is'],
  independent_social_liberals: ['pi', 'peri', 'pca', 'ar'],
};
const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];

// 1. Reference data and new Uruguay bloc model.
assert(REFERENCE.departments.length === 19, 'reference must list 19 departments');
assert(REFERENCE.meta.totalRegisteredVoters === 2727120, 'reference registered voters must total 2,727,120');
assert(REFERENCE.meta.totalValidLemaVotes === 2324147, 'reference valid lema votes must total 2,324,147');
assert(REFERENCE.departments.reduce((sum, row) => sum + row.registeredVoters, 0) === 2727120,
  'reference department weights must sum to 2,727,120');
assert(REFERENCE.departments.reduce((sum, row) => sum + Object.values(row.votes2024).reduce((a, b) => a + b, 0), 0) === 2324147,
  'reference department votes must sum to 2,324,147');
for (const row of REFERENCE.departments) {
  assert(Object.keys(row.votes2024).length === Object.keys(REFERENCE.lemaLabels).length,
    row.id + ': lema vote list incomplete');
  assert(Object.values(row.votes2024).every(value => Number.isInteger(value) && value >= 0),
    row.id + ': invalid 2024 vote count');
}

const country = URUGUAY_COUNTRY;
assert(Array.isArray(country.blocs) && country.blocs.length === 5, 'URUGUAY must define five voter blocs');
assert(JSON.stringify(country.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'URUGUAY bloc ids mismatch: ' + JSON.stringify(country.blocs.map(bloc => bloc.id)));
const blocWeightSum = country.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(blocWeightSum - 1) < 1e-9, 'URUGUAY bloc weights must sum to 1, got ' + blocWeightSum);
assert(country.blocs.every(bloc => bloc.weight > 0 && bloc.weight < 1 && bloc.center
  && AXES.every(axis => typeof bloc.center[axis] === 'number' && Number.isFinite(bloc.center[axis]))
  && typeof bloc.variance === 'number' && bloc.variance > 0),
  'URUGUAY blocs need positive weights, valid centers and variance');
for (const axis of AXES) {
  const weighted = country.blocs.reduce((sum, bloc) => sum + bloc.weight * bloc.center[axis], 0);
  assert(Math.abs(weighted - country.vals[axis]) <= 0.5,
    'URUGUAY country ' + axis + ' (' + country.vals[axis] + ') should match the weighted bloc mean (' + weighted.toFixed(2) + ')');
}
assert(country.hos === 'Yamandú Orsi', 'URUGUAY head of state should be Yamandú Orsi');
assert(displayCountryName('URUGUAY') === 'Uruguay', 'displayCountryName should title-case URUGUAY');
assert(URUGUAY_PRESETS.length === 5 && URUGUAY_PRESETS.some(p => p.party === 'Broad Front'),
  'URUGUAY five-party roster should be present');

// 2. District config, provenance, geometry, weights, groups and units.
const config = getCountryDistricts('URUGUAY');
assert(config, 'URUGUAY is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Uruguay mapKind should be admin, found ' + config.mapKind);
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'Uruguay should offer Chamber district-pr and national-pr modes (presidential is separate), got ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('URUGUAY')) === JSON.stringify(['district-pr', 'national-pr']),
  'Uruguay available modes should be district-pr and national-pr');
assert(config.presidentialUnit === 'district', 'Uruguay presidentialUnit should be district');
assert(config.presidentialUnitLabels?.one === 'department' && config.presidentialUnitLabels?.many === 'departments',
  'Uruguay presidentialUnitLabels should be department/departments');
assert(config.presidentialSpread === undefined, 'Uruguay should not configure a presidential spread rule');
assert(config.presidentialFirstRound === undefined, 'Uruguay should keep the generic >50% first-round rule');
assert(presidentialUnitCount(config) === 19, 'Uruguay presidential projection should resolve 19 units');
assert(config.districts.length === 19, 'Uruguay map must have 19 departments, found ' + config.districts.length);
assert(Array.isArray(config.groups) && config.groups.length === 19, 'Uruguay should carry 19 departmental Chamber groups');
assert(config.groups.reduce((sum, group) => sum + group.seats, 0) === 99,
  'Uruguay departmental Chamber groups should total 99 seats');
assert(config.groups.every(group => Array.isArray(group.districtIds) && group.districtIds.length === 1
  && group.allocation === 'd-hondt'), 'Uruguay Chamber groups should be single-department D’Hondt groups');
assert(new Set(config.groups.flatMap(group => group.districtIds)).size === 19,
  'Uruguay Chamber groups must cover each department once');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /ODbL|Open Data Commons/.test(config.source?.license ?? ''),
  'Uruguay source should credit geoBoundaries and ODbL');
assert(/Corte Electoral/.test(config.source?.source ?? '') && /INE|Instituto Nacional/.test(config.source?.source ?? ''),
  'Uruguay source should credit Corte Electoral and INE data');
assert(/not an electoral college/i.test(config.source?.note ?? '')
  && /curated approximations/i.test(config.source?.note ?? '')
  && /2,727,120/.test(config.source?.note ?? '')
  && /blank and null/i.test(config.source?.note ?? ''),
  'Uruguay source note should document projection layer, curated blocs, weights and blank/null nuance');

const referenceById = new Map(REFERENCE.departments.map(row => [row.id, row]));
const districtById = new Map();
const districtIds = new Set();
for (const district of config.districts) {
  assert(typeof district.id === 'string' && !districtIds.has(district.id), 'duplicate or invalid district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const row = referenceById.get(district.id);
  assert(row, 'unexpected department ' + district.id);
  assert(district.name === EXPECTED_NAMES[district.id],
    district.id + ' name expected ' + EXPECTED_NAMES[district.id] + ', found ' + district.name);
  assert(district.nation === 'Uruguay', district.id + ' nation should be Uruguay');
  assert(district.weight === row.registeredVoters,
    district.id + ' weight must equal the 27 Oct 2024 registered-voter count');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    district.id + ' has no SVG path');
  assert(!/NaN|Infinity/.test(district.path), district.id + ' path contains invalid numbers');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value) && value >= 0 && value <= 1000),
    district.id + ' has invalid label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700 viewBox');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify(blocKeys) === JSON.stringify(BLOC_IDS), district.id + ' bloc keys mismatch');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 1e-9, district.id + ' bloc shares sum to ' + sum + ', expected 1');
  assert(Object.values(district.blocs).every(value => value > 0 && value < 1), district.id + ' needs positive bloc shares');
  // Independent derivation of the documented 2024 lema-to-bloc heuristic.
  const mapped = {};
  for (const bloc of BLOC_IDS) {
    mapped[bloc] = BLOC_LEMAS[bloc].reduce((total, lema) => total + row.votes2024[lema], 0);
  }
  const grand = BLOC_IDS.reduce((total, bloc) => total + mapped[bloc], 0);
  const expected = {};
  for (const bloc of BLOC_IDS) expected[bloc] = Math.round((mapped[bloc] / grand) * 10000) / 10000;
  expected[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1)
    .reduce((total, bloc) => total + expected[bloc], 0)) * 10000) / 10000;
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(district.blocs[bloc] - expected[bloc]) < 1e-9,
      district.id + ' ' + bloc + ' share should derive from 2024 votes (' + expected[bloc] + ', found ' + district.blocs[bloc] + ')');
  }
}
assert(districtIds.size === 19, 'Uruguay must map all 19 departments');
assert(config.groups.every(group => group.districtIds.every(id => districtIds.has(id))), 'Chamber group references unknown department');
assert(districtById.get('artigas').label[1] < districtById.get('montevideo').label[1],
  'map should be north-up: Artigas above Montevideo');
assert(districtById.get('rocha').label[0] > districtById.get('colonia').label[0],
  'map should have east on the right: Rocha right of Colonia');
assert(districtById.get('montevideo').label[1] > districtById.get('rivera').label[1],
  'map should place Montevideo south of Rivera');

// 3. Presidential registration, system and country-specific copy.
assert(supportsPresidentialCampaign('URUGUAY'), 'URUGUAY should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('URUGUAY'), 'PRESIDENTIAL_COUNTRIES should include URUGUAY');
assert(presidentialSystemForCountry('URUGUAY') === 'two-round', 'URUGUAY should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'URUGUAY') === 'two-round',
  'legacy URUGUAY presidential results should default to two-round');
assert(presidentialSystemLabel('URUGUAY') === 'Two-round national vote', 'URUGUAY system label should be two-round');
assert(presidentialCampaignSummary('URUGUAY') === 'Two-round national vote',
  'URUGUAY setup summary should describe a two-round national vote');
const firstRoundInfo = presidentialFirstRoundInfo(config);
assert(!firstRoundInfo.custom && firstRoundInfo.outrightPercent === 50,
  'URUGUAY should use the generic >50% first-round rule');
assert(presidentialSpreadInfoForCountry('URUGUAY') === undefined,
  'URUGUAY should not configure a presidential spread rule');

const card = presidentialCampaignCardDescription('URUGUAY');
const explainer = presidentialCampaignExplainer('URUGUAY');
const candidateExplainer = presidentialCandidateExplainer('URUGUAY');
assert(/two-round/i.test(card) && /absolute majority of voters/.test(card)
  && /blank and null/.test(card) && /last Sunday of November/.test(card)
  && /50%/.test(card) && /runoff/.test(card)
  && /joint ticket/.test(card) && /primaries/.test(card) && /not modelled/.test(card),
  'URUGUAY campaign card should explain the Art. 151 majority, blank/null nuance, runoff and ticket abstraction');
assert(/Article 151/.test(explainer) && /President and Vice-President/.test(explainer)
  && /jointly/.test(explainer) && /five-year term/.test(explainer)
  && /absolute majority of voters/.test(explainer) && /last Sunday of October/.test(explainer)
  && /last Sunday of November/.test(explainer) && /blank and null/.test(explainer)
  && /Corte Electoral/.test(explainer) && /more than 50% of valid candidate votes/.test(explainer)
  && /double simultaneous vote/.test(explainer) && /party primaries/.test(explainer)
  && /joint Vice-President ticket/.test(explainer) && /19 departments/.test(explainer)
  && /not an electoral college/.test(explainer) && /party’s leader/.test(explainer)
  && /Parliamentary seats are not used/.test(explainer),
  'URUGUAY campaign explainer should describe Art. 151, threshold nuance, ticket/primary abstraction and map role');
assert(/absolute majority of voters/.test(candidateExplainer) && /blank and null/.test(candidateExplainer)
  && /last Sunday of November/.test(candidateExplainer) && /five-year term/.test(candidateExplainer)
  && /more than 50% of valid candidate votes/.test(candidateExplainer) && /top-two runoff/.test(candidateExplainer)
  && /joint Vice-President ticket/.test(candidateExplainer) && /party primaries/.test(candidateExplainer)
  && /double simultaneous vote/.test(candidateExplainer) && /natural-citizen/.test(candidateExplainer)
  && /age-35/.test(candidateExplainer) && /five-year wait/.test(candidateExplainer),
  'URUGUAY candidate explainer should describe the voting rule and candidate/ticket limitations');

// 4. Projection weights, local variation and national anchoring.
const weights = presidentialRegionWeights('URUGUAY');
assert(weights, 'URUGUAY presidential department weights should resolve');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 19, 'URUGUAY weights should cover 19 departments, found ' + weightKeys.length);
assert(weightKeys.every(key => districtIds.has(key)), 'URUGUAY weights should use department ids');
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'URUGUAY presidential weights should sum to 1, got ' + weightSum);
const weightTotal = config.districts.reduce((sum, district) => sum + district.weight, 0);
assert(weightTotal === 2727120, 'URUGUAY total weights should be 2,727,120');
for (const district of config.districts) {
  assert(Math.abs((weights[district.id] ?? 0) - district.weight / weightTotal) < 1e-12,
    district.id + ' presidential weight should equal its registered-voter share');
  assert(presidentialDistrictUnitKey(district, config) === district.id,
    district.id + ' should resolve to its own presidential department unit');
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
function makeCandidates() {
  return URUGUAY_PRESETS.map((party, index) => createCandidate(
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
}
const fixtureCandidates = makeCandidates();
const fixtureParties = fixtureCandidates.map(candidate => candidate.party);
const fixtureBlocProfiles = [
  [65, 10, 10, 10, 5],
  [10, 65, 10, 10, 5],
  [10, 15, 65, 5, 5],
  [5, 15, 10, 65, 5],
  [20, 15, 15, 10, 40],
];
const fixtureBlocStats = (country.blocs ?? []).map((bloc, index) => {
  const profile = fixtureBlocProfiles[index % fixtureBlocProfiles.length];
  const percentages = Object.fromEntries(fixtureParties.map((party, partyIndex) => [party, profile[partyIndex]]));
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: fixtureParties[0],
    leadingPercentage: profile[0],
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function checkBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': department breakdown is missing');
  const units = Object.keys(breakdown.leaders);
  assert(units.length === 19, label + ': expected 19 department units, found ' + units.length);
  assert(new Set(units).size === 19, label + ': department keys must be unique');
  assert(units.every(unit => districtIds.has(unit) && breakdown.shares[unit]),
    label + ': every presidential unit should be a department id with shares');
  const profiles = new Set(units.map(unit => Object.values(breakdown.shares[unit])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': department share profiles are identical');
  for (const unit of units) {
    const shares = breakdown.shares[unit];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + unit + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + unit + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[unit] === bestId,
      label + ': ' + unit + ' leader ' + breakdown.leaders[unit] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let weighted = 0;
    for (const unit of units) weighted += (weights[unit] ?? 0) * (breakdown.shares[unit]?.[String(row.candidateId)] ?? 0);
    assert(Math.abs(weighted - row.percentage) < 0.05,
      label + ': ' + row.party + ' weighted department average ' + weighted.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const mapUnits = presidentialMapUnits(config, breakdown);
  assert(mapUnits.length === 19, label + ': map units should be 19 departments, found ' + mapUnits.length);
  assert(mapUnits.every(unit => districtById.get(unit.key)?.name === unit.name && unit.electoralVotes === undefined),
    label + ': map units should carry department names and no electoral votes');
  for (const district of config.districts) {
    assert(presidentialMapUnitKey(district, breakdown, config) === district.id,
      district.id + ' should map to its own department unit');
    assert(presidentialMapUnitLabel(config, district.id) === district.name,
      district.id + ' map label should use the department name');
  }
}

const projectionResults = [40, 25, 18, 10, 7].map((percentage, index) => ({
  candidate: fixtureCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const projectionRows = toPresidentialResultRows(projectionResults);
const projectionProjection = projectPresidentialRegions('URUGUAY', fixtureBlocStats, projectionRows);
checkBreakdown('fixture projection', projectionProjection, projectionRows);
const projectionLeaders = new Set(Object.values(projectionProjection.leaders));
assert(projectionLeaders.size > 1, 'Uruguay fixture projection should produce more than one department leader');
const montevideoShare = projectionProjection.shares.montevideo[String(fixtureCandidates[0].id)];
const riveraShare = projectionProjection.shares.rivera[String(fixtureCandidates[0].id)];
assert(Math.abs(montevideoShare - riveraShare) > 0.2,
  'Uruguay department projections should vary by local 2024-derived bloc mix');
const majorityResults = [52, 24, 12, 7, 5].map((percentage, index) => ({
  candidate: fixtureCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const majorityRows = toPresidentialResultRows(majorityResults);
const majorityProjection = projectPresidentialRegions('URUGUAY', fixtureBlocStats, majorityRows);
checkBreakdown('majority fixture projection', majorityProjection, majorityRows);
const majorityFinal = finalizePresidentialElection({
  country: 'URUGUAY',
  results: majorityResults,
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates: fixtureCandidates,
  pollNumber: 1,
});
assert(majorityFinal, 'Uruguay majority fixture should finalize');
assert(majorityFinal.system === 'two-round' && majorityFinal.runoff === false,
  'Uruguay majority fixture should record a first-round two-round win without a runoff');
assert(!majorityFinal.secondRound && !majorityFinal.finalistIds,
  'Uruguay first-round majority should not include runoff fields');
assert(majorityFinal.winnerId === fixtureCandidates[0].id,
  'Uruguay majority fixture should elect the over-50% candidate');
assert(JSON.stringify(majorityFinal.firstRound.regions) === JSON.stringify(majorityProjection),
  'Uruguay majority finalize breakdown should match the campaign projection');
checkBreakdown('majority fixture final', majorityFinal.firstRound.regions, majorityFinal.firstRound.results);

// Exact 50% boundary: exactly half is not a first-round majority.
seedRandom(20261027);
resetEngineState();
const smallCountry = { ...country, pop: 1200, scale: 1 };
const halfCandidates = makeCandidates();
const halfVotingData = generateVotingData(smallCountry);
assignVoterDistricts('URUGUAY', smallCountry);
const halfPoll = conductPoll(halfVotingData, halfCandidates, 1, smallCountry, false);
assert(halfPoll.blocStats?.length, 'Uruguay boundary fixture poll should include bloc statistics');
const halfResults = [50, 25, 13, 7, 5].map((percentage, index) => ({
  candidate: halfCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const halfFinal = finalizePresidentialElection({
  country: 'URUGUAY',
  results: halfResults,
  blocStats: fixtureBlocStats,
  votingData: halfVotingData,
  countryData: smallCountry,
  candidates: halfCandidates,
  pollNumber: 1,
});
assert(halfFinal, 'Uruguay exact-50% fixture should finalize');
assert(halfFinal.system === 'two-round' && halfFinal.runoff === true && !!halfFinal.secondRound,
  'Uruguay fixture with exactly 50% should advance to a runoff');
assert(halfFinal.finalistIds?.length === 2
  && halfFinal.finalistIds[0] === halfCandidates[0].id
  && halfFinal.finalistIds[1] === halfCandidates[1].id,
  'Uruguay exact-50% fixture finalists should be the top two candidates');
assert(halfFinal.secondRound.results.length === 2, 'Uruguay exact-50% runoff should contain two finalist rows');
checkBreakdown('exact-50% fixture first round', halfFinal.firstRound.regions, halfFinal.firstRound.results);
checkBreakdown('exact-50% fixture runoff', halfFinal.secondRound.regions, halfFinal.secondRound.results);
const halfTransfers = halfFinal.secondRound.transfers;
assert(Array.isArray(halfTransfers) && halfTransfers.length > 0, 'Uruguay runoff fixture should record transfer flows');
const halfFlow = halfTransfers.reduce((sum, entry) => sum + entry.count, 0);
assert(halfFlow === halfVotingData[0].length,
  'Uruguay runoff transfers should cover every voter, got ' + halfFlow + ' expected ' + halfVotingData[0].length);

// 5. Seeded campaign poll + finalize with the real five-bloc country and roster.
let runoffFixture;
let sawRunoff = false;
for (const seed of [20241027, 20241124]) {
  seedRandom(seed);
  resetEngineState();
  const seededCountry = { ...country, pop: 1400, scale: 1 };
  const seededCandidates = makeCandidates();
  const votingData = generateVotingData(seededCountry);
  assignVoterDistricts('URUGUAY', seededCountry);
  const poll = conductPoll(votingData, seededCandidates, 1, seededCountry, false);
  assert(poll.blocStats?.length, 'seed ' + seed + ': Uruguay poll is missing bloc statistics');
  const campaignRows = toPresidentialResultRows(poll.results);
  const campaignProjection = projectPresidentialRegions('URUGUAY', poll.blocStats, campaignRows);
  checkBreakdown('seed ' + seed + ' campaign projection', campaignProjection, campaignRows);
  const finalized = finalizePresidentialElection({
    country: 'URUGUAY',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: votingData.map(row => [...row]),
    countryData: seededCountry,
    candidates: seededCandidates,
    pollNumber: 1,
  });
  assert(finalized, 'seed ' + seed + ': Uruguay finalize returned no result');
  assert(finalized.system === 'two-round', 'seed ' + seed + ': Uruguay system should be two-round');
  assert(finalized.firstRound.results.every(row => typeof row.leader === 'string' && row.leader.length > 0),
    'seed ' + seed + ': Uruguay rows should be person-first');
  checkBreakdown('seed ' + seed + ' first round', finalized.firstRound.regions, finalized.firstRound.results);
  assert(JSON.stringify(finalized.firstRound.regions) === JSON.stringify(campaignProjection),
    'seed ' + seed + ': campaign projection should match finalized first round');
  const summary = summarizePresidentialUnits(finalized.firstRound.results, finalized.firstRound.regions);
  assert(summary && summary.closest && summary.biggest
    && summary.byCandidate.length === seededCandidates.length
    && summary.byCandidate.every(candidate => candidate.totalUnits === 19
      && candidate.unitsWon >= 0 && candidate.bestUnit),
    'seed ' + seed + ': Uruguay highlights should cover all candidates and 19 departments');
  assert(summary.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 19,
    'seed ' + seed + ': department wins should total 19');
  if (finalized.runoff) {
    sawRunoff = true;
    assert(finalized.secondRound && finalized.secondRound.results.length === 2,
      'seed ' + seed + ': Uruguay runoff should contain two finalists');
    checkBreakdown('seed ' + seed + ' runoff', finalized.secondRound.regions, finalized.secondRound.results);
    const transfers = finalized.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': Uruguay runoff transfers are missing');
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === votingData[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter');
    const finalists = new Set(finalized.finalistIds);
    const candidateIds = new Set(seededCandidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      'seed ' + seed + ': runoff transfers reference invalid candidates');
    runoffFixture = finalized;
  }
}
assert(sawRunoff && runoffFixture, 'expected at least one seeded Uruguay sample to reach the two-round runoff');
assert(runoffFixture.runoff === true && runoffFixture.finalistIds?.length === 2,
  'Uruguay runoff fixture should carry two finalists');

// 6. Declaration Night reveal plan, ordering, live shares and reveal key.
const firstPlan = buildPresidentialRevealPlan(config, runoffFixture.firstRound.regions);
assert(firstPlan && firstPlan.steps.length === 19 && firstPlan.regionOrder.length === 19,
  'Uruguay first-round Declaration Night plan should have 19 department steps');
assert(new Set(firstPlan.regionOrder).size === 19 && firstPlan.regionOrder.every(unit => districtIds.has(unit)),
  'Uruguay Declaration Night should declare each of the 19 departments once');
assert(firstPlan.steps.every((step, index) =>
  index === 0 || step.atMs > firstPlan.steps[index - 1].atMs),
  'Uruguay Declaration Night step times should increase');
assert(firstPlan.totalMs === firstPlan.steps[18].atMs && firstPlan.totalMs >= 10000,
  'Uruguay Declaration Night should last at least 10 seconds and match the final step');
assert(firstPlan.lastRegion === firstPlan.steps[18].region, 'Uruguay last declared department should match the final step');
const firstLeads = firstPlan.regionOrder.map(unit => {
  const shares = Object.values(runoffFixture.firstRound.regions.shares[unit]).sort((a, b) => b - a);
  return shares[0] - shares[1];
});
assert(firstLeads.every((lead, index) => index === 0 || lead <= firstLeads[index - 1] + 1e-9),
  'Uruguay Declaration Night should declare widest lead to closest');
const secondPlan = buildPresidentialRevealPlan(config, runoffFixture.secondRound.regions);
assert(secondPlan && secondPlan.steps.length === 19, 'Uruguay runoff Declaration Night plan should have 19 steps');
const revealState = { country: 'URUGUAY', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 };
const majorityRevealKey = presidentialRevealKey(revealState, majorityFinal);
const runoffRevealKey = presidentialRevealKey(revealState, runoffFixture);
assert(majorityRevealKey.startsWith('presidential|URUGUAY|') && majorityRevealKey.includes('|first|'),
  'Uruguay majority reveal key should identify the first-round result');
assert(runoffRevealKey.startsWith('presidential|URUGUAY|') && runoffRevealKey.includes('|runoff|'),
  'Uruguay runoff reveal key should identify the runoff result');
assert(majorityRevealKey !== runoffRevealKey, 'Uruguay reveal keys should distinguish majority and runoff results');
assert(Object.keys(presidentialDeclaredShares(runoffFixture.secondRound.regions, [], weights)).length === 0,
  'Uruguay declared shares should be empty with no declared departments');
const fullDeclared = presidentialDeclaredShares(runoffFixture.secondRound.regions, secondPlan.regionOrder, weights);
for (const row of runoffFixture.secondRound.results) {
  assert(Math.abs((fullDeclared[row.candidateId] ?? 0) - row.percentage) < 0.05,
    'Uruguay fully declared runoff share for ' + row.party + ' should converge to national ' + row.percentage);
}
const partialDeclared = presidentialDeclaredShares(runoffFixture.secondRound.regions, secondPlan.regionOrder.slice(0, 5), weights);
assert(Object.keys(partialDeclared).length === 2,
  'Uruguay partial declared shares should cover both finalists');

// 7. Withdrawal framework and presidential continuation.
const withdrawalCandidates = makeCandidates().map((candidate, index) => ({ ...candidate, is_player: index === 0 }));
const lowParty = withdrawalCandidates[1].party;
const highShares = {
  [withdrawalCandidates[0].party]: 60,
  [lowParty]: 4,
  [withdrawalCandidates[2].party]: 20,
  [withdrawalCandidates[3].party]: 10,
  [withdrawalCandidates[4].party]: 6,
};
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: highShares,
}));
const lowCurrent = highShares;
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'Uruguay low-polling minor candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 4
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'Uruguay withdrawal should remove only the low-polling candidate and protect the player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'Uruguay withdrawal endorsement should pick the closest remaining ideological ally');

const saveCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const winnerParty = runoffFixture.secondRound.results.find(row => row.candidateId === runoffFixture.winnerId)?.party
  ?? runoffFixture.firstRound.results.find(row => row.candidateId === runoffFixture.winnerId)?.party;
const continuationState = {
  country: 'URUGUAY',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  campaignTerm: 2,
  completedCampaignWeeks: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'national-pr' },
  presidential: runoffFixture,
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[1].id,
    party: withdrawalCandidates[1].party,
    leader: withdrawalCandidates[1].name,
    colour: withdrawalCandidates[1].colour,
    week: 4,
    voteShare: 4.2,
    lowPolls: 15,
    endorsement: {
      candidateId: withdrawalCandidates[0].id,
      party: withdrawalCandidates[0].party,
      leader: withdrawalCandidates[0].name,
    },
  }],
  pollResults: [],
  previousPollResults: {},
  initialPollResults: {},
  pollingHistory: [],
  politicalNews: [],
  pendingNews: [],
  playerEventNews: [],
};
assert(canContinuePresidentialElection(continuationState),
  'Uruguay finished presidential result should be continuable');
const continued = continuePresidentialElection(continuationState);
assert(continued.campaignType === 'presidential' && continued.country === 'URUGUAY'
  && continued.campaignTerm === 3 && continued.currentPoll === 0
  && continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'Uruguay continuation should start a fresh presidential term with no old result/withdrawals');
assert(Array.isArray(continued.incumbentGovernment) && continued.incumbentGovernment[0] === winnerParty,
  'Uruguay continuation should record the previous winner as incumbent president');

// 8. Save normalization round-trip and legacy defaults.
const rawSave = {
  country: 'URUGUAY',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  campaignTerm: 1,
  completedCampaignWeeks: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-fptp' },
  districtResults: { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(runoffFixture)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[1].id,
    party: withdrawalCandidates[1].party,
    leader: withdrawalCandidates[1].name,
    colour: withdrawalCandidates[1].colour,
    week: 4,
    voteShare: 4.2,
    lowPolls: 15,
    endorsement: {
      candidateId: withdrawalCandidates[0].id,
      party: withdrawalCandidates[0].party,
      leader: withdrawalCandidates[0].name,
    },
  }],
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Uruguay presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'Uruguay presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'Uruguay presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'Uruguay presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'Uruguay presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'Uruguay presidential system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'Uruguay runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential.firstRound.regions?.leaders ?? {}).length === 19,
  'Uruguay first-round 19-department breakdown should round-trip');
assert(Object.keys(normalized.presidential.secondRound?.regions?.leaders ?? {}).length === 19,
  'Uruguay runoff 19-department breakdown should round-trip');
for (const unit of Object.keys(normalized.presidential.firstRound.regions.leaders)) {
  assert(districtIds.has(unit), 'saved Uruguay breakdown should only use department ids');
  const shares = Object.values(normalized.presidential.firstRound.regions.shares[unit]);
  assert(Math.abs(shares.reduce((sum, value) => sum + value, 0) - 100) < 0.01,
    'saved Uruguay department shares should sum to 100');
}
assert(normalized.presidential.secondRound?.transfers?.length === runoffFixture.secondRound.transfers.length,
  'Uruguay runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'Uruguay presidential withdrawals and endorsement should round-trip');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy Uruguay presidential save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy Uruguay presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy Uruguay first-round-only save should not invent a runoff');
assert(Object.keys(legacyNormalized?.presidential?.firstRound.regions?.leaders ?? {}).length === 19,
  'legacy Uruguay save should preserve its 19-department breakdown');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'Uruguay campaign-phase presidential save should normalize without a result');

console.log('Uruguay presidential verification');
console.log('  Blocs: five positive Uruguay blocs sum to 1; country values match weighted bloc means');
console.log('  Map: 19 departments from geoBoundaries URY ADM1; 2,727,120 registered-voter weights; 2024-derived bloc profiles');
console.log('  Registration: URUGUAY qualifies for presidential campaigns and uses two-round');
console.log('  Copy: Article 151, absolute majority of voters, blank/null nuance, last Sunday of November, 19-department projection layer');
console.log('  Projection: 19 department units, local variation, weighted national anchoring, exact-50% runoff boundary');
console.log('  Reveal: 19-step Declaration Night widest-lead-to-closest, live share convergence, stable reveal keys');
console.log('  Withdrawals/continuation/saves: framework, next-term continuation and 19-department save round-trip/legacy defaults');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uruguay-presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-uruguay-presidential.ts');
  const bundle = path.join(tempDir, 'verify-uruguay-presidential.mjs');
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
    env: { ...process.env, PRESIDENTIAL_VERIFY_ROOT: root },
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
