#!/usr/bin/env node
// Deterministic verification for the MALTA House of Representatives map,
// 2026 reference data, party-level STV (Droop) allocation, correctives copy,
// bloc profiles and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Malta district verification failed: ${message}`);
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

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const EXPECTED_SEATS = {
  'district-1': 5, 'district-2': 5, 'district-3': 5, 'district-4': 5, 'district-5': 5,
  'district-6': 5, 'district-7': 5, 'district-8': 5, 'district-9': 5, 'district-10': 5,
  'district-11': 5, 'district-12': 5, 'district-13': 5,
};
const EXPECTED_NAMES = Object.fromEntries(
  Object.keys(EXPECTED_SEATS).map(id => [id, 'District ' + id.split('-')[1]]),
);
// Official 2026 registered voters by electoral division (Electoral Commission, 31 May 2026).
const EXPECTED_ELECTORS = {
  'district-1': 26834, 'district-2': 27347, 'district-3': 27903, 'district-4': 26438,
  'district-5': 27353, 'district-6': 26779, 'district-7': 26511, 'district-8': 27882,
  'district-9': 27264, 'district-10': 27658, 'district-11': 26687, 'district-12': 26334,
  'district-13': 31842,
};
const BLOC_IDS = [
  'labour_working_class',
  'nationalist_traditionalists',
  'urban_professionals',
  'liberal_reformers',
  'parish_traditionalists',
];

// 1. Country, party, event-variable, place, lexicon and naming data.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const reference = readJson('scripts/data/malta-2026-election.json');

const malta = countries.MALTA;
assert(malta, 'MALTA is missing from countries.json');
assert(Number.isInteger(malta.pop) && malta.pop >= 5000 && malta.pop <= 25000,
  'MALTA pop should be a reasonable synthetic electorate (5k-25k)');
assert(Number.isFinite(malta.scale) && malta.scale > 0, 'MALTA scale must be positive');
assert(AXES.every(axis => typeof malta.vals[axis] === 'number' && Math.abs(malta.vals[axis]) <= 100),
  'MALTA vals must define all seven axes in -100..100');
assert(malta.hos === 'Myriam Spiteri Debono', 'MALTA President should be Myriam Spiteri Debono (since 4 April 2024)');
assert(malta.headOfGovernmentTitle === 'Prime Minister', 'MALTA headOfGovernmentTitle should be Prime Minister');
assert(malta.blocs?.length === 5, 'MALTA must define five voter blocs');
assert(new Set(malta.blocs.map(bloc => bloc.id)).size === 5, 'MALTA bloc ids must be unique');
assert(BLOC_IDS.every(id => malta.blocs.some(bloc => bloc.id === id)), 'MALTA bloc ids mismatch');
const blocWeightSum = malta.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(blocWeightSum - 1) < 1e-9, 'MALTA bloc weights must sum to 1');
for (const bloc of malta.blocs) {
  assert(bloc.weight > 0 && Number.isFinite(bloc.variance) && bloc.variance > 0,
    'MALTA bloc ' + bloc.id + ' needs positive weight and variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number'), 'MALTA bloc ' + bloc.id + ' missing center axis');
  assert(Object.keys(bloc.salience ?? {}).length > 0
    && Object.entries(bloc.salience).every(([axis, value]) => AXES.includes(axis) && value > 0),
  'MALTA bloc ' + bloc.id + ' has invalid salience');
}
assert(malta.leaderNameWeights.maltese_m > 0 && malta.leaderNameWeights.maltese_f > 0,
  'MALTA should use the Maltese leader name pools');
for (const poolId of ['maltese_m', 'maltese_f']) {
  const pool = leaderNames[poolId];
  assert(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'leaderNames.json ' + poolId + ' must have at least 10 first and last names');
  assert(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length,
    poolId + ' first names must be unique');
  assert(new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    poolId + ' last names must be unique');
}

const maltaParties = parties.MALTA;
assert(Array.isArray(maltaParties) && maltaParties.length === 4, 'MALTA roster should have four parties');
const roster = Object.fromEntries(maltaParties.map(party => [party.party, party]));
for (const [name, leader] of [
  ['Labour Party', 'Robert Abela'],
  ['Nationalist Party', 'Alex Borg'],
  ['Momentum', 'Arnold Cassola'],
  ['AD+PD', 'Sandra Gauci'],
]) {
  assert(roster[name], 'MALTA roster missing ' + name);
  assert(roster[name].name === leader, name + ' leader should be ' + leader);
}
assert(new Set(maltaParties.map(party => party.colour.toLowerCase())).size === 4,
  'MALTA party colours must be distinct');
for (const party of maltaParties) {
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'MALTA party ' + party.party + ' has invalid colour');
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    'MALTA party ' + party.party + ' must define all seven axes');
}

const vars = eventVariables.countrySpecific.MALTA;
assert(vars, 'event_variables.json missing MALTA bank');
for (const key of ['newspaper', 'city', 'region']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'MALTA event variables missing ' + key);
}
assert(places.MALTA?.length >= 3, 'places.json needs curated MALTA places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places.MALTA) {
  assert(vars.city.includes(place.city), 'MALTA place city not in variable bank: ' + place.city);
  if (place.region !== undefined) assert(vars.region.includes(place.region), 'MALTA place region not in bank: ' + place.region);
  assert(place.tags.every(tag => validTags.has(tag)), 'MALTA place has invalid tag');
  assert((place.blocs ?? []).every(id => BLOC_IDS.includes(id)), 'MALTA place has unknown bloc');
}
const lexicon = partyNames.countries.MALTA;
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing MALTA lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'MALTA lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'MALTA lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'MALTA lexicon ' + field + ' has duplicates');
}

// 2. Official 2026 reference data and district/map configuration.
assert(reference.divisions.length === 13, 'Reference data must hold 13 divisions');
assert(reference.election.registeredVoters === 356832, 'Reference registered voters must be 356,832');
assert(reference.election.validVotes === 306036 && reference.election.votesCast === 312129,
  'Reference 2026 vote totals mismatch');
assert(reference.election.nationalFirstCountVotes.labour === 158444
  && reference.election.nationalFirstCountVotes.nationalist === 136723,
'Reference national first-count totals must match PL 158,444 and PN 136,723');
const referenceElectors = reference.divisions.reduce((sum, division) => sum + division.electorate, 0);
assert(referenceElectors === 356832, 'Reference district electorates must sum to 356,832');

const config = getCountryDistricts('MALTA');
assert(config, 'MALTA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'MALTA mapKind should be admin (administrative approximation)');
assert(JSON.stringify(availableElectionModes('MALTA')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected MALTA modes ' + JSON.stringify(availableElectionModes('MALTA')));
assert(config.districts.length === 13, 'expected 13 electoral divisions, found ' + config.districts.length);
assert(config.groups.length === 13, 'expected 13 seat groups, found ' + config.groups.length);
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 65, 'seat reference must sum to 65');
assert(Object.values(EXPECTED_ELECTORS).reduce((sum, count) => sum + count, 0) === 356832,
  'official 2026 electorate must sum to 356,832');
assert(config.thresholds === undefined && !('thresholds' in config), 'Malta has no legal vote threshold');

const districtIds = new Set();
const districtById = new Map();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, 'unexpected district id ' + district.id);
  assert(district.name === EXPECTED_NAMES[district.id], district.id + ': name mismatch');
  assert(district.region === undefined && district.nation === undefined,
    district.id + ' should not add extra Atlas region/nation levels');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path), district.id + ' has invalid SVG path');
  assert(district.weight === EXPECTED_ELECTORS[district.id],
    district.id + ': expected ' + EXPECTED_ELECTORS[district.id] + ' official 2026 voters, found ' + district.weight);
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all five Malta blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.001, district.id + ' bloc shares sum to ' + sum);
}
assert(districtIds.size === 13, 'expected 13 unique districts');

const groupIds = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.id in EXPECTED_SEATS, 'unexpected group id ' + group.id);
  assert(group.name === EXPECTED_NAMES[group.id], 'group ' + group.id + ' name mismatch');
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    'group ' + group.id + ' must map exactly one district');
  assert(group.seats === 5, group.name + ' must return five members');
  assert(group.allocation === 'droop-largest-remainder', group.name + ' should use droop-largest-remainder');
  assert(group.threshold === undefined && group.majorityBonus === undefined,
    group.name + ' should have no district threshold or bonus');
  totalSeats += group.seats;
}
assert(totalSeats === 65, 'expected 65 statutory seats, found ' + totalSeats);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');

// Reference fixture data must reconcile with the 13 divisions.
const referenceById = new Map(reference.divisions.map(division => [division.id, division]));
for (const division of reference.divisions) {
  assert(division.id in EXPECTED_ELECTORS && division.electorate === EXPECTED_ELECTORS[division.id],
    division.id + ' reference electorate mismatch');
  assert(division.id === 'district-' + division.number, division.id + ' numbering mismatch');
  assert(new Set(division.localCouncils).size === division.localCouncils.length,
    division.id + ' repeats a local council');
}
const allCouncils = reference.divisions.flatMap(division => division.localCouncils);
assert(allCouncils.length === 68 && new Set(allCouncils).size === 68,
  'reference must assign all 68 Maltese local councils exactly once');

// Local bloc geography anchors from the 2026 heuristic mapping.
const bloc = (id, name) => districtById.get(id).blocs[name];
assert(config.districts.every(district => district.id === 'district-2'
  || bloc('district-2', 'labour_working_class') > district.blocs.labour_working_class),
'District 2 should have the largest labour_working_class share');
assert(config.districts.every(district => district.id === 'district-10'
  || bloc('district-10', 'urban_professionals') > district.blocs.urban_professionals),
'District 10 should have the largest urban_professionals share');
assert(config.districts.every(district => district.id === 'district-13'
  || bloc('district-13', 'parish_traditionalists') > district.blocs.parish_traditionalists),
'District 13 (Gozo) should have the largest parish_traditionalists share');

// Modes, unit words, provenance and honest approximation copy.
assert(!isNationalListMode('MALTA', 'district-pr'), 'Malta is 13 division groups, not one national list');
assert(districtSeatCount('MALTA', 'district-pr') === 65, 'districtSeatCount should be 65');
assert(electionModeLabel('MALTA', 'district-pr').includes('STV approximation'),
  'mode label must clearly mark STV as an approximation');
const description = electionModeDescription('MALTA', 'district-pr');
assert(/65/.test(description) && /13/.test(description) && /five/i.test(description),
  'mode description should mention 65 seats, 13 divisions and five members');
assert(/single transferable vote/i.test(description) && /Droop/i.test(description),
  'mode description should describe STV and the Droop quota');
assert(/approximation/i.test(description) && /not modelled/i.test(description),
  'mode description must disclose the party-level approximation');
assert(/Article 52/.test(description) && /Article 52A/.test(description) && /12/.test(description),
  'mode description must explain the unmodelled corrective seats');
assert(/65 seats/.test(description) && /33/.test(description), 'mode description should state 65 seats and 33 majority');
const summary = modeSummary('MALTA', 'district-pr');
assert(/65 seats/.test(summary) && /13 divisions/.test(summary) && /STV approximation/i.test(summary)
  && /33 majority/.test(summary), 'unexpected Malta mode summary ' + summary);
const unitWords = unitWordsForCountry('MALTA');
assert(unitWords.district.one === 'electoral division' && unitWords.district.many === 'electoral divisions'
  && unitWords.district.label === 'Electoral divisions',
'unexpected Malta district unit words ' + JSON.stringify(unitWords.district));
assert(displayCountryName('MALTA') === 'Malta', 'displayCountryName(MALTA) should be Malta');
assert(/geoBoundaries MLT ADM1/.test(config.source?.source ?? '')
  && /Electoral Commission/.test(config.source?.source ?? '')
  && /Constitution of Malta/.test(config.source?.source ?? '')
  && /354/.test(config.source?.source ?? ''), 'source attribution should cite geometry, EC and Maltese law');
assert(/Public Domain/.test(config.source?.license ?? ''), 'source licence should record Public Domain MLT ADM1 geometry');
assert(/13 electoral divisions/.test(config.source?.note ?? '') && /65 statutory seats/.test(config.source?.note ?? '')
  && /356,832/.test(config.source?.note ?? ''), 'source note should state divisions, seats and 2026 electorate');
assert(/administrative approximation/i.test(config.source?.note ?? '')
  && /split between divisions/i.test(config.source?.note ?? '')
  && /majority division/i.test(config.source?.note ?? ''),
'source note must disclose the whole-council geometry approximation');
assert(/party-level proxy/i.test(config.source?.note ?? '') && /preference transfers/i.test(config.source?.note ?? '')
  && /Article 52/.test(config.source?.note ?? '') && /Article 52A/.test(config.source?.note ?? ''),
'source note must disclose the STV proxy and unmodelled corrective mechanisms');

// North must be up and west left in SVG coordinates.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['district-13', 'district-12'],
  ['district-13', 'district-5'],
  ['district-12', 'district-11'],
  ['district-12', 'district-5'],
  ['district-1', 'district-5'],
  ['district-7', 'district-5'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['district-13', 'district-4'],
  ['district-7', 'district-10'],
  ['district-6', 'district-2'],
  ['district-5', 'district-3'],
  ['district-11', 'district-10'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}

// Reference party-level Droop quota / largest remainder allocation.
function referenceDroop(votes, ids, seats) {
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const total = positive.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  if (seats <= 0 || !positive.length || total <= 0) return result;
  const quota = Math.floor(total / (seats + 1) + 1e-9) + 1;
  let assigned = 0;
  for (const id of positive) {
    const value = votes[String(id)] ?? 0;
    const base = Math.min(seats, Math.floor(value / quota + 1e-9));
    result[String(id)] = base;
    assigned += base;
  }
  let remaining = seats - assigned;
  const ranked = positive.map(id => {
    const value = votes[String(id)] ?? 0;
    const base = result[String(id)];
    return { id, value, surplus: value - base * quota };
  }).sort((a, b) => b.surplus - a.surplus || b.value - a.value || a.id - b.id);
  for (const entry of ranked) {
    if (remaining <= 0) break;
    result[String(entry.id)] += 1;
    remaining -= 1;
  }
  return result;
}

const ids = [1, 2, 3, 4, 5];
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);

// 3. Full 65-seat Droop fixture at every division.
const fullVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000, 5: 5000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 65, 'expected totalSeats 65, found ' + fullResult.totalSeats);
assert(fullResult.groups.length === 13, 'expected 13 group allocations');
assert(fullResult.districts.length === 13, 'expected 13 district tallies');
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceDroop(fullVotes, ids, group.seats);
  const actualGroup = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actualGroup, 'missing group result ' + group.id);
  assert(sumSeats(actualGroup.seats) === 5, group.id + ' seat total mismatch');
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)] + ' Droop seats, found '
      + (actualGroup.seats[String(id)] ?? 0));
    fullExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    'party ' + id + ' national seats mismatch');
}
assert(sumSeats(fullResult.seatsByParty) === 65, 'full fixture seats must sum to 65');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// 4. Official 2026 first-count fixture: party-level proxy gives PL 35 / PN 30,
// with the documented Gozo divergence from actual STV counting.
const partyIds = [1, 2, 3, 4, 5, 6, 7];
const partyKeys = ['labour', 'nationalist', 'momentum', 'adpd', 'ahwa_maltin', 'imperium_europa', 'independent'];
const officialTallies = reference.divisions.map(division => {
  const votes = {};
  partyKeys.forEach((key, index) => { votes[String(index + 1)] = division.votes[key] ?? 0; });
  return { districtId: division.id, votes };
});
const officialResult = allocateDistrictSeats('district-pr', config, officialTallies, partyIds);
assert(officialResult.totalSeats === 65, 'official fixture totalSeats should be 65');
assert(sumSeats(officialResult.seatsByParty) === 65, 'official fixture must allocate all 65 seats');
assert((officialResult.seatsByParty['1'] ?? 0) === 35,
  'official 2026 proxy should give Labour 35 division seats, found ' + (officialResult.seatsByParty['1'] ?? 0));
assert((officialResult.seatsByParty['2'] ?? 0) === 30,
  'official 2026 proxy should give Nationalist 30 division seats, found ' + (officialResult.seatsByParty['2'] ?? 0));
for (const id of [3, 4, 5, 6, 7]) {
  assert((officialResult.seatsByParty[String(id)] ?? 0) === 0,
    'minor party ' + id + ' should win no seat on 2026 shares');
}
for (const division of reference.divisions) {
  const group = officialResult.groups.find(entry => entry.groupId === division.id);
  const expected = referenceDroop(Object.fromEntries(
    partyKeys.map((key, index) => [String(index + 1), division.votes[key] ?? 0]),
  ), partyIds, 5);
  assert(group, division.id + ' missing group allocation');
  assert(partyIds.every(id => (group.seats[String(id)] ?? 0) === (expected[String(id)] ?? 0)),
    division.id + ' official fixture allocation mismatch');
}
const gozoGroup = officialResult.groups.find(entry => entry.groupId === 'district-13');
assert(gozoGroup.seats['2'] === 3 && gozoGroup.seats['1'] === 2,
  'Gozo proxy should give PN 3 / PL 2 (documented divergence from actual STV 3 PL / 2 PN before top-up)');

// 5. Zero-vote guard: configured chamber remains 65 with no seats.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 65, 'zero-vote fixture should still report 65 configured seats');
assert(zeroResult.groups.length === 13, 'zero-vote fixture should still report 13 groups');

// 6. Mandate helpers use seat shares and the 33-of-65 majority threshold.
const officialParties = [
  { id: 1, name: 'Robert Abela', party: 'Labour Party', colour: '#dc2626' },
  { id: 2, name: 'Alex Borg', party: 'Nationalist Party', colour: '#2563eb' },
  { id: 3, name: 'Arnold Cassola', party: 'Momentum', colour: '#0d9488' },
  { id: 4, name: 'Sandra Gauci', party: 'AD+PD', colour: '#16a34a' },
];
const fixturePolls = officialParties.map(party => {
  const divisionVotes = reference.divisions.reduce((sum, division) => {
    const key = party.id === 1 ? 'labour' : party.id === 2 ? 'nationalist'
      : party.id === 3 ? 'momentum' : 'adpd';
    return sum + division.votes[key];
  }, 0);
  return {
    candidate: {
      id: party.id, name: party.name, party: party.party, colour: party.colour,
      vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 1,
    },
    votes: divisionVotes,
    percentage: divisionVotes / 3060.36,
    seats: officialResult.seatsByParty[String(party.id)] ?? 0,
  };
});
const seatShare = id => (officialResult.seatsByParty[String(id)] ?? 0) / 65 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, 'Labour Party') - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, ['Labour Party', 'Momentum'])
  - (seatShare(1) + seatShare(3))) < 1e-9,
'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)['Nationalist Party'] ?? 0) - seatShare(2)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === 'Labour Party',
  'sortResultsByMandate should rank by seat totals');
const majorityFixture = [
  { candidate: { id: 1, party: 'Party 1', name: 'A', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 33 },
  { candidate: { id: 2, party: 'Party 2', name: 'B', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 32 },
];
assert(mandateShareForParties(majorityFixture, ['Party 1']) > 50, '33 of 65 seats is a majority');
assert(mandateShareForParties(majorityFixture, ['Party 2']) < 50, '32 of 65 seats is not a majority');
assert(Math.abs(mandateShareForParties(majorityFixture, ['Party 1']) - 33 / 65 * 100) < 1e-9,
  '33 of 65 seats should be 50.769%');

// 7. Atlas model reflects 13 divisions, 65 seats, 33 majority and Maltese unit words.
const atlasCandidates = officialParties.map(party => ({
  id: party.id, name: party.name, party: party.party, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 1,
}));
const atlasState = {
  country: 'MALTA',
  countryData: {
    pop: 5800, scale: 100,
    vals: { prog_cons: 4, nat_glob: 28, env_eco: -8, soc_cap: 6, pac_mil: 13, auth_ana: 5, rel_sec: 0 },
  },
  candidates: atlasCandidates,
  pollResults: fixturePolls,
  districtResults: officialResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Malta district results');
assert(atlas.totalSeats === 65 && atlas.majoritySeats === 33, 'Atlas majority should be 33 of 65');
assert(atlas.districts.length === 13 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 13 divisions');
assert(atlas.regions.length === 0 && atlas.nations.length === 0, 'Malta Atlas should have a single district level');
assert(JSON.stringify(atlas.levels) === JSON.stringify(['district']), 'Malta Atlas levels should be district only');
assert(atlas.unitWords.district.one === 'electoral division' && atlas.unitWords.district.many === 'electoral divisions',
  'Atlas should use electoral division unit words');
assert(atlas.seatAllocationLevel === 'district', 'Atlas should label seat allocation by division');
assert(atlas.partyMap.get('1')?.seats === 35 && atlas.partyMap.get('2')?.seats === 30,
  'Atlas party seats should reflect the 2026 proxy');
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// 8. Save normalization keeps a 13-group/65-seat Malta result and rejects bad totals.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = officialParties.map(party => ({
  id: party.id, party: party.party, name: party.name, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], ...(party.id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'MALTA',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData: { vals, pop: 5800, scale: 100, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: officialResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Malta district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Malta district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Malta districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 65, 'Malta totalSeats 65 must survive');
assert(normalized.districtResults?.districts.length === 13, 'Malta 13 districts must survive');
assert(normalized.districtResults?.groups.length === 13, 'Malta 13 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(officialResult.seatsByParty),
  'Malta seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...officialResult, totalSeats: 79 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'a 79-seat corrective House save should be dropped by the 65-seat Malta normalizer');

console.log('Malta district verification');
console.log('  ' + config.districts.length + ' electoral divisions × 5 = ' + totalSeats
  + ' statutory seats · Droop quota nearest-remainder party-level STV approximation · 33 majority');
console.log('  Official 2026 electorate: 356,832 registered voters; 306,036 valid first-count votes');
console.log('  2026 proxy fixture: Labour ' + (officialResult.seatsByParty['1'] ?? 0)
  + ' · Nationalist ' + (officialResult.seatsByParty['2'] ?? 0)
  + ' · minor lists 0 (actual division seats 36/29 before Article 52/52A seats; 79-member House)');
console.log('  Assertions passed: country data, 13×5 apportionment, official weights, bloc anchors, map orientation,'
  + ' approximation/corrective copy, Droop fixtures, mandate helpers, Atlas and save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'malta-districts-'));
try {
  const entry = path.join(tempDir, 'verify-malta-districts.ts');
  const bundle = path.join(tempDir, 'verify-malta-districts.mjs');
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
