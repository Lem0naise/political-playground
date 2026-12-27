#!/usr/bin/env node
// Deterministic verification for the HUNGARY National Assembly map,
// 2026 reference data, six-bloc profiles, mixed-member approximation,
// threshold/overhang behaviour and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Hungary district verification failed: ${message}`);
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
import { supportsPresidentialCampaign } from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const BLOC_IDS = [
  'fidesz_heartland',
  'tisza_centrists',
  'urban_liberals',
  'left_social_democrats',
  'far_right_nationalists',
  'rural_working_class',
];

// 1. Country, party, event-variable, place, lexicon and naming data.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const reference = readJson('scripts/data/hungary-2026-election.json');

const hungary = countries.HUNGARY;
assert(hungary, 'HUNGARY is missing from countries.json');
assert(Number.isInteger(hungary.pop) && hungary.pop >= 5000 && hungary.pop <= 25000,
  'HUNGARY pop should be a reasonable synthetic electorate (5k-25k)');
assert(Number.isFinite(hungary.scale) && hungary.scale > 0, 'HUNGARY scale must be positive');
assert(AXES.every(axis => typeof hungary.vals[axis] === 'number' && Math.abs(hungary.vals[axis]) <= 100),
  'HUNGARY vals must define all seven axes in -100..100');
assert(hungary.hos === 'András Baka', 'HUNGARY President should be András Baka (took office 19 August 2026)');
assert(hungary.headOfGovernmentTitle === 'Prime Minister', 'HUNGARY headOfGovernmentTitle should be Prime Minister');
assert(hungary.blocs?.length === 6, 'HUNGARY must define six voter blocs');
assert(new Set(hungary.blocs.map(bloc => bloc.id)).size === 6, 'HUNGARY bloc ids must be unique');
assert(BLOC_IDS.every(id => hungary.blocs.some(bloc => bloc.id === id)), 'HUNGARY bloc ids mismatch');
const blocWeightSum = hungary.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(blocWeightSum - 1) < 1e-9, 'HUNGARY bloc weights must sum to 1');
for (const bloc of hungary.blocs) {
  assert(bloc.weight > 0 && Number.isFinite(bloc.variance) && bloc.variance > 0,
    'HUNGARY bloc ' + bloc.id + ' needs positive weight and variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number'), 'HUNGARY bloc ' + bloc.id + ' missing center axis');
  assert(Object.keys(bloc.salience ?? {}).length > 0
    && Object.entries(bloc.salience).every(([axis, value]) => AXES.includes(axis) && value > 0),
  'HUNGARY bloc ' + bloc.id + ' has invalid salience');
}
assert(hungary.leaderNameWeights.hungarian_m > 0 && hungary.leaderNameWeights.hungarian_f > 0,
  'HUNGARY should use the Hungarian leader name pools');
for (const poolId of ['hungarian_m', 'hungarian_f']) {
  const pool = leaderNames[poolId];
  assert(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'leaderNames.json ' + poolId + ' must have at least 10 first and last names');
  assert(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length,
    poolId + ' first names must be unique');
  assert(new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    poolId + ' last names must be unique');
}

const hungaryParties = parties.HUNGARY;
assert(Array.isArray(hungaryParties) && hungaryParties.length === 9, 'HUNGARY roster should have nine parties');
const roster = Object.fromEntries(hungaryParties.map(party => [party.party, party]));
for (const [name, leader] of [
  ['Fidesz', 'Viktor Orbán'],
  ['Tisza Party', 'Péter Magyar'],
  ['Democratic Coalition', 'László Varju'],
  ['Hungarian Socialist Party', 'Imre Komjáthi'],
  ['Jobbik', 'Béla Adorján'],
  ['Momentum Movement', 'Kincső Szilas'],
  ["LMP – Hungary's Green Party", 'Katalin Szabó-Kellner'],
  ['Mi Hazánk', 'László Toroczkai'],
  ['KDNP', 'Bence Rétvári'],
]) {
  assert(roster[name], 'HUNGARY roster missing ' + name);
  assert(roster[name].name === leader, name + ' leader should be ' + leader);
}
assert(new Set(hungaryParties.map(party => party.colour.toLowerCase())).size === 9,
  'HUNGARY party colours must be distinct');
for (const party of hungaryParties) {
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'HUNGARY party ' + party.party + ' has invalid colour');
  assert(AXES.every(axis => typeof party[axis] === 'number' && Math.abs(party[axis]) <= 100),
    'HUNGARY party ' + party.party + ' must define all seven axes');
}

const vars = eventVariables.countrySpecific.HUNGARY;
assert(vars, 'event_variables.json missing HUNGARY bank');
for (const key of ['newspaper', 'company', 'city', 'region', 'foreign_country']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'HUNGARY event variables missing ' + key);
}
assert(places.HUNGARY?.length >= 5 && places.HUNGARY.length <= 7, 'places.json needs 5-7 curated HUNGARY places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places.HUNGARY) {
  assert(vars.city.includes(place.city), 'HUNGARY place city not in variable bank: ' + place.city);
  if (place.region !== undefined) assert(vars.region.includes(place.region), 'HUNGARY place region not in bank: ' + place.region);
  assert(place.tags.every(tag => validTags.has(tag)), 'HUNGARY place has invalid tag');
  assert((place.blocs ?? []).every(id => BLOC_IDS.includes(id)), 'HUNGARY place has unknown bloc');
}
const lexicon = partyNames.countries.HUNGARY;
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing HUNGARY lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'HUNGARY lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'HUNGARY lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'HUNGARY lexicon ' + field + ' has duplicates');
}

// 2. Official 2026 reference data and district/map configuration.
assert(reference.checked === '2026-12-27', 'Reference data checked date should be 27 December 2026');
assert(reference.election.date === '2026-04-12', 'Reference election date should be 12 April 2026');
assert(reference.election.registeredVoters === 8112646, 'Reference registered voters must be 8,112,646');
assert(reference.election.validListVotes === 6366733, 'Reference valid list votes must be 6,366,733');
const nationalListVotes = reference.election.listVotes;
assert(nationalListVotes.tisza === 3385890 && nationalListVotes.fidesz_kdnp === 2458337
  && nationalListVotes.mi_hazank === 358372 && nationalListVotes.dk === 70298 && nationalListVotes.mkkp === 51965
  && nationalListVotes.minorities === 41871, 'Reference national list votes mismatch');
assert(Object.values(nationalListVotes).reduce((sum, votes) => sum + votes, 0) === 6366733,
  'Reference national list votes must sum to 6,366,733');
assert(reference.election.seats.tisza.total === 141 && reference.election.seats.tisza.constituency === 96
  && reference.election.seats.tisza.list === 45, 'Reference Tisza seats should be 96+45=141');
assert(reference.election.seats.fidesz_kdnp.total === 52 && reference.election.seats.fidesz_kdnp.constituency === 10
  && reference.election.seats.fidesz_kdnp.list === 42, 'Reference Fidesz-KDNP seats should be 10+42=52');
assert(reference.election.seats.mi_hazank.total === 6 && reference.election.seats.mi_hazank.list === 6,
  'Reference Mi Hazánk seats should be 6 list seats');
assert(reference.election.seats.dk.total === 0 && reference.election.seats.mkkp.total === 0,
  'Reference DK and MKKP won no seats in 2026');
assert(reference.election.majoritySeats === 100, 'Reference majority should be 100 of 199');
assert(reference.election.officeholders.president === 'András Baka'
  && reference.election.officeholders.primeMinister === 'Péter Magyar',
'Reference officeholders should be President András Baka and Prime Minister Péter Magyar');
assert(reference.districts.length === 106, 'Reference data must hold 106 constituencies');
assert(reference.districts.reduce((sum, district) => sum + district.electorate, 0) === 7618472,
  'Reference OEVK electorates must sum to 7,618,472');
assert(reference.domesticOevkListVotes.total === 5989267, 'Reference domestic list vote total must be 5,989,267');

const config = getCountryDistricts('HUNGARY');
assert(config, 'HUNGARY is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'HUNGARY mapKind should be official (NVI OEVK boundaries)');
assert(JSON.stringify(availableElectionModes('HUNGARY')) === JSON.stringify(['mixed-member-pr', 'national-pr']),
  'unexpected HUNGARY modes ' + JSON.stringify(availableElectionModes('HUNGARY')));
assert(config.districts.length === 106, 'expected 106 constituencies, found ' + config.districts.length);
assert(config.groups.length === 1, 'expected one national list group, found ' + config.groups.length);
assert(config.mixedMember?.totalSeats === 199, 'mixedMember.totalSeats should be 199');
assert(config.mixedMember?.thresholdPercent === 5, 'mixedMember.thresholdPercent should be 5');
assert(config.mixedMember?.thresholdConstituencyWins === 0,
  'Hungary has no 3-constituency-wins threshold exception; thresholdConstituencyWins should be 0');
assert(config.mixedMember?.regionalLists === false, 'Hungary has one nationwide list; regionalLists should be false');
assert(config.groups[0].id === 'national' && config.groups[0].seats === 93
  && config.groups[0].districtIds.length === 106,
'unexpected Hungary national list group ' + JSON.stringify(config.groups[0]));
assert(config.thresholds === undefined && !('thresholds' in config), 'Hungary threshold is configured in mixedMember, not thresholds');

const districtIds = new Set();
const districtByName = new Map();
const regionCounts = {};
let weightTotal = 0;
const refById = new Map(reference.districts.map(d => [d.id, d]));
for (const district of config.districts) {
  assert(/^oevk-\\d{2}-\\d{2}$/.test(district.id), 'unexpected district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  assert(!districtByName.has(district.name), 'duplicate district name ' + district.name);
  districtByName.set(district.name, district);
  const ref = refById.get(district.id);
  assert(ref, district.id + ' missing from reference data');
  assert(district.name === ref.name, district.id + ': name mismatch');
  assert(district.region === ref.county, district.id + ': county/region mismatch');
  assert(district.weight === ref.electorate, district.id + ': electorate weight mismatch');
  weightTotal += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path), district.id + ' has invalid SVG path');
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700, district.id + ' has invalid label anchor');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all six Hungary blocs with positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.0002, district.id + ' bloc shares sum to ' + sum);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
}
assert(weightTotal === 7618472, 'OEVK weights must sum to 7,618,472, found ' + weightTotal);
assert(Object.keys(regionCounts).length === 20, 'expected 19 counties plus Budapest, found ' + Object.keys(regionCounts).length);
assert(regionCounts.Budapest === 16 && regionCounts.Pest === 14, 'expected Budapest 16 and Pest 14 constituencies');
const expectedRegionCounts = {
  'Budapest': 16, 'Pest': 14, 'Baranya': 4, 'Bács-Kiskun': 6, 'Békés': 4,
  'Borsod-Abaúj-Zemplén': 7, 'Csongrád-Csanád': 4, 'Fejér': 5, 'Győr-Moson-Sopron': 5,
  'Hajdú-Bihar': 6, 'Heves': 3, 'Jász-Nagykun-Szolnok': 4, 'Komárom-Esztergom': 3,
  'Nógrád': 2, 'Somogy': 4, 'Szabolcs-Szatmár-Bereg': 6, 'Tolna': 3, 'Vas': 3,
  'Veszprém': 4, 'Zala': 3,
};
for (const [county, count] of Object.entries(expectedRegionCounts)) {
  assert(regionCounts[county] === count, county + ': expected ' + count + ' constituencies, found ' + regionCounts[county]);
}

// Reference vote reconciliation: the per-constituency list votes sum to the
// domestic polling-station totals, which are smaller than the national counts
// because postal/diaspora, foreign/absentee and minority-list votes are excluded.
for (const key of ['tisza', 'fidesz_kdnp', 'mi_hazank', 'dk', 'mkkp']) {
  const actual = reference.districts.reduce((sum, d) => sum + d.listVotes[key], 0);
  assert(actual === reference.domesticOevkListVotes[key],
    'reference domestic ' + key + ' total mismatch: ' + actual);
  assert(actual <= reference.election.listVotes[key],
    'reference domestic ' + key + ' votes exceed national total');
}
assert(reference.election.listVotes.tisza - reference.domesticOevkListVotes.tisza === 46363,
  'Tisza postal/foreign/absentee difference should be 46,363');
assert(reference.election.listVotes.fidesz_kdnp - reference.domesticOevkListVotes.fidesz_kdnp === 282666,
  'Fidesz-KDNP postal/foreign/absentee difference should be 282,666');

// Local bloc geography anchors derived from the 2026 votes by OEVK.
const avgRegion = region => {
  const members = config.districts.filter(district => district.region === region);
  const average = id => members.reduce((sum, district) => sum + district.blocs[id], 0) / members.length;
  return {
    fidesz_heartland: average('fidesz_heartland'),
    tisza_centrists: average('tisza_centrists'),
    urban_liberals: average('urban_liberals'),
    left_social_democrats: average('left_social_democrats'),
    far_right_nationalists: average('far_right_nationalists'),
    rural_working_class: average('rural_working_class'),
  };
};
const budapest = avgRegion('Budapest');
for (const county of Object.keys(expectedRegionCounts).filter(name => name !== 'Budapest')) {
  const averages = avgRegion(county);
  assert(budapest.urban_liberals > averages.urban_liberals,
    'Budapest should have a higher urban_liberals share than ' + county);
  assert(budapest.left_social_democrats > averages.left_social_democrats,
    'Budapest should have a higher left_social_democrats share than ' + county);
  assert(budapest.fidesz_heartland < averages.fidesz_heartland,
    'Budapest should have a lower fidesz_heartland share than ' + county);
}
const szabolcs = avgRegion('Szabolcs-Szatmár-Bereg');
for (const county of Object.keys(expectedRegionCounts).filter(name => name !== 'Szabolcs-Szatmár-Bereg')) {
  assert(szabolcs.fidesz_heartland > avgRegion(county).fidesz_heartland,
    'Szabolcs-Szatmár-Bereg should have the highest county fidesz_heartland average');
}

// North must be up and west left in SVG coordinates.
const labelOf = name => districtByName.get(name)?.label ?? [0, 0];
assert(labelOf('Nógrád 01')[1] < labelOf('Baranya 01')[1], 'map is upside down: Nógrád should be above Baranya');
assert(labelOf('Borsod-Abaúj-Zemplén 01')[1] < labelOf('Csongrád-Csanád 04')[1],
  'map is upside down: Borsod-Abaúj-Zemplén should be above Csongrád-Csanád');
assert(labelOf('Győr-Moson-Sopron 01')[0] < labelOf('Szabolcs-Szatmár-Bereg 01')[0],
  'map is mirrored: Győr-Moson-Sopron should be west of Szabolcs-Szatmár-Bereg');
assert(labelOf('Vas 01')[0] < labelOf('Hajdú-Bihar 01')[0], 'map is mirrored: Vas should be west of Hajdú-Bihar');

// Modes, unit words, provenance and honest approximation copy.
assert(!isNationalListMode('HUNGARY', 'mixed-member-pr'), 'mixed-member-pr is not district-pr national list');
assert(districtSeatCount('HUNGARY', 'mixed-member-pr') === 199, 'districtSeatCount should be 199');
assert(electionModeLabel('HUNGARY', 'mixed-member-pr').includes('National Assembly'),
  'mode label should mention the National Assembly');
assert(/approximation/i.test(electionModeLabel('HUNGARY', 'mixed-member-pr')),
  'mode label must mark the mixed-member model as an approximation');
const description = electionModeDescription('HUNGARY', 'mixed-member-pr');
for (const fragment of [
  '199', '106', '93', '5%', '10%', '15%', 'D’Hondt', 'Sainte-Laguë', 'winner compensation',
  'not modelled', '100 seats', 'minority', 'independent',
]) {
  assert(description.includes(fragment), 'mode description should mention ' + fragment);
}
const summary = modeSummary('HUNGARY', 'mixed-member-pr');
assert(summary.includes('199 seats') && summary.includes('106 constituencies') && summary.includes('93 national list')
  && summary.includes('5% threshold') && /approximation/i.test(summary),
'unexpected Hungary mode summary ' + summary);
const unitWords = unitWordsForCountry('HUNGARY');
assert(unitWords.district.one === 'constituency' && unitWords.district.many === 'constituencies',
  'unexpected Hungary district unit words ' + JSON.stringify(unitWords.district));
assert(unitWords.region.one === 'county or Budapest' && unitWords.region.many === 'counties and Budapest',
  'unexpected Hungary region unit words ' + JSON.stringify(unitWords.region));
assert(displayCountryName('HUNGARY') === 'Hungary', 'displayCountryName(HUNGARY) should be Hungary');
assert(!supportsPresidentialCampaign('HUNGARY'), 'Hungary should not offer a direct presidential campaign');
assert(/NVI|Nemzeti Választási Iroda/.test(config.source?.source ?? '')
  && /geoBoundaries HUN ADM1/.test(config.source?.source ?? '')
  && /Act CCIII/.test(config.source?.source ?? ''), 'source attribution should cite NVI, geoBoundaries and Act CCIII');
assert(/Public Domain|CC0/.test(config.source?.license ?? ''), 'source licence should record CC0 for HUN ADM1');
assert(/106 official 2026 single-member/.test(config.source?.note ?? '')
  && /7,618,472/.test(config.source?.note ?? '')
  && /5,989,267/.test(config.source?.note ?? '')
  && /141/.test(config.source?.note ?? '') && /52/.test(config.source?.note ?? '') && /6 Mi Hazánk/.test(config.source?.note ?? ''),
'source note should state official 2026 boundaries, electorates, local votes and result');
assert(/not modelled/i.test(config.source?.note ?? '') && /surplus|winner-compensation|winner compensation/i.test(config.source?.note ?? ''),
  'source note must disclose the unmodelled list/surplus-vote mechanism');
assert(/geoBoundaries HUN ADM1/.test(config.source?.note ?? '') && /omits Budapest|19 county features/i.test(config.source?.note ?? ''),
  'source note must explain the ADM1 county coverage and Budapest overview');

// ---- Reference allocation helper -------------------------------------------
function referenceSainteLague(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const key = String(id);
      const won = result[key];
      const q = (votes[key] ?? votes[id] ?? 0) / (2 * won + 1);
      const bestKey = best === undefined ? undefined : String(best);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[key] ?? votes[id] ?? 0) > (votes[bestKey] ?? votes[best] ?? 0)
          || ((votes[key] ?? votes[id] ?? 0) === (votes[bestKey] ?? votes[best] ?? 0) && Number(id) < Number(best))))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

const uniform = (votes, secondVotes = votes) => config.districts.map(district => ({
  districtId: district.id,
  votes: { ...votes },
  ...(secondVotes !== votes ? { secondVotes: { ...secondVotes } } : {}),
}));
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);

// 3. Fixed 199-seat mixed-member fixture: proportional entitlement and no overhang.
{
  const ids = [1, 2, 3, 4];
  // First votes make party 1 win all 106 seats, but its list share is 45%, so
  // its proportional entitlement (~90 seats) is below 106: the chamber stays
  // fixed at 199 and 16 constituency winners are not seated (documented model
  // behaviour for this approximation).
  const firstVotes = { 1: 4500, 2: 3500, 3: 1500, 4: 500 };
  const secondVotes = { 1: 4500, 2: 3500, 3: 1500, 4: 500 };
  // Under mixed-member-pr, firstTallies and secondTallies use the same ballot
  // when secondTallies is omitted; make party 1 top the first vote in every
  // district while its second-vote share is 45% by using separate tallies.
  const tallies = config.districts.map(district => ({
    districtId: district.id,
    votes: { 1: 9000, 2: 1000 },
  }));
  const secondTallies = config.districts.map(district => ({
    districtId: district.id,
    votes: secondVotes,
  }));
  const result = allocateDistrictSeats('mixed-member-pr', config, tallies, ids, secondTallies);
  assert(result.mode === 'mixed-member-pr', 'allocation mode mismatch');
  assert(result.totalSeats === 199, 'expected totalSeats 199, found ' + result.totalSeats);
  assert(result.districts.length === 106, 'fixture should cover 106 districts');
  assert(result.groups.length === 1 && result.groups[0].groupId === 'national',
    'Hungary mixed-member result should have one national group');
  const expected = referenceSainteLague(secondVotes, ids, 199);
  for (const id of ids) {
    const key = String(id);
    assert((result.seatsByParty[key] ?? 0) === expected[key],
      'party ' + id + ' expected ' + expected[key] + ' seats, found ' + (result.seatsByParty[key] ?? 0));
    const direct = result.constituencySeatsByParty?.[key] ?? 0;
    const list = result.listSeatsByParty?.[key] ?? 0;
    assert(direct + list === (result.seatsByParty[key] ?? 0), 'party ' + id + ' direct+list mismatch');
  }
  assert(sumSeats(result.seatsByParty) === 199, 'fixture seat total must remain 199');
  const unseated = result.districts.filter(district => district.firstVoteWinner === 1 && district.winners.length === 0).length;
  assert(unseated > 0, 'fixture should exercise unseated constituency winners when entitlement is exhausted');
  assert(result.districts.every(district => district.winners.length <= 1), 'Hungary constituencies elect at most one MP');
}

// 4. Threshold: 5% is inclusive, below 5% is excluded, and there is NO
// 3-constituency-wins basic-mandate exception (thresholdConstituencyWins = 0).
{
  const ids = [1, 2, 3, 4];
  const atThreshold = config.districts.map(district => ({
    districtId: district.id,
    votes: { 1: 4000, 2: 3500, 3: 2000, 4: 500 },
  }));
  const passes = allocateDistrictSeats('mixed-member-pr', config, atThreshold, ids);
  assert((passes.seatsByParty['4'] ?? 0) > 0, 'a list at exactly 5.00% must qualify');
  assert(sumSeats(passes.seatsByParty) === 199, 'exactly 5% fixture should fill 199 seats');

  const belowFirstTallies = config.districts.map((district, index) => ({
    districtId: district.id,
    votes: index < 2 ? { 4: 6000, 1: 3000, 2: 1000 } : { 1: 4000, 2: 3500, 3: 2001, 4: 499 },
  }));
  const belowSecondTallies = config.districts.map(district => ({
    districtId: district.id,
    votes: { 1: 4000, 2: 3500, 3: 2001, 4: 499 },
  }));
  const blocked = allocateDistrictSeats('mixed-member-pr', config, belowFirstTallies, ids, belowSecondTallies);
  assert(!(blocked.seatsByParty['4'] > 0), 'a list below 5% must not win seats even with constituency wins');
  const twoWins = blocked.districts.filter(district => district.firstVoteWinner === 4);
  assert(twoWins.length === 2, 'threshold fixture should have two first-vote wins for party 4');
  assert(twoWins.every(district => district.winners.length === 0),
    'below-threshold constituency winners must not be seated under the no-exception approximation');
  assert(sumSeats(blocked.seatsByParty) === 199, 'below-threshold fixture should still fill 199 seats among qualifiers');
}

// 5. Official 2026 party-list shares fixture through the game model.
// Only Tisza, Fidesz-KDNP and Mi Hazánk pass the 5% threshold; DK, MKKP and
// the roster's other parties win no seats. The game model is proportional,
// so its seat counts are illustrative rather than the real 141/52/6 result.
const officialIds = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const officialShares = {
  1: 3861, 2: 5318, 8: 563, 3: 110, 4: 40, 5: 40, 6: 30, 7: 20, 9: 18,
};
const officialTallies = config.districts.map(district => ({
  districtId: district.id,
  votes: officialShares,
}));
const officialResult = allocateDistrictSeats('mixed-member-pr', config, officialTallies, officialIds);
assert(officialResult.totalSeats === 199 && sumSeats(officialResult.seatsByParty) === 199,
  'official-share fixture should fill 199 seats');
for (const id of [3, 4, 5, 6, 7, 9]) {
  assert((officialResult.seatsByParty[String(id)] ?? 0) === 0,
    'below-threshold roster party ' + id + ' should win no seat on 2026 shares');
}
for (const id of [1, 2, 8]) {
  assert((officialResult.seatsByParty[String(id)] ?? 0) > 0,
    'qualifying party ' + id + ' should win seats on 2026 shares');
}
assert((officialResult.seatsByParty['2'] ?? 0) > (officialResult.seatsByParty['1'] ?? 0)
  && (officialResult.seatsByParty['1'] ?? 0) > (officialResult.seatsByParty['8'] ?? 0),
'2026 shares should rank Tisza > Fidesz-KDNP > Mi Hazánk in the proportional model');

// 6. Mandate helpers use seat shares and the 100-of-199 majority threshold.
const officialParties = hungaryParties.map(party => ({
  id: party.id + 1, name: party.name, party: party.party, colour: party.colour,
}));
const fixturePolls = officialParties.map(party => ({
  candidate: {
    id: party.id, name: party.name, party: party.party, colour: party.colour,
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 2,
  },
  votes: officialShares[party.id] ?? 0,
  percentage: (officialShares[party.id] ?? 0) / 100,
  seats: officialResult.seatsByParty[String(party.id)] ?? 0,
}));
const seatShare = id => (officialResult.seatsByParty[String(id)] ?? 0) / 199 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, 'Tisza Party') - seatShare(2)) < 1e-9,
  'mandateShareForCandidate should return seat share in mixed-member mode');
assert(Math.abs(mandateShareForParties(fixturePolls, ['Tisza Party', 'Mi Hazánk'])
  - (seatShare(2) + seatShare(8))) < 1e-9,
'mandateShareForParties should sum seat shares in mixed-member mode');
assert(Math.abs((mandateScores(fixturePolls)['Fidesz'] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in mixed-member mode');
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === 'Tisza Party',
  'sortResultsByMandate should rank by seat totals');
const majorityFixture = [
  { candidate: { id: 1, party: 'Party 1', name: 'A', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 100 },
  { candidate: { id: 2, party: 'Party 2', name: 'B', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 99 },
];
assert(mandateShareForParties(majorityFixture, ['Party 1']) > 50, '100 of 199 seats is a majority');
assert(mandateShareForParties(majorityFixture, ['Party 2']) < 50, '99 of 199 seats is not a majority');
assert(Math.abs(mandateShareForParties(majorityFixture, ['Party 1']) - 100 / 199 * 100) < 1e-9,
  '100 of 199 seats should be 50.251%');

// 7. Atlas model reflects 106 constituencies, 20 overview regions, 199 seats and 100 majority.
const atlasCandidates = officialParties.map(party => ({
  id: party.id, name: party.name, party: party.party, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: party.id === 2,
}));
const atlasState = {
  country: 'HUNGARY',
  countryData: {
    pop: 9600, scale: 1000,
    vals: { prog_cons: 35, nat_glob: 5, env_eco: 35, soc_cap: 15, pac_mil: 35, auth_ana: -5, rel_sec: -15 },
  },
  candidates: atlasCandidates,
  pollResults: fixturePolls,
  districtResults: officialResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Hungary district results');
assert(atlas.totalSeats === 199 && atlas.majoritySeats === 100, 'Atlas majority should be 100 of 199');
assert(atlas.districts.length === 106 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 106 constituencies');
assert(atlas.regions.length === 20, 'Atlas should expose 19 counties and Budapest (20 region units)');
assert(JSON.stringify(atlas.levels) === JSON.stringify(['district', 'region']), 'Hungary Atlas levels should be district and region');
assert(atlas.regionMap.get('Budapest')?.members.length === 16, 'Budapest region should aggregate 16 constituencies');
assert(atlas.regionMap.get('Pest')?.members.length === 14, 'Pest region should aggregate 14 constituencies');
assert(atlas.unitWords.district.one === 'constituency', 'Atlas should use constituency unit words');
assert(atlas.unitWords.region.one === 'county or Budapest', 'Atlas should use Hungary overview region words');
assert(atlas.result.groups.length === 1 && atlas.result.groups[0].groupId === 'national',
  'Hungary Atlas should show one national list group');
assert(atlas.mixedMember === true, 'Hungary Atlas should flag mixedMember mode');
assert(atlas.partyMap.get('2')?.seats === (officialResult.seatsByParty['2'] ?? 0),
  'Atlas Tisza seats should match allocation');
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// 8. Save normalization keeps a 106-constituency/199-seat Hungary result and rejects bad totals.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = officialParties.map(party => ({
  id: party.id, party: party.party, name: party.name, colour: party.colour,
  vals: [0, 0, 0, 0, 0, 0, 0], ...(party.id === 2 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'HUNGARY',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData: { vals, pop: 9600, scale: 1000, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[1],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'mixed-member-pr' },
  districtResults: officialResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Hungary district save should normalize');
assert(normalized.electoralSystem?.mode === 'mixed-member-pr', 'Hungary mixed-member-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'mixed-member-pr', 'Hungary districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 199, 'Hungary totalSeats 199 must survive');
assert(normalized.districtResults?.districts.length === 106, 'Hungary 106 districts must survive');
assert(normalized.districtResults?.groups.length === 1 && normalized.districtResults.groups[0].groupId === 'national',
  'Hungary one national group must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(officialResult.seatsByParty),
  'Hungary seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...officialResult, totalSeats: 200 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'a 200-seat Hungary save should be dropped by the 199-seat normalizer');

console.log('Hungary district verification');
console.log('  ' + config.districts.length + ' official 2026 OEVK constituencies across 19 counties + Budapest'
  + ' · mixed-member approximation 199 seats (106 constituency + 93 national list) · 100 majority');
console.log('  Official 2026 electorates: 7,618,472; domestic OEVK list votes: 5,989,267'
  + '; national list votes: 6,366,733 (Tisza 53.18%, Fidesz-KDNP 38.61%, Mi Hazánk 5.63%)');
console.log('  Real 2026 result: Tisza 141 · Fidesz-KDNP 52 · Mi Hazánk 6;'
  + ' model discloses that separate list allocation, D’Hondt and surplus-vote compensation are not modelled.');
console.log('  Assertions passed: country data, 9-party roster/leaders, 6 blocs, 2026 reference data,'
  + ' map orientation, county counts, mode/approximation copy, 5% threshold edge cases, no 3-win exception,'
  + ' 199-seat fixed chamber, mandate helpers, Atlas 20-region overview and save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hungary-districts-'));
try {
  const entry = path.join(tempDir, 'verify-hungary-districts.ts');
  const bundle = path.join(tempDir, 'verify-hungary-districts.mjs');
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
