#!/usr/bin/env node
// Deterministic verification for Uruguay's Chamber of Representatives
// district-PR map and 2024 legislative reference (19 departments, 99 seats,
// 50-seat majority, 2024 apportionment, official Chamber/Senate results,
// art. 9(c) candidate/department nuance), plus the preserved presidential
// projection map, live district projection, Atlas, Declaration Night and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const presidentialReferenceFile = path.join(root, 'scripts/data/uruguay-2024-presidential.json');
const parliamentaryReferenceFile = path.join(root, 'scripts/data/uruguay-2024-parliamentary.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Uruguay district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(presidentialReferenceFile)) fail('scripts/data/uruguay-2024-presidential.json is missing');
if (!fs.existsSync(parliamentaryReferenceFile)) fail('scripts/data/uruguay-2024-parliamentary.json is missing');
if (!fs.existsSync(countriesFile)) fail('public/data/countries.json is missing');
if (!fs.existsSync(partiesFile)) fail('public/data/parties.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const presidentialReference = JSON.parse(fs.readFileSync(presidentialReferenceFile, 'utf8'));
const parliamentaryReference = JSON.parse(fs.readFileSync(parliamentaryReferenceFile, 'utf8'));
const countries = JSON.parse(fs.readFileSync(countriesFile, 'utf8'));
const partyCatalog = JSON.parse(fs.readFileSync(partiesFile, 'utf8'));

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtMethod,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan, ATLAS_REVEAL_MIN_MS } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { countryCardTags, countryDisplayName } from ${JSON.stringify(path.join(root, 'src/lib/countryMetadata.ts'))};
import {
  presidentialRegionWeights,
  presidentialUnitCount,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(verifyRoot + '/' + relative, 'utf8'));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const COUNTRY = 'URUGUAY';
const countries = readJson('public/data/countries.json');
const country = countries.URUGUAY;
const presets = readJson('public/data/parties.json').URUGUAY ?? [];
const presidentialRef = readJson('scripts/data/uruguay-2024-presidential.json');
const parliamentaryRef = readJson('scripts/data/uruguay-2024-parliamentary.json');
const config = getCountryDistricts(COUNTRY);
assert(config, 'URUGUAY must have a districts.json entry');

const BLOC_IDS = [
  'broad_front_progressives',
  'national_party_traditionalists',
  'colorado_liberals',
  'cabildo_open_nationalists',
  'independent_social_liberals',
];
const BLOC_LEMAS = {
  broad_front_progressives: ['fa', 'ap'],
  national_party_traditionalists: ['pn', 'pcn'],
  colorado_liberals: ['pc'],
  cabildo_open_nationalists: ['ca', 'is'],
  independent_social_liberals: ['pi', 'peri', 'pca', 'ar'],
};
const EXPECTED_NAMES = {
  montevideo: 'Montevideo',
  artigas: 'Artigas',
  canelones: 'Canelones',
  'cerro-largo': 'Cerro Largo',
  colonia: 'Colonia',
  durazno: 'Durazno',
  flores: 'Flores',
  florida: 'Florida',
  lavalleja: 'Lavalleja',
  maldonado: 'Maldonado',
  paysandu: 'Paysandú',
  'rio-negro': 'Río Negro',
  rivera: 'Rivera',
  rocha: 'Rocha',
  salto: 'Salto',
  'san-jose': 'San José',
  soriano: 'Soriano',
  tacuarembo: 'Tacuarembó',
  'treinta-y-tres': 'Treinta y Tres',
};
const LEMA_ORDER = Object.keys(presidentialRef.lemaLabels);
const EXPECTED_APPORTIONMENT = {
  montevideo: 38,
  artigas: 2,
  canelones: 16,
  'cerro-largo': 2,
  colonia: 4,
  durazno: 2,
  flores: 2,
  florida: 2,
  lavalleja: 2,
  maldonado: 5,
  paysandu: 3,
  'rio-negro': 2,
  rivera: 3,
  rocha: 2,
  salto: 4,
  'san-jose': 3,
  soriano: 2,
  tacuarembo: 3,
  'treinta-y-tres': 2,
};
const EXPECTED_CHAMBER_SEATS = { fa: 48, pn: 29, pc: 17, pi: 1, ap: 0, peri: 0, pca: 0, is: 2, ar: 0, pcn: 0, ca: 2 };
const EXPECTED_SENATE_SEATS = { fa: 16, pn: 9, pc: 5, pi: 0, ap: 0, peri: 0, pca: 0, is: 0, ar: 0, pcn: 0, ca: 0 };
const EXPECTED_CANDIDATE_DEPARTMENT_TOTALS = {
  montevideo: 38, artigas: 2, canelones: 18, 'cerro-largo': 2, colonia: 3, durazno: 2,
  flores: 2, florida: 2, lavalleja: 2, maldonado: 5, paysandu: 3, 'rio-negro': 2,
  rivera: 3, rocha: 2, salto: 3, 'san-jose': 3, soriano: 2, tacuarembo: 3, 'treinta-y-tres': 2,
};

function dhondt(votes, keys, seats) {
  const allocation = Object.fromEntries(keys.map(key => [key, 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQuotient = -1;
    for (const key of keys) {
      const quotient = (votes[key] ?? 0) / (allocation[key] + 1);
      if (quotient > bestQuotient
        || (quotient === bestQuotient && best !== undefined
          && ((votes[key] ?? 0) > (votes[best] ?? 0)
            || ((votes[key] ?? 0) === (votes[best] ?? 0) && keys.indexOf(key) < keys.indexOf(best))))) {
        best = key;
        bestQuotient = quotient;
      }
    }
    if (best === undefined || (votes[best] ?? 0) <= 0) break;
    allocation[best] += 1;
  }
  return allocation;
}
const positiveSeats = allocation => Object.fromEntries(Object.entries(allocation).filter(([, count]) => count > 0));
const canonical = value => Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));

// 1. 2024 legislative reference, apportionment and official national results.
const meta = parliamentaryRef.meta;
assert(meta.totalRegisteredVoters === 2727120, 'parliamentary reference registered voters must total 2,727,120');
assert(meta.totalValidLemaVotes === 2324147, 'parliamentary reference valid lema votes must total 2,324,147');
assert(meta.checkedDate === '2026-12-29', 'parliamentary reference checked date mismatch');
assert(meta.nextNationalElection === '2029-10-28' && meta.nextRunoff === '2029-11-25',
  'next national election dates should be 28 Oct 2029 and 25 Nov 2029');
assert(/Acta N\.° 10755/.test(meta.source) && /Circular N\.° 11\.910/.test(meta.source)
  && /INE/.test(meta.source), 'parliamentary source should cite Acta 10755, Circular 11910 and INE');

const chamber = parliamentaryRef.chamber;
const senate = parliamentaryRef.senate;
assert(chamber.seats === 99 && chamber.majority === 50, 'Chamber must be 99 seats with a 50-seat majority');
assert(senate.seats === 30 && senate.majority === 16, 'Senate must be 30 seats with a 16-seat majority');
assert(chamber.termYears === 5 && senate.termYears === 5, 'both chambers have five-year terms');
assert(senate.plusVicePresident === true, 'Senate reference should note the Vice-President presides');
assert(JSON.stringify(chamber.apportionment) === JSON.stringify(EXPECTED_APPORTIONMENT),
  '2024 Chamber apportionment must match Circular 11910 / Acta 10755: ' + JSON.stringify(chamber.apportionment));
assert(Object.keys(EXPECTED_APPORTIONMENT).length === 19
  && Object.values(EXPECTED_APPORTIONMENT).reduce((sum, seats) => sum + seats, 0) === 99,
  'official apportionment must cover 19 departments and total 99');
assert(Object.values(EXPECTED_APPORTIONMENT).every(seats => seats >= 2), 'every department must have at least 2 seats');
assert(JSON.stringify(chamber.nationalSeatsByLema) === JSON.stringify(EXPECTED_CHAMBER_SEATS),
  '2024 Chamber national seats must be FA 48, PN 29, PC 17, IS 2, CA 2, PI 1');
assert(JSON.stringify(senate.nationalSeatsByLema) === JSON.stringify(EXPECTED_SENATE_SEATS),
  '2024 Senate national seats must be FA 16, PN 9, PC 5');

const presidentDepartments = presidentialRef.departments;
assert(presidentDepartments.length === 19, 'presidential reference must list 19 departments');
const nationalVotes = Object.fromEntries(LEMA_ORDER.map(lema => [
  lema,
  presidentDepartments.reduce((sum, row) => sum + row.votes2024[lema], 0),
]));
assert(Object.values(nationalVotes).reduce((sum, value) => sum + value, 0) === 2324147,
  '2024 lema votes must sum to 2,324,147');
assert(JSON.stringify(positiveSeats(dhondt(nationalVotes, LEMA_ORDER, 99))) === JSON.stringify(positiveSeats(EXPECTED_CHAMBER_SEATS)),
  'national D’Hondt on 2024 lema votes must reproduce official Chamber seats');
assert(JSON.stringify(positiveSeats(dhondt(nationalVotes, LEMA_ORDER, 30))) === JSON.stringify(positiveSeats(EXPECTED_SENATE_SEATS)),
  'national D’Hondt on 2024 lema votes must reproduce official Senate seats');
assert(nationalVotes.fa === 1071826 && nationalVotes.pn === 655426 && nationalVotes.pc === 392592
  && nationalVotes.is === 65796 && nationalVotes.ca === 60549 && nationalVotes.pi === 41618,
  '2024 national lema votes mismatch');

// Candidate-department table (INE 3.8.5) vs statutory seat apportionment (art. 9(c) nuance).
const candidateDepartment = chamber.candidateDepartmentSeatsByLema;
assert(Object.keys(candidateDepartment).length === 19, 'candidate-department table must cover 19 departments');
const candidateDepartmentTotals = Object.fromEntries(Object.keys(EXPECTED_CANDIDATE_DEPARTMENT_TOTALS).map(id => [
  id,
  Object.values(candidateDepartment[id] ?? {}).reduce((sum, count) => sum + count, 0),
]));
assert(JSON.stringify(candidateDepartmentTotals) === JSON.stringify(EXPECTED_CANDIDATE_DEPARTMENT_TOTALS),
  'INE 3.8.5 candidate-department seat counts mismatch');
assert(Object.values(candidateDepartmentTotals).reduce((sum, count) => sum + count, 0) === 99,
  'candidate-department seats must sum to 99');
assert(candidateDepartmentTotals.canelones === 18 && candidateDepartmentTotals.colonia === 3
  && candidateDepartmentTotals.salto === 3 && EXPECTED_APPORTIONMENT.canelones === 16
  && EXPECTED_APPORTIONMENT.colonia === 4 && EXPECTED_APPORTIONMENT.salto === 4,
  'art. 9(c) candidate-department vs apportionment nuance should be 18/3/3 vs 16/4/4');
const candidateByLema = Object.fromEntries(LEMA_ORDER.map(lema => [lema, 0]));
for (const row of Object.values(candidateDepartment)) {
  for (const [lema, count] of Object.entries(row)) {
    assert(lema in candidateByLema, 'unknown lema in candidate-department table: ' + lema);
    assert(Number.isInteger(count) && count > 0, 'invalid candidate-department seat count');
    candidateByLema[lema] += count;
  }
}
assert(JSON.stringify(candidateByLema) === JSON.stringify(EXPECTED_CHAMBER_SEATS),
  'candidate-department seat table must sum to official national Chamber seats by lema');
assert(/art\. 9\\(c\\)/i.test(chamber.candidateDepartmentNote)
  && /Canelones/.test(chamber.candidateDepartmentNote)
  && /Colonia/.test(chamber.candidateDepartmentNote) && /Salto/.test(chamber.candidateDepartmentNote),
  'candidate-department note should explain Ley 7.912 art. 9(c)');
assert(/59 seats/.test(chamber.notes) && /no statutory vote threshold/i.test(chamber.notes),
  'Chamber reference notes should record whole-quotient seats and absence of a statutory threshold');
assert(/sub-lema accumulation is permitted for the Senate/i.test(senate.notes)
  && /national-pr/.test(senate.notes),
  'Senate notes should record sub-lemas and the game national-pr copy limit');

// 2. Modes, copy, unit words, card tags and preserved presidential map settings.
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'Uruguay modes should be district-pr + national-pr');
assert(JSON.stringify(availableElectionModes(COUNTRY)) === JSON.stringify(['district-pr', 'national-pr']),
  'availableElectionModes(URUGUAY) mismatch');
assert(config.mapKind === 'admin', 'Uruguay mapKind should be admin');
assert(config.presidentialUnit === 'district', 'Uruguay presidentialUnit should stay district');
assert(config.presidentialUnitLabels?.one === 'department' && config.presidentialUnitLabels?.many === 'departments',
  'Uruguay presidentialUnitLabels should stay department/departments');
assert(presidentialUnitCount(config) === 19, 'Uruguay presidential projection should resolve 19 units');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'Uruguay presidential rules should stay unchanged');
const presWeights = presidentialRegionWeights(COUNTRY);
assert(presWeights && Object.keys(presWeights).length === 19
  && Math.abs(Object.values(presWeights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'Uruguay presidential department weights should stay 19 and sum to 1');

assert(electionModeLabel(COUNTRY, 'district-pr') === 'Chamber of Representatives',
  'Uruguay district-pr label should be Chamber of Representatives');
const chamberDescription = electionModeDescription(COUNTRY, 'district-pr');
assert(/99-member Chamber/.test(chamberDescription) && /50 seats form a majority/.test(chamberDescription)
  && /Montevideo 38/.test(chamberDescription) && /Canelones 16/.test(chamberDescription)
  && /D’Hondt/.test(chamberDescription) && /Ley 7\\.912/.test(chamberDescription)
  && /no sub-lema accumulation/.test(chamberDescription)
  && /approximates this at party level/.test(chamberDescription)
  && /19 departments/.test(chamberDescription) && /no statutory threshold/.test(chamberDescription)
  && /sub-lemas, multiple lists/.test(chamberDescription) && /not modelled/.test(chamberDescription),
  'Chamber mode description should document apportionment, D’Hondt, approximation and limits');
assert(modeSummary(COUNTRY, 'district-pr') === '99 seats · 19 departments · D’Hondt · 50 majority',
  'Chamber mode summary mismatch: ' + modeSummary(COUNTRY, 'district-pr'));
assert(electionModeLabel(COUNTRY, 'national-pr') === 'Senate — national vote share',
  'national-pr label should expose the Senate copy without overclaiming');
const senateDescription = electionModeDescription(COUNTRY, 'national-pr');
assert(/30-member Senate/.test(senateDescription) && /16 seats form a majority/.test(senateDescription)
  && /D’Hondt/.test(senateDescription) && /same party\\/lema vote/.test(senateDescription)
  && /sub-lemas/.test(senateDescription) && /does not separately allocate the 30 Senate seats/.test(senateDescription)
  && /shared national vote-share/.test(senateDescription) && /not modelled/.test(senateDescription),
  'national-pr Senate copy should explain real Senate rules and the shared-mode limitation');
assert(modeSummary(COUNTRY, 'national-pr') === '30 Senate seats · national vote share decides the result',
  'national-pr summary mismatch');
assert(JSON.stringify(unitWordsForCountry(COUNTRY, 'district-pr').district)
  === JSON.stringify({ one: 'department', many: 'departments', label: 'Departments' }),
  'Uruguay Atlas unit words should be department/departments/Departments');
const tags = countryCardTags(COUNTRY);
assert(tags.hasMap && tags.districtCount === 19 && tags.presidential,
  'Uruguay card should report 19 departments, a map and presidential availability');
assert(countryDisplayName(COUNTRY) === 'Uruguay', 'Uruguay display name mismatch');

// 3. Districts, geometry, weights, bloc heuristic, groups and provenance.
assert(config.districts.length === 19, 'Uruguay map must have 19 departments');
assert(config.groups.length === 19, 'Uruguay config must have 19 Chamber groups');
assert(!isNationalListMode(COUNTRY, 'district-pr'), 'Uruguay should be 19 departmental groups, not a national list');
assert(districtSeatCount(COUNTRY, 'district-pr') === 99, 'Uruguay district-pr seat count should be 99');
assert(config.thresholds === undefined && config.leveling === undefined && config.nationalList === undefined,
  'Uruguay should not enable unrelated threshold/leveling/national-list rules');
assert(config.source?.source?.includes('geoBoundaries URY ADM1')
  && config.source.source.includes('Circular N.° 11.910')
  && config.source.source.includes('Acta N.° 10755')
  && config.source.source.includes('INE Anuario Estadístico Nacional 2024')
  && config.source.source.includes('Ley 7.912')
  && config.source.source.includes('Constitution'),
  'Uruguay source should cite map, apportionment, results and law');
assert(/ODbL|Open Data Commons/.test(config.source?.license ?? ''), 'Uruguay licence should credit ODbL');
const note = config.source?.note ?? '';
assert(/not an electoral college/i.test(note) && /curated approximations/i.test(note)
  && /2,727,120/.test(note) && /2,324,147/.test(note) && /blank and null/i.test(note)
  && /50-seat majority/.test(note) && /FA 48, PN 29, PC 17, IS 2, CA 2 and PI 1/.test(note)
  && /art\\. 9\\(c\\)/i.test(note) && /30 senators/.test(note) && /sub-lemas/.test(note)
  && /does not allocate its seats separately/.test(note),
  'Uruguay source note should document weights, profiles, Chamber approximation, art. 9(c), Senate and presidential nuance');

const referenceById = new Map(presidentDepartments.map(row => [row.id, row]));
const districtIds = new Set();
const districtById = new Map();
const seatByDistrict = new Map();
for (const district of config.districts) {
  assert(typeof district.id === 'string' && !districtIds.has(district.id), 'duplicate/invalid district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const row = referenceById.get(district.id);
  assert(row, 'unexpected department ' + district.id);
  assert(district.name === EXPECTED_NAMES[district.id], district.id + ' name mismatch');
  assert(district.nation === 'Uruguay', district.id + ' nation should be Uruguay');
  assert(district.weight === row.registeredVoters, district.id + ' weight must equal 2024 registered voters');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' invalid weight');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20
    && !/NaN|Infinity/.test(district.path), district.id + ' invalid SVG path');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value) && value >= 0 && value <= 1000)
    && district.label[1] <= 700, district.id + ' invalid label');
  assert(JSON.stringify(Object.keys(district.blocs ?? {})) === JSON.stringify(BLOC_IDS),
    district.id + ' bloc keys mismatch');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-9, district.id + ' bloc shares sum to ' + blocSum);
  assert(Object.values(district.blocs).every(value => value > 0 && value < 1), district.id + ' needs positive bloc shares');
  const mapped = {};
  for (const bloc of BLOC_IDS) {
    mapped[bloc] = BLOC_LEMAS[bloc].reduce((total, lema) => total + row.votes2024[lema], 0);
  }
  const grand = BLOC_IDS.reduce((total, bloc) => total + mapped[bloc], 0);
  const expected = {};
  for (const bloc of BLOC_IDS) expected[bloc] = Math.round((mapped[bloc] / grand) * 10000) / 10000;
  expected[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1)
    .reduce((total, bloc) => total + expected[bloc], 0)) * 10000) / 10000;
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(district.blocs[bloc] - expected[bloc]) < 1e-9,
      district.id + ' ' + bloc + ' share should derive from 2024 lema votes');
  }
}
assert(districtIds.size === 19, 'Uruguay must map all 19 departments');
assert(sumWeights(config) === 2727120, 'Uruguay registered-voter weights must total 2,727,120');
function sumWeights(cfg) {
  return cfg.districts.reduce((sum, district) => sum + district.weight, 0);
}
assert(districtById.get('artigas').label[1] < districtById.get('montevideo').label[1],
  'map should be north-up: Artigas above Montevideo');
assert(districtById.get('rocha').label[0] > districtById.get('colonia').label[0],
  'map should have east on the right: Rocha right of Colonia');
assert(districtById.get('montevideo').label[1] > districtById.get('rivera').label[1],
  'map should place Montevideo south of Rivera');

const groupIds = new Set();
let groupSeatTotal = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(districtIds.has(group.id), 'group id must match a department: ' + group.id);
  assert(group.seats === EXPECTED_APPORTIONMENT[group.id],
    group.id + ' seats should be ' + EXPECTED_APPORTIONMENT[group.id] + ', found ' + group.seats);
  assert(group.allocation === 'd-hondt', group.id + ' should use D’Hondt');
  assert(group.threshold === undefined, group.id + ' should have no statutory threshold');
  assert(Array.isArray(group.districtIds) && group.districtIds.length === 1 && group.districtIds[0] === group.id,
    group.id + ' group must map exactly its own department');
  seatByDistrict.set(group.id, group.seats);
  groupSeatTotal += group.seats;
}
assert(groupIds.size === 19 && groupSeatTotal === 99, 'Uruguay group seats must total 99 across 19 departments');
assert(config.districts.every(district => districtMethod(district) === 'fptp'),
  'district method field is unused/default for Uruguayan departments');

// 4. 2024 fixture allocation through the real allocator vs independent D’Hondt.
const lemaIds = Object.fromEntries(LEMA_ORDER.map((lema, index) => [lema, index + 1]));
const lemaCandidates = LEMA_ORDER.map(lema => lemaIds[lema]);
const fixtureTallies = presidentDepartments.map(row => ({
  districtId: row.id,
  votes: Object.fromEntries(LEMA_ORDER.map(lema => [String(lemaIds[lema]), row.votes2024[lema]])),
}));
const fixture = allocateDistrictSeats('district-pr', config, fixtureTallies, lemaCandidates);
assert(fixture.mode === 'district-pr' && fixture.totalSeats === 99, '2024 fixture total seats should be 99');
assert(fixture.districts.length === 19 && fixture.groups.length === 19, '2024 fixture should have 19 districts/groups');
assert(fixture.groups.every(group => Object.values(group.seats).reduce((sum, count) => sum + count, 0)
  === EXPECTED_APPORTIONMENT[group.groupId]), '2024 fixture group seats must match apportionment');
assert(Object.values(fixture.seatsByParty).reduce((sum, count) => sum + count, 0) === 99,
  '2024 fixture seatsByParty must total 99');
const fixtureByGroup = new Map(fixture.groups.map(group => [group.groupId, group]));
const directNational = Object.fromEntries(LEMA_ORDER.map(lema => [lema, 0]));
for (const row of presidentDepartments) {
  const expectedGroup = dhondt(row.votes2024, LEMA_ORDER, EXPECTED_APPORTIONMENT[row.id]);
  const actualGroup = fixtureByGroup.get(row.id);
  assert(actualGroup, 'missing fixture group for ' + row.id);
  for (const lema of LEMA_ORDER) {
    const id = String(lemaIds[lema]);
    assert((actualGroup.seats[id] ?? 0) === expectedGroup[lema],
      row.id + '/' + lema + ' fixture seats should match independent D’Hondt');
    directNational[lema] += actualGroup.seats[id] ?? 0;
  }
}
assert(Object.values(directNational).reduce((sum, count) => sum + count, 0) === 99,
  'direct departmental D’Hondt fixture should total 99');
assert(JSON.stringify(positiveSeats(directNational)) === JSON.stringify({ fa: 54, pn: 31, pc: 11, pi: 1, is: 1, ca: 1 }),
  'documented 2024 direct-department approximation mismatch: ' + JSON.stringify(directNational));
assert(JSON.stringify(positiveSeats(directNational)) !== JSON.stringify(positiveSeats(EXPECTED_CHAMBER_SEATS)),
  'direct departmental D’Hondt should be documented as differing from the official national-by-lema result');

// 5. Live campaign poll with the five-party roster and district projection.
function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
assert(presets.length === 5, 'Uruguay roster should have five parties');
seedRandom(20241027);
resetEngineState();
const liveCandidates = presets.map((party, index) => createCandidate(
  index + 1, party.name, party.party, party.prog_cons, party.nat_glob, party.env_eco,
  party.soc_cap, party.pac_mil, party.auth_ana, party.rel_sec, party.colour,
  party.swing, party.nascent_penalty, party.scope,
));
const votingData = generateVotingData(country);
assignVoterDistricts(COUNTRY, country);
const livePoll = conductPoll(
  votingData, liveCandidates, 1, country, false, undefined, undefined, undefined, config, { recordChoices: true },
);
assert(livePoll.blocStats?.length === 5, 'Uruguay live poll should have five bloc statistics');
assert(Array.isArray(livePoll.districtVotes) && livePoll.districtVotes.length === 19,
  'Uruguay live poll should project 19 department tallies');
const liveTallies = new Map(livePoll.districtVotes.map(tally => [tally.districtId, tally]));
for (const district of config.districts) {
  const tally = liveTallies.get(district.id);
  assert(tally, 'missing live tally for ' + district.id);
  const total = Object.values(tally.votes).reduce((sum, value) => sum + value, 0);
  assert(total > 0, district.id + ' live tally should have votes');
  assert(Object.keys(tally.votes).every(key => liveCandidates.some(candidate => String(candidate.id) === key)),
    district.id + ' live tally has unknown candidate id');
}
const liveResult = allocateDistrictSeats('district-pr', config, livePoll.districtVotes, liveCandidates);
assert(liveResult.totalSeats === 99 && liveResult.groups.length === 19 && liveResult.districts.length === 19,
  'live Uruguay allocation should return 99 seats, 19 departments/groups');
assert(Object.values(liveResult.seatsByParty).reduce((sum, count) => sum + count, 0) === 99,
  'live Uruguay seat total should sum to 99');
for (const group of liveResult.groups) {
  assert(Object.values(group.seats).reduce((sum, count) => sum + count, 0) === EXPECTED_APPORTIONMENT[group.groupId],
    group.groupId + ' live group seats should match apportionment');
}
const shareProfile = districtId => {
  const tally = liveTallies.get(districtId);
  const total = Object.values(tally.votes).reduce((sum, value) => sum + value, 0);
  return liveCandidates.map(candidate => ((tally.votes[String(candidate.id)] ?? 0) / total).toFixed(2)).join('/');
};
assert(shareProfile('montevideo') !== shareProfile('rivera'),
  'Montevideo and Rivera live department vote profiles should differ');
assert(new Set(config.districts.map(district => shareProfile(district.id))).size > 1,
  'Uruguay department vote profiles should vary locally');

// 6. Save normalization, Atlas model and 19-step Declaration Night reveal.
const pollResults = livePoll.results.map(result => ({
  candidate: result.candidate,
  votes: result.votes,
  percentage: result.percentage,
  seats: liveResult.seatsByParty[String(result.candidate.id)] ?? 0,
}));
const rawSave = {
  country: COUNTRY,
  phase: 'results',
  totalPolls: 20,
  currentPoll: 20,
  campaignTerm: 1,
  completedCampaignWeeks: 0,
  countryData: country,
  candidates: liveCandidates,
  playerCandidate: liveCandidates[0],
  pollResults,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: liveResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Uruguay district-pr save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Uruguay district-pr mode should survive normalization');
assert(normalized.districtResults?.totalSeats === 99
  && normalized.districtResults?.districts.length === 19
  && normalized.districtResults?.groups.length === 19,
  'Uruguay district result should round-trip with 19 departments/groups and 99 seats');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(liveResult.seatsByParty),
  'Uruguay seatsByParty should round-trip');
assert(normalized.pollResults.every(result => typeof result.seats === 'number'),
  'Uruguay saved poll results should retain seat counts');
const badTotal = structuredClone(rawSave);
badTotal.districtResults.totalSeats = 98;
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'wrong Uruguay totalSeats should be dropped on normalization');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups[0].seats = { ...badGroup.districtResults.groups[0].seats };
const firstKey = Object.keys(badGroup.districtResults.groups[0].seats)[0] ?? '1';
badGroup.districtResults.groups[0].seats[firstKey] = (badGroup.districtResults.groups[0].seats[firstKey] ?? 0) + 1;
assert(normalizeGameState(badGroup)?.districtResults === undefined,
  'inconsistent Uruguay group seats should be dropped on normalization');
const retiredMode = structuredClone(rawSave);
retiredMode.electoralSystem = { mode: 'district-fptp' };
retiredMode.districtResults = { ...liveResult, mode: 'district-fptp', groups: [], totalSeats: 19 };
const fallback = normalizeGameState(retiredMode);
assert(fallback?.electoralSystem?.mode === 'national-pr' && fallback.districtResults === undefined,
  'unoffered Uruguay FPTP mode should fall back to national-pr and drop district results');

const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for Uruguay district-pr');
assert(atlas.totalSeats === 99 && atlas.majoritySeats === 50, 'Atlas Uruguay should show 99 seats and 50 majority');
assert(atlas.districts.length === 19 && atlas.districts.every(district => district.hasResult),
  'Atlas Uruguay should show results for all 19 departments');
assert(atlas.regions.length === 0 && atlas.nations.length === 0 && atlas.levels.join(',') === 'district',
  'Atlas Uruguay should have a single department level');
assert(atlas.unitWords.district.one === 'department' && atlas.unitWords.district.many === 'departments',
  'Atlas Uruguay should use department words');
assert(!atlas.nationalList && atlas.seatAllocationLevel === 'district',
  'Atlas Uruguay should treat the 19 department groups as departmental PR');
for (const party of atlas.parties) {
  assert(party.seats === (liveResult.seatsByParty[party.key] ?? 0), 'Atlas party seats should match allocation');
}
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Uruguay Declaration Night plan should build');
assert(reveal.steps.length === 19 && reveal.districtOrder.length === 19
  && new Set(reveal.districtOrder).size === 19
  && reveal.districtOrder.every(id => districtIds.has(id)),
  'Uruguay reveal should declare each of the 19 departments once');
assert(reveal.totalSeats === 99, 'Uruguay reveal totalSeats should be 99');
assert(reveal.totalMs >= ATLAS_REVEAL_MIN_MS, 'Uruguay reveal should last at least 10 seconds');
assert(reveal.steps.every((step, index) => index === 0 || step.atMs > reveal.steps[index - 1].atMs),
  'Uruguay reveal step times should increase');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 99,
  'Uruguay reveal step seats should sum to 99');
for (const step of reveal.steps) {
  assert(step.districtIds.length === 1, 'Uruguay reveal step should declare one department');
  assert(step.seatsCount === EXPECTED_APPORTIONMENT[step.districtIds[0]],
    step.districtIds[0] + ' reveal step should award its apportioned seats');
}

console.log('Uruguay district verification');
console.log('  19 departments · Chamber 99 seats · D’Hondt · 50 majority · 2024 apportionment 38/16/5/4/4/3×4/2×10');
console.log('  2024 national D’Hondt: Chamber FA 48, PN 29, PC 17, IS 2, CA 2, PI 1 · Senate FA 16, PN 9, PC 5');
console.log('  Direct departmental approximation fixture: ' + Object.entries(positiveSeats(directNational))
  .map(([lema, seats]) => lema.toUpperCase() + ' ' + seats).join(', '));
console.log('  Live 5-party poll, Atlas, 19-step reveal, save round-trip and presidential map settings passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uruguay-districts-'));
try {
  const entry = path.join(tempDir, 'verify-uruguay-districts.ts');
  const bundle = path.join(tempDir, 'verify-uruguay-districts.mjs');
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
    env: { ...process.env, URUGUAY_VERIFY_ROOT: root },
  });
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
