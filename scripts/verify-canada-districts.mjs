#!/usr/bin/env node
// Deterministic verification for the CANADA House of Commons map, 343-riding
// apportionment, FPTP allocation, Atlas/reveal model and save round-trip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/canada-ridings-2026.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Canada district verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, referenceFile, partiesFile, countriesFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const EXPECTED_BLOCS = [
  'urban_progressives',
  'working_class_squeezed',
  'suburban_moderates',
  'western_populists',
  'quebec_sovereigntists',
];
const countries = JSON.parse(fs.readFileSync(countriesFile, 'utf8'));
const canadaBlocs = (countries.CANADA?.blocs ?? []).map(bloc => bloc.id);
if (JSON.stringify(canadaBlocs) !== JSON.stringify(EXPECTED_BLOCS)) {
  fail(`countries.json CANADA blocs changed: ${JSON.stringify(canadaBlocs)}`);
}

// Party scope checks against the shipped roster.
const parties = JSON.parse(fs.readFileSync(partiesFile, 'utf8'));
const canadaParties = parties.CANADA ?? [];
const blocParty = canadaParties.find(entry => entry.party === 'Bloc Québécois');
if (!blocParty) fail('CANADA roster is missing Bloc Québécois');
if (!Array.isArray(blocParty.scope) || blocParty.scope.length !== 1 || blocParty.scope[0] !== 'Quebec') {
  fail(`Bloc Québécois scope should be ["Quebec"], found ${JSON.stringify(blocParty.scope)}`);
}
for (const partyName of ['Liberal Party', 'Conservative Party', 'New Democratic Party', 'Green Party']) {
  const party = canadaParties.find(entry => entry.party === partyName);
  if (!party) fail(`CANADA roster is missing ${partyName}`);
  if (party.scope !== undefined) fail(`${partyName} should be national (no scope), found ${JSON.stringify(party.scope)}`);
}

const reference = JSON.parse(fs.readFileSync(referenceFile, 'utf8'));
if (reference.totalSeats !== 343 || reference.majority !== 172) fail('reference seat total / majority is wrong');
if (!Array.isArray(reference.ridings) || reference.ridings.length !== 343) fail('reference must list 343 ridings');
if (reference.ridings.reduce((sum, riding) => sum + riding.electors, 0) !== 28731275) {
  fail('reference elector total is not 28,731,275');
}

const harness = `
import {
  allocateDistrictSeats,
  mandateShareForCandidate,
  mandateShareForParties,
  mandateScores,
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
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const EXPECTED_BLOCS = ${JSON.stringify(EXPECTED_BLOCS)};
const REF = ${JSON.stringify(reference)};

const EXPECTED_APPORTIONMENT = {
  'Newfoundland and Labrador': 7,
  'Prince Edward Island': 4,
  'Nova Scotia': 11,
  'New Brunswick': 10,
  Quebec: 78,
  Ontario: 122,
  Manitoba: 14,
  Saskatchewan: 14,
  Alberta: 37,
  'British Columbia': 43,
  Yukon: 1,
  'Northwest Territories': 1,
  Nunavut: 1,
};
const RENAMED_2026 = [
  'Cape Spear\\u2014Mount Pearl\\u2014Paradise',
  'Coast of Bays\\u2014Central\\u2014Notre Dame',
  'The Eastern Peninsulas',
  "Halifax West\\u2014Peggy's Cove",
  'New Brunswick Southwest',
  'Argenteuil\\u2014Papineau\\u2014Des Collines',
  'Vall\\u00e9e-du-Haut-Saint-Laurent',
  'Jonqui\\u00e8re\\u2014H\\u00e9bertville\\u2014Pays-des-Bleuets',
  'Longueuil\\u2014Charles-LeMoyne\\u2014Greenfield Park',
  'Saint-Augustin\\u2014Portneuf\\u2014Jacques-Cartier',
  'Richmond\\u2014Arthabaska\\u2014des-Sources',
  'Rimouski-Neigette\\u2014Mitis\\u2014Matap\\u00e9dia\\u2014Les Basques',
  'Brantford\\u2014Brant South',
  'York\\u2014South Simcoe',
  'North York',
  'Saskatoon East',
  'Cariboo\\u2014Prince George\\u2014Omineca',
];
const REMOVED_NAMES = [
  'Cape Spear',
  'Central Newfoundland',
  'Terra Nova\\u2014The Peninsulas',
  'Halifax West',
  'Saint John\\u2014St. Croix',
  'Argenteuil\\u2014La Petite-Nation',
  'Beauharnois\\u2014Salaberry\\u2014Soulanges\\u2014Huntingdon',
  'Jonqui\\u00e8re',
  'Longueuil\\u2014Charles-LeMoyne',
  'Portneuf\\u2014Jacques-Cartier',
  'Richmond\\u2014Arthabaska',
  'Rimouski\\u2014La Matap\\u00e9dia',
  'Brantford\\u2014Brant South\\u2014Six Nations',
  'New Tecumseth\\u2014Gwillimbury',
  'York Centre',
  'Saskatoon\\u2014University',
  'Cariboo\\u2014Prince George',
];

function slugify(text) {
  return text
    .replace(/\\u0153/g, 'oe').replace(/\\u0152/g, 'OE')
    .replace(/\\u00e6/g, 'ae').replace(/\\u00c6/g, 'AE')
    .normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase().replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const config = getCountryDistricts('CANADA');
assert(config, 'CANADA is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'expected official mapKind for 2023 Representation Order geometry, found ' + config.mapKind);
assert(config.districts.length === 343, 'expected 343 ridings, found ' + config.districts.length);
assert(config.groups.length === 13, 'expected 13 province/territory metadata groups, found ' + config.groups.length);

// Apportionment and source metadata.
assert(JSON.stringify(REF.apportionment) === JSON.stringify(EXPECTED_APPORTIONMENT), 'reference apportionment mismatch');
assert(Object.values(EXPECTED_APPORTIONMENT).reduce((sum, seats) => sum + seats, 0) === 343, 'apportionment must sum to 343');
const source = config.source ?? {};
assert(/Statistics Canada/.test(source.source ?? ''), 'source should credit Statistics Canada');
assert(/Elections Canada/.test(source.source ?? ''), 'source should credit Elections Canada');
assert(/2023 Representation Order/.test(source.source ?? ''), 'source should cite the 2023 Representation Order');
assert(/45th|2025/.test(source.source ?? ''), 'source should cite the 2025 general election elector counts');
assert(/statcan\\.gc\\.ca/.test(source.url ?? ''), 'source URL should point to Statistics Canada');
assert(/Open Government Licence/.test(source.license ?? ''), 'source licence should be Open Government Licence - Canada');
assert(/2023 Representation Order/.test(source.note ?? ''), 'source note should cite the 2023 Representation Order');
assert(/Bill C-25/.test(source.note ?? ''), 'source note should cite the Bill C-25 renames');
assert(/elector/i.test(source.note ?? ''), 'source note should explain elector weights');

// Reference list alignment: every riding name, spelling, region and elector weight.
const expectedBySlug = new Map();
for (const riding of REF.ridings) {
  const slug = slugify(riding.name);
  assert(slug && !expectedBySlug.has(slug), 'duplicate reference slug ' + slug);
  expectedBySlug.set(slug, riding);
}
assert(expectedBySlug.size === 343, 'reference slugs must be unique');

const districtIds = new Set();
const districtNames = new Set();
const districtById = new Map();
const districtByName = new Map();
const regionCounts = {};
const regionWeights = {};
const regionMembers = {};
const profileSignatures = new Set();
let totalWeight = 0;
let minX = Infinity;
let maxX = -Infinity;
let minY = Infinity;
let maxY = -Infinity;
let totalPathChars = 0;
for (const district of config.districts) {
  assert(typeof district.id === 'string' && /^[a-z0-9-]+$/.test(district.id), 'invalid district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(typeof district.name === 'string' && district.name === district.name.trim() && !/\\s{2,}/.test(district.name),
    'district name has bad whitespace: ' + JSON.stringify(district.name));
  assert(!districtNames.has(district.name), 'duplicate district name ' + district.name);
  districtNames.add(district.name);
  districtByName.set(district.name, district);
  const expected = expectedBySlug.get(slugify(district.name));
  assert(expected, 'unexpected riding ' + district.name);
  assert(district.id === slugify(expected.name), 'riding id should be slug of ' + expected.name + ', found ' + district.id);
  assert(district.name === expected.name, 'riding name mismatch for ' + expected.code + ': ' + district.name);
  assert(district.region === expected.region, district.name + ': expected region ' + expected.region + ', found ' + district.region);
  assert(district.nation === 'Canada', district.name + ' nation should be Canada, found ' + district.nation);
  assert(district.weight === expected.electors, district.name + ': expected ' + expected.electors + ' electors, found ' + district.weight);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  regionWeights[district.region] = (regionWeights[district.region] ?? 0) + district.weight;
  regionMembers[district.region] = (regionMembers[district.region] ?? []).concat([district.id]);
  totalWeight += district.weight;

  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' has an invalid SVG path');
  assert(district.path.length > 20, district.id + ' path is unexpectedly tiny');
  totalPathChars += district.path.length;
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
  const keys = Object.keys(blocs);
  assert(keys.length >= 3 && keys.length <= EXPECTED_BLOCS.length, district.id + ' has unexpected bloc count ' + keys.length);
  assert(keys.every(key => EXPECTED_BLOCS.includes(key)), district.id + ' uses an unknown CANADA bloc');
  assert(keys.every(key => typeof blocs[key] === 'number' && blocs[key] > 0 && blocs[key] <= 0.8),
    district.id + ' has invalid bloc share');
  const blocSum = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-6, district.id + ' bloc shares sum to ' + blocSum);
  if (district.region === 'Quebec') {
    assert(blocs.quebec_sovereigntists > 0, district.id + ' Quebec riding needs quebec_sovereigntists');
  } else {
    assert(!('quebec_sovereigntists' in blocs), district.id + ' non-Quebec riding must not use quebec_sovereigntists');
  }
  profileSignatures.add(JSON.stringify(blocs));
}
assert(districtIds.size === 343, 'expected 343 unique riding ids');
assert(expectedBySlug.size === 343, 'every reference riding must be present');
assert(totalWeight === 28731275, 'elector weights should sum to 28,731,275, found ' + totalWeight);
assert(JSON.stringify(Object.keys(regionCounts).sort()) === JSON.stringify(Object.keys(EXPECTED_APPORTIONMENT).sort()),
  'province/territory coverage mismatch');
for (const [region, seats] of Object.entries(EXPECTED_APPORTIONMENT)) {
  assert(regionCounts[region] === seats, region + ': expected ' + seats + ' ridings, found ' + regionCounts[region]);
}
assert(regionWeights['Ontario'] === 11048632 && regionWeights['Quebec'] === 6680684 && regionWeights['Nunavut'] === 21912,
  'official provincial elector totals mismatch');
assert(profileSignatures.size > 40, 'local bloc profiles should vary across ridings, found ' + profileSignatures.size + ' signatures');
assert(totalPathChars < 500000, 'Canada path geometry is unexpectedly large: ' + totalPathChars + ' chars');

// Official current names: Bill C-25 renames and accent/hyphen/ligature forms.
for (const name of RENAMED_2026) {
  assert(districtNames.has(name), 'missing current Bill C-25 riding name ' + name);
}
for (const name of REMOVED_NAMES) {
  assert(!districtNames.has(name), 'pre-Bill C-25 name should not remain: ' + name);
}
for (const name of [
  "Mont-Saint-Bruno\\u2014L'Acadie",
  "Ville-Marie\\u2014Le Sud-Ouest\\u2014\\u00cele-des-S\\u0153urs",
  "M\\u00e9gantic\\u2014L'\\u00c9rable\\u2014Lotbini\\u00e8re",
  'Gasp\\u00e9sie\\u2014Les \\u00celes-de-la-Madeleine\\u2014Listuguj',
  'C\\u00f4te-Nord\\u2014Kawawachikamach\\u2014Nitassinan',
  'Honor\\u00e9-Mercier',
  'Qu\\u00e9bec Centre',
]) {
  assert(districtNames.has(name), 'missing accented/hyphenated riding name ' + name);
}
for (const [name, electors] of [
  ['Avalon', 70859],
  ['Cape Spear\\u2014Mount Pearl\\u2014Paradise', 69828],
  ['Toronto Centre', 92863],
  ['Vall\\u00e9e-du-Haut-Saint-Laurent', 103422],
  ['Nunavut', 21912],
]) {
  const riding = districtByName.get(name);
  assert(riding && riding.weight === electors, 'weight mismatch for ' + name);
}

// Groups are 13 province/territory metadata groups covering all 343 ridings.
const groupIds = new Set();
const covered = new Set();
let groupSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.name in EXPECTED_APPORTIONMENT, 'unexpected group ' + group.name);
  assert(group.seats === EXPECTED_APPORTIONMENT[group.name], group.name + ' group seats mismatch');
  assert(group.allocation === undefined && group.threshold === undefined, group.name + ' should be metadata only');
  const expectedMembers = [...regionMembers[group.name]].sort();
  assert(JSON.stringify([...group.districtIds].sort()) === JSON.stringify(expectedMembers),
    group.name + ' group districtIds do not match its ridings');
  assert(group.districtIds.length === group.seats, group.name + ' group size mismatch');
  for (const id of group.districtIds) {
    assert(!covered.has(id), 'riding ' + id + ' belongs to two groups');
    assert(districtById.get(id)?.region === group.name, 'riding ' + id + ' is in the wrong group');
    covered.add(id);
  }
  groupSeats += group.seats;
}
assert(groupIds.size === 13 && groupSeats === 343 && covered.size === 343, 'group coverage/seat total mismatch');

// Modes, copy and unit words.
assert(JSON.stringify(availableElectionModes('CANADA')) === JSON.stringify(['district-fptp', 'national-pr']),
  'unexpected Canada modes ' + JSON.stringify(availableElectionModes('CANADA')));
assert(isDistrictMode('district-fptp') && !isDistrictMode('national-pr'), 'isDistrictMode mismatch');
assert(!isNationalListMode('CANADA', 'district-fptp'), 'Canada riding FPTP is not a national list');
assert(districtSeatCount('CANADA', 'district-fptp') === 343, 'districtSeatCount for Canada should be 343');
assert(districtSeatCount('CANADA', 'national-pr') === 0, 'national-pr seat count should be 0');
assert(electionModeLabel('CANADA', 'district-fptp') === 'House of Commons first past the post',
  'Canada mode label override missing');
const modeDescription = electionModeDescription('CANADA', 'district-fptp');
assert(/343 single-member ridings/.test(modeDescription), 'description should mention 343 single-member ridings');
assert(/10 provinces/.test(modeDescription) && /3 territories/.test(modeDescription), 'description should mention 10 provinces and 3 territories');
assert(/172/.test(modeDescription), 'description should mention the 172-seat majority');
assert(/Bloc Qu\\u00e9b\\u00e9cois/.test(modeDescription) && /Quebec/.test(modeDescription),
  'description should explain the Bloc Québécois Quebec scope');
const summary = modeSummary('CANADA', 'district-fptp');
assert(/343 ridings/.test(summary) && /10 provinces/.test(summary) && /3 territories/.test(summary) && /172/.test(summary),
  'mode summary mismatch: ' + summary);
const words = unitWordsForCountry('CANADA');
assert(words.district.one === 'riding' && words.district.many === 'ridings' && words.district.label === 'Ridings',
  'Canada district unit words must be riding/ridings');
assert(words.region.one === 'province or territory' && words.region.many === 'provinces and territories'
  && words.region.label === 'Provinces & territories', 'Canada region unit words must be provinces and territories');

// Party scopes apply against exact district region names.
const bloc = { scope: ['Quebec'] };
for (const district of config.districts) {
  const allowed = districtAllowsParty(district, bloc, config);
  if (district.region === 'Quebec') assert(allowed, 'Bloc scope should contest ' + district.id);
  else assert(!allowed, 'Bloc scope must not contest ' + district.id + ' (' + district.region + ')');
  assert(districtAllowsParty(district, {}, config), 'unscoped national parties must contest every riding');
  assert(districtAllowsParty(district, { scope: ['Catalonia'] }, config), 'foreign scopes must be ignored');
}
assert(JSON.stringify(sanitizePartyScope(['Quebec'], 'CANADA')) === JSON.stringify(['Quebec']), 'sanitizePartyScope should keep Quebec');

// Geometry orientation and bounds (north up, west left).
assert(minX <= 150 && maxX >= 850 && minY <= 20 && maxY >= 680, 'Canada map does not fill the 1000x700 canvas plausibly');
assert(maxX - minX > 700 && maxY - minY > 600, 'Canada map extent is too small');
const label = name => {
  const riding = districtByName.get(name);
  assert(riding, 'missing riding for label check: ' + name);
  return riding.label;
};
for (const [north, south] of [
  ['Nunavut', 'Toronto Centre'],
  ['Yukon', 'Vancouver Centre'],
  ['Northwest Territories', 'Edmonton Centre'],
  ['Nunavut', 'Edmonton Centre'],
  ['Northwest Territories', 'Calgary Centre'],
]) {
  assert(label(north)[1] < label(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['Yukon', 'Cape Spear\\u2014Mount Pearl\\u2014Paradise'],
  ['Vancouver Centre', 'Toronto Centre'],
  ['Victoria', 'Halifax'],
  ['Vancouver Centre', "St. John's East"],
  ['Vancouver Centre', 'Outremont'],
]) {
  assert(label(west)[0] < label(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}

// FPTP allocation fixtures: tie, three-way tie, zero votes, tactical squeeze, empty ballots.
const ids = [1, 2, 3, 4, 5];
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

// Empty tallies: chamber size stays 343, no seats are awarded.
const empty = allocateDistrictSeats('district-fptp', config, [], ids);
assert(empty.mode === 'district-fptp' && empty.totalSeats === 343 && empty.groups.length === 0,
  'empty Canada FPTP allocation should keep totalSeats 343 with no groups');
assert(empty.districts.length === 343, 'empty Canada FPTP allocation should still list 343 districts');
assert(empty.districts.every(result => result.winners.length === 0 && Object.keys(result.seats).length === 0),
  'empty tallies must not award any seats');
assert(Object.values(empty.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'empty tallies must produce zero total seats awarded');

// Uniform 343-riding fixture: candidate 1 sweeps every riding.
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const uniformTallies = config.districts.map(district => ({ districtId: district.id, votes: uniformVotes }));
const uniform = allocateDistrictSeats('district-fptp', config, uniformTallies, ids);
assert(uniform.mode === 'district-fptp' && uniform.totalSeats === 343 && uniform.groups.length === 0,
  'uniform fixture mode/totalSeats/groups mismatch');
assert(uniform.districts.length === 343, 'uniform fixture should have 343 district results');
assert((uniform.seatsByParty['1'] ?? 0) === 343 && Object.keys(uniform.seatsByParty).length === 1,
  'uniform fixture should award all 343 seats to candidate 1, found ' + JSON.stringify(uniform.seatsByParty));
for (const result of uniform.districts) {
  assert(result.winners.length === 1 && result.winners[0] === 1 && result.seats['1'] === 1
    && Object.values(result.seats).reduce((sum, count) => sum + count, 0) === 1,
    result.districtId + ' should award exactly one seat to candidate 1');
  assert(result.rawVotes && result.votes, result.districtId + ' should record final and raw votes');
}
assert(Object.values(uniform.seatsByParty).reduce((sum, count) => sum + count, 0) === 343,
  'uniform fixture seat total must be 343');

// Region/bloc-based realistic fixture (Bloc contests Quebec only; Conservative Alberta/Saskatchewan; NDP urban cores).
const candidate = (id, party, extra = {}) => ({
  id,
  party,
  name: party + ' leader',
  colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0],
  ...extra,
});
const candidates = [
  candidate(1, 'Liberal Party', { is_player: true, colour: '#dc2626' }),
  candidate(2, 'Conservative Party', { colour: '#2563eb' }),
  candidate(3, 'New Democratic Party', { colour: '#ea580c' }),
  candidate(4, 'Bloc Qu\\u00e9b\\u00e9cois', { colour: '#06b6d4', scope: ['Quebec'] }),
  candidate(5, 'Green Party', { colour: '#16a34a' }),
];
const votesFor = district => {
  if (district.region === 'Quebec') {
    if ((district.blocs.urban_progressives ?? 0) >= 0.35) {
      return { 1: 42, 2: 8, 3: 24, 4: 22, 5: 4 };
    }
    if ((district.blocs.quebec_sovereigntists ?? 0) >= 0.45) {
      return { 1: 24, 2: 12, 3: 8, 4: 52, 5: 4 };
    }
    return { 1: 30, 2: 14, 3: 10, 4: 40, 5: 6 };
  }
  if (district.region === 'Alberta' || district.region === 'Saskatchewan') {
    return { 1: 24, 2: 56, 3: 10, 4: 0, 5: 10 };
  }
  if (district.region === 'Yukon' || district.region === 'Northwest Territories' || district.region === 'Nunavut') {
    return { 1: 34, 2: 24, 3: 32, 4: 0, 5: 10 };
  }
  if ((district.blocs.urban_progressives ?? 0) >= 0.4) {
    return { 1: 32, 2: 18, 3: 38, 4: 0, 5: 12 };
  }
  return { 1: 42, 2: 34, 3: 14, 4: 0, 5: 10 };
};
const tallies = config.districts.map(district => ({ districtId: district.id, votes: votesFor(district) }));
const result = allocateDistrictSeats('district-fptp', config, tallies, candidates);
assert(result.mode === 'district-fptp' && result.totalSeats === 343 && result.groups.length === 0,
  'Canada fixture mode/totalSeats/groups mismatch');
assert(result.districts.length === 343, 'Canada fixture should have 343 district results');
const seatTotal = Object.values(result.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(seatTotal === 343, 'Canada fixture seats must sum to 343, found ' + seatTotal);
assert((result.seatsByParty['4'] ?? 0) > 0, 'Bloc Qu\\u00e9b\\u00e9cois should win seats in Quebec');
assert((result.seatsByParty['1'] ?? 0) > 0 && (result.seatsByParty['2'] ?? 0) > 0 && (result.seatsByParty['3'] ?? 0) > 0,
  'fixture should elect Liberal, Conservative and NDP ridings too: ' + JSON.stringify(result.seatsByParty));
let blocQuebecWins = 0;
for (const districtResult of result.districts) {
  const district = districtById.get(districtResult.districtId);
  assert(districtResult.winners.length === 1 && districtResult.seats[String(districtResult.winners[0])] === 1,
    district.id + ' should elect exactly one MP');
  if (districtResult.winners[0] === 4) {
    assert(district.region === 'Quebec', 'Bloc Qu\\u00e9b\\u00e9cois must not win outside Quebec: ' + district.id);
    blocQuebecWins += 1;
  }
}
assert(blocQuebecWins === (result.seatsByParty['4'] ?? 0), 'Bloc Quebec seat count mismatch');

// Seat-based mandate helpers and the 172-seat majority boundary.
const pollResults = candidates.map(entry => ({
  candidate: entry,
  votes: 100000,
  percentage: 20,
  seats: result.seatsByParty[String(entry.id)] ?? 0,
}));
assert(Math.abs(mandateShareForParties(pollResults, ['Liberal Party'])
  - (result.seatsByParty['1'] ?? 0) / 343 * 100) < 1e-9, 'mandateShareForParties should use seats');
assert(Math.abs(mandateShareForCandidate(pollResults, 'Liberal Party')
  - (result.seatsByParty['1'] ?? 0) / 343 * 100) < 1e-9, 'mandateShareForCandidate should use seats');
const scores = mandateScores(pollResults);
const scoreTotal = Object.values(scores).reduce((sum, value) => sum + value, 0);
assert(Math.abs(scoreTotal - 100) < 1e-9, 'mandateScores should sum to 100');
const majorityBoundary = [
  { candidate: { party: 'A', id: 1 }, votes: 1, percentage: 50.1, seats: 172 },
  { candidate: { party: 'B', id: 2 }, votes: 1, percentage: 49.9, seats: 171 },
];
assert(mandateShareForParties(majorityBoundary, ['A']) > 50, '172 of 343 seats must be a majority');
assert(mandateShareForParties(majorityBoundary, ['B']) < 50, '171 of 343 seats must not be a majority');
assert(Math.floor(343 / 2) + 1 === 172, 'majority formula should give 172 of 343');

// Save round-trip and corruption rejection.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const pollResultsFull = candidates.map(entry => ({
  candidate: entry,
  votes: 100000,
  percentage: 20,
  seats: result.seatsByParty[String(entry.id)] ?? 0,
}));
const rawSave = {
  country: 'CANADA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData,
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-fptp' },
  pollResults: pollResultsFull,
  initialPollResults: { 'Liberal Party': 34, 'Conservative Party': 34, 'New Democratic Party': 17, 'Bloc Qu\\u00e9b\\u00e9cois': 7, 'Green Party': 8 },
  districtResults: result,
  previousElection: {
    mode: 'district-fptp',
    seatsByParty: { 'Liberal Party': 172, 'Conservative Party': 140, 'New Democratic Party': 25, 'Bloc Qu\\u00e9b\\u00e9cois': 5, 'Green Party': 1 },
    parties: ['Liberal Party', 'Conservative Party', 'New Democratic Party', 'Bloc Qu\\u00e9b\\u00e9cois', 'Green Party'],
    term: 1,
  },
  sittingParliament: {
    mode: 'district-fptp',
    totalSeats: 343,
    seatsByParty: { 'Liberal Party': 172, 'Conservative Party': 140, 'New Democratic Party': 25, 'Bloc Qu\\u00e9b\\u00e9cois': 5, 'Green Party': 1 },
    parties: ['Liberal Party', 'Conservative Party', 'New Democratic Party', 'Bloc Qu\\u00e9b\\u00e9cois', 'Green Party'],
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Canada FPTP save should normalize');
assert(normalized.electoralSystem?.mode === 'district-fptp', 'district-fptp mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-fptp', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 343, 'totalSeats 343 must survive save normalization');
assert(normalized.districtResults?.districts.length === 343, '343 riding results must survive save normalization');
assert(normalized.districtResults?.groups.length === 0, 'FPTP save must have no PR group results');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(result.seatsByParty),
  'seatsByParty must survive save round-trip');
assert(normalized.previousElection?.mode === 'district-fptp' && normalized.sittingParliament?.mode === 'district-fptp',
  'district-fptp previousElection/sittingParliament modes must survive normalization');
assert(normalized.sittingParliament?.totalSeats === 343, 'sittingParliament should total 343 seats');

const badTotal = structuredClone(rawSave);
badTotal.districtResults = { ...result, totalSeats: 342 };
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'inconsistent totalSeats 342 should drop district results during save normalization');
const missingRiding = structuredClone(rawSave);
missingRiding.districtResults = { ...result, districts: result.districts.slice(1) };
assert(normalizeGameState(missingRiding)?.districtResults === undefined,
  'missing riding result should drop district results');
const extraGroup = structuredClone(rawSave);
extraGroup.districtResults = { ...result, groups: [{ groupId: 'ontario', votes: {}, seats: {} }] };
assert(normalizeGameState(extraGroup)?.districtResults === undefined,
  'unexpected PR group in FPTP save should be rejected');
const inflatedSeats = structuredClone(rawSave);
inflatedSeats.districtResults = { ...result, seatsByParty: { ...result.seatsByParty, '1': (result.seatsByParty['1'] ?? 0) + 1 } };
assert(normalizeGameState(inflatedSeats)?.districtResults === undefined,
  'party seat total above 343 must be rejected');
const wrongMode = structuredClone(rawSave);
wrongMode.electoralSystem = { mode: 'district-pr' };
const wrongModeNormalized = normalizeGameState(wrongMode);
assert(wrongModeNormalized?.electoralSystem?.mode === 'national-pr',
  'unsupported district-pr save for Canada should fall back to national-pr');
const nationalDefault = structuredClone(rawSave);
delete nationalDefault.electoralSystem;
delete nationalDefault.districtResults;
assert(normalizeGameState(nationalDefault)?.electoralSystem?.mode === 'national-pr',
  'Canada save without an electoral system should default to national-pr');

// Atlas model and Declaration Night reveal for the 343 ridings.
const model = buildAtlasModel(normalized);
assert(model, 'Atlas model should build for Canada FPTP results');
assert(model.isFptp === true && model.isBlockVote === false && model.isParallelMixed === false
  && model.mixedMember === false && model.nationalList === false, 'Atlas mode flags mismatch');
assert(model.result.mode === 'district-fptp' && model.result.groups.length === 0, 'Atlas result mode/groups mismatch');
assert(model.totalSeats === 343 && model.majoritySeats === 172, 'Atlas should expose 343 seats and a 172-seat majority');
assert(model.districts.length === 343 && model.districtMap.size === 343, 'Atlas should expose 343 riding units');
assert(JSON.stringify(model.levels) === JSON.stringify(['district', 'region']),
  'Canada Atlas should expose district and region levels, found ' + JSON.stringify(model.levels));
assert(model.regions.length === 13 && model.nations.length === 0, 'Atlas should expose 13 provinces/territories and no nation level');
const atlasRegions = new Map(model.regions.map(region => [region.name, region]));
for (const [regionName, seats] of Object.entries(EXPECTED_APPORTIONMENT)) {
  const region = atlasRegions.get(regionName);
  assert(region, 'Atlas missing region ' + regionName);
  assert(region.members.length === seats, regionName + ' Atlas member count mismatch');
  assert(region.totalSeats === seats, regionName + ' Atlas seat total should be ' + seats + ', found ' + region.totalSeats);
}
assert(model.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 343, 'Atlas region seat totals must sum to 343');
assert(model.seatParties.reduce((sum, party) => sum + party.seats, 0) === 343, 'Atlas party seat totals must sum to 343');
assert(model.districts.every(district => district.seatsAtStake === 1 && district.winnerSeats === 1 && district.hasResult && district.winnerId),
  'every Canada Atlas riding should have one seat at stake, a result and one winner');
assert(model.unitWords.district.one === 'riding' && model.unitWords.district.many === 'ridings',
  'Atlas unit words should use ridings');
assert(model.unitWords.region.one === 'province or territory', 'Atlas region unit words should use provinces and territories');
assert(winnerModeNoun(model) === 'winner', 'Canada Atlas units should use winner terminology');
const quebecRegion = atlasRegions.get('Quebec');
assert(quebecRegion && quebecRegion.seats['4'] === blocQuebecWins, 'Quebec Atlas aggregate Bloc seats mismatch');
assert(atlasRegions.get('Ontario')?.totalSeats === 122 && atlasRegions.get('Nunavut')?.totalSeats === 1,
  'Ontario/Nunavut region seat totals mismatch');
const blocStandingOutside = model.districts.filter(district => district.region !== 'Quebec' && district.standing.has('4'));
assert(blocStandingOutside.length === 0, 'Bloc Qu\\u00e9b\\u00e9cois should not be standing outside Quebec in Atlas');
const blocStandingInside = model.districts.filter(district => district.region === 'Quebec' && district.standing.has('4'));
assert(blocStandingInside.length === 78, 'Bloc Qu\\u00e9b\\u00e9cois should be standing in all 78 Quebec ridings');
const atlasToronto = model.districtMap.get('toronto-centre');
assert(atlasToronto && atlasToronto.name === 'Toronto Centre' && atlasToronto.region === 'Ontario' && atlasToronto.winnerSeats === 1,
  'Atlas Toronto Centre unit mismatch');
const atlasMontSaintBruno = model.districtMap.get('mont-saint-bruno-lacadie');
assert(atlasMontSaintBruno && atlasMontSaintBruno.name === "Mont-Saint-Bruno\\u2014L'Acadie",
  'Atlas accented/hyphenated riding lookup mismatch');

const plan = buildAtlasRevealPlan(model);
assert(plan, 'Reveal plan should build for Canada FPTP results');
assert(plan.steps.length === 343, 'Reveal plan should declare 343 riding steps, found ' + plan.steps.length);
assert(plan.totalSeats === 343, 'Reveal plan totalSeats should be 343');
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 343, 'Reveal plan steps should award all 343 seats');
assert(plan.steps.every(step => step.districtIds.length === 1 && step.seatsCount === 1 && Object.keys(step.seats).length === 1),
  'each Canada reveal step should declare one riding and one seat');
assert(plan.districtOrder.length === 343 && new Set(plan.districtOrder).size === 343,
  'Reveal plan districtOrder should list all 343 ridings once');
assert(plan.steps.every(step => step.atMs > 0), 'Reveal step times should be positive');
assert(plan.totalMs === plan.steps[plan.steps.length - 1].atMs, 'Reveal totalMs should match final declaration time');
assert(plan.totalMs >= 10000, 'Reveal should last at least 10 seconds, got ' + plan.totalMs);

console.log('Canada district verification');
console.log('  343 ridings · 13 provinces/territories (10 provinces + 3 territories) · 172-seat majority');
console.log('  Official 2023 Representation Order geometry (Statistics Canada generalized cartographic) + Elections Canada names/electors');
console.log('  Bill C-25 (16 Sep 2026) renames, accents, hyphens, weights and Bloc Quebec scope verified');
console.log('  FPTP fixtures: tie -> lower id, three-way tie, zero-vote guard, tactical squeeze, uniform 343-seat sweep');
console.log('  Atlas/reveal: 343 ridings, 13 regions, 172 majority, 343 one-seat reveal steps, save round-trip and corruption guards');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canada-districts-'));
try {
  const entry = path.join(tempDir, 'verify-canada-districts.ts');
  const bundle = path.join(tempDir, 'verify-canada-districts.mjs');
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
