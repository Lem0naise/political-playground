#!/usr/bin/env node
// Deterministic verification for the ARGENTINA Chamber of Deputies map:
// 257 seats across 24 districts (23 provinces + CABA), Ley 22.847 apportionment,
// D'Hondt per district with the 3%-of-roll threshold approximated as 3% of valid
// votes, CNE 2025 electorate weights, mapped 2025 bloc profiles, map orientation,
// mandate helpers, Atlas model and save normalization.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Argentina district verification failed: ${message}`);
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
  thresholdPercentLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const root = process.env.ARGENTINA_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const parties = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));

// Official Ley 22.847 apportionment (1980 census; Tierra del Fuego 5 seats
// after Ley 23.775). 24 districts, 257 seats.
const EXPECTED_SEATS = {
  'caba': 25,
  'buenos-aires': 70,
  'catamarca': 5,
  'chaco': 7,
  'chubut': 5,
  'cordoba': 18,
  'corrientes': 7,
  'entre-rios': 9,
  'formosa': 5,
  'jujuy': 6,
  'la-pampa': 5,
  'la-rioja': 5,
  'mendoza': 10,
  'misiones': 7,
  'neuquen': 5,
  'rio-negro': 5,
  'salta': 7,
  'san-juan': 6,
  'san-luis': 5,
  'santa-cruz': 5,
  'santa-fe': 19,
  'santiago-del-estero': 7,
  'tucuman': 9,
  'tierra-del-fuego': 5,
};
const BLOC_IDS = [
  'libertarian_youth_core',
  'hardline_peronist_resistance',
  'institutional_center_right',
  'provincial_stability_seekers',
  'squeezed_informal_workers',
];
const countryBlocs = (countries.ARGENTINA?.blocs ?? []).map(bloc => bloc.id);
assert(JSON.stringify(countryBlocs) === JSON.stringify(BLOC_IDS),
  'Argentina reference blocs must match public/data/countries.json');
assert(Array.isArray(parties.ARGENTINA) && parties.ARGENTINA.length === 4,
  'Argentina roster should remain the four-party list');

assert(Object.keys(EXPECTED_SEATS).length === 24, 'reference seat table must cover 24 districts');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 257,
  'reference seats must sum to 257');

// 1. Map, apportionment and metadata.
const config = getCountryDistricts('ARGENTINA');
assert(config, 'ARGENTINA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Argentina should use an admin mapKind (provincial boundaries, not dedicated electoral geometry)');
assert(config.districts.length === 24, 'expected 24 districts, found ' + config.districts.length);
assert(config.groups.length === 24, 'expected 24 seat groups, found ' + config.groups.length);
assert(config.thresholds === undefined, 'Argentina must use per-district thresholds, not country-level thresholds');
assert(!config.nationalList, 'Argentina is 24 district groups, not a national list');
assert(typeof config.source?.source === 'string'
  && /geoBoundaries/.test(config.source.source)
  && /Ley 22\\.847/.test(config.source.source)
  && /Cámara Nacional Electoral/.test(config.source.source)
  && /DINE/.test(config.source.source),
  'source attribution should credit geoBoundaries, Ley 22.847, CNE and DINE');
assert(/Creative Commons Attribution 2\\.5/.test(config.source?.license ?? ''),
  'source licence should record CC BY 2.5');
assert(/D.Hondt/.test(config.source?.note ?? '')
  && /3%/.test(config.source?.note ?? '')
  && /approximat/i.test(config.source?.note ?? '')
  && /heuristic/i.test(config.source?.note ?? ''),
  'source note should document D’Hondt, the 3% threshold approximation and the bloc heuristic');

const districtIds = new Set();
const districtById = new Map();
let totalElectorate = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, 'unexpected district id ' + district.id);
  assert(district.nation === 'Argentina', district.id + ' nation should be Argentina');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]),
    district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M')
    && district.path.endsWith('Z') && district.path.length > 20,
    district.id + ' has invalid SVG path');
  assert(Number.isFinite(district.weight) && district.weight > 0,
    district.id + ' has invalid electorate weight');
  totalElectorate += district.weight;
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all five Argentina blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, district.id + ' bloc shares sum to ' + blocSum);
}
assert(totalElectorate === 35987634,
  'official CNE 2025 district electorates should total 35,987,634, found ' + totalElectorate);
assert(districtById.get('buenos-aires').weight === 13353974
  && districtById.get('caba').weight === 2520249
  && districtById.get('tierra-del-fuego').weight === 153120,
  'key CNE 2025 electorate weights mismatch');
assert(districtById.get('buenos-aires').weight > districtById.get('caba').weight
  && districtById.get('caba').weight > districtById.get('tierra-del-fuego').weight,
  'electorate weights are out of order');

const groupIds = new Set();
const seatById = new Map();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.id in EXPECTED_SEATS, 'unexpected group id ' + group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    'group ' + group.id + ' must map exactly one district');
  const district = districtById.get(group.id);
  assert(district && group.name === district.name, 'group ' + group.id + ' name should match district');
  assert(group.seats === EXPECTED_SEATS[group.id],
    group.id + ': expected ' + EXPECTED_SEATS[group.id] + ' seats, found ' + group.seats);
  assert(group.allocation === 'd-hondt', group.id + ' should use D’Hondt');
  assert(group.threshold === 3, group.id + ' should use the 3% threshold approximation, found ' + group.threshold);
  seatById.set(group.id, group.seats);
  totalSeats += group.seats;
}
assert(totalSeats === 257, 'expected 257 Chamber seats, found ' + totalSeats);
assert(seatById.get('buenos-aires') === 70 && seatById.get('caba') === 25
  && seatById.get('cordoba') === 18 && seatById.get('santa-fe') === 19
  && seatById.get('tierra-del-fuego') === 5, 'key Ley 22.847 apportionment values mismatch');
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');

// Modes, copy and labels.
assert(JSON.stringify(availableElectionModes('ARGENTINA')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected Argentina modes ' + JSON.stringify(availableElectionModes('ARGENTINA')));
assert(!availableElectionModes('ARGENTINA').includes('district-fptp'), 'Argentina should not offer FPTP');
assert(!isNationalListMode('ARGENTINA', 'district-pr'), 'Argentina is 24 district groups, not one national list');
assert(districtSeatCount('ARGENTINA', 'district-pr') === 257, 'districtSeatCount for Argentina should be 257');
assert(electionModeLabel('ARGENTINA', 'district-pr') === 'Chamber of Deputies', 'Argentina mode label override missing');
const description = electionModeDescription('ARGENTINA', 'district-pr');
assert(/D.Hondt/.test(description), 'mode description should mention D’Hondt');
assert(/3%/.test(description) && /roll/.test(description), 'mode description should mention the 3% district roll threshold');
assert(/129/.test(description), 'mode description should mention the 129-seat majority');
assert(/approximat/i.test(description), 'mode description should state the roll-threshold approximation');
assert(/24/.test(description) && /provinces/.test(description) && /Autonomous City/.test(description),
  'mode description should describe the 24 districts');
const summary = modeSummary('ARGENTINA', 'district-pr');
assert(/257 seats/.test(summary) && /24 districts/.test(summary) && /D.Hondt/.test(summary)
  && /3% threshold/.test(summary), 'unexpected Argentina summary: ' + summary);
assert(thresholdPercentLabel(3) === '3%', 'threshold label mismatch');
assert(allocationMethodLabel('d-hondt') === 'D’Hondt', 'allocation method label mismatch');

// North must be up (lower SVG y = further north) and west left.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['jujuy', 'tierra-del-fuego'],
  ['salta', 'santa-cruz'],
  ['mendoza', 'chubut'],
  ['cordoba', 'santa-cruz'],
  ['santa-fe', 'tierra-del-fuego'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['mendoza', 'buenos-aires'],
  ['neuquen', 'rio-negro'],
  ['la-rioja', 'santa-fe'],
  ['jujuy', 'misiones'],
  ['santa-cruz', 'tierra-del-fuego'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored: ' + west + ' should be left of ' + east);
}
assert(Math.abs(labelOf('caba')[0] - labelOf('buenos-aires')[0]) < 100
  && Math.abs(labelOf('caba')[1] - labelOf('buenos-aires')[1]) < 100,
  'CABA label should sit near Buenos Aires on the map');
assert(labelOf('caba')[0] !== labelOf('buenos-aires')[0]
  || labelOf('caba')[1] !== labelOf('buenos-aires')[1],
  'CABA and Buenos Aires labels must not overlap exactly');

// Independent D'Hondt reference with inclusive threshold on group valid votes.
function referenceDHondt(votes, ids, seats, threshold = 0) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const eligible = threshold > 0 && total > 0
    ? positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-12)
    : positive;
  const candidates = eligible.length ? eligible : positive;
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

const ids = [1, 2, 3, 4, 5];
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));

// 2. Full 257-seat fixture against the independent per-district D'Hondt reference.
const fullVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 257, 'expected totalSeats 257, found ' + fullResult.totalSeats);
assert(fullResult.groups.length === 24, 'expected 24 group allocations, found ' + fullResult.groups.length);
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceDHondt(fullVotes, ids, group.seats, 3);
  const actual = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actual, 'missing group result ' + group.id);
  assert(sumSeats(actual.seats) === group.seats,
    group.id + ' seat total mismatch: ' + sumSeats(actual.seats));
  for (const id of ids) {
    assert((actual.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)]
        + ' D’Hondt seats, found ' + (actual.seats[String(id)] ?? 0));
    fullExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    'party ' + id + ' national seat total mismatch');
}
assert(sumSeats(fullResult.seatsByParty) === 257, 'full fixture seat totals must sum to 257');
assert((fullResult.seatsByParty['5'] ?? 0) > 0, 'party exactly on 3% must qualify');
assert((fullResult.seatsByParty['1'] ?? 0) > (fullResult.seatsByParty['2'] ?? 0)
  && (fullResult.seatsByParty['2'] ?? 0) > (fullResult.seatsByParty['3'] ?? 0),
  'D’Hondt ordering looks wrong');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// 3. Per-district threshold, not national pooling: 2.9% in Buenos Aires gets
// no seats there, a 25% result in Córdoba keeps the list eligible there, and
// the list's pooled national vote exceeds 3% so a national threshold would
// have qualified it in Buenos Aires; a control without threshold awards seats
// to the 2.9% list in Buenos Aires.
const belowBuenosAires = { ...fullVotes, 1: 40100, 5: 2900 };
const highCordoba = { 1: 30000, 2: 20000, 3: 15000, 4: 10000, 5: 25000 };
const belowTallies = uniform(fullVotes).map(entry => {
  if (entry.districtId === 'buenos-aires') return { districtId: entry.districtId, votes: { ...belowBuenosAires } };
  if (entry.districtId === 'cordoba') return { districtId: entry.districtId, votes: { ...highCordoba } };
  return entry;
});
const pooledVotes = belowTallies.reduce((sum, entry) =>
  sum + Object.values(entry.votes).reduce((entrySum, value) => entrySum + value, 0), 0);
const pooledParty5 = belowTallies.reduce((sum, entry) => sum + (entry.votes['5'] ?? 0), 0);
assert(pooledParty5 / pooledVotes * 100 > 3,
  'fixture should put the list above 3% nationally to prove the threshold is district-level');
const belowResult = allocateDistrictSeats('district-pr', config, belowTallies, ids);
assert((belowResult.groups.find(entry => entry.groupId === 'buenos-aires')?.seats['5'] ?? 0) === 0,
  '2.9% list must win no seats in Buenos Aires under the 3% threshold');
const cabaBelow = belowResult.groups.find(entry => entry.groupId === 'caba');
const cabaExpected = referenceDHondt(fullVotes, ids, seatById.get('caba'), 3);
for (const id of ids) {
  assert((cabaBelow?.seats[String(id)] ?? 0) === cabaExpected[String(id)],
    'CABA must match the thresholded D’Hondt reference at exactly 3% for party ' + id);
}
assert((belowResult.groups.find(entry => entry.groupId === 'cordoba')?.seats['5'] ?? 0) > 0,
  'the list at 25% in Córdoba must still win seats there');
assert((belowResult.seatsByParty['5'] ?? 0) > 0,
  'threshold is per district: a 2.9% district does not remove the list elsewhere');
assert(sumSeats(belowResult.seatsByParty) === 257, 'below-threshold fixture must still fill 257 seats');
const noThresholdConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, threshold: undefined })),
};
const controlResult = allocateDistrictSeats('district-pr', noThresholdConfig, belowTallies, ids);
assert((controlResult.groups.find(entry => entry.groupId === 'buenos-aires')?.seats['5'] ?? 0) > 0,
  'without a threshold the 2.9% list should win seats in Buenos Aires (proves the filter)');
assert((controlResult.seatsByParty['5'] ?? 0) > (belowResult.seatsByParty['5'] ?? 0),
  'threshold should reduce the list’s total seats');
const allBelowVotes = { ...fullVotes, 1: 40100, 5: 2900 };
const allBelow = allocateDistrictSeats('district-pr', config, uniform(allBelowVotes), ids);
assert((allBelow.seatsByParty['5'] ?? 0) === 0, 'a party below 3% in every district must win no seats');
assert(sumSeats(allBelow.seatsByParty) === 257, 'all-below fixture must still allocate 257 seats');

// 4. D'Hondt versus Sainte-Laguë on a fixture that separates the methods.
const smallVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 };
const sainteLagueConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, allocation: 'sainte-lague' })),
};
const smallDHondt = allocateDistrictSeats('district-pr', config, uniform(smallVotes), ids);
const smallSainteLague = allocateDistrictSeats('district-pr', sainteLagueConfig, uniform(smallVotes), ids);
assert(JSON.stringify(smallDHondt.seatsByParty) !== JSON.stringify(smallSainteLague.seatsByParty),
  'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((smallDHondt.seatsByParty['1'] ?? 0) > (smallSainteLague.seatsByParty['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë');
assert(smallDHondt.totalSeats === 257 && smallSainteLague.totalSeats === 257,
  'method comparison fixtures should both total 257');

// 5. Empty / zero-vote edge case: no invented seats or negatives.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 257, 'configured chamber size should remain 257 on zero votes');
assert(Object.values(zeroResult.seatsByParty).every(count => count >= 0), 'no negative seats on zero votes');

// 6. Mandate helpers use threshold-filtered seat totals.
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
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 257 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)]) - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by threshold-filtered seat totals');

// 7. Atlas model summary for the 24-district Chamber.
const atlasCandidates = ids.map(id => ({
  id, name: 'Leader ' + id, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false,
}));
const atlasState = {
  country: 'ARGENTINA',
  countryData: { pop: 4580, scale: 10000, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: ids.map(id => ({
    candidate: atlasCandidates.find(candidate => candidate.id === id),
    votes: fullVotes[id],
    percentage: fullVotes[id] / 1000,
    seats: fullResult.seatsByParty[String(id)] ?? 0,
  })),
  districtResults: fullResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Argentina district results');
assert(atlas.totalSeats === 257 && atlas.majoritySeats === 129,
  'Atlas should show 257 seats with a 129-seat majority');
assert(atlas.districts.length === 24 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 24 districts');
assert(atlas.seatAllocationLevel === 'district', 'Argentina seat allocation level should be district');
assert((atlas.partyMap.get('5')?.seats ?? -1) === (fullResult.seatsByParty['5'] ?? 0),
  'Atlas should show threshold-filtered seats for party 5');

// 8. Save normalization round-trip and corruption rejection.
const rawSave = {
  country: 'ARGENTINA', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: {
    vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 },
    pop: 4580, scale: 10000, headOfGovernmentTitle: 'President',
  },
  candidates: ids.map(id => ({
    id, party: partyName(id), name: 'Leader ' + id, colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], ...(id === 1 ? { is_player: true } : {}),
  })),
  playerCandidate: {
    id: 1, party: partyName(1), name: 'Leader 1', colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: true,
  },
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Argentina district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Argentina district-pr mode must survive save normalization');
assert(normalized.districtResults?.totalSeats === 257
  && normalized.districtResults?.groups.length === 24
  && normalized.districtResults?.districts.length === 24,
  'Argentina district results should round-trip with 24 groups and 257 seats');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(fullResult.seatsByParty),
  'Argentina seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...fullResult, totalSeats: 256 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'inconsistent Argentina totalSeats should be dropped during save normalization');
const badGroups = structuredClone(rawSave);
badGroups.districtResults = {
  ...fullResult,
  groups: fullResult.groups.map((group, index) => index === 0
    ? { ...group, seats: { ...group.seats, '1': (group.seats['1'] ?? 0) + 1 } }
    : group),
};
assert(normalizeGameState(badGroups)?.districtResults === undefined,
  'inconsistent Argentina group seat total should be dropped during save normalization');

console.log('Argentina district verification');
console.log('  ' + config.districts.length + ' districts · ' + config.groups.length
  + ' D’Hondt groups · ' + totalSeats + ' seats · 3% district threshold approximation');
console.log('  Apportionment: Buenos Aires 70 · CABA 25 · Córdoba 18 · Santa Fe 19 · Tierra del Fuego 5');
console.log('  Full 257-seat fixture: ' + ids.map(id => 'party ' + id + ' ' + (fullResult.seatsByParty[String(id)] ?? 0)).join(' · '));
console.log('  Threshold fixture: 2.9% excluded in Buenos Aires despite >3% pooled national vote; 25% Córdoba wins; no-threshold control awards BA seats');
console.log('  Electorate total: ' + totalElectorate + ' (CNE 2025 district padrón)');
console.log('Assertions passed: 24 districts, 257 seats, Ley 22.847 apportionment, upright map, D’Hondt/threshold edges, mandate helpers, Atlas and save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'argentina-districts-'));
try {
  const entry = path.join(tempDir, 'verify-argentina-districts.ts');
  const bundle = path.join(tempDir, 'verify-argentina-districts.mjs');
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
    env: { ...process.env, ARGENTINA_VERIFY_ROOT: root },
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
