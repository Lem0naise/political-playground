#!/usr/bin/env node
// Deterministic verification for the NORWAY Storting map and the Valgloven
// district + leveling seat allocation rules.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/norway-valgdistrikter-2025.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Norway district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/norway-valgdistrikter-2025.json is missing');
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

const config = getCountryDistricts('NORWAY');
assert(config, 'NORWAY is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const knownBlocs = new Set((countries.NORWAY?.blocs ?? []).map(bloc => bloc.id));
const EXPECTED_BLOCS = [
  'welfare_traditionalists', 'green_socialists', 'moderate_conservatives',
  'regional_agrarians', 'right_wing_populists',
];
assert(knownBlocs.size === 5 && EXPECTED_BLOCS.every(id => knownBlocs.has(id)),
  'NORWAY country model should define the five expected blocs');

const reference = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));

// --- Data shape: 19 valgdistrikter, 150 district + 19 leveling = 169 seats. ---
assert(config.mapKind === 'admin', 'Norwegian map should be admin (dissolved municipalities, not official electoral boundaries)');
assert(config.districts.length === 19, 'expected 19 Norwegian valgdistrikter, found ' + config.districts.length);
assert(config.groups.length === 19, 'expected one fixed-seat group per valgdistrikt, found ' + config.groups.length);
const leveling = config.leveling;
assert(leveling && typeof leveling === 'object', 'NORWAY must configure leveling rules');
assert(leveling.totalSeats === 169, 'totalSeats should be 169, found ' + leveling.totalSeats);
assert(leveling.levelingSeats === 19, 'levelingSeats should be 19, found ' + leveling.levelingSeats);
assert(leveling.thresholdPercent === 4, 'threshold should be 4%, found ' + leveling.thresholdPercent);
assert(leveling.firstDivisor === 1.4, 'modified Sainte-Laguë first divisor should be 1.4, found ' + leveling.firstDivisor);
assert(leveling.districtThresholdPercent === undefined, 'Norway has no district-level threshold exception');
assert(leveling.overhang === 'exclude-overhang', 'Norway overhang should be exclude-overhang');
assert(leveling.placement === 'weighted-quotient', 'Norway placement should be weighted-quotient');
assert(leveling.onePerDistrict === true, 'Norway has exactly one leveling seat per valgdistrikt');
assert(leveling.tierLabels?.first === 'District' && leveling.tierLabels?.second === 'Leveling',
  'Norway tier labels should be District / Leveling');
assert(config.modes.length === 2 && config.modes.includes('district-pr') && config.modes.includes('national-pr'),
  'Norway should offer only district-pr and national-pr');
assert(!config.modes.includes('district-fptp'), 'Norway must not offer First Past the Post');
assert(config.nationalList === undefined, 'Norway is not a nationwide single-list allocation');
assert(config.source?.source?.includes('geoBoundaries'), 'source attribution should credit geoBoundaries');
assert(/Valgdirektoratet/.test(config.source?.source ?? ''), 'source should credit Valgdirektoratet');
assert(/SSB/.test(config.source?.source ?? '') || /Statistics Norway/.test(config.source?.source ?? ''),
  'source should credit SSB for the election-district correspondence');
assert(/CC0/.test(config.source?.license ?? ''), 'source licence should record CC0 for geoBoundaries NOR ADM2');
assert(/169/.test(config.source?.note ?? '') && /150/.test(config.source?.note ?? '')
  && /19/.test(config.source?.note ?? '') && /1\\.4/.test(config.source?.note ?? '')
  && /4%/.test(config.source?.note ?? '') && /2025/.test(config.source?.note ?? ''),
  'source note should explain 169 = 150 + 19, 4%, 1.4 and the 2025 election/apportionment');
assert(/admin/.test(config.source?.mapNote ?? ''), 'mapNote should explain the administrative geometry approximation');

const EXPECTED_DISTRICT_SEATS = {
  ostfold: 8, akershus: 19, oslo: 19, hedmark: 6, oppland: 5, buskerud: 7, vestfold: 6,
  telemark: 5, 'aust-agder': 3, 'vest-agder': 5, rogaland: 13, hordaland: 15,
  'sogn-og-fjordane': 3, 'more-og-romsdal': 7, 'sor-trondelag': 9, 'nord-trondelag': 4,
  nordland: 8, 'troms-romsa': 5, 'finnmark-finnmarku': 3,
};
const EXPECTED_TOTAL_SEATS = {
  ostfold: 9, akershus: 20, oslo: 20, hedmark: 7, oppland: 6, buskerud: 8, vestfold: 7,
  telemark: 6, 'aust-agder': 4, 'vest-agder': 6, rogaland: 14, hordaland: 16,
  'sogn-og-fjordane': 4, 'more-og-romsdal': 8, 'sor-trondelag': 10, 'nord-trondelag': 5,
  nordland: 9, 'troms-romsa': 6, 'finnmark-finnmarku': 4,
};
assert(Object.keys(EXPECTED_DISTRICT_SEATS).length === 19, 'expected district-seat table should have 19 entries');
assert(Object.values(EXPECTED_DISTRICT_SEATS).reduce((sum, seats) => sum + seats, 0) === 150,
  'district-seat table should sum to 150');
assert(Object.values(EXPECTED_TOTAL_SEATS).reduce((sum, seats) => sum + seats, 0) === 169,
  'total-seat table should sum to 169');

const districtById = new Map(config.districts.map(d => [d.id, d]));
const groupById = new Map(config.groups.map(g => [g.id, g]));
assert(districtById.size === 19 && groupById.size === 19, 'duplicate district or group ids');
const referenceById = new Map(reference.valgdistrikter.map(entry => [entry.id, entry]));
let districtSeatTotal = 0;
let weightTotal = 0;
for (const [id, expected] of Object.entries(EXPECTED_DISTRICT_SEATS)) {
  const district = districtById.get(id);
  const group = groupById.get(id);
  const ref = referenceById.get(id);
  assert(district && group && ref, 'missing district/group/reference ' + id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === id, id + ' group should contain only its own valgdistrikt');
  assert(group.seats === expected, id + ' district seats expected ' + expected + ', found ' + group.seats);
  assert(group.allocation === 'sainte-lague' && group.firstDivisor === 1.4,
    id + ' group should use modified Sainte-Laguë first divisor 1.4');
  assert(EXPECTED_TOTAL_SEATS[id] === expected + 1, id + ' should have exactly one leveling seat');
  assert(ref.districtSeats === expected && ref.totalSeats === expected + 1, id + ' reference seat counts mismatch');
  assert(district.name === ref.name, id + ' display name should match the official valgdistrikt name');
  assert(district.nation === 'Norway', id + ' should have nation Norway');
  assert(district.weight === ref.population, id + ' weight should equal the official 1 January 2024 population');
  assert(Number.isFinite(district.weight) && district.weight > 0, id + ' has invalid weight');
  weightTotal += district.weight;
  districtSeatTotal += group.seats;
}
assert(districtSeatTotal === 150, 'district seats should sum to 150, found ' + districtSeatTotal);
assert(weightTotal === 5550203, 'population weights should sum to 5,550,203, found ' + weightTotal);
assert(reference.rules.totalSeats === 169 && reference.rules.levelingSeats === 19
  && reference.rules.firstDivisor === 1.4 && reference.rules.thresholdPercent === 4,
  'reference rules should match current Norwegian law');
const refAreaTotal = reference.valgdistrikter.reduce((sum, entry) => sum + entry.areaKm2, 0);
assert(refAreaTotal === 323808, 'reference areas should sum to 323,808 km²');

// Verify the 2025 apportionment: minimum 4 seats per district, then highest
// averages using population + 1.8 x area for the remaining 93 seats.
const apportionmentWeights = Object.fromEntries(reference.valgdistrikter.map(entry =>
  [entry.id, entry.population + 1.8 * entry.areaKm2]));
const computedSeats = Object.fromEntries(reference.valgdistrikter.map(entry => [entry.id, 4]));
for (let seat = 4 * reference.valgdistrikter.length; seat < 169; seat++) {
  let best;
  let bestQuotient = -1;
  for (const entry of reference.valgdistrikter) {
    const quotient = apportionmentWeights[entry.id] / (2 * computedSeats[entry.id] + 1);
    if (quotient > bestQuotient) {
      bestQuotient = quotient;
      best = entry.id;
    }
  }
  computedSeats[best] += 1;
}
for (const [id, expected] of Object.entries(EXPECTED_TOTAL_SEATS)) {
  assert(computedSeats[id] === expected,
    id + ' apportionment formula gave ' + computedSeats[id] + ', expected ' + expected);
}

// SSB election-district correspondence: 356 municipality names covering all 19 districts.
const municipalityMap = reference.municipalityToDistrict;
assert(municipalityMap && Object.keys(municipalityMap).length === 356,
  'expected 356 municipality mappings, found ' + Object.keys(municipalityMap ?? {}).length);
const mappedDistricts = new Set(Object.values(municipalityMap));
assert(mappedDistricts.size === 19 && [...mappedDistricts].every(id => districtById.has(id)),
  'municipality mapping should cover every valgdistrikt');
assert(municipalityMap.Jevnaker === 'akershus', 'Jevnaker should sit in Akershus valgdistrikt for 2025');
assert(municipalityMap['Ålesund'] === 'more-og-romsdal', 'Ålesund should sit in Møre og Romsdal valgdistrikt');
assert(municipalityMap.Oslo === 'oslo', 'Oslo should sit in Oslo valgdistrikt');

// --- Local bloc heuristic from official 2025 valgdistrikt party votes. ---
const BLOC_IDS = EXPECTED_BLOCS;
const MATRIX = {
  A: { welfare_traditionalists: 1 },
  SV: { green_socialists: 1 },
  MDG: { green_socialists: 1 },
  'RØDT': { green_socialists: 1 },
  H: { moderate_conservatives: 1 },
  V: { moderate_conservatives: 1 },
  KRF: { moderate_conservatives: 0.5, regional_agrarians: 0.3, welfare_traditionalists: 0.2 },
  SP: { regional_agrarians: 1 },
  FRP: { right_wing_populists: 1 },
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
  const ref = referenceById.get(district.id);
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
assert(weightedBlocAverage.welfare_traditionalists / weightTotal > 0.24
  && weightedBlocAverage.welfare_traditionalists / weightTotal < 0.34,
  'mapped welfare-traditionalist weighted average out of expected range');
assert(weightedBlocAverage.right_wing_populists / weightTotal > 0.20
  && weightedBlocAverage.right_wing_populists / weightTotal < 0.29,
  'mapped right-wing populist weighted average out of expected range');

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
assert(labelY('finnmark-finnmarku') < labelY('troms-romsa'), 'north-up: Finnmark should be above Troms');
assert(labelY('troms-romsa') < labelY('oslo'), 'north-up: Troms should be above Oslo');
assert(labelY('oslo') < labelY('rogaland'), 'north-up: Oslo should be above Rogaland');
assert(labelX('rogaland') < labelX('oslo'), 'west-left: Rogaland should be west of Oslo');
assert(labelX('hordaland') < labelX('oslo'), 'west-left: Hordaland should be west of Oslo');
assert(labelX('oslo') < labelX('finnmark-finnmarku'), 'west-left: Finnmark should be east of Oslo');

// --- Modes, labels and Atlas words. ---
const modes = availableElectionModes('NORWAY');
assert(modes.length === 2 && modes.includes('district-pr') && modes.includes('national-pr'),
  'Norway should offer district-pr and national-pr');
assert(!modes.includes('district-fptp'), 'Norway must not offer First Past the Post');
assert(!isNationalListMode('NORWAY', 'district-pr'), 'Norway has 19 separate valgdistrikt groups, not one national list');
assert(districtSeatCount('NORWAY', 'district-pr') === 169, 'districtSeatCount should be 169');
assert(/Storting/.test(electionModeLabel('NORWAY', 'district-pr')), 'mode label should name the Storting');
assert(/169/.test(electionModeDescription('NORWAY', 'district-pr'))
  && /150/.test(electionModeDescription('NORWAY', 'district-pr'))
  && /19/.test(electionModeDescription('NORWAY', 'district-pr'))
  && /4%/.test(electionModeDescription('NORWAY', 'district-pr'))
  && /1\\.4/.test(electionModeDescription('NORWAY', 'district-pr'))
  && /85/.test(electionModeDescription('NORWAY', 'district-pr')),
  'mode description should explain 169 = 150 + 19 across 19 valgdistrikter, 4%, 1.4 and majority 85');
assert(/169 seats/.test(modeSummary('NORWAY', 'district-pr'))
  && /19 valgdistrikter/.test(modeSummary('NORWAY', 'district-pr'))
  && /150 district/.test(modeSummary('NORWAY', 'district-pr'))
  && /19 leveling/.test(modeSummary('NORWAY', 'district-pr')),
  'mode summary should mention 169 seats, 19 valgdistrikter, 150 district and 19 leveling seats');
const norwegianWords = unitWordsForCountry('NORWAY');
assert(norwegianWords.district.one === 'valgdistrikt' && norwegianWords.district.many === 'valgdistrikter',
  'Norwegian map unit words should be valgdistrikt/valgdistrikter');
assert(allocationMethodLabel('sainte-lague', 1.4).includes('Modified Sainte-Laguë')
  && allocationMethodLabel('sainte-lague', 1.4).includes('1.4'),
  'allocation method label should name modified Sainte-Laguë 1.4');
assert(allocationMethodLabel('sainte-lague') === 'Sainte-Laguë', 'default Sainte-Laguë label should be unchanged');

// --- Official 2025 result reproduction (formula independence). ---
const parties = [...reference.parties];
const partyIdOf = code => String(parties.indexOf(code) + 1);
const partyIds = parties.map((_, index) => index + 1);
const officialTallies = reference.valgdistrikter.map(entry => ({
  districtId: entry.id,
  votes: Object.fromEntries(parties.map((code, index) =>
    [String(index + 1), entry.partyVotes[code] ?? 0])),
}));
const official = allocateDistrictSeats('district-pr', config, officialTallies, partyIds);
assert(official.mode === 'district-pr', 'official fixture: wrong mode');
assert(official.totalSeats === 169, 'official fixture: totalSeats should be 169');
assert(official.districts.length === 19 && official.groups.length === 19, 'official fixture: wrong district/group count');
assert(Object.values(official.seatsByParty).reduce((s, n) => s + n, 0) === 169,
  'official fixture: party seats should sum to 169');
assert(Object.values(official.constituencySeatsByParty ?? {}).reduce((s, n) => s + n, 0) === 150,
  'official fixture: district seats should sum to 150');
assert(Object.values(official.levelingSeatsByParty ?? {}).reduce((s, n) => s + n, 0) === 19,
  'official fixture: leveling seats should sum to 19');
assert(Object.values(official.seatsByParty).reduce((s, n) => s + n, 0) === 169
  && Object.values(official.groups).reduce((sum, group) =>
    sum + Object.values(group.seats).reduce((s, n) => s + n, 0), 0) === 169,
  'official fixture: group seats should sum to 169');
for (const code of Object.keys(reference.national.officialFinalSeats)) {
  assert((official.seatsByParty[partyIdOf(code)] ?? 0) === reference.national.officialFinalSeats[code],
    'official fixture: final seats mismatch for ' + code);
}
for (const code of Object.keys(reference.national.officialLevelingSeats)) {
  assert((official.levelingSeatsByParty?.[partyIdOf(code)] ?? 0) === reference.national.officialLevelingSeats[code],
    'official fixture: leveling seats mismatch for ' + code);
}
let cellMismatches = 0;
let levelingPlacements = 0;
for (const ref of reference.valgdistrikter) {
  const group = official.groups.find(entry => entry.groupId === ref.id);
  assert(group, 'official fixture: missing group ' + ref.id);
  const fixed = groupById.get(ref.id).seats;
  const total = Object.values(group.seats).reduce((sum, count) => sum + count, 0);
  assert(total === fixed + 1, ref.id + ' group should have ' + (fixed + 1) + ' total seats, found ' + total);
  const levelingParty = ref.officialLevelingParty;
  const extra = Object.fromEntries(Object.entries(group.seats).map(([id, count]) =>
    [id, count - (ref.officialDistrictSeats[parties[Number(id) - 1]] ?? 0)]));
  for (const [id, count] of Object.entries(extra)) {
    if (count === 1) {
      levelingPlacements += 1;
      assert(parties[Number(id) - 1] === levelingParty,
        ref.id + ' leveling seat should go to ' + levelingParty + ', got ' + parties[Number(id) - 1]);
    } else {
      assert(count === 0, ref.id + ' unexpected seat difference for party ' + id);
    }
  }
  assert(extra[partyIdOf(levelingParty)] === 1, ref.id + ' should receive its leveling seat');
  for (const code of parties) {
    const expected = ref.officialFinalSeats[code] ?? 0;
    const got = group.seats[partyIdOf(code)] ?? 0;
    if (got !== expected) cellMismatches += 1;
  }
}
assert(cellMismatches === 0, 'official fixture: all valgdistrikt-party seat counts should match 2025 official result, mismatches ' + cellMismatches);
assert(levelingPlacements === 19, 'official fixture: exactly 19 leveling seats should be placed, got ' + levelingPlacements);
assert((official.seatsByParty[partyIdOf('A')] ?? 0) === 53
  && (official.constituencySeatsByParty?.[partyIdOf('A')] ?? 0) === 53
  && !(partyIdOf('A') in (official.levelingSeatsByParty ?? {})),
  'Labour (A) overhang should keep 53 district seats and win 0 leveling seats');
assert((official.seatsByParty[partyIdOf('FRP')] ?? 0) === 47
  && (official.constituencySeatsByParty?.[partyIdOf('FRP')] ?? 0) === 47
  && !(partyIdOf('FRP') in (official.levelingSeatsByParty ?? {})),
  'Progress (FRP) overhang should keep 47 district seats and win 0 leveling seats');
assert((official.seatsByParty[partyIdOf('V')] ?? 0) === 3
  && (official.constituencySeatsByParty?.[partyIdOf('V')] ?? 0) === 3
  && !(partyIdOf('V') in (official.levelingSeatsByParty ?? {})),
  'Venstre (V) below 4% should keep 3 district seats and win 0 leveling seats');
assert((official.seatsByParty[partyIdOf('H')] ?? 0) === 24
  && (official.constituencySeatsByParty?.[partyIdOf('H')] ?? 0) === 23
  && (official.levelingSeatsByParty?.[partyIdOf('H')] ?? 0) === 1,
  'Høyre (H) should win 23 district + 1 leveling seat');
assert((official.seatsByParty[partyIdOf('MDG')] ?? 0) === 8
  && (official.constituencySeatsByParty?.[partyIdOf('MDG')] ?? 0) === 4
  && (official.levelingSeatsByParty?.[partyIdOf('MDG')] ?? 0) === 4,
  'MDG should win 4 district + 4 leveling seats');

// --- Modified Sainte-Laguë first-divisor behaviour (1.4 vs 1.0). ---
function twoPartyConfig(firstDivisor) {
  return {
    mapKind: 'synthetic',
    modes: ['district-pr', 'national-pr'],
    districts: [{ id: 'd', name: 'D', weight: 1, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] }],
    groups: [{ id: 'd', name: 'D', districtIds: ['d'], seats: 2, allocation: 'sainte-lague', firstDivisor }],
  };
}
const divisorTallies = [{ districtId: 'd', votes: { '1': 1000, '2': 390 } }];
const modified = allocateDistrictSeats('district-pr', twoPartyConfig(1.4), divisorTallies, [1, 2]);
const plain = allocateDistrictSeats('district-pr', twoPartyConfig(1), divisorTallies, [1, 2]);
assert((modified.seatsByParty['1'] ?? 0) === 2 && (modified.seatsByParty['2'] ?? 0) === 0,
  'first divisor 1.4 should give the 1000-vote party both seats');
assert((plain.seatsByParty['1'] ?? 0) === 1 && (plain.seatsByParty['2'] ?? 0) === 1,
  'plain Sainte-Laguë (first divisor 1) should split 1000 vs 390 one seat each');

// --- National 4% threshold inclusion / exclusion on the real map. ---
function uniformNorwayTallies(a, b, c) {
  return config.districts.map(district => ({
    districtId: district.id,
    votes: { '1': a, '2': b, '3': c },
  }));
}
const atThreshold = allocateDistrictSeats('district-pr', config, uniformNorwayTallies(6000, 3600, 400), [1, 2, 3]);
assert(atThreshold.totalSeats === 169 && Object.values(atThreshold.seatsByParty).reduce((s, n) => s + n, 0) === 169,
  'exact 4% fixture should fill all 169 seats');
assert((atThreshold.levelingSeatsByParty?.['3'] ?? 0) > 0,
  'a party at exactly 4% national must be eligible for leveling seats');
assert((atThreshold.seatsByParty['3'] ?? 0)
  === (atThreshold.constituencySeatsByParty?.['3'] ?? 0) + (atThreshold.levelingSeatsByParty?.['3'] ?? 0),
  'threshold fixture: p3 fixed + leveling should equal total');
const belowThreshold = allocateDistrictSeats('district-pr', config, uniformNorwayTallies(6000, 3601, 399), [1, 2, 3]);
assert(belowThreshold.totalSeats === 169 && Object.values(belowThreshold.seatsByParty).reduce((s, n) => s + n, 0) === 169,
  '3.99% fixture should still fill all 169 seats among qualifying parties');
assert((belowThreshold.levelingSeatsByParty?.['3'] ?? 0) === 0,
  'a party at 3.99% national must win no leveling seats');
assert((belowThreshold.seatsByParty['3'] ?? 0) === (belowThreshold.constituencySeatsByParty?.['3'] ?? 0),
  'below-threshold party may keep district seats but no leveling seats');

// --- Zero-vote guard. ---
const emptyTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const empty = allocateDistrictSeats('district-pr', config, emptyTallies, [1, 2, 3]);
assert(empty.totalSeats === 169, 'zero-vote result should still report 169 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');
assert(empty.groups.length === 19 && empty.groups.every(group => Object.keys(group.seats).length === 0),
  'zero-vote groups must award no seats');
assert(Object.keys(empty.constituencySeatsByParty ?? {}).length === 0
  && Object.keys(empty.levelingSeatsByParty ?? {}).length === 0,
  'zero-vote tier records must be empty');

// --- Mandate helpers, sitting parliament and majority threshold. ---
const pollResults = parties.map((code, index) => {
  const id = index + 1;
  const votes = officialTallies.reduce((sum, tally) => sum + (tally.votes[String(id)] ?? 0), 0);
  return {
    candidate: { id, party: code, name: code + ' lead', colour: '#334455', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes,
    percentage: votes / reference.national.totalValidPartyVotes * 100,
    seats: official.seatsByParty[String(id)] ?? 0,
  };
});
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, share) => sum + share, 0) - 100) < 0.001,
  'mandateScores should sum to 100%');
assert(Math.abs(scores.A - 53 / 169 * 100) < 0.001, 'A seat share should be 53/169');
assert(mandateShareForParties(pollResults, ['A']) === scores.A,
  'mandateShareForParties should return the seat share');
assert(mandateShareForCandidate(pollResults, 'A') === scores.A,
  'mandateShareForCandidate should return the seat share');
assert(sortResultsByMandate(pollResults)[0].candidate.party === 'A',
  'sortResultsByMandate should rank the largest seat winner first');
assert(scores.A < 50, 'A should be short of an 85-seat majority in the official 2025 result');
const sitting = buildSittingParliament('district-pr', pollResults, official);
assert(sitting?.totalSeats === 169 && sitting?.mode === 'district-pr', 'sitting parliament should record 169 seats and district-pr');
assert(sitting?.seatsByParty.A === 53, 'sitting parliament seats should match result');

// --- Save normalization round-trip and corruption rejection. ---
const candidates = parties.map((code, index) => ({
  id: index + 1, party: code, name: code + ' lead', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
}));
const countryData = {
  vals: { prog_cons: -20, nat_glob: 20, env_eco: -30, soc_cap: -20, pac_mil: 0, auth_ana: 20, rel_sec: 50 },
  pop: 5425, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const rawSave = {
  country: 'NORWAY', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults, campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: official.districts,
    groups: official.groups,
    seatsByParty: official.seatsByParty,
    constituencySeatsByParty: official.constituencySeatsByParty,
    levelingSeatsByParty: official.levelingSeatsByParty,
    totalSeats: 169,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Norway district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Norway mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 169, 'Norway 169-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 19, 'Norway 19 valgdistrikter should survive save normalization');
assert(normalized.districtResults?.groups.length === 19, 'Norway 19 groups should survive save normalization');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(official.seatsByParty),
  'Norway party seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.constituencySeatsByParty) === JSON.stringify(official.constituencySeatsByParty),
  'Norway district seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.levelingSeatsByParty) === JSON.stringify(official.levelingSeatsByParty),
  'Norway leveling seat totals should round-trip');

function corrupt(mutate) {
  const copy = structuredClone(rawSave);
  mutate(copy);
  return normalizeGameState(copy)?.districtResults;
}
assert(corrupt(save => { save.districtResults.totalSeats = 168; }) === undefined,
  'Norway result with wrong chamber total must be dropped');
assert(corrupt(save => { delete save.districtResults.levelingSeatsByParty; }) === undefined,
  'Norway result without levelingSeatsByParty must be dropped');
assert(corrupt(save => { save.districtResults.levelingSeatsByParty['1'] = (save.districtResults.levelingSeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Norway result with inconsistent leveling seat total must be dropped');
assert(corrupt(save => {
  const group = save.districtResults.groups[0];
  const key = Object.keys(group.seats)[0];
  group.seats[key] = (group.seats[key] ?? 0) + 1;
}) === undefined, 'Norway result with inconsistent group seat total must be dropped');
assert(corrupt(save => { save.districtResults.seatsByParty['1'] = (save.districtResults.seatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Norway result with inconsistent party seat total must be dropped');
assert(corrupt(save => { save.districtResults.constituencySeatsByParty['1'] = (save.districtResults.constituencySeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Norway result with inconsistent district seat split must be dropped');

// --- Atlas model, tier breakdown and Declaration Night reveal plan. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Norway result');
assert(atlas.isLeveling === true, 'Atlas should mark Norway as a leveling system');
assert(typeof atlas.levelingSummary === 'string'
  && atlas.levelingSummary.includes('169') && atlas.levelingSummary.includes('150')
  && atlas.levelingSummary.includes('19') && atlas.levelingSummary.includes('4%')
  && atlas.levelingSummary.includes('1.4'),
  'Atlas leveling summary should explain 169 = 150 + 19, 4% threshold and divisor 1.4');
assert(atlas.tierLabels?.first === 'District' && atlas.tierLabels?.second === 'Leveling',
  'Atlas tier labels should be District / Leveling');
assert(atlas.totalSeats === 169 && atlas.majoritySeats === 85, 'Atlas should show 169 seats and an 85-seat majority');
assert(atlas.levels.includes('district') && !atlas.levels.includes('region') && !atlas.levels.includes('nation'),
  'Norway map should expose only the valgdistrikt level');
assert(atlas.unitWords.district.one === 'valgdistrikt' && atlas.unitWords.district.many === 'valgdistrikter',
  'Atlas should use valgdistrikt/valgdistrikter');
assert(winnerModeNoun(atlas) === 'seat leader', 'Atlas winner-mode noun for seat allocation should be seat leader');
assert(atlas.needsTalks === true, 'Official 2025 result has no single-party majority');
const aParty = atlas.parties.find(party => party.party === 'A');
assert(aParty && aParty.seats === 53 && aParty.tierSeats?.first === 53 && aParty.tierSeats?.second === 0,
  'Atlas should expose A 53 seats as 53 district + 0 leveling');
const svParty = atlas.parties.find(party => party.party === 'SV');
assert(svParty && svParty.seats === 9 && svParty.tierSeats?.first === 5 && svParty.tierSeats?.second === 4,
  'Atlas should expose SV 9 seats as 5 district + 4 leveling');
assert(atlas.districts.length === 19, 'Atlas should keep all 19 valgdistrikter');
const oslo = atlas.districts.find(district => district.id === 'oslo');
assert(oslo && oslo.groupSeats && Object.values(oslo.groupSeats).reduce((s, n) => s + n, 0) === 20,
  'Oslo should show all 20 seats in its group allocation');
assert(oslo.groupName === 'Oslo', 'Atlas group name should be the valgdistrikt name');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Declaration Night reveal plan should build');
assert(reveal.steps.length === 19 && reveal.districtOrder.length === 19, 'reveal plan should declare 19 valgdistrikter');
assert(reveal.totalSeats === 169, 'reveal plan totalSeats should be 169');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 169,
  'reveal plan seat counts should sum to 169');
assert(new Set(reveal.districtOrder).size === 19, 'reveal plan should cover each valgdistrikt once');

console.log('Norway district verification');
console.log('  ' + config.districts.length + ' valgdistrikter · 19 groups · 150 district + 19 leveling = 169 seats');
console.log('  Valgloven: 4% national threshold for leveling seats · modified Sainte-Laguë 1.4 · one leveling seat per district · majority 85');
console.log('  Kommunal- og distriktsdepartementet 2024 apportionment: 5,550,203 population · 323,808 km² · 150 + 19 seats');
console.log('  Official 2025 result reproduced exactly (150 district, 19 leveling, every placement); bloc heuristic, map orientation, Atlas and save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'norway-districts-'));
try {
  const entry = path.join(tempDir, 'verify-norway-districts.ts');
  const bundle = path.join(tempDir, 'verify-norway-districts.mjs');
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
