#!/usr/bin/env node
// Deterministic verification for the FINLAND Eduskunta district map, 2027
// apportionment, D'Hondt district allocation, bloc profiles and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Finland district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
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
import { buildAtlasModel, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Official 2027 Eduskunta apportionment (Valtioneuvoston asetus 968/2026).
const EXPECTED_SEATS = {
  helsinki: 23,
  uusimaa: 37,
  'varsinais-suomi': 18,
  satakunta: 8,
  aland: 1,
  hame: 13,
  pirkanmaa: 20,
  'southeast-finland': 15,
  'savo-karelia': 15,
  vaasa: 16,
  'central-finland': 10,
  oulu: 18,
  lapland: 6,
};
const EXPECTED_NAMES = {
  helsinki: 'Helsinki',
  uusimaa: 'Uusimaa',
  'varsinais-suomi': 'Varsinais-Suomi',
  satakunta: 'Satakunta',
  aland: 'Åland',
  hame: 'Häme',
  pirkanmaa: 'Pirkanmaa',
  'southeast-finland': 'Southeast Finland',
  'savo-karelia': 'Savo-Karelia',
  vaasa: 'Vaasa',
  'central-finland': 'Central Finland',
  oulu: 'Oulu',
  lapland: 'Lapland',
};
// Official 2023 Eduskuntavaalit eligible voters by electoral district.
const EXPECTED_ELECTORS = {
  helsinki: 546375,
  uusimaa: 801205,
  'varsinais-suomi': 398903,
  satakunta: 176653,
  aland: 28236,
  hame: 310047,
  pirkanmaa: 437155,
  'southeast-finland': 353468,
  'savo-karelia': 343887,
  vaasa: 365027,
  'central-finland': 226335,
  oulu: 393643,
  lapland: 159503,
};
const BLOC_IDS = [
  'helsinki_progressives',
  'security_first_conservatives',
  'welfare_loyalists',
  'rural_traditionalists',
  'nordic_industrial_workers',
];

// 1. Map, coverage, apportionment and metadata.
const config = getCountryDistricts('FINLAND');
assert(config, 'FINLAND is missing from src/data/districts.json');
assert(config.mapKind === 'admin', \`expected admin mapKind, found \${config.mapKind}\`);
assert(config.districts.length === 13, \`expected 13 vaalipiirit, found \${config.districts.length}\`);
assert(config.groups.length === 13, \`expected 13 seat groups, found \${config.groups.length}\`);
assert(Object.keys(EXPECTED_SEATS).length === 13, 'reference seat table must cover 13 districts');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 200, 'reference seats must sum to 200');
assert(Object.values(EXPECTED_ELECTORS).reduce((sum, count) => sum + count, 0) === 4540437,
  'reference 2023 electors must sum to 4,540,437');
assert(config.thresholds === undefined, 'Finland has no national threshold');
assert(!('thresholds' in config), 'Finland should not configure national thresholds');

const districtIds = new Set();
const districtById = new Map();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in EXPECTED_SEATS, \`unexpected district id \${district.id}\`);
  assert(district.name === EXPECTED_NAMES[district.id],
    \`\${district.id}: expected name \${EXPECTED_NAMES[district.id]}, found \${district.name}\`);
  assert(config.districts.filter(entry => entry.name === district.name).length === 1,
    \`duplicate district name \${district.name}\`);
  assert(district.region === undefined && district.nation === undefined,
    \`\${district.id} should not add extra Atlas region/nation fields\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 map\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20 && !/[^MLZ0-9 .-]/.test(district.path),
  \`\${district.id} has an invalid SVG path\`);
  assert(district.weight === EXPECTED_ELECTORS[district.id],
    \`\${district.id}: expected \${EXPECTED_ELECTORS[district.id]} official 2023 electors, found \${district.weight}\`);
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    \`\${district.id} must use all five Finland blocs with positive shares\`);
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), \`\${district.id} uses an unknown bloc\`);
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, \`\${district.id} bloc shares sum to \${blocSum}\`);
}
assert(districtIds.size === 13, 'expected 13 unique districts');

const groupIds = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.id in EXPECTED_SEATS, \`unexpected group id \${group.id}\`);
  assert(group.name === EXPECTED_NAMES[group.id], \`group \${group.id} name mismatch\`);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    \`group \${group.id} must map exactly one district\`);
  assert(group.seats === EXPECTED_SEATS[group.id],
    \`\${group.name}: expected \${EXPECTED_SEATS[group.id]} seats, found \${group.seats}\`);
  assert(group.allocation === 'd-hondt', \`\${group.name} should use D'Hondt\`);
  assert(group.threshold === undefined, \`\${group.name} should not have a district threshold\`);
  totalSeats += group.seats;
}
assert(totalSeats === 200, \`expected 200 seats, found \${totalSeats}\`);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');
assert(EXPECTED_SEATS.aland === 1, 'Åland must elect exactly one representative');
assert(totalSeats - EXPECTED_SEATS.aland === 199, 'the 12 mainland districts must elect 199 seats');

// Real local bloc geography patterns from the 2023 district vote heuristic.
const bloc = (id, name) => districtById.get(id).blocs[name];
assert(bloc('helsinki', 'helsinki_progressives') > 0.2,
  'Helsinki should have a strong progressive share');
assert(config.districts.every(district =>
  district.id === 'helsinki'
  || bloc('helsinki', 'helsinki_progressives') > district.blocs.helsinki_progressives),
'Helsinki should have the largest helsinki_progressives share');
assert(bloc('aland', 'rural_traditionalists') > 0.3,
  'Åland should have a strong rural traditionalist share');
assert(config.districts.every(district =>
  district.id === 'aland'
  || bloc('aland', 'rural_traditionalists') > district.blocs.rural_traditionalists),
'Åland should have the largest rural_traditionalists share');
assert(bloc('helsinki', 'helsinki_progressives') > bloc('lapland', 'helsinki_progressives'),
  'progressive share should be higher in Helsinki than Lapland');
assert(bloc('lapland', 'rural_traditionalists') > bloc('helsinki', 'rural_traditionalists'),
  'rural traditionalist share should be higher in Lapland than Helsinki');

// Electorate-weighted district bloc mix must match the FINLAND country weights
// in public/data/countries.json, so district projections aggregate to the
// national poll instead of systematically skewing local support.
const finlandCountry = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8')).FINLAND;
const districtWeightTotal = config.districts.reduce((sum, district) => sum + district.weight, 0);
assert(districtWeightTotal === 4540437, \`expected 4540437 total district weight, found \${districtWeightTotal}\`);
const nationalBlocMix = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const id of BLOC_IDS) nationalBlocMix[id] += district.blocs[id] * district.weight;
}
for (const id of BLOC_IDS) nationalBlocMix[id] /= districtWeightTotal;
for (const entry of finlandCountry.blocs) {
  assert(BLOC_IDS.includes(entry.id), \`unknown FINLAND country bloc \${entry.id}\`);
  assert(Math.abs(nationalBlocMix[entry.id] - entry.weight) < 0.002,
    \`weighted national bloc mix for \${entry.id} is \${nationalBlocMix[entry.id].toFixed(4)}, expected \${entry.weight}\`);
}

// Modes, unit words and source attribution.
assert(JSON.stringify(availableElectionModes('FINLAND')) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Finland modes \${JSON.stringify(availableElectionModes('FINLAND'))}\`);
assert(!availableElectionModes('FINLAND').includes('district-fptp'), 'Finland should not offer FPTP');
assert(!isNationalListMode('FINLAND', 'district-pr'), 'Finland is 13 district groups, not one national list');
assert(districtSeatCount('FINLAND', 'district-pr') === 200, 'districtSeatCount should be 200');
assert(electionModeLabel('FINLAND', 'district-pr') === 'Eduskunta — district D’Hondt',
  \`unexpected Finland mode label \${electionModeLabel('FINLAND', 'district-pr')}\`);
const description = electionModeDescription('FINLAND', 'district-pr');
assert(/Eduskunta/.test(description), 'mode description should mention the Eduskunta');
assert(/D.Hondt/.test(description), 'mode description should mention D’Hondt');
assert(/no national/.test(description), 'mode description should say there is no national threshold');
assert(/13/.test(description) && /101/.test(description), 'mode description should mention 13 districts and 101 majority');
assert(/2027/.test(description), 'mode description should mention the 2027 apportionment');
const summary = modeSummary('FINLAND', 'district-pr');
assert(/200 seats/.test(summary) && /13 vaalipiirit/.test(summary) && /D.Hondt/.test(summary)
  && /no threshold/.test(summary) && /2027/.test(summary),
  \`unexpected Finland mode summary \${summary}\`);
const unitWords = unitWordsForCountry('FINLAND');
assert(unitWords.district.one === 'vaalipiiri' && unitWords.district.many === 'vaalipiirit'
  && unitWords.district.label === 'Vaalipiirit',
  \`Finland district unit words mismatch: \${JSON.stringify(unitWords.district)}\`);
assert(/Statistics Finland/.test(config.source?.source ?? '')
  && /968\\/2026/.test(config.source?.source ?? '')
  && /Vaalilaki/.test(config.source?.source ?? '')
  && /2023/.test(config.source?.source ?? ''),
  'source attribution should credit Statistics Finland, Vaalilaki, decree 968/2026 and 2023 results');
assert(/Creative Commons|CC BY/.test(config.source?.license ?? ''), 'source licence should record CC BY 4.0');
assert(/308 municipalities/.test(config.source?.note ?? ''), 'source note should describe the 308-municipality union');
assert(/heuristic/i.test(config.source?.note ?? ''), 'source note should disclose the bloc-profile heuristic');
assert(/calibrat/i.test(config.source?.note ?? ''), 'source note should describe the national bloc-profile calibration');

// North must be up in SVG coordinates (lower y means further north) and west left.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['lapland', 'oulu'],
  ['oulu', 'pirkanmaa'],
  ['pirkanmaa', 'helsinki'],
  ['savo-karelia', 'hame'],
  ['central-finland', 'uusimaa'],
  ['varsinais-suomi', 'helsinki'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], \`map is upside down: \${north} should be above \${south}\`);
}
for (const [west, east] of [
  ['aland', 'helsinki'],
  ['varsinais-suomi', 'helsinki'],
  ['vaasa', 'savo-karelia'],
  ['pirkanmaa', 'southeast-finland'],
  ['oulu', 'savo-karelia'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], \`map is mirrored: \${west} should be left of \${east}\`);
}

// Reference D'Hondt allocation (no threshold) for fixtures.
function referenceDHondt(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const won = result[String(id)];
      const q = (votes[String(id)] ?? 0) / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0)
          || ((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

const ids = [1, 2, 3, 4, 5];
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
const sumSeats = record => Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);

// 2. Full 200-seat D'Hondt fixture at every district.
const fullVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000, 5: 5000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 200, \`expected totalSeats 200, found \${fullResult.totalSeats}\`);
assert(fullResult.groups.length === 13, \`expected 13 group allocations, found \${fullResult.groups.length}\`);
assert(fullResult.districts.length === 13, 'expected 13 district tallies');
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceDHondt(fullVotes, ids, group.seats);
  const actualGroup = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actualGroup, \`missing group result \${group.id}\`);
  assert(sumSeats(actualGroup.seats) === group.seats, \`\${group.id} seat total mismatch\`);
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.id} party \${id}: expected \${expected[String(id)]} D'Hondt seats, found \${actualGroup.seats[String(id)] ?? 0}\`);
    fullExpected[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    \`party \${id}: expected \${fullExpected[String(id)]} seats, found \${fullResult.seatsByParty[String(id)] ?? 0}\`);
}
assert((fullResult.seatsByParty['5'] ?? 0) > 0, 'party with 5% must win seats (no threshold)');
assert(sumSeats(fullResult.seatsByParty) === 200, 'full fixture seat totals must sum to 200');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// 3. No threshold: a 2.9% party still wins one of Uusimaa's 37 seats.
const lowVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7100, 5: 2900 };
const lowResult = allocateDistrictSeats('district-pr', config, uniform(lowVotes), ids);
assert((lowResult.seatsByParty['5'] ?? 0) > 0,
  'a 2.9% party must still win seats in Finland (no legal threshold)');
const lowExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceDHondt(lowVotes, ids, group.seats);
  const actualGroup = lowResult.groups.find(entry => entry.groupId === group.id);
  for (const id of ids) {
    assert((actualGroup?.seats[String(id)] ?? 0) === expected[String(id)],
      \`no-threshold fixture \${group.id} party \${id}: expected \${expected[String(id)]}, found \${actualGroup?.seats[String(id)] ?? 0}\`);
    lowExpected[String(id)] += expected[String(id)];
  }
}
assert(sumSeats(lowResult.seatsByParty) === 200, 'no-threshold fixture must still allocate 200 seats');
const uusimaaLow = lowResult.groups.find(entry => entry.groupId === 'uusimaa');
assert((uusimaaLow?.seats['5'] ?? 0) === 1, 'party 5 at 2.9% should win one Uusimaa seat');

// 4. D'Hondt must differ from Sainte-Laguë on a fixture that separates the methods.
const uusimaaDistrict = districtById.get('uusimaa');
const uusimaaGroup = config.groups.find(group => group.id === 'uusimaa');
const methodVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000 };
const dHondtConfig = {
  ...config,
  districts: [uusimaaDistrict],
  groups: [{ ...uusimaaGroup, seats: 7, allocation: 'd-hondt' }],
};
const sainteLagueConfig = {
  ...config,
  districts: [uusimaaDistrict],
  groups: [{ ...uusimaaGroup, seats: 7, allocation: 'sainte-lague' }],
};
const dHondtResult = allocateDistrictSeats('district-pr', dHondtConfig,
  [{ districtId: 'uusimaa', votes: methodVotes }], ids);
const sainteLagueResult = allocateDistrictSeats('district-pr', sainteLagueConfig,
  [{ districtId: 'uusimaa', votes: methodVotes }], ids);
assert(JSON.stringify(dHondtResult.seatsByParty) !== JSON.stringify(sainteLagueResult.seatsByParty),
  'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((dHondtResult.seatsByParty['1'] ?? 0) > (sainteLagueResult.seatsByParty['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë');
const dHondtExpected = referenceDHondt(methodVotes, ids, 7);
assert(ids.every(id => (dHondtResult.groups[0].seats[String(id)] ?? 0) === dHondtExpected[String(id)]),
  'D’Hondt group allocation should match reference');

// 5. Single-seat Åland fixture and zero-vote guard.
const alandOnly = config.districts.map(district => ({
  districtId: district.id,
  votes: district.id === 'aland' ? { 1: 100, 2: 300, 3: 50 } : {},
}));
const alandResult = allocateDistrictSeats('district-pr', config, alandOnly, [1, 2, 3]);
const alandGroup = alandResult.groups.find(entry => entry.groupId === 'aland');
assert(alandGroup?.seats['2'] === 1 && sumSeats(alandGroup.seats) === 1,
  'Åland single-seat D’Hondt fixture should elect the top party');
assert(alandResult.totalSeats === 200, 'configured chamber size should remain 200');
assert(sumSeats(alandResult.seatsByParty) === 1, 'only Åland has votes in this fixture');

const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 200, 'zero-vote fixture should still report 200 configured seats');
assert(zeroResult.groups.length === 13, 'zero-vote fixture should still report 13 groups');

// 6. Mandate helpers use seat shares and the 101-seat majority threshold.
const partyName = id => \`Party \${id}\`;
const fixturePolls = ids.map(id => ({
  candidate: {
    id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 2,
  },
  votes: fullVotes[id],
  percentage: fullVotes[id] / 1000,
  seats: fullResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 200 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)])
  - (seatShare(1) + seatShare(2))) < 1e-9,
'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by seat totals');
const majorityFixture = [
  { candidate: { id: 1, party: 'Party 1', name: 'A', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 101 },
  { candidate: { id: 2, party: 'Party 2', name: 'B', colour: '#000000', vals: [0, 0, 0, 0, 0, 0, 0] }, votes: 100, percentage: 50, seats: 99 },
];
assert(mandateShareForParties(majorityFixture, ['Party 1']) > 50, '101 of 200 seats is a majority');
assert(mandateShareForParties(majorityFixture, ['Party 2']) < 50, '99 of 200 seats is not a majority');
assert(Math.abs(mandateShareForParties(majorityFixture, ['Party 1']) - 50.5) < 1e-9,
  '101 of 200 seats should be 50.5%');

// 7. Atlas model reflects 13 districts, 200 seats, 101 majority and no extra levels.
const atlasCandidates = ids.map(id => ({
  id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false,
}));
const atlasState = {
  country: 'FINLAND',
  countryData: { pop: 5500000, scale: 1, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: ids.map(id => ({
    candidate: atlasCandidates.find(candidate => candidate.id === id),
    votes: fullVotes[id],
    percentage: fullVotes[id] / 1000,
    seats: fullResult.seatsByParty[String(id)] ?? 0,
  })),
  districtResults: fullResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Finland district results');
assert(atlas.totalSeats === 200 && atlas.majoritySeats === 101, 'Atlas majority should be 101 of 200');
assert(atlas.districts.length === 13 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 13 vaalipiirit');
assert(atlas.regions.length === 0 && atlas.nations.length === 0, 'Finland Atlas should have a single district level');
assert(JSON.stringify(atlas.levels) === JSON.stringify(['district']), 'Finland Atlas levels should be district only');
assert(atlas.unitWords.district.one === 'vaalipiiri' && atlas.unitWords.district.many === 'vaalipiirit',
  'Atlas should use vaalipiiri unit words');
assert(atlas.seatAllocationLevel === 'district', 'Atlas should label seat allocation by district');
assert(atlas.partyMap.get('5')?.seats === (fullResult.seatsByParty['5'] ?? 0),
  'Atlas party seats should include no-threshold party 5');
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// 8. Save normalization keeps a 13-group/200-seat Finland district result and rejects bad totals.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = ids.map(id => ({
  id, party: partyName(id), name: \`Leader \${id}\`, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
  ...(id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'FINLAND',
  phase: 'campaign',
  totalPolls: 10,
  currentPoll: 3,
  countryData: { vals, pop: 5500000, scale: 1, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Finland district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Finland district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Finland districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 200, 'Finland totalSeats 200 must survive');
assert(normalized.districtResults?.districts.length === 13, 'Finland 13 districts must survive');
assert(normalized.districtResults?.groups.length === 13, 'Finland 13 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(fullResult.seatsByParty),
  'Finland seatsByParty must survive save round-trip');
const badSave = structuredClone(rawSave);
badSave.districtResults = { ...fullResult, totalSeats: 199 };
assert(normalizeGameState(badSave)?.districtResults === undefined,
  'inconsistent Finland totalSeats should be dropped during save normalization');

console.log('Finland district verification');
console.log(\`  \${config.districts.length} vaalipiirit · \${config.groups.length} D'Hondt groups · \${totalSeats} Eduskunta seats · no threshold\`);
console.log(\`  Official 2027 apportionment: Helsinki 23 · Uusimaa 37 · Varsinais-Suomi 18 · Häme 13 · Åland 1 · Lapland 6 (total 200, majority 101)\`);
console.log(\`  Full 200-seat fixture: \${ids.map(id => \`party \${id} \${fullResult.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log(\`  No-threshold fixture: 2.9% party wins \${lowResult.seatsByParty['5'] ?? 0} seats (Uusimaa \${uusimaaLow?.seats['5'] ?? 0})\`);
console.log(\`  Weighted national bloc mix: \${BLOC_IDS.map(id => \`\${id} \${(100 * nationalBlocMix[id]).toFixed(2)}%\`).join(' · ')}\`);
console.log('  Assertions passed: 13 districts/groups, 2027 apportionment, 200 seats, national bloc calibration, D’Hondt, no threshold, upright map, Atlas, save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finland-districts-'));
try {
  const entry = path.join(tempDir, 'verify-finland-districts.ts');
  const bundle = path.join(tempDir, 'verify-finland-districts.mjs');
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
