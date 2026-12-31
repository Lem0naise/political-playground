#!/usr/bin/env node
// Deterministic verification for the CZECHIA Chamber of Deputies district map,
// 2025 official apportionment, D'Hondt approximation, 5%/8% thresholds,
// snapshot/legal-reference consistency, mandate helpers, presidential
// two-round mode over the 14 regions, reveal plan and save round-trip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/czechia-2025-chamber.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Czechia district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/czechia-2025-chamber.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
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
  thresholdPercentLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { setupPartyFromCandidate } from ${JSON.stringify(path.join(root, 'src/lib/setupParties.ts'))};
import { MAJORITY_THRESHOLD } from ${JSON.stringify(path.join(root, 'src/types/game.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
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
  projectPresidentialRegions,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Official 2025 Chamber §48 regional apportionment (volby.gov.cz / ČSÚ).
const EXPECTED_SEATS = {
  praha: 23,
  stredocesky: 27,
  jihocesky: 12,
  plzensky: 11,
  karlovarsky: 5,
  ustecky: 14,
  liberecky: 8,
  kralovehradecky: 11,
  pardubicky: 10,
  vysocina: 10,
  jihomoravsky: 24,
  olomoucky: 12,
  zlinsky: 11,
  moravskoslezsky: 22,
};
const EXPECTED_WEIGHTS = {
  praha: 903298,
  stredocesky: 1071115,
  jihocesky: 507836,
  plzensky: 448999,
  karlovarsky: 225900,
  ustecky: 632844,
  liberecky: 342507,
  kralovehradecky: 432748,
  pardubicky: 404088,
  vysocina: 400975,
  jihomoravsky: 963958,
  olomoucky: 501178,
  zlinsky: 460382,
  moravskoslezsky: 957488,
};
const BLOC_IDS = [
  'industrial_loyalists',
  'liberal_modernizers',
  'market_conservatives',
  'nationalist_sovereigntists',
  'pragmatic_motorists',
];
const VERIFY_ROOT = process.env.CZECHIA_VERIFY_ROOT;

// 1. Snapshot data and official 2025 legal reference (two-scrutiny Imperiali).
const snapshot = JSON.parse(readFileSync(path.join(VERIFY_ROOT, 'scripts/data/czechia-2025-chamber.json'), 'utf8'));
const countriesData = JSON.parse(readFileSync(path.join(VERIFY_ROOT, 'public/data/countries.json'), 'utf8'));
const czechiaCountry = countriesData.CZECHIA;
assert(snapshot.regions.length === 14, 'snapshot must have 14 regions');
assert(snapshot.national.totalSeats === 200, 'snapshot total seats must be 200');
assert(snapshot.national.validVotes === 5621717 && snapshot.national.registeredVoters === 8253316,
  'snapshot national totals mismatch');
assert(snapshot.national.mandateNumber === 28109, 'snapshot mandate number should be 28109');
assert(czechiaCountry && Array.isArray(czechiaCountry.blocs), 'CZECHIA country data missing blocs');
assert(JSON.stringify(czechiaCountry.blocs.map(bloc => bloc.id).sort()) === JSON.stringify([...BLOC_IDS].sort()),
  'country bloc IDs should match the five Czechia game blocs');

// Verify §48 apportionment from regional valid votes and official mandate number.
const computedSeats = Object.fromEntries(snapshot.regions.map(region => [
  region.id, Math.floor(region.validVotes / snapshot.national.mandateNumber),
]));
const remainders = Object.fromEntries(snapshot.regions.map(region => [
  region.id, region.validVotes % snapshot.national.mandateNumber,
]));
const leftoverSeats = 200 - Object.values(computedSeats).reduce((sum, seats) => sum + seats, 0);
const remainderOrder = [...snapshot.regions].sort((a, b) =>
  remainders[b.id] - remainders[a.id] || a.number - b.number);
for (const region of remainderOrder.slice(0, leftoverSeats)) computedSeats[region.id] += 1;
for (const region of snapshot.regions) {
  assert(computedSeats[region.id] === EXPECTED_SEATS[region.id],
    '§48 apportionment mismatch for ' + region.id + ': computed ' + computedSeats[region.id]);
  assert(region.seats === EXPECTED_SEATS[region.id], 'snapshot seat mismatch for ' + region.id);
  assert(snapshot.regions.indexOf(region) === region.number - 1, 'snapshot regions should be in official number order');
  assert(region.registeredVoters === EXPECTED_WEIGHTS[region.id], 'snapshot weight mismatch for ' + region.id);
}

// Official 2025 two-scrutiny Imperiali result must reproduce the real party totals.
const qualifiedRows = snapshot.official2025.qualifiedParties;
const qualifiedCodes = Object.keys(qualifiedRows).map(Number).sort((a, b) => a - b);
const officialSeatsByCode = Object.fromEntries(Object.entries(qualifiedRows).map(([code, row]) => [code, row.totalSeats]));
assert(JSON.stringify(officialSeatsByCode) === JSON.stringify({
  6: 15, 11: 52, 16: 18, 20: 13, 22: 80, 23: 22,
}), 'official 2025 party seat totals changed');
function roundHalfUp(value) { return Math.floor(value + 0.5); }
const firstSeatsByCode = Object.fromEntries(qualifiedCodes.map(code => [code, 0]));
const regionalFirst = [];
for (const region of snapshot.regions) {
  const partyVotes = Object.fromEntries(Object.entries(region.partyVotes).map(([code, votes]) => [Number(code), votes]));
  const validForScrutiny = qualifiedCodes.reduce((sum, code) => sum + (partyVotes[code] ?? 0), 0);
  const regionalQuota = roundHalfUp(validForScrutiny / (region.seats + 2));
  const first = Object.fromEntries(qualifiedCodes.map(code => [code, Math.floor((partyVotes[code] ?? 0) / regionalQuota)]));
  const rems = Object.fromEntries(qualifiedCodes.map(code => [code, (partyVotes[code] ?? 0) % regionalQuota]));
  let awarded = qualifiedCodes.reduce((sum, code) => sum + first[code], 0);
  if (awarded > region.seats) {
    const excess = awarded - region.seats;
    const removalOrder = [...qualifiedCodes].sort((a, b) =>
      rems[a] - rems[b] || (partyVotes[a] ?? 0) - (partyVotes[b] ?? 0) || a - b);
    for (const code of removalOrder.slice(0, excess)) first[code] -= 1;
    awarded = qualifiedCodes.reduce((sum, code) => sum + first[code], 0);
  }
  for (const code of qualifiedCodes) firstSeatsByCode[code] += first[code];
  const leftovers = Object.fromEntries(qualifiedCodes.map(code => [
    code, first[code] === 0 ? (partyVotes[code] ?? 0) : (partyVotes[code] ?? 0) - first[code] * regionalQuota,
  ]));
  regionalFirst.push({ region, first, leftovers });
}
const firstTotal = Object.values(firstSeatsByCode).reduce((sum, seats) => sum + seats, 0);
assert(JSON.stringify(firstSeatsByCode) === JSON.stringify({ 6: 13, 11: 50, 16: 16, 20: 11, 22: 78, 23: 20 }),
  'official 2025 first-scrutiny totals mismatch');
const leftoversByCode = Object.fromEntries(qualifiedCodes.map(code => [
  code, regionalFirst.reduce((sum, entry) => sum + entry.leftovers[code], 0),
]));
const leftoverSeatCount = 200 - firstTotal;
assert(leftoverSeatCount === 12, 'official 2025 should have 12 second-scrutiny seats');
const nationalQuota = roundHalfUp(
  Object.values(leftoversByCode).reduce((sum, votes) => sum + votes, 0) / (leftoverSeatCount + 1));
assert(nationalQuota === snapshot.official2025.secondScrutinyQuota && nationalQuota === 68679,
  'official 2025 second-scrutiny quota mismatch');
const secondSeatsByCode = Object.fromEntries(qualifiedCodes.map(code => [
  code, Math.floor(leftoversByCode[code] / nationalQuota),
]));
const secondRems = Object.fromEntries(qualifiedCodes.map(code => [
  code, leftoversByCode[code] % nationalQuota,
]));
let secondAwarded = Object.values(secondSeatsByCode).reduce((sum, seats) => sum + seats, 0);
const secondOrder = [...qualifiedCodes].sort((a, b) =>
  secondRems[b] - secondRems[a] || leftoversByCode[b] - leftoversByCode[a] || a - b);
for (const code of secondOrder.slice(0, leftoverSeatCount - secondAwarded)) secondSeatsByCode[code] += 1;
secondAwarded = Object.values(secondSeatsByCode).reduce((sum, seats) => sum + seats, 0);
assert(secondAwarded === leftoverSeatCount, 'second scrutiny must allocate all remaining seats');
for (const code of qualifiedCodes) {
  const total = firstSeatsByCode[code] + secondSeatsByCode[code];
  assert(total === officialSeatsByCode[code],
    'official 2025 Imperiali total mismatch for code ' + code + ': ' + total);
}

// 2. Map, groups, weights, blocs, paths and orientation.
const config = getCountryDistricts('CZECHIA');
assert(config, 'CZECHIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Czechia mapKind should be admin');
assert(config.districts.length === 14, 'expected 14 regions, found ' + config.districts.length);
assert(config.groups.length === 14, 'expected 14 seat groups, found ' + config.groups.length);
assert(config.thresholds?.party === 5 && config.thresholds?.coalition === 8,
  'expected 5% party / 8% coalition thresholds, found ' + JSON.stringify(config.thresholds));
assert(config.modes?.length === 2 && config.modes[0] === 'district-pr' && config.modes[1] === 'national-pr',
  'expected modes [district-pr, national-pr], found ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('CZECHIA')) === JSON.stringify(['district-pr', 'national-pr']),
  'availableElectionModes should be [district-pr, national-pr]');
assert(!availableElectionModes('CZECHIA').includes('district-fptp'), 'Czechia should not offer FPTP');
assert(!availableElectionModes('CZECHIA').includes('district-block'), 'Czechia should not offer block vote');
assert(!isNationalListMode('CZECHIA', 'district-pr'), 'Czechia is 14 regional groups, not one national list');
assert(districtSeatCount('CZECHIA', 'district-pr') === 200, 'districtSeatCount should be 200');

const districtIds = new Set();
const groupIds = new Set();
const districtById = new Map();
let totalSeats = 0;
for (const [index, district] of config.districts.entries()) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, 'unexpected district ' + district.id);
  assert(district.weight === EXPECTED_WEIGHTS[district.id],
    district.id + ': expected weight ' + EXPECTED_WEIGHTS[district.id] + ', found ' + district.weight);
  const region = snapshot.regions[index];
  assert(district.name === region.name, district.id + ' name should match snapshot');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must start with M and end with Z');
  assert(district.path.length > 500, district.id + ' path is unexpectedly short');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 4 && numbers.every(Number.isFinite), district.id + ' has non-finite path coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path outside 1000x700');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must have all five positive Czechia blocs');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses unknown bloc');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-6, district.id + ' blocs sum to ' + blocSum);
  // Recompute the documented 2025 party-to-bloc heuristic.
  const partyVotes = region.partyVotes;
  const expectedBlocs = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const [code, votes] of Object.entries(partyVotes)) {
    const bloc = code === '22' ? 'industrial_loyalists'
      : code === '11' ? 'market_conservatives'
      : (code === '23' || code === '16') ? 'liberal_modernizers'
      : code === '20' ? 'pragmatic_motorists'
      : 'nationalist_sovereigntists';
    expectedBlocs[bloc] += votes;
  }
  const totalMapped = Object.values(expectedBlocs).reduce((sum, votes) => sum + votes, 0);
  assert(totalMapped === region.validVotes, district.id + ' party votes should sum to valid votes');
  for (const bloc of BLOC_IDS) {
    const expected = expectedBlocs[bloc] / totalMapped;
    assert(Math.abs(district.blocs[bloc] - expected) <= 0.0005,
      district.id + ' bloc ' + bloc + ' differs from 2025 heuristic');
  }
}
for (const [index, group] of config.groups.entries()) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  const district = config.districts[index];
  assert(group.id === district.id && group.name === district.name, 'group/district order mismatch for ' + group.id);
  assert(Array.isArray(group.districtIds) && group.districtIds.length === 1 && group.districtIds[0] === district.id,
    'group ' + group.id + ' must map exactly one region');
  assert(group.seats === EXPECTED_SEATS[group.id],
    group.id + ': expected ' + EXPECTED_SEATS[group.id] + ' seats, found ' + group.seats);
  assert(group.allocation === 'd-hondt', group.id + ' should use D’Hondt approximation');
  totalSeats += group.seats;
}
assert(totalSeats === 200, 'expected 200 seats, found ' + totalSeats);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');
assert(Object.keys(EXPECTED_SEATS).length === 14, 'reference seat table must cover 14 regions');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 200,
  'reference seat table must sum to 200');
assert(Object.values(EXPECTED_WEIGHTS).reduce((sum, weight) => sum + weight, 0) === 8253316,
  'reference weights must sum to 8,253,316');
assert(config.districts.reduce((sum, district) => sum + district.weight, 0) === 8253316,
  'district weights must sum to 8,253,316');

// Electorate-weighted game bloc mix should track the country bloc weights (rounded calibration).
const nationalBlocShares = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const bloc of BLOC_IDS) nationalBlocShares[bloc] += district.weight * district.blocs[bloc];
}
for (const bloc of BLOC_IDS) nationalBlocShares[bloc] /= 8253316;
for (const bloc of czechiaCountry.blocs) {
  assert(Math.abs(nationalBlocShares[bloc.id] - bloc.weight) < 0.02,
    'national bloc mix ' + bloc.id + ' should be near country weight ' + bloc.weight + ', found ' + nationalBlocShares[bloc.id]);
}
// Regional geography tilt: Prague is more liberal/market than the industrial north-west.
assert(config.districts[0].blocs.liberal_modernizers > config.districts[5].blocs.liberal_modernizers,
  'Prague should be more liberal_modernizers than Ústecký');
assert(config.districts[0].blocs.industrial_loyalists < config.districts[4].blocs.industrial_loyalists,
  'Prague should be less industrial_loyalists than Karlovarský');

// North must be up (lower SVG y), west must be left (lower x).
const labelOf = id => {
  const district = districtById.get(id);
  assert(district, 'missing district ' + id);
  return district.label;
};
for (const [north, south] of [
  ['liberecky', 'jihomoravsky'],
  ['ustecky', 'jihocesky'],
  ['kralovehradecky', 'jihomoravsky'],
  ['moravskoslezsky', 'jihomoravsky'],
  ['praha', 'jihocesky'],
  ['karlovarsky', 'plzensky'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['karlovarsky', 'praha'],
  ['plzensky', 'jihomoravsky'],
  ['ustecky', 'olomoucky'],
  ['praha', 'jihomoravsky'],
  ['praha', 'zlinsky'],
  ['jihomoravsky', 'zlinsky'],
  ['zlinsky', 'moravskoslezsky'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored: ' + west + ' should be west of ' + east);
}
assert(labelOf('praha')[0] < labelOf('moravskoslezsky')[0]
  && labelOf('praha')[1] < labelOf('jihomoravsky')[1],
  'Prague should sit central-west/north of Moravia');

// Modes, copy, source attribution, thresholds.
assert(/Chamber of Deputies/i.test(electionModeLabel('CZECHIA', 'district-pr')),
  'mode label should mention the Chamber of Deputies');
assert(/D.Hondt/.test(electionModeDescription('CZECHIA', 'district-pr')),
  'mode description should mention D’Hondt');
assert(/5%/.test(electionModeDescription('CZECHIA', 'district-pr'))
  && /8%/.test(electionModeDescription('CZECHIA', 'district-pr')),
  'mode description should mention the 5% and 8% thresholds');
assert(/101/.test(electionModeDescription('CZECHIA', 'district-pr')),
  'mode description should mention the 101-seat majority');
assert(/Imperiali/.test(electionModeDescription('CZECHIA', 'district-pr'))
  && /11%/.test(electionModeDescription('CZECHIA', 'district-pr')),
  'mode description should disclose the Imperiali/11% legal approximation');
assert(/200/.test(modeSummary('CZECHIA', 'district-pr')) && /14/.test(modeSummary('CZECHIA', 'district-pr'))
  && /D.Hondt/.test(modeSummary('CZECHIA', 'district-pr'))
  && /5%/.test(modeSummary('CZECHIA', 'district-pr')) && /8%/.test(modeSummary('CZECHIA', 'district-pr')),
  'mode summary should include 200 seats, 14 regions, D’Hondt and 5%/8% thresholds');
assert(thresholdPercentLabel(5) === '5%' && thresholdPercentLabel(8) === '8%'
  && thresholdPercentLabel(3.25) === '3.25%', 'threshold label formatting mismatch');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /CZ/.test(config.source?.source ?? ''),
  'source should credit geoBoundaries CZE');
assert(/volby\\.gov\\.cz|Czech Statistical Office|ČSÚ/.test(config.source?.source ?? ''),
  'source should credit the Czech Statistical Office / volby.gov.cz');
assert(/CC BY 4\\.0/.test(config.source?.license ?? ''), 'source licence should record CC BY 4.0 for geoBoundaries');
assert(/Imperiali/.test(config.source?.note ?? '') && /D.Hondt/.test(config.source?.note ?? '')
  && /11%/.test(config.source?.note ?? ''),
  'source note should document the D’Hondt/Imperiali/11% approximation');
assert(/separat|recalculat|each election/i.test(config.source?.note ?? ''),
  'source note should explain seats are recalculated each election');

// 3. Reference D'Hondt and national threshold tests.
function referenceDHondt(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  if (!positive.length || seats <= 0) return result;
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of positive) {
      const q = (votes[String(id)] ?? 0) / (result[String(id)] + 1);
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
function sumSeats(record) {
  return Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
}
function uniformTallies(votes) {
  return config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
}
function assertGroupReference(label, result, votes, eligibleIds) {
  for (const group of config.groups) {
    const expected = referenceDHondt(votes, eligibleIds, group.seats);
    const actual = result.groups.find(entry => entry.groupId === group.id);
    assert(actual, label + ': missing group ' + group.id);
    assert(sumSeats(actual.seats) === group.seats, label + ': ' + group.id + ' seat total mismatch');
    for (const id of Object.keys(expected)) {
      assert((actual.seats[id] ?? 0) === expected[id],
        label + ': ' + group.id + ' party ' + id + ' expected ' + expected[id] + ', found ' + (actual.seats[id] ?? 0));
    }
  }
}
const ids = [1, 2, 3, 4, 5];

// Full fixture: party 5 sits exactly on the 5% inclusive threshold and qualifies.
const fullVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000, 5: 5000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniformTallies(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 200, 'expected totalSeats 200, found ' + fullResult.totalSeats);
assert(fullResult.groups.length === 14, 'expected 14 group allocations');
assert(fullResult.districts.length === 14, 'expected 14 district results');
assertGroupReference('full 5% fixture', fullResult, fullVotes, ids);
assert((fullResult.seatsByParty['5'] ?? 0) > 0, 'party at exactly 5% must qualify');
assert(sumSeats(fullResult.seatsByParty) === 200, 'full fixture must sum to 200 seats');
assert(JSON.stringify(fullResult) === JSON.stringify(
  allocateDistrictSeats('district-pr', config, uniformTallies(fullVotes), ids)),
  'allocation must be deterministic');

// 4.9% party is excluded nationally before regional D'Hondt.
const belowVotes = { 1: 42100, 2: 28000, 3: 15000, 4: 10000, 5: 4900 };
const belowResult = allocateDistrictSeats('district-pr', config, uniformTallies(belowVotes), ids);
assert((belowResult.seatsByParty['5'] ?? 0) === 0, 'party at 4.9% must win no seats');
assertGroupReference('below 5% fixture', belowResult, belowVotes, [1, 2, 3, 4]);
assert(sumSeats(belowResult.seatsByParty) === 200, 'below-threshold fixture still allocates all 200 seats');

// Coalition lists face the 8% threshold only when metadata marks them.
const coalitionVotes = { 1: 42100, 2: 25000, 3: 24000, 4: 6000, 5: 2900 };
const coalitionMeta = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }, { id: 5 }];
const coalitionResult = allocateDistrictSeats('district-pr', config, uniformTallies(coalitionVotes), coalitionMeta);
assert((coalitionResult.seatsByParty['4'] ?? 0) === 0, 'coalition-like list at 6% must fail the 8% threshold');
assert((coalitionResult.seatsByParty['5'] ?? 0) === 0, 'party at 2.9% must fail the 5% threshold');
assertGroupReference('coalition 8% fixture', coalitionResult, coalitionVotes, [1, 2, 3]);
assert(sumSeats(coalitionResult.seatsByParty) === 200, 'coalition fixture must allocate all 200 seats');
const numericOnly = allocateDistrictSeats('district-pr', config, uniformTallies(coalitionVotes), ids);
assert((numericOnly.seatsByParty['4'] ?? 0) > 0,
  'numeric candidate IDs should use the 5% party threshold and award party 4 seats');
assert(JSON.stringify(coalitionResult.seatsByParty) !== JSON.stringify(numericOnly.seatsByParty),
  'coalition metadata must change the outcome');
// Exact 8% coalition boundary is inclusive; 7.9% fails.
const coalitionExact = allocateDistrictSeats('district-pr', config,
  uniformTallies({ 1: 42000, 2: 28000, 3: 22000, 4: 8000 }),
  [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }]);
assert((coalitionExact.seatsByParty['4'] ?? 0) > 0, 'coalition at exactly 8% must qualify');
const coalitionShort = allocateDistrictSeats('district-pr', config,
  uniformTallies({ 1: 42100, 2: 28000, 3: 22000, 4: 7900 }),
  [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }]);
assert((coalitionShort.seatsByParty['4'] ?? 0) === 0, 'coalition at 7.9% must fail');
assert(sumSeats(coalitionExact.seatsByParty) === 200 && sumSeats(coalitionShort.seatsByParty) === 200,
  'coalition boundary fixtures must sum to 200');

// Threshold is national: 20% in one region but ~2.4% nationwide still wins nothing.
const concentrated = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { 1: 40000, 2: 30000, 3: 10000, 4: 20000 }
    : { 1: 49000, 2: 40000, 3: 10000, 4: 1000 },
}));
const concentratedResult = allocateDistrictSeats('district-pr', config, concentrated, [1, 2, 3, 4]);
assert((concentratedResult.seatsByParty['4'] ?? 0) === 0,
  'a party below 5% nationally must win no seats even with 20% in one region');
assert(sumSeats(concentratedResult.seatsByParty) === 200, 'national threshold fixture must total 200');
const noThresholdConfig = { ...config, thresholds: undefined };
const unthresholded = allocateDistrictSeats('district-pr', noThresholdConfig, concentrated, [1, 2, 3, 4]);
assert((unthresholded.seatsByParty['4'] ?? 0) > 0,
  'without thresholds the concentrated 20% party should win seats');

// D'Hondt differs from Sainte-Laguë on a separating fixture.
const smallVotes = { 1: 42000, 2: 28000, 3: 17000, 4: 10000, 5: 5000 };
const methodConfig = {
  ...config,
  thresholds: undefined,
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [
    { id: 'a', name: 'A', districtIds: ['a'], seats: 7, allocation: 'd-hondt' },
    { id: 'b', name: 'B', districtIds: ['b'], seats: 7, allocation: 'sainte-lague' },
  ],
};
const methodResult = allocateDistrictSeats('district-pr', methodConfig, [
  { districtId: 'a', votes: smallVotes },
  { districtId: 'b', votes: smallVotes },
], ids);
const dHondtSeats = methodResult.groups.find(group => group.groupId === 'a').seats;
const sainteLagueSeats = methodResult.groups.find(group => group.groupId === 'b').seats;
assert(JSON.stringify(dHondtSeats) !== JSON.stringify(sainteLagueSeats),
  'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((dHondtSeats['1'] ?? 0) > (sainteLagueSeats['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë');

// Zero-vote guard: all districts empty -> 200-seat chamber, zero seats awarded.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(zeroResult.totalSeats === 200, 'configured chamber size should remain 200');
assert(zeroResult.groups.length === 14, 'zero-vote run should still report 14 groups');
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.groups.every(group => sumSeats(group.seats) === 0), 'zero-vote groups must award no seats');
// One empty region awards no seats there; the other regions still allocate theirs.
const partialTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? {} : { ...fullVotes },
}));
const partialResult = allocateDistrictSeats('district-pr', config, partialTallies, ids);
const firstGroupResult = partialResult.groups.find(group => group.groupId === config.groups[0].id);
assert(sumSeats(firstGroupResult.seats) === 0, 'empty region must award no seats');
assert(sumSeats(partialResult.seatsByParty) === 200 - config.groups[0].seats,
  'partial zero-vote fixture should allocate seats only in non-empty regions');

// 4. Mandate helpers and majority boundary.
const partyName = id => 'Party ' + id;
const fixturePolls = ids.map(id => ({
  candidate: {
    id, name: 'Leader ' + id, party: partyName(id), colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 2,
  },
  votes: fullVotes[id],
  percentage: fullVotes[id] / 1000,
  seats: fullResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 200 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)])
  - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by seat totals');
const majorityPolls = [
  { candidate: { id: 1, name: 'A', party: 'A', colour: '#111111', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes: 1, percentage: 1, seats: 101 },
  { candidate: { id: 2, name: 'B', party: 'B', colour: '#222222', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes: 1, percentage: 1, seats: 99 },
];
assert(mandateShareForParties(majorityPolls, ['A']) > MAJORITY_THRESHOLD,
  '101 of 200 seats should be a strict majority');
const exactlyHalfPolls = majorityPolls.map((row, index) => ({
  ...row, seats: index === 0 ? 100 : 100,
}));
assert(mandateShareForParties(exactlyHalfPolls, ['A']) === MAJORITY_THRESHOLD,
  '100 of 200 seats should equal the 50% threshold, not exceed it');

// 5. Atlas model reflects 14 regions, 200 seats, 101 majority and threshold copy.
const atlasCandidates = ids.map(id => ({
  id, name: 'Leader ' + id, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false, coalition: id === 4,
}));
const atlasState = {
  country: 'CZECHIA',
  countryData: {
    pop: czechiaCountry.pop, scale: czechiaCountry.scale, vals: czechiaCountry.vals,
    headOfGovernmentTitle: czechiaCountry.headOfGovernmentTitle,
  },
  candidates: atlasCandidates,
  pollResults: ids.map(id => ({
    candidate: atlasCandidates.find(candidate => candidate.id === id),
    votes: coalitionVotes[id],
    percentage: coalitionVotes[id] / 1000,
    seats: coalitionResult.seatsByParty[String(id)] ?? 0,
  })),
  districtResults: coalitionResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Czechia district results');
assert(atlas.totalSeats === 200 && atlas.majoritySeats === 101, 'Atlas majority should be 101 of 200');
assert(atlas.districts.length === 14 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 14 regions');
assert(atlas.regions.length === 0, 'Czechia single-district regions should not duplicate aggregate regions');
assert((atlas.partyMap.get('4')?.seats ?? -1) === 0, 'Atlas should show zero seats for below-threshold coalition');
assert(atlas.thresholdSummary && /5%/.test(atlas.thresholdSummary) && /8%/.test(atlas.thresholdSummary),
  'Atlas threshold summary should mention 5%/8%, got: ' + atlas.thresholdSummary);
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// 6. Save normalization round-trip and corruption/unsupported-mode handling.
const saveVotes = { 1: 50000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const saveResult = allocateDistrictSeats('district-pr', config, uniformTallies(saveVotes), [1, 2, 3]);
const rawSave = {
  country: 'CZECHIA', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: {
    vals: czechiaCountry.vals, pop: czechiaCountry.pop, scale: czechiaCountry.scale,
    headOfGovernmentTitle: czechiaCountry.headOfGovernmentTitle,
  },
  candidates: [
    { id: 1, party: 'ANO 2011', name: 'Andrej Babiš', colour: '#6a57b3', vals: [0, 0, 0, 0, 0, 0, 0] },
    { id: 2, party: 'SPOLU', name: 'Petr Fiala', colour: '#5469a6', vals: [0, 0, 0, 0, 0, 0, 0], coalition: true },
    { id: 3, party: 'Piráti', name: 'Ivan Bartoš', colour: '#676b75', vals: [0, 0, 0, 0, 0, 0, 0], coalition: 'yes' },
  ],
  playerCandidate: {
    id: 1, party: 'ANO 2011', name: 'Andrej Babiš', colour: '#6a57b3', vals: [0, 0, 0, 0, 0, 0, 0],
  },
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: saveResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Czechia district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Czechia electoral mode must survive normalization');
assert(normalized.districtResults?.totalSeats === 200
  && normalized.districtResults?.districts.length === 14
  && normalized.districtResults?.groups.length === 14,
  'Czechia district results should round-trip 14 regions and 200 seats');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(saveResult.seatsByParty),
  'Czechia seatsByParty must survive save round-trip');
assert(normalized.candidates.find(candidate => candidate.id === 2)?.coalition === true,
  'coalition flag should survive save normalization');
assert(normalized.candidates.find(candidate => candidate.id === 3)?.coalition === undefined,
  'malformed coalition flag should be stripped during save normalization');
assert(setupPartyFromCandidate(normalized.candidates.find(candidate => candidate.id === 2)).coalition === true,
  'setupPartyFromCandidate should preserve the coalition flag');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...saveResult, totalSeats: 199 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'inconsistent totalSeats should drop districtResults during save normalization');
const retiredModeSave = structuredClone(rawSave);
retiredModeSave.electoralSystem = { mode: 'district-fptp' };
retiredModeSave.districtResults = undefined;
assert(normalizeGameState(retiredModeSave)?.electoralSystem?.mode === 'national-pr',
  'unsupported FPTP mode should fall back to national-pr');

// 7. Presidential election mode: two-round national vote with the 14 regions
//    used as a local projection/map/reveal reporting layer only.
assert(supportsPresidentialCampaign('CZECHIA'), 'Czechia should offer the presidential campaign type');
assert(presidentialSystemForCountry('CZECHIA') === 'two-round', 'Czechia presidential system should be two-round');
assert(presidentialSystemLabel('CZECHIA') === 'Two-round national vote', 'Czechia presidential system label mismatch');
assert(presidentialCampaignSummary('CZECHIA') === 'Two-round national vote', 'Czechia presidential summary mismatch');
assert(/two-round national vote/i.test(presidentialCampaignCardDescription('CZECHIA')),
  'Czechia presidential card description should mention the two-round national vote');
const czechiaPresidentialExplainer = presidentialCampaignExplainer('CZECHIA');
assert(/more than 50%/.test(czechiaPresidentialExplainer) && /second round/.test(czechiaPresidentialExplainer),
  'Czechia presidential explainer should describe the 50% threshold and runoff');
assert(/single nationwide electoral district/.test(czechiaPresidentialExplainer)
  && /14 regions/.test(czechiaPresidentialExplainer)
  && /do not elect the president/.test(czechiaPresidentialExplainer),
  'Czechia presidential explainer should describe the nationwide district and 14-region reporting layer');
const czechiaCandidateExplainer = presidentialCandidateExplainer('CZECHIA');
assert(/more than 50%/.test(czechiaCandidateExplainer) && /runoff/.test(czechiaCandidateExplainer)
  && /14 days later/.test(czechiaCandidateExplainer),
  'Czechia candidate explainer should describe the majority rule and runoff timing');
assert(config.presidentialUnit === 'district',
  'Czechia presidentialUnit should be district, found ' + JSON.stringify(config.presidentialUnit));
assert(config.presidentialUnitLabels?.one === 'region' && config.presidentialUnitLabels?.many === 'regions',
  'Czechia presidentialUnitLabels should be region/regions, found ' + JSON.stringify(config.presidentialUnitLabels));

const czechiaAllPresets = JSON.parse(
  readFileSync(path.join(VERIFY_ROOT, 'public/data/parties.json'), 'utf8')).CZECHIA ?? [];
assert(czechiaAllPresets.length === 8, 'Czechia expanded roster should have eight parties');
const czechiaPresidentialPresets = czechiaAllPresets.slice(0, 5);

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCzechiaCandidates() {
  return czechiaPresidentialPresets.map((party, index) => createCandidate(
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

const czechiaPresidentialWeights = presidentialRegionWeights('CZECHIA');
assert(czechiaPresidentialWeights, 'Czechia presidential region weights should resolve');
const czechiaWeightKeys = Object.keys(czechiaPresidentialWeights);
assert(czechiaWeightKeys.length === 14,
  'Czechia presidential weights should cover 14 regions, found ' + czechiaWeightKeys.length);
assert(czechiaWeightKeys.every(key => districtIds.has(key)),
  'Czechia presidential weights should use the 14 district/region ids');
const czechiaWeightSum = czechiaWeightKeys.reduce(
  (sum, key) => sum + czechiaPresidentialWeights[key], 0);
assert(Math.abs(czechiaWeightSum - 1) < 1e-9,
  'Czechia presidential weights should sum to 1, got ' + czechiaWeightSum);
for (const key of czechiaWeightKeys) {
  const expected = EXPECTED_WEIGHTS[key] / 8253316;
  assert(Math.abs(czechiaPresidentialWeights[key] - expected) < 1e-12,
    key + ' presidential weight should be its share of 2025 registered voters');
}

const czechiaFixtureParties = czechiaPresidentialPresets.map(party => party.party);
const czechiaBlocProfiles = [
  [40, 30, 15, 9, 6],
  [25, 38, 12, 15, 10],
  [32, 24, 22, 10, 12],
];
const czechiaFixtureBlocStats = (czechiaCountry.blocs ?? []).map((bloc, index) => {
  const profile = czechiaBlocProfiles[index % czechiaBlocProfiles.length];
  const percentages = Object.fromEntries(
    czechiaFixtureParties.map((party, partyIndex) => [party, profile[partyIndex]]),
  );
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: czechiaFixtureParties[0],
    leadingPercentage: profile[0],
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function czechiaSharesToPollResults(candidates, shares) {
  return shares.map((percentage, index) => ({
    candidate: candidates[index],
    votes: Math.round(percentage * 10000),
    percentage,
  }));
}

function checkCzechiaPresidentialBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': region breakdown is missing');
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 14, label + ': expected 14 presidential regions, found ' + regions.length);
  assert(new Set(regions).size === 14, label + ': region keys must be unique');
  assert(regions.every(region => districtIds.has(region)),
    label + ': every region key must match a district id');
  assert(regions.every(region => breakdown.shares[region]),
    label + ': every declared region needs shares');
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': regional share profiles should differ by region');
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
      aggregated += (czechiaPresidentialWeights[region] ?? 0)
        * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      label + ': ' + row.party + ' weighted regional average ' + aggregated.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 14, label + ': map units should yield 14 regions, found ' + units.length);
  assert(units.every(unit => districtIds.has(unit.key)),
    label + ': map unit keys should be district ids');
  assert(units.every(unit => unit.name === districtById.get(unit.key)?.name),
    label + ': map unit names should be official region names');
  assert(units.every(unit => unit.electoralVotes === undefined),
    label + ': Czech regions are not an electoral college');
  assert(new Set(units.map(unit => unit.name)).size === 14,
    label + ': map unit names should be unique');
}

// 7a. First-round majority fixture: strictly more than 50% wins outright, no runoff.
const czechiaMajorityCandidates = makeCzechiaCandidates();
const czechiaMajorityPollResults = czechiaSharesToPollResults(czechiaMajorityCandidates, [52, 24, 12, 7, 5]);
const czechiaMajorityRows = toPresidentialResultRows(czechiaMajorityPollResults);
const czechiaMajorityProjection = projectPresidentialRegions(
  'CZECHIA',
  czechiaFixtureBlocStats,
  czechiaMajorityRows,
);
checkCzechiaPresidentialBreakdown('majority fixture projection', czechiaMajorityProjection, czechiaMajorityRows);
const czechiaMajorityFinal = finalizePresidentialElection({
  country: 'CZECHIA',
  results: czechiaMajorityPollResults,
  blocStats: czechiaFixtureBlocStats,
  votingData: [],
  countryData: czechiaCountry,
  candidates: czechiaMajorityCandidates,
  pollNumber: 1,
});
assert(czechiaMajorityFinal, 'Czechia majority fixture should finalize');
assert(czechiaMajorityFinal.system === 'two-round' && czechiaMajorityFinal.runoff === false,
  'Czechia majority fixture should record a first-round two-round win without a runoff');
assert(!czechiaMajorityFinal.secondRound,
  'Czechia majority fixture should not include a second round');
assert(czechiaMajorityFinal.winnerId === czechiaMajorityCandidates[0].id,
  'Czechia majority fixture should elect the over-50% candidate');
checkCzechiaPresidentialBreakdown('majority fixture final',
  czechiaMajorityFinal.firstRound.regions, czechiaMajorityFinal.firstRound.results);
const czechiaMajoritySummary = summarizePresidentialUnits(
  czechiaMajorityFinal.firstRound.results, czechiaMajorityFinal.firstRound.regions);
assert(czechiaMajoritySummary && czechiaMajoritySummary.byCandidate.length === 5
  && czechiaMajoritySummary.byCandidate.every(candidate => candidate.totalUnits === 14),
  'Czechia highlights should cover every candidate and 14 regions');

// 7b. Exactly 50% is not enough: it advances to a runoff with the runner-up.
seedRandom(20280114);
resetEngineState();
const czechiaSmallCountry = { ...czechiaCountry, pop: 1600, scale: 1 };
const czechiaFiftyCandidates = makeCzechiaCandidates();
const czechiaFiftyVotingData = generateVotingData(czechiaSmallCountry);
const czechiaFiftyFinal = finalizePresidentialElection({
  country: 'CZECHIA',
  results: czechiaSharesToPollResults(czechiaFiftyCandidates, [50, 30, 12, 5, 3]),
  blocStats: czechiaFixtureBlocStats,
  votingData: czechiaFiftyVotingData,
  countryData: czechiaSmallCountry,
  candidates: czechiaFiftyCandidates,
  pollNumber: 1,
});
assert(czechiaFiftyFinal && czechiaFiftyFinal.system === 'two-round'
  && czechiaFiftyFinal.runoff === true && !!czechiaFiftyFinal.secondRound,
  'exactly 50% in round one must not win outright in Czechia');
assert(czechiaFiftyFinal.finalistIds?.length === 2
  && czechiaFiftyFinal.finalistIds[0] === czechiaFiftyCandidates[0].id
  && czechiaFiftyFinal.finalistIds[1] === czechiaFiftyCandidates[1].id,
  'Czechia top two first-round candidates should advance to the runoff');
checkCzechiaPresidentialBreakdown('exact-50 fixture first round',
  czechiaFiftyFinal.firstRound.regions, czechiaFiftyFinal.firstRound.results);
checkCzechiaPresidentialBreakdown('exact-50 fixture second round',
  czechiaFiftyFinal.secondRound.regions, czechiaFiftyFinal.secondRound.results);

// 7c. Seeded full polls: first-round campaign projection matches the finalized
//     snapshot, and runoffs carry 14-region breakdowns and voter transfers.
let sawCzechiaRunoff = false;
let czechiaRunoffResult = null;
const czechiaBaseCountry = { ...czechiaCountry, pop: 1600, scale: 1 };
for (const seed of [1, 42, 98765]) {
  seedRandom(seed);
  resetEngineState();
  const seededCandidates = makeCzechiaCandidates();
  const seededVotingData = generateVotingData(czechiaBaseCountry);
  assignVoterDistricts('CZECHIA', czechiaBaseCountry);
  const seededPoll = conductPoll(
    seededVotingData, seededCandidates, 1, czechiaBaseCountry, false);
  assert(seededPoll.blocStats?.length,
    'seed ' + seed + ': poll is missing bloc statistics');
  const seededFinal = finalizePresidentialElection({
    country: 'CZECHIA',
    results: seededPoll.results,
    blocStats: seededPoll.blocStats,
    votingData: seededVotingData,
    countryData: czechiaBaseCountry,
    candidates: seededCandidates,
    pollNumber: 1,
  });
  assert(seededFinal, 'seed ' + seed + ': presidential finalize returned no result');
  assert(seededFinal.system === 'two-round',
    'seed ' + seed + ': Czechia finalize should record two-round');
  const seededFirst = seededFinal.firstRound;
  checkCzechiaPresidentialBreakdown('seed ' + seed + ' round 1',
    seededFirst.regions, seededFirst.results);
  const seededCampaignProjection = projectPresidentialRegions(
    'CZECHIA',
    seededPoll.blocStats,
    toPresidentialResultRows(seededPoll.results),
  );
  assert(JSON.stringify(seededCampaignProjection) === JSON.stringify(seededFirst.regions),
    'seed ' + seed + ': campaign regional projection differs from finalized first round');
  const firstSorted = [...seededFirst.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  if (!seededFinal.runoff) {
    assert(seededFinal.winnerId === firstSorted[0].candidateId,
      'seed ' + seed + ': first-round winner should be the national vote leader');
  } else {
    sawCzechiaRunoff = true;
    if (!czechiaRunoffResult) czechiaRunoffResult = seededFinal;
    assert(seededFinal.secondRound?.regions,
      'seed ' + seed + ': runoff regional breakdown is missing');
    checkCzechiaPresidentialBreakdown('seed ' + seed + ' round 2',
      seededFinal.secondRound.regions, seededFinal.secondRound.results);
    const secondSorted = [...seededFinal.secondRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(seededFinal.winnerId === secondSorted[0].candidateId,
      'seed ' + seed + ': runoff winner should be the runoff vote leader');
    assert(seededFinal.finalistIds?.length === 2,
      'seed ' + seed + ': runoff should record two finalists');
    const transfers = seededFinal.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': runoff transfers are missing');
    const finalists = new Set(seededFinal.finalistIds);
    const candidateIds = new Set(seededCandidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      'seed ' + seed + ': runoff transfers reference invalid candidates');
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === seededVotingData[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter');
    assert(transfers.some(entry => entry.fromCandidateId !== null
      && !finalists.has(entry.fromCandidateId) && entry.toCandidateId !== null),
      'seed ' + seed + ': eliminated first-round voters should flow into a runoff finalist');
  }
}
assert(sawCzechiaRunoff && czechiaRunoffResult,
  'expected at least one seeded Czechia sample to reach the two-round runoff');
assert(czechiaRunoffResult.secondRound?.transfers?.length > 0,
  'Czechia runoff fixture should retain voter transfers');

// 7d. Map keys, 14-region Declaration Night reveal plan and live race shares.
for (const district of config.districts) {
  assert(presidentialDistrictUnitKey(district, config) === district.id,
    district.id + ' should be its own presidential unit');
  assert(presidentialMapUnitKey(district, czechiaMajorityFinal.firstRound.regions, config) === district.id,
    district.id + ' should map to its region in the presidential breakdown');
}
assert(presidentialMapUnitLabel(config, 'praha') === 'Hlavní město Praha',
  'Czechia presidential map labels should use the official region name');
const czechiaMajorityPlan = buildPresidentialRevealPlan(config, czechiaMajorityFinal.firstRound.regions);
assert(czechiaMajorityPlan && czechiaMajorityPlan.steps.length === 14,
  'expected a 14-step Czechia Declaration Night plan, found '
  + (czechiaMajorityPlan?.steps.length ?? 0));
assert(czechiaMajorityPlan.regionOrder.length === 14
  && new Set(czechiaMajorityPlan.regionOrder).size === 14,
  'Declaration Night should declare all 14 regions exactly once');
assert(czechiaMajorityPlan.regionOrder.every(region => region in czechiaMajorityFinal.firstRound.regions.leaders),
  'Declaration Night order should use region keys');
assert(czechiaMajorityPlan.steps.every((step, index) =>
  index === 0 || step.atMs > czechiaMajorityPlan.steps[index - 1].atMs),
  'Declaration Night step times should increase');
assert(czechiaMajorityPlan.totalMs === czechiaMajorityPlan.steps[13].atMs
  && czechiaMajorityPlan.lastRegion === czechiaMajorityPlan.steps[13].region,
  'Declaration Night total duration and last region should match the final step');
const czechiaRunoffPlan = buildPresidentialRevealPlan(config, czechiaRunoffResult.secondRound.regions);
assert(czechiaRunoffPlan && czechiaRunoffPlan.steps.length === 14
  && new Set(czechiaRunoffPlan.regionOrder).size === 14,
  'runoff Declaration Night plan should also have 14 region steps');
assert(presidentialRevealKey(
  { country: 'CZECHIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  czechiaMajorityFinal,
) !== presidentialRevealKey(
  { country: 'CZECHIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  czechiaRunoffResult,
), 'Czechia reveal fingerprints should distinguish results');
const czechiaDeclaredRace = presidentialDeclaredShares(
  czechiaRunoffResult.secondRound.regions,
  czechiaRunoffPlan.regionOrder,
  czechiaPresidentialWeights,
);
for (const row of czechiaRunoffResult.secondRound.results) {
  assert(Math.abs((czechiaDeclaredRace[row.candidateId] ?? 0) - row.percentage) < 0.05,
    'Czechia fully declared share for ' + row.leader + ' should converge to national share');
}

// 7e. Presidential snapshot save round-trip and legacy system default.
const czechiaPresidentialSave = {
  country: 'CZECHIA',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: {
    vals: czechiaCountry.vals,
    pop: czechiaCountry.pop,
    scale: czechiaCountry.scale,
    headOfGovernmentTitle: czechiaCountry.headOfGovernmentTitle ?? 'Prime Minister',
  },
  candidates: czechiaPresidentialPresets.map((party, index) => ({
    id: index + 1,
    party: party.party,
    name: party.name,
    colour: party.colour,
    vals: [
      party.prog_cons, party.nat_glob, party.env_eco, party.soc_cap,
      party.pac_mil, party.auth_ana, party.rel_sec,
    ],
    is_player: index === 0,
  })),
  playerCandidate: {
    id: 1,
    party: czechiaPresidentialPresets[0].party,
    name: czechiaPresidentialPresets[0].name,
    colour: czechiaPresidentialPresets[0].colour,
    vals: [
      czechiaPresidentialPresets[0].prog_cons, czechiaPresidentialPresets[0].nat_glob,
      czechiaPresidentialPresets[0].env_eco, czechiaPresidentialPresets[0].soc_cap,
      czechiaPresidentialPresets[0].pac_mil, czechiaPresidentialPresets[0].auth_ana,
      czechiaPresidentialPresets[0].rel_sec,
    ],
    is_player: true,
  },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: saveResult,
  presidential: czechiaRunoffResult,
  presidentialWithdrawals: [{
    candidateId: 3,
    party: czechiaPresidentialPresets[2].party,
    leader: czechiaPresidentialPresets[2].name,
    colour: czechiaPresidentialPresets[2].colour,
    week: 2,
    voteShare: 4.2,
    endorsement: {
      candidateId: 1,
      party: czechiaPresidentialPresets[0].party,
      leader: czechiaPresidentialPresets[0].name,
    },
  }],
};
const czechiaPresidentialNormalized = normalizeGameState(JSON.parse(JSON.stringify(czechiaPresidentialSave)));
assert(czechiaPresidentialNormalized, 'Czechia presidential snapshot should normalize');
assert(czechiaPresidentialNormalized.campaignType === 'presidential',
  'Czechia presidential campaign type should survive save normalization');
assert(czechiaPresidentialNormalized.electoralSystem?.mode === 'national-pr',
  'Czechia presidential save must force national-pr');
assert(czechiaPresidentialNormalized.districtResults === undefined,
  'Czechia presidential save must clear district results');
assert(czechiaPresidentialNormalized.presidential?.system === 'two-round',
  'Czechia presidential system should round-trip');
assert(czechiaPresidentialNormalized.presidential?.runoff === true
  && !!czechiaPresidentialNormalized.presidential.secondRound,
  'Czechia runoff round should round-trip');
assert(czechiaPresidentialNormalized.presidential?.winnerId === czechiaRunoffResult.winnerId,
  'Czechia presidential winner should round-trip');
assert(czechiaPresidentialNormalized.presidential?.finalistIds?.length === 2,
  'Czechia finalist ids should round-trip');
assert(Object.keys(czechiaPresidentialNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 14,
  'Czechia first-round 14-region breakdown should round-trip');
assert(Object.keys(czechiaPresidentialNormalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 14,
  'Czechia runoff 14-region breakdown should round-trip');
assert(JSON.stringify(czechiaPresidentialNormalized.presidential?.firstRound.regions)
  === JSON.stringify(czechiaRunoffResult.firstRound.regions),
  'Czechia presidential first-round region shares should survive unchanged');
assert(JSON.stringify(czechiaPresidentialNormalized.presidential?.secondRound?.regions)
  === JSON.stringify(czechiaRunoffResult.secondRound.regions),
  'Czechia presidential runoff region shares should survive unchanged');
assert(czechiaPresidentialNormalized.presidential?.firstRound.regions?.shares.praha !== undefined,
  'Czechia snapshot should retain named region shares');
assert(czechiaPresidentialNormalized.presidentialWithdrawals?.length === 1
  && czechiaPresidentialNormalized.presidentialWithdrawals[0].endorsement?.candidateId === 1,
  'Czechia presidential withdrawals and endorsements should round-trip');
const legacyCzechiaPresidentialSave = structuredClone(czechiaPresidentialSave);
delete legacyCzechiaPresidentialSave.presidential.system;
const legacyCzechiaNormalized = normalizeGameState(legacyCzechiaPresidentialSave);
assert(legacyCzechiaNormalized?.presidential?.system === 'two-round',
  'Legacy Czechia presidential snapshots without system should default to two-round');

console.log('Czechia district verification');
console.log('  ' + config.districts.length + ' regions · ' + config.groups.length
  + ' D’Hondt-approximation groups · ' + totalSeats + ' Chamber seats · 5% party / 8% coalition thresholds');
console.log('  Official 2025 §48 apportionment verified: Praha 23 · Středočeský 27 · Jihomoravský 24 · Moravskoslezský 22');
console.log('  Official 2025 two-scrutiny Imperiali reference reproduced: ANO 80 · SPOLU 52 · STAN 22 · Piráti 18 · SPD 15 · Motoristé 13');
console.log('  Full fixture (200 seats): ' + ids.map(id => 'party ' + id + ' ' + (fullResult.seatsByParty[String(id)] ?? 0)).join(' · '));
console.log('  Threshold fixtures: exact 5% and 8% qualify; 4.9% and 7.9% excluded; coalition metadata changes allocation');
console.log('  Atlas: 14 regions / 200 seats / 101 majority; save round-trip preserves coalition flags.');
console.log('  Presidential: two-round national vote over 14 regional projection units; >50% wins round one, exact 50% goes to runoff.');
console.log('  Presidential fixture: 14-region shares sum to 100, weighted average matches national, 14-step reveal and save round-trip pass.');
console.log('Assertions passed: 14 regions, 200 seats, official 2025 data, D’Hondt thresholds, upright map, save normalization, presidential mode.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'czechia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-czechia-districts.ts');
  const bundle = path.join(tempDir, 'verify-czechia-districts.mjs');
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
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CZECHIA_VERIFY_ROOT: root },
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
