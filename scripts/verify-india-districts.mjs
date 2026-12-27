#!/usr/bin/env node
// Deterministic verification for the India Lok Sabha FPTP map, 2008 Delimitation
// Order (as updated to 2024) seat distribution, bloc profiles, Atlas/reveal and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const resultsFile = path.join(root, 'scripts/data/india-pc-2024-results.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`India district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(resultsFile)) fail('scripts/data/india-pc-2024-results.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
  mandateScores,
  mandateShareForCandidate,
  mandateShareForParties,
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
import {
  buildAtlasModel,
  displayCountryName,
  unitWordsForCountry,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { calibrateDistrictBlocShares } from ${JSON.stringify(path.join(root, 'src/lib/districtProjection.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { prepareCountry } from ${JSON.stringify(path.join(root, 'src/lib/setupParties.ts'))};

const PROJECT_ROOT = ${JSON.stringify(root)};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// ECI General Election 2024 / Delimitation Order 2008 apportionment (543 seats).
// States: 28 (524 seats); Union Territories: 8 (19 seats).
const EXPECTED_SEATS = {
  'Andhra Pradesh': 25, 'Arunachal Pradesh': 2, 'Assam': 14, 'Bihar': 40,
  'Chhattisgarh': 11, 'Goa': 2, 'Gujarat': 26, 'Haryana': 10, 'Himachal Pradesh': 4,
  'Jharkhand': 14, 'Karnataka': 28, 'Kerala': 20, 'Madhya Pradesh': 29,
  'Maharashtra': 48, 'Manipur': 2, 'Meghalaya': 2, 'Mizoram': 1, 'Nagaland': 1,
  'Odisha': 21, 'Punjab': 13, 'Rajasthan': 25, 'Sikkim': 1, 'Tamil Nadu': 39,
  'Telangana': 17, 'Tripura': 2, 'Uttar Pradesh': 80, 'Uttarakhand': 5, 'West Bengal': 42,
  'Andaman and Nicobar Islands': 1, 'Chandigarh': 1,
  'Dadra and Nagar Haveli and Daman and Diu': 2, 'Delhi': 7,
  'Jammu and Kashmir': 5, 'Ladakh': 1, 'Lakshadweep': 1, 'Puducherry': 1,
};
const STATE_NAMES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
assert(STATE_NAMES.length === 28, 'reference state list should have 28 states');
assert(Object.keys(EXPECTED_SEATS).length === 36, 'reference state/UT table should have 36 entries');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 543,
  'reference apportionment must sum to 543');
assert(STATE_NAMES.reduce((sum, name) => sum + EXPECTED_SEATS[name], 0) === 524,
  '28 states must account for 524 seats; 8 UTs for 19');

const config = getCountryDistricts('INDIA');
assert(config, 'INDIA is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'India map should be official electoral boundaries');
assert(config.districts.length === 543, 'expected 543 constituencies, found ' + config.districts.length);
assert(config.groups.length === 36, 'expected 36 state/UT groups, found ' + config.groups.length);
assert(/DataMeet/.test(config.source?.source ?? '') && /ECI/.test(config.source?.source ?? ''),
  'source should credit DataMeet/India Geodata and ECI');
assert(/Report 33/.test(config.source?.source ?? '') && /2024/.test(config.source?.source ?? ''),
  'source should credit ECI 2024 constituency-wise detailed results (Report 33)');
assert(/GODL|Government Open Data License/.test(config.source?.license ?? ''),
  'license should record the GODL-India terms for the 2024 constituency results');
assert(/party famil|party code/i.test(config.source?.note ?? '') && /IPF|anchored/i.test(config.source?.note ?? ''),
  'source note should describe the party-family and IPF profile derivation');
assert(/Surat/.test(config.source?.note ?? '') && /2019/.test(config.source?.note ?? ''),
  'source note should document the 2019 Surat fallback for the unopposed 2024 seat');
assert(/not official bloc membership|census|forecast/i.test(config.source?.note ?? ''),
  'source note should state the bloc profiles are curated game constants, not official bloc membership');
assert(/Delimitation Order 2008/.test(config.source?.note ?? ''),
  'source note should cite the Delimitation Order 2008');
assert(/Delimitation Act 2026/.test(config.source?.note ?? '') && /850/.test(config.source?.note ?? ''),
  'source note should explain the 2026 850-seat expansion and when it takes effect');

const resultsSnapshot = JSON.parse(readFileSync(path.join(PROJECT_ROOT, 'scripts/data/india-pc-2024-results.json'), 'utf8'));
assert(resultsSnapshot.constituencies?.length === 543, '2024 results snapshot should have 543 rows');
assert(resultsSnapshot.sources?.primary?.sourceCsvSha256 === '09739d5f3dc204286f25a596879bc469df330934ba21424920e13ba2b3d64b9a',
  'results snapshot should record the archived ECI Report 33 CSV checksum');
assert(resultsSnapshot.constituencies.filter(row => row.source === 'eci-2019-fallback').length === 1
  && resultsSnapshot.constituencies.find(row => row.source === 'eci-2019-fallback')?.name === 'Surat',
  'results snapshot should use exactly one documented 2019 fallback for Surat');
assert(resultsSnapshot.totalValidVotes === 640048572, '2024+Surat valid party votes snapshot total mismatch');

const knownBlocs = new Set([
  'hindutva_nationalists', 'secular_welfarists', 'regional_identitarians',
  'urban_aspirational', 'rural_agrarians',
]);
const districtIds = new Set();
const districtByName = new Map();
const regionCounts = new Map();
let scCount = 0;
let stCount = 0;
let genCount = 0;
let totalWeight = 0;
for (const district of config.districts) {
  assert(typeof district.id === 'string' && /^[a-z0-9-]+$/.test(district.id), 'bad district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  assert(district.nation === 'India', district.id + ' nation should be India');
  assert(district.region in EXPECTED_SEATS, district.id + ' has unknown state/UT ' + district.region);
  assert(typeof district.name === 'string' && district.name.trim(), district.id + ' has no name');
  assert(district.seats === undefined, district.id + ' should not set winner-take-all seats (FPTP is one seat per constituency)');
  if (district.name.endsWith(' (SC)')) scCount += 1;
  else if (district.name.endsWith(' (ST)')) stCount += 1;
  else genCount += 1;
  districtByName.set(district.name, district);
  if (!districtByName.has(district.id)) districtByName.set(district.id, district);
  regionCounts.set(district.region, (regionCounts.get(district.region) ?? 0) + 1);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 viewBox');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' has an invalid SVG path');
  assert(district.path.length > 20, district.id + ' path is unexpectedly tiny');
  const nums = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(nums.length >= 6 && nums.length % 2 === 0, district.id + ' path has malformed coordinates');
  for (let i = 0; i < nums.length; i += 2) {
    assert(nums[i] >= 0 && nums[i] <= 1000 && nums[i + 1] >= 0 && nums[i + 1] <= 700,
      district.id + ' path coordinate is outside the 1000x700 viewBox');
  }
  assert(Number.isSafeInteger(district.weight) && district.weight > 0, district.id + ' has an invalid elector weight');
  totalWeight += district.weight;
  const blocs = district.blocs ?? {};
  const keys = Object.keys(blocs);
  assert(keys.length === knownBlocs.size, district.id + ' should carry all five India blocs');
  for (const key of keys) {
    assert(knownBlocs.has(key), district.id + ' uses unknown bloc ' + key);
    assert(typeof blocs[key] === 'number' && blocs[key] > 0 && blocs[key] < 1,
      district.id + ' bloc ' + key + ' must be positive and below 1');
  }
  const sum = Object.values(blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.0005, district.id + ' bloc shares sum to ' + sum);
}
assert(districtIds.size === 543, 'district ids must be unique across 543 constituencies');
assert(regionCounts.size === 36, 'expected all 36 states/UTs to have constituencies');
for (const [region, expected] of Object.entries(EXPECTED_SEATS)) {
  assert(regionCounts.get(region) === expected,
    region + ': expected ' + expected + ' constituencies, found ' + (regionCounts.get(region) ?? 0));
}
for (const state of STATE_NAMES) assert(EXPECTED_SEATS[state] > 0, state + ' missing from expected table');
assert(genCount === 412 && scCount === 84 && stCount === 47,
  'reserved category counts should be 412 GEN / 84 SC / 47 ST, found ' + genCount + '/' + scCount + '/' + stCount);
assert(totalWeight === 979751847, '2024 ECI elector weights should sum to 979,751,847, found ' + totalWeight);

const BLOC_ORDER = [
  'hindutva_nationalists', 'secular_welfarists', 'regional_identitarians',
  'urban_aspirational', 'rural_agrarians',
];
const profileKey = district => BLOC_ORDER.map(bloc => Number(district.blocs[bloc]).toFixed(5)).join('/');
const profileDistance = (a, b) => BLOC_ORDER.reduce((sum, bloc) =>
  sum + Math.abs(a.blocs[bloc] - b.blocs[bloc]), 0);
const uniqueProfileCount = new Set(config.districts.map(profileKey)).size;
assert(uniqueProfileCount === 543,
  'all 543 constituencies should have distinct bloc profiles, found ' + uniqueProfileCount + ' unique');
const apDistricts = config.districts.filter(district => district.region === 'Andhra Pradesh');
assert(apDistricts.length === 25, 'Andhra Pradesh should have 25 constituencies, found ' + apDistricts.length);
assert(new Set(apDistricts.map(profileKey)).size === 25,
  'all 25 Andhra Pradesh constituencies should have distinct bloc profiles');
const nellore = districtByName.get('Nellore');
const bapatla = districtByName.get('Bapatla (SC)');
const ongole = districtByName.get('Ongole');
assert(nellore && bapatla && ongole, 'Nellore, Bapatla (SC) and Ongole should exist');
assert(profileKey(nellore) !== profileKey(bapatla) && profileKey(nellore) !== profileKey(ongole)
  && profileKey(bapatla) !== profileKey(ongole),
  'Nellore, Bapatla (SC) and Ongole must no longer share a bloc profile');
assert(profileDistance(nellore, bapatla) > 0.005,
  'Nellore and Bapatla (SC) profiles should differ materially, L1=' + profileDistance(nellore, bapatla));
assert(profileDistance(nellore, ongole) > 0.025,
  'Nellore and Ongole profiles should differ materially, L1=' + profileDistance(nellore, ongole));

const countriesData = JSON.parse(readFileSync(path.join(PROJECT_ROOT, 'public/data/countries.json'), 'utf8'));
const partiesData = JSON.parse(readFileSync(path.join(PROJECT_ROOT, 'public/data/parties.json'), 'utf8'));
const indiaCountryBase = countriesData.INDIA;
assert(indiaCountryBase?.blocs?.length === 5, 'INDIA country model should have five blocs');
assert(BLOC_ORDER.every((bloc, index) => indiaCountryBase.blocs[index]?.id === bloc),
  'INDIA country bloc order mismatch');
for (let index = 0; index < BLOC_ORDER.length; index++) {
  const bloc = BLOC_ORDER[index];
  const weighted = config.districts.reduce((sum, district) => sum + district.weight * district.blocs[bloc], 0) / totalWeight;
  const target = indiaCountryBase.blocs[index].weight;
  assert(Math.abs(weighted - target) < 0.001,
    'electorate-weighted ' + bloc + ' share ' + weighted + ' should anchor to ' + target);
}
const stateBloc = (region, bloc) => {
  const members = config.districts.filter(district => district.region === region);
  const weights = members.reduce((sum, district) => sum + district.weight, 0);
  return members.reduce((sum, district) => sum + district.weight * district.blocs[bloc], 0) / weights;
};
assert(stateBloc('Gujarat', 'hindutva_nationalists') > 0.45,
  'Gujarat should lean hindutva_nationalists after the 2024 result mapping');
assert(stateBloc('Kerala', 'secular_welfarists') > 0.35,
  'Kerala should lean secular_welfarists after the 2024 result mapping');
assert(stateBloc('Andhra Pradesh', 'regional_identitarians') > 0.35,
  'Andhra Pradesh should lean regional_identitarians after the 2024 result mapping');
assert(stateBloc('Tamil Nadu', 'regional_identitarians') > 0.35,
  'Tamil Nadu should lean regional_identitarians after the 2024 result mapping');
assert(districtByName.get('Surat').weight === 1786287, 'Surat elector weight should be 1,786,287 (ECI report 36 derived)');
assert(districtByName.get('Varanasi').region === 'Uttar Pradesh', 'Varanasi should be in Uttar Pradesh');
assert(districtByName.get('Kaziranga').region === 'Assam', 'Kaziranga (2023 Assam delimitation) should exist');
assert(districtByName.get('Anantnag-Rajouri').region === 'Jammu and Kashmir', 'Anantnag-Rajouri (2022 J&K delimitation) should exist');
assert(districtByName.get('Araku (ST)').region === 'Andhra Pradesh', 'Araku (ST) should exist');
assert(districtByName.get('Dadra and Nagar Haveli (ST)').region === 'Dadra and Nagar Haveli and Daman and Diu',
  'Dadra and Nagar Haveli (ST) should exist');
assert(districtByName.get('Lakshadweep (ST)').region === 'Lakshadweep', 'Lakshadweep (ST) should exist');
assert(districtByName.get('Ladakh').region === 'Ladakh', 'Ladakh should be its own UT constituency');

// Groups: 36 state/UT metadata groups covering all 543 seats exactly once.
const groupIds = new Set();
const groupNames = new Set();
let groupSeatTotal = 0;
let groupDistrictRefs = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(!groupNames.has(group.name), 'duplicate group name ' + group.name);
  groupNames.add(group.name);
  assert(group.name in EXPECTED_SEATS, 'group ' + group.name + ' is not a state/UT');
  assert(group.seats === EXPECTED_SEATS[group.name], group.name + ': group seats mismatch');
  assert(Array.isArray(group.districtIds) && group.districtIds.length === group.seats,
    group.name + ': districtIds length must match seats');
  assert(group.districtIds.every(id => districtIds.has(id)), group.name + ': unknown district reference');
  assert(new Set(group.districtIds).size === group.districtIds.length, group.name + ': duplicate district reference');
  assert(config.districts.every(d => d.region !== group.name || group.districtIds.includes(d.id)),
    group.name + ': does not cover all of its constituencies');
  assert(config.districts.every(d => !group.districtIds.includes(d.id) || d.region === group.name),
    group.name + ': includes a constituency from another state/UT');
  groupSeatTotal += group.seats;
  groupDistrictRefs += group.districtIds.length;
}
assert(groupIds.size === 36 && groupSeatTotal === 543 && groupDistrictRefs === 543,
  'groups must cover 36 state/UTs, 543 seats and 543 districts');
assert(config.districts.every(d => config.groups.filter(g => g.districtIds.includes(d.id)).length === 1),
  'every constituency must belong to exactly one state/UT group');

// Modes and copy.
assert(JSON.stringify(availableElectionModes('INDIA')) === JSON.stringify(['district-fptp', 'national-pr']),
  'unexpected India modes ' + JSON.stringify(availableElectionModes('INDIA')));
assert(isDistrictMode('district-fptp'), 'India must use single-member district-fptp');
assert(config.districts.every(d => d.seats === undefined), 'India FPTP districts must be single-member');
assert(!isNationalListMode('INDIA', 'district-fptp'), 'Lok Sabha is not a national PR list');
assert(districtSeatCount('INDIA', 'district-fptp') === 543, 'districtSeatCount should be 543');
assert(districtSeatCount('INDIA', 'national-pr') === 0, 'national-pr seat count should be 0');
assert(electionModeLabel('INDIA', 'district-fptp') === 'Lok Sabha First Past the Post', 'India mode label override missing');
const description = electionModeDescription('INDIA', 'district-fptp');
assert(/543 single-member/.test(description), 'mode description should say 543 single-member constituencies');
assert(/272/.test(description), 'mode description should mention the 272-seat majority');
assert(/850/.test(description) && /Delimitation/.test(description), 'mode description should mention the 2026 delimitation expansion');
const summary = modeSummary('INDIA', 'district-fptp');
assert(/543 constituencies/.test(summary) && /543 seats/.test(summary) && /272 for a majority/.test(summary),
  'mode summary mismatch: ' + summary);
assert(displayCountryName('INDIA') === 'India', 'displayCountryName should be India');
const words = unitWordsForCountry('INDIA');
assert(words.district.one === 'constituency' && words.district.many === 'constituencies',
  'India district unit words should be constituency/constituencies');
assert(words.region.one === 'state/UT' && words.region.many === 'states and UTs',
  'India region unit words should be state/UT and states and UTs');

// North-up orientation and west-left checks. The Lakshadweep geometry is an
// enlarged bottom-left inset; all other constituencies are at true geography.
const labelOf = id => config.districts.find(d => d.id === id).label;
for (const [north, south] of [
  ['ladakh-ladakh', 'tamil-nadu-kanniyakumari'],
  ['jammu-and-kashmir-jammu', 'tamil-nadu-kanniyakumari'],
  ['delhi-new-delhi', 'kerala-thiruvananthapuram'],
  ['uttarakhand-haridwar', 'andhra-pradesh-tirupati'],
  ['himachal-pradesh-kangra', 'maharashtra-mumbai-south'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['gujarat-kachchh', 'arunachal-pradesh-arunachal-west'],
  ['rajasthan-jaipur', 'assam-guwahati'],
  ['maharashtra-mumbai-south', 'west-bengal-kolkata-uttar'],
  ['kerala-wayanad', 'tamil-nadu-chennai-central'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}
const lakshadweep = config.districts.find(d => d.region === 'Lakshadweep');
assert(lakshadweep.label[0] > 70 && lakshadweep.label[0] < 220 && lakshadweep.label[1] > 540 && lakshadweep.label[1] < 650,
  'Lakshadweep inset should sit in the bottom-left Arabic Sea box');
const andaman = config.districts.find(d => d.region === 'Andaman and Nicobar Islands');
const andamanNums = andaman.path.match(/-?\\d+(?:\\.\\d+)?/g).map(Number);
const andamanYs = andamanNums.filter((_, i) => i % 2 === 1);
assert(Math.max(...andamanYs) - Math.min(...andamanYs) > 100,
  'Andaman and Nicobar Islands should remain visible at national scale');

// FPTP allocation fixtures: tie guard, zero-vote guard, tactical squeeze.
const mini = {
  ...config,
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'c', name: 'C', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [{ id: 'g', name: 'G', districtIds: ['a', 'b', 'c'], seats: 3 }],
};
const tieResult = allocateDistrictSeats('district-fptp', mini, [
  { districtId: 'a', votes: { 1: 100, 2: 100 } },
  { districtId: 'b', votes: { 2: 100, 1: 100 } },
  { districtId: 'c', votes: {} },
], [1, 2]);
assert(tieResult.mode === 'district-fptp' && tieResult.totalSeats === 3 && tieResult.groups.length === 0,
  'FPTP fixture metadata mismatch');
assert(tieResult.districts[0].winners[0] === 1 && tieResult.districts[1].winners[0] === 1,
  'exact ties must break deterministically to the lower candidate id');
assert(tieResult.districts[2].winners.length === 0 && Object.keys(tieResult.districts[2].seats).length === 0,
  'zero-vote district must elect no one');
assert(JSON.stringify(tieResult.seatsByParty) === JSON.stringify({ 1: 2 }),
  'tie/zero fixture seatsByParty mismatch: ' + JSON.stringify(tieResult.seatsByParty));
const allZero = allocateDistrictSeats('district-fptp', config,
  config.districts.map(d => ({ districtId: d.id, votes: {} })), [1, 2, 3]);
assert(allZero.totalSeats === 543 && Object.keys(allZero.seatsByParty).length === 0,
  'all-zero tallies must award no seats while chamber size stays 543');
assert(allZero.districts.length === 543 && allZero.districts.every(d => d.winners.length === 0),
  'all-zero districts must have no winners');
const squeezeResult = allocateDistrictSeats('district-fptp', {
  ...mini,
  districts: [mini.districts[0]],
  groups: [{ id: 'g', name: 'G', districtIds: ['a'], seats: 1 }],
}, [{ districtId: 'a', votes: { 1: 500, 2: 300, 3: 50 } }], [1, 2, 3]);
const squeezedDistrict = squeezeResult.districts[0];
assert(squeezedDistrict.winners[0] === 1, 'tactical squeeze must preserve the plurality winner');
assert(squeezedDistrict.squeezed.includes(3), 'tactical squeeze should record the squeezed third party');
assert(squeezedDistrict.rawVotes['3'] === 50 && squeezedDistrict.votes['3'] < 50,
  'tactical squeeze should lower the third party vote from rawVotes');
const squeezeTotal = Object.values(squeezedDistrict.votes).reduce((sum, v) => sum + v, 0);
assert(Math.abs(squeezeTotal - 850) < 1e-6, 'tactical squeeze must conserve total votes');
assert(JSON.stringify(squeezeResult.seatsByParty) === JSON.stringify({ 1: 1 }),
  'tactical squeeze fixture seats mismatch');

// Full 543-seat fixture: 300 party 1 wins, 200 party 2 wins, 40 party 2 wins, 3 ties to party 1.
const fixtureTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index < 300 ? { 1: 60000, 2: 40000 }
    : index < 500 ? { 1: 45000, 2: 55000 }
      : index < 540 ? { 2: 55000, 3: 45000 }
        : { 1: 50000, 2: 50000 },
}));
const fixture = allocateDistrictSeats('district-fptp', config, fixtureTallies, [1, 2, 3]);
assert(fixture.mode === 'district-fptp' && fixture.totalSeats === 543 && fixture.groups.length === 0,
  'full fixture chamber metadata mismatch');
assert(fixture.districts.length === 543 && fixture.districts.every(d => d.winners.length === 1),
  'every voted constituency must elect exactly one MP');
assert(fixture.seatsByParty['1'] === 303 && fixture.seatsByParty['2'] === 240
  && (fixture.seatsByParty['3'] ?? 0) === 0,
  'full fixture seat totals mismatch: ' + JSON.stringify(fixture.seatsByParty));
assert(Object.values(fixture.seatsByParty).reduce((sum, n) => sum + n, 0) === 543,
  'full fixture seats must sum to 543');
const majority = Math.floor(543 / 2) + 1;
assert(majority === 272, 'Lok Sabha majority must be 272');

// IPF national anchoring and seeded/controlled projections on the real map.
const countryBlocTargets = indiaCountryBase.blocs.map(bloc => bloc.weight);
const calibratedIndia = calibrateDistrictBlocShares(config.districts, BLOC_ORDER, countryBlocTargets);
assert(calibratedIndia.converged, 'India district IPF calibration should converge');
for (let index = 0; index < BLOC_ORDER.length; index++) {
  assert(Math.abs(calibratedIndia.weightedMix[index] - countryBlocTargets[index]) < 1e-6,
    'calibrated India weighted mix should match ' + BLOC_ORDER[index]);
}
assert(calibratedIndia.sharesByDistrictId.size === 543,
  'IPF should return calibrated shares for all 543 constituencies');
assert(new Set([...calibratedIndia.sharesByDistrictId.values()].map(shares => shares.map(value => value.toFixed(5)).join('/'))).size === 543,
  'IPF should preserve distinct local profiles across all 543 constituencies');
const shiftedTargets = [0.35, 0.25, 0.22, 0.10, 0.08];
const shiftedIndia = calibrateDistrictBlocShares(config.districts, BLOC_ORDER, shiftedTargets);
assert(shiftedIndia.converged, 'India IPF calibration should converge to a shifted live target');
for (let index = 0; index < BLOC_ORDER.length; index++) {
  assert(Math.abs(shiftedIndia.weightedMix[index] - shiftedTargets[index]) < 1e-6,
    'shifted target weighted mix mismatch for ' + BLOC_ORDER[index]);
}
for (const shares of shiftedIndia.sharesByDistrictId.values()) {
  assert(Math.abs(shares.reduce((sum, value) => sum + value, 0) - 1) < 1e-8,
    'each calibrated district row should still sum to 1');
}
assert(Math.abs(shiftedIndia.sharesByDistrictId.get('andhra-pradesh-nellore')[0]
  - shiftedIndia.sharesByDistrictId.get('andhra-pradesh-bapatla')[0]) > 1e-5,
  'IPF should preserve Nellore/Bapatla local differences under a shifted target');

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function districtShareVector(tally, candidateCount) {
  const values = new Array(candidateCount).fill(0);
  let total = 0;
  for (const [id, votes] of Object.entries(tally.votes ?? {})) {
    const index = Number(id) - 1;
    if (index >= 0 && index < candidateCount) {
      values[index] += Number(votes);
      total += Number(votes);
    }
  }
  assert(total > 0, 'district ' + tally.districtId + ' should have positive projected votes');
  return values.map(value => value / total * 100);
}
function maxShareDifference(a, b) {
  return Math.max(...a.map((value, index) => Math.abs(value - b[index])));
}

resetEngineState();
seedRandom(0x51a724);
const indiaCountry = prepareCountry(structuredClone(indiaCountryBase));
const indiaPresets = partiesData.INDIA ?? [];
assert(indiaPresets.length >= 4, 'India default party roster should be available');
const indiaCandidates = indiaPresets.map((party, index) => createCandidate(
  index + 1, party.name, party.party, party.prog_cons, party.nat_glob, party.env_eco,
  party.soc_cap, party.pac_mil, party.auth_ana, party.rel_sec, party.colour,
));
const indiaVotingData = generateVotingData(indiaCountry);
assignVoterDistricts('INDIA', indiaCountry);
const indiaPoll = conductPoll(
  indiaVotingData, indiaCandidates, 1, indiaCountry, false, undefined, undefined, undefined, config,
);
assert(Array.isArray(indiaPoll.districtVotes) && indiaPoll.districtVotes.length === 543,
  'seeded India poll should produce 543 district tallies');
const tallyById = new Map(indiaPoll.districtVotes.map(tally => [tally.districtId, tally]));
const apShares = apDistricts.map(district => ({
  id: district.id,
  shares: districtShareVector(tallyById.get(district.id), indiaCandidates.length),
}));
assert(new Set(apShares.map(entry => entry.shares.map(value => value.toFixed(4)).join('/'))).size === 25,
  'a seeded national poll should project distinct shares across all 25 Andhra Pradesh constituencies');
const nelShare = apShares.find(entry => entry.id === 'andhra-pradesh-nellore').shares;
const bapShare = apShares.find(entry => entry.id === 'andhra-pradesh-bapatla').shares;
const ongShare = apShares.find(entry => entry.id === 'andhra-pradesh-ongole').shares;
assert(maxShareDifference(nelShare, bapShare) > 0.01,
  'Nellore and Bapatla (SC) projected shares should differ visibly, max diff=' + maxShareDifference(nelShare, bapShare));
assert(maxShareDifference(nelShare, ongShare) > 1,
  'Nellore and Ongole projected shares should differ visibly, max diff=' + maxShareDifference(nelShare, ongShare));

const indiaPartyById = new Map(indiaPoll.results.map(row => [String(row.candidate.id), row.candidate.party]));
const districtPartyTotals = new Map();
let projectedVoteTotal = 0;
for (const tally of indiaPoll.districtVotes) {
  for (const [id, votes] of Object.entries(tally.votes)) {
    const party = indiaPartyById.get(id);
    if (!party) continue;
    districtPartyTotals.set(party, (districtPartyTotals.get(party) ?? 0) + votes);
    projectedVoteTotal += votes;
  }
}
for (const row of indiaPoll.results) {
  const districtShare = (districtPartyTotals.get(row.candidate.party) ?? 0) / projectedVoteTotal * 100;
  assert(Math.abs(districtShare - row.percentage) < 1e-4,
    'India district aggregate should match national poll share for ' + row.candidate.party
      + ', diff=' + Math.abs(districtShare - row.percentage));
}

resetEngineState();
seedRandom(0x51a724);
const syntheticCandidates = indiaCountry.blocs.map((bloc, index) => createCandidate(
  index + 1, bloc.id, bloc.id, bloc.center.prog_cons, bloc.center.nat_glob, bloc.center.env_eco,
  bloc.center.soc_cap, bloc.center.pac_mil, bloc.center.auth_ana, bloc.center.rel_sec,
  ['#d00', '#0d0', '#00d', '#d90', '#909'][index],
));
const syntheticData = generateVotingData(indiaCountry);
assignVoterDistricts('INDIA', indiaCountry);
const syntheticPoll = conductPoll(
  syntheticData, syntheticCandidates, 1, indiaCountry, false, undefined, undefined, undefined, config,
);
const syntheticById = new Map(syntheticPoll.districtVotes.map(tally => [tally.districtId, tally]));
const syntheticAp = apDistricts.map(district => ({
  id: district.id,
  shares: districtShareVector(syntheticById.get(district.id), syntheticCandidates.length),
}));
assert(new Set(syntheticAp.map(entry => entry.shares.map(value => value.toFixed(2)).join('/'))).size === 25,
  'competitive bloc-aligned poll should produce visibly distinct AP share vectors at 2 decimals');
const synthNel = syntheticAp.find(entry => entry.id === 'andhra-pradesh-nellore').shares;
const synthBap = syntheticAp.find(entry => entry.id === 'andhra-pradesh-bapatla').shares;
const synthOng = syntheticAp.find(entry => entry.id === 'andhra-pradesh-ongole').shares;
assert(maxShareDifference(synthNel, synthBap) > 0.2,
  'competitive projection: Nellore and Bapatla should differ visibly, max diff=' + maxShareDifference(synthNel, synthBap));
assert(maxShareDifference(synthNel, synthOng) > 2,
  'competitive projection: Nellore and Ongole should differ visibly, max diff=' + maxShareDifference(synthNel, synthOng));
const syntheticApWinners = new Set(syntheticAp.map(entry => {
  const max = Math.max(...entry.shares);
  return entry.shares.indexOf(max);
}));
assert(syntheticApWinners.size >= 2,
  'competitive projection should produce different AP constituency winners, got ' + syntheticApWinners.size);
resetEngineState();

// Save round-trip and rejection cases.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const candidates = [1, 2, 3].map(id => ({
  id, party: 'Party ' + id, name: 'Leader ' + id, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
  ...(id === 1 ? { is_player: true } : {}),
}));
const pollResults = candidates.map((candidate, index) => ({
  candidate,
  votes: index === 0 ? 303000 : index === 1 ? 240000 : 0,
  percentage: index === 0 ? 55.8 : index === 1 ? 44.2 : 0,
  seats: fixture.seatsByParty[String(candidate.id)] ?? 0,
}));
const rawSave = {
  country: 'INDIA', phase: 'results', totalPolls: 10, currentPoll: 10,
  countryData, candidates,
  playerCandidate: candidates[0],
  electoralSystem: { mode: 'district-fptp' },
  districtResults: fixture,
  pollResults,
  initialPollResults: { 'Party 1': 55.8, 'Party 2': 44.2, 'Party 3': 0 },
  previousElection: {
    seatsByParty: { 'Party 1': 303, 'Party 2': 240 }, parties: ['Party 1', 'Party 2'],
    mode: 'district-fptp', term: 1,
  },
  sittingParliament: {
    seatsByParty: { 'Party 1': 303, 'Party 2': 240 }, parties: ['Party 1', 'Party 2'],
    totalSeats: 543, mode: 'district-fptp', term: 1,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid India FPTP save should normalize');
assert(normalized.electoralSystem?.mode === 'district-fptp', 'India district-fptp mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-fptp', 'India districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 543, 'India totalSeats must survive');
assert(normalized.districtResults?.districts.length === 543, 'India 543 districts must survive');
assert(normalized.districtResults?.groups.length === 0, 'India FPTP results must have no PR groups');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(fixture.seatsByParty),
  'India seatsByParty must survive save round-trip');
assert(normalized.previousElection?.mode === 'district-fptp', 'previousElection district-fptp mode should survive');
assert(normalized.sittingParliament?.mode === 'district-fptp' && normalized.sittingParliament.totalSeats === 543,
  'sittingParliament district-fptp mode should survive');
const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults.totalSeats = 542;
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  'inconsistent India totalSeats 542 must be dropped during save normalization');
const missingDistrict = structuredClone(rawSave);
missingDistrict.districtResults.districts.pop();
assert(normalizeGameState(missingDistrict)?.districtResults === undefined,
  'India save missing a constituency must be dropped');
const prSave = structuredClone(rawSave);
prSave.electoralSystem = { mode: 'district-pr' };
assert(normalizeGameState(prSave)?.electoralSystem?.mode === 'national-pr',
  'unsupported district-pr mode for India should fall back to national-pr');
const legacySave = {
  country: 'INDIA', phase: 'campaign', totalPolls: 10, currentPoll: 2,
  countryData, candidates, playerCandidate: candidates[0], electoralSystem: { mode: 'national-pr' },
};
const legacy = normalizeGameState(legacySave);
assert(legacy && legacy.electoralSystem?.mode === 'national-pr' && legacy.districtResults === undefined,
  'older India national-pr saves must keep loading');

// Mandate helpers and Atlas / reveal model for the 543-seat Lok Sabha.
assert(mandateShareForParties(pollResults, ['Party 1']) > 50 && mandateShareForParties(pollResults, ['Party 2']) < 50,
  'seat-based mandate share should reflect the 303/543 majority');
assert(mandateShareForParties(pollResults, ['Party 1', 'Party 2']) === 100,
  'combined seat-based mandate share should be 100%');
assert(Math.abs(mandateShareForCandidate(pollResults, 'Party 1') - 303 / 543 * 100) < 1e-9,
  'mandateShareForCandidate mismatch');
assert(Math.abs(mandateScores(pollResults)['Party 1'] - 303 / 543 * 100) < 1e-9,
  'mandateScores mismatch');

const atlasState = {
  country: 'INDIA', countryData, candidates, pollResults,
  initialPollResults: rawSave.initialPollResults, districtResults: fixture,
  incumbentGovernment: [], campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10,
};
const model = buildAtlasModel(atlasState);
assert(model, 'Atlas model should build for India FPTP results');
assert(model.isFptp && !model.isBlockVote && !model.isParallelMixed && !model.mixedMember && !model.nationalList,
  'Atlas should treat India as plain single-member FPTP');
assert(model.totalSeats === 543 && model.majoritySeats === 272, 'Atlas should expose 543 seats and a 272-seat majority');
assert(model.districts.length === 543 && model.regions.length === 36, 'Atlas should have 543 constituencies and 36 state/UT aggregates');
assert(model.nations.length === 0, 'India should not add a nation aggregate level for the single nation');
assert(JSON.stringify(model.levels) === JSON.stringify(['district', 'region']), 'unexpected India Atlas levels');
assert(model.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 543,
  'state/UT aggregate seats should sum to 543');
const regionSeats = new Map(model.regions.map(region => [region.name, region.totalSeats]));
for (const [region, expected] of Object.entries(EXPECTED_SEATS)) {
  assert(regionSeats.get(region) === expected, 'Atlas ' + region + ' aggregate seats mismatch');
}
assert(model.districtMap.get('uttar-pradesh-varanasi')?.winnerSeats === 1, 'Varanasi should be a single-seat FPTP unit');
assert(model.districtMap.get('uttar-pradesh-varanasi')?.nation === 'India'
  && model.districtMap.get('uttar-pradesh-varanasi')?.region === 'Uttar Pradesh',
  'Varanasi unit should carry nation/region metadata');
assert(model.unitWords.district.one === 'constituency' && model.unitWords.region.one === 'state/UT',
  'Atlas model unit words mismatch');
assert(winnerModeNoun(model) === 'MP', 'India FPTP winner-mode noun should be MP');
assert(model.seatParties.length === 2 && model.seatParties[0].seats === 303 && model.seatParties[1].seats === 240,
  'Atlas seat parties mismatch');
const plan = buildAtlasRevealPlan(model);
assert(plan, 'Declaration Night reveal plan should build for India');
assert(plan.steps.length === 543, 'reveal plan should declare 543 constituencies');
assert(plan.districtOrder.length === 543 && new Set(plan.districtOrder).size === 543,
  'reveal districtOrder should cover each constituency once');
assert(plan.totalSeats === 543, 'reveal totalSeats should be 543');
assert(plan.steps.every(step => step.seatsCount === 1 && Object.values(step.seats).reduce((a, b) => a + b, 0) === 1),
  'each FPTP reveal step should award exactly one seat');
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 543,
  'reveal steps should award all 543 seats');

console.log('India district verification');
console.log('  543 constituencies · 36 states/UTs (28 states 524 seats + 8 UTs 19 seats) · 272 majority');
console.log('  Categories: 412 GEN / 84 SC / 47 ST · 2024 ECI electors total 979,751,847');
console.log('  Map: official reference geometry upright, 1000x700 bounds, Lakshadweep bottom-left inset');
console.log('  Fixture: 303-240-0 seat totals from 543 FPTP districts; ties/zero votes/tactical squeeze guarded');
console.log('  Profiles: 543/543 distinct; ECI 2024 PC results + 2019 Surat fallback; IPF anchored to 0.38/0.22/0.20/0.12/0.08');
console.log('  AP projection: 25/25 distinct shares; Nellore/Bapatla/Ongole differ; seeded and competitive polls guarded');
console.log('  Atlas/reveal: 36 region aggregates sum 543; 543 single-seat reveal steps; saves round-trip');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'india-districts-'));
try {
  const entry = path.join(tempDir, 'verify-india-districts.ts');
  const bundle = path.join(tempDir, 'verify-india-districts.mjs');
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
