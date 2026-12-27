#!/usr/bin/env node
// Deterministic verification for the NEW ZEALAND 71-electorate official map,
// 2026 reference data, MMP overhang-expansion allocation, bloc profiles,
// save normalization and Atlas/reveal plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`New Zealand district verification failed: ${message}`);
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
  districtAllowsParty,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  mixedMemberVoteLabels,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  displayCountryName,
  unitWordsForCountry,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { matchesCountrySearch } from ${JSON.stringify(path.join(root, 'src/lib/countrySearch.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const BLOC_IDS = [
  'national_conservatives',
  'labour_working_class',
  'green_progressives',
  'liberal_reformers',
  'provincial_populists',
  'maori_sovereigntists',
];
const PARTY_TO_BLOC = {
  national: 'national_conservatives',
  labour: 'labour_working_class',
  green: 'green_progressives',
  act: 'liberal_reformers',
  opportunity: 'liberal_reformers',
  nz_first: 'provincial_populists',
  maori: 'maori_sovereigntists',
};
const PARTY_KEYS = ['national', 'labour', 'green', 'act', 'nz_first', 'opportunity', 'maori'];
const PARTY_IDS = { national: 1, labour: 2, green: 3, act: 4, nz_first: 5, opportunity: 6, maori: 7 };
const OFFICIAL_PARTY_VOTES = {
  national: 819012,
  labour: 863238,
  green: 406356,
  act: 304521,
  nz_first: 277565,
  opportunity: 175093,
  maori: 18310,
};
const OFFICIAL_SEATS = {
  national: { electorate: 40, list: 0, total: 40 },
  labour: { electorate: 22, list: 14, total: 36 },
  green: { electorate: 3, list: 14, total: 17 },
  act: { electorate: 1, list: 12, total: 13 },
  nz_first: { electorate: 0, list: 12, total: 12 },
  opportunity: { electorate: 0, list: 7, total: 7 },
  maori: { electorate: 5, list: 0, total: 5 },
};

// 1. Country, party, place, lexicon, variable and leader-name data.
const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const partyNames = readJson('public/data/party_names.json');
const places = readJson('src/data/places.json');
const leaderNames = readJson('src/data/leaderNames.json');
const reference = readJson('scripts/data/new-zealand-2026-election.json');

const nz = countries['NEW ZEALAND'];
assert(nz, 'NEW ZEALAND is missing from countries.json');
assert(Number.isInteger(nz.pop) && nz.pop >= 4500 && nz.pop <= 8000, 'NEW ZEALAND pop should be a reasonable synthetic electorate (4.5k-8k)');
assert(Number.isFinite(nz.scale) && nz.scale > 0, 'NEW ZEALAND scale must be positive');
assert(AXES.every(axis => typeof nz.vals[axis] === 'number' && Math.abs(nz.vals[axis]) <= 100),
  'NEW ZEALAND vals must define all seven axes in -100..100');
assert(nz.hos === 'King Charles III', 'NEW ZEALAND head of state should be King Charles III');
assert(nz.headOfGovernmentTitle === 'Prime Minister', 'NEW ZEALAND headOfGovernmentTitle should be Prime Minister');
assert(nz.blocs?.length === 6, 'NEW ZEALAND must define six voter blocs');
assert(BLOC_IDS.every(id => nz.blocs.some(bloc => bloc.id === id)), 'NEW ZEALAND bloc ids mismatch');
assert(new Set(nz.blocs.map(bloc => bloc.id)).size === 6, 'NEW ZEALAND bloc ids must be unique');
const blocWeightSum = nz.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(blocWeightSum - 1) < 1e-9, 'NEW ZEALAND bloc weights must sum to 1');
for (const bloc of nz.blocs) {
  assert(bloc.weight > 0 && Number.isFinite(bloc.variance) && bloc.variance > 0,
    'NEW ZEALAND bloc ' + bloc.id + ' needs positive weight and variance');
  assert(AXES.every(axis => typeof bloc.center?.[axis] === 'number' && Math.abs(bloc.center[axis]) <= 100),
    'NEW ZEALAND bloc ' + bloc.id + ' missing/invalid center axis');
  assert(Object.keys(bloc.salience ?? {}).length > 0
    && Object.entries(bloc.salience).every(([axis, value]) => AXES.includes(axis) && value > 0),
  'NEW ZEALAND bloc ' + bloc.id + ' has invalid salience');
}
assert(nz.leaderNameWeights.maori > 0 && nz.leaderNameWeights.pasifika > 0 && nz.leaderNameWeights.anglo > 0,
  'NEW ZEALAND should use Māori, Pasifika and Anglo leader name pools');
const weightSum = Object.values(nz.leaderNameWeights).reduce((sum, value) => sum + value, 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'NEW ZEALAND leaderNameWeights should sum to 1');
for (const poolId of ['maori', 'pasifika']) {
  const pool = leaderNames[poolId];
  assert(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10,
  'leaderNames.json ' + poolId + ' must have at least 10 first and last names');
  assert(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length,
    poolId + ' first names must be unique');
  assert(new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    poolId + ' last names must be unique');
}

const nzParties = parties['NEW ZEALAND'];
assert(Array.isArray(nzParties) && nzParties.length === 7, 'NEW ZEALAND roster should have seven parties');
const roster = Object.fromEntries(nzParties.map(party => [party.party, party]));
for (const [name, leader] of [
  ['National Party', 'Christopher Luxon'],
  ['Labour Party', 'Chris Hipkins'],
  ['Green Party', 'Chlöe Swarbrick & Marama Davidson'],
  ['ACT New Zealand', 'David Seymour'],
  ['New Zealand First', 'Winston Peters'],
  ['Te Pāti Māori', 'Rawiri Waititi & Debbie Ngarewa-Packer'],
  ['Opportunity Party', 'Qiulae Wong'],
]) {
  assert(roster[name], 'NEW ZEALAND roster missing ' + name);
  assert(roster[name].name === leader, name + ' leader should be ' + leader + ' as of 27 Dec 2026');
  assert(roster[name].colour && /^#[0-9a-f]{6}$/i.test(roster[name].colour), name + ' needs a valid colour');
  assert(AXES.every(axis => typeof roster[name][axis] === 'number' && Math.abs(roster[name][axis]) <= 100),
    name + ' must define all seven axes');
  assert(roster[name].scope === undefined, name + ' should not be district-scoped (MMP party vote is nationwide)');
}
assert(new Set(nzParties.map(party => party.colour.toLowerCase())).size === 7, 'NEW ZEALAND party colours must be distinct');
assert(nzParties.map(party => party.id).join(',') === '0,1,2,3,4,5,6', 'NEW ZEALAND party ids should be 0..6');

const vars = eventVariables.countrySpecific['NEW ZEALAND'];
assert(vars, 'event_variables.json missing NEW ZEALAND bank');
for (const key of ['newspaper', 'company', 'region', 'city', 'foreign_country']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'NEW ZEALAND event variables missing ' + key);
}
assert(Array.isArray(places['NEW ZEALAND']) && places['NEW ZEALAND'].length >= 5 && places['NEW ZEALAND'].length <= 7,
  'places.json needs 5-7 curated NEW ZEALAND places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
for (const place of places['NEW ZEALAND']) {
  assert(vars.city.includes(place.city), 'NEW ZEALAND place city not in variable bank: ' + place.city);
  if (place.region !== undefined) assert(vars.region.includes(place.region), 'NEW ZEALAND place region not in bank: ' + place.region);
  assert(Array.isArray(place.tags) && place.tags.length > 0 && place.tags.every(tag => validTags.has(tag)),
    'NEW ZEALAND place has invalid tag');
  assert((place.blocs ?? []).every(id => BLOC_IDS.includes(id)), 'NEW ZEALAND place has unknown bloc');
}
const lexicon = partyNames.countries['NEW ZEALAND'];
assert(partyNames.schemaVersion === 1 && lexicon, 'party_names.json missing NEW ZEALAND lexicon');
for (const [field, minimum] of [['modifiers', 5], ['nouns', 4], ['themes', 3]]) {
  const list = lexicon[field];
  assert(Array.isArray(list) && list.length >= minimum, 'NEW ZEALAND lexicon ' + field + ' too short');
  assert(list.every(word => typeof word === 'string' && word.length >= 2 && word.length <= 28),
    'NEW ZEALAND lexicon ' + field + ' word outside 2-28 chars');
  assert(new Set(list.map(word => word.toLowerCase())).size === list.length,
    'NEW ZEALAND lexicon ' + field + ' has duplicates');
}
assert(matchesCountrySearch('NEW ZEALAND', nz.hos, 'aotearoa')
  && matchesCountrySearch('NEW ZEALAND', nz.hos, 'kiwi')
  && matchesCountrySearch('NEW ZEALAND', nz.hos, 'new zealander'),
'countrySearch should match New Zealand aliases');

// 2. Official 2026 reference data.
assert(reference.districts.length === 71, 'Reference data must hold 71 electorates');
assert(reference.districts.filter(district => district.type === 'general').length === 64,
  'Reference data must hold 64 general electorates');
assert(reference.districts.filter(district => district.type === 'maori').length === 7,
  'Reference data must hold 7 Māori electorates');
assert(reference.election.validPartyVotes === 2888890 && reference.election.totalVotesCast === 2931604,
  'Reference 2026 vote totals mismatch');
assert(reference.election.enrolledElectors === 3796958 && reference.election.turnoutPercent === 77.2,
  'Reference 2026 enrolment/turnout mismatch');
assert(reference.election.electorateSeats === 71 && reference.election.listSeats === 59
  && reference.election.totalSeats === 130 && reference.election.overhangSeats === 10
  && reference.election.majoritySeats === 66,
'Reference 2026 chamber metadata mismatch');
for (const party of PARTY_KEYS) {
  const total = reference.districts.reduce((sum, district) => sum + district.partyVotes[party], 0);
  assert(total === OFFICIAL_PARTY_VOTES[party],
    'Reference ' + party + ' party votes should total ' + OFFICIAL_PARTY_VOTES[party] + ', got ' + total);
  const winners = reference.districts.filter(district => district.winnerParty === party).length;
  assert(winners === OFFICIAL_SEATS[party].electorate,
    'Reference ' + party + ' electorate wins should be ' + OFFICIAL_SEATS[party].electorate + ', got ' + winners);
  assert(reference.election.nationalSeats[party].total === OFFICIAL_SEATS[party].total,
    'Reference ' + party + ' seat total mismatch');
}
const referenceWeights = reference.districts.reduce((sum, district) => sum + district.enrolledEstimate, 0);
assert(Math.abs(referenceWeights - reference.election.enrolledElectors) <= 100,
  'Reference enrolled estimates should reconcile to official 3,796,958 within rounding, got ' + referenceWeights);
assert(reference.districts.every(district => PARTY_KEYS.every(party => district.partyVotes[party] > 0)),
  'Every 2026 electorate has positive party votes for all seven parliamentary parties');
assert(reference.districts.every(district => district.candidateValid > 0 && district.partyValid > 0
  && Object.values(district.candidateVotes).every(value => value >= 0)
  && Object.values(district.candidateVotes).reduce((sum, value) => sum + value, 0) <= district.candidateValid),
'Reference candidate-vote totals are invalid');

// 3. Country map configuration and geometry metadata.
const config = getCountryDistricts('NEW ZEALAND');
assert(config, 'NEW ZEALAND is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'NEW ZEALAND mapKind should be official');
assert(JSON.stringify(availableElectionModes('NEW ZEALAND')) === JSON.stringify(['mixed-member-pr', 'national-pr']),
  'NEW ZEALAND should offer mixed-member-pr and national-pr');
assert(config.mixedMember?.totalSeats === 120, 'mixedMember.totalSeats should be 120');
assert(config.mixedMember?.thresholdPercent === 5, 'mixedMember.thresholdPercent should be 5');
assert(config.mixedMember?.thresholdConstituencyWins === 1, 'mixedMember.thresholdConstituencyWins should be 1');
assert(config.mixedMember?.regionalLists === false, 'mixedMember.regionalLists should be false (one nationwide list)');
assert(config.mixedMember?.overhang === 'expand', 'mixedMember.overhang should be expand');
assert(config.mixedMember?.voteLabels?.first === 'electorate vote' && config.mixedMember?.voteLabels?.second === 'party vote',
  'mixedMember.voteLabels should be electorate vote / party vote');
assert(mixedMemberVoteLabels('NEW ZEALAND').first === 'electorate vote' && mixedMemberVoteLabels('GERMANY').first === 'first vote',
  'mixedMemberVoteLabels should respect overrides and defaults');
assert(!isNationalListMode('NEW ZEALAND', 'mixed-member-pr'), 'MMP is not a district-PR national-list mode');
assert(districtSeatCount('NEW ZEALAND', 'mixed-member-pr') === 120, 'districtSeatCount should return nominal 120');

const referenceById = new Map(reference.districts.map(district => [district.id, district]));
assert(config.districts.length === 71, 'expected 71 electorates, found ' + config.districts.length);
assert(config.groups.length === 13, 'expected 13 region groups, found ' + config.groups.length);
const districtIds = new Set();
const districtById = new Map();
let weightTotal = 0;
let generalCount = 0;
let maoriCount = 0;
const regionCounts = {};
for (const district of config.districts) {
  assert(/^nz-(?:\\d{3}|m\\d{2})$/.test(district.id), 'unexpected district id ' + district.id);
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const ref = referenceById.get(district.id);
  assert(ref, district.id + ' missing from reference data');
  assert(district.name === ref.name, district.id + ' name mismatch');
  assert(district.region === ref.region, district.id + ' region mismatch');
  assert(district.nation === undefined, district.id + ' should not add an extra nation level');
  assert(district.weight === ref.enrolledEstimate, district.id + ' weight should equal reference enrolled estimate');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  weightTotal += district.weight;
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
  district.id + ' has invalid label anchor');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 40 && !/[^MLZ0-9 .-]/.test(district.path), district.id + ' has invalid SVG path');
  if (ref.type === 'maori') {
    assert(district.kind === 'Māori electorate', district.id + ' should carry Māori electorate kind');
    assert(district.region === 'Māori electorates', district.id + ' should belong to the Māori electorates region');
    assert(district.label[0] >= 678, district.id + ' should sit in the right-hand Māori inset panel');
    maoriCount += 1;
  } else {
    assert(district.kind === undefined, district.id + ' general electorate should not carry a kind');
    assert(district.label[0] <= 660, district.id + ' general electorate should sit in the main left map');
    assert(district.region !== 'Māori electorates', district.id + ' general electorate cannot be in the Māori region');
    generalCount += 1;
  }
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  assert(Object.keys(district.blocs ?? {}).length === 6
    && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
  district.id + ' must use all six New Zealand blocs with positive shares');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, district.id + ' bloc shares sum to ' + blocSum);
  // Recompute the documented 50/50 party-vote/electorate-vote fold.
  const partyTotal = PARTY_KEYS.reduce((sum, party) => sum + ref.partyVotes[party], 0);
  const candidateTotal = PARTY_KEYS.reduce((sum, party) => sum + ref.candidateVotes[party], 0);
  const rawBlocs = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const party of PARTY_KEYS) {
    rawBlocs[PARTY_TO_BLOC[party]] += 0.5 * ref.partyVotes[party] / partyTotal;
    rawBlocs[PARTY_TO_BLOC[party]] += 0.5 * (candidateTotal > 0 ? ref.candidateVotes[party] / candidateTotal : ref.partyVotes[party] / partyTotal);
  }
  for (const id of BLOC_IDS) {
    assert(Math.abs(district.blocs[id] - rawBlocs[id]) <= 0.0003,
      district.id + ' bloc ' + id + ' does not match the reference 50/50 fold');
  }
}
assert(generalCount === 64 && maoriCount === 7, 'expected 64 general + 7 Māori electorates');
assert(Math.abs(weightTotal - 3796926) <= 100 && Math.abs(weightTotal - 3796958) <= 100,
  'electorate weights should reconcile to 2026 enrolment, got ' + weightTotal);

const groupIds = new Set();
const covered = new Set();
let groupSeatMetadata = 0;
for (const group of config.groups) {
  assert(typeof group.id === 'string' && group.id && !groupIds.has(group.id), 'invalid/duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.name in regionCounts, 'unexpected region group ' + group.name);
  assert(group.districtIds.length === regionCounts[group.name], group.name + ' should cover all its electorates');
  assert(group.seats === regionCounts[group.name], group.name + ' metadata seats should equal its electorate count');
  groupSeatMetadata += group.seats;
  for (const id of group.districtIds) {
    assert(districtIds.has(id), group.id + ' references unknown district ' + id);
    assert(!covered.has(id), 'district ' + id + ' belongs to multiple groups');
    covered.add(id);
    assert(districtById.get(id).region === group.name, id + ' region does not match group ' + group.name);
  }
}
assert(covered.size === 71 && groupSeatMetadata === 71, 'groups must cover all 71 electorates');

// SVG coordinates stay in the canvas and official map orientation (north up, west left).
const coordRegex = /(-?\\d+\\.\\d+) (-?\\d+\\.\\d+)/g;
for (const district of config.districts) {
  for (const match of district.path.matchAll(coordRegex)) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    assert(x >= 0 && x <= 1000 && y >= 0 && y <= 700, district.id + ' path coordinate outside 1000x700');
  }
}
const labelOf = name => config.districts.find(district => district.name === name)?.label;
const north = labelOf('Northland');
const south = labelOf('Southland');
const west = labelOf('West Coast-Tasman');
const east = labelOf('East Cape');
assert(north && south && north[1] < south[1], 'map is upside down: Northland should sit above Southland');
assert(west && east && west[0] < east[0], 'map east/west is reversed: West Coast-Tasman should sit left of East Cape');
const wellingtonBays = config.districts.find(district => district.name === 'Wellington Bays');
const teTaiTonga = config.districts.find(district => district.name === 'Te Tai Tonga');
assert((wellingtonBays?.path.match(/M/g) ?? []).length >= 2, 'Wellington Bays should include a Chatham Islands inset subpath');
assert((teTaiTonga?.path.match(/M/g) ?? []).length >= 2, 'Te Tai Tonga should include a Chatham sub-inset');
for (const name of ['Hauraki-Waikato', 'Ikaroa-Rāwhiti', 'Tāmaki Makaurau', 'Te Tai Hauāuru', 'Te Tai Tokerau', 'Te Tai Tonga', 'Waiariki']) {
  assert(config.districts.some(district => district.name === name && district.kind === 'Māori electorate'),
    'expected real Māori electorate ' + name);
}

// Modes, unit words, provenance and honest limitation copy.
const words = unitWordsForCountry('NEW ZEALAND');
assert(words.district.one === 'electorate' && words.district.many === 'electorates'
  && words.district.label === 'Electorates', 'unexpected New Zealand district unit words');
assert(displayCountryName('NEW ZEALAND') === 'New Zealand', 'displayCountryName(NEW ZEALAND) should be New Zealand');
assert(electionModeLabel('NEW ZEALAND', 'mixed-member-pr') === 'New Zealand MMP', 'country mode label override missing');
const description = electionModeDescription('NEW ZEALAND', 'mixed-member-pr');
for (const fragment of ['120', '71', '64 general', '7 Māori', '49 list', '5%', 'one electorate', 'Sainte-Laguë', 'overhang', '130', '66', 'split-ticket']) {
  assert(description.includes(fragment), 'mode description should mention ' + fragment);
}
const summary = modeSummary('NEW ZEALAND', 'mixed-member-pr');
for (const fragment of ['120 seats', 'overhang', '71 electorates', '64 general', '7 Māori', '49 list', '5%', '1-electorate']) {
  assert(summary.includes(fragment), 'mode summary should mention ' + fragment + ': ' + summary);
}
assert(/Stats NZ/.test(config.source?.source ?? '') && /Representation Commission/.test(config.source?.source ?? '')
  && /Electoral Commission/.test(config.source?.source ?? ''), 'source should cite Stats NZ/Commission and Electoral Commission');
assert(config.source?.url === 'https://datafinder.stats.govt.nz/layer/122741-general-electorates-2025/',
  'source URL should point to the Stats NZ General Electorates 2025 layer');
assert(/Creative Commons Attribution 4.0/.test(config.source?.license ?? '') && /Crown copyright/.test(config.source?.license ?? ''),
  'source licence should record CC BY 4.0 and Crown copyright');
for (const fragment of ['64 general', '7 Māori', 'overhang', '2026-au6960', '130', '66', '50%', 'split-ticket', 'not modelled', 'scope']) {
  assert((config.source?.note ?? '').includes(fragment), 'source note should mention ' + fragment);
}
for (const fragment of ['64 general', '7 Māori', 'inset', 'Chatham', 'overlap']) {
  assert((config.source?.mapNote ?? '').includes(fragment), 'mapNote should mention ' + fragment);
}
assert(/elected MP/.test(winnerModeNoun({ country: 'NEW ZEALAND', isFptp: false, isParallelMixed: false, nationalList: false, mixedMember: true, isSemiLinked: false, isCompensatoryPr: false, hasSntv: false })),
  'winnerModeNoun should identify elected MPs');

// 4. Reference allocation helpers and official 2026 replay.
function referenceSainteLague(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const key = String(id);
      const won = result[key];
      const q = (votes[key] ?? 0) / (2 * won + 1);
      const bestKey = best === undefined ? undefined : String(best);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[key] ?? 0) > (votes[bestKey] ?? 0)
          || ((votes[key] ?? 0) === (votes[bestKey] ?? 0) && Number(id) < Number(best))))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

const ids = [1, 2, 3, 4, 5, 6, 7];
const officialFirstTallies = [];
const officialSecondTallies = [];
for (const ref of reference.districts) {
  const winnerId = PARTY_IDS[ref.winnerParty];
  const runnerUpId = ids.find(id => id !== winnerId);
  const votes = {};
  for (const id of ids) votes[String(id)] = id === winnerId ? 60000 : id === runnerUpId ? 20000 : 1000;
  officialFirstTallies.push({ districtId: ref.id, votes });
  const secondVotes = {};
  for (const party of PARTY_KEYS) secondVotes[String(PARTY_IDS[party])] = ref.partyVotes[party];
  officialSecondTallies.push({ districtId: ref.id, votes: secondVotes });
}
const officialResult = allocateDistrictSeats('mixed-member-pr', config, officialFirstTallies, ids, officialSecondTallies);
assert(officialResult.mode === 'mixed-member-pr', 'official fixture mode mismatch');
const baseEntitlement = referenceSainteLague(
  Object.fromEntries(PARTY_KEYS.map(party => [String(PARTY_IDS[party]), OFFICIAL_PARTY_VOTES[party]])),
  ids, 120,
);
for (const party of PARTY_KEYS) {
  const id = PARTY_IDS[party];
  const expectedSeats = Math.max(baseEntitlement[String(id)], OFFICIAL_SEATS[party].electorate);
  assert((officialResult.seatsByParty[String(id)] ?? 0) === OFFICIAL_SEATS[party].total,
    '2026 replay ' + party + ': expected ' + OFFICIAL_SEATS[party].total + ' seats, found ' + (officialResult.seatsByParty[String(id)] ?? 0));
  assert((officialResult.constituencySeatsByParty?.[String(id)] ?? 0) === OFFICIAL_SEATS[party].electorate,
    '2026 replay ' + party + ': electorate seats mismatch');
  assert((officialResult.listSeatsByParty?.[String(id)] ?? 0) === OFFICIAL_SEATS[party].list,
    '2026 replay ' + party + ': list seats mismatch');
  assert(expectedSeats === OFFICIAL_SEATS[party].total, '2026 replay entitlement mismatch for ' + party);
}
assert(officialResult.totalSeats === 130, 'official 2026 replay should produce 130 seats, got ' + officialResult.totalSeats);
assert(Object.values(officialResult.seatsByParty).reduce((sum, n) => sum + n, 0) === 130, 'official replay seat sum must be 130');
assert(officialResult.districts.length === 71 && officialResult.groups.length === 1, 'official replay shape mismatch');
assert(officialResult.groups[0].groupId === 'national', 'NZ should return one national list group');
assert(Object.values(officialResult.groups[0].constituencySeats ?? {}).reduce((sum, n) => sum + n, 0) === 71,
  'all 71 electorate winners must be seated');
assert(Object.values(officialResult.groups[0].listSeats ?? {}).reduce((sum, n) => sum + n, 0) === 59,
  'list seats should total 59 in the 2026 replay');
assert(officialResult.districts.every(district => district.firstVoteWinner !== undefined
  && district.winners.length === 1 && district.winners[0] === district.firstVoteWinner
  && district.seats[String(district.firstVoteWinner)] === 1),
'all electorate winners must be seated under overhang expansion');
assert((officialResult.seatsByParty['1'] ?? 0) === 40 && baseEntitlement['1'] === 34,
  'National overhang should be 6 (40 seats vs 34 entitlement)');
assert((officialResult.seatsByParty['7'] ?? 0) === 5 && baseEntitlement['7'] === 1,
  'Te Pāti Māori overhang should be 4 (5 seats vs 1 entitlement)');
assert(Object.values(officialResult.groups[0].seats).reduce((sum, n) => sum + n, 0) === 130,
  'national group seats should total 130');

// 5. Synthetic threshold / overhang edge cases.
function makeConfig({ totalSeats = 10, districts = 4, thresholdPercent = 5, thresholdConstituencyWins = 1, overhang = 'expand' } = {}) {
  const districtIds = Array.from({ length: districts }, (_, index) => 'd' + (index + 1));
  return {
    mapKind: 'demo',
    modes: ['mixed-member-pr', 'national-pr'],
    mixedMember: { totalSeats, thresholdPercent, thresholdConstituencyWins, regionalLists: false, overhang },
    districts: districtIds.map(id => ({ id, name: id, weight: 10, blocs: {}, path: 'M0 0Z', label: [0, 0] })),
    groups: [{ id: 'national', name: 'National', districtIds, seats: districts }],
  };
}
{
  const cfg = makeConfig();
  const first = cfg.districts.map((district, index) => ({
    districtId: district.id,
    votes: index < 2 ? { 1: 800, 2: 200 } : index < 3 ? { 2: 800, 1: 200 } : { 3: 800, 1: 200 },
  }));
  // Party 1 has two electorate wins but 2% party vote: qualifies by one win,
  // gets 2 seats (overhang 1); party 3 has one electorate win and 10%; party 2
  // has 57%; party 4 has 28%; party 5 has 3% and no wins, excluded.
  const second = cfg.districts.map(d => ({ districtId: d.id, votes: { 1: 20, 2: 570, 3: 100, 4: 280, 5: 30 } }));
  const result = allocateDistrictSeats('mixed-member-pr', cfg, first, [1, 2, 3, 4, 5], second);
  assert(result.totalSeats === 12, 'overhang expansion should return 12 seats for this fixture, got ' + result.totalSeats);
  assert((result.seatsByParty['1'] ?? 0) === 2 && (result.listSeatsByParty?.['1'] ?? 0) === 0,
    'party qualifying on one electorate win should keep its 2 overhang seats');
  assert((result.seatsByParty['2'] ?? 0) === 6 && (result.listSeatsByParty?.['2'] ?? 0) === 5,
    'party 2 should keep its 6-seat entitlement with 1 electorate + 5 list seats');
  assert((result.seatsByParty['3'] ?? 0) === 1 && (result.listSeatsByParty?.['3'] ?? 0) === 0,
    'party 3 should seat its 1 electorate winner and receive no list seat');
  assert((result.seatsByParty['4'] ?? 0) === 3 && (result.listSeatsByParty?.['4'] ?? 0) === 3,
    'party 4 should receive its 3 list seats');
  assert((result.seatsByParty['5'] ?? 0) === 0, 'party below 5% with no electorate win must be excluded');
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 12, 'expanded party seats must sum to 12');
  assert(result.districts.every(d => d.firstVoteWinner !== undefined && d.winners[0] === d.firstVoteWinner),
    'every electorate winner must be seated');
}
{
  // Exact 5% qualifies; overhang unseat remains fixed-size.
  const cfg = makeConfig({ totalSeats: 10, overhang: 'unseat' });
  const first = cfg.districts.map((d, index) => ({
    districtId: d.id,
    votes: index < 3 ? { 1: 800, 2: 200 } : { 2: 800, 1: 200 },
  }));
  const second = cfg.districts.map(d => ({ districtId: d.id, votes: { 1: 40, 2: 600, 3: 500, 4: 500 } }));
  const result = allocateDistrictSeats('mixed-member-pr', cfg, first, [1, 2, 3, 4], second);
  assert(result.totalSeats === 10, 'unseat mode must keep the nominal fixed total');
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 10,
    'unseat mode must seat only within the nominal total');
  assert(result.districts.some(d => d.firstVoteWinner !== undefined && d.winners.length === 0),
    'unseat mode should leave excess electorate winners unseated');
  const exact = allocateDistrictSeats('mixed-member-pr', makeConfig({ totalSeats: 10 }),
    first, [1, 2, 3, 4],
    cfg.districts.map(d => ({ districtId: d.id, votes: { 1: 50, 2: 500, 3: 450 } })));
  assert((exact.seatsByParty['1'] ?? 0) === 3, 'party at exactly 5% with 3 electorate wins should be eligible and keep its seats');
}
{
  // Empty / zero / malformed / missing config fail closed and keep nominal total.
  const cfg = makeConfig({ totalSeats: 10 });
  const empty = allocateDistrictSeats('mixed-member-pr', cfg, [], []);
  assert(empty.totalSeats === 10 && Object.keys(empty.seatsByParty).length === 0,
    'empty tallies should return nominal total and no seats');
  const zero = allocateDistrictSeats('mixed-member-pr', cfg, cfg.districts.map(d => ({ districtId: d.id, votes: {} })), [1, 2, 3]);
  assert(Object.values(zero.seatsByParty).reduce((sum, n) => sum + n, 0) === 0 && zero.totalSeats === 10,
    'zero-vote election should award no seats and return nominal total');
  const malformed = allocateDistrictSeats('mixed-member-pr', cfg, cfg.districts.map(d => ({
    districtId: d.id, votes: { 1: Number.NaN, 2: -50, 3: 0 },
  })), [1, 2, 3]);
  assert(Object.values(malformed.seatsByParty).reduce((sum, n) => sum + n, 0) === 0,
    'NaN/negative votes must be ignored');
  const noRule = allocateDistrictSeats('mixed-member-pr', { ...cfg, mixedMember: undefined },
    cfg.districts.map(d => ({ districtId: d.id, votes: { 1: 100 } })), [1, 2]);
  assert(noRule.totalSeats === 0 && Object.keys(noRule.seatsByParty).length === 0,
    'missing mixedMember config should fail closed with zero seats');
}
{
  // Split-ticket ballot: first votes elect party 2 everywhere, party votes list seats for party 1.
  const cfg = makeConfig({ totalSeats: 10, districts: 2 });
  const first = cfg.districts.map(d => ({ districtId: d.id, votes: { 2: 800, 1: 200 } }));
  const second = cfg.districts.map(d => ({ districtId: d.id, votes: { 1: 600, 2: 400 } }));
  const result = allocateDistrictSeats('mixed-member-pr', cfg, first, [1, 2], second);
  assert(result.totalSeats === 10, 'no-overhang split ticket should remain 10 seats');
  assert((result.seatsByParty['1'] ?? 0) === 6 && (result.listSeatsByParty?.['1'] ?? 0) === 6
    && (result.constituencySeatsByParty?.['1'] ?? 0) === 0, 'party 1 should win 6 list seats from party votes only');
  assert((result.seatsByParty['2'] ?? 0) === 4 && (result.constituencySeatsByParty?.['2'] ?? 0) === 2
    && (result.listSeatsByParty?.['2'] ?? 0) === 2, 'party 2 should win 2 electorates + 2 list seats');
}

// 6. Save round-trip, corruption rejection and Atlas/reveal model.
{
  const candidateFor = (id, party) => ({
    id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
    ...(id === 1 ? { is_player: true } : {}),
  });
  const partyByKey = {
    national: 'National Party', labour: 'Labour Party', green: 'Green Party', act: 'ACT New Zealand',
    nz_first: 'New Zealand First', opportunity: 'Opportunity Party', maori: 'Te Pāti Māori',
  };
  const candidates = PARTY_KEYS.map(party => candidateFor(PARTY_IDS[party], partyByKey[party]));
  const pollResults = PARTY_KEYS.map(party => ({
    candidate: { ...candidateFor(PARTY_IDS[party], partyByKey[party]), vals: [] },
    votes: OFFICIAL_PARTY_VOTES[party] / 1000,
    percentage: OFFICIAL_PARTY_VOTES[party] / 2888890 * 100,
    seats: OFFICIAL_SEATS[party].total,
  }));
  const initial = Object.fromEntries(PARTY_KEYS.map(party => [partyByKey[party], OFFICIAL_PARTY_VOTES[party] / 2888890 * 100]));
  const rawSave = {
    country: 'NEW ZEALAND', phase: 'results', totalPolls: 10, currentPoll: 10,
    countryData: { vals: nz.vals, pop: nz.pop, scale: nz.scale, headOfGovernmentTitle: nz.headOfGovernmentTitle, hos: nz.hos },
    candidates, playerCandidate: candidates[0], campaignType: 'parliamentary',
    electoralSystem: { mode: 'mixed-member-pr' },
    pollResults, initialPollResults: initial, previousPollResults: initial,
    districtResults: officialResult,
  };
  const normalized = normalizeGameState(rawSave);
  assert(normalized, 'valid NEW ZEALAND MMP save should normalize');
  assert(normalized.electoralSystem?.mode === 'mixed-member-pr', 'mixed-member-pr mode must survive save normalization');
  const saved = normalized.districtResults;
  assert(saved?.mode === 'mixed-member-pr' && saved.totalSeats === 130 && saved.districts.length === 71
    && saved.groups.length === 1, 'MMP save should round-trip 71 electorates, 1 national list group and 130 seats');
  assert(Object.values(saved.seatsByParty).reduce((sum, n) => sum + n, 0) === 130, 'saved seats should total 130');
  assert(saved.districts.every(d => d.firstVoteWinner !== undefined && d.winners.length === 1
    && d.secondVotes && Object.keys(d.secondVotes).length === 7),
  'electorate winners and secondVotes should survive save round-trip');
  assert(saved.groups[0].listSeats && saved.groups[0].constituencySeats,
    'national group direct/list breakdown should survive save round-trip');
  assert(saved.listSeatsByParty && saved.constituencySeatsByParty,
    'top-level list/electorate seat totals should survive save round-trip');

  const badBelowNominal = structuredClone(rawSave);
  badBelowNominal.districtResults = { ...officialResult, totalSeats: 119 };
  assert(normalizeGameState(badBelowNominal)?.districtResults === undefined,
    'totalSeats below the 120 nominal chamber must be rejected');
  const badAboveCeiling = structuredClone(rawSave);
  badAboveCeiling.districtResults = { ...officialResult, totalSeats: 192 };
  assert(normalizeGameState(badAboveCeiling)?.districtResults === undefined,
    'totalSeats above 120 + 71 electorates must be rejected');
  const badUnseated = structuredClone(rawSave);
  badUnseated.districtResults = structuredClone(officialResult);
  badUnseated.districtResults.districts[0] = {
    ...badUnseated.districtResults.districts[0], winners: [], seats: {},
  };
  assert(normalizeGameState(badUnseated)?.districtResults === undefined,
    'an unseated electorate winner must be rejected in expand mode');
  const badFirst = structuredClone(rawSave);
  badFirst.districtResults.districts[0] = { ...badFirst.districtResults.districts[0], firstVoteWinner: '1' };
  assert(normalizeGameState(badFirst)?.districtResults === undefined, 'non-numeric firstVoteWinner must be rejected');
  const badSeats = structuredClone(rawSave);
  badSeats.districtResults = { ...officialResult, seatsByParty: { ...officialResult.seatsByParty, '1': 41 } };
  assert(normalizeGameState(badSeats)?.districtResults === undefined, 'inflated party seat total must be rejected');
  const badGroup = structuredClone(rawSave);
  badGroup.districtResults.groups = [];
  assert(normalizeGameState(badGroup)?.districtResults === undefined, 'missing national group must be rejected');

  const model = buildAtlasModel(normalized);
  assert(model, 'Atlas model should build for normalized NEW ZEALAND MMP state');
  assert(model.mixedMember === true && model.isFptp === false && model.nationalList === false, 'Atlas mode flags mismatch');
  assert(model.totalSeats === 130 && model.majoritySeats === 66, 'Atlas majority should be 66 of 130 seats');
  assert(model.unitWords.district.one === 'electorate' && model.unitWords.district.many === 'electorates',
    'Atlas district unit words should be electorate/electorates');
  assert(model.districts.length === 71 && model.levels.includes('district') && model.levels.includes('region'),
    'Atlas should expose 71 electorates and region aggregates');
  assert(model.districts.every(d => d.hasResult && d.winnerId && d.firstVoteWinnerId === d.winnerId),
    'each Atlas electorate should expose a seated winner');
  assert(model.regions.length === 13, 'Atlas should expose 13 region aggregates');
  assert(model.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 71,
    'region aggregates should sum to the 71 plurality/electorate seats only');
  assert(model.parties.reduce((sum, party) => sum + party.seats, 0) === 130, 'Atlas party seats should sum to 130');
  assert(model.parties.find(party => party.party === 'National Party')?.seats === 40, 'Atlas National seats should be 40');
  assert(model.parties.find(party => party.party === 'Te Pāti Māori')?.seats === 5, 'Atlas Te Pāti Māori seats should be 5');

  const plan = buildAtlasRevealPlan(model);
  assert(plan, 'Atlas reveal plan should build');
  assert(plan.totalSeats === 130, 'reveal plan totalSeats should be 130');
  assert(plan.steps.length === 72, 'reveal plan should have 71 electorate steps + 1 list wave');
  assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 130, 'reveal steps should sum to 130 seats');
  assert(plan.districtOrder.length === 71, 'all 71 electorates should be in the reveal district order');
  const listStep = plan.steps.find(step => step.id === 'national-list');
  assert(listStep && listStep.seatsCount === 59 && listStep.districtIds.length === 0,
    'final list wave should award 59 nationwide list seats without re-declaring electorates');

  const scores = mandateScores(normalized.pollResults);
  assert(mandateShareForParties(normalized.pollResults, ['National Party']) <= 50,
    'National 40 of 130 should not have a majority');
  assert(mandateShareForCandidate(normalized.pollResults, 'National Party') < 50, 'mandate share should use 130-seat total');
  assert(sortResultsByMandate(normalized.pollResults)[0].candidate.party === 'National Party',
    'National should lead the mandate order with 40 seats');
  assert(scores && Math.abs(scores['National Party'] - 40 / 130 * 100) < 1e-9
    && Math.abs(Object.values(scores).reduce((sum, value) => sum + value, 0) - 100) < 1e-9,
  'mandateScores should report 130-seat seat shares (National 40/130)');

  // Te Pāti Māori is not district-scoped: MMP party vote stays nationwide.
  assert(districtAllowsParty({ region: 'Auckland' }, { scope: roster['Te Pāti Māori'].scope }, config),
    'Te Pāti Māori must not be blocked from general electorates');
}

console.log('New Zealand district verification');
console.log(\`  \${config.districts.length} electorates (64 general + 7 Māori) · \${config.groups.length} regions · \${config.mixedMember.totalSeats} nominal seats (+ overhang)\`);
console.log('  Official 2026 replay: 130 seats, 66 majority, 71 electorates + 59 list seats, National +6 / Te Pāti Māori +4 overhang');
console.log('  Thresholds/overhang: 5% or 1 electorate, exact 5% eligible, zero-win party excluded, expand vs unseat checked');
console.log('  Save round-trip, malformed save rejection, Atlas region/seat model and 72-step reveal plan checked');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-zealand-districts-'));
try {
  const entry = path.join(tempDir, 'verify-new-zealand-districts.ts');
  const bundle = path.join(tempDir, 'verify-new-zealand-districts.mjs');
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
