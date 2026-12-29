#!/usr/bin/env node
// Deterministic verification for the MALAYSIA Dewan Rakyat 222-seat FPTP map,
// GE15 reference data, scope handling, FPTP allocation, save normalization,
// Atlas model and Declaration Night reveal plan.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/malaysia-2022-election.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Malaysia district verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, referenceFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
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
  districtAllowsParty,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
  sanitizePartyScope,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  displayCountryName,
  unitWordsForCountry,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { PRESIDENTIAL_COUNTRIES } from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { matchesCountrySearch } from ${JSON.stringify(path.join(root, 'src/lib/countrySearch.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function slugify(text) {
  return text
    .normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const STATE_NAMES = [
  'Perlis', 'Kedah', 'Kelantan', 'Terengganu', 'Penang', 'Perak', 'Pahang',
  'Selangor', 'Kuala Lumpur', 'Putrajaya', 'Negeri Sembilan', 'Melaka',
  'Johor', 'Labuan', 'Sabah', 'Sarawak',
];
const EXPECTED_STATE_SEATS = {
  Perlis: 3, Kedah: 15, Kelantan: 14, Terengganu: 8, Penang: 13, Perak: 24,
  Pahang: 14, Selangor: 22, 'Kuala Lumpur': 11, Putrajaya: 1, 'Negeri Sembilan': 8,
  Melaka: 6, Johor: 26, Labuan: 1, Sabah: 25, Sarawak: 31,
};
const EXPECTED_STATE_SLUGS = {
  Perlis: 'perlis', Kedah: 'kedah', Kelantan: 'kelantan', Terengganu: 'terengganu',
  Penang: 'penang', Perak: 'perak', Pahang: 'pahang', Selangor: 'selangor',
  'Kuala Lumpur': 'kuala-lumpur', Putrajaya: 'putrajaya', 'Negeri Sembilan': 'negeri-sembilan',
  Melaka: 'melaka', Johor: 'johor', Labuan: 'labuan', Sabah: 'sabah', Sarawak: 'sarawak',
};
const EXPECTED_STATE_ELECTORATE = {
  Perlis: 195927, Kedah: 1575805, Kelantan: 1404763, Terengganu: 922856,
  Penang: 1226626, Perak: 2036872, Pahang: 1136944, Selangor: 3677848,
  'Kuala Lumpur': 1151407, Putrajaya: 42881, 'Negeri Sembilan': 850865,
  Melaka: 657324, Johor: 2616575, Labuan: 44484, Sabah: 1689387, Sarawak: 1943074,
};
const BLOC_IDS = [
  'malay_heartland', 'malay_urban_middle', 'chinese_malaysian',
  'indian_malaysian', 'borneo_indigenous', 'urban_reformists',
];
const BORNEO_REGIONS = new Set(['Labuan', 'Sabah', 'Sarawak']);
const EXPECTED_VOTE_GROUPS = ['bn', 'ph', 'pn', 'gps', 'grs', 'warisan', 'other'];
const EXPECTED_GE15_SEATS = { bn: 30, ph: 82, pn: 74, gps: 23, grs: 6, warisan: 3, other: 4 };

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

// 2. Official GE15 reference data: 222 single-member constituencies and state summaries.
assert(reference.sourceCsv?.rows === 222, 'Reference sourceCsv must record 222 rows');
assert(reference.sourceCsv?.sha256 === '735c5c64dbb2e42dc272a24eef9bbae583b35b5d5cdb69059f1006641c20be15',
  'Reference source CSV SHA-256 mismatch');
assert(reference.national.seats === 222 && reference.national.majoritySeats === 112,
  'Reference national seats must be 222 with 112 majority');
assert(reference.national.registeredVoters === 21173638, 'Reference registered voters must be 21,173,638');
assert(reference.national.validVotes === 15613980, 'Reference valid votes must be 15,613,980');
assert(reference.national.votes.bn === 3459988 && reference.national.votes.ph === 5931856
  && reference.national.votes.pn === 4719665 && reference.national.votes.gps === 662601
  && reference.national.votes.grs === 194652 && reference.national.votes.warisan === 281611
  && reference.national.votes.other === 363607,
'Reference national GE15 party totals mismatch');
assert(reference.states.length === 16, 'Reference states must hold 16 states/federal territories');
assert(JSON.stringify(reference.states.map(state => state.name)) === JSON.stringify(STATE_NAMES),
  'Reference state names/order mismatch');
assert(JSON.stringify(reference.states.map(state => state.seats))
  === JSON.stringify(STATE_NAMES.map(name => EXPECTED_STATE_SEATS[name])),
'Reference state seat apportionment mismatch');
assert(reference.states.reduce((sum, state) => sum + state.seats, 0) === 222, 'Reference seats must sum to 222');
assert(reference.states.reduce((sum, state) => sum + state.electorate, 0) === 21173638,
  'Reference state electorates must sum to 21,173,638');
assert(reference.states.reduce((sum, state) => sum + state.validVotes, 0) === 15613980,
  'Reference state valid votes must sum to 15,613,980');
for (const group of EXPECTED_VOTE_GROUPS) {
  assert(reference.states.reduce((sum, state) => sum + state.seatsWon[group], 0) === EXPECTED_GE15_SEATS[group],
    group + ' GE15 seatsWon total mismatch');
}
assert(reference.notes.some(note => /74,392/.test(note) && /MUDA/.test(note) && /six/.test(note)),
  'Reference notes should document the 74,392 MUDA votes grouped under PH in six seats');
assert(reference.constituencies.length === 222, 'Reference must list 222 constituencies');
assert(JSON.stringify(reference.constituencies.map(row => row.code))
  === JSON.stringify(Array.from({ length: 222 }, (_, index) => 'P.' + String(index + 1).padStart(3, '0'))),
'Reference constituency codes must be ordered P.001-P.222');
assert(new Set(reference.constituencies.map(row => row.name)).size === 222,
  'Reference constituency names must be unique');
const stateByName = new Map(reference.states.map(state => [state.name, state]));
const refByCode = new Map();
const refStateTotals = new Map();
for (const stateName of STATE_NAMES) {
  refStateTotals.set(stateName, {
    seats: 0, electorate: 0, validVotes: 0,
    votes: Object.fromEntries(EXPECTED_VOTE_GROUPS.map(group => [group, 0])),
    seatsWon: Object.fromEntries(EXPECTED_VOTE_GROUPS.map(group => [group, 0])),
  });
}
for (const row of reference.constituencies) {
  assert(/^P\\.\\d{3}$/.test(row.code), 'invalid reference code ' + row.code);
  assert(refByCode.size === Number(row.code.slice(2)) - 1, 'reference codes out of order at ' + row.code);
  refByCode.set(row.code, row);
  const state = stateByName.get(row.state);
  assert(state, row.code + ' has unknown state ' + row.state);
  assert(typeof row.name === 'string' && row.name === row.name.trim() && row.name.length > 0,
    row.code + ' has invalid name');
  assert(Number.isInteger(row.electorate) && row.electorate > 0, row.code + ' has invalid electorate');
  assert(Number.isInteger(row.validVotes) && row.validVotes > 0, row.code + ' has invalid validVotes');
  assert(row.electorate >= row.validVotes, row.code + ' valid votes exceed electorate');
  assert(JSON.stringify(Object.keys(row.votes)) === JSON.stringify(EXPECTED_VOTE_GROUPS),
    row.code + ' vote groups mismatch');
  assert(Object.values(row.votes).every(value => Number.isInteger(value) && value >= 0),
    row.code + ' has negative or non-integer votes');
  assert(Object.values(row.votes).reduce((sum, value) => sum + value, 0) === row.validVotes,
    row.code + ' party votes do not sum to valid votes');
  const totals = refStateTotals.get(row.state);
  totals.seats += 1;
  totals.electorate += row.electorate;
  totals.validVotes += row.validVotes;
  for (const group of EXPECTED_VOTE_GROUPS) totals.votes[group] += row.votes[group];
  const winningParty = row.winningParty ?? '';
  assert(winningParty.length > 0, row.code + ' missing winningParty');
  const winnerGroup = winningParty.startsWith('PH') || winningParty === 'MUDA' ? 'ph'
    : winningParty.startsWith('PN') ? 'pn'
      : winningParty.startsWith('BN') ? 'bn'
        : winningParty.startsWith('GPS') ? 'gps'
          : winningParty.startsWith('GRS') ? 'grs'
            : winningParty === 'WARISAN' ? 'warisan' : 'other';
  totals.seatsWon[winnerGroup] += 1;
}
for (const state of reference.states) {
  const totals = refStateTotals.get(state.name);
  assert(totals.seats === state.seats, state.name + ' reference constituency seat count mismatch');
  assert(totals.electorate === state.electorate, state.name + ' reference electorate sum mismatch');
  assert(totals.validVotes === state.validVotes, state.name + ' reference valid vote sum mismatch');
  for (const group of EXPECTED_VOTE_GROUPS) {
    assert(totals.votes[group] === state.votes[group], state.name + ' ' + group + ' state vote sum mismatch');
    assert(totals.seatsWon[group] === state.seatsWon[group], state.name + ' ' + group + ' state seat sum mismatch');
  }
}
assert(Array.from(refByCode.values()).reduce((sum, row) => sum + row.electorate, 0) === 21173638,
  'constituency electorates must total 21,173,638');
assert(Array.from(refByCode.values()).reduce((sum, row) => sum + row.validVotes, 0) === 15613980,
  'constituency valid votes must total 15,613,980');
assert(reference.constituencies.find(row => row.code === 'P.146').winningParty === 'MUDA',
  'P.146 Muar should record the MUDA winner counted with PH');
assert(reference.constituencies.find(row => row.code === 'P.146').votes.ph > 15000,
  'P.146 Muar should carry MUDA votes inside the ph group');

// 3. District/map configuration: 222 single-member FPTP constituencies.
const config = getCountryDistricts('MALAYSIA');
assert(config, 'MALAYSIA is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'MALAYSIA mapKind should be official DOSM electoral boundaries, found ' + config.mapKind);
assert(JSON.stringify(availableElectionModes('MALAYSIA')) === JSON.stringify(['district-fptp', 'national-pr']),
  'unexpected MALAYSIA modes ' + JSON.stringify(availableElectionModes('MALAYSIA')));
assert(!PRESIDENTIAL_COUNTRIES.includes('MALAYSIA'), 'Malaysia should not offer a standalone presidential election');
assert(config.presidentialUnit === undefined, 'Malaysia should not configure a presidential map unit');
assert(config.thresholds === undefined && !('thresholds' in config), 'Malaysia has no legal party threshold');
assert(config.districts.length === 222, 'expected 222 federal constituencies, found ' + config.districts.length);
assert(config.groups.length === 16, 'expected 16 state/territory metadata groups, found ' + config.groups.length);
assert(config.unitWords?.district?.one === 'federal constituency'
  && config.unitWords?.district?.many === 'federal constituencies'
  && config.unitWords?.district?.label === 'Federal constituencies',
'Malaysia district unit words must be federal constituency/constituencies');
assert(config.unitWords?.region?.one === 'state or federal territory'
  && config.unitWords?.region?.many === 'states and federal territories',
'Malaysia region unit words must be state or federal territory/territories');

const districtIds = new Set();
const districtNames = new Set();
const districtById = new Map();
const regionCounts = Object.fromEntries(STATE_NAMES.map(name => [name, 0]));
const regionWeights = Object.fromEntries(STATE_NAMES.map(name => [name, 0]));
const regionMembers = Object.fromEntries(STATE_NAMES.map(name => [name, []]));
const profileSignatures = new Set();
let totalWeight = 0;
let totalValidVotes = 0;
let minX = Infinity;
let maxX = -Infinity;
let minY = Infinity;
let maxY = -Infinity;
let totalPathChars = 0;
let maxPathChars = 0;
for (const district of config.districts) {
  assert(typeof district.id === 'string' && /^p\\d{3}-[a-z0-9-]+$/.test(district.id),
    'invalid district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  const prefix = district.id.slice(0, 4);
  assert(prefix === 'p' + district.id.slice(1, 4), 'id prefix mismatch for ' + district.id);
  const code = 'P.' + district.id.slice(1, 4);
  assert(/^P\\.\\d{3}$/.test(code), 'invalid code prefix for ' + district.id);
  const ref = refByCode.get(code);
  assert(ref, 'district id does not map to a GE15 code: ' + district.id);
  assert(district.id === prefix + '-' + slugify(ref.name),
    district.id + ' should be stable code + name slug for ' + ref.name);
  assert(district.name === ref.name, district.id + ': name mismatch ' + district.name + ' vs ' + ref.name);
  assert(typeof district.name === 'string' && district.name === district.name.trim() && !/\\s{2,}/.test(district.name),
    district.id + ' has bad name whitespace');
  assert(!districtNames.has(district.name), 'duplicate district name ' + district.name);
  districtNames.add(district.name);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.region === ref.state, district.id + ': region ' + district.region + ' != ' + ref.state);
  assert(STATE_NAMES.includes(district.region), district.id + ' uses unknown region ' + district.region);
  assert(district.nation === 'Malaysia', district.id + ' nation should be Malaysia, found ' + district.nation);
  assert(district.weight === ref.electorate, district.id + ': weight ' + district.weight + ' != ' + ref.electorate);
  assert(Number.isInteger(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  totalWeight += district.weight;
  totalValidVotes += ref.validVotes;
  regionCounts[district.region] += 1;
  regionWeights[district.region] += district.weight;
  regionMembers[district.region].push(district.id);

  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' has an invalid SVG path');
  assert(district.path.length > 60, district.id + ' path is unexpectedly tiny: ' + district.path.length);
  assert(!/[^MLZ0-9 .-]/.test(district.path), district.id + ' path contains unexpected characters');
  totalPathChars += district.path.length;
  if (district.path.length > maxPathChars) maxPathChars = district.path.length;
  const nums = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(nums.length >= 6 && nums.length % 2 === 0, district.id + ' has malformed path coordinates');
  for (let i = 0; i < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    assert(x >= 0 && x <= 1000 && y >= 0 && y <= 700, district.id + ' path leaves the 1000x700 canvas');
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const blocs = district.blocs ?? {};
  const blocKeys = Object.keys(blocs);
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => blocKeys.includes(id)),
    district.id + ' must use all six Malaysia blocs');
  assert(blocKeys.every(id => typeof blocs[id] === 'number' && blocs[id] > 0 && blocs[id] < 1),
    district.id + ' has invalid bloc share');
  const blocSum = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-6, district.id + ' bloc shares sum to ' + blocSum);
  if (!BORNEO_REGIONS.has(district.region)) {
    assert(blocs.borneo_indigenous <= 0.0105,
      district.id + ' peninsular borneo_indigenous share should be about 1% or less, found ' + blocs.borneo_indigenous);
  }
  profileSignatures.add(JSON.stringify(blocs));
}
assert(districtIds.size === 222, 'expected 222 unique district ids');
assert(totalWeight === 21173638, 'district weights should total 21,173,638, found ' + totalWeight);
assert(totalValidVotes === 15613980, 'reference valid votes should total 15,613,980');
assert(profileSignatures.size === 222, 'all 222 local bloc profiles should be unique, found ' + profileSignatures.size);
assert(totalPathChars < 300000, 'Malaysia path geometry is unexpectedly large: ' + totalPathChars + ' chars');
assert(maxPathChars < 10000, 'a Malaysia district path is unexpectedly large: ' + maxPathChars);
for (const stateName of STATE_NAMES) {
  assert(regionCounts[stateName] === EXPECTED_STATE_SEATS[stateName],
    stateName + ': expected ' + EXPECTED_STATE_SEATS[stateName] + ' constituencies, found ' + regionCounts[stateName]);
  assert(regionWeights[stateName] === EXPECTED_STATE_ELECTORATE[stateName],
    stateName + ': GE15 electorate weight mismatch, found ' + regionWeights[stateName]);
}

// Local GE15-derived bloc anchors and geographic distribution.
const blocsOf = id => {
  const district = districtById.get(id);
  assert(district, 'missing district for bloc check: ' + id);
  return district.blocs;
};
assert(blocsOf('p030-jeli').malay_heartland > 0.45, 'Jeli should be strongly Malay heartland');
assert(blocsOf('p114-kepong').chinese_malaysian > 0.35, 'Kepong should be strongly Chinese Malaysian');
assert(blocsOf('p189-semporna').borneo_indigenous > 0.75, 'Semporna should be strongly Borneo indigenous');
assert(blocsOf('p195-bandar-kuching').chinese_malaysian > 0.3, 'Bandar Kuching should be strongly Chinese Malaysian');
assert(blocsOf('p001-padang-besar').malay_heartland > blocsOf('p001-padang-besar').chinese_malaysian,
  'Padang Besar should be more Malay heartland than Chinese Malaysian');
assert(blocsOf('p049-tanjong').chinese_malaysian > blocsOf('p049-tanjong').malay_heartland,
  'Tanjong should be more Chinese Malaysian than Malay heartland');
const maxHeartland = config.districts.reduce((best, district) =>
  district.blocs.malay_heartland > best.blocs.malay_heartland ? district : best);
const maxChinese = config.districts.reduce((best, district) =>
  district.blocs.chinese_malaysian > best.blocs.chinese_malaysian ? district : best);
const maxBorneo = config.districts.reduce((best, district) =>
  district.blocs.borneo_indigenous > best.blocs.borneo_indigenous ? district : best);
assert(maxHeartland.region === 'Kelantan' || maxHeartland.region === 'Terengganu',
  'largest malay_heartland constituency should be in Kelantan/Terengganu, found ' + maxHeartland.id);
assert(maxChinese.region === 'Kuala Lumpur' || maxChinese.region === 'Penang' || maxChinese.region === 'Selangor',
  'largest chinese_malaysian constituency should be urban peninsular, found ' + maxChinese.id);
assert(maxBorneo.region === 'Sabah' || maxBorneo.region === 'Sarawak',
  'largest borneo_indigenous constituency should be in Sabah/Sarawak, found ' + maxBorneo.id);
const weightedMix = Object.fromEntries(BLOC_IDS.map(bloc => [bloc, 0]));
for (const district of config.districts) {
  for (const bloc of BLOC_IDS) weightedMix[bloc] += district.weight * district.blocs[bloc] / totalWeight;
}
for (const bloc of malaysia.blocs) {
  assert(Math.abs(weightedMix[bloc.id] - bloc.weight) < 0.0001,
    'electorate-weighted ' + bloc.id + ' mix ' + weightedMix[bloc.id] + ' should match country weight ' + bloc.weight);
}

// 16 state/territory metadata groups cover all 222 constituencies.
const groupIds = new Set();
const covered = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(STATE_NAMES.includes(group.name), 'unexpected group name ' + group.name);
  assert(group.id === EXPECTED_STATE_SLUGS[group.name], group.name + ' slug mismatch: ' + group.id);
  assert(group.seats === EXPECTED_STATE_SEATS[group.name], group.name + ' group seats mismatch');
  assert(group.allocation === undefined && group.threshold === undefined && group.firstDivisor === undefined
    && group.majorityBonus === undefined, group.name + ' should be metadata only');
  assert(group.districtIds.length === group.seats, group.name + ' group size mismatch');
  assert(JSON.stringify([...group.districtIds].sort()) === JSON.stringify([...regionMembers[group.name]].sort()),
    group.name + ' group districtIds do not match its constituencies');
  for (const id of group.districtIds) {
    assert(!covered.has(id), 'district ' + id + ' belongs to two groups');
    assert(districtById.get(id)?.region === group.name, id + ' is in the wrong state group');
    covered.add(id);
  }
  totalSeats += group.seats;
}
assert(groupIds.size === 16 && totalSeats === 222 && covered.size === 222,
  'group coverage/seat total mismatch: ' + groupIds.size + ' groups, ' + totalSeats + ' seats, ' + covered.size + ' covered');

// Modes, copy, unit words, provenance and honesty checks.
assert(isDistrictMode('district-fptp') && !isDistrictMode('national-pr'), 'isDistrictMode mismatch');
assert(!isNationalListMode('MALAYSIA', 'district-fptp'), 'Malaysia FPTP is not a national list');
assert(districtSeatCount('MALAYSIA', 'district-fptp') === 222, 'districtSeatCount should be 222');
assert(districtSeatCount('MALAYSIA', 'national-pr') === 0, 'national-pr seat count should be 0');
assert(electionModeLabel('MALAYSIA', 'district-fptp') === 'Dewan Rakyat first past the post',
  'unexpected Malaysia mode label ' + electionModeLabel('MALAYSIA', 'district-fptp'));
const description = electionModeDescription('MALAYSIA', 'district-fptp');
assert(/222/.test(description) && /Dewan Rakyat/.test(description), 'mode description should mention 222 Dewan Rakyat seats');
assert(/first past the post/i.test(description) && /single-member/i.test(description),
  'mode description should describe first past the post in single-member constituencies');
assert(/candidate with the most votes/i.test(description), 'mode description should explain the plurality winner');
assert(/112/.test(description) && /majority/i.test(description), 'mode description should state the 112-seat majority');
assert(/no second round/i.test(description) && /no party-list tier/i.test(description)
  && /no legal party threshold/i.test(description),
'mode description should state the absence of a second round, list tier and legal threshold');
assert(/GPS contests Sarawak only/.test(description) && /GRS contests Sabah only/.test(description)
  && /Warisan contests Sabah and Labuan/.test(description),
'mode description should document regional party scopes');
assert(/no standalone presidential election/i.test(description) && /Yang di-Pertuan Agong/.test(description),
  'mode description should explain there is no standalone presidential election');
assert(!/interim/i.test(description) && !/D’Hondt/i.test(description) && !/proportional/i.test(description),
  'mode description must not retain the retired state-level interim PR wording');
const summary = modeSummary('MALAYSIA', 'district-fptp');
assert(/222 federal constituencies/.test(summary) && /222 seats/.test(summary) && /112 for a majority/.test(summary),
  'unexpected Malaysia mode summary ' + summary);
const unitWords = unitWordsForCountry('MALAYSIA');
assert(unitWords.district.one === 'federal constituency'
  && unitWords.district.many === 'federal constituencies'
  && unitWords.district.label === 'Federal constituencies',
'unexpected Malaysia district unit words ' + JSON.stringify(unitWords.district));
assert(unitWords.region.one === 'state or federal territory'
  && unitWords.region.many === 'states and federal territories',
'unexpected Malaysia region unit words ' + JSON.stringify(unitWords.region));
assert(displayCountryName('MALAYSIA') === 'Malaysia', 'displayCountryName(MALAYSIA) should be Malaysia');
const source = config.source ?? {};
assert(/Department of Statistics Malaysia|DOSM/.test(source.source ?? '')
  && /electoral_0_parlimen\\.geojson/.test(source.source ?? '')
  && /Election Commission/.test(source.source ?? '')
  && /Tindak Malaysia/.test(source.source ?? '')
  && /GE15/.test(source.source ?? ''),
'source attribution should cite DOSM geometry, the Election Commission and Tindak Malaysia GE15 results');
assert(/dosm-malaysia\\/data-open/.test(source.url ?? '') && /electoral_0_parlimen\\.geojson/.test(source.url ?? ''),
  'source URL should point to the DOSM data-open electoral_0_parlimen.geojson layer');
assert(/Department of Statistics Malaysia Open Data License/.test(source.license ?? '')
  && /Tindak Malaysia/.test(source.license ?? ''),
'source licence should record the DOSM Open Data License and Tindak Malaysia reference data');
const note = source.note ?? '';
assert(/222 single-member federal constituencies/.test(note) && /first past the post/.test(note),
  'source note must describe the 222 single-member FPTP system');
assert(/mapKind official/.test(note), 'source note should state mapKind official');
assert(/DOSM/.test(note) && /electoral_0_parlimen\\.geojson/.test(note),
  'source note should cite DOSM electoral_0_parlimen geometry');
assert(/buffer\\(0\\)|invalid Sabah multipolygons/.test(note),
  'source note should disclose repair of the invalid Sabah source polygons');
assert(/21,173,638/.test(note) && /15,613,980/.test(note) && /74,392/.test(note) && /MUDA/.test(note),
  'source note must record GE15 electorates, valid votes and MUDA grouping');
assert(/5,931,856/.test(note) && /4,719,665/.test(note) && /3,459,988/.test(note)
  && /662,601/.test(note) && /194,652/.test(note) && /281,611/.test(note) && /363,607/.test(note),
'source note must list the GE15 national vote groups');
assert(/IPF-anchored/i.test(note) && /not census data or a forecast/i.test(note),
  'source note should describe the bloc-profile derivation and limits');
assert(/27 December 2026/.test(note), 'source note should record the 27 December 2026 check date');
assert(!/interim/i.test(note) && !/D’Hondt/i.test(note),
  'source note must not retain retired interim/D’Hondt wording');

// Party scopes apply against exact district region names.
for (const district of config.districts) {
  assert(districtAllowsParty(district, roster['Gabungan Parti Sarawak (GPS)'], config)
    === (district.region === 'Sarawak'), 'GPS scope mismatch on ' + district.id + ' (' + district.region + ')');
  assert(districtAllowsParty(district, roster['Gabungan Rakyat Sabah (GRS)'], config)
    === (district.region === 'Sabah'), 'GRS scope mismatch on ' + district.id + ' (' + district.region + ')');
  assert(districtAllowsParty(district, roster['Heritage Party (Warisan)'], config)
    === (district.region === 'Sabah' || district.region === 'Labuan'),
  'Warisan scope mismatch on ' + district.id + ' (' + district.region + ')');
  assert(districtAllowsParty(district, roster["People's Justice Party (PKR)"], config),
    'unscoped PKR must contest ' + district.id);
  assert(districtAllowsParty(district, { scope: ['Quebec'] }, config),
    'foreign scopes must be ignored for ' + district.id);
}
assert(JSON.stringify(sanitizePartyScope(['Sarawak'], 'MALAYSIA')) === JSON.stringify(['Sarawak']),
  'sanitizePartyScope should keep Sarawak for GPS');
assert(JSON.stringify(sanitizePartyScope(['Sabah', 'Labuan'], 'MALAYSIA'))
  === JSON.stringify(['Sabah', 'Labuan']), 'sanitizePartyScope should keep Sabah and Labuan for Warisan');
assert(sanitizePartyScope(['Quebec'], 'MALAYSIA') === undefined,
  'sanitizePartyScope should drop foreign scopes');
assert(config.districts.filter(district => districtAllowsParty(district, roster['Gabungan Parti Sarawak (GPS)'], config)).length === 31,
  'GPS should contest 31 Sarawak constituencies');
assert(config.districts.filter(district => districtAllowsParty(district, roster['Gabungan Rakyat Sabah (GRS)'], config)).length === 25,
  'GRS should contest 25 Sabah constituencies');
assert(config.districts.filter(district => districtAllowsParty(district, roster['Heritage Party (Warisan)'], config)).length === 26,
  'Warisan should contest 25 Sabah + 1 Labuan constituencies');

// Geometry orientation and canvas bounds.
assert(minX <= 50 && maxX >= 950, 'Malaysia map should span most of the 1000-wide canvas: ' + minX + '..' + maxX);
assert(minY >= 100 && minY <= 260 && maxY >= 440 && maxY <= 620,
  'Malaysia map vertical extent unexpected: ' + minY + '..' + maxY);
assert(maxX - minX > 850 && maxY - minY > 250, 'Malaysia map extent is too small');
const labelOf = id => {
  const district = districtById.get(id);
  assert(district, 'missing district for label check: ' + id);
  return district.label;
};
for (const [north, south] of [
  ['p001-padang-besar', 'p160-johor-bahru'],
  ['p021-kota-bharu', 'p125-putrajaya'],
  ['p002-kangar', 'p049-tanjong'],
  ['p167-kudat', 'p189-semporna'],
  ['p125-putrajaya', 'p160-johor-bahru'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['p004-langkawi', 'p021-kota-bharu'],
  ['p049-tanjong', 'p036-kuala-terengganu'],
  ['p195-bandar-kuching', 'p172-kota-kinabalu'],
  ['p001-padang-besar', 'p190-tawau'],
  ['p200-batang-sadong', 'p189-semporna'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}
assert(labelOf('p001-padang-besar')[1] < labelOf('p160-johor-bahru')[1]
  && labelOf('p004-langkawi')[0] < labelOf('p021-kota-bharu')[0],
'canonical Perlis/Johor and Langkawi/Kelantan orientation anchors failed');

// 4. FPTP allocation fixtures: tie, three-way tie, zero votes, tactical squeeze.
const ids = [1, 2, 3, 4, 5, 6, 7];
const miniConfig = {
  ...config,
  districts: [
    { id: 'tie', name: 'Tie', weight: 100, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'three-way', name: 'Three Way', weight: 100, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'zero', name: 'Zero', weight: 100, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'squeeze', name: 'Squeeze', weight: 100, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [],
};
const miniTallies = [
  { districtId: 'tie', votes: { 1: 50, 2: 50 } },
  { districtId: 'three-way', votes: { 1: 33, 2: 33, 3: 33 } },
  { districtId: 'zero', votes: { 1: 0, 2: 0, 3: 0 } },
  { districtId: 'squeeze', votes: { 1: 45, 2: 30, 3: 20, 4: 5 } },
];
const mini = allocateDistrictSeats('district-fptp', miniConfig, miniTallies, [1, 2, 3, 4]);
assert(mini.mode === 'district-fptp', 'mini allocation mode mismatch');
assert(mini.totalSeats === 4, 'mini totalSeats should equal district count 4, found ' + mini.totalSeats);
assert(mini.groups.length === 0, 'FPTP must not create PR group results');
const miniById = new Map(mini.districts.map(result => [result.districtId, result]));
const tie = miniById.get('tie');
assert(tie.winners.length === 1 && tie.winners[0] === 1 && tie.seats['1'] === 1 && Object.keys(tie.seats).length === 1,
  'two-way tie must resolve deterministically to the lower candidate id');
const threeWay = miniById.get('three-way');
assert(threeWay.winners.length === 1 && threeWay.winners[0] === 1 && threeWay.seats['1'] === 1,
  'three-way tie must resolve deterministically to the lower candidate id');
const zero = miniById.get('zero');
assert(zero.winners.length === 0 && Object.keys(zero.seats).length === 0, 'zero-vote district must award no seat');
const squeeze = miniById.get('squeeze');
assert(squeeze.winners.length === 1 && squeeze.winners[0] === 1, 'squeeze fixture should elect candidate 1');
assert(squeeze.squeezed.includes(3) && squeeze.squeezed.includes(4), 'squeeze should flag third and fourth placed candidates');
assert(squeeze.rawVotes && squeeze.rawVotes['3'] === 20 && squeeze.votes['3'] < squeeze.rawVotes['3'],
  'tactical squeeze should reduce third-place votes in the final tally');
const squeezeTotal = Object.values(squeeze.votes).reduce((sum, value) => sum + value, 0);
assert(Math.abs(squeezeTotal - 100) < 1e-6, 'tactical squeeze must conserve total votes');
assert((mini.seatsByParty['1'] ?? 0) === 3, 'mini fixture should award candidate 1 three seats, found ' + JSON.stringify(mini.seatsByParty));
assert(Object.values(mini.seatsByParty).reduce((sum, count) => sum + count, 0) === 3,
  'zero-vote district should leave 3 of 4 seats awarded');

// Empty tallies: chamber remains 222 with no seats awarded.
const empty = allocateDistrictSeats('district-fptp', config, [], ids);
assert(empty.mode === 'district-fptp' && empty.totalSeats === 222 && empty.groups.length === 0,
  'empty Malaysia FPTP allocation should keep totalSeats 222 with no groups');
assert(empty.districts.length === 222, 'empty Malaysia FPTP allocation should still list 222 districts');
assert(empty.districts.every(result => result.winners.length === 0 && Object.keys(result.seats).length === 0),
  'empty tallies must not award any seats');
assert(Object.values(empty.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'empty tallies must produce zero total seats awarded');

// Uniform 222-constituency fixture: candidate 1 sweeps every seat.
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const uniformTallies = config.districts.map(district => ({ districtId: district.id, votes: uniformVotes }));
const uniform = allocateDistrictSeats('district-fptp', config, uniformTallies, ids);
assert(uniform.mode === 'district-fptp' && uniform.totalSeats === 222 && uniform.groups.length === 0,
  'uniform fixture mode/totalSeats/groups mismatch');
assert(uniform.districts.length === 222, 'uniform fixture should have 222 district results');
assert((uniform.seatsByParty['1'] ?? 0) === 222 && Object.keys(uniform.seatsByParty).length === 1,
  'uniform fixture should award all 222 seats to candidate 1, found ' + JSON.stringify(uniform.seatsByParty));
for (const result of uniform.districts) {
  assert(result.winners.length === 1 && result.winners[0] === 1 && result.seats['1'] === 1
    && Object.values(result.seats).reduce((sum, count) => sum + count, 0) === 1,
    result.districtId + ' should award exactly one seat to candidate 1');
  assert(result.rawVotes && result.votes, result.districtId + ' should record final and raw votes');
}
assert(Object.values(uniform.seatsByParty).reduce((sum, count) => sum + count, 0) === 222,
  'uniform fixture seat total must be 222');

// Region/bloc-aware fixture with scoped Borneo parties and unscoped peninsular parties.
const candidate = (id, party, extra = {}) => ({
  id,
  party,
  name: party + ' leader',
  colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0],
  ...extra,
});
const candidates = [
  candidate(1, "People's Justice Party (PKR)", { colour: '#2563eb', is_player: true }),
  candidate(2, 'Democratic Action Party (DAP)', { colour: '#e11d48' }),
  candidate(3, 'United Malays National Organisation (UMNO)', { colour: '#dc2626' }),
  candidate(4, 'Malaysian Islamic Party (PAS)', { colour: '#16a34a' }),
  candidate(5, 'Gabungan Parti Sarawak (GPS)', { colour: '#0f766e', scope: ['Sarawak'] }),
  candidate(6, 'Gabungan Rakyat Sabah (GRS)', { colour: '#7c3aed', scope: ['Sabah'] }),
  candidate(7, 'Heritage Party (Warisan)', { colour: '#ea580c', scope: ['Sabah', 'Labuan'] }),
];
const votesFor = district => {
  const bloc = district.blocs;
  if (district.region === 'Sarawak') {
    const pkr = 100 * (0.50 * bloc.malay_urban_middle + 0.45 * bloc.urban_reformists
      + 0.30 * bloc.indian_malaysian + 0.15 * bloc.chinese_malaysian + 0.10 * bloc.malay_heartland);
    const dap = 100 * (0.75 * bloc.chinese_malaysian + 0.25 * bloc.urban_reformists);
    const umno = 100 * (0.30 * bloc.malay_heartland + 0.45 * bloc.malay_urban_middle
      + 0.20 * bloc.indian_malaysian + 0.10 * bloc.chinese_malaysian + 0.05 * bloc.borneo_indigenous);
    const pas = 100 * (0.55 * bloc.malay_heartland + 0.15 * bloc.malay_urban_middle);
    const gps = 100 * (0.70 * bloc.borneo_indigenous + 0.20 * bloc.malay_heartland + 0.10 * bloc.malay_urban_middle);
    return { 1: pkr, 2: dap, 3: umno, 4: pas, 5: gps, 6: 0, 7: 0 };
  }
  if (district.region === 'Sabah' || district.region === 'Labuan') {
    const pkr = 100 * (0.45 * bloc.malay_urban_middle + 0.40 * bloc.urban_reformists
      + 0.30 * bloc.indian_malaysian + 0.10 * bloc.borneo_indigenous);
    const dap = 100 * (0.75 * bloc.chinese_malaysian + 0.25 * bloc.urban_reformists);
    const umno = 100 * (0.35 * bloc.malay_heartland + 0.40 * bloc.malay_urban_middle
      + 0.20 * bloc.indian_malaysian + 0.10 * bloc.chinese_malaysian + 0.05 * bloc.borneo_indigenous);
    const pas = 100 * (0.45 * bloc.malay_heartland + 0.10 * bloc.malay_urban_middle);
    const grs = 100 * (0.52 * bloc.borneo_indigenous + 0.28 * bloc.malay_heartland + 0.20 * bloc.malay_urban_middle);
    const warisan = 100 * (0.70 * bloc.borneo_indigenous + 0.22 * bloc.urban_reformists + 0.12 * bloc.malay_urban_middle);
    return {
      1: pkr, 2: dap, 3: umno, 4: pas, 5: 0,
      6: district.region === 'Sabah' ? grs : 0,
      7: warisan,
    };
  }
  const pkr = 100 * (0.50 * bloc.malay_urban_middle + 0.55 * bloc.urban_reformists
    + 0.35 * bloc.indian_malaysian + 0.15 * bloc.chinese_malaysian + 0.10 * bloc.malay_heartland);
  const dap = 100 * (0.70 * bloc.chinese_malaysian + 0.25 * bloc.urban_reformists + 0.20 * bloc.indian_malaysian);
  const umno = 100 * (0.35 * bloc.malay_heartland + 0.45 * bloc.malay_urban_middle
    + 0.15 * bloc.indian_malaysian + 0.10 * bloc.chinese_malaysian + 0.05 * bloc.borneo_indigenous);
  const pas = 100 * (0.60 * bloc.malay_heartland + 0.20 * bloc.malay_urban_middle + 0.05 * bloc.borneo_indigenous);
  return { 1: pkr, 2: dap, 3: umno, 4: pas, 5: 0, 6: 0, 7: 0 };
};
const tallies = config.districts.map(district => ({ districtId: district.id, votes: votesFor(district) }));
const result = allocateDistrictSeats('district-fptp', config, tallies, candidates);
assert(result.mode === 'district-fptp' && result.totalSeats === 222 && result.groups.length === 0,
  'Malaysia fixture mode/totalSeats/groups mismatch');
assert(result.districts.length === 222, 'Malaysia fixture should have 222 district results');
const seatTotal = Object.values(result.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(seatTotal === 222, 'Malaysia fixture seats must sum to 222, found ' + seatTotal);
for (const partyId of ['1', '2', '3', '4', '5', '6', '7']) {
  assert((result.seatsByParty[partyId] ?? 0) > 0,
    'fixture should elect scoped/national party ' + partyId + ': ' + JSON.stringify(result.seatsByParty));
}
for (const resultDistrict of result.districts) {
  const district = districtById.get(resultDistrict.districtId);
  assert(resultDistrict.winners.length === 1 && resultDistrict.seats[String(resultDistrict.winners[0])] === 1,
    district.id + ' should elect exactly one MP');
  const winner = resultDistrict.winners[0];
  if (winner === 5) assert(district.region === 'Sarawak', 'GPS must not win outside Sarawak: ' + district.id);
  if (winner === 6) assert(district.region === 'Sabah', 'GRS must not win outside Sabah: ' + district.id);
  if (winner === 7) assert(district.region === 'Sabah' || district.region === 'Labuan',
    'Warisan must not win outside Sabah/Labuan: ' + district.id);
}

// Seat-based mandate helpers and the 112-of-222 majority boundary.
const pollResults = candidates.map(entry => ({
  candidate: entry,
  votes: 100000,
  percentage: 14,
  seats: result.seatsByParty[String(entry.id)] ?? 0,
}));
assert(Math.abs(mandateShareForParties(pollResults, ["People's Justice Party (PKR)"])
  - (result.seatsByParty['1'] ?? 0) / 222 * 100) < 1e-9, 'mandateShareForParties should use seats');
assert(Math.abs(mandateShareForCandidate(pollResults, 'Democratic Action Party (DAP)')
  - (result.seatsByParty['2'] ?? 0) / 222 * 100) < 1e-9, 'mandateShareForCandidate should use seats');
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, value) => sum + value, 0) - 100) < 1e-9,
  'mandateScores should sum to 100');
const majorityBoundary = [
  { candidate: { party: 'A', id: 1 }, votes: 1, percentage: 50.1, seats: 112 },
  { candidate: { party: 'B', id: 2 }, votes: 1, percentage: 49.9, seats: 110 },
];
assert(mandateShareForParties(majorityBoundary, ['A']) > 50, '112 of 222 seats must be a majority');
assert(mandateShareForParties(majorityBoundary, ['B']) < 50, '110 of 222 seats must not be a majority');
assert(Math.abs(mandateShareForParties(majorityBoundary, ['A']) - 112 / 222 * 100) < 1e-9,
  '112 of 222 seats should be 50.450%');
assert(sortResultsByMandate(pollResults)[0].seats >= sortResultsByMandate(pollResults)[1].seats,
  'sortResultsByMandate should rank by seat totals');

// Save round-trip and corruption rejection.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 6800, scale: 5000, headOfGovernmentTitle: 'Prime Minister' };
const rawSave = {
  country: 'MALAYSIA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData,
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-fptp' },
  pollResults,
  initialPollResults: Object.fromEntries(candidates.map(entry => [entry.party, 14])),
  districtResults: result,
  previousElection: {
    mode: 'district-fptp',
    seatsByParty: result.seatsByParty,
    parties: candidates.map(entry => entry.party),
    term: 1,
  },
  sittingParliament: {
    mode: 'district-fptp',
    totalSeats: 222,
    seatsByParty: result.seatsByParty,
    parties: candidates.map(entry => entry.party),
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Malaysia FPTP save should normalize');
assert(normalized.electoralSystem?.mode === 'district-fptp', 'district-fptp mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-fptp', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 222, 'totalSeats 222 must survive save normalization');
assert(normalized.districtResults?.districts.length === 222, '222 constituency results must survive save normalization');
assert(normalized.districtResults?.groups.length === 0, 'FPTP save must have no PR group results');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(result.seatsByParty),
  'seatsByParty must survive save round-trip');
assert(normalized.previousElection?.mode === 'district-fptp' && normalized.sittingParliament?.mode === 'district-fptp',
  'district-fptp previousElection/sittingParliament modes must survive normalization');
assert(normalized.sittingParliament?.totalSeats === 222, 'sittingParliament should total 222 seats');

const badTotal = structuredClone(rawSave);
badTotal.districtResults = { ...result, totalSeats: 223 };
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'inconsistent totalSeats 223 should drop district results during save normalization');
const legacyInterim = structuredClone(rawSave);
legacyInterim.electoralSystem = { mode: 'district-pr' };
legacyInterim.districtResults = {
  mode: 'district-pr',
  districts: [],
  groups: reference.states.map(state => ({
    groupId: state.id, votes: {}, seats: {},
  })),
  seatsByParty: {},
  totalSeats: 222,
};
const legacyNormalized = normalizeGameState(legacyInterim);
assert(legacyNormalized?.electoralSystem?.mode === 'national-pr',
  'retired district-pr interim mode should fall back to national-pr during save normalization');
assert(legacyNormalized?.districtResults === undefined,
  'retired district-pr interim districtResults should be dropped during save normalization');
const missingConstituency = structuredClone(rawSave);
missingConstituency.districtResults = { ...result, districts: result.districts.slice(1) };
assert(normalizeGameState(missingConstituency)?.districtResults === undefined,
  'missing constituency result should drop district results');
const extraGroup = structuredClone(rawSave);
extraGroup.districtResults = { ...result, groups: [{ groupId: 'perlis', votes: {}, seats: {} }] };
assert(normalizeGameState(extraGroup)?.districtResults === undefined,
  'unexpected PR group in FPTP save should be rejected');
const inflatedSeats = structuredClone(rawSave);
inflatedSeats.districtResults = { ...result, seatsByParty: { ...result.seatsByParty, '1': (result.seatsByParty['1'] ?? 0) + 1 } };
assert(normalizeGameState(inflatedSeats)?.districtResults === undefined,
  'party seat total above 222 must be rejected');
const nationalDefault = structuredClone(rawSave);
delete nationalDefault.electoralSystem;
delete nationalDefault.districtResults;
assert(normalizeGameState(nationalDefault)?.electoralSystem?.mode === 'national-pr',
  'Malaysia save without an electoral system should default to national-pr');

// 5. Atlas model and Declaration Night reveal for all 222 federal constituencies.
const atlasModel = buildAtlasModel(normalized);
assert(atlasModel, 'Atlas model should build for Malaysia FPTP results');
assert(atlasModel.isFptp === true && atlasModel.isBlockVote === false && atlasModel.isParallelMixed === false
  && atlasModel.mixedMember === false && atlasModel.nationalList === false, 'Atlas mode flags mismatch');
assert(atlasModel.result.mode === 'district-fptp' && atlasModel.result.groups.length === 0,
  'Atlas result mode/groups mismatch');
assert(atlasModel.totalSeats === 222 && atlasModel.majoritySeats === 112, 'Atlas should expose 222 seats and 112 majority');
assert(atlasModel.districts.length === 222 && atlasModel.districtMap.size === 222,
  'Atlas should expose 222 federal constituency units');
assert(JSON.stringify(atlasModel.levels) === JSON.stringify(['district', 'region']),
  'Malaysia Atlas should expose district and region levels, found ' + JSON.stringify(atlasModel.levels));
assert(atlasModel.regions.length === 16 && atlasModel.nations.length === 0,
  'Atlas should expose 16 state/territory regions and no nation level');
const atlasRegions = new Map(atlasModel.regions.map(region => [region.name, region]));
for (const stateName of STATE_NAMES) {
  const region = atlasRegions.get(stateName);
  assert(region, 'Atlas missing region ' + stateName);
  assert(region.members.length === EXPECTED_STATE_SEATS[stateName],
    stateName + ' Atlas member count mismatch');
  assert(region.totalSeats === EXPECTED_STATE_SEATS[stateName],
    stateName + ' Atlas seat total should be ' + EXPECTED_STATE_SEATS[stateName] + ', found ' + region.totalSeats);
}
assert(atlasModel.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 222,
  'Atlas region seat totals must sum to 222');
assert(atlasModel.seatParties.reduce((sum, party) => sum + party.seats, 0) === 222,
  'Atlas party seat totals must sum to 222');
assert(atlasModel.districts.every(district => district.seatsAtStake === 1 && district.winnerSeats === 1
  && district.hasResult && district.winnerId),
'every Malaysia Atlas constituency should have one seat at stake, a result and one winner');
assert(atlasModel.seatAllocationLevel === 'region', 'Malaysia Atlas should aggregate by state/territory region');
assert(atlasModel.unitWords.district.one === 'federal constituency'
  && atlasModel.unitWords.district.many === 'federal constituencies',
'Atlas unit words should use federal constituency/constituencies');
assert(atlasModel.unitWords.region.one === 'state or federal territory',
  'Atlas region unit words should use state or federal territory');
assert(winnerModeNoun(atlasModel) === 'winner', 'Malaysia Atlas units should use winner terminology');
for (const [stateName, region] of atlasRegions) {
  const winnerSeats = {};
  for (const memberId of region.members.map(member => member.id)) {
    const districtResult = result.districts.find(entry => entry.districtId === memberId);
    for (const [partyId, count] of Object.entries(districtResult.seats)) {
      if (count > 0) winnerSeats[partyId] = (winnerSeats[partyId] ?? 0) + count;
    }
  }
  assert(JSON.stringify(region.seats) === JSON.stringify(winnerSeats),
    stateName + ' Atlas region seat totals mismatch: ' + JSON.stringify(region.seats) + ' vs ' + JSON.stringify(winnerSeats));
}
const gpsStanding = atlasModel.districts.filter(district => district.standing.has('5'));
const grsStanding = atlasModel.districts.filter(district => district.standing.has('6'));
const warisanStanding = atlasModel.districts.filter(district => district.standing.has('7'));
assert(gpsStanding.length === 31 && gpsStanding.every(district => district.region === 'Sarawak'),
  'GPS should be standing only in the 31 Sarawak constituencies');
assert(grsStanding.length === 25 && grsStanding.every(district => district.region === 'Sabah'),
  'GRS should be standing only in the 25 Sabah constituencies');
assert(warisanStanding.length === 26 && warisanStanding.every(district =>
  district.region === 'Sabah' || district.region === 'Labuan'),
'Warisan should be standing in the 25 Sabah + 1 Labuan constituencies');
const atlasPadangBesar = atlasModel.districtMap.get('p001-padang-besar');
assert(atlasPadangBesar && atlasPadangBesar.name === 'Padang Besar'
  && atlasPadangBesar.region === 'Perlis' && atlasPadangBesar.winnerSeats === 1,
'Atlas Padang Besar unit mismatch');
const atlasPutrajaya = atlasModel.districtMap.get('p125-putrajaya');
assert(atlasPutrajaya && atlasPutrajaya.name === 'Putrajaya'
  && atlasPutrajaya.region === 'Putrajaya' && atlasPutrajaya.winnerSeats === 1,
'Atlas Putrajaya unit mismatch');
const atlasLabuan = atlasModel.districtMap.get('p166-labuan');
assert(atlasLabuan && atlasLabuan.name === 'Labuan' && atlasLabuan.region === 'Labuan',
  'Atlas Labuan unit mismatch');

const revealPlan = buildAtlasRevealPlan(atlasModel);
assert(revealPlan, 'Reveal plan should build for Malaysia FPTP results');
assert(revealPlan.steps.length === 222, 'Reveal plan should declare 222 constituency steps, found ' + revealPlan.steps.length);
assert(revealPlan.totalSeats === 222, 'Reveal plan totalSeats should be 222');
assert(revealPlan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 222,
  'Reveal plan steps should award all 222 seats');
assert(revealPlan.steps.every(step => step.districtIds.length === 1 && step.seatsCount === 1
  && Object.keys(step.seats).length === 1),
'each Malaysia reveal step should declare one constituency and one seat');
assert(revealPlan.districtOrder.length === 222 && new Set(revealPlan.districtOrder).size === 222,
  'Reveal plan districtOrder should list all 222 constituencies once');
assert(revealPlan.steps.every(step => step.atMs > 0), 'Reveal step times should be positive');
assert(revealPlan.totalMs === revealPlan.steps[revealPlan.steps.length - 1].atMs,
  'Reveal totalMs should match final declaration time');
assert(revealPlan.totalMs >= 10000, 'Reveal should last at least 10 seconds, got ' + revealPlan.totalMs);

console.log('Malaysia district verification');
console.log('  222 single-member federal constituencies · 16 state/territory metadata groups · 112-seat majority');
console.log('  Official DOSM electoral_0_parlimen.geojson geometry (mapKind official) + GE15 2022 weights/blocs');
console.log('  GE15 baseline: 21,173,638 registered voters; 15,613,980 valid votes;'
  + ' PH 5,931,856 · PN 4,719,665 · BN 3,459,988 · GPS 662,601 · GRS 194,652 · Warisan 281,611 · other 363,607');
console.log('  FPTP fixtures: tie -> lower id, three-way tie, zero-vote guard, tactical squeeze, uniform 222-seat sweep,'
  + ' scoped regional fixture');
console.log('  Atlas/reveal: 222 constituencies, 16 state/territory regions, 112 majority, 222 one-seat reveal steps,'
  + ' save round-trip and corruption guards');
console.log('Assertions passed.');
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
