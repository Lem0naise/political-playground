#!/usr/bin/env node
// Deterministic verification for the AUSTRALIA House of Representatives and
// Senate-approximation map: 150 official 2025 AEC divisions, 8 state/territory
// groups (76 Senate seats), reference results/leaders/places, FPTP and Droop
// PR allocations, Atlas/reveal model and save round-trips.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const snapshotFile = path.join(root, 'scripts/data/australia-2025-results.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Australia district verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, snapshotFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
  allocationMethodLabel,
  mandateScores,
  mandateShareForCandidate,
  mandateShareForParties,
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

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const BLOC_IDS = [
  'suburban_pragmatists',
  'inner_city_progressives',
  'regional_conservatives',
  'working_class_traditionalists',
  'climate_activists',
];
const EXPECTED_WEIGHTS = {
  suburban_pragmatists: 0.2774,
  inner_city_progressives: 0.1513,
  regional_conservatives: 0.2658,
  working_class_traditionalists: 0.2217,
  climate_activists: 0.0838,
};
const EXPECTED_REGIONS = {
  'New South Wales': { ab: 'NSW', districts: 46, seats: 12 },
  Victoria: { ab: 'VIC', districts: 38, seats: 12 },
  Queensland: { ab: 'QLD', districts: 30, seats: 12 },
  'Western Australia': { ab: 'WA', districts: 16, seats: 12 },
  'South Australia': { ab: 'SA', districts: 10, seats: 12 },
  Tasmania: { ab: 'TAS', districts: 5, seats: 12 },
  'Australian Capital Territory': { ab: 'ACT', districts: 3, seats: 2 },
  'Northern Territory': { ab: 'NT', districts: 2, seats: 2 },
};
const EXPECTED_INSETS = {
  'Sydney inset': { count: 28, box: [720, 8, 134, 168] },
  'Melbourne inset': { count: 24, box: [858, 8, 134, 168] },
  'Brisbane inset': { count: 18, box: [720, 180, 134, 168] },
  'Perth inset': { count: 11, box: [858, 180, 134, 168] },
  'Adelaide inset': { count: 7, box: [720, 352, 134, 168] },
  'Canberra inset': { count: 3, box: [858, 352, 134, 168] },
  'Hobart inset': { count: 1, box: [720, 524, 134, 168] },
  'Darwin inset': { count: 1, box: [858, 524, 134, 168] },
};

// 1. Country, roster, variables, places, lexicon and leader pools.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const snapshot = readJson('scripts/data/australia-2025-results.json');

const australia = countries.AUSTRALIA;
assert(australia, 'AUSTRALIA is missing from countries.json');
assert(australia.hos === 'King Charles III', 'Australia head of state should be King Charles III');
assert(australia.headOfGovernmentTitle === 'Prime Minister', 'Australia head of government title should be Prime Minister');
assert(Array.isArray(australia.blocs) && australia.blocs.length === 5, 'Australia must define five blocs');
assert(JSON.stringify(australia.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'Australia bloc ids/order mismatch');
for (const bloc of australia.blocs) {
  assert(Math.abs(bloc.weight - EXPECTED_WEIGHTS[bloc.id]) < 1e-9,
    'Australia bloc weight mismatch for ' + bloc.id + ': ' + bloc.weight);
  assert(bloc.weight > 0 && bloc.variance > 0, 'Australia bloc needs positive weight/variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number'), 'Australia bloc missing center ' + bloc.id);
}
assert(Math.abs(australia.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9,
  'Australia bloc weights must sum to 1');
const weights = australia.leaderNameWeights ?? {};
assert(['anglo', 'irish', 'italian', 'greek_m', 'chinese_diaspora', 'south_asian_hindu', 'vietnamese', 'anglo_mixed']
  .every(pool => typeof weights[pool] === 'number' && weights[pool] > 0),
'Australia leaderNameWeights should include the reviewed pools');
for (const pool of Object.keys(weights)) {
  assert(leaderNames[pool], 'leaderNameWeights references missing pool ' + pool);
}
assert(Math.abs(Object.values(weights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'Australia leaderNameWeights must sum to 1');

const AU_PARTIES = parties.AUSTRALIA;
assert(Array.isArray(AU_PARTIES) && AU_PARTIES.length === 9, 'AUSTRALIA roster should have nine parties');
const expectedRoster = [
  ['Australian Labor Party', 'Anthony Albanese'],
  ['Liberal Party', 'Angus Taylor'],
  ['The Nationals', 'Matt Canavan'],
  ['The Greens', 'David Shoebridge'],
  ["Pauline Hanson's One Nation", 'Pauline Hanson'],
  ['Centre Alliance', 'Rebekha Sharkie'],
  ['Community Strong Party', 'Zali Steggall'],
  ["Katter's Australian Party", 'Robbie Katter'],
  ['Independent', 'Andrew Wilkie'],
];
assert(new Set(AU_PARTIES.map(party => party.colour.toLowerCase())).size === AU_PARTIES.length,
  'AUSTRALIA party colours must be distinct');
for (const [partyName, leader] of expectedRoster) {
  const party = AU_PARTIES.find(entry => entry.party === partyName);
  assert(party, 'AUSTRALIA roster missing ' + partyName);
  assert(party.name === leader, partyName + ' leader should be ' + leader + ', found ' + party.name);
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    partyName + ' must define all seven axes within -100..100');
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), partyName + ' has invalid colour');
}
for (const stale of ['Peter Dutton', 'Adam Bandt', 'David Littleproud', 'Larissa Waters']) {
  assert(!AU_PARTIES.some(party => party.name === stale), 'stale Australia leader remains: ' + stale);
}
const centreAlliance = AU_PARTIES.find(party => party.party === 'Centre Alliance');
const katter = AU_PARTIES.find(party => party.party === "Katter's Australian Party");
assert(JSON.stringify(centreAlliance.scope) === JSON.stringify(['South Australia']),
  'Centre Alliance should be scoped to South Australia');
assert(JSON.stringify(katter.scope) === JSON.stringify(['Queensland']),
  "Katter's Australian Party should be scoped to Queensland");
for (const party of AU_PARTIES) {
  if (!['Centre Alliance', "Katter's Australian Party"].includes(party.party)) {
    assert(party.scope === undefined, party.party + ' should be national (no scope)');
  }
}

const auVars = eventVariables.countrySpecific.AUSTRALIA;
assert(auVars, 'event_variables.json missing AUSTRALIA bank');
for (const key of ['newspaper', 'company', 'organisation', 'region', 'city', 'foreign_country']) {
  assert(Array.isArray(auVars[key]) && auVars[key].length >= 6, 'AUSTRALIA event variables thin/missing ' + key);
  assert(new Set(auVars[key].map(word => word.toLowerCase())).size === auVars[key].length,
    'AUSTRALIA event variable duplicates in ' + key);
}
assert(auVars.organisation.some(name => /Reserve Bank|ACTU|Grattan|High Court/.test(name)),
  'AUSTRALIA organisation bank should contain Australian institutions');
for (const region of Object.keys(EXPECTED_REGIONS)) {
  assert(auVars.region.includes(region), 'AUSTRALIA region bank missing ' + region);
}
const auPlaces = places.AUSTRALIA;
assert(Array.isArray(auPlaces) && auPlaces.length >= 5 && auPlaces.length <= 7,
  'AUSTRALIA places should have 5-7 curated entries');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of auPlaces) {
  assert(auVars.city.includes(place.city), 'AUSTRALIA place city not in bank: ' + place.city);
  assert(auVars.region.includes(place.region), 'AUSTRALIA place region not in bank: ' + place.region);
  assert(Array.isArray(place.tags) && place.tags.length > 0 && place.tags.every(tag => validTags.has(tag)),
    'AUSTRALIA place has invalid tags: ' + place.id);
  assert(Array.isArray(place.blocs) && place.blocs.length > 0 && place.blocs.every(id => BLOC_IDS.includes(id)),
    'AUSTRALIA place needs known blocs: ' + place.id);
}
assert(new Set(auPlaces.map(place => place.id)).size === auPlaces.length, 'duplicate AUSTRALIA place id');
const lex = partyNames.countries.AUSTRALIA;
assert(partyNames.schemaVersion === 1 && lex, 'party_names.json missing AUSTRALIA lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lex[field];
  assert(Array.isArray(list) && list.length >= minimum, 'AUSTRALIA lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'AUSTRALIA lexicon ' + field + ' word length invalid');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'AUSTRALIA lexicon ' + field + ' duplicates');
}
assert(Array.isArray(lex.legacy) && lex.legacy.length >= 2, 'AUSTRALIA lexicon should include legacy names');

// 2. Reference snapshot integrity (official AEC 2025 election facts).
assert(snapshot.election.date === '2025-05-03' && snapshot.election.eventId === 31496,
  '2025 election reference date/event mismatch');
assert(snapshot.totals.divisions === 150 && snapshot.totals.majority === 76,
  'reference must record 150 divisions and 76-seat majority');
assert(snapshot.totals.electors === 18098797, 'reference elector total should be 18,098,797');
assert(snapshot.totals.formalVotes === 15490236, 'reference formal vote total should be 15,490,236');
assert(snapshot.totals.informalVotes === 919512 && snapshot.totals.votesCast === 16409748,
  'reference informal/votes-cast totals mismatch');
assert(JSON.stringify(snapshot.totals.seatsByParty) === JSON.stringify({
  ALP: 94, GRN: 1, IND: 10, KAP: 1, LNP: 16, LP: 18, NP: 9, XEN: 1,
}), 'reference 2025 seat totals mismatch: ' + JSON.stringify(snapshot.totals.seatsByParty));
const snapshotParties = new Map(snapshot.parties.map(party => [party.ab, party]));
for (const [ab, votes, seats] of [
  ['ALP', 5354138, 94], ['LP', 3205216, 18], ['LNP', 1099623, 16],
  ['NP', 588778, 9], ['CLP', 35785, 0], ['GRN', 1889977, 1],
  ['ON', 991814, 0], ['IND', 1126051, 10], ['KAP', 51775, 1], ['XEN', 37453, 1],
]) {
  const party = snapshotParties.get(ab);
  assert(party && party.firstPrefVotes === votes && party.seats === seats,
    'reference party totals mismatch for ' + ab);
}
assert(snapshot.divisions.length === 150, 'reference must list 150 divisions');
assert(snapshot.divisions.reduce((sum, division) => sum + division.electors, 0) === 18098797,
  'reference district electors must sum to 18,098,797');
assert(snapshot.divisions.reduce((sum, division) => sum + division.formalVotes, 0) === 15490236,
  'reference district formal votes must sum to 15,490,236');
for (const division of snapshot.divisions) {
  const prefSum = Object.values(division.firstPrefs).reduce((sum, value) => sum + value, 0);
  assert(prefSum === division.formalVotes && prefSum > 0,
    'reference first preferences do not sum to formal votes for ' + division.name);
  assert(division.state in EXPECTED_REGIONS || Object.values(EXPECTED_REGIONS).some(region => region.ab === division.state),
    'reference division has unknown state ' + division.name);
}
assert(snapshot.divisions.some(division => division.name === 'Bullwinkel')
  && !snapshot.divisions.some(division => division.name === 'North Sydney' || division.name === 'Higgins'),
'2025 reference must use the 150-seat boundaries (Bullwinkel created, North Sydney/Higgins abolished)');

// 3. Map configuration, groups, geometry, insets and blocs.
const config = getCountryDistricts('AUSTRALIA');
assert(config, 'AUSTRALIA is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'AUSTRALIA mapKind should be official');
assert(JSON.stringify(availableElectionModes('AUSTRALIA')) === JSON.stringify(['district-fptp', 'district-pr', 'national-pr']),
  'unexpected AUSTRALIA modes ' + JSON.stringify(availableElectionModes('AUSTRALIA')));
assert(isDistrictMode('district-fptp') && isDistrictMode('district-pr') && !isDistrictMode('national-pr'),
  'isDistrictMode mismatch');
assert(!isNationalListMode('AUSTRALIA', 'district-pr'), 'AUSTRALIA Senate groups are not a national list');
assert(districtSeatCount('AUSTRALIA', 'district-fptp') === 150, 'House districtSeatCount should be 150');
assert(districtSeatCount('AUSTRALIA', 'district-pr') === 76, 'Senate districtSeatCount should be 76');
assert(districtSeatCount('AUSTRALIA', 'national-pr') === 0, 'national-pr seat count should be 0');
assert(electionModeLabel('AUSTRALIA', 'district-fptp').includes('House of Representatives'),
  'House mode label should mention House of Representatives');
assert(electionModeLabel('AUSTRALIA', 'district-pr').includes('Senate'),
  'Senate mode label should mention Senate');
const houseDesc = electionModeDescription('AUSTRALIA', 'district-fptp');
assert(/150 single-member divisions/.test(houseDesc) && /76/.test(houseDesc)
  && /preferential|instant-runoff|IRV/.test(houseDesc) && /approximat|tactical/i.test(houseDesc),
'House description should explain 150 divisions, majority, IRV approximation');
const senateDesc = electionModeDescription('AUSTRALIA', 'district-pr');
assert(/76/.test(senateDesc) && /12 from each of the six states/.test(senateDesc)
  && /2 from each of the two territories/.test(senateDesc) && /Droop/.test(senateDesc)
  && /not modelled/.test(senateDesc), 'Senate description should explain 76 seats, groups, Droop approximation and limits');
assert(/150 divisions/.test(modeSummary('AUSTRALIA', 'district-fptp'))
  && /76 for a majority/.test(modeSummary('AUSTRALIA', 'district-fptp')),
'House mode summary mismatch');
assert(/76 Senate seats/.test(modeSummary('AUSTRALIA', 'district-pr'))
  && /12 per state, 2 per territory/.test(modeSummary('AUSTRALIA', 'district-pr')),
'Senate mode summary mismatch');
assert(allocationMethodLabel('droop-largest-remainder') === 'Droop quota · largest remainder',
  'Droop allocation label mismatch');

const source = config.source ?? {};
assert(/Australian Electoral Commission|\bAEC\b/.test(source.source ?? ''), 'source should credit the AEC');
assert(/2025/.test(source.source ?? '') && /AUS-March-2025|March 2025/.test(source.source ?? source.note ?? ''),
  'source should cite the 2025 boundary dataset');
assert(/aec\.gov\.au/.test(source.url ?? ''), 'source URL should point to the AEC');
assert(/Spatial Data Licence/.test(source.license ?? '') && /CC BY 4\\.0/.test(source.license ?? ''),
  'source licence should record the AEC Spatial Data Licence and CC BY 4.0 results licence');
assert(/150/.test(source.note ?? '') && /151/.test(source.note ?? '') && /2025/.test(source.note ?? ''),
  'source note should explain the 150-vs-151 seat correction');
assert(/inset/i.test(source.note ?? '') && /curated|approximat/i.test(source.note ?? '')
  && /Droop/i.test(source.note ?? ''), 'source note should document insets, approximations and Senate Droop model');

assert(config.districts.length === 150, 'expected 150 House divisions, found ' + config.districts.length);
assert(config.groups.length === 8, 'expected 8 state/territory Senate groups, found ' + config.groups.length);
let senateSeats = 0;
for (const group of config.groups) {
  const expected = Object.entries(EXPECTED_REGIONS).find(([name]) => name === group.name)?.[1];
  assert(expected, 'unexpected Senate group ' + group.name);
  assert(group.seats === expected.seats, group.name + ' Senate seats mismatch');
  assert(group.allocation === 'droop-largest-remainder', group.name + ' should use Droop largest remainder');
  assert(group.threshold === undefined, group.name + ' must not invent a threshold');
  assert(group.districtIds.length === expected.districts,
    group.name + ' should cover ' + expected.districts + ' divisions');
  senateSeats += group.seats;
}
assert(senateSeats === 76, 'Senate group seats must sum to 76');

const snapshotBySlug = new Map();
const slugify = name => name.normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '')
  .replace(/[\\u2019']/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
for (const division of snapshot.divisions) {
  const slug = slugify(division.name);
  assert(!snapshotBySlug.has(slug), 'duplicate snapshot slug ' + slug);
  snapshotBySlug.set(slug, division);
}
assert(snapshotBySlug.size === 150, 'snapshot slugs must be unique');

const districtIds = new Set();
const districtByName = new Map();
const districtById = new Map();
const regionCounts = {};
const regionMembers = {};
const blocAggregate = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
let totalWeight = 0;
let totalPathChars = 0;
const insetCounts = Object.fromEntries(Object.keys(EXPECTED_INSETS).map(key => [key, 0]));
const profileSignatures = new Set();
function pathBounds(path) {
  const nums = (path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(nums.length >= 6 && nums.length % 2 === 0, 'malformed path coordinates');
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (let index = 0; index < nums.length; index += 2) {
    const x = nums[index]; const y = nums[index + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}
for (const district of config.districts) {
  assert(typeof district.id === 'string' && /^[a-z0-9-]+$/.test(district.id), 'invalid district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const reference = snapshotBySlug.get(district.id);
  assert(reference, 'unexpected district not in 2025 snapshot: ' + district.id);
  assert(district.name === reference.name, district.id + ' name mismatch: ' + district.name);
  assert(!districtByName.has(district.name), 'duplicate district name ' + district.name);
  districtByName.set(district.name, district);
  assert(district.region === reference.state, district.name + ' region mismatch');
  assert(district.nation === 'Australia', district.name + ' nation should be Australia');
  assert(district.weight === reference.electors, district.name + ' elector weight mismatch');
  totalWeight += district.weight;
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  regionMembers[district.region] = (regionMembers[district.region] ?? []).concat([district.id]);
  assert(Number.isInteger(district.weight) && district.weight > 0, district.name + ' invalid weight');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700, district.name + ' label outside canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, district.name + ' invalid path');
  totalPathChars += district.path.length;
  const bounds = pathBounds(district.path);
  assert(bounds.minX >= 0 && bounds.maxX <= 1000 && bounds.minY >= 0 && bounds.maxY <= 700,
    district.name + ' path outside 1000x700 canvas');
  if (district.kind) {
    assert(district.kind in EXPECTED_INSETS, district.name + ' unexpected kind ' + district.kind);
    const [x0, y0, width, height] = EXPECTED_INSETS[district.kind].box;
    assert(bounds.minX >= x0 && bounds.maxX <= x0 + width && bounds.minY >= y0 && bounds.maxY <= y0 + height,
      district.name + ' path leaves its ' + district.kind + ' cell');
    assert(district.label[0] >= x0 && district.label[0] <= x0 + width
      && district.label[1] >= y0 && district.label[1] <= y0 + height,
    district.name + ' label leaves its ' + district.kind + ' cell');
    insetCounts[district.kind] += 1;
  } else {
    assert(bounds.minX >= 8 && bounds.maxX <= 712 && bounds.minY >= 8 && bounds.maxY <= 692,
      district.name + ' main-panel path leaves the main panel');
    assert(district.label[0] <= 712, district.name + ' main-panel label should be in main panel');
  }
  const blocs = district.blocs ?? {};
  assert(JSON.stringify(Object.keys(blocs)) === JSON.stringify(BLOC_IDS),
    district.name + ' must use the five Australia blocs in order');
  assert(BLOC_IDS.every(id => typeof blocs[id] === 'number' && blocs[id] > 0 && blocs[id] <= 0.75),
    district.name + ' has invalid bloc share');
  assert(Math.abs(Object.values(blocs).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
    district.name + ' bloc shares do not sum to 1');
  for (const id of BLOC_IDS) blocAggregate[id] += blocs[id] * district.weight;
  profileSignatures.add(JSON.stringify(blocs));
}
assert(totalWeight === 18098797, 'district weights should sum to 18,098,797, found ' + totalWeight);
assert(totalPathChars < 300000, 'Australia path data unexpectedly large: ' + totalPathChars);
for (const [name, expected] of Object.entries(EXPECTED_REGIONS)) {
  assert(regionCounts[name] === expected.districts, name + ' division count mismatch');
  const group = config.groups.find(entry => entry.name === name);
  assert(group, 'missing group for ' + name);
  assert(JSON.stringify([...group.districtIds].sort()) === JSON.stringify([...regionMembers[name]].sort()),
    group.name + ' districtIds mismatch');
  for (const id of group.districtIds) {
    assert(districtById.get(id)?.region === group.name, id + ' assigned to wrong group');
  }
}
for (const [kind, expected] of Object.entries(EXPECTED_INSETS)) {
  assert(insetCounts[kind] === expected.count, kind + ' count mismatch: ' + insetCounts[kind]);
}
assert(insetCounts && Object.values(insetCounts).reduce((sum, count) => sum + count, 0) === 93,
  'expected 93 divisions rendered in the eight insets');
assert(profileSignatures.size >= 100, 'local bloc profiles should vary across divisions');
for (const id of BLOC_IDS) {
  const aggregate = blocAggregate[id] / totalWeight;
  assert(Math.abs(aggregate - (australia.blocs.find(bloc => bloc.id === id)?.weight ?? -1)) <= 0.0006,
    'district aggregate bloc share differs from countries.json for ' + id + ': ' + aggregate);
}

// Orientation, layout and inset assertions.
const label = name => {
  const district = districtByName.get(name);
  assert(district, 'missing division label check: ' + name);
  return district.label;
};
assert(label('Durack')[0] < label('Leichhardt')[0], 'map is mirrored: WA should be left of Queensland');
assert(label('Lingiari')[1] < label('Grey')[1], 'map is upside down: Northern Territory should be above South Australia');
assert(label('Franklin')[1] > label('Wannon')[1], 'Tasmania should be below mainland Victoria');
assert(label('Sydney')[0] > 715 && label('Melbourne')[0] > 715 && label('Brisbane')[0] > 715
  && label('Perth')[0] > 715 && label('Adelaide')[0] > 715 && label('Canberra')[0] > 715
  && label('Clark')[0] > 715 && label('Solomon')[0] > 715, 'city/territory inset labels should sit in the right column');
assert(label('Sydney')[1] < label('Brisbane')[1] && label('Melbourne')[1] < label('Perth')[1]
  && label('Brisbane')[1] < label('Adelaide')[1] && label('Adelaide')[1] < label('Clark')[1],
'inset row ordering mismatch');
assert(districtByName.get('Sydney').kind === 'Sydney inset' && districtByName.get('Clark').kind === 'Hobart inset'
  && districtByName.get('Solomon').kind === 'Darwin inset' && districtByName.get('Durack').kind === undefined,
'expected inset kind labels');

// Scopes resolve against exact state/territory region strings.
for (const district of config.districts) {
  const caAllowed = districtAllowsParty(district, centreAlliance, config);
  const kapAllowed = districtAllowsParty(district, katter, config);
  assert(caAllowed === (district.region === 'South Australia'), 'Centre Alliance scope mismatch for ' + district.id);
  assert(kapAllowed === (district.region === 'Queensland'), "Katter's scope mismatch for " + district.id);
  assert(districtAllowsParty(district, {}, config), 'unscoped parties should contest ' + district.id);
  assert(districtAllowsParty(district, { scope: ['Otago'] }, config), 'foreign scope should be ignored');
}
assert(JSON.stringify(sanitizePartyScope(['South Australia'], 'AUSTRALIA')) === JSON.stringify(['South Australia']),
  'sanitizePartyScope should preserve South Australia');
const words = unitWordsForCountry('AUSTRALIA');
assert(words.district.one === 'division' && words.district.many === 'divisions' && words.district.label === 'Divisions',
  'Australia district unit words must be divisions');
assert(words.region.one === 'state or territory' && words.region.many === 'states and territories'
  && words.region.label === 'States & territories', 'Australia region unit words must be states and territories');
assert(displayCountryName('AUSTRALIA') === 'Australia', 'displayCountryName should return Australia');

// 4. Allocation fixtures: House FPTP, Senate Droop PR, mandate boundary.
const ids = AU_PARTIES.map((_, index) => index + 1);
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
const mini = allocateDistrictSeats('district-fptp', miniConfig, [
  { districtId: 'tie', votes: { 1: 50, 2: 50 } },
  { districtId: 'three-way', votes: { 1: 33, 2: 33, 3: 33 } },
  { districtId: 'zero', votes: { 1: 0, 2: 0, 3: 0 } },
  { districtId: 'squeeze', votes: { 1: 45, 2: 30, 3: 20, 4: 5 } },
], [1, 2, 3, 4]);
assert(mini.mode === 'district-fptp' && mini.totalSeats === 4 && mini.groups.length === 0,
  'mini FPTP mode/totalSeats/groups mismatch');
const miniById = new Map(mini.districts.map(result => [result.districtId, result]));
assert(miniById.get('tie').winners[0] === 1 && miniById.get('three-way').winners[0] === 1,
  'FPTP ties should resolve deterministically to lower candidate id');
assert(miniById.get('zero').winners.length === 0 && Object.keys(miniById.get('zero').seats).length === 0,
  'zero-vote district must award no seat');
const squeeze = miniById.get('squeeze');
assert(squeeze.winners[0] === 1 && squeeze.squeezed.includes(3) && squeeze.squeezed.includes(4)
  && squeeze.votes['3'] < squeeze.rawVotes['3'], 'tactical squeeze fixture mismatch');
assert(Math.abs(Object.values(squeeze.votes).reduce((sum, value) => sum + value, 0) - 100) < 1e-6,
  'tactical squeeze must conserve total votes');

const emptyHouse = allocateDistrictSeats('district-fptp', config, [], ids);
assert(emptyHouse.totalSeats === 150 && emptyHouse.groups.length === 0 && emptyHouse.districts.length === 150
  && Object.keys(emptyHouse.seatsByParty).length === 0, 'empty House FPTP guard mismatch');

const baseVotes = { ALP: 35, LIB: 25, NAT: 6, GRN: 13, ON: 7, CSP: 5, IND: 4, CA: 0, KAP: 0 };
const labelToPartyIndex = {
  ALP: 0, LIB: 1, NAT: 2, GRN: 3, ON: 4, CA: 5, CSP: 6, KAP: 7, IND: 8,
};
function votesForDistrict(district) {
  let shares = { ...baseVotes };
  if (district.region === 'South Australia') {
    shares = { ALP: 20, LIB: 15, GRN: 8, ON: 5, CSP: 3, IND: 2, CA: 47 };
  } else if (district.region === 'Queensland') {
    shares = { ALP: 22, NAT: 14, LIB: 4, GRN: 8, ON: 8, CSP: 3, IND: 2, KAP: 39 };
  } else if ((district.blocs.regional_conservatives ?? 0) > 0.32) {
    shares = { ALP: 28, LIB: 30, NAT: 12, GRN: 10, ON: 9, CSP: 4, IND: 3 };
  } else if ((district.blocs.inner_city_progressives ?? 0) > 0.17) {
    shares = { ALP: 32, LIB: 18, NAT: 1, GRN: 28, ON: 3, CSP: 10, IND: 5 };
  }
  return Object.fromEntries(Object.entries(shares).map(([key, value]) => [String(labelToPartyIndex[key] + 1), value]));
}
const tallies = config.districts.map(district => ({
  districtId: district.id,
  votes: votesForDistrict(district),
}));
const house = allocateDistrictSeats('district-fptp', config, tallies, ids);
assert(house.mode === 'district-fptp' && house.totalSeats === 150 && house.groups.length === 0
  && house.districts.length === 150, 'full House FPTP fixture mode/totalSeats/groups mismatch');
const houseSeatSum = Object.values(house.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(houseSeatSum === 150, 'full House fixture seats must sum to 150, found ' + houseSeatSum);
assert(Object.keys(house.seatsByParty).filter(key => house.seatsByParty[key] > 0).length >= 3,
  'House fixture should elect multiple parties');
for (const result of house.districts) {
  const district = districtById.get(result.districtId);
  assert(result.winners.length === 1 && result.seats[String(result.winners[0])] === 1,
    result.districtId + ' should elect exactly one member');
  if (result.winners[0] === 6) assert(district.region === 'South Australia', 'Centre Alliance should win only in SA');
  if (result.winners[0] === 8) assert(district.region === 'Queensland', "Katter's party should win only in QLD");
}

const senate = allocateDistrictSeats('district-pr', config, tallies, ids);
assert(senate.mode === 'district-pr' && senate.totalSeats === 76 && senate.groups.length === 8,
  'Senate district-pr fixture mode/totalSeats/groups mismatch');
const senateSeatSum = Object.values(senate.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(senateSeatSum === 76, 'Senate fixture seats must sum to 76, found ' + senateSeatSum);
for (const group of senate.groups) {
  const definition = config.groups.find(entry => entry.id === group.groupId);
  assert(definition, 'Senate result references unknown group ' + group.groupId);
  const groupTotal = Object.values(group.seats).reduce((sum, count) => sum + count, 0);
  assert(groupTotal === definition.seats, group.groupId + ' assigned seats mismatch');
  assert(groupTotal === (['australian-capital-territory', 'northern-territory'].includes(group.groupId) ? 2 : 12),
    group.groupId + ' expected 12/2 seats');
}
const emptySenate = allocateDistrictSeats('district-pr', config, [], ids);
assert(emptySenate.totalSeats === 76 && emptySenate.groups.length === 8
  && Object.keys(emptySenate.seatsByParty).length === 0,
'zero-vote Senate fixture must award no seats while keeping 76-seat chamber size');

const houseCandidates = AU_PARTIES.map((party, index) => ({
  id: index + 1,
  name: party.name,
  party: party.party,
  vals: AXES.map(axis => party[axis]),
  colour: party.colour,
  scope: party.scope,
}));
const pollResultsFor = allocation => houseCandidates.map(candidate => ({
  candidate,
  votes: 100000,
  percentage: 100 / houseCandidates.length,
  seats: allocation.seatsByParty[String(candidate.id)] ?? 0,
}));
const houseMandate = mandateShareForParties(pollResultsFor(house), ['Australian Labor Party']);
assert(Math.abs(houseMandate - (house.seatsByParty['1'] ?? 0) / 150 * 100) < 1e-9,
  'mandateShareForParties should use House seats');
assert(Math.abs(mandateShareForCandidate(pollResultsFor(house), 'Australian Labor Party')
  - (house.seatsByParty['1'] ?? 0) / 150 * 100) < 1e-9, 'mandateShareForCandidate should use House seats');
const mandateSum = Object.values(mandateScores(pollResultsFor(house))).reduce((sum, value) => sum + value, 0);
assert(Math.abs(mandateSum - 100) < 1e-9, 'mandateScores should sum to 100');
const majorityBoundary = [
  { candidate: { party: 'A', id: 1 }, votes: 1, percentage: 50.1, seats: 76 },
  { candidate: { party: 'B', id: 2 }, votes: 1, percentage: 49.9, seats: 74 },
];
assert(mandateShareForParties(majorityBoundary, ['A']) > 50, '76 of 150 seats must be a majority');
assert(mandateShareForParties(majorityBoundary, ['B']) < 50, '74 of 150 seats must not be a majority');
assert(Math.floor(150 / 2) + 1 === 76, 'majority formula should give 76 of 150');
const senateBoundary = [
  { candidate: { party: 'A', id: 1 }, votes: 1, percentage: 50.1, seats: 39 },
  { candidate: { party: 'B', id: 2 }, votes: 1, percentage: 49.9, seats: 37 },
];
assert(mandateShareForParties(senateBoundary, ['A']) > 50, '39 of 76 Senate seats must be a majority');
assert(Math.floor(76 / 2) + 1 === 39, 'Senate majority formula should give 39 of 76');

// 5. Save round-trip and corruption guards for House and Senate results.
const vals = Object.fromEntries(AXES.map(axis => [axis, 0]));
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const makeSave = (mode, districtResults) => ({
  country: 'AUSTRALIA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData,
  candidates: houseCandidates,
  playerCandidate: houseCandidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode },
  pollResults: pollResultsFor(mode === 'district-fptp' ? house : senate),
  initialPollResults: { 'Australian Labor Party': 35, 'Liberal Party': 28, 'The Greens': 12, 'Pauline Hanson\\'s One Nation': 8 },
  districtResults,
});
const houseSave = normalizeGameState(makeSave('district-fptp', house));
assert(houseSave, 'valid House FPTP save should normalize');
assert(houseSave.electoralSystem?.mode === 'district-fptp' && houseSave.districtResults?.mode === 'district-fptp'
  && houseSave.districtResults?.totalSeats === 150 && houseSave.districtResults?.districts.length === 150
  && houseSave.districtResults?.groups.length === 0, 'House save should preserve 150-seat FPTP result');
assert(JSON.stringify(houseSave.districtResults?.seatsByParty) === JSON.stringify(house.seatsByParty),
  'House seatsByParty should survive save round-trip');
const badHouseTotal = structuredClone(makeSave('district-fptp', house));
badHouseTotal.countryData = countryData;
badHouseTotal.districtResults = { ...house, totalSeats: 149 };
// Re-normalize through serialization because normalizeGameState mutates/normalizes objects.
const normalizedBadHouse = normalizeGameState(JSON.parse(JSON.stringify(badHouseTotal)));
assert(normalizedBadHouse?.districtResults === undefined,
  'House save with totalSeats 149 should drop district results');
const missingHouseDistrict = structuredClone(makeSave('district-fptp', house));
missingHouseDistrict.districtResults = { ...house, districts: house.districts.slice(1) };
assert(normalizeGameState(JSON.parse(JSON.stringify(missingHouseDistrict)))?.districtResults === undefined,
  'House save missing a division result should drop district results');
const extraHouseGroup = structuredClone(makeSave('district-fptp', house));
extraHouseGroup.districtResults = { ...house, groups: [{ groupId: 'new-south-wales', votes: {}, seats: {} }] };
assert(normalizeGameState(JSON.parse(JSON.stringify(extraHouseGroup)))?.districtResults === undefined,
  'House FPTP save with unexpected PR groups should be rejected');

const senateSave = normalizeGameState(makeSave('district-pr', senate));
assert(senateSave, 'valid Senate district-pr save should normalize');
assert(senateSave.electoralSystem?.mode === 'district-pr' && senateSave.districtResults?.mode === 'district-pr'
  && senateSave.districtResults?.totalSeats === 76 && senateSave.districtResults?.groups.length === 8,
'Senate save should preserve 8-group 76-seat result');
assert(JSON.stringify(senateSave.districtResults?.seatsByParty) === JSON.stringify(senate.seatsByParty),
  'Senate seatsByParty should survive save round-trip');
const badSenate = structuredClone(makeSave('district-pr', senate));
badSenate.districtResults = { ...senate, totalSeats: 75 };
assert(normalizeGameState(JSON.parse(JSON.stringify(badSenate)))?.districtResults === undefined,
  'Senate save with totalSeats 75 should drop district results');
const missingGroup = structuredClone(makeSave('district-pr', senate));
missingGroup.districtResults = { ...senate, groups: senate.groups.slice(1) };
assert(normalizeGameState(JSON.parse(JSON.stringify(missingGroup)))?.districtResults === undefined,
  'Senate save missing a state group should drop district results');

// 6. Atlas model and Declaration Night reveal.
const houseModel = buildAtlasModel(houseSave);
assert(houseModel, 'Atlas model should build for House FPTP results');
assert(houseModel.isFptp === true && houseModel.isBlockVote === false && houseModel.isParallelMixed === false
  && houseModel.mixedMember === false && houseModel.nationalList === false, 'Atlas mode flags mismatch');
assert(houseModel.totalSeats === 150 && houseModel.majoritySeats === 76,
  'House Atlas should expose 150 seats and 76-seat majority');
assert(houseModel.districts.length === 150 && houseModel.districtMap.size === 150,
  'House Atlas should expose 150 divisions');
assert(JSON.stringify(houseModel.levels) === JSON.stringify(['district', 'region']),
  'House Atlas levels should be district and region, found ' + JSON.stringify(houseModel.levels));
assert(houseModel.regions.length === 8 && houseModel.nations.length === 0,
  'House Atlas should expose 8 state/territory regions and no nation level');
const atlasRegions = new Map(houseModel.regions.map(region => [region.name, region]));
for (const [name, expected] of Object.entries(EXPECTED_REGIONS)) {
  const region = atlasRegions.get(name);
  assert(region && region.members.length === expected.districts && region.totalSeats === expected.districts,
    name + ' Atlas region totals mismatch');
}
assert(houseModel.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 150,
  'Atlas region seat totals must sum to 150');
assert(houseModel.seatParties.reduce((sum, party) => sum + party.seats, 0) === 150,
  'Atlas party seat totals must sum to 150');
const atlasSydney = houseModel.districtMap.get('sydney');
assert(atlasSydney && atlasSydney.name === 'Sydney' && atlasSydney.region === 'New South Wales'
  && atlasSydney.kind === 'Sydney inset' && atlasSydney.seatsAtStake === 1,
'Atlas Sydney inset unit mismatch');
const atlasDurack = houseModel.districtMap.get('durack');
assert(atlasDurack && atlasDurack.kind === undefined && atlasDurack.region === 'Western Australia',
  'Atlas Durack main-panel unit mismatch');
assert(houseModel.districtMap.get('mayo')?.standing.has('6') === true
  && houseModel.districtMap.get('mayo')?.standing.has('8') === false,
'Centre Alliance should stand in Mayo but Katter should not');
assert(houseModel.districtMap.get('kennedy')?.standing.has('8') === true
  && houseModel.districtMap.get('kennedy')?.standing.has('6') === false,
"Katter's party should stand in Kennedy but Centre Alliance should not");
assert(houseModel.regions.find(region => region.name === 'South Australia')?.seats['6'] === 10,
  'Atlas SA aggregate should record Centre Alliance wins');
assert(winnerModeNoun(houseModel) === 'MP', 'Australia House Atlas should use MP terminology');
const plan = buildAtlasRevealPlan(houseModel);
assert(plan && plan.steps.length === 150 && plan.totalSeats === 150
  && plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 150,
'House reveal plan should declare 150 divisions awarding 150 seats');
assert(plan.steps.every(step => step.districtIds.length === 1 && step.seatsCount === 1),
  'each Australia House reveal step should award one seat');
assert(plan.steps.every(step => step.atMs > 0) && plan.totalMs >= 10000,
  'Australia reveal should last at least 10 seconds');

const senateModel = buildAtlasModel(senateSave);
assert(senateModel && senateModel.result.mode === 'district-pr'
  && senateModel.totalSeats === 76 && senateModel.majoritySeats === 39,
'Senate Atlas should expose 76 seats and 39-seat majority');
assert(senateModel.isFptp === false && senateModel.seatParties.reduce((sum, party) => sum + party.seats, 0) === 76,
  'Senate Atlas party seats must sum to 76');

console.log('Australia district verification');
console.log('  150 House divisions (NSW 46 · VIC 38 · QLD 30 · WA 16 · SA 10 · TAS 5 · ACT 3 · NT 2) · 76-seat House majority');
console.log('  Official 2025 AEC boundaries (AUS-March-2025) with 8 enlarged insets (93 divisions) and 57 main-panel divisions');
console.log('  8 Senate groups · 12 per state + 2 per territory = 76 seats · Droop quota / largest remainder approximation');
console.log('  Roster: 9 current-leader parties, 5 bloc profiles, 7 places, organisation bank and lexicon checked');
console.log('  Fixtures: FPTP ties/zero/squeeze, 150-seat House sweep, 76-seat Senate PR, mandate boundary, save round-trips');
console.log('  Atlas/reveal: 150 divisions, 8 regions, 76 majority, 150 one-seat steps, 76-seat Senate, MP terminology');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'australia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-australia-districts.ts');
  const bundle = path.join(tempDir, 'verify-australia-districts.mjs');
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
