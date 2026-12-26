#!/usr/bin/env node
// Deterministic verification for the SWEDEN Riksdag map and the
// Vallagen 14:3-14:5 fixed-seat + adjustment-seat allocation rules.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/sweden-constituencies-2026.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Sweden district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/sweden-constituencies-2026.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  allocationMethodLabel,
  mandateScores,
  mandateShareForParties,
  mandateShareForCandidate,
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
import { buildSittingParliament } from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('SWEDEN');
assert(config, 'SWEDEN is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const knownBlocs = new Set((countries.SWEDEN?.blocs ?? []).map(bloc => bloc.id));
const EXPECTED_BLOCS = [
  'social_democrats', 'liberal_conservatives', 'nationalist_populists',
  'green_left_progressives', 'rural_centrists',
];
assert(knownBlocs.size === 5 && EXPECTED_BLOCS.every(id => knownBlocs.has(id)),
  'SWEDEN country model should define the five expected blocs');

const reference = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));

// --- Data shape: 29 valkretsar, 310 fixed + 39 adjustment = 349 seats. ---
assert(config.mapKind === 'admin', 'Swedish map should be admin (dissolved municipalities, not official electoral boundaries)');
assert(config.districts.length === 29, 'expected 29 Swedish valkretsar, found ' + config.districts.length);
assert(config.groups.length === 29, 'expected one fixed-seat group per valkrets, found ' + config.groups.length);
const leveling = config.leveling;
assert(leveling && typeof leveling === 'object', 'SWEDEN must configure leveling rules');
assert(leveling.totalSeats === 349, 'totalSeats should be 349, found ' + leveling.totalSeats);
assert(leveling.levelingSeats === 39, 'levelingSeats should be 39, found ' + leveling.levelingSeats);
assert(leveling.thresholdPercent === 4, 'national threshold should be 4%, found ' + leveling.thresholdPercent);
assert(leveling.districtThresholdPercent === 12, 'constituency threshold should be 12%, found ' + leveling.districtThresholdPercent);
assert(leveling.firstDivisor === 1.2, 'modified Sainte-Laguë first divisor should be 1.2, found ' + leveling.firstDivisor);
assert(leveling.overhang === 'return-surplus', 'Sweden overhang should be return-surplus');
assert(leveling.placement === 'comparison-number', 'Sweden placement should be comparison-number');
assert(leveling.onePerDistrict === undefined, 'Sweden does not pre-assign one adjustment seat per valkrets');
assert(leveling.tierLabels?.first === 'Constituency' && leveling.tierLabels?.second === 'Adjustment',
  'Sweden tier labels should be Constituency / Adjustment');
assert(config.modes.length === 2 && config.modes.includes('district-pr') && config.modes.includes('national-pr'),
  'Sweden should offer only district-pr and national-pr');
assert(!config.modes.includes('district-fptp'), 'Sweden must not offer First Past the Post');
assert(config.nationalList === undefined, 'Sweden is not a nationwide single-list allocation');
assert(config.source?.source?.includes('geoBoundaries'), 'source attribution should credit geoBoundaries');
assert(/Valmyndigheten/.test(config.source?.source ?? ''), 'source should credit Valmyndigheten');
assert(/CC0/.test(config.source?.license ?? ''), 'source licence should record CC0 for geoBoundaries SWE ADM2');
assert(/349/.test(config.source?.note ?? '') && /310/.test(config.source?.note ?? '')
  && /39/.test(config.source?.note ?? '') && /1\\.2/.test(config.source?.note ?? '')
  && /4%/.test(config.source?.note ?? '') && /12%/.test(config.source?.note ?? ''),
  'source note should explain 349 = 310 + 39, 4%, 12% and first divisor 1.2');
assert(/2026/.test(config.source?.note ?? ''), 'source note should record the 2026 election/apportionment');
assert(/admin/.test(config.source?.mapNote ?? ''), 'mapNote should explain the administrative geometry approximation');

const EXPECTED_FIXED_SEATS = {
  'stockholms-kommun': 29, 'stockholms-lan': 41, 'uppsala-lan': 12, 'sodermanlands-lan': 9,
  'ostergotlands-lan': 14, 'jonkopings-lan': 11, 'kronobergs-lan': 6, 'kalmar-lan': 7,
  'gotlands-lan': 2, 'blekinge-lan': 5, 'malmo-kommun': 10, 'skane-lans-vastra': 9,
  'skane-lans-sodra': 12, 'skane-lans-norra-och-ostra': 10, 'hallands-lan': 10,
  'goteborgs-kommun': 18, 'vastra-gotalands-lans-vastra': 11, 'vastra-gotalands-lans-norra': 8,
  'vastra-gotalands-lans-sodra': 7, 'vastra-gotalands-lans-ostra': 8, 'varmlands-lan': 9,
  'orebro-lan': 9, 'vastmanlands-lan': 8, 'dalarnas-lan': 9, 'gavleborgs-lan': 9,
  'vasternorrlands-lan': 7, 'jamtlands-lan': 4, 'vasterbottens-lan': 8, 'norrbottens-lan': 8,
};
assert(Object.keys(EXPECTED_FIXED_SEATS).length === 29, 'expected fixed-seat table should have 29 entries');
assert(Object.values(EXPECTED_FIXED_SEATS).reduce((sum, seats) => sum + seats, 0) === 310,
  'fixed-seat table should sum to 310');

const districtById = new Map(config.districts.map(d => [d.id, d]));
const groupById = new Map(config.groups.map(g => [g.id, g]));
assert(districtById.size === 29 && groupById.size === 29, 'duplicate district or group ids');
let fixedTotal = 0;
let weightTotal = 0;
for (const [id, expected] of Object.entries(EXPECTED_FIXED_SEATS)) {
  const district = districtById.get(id);
  const group = groupById.get(id);
  assert(district && group, 'missing district/group ' + id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === id, id + ' group should contain only its own valkrets');
  assert(group.seats === expected, id + ' fixed seats expected ' + expected + ', found ' + group.seats);
  assert(group.allocation === 'sainte-lague' && group.firstDivisor === 1.2,
    id + ' group should use modified Sainte-Laguë first divisor 1.2');
  assert(district.name && typeof district.name === 'string', id + ' has no name');
  assert(district.nation === 'Sweden', id + ' should have nation Sweden');
  assert(Number.isFinite(district.weight) && district.weight > 0, id + ' has invalid weight');
  weightTotal += district.weight;
  fixedTotal += group.seats;
  const ref = reference.valkrets.find(entry => entry.id === id);
  assert(ref, 'reference JSON missing ' + id);
  assert(ref.name === district.name, id + ' display name should match the official valkrets name');
  assert(ref.eligibleVoters === district.weight, id + ' weight should equal the official 2 March 2026 electorate');
  assert(ref.fixedSeats === group.seats, id + ' fixed seats should match Valmyndigheten 2026 decision');
}
assert(fixedTotal === 310, 'fixed seats should sum to 310, found ' + fixedTotal);
assert(weightTotal === 7996396, 'eligible-voter weights should sum to 7,996,396, found ' + weightTotal);
assert(reference.rules.fixedSeats === 310 && reference.rules.adjustmentSeats === 39
  && reference.rules.totalSeats === 349 && reference.rules.firstDivisor === 1.2
  && reference.rules.nationalThresholdPercent === 4 && reference.rules.constituencyThresholdPercent === 12,
  'reference rules should match current Swedish law');

// Verify the statutory fixed-seat apportionment against eligible voters:
// floor(eligible / (total / 310)) plus largest remainders reproduces the 2026 table.
const quota = weightTotal / 310;
const apportioned = Object.fromEntries(config.districts.map(d => [d.id, Math.floor(d.weight / quota + 1e-9)]));
const remainders = Object.fromEntries(config.districts.map(d => [d.id, d.weight - apportioned[d.id] * quota]));
let leftover = 310 - Object.values(apportioned).reduce((sum, seats) => sum + seats, 0);
assert(leftover === 15, 'expected 295 floor seats and 15 remainder seats, found leftover ' + leftover);
for (const id of Object.keys(remainders).sort((a, b) => remainders[b] - remainders[a])) {
  if (leftover <= 0) break;
  apportioned[id] += 1;
  leftover -= 1;
}
for (const district of config.districts) {
  assert(apportioned[district.id] === EXPECTED_FIXED_SEATS[district.id],
    district.id + ' apportionment formula gave ' + apportioned[district.id] + ', expected ' + EXPECTED_FIXED_SEATS[district.id]);
}

// Municipality reference: 290 unique municipalities across 29 valkretsar.
const municipalityNames = new Set();
const municipalityCodes = new Set();
let municipalityTotal = 0;
const municipalityDistrict = new Map();
for (const entry of reference.valkrets) {
  for (const municipality of entry.municipalities) {
    assert(!municipalityNames.has(municipality.name), 'duplicate reference municipality ' + municipality.name);
    assert(!municipalityCodes.has(municipality.code), 'duplicate reference municipality code ' + municipality.code);
    assert(/^[0-9]{4}$/.test(municipality.code), 'invalid municipality code ' + municipality.code);
    municipalityNames.add(municipality.name);
    municipalityCodes.add(municipality.code);
    municipalityDistrict.set(municipality.name, entry.id);
    municipalityTotal += 1;
  }
}
assert(municipalityTotal === 290, 'reference should list 290 municipalities, found ' + municipalityTotal);
assert(municipalityDistrict.get('Stockholm') === 'stockholms-kommun', 'Stockholm municipality should map to Stockholms kommun');
assert(municipalityDistrict.get('Göteborg') === 'goteborgs-kommun', 'Göteborg municipality should map to Göteborgs kommun');
assert(municipalityDistrict.get('Gotland') === 'gotlands-lan', 'Gotland municipality should map to Gotlands län');
assert(reference.valkrets.reduce((sum, entry) => sum + entry.municipalities.length, 0) === 290,
  'municipality counts should sum to 290');

// --- Local bloc heuristic from official 2026 valkrets party votes. ---
const BLOC_IDS = EXPECTED_BLOCS;
const MATRIX = {
  'Arbetarepartiet-Socialdemokraterna': { social_democrats: 1 },
  'Moderaterna': { liberal_conservatives: 1 },
  'Liberalerna (tidigare Folkpartiet)': { liberal_conservatives: 1 },
  'Kristdemokraterna': { liberal_conservatives: 0.6, rural_centrists: 0.4 },
  'Sverigedemokraterna': { nationalist_populists: 1 },
  'Vänsterpartiet': { green_left_progressives: 1 },
  'Miljöpartiet de gröna': { green_left_progressives: 1 },
  'Centerpartiet': { rural_centrists: 1 },
};
function expectedBlocs(partyVotes) {
  const mapped = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const [party, votes] of Object.entries(partyVotes)) {
    const weights = MATRIX[party];
    if (!weights) continue;
    for (const [bloc, weight] of Object.entries(weights)) mapped[bloc] += votes * weight;
  }
  const total = BLOC_IDS.reduce((sum, id) => sum + mapped[id], 0);
  const out = {};
  for (const id of BLOC_IDS.slice(0, -1)) out[id] = Math.round(mapped[id] / total * 10000) / 10000;
  out[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1).reduce((sum, id) => sum + out[id], 0)) * 10000) / 10000;
  return out;
}
const weightedBlocAverage = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  const ref = reference.valkrets.find(entry => entry.id === district.id);
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5, district.id + ' should carry all five blocs');
  for (const [bloc, share] of Object.entries(blocs)) {
    assert(knownBlocs.has(bloc), district.id + ' uses unknown bloc ' + bloc);
    assert(share > 0 && share < 1, district.id + ' has non-positive/out-of-range share for ' + bloc);
    weightedBlocAverage[bloc] += share * district.weight;
  }
  const total = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 1e-9, district.id + ' bloc shares sum to ' + total);
  const expected = expectedBlocs(ref.partyVotes);
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(blocs[bloc] - expected[bloc]) < 0.0002,
      district.id + ' bloc ' + bloc + ' expected ' + expected[bloc] + ', found ' + blocs[bloc]);
  }
}
assert(weightedBlocAverage.social_democrats / weightTotal > 0.23
  && weightedBlocAverage.social_democrats / weightTotal < 0.32,
  'mapped social-democratic weighted average out of expected range');
assert(weightedBlocAverage.nationalist_populists / weightTotal > 0.14
  && weightedBlocAverage.nationalist_populists / weightTotal < 0.21,
  'mapped nationalist-populist weighted average out of expected range');

// --- Map paths, labels, north-up and west-left orientation. ---
for (const district of config.districts) {
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must be closed M...Z');
  const numbers = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(numbers.length >= 8 && numbers.length % 2 === 0 && numbers.every(Number.isFinite),
    district.id + ' path has malformed coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path coordinate outside the 1000x700 map box');
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1]),
    district.id + ' has invalid label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 map box');
}
const labelX = id => districtById.get(id).label[0];
const labelY = id => districtById.get(id).label[1];
assert(labelY('norrbottens-lan') < labelY('stockholms-kommun'), 'north-up: Norrbotten should be above Stockholm');
assert(labelY('stockholms-kommun') < labelY('skane-lans-sodra'), 'north-up: Stockholm should be above Skåne');
assert(labelY('jamtlands-lan') < labelY('gotlands-lan'), 'north-up: Jämtland should be above Gotland');
assert(labelX('goteborgs-kommun') < labelX('stockholms-kommun'), 'west-left: Göteborg should be west of Stockholm');
assert(labelX('stockholms-kommun') < labelX('gotlands-lan'), 'west-left: Gotland should be east of Stockholm');
assert(labelX('skane-lans-vastra') < labelX('skane-lans-norra-och-ostra'), 'west-left: Skåne västra should be west of Skåne norra och östra');

// --- Modes, labels and Atlas words. ---
const modes = availableElectionModes('SWEDEN');
assert(modes.length === 2 && modes.includes('district-pr') && modes.includes('national-pr'),
  'Sweden should offer district-pr and national-pr');
assert(!modes.includes('district-fptp'), 'Sweden must not offer First Past the Post');
assert(!isNationalListMode('SWEDEN', 'district-pr'), 'Sweden has 29 separate valkrets groups, not one national list');
assert(districtSeatCount('SWEDEN', 'district-pr') === 349, 'districtSeatCount should be 349');
assert(/Riksdag/.test(electionModeLabel('SWEDEN', 'district-pr')), 'mode label should name the Riksdag');
assert(/349/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /310/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /39/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /29/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /4%/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /12%/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /1\\.2/.test(electionModeDescription('SWEDEN', 'district-pr'))
  && /175/.test(electionModeDescription('SWEDEN', 'district-pr')),
  'mode description should explain 349 = 310 + 39 across 29 valkretsar, 4%/12%, 1.2 and majority 175');
assert(/349 seats/.test(modeSummary('SWEDEN', 'district-pr'))
  && /29 valkretsar/.test(modeSummary('SWEDEN', 'district-pr'))
  && /310 fixed/.test(modeSummary('SWEDEN', 'district-pr'))
  && /39 adjustment/.test(modeSummary('SWEDEN', 'district-pr')),
  'mode summary should mention 349 seats, 29 valkretsar, 310 fixed and 39 adjustment seats');
const swedishWords = unitWordsForCountry('SWEDEN');
assert(swedishWords.district.one === 'valkrets' && swedishWords.district.many === 'valkretsar',
  'Swedish map unit words should be valkrets/valkretsar');
assert(allocationMethodLabel('sainte-lague', 1.2).includes('Modified Sainte-Laguë')
  && allocationMethodLabel('sainte-lague', 1.2).includes('1.2'),
  'allocation method label should name modified Sainte-Laguë 1.2');
assert(allocationMethodLabel('sainte-lague') === 'Sainte-Laguë', 'default Sainte-Laguë label should be unchanged');

// --- Official 2026 result reproduction (formula independence). ---
const parties = reference.source.parties;
const partyIds = parties.map((_, index) => index + 1);
const partyIdOf = name => String(parties.indexOf(name) + 1);
const officialTallies = reference.valkrets.map(entry => ({
  districtId: entry.id,
  votes: Object.fromEntries(parties.map((party, index) => [String(index + 1), entry.partyVotes[party] ?? 0])),
}));
const official = allocateDistrictSeats('district-pr', config, officialTallies, partyIds);
assert(official.mode === 'district-pr', 'official fixture: wrong mode');
assert(official.totalSeats === 349, 'official fixture: totalSeats should be 349');
assert(official.districts.length === 29 && official.groups.length === 29, 'official fixture: wrong district/group count');
const officialSeatSum = Object.values(official.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(officialSeatSum === 349, 'official fixture: party seats should sum to 349, got ' + officialSeatSum);
const officialGroupSum = official.groups.reduce((sum, group) =>
  sum + Object.values(group.seats).reduce((s, count) => s + count, 0), 0);
assert(officialGroupSum === 349, 'official fixture: group seats should sum to 349, got ' + officialGroupSum);
const fixedByParty = official.constituencySeatsByParty ?? {};
const levelByParty = official.levelingSeatsByParty ?? {};
assert(Object.values(fixedByParty).reduce((sum, count) => sum + count, 0) === 310,
  'official fixture: fixed seats should sum to 310');
assert(Object.values(levelByParty).reduce((sum, count) => sum + count, 0) === 39,
  'official fixture: adjustment seats should sum to 39');
const officialNational = Object.fromEntries(parties.map(party => [party, 0]));
for (const entry of reference.valkrets) {
  for (const party of parties) officialNational[party] += entry.officialMandates[party] ?? 0;
}
const expectation = { Moderaterna: 70, Centerpartiet: 25, 'Liberalerna (tidigare Folkpartiet)': 19, Kristdemokraterna: 22, 'Arbetarepartiet-Socialdemokraterna': 99, 'Vänsterpartiet': 30, 'Miljöpartiet de gröna': 22, 'Sverigedemokraterna': 62 };
for (const [party, expected] of Object.entries(expectation)) {
  assert(officialNational[party] === expected, 'reference official total mismatch for ' + party);
  const id = partyIdOf(party);
  assert((official.seatsByParty[id] ?? 0) === expected,
    'official fixture: ' + party + ' expected ' + expected + ' seats, got ' + (official.seatsByParty[id] ?? 0));
  assert((fixedByParty[id] ?? 0) + (levelByParty[id] ?? 0) === expected,
    'official fixture: ' + party + ' fixed + leveling should equal total');
}
let cellMismatches = 0;
for (const ref of reference.valkrets) {
  const group = official.groups.find(entry => entry.groupId === ref.id);
  assert(group, 'official fixture: missing group ' + ref.id);
  assert(group.votes && typeof group.votes === 'object', ref.id + ' group votes missing');
  const fixed = groupById.get(ref.id).seats;
  const total = Object.values(group.seats).reduce((sum, count) => sum + count, 0);
  assert(total >= fixed, ref.id + ' group total below fixed seats');
  assert(total === Object.values(ref.officialMandates).reduce((sum, count) => sum + count, 0),
    ref.id + ' group seat total should match official final valkrets total');
  for (const party of parties) {
    const id = partyIdOf(party);
    const expected = ref.officialMandates[party] ?? 0;
    const got = group.seats[id] ?? 0;
    if (got !== expected) cellMismatches += 1;
  }
}
assert(cellMismatches === 0, 'official fixture: all 232 valkrets-party seat counts should match the official 2026 result, mismatches ' + cellMismatches);
assert((fixedByParty[partyIdOf('Sverigedemokraterna')] ?? 0) === 60
  && (levelByParty[partyIdOf('Sverigedemokraterna')] ?? 0) === 2, 'SD should win 60 fixed + 2 adjustment seats');
assert((levelByParty[partyIdOf('Miljöpartiet de gröna')] ?? 0) === 9, 'MP should win 9 adjustment seats');
assert((fixedByParty[partyIdOf('Arbetarepartiet-Socialdemokraterna')] ?? 0) === 94
  && (levelByParty[partyIdOf('Arbetarepartiet-Socialdemokraterna')] ?? 0) === 5, 'S should win 94 fixed + 5 adjustment seats');

// --- Modified Sainte-Laguë first-divisor behaviour (1.2 vs 1.0). ---
function twoPartyConfig(firstDivisor) {
  return {
    mapKind: 'synthetic',
    modes: ['district-pr', 'national-pr'],
    districts: [{ id: 'd', name: 'D', weight: 1, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] }],
    groups: [{ id: 'd', name: 'D', districtIds: ['d'], seats: 2, allocation: 'sainte-lague', firstDivisor }],
  };
}
const divisorTallies = [{ districtId: 'd', votes: { '1': 1000, '2': 390 } }];
const modified = allocateDistrictSeats('district-pr', twoPartyConfig(1.2), divisorTallies, [1, 2]);
const plain = allocateDistrictSeats('district-pr', twoPartyConfig(1), divisorTallies, [1, 2]);
assert((modified.seatsByParty['1'] ?? 0) === 2 && (modified.seatsByParty['2'] ?? 0) === 0,
  'first divisor 1.2 should give the 1000-vote party both seats');
assert((plain.seatsByParty['1'] ?? 0) === 1 && (plain.seatsByParty['2'] ?? 0) === 1,
  'plain Sainte-Laguë (first divisor 1) should split 1000 vs 390 one seat each');

// --- National 4% threshold inclusion / exclusion on the real map. ---
function uniformSwedenTallies(a, b, c) {
  return config.districts.map(district => {
    const votes = { '1': a, '2': b, '3': c };
    const total = a + b + c;
    assert(total === 10000, 'fixture district total should be 10000');
    return { districtId: district.id, votes };
  });
}
const atThreshold = allocateDistrictSeats('district-pr', config, uniformSwedenTallies(6000, 3600, 400), [1, 2, 3]);
assert(atThreshold.totalSeats === 349 && Object.values(atThreshold.seatsByParty).reduce((s, n) => s + n, 0) === 349,
  'exact 4% fixture should fill all 349 seats');
assert((atThreshold.seatsByParty['3'] ?? 0) > 0, 'a party at exactly 4% national must win seats');
assert((atThreshold.levelingSeatsByParty?.['3'] ?? 0) > 0, 'a party at exactly 4% national must be eligible for adjustment seats');
const belowThreshold = allocateDistrictSeats('district-pr', config, uniformSwedenTallies(6000, 3601, 399), [1, 2, 3]);
assert(belowThreshold.totalSeats === 349 && Object.values(belowThreshold.seatsByParty).reduce((s, n) => s + n, 0) === 349,
  '3.99% fixture should still fill all 349 seats among qualifying parties');
assert((belowThreshold.seatsByParty['3'] ?? 0) === 0, 'a party at 3.99% nationally with no 12% valkrets must win no seats');
assert(!('3' in (belowThreshold.constituencySeatsByParty ?? {})) && !('3' in (belowThreshold.levelingSeatsByParty ?? {})),
  'a below-threshold party must have no fixed or adjustment seats');

// --- 12% constituency exception (fixed seats only, no adjustment seats). ---
function exceptionSwedenTallies(shareInStockholm) {
  const dVotes = Math.round(10000 * shareInStockholm / 100);
  const rest = 10000 - dVotes;
  return config.districts.map(district => {
    if (district.id === 'stockholms-kommun') {
      return { districtId: district.id, votes: { '1': Math.round(rest * 0.6), '2': rest - Math.round(rest * 0.6), '3': dVotes } };
    }
    return { districtId: district.id, votes: { '1': 6000, '2': 4000, '3': 0 } };
  });
}
const exception = allocateDistrictSeats('district-pr', config, exceptionSwedenTallies(12), [1, 2, 3]);
const exceptionSeats = exception.seatsByParty['3'] ?? 0;
assert(exception.totalSeats === 349 && Object.values(exception.seatsByParty).reduce((s, n) => s + n, 0) === 349,
  '12% exception fixture should fill all 349 seats');
assert(exceptionSeats === 4, 'party at 12% in Stockholms kommun but under 4% nationally should win its 4 fixed seats, got ' + exceptionSeats);
assert((exception.constituencySeatsByParty?.['3'] ?? 0) === exceptionSeats, '12% party seats must all be fixed seats');
assert(!('3' in (exception.levelingSeatsByParty ?? {})), '12% party must not receive adjustment seats');
for (const [groupId, seats] of Object.entries(exception.groups.find(g => g.groupId === 'stockholms-kommun').seats)) {
  if (groupId !== '3') assert((seats ?? 0) >= 0, 'unexpected seat count');
}
assert((exception.groups.find(g => g.groupId === 'stockholms-kommun').seats['3'] ?? 0) === 4,
  '12% exception seats should be placed in Stockholms kommun');
const exceptionBelow = allocateDistrictSeats('district-pr', config, exceptionSwedenTallies(11.9), [1, 2, 3]);
assert((exceptionBelow.seatsByParty['3'] ?? 0) === 0,
  'a party at 11.9% in a valkrets and under 4% nationally must win no seats');
assert(Object.values(exceptionBelow.seatsByParty).reduce((s, n) => s + n, 0) === 349,
  '11.9% fixture should still fill all 349 seats among qualifying parties');

// --- Surplus fixed seat return and redistribution within the valkrets. ---
const overhangConfig = {
  mapKind: 'synthetic',
  modes: ['district-pr', 'national-pr'],
  leveling: {
    totalSeats: 15, levelingSeats: 2, thresholdPercent: 4, firstDivisor: 1.2,
    districtThresholdPercent: 12, overhang: 'return-surplus', placement: 'comparison-number',
    tierLabels: { first: 'Fixed', second: 'Adjustment' },
  },
  districts: ['d1', 'd2', 'd3', 'd4'].map(id => ({
    id, name: id, weight: 1, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0],
  })),
  groups: [
    { id: 'd1', name: 'd1', districtIds: ['d1'], seats: 4, allocation: 'sainte-lague', firstDivisor: 1.2 },
    { id: 'd2', name: 'd2', districtIds: ['d2'], seats: 4, allocation: 'sainte-lague', firstDivisor: 1.2 },
    { id: 'd3', name: 'd3', districtIds: ['d3'], seats: 3, allocation: 'sainte-lague', firstDivisor: 1.2 },
    { id: 'd4', name: 'd4', districtIds: ['d4'], seats: 2, allocation: 'sainte-lague', firstDivisor: 1.2 },
  ],
};
const overhangTallies = [
  { districtId: 'd1', votes: { '1': 0, '2': 10000 } },
  { districtId: 'd2', votes: { '1': 0, '2': 10000 } },
  { districtId: 'd3', votes: { '1': 2700, '2': 300 } },
  { districtId: 'd4', votes: { '1': 1800, '2': 200 } },
];
const overhang = allocateDistrictSeats('district-pr', overhangConfig, overhangTallies, [1, 2]);
assert(overhang.totalSeats === 15, 'overhang fixture: total seats should be 15');
assert(Object.values(overhang.seatsByParty).reduce((s, n) => s + n, 0) === 15,
  'overhang fixture: final party seats must sum to 15');
assert((overhang.seatsByParty['1'] ?? 0) === 3, 'overhanging party should end with its national entitlement of 3 seats');
assert((overhang.constituencySeatsByParty?.['1'] ?? 0) === 3,
  'overhanging party should have 3 fixed seats after returning 2');
assert(!('1' in (overhang.levelingSeatsByParty ?? {})), 'overhanging party should receive no adjustment seats');
assert((overhang.seatsByParty['2'] ?? 0) === 12 && (overhang.constituencySeatsByParty?.['2'] ?? 0) === 10
  && (overhang.levelingSeatsByParty?.['2'] ?? 0) === 2,
  'under-represented party should gain 2 returned fixed seats and 2 adjustment seats');
const overhangGroups = Object.fromEntries(overhang.groups.map(group => [group.groupId, group.seats]));
assert((overhangGroups.d3['1'] ?? 0) === 1 && (overhangGroups.d3['2'] ?? 0) === 2,
  'returned seats must be reassigned within the same 3-seat district');
assert((overhangGroups.d4['1'] ?? 0) === 2 && !(overhangGroups.d4['2']),
  'a 2-seat district must not have its seat returned');
assert(Object.values(overhangGroups.d3).reduce((s, n) => s + n, 0) === 3,
  'the 3-seat district must keep its 3 fixed seats after reassignment');
assert(Object.values(overhangGroups.d4).reduce((s, n) => s + n, 0) === 2,
  'the 2-seat district must keep both fixed seats');
assert(Object.values(overhangGroups.d1).reduce((s, n) => s + n, 0) === 5
  && Object.values(overhangGroups.d2).reduce((s, n) => s + n, 0) === 5,
  'the two 4-seat districts should each hold 4 fixed + 1 adjustment seat');
assert(Object.values(overhangGroups).reduce((sum, seats) =>
  sum + Object.values(seats).reduce((s, n) => s + n, 0), 0) === 15,
  'overhang fixture group seats should sum to 15');

// --- Zero-vote guard. ---
const emptyTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const empty = allocateDistrictSeats('district-pr', config, emptyTallies, [1, 2, 3]);
assert(empty.totalSeats === 349, 'zero-vote result should still report 349 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');
assert(empty.groups.length === 29 && empty.groups.every(group => Object.keys(group.seats).length === 0),
  'zero-vote groups must award no seats');
assert(Object.keys(empty.constituencySeatsByParty ?? {}).length === 0
  && Object.keys(empty.levelingSeatsByParty ?? {}).length === 0,
  'zero-vote tier records must be empty');

// --- Mandate helpers, sitting parliament and majority threshold. ---
const pollResults = parties.map((party, index) => {
  const id = index + 1;
  return {
    candidate: { id, party, name: party + ' lead', colour: '#334455', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes: officialTallies.reduce((sum, tally) => sum + (tally.votes[String(id)] ?? 0), 0),
    percentage: 100 / parties.length,
    seats: official.seatsByParty[String(id)] ?? 0,
  };
});
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, share) => sum + share, 0) - 100) < 0.001,
  'mandateScores should sum to 100%');
assert(Math.abs(scores['Arbetarepartiet-Socialdemokraterna'] - 99 / 349 * 100) < 0.001,
  'S seat share should be 99/349');
assert(mandateShareForParties(pollResults, ['Arbetarepartiet-Socialdemokraterna']) === scores['Arbetarepartiet-Socialdemokraterna'],
  'mandateShareForParties should return the seat share');
assert(mandateShareForCandidate(pollResults, 'Arbetarepartiet-Socialdemokraterna') === scores['Arbetarepartiet-Socialdemokraterna'],
  'mandateShareForCandidate should return the seat share');
assert(sortResultsByMandate(pollResults)[0].candidate.party === 'Arbetarepartiet-Socialdemokraterna',
  'sortResultsByMandate should rank the largest seat winner first');
assert(scores['Arbetarepartiet-Socialdemokraterna'] < 50, 'S should be short of a 175-seat majority in the official 2026 result');
const sitting = buildSittingParliament('district-pr', pollResults, official);
assert(sitting?.totalSeats === 349 && sitting?.mode === 'district-pr', 'sitting parliament should record 349 seats and district-pr');
assert(sitting?.seatsByParty['Arbetarepartiet-Socialdemokraterna'] === 99, 'sitting parliament seats should match result');

// --- Save normalization round-trip and corruption rejection. ---
const candidates = parties.map((party, index) => ({
  id: index + 1, party, name: party + ' lead', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
}));
const countryData = {
  vals: { prog_cons: 0, nat_glob: 30, env_eco: -20, soc_cap: -20, pac_mil: 0, auth_ana: 20, rel_sec: 60 },
  pop: 10450, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const rawSave = {
  country: 'SWEDEN', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults, campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: official.districts,
    groups: official.groups,
    seatsByParty: official.seatsByParty,
    constituencySeatsByParty: official.constituencySeatsByParty,
    levelingSeatsByParty: official.levelingSeatsByParty,
    totalSeats: 349,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Sweden district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Sweden mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 349, 'Sweden 349-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 29, 'Sweden 29 valkretsar should survive save normalization');
assert(normalized.districtResults?.groups.length === 29, 'Sweden 29 groups should survive save normalization');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(official.seatsByParty),
  'Sweden party seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.constituencySeatsByParty) === JSON.stringify(official.constituencySeatsByParty),
  'Sweden fixed seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.levelingSeatsByParty) === JSON.stringify(official.levelingSeatsByParty),
  'Sweden adjustment seat totals should round-trip');

function corrupt(mutate) {
  const copy = structuredClone(rawSave);
  mutate(copy);
  return normalizeGameState(copy)?.districtResults;
}
assert(corrupt(save => { save.districtResults.totalSeats = 348; }) === undefined,
  'Sweden result with wrong chamber total must be dropped');
assert(corrupt(save => { delete save.districtResults.levelingSeatsByParty; }) === undefined,
  'Sweden result without levelingSeatsByParty must be dropped');
assert(corrupt(save => { save.districtResults.levelingSeatsByParty['1'] = (save.districtResults.levelingSeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Sweden result with inconsistent leveling seat total must be dropped');
assert(corrupt(save => {
  const group = save.districtResults.groups[0];
  const key = Object.keys(group.seats)[0];
  group.seats[key] = (group.seats[key] ?? 0) + 1;
}) === undefined, 'Sweden result with inconsistent group seat total must be dropped');
assert(corrupt(save => { save.districtResults.seatsByParty['1'] = (save.districtResults.seatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Sweden result with inconsistent party seat total must be dropped');
assert(corrupt(save => { save.districtResults.constituencySeatsByParty['1'] = (save.districtResults.constituencySeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Sweden result with inconsistent fixed seat split must be dropped');

// --- Atlas model, tier breakdown and Declaration Night reveal plan. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Sweden result');
assert(atlas.isLeveling === true, 'Atlas should mark Sweden as a leveling system');
assert(typeof atlas.levelingSummary === 'string'
  && atlas.levelingSummary.includes('349') && atlas.levelingSummary.includes('310')
  && atlas.levelingSummary.includes('39') && atlas.levelingSummary.includes('4%')
  && atlas.levelingSummary.includes('12%') && atlas.levelingSummary.includes('1.2'),
  'Atlas leveling summary should explain 349 = 310 + 39, thresholds and divisor 1.2');
assert(atlas.tierLabels?.first === 'Constituency' && atlas.tierLabels?.second === 'Adjustment',
  'Atlas tier labels should be Constituency / Adjustment');
assert(atlas.totalSeats === 349 && atlas.majoritySeats === 175, 'Atlas should show 349 seats and a 175-seat majority');
assert(atlas.levels.includes('district') && !atlas.levels.includes('region') && !atlas.levels.includes('nation'),
  'Sweden map should expose only the valkrets level');
assert(atlas.unitWords.district.one === 'valkrets' && atlas.unitWords.district.many === 'valkretsar',
  'Atlas should use valkrets/valkretsar');
assert(winnerModeNoun(atlas) === 'seat leader', 'Atlas winner-mode noun for seat allocation should be seat leader');
assert(atlas.needsTalks === true, 'Official 2026 result has no single-party majority');
const sParty = atlas.parties.find(party => party.party === 'Arbetarepartiet-Socialdemokraterna');
assert(sParty && sParty.seats === 99 && sParty.tierSeats?.first === 94 && sParty.tierSeats?.second === 5,
  'Atlas should expose S 99 seats as 94 fixed + 5 adjustment');
const mpParty = atlas.parties.find(party => party.party === 'Miljöpartiet de gröna');
assert(mpParty && mpParty.tierSeats?.first === 13 && mpParty.tierSeats?.second === 9,
  'Atlas should expose MP 22 seats as 13 fixed + 9 adjustment');
assert(atlas.districts.length === 29, 'Atlas should keep all 29 valkretsar');
const stockholm = atlas.districts.find(district => district.id === 'stockholms-kommun');
assert(stockholm && stockholm.groupSeats && Object.values(stockholm.groupSeats).reduce((s, n) => s + n, 0) === 34,
  'Stockholms kommun should show all 34 seats in its group allocation');
assert(stockholm.groupName === 'Stockholms kommun', 'Atlas group name should be the valkrets name');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Declaration Night reveal plan should build');
assert(reveal.steps.length === 29 && reveal.districtOrder.length === 29, 'reveal plan should declare 29 valkretsar');
assert(reveal.totalSeats === 349, 'reveal plan totalSeats should be 349');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 349,
  'reveal plan seat counts should sum to 349');
assert(new Set(reveal.districtOrder).size === 29, 'reveal plan should cover each valkrets once');

console.log('Sweden district verification');
console.log('  ' + config.districts.length + ' valkretsar · 29 groups · 310 fixed + 39 adjustment = 349 seats');
console.log('  Vallagen 14:3-5: 4% national / 12% valkrets threshold · modified Sainte-Laguë 1.2 · majority 175');
console.log('  Valmyndigheten 5 May 2026 apportionment: 7,996,396 eligible voters · 295 floor + 15 remainder seats');
console.log('  Official 2026 result reproduced exactly (232 valkrets-party seat cells); bloc heuristic, map orientation, Atlas and save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweden-districts-'));
try {
  const entry = path.join(tempDir, 'verify-sweden-districts.ts');
  const bundle = path.join(tempDir, 'verify-sweden-districts.mjs');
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
