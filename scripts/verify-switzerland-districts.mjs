#!/usr/bin/env node
// Deterministic verification for the SWITZERLAND canton map, 2027 National
// Council apportionment, 26 D'Hondt canton groups, 46-seat Council of States
// mixed majority/PR approximation, bloc profiles, data banks, Atlas and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/switzerland-2023-national-council.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Switzerland district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/switzerland-2023-national-council.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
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
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

const ROOT = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(readFileSync(ROOT + '/' + relative, 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const BLOC_IDS = [
  'sovereigntist_farmers',
  'urban_social_liberals',
  'liberal_business_elite',
  'alpine_centrist_traditionalists',
  'neutrality_hardliners',
  'eco_pragmatists',
];
const EXPECTED_SEATS_2027 = {
  zurich: 36, bern: 23, lucerne: 10, uri: 1, schwyz: 4, obwalden: 1, nidwalden: 1,
  glarus: 1, zug: 3, fribourg: 8, solothurn: 6, 'basel-stadt': 4, 'basel-landschaft': 7,
  schaffhausen: 2, 'appenzell-ausserrhoden': 1, 'appenzell-innerrhoden': 1,
  'st-gallen': 12, graubuenden: 4, aargau: 16, thurgau: 6, ticino: 8, vaud: 19,
  valais: 8, neuchatel: 4, geneva: 12, jura: 2,
};
const EXPECTED_SEATS_2023 = {
  zurich: 36, bern: 24, lucerne: 9, uri: 1, schwyz: 4, obwalden: 1, nidwalden: 1,
  glarus: 1, zug: 3, fribourg: 7, solothurn: 6, 'basel-stadt': 4, 'basel-landschaft': 7,
  schaffhausen: 2, 'appenzell-ausserrhoden': 1, 'appenzell-innerrhoden': 1,
  'st-gallen': 12, graubuenden: 5, aargau: 16, thurgau: 6, ticino: 8, vaud: 19,
  valais: 8, neuchatel: 4, geneva: 12, jura: 2,
};
const EXPECTED_POPULATION_2024 = {
  zurich: 1620020, bern: 1071216, lucerne: 437944, uri: 38275, schwyz: 168931,
  obwalden: 39662, nidwalden: 45345, glarus: 42371, zug: 133739, fribourg: 346674,
  solothurn: 289792, 'basel-stadt': 201384, 'basel-landschaft': 301323,
  schaffhausen: 88667, 'appenzell-ausserrhoden': 56705,
  'appenzell-innerrhoden': 16733, 'st-gallen': 540036, graubuenden: 206138,
  aargau: 735808, thurgau: 299509, ticino: 358903, vaud: 855106, valais: 371288,
  neuchatel: 179518, geneva: 531102, jura: 74840,
};
const EXPECTED_NAMES = {
  zurich: 'Zurich', bern: 'Bern', lucerne: 'Lucerne', uri: 'Uri', schwyz: 'Schwyz',
  obwalden: 'Obwalden', nidwalden: 'Nidwalden', glarus: 'Glarus', zug: 'Zug',
  fribourg: 'Fribourg', solothurn: 'Solothurn', 'basel-stadt': 'Basel-Stadt',
  'basel-landschaft': 'Basel-Landschaft', schaffhausen: 'Schaffhausen',
  'appenzell-ausserrhoden': 'Appenzell Ausserrhoden',
  'appenzell-innerrhoden': 'Appenzell Innerrhoden', 'st-gallen': 'St. Gallen',
  graubuenden: 'Graubünden', aargau: 'Aargau', thurgau: 'Thurgau',
  ticino: 'Ticino', vaud: 'Vaud', valais: 'Valais', neuchatel: 'Neuchâtel',
  geneva: 'Geneva', jura: 'Jura',
};
const HALF_CANTONS = new Set([
  'obwalden', 'nidwalden', 'basel-stadt', 'basel-landschaft',
  'appenzell-ausserrhoden', 'appenzell-innerrhoden',
]);
const PR_COUNCIL_CANTONS = new Set(['jura', 'neuchatel']);

// 1. Country, party, event-variable, place, lexicon and naming data.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const reference = readJson('scripts/data/switzerland-2023-national-council.json');
const switzerland = countries.SWITZERLAND;
assert(switzerland, 'SWITZERLAND is missing from countries.json');
assert(switzerland.hos === 'Federal Council', 'SWITZERLAND hos should be the collective Federal Council');
assert(switzerland.headOfGovernmentTitle === 'President', 'SWITZERLAND headOfGovernmentTitle should remain President');
assert(switzerland.blocs?.length === 6, 'SWITZERLAND must keep six voter blocs');
assert(JSON.stringify(switzerland.blocs.map(bloc => bloc.id).sort()) === JSON.stringify([...BLOC_IDS].sort()),
  'SWITZERLAND bloc ids changed');
assert(Math.abs(switzerland.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9,
  'SWITZERLAND bloc weights must sum to 1');
for (const bloc of switzerland.blocs) {
  assert(bloc.weight > 0 && bloc.variance > 0, 'SWITZERLAND bloc ' + bloc.id + ' needs positive weight/variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number' && Number.isFinite(bloc.center[axis])),
    'SWITZERLAND bloc ' + bloc.id + ' missing center axis');
  assert(Object.entries(bloc.salience ?? {}).every(([axis, value]) => AXES.includes(axis) && value > 0),
    'SWITZERLAND bloc ' + bloc.id + ' has invalid salience');
}
for (const [poolId, weight] of Object.entries(switzerland.leaderNameWeights)) {
  assert(weight > 0 && Object.hasOwn(leaderNames, poolId), 'SWITZERLAND leaderNameWeights invalid pool ' + poolId);
  const pool = leaderNames[poolId];
  assert(Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'SWITZERLAND leader-name pool ' + poolId + ' needs 10+ first and last names');
}
assert(switzerland.leaderNameWeights.swiss_german > 0 && switzerland.leaderNameWeights.french > 0
  && switzerland.leaderNameWeights.italian > 0, 'SWITZERLAND should use Swiss-German, French and Italian name pools');
assert(Math.abs(Object.values(switzerland.leaderNameWeights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'SWITZERLAND leaderNameWeights must sum to 1');

const swissParties = parties.SWITZERLAND;
assert(Array.isArray(swissParties) && swissParties.length === 8, 'SWITZERLAND roster should have eight parties');
assert(swissParties.map(party => party.id).join(',') === '0,1,2,3,4,5,6,7', 'SWITZERLAND party ids should be 0-7');
const roster = Object.fromEntries(swissParties.map(party => [party.party, party]));
for (const [partyName, leader] of [
  ['Swiss People\\'s Party', 'Marcel Dettling'],
  ['Social Democratic Party', 'Mattea Meyer & Cédric Wermuth'],
  ['FDP.The Liberals', 'Susanne Vincenz-Stauffacher & Benjamin Mühlemann'],
  ['The Centre', 'Philipp Matthias Bregy'],
  ['Greens', 'Lisa Mazzone'],
  ['Green Liberal Party', 'Jürg Grossen'],
  ['Evangelical People\\'s Party', 'Lilian Studer'],
  ['Federal Democratic Union', 'Daniel Frischknecht'],
]) {
  assert(roster[partyName], 'SWITZERLAND roster missing ' + partyName);
  assert(roster[partyName].name === leader, partyName + ' leader should be ' + leader);
}
assert(new Set(swissParties.map(party => party.colour.toLowerCase())).size === 8,
  'SWITZERLAND party colours must be distinct');
for (const party of swissParties) {
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'SWITZERLAND party ' + party.party + ' has invalid colour');
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    'SWITZERLAND party ' + party.party + ' must define all seven axes');
}

const vars = eventVariables.countrySpecific.SWITZERLAND;
assert(vars, 'event_variables.json missing SWITZERLAND bank');
const genericKeys = Object.keys(eventVariables.generic);
for (const key of genericKeys) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0
    && vars[key].every(value => typeof value === 'string' && value.trim() === value && value.length > 0),
  'SWITZERLAND event variables missing or invalid ' + key);
  assert(new Set(vars[key]).size === vars[key].length, 'SWITZERLAND event variable ' + key + ' has duplicates');
}
for (const key of ['newspaper', 'foreign_country', 'organisation', 'social_media_platform', 'company',
  'region', 'city', 'religious_group', 'industry', 'historical_figure', 'minority_group',
  'activist_group', 'infrastructure']) {
  assert(vars[key]?.length >= 3, 'SWITZERLAND event variable bank should populate ' + key);
}
assert(places.SWITZERLAND?.length === 7, 'places.json should have seven curated SWITZERLAND places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places.SWITZERLAND) {
  assert(vars.city.includes(place.city), 'SWITZERLAND place city not in variable bank: ' + place.city);
  if (place.region !== undefined) {
    assert(vars.region.includes(place.region), 'SWITZERLAND place region not in bank: ' + place.region);
  }
  assert(Array.isArray(place.tags) && place.tags.length > 0
    && place.tags.every(tag => validTags.has(tag)), 'SWITZERLAND place has invalid tag');
  assert((place.blocs ?? []).every(id => BLOC_IDS.includes(id)), 'SWITZERLAND place has unknown bloc');
}
assert(places.SWITZERLAND.filter(place => (place.blocs ?? []).length > 0).length >= 5,
  'most SWITZERLAND places should carry bloc tags');
const lexicon = partyNames.countries.SWITZERLAND;
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing SWITZERLAND lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'SWITZERLAND lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'SWITZERLAND lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'SWITZERLAND lexicon ' + field + ' has duplicates');
}

// 2. Reference snapshot and Article 17 BPR 2027 apportionment.
assert(reference.cantons.length === 26, 'reference must contain 26 cantons');
assert(reference.national.population2024 === 9051029, 'reference population must be 9,051,029');
assert(reference.national.official2023NationalPartySeats.svp === 62
  && reference.national.official2023NationalPartySeats.sp === 41
  && reference.national.official2023NationalPartySeats.fdp === 28
  && reference.national.official2023NationalPartySeats.centre === 29
  && reference.national.official2023NationalPartySeats.greens === 23
  && reference.national.official2023NationalPartySeats.glp === 10,
'official 2023 national seat totals changed');
const referenceSeats2027 = Object.fromEntries(reference.cantons.map(canton => [canton.id, canton.seats2027]));
const referenceSeats2023 = Object.fromEntries(reference.cantons.map(canton => [canton.id, canton.seats2023]));
const referencePopulation = Object.fromEntries(reference.cantons.map(canton => [canton.id, canton.population2024]));
assert(JSON.stringify(referenceSeats2027) === JSON.stringify(EXPECTED_SEATS_2027)
  || Object.keys(EXPECTED_SEATS_2027).every(id => referenceSeats2027[id] === EXPECTED_SEATS_2027[id]),
'2027 reference seat table mismatch');
assert(Object.keys(EXPECTED_SEATS_2023).every(id => referenceSeats2023[id] === EXPECTED_SEATS_2023[id]),
  '2023 reference seat table mismatch');
assert(Object.keys(EXPECTED_POPULATION_2024).every(id => referencePopulation[id] === EXPECTED_POPULATION_2024[id]),
  'reference population table mismatch');
assert(reference.cantons.reduce((sum, canton) => sum + canton.seats2027, 0) === 200,
  'reference 2027 seats must total 200');
assert(reference.cantons.reduce((sum, canton) => sum + canton.seats2023, 0) === 200,
  'reference 2023 seats must total 200');
assert(reference.cantons.reduce((sum, canton) => sum + canton.councilSeats, 0) === 46,
  'reference Council of States seats must total 46');

function apportionSeats(populations, totalSeats = 200) {
  const seats = Object.fromEntries(Object.keys(populations).map(code => [code, 0]));
  const remaining = { ...populations };
  let allocated = 0;
  let firstDistribution = Math.ceil(Object.values(populations).reduce((sum, value) => sum + value, 0) / totalSeats);
  let distribution = firstDistribution;
  while (true) {
    const unassigned = totalSeats - allocated;
    if (unassigned <= 0 || Object.keys(remaining).length === 0) break;
    distribution = Math.ceil(Object.values(remaining).reduce((sum, value) => sum + value, 0) / unassigned);
    if (allocated === 0) firstDistribution = distribution;
    const below = Object.keys(remaining).filter(code => remaining[code] < distribution);
    if (below.length === 0) break;
    for (const code of below) {
      seats[code] = 1;
      allocated += 1;
      delete remaining[code];
    }
  }
  const lastDistribution = distribution;
  for (const code of Object.keys(remaining)) {
    const base = Math.floor(remaining[code] / lastDistribution);
    seats[code] = base;
    allocated += base;
  }
  const leftover = totalSeats - Object.values(seats).reduce((sum, value) => sum + value, 0);
  const order = Object.keys(remaining).sort((a, b) => {
    const remA = remaining[a] % lastDistribution;
    const remB = remaining[b] % lastDistribution;
    const firstA = remaining[a] % firstDistribution;
    const firstB = remaining[b] % firstDistribution;
    return remB - remA || firstB - firstA || a.localeCompare(b);
  });
  for (const code of order.slice(0, leftover)) seats[code] += 1;
  return seats;
}
const populationsByCode = Object.fromEntries(reference.cantons.map(canton => [canton.code, canton.population2024]));
const computedSeats = apportionSeats(populationsByCode, 200);
for (const canton of reference.cantons) {
  assert(computedSeats[canton.code] === canton.seats2027,
    'Article 17 BPR apportionment mismatch for ' + canton.code + ': computed ' + computedSeats[canton.code]
    + ', official ' + canton.seats2027);
}
for (const canton of reference.cantons) {
  assert(Math.abs(Object.values(canton.partyStrengths2023).reduce((sum, value) => sum + value, 0) - 100) < 0.01,
    canton.code + ' 2023 party strengths must sum to 100');
  assert(Object.values(canton.partySeats2023).reduce((sum, value) => sum + value, 0) === canton.seats2023,
    canton.code + ' 2023 party seats must sum to ' + canton.seats2023);
}

// 3. Map configuration, weights, groups and Council of States seats.
const config = getCountryDistricts('SWITZERLAND');
assert(config, 'SWITZERLAND is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'SWITZERLAND mapKind should be admin');
assert(JSON.stringify(availableElectionModes('SWITZERLAND'))
  === JSON.stringify(['district-pr', 'district-block', 'national-pr']),
'unexpected SWITZERLAND modes ' + JSON.stringify(availableElectionModes('SWITZERLAND')));
assert(config.districts.length === 26, 'expected 26 canton districts, found ' + config.districts.length);
assert(config.groups.length === 26, 'expected 26 National Council groups, found ' + config.groups.length);
assert(config.thresholds === undefined && !('thresholds' in config), 'Switzerland has no vote threshold');
assert(JSON.stringify(config.districts.map(d => d.id).sort()) === JSON.stringify(Object.keys(EXPECTED_SEATS_2027).sort()),
  'SWITZERLAND canton ids mismatch');

const districtById = new Map();
for (const district of config.districts) {
  assert(!districtById.has(district.id), 'duplicate district id ' + district.id);
  districtById.set(district.id, district);
  assert(district.name === EXPECTED_NAMES[district.id], district.id + ': name mismatch');
  assert(district.region === undefined && district.nation === undefined,
    district.id + ' should not add extra Atlas region/nation levels');
  assert(district.weight === EXPECTED_POPULATION_2024[district.id],
    district.id + ': expected resident population ' + EXPECTED_POPULATION_2024[district.id]);
  assert(district.seats === (HALF_CANTONS.has(district.id) ? 1 : 2),
    district.id + ': expected ' + (HALF_CANTONS.has(district.id) ? 1 : 2) + ' Council of States seats');
  if (PR_COUNCIL_CANTONS.has(district.id)) {
    assert(district.method === 'pr', district.id + ' should use proportional Council of States method');
  } else {
    assert(district.method === undefined, district.id + ' should use majority/block method');
  }
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' missing label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path),
  district.id + ' has invalid SVG path');
  const coords = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(coords.length >= 6 && coords.length % 2 === 0, district.id + ' has malformed path coordinates');
  for (let i = 0; i + 1 < coords.length; i += 2) {
    assert(coords[i] >= -1 && coords[i] <= 1001 && coords[i + 1] >= -1 && coords[i + 1] <= 701,
      district.id + ' path coordinate outside 1000x700');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => district.blocs[id] > 0),
    district.id + ' must use all six Switzerland blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses unknown bloc');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.001, district.id + ' bloc shares sum to ' + sum);
}
assert(config.groups.reduce((sum, group) => sum + group.seats, 0) === 200, 'National Council groups must total 200');
for (const group of config.groups) {
  const district = districtById.get(group.id);
  assert(district, 'group without district ' + group.id);
  assert(group.name === district.name, group.id + ' group name mismatch');
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    group.id + ' must map exactly one canton');
  assert(group.seats === EXPECTED_SEATS_2027[group.id],
    group.id + ': expected ' + EXPECTED_SEATS_2027[group.id] + ' seats, found ' + group.seats);
  assert(group.allocation === 'd-hondt', group.id + ' should use D’Hondt');
  assert(group.threshold === undefined && group.majorityBonus === undefined,
    group.id + ' should have no threshold or bonus');
}
assert(districtSeatCount('SWITZERLAND', 'district-pr') === 200, 'district-pr seat count should be 200');
assert(districtSeatCount('SWITZERLAND', 'district-block') === 46, 'district-block seat count should be 46');
assert(!isNationalListMode('SWITZERLAND', 'district-pr'), 'Switzerland is 26 canton groups, not one national list');

// Honest approximation copy and provenance.
const nationalLabel = electionModeLabel('SWITZERLAND', 'district-pr');
const nationalDescription = electionModeDescription('SWITZERLAND', 'district-pr');
assert(/National Council/.test(nationalLabel), 'National Council mode label missing');
assert(/200/.test(nationalDescription) && /26 cantons/.test(nationalDescription)
  && /Hagenbach-Bischoff/i.test(nationalDescription) && /D.Hondt/i.test(nationalDescription)
  && /approximation/i.test(nationalDescription) && /101/.test(nationalDescription)
  && /no legal threshold/i.test(nationalDescription), 'National Council mode copy incomplete');
const councilLabel = electionModeLabel('SWITZERLAND', 'district-block');
const councilDescription = electionModeDescription('SWITZERLAND', 'district-block');
assert(/Council of States/.test(councilLabel) && /approximation/i.test(councilLabel),
  'Council of States label must mark the approximation');
assert(/46-seat/.test(councilDescription) && /24/.test(councilDescription) && /Jura/.test(councilDescription)
  && /Neuchâtel/.test(councilDescription) && /proportional/i.test(councilDescription)
  && /approximation/i.test(councilDescription), 'Council of States mode copy incomplete');
assert(/200 seats/.test(modeSummary('SWITZERLAND', 'district-pr'))
  && /26 cantons/.test(modeSummary('SWITZERLAND', 'district-pr')), 'National Council summary mismatch');
assert(/46 seats/.test(modeSummary('SWITZERLAND', 'district-block'))
  && /24 majority/.test(modeSummary('SWITZERLAND', 'district-block')), 'Council of States summary mismatch');
assert(/geoBoundaries CHE ADM1/.test(config.source?.source ?? '')
  && /swisstopo/.test(config.source?.source ?? '')
  && /BFS/.test(config.source?.source ?? '')
  && /2027/.test(config.source?.source ?? ''), 'source attribution should cite geometry, BFS and 2027 apportionment');
assert(/swisstopo/.test(config.source?.license ?? ''), 'source licence should cite swisstopo');
assert(/31 Dec 2024/.test(config.source?.note ?? '') && /9,051,029/.test(config.source?.note ?? '')
  && /Jura/.test(config.source?.note ?? '') && /Neuchâtel/.test(config.source?.note ?? '')
  && /representative|block-vote/i.test(config.source?.note ?? '')
  && /heuristic/i.test(config.source?.note ?? ''), 'source note should record weights, PR cantons and heuristics');
assert(displayCountryName('SWITZERLAND') === 'Switzerland', 'displayCountryName mismatch');
const unitWords = unitWordsForCountry('SWITZERLAND');
assert(unitWords.district.one === 'canton' && unitWords.district.many === 'cantons'
  && unitWords.district.label === 'Cantons', 'unexpected Switzerland district unit words');

// North-up and west-left map orientation.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['schaffhausen', 'zurich'], ['zurich', 'ticino'], ['bern', 'valais'],
  ['lucerne', 'ticino'], ['graubuenden', 'ticino'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], 'map orientation: ' + north + ' should be north of ' + south);
}
for (const [west, east] of [
  ['geneva', 'graubuenden'], ['jura', 'zurich'], ['vaud', 'st-gallen'],
  ['basel-stadt', 'graubuenden'], ['valais', 'graubuenden'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], 'map orientation: ' + west + ' should be west of ' + east);
}

// Local bloc geography sanity anchors from the documented 2023 vote heuristic.
const bloc = (id, name) => districtById.get(id).blocs[name];
assert(bloc('appenzell-innerrhoden', 'alpine_centrist_traditionalists') > 0.55,
  'Appenzell Innerrhoden should have the strong alpine-centrist profile');
assert(bloc('zurich', 'urban_social_liberals') > 0.25
  && bloc('zurich', 'urban_social_liberals') > bloc('zurich', 'sovereigntist_farmers'),
'Zurich should lean urban/social-liberal');
assert(bloc('obwalden', 'liberal_business_elite') > 0.3,
  'Obwalden (FDP/SVP only) should lean liberal-business');
assert(bloc('geneva', 'urban_social_liberals') > 0.25
  && bloc('geneva', 'urban_social_liberals') > bloc('geneva', 'alpine_centrist_traditionalists'),
'Geneva should lean urban/social-liberal');
assert(config.districts.every(d => d.blocs.alpine_centrist_traditionalists > 0.02),
  'alpine centrists should be present in every canton profile');

// 4. Allocation fixtures: National Council 26 D'Hondt canton groups.
function referenceDhondt(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQuotient = -1;
    for (const id of positive) {
      const quotient = (votes[String(id)] ?? 0) / ((result[String(id)] ?? 0) + 1);
      if (quotient > bestQuotient || (quotient === bestQuotient && best !== undefined
        && (votes[String(id)] ?? 0) > (votes[String(best)] ?? 0))) {
        best = id;
        bestQuotient = quotient;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
const ids = [1, 2, 3, 4];
const nationalVotes = { 1: 500, 2: 300, 3: 150, 4: 50 };
const nationalTallies = config.districts.map(district => ({ districtId: district.id, votes: nationalVotes }));
const nationalResult = allocateDistrictSeats('district-pr', config, nationalTallies, ids);
assert(nationalResult.mode === 'district-pr', 'National Council mode mismatch');
assert(nationalResult.totalSeats === 200, 'National Council totalSeats should be 200');
assert(nationalResult.groups.length === 26, 'National Council should have 26 groups');
assert(sumSeats(nationalResult.seatsByParty) === 200, 'National Council must allocate 200 seats');
let nationalExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const actual = nationalResult.groups.find(entry => entry.groupId === group.id);
  const expected = referenceDhondt(nationalVotes, ids, group.seats);
  assert(actual, 'missing National Council group result ' + group.id);
  for (const id of ids) {
    assert((actual.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)] + ', found ' + (actual.seats[String(id)] ?? 0));
    nationalExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((nationalResult.seatsByParty[String(id)] ?? 0) === nationalExpected[String(id)],
    'National Council party ' + id + ' total mismatch');
}
assert(JSON.stringify(nationalResult) === JSON.stringify(
  allocateDistrictSeats('district-pr', config, nationalTallies, ids)), 'National Council allocation must be deterministic');
// Six single-seat cantons: the plurality list wins under D'Hondt with 1 seat.
const singleSeat = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: { 1: 410, 2: 380, 3: 210 } })), ids);
for (const id of ['uri', 'obwalden', 'nidwalden', 'glarus', 'appenzell-ausserrhoden', 'appenzell-innerrhoden']) {
  const group = singleSeat.groups.find(entry => entry.groupId === id);
  assert(group.seats['1'] === 1 && Object.values(group.seats).reduce((sum, count) => sum + count, 0) === 1,
    id + ' single-seat canton should elect the plurality list');
}

// 5. Allocation fixtures: Council of States 46 seats, 24 majority + 2 PR.
const councilTallies = (votes) => config.districts.map(district => ({ districtId: district.id, votes }));
const splitVotes = { 1: 500, 2: 300, 3: 200 };
const councilSplit = allocateDistrictSeats('district-block', config, councilTallies(splitVotes), ids);
assert(councilSplit.mode === 'district-block', 'Council of States mode mismatch');
assert(councilSplit.totalSeats === 46, 'Council of States totalSeats should be 46');
assert(councilSplit.groups.length === 0, 'Council of States block mode should have no groups');
assert(sumSeats(councilSplit.seatsByParty) === 46, 'Council of States must allocate 46 seats');
for (const district of config.districts) {
  const res = councilSplit.districts.find(entry => entry.districtId === district.id);
  assert(res, 'missing Council of States district result ' + district.id);
  if (district.method === 'pr') {
    const expected = referenceDhondt(splitVotes, ids, 2);
    for (const id of ids) {
      assert((res.seats[String(id)] ?? 0) === expected[String(id)],
        district.id + ' PR seats party ' + id + ' should be ' + expected[String(id)]);
    }
    assert(res.seats['1'] === 1 && res.seats['2'] === 1, district.id + ' should split 1-1 on 50/30/20');
  } else {
    assert(res.seats['1'] === district.seats && sumSeats(res.seats) === district.seats,
      district.id + ' majority canton should award all ' + district.seats + ' seats to the local leader');
  }
}
assert(councilSplit.seatsByParty['1'] === 44 && councilSplit.seatsByParty['2'] === 2
  && (councilSplit.seatsByParty['3'] ?? 0) === 0, 'Council of States 50/30/20 split totals should be 44 / 2');
const superMajority = allocateDistrictSeats('district-block', config,
  councilTallies({ 1: 800, 2: 150, 3: 50 }), ids);
assert(superMajority.seatsByParty['1'] === 46, '80% support in PR cantons gives party 1 both seats via D’Hondt');
const zeroCouncil = allocateDistrictSeats('district-block', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroCouncil.seatsByParty) === 0, 'zero-vote Council of States fixture must award no seats');
assert(zeroCouncil.totalSeats === 46, 'zero-vote Council of States fixture still reports 46 configured seats');
const zeroNational = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroNational.seatsByParty) === 0, 'zero-vote National Council fixture must award no seats');
assert(zeroNational.totalSeats === 200, 'zero-vote National Council fixture still reports 200 seats');

// 6. Mandate helpers: 101/200 National Council; 24/46 Council of States.
const makeCandidates = (partyDefs) => partyDefs.map(party => ({
  id: party.id, name: party.name, party: party.party, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 1,
}));
const nationalParties = swissParties.slice(0, 4).map((party, index) => ({
  id: index + 1, name: party.name, party: party.party, colour: party.colour,
}));
const nationalPolls = nationalParties.map(party => ({
  candidate: makeCandidates([party])[0],
  votes: 1000,
  percentage: 25,
  seats: nationalResult.seatsByParty[String(party.id)] ?? 0,
}));
assert(Math.abs(mandateShareForParties(nationalPolls, [nationalParties[0].party])
  - (nationalResult.seatsByParty['1'] ?? 0) / 200 * 100) < 1e-9,
  'National Council mandate share should be seat-based');
const councilParties = nationalParties.slice(0, 3);
const councilPolls = councilParties.map((party, index) => ({
  candidate: makeCandidates([party])[0],
  votes: 1000,
  percentage: 33.33,
  seats: index === 0 ? 44 : index === 1 ? 2 : 0,
}));
assert(Math.abs(mandateShareForParties(councilPolls, [councilParties[0].party]) - 44 / 46 * 100) < 1e-9,
  'Council of States mandate share should be seat-based');
assert(mandateShareForParties(councilPolls, [councilParties[0].party]) > 50, '44 of 46 is a majority');
const councilExact50 = [
  { candidate: makeCandidates([councilParties[0]])[0], votes: 100, percentage: 50, seats: 23 },
  { candidate: makeCandidates([councilParties[1]])[0], votes: 100, percentage: 50, seats: 23 },
];
assert(Math.abs(mandateShareForParties(councilExact50, [councilParties[0].party]) - 50) < 1e-9,
  '23 of 46 is exactly 50%');
assert(mandateShareForParties(councilExact50, [councilParties[0].party]) <= 50,
  '23 of 46 must not count as a strict majority');
assert(sortResultsByMandate(nationalPolls)[0].candidate.id === Number(
  Object.entries(nationalResult.seatsByParty).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0]),
  'sortResultsByMandate should rank by seats');
assert((mandateScores(nationalPolls)[nationalParties[0].party] ?? 0) > 0, 'mandateScores should expose seat shares');
assert(mandateShareForCandidate(nationalPolls, nationalParties[0].party) > 0, 'mandateShareForCandidate failed');

// 7. Atlas models and Declaration Night plans for both modes.
const baseState = (mode, result) => ({
  country: 'SWITZERLAND',
  countryData: {
    pop: 8700, scale: 100,
    vals: { prog_cons: -40, nat_glob: 80, env_eco: -30, soc_cap: 25, pac_mil: -80, auth_ana: 60, rel_sec: 40 },
  },
  candidates: makeCandidates(nationalParties),
  pollResults: mode === 'district-pr' ? nationalPolls : councilPolls,
  districtResults: result,
  initialPollResults: {},
  campaignTerm: 1,
});
const nationalAtlas = buildAtlasModel(baseState('district-pr', nationalResult));
assert(nationalAtlas, 'National Council Atlas model should build');
assert(nationalAtlas.totalSeats === 200 && nationalAtlas.majoritySeats === 101,
  'National Council Atlas should be 200 seats / 101 majority');
assert(nationalAtlas.districts.length === 26 && nationalAtlas.districts.every(d => d.hasResult),
  'National Council Atlas should cover 26 cantons');
assert(JSON.stringify(nationalAtlas.levels) === JSON.stringify(['district']),
  'Switzerland Atlas should have a single canton level');
assert(nationalAtlas.unitWords.district.one === 'canton' && nationalAtlas.unitWords.district.many === 'cantons',
  'National Council Atlas should use canton unit words');
assert(nationalAtlas.seatAllocationLevel === 'district', 'National Council Atlas allocates seats by canton');
assert(nationalAtlas.districtMap.get('zurich')?.groupSeats?.['1'] > 0,
  'National Council Zurich Atlas unit should expose group seats');
assert(!nationalAtlas.isBlockVote && !nationalAtlas.nationalList, 'National Council Atlas mode flags wrong');
const councilAtlas = buildAtlasModel(baseState('district-block', councilSplit));
assert(councilAtlas, 'Council of States Atlas model should build');
assert(councilAtlas.totalSeats === 46 && councilAtlas.majoritySeats === 24,
  'Council of States Atlas should be 46 seats / 24 majority');
assert(councilAtlas.isBlockVote && councilAtlas.isFptp, 'Council of States Atlas should be block-vote mode');
assert(councilAtlas.districts.length === 26 && councilAtlas.districts.every(d => d.hasResult),
  'Council of States Atlas should cover 26 cantons');
assert(councilAtlas.districtMap.get('zurich')?.method === 'block', 'Zurich Council of States district should be block');
assert(councilAtlas.districtMap.get('jura')?.method === 'pr', 'Jura Council of States district should be PR');
assert(councilAtlas.districtMap.get('neuchatel')?.method === 'pr', 'Neuchâtel Council of States district should be PR');
assert(councilAtlas.districtMap.get('jura')?.winnerSeatCounts['1'] === 1
  && councilAtlas.districtMap.get('jura')?.winnerSeatCounts['2'] === 1,
'Jura Atlas unit should expose the 1-1 PR seat split');
assert(councilAtlas.districtMap.get('zurich')?.winnerSeatCounts['1'] === 2,
  'Zurich majority canton Atlas unit should award both seats to the leader');
const nationalReveal = buildAtlasRevealPlan(nationalAtlas);
assert(nationalReveal && nationalReveal.steps.length === 26, 'National Council reveal should have 26 canton waves');
assert(nationalReveal.totalSeats === 200, 'National Council reveal should declare 200 seats');
const councilReveal = buildAtlasRevealPlan(councilAtlas);
assert(councilReveal && councilReveal.steps.length === 26, 'Council of States reveal should have 26 canton waves');
assert(councilReveal.totalSeats === 46, 'Council of States reveal should declare 46 seats');
const councilRevealSeats = councilReveal.steps.reduce((sum, step) => sum + step.seatsCount, 0);
assert(councilRevealSeats === 46, 'Council of States reveal steps should total 46 seats');
const juraReveal = councilReveal.steps.find(step => step.id === 'jura');
assert(juraReveal && juraReveal.seats['1'] === 1 && juraReveal.seats['2'] === 1,
  'Jura reveal should declare both proportional seats together');

// 8. Save normalization round-trips both modes and rejects bad totals.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const saveParties = nationalParties.map(party => ({
  id: party.id, name: party.name, party: party.party, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], ...(party.id === 1 ? { is_player: true } : {}),
}));
const rawBase = {
  country: 'SWITZERLAND',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData: { vals, pop: 8700, scale: 100, headOfGovernmentTitle: 'President' },
  candidates: saveParties,
  playerCandidate: saveParties[0],
  campaignType: 'parliamentary',
};
const nationalSave = normalizeGameState({
  ...rawBase,
  electoralSystem: { mode: 'district-pr' },
  districtResults: nationalResult,
});
assert(nationalSave, 'valid National Council save should normalize');
assert(nationalSave.electoralSystem?.mode === 'district-pr', 'National Council mode must survive save normalization');
assert(nationalSave.districtResults?.mode === 'district-pr', 'National Council results mode must survive');
assert(nationalSave.districtResults?.totalSeats === 200, 'National Council totalSeats 200 must survive');
assert(nationalSave.districtResults?.districts.length === 26
  && nationalSave.districtResults?.groups.length === 26, 'National Council 26 districts/groups must survive');
assert(JSON.stringify(nationalSave.districtResults?.seatsByParty) === JSON.stringify(nationalResult.seatsByParty),
  'National Council seatsByParty must survive save round-trip');
const badNational = { ...nationalSave, districtResults: { ...nationalResult, totalSeats: 46 } };
assert(normalizeGameState(badNational)?.districtResults === undefined,
  'a wrong-seat National Council save should be dropped');

const councilSave = normalizeGameState({
  ...rawBase,
  electoralSystem: { mode: 'district-block' },
  districtResults: councilSplit,
});
assert(councilSave, 'valid Council of States save should normalize');
assert(councilSave.electoralSystem?.mode === 'district-block', 'Council of States mode must survive save normalization');
assert(councilSave.districtResults?.mode === 'district-block', 'Council of States results mode must survive');
assert(councilSave.districtResults?.totalSeats === 46, 'Council of States totalSeats 46 must survive');
assert(councilSave.districtResults?.districts.length === 26, 'Council of States 26 districts must survive');
assert(councilSave.districtResults?.groups.length === 0, 'Council of States block results should have no groups');
assert(JSON.stringify(councilSave.districtResults?.seatsByParty) === JSON.stringify(councilSplit.seatsByParty),
  'Council of States seatsByParty must survive save round-trip');
const juraSaved = councilSave.districtResults?.districts.find(entry => entry.districtId === 'jura');
assert(juraSaved?.seats['1'] === 1 && juraSaved?.seats['2'] === 1 && juraSaved.winners.length === 2,
  'Jura PR seat split and winner list must survive save round-trip');
const badCouncil = { ...councilSave, districtResults: { ...councilSplit, totalSeats: 200 } };
assert(normalizeGameState(badCouncil)?.districtResults === undefined,
  'a wrong-seat Council of States save should be dropped');

console.log('Switzerland district verification');
console.log('  26 cantons · 200-seat National Council (2027 apportionment + D’Hondt/Hagenbach-Bischoff approximation)');
console.log('  46-seat Council of States: 24 majority/block cantons + Jura & Neuchâtel PR (D’Hondt) approximation');
console.log('  Official 31 Dec 2024 population 9,051,029 · 2023 BFS party strengths · 2023 national seats 200');
console.log('  Assertions passed: data banks/roster, Art 17 BPR apportionment, map orientation/geometry, bloc anchors,'
  + ' mode copy/provenance, allocation fixtures, mandates, Atlas/reveal and save round-trips.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'switzerland-districts-'));
try {
  const entry = path.join(tempDir, 'verify-switzerland-districts.ts');
  const bundle = path.join(tempDir, 'verify-switzerland-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry, '--bundle', '--platform=node', '--format=esm',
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
