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
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`India district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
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
assert(/Delimitation Order 2008/.test(config.source?.note ?? ''),
  'source note should cite the Delimitation Order 2008');
assert(/Delimitation Act 2026/.test(config.source?.note ?? '') && /850/.test(config.source?.note ?? ''),
  'source note should explain the 2026 850-seat expansion and when it takes effect');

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
