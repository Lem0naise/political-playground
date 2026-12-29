#!/usr/bin/env node
// Deterministic verification for the ESTONIA Riigikogu map, the 2027 seat
// apportionment, the § 62 district-quota + modified D'Hondt compensation
// system, the official 2023 result and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/estonia-riigikogu-2027.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Estonia district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/estonia-riigikogu-2027.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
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
const sumRecord = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);

const config = getCountryDistricts('ESTONIA');
assert(config, 'ESTONIA is missing from src/data/districts.json');
const reference = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const partiesData = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/parties.json'))}, 'utf8'));

const EXPECTED_IDS = [
  'tallinn-1', 'tallinn-2', 'tallinn-3', 'harju-rapla', 'hiiu-laane-saare', 'laane-viru',
  'ida-viru', 'jarva-viljandi', 'jogeva-tartu', 'tartu-linn', 'voru-valga-polva', 'parnu',
];
const EXPECTED_SEATS_2027 = {
  'tallinn-1': 10, 'tallinn-2': 13, 'tallinn-3': 8, 'harju-rapla': 16,
  'hiiu-laane-saare': 6, 'laane-viru': 5, 'ida-viru': 6, 'jarva-viljandi': 6,
  'jogeva-tartu': 8, 'tartu-linn': 8, 'voru-valga-polva': 8, 'parnu': 7,
};
const EXPECTED_SEATS_2023 = {
  'tallinn-1': 10, 'tallinn-2': 13, 'tallinn-3': 8, 'harju-rapla': 16,
  'hiiu-laane-saare': 6, 'laane-viru': 5, 'ida-viru': 6, 'jarva-viljandi': 7,
  'jogeva-tartu': 7, 'tartu-linn': 8, 'voru-valga-polva': 8, 'parnu': 7,
};
const EXPECTED_VOTERS_2027 = {
  'tallinn-1': 100325, 'tallinn-2': 126216, 'tallinn-3': 74618, 'harju-rapla': 159824,
  'hiiu-laane-saare': 54942, 'laane-viru': 46110, 'ida-viru': 64135, 'jarva-viljandi': 62362,
  'jogeva-tartu': 74914, 'tartu-linn': 74702, 'voru-valga-polva': 74165, 'parnu': 70565,
};
const BLOC_IDS = [
  'urban_liberals', 'national_conservatives', 'minority_integrationists',
  'nordic_social_democrats', 'rural_traditionalists',
];
const EXPECTED_OFFICIAL_SEATS_2023 = {
  REF: 37, EKRE: 17, KESK: 16, EE200: 14, SDE: 9, IE: 8, 'EÜVP': 0, PP: 0, ROH: 0,
};
const EXPECTED_DISTRICT_SEATS_2023 = {
  REF: 30, EKRE: 14, KESK: 11, EE200: 10, SDE: 7, IE: 3,
};
const EXPECTED_COMPENSATION_2023 = {
  REF: 7, EKRE: 3, KESK: 5, EE200: 4, SDE: 2, IE: 5,
};

// --- Country model, roster and reference snapshot integrity. ---
const estonia = countries.ESTONIA;
assert(estonia && Array.isArray(estonia.blocs) && estonia.blocs.length === 5,
  'ESTONIA country model should keep its five voter blocs');
assert(estonia.blocs.every(bloc => bloc.weight > 0 && bloc.variance > 0),
  'ESTONIA blocs should have positive weights and variance');
assert(Math.abs(estonia.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9,
  'ESTONIA country bloc weights should sum to 1');
assert(estonia.headOfGovernmentTitle === 'Prime Minister', 'ESTONIA head of government title should stay Prime Minister');
const roster = partiesData.ESTONIA;
assert(Array.isArray(roster) && roster.length === 5, 'ESTONIA roster should keep its five party presets');
const rosterParties = new Set(roster.map(party => party.party));
assert(['Reform Party', 'EKRE', 'Centre Party', 'Social Democrats', 'Isamaa'].every(name => rosterParties.has(name)),
  'ESTONIA roster should keep Reform, EKRE, Centre, Social Democrats and Isamaa');

assert(reference.districts.length === 12, 'reference should list 12 electoral districts');
assert(reference.parties.length === 9, 'reference should list the nine 2023 party lists');
assert(reference.election.totalSeats === 101 && reference.election.majoritySeats === 51,
  'reference chamber should be 101 seats with a 51-seat majority');
assert(reference.election.nationalThresholdPercent === 5,
  'reference threshold should be 5%');
assert(reference.election.districtQuotaRemainderPercent === 75,
  'reference quota bonus should be 75%');
assert(reference.election.divisorExponent === 0.9,
  'reference modified D’Hondt exponent should be 0.9');
assert(reference.election.validVotes2023 === 610299, 'reference 2023 valid vote total should be 610,299');
assert(reference.election.partyVotes2023 === 604411, 'reference 2023 party vote total should be 604,411');
assert(reference.election.independentVotes2023 === 5888, 'reference 2023 independent vote total should be 5,888');
assert(reference.election.partyVotes2023 + reference.election.independentVotes2023 === reference.election.validVotes2023,
  'reference party + independent votes should equal valid votes');
assert(reference.election.officialDistrictSeats2023 === 75
  && reference.election.officialPersonalMandates2023 === 9
  && reference.election.officialCompensationMandates2023 === 26,
  'official 2023 tier totals should be 75 district/personal (including 9 personal) + 26 compensation');
const mappedParties = reference.parties.filter(party => party.gameParty);
assert(mappedParties.length === 5 && mappedParties.every(party => rosterParties.has(party.gameParty)),
  'reference mapped parties should match the five game roster parties');
assert(reference.parties.filter(party => party.seats2023 > 0).length === 6,
  'six parties won seats in 2023');
for (const code of Object.keys(EXPECTED_OFFICIAL_SEATS_2023)) {
  const party = reference.parties.find(entry => entry.code === code);
  assert(party, 'reference missing party ' + code);
  assert(party.seats2023 === EXPECTED_OFFICIAL_SEATS_2023[code],
    'reference 2023 seats mismatch for ' + code);
}
for (const entry of reference.districts) {
  const districtPartyVotes = Object.values(entry.partyVotes2023).reduce((sum, votes) => sum + votes, 0);
  assert(districtPartyVotes + entry.independentVotes2023 === entry.validVotes2023,
    entry.id + ': party + independent votes should equal valid votes');
  assert(entry.seats2027 === EXPECTED_SEATS_2027[entry.id], entry.id + ': 2027 seats mismatch in reference');
  assert(entry.seats2023 === EXPECTED_SEATS_2023[entry.id], entry.id + ': 2023 seats mismatch in reference');
  assert(entry.voters2027 === EXPECTED_VOTERS_2027[entry.id], entry.id + ': 2027 voters mismatch in reference');
  assert(sumRecord(entry.officialDistrictSeats2023) <= entry.seats2023
    && entry.officialPersonalMandates2023 <= sumRecord(entry.officialDistrictSeats2023),
    entry.id + ': official district/personal seat shape check');
}
assert(reference.districts.reduce((sum, entry) => sum + entry.validVotes2023, 0) === 610299,
  'district valid votes should sum to 610,299');
assert(reference.districts.reduce((sum, entry) => sum + entry.voters2027, 0) === 982878,
  'district 2027 voters should sum to 982,878');
assert(reference.apportionment2027.totalVoters === 982878
  && reference.apportionment2027.domesticVoters === 890887
  && reference.apportionment2027.abroadVoters === 91991,
  '2027 apportionment voter totals should be 982,878 = 890,887 + 91,991');

// Largest-remainder apportionment reproduction from the official 1.11.2026 counts.
function largestRemainder(voters, seats) {
  const total = Object.values(voters).reduce((sum, count) => sum + count, 0);
  const entries = Object.entries(voters).map(([id, count]) => {
    const exact = (count * seats) / total;
    return { id, count, exact, base: Math.floor(exact + 1e-12), remainder: exact - Math.floor(exact + 1e-12) };
  });
  const totalSeats = entries.reduce((sum, entry) => sum + entry.base, 0);
  entries.sort((a, b) => b.remainder - a.remainder || b.count - a.count || a.id.localeCompare(b.id));
  for (let index = 0; index < seats - totalSeats; index++) entries[index].base += 1;
  return Object.fromEntries(entries.map(entry => [entry.id, entry.base]));
}
const computed2027 = largestRemainder(
  Object.fromEntries(reference.districts.map(entry => [entry.id, entry.voters2027])), 101);
for (const entry of reference.districts) {
  assert(computed2027[entry.id] === entry.seats2027,
    entry.id + ': largest-remainder apportionment does not reproduce ' + entry.seats2027);
}
assert(Object.values(EXPECTED_SEATS_2027).reduce((sum, seats) => sum + seats, 0) === 101,
  '2027 seat table should sum to 101');
assert(Object.values(EXPECTED_SEATS_2023).reduce((sum, seats) => sum + seats, 0) === 101,
  '2023 seat table should sum to 101');

// --- Map entry shape, 2027 apportionment, metadata and local profiles. ---
assert(config.mapKind === 'admin', 'Estonia map should be admin (administrative geometry, not an election boundary file)');
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'Estonia should offer only district-pr and national-pr');
assert(config.districts.length === 12, 'expected 12 electoral districts, found ' + config.districts.length);
assert(config.groups.length === 12, 'expected 12 district groups, found ' + config.groups.length);
assert(config.thresholds === undefined, 'Estonia threshold is configured on the estonian rules block');
const estonian = config.estonian;
assert(estonian && typeof estonian === 'object', 'ESTONIA must configure estonian rules');
assert(estonian.totalSeats === 101, 'estonian.totalSeats should be 101');
assert(estonian.thresholdPercent === 5, 'estonian.thresholdPercent should be 5');
assert(estonian.districtQuotaRemainderPercent === 75, 'estonian.districtQuotaRemainderPercent should be 75');
assert(Math.abs(estonian.divisorExponent - 0.9) < 1e-12, 'estonian.divisorExponent should be 0.9');
assert(estonian.tierLabels?.first === 'District' && estonian.tierLabels?.second === 'Compensation',
  'Estonia tier labels should be District / Compensation');
assert(config.leveling === undefined, 'Estonia must not configure leveling rules');
assert(config.source?.source?.includes('EHAK') && config.source?.source?.includes('Riigikogu Election Act')
  && config.source?.source?.includes('Valimised.ee'),
  'source attribution should credit EHAK, the Riigikogu Election Act and Valimised.ee');
assert(/CC BY|Creative Commons/.test(config.source?.license ?? ''),
  'source licence should record CC BY 4.0');
assert(/982,878/.test(config.source?.note ?? '') && /5%/.test(config.source?.note ?? '')
  && /75%/.test(config.source?.note ?? '') && (config.source?.note ?? '').includes('2^0.9')
  && /2023/.test(config.source?.note ?? '') && /heuristic/i.test(config.source?.note ?? ''),
  'source note should explain the 2027 apportionment, 5% threshold, 75% rule, 2^0.9 divisors, 2023 result and bloc heuristic');
assert(/admin/.test(config.source?.mapNote ?? ''), 'mapNote should disclose the administrative geometry approximation');

const districtById = new Map();
for (const district of config.districts) {
  assert(!districtById.has(district.id), 'duplicate district id ' + district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS_2027, 'unexpected district id ' + district.id);
  assert(Number.isFinite(district.weight) && district.weight === EXPECTED_VOTERS_2027[district.id],
    district.id + ': weight should be the official 1.11.2026 voter count');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ': label anchor is outside the 1000x700 map');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path),
    district.id + ': invalid SVG path');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === 5 && BLOC_IDS.every(id => (district.blocs[id] ?? 0) > 0),
    district.id + ': all five game blocs must have positive shares');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ': unknown bloc');
  assert(Math.abs(sumRecord(district.blocs) - 1) < 1e-9, district.id + ': bloc shares should sum to 1');
}
assert(districtById.size === 12, 'expected 12 unique district ids');
const groupIds = new Set();
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    group.id + ': group should contain exactly its own district');
  assert(group.seats === EXPECTED_SEATS_2027[group.id],
    group.id + ': group seats should match 2027 apportionment');
  assert(group.allocation === undefined, group.id + ': Estonia does not use group highest-averages allocation');
}
assert(config.districts.every(district => groupIds.has(district.id)),
  'every district must have a seat group');

// Local profiles: recompute the documented heuristic from official 2023 votes.
let mappedDistrictTotal = 0;
for (const entry of reference.districts) {
  const district = districtById.get(entry.id);
  const mapped = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const party of reference.parties) {
    const weights = reference.blocMatrix[party.code];
    if (!weights) continue;
    mappedDistrictTotal += entry.partyVotes2023[party.code] ?? 0;
    for (const [bloc, weight] of Object.entries(weights)) {
      assert(BLOC_IDS.includes(bloc), 'reference bloc matrix uses unknown bloc ' + bloc);
      mapped[bloc] += (entry.partyVotes2023[party.code] ?? 0) * weight;
    }
  }
  const total = Object.values(mapped).reduce((sum, value) => sum + value, 0);
  for (const bloc of BLOC_IDS) {
    const expected = mapped[bloc] / total;
    assert(Math.abs((district.blocs[bloc] ?? 0) - expected) < 0.0003,
      entry.id + ': bloc share ' + bloc + ' does not follow the documented 2023 heuristic');
  }
}
assert(mappedDistrictTotal === 569883, 'six mapped parties should total 569,883 district votes in 2023');

const bloc = (id, name) => districtById.get(id).blocs[name];
assert(config.districts.every(district => district.id === 'ida-viru'
  || bloc('ida-viru', 'minority_integrationists') >= district.blocs.minority_integrationists),
  'Ida-Viru should have the largest minority_integrationists share');
assert(bloc('ida-viru', 'minority_integrationists') > bloc('tartu-linn', 'minority_integrationists'),
  'minority integrationist share should be higher in Ida-Viru than Tartu city');
assert(bloc('tartu-linn', 'urban_liberals') > 0.45
  && config.districts.every(district => district.id === 'tartu-linn'
    || district.blocs.urban_liberals <= bloc('tartu-linn', 'urban_liberals')),
  'Tartu city should have the largest urban_liberals share');
assert(config.districts.every(district => district.id === 'parnu'
  || district.blocs.national_conservatives <= bloc('parnu', 'national_conservatives')),
  'Pärnu should have the largest national_conservatives share');
assert(bloc('tallinn-1', 'nordic_social_democrats') > 0.2
  && bloc('tallinn-2', 'minority_integrationists') > 0.15,
  'Tallinn districts should show their documented social-democratic and minority shares');

// Map orientation: north up (smaller y) and west left (smaller x).
const label = id => districtById.get(id).label;
for (const [north, south] of [
  ['tallinn-1', 'tartu-linn'],
  ['tallinn-1', 'parnu'],
  ['tartu-linn', 'voru-valga-polva'],
]) {
  assert(label(north)[1] < label(south)[1], 'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['hiiu-laane-saare', 'parnu'],
  ['tallinn-1', 'ida-viru'],
  ['tartu-linn', 'ida-viru'],
  ['laane-viru', 'ida-viru'],
]) {
  assert(label(west)[0] < label(east)[0], 'map is mirrored: ' + west + ' should be left of ' + east);
}
assert(label('tallinn-1')[0] < label('tallinn-2')[0], 'Tallinn district 1 should be west of district 2');
assert(label('tallinn-3')[1] > label('tallinn-1')[1], 'Tallinn district 3 should be south of district 1');

// --- Modes, unit words and copy. ---
assert(JSON.stringify(availableElectionModes('ESTONIA')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected Estonia modes');
assert(!availableElectionModes('ESTONIA').includes('district-fptp'), 'Estonia should not offer FPTP');
assert(!isNationalListMode('ESTONIA', 'district-pr'), 'Estonia is 12 district groups, not one national list');
assert(districtSeatCount('ESTONIA', 'district-pr') === 101, 'districtSeatCount should be 101');
assert(electionModeLabel('ESTONIA', 'district-pr').includes('Riigikogu'),
  'mode label should name the Riigikogu');
const description = electionModeDescription('ESTONIA', 'district-pr');
for (const token of ['101', '12', '5%', 'simple quota', '75%', 'modified D’Hondt', '2^0.9', '51']) {
  assert(description.includes(token), 'mode description should include ' + token);
}
const summary = modeSummary('ESTONIA', 'district-pr');
for (const token of ['101 seats', '12 valimisringkonnad', '5% threshold', 'simple quota', '75%', 'modified D’Hondt']) {
  assert(summary.includes(token), 'mode summary should include ' + token + ': ' + summary);
}
const estonianWords = unitWordsForCountry('ESTONIA');
assert(estonianWords.district.one === 'valimisringkond'
  && estonianWords.district.many === 'valimisringkonnad'
  && estonianWords.district.label === 'Valimisringkonnad',
  'Estonia map unit words should be valimisringkond/valimisringkonnad');

// --- Official 2023 result reproduced by the Estonian allocation engine. ---
const partyIds = reference.parties.map((party, index) => index + 1);
const independentId = partyIds.length + 1;
const codeById = Object.fromEntries([
  ...reference.parties.map((party, index) => [String(index + 1), party.code]),
  [String(independentId), 'IND'],
]);
const officialTallies = reference.districts.map(entry => ({
  districtId: entry.id,
  votes: {
    ...Object.fromEntries(reference.parties.map((party, index) =>
      [String(index + 1), entry.partyVotes2023[party.code] ?? 0])),
    [String(independentId)]: entry.independentVotes2023,
  },
}));
const allIds = [...partyIds, independentId];
const config2023 = {
  ...config,
  groups: config.groups.map(group => ({
    ...group,
    seats: reference.districts.find(entry => entry.id === group.id).seats2023,
  })),
};
const official = allocateDistrictSeats('district-pr', config2023, officialTallies, allIds);
const officialByCode = record => Object.fromEntries(
  Object.entries(record ?? {}).map(([key, count]) => [codeById[key] ?? key, count]));
assert(official.totalSeats === 101, 'official 2023 result should report 101 seats');
assert(sumRecord(official.seatsByParty) === 101, 'official 2023 seats should sum to 101');
for (const code of Object.keys(EXPECTED_OFFICIAL_SEATS_2023)) {
  const seats = officialByCode(official.seatsByParty)[code] ?? 0;
  assert(seats === EXPECTED_OFFICIAL_SEATS_2023[code],
    'official 2023 seats for ' + code + ': expected ' + EXPECTED_OFFICIAL_SEATS_2023[code] + ', found ' + seats);
}
assert((official.seatsByParty[String(independentId)] ?? 0) === 0,
  'independent list below 5% should win no seats');
const officialDistrict = officialByCode(official.constituencySeatsByParty);
assert(sumRecord(officialDistrict) === 75, '2023 district/personal seats should total 75');
for (const [code, seats] of Object.entries(EXPECTED_DISTRICT_SEATS_2023)) {
  assert((officialDistrict[code] ?? 0) === seats,
    '2023 district/personal seats for ' + code + ' should be ' + seats);
}
const officialCompensation = officialByCode(official.compensationSeatsByParty);
assert(sumRecord(officialCompensation) === 26, '2023 compensation seats should total 26');
for (const [code, seats] of Object.entries(EXPECTED_COMPENSATION_2023)) {
  assert((officialCompensation[code] ?? 0) === seats,
    '2023 compensation seats for ' + code + ' should be ' + seats);
}
for (const entry of reference.districts) {
  const groupResult = official.groups.find(group => group.groupId === entry.id);
  assert(groupResult, 'missing group result for ' + entry.id);
  const groupSeats = officialByCode(groupResult.seats);
  for (const [code, seats] of Object.entries(entry.officialDistrictSeats2023)) {
    assert((groupSeats[code] ?? 0) === seats,
      entry.id + ' ' + code + ': expected ' + seats + ' district seats, found ' + (groupSeats[code] ?? 0));
  }
  for (const [code, seats] of Object.entries(groupSeats)) {
    assert((entry.officialDistrictSeats2023[code] ?? 0) === seats,
      entry.id + ' ' + code + ': unexpected district seats ' + seats);
  }
}
for (const key of new Set([...Object.keys(official.seatsByParty), ...Object.keys(official.constituencySeatsByParty ?? {}),
  ...Object.keys(official.compensationSeatsByParty ?? {})])) {
  assert((official.constituencySeatsByParty?.[key] ?? 0) + (official.compensationSeatsByParty?.[key] ?? 0)
    === (official.seatsByParty[key] ?? 0), 'tier seats should sum to total for candidate ' + key);
}
// The 2027 apportionment, applied to the same 2023 votes, remains a 101-seat chamber.
const converted2027 = allocateDistrictSeats('district-pr', config, officialTallies, allIds);
assert(sumRecord(converted2027.seatsByParty) === 101
  && Object.keys(converted2027.seatsByParty).length === 6,
  '2027 apportionment with 2023 votes should still fill all 101 seats among six parties');
assert(JSON.stringify(allocateDistrictSeats('district-pr', config, officialTallies, allIds))
  === JSON.stringify(converted2027), 'Estonian allocation must be deterministic');

// --- Fixture: 5% national threshold at exact boundary and 75% quota rule. ---
const synthetic = {
  mapKind: 'synthetic',
  modes: ['district-pr', 'national-pr'],
  estonian: {
    totalSeats: 20, thresholdPercent: 5, districtQuotaRemainderPercent: 75,
    divisorExponent: 0.9, tierLabels: { first: 'District', second: 'Compensation' },
  },
  districts: [{ id: 'd1', name: 'D1', weight: 10000, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] }],
  groups: [{ id: 'd1', name: 'D1', districtIds: ['d1'], seats: 20 }],
};
const atThreshold = allocateDistrictSeats('district-pr', synthetic,
  [{ districtId: 'd1', votes: { 1: 4750, 2: 4750, 3: 500 } }], [1, 2, 3]);
assert((atThreshold.seatsByParty['3'] ?? 0) === 1,
  'a party at exactly 5.00% should qualify and win a district seat');
const belowThreshold = allocateDistrictSeats('district-pr', synthetic,
  [{ districtId: 'd1', votes: { 1: 4751, 2: 4750, 3: 499 } }], [1, 2, 3]);
assert((belowThreshold.seatsByParty['3'] ?? 0) === 0,
  'a party at 4.99% with no personal mandate should win no seats');
assert(sumRecord(atThreshold.seatsByParty) === 20 && sumRecord(belowThreshold.seatsByParty) === 20,
  'threshold fixtures should still fill all 20 seats');
const quotaConfig = {
  mapKind: 'synthetic',
  modes: ['district-pr', 'national-pr'],
  estonian: {
    totalSeats: 4, thresholdPercent: 0, districtQuotaRemainderPercent: 75,
    divisorExponent: 0.9, tierLabels: { first: 'District', second: 'Compensation' },
  },
  districts: [{ id: 'd1', name: 'D1', weight: 10000, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] }],
  groups: [{ id: 'd1', name: 'D1', districtIds: ['d1'], seats: 4 }],
};
const atRemainder = allocateDistrictSeats('district-pr', quotaConfig,
  [{ districtId: 'd1', votes: { 1: 6250, 2: 1875, 3: 1875 } }], [1, 2, 3]);
assert((atRemainder.seatsByParty['2'] ?? 0) === 1 && (atRemainder.seatsByParty['3'] ?? 0) === 1,
  'a party at exactly 75% of the simple quota should receive one extra district seat');
const belowRemainder = allocateDistrictSeats('district-pr', quotaConfig,
  [{ districtId: 'd1', votes: { 1: 6251, 2: 1874, 3: 1875 } }], [1, 2, 3]);
assert((belowRemainder.seatsByParty['2'] ?? 0) === 0,
  'a party below 75% with less than one full quota should receive no district seat');
assert((belowRemainder.seatsByParty['3'] ?? 0) >= 1,
  'a party exactly at 75% should still receive its district seat');
assert(sumRecord(atRemainder.seatsByParty) === 4 && sumRecord(belowRemainder.seatsByParty) === 4,
  'quota fixtures should fill all four seats');
assert((atRemainder.constituencySeatsByParty?.['1'] ?? 0) === 2
  && (atRemainder.constituencySeatsByParty?.['2'] ?? 0) === 1
  && (atRemainder.constituencySeatsByParty?.['3'] ?? 0) === 1,
  'exact 75% fixture district seat distribution mismatch');

// --- Zero-vote guard. ---
const emptyTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const empty = allocateDistrictSeats('district-pr', config, emptyTallies, partyIds);
assert(empty.totalSeats === 101, 'zero-vote result should still report 101 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');
assert(empty.groups.length === 12 && empty.groups.every(group => Object.keys(group.seats).length === 0),
  'zero-vote groups must award no district seats');
assert(Object.keys(empty.constituencySeatsByParty ?? {}).length === 0
  && Object.keys(empty.compensationSeatsByParty ?? {}).length === 0,
  'zero-vote tier records must be empty');

// --- Mandate helpers, sitting parliament and majority threshold. ---
const pollResults = reference.parties.map((party, index) => ({
  candidate: {
    id: index + 1,
    party: party.gameParty ?? party.englishName,
    name: party.englishName,
    colour: '#334455',
    vals: [0, 0, 0, 0, 0, 0, 0],
  },
  votes: party.votes2023,
  percentage: party.percentage2023,
  seats: party.seats2023,
}));
const scores = mandateScores(pollResults);
assert(Math.abs(sumRecord(scores) - 100) < 0.001, 'mandateScores should sum to 100%');
assert(Math.abs(scores['Reform Party'] - 37 / 101 * 100) < 0.001,
  'Reform Party seat share should be 37/101');
assert(mandateShareForParties(pollResults, ['Reform Party']) === scores['Reform Party'],
  'mandateShareForParties should return seat share');
assert(mandateShareForCandidate(pollResults, 'Reform Party') === scores['Reform Party'],
  'mandateShareForCandidate should return seat share');
assert(sortResultsByMandate(pollResults)[0].candidate.party === 'Reform Party',
  'sortResultsByMandate should rank Reform Party first');
assert(scores['Reform Party'] < 50, 'Reform Party should be short of a 51-seat majority in the 2023 result');
const sitting = buildSittingParliament('district-pr', pollResults, official);
assert(sitting?.totalSeats === 101 && sitting?.mode === 'district-pr',
  'sitting parliament should record 101 seats and district-pr');
assert(sitting?.seatsByParty['Reform Party'] === 37,
  'sitting parliament seats should match the official 2023 result');

// --- Save normalization round-trip and corruption rejection. ---
const candidates = reference.parties.map((party, index) => ({
  id: index + 1,
  party: party.gameParty ?? party.englishName,
  name: party.englishName,
  colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0],
}));
const countryData = {
  vals: { prog_cons: -10, nat_glob: 85, env_eco: 35, soc_cap: 75, pac_mil: 25, auth_ana: 35, rel_sec: 85 },
  pop: 1330, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const rawSave = {
  country: 'ESTONIA',
  phase: 'results',
  totalPolls: 52,
  currentPoll: 52,
  completedCampaignWeeks: 0,
  countryData,
  candidates,
  playerCandidate: candidates[0],
  pollResults,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: official.districts,
    groups: official.groups,
    seatsByParty: official.seatsByParty,
    constituencySeatsByParty: official.constituencySeatsByParty,
    compensationSeatsByParty: official.compensationSeatsByParty,
    totalSeats: 101,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Estonia district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr',
  'Estonia district-pr mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 101,
  'Estonia 101-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 12,
  'Estonia 12 districts should survive save normalization');
assert(normalized.districtResults?.groups.length === 12,
  'Estonia 12 groups should survive save normalization');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(official.seatsByParty),
  'Estonia party seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.constituencySeatsByParty)
  === JSON.stringify(official.constituencySeatsByParty),
  'Estonia district seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.compensationSeatsByParty)
  === JSON.stringify(official.compensationSeatsByParty),
  'Estonia compensation seat totals should round-trip');

function corrupt(mutate) {
  const copy = structuredClone(rawSave);
  mutate(copy);
  return normalizeGameState(copy)?.districtResults;
}
assert(corrupt(save => { save.districtResults.totalSeats = 100; }) === undefined,
  'Estonia result with wrong chamber total must be dropped');
assert(corrupt(save => { delete save.districtResults.compensationSeatsByParty; }) === undefined,
  'Estonia result without compensationSeatsByParty must be dropped');
assert(corrupt(save => { delete save.districtResults.constituencySeatsByParty; }) === undefined,
  'Estonia result without constituencySeatsByParty must be dropped');
assert(corrupt(save => {
  save.districtResults.compensationSeatsByParty['1'] =
    (save.districtResults.compensationSeatsByParty['1'] ?? 0) + 1;
}) === undefined, 'Estonia result with inconsistent compensation total must be dropped');
assert(corrupt(save => {
  const group = save.districtResults.groups[0];
  const key = Object.keys(group.seats)[0];
  group.seats[key] = (group.seats[key] ?? 0) + 1;
}) === undefined, 'Estonia result with inconsistent group seat total must be dropped');
assert(corrupt(save => {
  save.districtResults.seatsByParty['1'] = (save.districtResults.seatsByParty['1'] ?? 0) + 1;
}) === undefined, 'Estonia result with inconsistent party seat total must be dropped');
assert(corrupt(save => {
  save.districtResults.constituencySeatsByParty['1'] =
    (save.districtResults.constituencySeatsByParty['1'] ?? 0) + 1;
}) === undefined, 'Estonia result with inconsistent district seat split must be dropped');

// --- Atlas model, tier breakdown and Declaration Night reveal plan. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Estonia result');
assert(atlas.isEstonian === true && atlas.isLeveling === false,
  'Atlas should mark Estonia as an Estonian quota/compensation system, not leveling');
assert(typeof atlas.estonianSummary === 'string'
  && atlas.estonianSummary.includes('101') && atlas.estonianSummary.includes('12')
  && atlas.estonianSummary.includes('5%') && atlas.estonianSummary.includes('75%')
  && atlas.estonianSummary.includes('modified D’Hondt') && atlas.estonianSummary.includes('0.9'),
  'Atlas Estonian summary should explain 101 seats, 12 districts, 5%, 75% and modified D’Hondt 0.9: '
  + atlas.estonianSummary);
assert(atlas.tierLabels?.first === 'District' && atlas.tierLabels?.second === 'Compensation',
  'Atlas tier labels should be District / Compensation');
assert(atlas.totalSeats === 101 && atlas.majoritySeats === 51,
  'Atlas should show 101 seats and a 51-seat majority');
assert(JSON.stringify(atlas.levels) === JSON.stringify(['district']),
  'Estonia Atlas should have a single district level');
assert(atlas.unitWords.district.one === 'valimisringkond'
  && atlas.unitWords.district.many === 'valimisringkonnad',
  'Atlas should use valimisringkond unit words');
assert(winnerModeNoun(atlas) === 'seat leader',
  'Atlas winner-mode noun for seat allocation should be seat leader');
assert(atlas.needsTalks === true, 'Official 2023 result has no single-party majority');
const reform = atlas.parties.find(party => party.party === 'Reform Party');
assert(reform && reform.seats === 37 && reform.tierSeats?.first === 30 && reform.tierSeats?.second === 7,
  'Atlas should expose Reform Party as 30 district + 7 compensation seats');
const isamaa = atlas.parties.find(party => party.party === 'Isamaa');
assert(isamaa && isamaa.seats === 8 && isamaa.tierSeats?.first === 3 && isamaa.tierSeats?.second === 5,
  'Atlas should expose Isamaa as 3 district + 5 compensation seats');
assert(atlas.districts.length === 12, 'Atlas should keep all 12 districts');
const idaViru = atlas.districts.find(district => district.id === 'ida-viru');
assert(idaViru && idaViru.groupSeats && sumRecord(idaViru.groupSeats) === 2,
  'Ida-Viru should show its two district mandates in the group allocation');
assert(idaViru.groupName === 'Ida-Viru', 'Atlas group name should be the district name');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Declaration Night reveal plan should build');
assert(reveal.steps.length === 13 && reveal.districtOrder.length === 12,
  'reveal plan should declare 12 districts plus the national compensation wave');
assert(reveal.totalSeats === 101, 'reveal plan totalSeats should be 101');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 101,
  'reveal plan seat counts should sum to 101');
const revealCompensation = reveal.steps.find(step => step.id === 'national-compensation');
assert(revealCompensation && revealCompensation.seatsCount === 26 && revealCompensation.districtIds.length === 0,
  'reveal plan final wave should award all 26 national compensation mandates');
assert(reveal.steps.filter(step => step.districtIds.length === 1)
  .reduce((sum, step) => sum + step.seatsCount, 0) === 75,
  'reveal plan district waves should sum to 75 district/personal mandates');
assert(new Set(reveal.districtOrder).size === 12, 'reveal plan should cover each district once');

console.log('Estonia district verification');
console.log('  ' + config.districts.length + ' valimisringkonnad · 12 groups · 101 seats · 2027 apportionment from 982,878 voters (VVK decision nr 109)');
console.log('  Riigikogu Election Act § 62: 5% national threshold · district simple quota + 75% rule · modified D’Hondt compensation (1, 2^0.9…) · majority 51');
console.log('  Official 5 March 2023 result reproduced exactly (75 district/personal seats incl. 9 personal + 26 compensation = 101, every district–party cell); quota threshold/75% fixtures, bloc heuristic, map orientation, Atlas and save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estonia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-estonia-districts.ts');
  const bundle = path.join(tempDir, 'verify-estonia-districts.mjs');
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
