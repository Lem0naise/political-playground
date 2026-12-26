#!/usr/bin/env node
// Deterministic verification for SOUTH AFRICA's National Assembly map,
// 2024 regional seat determination, two-tier compensatory list PR allocation,
// official 2024 results fixture, save normalization and Atlas/reveal plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const fixtureFile = path.join(root, 'scripts/data/south-africa-2024.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`South Africa district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(fixtureFile)) fail('scripts/data/south-africa-2024.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  allocateDroopLargestRemainder,
  droopQuota,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isCompensatoryPrMode,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('SOUTH AFRICA');
assert(config, 'SOUTH AFRICA is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const country = countries['SOUTH AFRICA'];
const knownBlocs = new Set((country?.blocs ?? []).map(bloc => bloc.id));
assert(knownBlocs.size === 6, 'SOUTH AFRICA country model should define 6 voter blocs');

// --- Data shape: 9 real provinces, 200 regional seats, 200 national seats. ---
assert(config.mapKind === 'admin', 'mapKind should be admin, found ' + config.mapKind);
assert(config.districts.length === 9, 'expected 9 provinces, found ' + config.districts.length);
assert(config.groups.length === 9, 'expected 9 regional seat groups, found ' + config.groups.length);
const expectedProvinces = [
  'Eastern Cape', 'Free State', 'Gauteng', 'KwaZulu-Natal', 'Limpopo',
  'Mpumalanga', 'North West', 'Northern Cape', 'Western Cape',
];
assert(JSON.stringify(config.districts.map(d => d.name).sort()) === JSON.stringify([...expectedProvinces].sort()),
  'South Africa province names changed unexpectedly');
const expectedSeats = {
  'eastern-cape': 25, 'free-state': 10, gauteng: 47, 'kwazulu-natal': 41, limpopo: 20,
  mpumalanga: 15, 'north-west': 13, 'northern-cape': 5, 'western-cape': 24,
};
const expectedVoters = {
  'eastern-cape': 3430591, 'free-state': 1453120, gauteng: 6489177, 'kwazulu-natal': 5723821,
  limpopo: 2770581, mpumalanga: 2018043, 'north-west': 1761652, 'northern-cape': 653656,
  'western-cape': 3290440,
};
let weightTotal = 0;
const districtIds = new Set();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  assert(district.id in expectedSeats, 'unexpected district id ' + district.id);
  assert(expectedProvinces.includes(district.name), 'unexpected province name ' + district.name);
  assert(district.nation === 'South Africa', district.id + ' nation should be South Africa');
  assert(district.weight === expectedVoters[district.id],
    district.id + ': expected registered voters ' + expectedVoters[district.id] + ', found ' + district.weight);
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  weightTotal += district.weight;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 500, district.id + ' has no usable SVG path');
  const coords = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(coords.length >= 6 && coords.length % 2 === 0, district.id + ' has malformed path coordinates');
  for (let i = 0; i + 1 < coords.length; i += 2) {
    assert(coords[i] >= -1 && coords[i] <= 1001 && coords[i + 1] >= -1 && coords[i + 1] <= 701,
      district.id + ' path coordinate outside 1000x700 map');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === 6, district.id + ' should use all six country blocs');
  let blocTotal = 0;
  for (const blocId of blocKeys) {
    assert(knownBlocs.has(blocId), district.id + ' uses unknown bloc ' + blocId);
    assert(district.blocs[blocId] > 0, district.id + ' has non-positive bloc share for ' + blocId);
    blocTotal += district.blocs[blocId];
  }
  assert(Math.abs(blocTotal - 1) < 0.001, district.id + ' bloc shares sum to ' + blocTotal);
}
assert(weightTotal === 27591081, 'registered-voter weights should total 27,591,081, found ' + weightTotal);
assert(Object.values(expectedSeats).reduce((sum, n) => sum + n, 0) === 200, 'reference regional seats must total 200');

let groupSeats = 0;
const groupIds = new Set();
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.id in expectedSeats, 'unexpected group ' + group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    group.id + ' should map its single province');
  assert(group.name === config.districts.find(d => d.id === group.id)?.name,
    group.id + ' group name should match the province name');
  assert(group.seats === expectedSeats[group.id],
    group.id + ': expected ' + expectedSeats[group.id] + ' seats, found ' + group.seats);
  assert(group.allocation === 'droop-largest-remainder', group.id + ' should use Droop/largest remainder');
  groupSeats += group.seats;
}
assert(groupSeats === 200, 'regional group seats should total 200, found ' + groupSeats);
assert(config.compensatoryPr, 'SOUTH AFRICA must configure compensatoryPr');
assert(config.compensatoryPr.totalSeats === 400, 'National Assembly should have 400 seats');
assert(config.compensatoryPr.nationalListSeats === 200, 'national list should have 200 seats');
assert(config.compensatoryPr.maxRemainderSeats === 5, 'max remainder seats should be 5');
assert(groupSeats + config.compensatoryPr.nationalListSeats === 400, 'tier seats must total 400');

// Map orientation: north is up (smaller SVG y) and west is left (smaller x).
const labelOf = id => config.districts.find(d => d.id === id).label;
for (const [north, south] of [
  ['limpopo', 'western-cape'], ['gauteng', 'free-state'], ['free-state', 'western-cape'],
  ['limpopo', 'eastern-cape'], ['northern-cape', 'western-cape'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['northern-cape', 'kwazulu-natal'], ['western-cape', 'eastern-cape'], ['northern-cape', 'limpopo'],
  ['north-west', 'mpumalanga'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map mirrored: ' + west + ' should be left of ' + east);
}
assert(config.source?.source?.includes('geoBoundaries') && /IEC/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and the IEC');
assert(/Electoral Act 73 of 1998/.test(config.source?.source ?? '') && /50179/.test(config.source?.source ?? ''),
  'source attribution should cite the Electoral Act and 2024 seat determination');
assert(/six roster parties/.test(config.source?.note ?? '') && /independent/i.test(config.source?.note ?? ''),
  'source note should document bloc derivation and excluded independents');

// --- Declared modes, copy and unit words. ---
const modes = availableElectionModes('SOUTH AFRICA');
assert(JSON.stringify(modes) === JSON.stringify(['compensatory-pr', 'national-pr']),
  'unexpected South Africa modes ' + JSON.stringify(modes));
assert(!modes.includes('district-pr') && !modes.includes('district-fptp'), 'South Africa must not offer fake Pr/FPTP modes');
assert(isDistrictMode('compensatory-pr') && isCompensatoryPrMode('compensatory-pr'), 'compensatory-pr should be a district mode');
assert(!isNationalListMode('SOUTH AFRICA', 'compensatory-pr'), 'South Africa is a two-tier system, not a single national list');
assert(districtSeatCount('SOUTH AFRICA', 'compensatory-pr') === 400, 'districtSeatCount should be 400');
assert(electionModeLabel('SOUTH AFRICA', 'compensatory-pr') === 'National Assembly',
  'mode label should be National Assembly');
const description = electionModeDescription('SOUTH AFRICA', 'compensatory-pr');
assert(/400 seats/.test(description) && /200 regional list seats/.test(description) && /200 compensatory national list seats/.test(description),
  'mode description should explain the 400 = 200 regional + 200 national structure');
assert(/Droop quota/.test(description) && /largest remainder/.test(description), 'description should name Droop quota/largest remainder');
assert(/201 seats/.test(description), 'description should state the 201-seat majority');
const summary = modeSummary('SOUTH AFRICA', 'compensatory-pr');
assert(summary === '400 seats · 200 regional list + 200 national list · 9 provinces',
  'unexpected mode summary ' + JSON.stringify(summary));
assert(unitWordsForCountry('SOUTH AFRICA').district.one === 'province'
  && unitWordsForCountry('SOUTH AFRICA').district.many === 'provinces', 'unit words should be province/provinces');

// --- Pure Droop/largest-remainder unit fixtures. ---
assert(droopQuota(1000, 5) === 167, 'Droop quota for 1000 votes / 5 seats should be 167');
assert(droopQuota(0, 5) === 0, 'zero-vote quota should be 0');
assert(JSON.stringify(allocateDroopLargestRemainder({ '1': 400, '2': 300, '3': 300 }, [1, 2, 3], 2)) === JSON.stringify({ '1': 1, '2': 1 }),
  'remainder tie should break by votes then lower id');
assert(JSON.stringify(allocateDroopLargestRemainder({ '1': 1 }, [1], 5)) === JSON.stringify({ '1': 5 }),
  'tiny single-list electorate should still fill all seats');
assert(JSON.stringify(allocateDroopLargestRemainder({}, [1, 2, 3], 5)) === JSON.stringify({}), 'zero-vote district must allocate no seats');
assert(JSON.stringify(allocateDroopLargestRemainder({ '1': 100, '2': 0 }, [1, 2], 0)) === JSON.stringify({}), 'zero-seat allocation must return empty');
const droopBoundary = allocateDroopLargestRemainder({ '1': 100, '2': 50, '3': 50, '4': 50 }, [1, 2, 3, 4], 2);
assert(JSON.stringify(droopBoundary) === JSON.stringify({ '1': 1, '2': 1 }),
  'Droop fixture should give 1-1 with remainder tie to lower id, got ' + JSON.stringify(droopBoundary));

// --- Official 2024 election fixture: reproduce all 400 seats from IEC votes. ---
const fixture = JSON.parse(fs.readFileSync(${JSON.stringify(fixtureFile)}, 'utf8'));
assert(fixture.provinces.length === 9, '2024 fixture should have 9 provinces');
const fixtureParties = [...new Set([
  ...Object.keys(fixture.nationalVotes),
  ...fixture.provinces.flatMap(province => Object.keys(province.votes)),
])].sort();
const partyId = new Map(fixtureParties.map((name, index) => [name, index + 1]));
const partyIds = fixtureParties.map((_, index) => index + 1);
const toIds = nameMap => Object.fromEntries(Object.entries(nameMap)
  .filter(([, value]) => value > 0)
  .map(([name, value]) => [String(partyId.get(name)), value]));
const regionalTallies2024 = fixture.provinces.map(province => ({
  districtId: province.id,
  votes: toIds(province.votes),
}));
const nationalTallies2024 = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? toIds(fixture.nationalVotes) : {},
}));
const official2024 = allocateDistrictSeats('compensatory-pr', config, regionalTallies2024, partyIds, nationalTallies2024);
assert(official2024.totalSeats === 400, 'official fixture allocation should report 400 seats');
let expectedRegionalSum = 0;
for (const province of fixture.provinces) {
  const groupResult = official2024.groups.find(group => group.groupId === province.id);
  assert(groupResult, 'missing group result for ' + province.id);
  assert(Object.values(groupResult.seats).reduce((sum, n) => sum + n, 0) === province.seats,
    province.name + ' regional seats should total ' + province.seats);
  for (const [name, id] of partyId) {
    const expected = province.officialSeats[name] ?? 0;
    const actual = groupResult.seats[String(id)] ?? 0;
    assert(actual === expected,
      '2024 ' + province.name + ' ' + name + ': expected ' + expected + ' regional seats, found ' + actual);
    expectedRegionalSum += expected;
  }
}
assert(expectedRegionalSum === 200, 'expected 2024 regional seats should total 200');
let expectedNationalSum = 0;
for (const [name, id] of partyId) {
  const expectedNat = fixture.officialNationalSeats[name] ?? 0;
  const actualNat = official2024.nationalListSeatsByParty[String(id)] ?? 0;
  assert(actualNat === expectedNat,
    '2024 ' + name + ': expected ' + expectedNat + ' national list seats, found ' + actualNat);
  const expectedTotal = fixture.officialTotalSeats[name] ?? 0;
  const actualTotal = official2024.seatsByParty[String(id)] ?? 0;
  assert(actualTotal === expectedTotal,
    '2024 ' + name + ': expected ' + expectedTotal + ' total seats, found ' + actualTotal);
  expectedNationalSum += expectedNat;
}
assert(expectedNationalSum === 200, 'expected 2024 national seats should total 200');
assert(Object.values(official2024.seatsByParty).reduce((sum, n) => sum + n, 0) === 400,
  'official 2024 fixture seat totals must sum to 400');
assert(Object.values(official2024.nationalListSeatsByParty).reduce((sum, n) => sum + n, 0) === 200,
  'official 2024 national list seats must sum to 200');
// Confirm the official fixture really exercises the >5 remainder cap and 3rd allocation.
const both2024 = {};
for (const name of fixtureParties) {
  both2024[name] = (fixture.nationalVotes[name] ?? 0)
    + fixture.provinces.reduce((sum, province) => sum + (province.votes[name] ?? 0), 0);
}
const totalBoth2024 = Object.values(both2024).reduce((sum, votes) => sum + votes, 0);
const quota2024 = Math.floor(totalBoth2024 / 401) + 1;
const first2024 = Object.values(both2024).reduce((sum, votes) => sum + Math.floor(votes / quota2024), 0);
assert(400 - first2024 > 5, '2024 fixture should leave more than five seats after first allocation, left ' + (400 - first2024));
assert(quota2024 === 79644, '2024 national quota should be 79,644, found ' + quota2024);

// --- Small fixture: >cap remainders and the highest-average 3rd stage. ---
const smallConfig = {
  mapKind: 'synthetic',
  modes: ['compensatory-pr', 'national-pr'],
  compensatoryPr: { totalSeats: 10, nationalListSeats: 5, maxRemainderSeats: 1 },
  districts: [
    { id: 'd1', name: 'D1', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'd2', name: 'D2', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
  ],
  groups: [{ id: 'g', name: 'G', districtIds: ['d1', 'd2'], seats: 5, allocation: 'droop-largest-remainder' }],
};
const smallResult = allocateDistrictSeats('compensatory-pr', smallConfig, [
  { districtId: 'd1', votes: { '1': 2, '2': 1, '3': 1, '4': 1 } },
  { districtId: 'd2', votes: { '1': 2, '2': 1, '3': 1, '4': 1 } },
], [1, 2, 3, 4], [
  { districtId: 'd1', votes: { '1': 1, '2': 1, '3': 1, '4': 1 } },
  { districtId: 'd2', votes: {} },
]);
assert(JSON.stringify(smallResult.seatsByParty) === JSON.stringify({ '1': 4, '2': 2, '3': 2, '4': 2 }),
  'small 10-seat fixture expected 4-2-2-2, got ' + JSON.stringify(smallResult.seatsByParty));
assert(JSON.stringify(smallResult.nationalListSeatsByParty) === JSON.stringify({ '1': 2, '2': 1, '3': 1, '4': 1 }),
  'small fixture national list expected 2-1-1-1, got ' + JSON.stringify(smallResult.nationalListSeatsByParty));
assert(JSON.stringify(smallResult.groups[0].seats) === JSON.stringify({ '1': 2, '2': 1, '3': 1, '4': 1 }),
  'small fixture regional seats expected 2-1-1-1, got ' + JSON.stringify(smallResult.groups[0].seats));

// --- Overhang guard: regional seats above overall entitlement keep regional seats. ---
const overhangConfig = {
  mapKind: 'synthetic',
  modes: ['compensatory-pr', 'national-pr'],
  compensatoryPr: { totalSeats: 10, nationalListSeats: 5, maxRemainderSeats: 5 },
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
  ],
  groups: [
    { id: 'ga', name: 'A', districtIds: ['a'], seats: 4, allocation: 'droop-largest-remainder' },
    { id: 'gb', name: 'B', districtIds: ['b'], seats: 1, allocation: 'droop-largest-remainder' },
  ],
};
const overhang = allocateDistrictSeats('compensatory-pr', overhangConfig, [
  { districtId: 'a', votes: { '1': 1000 } },
  { districtId: 'b', votes: { '2': 50000 } },
], [1, 2]);
assert(overhang.seatsByParty['1'] === 4 && overhang.seatsByParty['2'] === 6,
  'overhang fixture expected 4-6 final seats, got ' + JSON.stringify(overhang.seatsByParty));
assert((overhang.nationalListSeatsByParty['1'] ?? 0) === 0 && overhang.nationalListSeatsByParty['2'] === 5,
  'overhang party must keep regional seats and take no national list seats');
assert(Object.values(overhang.seatsByParty).reduce((sum, n) => sum + n, 0) === 10,
  'overhang fixture must still fill the fixed 10-seat chamber');

// --- Gameplay projection (one preference used for both ballots) and zero guards. ---
const uniformTallies = config.districts.map(district => ({
  districtId: district.id,
  votes: { '1': 40, '2': 30, '3': 15, '4': 10, '5': 3, '6': 2 },
}));
const uniform = allocateDistrictSeats('compensatory-pr', config, uniformTallies, [1, 2, 3, 4, 5, 6]);
assert(uniform.totalSeats === 400, 'uniform fixture should report 400 seats');
assert(Object.values(uniform.seatsByParty).reduce((sum, n) => sum + n, 0) === 400,
  'uniform fixture must allocate exactly 400 seats, found ' + Object.values(uniform.seatsByParty).reduce((sum, n) => sum + n, 0));
assert(Object.values(uniform.nationalListSeatsByParty).reduce((sum, n) => sum + n, 0) === 200,
  'uniform fixture must allocate 200 national list seats');
const uniformRegional = uniform.groups.reduce((sum, group) => sum + Object.values(group.seats).reduce((s, n) => s + n, 0), 0);
assert(uniformRegional === 200, 'uniform fixture must allocate 200 regional list seats');
for (const group of uniform.groups) {
  const definition = config.groups.find(entry => entry.id === group.groupId);
  assert(Object.values(group.seats).reduce((sum, n) => sum + n, 0) === definition.seats,
    group.groupId + ' regional seats should sum to ' + definition.seats);
}
const withExplicitSecond = allocateDistrictSeats('compensatory-pr', config, uniformTallies, [1, 2, 3, 4, 5, 6], uniformTallies);
assert(JSON.stringify(withExplicitSecond.seatsByParty) === JSON.stringify(uniform.seatsByParty),
  'omitting secondTallies should use the same projection for both ballots');

const zero = allocateDistrictSeats('compensatory-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), [1, 2]);
assert(Object.values(zero.seatsByParty).reduce((sum, n) => sum + n, 0) === 0, 'zero-vote election must award no seats');
assert(Object.keys(zero.nationalListSeatsByParty).length === 0, 'zero-vote election must award no national seats');
assert(zero.groups.every(group => Object.values(group.seats).every(count => count === 0)), 'zero-vote groups must be empty');
assert(zero.totalSeats === 400, 'zero-vote result still reports the configured 400-seat chamber');
assert(JSON.stringify(zero).indexOf('NaN') === -1, 'zero-vote result must not contain NaN');
const missingConfig = allocateDistrictSeats('compensatory-pr', { ...config, compensatoryPr: undefined }, uniformTallies, [1, 2]);
assert(missingConfig.totalSeats === 0 && Object.keys(missingConfig.seatsByParty).length === 0,
  'missing compensatoryPr config must fail closed with no seats');

// --- Save round-trip, rejection and legacy fallback. ---
const candidateNames = ['ANC', 'DA', 'MK', 'EFF', 'IFP', 'PA'];
const cols = ['#16a34a', '#2563eb', '#32774c', '#dc2626', '#5469a6', '#9e5353'];
const candidates = candidateNames.map((party, index) => ({
  id: index + 1, party, name: party + ' leader', colour: cols[index],
  vals: [0, 0, 0, 0, 0, 0, 0],
}));
const pollResults = candidates.map((candidate, index) => ({
  candidate, votes: Math.round((400 - index * 60) * 1000),
  percentage: (40 - index * 6),
  seats: uniform.seatsByParty[String(candidate.id)] ?? 0,
}));
const rawSave = {
  country: 'SOUTH AFRICA', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData: { vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 }, pop: 1000, scale: 1, headOfGovernmentTitle: 'President' },
  candidates, playerCandidate: candidates[0], pollResults,
  electoralSystem: { mode: 'compensatory-pr' },
  districtResults: uniform,
  previousElection: {
    mode: 'compensatory-pr', seatsByParty: uniform.seatsByParty,
    parties: candidateNames, term: 1,
  },
  sittingParliament: {
    mode: 'compensatory-pr', seatsByParty: uniform.seatsByParty,
    parties: candidateNames, term: 1,
  },
  campaignType: 'parliamentary',
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid South Africa compensatory-pr save should normalize');
assert(normalized.electoralSystem?.mode === 'compensatory-pr', 'compensatory-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'compensatory-pr', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 400, 'saved totalSeats should be 400');
assert(normalized.districtResults?.groups.length === 9, 'saved result should keep 9 regional groups');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(uniform.seatsByParty),
  'save should preserve seatsByParty');
assert(JSON.stringify(normalized.districtResults?.nationalListSeatsByParty) === JSON.stringify(uniform.nationalListSeatsByParty),
  'save should preserve nationalListSeatsByParty');
assert(normalized.previousElection?.mode === 'compensatory-pr', 'previous election should keep compensatory-pr mode');
assert(normalized.sittingParliament?.mode === 'compensatory-pr', 'sitting parliament should keep compensatory-pr mode');

const reject = (mutate, label) => {
  const clone = structuredClone(rawSave);
  mutate(clone);
  const result = normalizeGameState(clone);
  assert(result?.districtResults === undefined, label);
};
reject(save => { save.districtResults = { ...save.districtResults, totalSeats: 399 }; }, 'totalSeats 399 must be rejected');
reject(save => { delete save.districtResults.nationalListSeatsByParty; }, 'missing nationalListSeatsByParty must be rejected');
reject(save => { save.districtResults.nationalListSeatsByParty = { '1': 100 }; }, 'wrong national list seat total must be rejected');
reject(save => { save.districtResults.groups = save.districtResults.groups.slice(0, 8); }, 'missing regional group must be rejected');
reject(save => {
  const group = save.districtResults.groups.find(entry => entry.groupId === 'gauteng');
  group.seats = { ...group.seats, '1': (group.seats['1'] ?? 0) + 1 };
}, 'wrong regional group seat total must be rejected');
reject(save => { save.districtResults.seatsByParty = { ...save.districtResults.seatsByParty, '1': (save.districtResults.seatsByParty['1'] ?? 0) + 1 }; }, 'inconsistent seatsByParty total must be rejected');
reject(save => {
  save.electoralSystem = { mode: 'district-pr' };
  save.districtResults = { ...save.districtResults, mode: 'district-pr' };
}, 'unoffered district-pr mode must be dropped for South Africa');

const legacy = structuredClone(rawSave);
legacy.electoralSystem = { mode: 'national-pr' };
delete legacy.districtResults;
const normalizedLegacy = normalizeGameState(legacy);
assert(normalizedLegacy?.electoralSystem?.mode === 'national-pr', 'national-pr South Africa save should keep working');

// --- Atlas model and Declaration Night reveal. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for South Africa');
assert(atlas.isCompensatoryPr && !atlas.isFptp && !atlas.mixedMember && !atlas.nationalList,
  'Atlas flags should identify compensatory PR');
assert(atlas.totalSeats === 400 && atlas.majoritySeats === 201,
  'Atlas should show 400 seats and a 201-seat majority');
assert(atlas.levels.join(',') === 'district', 'South Africa Atlas should use provinces as its only detail level');
assert(atlas.regions.length === 0 && atlas.nations.length === 0, 'South Africa should not add duplicate region/nation levels');
assert(atlas.unitWords.district.one === 'province' && atlas.unitWords.district.many === 'provinces',
  'Atlas unit words should be province/provinces');
assert(winnerModeNoun(atlas) === 'regional list leader', 'Atlas winner noun should be regional list leader');
assert(/400/.test(atlas.compensatorySummary ?? '') && /200 regional/.test(atlas.compensatorySummary ?? '')
  && /200 compensatory/.test(atlas.compensatorySummary ?? ''), 'Atlas should expose the compensatory summary');
for (const district of atlas.districts) {
  const groupSeats = Object.values(district.groupSeats ?? {}).reduce((sum, n) => sum + n, 0);
  assert(groupSeats === expectedSeats[district.id],
    'Atlas province ' + district.id + ' should show ' + expectedSeats[district.id] + ' regional seats, found ' + groupSeats);
  assert(district.groupName === district.name, 'Atlas province group name should match province name');
  assert(district.winnerId === district.leaderId || district.winnerId !== null, 'Atlas province should have a regional seat leader');
}
const atlasRegional = atlas.districts.reduce((sum, district) =>
  sum + Object.values(district.groupSeats ?? {}).reduce((s, n) => s + n, 0), 0);
assert(atlasRegional === 200, 'Atlas provinces should total 200 regional seats');
assert(Object.values(atlas.result.nationalListSeatsByParty ?? {}).reduce((sum, n) => sum + n, 0) === 200,
  'Atlas result should expose 200 national list seats');
assert(atlas.seatAllocationLevel === 'district', 'South Africa allocation table should be province-level');
assert(atlas.seatParties.reduce((sum, party) => sum + party.seats, 0) === 400,
  'Atlas party seat totals should sum to 400');

const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'reveal plan should build for South Africa');
assert(reveal.steps.length === 10, 'reveal plan should have 9 province waves plus one national list wave, found ' + reveal.steps.length);
assert(reveal.totalSeats === 400, 'reveal plan totalSeats should be 400');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 400,
  'reveal steps seatsCount should sum to 400');
const nationalStep = reveal.steps[reveal.steps.length - 1];
assert(nationalStep.id === 'national-list' && nationalStep.seatsCount === 200 && nationalStep.districtIds.length === 0,
  'final reveal wave should award 200 national list seats without re-declaring provinces');
assert(reveal.steps.slice(0, 9).reduce((sum, step) => sum + step.seatsCount, 0) === 200,
  'province reveal waves should total 200 regional seats');
assert(reveal.districtOrder.length === 9 && new Set(reveal.districtOrder).size === 9,
  'reveal plan should declare each of the 9 provinces exactly once');

console.log('South Africa district verification');
console.log('  9 provinces · 200 regional list + 200 national list = 400 seats · majority 201');
console.log('  2024 IEC fixture: all 200 regional seats and all 200 national list seats match official results');
console.log('  Small fixture: remainder cap 1, highest-average third stage, overhang guard, zero-vote guards passed');
console.log('  Atlas: 9 provinces, 200 regional + 200 national, 10-wave reveal, save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'south-africa-districts-'));
try {
  const entry = path.join(tempDir, 'verify-south-africa-districts.ts');
  const bundle = path.join(tempDir, 'verify-south-africa-districts.mjs');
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
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
