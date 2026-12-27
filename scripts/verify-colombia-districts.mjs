#!/usr/bin/env node
// Deterministic verification for the COLOMBIA country, 33-department Chamber
// map (182 seats, 161 territorial + 21 approximated special seats), 2026
// electorate and bloc profiles, cifra repartidora/Hare allocation, modes,
// Atlas, saves and standalone two-round presidential campaign.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Colombia district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
  allocationMethodLabel,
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
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
  setEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { matchesCountrySearch } from ${JSON.stringify(path.join(root, 'src/lib/countrySearch.ts'))};
import { buildAtlasModel, displayCountryName, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { checkForPresidentialWithdrawals } from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  presidentialUnitCount,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { buildPresidentialRevealPlan, presidentialRevealKey } from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const countries = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'public/data/countries.json'), 'utf8'));
const parties = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'public/data/parties.json'), 'utf8'));
const eventVariables = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'public/data/event_variables.json'), 'utf8'));
const partyNames = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'public/data/party_names.json'), 'utf8'));
const places = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'src/data/places.json'), 'utf8'));
const leaderNames = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'src/data/leaderNames.json'), 'utf8'));
const reference = JSON.parse(readFileSync(path.join(process.env.COLOMBIA_VERIFY_ROOT, 'scripts/data/colombia-2026.json'), 'utf8'));

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const BLOC_IDS = [
  'progresismo_popular',
  'uribismo_seguridad',
  'conservadurismo_catolico',
  'centro_liberal_urbano',
  'maquinarias_regionales',
  'pueblos_territoriales',
];
const EXPECTED_SEATS = {
  'amazonas': 2,
  'antioquia': 20,
  'arauca': 2,
  'atlantico': 8,
  'bogota-dc': 21,
  'bolivar': 7,
  'boyaca': 7,
  'caldas': 5,
  'caqueta': 2,
  'casanare': 2,
  'cauca': 5,
  'cesar': 5,
  'choco': 2,
  'cordoba': 6,
  'cundinamarca': 8,
  'guainia': 2,
  'guaviare': 2,
  'huila': 5,
  'la-guajira': 2,
  'magdalena': 6,
  'meta': 3,
  'narino': 6,
  'norte-de-santander': 6,
  'putumayo': 2,
  'quindio': 3,
  'risaralda': 4,
  'san-andres': 2,
  'santander': 8,
  'sucre': 3,
  'tolima': 7,
  'valle-del-cauca': 15,
  'vaupes': 2,
  'vichada': 2,
};
const EXPECTED_ELECTORATE = {
  'amazonas': 57440, 'antioquia': 5404926, 'arauca': 223380, 'atlantico': 2133135,
  'bogota-dc': 6101479, 'bolivar': 1794168, 'boyaca': 1045700, 'caldas': 834103,
  'caqueta': 330453, 'casanare': 328998, 'cauca': 1078208, 'cesar': 931353,
  'choco': 363743, 'cordoba': 1406985, 'cundinamarca': 2288130, 'guainia': 36929,
  'guaviare': 70147, 'huila': 939740, 'la-guajira': 708871, 'magdalena': 1095749,
  'meta': 849587, 'narino': 1233757, 'norte-de-santander': 1382708, 'putumayo': 264820,
  'quindio': 504543, 'risaralda': 874695, 'san-andres': 54067, 'santander': 1867345,
  'sucre': 768586, 'tolima': 1177350, 'valle-del-cauca': 3800777, 'vaupes': 26162,
  'vichada': 58204,
};
const EXPECTED_REGION = {
  'amazonas': 'Amazonía', 'antioquia': 'Andina', 'arauca': 'Orinoquía', 'atlantico': 'Caribe',
  'bogota-dc': 'Bogotá D.C.', 'bolivar': 'Caribe', 'boyaca': 'Andina', 'caldas': 'Andina',
  'caqueta': 'Amazonía', 'casanare': 'Orinoquía', 'cauca': 'Pacífica', 'cesar': 'Caribe',
  'choco': 'Pacífica', 'cordoba': 'Caribe', 'cundinamarca': 'Andina', 'guainia': 'Amazonía',
  'guaviare': 'Amazonía', 'huila': 'Andina', 'la-guajira': 'Caribe', 'magdalena': 'Caribe',
  'meta': 'Orinoquía', 'narino': 'Pacífica', 'norte-de-santander': 'Andina', 'putumayo': 'Amazonía',
  'quindio': 'Andina', 'risaralda': 'Andina', 'san-andres': 'Caribe', 'santander': 'Andina',
  'sucre': 'Caribe', 'tolima': 'Andina', 'valle-del-cauca': 'Pacífica', 'vaupes': 'Amazonía',
  'vichada': 'Orinoquía',
};

// 1. Country, roster, event bank, places, lexicon, leader names and search.
const colombia = countries.COLOMBIA;
assert(colombia, 'COLOMBIA is missing from countries.json');
assert(Number.isInteger(colombia.pop) && colombia.pop >= 5000 && colombia.pop <= 10000,
  'COLOMBIA pop should be a reasonable synthetic electorate (5k-10k)');
assert(Number.isFinite(colombia.scale) && colombia.scale === 10000, 'COLOMBIA scale should be 10000');
assert(AXES.every(axis => typeof colombia.vals[axis] === 'number' && Math.abs(colombia.vals[axis]) <= 100),
  'COLOMBIA vals must define all seven axes in -100..100');
assert(colombia.hos === 'Abelardo de la Espriella',
  'COLOMBIA head of state should be Abelardo de la Espriella (took office 7 August 2026)');
assert(colombia.headOfGovernmentTitle === 'President', 'COLOMBIA headOfGovernmentTitle should be President');
assert(colombia.blocs?.length === 6, 'COLOMBIA must define six voter blocs');
assert(new Set(colombia.blocs.map(bloc => bloc.id)).size === 6, 'COLOMBIA bloc ids must be unique');
assert(JSON.stringify(colombia.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'COLOMBIA bloc ids mismatch');
assert(Math.abs(colombia.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9,
  'COLOMBIA bloc weights must sum to 1');
for (const bloc of colombia.blocs) {
  assert(bloc.weight > 0 && Number.isFinite(bloc.weight), 'COLOMBIA bloc ' + bloc.id + ' invalid weight');
  assert(Number.isFinite(bloc.variance) && bloc.variance > 0, 'COLOMBIA bloc ' + bloc.id + ' invalid variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number' && Math.abs(bloc.center[axis]) <= 100),
    'COLOMBIA bloc ' + bloc.id + ' missing or invalid center axis');
  assert(Object.keys(bloc.salience ?? {}).length > 0
    && Object.entries(bloc.salience).every(([axis, value]) => AXES.includes(axis) && value > 0),
  'COLOMBIA bloc ' + bloc.id + ' invalid salience');
}
assert(colombia.leaderNameWeights?.hispanic > 0 && colombia.leaderNameWeights?.colombian_afro > 0,
  'COLOMBIA should combine Hispanic and Afro-Colombian/Pacific leader name pools');
for (const poolId of ['hispanic', 'colombian_afro']) {
  const pool = leaderNames[poolId];
  assert(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'leaderNames.json ' + poolId + ' must have at least 10 first and last names');
  assert(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length,
    poolId + ' first names must be unique');
  assert(new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    poolId + ' last names must be unique');
}

const colombiaParties = parties.COLOMBIA;
assert(Array.isArray(colombiaParties) && colombiaParties.length === 8,
  'COLOMBIA roster should have eight parties');
const roster = Object.fromEntries(colombiaParties.map(party => [party.party, party]));
for (const [name, leader, colour] of [
  ['Historic Pact', 'Gustavo Petro', '#8F3292'],
  ['Democratic Center', 'Gabriel Vallejo', '#63B9EA'],
  ['Colombian Liberal Party', 'César Gaviria', '#E0040B'],
  ['Colombian Conservative Party', 'Omar Yepes', '#1351BC'],
  ['Party of the U', 'Dilian Francisca Toro', '#E87E13'],
  ['Radical Change', 'Enrique Vargas Lleras', '#00529E'],
  ['Green Alliance', 'Carolina Espitia', '#008431'],
  ['Defenders of the Homeland', 'Abelardo de la Espriella', '#C9A227'],
]) {
  assert(roster[name], 'COLOMBIA roster missing ' + name);
  assert(roster[name].name === leader, name + ' leader should be ' + leader + ', found ' + roster[name].name);
  assert(roster[name].colour.toUpperCase() === colour.toUpperCase(), name + ' colour mismatch');
}
assert(new Set(colombiaParties.map(party => party.colour.toLowerCase())).size === 8,
  'COLOMBIA party colours must be distinct');
for (const party of colombiaParties) {
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'COLOMBIA party ' + party.party + ' invalid colour');
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    'COLOMBIA party ' + party.party + ' must define all seven axes in -100..100');
}

const vars = eventVariables.countrySpecific.COLOMBIA;
assert(vars, 'event_variables.json missing COLOMBIA bank');
for (const key of ['newspaper', 'company', 'region', 'city', 'foreign_country']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'COLOMBIA event variables missing ' + key);
}
assert(places.COLOMBIA?.length >= 5 && places.COLOMBIA.length <= 7,
  'places.json needs 5-7 curated COLOMBIA places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places.COLOMBIA) {
  assert(vars.city.includes(place.city), 'COLOMBIA place city not in variable bank: ' + place.city);
  assert(vars.region.includes(place.region), 'COLOMBIA place region not in variable bank: ' + place.region);
  assert(place.tags.every(tag => validTags.has(tag)), 'COLOMBIA place has invalid tag');
  assert(Array.isArray(place.blocs) && place.blocs.length > 0
    && place.blocs.every(id => BLOC_IDS.includes(id)), 'COLOMBIA place has unknown bloc');
}
const lexicon = partyNames.countries.COLOMBIA;
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing COLOMBIA lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'COLOMBIA lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'COLOMBIA lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'COLOMBIA lexicon ' + field + ' has duplicates');
}
assert(matchesCountrySearch('COLOMBIA', 'Gustavo Petro', 'colombian')
  && matchesCountrySearch('COLOMBIA', 'Gustavo Petro', 'republic of colombia')
  && matchesCountrySearch('COLOMBIA', 'Gustavo Petro', 'republica de colombia'),
'countrySearch should match Colombian aliases and accents');

// 2. Reference data and map configuration.
assert(reference.country === 'COLOMBIA' && reference.checkedDate === '2026-12-27',
  'Colombia reference metadata mismatch');
assert(reference.departments.length === 33, 'reference must cover 33 departments');
assert(JSON.stringify(reference.blocs) === JSON.stringify(BLOC_IDS), 'reference bloc ids mismatch');
assert(reference.nationalTotals.registeredVotersCongress2026 === 41287084
  && reference.nationalTotals.domesticRegisteredVoters === 40036238
  && reference.nationalTotals.overseasRegisteredVoters === 1250846,
'reference 2026 census totals mismatch');
assert(reference.nationalTotals.chamberTotalSeats === 182
  && reference.nationalTotals.chamberTerritorialSeats === 161
  && reference.nationalTotals.chamberNonTerritorialSeats === 21
  && reference.nationalTotals.senateTotalSeats === 103,
'reference chamber/senate totals should reflect the 2026-2030 Congress (182/103)');
assert(reference.nationalTotals.firstRound2026.deLaEspriella === 10366143
  && reference.nationalTotals.firstRound2026.cepeda === 9703921
  && reference.nationalTotals.secondRound2026.deLaEspriella === 12960166
  && reference.nationalTotals.secondRound2026.cepeda === 12708312,
'reference 2026 presidential totals mismatch');

const config = getCountryDistricts('COLOMBIA');
assert(config, 'COLOMBIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Colombia should use an admin mapKind');
assert(config.districts.length === 33, 'expected 33 departments, found ' + config.districts.length);
assert(config.groups.length === 33, 'expected 33 seat groups, found ' + config.groups.length);
assert(config.thresholds === undefined, 'Colombia must use per-department thresholds, not country-level thresholds');
assert(!config.nationalList, 'Colombia is 33 departmental groups, not a national list');
assert(typeof config.source?.source === 'string'
  && /geoBoundaries/.test(config.source.source) && /COL ADM1/.test(config.source.source)
  && /Registraduria/.test(config.source.source) && /Decreto/.test(config.source.source)
  && /EU EOM/.test(config.source.source),
  'source attribution should cite geoBoundaries, Registraduría, decrees and EU EOM');
assert(/Creative Commons Attribution 4\\.0/.test(config.source?.license ?? ''),
  'source licence should record CC BY 4.0');
assert(/182/.test(config.source?.note ?? '') && /21/.test(config.source?.note ?? '')
  && /161/.test(config.source?.note ?? '') && /largest remainder/i.test(config.source?.note ?? '')
  && /approximat/i.test(config.source?.note ?? '') && /heuristic/i.test(config.source?.note ?? '')
  && /open-list/i.test(config.source?.note ?? '') && /inset/i.test(config.source?.note ?? ''),
  'source note must document 182/161/21 seats, the special-seat approximation, bloc heuristic, open-list gap and inset');

const districtIds = new Set();
const districtById = new Map();
let totalElectorate = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, 'unexpected district id ' + district.id);
  assert(typeof district.name === 'string' && district.name.length > 0, district.id + ' missing name');
  assert(district.nation === 'Colombia', district.id + ' nation should be Colombia');
  assert(district.region === EXPECTED_REGION[district.id], district.id + ' region mismatch');
  assert(district.weight === EXPECTED_ELECTORATE[district.id],
    district.id + ': expected electorate ' + EXPECTED_ELECTORATE[district.id] + ', found ' + district.weight);
  totalElectorate += district.weight;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700, district.id + ' label outside 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path), district.id + ' has invalid SVG path');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all six Colombia blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.001, district.id + ' bloc shares sum to ' + sum);
}
assert(districtIds.size === 33, 'expected 33 unique departments');
assert(totalElectorate === 40036238, '2026 domestic electorate should total 40,036,238, found ' + totalElectorate);
assert(districtById.get('bogota-dc').weight === 6101479
  && districtById.get('antioquia').weight === 5404926
  && districtById.get('valle-del-cauca').weight === 3800777
  && districtById.get('vaupes').weight === 26162
  && districtById.get('san-andres').weight === 54067,
  'key 2026 registered-voter weights mismatch');

// Geographic bloc anchors from the documented 2026 presidential heuristic.
const bloc = (id, name) => districtById.get(id).blocs[name];
assert(bloc('choco', 'pueblos_territoriales') > 0.23
  && bloc('choco', 'pueblos_territoriales') >= Math.max(...config.districts.map(d => d.blocs.pueblos_territoriales)) - 1e-9,
  'Chocó should lead pueblos_territoriales');
assert(bloc('norte-de-santander', 'uribismo_seguridad') > 0.35
  && bloc('norte-de-santander', 'uribismo_seguridad') >= Math.max(...config.districts.map(d => d.blocs.uribismo_seguridad)) - 1e-9,
  'Norte de Santander should lead uribismo_seguridad');
assert(bloc('huila', 'conservadurismo_catolico') > 0.20
  && bloc('huila', 'conservadurismo_catolico') >= Math.max(...config.districts.map(d => d.blocs.conservadurismo_catolico)) - 1e-9,
  'Huila should lead conservadurismo_catolico');
assert(bloc('bogota-dc', 'centro_liberal_urbano') > 0.20
  && bloc('bogota-dc', 'centro_liberal_urbano') >= Math.max(...config.districts.map(d => d.blocs.centro_liberal_urbano)) - 1e-9,
  'Bogotá should lead centro_liberal_urbano');
assert(bloc('sucre', 'maquinarias_regionales') > 0.20
  && bloc('sucre', 'maquinarias_regionales') >= Math.max(...config.districts.map(d => d.blocs.maquinarias_regionales)) - 1e-9,
  'Sucre should lead maquinarias_regionales');
assert(bloc('putumayo', 'progresismo_popular') > 0.40 && bloc('choco', 'progresismo_popular') > 0.40,
  'Putumayo and Chocó should be strong progresismo_popular anchors');

// North-up / west-left mainland orientation and San Andrés inset placement.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['la-guajira', 'amazonas'],
  ['la-guajira', 'narino'],
  ['norte-de-santander', 'putumayo'],
  ['antioquia', 'caqueta'],
  ['magdalena', 'cauca'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['choco', 'arauca'],
  ['narino', 'guainia'],
  ['valle-del-cauca', 'vichada'],
  ['cauca', 'meta'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored: ' + west + ' should be left of ' + east);
}
assert(Math.abs(labelOf('bogota-dc')[0] - labelOf('cundinamarca')[0]) < 40
  && Math.abs(labelOf('bogota-dc')[1] - labelOf('cundinamarca')[1]) < 40,
  'Bogotá label should sit near Cundinamarca');
assert(labelOf('san-andres')[0] > 700 && labelOf('san-andres')[1] > 480,
  'San Andrés should sit in the right-hand inset box');

const groupIds = new Set();
let totalSeats = 0;
let twoSeatGroups = 0;
const seatById = new Map();
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.id in EXPECTED_SEATS, 'unexpected group id ' + group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    'group ' + group.id + ' must map exactly one department');
  const district = districtById.get(group.id);
  assert(district && group.name === district.name, 'group ' + group.id + ' name should match district');
  assert(group.seats === EXPECTED_SEATS[group.id],
    group.id + ': expected ' + EXPECTED_SEATS[group.id] + ' seats, found ' + group.seats);
  seatById.set(group.id, group.seats);
  totalSeats += group.seats;
  if (group.seats === 2) {
    twoSeatGroups += 1;
    assert(group.allocation === 'hare-largest-remainder', group.id + ' two-seat department must use Hare quota');
    assert(group.threshold === 15, group.id + ' two-seat department threshold must be 15% (30% of quota)');
  } else {
    assert(group.seats >= 3, group.id + ' department should have at least 2 seats');
    assert(group.allocation === 'd-hondt', group.id + ' should use cifra repartidora/D’Hondt');
    assert(Math.abs(group.threshold - Math.round(50 / group.seats * 10000) / 10000) < 1e-9,
      group.id + ' threshold should be 50/seats percent');
  }
}
assert(twoSeatGroups === 12, 'expected 12 two-seat department groups, found ' + twoSeatGroups);
assert(totalSeats === 182, 'expected 182 Chamber seats, found ' + totalSeats);
assert(seatById.get('bogota-dc') === 21 && seatById.get('antioquia') === 20
  && seatById.get('valle-del-cauca') === 15 && seatById.get('amazonas') === 2
  && seatById.get('vaupes') === 2, 'key departmental seat approximation mismatch');
assert(config.districts.every(district => groupIds.has(district.id)), 'every department needs a seat group');

// Modes, copy, unit words and metadata.
assert(JSON.stringify(availableElectionModes('COLOMBIA')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected Colombia modes ' + JSON.stringify(availableElectionModes('COLOMBIA')));
assert(!availableElectionModes('COLOMBIA').includes('district-fptp'), 'Colombia should not offer FPTP');
assert(!isNationalListMode('COLOMBIA', 'district-pr'), 'Colombia is 33 departmental groups, not one national list');
assert(districtSeatCount('COLOMBIA', 'district-pr') === 182,
  'districtSeatCount for Colombia should be 182');
assert(allocationMethodLabel('d-hondt') === 'D’Hondt', 'allocation method label mismatch');
assert(electionModeLabel('COLOMBIA', 'district-pr') === 'Chamber of Representatives',
  'Colombia Chamber mode label mismatch');
const description = electionModeDescription('COLOMBIA', 'district-pr');
assert(/182/.test(description) && /161/.test(description) && /21/.test(description)
  && /33 departments/.test(description) && /cifra repartidora/.test(description)
  && /D.Hondt/.test(description) && /Hare/.test(description) && /50%/.test(description)
  && /30%/.test(description) && /approximat/i.test(description) && /not/i.test(description),
'Colombia Chamber description should explain 182/161/21 seats, rules and approximations');
const summary = modeSummary('COLOMBIA', 'district-pr');
assert(/182 seats/.test(summary) && /33 departments/.test(summary) && /cifra repartidora/.test(summary)
  && /92 majority/.test(summary), 'unexpected Colombia mode summary ' + summary);
assert(electionModeLabel('COLOMBIA', 'national-pr').includes('Senate'),
  'Colombia national-pr mode should be labelled for the Senate');
const senateDescription = electionModeDescription('COLOMBIA', 'national-pr');
assert(/103/.test(senateDescription) && /100/.test(senateDescription) && /3%/.test(senateDescription)
  && /indigenous/i.test(senateDescription) && /national vote-share/i.test(senateDescription),
'Colombia national-pr copy should explain the 103-seat Senate and the vote-share game mode');
const unitWords = unitWordsForCountry('COLOMBIA');
assert(unitWords.district.one === 'department' && unitWords.district.many === 'departments'
  && unitWords.district.label === 'Departments', 'unexpected Colombia district unit words');
assert(unitWords.region.one === 'natural region' && unitWords.region.many === 'natural regions',
  'unexpected Colombia region unit words');
assert(displayCountryName('COLOMBIA') === 'Colombia', 'displayCountryName(COLOMBIA) should be Colombia');

// 3. Allocation fixtures: cifra repartidora (D'Hondt) for >=3 seats and Hare
//    quota for 2-seat departments, with group thresholds applied to each group.
function referenceDHondt(votes, ids, seats, threshold = 0) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const passing = threshold > 0 && total > 0
    ? positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-9)
    : positive;
  const candidates = passing.length ? passing : positive;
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
function referenceHare(votes, ids, seats, threshold = 0) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const passing = threshold > 0 && total > 0
    ? positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-9)
    : positive;
  const candidates = passing.length ? passing : positive;
  const validTotal = candidates.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (seats <= 0 || !candidates.length || validTotal <= 0) return result;
  const quota = validTotal / seats;
  const remainders = [];
  let assigned = 0;
  for (const id of candidates) {
    const value = votes[String(id)] ?? 0;
    const exact = value / quota;
    const base = Math.min(seats, Math.floor(exact + 1e-9));
    result[String(id)] = base;
    assigned += base;
    remainders.push({ id, remainder: exact - base, votes: value });
  }
  remainders.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let remaining = seats - assigned;
  let index = 0;
  while (remaining > 0) {
    const entry = remainders[index % remainders.length];
    result[String(entry.id)] += 1;
    remaining -= 1;
    index += 1;
  }
  return result;
}

const ids = [1, 2, 3, 4, 5, 6];
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
const fullVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000, 6: 0 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 182, 'expected totalSeats 182, found ' + fullResult.totalSeats);
assert(fullResult.groups.length === 33, 'expected 33 group allocations, found ' + fullResult.groups.length);
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = group.allocation === 'hare-largest-remainder'
    ? referenceHare(fullVotes, ids, group.seats, group.threshold)
    : referenceDHondt(fullVotes, ids, group.seats, group.threshold);
  const actual = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actual, 'missing group result ' + group.id);
  assert(sumSeats(actual.seats) === group.seats,
    group.id + ' seat total mismatch: ' + sumSeats(actual.seats));
  for (const id of ids) {
    assert((actual.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)]
        + ' seats, found ' + (actual.seats[String(id)] ?? 0));
    fullExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    'party ' + id + ' national seat total mismatch');
}
assert(sumSeats(fullResult.seatsByParty) === 182, 'full fixture seat totals must sum to 182');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// Two-seat threshold boundary: exactly 15% qualifies, 14.99% is excluded.
const boundaryVotes = { 1: 5000, 2: 2000, 3: 1499, 4: 501, 5: 500, 6: 500 };
const boundaryUniform = uniform(boundaryVotes);
const boundaryResult = allocateDistrictSeats('district-pr', config, boundaryUniform, ids);
const twoSeatGroup = config.groups.find(group => group.id === 'amazonas');
assert(twoSeatGroup?.seats === 2 && twoSeatGroup.threshold === 15,
  'Amazonas should be a 2-seat 15% threshold fixture');
const expectedBoundary = referenceHare(boundaryVotes, ids, 2, 15);
const actualBoundary = boundaryResult.groups.find(entry => entry.groupId === 'amazonas');
for (const id of ids) {
  assert((actualBoundary?.seats[String(id)] ?? 0) === expectedBoundary[String(id)],
    'Amazonas 15% boundary mismatch for party ' + id);
}
assert((actualBoundary?.seats['2'] ?? 0) > 0, 'party above 15% in a 2-seat department must qualify');
assert((actualBoundary?.seats['3'] ?? 0) === 0, 'party at 14.99% in a 2-seat department must be excluded');
const controlVotes = { 1: 6000, 2: 1400, 3: 1300, 4: 1000, 5: 200, 6: 100 };
const controlUniform = uniform(controlVotes);
const controlFiltered = allocateDistrictSeats('district-pr', config, controlUniform, ids);
assert(!((controlFiltered.groups.find(entry => entry.groupId === 'amazonas')?.seats['2'] ?? 0) > 0),
  '14% list must be excluded in a 2-seat department when another list clears 15%');
const noThresholdTwoSeat = allocateDistrictSeats('district-pr', {
  ...config,
  groups: config.groups.map(group => group.id === 'amazonas' ? { ...group, threshold: undefined } : group),
}, controlUniform, ids);
assert((noThresholdTwoSeat.groups.find(entry => entry.groupId === 'amazonas')?.seats['2'] ?? 0) > 0,
  'without threshold the 14% list should win a remainder seat (proves the filter)');

// Per-group threshold is not pooled nationally: 2.3% is below Bogotá's
// 50/21 = 2.38095% threshold and is excluded there, while a 25% list in
// 3-seat Meta still wins seats there despite its low national pooled share.
const splitVotes = config.districts.map(district => ({
  districtId: district.id,
  votes: district.id === 'bogota-dc'
    ? { 1: 40000, 2: 30000, 3: 20000, 4: 7700, 5: 2300, 6: 0 }
    : district.id === 'meta'
      ? { 1: 30000, 2: 20000, 3: 15000, 4: 10000, 5: 25000, 6: 0 }
      : { ...fullVotes },
}));
const splitResult = allocateDistrictSeats('district-pr', config, splitVotes, ids);
assert((splitResult.groups.find(entry => entry.groupId === 'bogota-dc')?.seats['5'] ?? 0) === 0,
  '2.3% list in Bogotá must miss the 50/21% threshold');
assert((splitResult.groups.find(entry => entry.groupId === 'meta')?.seats['5'] ?? 0) > 0,
  '25% list in 3-seat Meta must still win seats despite the Bogotá miss');
const allBelowVotes = { 1: 47000, 2: 26000, 3: 17000, 4: 5000, 5: 2000, 6: 3000 };
const allBelow = allocateDistrictSeats('district-pr', config, uniform(allBelowVotes), ids);
assert((allBelow.seatsByParty['5'] ?? 0) === 0 && (allBelow.seatsByParty['6'] ?? 0) === 0,
  'lists below threshold in every department must win no seats');
assert(sumSeats(allBelow.seatsByParty) === 182, 'all-below fixture must still allocate 182 seats');

// Method separation and zero-vote guard.
const smallVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000, 6: 0 };
const sainteLagueConfig = { ...config, groups: config.groups.map(group => ({ ...group, allocation: 'sainte-lague' })) };
const smallDHondt = allocateDistrictSeats('district-pr', config, uniform(smallVotes), ids);
const smallSainte = allocateDistrictSeats('district-pr', sainteLagueConfig, uniform(smallVotes), ids);
assert(JSON.stringify(smallDHondt.seatsByParty) !== JSON.stringify(smallSainte.seatsByParty),
  'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((smallDHondt.seatsByParty['1'] ?? 0) > (smallSainte.seatsByParty['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë');
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0 && zeroResult.totalSeats === 182,
  'zero-vote departments must award no seats while keeping 182 configured seats');

// Mandate helpers use threshold-filtered seat totals.
const partyName = id => 'Party ' + id;
const fixturePolls = ids.map(id => ({
  candidate: { id, name: 'Leader ' + id, party: partyName(id), colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 2 },
  votes: fullVotes[id],
  percentage: fullVotes[id] / 100,
  seats: fullResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 182 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)]) - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by seat totals');

// Atlas model summary for the 33-department Chamber.
const atlasCandidates = ids.map(id => ({
  id, name: 'Leader ' + id, party: partyName(id), colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], is_player: false,
}));
const atlasState = {
  country: 'COLOMBIA',
  countryData: { pop: 5306, scale: 10000, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: ids.map(id => ({
    candidate: atlasCandidates.find(candidate => candidate.id === id),
    votes: fullVotes[id], percentage: fullVotes[id] / 100, seats: fullResult.seatsByParty[String(id)] ?? 0,
  })),
  districtResults: fullResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Colombia district results');
assert(atlas.totalSeats === 182 && atlas.majoritySeats === 92,
  'Atlas should show 182 seats with a 92-seat majority');
assert(atlas.districts.length === 33 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 33 departments');
assert(atlas.regions.length === 6, 'Atlas should group departments into 6 natural regions, found ' + atlas.regions.length);
assert(atlas.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 182,
  'Atlas natural regions should sum to 182 seats');
assert(atlas.seatAllocationLevel === 'district', 'Colombia seat allocation level should be district');

// Chamber save normalization round-trip and corruption rejection.
const rawSave = {
  country: 'COLOMBIA', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: { vals: { prog_cons: 3, nat_glob: -10, env_eco: -3, soc_cap: 6, pac_mil: 16, auth_ana: 0, rel_sec: 6 }, pop: 5306, scale: 10000, headOfGovernmentTitle: 'President' },
  candidates: ids.map(id => ({ id, party: partyName(id), name: 'Leader ' + id, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...(id === 1 ? { is_player: true } : {}) })),
  playerCandidate: { id: 1, party: partyName(1), name: 'Leader 1', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], is_player: true },
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Colombia district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Colombia district-pr mode must survive save normalization');
assert(normalized.districtResults?.totalSeats === 182
  && normalized.districtResults?.groups.length === 33
  && normalized.districtResults?.districts.length === 33,
'Colombia district results should round-trip with 33 groups and 182 seats');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(fullResult.seatsByParty),
  'Colombia seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...fullResult, totalSeats: 181 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'inconsistent Colombia totalSeats should be dropped during save normalization');
const badGroups = structuredClone(rawSave);
badGroups.districtResults = {
  ...fullResult,
  groups: fullResult.groups.map((group, index) => index === 0
    ? { ...group, seats: { ...group.seats, '1': (group.seats['1'] ?? 0) + 1 } }
    : group),
};
assert(normalizeGameState(badGroups)?.districtResults === undefined,
  'inconsistent Colombia group seat total should be dropped during save normalization');

// 4. Presidential election mode: two-round national popular vote with the same
//    33 departments as a local projection/map layer.
assert(supportsPresidentialCampaign('COLOMBIA'), 'COLOMBIA should offer the presidential campaign type');
assert(presidentialSystemForCountry('COLOMBIA') === 'two-round', 'COLOMBIA presidential system must be two-round');
assert(presidentialSystemLabel('COLOMBIA') === 'Two-round national vote', 'COLOMBIA system label mismatch');
assert(presidentialCampaignSummary('COLOMBIA') === 'Two-round national vote',
  'COLOMBIA campaign summary should be Two-round national vote');
assert(presidentialUnitCount(config) === 33, 'COLOMBIA presidential projection should resolve 33 units');
assert(config.presidentialUnit === 'district', 'COLOMBIA presidentialUnit must be district');
assert(config.presidentialUnitLabels?.one === 'department' && config.presidentialUnitLabels?.many === 'departments',
  'COLOMBIA presidentialUnitLabels should be department/departments');
const card = presidentialCampaignCardDescription('COLOMBIA');
assert(/Colombia/.test(card) && /more than 50%/.test(card) && /runoff/.test(card) && /three weeks/.test(card),
  'COLOMBIA campaign card should explain the majority rule and three-week runoff');
const explainer = presidentialCampaignExplainer('COLOMBIA');
assert(/Colombia/.test(explainer) && /more than 50%/.test(explainer) && /three weeks/.test(explainer)
  && /33 departments/.test(explainer) && /not an electoral college/.test(explainer)
  && /party’s leader/.test(explainer) && /blank ballots/.test(explainer)
  && /not modelled/.test(explainer) && /Parliamentary seats are not used/.test(explainer),
'COLOMBIA explainer should explain the two-round rule, 33 projection departments, limits and parliament');
const candidateExplainer = presidentialCandidateExplainer('COLOMBIA');
assert(/party’s leader/.test(candidateExplainer) && /more than 50%/.test(candidateExplainer)
  && /runoff/.test(candidateExplainer) && /running mate/.test(candidateExplainer)
  && /blank-ballot/.test(candidateExplainer),
'COLOMBIA candidate explainer should describe two-round voting and the candidate abstraction');

const colWeights = presidentialRegionWeights('COLOMBIA');
assert(colWeights, 'COLOMBIA presidential weights should resolve');
const colWeightKeys = Object.keys(colWeights);
assert(colWeightKeys.length === 33, 'COLOMBIA presidential weights should cover 33 departments, found ' + colWeightKeys.length);
assert(Math.abs(colWeightKeys.reduce((sum, key) => sum + colWeights[key], 0) - 1) < 1e-9,
  'COLOMBIA presidential weights should sum to 1');
assert(Math.abs(colWeights['bogota-dc'] - 6101479 / 40036238) < 1e-12
  && Math.abs(colWeights['valle-del-cauca'] - 3800777 / 40036238) < 1e-12,
'COLOMBIA presidential weights should match the 2026 department electorates');
const colDistrictNames = new Set(config.districts.map(district => district.name));

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

seedRandom(20260621);
resetEngineState();
const colCandidates = colombiaParties.map((party, index) => createCandidate(
  index + 1, party.name, party.party, party.prog_cons, party.nat_glob, party.env_eco,
  party.soc_cap, party.pac_mil, party.auth_ana, party.rel_sec, party.colour,
  party.swing, party.nascent_penalty, party.scope,
));
const colVotingData = generateVotingData(colombia);
assignVoterDistricts('COLOMBIA', colombia);
const colPoll = conductPoll(colVotingData, colCandidates, 1, colombia, false, undefined, undefined, undefined, config, { recordChoices: true });
assert(colPoll.blocStats?.length === 6, 'COLOMBIA presidential fixture poll should include six bloc statistics');
const colBaseEngine = getEngineState();

function setColEngine(overrides) {
  const snapshot = colBaseEngine;
  setEngineState({
    lastChoices: snapshot.lastChoices ? [...snapshot.lastChoices] : null,
    initialChoices: snapshot.initialChoices ? [...snapshot.initialChoices] : null,
    voterBlocIds: snapshot.voterBlocIds ? [...snapshot.voterBlocIds] : null,
    voterBlocIntentions: snapshot.voterBlocIntentions ? [...snapshot.voterBlocIntentions] : null,
    voterBlocOrigins: snapshot.voterBlocOrigins ? [...snapshot.voterBlocOrigins] : null,
    voterDistricts: snapshot.voterDistricts ? [...snapshot.voterDistricts] : null,
    voterAttachments: snapshot.voterAttachments ? [...snapshot.voterAttachments] : null,
    openingStreaks: snapshot.openingStreaks ? [...snapshot.openingStreaks] : null,
    initialPartyNames: snapshot.initialPartyNames ? { ...snapshot.initialPartyNames } : undefined,
    highestCandidateId: snapshot.highestCandidateId,
    ...(overrides ?? {}),
  });
}

function checkColBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': department breakdown is missing');
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 33, label + ': expected 33 department units, found ' + regions.length);
  assert(new Set(regions).size === 33, label + ': department keys must be unique');
  assert(regions.every(region => districtById.has(region) && breakdown.shares[region]),
    label + ': leaders and shares must cover all 33 departments');
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': department share profiles should vary by local bloc composition');
  for (const region of regions) {
    const shares = breakdown.shares[region];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + region + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + region + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[region] === bestId,
      label + ': ' + region + ' leader ' + breakdown.leaders[region] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (colWeights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      label + ': ' + row.party + ' weighted department average ' + aggregated.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 33, label + ': map units should be 33 departments, found ' + units.length);
  assert(units.every(unit => districtById.get(unit.key)?.name === unit.name),
    label + ': map units should carry the department names');
  assert(new Set(units.map(unit => unit.key)).size === 33
    && new Set(units.map(unit => unit.name)).size === 33,
    label + ': map unit keys and names should be unique');
  assert(units.every(unit => colDistrictNames.has(unit.name)),
    label + ': map unit names should be department names');
  for (const district of config.districts) {
    assert(presidentialDistrictUnitKey(district, config) === district.id,
      district.id + ' presidential district key should be its department ID');
    assert(presidentialMapUnitKey(district, breakdown, config) === district.id,
      district.id + ' map key should resolve to its department ID');
    assert(presidentialMapUnitLabel(config, district.id) === district.name,
      district.id + ' map label should match its department name');
  }
}

const colCampaignRows = toPresidentialResultRows(colPoll.results);
const colCampaignProjection = projectPresidentialRegions('COLOMBIA', colPoll.blocStats, colCampaignRows);
checkColBreakdown('campaign projection', colCampaignProjection, colCampaignRows);

setColEngine();
const colFinalized = finalizePresidentialElection({
  country: 'COLOMBIA',
  results: colPoll.results,
  blocStats: colPoll.blocStats,
  votingData: colVotingData.map(row => [...row]),
  countryData: colombia,
  candidates: colCandidates,
  pollNumber: 1,
  districtConfig: config,
});
assert(colFinalized, 'COLOMBIA presidential finalize should return a result');
assert(colFinalized.system === 'two-round', 'COLOMBIA result must record the two-round system');
checkColBreakdown('seeded first round', colFinalized.firstRound.regions, colFinalized.firstRound.results);
assert(JSON.stringify(colFinalized.firstRound.regions) === JSON.stringify(colCampaignProjection),
  'COLOMBIA campaign department projection should match finalized first-round projection');
if (colFinalized.runoff) {
  assert(colFinalized.secondRound, 'COLOMBIA seeded runoff should include a second round');
  checkColBreakdown('seeded runoff', colFinalized.secondRound.regions, colFinalized.secondRound.results);
} else {
  const seededSorted = [...colFinalized.firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  assert(colFinalized.winnerId === seededSorted[0].candidateId,
    'COLOMBIA first-round winner should be the national vote leader');
}

const colPlan = buildPresidentialRevealPlan(config, colFinalized.firstRound.regions);
assert(colPlan, 'COLOMBIA presidential result should build a reveal plan');
assert(colPlan.steps.length === 33 && colPlan.regionOrder.length === 33,
  'COLOMBIA presidential reveal should have 33 department steps, found ' + colPlan.steps.length);
assert(new Set(colPlan.regionOrder).size === 33
  && colPlan.regionOrder.every(region => districtById.has(region)),
  'COLOMBIA presidential reveal should declare each of the 33 departments once');
assert(colPlan.steps.every((step, index) => step.region === colPlan.regionOrder[index]
  && step.atMs >= 0 && (index === 0 || step.atMs >= colPlan.steps[index - 1].atMs)),
  'COLOMBIA presidential reveal steps should be chronological');
assert(colPlan.lastRegion === colPlan.regionOrder[32] && colPlan.totalMs === colPlan.steps[32].atMs,
  'COLOMBIA presidential reveal total/last department mismatch');
const colRevealKey = presidentialRevealKey(
  { country: 'COLOMBIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 1 },
  colFinalized,
);
assert(colRevealKey.startsWith('presidential|COLOMBIA|') && colRevealKey.includes(colFinalized.runoff ? '|runoff' : '|first'),
  'COLOMBIA presidential reveal key mismatch: ' + colRevealKey);

function finalizeColFixture(entries, options) {
  const results = entries.map(entry => {
    const candidate = colCandidates.find(item => item.id === entry.candidateId);
    assert(candidate, 'unknown COLOMBIA fixture candidate ' + entry.candidateId);
    return { candidate, votes: Math.round(entry.percentage * 100), percentage: entry.percentage };
  });
  const fallbackChoices = colVotingData[0].map((_, index) =>
    colCandidates[index % colCandidates.length].id);
  setColEngine({ lastChoices: (options && options.firstChoices) ?? fallbackChoices });
  return finalizePresidentialElection({
    country: 'COLOMBIA',
    results,
    blocStats: colPoll.blocStats,
    votingData: colVotingData.map(row => [...row]),
    countryData: colombia,
    candidates: colCandidates,
    pollNumber: 10,
    districtConfig: config,
  });
}

function colShares(percentages) {
  return percentages.map((percentage, index) => ({
    candidateId: colCandidates[index].id,
    percentage,
  }));
}

function assertColOutcome(label, entries, expected) {
  const result = finalizeColFixture(entries);
  assert(result, label + ': fixture should finalize');
  assert(result.system === 'two-round', label + ': system should be two-round');
  assert(result.runoff === expected.runoff, label + ': runoff should be ' + expected.runoff + ', got ' + result.runoff);
  const sorted = [...entries].sort((a, b) =>
    b.percentage - a.percentage || Math.round(b.percentage * 100) - Math.round(a.percentage * 100)
    || a.candidateId - b.candidateId);
  if (expected.runoff) {
    assert(result.secondRound && result.secondRound.round === 2 && result.secondRound.results.length === 2,
      label + ': runoff should contain both finalists');
    assert(JSON.stringify(result.finalistIds) === JSON.stringify([sorted[0].candidateId, sorted[1].candidateId]),
      label + ': finalistIds should be the top two by percentage');
    assert(result.secondRound.results.some(row => row.candidateId === result.winnerId),
      label + ': runoff winner should be one of the finalists');
  } else {
    assert(result.winnerId === expected.winnerId,
      label + ': winner should be ' + expected.winnerId + ', got ' + result.winnerId);
    assert(result.secondRound === undefined && result.finalistIds === undefined,
      label + ': first-round winner must not carry runoff fields');
  }
  return result;
}

// Strict >50% rule: exactly 50% goes to a runoff; >50% wins outright.
assertColOutcome('exact 50%', colShares([50, 30, 20, 0, 0, 0, 0, 0]), { runoff: true });
assertColOutcome('50.1% outright', colShares([50.1, 29.9, 10, 4, 2, 2, 1, 1]), { runoff: false, winnerId: 1 });
assertColOutcome('plurality but no majority', colShares([45, 35, 10, 4, 2, 2, 1, 1]), { runoff: true });
assertColOutcome('two candidates 55-45', [
  { candidateId: colCandidates[0].id, percentage: 55 },
  { candidateId: colCandidates[1].id, percentage: 45 },
], { runoff: false, winnerId: colCandidates[0].id });
assertColOutcome('one candidate guard', [
  { candidateId: colCandidates[1].id, percentage: 5 },
], { runoff: false, winnerId: colCandidates[1].id });

// Runoff projection, transfers and declared-share convergence.
const runoffEntries = colShares([43.78, 40.99, 6.93, 4.26, 2.32, 1, 0.5, 0.22]);
const colRunoffResult = assertColOutcome('runoff fixture', runoffEntries, { runoff: true });
assert(colRunoffResult.secondRound?.regions, 'COLOMBIA runoff should include a department breakdown');
checkColBreakdown('runoff fixture round 2', colRunoffResult.secondRound.regions, colRunoffResult.secondRound.results);
const colRunoffTransfers = colRunoffResult.secondRound.transfers;
assert(Array.isArray(colRunoffTransfers) && colRunoffTransfers.length > 0,
  'COLOMBIA runoff should record voter transfers');
const colTransferTotal = colRunoffTransfers.reduce((sum, entry) => sum + entry.count, 0);
assert(colTransferTotal === colVotingData[0].length,
  'COLOMBIA runoff transfers should cover every voter, got ' + colTransferTotal);
assert(colRunoffResult.secondRound.regions && Object.keys(colRunoffResult.secondRound.regions.leaders).length === 33,
  'COLOMBIA runoff should project all 33 departments');
const colRunoffPlan = buildPresidentialRevealPlan(config, colRunoffResult.secondRound.regions);
assert(colRunoffPlan && colRunoffPlan.steps.length === 33,
  'COLOMBIA runoff reveal plan should declare 33 departments');
const colRunoffDeclared = presidentialDeclaredShares(
  colRunoffResult.secondRound.regions,
  Object.keys(colRunoffResult.secondRound.regions.leaders),
  colWeights,
);
for (const row of colRunoffResult.secondRound.results) {
  assert(Math.abs(colRunoffDeclared[row.candidateId] - row.percentage) < 0.05,
    'COLOMBIA runoff declared shares should converge for ' + row.party);
}
assert(Object.keys(presidentialDeclaredShares(colRunoffResult.secondRound.regions, [], colWeights)).length === 0,
  'COLOMBIA declared shares should start empty');

// Withdrawal framework and presidential save round-trip.
const colWithdrawCandidates = colCandidates.map(candidate => ({ ...candidate }));
const lowParty = colCandidates[7].party;
const colLowPercentages = Object.fromEntries(colCandidates.map(candidate => [
  candidate.party,
  candidate.id === colCandidates[7].id ? 4 : Math.round(96 / 7 * 10) / 10,
]));
const colLowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: { ...colLowPercentages },
}));
const colWithdrawal = checkForPresidentialWithdrawals(
  colWithdrawCandidates, colLowHistory, { ...colLowPercentages }, () => 0,
);
assert(colWithdrawal.notices.length === 1 && colWithdrawal.notices[0].withdrawn === true
  && colWithdrawal.notices[0].party === lowParty,
  'COLOMBIA low-polling AI candidate should withdraw after 15 polls');
assert(colWithdrawal.candidates.length === 7
  && !colWithdrawal.candidates.some(candidate => candidate.id === colCandidates[7].id),
  'COLOMBIA withdrawal should remove the withdrawing candidate');

const colPresidentialSave = {
  country: 'COLOMBIA',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: colombia,
  candidates: colCandidates.map((candidate, index) => ({ ...candidate, is_player: index === 0 })),
  playerCandidate: { ...colCandidates[0], is_player: true },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
  presidential: colRunoffResult,
  presidentialWithdrawals: [{
    candidateId: colCandidates[7].id,
    party: colCandidates[7].party,
    leader: colCandidates[7].name,
    colour: colCandidates[7].colour,
    week: 3,
    voteShare: 4.2,
    endorsement: {
      candidateId: colCandidates[0].id,
      party: colCandidates[0].party,
      leader: colCandidates[0].name,
    },
  }],
};
const colNormalized = normalizeGameState(JSON.parse(JSON.stringify(colPresidentialSave)));
assert(colNormalized, 'valid COLOMBIA presidential save should normalize');
assert(colNormalized.campaignType === 'presidential', 'COLOMBIA presidential campaignType must survive');
assert(colNormalized.electoralSystem?.mode === 'national-pr',
  'COLOMBIA presidential saves should force the national ballot');
assert(colNormalized.districtResults === undefined,
  'COLOMBIA presidential saves should drop parliamentary district residue');
assert(colNormalized.previousElection === undefined && colNormalized.sittingParliament === undefined,
  'COLOMBIA presidential saves should drop parliamentary term artifacts');
assert(colNormalized.presidential?.system === 'two-round',
  'COLOMBIA presidential two-round system should survive save normalization');
assert(colNormalized.presidential?.runoff === true && !!colNormalized.presidential?.secondRound,
  'COLOMBIA presidential runoff should survive save normalization');
assert(colNormalized.presidential?.winnerId === colRunoffResult.winnerId,
  'COLOMBIA presidential winner should survive save normalization');
assert(colNormalized.presidential?.finalistIds?.length === 2,
  'COLOMBIA presidential finalist ids should survive save normalization');
assert(Object.keys(colNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 33
  && Object.keys(colNormalized.presidential?.secondRound?.regions.leaders ?? {}).length === 33,
  'COLOMBIA presidential first- and second-round 33-department breakdowns should survive');
assert(JSON.stringify(colNormalized.presidential?.firstRound.regions) === JSON.stringify(colRunoffResult.firstRound.regions),
  'COLOMBIA first-round department shares should survive unchanged');
assert(JSON.stringify(colNormalized.presidential?.secondRound?.regions) === JSON.stringify(colRunoffResult.secondRound.regions),
  'COLOMBIA runoff department shares should survive unchanged');
assert(JSON.stringify(colNormalized.presidential?.secondRound?.transfers) === JSON.stringify(colRunoffResult.secondRound.transfers),
  'COLOMBIA runoff transfers should survive unchanged');
assert(colNormalized.presidentialWithdrawals?.length === 1
  && colNormalized.presidentialWithdrawals[0].week === 3
  && colNormalized.presidentialWithdrawals[0].endorsement?.candidateId === colCandidates[0].id,
  'COLOMBIA withdrawal record should survive save normalization');
const colNormalizedAgain = normalizeGameState(JSON.parse(JSON.stringify(colNormalized)));
assert(colNormalizedAgain?.campaignType === 'presidential'
  && colNormalizedAgain.presidential?.system === 'two-round'
  && colNormalizedAgain.presidential?.runoff === true
  && Object.keys(colNormalizedAgain.presidential?.firstRound.regions?.leaders ?? {}).length === 33,
  'COLOMBIA presidential save should round-trip cleanly');
const colLegacySave = JSON.parse(JSON.stringify(colPresidentialSave));
delete colLegacySave.presidential.system;
const colLegacyNormalized = normalizeGameState(colLegacySave);
assert(colLegacyNormalized?.presidential?.system === 'two-round',
  'legacy COLOMBIA presidential saves without system should default to two-round');
const colWinnerResult = assertColOutcome('first-round winner save fixture', colShares([50.1, 29.9, 10, 4, 2, 2, 1, 1]), { runoff: false, winnerId: 1 });
const colWinnerSave = { ...JSON.parse(JSON.stringify(colPresidentialSave)), presidential: colWinnerResult };
delete colWinnerSave.presidentialWithdrawals;
const colWinnerNormalized = normalizeGameState(colWinnerSave);
assert(colWinnerNormalized?.presidential?.runoff === false
  && colWinnerNormalized.presidential?.system === 'two-round'
  && colWinnerNormalized.presidential?.winnerId === colCandidates[0].id
  && colWinnerNormalized.presidential?.secondRound === undefined
  && colWinnerNormalized.presidential?.finalistIds === undefined,
  'COLOMBIA first-round winner save should normalize without runoff fields');

console.log('Colombia district verification');
console.log('  ' + config.districts.length + ' departments · ' + config.groups.length
  + ' groups · ' + totalSeats + ' seats (161 territorial + 21 approximated special seats)');
console.log('  Electorate: ' + totalElectorate + ' (Registraduría 2026 domestic census)');
console.log('  Full 182-seat fixture: ' + ids.map(id => 'party ' + id + ' ' + (fullResult.seatsByParty[String(id)] ?? 0)).join(' · '));
console.log('  Thresholds: cifra repartidora/D’Hondt 50% of quotient for 21 multi-seat departments; Hare 30% of quota (15%) for 12 two-seat departments');
console.log('  Presidential: two-round national vote (>50%), 33 department units, 33-step reveal, runoff transfers and save round-trip.');
console.log('Assertions passed: country/roster/data, 33-department map, 2026 weights, bloc anchors, allocation/threshold edges, Atlas, saves and presidential mode.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'colombia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-colombia-districts.ts');
  const bundle = path.join(tempDir, 'verify-colombia-districts.mjs');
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
    env: { ...process.env, COLOMBIA_VERIFY_ROOT: root },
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
