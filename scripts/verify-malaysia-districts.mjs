#!/usr/bin/env node
// Deterministic verification for the MALAYSIA state-level Dewan Rakyat interim map,
// GE15 reference data, D'Hondt allocation, scope handling, copy, Atlas and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Malaysia district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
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
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  displayCountryName,
  unitWordsForCountry,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { PRESIDENTIAL_COUNTRIES } from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { matchesCountrySearch } from ${JSON.stringify(path.join(root, 'src/lib/countrySearch.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const EXPECTED_SEATS = {
  perlis: 3, kedah: 15, kelantan: 14, terengganu: 8, penang: 13, perak: 24,
  pahang: 14, selangor: 22, 'kuala-lumpur': 11, putrajaya: 1, 'negeri-sembilan': 8,
  melaka: 6, johor: 26, labuan: 1, sabah: 25, sarawak: 31,
};
const EXPECTED_NAMES = {
  perlis: 'Perlis', kedah: 'Kedah', kelantan: 'Kelantan', terengganu: 'Terengganu',
  penang: 'Penang', perak: 'Perak', pahang: 'Pahang', selangor: 'Selangor',
  'kuala-lumpur': 'Kuala Lumpur', putrajaya: 'Putrajaya', 'negeri-sembilan': 'Negeri Sembilan',
  melaka: 'Melaka', johor: 'Johor', labuan: 'Labuan', sabah: 'Sabah', sarawak: 'Sarawak',
};
const EXPECTED_ELECTORS = {
  perlis: 195927, kedah: 1575805, kelantan: 1404763, terengganu: 922856,
  penang: 1226626, perak: 2036872, pahang: 1136944, selangor: 3677848,
  'kuala-lumpur': 1151407, putrajaya: 42881, 'negeri-sembilan': 850865,
  melaka: 657324, johor: 2616575, labuan: 44484, sabah: 1689387, sarawak: 1943074,
};
const EXPECTED_REGIONS = {
  perlis: 'Peninsular Malaysia', kedah: 'Peninsular Malaysia', kelantan: 'Peninsular Malaysia',
  terengganu: 'Peninsular Malaysia', penang: 'Peninsular Malaysia', perak: 'Peninsular Malaysia',
  pahang: 'Peninsular Malaysia', selangor: 'Peninsular Malaysia', 'kuala-lumpur': 'Peninsular Malaysia',
  putrajaya: 'Peninsular Malaysia', 'negeri-sembilan': 'Peninsular Malaysia', melaka: 'Peninsular Malaysia',
  johor: 'Peninsular Malaysia', labuan: 'Labuan', sabah: 'Sabah', sarawak: 'Sarawak',
};
const BLOC_IDS = [
  'malay_heartland', 'malay_urban_middle', 'chinese_malaysian',
  'indian_malaysian', 'borneo_indigenous', 'urban_reformists',
];

// 1. Country, party, event-variable, place, lexicon and naming data.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const reference = readJson('scripts/data/malaysia-2022-election.json');

const malaysia = countries.MALAYSIA;
assert(malaysia, 'MALAYSIA is missing from countries.json');
assert(Number.isInteger(malaysia.pop) && malaysia.pop >= 5000 && malaysia.pop <= 25000,
  'MALAYSIA pop should be a reasonable synthetic electorate (5k-25k)');
assert(Number.isFinite(malaysia.scale) && malaysia.scale > 0, 'MALAYSIA scale must be positive');
assert(AXES.every(axis => typeof malaysia.vals[axis] === 'number' && Math.abs(malaysia.vals[axis]) <= 100),
  'MALAYSIA vals must define all seven axes in -100..100');
assert(malaysia.hos === 'King Sultan Ibrahim', 'MALAYSIA hos should be the 17th Yang di-Pertuan Agong, King Sultan Ibrahim');
assert(malaysia.headOfGovernmentTitle === 'Prime Minister', 'MALAYSIA headOfGovernmentTitle should be Prime Minister');
assert(malaysia.blocs?.length === 6, 'MALAYSIA must define six voter blocs');
assert(new Set(malaysia.blocs.map(bloc => bloc.id)).size === 6, 'MALAYSIA bloc ids must be unique');
assert(BLOC_IDS.every(id => malaysia.blocs.some(bloc => bloc.id === id)), 'MALAYSIA bloc ids mismatch');
const blocWeightSum = malaysia.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(blocWeightSum - 1) < 1e-9, 'MALAYSIA bloc weights must sum to 1');
for (const bloc of malaysia.blocs) {
  assert(bloc.weight > 0 && Number.isFinite(bloc.variance) && bloc.variance > 0,
    'MALAYSIA bloc ' + bloc.id + ' needs positive weight and variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number'), 'MALAYSIA bloc ' + bloc.id + ' missing center axis');
  assert(Object.keys(bloc.salience ?? {}).length > 0
    && Object.entries(bloc.salience).every(([axis, value]) => AXES.includes(axis) && value > 0),
  'MALAYSIA bloc ' + bloc.id + ' has invalid salience');
}
assert(malaysia.leaderNameWeights.malay > 0
  && malaysia.leaderNameWeights.malaysian_chinese > 0
  && malaysia.leaderNameWeights.malaysian_indian > 0
  && malaysia.leaderNameWeights.south_asian_hindu > 0
  && malaysia.leaderNameWeights.south_asian_muslim > 0,
'MALAYSIA should use Malay, Malaysian Chinese/Indian and South Asian leader name pools');
for (const poolId of ['malay', 'malaysian_chinese', 'malaysian_indian', 'south_asian_hindu', 'south_asian_muslim']) {
  const pool = leaderNames[poolId];
  assert(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'leaderNames.json ' + poolId + ' must have at least 10 first and last names');
  assert(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length,
    poolId + ' first names must be unique');
  assert(new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    poolId + ' last names must be unique');
}
assert(leaderNames.malaysian_chinese.order === 'family-first',
  'malaysian_chinese pool should be family-first');
assert(matchesCountrySearch('MALAYSIA', malaysia.hos, 'malaya'), 'country search should match Malaya');
assert(matchesCountrySearch('MALAYSIA', malaysia.hos, 'sultan ibrahim'), 'country search should match the King');

const malaysiaParties = parties.MALAYSIA;
assert(Array.isArray(malaysiaParties) && malaysiaParties.length === 11,
  'MALAYSIA roster should have eleven member parties');
const roster = Object.fromEntries(malaysiaParties.map(party => [party.party, party]));
for (const [name, leader] of [
  ["People's Justice Party (PKR)", 'Anwar Ibrahim'],
  ['Democratic Action Party (DAP)', 'Anthony Loke Siew Fook'],
  ['National Trust Party (Amanah)', 'Mohamad Sabu'],
  ['United Malays National Organisation (UMNO)', 'Ahmad Zahid Hamidi'],
  ['Malaysian Islamic Party (PAS)', 'Abdul Hadi Awang'],
  ['Malaysian United Indigenous Party (Bersatu)', 'Muhyiddin Yassin'],
  ['Malaysian Chinese Association (MCA)', 'Wee Ka Siong'],
  ['Malaysian Indian Congress (MIC)', 'S.A. Vigneswaran'],
  ['Gabungan Parti Sarawak (GPS)', 'Abang Johari Openg'],
  ['Gabungan Rakyat Sabah (GRS)', 'Hajiji Noor'],
  ['Heritage Party (Warisan)', 'Shafie Apdal'],
]) {
  assert(roster[name], 'MALAYSIA roster missing ' + name);
  assert(roster[name].name === leader, name + ' leader should be ' + leader);
}
assert(new Set(malaysiaParties.map(party => party.colour.toLowerCase())).size === 11,
  'MALAYSIA party colours must be distinct');
for (const party of malaysiaParties) {
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'MALAYSIA party ' + party.party + ' has invalid colour');
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    'MALAYSIA party ' + party.party + ' must define all seven axes');
}
assert(!malaysiaParties.some(party => /^Pakatan Harapan$|^Perikatan Nasional$|^Barisan Nasional$/.test(party.party)),
  'MALAYSIA roster should list member parties, not the old three coalition seeds');
assert(JSON.stringify(roster['Gabungan Parti Sarawak (GPS)'].scope) === JSON.stringify(['Sarawak']),
  'GPS should be scoped to Sarawak');
assert(JSON.stringify(roster['Gabungan Rakyat Sabah (GRS)'].scope) === JSON.stringify(['Sabah']),
  'GRS should be scoped to Sabah');
assert(JSON.stringify(roster['Heritage Party (Warisan)'].scope) === JSON.stringify(['Sabah', 'Labuan']),
  'Warisan should be scoped to Sabah and Labuan');

const vars = eventVariables.countrySpecific.MALAYSIA;
assert(vars, 'event_variables.json missing MALAYSIA bank');
for (const key of ['newspaper', 'company', 'region', 'city', 'foreign_country', 'organisation']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'MALAYSIA event variables missing ' + key);
}
assert(places.MALAYSIA?.length === 7, 'places.json needs seven curated MALAYSIA places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places.MALAYSIA) {
  assert(vars.city.includes(place.city), 'MALAYSIA place city not in variable bank: ' + place.city);
  if (place.region !== undefined) assert(vars.region.includes(place.region), 'MALAYSIA place region not in bank: ' + place.region);
  assert(place.tags.every(tag => validTags.has(tag)), 'MALAYSIA place has invalid tag');
  assert((place.blocs ?? []).every(id => BLOC_IDS.includes(id)), 'MALAYSIA place has unknown bloc');
}
const lexicon = partyNames.countries.MALAYSIA;
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing MALAYSIA lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'MALAYSIA lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'MALAYSIA lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'MALAYSIA lexicon ' + field + ' has duplicates');
}

// 2. Official GE15 reference data and district/map configuration.
assert(reference.states.length === 16, 'Reference data must hold 16 states/federal territories');
assert(reference.national.seats === 222 && reference.national.majoritySeats === 112,
  'Reference national seats must be 222 with 112 majority');
assert(reference.national.registeredVoters === 21173638, 'Reference registered voters must be 21,173,638');
assert(reference.national.validVotes === 15613980, 'Reference valid votes must be 15,613,980');
assert(reference.national.votes.bn === 3459988 && reference.national.votes.ph === 5931856
  && reference.national.votes.pn === 4719665 && reference.national.votes.gps === 662601
  && reference.national.votes.grs === 194652 && reference.national.votes.warisan === 281611
  && reference.national.votes.other === 363607,
'Reference national GE15 party totals mismatch');
const referenceById = new Map(reference.states.map(state => [state.id, state]));
assert(reference.states.reduce((sum, state) => sum + state.seats, 0) === 222, 'Reference seats must sum to 222');
assert(reference.states.reduce((sum, state) => sum + state.electorate, 0) === 21173638,
  'Reference electorates must sum to 21,173,638');
for (const state of reference.states) {
  assert(state.votes && Object.values(state.votes).reduce((sum, value) => sum + value, 0) === state.validVotes,
    state.id + ' reference party votes do not sum to valid votes');
  const nationalVotes = reference.national.votes;
  assert(Object.keys(nationalVotes).every(key => typeof state.votes[key] === 'number'),
    state.id + ' reference votes missing a group');
}

const config = getCountryDistricts('MALAYSIA');
assert(config, 'MALAYSIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'MALAYSIA mapKind should be admin (administrative geometry)');
assert(JSON.stringify(availableElectionModes('MALAYSIA')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected MALAYSIA modes ' + JSON.stringify(availableElectionModes('MALAYSIA')));
assert(!PRESIDENTIAL_COUNTRIES.includes('MALAYSIA'), 'Malaysia should not offer a standalone presidential election');
assert(config.presidentialUnit === undefined, 'Malaysia should not configure a presidential map unit');
assert(config.districts.length === 16, 'expected 16 states/federal territories, found ' + config.districts.length);
assert(config.groups.length === 16, 'expected 16 seat groups, found ' + config.groups.length);
assert(config.thresholds === undefined && !('thresholds' in config), 'Malaysia has no legal party threshold');

const districtIds = new Set();
const districtById = new Map();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, 'unexpected district id ' + district.id);
  assert(district.name === EXPECTED_NAMES[district.id], district.id + ': name mismatch');
  assert(district.region === EXPECTED_REGIONS[district.id], district.id + ': region mismatch');
  assert(district.nation === undefined, district.id + ' should not add an extra nation level');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path), district.id + ' has invalid SVG path');
  assert(district.weight === EXPECTED_ELECTORS[district.id],
    district.id + ': expected ' + EXPECTED_ELECTORS[district.id] + ' GE15 voters, found ' + district.weight);
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all six Malaysia blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.001, district.id + ' bloc shares sum to ' + sum);
  const referenceState = referenceById.get(district.id);
  assert(referenceState && district.weight === referenceState.electorate,
    district.id + ' weight must equal the reference electorate');
  if (district.region === 'Peninsular Malaysia') {
    assert(district.blocs.borneo_indigenous <= 0.011,
      district.id + ' peninsular borneo_indigenous share should be capped at about 1%');
  }
}
assert(districtIds.size === 16, 'expected 16 unique districts');

const groupIds = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.id in EXPECTED_SEATS, 'unexpected group id ' + group.id);
  assert(group.name === EXPECTED_NAMES[group.id], 'group ' + group.id + ' name mismatch');
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    'group ' + group.id + ' must map exactly one state/territory');
  assert(group.seats === EXPECTED_SEATS[group.id], group.name + ' seat count mismatch');
  assert(group.allocation === 'd-hondt', group.name + ' should use d-hondt in the interim state model');
  assert(group.threshold === undefined && group.majorityBonus === undefined,
    group.name + ' should have no district threshold or bonus');
  totalSeats += group.seats;
}
assert(totalSeats === 222, 'expected 222 Dewan Rakyat seats, found ' + totalSeats);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');

// Bloc geography anchors from the GE15 heuristic mapping.
const bloc = (id, name) => districtById.get(id).blocs[name];
assert(config.districts.every(district => district.id === 'terengganu'
  || bloc('terengganu', 'malay_heartland') > district.blocs.malay_heartland),
'Terengganu should have the largest malay_heartland share');
assert(config.districts.every(district => district.id === 'kuala-lumpur'
  || bloc('kuala-lumpur', 'chinese_malaysian') > district.blocs.chinese_malaysian),
'Kuala Lumpur should have the largest chinese_malaysian share');
assert(config.districts.every(district => district.id === 'sarawak'
  || bloc('sarawak', 'borneo_indigenous') > district.blocs.borneo_indigenous),
'Sarawak should have the largest borneo_indigenous share');
assert(bloc('penang', 'chinese_malaysian') > bloc('kelantan', 'chinese_malaysian'),
  'Penang should be more Chinese than Kelantan');
assert(bloc('kelantan', 'malay_heartland') > bloc('penang', 'malay_heartland'),
  'Kelantan should be more Malay heartland than Penang');

// Modes, unit words, provenance and honest approximation copy.
assert(!isNationalListMode('MALAYSIA', 'district-pr'), 'Malaysia is 16 state groups, not one national list');
assert(districtSeatCount('MALAYSIA', 'district-pr') === 222, 'districtSeatCount should be 222');
assert(electionModeLabel('MALAYSIA', 'district-pr').includes('state-level proportional interim model'),
  'mode label must clearly mark the state-level interim model');
const description = electionModeDescription('MALAYSIA', 'district-pr');
assert(/222/.test(description) && /16/.test(description) && /D’Hondt/.test(description),
  'mode description should mention 222 seats, 16 states and D’Hondt');
assert(/first past the post/i.test(description) && /single-member/i.test(description),
  'mode description should describe the real FPTP system');
assert(/approximation/i.test(description) && /cannot reproduce/i.test(description),
  'mode description must disclose the state-level approximation');
assert(/no standalone presidential election/i.test(description) && /Yang di-Pertuan Agong/.test(description),
  'mode description should explain there is no standalone presidential election');
assert(/112/.test(description), 'mode description should state the 112-seat majority');
const summary = modeSummary('MALAYSIA', 'district-pr');
assert(/222 seats/.test(summary) && /16 states/.test(summary) && /interim model/i.test(summary)
  && /112 majority/.test(summary), 'unexpected Malaysia mode summary ' + summary);
const unitWords = unitWordsForCountry('MALAYSIA');
assert(unitWords.district.one === 'state or federal territory'
  && unitWords.district.many === 'states and federal territories'
  && unitWords.district.label === 'States and federal territories',
'unexpected Malaysia district unit words ' + JSON.stringify(unitWords.district));
assert(displayCountryName('MALAYSIA') === 'Malaysia', 'displayCountryName(MALAYSIA) should be Malaysia');
assert(/geoBoundaries MYS ADM1/.test(config.source?.source ?? '')
  && /Federal Constitution/.test(config.source?.source ?? '')
  && /Election Commission/.test(config.source?.source ?? '')
  && /GE15/.test(config.source?.source ?? ''),
'source attribution should cite geometry, the Constitution and GE15');
assert(/Open Database License/.test(config.source?.license ?? ''),
  'source licence should record ODbL for MYS ADM1');
assert(/not an official 222-constituency FPTP map/.test(config.source?.note ?? '')
  && /D’Hondt/.test(config.source?.note ?? '')
  && /21,173,638/.test(config.source?.note ?? '')
  && /15,613,980/.test(config.source?.note ?? '')
  && /27 December 2026/.test(config.source?.note ?? '')
  && /mapKind admin/.test(config.source?.note ?? ''),
'source note must disclose the interim model, weights and date checked');

// North must be up and west left in SVG coordinates.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['perlis', 'kedah'], ['kedah', 'penang'], ['kelantan', 'pahang'],
  ['labuan', 'sarawak'], ['sabah', 'sarawak'], ['perlis', 'johor'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['perlis', 'kelantan'], ['penang', 'kelantan'], ['selangor', 'pahang'],
  ['sarawak', 'sabah'], ['perak', 'sarawak'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}

// D'Hondt reference and fixtures.
function referenceDhondt(votes, ids, seats) {
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  if (seats <= 0 || !positive.length) return result;
  for (let seat = 0; seat < seats; seat++) {
    let best = null;
    for (const id of positive) {
      const value = votes[String(id)] ?? 0;
      const quotient = value / (result[String(id)] + 1);
      if (!best || quotient > best.quotient + 1e-9
        || (Math.abs(quotient - best.quotient) <= 1e-9 && value > best.value)) {
        best = { id, quotient, value };
      }
    }
    if (!best) break;
    result[String(best.id)] += 1;
  }
  return result;
}

const ids = [1, 2, 3, 4, 5];
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);

// 3. Full 222-seat fixture at every state/territory.
const fullVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000, 5: 5000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 222, 'expected totalSeats 222, found ' + fullResult.totalSeats);
assert(fullResult.groups.length === 16, 'expected 16 group allocations');
assert(fullResult.districts.length === 16, 'expected 16 district tallies');
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceDhondt(fullVotes, ids, group.seats);
  const actualGroup = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actualGroup, 'missing group result ' + group.id);
  assert(sumSeats(actualGroup.seats) === group.seats, group.id + ' seat total mismatch');
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)] + ' D’Hondt seats, found '
      + (actualGroup.seats[String(id)] ?? 0));
    fullExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    'party ' + id + ' national seats mismatch');
}
assert(sumSeats(fullResult.seatsByParty) === 222, 'full fixture seats must sum to 222');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// Small D'Hondt sanity fixture: Perlis (3 seats), A 100 / B 50 / C 25 => A 2, B 1.
const perlisResult = allocateDistrictSeats('district-pr', config, [
  { districtId: 'perlis', votes: { 1: 100, 2: 50, 3: 25 } },
  ...config.districts.filter(district => district.id !== 'perlis')
    .map(district => ({ districtId: district.id, votes: { 1: 100, 2: 50 } })),
], ids);
const perlisGroup = perlisResult.groups.find(entry => entry.groupId === 'perlis');
assert(perlisGroup.seats['1'] === 2 && perlisGroup.seats['2'] === 1 && (perlisGroup.seats['3'] ?? 0) === 0,
  'Perlis D’Hondt fixture expected A 2 / B 1 / C 0');

// 4. GE15 reference state party fixture allocates all 222 seats deterministically.
const groupsOfVotes = ['bn', 'ph', 'pn', 'gps', 'grs', 'warisan', 'other'];
const ge15Ids = groupsOfVotes.map((_, index) => index + 1);
const ge15Tallies = reference.states.map(state => {
  const votes = {};
  groupsOfVotes.forEach((key, index) => { votes[String(index + 1)] = state.votes[key] ?? 0; });
  return { districtId: state.id, votes };
});
const ge15Result = allocateDistrictSeats('district-pr', config, ge15Tallies, ge15Ids);
assert(ge15Result.totalSeats === 222, 'GE15 fixture totalSeats should be 222');
assert(sumSeats(ge15Result.seatsByParty) === 222, 'GE15 fixture must allocate all 222 seats');
for (const state of reference.states) {
  const group = ge15Result.groups.find(entry => entry.groupId === state.id);
  const expected = referenceDhondt(
    Object.fromEntries(groupsOfVotes.map((key, index) => [String(index + 1), state.votes[key] ?? 0])),
    ge15Ids,
    state.seats,
  );
  assert(group, state.id + ' missing group allocation');
  assert(ge15Ids.every(id => (group.seats[String(id)] ?? 0) === (expected[String(id)] ?? 0)),
    state.id + ' GE15 fixture allocation mismatch');
}
assert((ge15Result.seatsByParty['2'] ?? 0) > (ge15Result.seatsByParty['7'] ?? 0),
  'PH should out-seat the residual other-groups fixture');

// 5. Zero-vote guard: configured chamber remains 222 with no seats.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 222, 'zero-vote fixture should still report 222 configured seats');
assert(zeroResult.groups.length === 16, 'zero-vote fixture should still report 16 groups');

// 6. Mandate helpers use seat shares and the 112-of-222 majority threshold.
const fixtureParties = [
  { id: 1, name: 'Anwar Ibrahim', party: "People's Justice Party (PKR)", colour: '#2563eb' },
  { id: 2, name: 'Anthony Loke Siew Fook', party: 'Democratic Action Party (DAP)', colour: '#e11d48' },
  { id: 3, name: 'Mohamad Sabu', party: 'National Trust Party (Amanah)', colour: '#9333ea' },
  { id: 4, name: 'Ahmad Zahid Hamidi', party: 'United Malays National Organisation (UMNO)', colour: '#dc2626' },
];
const fixturePolls = fixtureParties.map(party => {
  const totalVotes = reference.states.reduce((sum, state) => {
    const key = party.id === 1 ? 'ph' : party.id === 2 ? 'ph' : party.id === 3 ? 'ph' : 'bn';
    return sum + state.votes[key];
  }, 0);
  return {
    candidate: {
      id: party.id, name: party.name, party: party.party, colour: party.colour,
      vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 1,
    },
    votes: totalVotes,
    percentage: 50,
    seats: Math.floor(222 / fixtureParties.length),
  };
});
fixturePolls[0].seats = 112;
fixturePolls[1].seats = 60;
fixturePolls[2].seats = 30;
fixturePolls[3].seats = 20;
assert(Math.abs(mandateShareForCandidate(fixturePolls, "People's Justice Party (PKR)") - 112 / 222 * 100) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, ["People's Justice Party (PKR)", 'Democratic Action Party (DAP)'])
  - 172 / 222 * 100) < 1e-9, 'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)['United Malays National Organisation (UMNO)'] ?? 0) - 20 / 222 * 100) < 1e-9,
  'mandateScores should expose seat shares in district mode');
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === "People's Justice Party (PKR)",
  'sortResultsByMandate should rank by seat totals');
const majorityFixture = [
  { candidate: { id: 1, party: 'Party 1', name: 'A', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 112 },
  { candidate: { id: 2, party: 'Party 2', name: 'B', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 110 },
];
assert(mandateShareForParties(majorityFixture, ['Party 1']) > 50, '112 of 222 seats is a majority');
assert(mandateShareForParties(majorityFixture, ['Party 2']) < 50, '110 of 222 seats is not a majority');
assert(Math.abs(mandateShareForParties(majorityFixture, ['Party 1']) - 112 / 222 * 100) < 1e-9,
  '112 of 222 seats should be 50.450%');

// 7. Atlas model reflects 16 states/territories, 4 regions, 222 seats, 112 majority and Malaysian unit words.
const atlasParties = fixtureParties.map(party => ({
  id: party.id, name: party.name, party: party.party, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 1,
}));
const atlasState = {
  country: 'MALAYSIA',
  countryData: {
    pop: 6800, scale: 5000,
    vals: { prog_cons: 18, nat_glob: -1, env_eco: 31, soc_cap: 19, pac_mil: 5, auth_ana: -4, rel_sec: -20 },
  },
  candidates: atlasParties,
  pollResults: fixturePolls,
  districtResults: ge15Result,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Malaysia district results');
assert(atlas.totalSeats === 222 && atlas.majoritySeats === 112, 'Atlas majority should be 112 of 222');
assert(atlas.districts.length === 16 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 16 states/territories');
assert(atlas.regions.length === 4, 'Atlas should group the 16 units into 4 regions, found ' + atlas.regions.length);
assert(['Peninsular Malaysia', 'Sarawak', 'Sabah', 'Labuan'].every(name =>
  atlas.regions.some(region => region.name === name)),
'Atlas regions should include Peninsular Malaysia, Sarawak, Sabah and Labuan');
assert(atlas.unitWords.district.one === 'state or federal territory'
  && atlas.unitWords.district.many === 'states and federal territories',
'Atlas should use state or federal territory unit words');
assert(atlas.seatAllocationLevel === 'region' || atlas.seatAllocationLevel === 'district',
  'Atlas should label seat allocation by region or state/territory');

// 8. Save normalization keeps a 16-group/222-seat Malaysia result and rejects bad totals.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = fixtureParties.map(party => ({
  id: party.id, party: party.party, name: party.name, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], ...(party.id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'MALAYSIA',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData: { vals, pop: 6800, scale: 5000, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: ge15Result,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Malaysia district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Malaysia district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Malaysia districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 222, 'Malaysia totalSeats 222 must survive');
assert(normalized.districtResults?.districts.length === 16, 'Malaysia 16 districts must survive');
assert(normalized.districtResults?.groups.length === 16, 'Malaysia 16 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(ge15Result.seatsByParty),
  'Malaysia seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...ge15Result, totalSeats: 223 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'a 223-seat Dewan Rakyat save should be dropped by the 222-seat Malaysia normalizer');

console.log('Malaysia district verification');
console.log('  ' + config.districts.length + ' states/federal territories · ' + totalSeats
  + ' Dewan Rakyat seats · D’Hondt state-level interim approximation · 112 majority');
console.log('  GE15 2022 baseline: 21,173,638 registered voters; 15,613,980 valid votes;'
  + ' PH 5,931,856 · PN 4,719,665 · BN 3,459,988 · GPS 662,601 · GRS 194,652 · Warisan 281,611');
console.log('  Fixture seats (state-level PR proxy, not FPTP results):'
  + ' PH ' + (ge15Result.seatsByParty['2'] ?? 0)
  + ' · PN ' + (ge15Result.seatsByParty['3'] ?? 0)
  + ' · BN ' + (ge15Result.seatsByParty['1'] ?? 0)
  + ' · GPS ' + (ge15Result.seatsByParty['4'] ?? 0)
  + ' · GRS ' + (ge15Result.seatsByParty['5'] ?? 0)
  + ' · Warisan ' + (ge15Result.seatsByParty['6'] ?? 0)
  + ' · other ' + (ge15Result.seatsByParty['7'] ?? 0));
console.log('  Assertions passed: country data, 11-party roster/scopes, 16-group 222-seat apportionment,'
  + ' GE15 weights and blocs, map orientation, interim copy, D’Hondt fixtures, mandate helpers, Atlas and save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'malaysia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-malaysia-districts.ts');
  const bundle = path.join(tempDir, 'verify-malaysia-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--define:import.meta.env={"VITE_ANALYTICS_URL":""}`,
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
