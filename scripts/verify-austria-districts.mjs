#!/usr/bin/env node
// Deterministic verification for Austria's Nationalrat district map layer,
// 2024 reference/provenance, law arithmetic and documented federal D'Hondt
// approximation, while leaving the 9-Bundesländer presidential layer intact.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/austria-2024-nationalrat.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Austria district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/austria-2024-nationalrat.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import { allocateDistrictSeats, allocationMethodLabel } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  getCountryDistrictsForMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const root = ${JSON.stringify(root)};
const baseConfig = getCountryDistricts('AUSTRIA');
const config = getCountryDistrictsForMode('AUSTRIA', 'district-pr');
assert(baseConfig, 'AUSTRIA base config is missing');
assert(config, 'AUSTRIA district-pr layer is missing');
const countries = JSON.parse(fs.readFileSync(root + '/public/data/countries.json', 'utf8'));
const reference = JSON.parse(fs.readFileSync(root + '/scripts/data/austria-2024-nationalrat.json', 'utf8'));
const country = countries.AUSTRIA;
const BLOC_IDS = [
  'sovereigntist_blue_collar',
  'urban_progressive_liberals',
  'catholic_conservative_farmers',
  'secular_socialist_workers',
  'neutrality_loyalists',
];
const PARTY_TO_BLOCS = {
  'ÖVP': [0.17, 0.12, 0.59, 0.04, 0.08],
  'SPÖ': [0.12, 0.14, 0.04, 0.61, 0.09],
  'FPÖ': [0.90, 0.00, 0.02, 0.02, 0.06],
  'GRÜNE': [0.00, 0.86, 0.00, 0.10, 0.04],
  'NEOS': [0.02, 0.80, 0.10, 0.03, 0.05],
  'BIER': [0.18, 0.48, 0.05, 0.14, 0.15],
  'MFG': [0.60, 0.05, 0.10, 0.05, 0.20],
  'BGE': [0.20, 0.30, 0.10, 0.30, 0.10],
  'LMP': [0.15, 0.35, 0.05, 0.35, 0.10],
  'GAZA': [0.35, 0.25, 0.05, 0.25, 0.10],
  'KPÖ': [0.04, 0.20, 0.00, 0.58, 0.18],
  'KEINE': [0.20, 0.25, 0.10, 0.25, 0.20],
};
const PARTY_ORDER = ['ÖVP', 'SPÖ', 'FPÖ', 'GRÜNE', 'NEOS'];
const EXPECTED_RWK_CODES = [
  '1A', '1B', '2A', '2B', '2C', '2D', '3A', '3B', '3C', '3D', '3E', '3F', '3G',
  '4A', '4B', '4C', '4D', '4E', '5A', '5B', '5C', '6A', '6B', '6C', '6D',
  '7A', '7B', '7C', '7D', '7E', '8A', '8B', '9A', '9B', '9C', '9D', '9E', '9F', '9G',
];
const EXPECTED_STATE_SEATS = {
  burgenland: 7, kaernten: 12, niederoesterreich: 37, oberoesterreich: 32,
  salzburg: 11, steiermark: 27, tirol: 16, vorarlberg: 8, wien: 33,
};

// --- Base layer: preserve the 9-state presidential map and weights. ---
assert(baseConfig.mapKind === 'admin', 'AUSTRIA mapKind should be admin');
assert(JSON.stringify(baseConfig.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'AUSTRIA modes should be district-pr and national-pr, found ' + JSON.stringify(baseConfig.modes));
assert(baseConfig.presidentialUnit === 'district'
  && baseConfig.presidentialUnitLabels?.one === 'state'
  && baseConfig.presidentialUnitLabels?.many === 'states',
  'AUSTRIA presidential 9-state unit config must be preserved');
assert(baseConfig.districts.length === 9 && baseConfig.groups.length === 9,
  'AUSTRIA base layer must keep 9 states and 9 metadata groups');
assert(baseConfig.districts.reduce((sum, district) => sum + district.weight, 0) === 6346059,
  'AUSTRIA base state weights must total 6,346,059');
for (const state of reference.nationalCouncil2024.states) {
  const definition = baseConfig.districts.find(district => district.id === state.id);
  assert(definition && definition.name === state.name && definition.weight === state.registeredVoters,
    'base state ' + state.id + ' must preserve its name and 2024 registered voters');
  const group = baseConfig.groups.find(entry => entry.id === state.id);
  assert(group && group.seats === state.nationalCouncilStateSeats
    && JSON.stringify(group.districtIds) === JSON.stringify([state.id]),
    'base metadata group ' + state.id + ' must preserve its seat contingent');
}
assert(JSON.stringify(unitWordsForCountry('AUSTRIA').district) === JSON.stringify({ one: 'state', many: 'states', label: 'States' }),
  'AUSTRIA base/presidential unit words should remain state/states');
assert(unitWordsForCountry('AUSTRIA', 'district-pr').district.one === 'regional constituency'
  && unitWordsForCountry('AUSTRIA', 'district-pr').district.many === 'regional constituencies',
  'district-pr unit words should be regional constituencies');
assert(unitWordsForCountry('AUSTRIA', 'district-pr').region.one === 'state',
  'district-pr region unit word should be state');

// --- 39 Regionalwahlkreise: official membership, seats, weights, geometry. ---
assert(config.districts.length === 39, 'expected 39 Regionalwahlkreise in the district-pr layer, found ' + config.districts.length);
assert(config.groups.length === 1, 'expected one nationwide 183-seat group, found ' + config.groups.length);
const group = config.groups[0];
assert(group.id === 'austria-nationalrat' && group.seats === 183,
  'expected austria-nationalrat group with 183 seats');
assert(group.allocation === 'd-hondt' && group.threshold === 4,
  'expected D’Hondt allocation with a 4% national threshold');
assert(group.districtIds.length === 39 && group.districtIds.every(id => config.districts.some(district => district.id === id)),
  'national group must cover all 39 Regionalwahlkreise');

const rwkReference = reference.nationalCouncil2024.regionalWahlkreise;
assert(Array.isArray(rwkReference) && rwkReference.length === 39, 'reference must contain 39 Regionalwahlkreise');
assert(JSON.stringify(rwkReference.map(record => record.code)) === JSON.stringify(EXPECTED_RWK_CODES),
  'reference Regionalwahlkreis order should follow official codes 1A–9G');
assert(JSON.stringify(config.districts.map(district => district.id)) === JSON.stringify(rwkReference.map(record => record.id)),
  'mode-layer district order should follow the reference Regionalwahlkreise');

let totalWeight = 0;
let totalSeats = 0;
const districtById = new Map();
for (const [index, district] of config.districts.entries()) {
  const record = rwkReference[index];
  assert(record && district.id === record.id, 'district order mismatch at index ' + index);
  assert(!districtById.has(district.id), 'duplicate district id ' + district.id);
  districtById.set(district.id, district);
  assert(district.name === record.name, district.id + ' name mismatch');
  assert(district.nation === 'Austria', district.id + ' nation should be Austria');
  assert(district.region === record.stateName, district.id + ' region should be ' + record.stateName);
  assert(district.weight === record.registeredVoters, district.id + ' weight mismatch');
  assert(Number.isInteger(record.seats) && record.seats > 0, record.code + ' seat contingent missing');
  totalWeight += district.weight;
  totalSeats += record.seats;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]),
    district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 100, district.id + ' has invalid SVG path');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 4 && numbers.every(Number.isFinite), district.id + ' path has non-finite coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path coordinate outside 1000x700');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify(blocKeys) === JSON.stringify(BLOC_IDS),
    district.id + ' should use the five Austria blocs in order');
  assert(blocKeys.every(id => district.blocs[id] > 0 && district.blocs[id] < 1),
    district.id + ' should have positive sub-1 bloc shares');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, district.id + ' bloc shares sum to ' + blocSum);
  // Recompute from committed official 2024 Regionalwahlkreis votes.
  const derived = [0, 0, 0, 0, 0];
  for (const [party, votes] of Object.entries(record.partyVotes)) {
    const weights = PARTY_TO_BLOCS[party];
    assert(weights && Math.abs(weights.reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
      'party-to-bloc matrix mismatch for ' + party);
    weights.forEach((weight, part) => { derived[part] += votes * weight; });
  }
  const derivedSum = derived.reduce((sum, value) => sum + value, 0);
  const rounded = derived.map(value => Math.round((value / derivedSum) * 10000) / 10000);
  rounded[rounded.length - 1] = Math.round((1 - rounded.slice(0, -1).reduce((sum, value) => sum + value, 0)) * 10000) / 10000;
  BLOC_IDS.forEach((bloc, part) => {
    assert(Math.abs(district.blocs[bloc] - rounded[part]) < 1e-9,
      district.id + ' ' + bloc + ' should match the 2024 Regionalwahlkreis heuristic derivation');
  });
}
assert(totalWeight === 6346059, 'Regionalwahlkreis weights should total 6,346,059, found ' + totalWeight);
assert(totalSeats === 183, 'Regionalwahlkreis seat contingents should total 183, found ' + totalSeats);
assert(new Set(config.groups[0].districtIds).size === 39, 'national group contains duplicate district ids');

// Per-state aggregation of the 39 Regionalwahlkreise must reconcile to the 9 base states.
for (const state of reference.nationalCouncil2024.states) {
  const members = config.districts.filter(district => district.region === state.name);
  assert(members.length > 0, 'no Regionalwahlkreis mapped to ' + state.name);
  const membersReference = rwkReference.filter(record => record.stateId === state.id);
  assert(members.length === membersReference.length, state.id + ' Regionalwahlkreis count mismatch');
  assert(members.reduce((sum, district) => sum + district.weight, 0) === state.registeredVoters,
    state.id + ' Regionalwahlkreis weights should sum to state weight');
  assert(membersReference.reduce((sum, record) => sum + record.seats, 0) === state.nationalCouncilStateSeats,
    state.id + ' Regionalwahlkreis seats should sum to state contingent');
  assert(membersReference.reduce((sum, record) => sum + record.validVotes, 0) === state.validVotes,
    state.id + ' Regionalwahlkreis votes should sum to state valid votes');
  for (const party of PARTY_ORDER) {
    assert(membersReference.reduce((sum, record) => sum + record.partyVotes[party], 0) === state.partyVotes[party],
      state.id + '/' + party + ' Regionalwahlkreis votes should sum to state party votes');
  }
}

// Geography orientation / sanity checks on the 39-district layer.
const label = id => {
  const district = districtById.get(id);
  assert(district, 'missing district ' + id);
  return district;
};
assert(label('vorarlberg-nord').label[0] < label('innsbruck').label[0]
  && label('innsbruck').label[0] < label('salzburg-stadt').label[0]
  && label('salzburg-stadt').label[0] < label('wien-nord').label[0],
  'Regionalwahlkreis map should run west-to-east Vorarlberg → Tirol → Salzburg → Wien');
assert(label('wien-nord').label[1] < label('wien-sued').label[1],
  'Wien Nord should lie north of Wien Süd');
assert(label('innsbruck').label[1] < label('klagenfurt').label[1],
  'Innsbruck should lie north of Klagenfurt');
assert(label('kaernten-west').blocs.sovereigntist_blue_collar > label('wien-innen-west').blocs.sovereigntist_blue_collar,
  'Kärnten West should lean more sovereigntist than Wien Innen-West');
assert(label('wien-innen-west').blocs.urban_progressive_liberals > label('kaernten-west').blocs.urban_progressive_liberals,
  'Wien Innen-West should lean more urban-progressive than Kärnten West');
assert(label('wien-innen-west').blocs.secular_socialist_workers > label('innsbruck-land').blocs.secular_socialist_workers,
  'Wien Innen-West should lean more secular-socialist than Innsbruck-Land');

const nationalMix = Object.fromEntries(BLOC_IDS.map(blocId => [
  blocId,
  config.districts.reduce((sum, district) => sum + district.blocs[blocId] * district.weight, 0) / totalWeight,
]));
const countryMix = Object.fromEntries(country.blocs.map(bloc => [bloc.id, bloc.weight]));
for (const blocId of BLOC_IDS) {
  assert(Math.abs(nationalMix[blocId] - countryMix[blocId]) < 0.03,
    blocId + ' derived Regionalwahlkreis national mix ' + nationalMix[blocId].toFixed(4)
    + ' should stay near country weight ' + countryMix[blocId]);
}

// --- Modes, labels, descriptions and provenance. ---
const modes = availableElectionModes('AUSTRIA');
assert(modes.includes('district-pr') && modes.includes('national-pr'), 'AUSTRIA should offer district-pr and national-pr');
assert(!modes.includes('district-fptp'), 'AUSTRIA should not offer First Past the Post');
assert(isNationalListMode('AUSTRIA', 'district-pr'), 'Austria district-pr should be a national list mode');
assert(!isNationalListMode('AUSTRIA', 'national-pr'), 'national-pr is not a national-list district mode');
assert(districtSeatCount('AUSTRIA', 'district-pr') === 183, 'districtSeatCount should be 183');
assert(/approximation/i.test(electionModeLabel('AUSTRIA', 'district-pr')),
  'mode label must identify the federal D’Hondt approximation');
const description = electionModeDescription('AUSTRIA', 'district-pr');
assert(/39 Regionalwahlkreise/.test(description) && /9 Landeswahlkreise/.test(description)
  && /Hare/.test(description) && /D.Hondt/.test(description) && /4%/.test(description)
  && /basic mandate/i.test(description) && /not modelled/i.test(description)
  && /preference-vote/i.test(description) && /92 seats/.test(description),
  'mode description should honestly explain the law and approximations');
assert(/183 seats/.test(modeSummary('AUSTRIA', 'district-pr'))
  && /39 regional constituencies/.test(modeSummary('AUSTRIA', 'district-pr'))
  && /4% threshold/.test(modeSummary('AUSTRIA', 'district-pr')),
  'mode summary should describe 183 seats, 39 constituencies and 4% threshold');

const source = baseConfig.source ?? {};
assert(/Statistik Austria/.test(source.source ?? '') && /Regionalwahlkreise/.test(source.source ?? '')
  && /geoBoundaries AUT ADM1/.test(source.source ?? '') && /BMI/.test(source.source ?? '')
  && /2024 National Council/.test(source.source ?? '') && /2022 presidential/.test(source.source ?? '')
  && /BGBl\\. II Nr\\. 180\\/2023/.test(source.source ?? '') && /NRWO/.test(source.source ?? ''),
  'source should credit Statistik Austria, geoBoundaries, BMI and NRWO');
assert(/Creative Commons Namensnennung 4\\.0/.test(source.license ?? '')
  && /Creative Commons Attribution-ShareAlike 2\\.0/.test(source.license ?? ''),
  'source licence should credit Statistik Austria CC BY 4.0 and geoBoundaries CC BY-SA 2.0');
assert(/heuristic/i.test(source.note ?? '') && /not official bloc membership/i.test(source.note ?? '')
  && /39 Regionalwahlkreise/.test(source.note ?? '') && /basic mandate/i.test(source.note ?? '')
  && /4%/.test(source.note ?? '') && /D.Hondt approximation/.test(source.note ?? '')
  && /leveling/i.test(source.note ?? '') && /Landeswahlkreise/.test(source.note ?? '')
  && /presidential/i.test(source.note ?? '') && /14%/.test(source.note ?? '')
  && /10%/.test(source.note ?? '') && /7%/.test(source.note ?? ''),
  'source note should document the law, 39 districts, basic-mandate rule, preference thresholds and approximation');
assert(/Statistik Austria/.test(config.source?.source ?? ''), 'district-pr layer source should credit Statistik Austria');
assert(/Regionalwahlkreise/.test(config.source?.mapNote ?? '') || /Regionalwahlkreise/.test(source.mapNote ?? ''),
  'mapNote should explain the Regionalwahlkreis geometry');

// --- 2024 official reference arithmetic, law tiers and exact final seats. ---
const election = reference.nationalCouncil2024;
assert(election.national.registeredVoters === 6346059 && election.national.validVotes === 4882888,
  'national 2024 totals must match BMI final result');
assert(election.states.length === 9 && election.regionalWahlkreise.length === 39,
  'reference must have 9 states and 39 Regionalwahlkreise');
for (const state of election.states) {
  assert(state.nationalCouncilStateSeats === EXPECTED_STATE_SEATS[state.id], state.id + ' seat contingent mismatch');
  const wahlzahl = Math.ceil(state.validVotes / state.nationalCouncilStateSeats - 1e-12);
  assert(state.wahlzahl2024 === wahlzahl, state.id + ' Wahlzahl should be ceil(valid votes / seats)');
  const basicTotal = state.partyVotes ? PARTY_ORDER.reduce((sum, party) => sum + (state.basicMandates2024?.[party] ?? 0), 0) : 0;
  const stateTotal = PARTY_ORDER.reduce((sum, party) => sum + (state.stateListMandates2024?.[party] ?? 0), 0);
  assert(basicTotal + stateTotal > 0 && basicTotal + stateTotal <= state.nationalCouncilStateSeats,
    state.id + ' tier mandates exceed the state contingent');
}
let basicAll = 0;
let stateAll = 0;
for (const record of election.regionalWahlkreise) {
  const state = election.states.find(entry => entry.id === record.stateId);
  assert(state, record.code + ' has unknown state');
  assert(record.validVotes === Object.values(record.partyVotes).reduce((sum, value) => sum + value, 0),
    record.code + ' party votes must sum to valid votes');
  assert(record.registeredVoters > 0 && record.seats > 0, record.code + ' invalid weight or seats');
  const derivedBasic = {};
  for (const party of PARTY_ORDER) {
    const count = Math.floor(record.partyVotes[party] / state.wahlzahl2024);
    if (count > 0) derivedBasic[party] = count;
    basicAll += count;
  }
  assert(JSON.stringify(record.basicMandates2024 ?? {}) === JSON.stringify(derivedBasic),
    record.code + ' basic mandates must match NRWO § 97 full Hare quotas');
  for (const party of PARTY_ORDER) {
    const landQuota = Math.floor(state.partyVotes[party] / state.wahlzahl2024);
    const expectedStateList = landQuota - (state.basicMandates2024?.[party] ?? 0);
    assert(expectedStateList === (state.stateListMandates2024?.[party] ?? 0),
      state.id + '/' + party + ' state-list mandates must match NRWO § 101');
  }
}
for (const state of election.states) {
  for (const party of PARTY_ORDER) {
    stateAll += state.stateListMandates2024?.[party] ?? 0;
  }
}
const tiers = election.national.mandateTiers2024;
assert(tiers && tiers.finalSeats && tiers.regionalBasic && tiers.stateList && tiers.federalList,
  'official 2024 mandate tier data missing');
assert(basicAll === 80 && stateAll === 68, '2024 first/second tier totals should be 80 basic and 68 state seats, found ' + basicAll + '/' + stateAll);
assert(PARTY_ORDER.reduce((sum, party) => sum + tiers.regionalBasic[party], 0) === 80,
  'official basic tier should total 80');
assert(PARTY_ORDER.reduce((sum, party) => sum + tiers.stateList[party], 0) === 68,
  'official state-list tier should total 68');
assert(PARTY_ORDER.reduce((sum, party) => sum + tiers.federalList[party], 0) === 35,
  'official federal-list tier should total 35');
const expectedFinal = { ÖVP: 51, SPÖ: 41, FPÖ: 57, GRÜNE: 16, NEOS: 18 };
for (const party of PARTY_ORDER) {
  assert(tiers.finalSeats[party] === expectedFinal[party], party + ' official final seat total mismatch');
  assert(tiers.regionalBasic[party] + tiers.stateList[party] + tiers.federalList[party] === expectedFinal[party],
    party + ' tier totals should sum to final seats');
}
assert(sumValues(tiers.finalSeats) === 183, 'official final seats must total 183');

function sumValues(record) {
  return Object.values(record ?? {}).reduce((sum, value) => sum + value, 0);
}

// --- Official 2024 Regionalwahlkreis tallies through the engine. ---
const partyIds = Object.fromEntries(reference.parties.map((party, index) => [party.id, index + 1]));
const candidateIds = reference.parties.map((party, index) => index + 1);
const officialTallies = election.regionalWahlkreise.map(record => ({
  districtId: record.id,
  votes: Object.fromEntries(Object.entries(record.partyVotes).map(([party, votes]) => [String(partyIds[party]), votes])),
}));
const officialResult = allocateDistrictSeats('district-pr', config, officialTallies, candidateIds);
assert(officialResult.mode === 'district-pr', 'allocation mode mismatch');
assert(officialResult.totalSeats === 183, 'allocation should return 183 seats');
assert(officialResult.groups.length === 1 && officialResult.groups[0].groupId === 'austria-nationalrat',
  'expected one national result group');
assert(officialResult.districts.length === 39, 'allocation should keep all 39 district records');
assert(officialResult.districts.every(district => Object.keys(district.seats).length === 0),
  'district-PR national-list districts must not allocate local seats');
assert(officialResult.districts.every(district => district.winners.length === 1),
  'each Regionalwahlkreis should record its local vote leader');
for (const party of PARTY_ORDER) {
  const key = String(partyIds[party]);
  assert((officialResult.seatsByParty[key] ?? 0) === expectedFinal[party],
    party + ' D’Hondt seats: expected ' + expectedFinal[party] + ', found ' + (officialResult.seatsByParty[key] ?? 0));
  assert((officialResult.groups[0].seats[key] ?? 0) === expectedFinal[party],
    party + ' group seats should mirror seatsByParty');
  assert((officialResult.groups[0].votes[key] ?? 0) === election.national.partyVotes[party],
    party + ' national group vote total mismatch');
}
for (const party of reference.parties) {
  if (PARTY_ORDER.includes(party.id)) continue;
  assert((officialResult.seatsByParty[String(partyIds[party.id])] ?? 0) === 0,
    party.id + ' missed the 4% threshold and must win no seats');
}
assert(sumValues(officialResult.seatsByParty) === 183, 'engine 2024 seat allocation must total 183');
assert(allocationMethodLabel('d-hondt') === 'D’Hondt', 'allocation label should identify D’Hondt');

// Threshold boundary: exactly 4% qualifies; below 4% is excluded.
function nationalTallies(votes) {
  const ids = Object.keys(votes).map(Number);
  return config.districts.map((district, index) => ({
    districtId: district.id,
    votes: Object.fromEntries(ids.map(id => [String(id), index === 0 ? votes[id] : 0])),
  }));
}
const boundaryAt = allocateDistrictSeats('district-pr', config,
  nationalTallies({ 1: 400, 2: 9600 }), [1, 2]);
assert((boundaryAt.seatsByParty['1'] ?? 0) > 0, 'a list at exactly 4% must qualify');
const boundaryBelow = allocateDistrictSeats('district-pr', config,
  nationalTallies({ 1: 399, 2: 9601 }), [1, 2]);
assert((boundaryBelow.seatsByParty['1'] ?? 0) === 0 && boundaryBelow.seatsByParty['2'] === 183,
  'a list below 4% must win no seats and the qualifying list fills all 183');

// Documented approximation: a below-4% party that would win a basic mandate in
// law is excluded by the engine's national-threshold-only approximation.
const basicMandateCaveatTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { 1: 5000, 2: 12000, 3: 3000 }
    : { 1: 7000, 2: 100, 3: 7100 },
}));
// Party 2 is the largest local party in one district (illustrating the law's
// basic-mandate route) but has under 4% nationwide, so the approximation excludes it.
const caveat = allocateDistrictSeats('district-pr', config, basicMandateCaveatTallies, [1, 2, 3]);
const caveatTotal = sumValues(caveat.seatsByParty);
const party2Votes = basicMandateCaveatTallies.reduce((sum, tally) => sum + tally.votes['2'], 0);
const caveatTotalVotes = basicMandateCaveatTallies.reduce((sum, tally) =>
  sum + Object.values(tally.votes).reduce((inner, value) => inner + value, 0), 0);
assert(party2Votes / caveatTotalVotes < 0.04, 'caveat fixture should put party 2 below 4%');
assert((caveat.seatsByParty['2'] ?? 0) === 0, 'approximation must not seat a below-4% basic-mandate party');
assert(caveatTotal === 183, 'caveat fixture must still fill 183 seats');

// --- Save normalization and Atlas national-list presentation. ---
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Chancellor' };
const candidates = reference.parties.map((party, index) => ({
  id: index + 1,
  party: party.id,
  name: party.name + ' leader',
  colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0],
  is_player: index === 2,
  is_active: true,
}));
const pollVotes = PARTY_ORDER.map(party => ({
  candidate: candidates[partyIds[party] - 1],
  votes: election.national.partyVotes[party],
  percentage: election.national.partyVotes[party] / election.national.validVotes * 100,
}));
const districtEntries = officialTallies.map(tally => ({
  districtId: tally.districtId,
  votes: tally.votes,
  seats: {},
  winners: [partyIds[PARTY_ORDER[0]]],
  squeezed: [],
  race: [],
}));
const rawSave = {
  country: 'AUSTRIA',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  completedCampaignWeeks: 0,
  countryData,
  candidates,
  playerCandidate: candidates[partyIds['FPÖ'] - 1],
  pollResults: pollVotes,
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: districtEntries,
    groups: [{
      groupId: 'austria-nationalrat',
      votes: officialResult.groups[0].votes,
      seats: officialResult.seatsByParty,
    }],
    seatsByParty: officialResult.seatsByParty,
    totalSeats: 183,
  },
  campaignType: 'parliamentary',
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Austria district-pr save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Austria district-pr mode should survive normalization');
assert(normalized.districtResults?.totalSeats === 183, 'saved seat total should be 183');
assert(normalized.districtResults?.districts.length === 39, 'saved result should keep 39 Regionalwahlkreise');
assert(normalized.districtResults?.groups.length === 1
  && normalized.districtResults.groups[0].groupId === 'austria-nationalrat',
  'saved result should keep one national group');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(officialResult.seatsByParty),
  'saved seat totals should round-trip');

const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for Austria district-pr result');
assert(atlas.nationalList === true, 'Atlas should mark Austria as a national list');
assert(atlas.nationalListThreshold === 4, 'Atlas should expose the 4% threshold');
assert(atlas.totalSeats === 183 && atlas.majoritySeats === 92, 'Atlas should show 183 seats and 92-seat majority');
assert(winnerModeNoun(atlas) === 'local vote leader', 'Atlas winner noun should be local vote leader');
assert(atlas.districts.length === 39, 'Atlas should use all 39 Regionalwahlkreise');
assert(atlas.levels.includes('district') && atlas.levels.includes('region'),
  'Atlas should offer district and 9-state region levels');
assert(atlas.regions.length === 9, 'Atlas region level should aggregate the 9 Bundesländer');
for (const district of atlas.districts) {
  assert(district.leaderId === district.winnerId, 'Atlas district should use local vote leader, not seat winner');
}

console.log('Austria district verification');
console.log('  Base layer: 9 Bundesländer presidential units preserved; 6,346,059 weight total');
console.log('  Nationalrat layer: 39 Regionalwahlkreise from Statistik Austria WFS; weights 6,346,059; 183 seats');
console.log('  2024 official result reproduced: FPÖ 57 · ÖVP 51 · SPÖ 41 · NEOS 18 · GRÜNE 16 (tiers 80 basic + 68 state + 35 federal)');
console.log('  Approximation: national 183-seat D’Hondt with 4% threshold; Hare tiers, basic-mandate exception, preference votes documented as unmodelled');
console.log('  Save round-trip and Atlas national-list/region presentation pass.');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'austria-districts-verify-'));
try {
  const entry = path.join(tempDir, 'verify-austria-districts.ts');
  const bundle = path.join(tempDir, 'verify-austria-districts.mjs');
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
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
