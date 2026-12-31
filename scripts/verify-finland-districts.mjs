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
import { readFileSync } from 'node:fs';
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
import { buildAtlasModel, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { conductPoll, createCandidate, generateVotingData, resetEngineState } from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  summarizePresidentialUnits,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { buildPresidentialRevealPlan, presidentialRevealKey } from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};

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
assert(bloc('aland', 'rural_traditionalists') > 0.4,
  'Åland should have a strong rural traditionalist share');
assert(config.districts.every(district =>
  district.id === 'aland'
  || bloc('aland', 'rural_traditionalists') > district.blocs.rural_traditionalists),
'Åland should have the largest rural_traditionalists share');
assert(bloc('helsinki', 'helsinki_progressives') > bloc('lapland', 'helsinki_progressives'),
  'progressive share should be higher in Helsinki than Lapland');
assert(bloc('lapland', 'rural_traditionalists') > bloc('helsinki', 'rural_traditionalists'),
  'rural traditionalist share should be higher in Lapland than Helsinki');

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

// 9. Presidential election mode: two-round national vote over the 13
//    vaalipiirit, setup copy, projection, reveal plan and saves.
assert(supportsPresidentialCampaign('FINLAND'), 'Finland should offer the presidential campaign type');
assert(presidentialSystemForCountry('FINLAND') === 'two-round', 'Finland presidential system should be two-round');
assert(presidentialSystemLabel('FINLAND') === 'Two-round national vote', 'Finland presidential system label mismatch');
assert(/Two-round national vote/.test(presidentialCampaignSummary('FINLAND')),
  'Finland presidential summary should mention the two-round national vote');
const finlandCard = presidentialCampaignCardDescription('FINLAND');
assert(/two-round/i.test(finlandCard) && /50%/.test(finlandCard),
  'Finland presidential card should describe the two-round 50% rule');
const finlandExplainer = presidentialCampaignExplainer('FINLAND');
assert(/more than 50%/.test(finlandExplainer) && /valid \\(approved\\) votes/.test(finlandExplainer)
  && /two weeks later/.test(finlandExplainer),
  'Finland presidential explainer should describe the valid-vote 50% threshold and two-week runoff');
assert(/13 vaalipiirit/.test(finlandExplainer) && /do not elect the president/.test(finlandExplainer),
  'Finland presidential explainer should explain the 13 projection units are not an electoral college');
assert(/fourth Sunday of January/.test(finlandExplainer) && /six years/.test(finlandExplainer)
  && /prime minister/.test(finlandExplainer) && /foreign policy/.test(finlandExplainer),
  'Finland presidential explainer should describe timing and president/prime minister roles');
const finlandCandidateCopy = presidentialCandidateExplainer('FINLAND');
assert(/more than 50%/.test(finlandCandidateCopy) && /20,000/.test(finlandCandidateCopy),
  'Finland candidate explainer should describe the 50% rule and real nomination threshold');
assert(config.presidentialUnit === 'district',
  \`Finland presidentialUnit should be district, found \${JSON.stringify(config.presidentialUnit)}\`);
assert(config.presidentialUnitLabels?.one === 'vaalipiiri' && config.presidentialUnitLabels?.many === 'vaalipiirit',
  \`Finland presidentialUnitLabels should be vaalipiiri/vaalipiirit, found \${JSON.stringify(config.presidentialUnitLabels)}\`);

const verifyRoot = process.env.FINLAND_VERIFY_ROOT;
const finlandCountries = JSON.parse(readFileSync(path.join(verifyRoot, 'public/data/countries.json'), 'utf8'));
const finlandPartyCatalog = JSON.parse(readFileSync(path.join(verifyRoot, 'public/data/parties.json'), 'utf8'));
const finlandCountry = finlandCountries.FINLAND;
const allFinlandPresets = finlandPartyCatalog.FINLAND ?? [];
assert(finlandCountry && allFinlandPresets.length === 8,
  'Finland country and expanded eight-party roster should be loaded for presidential fixtures');
const finlandPresets = allFinlandPresets.slice(0, 4);
const finlandCandidates = finlandPresets.map((party, index) => createCandidate(
  index,
  party.name,
  party.party,
  party.prog_cons,
  party.nat_glob,
  party.env_eco,
  party.soc_cap,
  party.pac_mil,
  party.auth_ana,
  party.rel_sec,
  party.colour,
  party.swing,
  party.nascent_penalty,
));
const finlandFixtureParties = finlandCandidates.map(candidate => candidate.party);
const finlandSharesToPollResults = shares => shares.map((percentage, index) => ({
  candidate: finlandCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const finlandBlocProfiles = [
  [42, 30, 18, 10],
  [28, 36, 14, 22],
  [35, 22, 25, 18],
];
const finlandFixtureBlocStats = (finlandCountry.blocs ?? []).map((bloc, index) => {
  const profile = finlandBlocProfiles[index % finlandBlocProfiles.length];
  const percentages = Object.fromEntries(
    finlandFixtureParties.map((party, partyIndex) => [party, profile[partyIndex]]),
  );
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: finlandFixtureParties[0],
    leadingPercentage: profile[0],
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function seedFinlandRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const finlandWeights = presidentialRegionWeights('FINLAND');
assert(finlandWeights, 'Finland presidential region weights should resolve');
const finlandWeightRegions = Object.keys(finlandWeights);
assert(finlandWeightRegions.length === 13, \`expected 13 weighted vaalipiirit, found \${finlandWeightRegions.length}\`);
const finlandWeightSum = finlandWeightRegions.reduce((sum, districtId) => sum + finlandWeights[districtId], 0);
assert(Math.abs(finlandWeightSum - 1) < 1e-9, \`Finland presidential weights should sum to 1, got \${finlandWeightSum}\`);
assert(finlandWeightRegions.every(districtId => districtIds.has(districtId)),
  'Finland presidential weights should use the 13 district ids');
assert(Math.abs(finlandWeights.helsinki - 546375 / 4540437) < 1e-12,
  'Helsinki presidential weight should use the 2023 elector count');
assert(Math.abs(finlandWeights.aland - 28236 / 4540437) < 1e-12,
  'Åland presidential weight should use the 2023 elector count');

function checkFinlandPresidentialBreakdown(label, breakdown, rows) {
  assert(breakdown, \`\${label}: vaalipiiri breakdown is missing\`);
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 13, \`\${label}: expected 13 vaalipiirit, found \${regions.length}\`);
  assert(regions.every(region => districtIds.has(region) && breakdown.shares[region]),
    \`\${label}: leaders and shares must cover the 13 district ids\`);
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, \`\${label}: vaalipiiri share profiles are identical\`);
  for (const region of regions) {
    const shares = breakdown.shares[region];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      \`\${label}: \${region} has an invalid share\`);
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, \`\${label}: \${region} shares sum to \${sum}, expected ~100\`);
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[region] === bestId,
      \`\${label}: \${region} leader \${breakdown.leaders[region]} does not match top share \${bestId}\`);
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (finlandWeights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      \`\${label}: \${row.party} weighted vaalipiiri average \${aggregated.toFixed(3)} differs from national \${row.percentage.toFixed(3)}\`);
  }
}

// 9a. First-round majority fixture: strictly over 50% wins without a runoff.
const finlandMajorityPollResults = finlandSharesToPollResults([52, 24, 16, 8]);
const finlandMajorityRows = toPresidentialResultRows(finlandMajorityPollResults);
const finlandMajorityProjection = projectPresidentialRegions('FINLAND', finlandFixtureBlocStats, finlandMajorityRows);
checkFinlandPresidentialBreakdown('majority fixture projection', finlandMajorityProjection, finlandMajorityRows);
const finlandMajorityFinal = finalizePresidentialElection({
  country: 'FINLAND',
  results: finlandMajorityPollResults,
  blocStats: finlandFixtureBlocStats,
  votingData: [],
  countryData: finlandCountry,
  candidates: finlandCandidates,
  pollNumber: 1,
});
assert(finlandMajorityFinal, 'Finland majority fixture should finalize');
assert(finlandMajorityFinal.system === 'two-round' && finlandMajorityFinal.runoff === false,
  'Finland majority fixture should record a first-round two-round win without a runoff');
assert(!finlandMajorityFinal.secondRound, 'Finland majority fixture should not include a second round');
assert(finlandMajorityFinal.winnerId === finlandCandidates[0].id,
  'Finland majority fixture should elect the over-50% candidate');
checkFinlandPresidentialBreakdown('majority fixture final', finlandMajorityFinal.firstRound.regions, finlandMajorityFinal.firstRound.results);

// 9b. Exact 50% is not a majority: the top two advance to a runoff.
seedFinlandRandom(2026);
resetEngineState();
const finlandSmallCountry = { ...finlandCountry, pop: 1200, scale: 1 };
const finlandVotingData = generateVotingData(finlandSmallCountry);
const finlandExactHalfPollResults = finlandSharesToPollResults([50, 26, 14, 10]);
const finlandExactHalfFinal = finalizePresidentialElection({
  country: 'FINLAND',
  results: finlandExactHalfPollResults,
  blocStats: finlandFixtureBlocStats,
  votingData: finlandVotingData,
  countryData: finlandSmallCountry,
  candidates: finlandCandidates,
  pollNumber: 1,
});
assert(finlandExactHalfFinal, 'Finland exact-50% fixture should finalize');
assert(finlandExactHalfFinal.system === 'two-round' && finlandExactHalfFinal.runoff === true,
  'Exactly 50% should not win round one under Finnish law (strictly more than half required)');
assert(finlandExactHalfFinal.secondRound, 'Exact-50% fixture should include a second round');
assert(finlandExactHalfFinal.finalistIds?.[0] === finlandCandidates[0].id
  && finlandExactHalfFinal.finalistIds?.[1] === finlandCandidates[1].id,
  \`Finland exact-50% finalists should be the top two, got \${JSON.stringify(finlandExactHalfFinal.finalistIds)}\`);

// 9c. Plurality fixture: top two advance and the runoff carries transfers.
seedFinlandRandom(2030);
resetEngineState();
const finlandRunoffVotingData = generateVotingData(finlandSmallCountry);
conductPoll(finlandRunoffVotingData, finlandCandidates, 1, finlandSmallCountry, false, undefined, undefined, undefined, config);
const finlandRunoffPollResults = finlandSharesToPollResults([39, 35, 16, 10]);
const finlandRunoffFinal = finalizePresidentialElection({
  country: 'FINLAND',
  results: finlandRunoffPollResults,
  blocStats: finlandFixtureBlocStats,
  votingData: finlandRunoffVotingData,
  countryData: finlandSmallCountry,
  candidates: finlandCandidates,
  pollNumber: 1,
});
assert(finlandRunoffFinal, 'Finland runoff fixture should finalize');
assert(finlandRunoffFinal.system === 'two-round' && finlandRunoffFinal.runoff === true,
  'Finland no-majority fixture should trigger a two-round runoff');
assert(finlandRunoffFinal.secondRound, 'Finland runoff fixture should include a second round');
assert(finlandRunoffFinal.finalistIds?.length === 2
  && finlandRunoffFinal.finalistIds[0] === finlandCandidates[0].id
  && finlandRunoffFinal.finalistIds[1] === finlandCandidates[1].id,
  \`Finland runoff finalists should be the top two first-round candidates, got \${JSON.stringify(finlandRunoffFinal.finalistIds)}\`);
assert(finlandRunoffFinal.secondRound.results.length === 2, 'Finland runoff should have two finalists');
const finlandSecondSum = finlandRunoffFinal.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
assert(Math.abs(finlandSecondSum - 100) < 0.05,
  \`Finland runoff shares should sum to 100, got \${finlandSecondSum}\`);
const finlandRunoffWinner = [...finlandRunoffFinal.secondRound.results].sort((a, b) =>
  b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId)[0];
assert(finlandRunoffFinal.winnerId === finlandRunoffWinner.candidateId,
  'Finland runoff winner should be the second-round vote leader');
checkFinlandPresidentialBreakdown('runoff fixture first round', finlandRunoffFinal.firstRound.regions, finlandRunoffFinal.firstRound.results);
checkFinlandPresidentialBreakdown('runoff fixture second round', finlandRunoffFinal.secondRound.regions, finlandRunoffFinal.secondRound.results);
const finlandCampaignProjection = projectPresidentialRegions(
  'FINLAND',
  finlandFixtureBlocStats,
  toPresidentialResultRows(finlandRunoffPollResults),
);
assert(JSON.stringify(finlandCampaignProjection) === JSON.stringify(finlandRunoffFinal.firstRound.regions),
  'Finland campaign projection should match the finalized first-round vaalipiiri breakdown');
const finlandTransfers = finlandRunoffFinal.secondRound.transfers;
assert(Array.isArray(finlandTransfers) && finlandTransfers.length > 0, 'Finland runoff transfers are missing');
const finlandFinalists = new Set(finlandRunoffFinal.finalistIds);
const finlandCandidateIds = new Set(finlandCandidates.map(candidate => candidate.id));
assert(finlandTransfers.every(entry => entry.count > 0
  && (entry.fromCandidateId === null || finlandCandidateIds.has(entry.fromCandidateId))
  && (entry.toCandidateId === null || finlandFinalists.has(entry.toCandidateId))),
  'Finland runoff transfers reference invalid candidates');
const finlandTransferTotal = finlandTransfers.reduce((sum, entry) => sum + entry.count, 0);
assert(finlandTransferTotal === finlandRunoffVotingData[0].length,
  \`Finland runoff transfers should cover every voter (got \${finlandTransferTotal}, expected \${finlandRunoffVotingData[0].length})\`);
assert(finlandTransfers.some(entry => entry.fromCandidateId !== null && !finlandFinalists.has(entry.fromCandidateId)
  && entry.toCandidateId !== null),
  'Finland eliminated first-round voters should flow into a runoff finalist');

// 9d. Map units, highlights, Declaration Night reveal plan and live race shares.
const finlandUnits = presidentialMapUnits(config, finlandRunoffFinal.firstRound.regions);
assert(finlandUnits.length === 13, \`expected 13 vaalipiiri map units, found \${finlandUnits.length}\`);
assert(new Set(finlandUnits.map(unit => unit.key)).size === 13, 'vaalipiiri map units must be unique');
assert(finlandUnits.every(unit => unit.name === EXPECTED_NAMES[unit.key] && unit.electoralVotes === undefined),
  'Finland map units should use district display names with no electoral votes');
assert(presidentialMapUnitLabel(config, 'helsinki') === 'Helsinki',
  'Finland map label should read the district display name');
for (const district of config.districts) {
  assert(presidentialMapUnitKey(district, finlandRunoffFinal.firstRound.regions, config) === district.id,
    \`\${district.id} should map to its own presidential unit\`);
}
const finlandSummary = summarizePresidentialUnits(
  finlandRunoffFinal.firstRound.results,
  finlandRunoffFinal.firstRound.regions,
);
assert(finlandSummary && finlandSummary.byCandidate.every(candidate => candidate.totalUnits === 13),
  'Finland unit highlights should cover the 13 vaalipiirit');
const finlandMajorityPlan = buildPresidentialRevealPlan(config, finlandMajorityProjection);
assert(finlandMajorityPlan && finlandMajorityPlan.steps.length === 13,
  \`expected a 13-step Declaration Night plan, found \${finlandMajorityPlan?.steps.length ?? 0}\`);
assert(finlandMajorityPlan.regionOrder.length === 13 && new Set(finlandMajorityPlan.regionOrder).size === 13,
  'Declaration Night should declare all 13 vaalipiirit exactly once');
assert(finlandMajorityPlan.regionOrder.every(region => region in finlandMajorityProjection.leaders),
  'Declaration Night order should use vaalipiiri keys');
assert(finlandMajorityPlan.steps.every((step, index) =>
  index === 0 || step.atMs > finlandMajorityPlan.steps[index - 1].atMs),
  'Declaration Night step times should increase');
assert(finlandMajorityPlan.totalMs === finlandMajorityPlan.steps[12].atMs
  && finlandMajorityPlan.lastRegion === finlandMajorityPlan.steps[12].region,
  'Declaration Night total duration and last region should match the final step');
const finlandRunoffPlan = buildPresidentialRevealPlan(config, finlandRunoffFinal.secondRound.regions);
assert(finlandRunoffPlan && finlandRunoffPlan.steps.length === 13,
  'runoff Declaration Night plan should also have 13 vaalipiiri steps');
assert(finlandRunoffPlan.regionOrder.every(region => districtIds.has(region)),
  'Finland reveal steps should map onto the 13 district paths');
assert(presidentialRevealKey(
  { country: 'FINLAND', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  finlandMajorityFinal,
) !== presidentialRevealKey(
  { country: 'FINLAND', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  finlandRunoffFinal,
), 'Finland reveal fingerprints should distinguish results');
const finlandDeclared = presidentialDeclaredShares(
  finlandRunoffFinal.secondRound.regions,
  finlandRunoffPlan.regionOrder,
  finlandWeights,
);
for (const row of finlandRunoffFinal.secondRound.results) {
  assert(Math.abs((finlandDeclared[row.candidateId] ?? 0) - row.percentage) < 0.05,
    \`Finland fully declared share for \${row.leader} should converge to national share\`);
}

// 9e. Presidential snapshot save round-trip and legacy system default.
const finlandPresidentialSave = {
  country: 'FINLAND',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 4,
  countryData: {
    vals: finlandCountry.vals,
    pop: finlandCountry.pop,
    scale: finlandCountry.scale,
    headOfGovernmentTitle: finlandCountry.headOfGovernmentTitle ?? 'Prime Minister',
  },
  candidates: finlandCandidates.map((candidate, index) => ({
    id: candidate.id,
    party: candidate.party,
    name: candidate.name,
    colour: candidate.colour,
    vals: [...candidate.vals],
    is_player: index === 0,
  })),
  playerCandidate: {
    id: finlandCandidates[0].id,
    party: finlandCandidates[0].party,
    name: finlandCandidates[0].name,
    colour: finlandCandidates[0].colour,
    vals: [...finlandCandidates[0].vals],
    is_player: true,
  },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: fullResult,
  presidential: finlandRunoffFinal,
};
const finlandNormalized = normalizeGameState(finlandPresidentialSave);
assert(finlandNormalized, 'Finland presidential snapshot should normalize');
assert(finlandNormalized.campaignType === 'presidential',
  'Finland presidential campaign type should survive save normalization');
assert(finlandNormalized.electoralSystem?.mode === 'national-pr',
  'Finland presidential save must force national-pr');
assert(finlandNormalized.districtResults === undefined,
  'Finland presidential save must clear district results');
assert(finlandNormalized.presidential?.system === 'two-round',
  'Finland presidential system should round-trip');
assert(finlandNormalized.presidential?.runoff === true && finlandNormalized.presidential.secondRound,
  'Finland runoff round should round-trip');
assert(finlandNormalized.presidential?.winnerId === finlandRunoffFinal.winnerId,
  'Finland presidential winner should round-trip');
assert(finlandNormalized.presidential?.finalistIds?.length === 2,
  'Finland presidential finalist ids should round-trip');
assert(Object.keys(finlandNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 13,
  'Finland first-round vaalipiiri breakdown should round-trip');
assert(Object.keys(finlandNormalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 13,
  'Finland runoff vaalipiiri breakdown should round-trip');
assert(finlandNormalized.presidential?.firstRound.regions?.shares.helsinki !== undefined,
  'Finland snapshot should retain vaalipiiri shares keyed by district id');
assert(JSON.stringify(finlandNormalized.presidential?.firstRound.regions)
  === JSON.stringify(finlandRunoffFinal.firstRound.regions),
  'Finland first-round vaalipiiri shares should survive unchanged');
const legacyFinlandSave = structuredClone(finlandPresidentialSave);
delete legacyFinlandSave.presidential.system;
const legacyFinlandNormalized = normalizeGameState(legacyFinlandSave);
assert(legacyFinlandNormalized?.presidential?.system === 'two-round',
  'Legacy Finland presidential snapshots without system should default to two-round');

console.log('Finland district verification');
console.log(\`  \${config.districts.length} vaalipiirit · \${config.groups.length} D'Hondt groups · \${totalSeats} Eduskunta seats · no threshold\`);
console.log(\`  Official 2027 apportionment: Helsinki 23 · Uusimaa 37 · Varsinais-Suomi 18 · Häme 13 · Åland 1 · Lapland 6 (total 200, majority 101)\`);
console.log(\`  Full 200-seat fixture: \${ids.map(id => \`party \${id} \${fullResult.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log(\`  No-threshold fixture: 2.9% party wins \${lowResult.seatsByParty['5'] ?? 0} seats (Uusimaa \${uusimaaLow?.seats['5'] ?? 0})\`);
console.log('  Presidential: two-round national vote over the 13 vaalipiirit; strict >50% valid-vote rule, runoff and transfers, 13-step reveal, save round-trip.');
console.log('  Assertions passed: 13 districts/groups, 2027 apportionment, 200 seats, D’Hondt, no threshold, upright map, Atlas, presidential mode, save round-trip.');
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
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, FINLAND_VERIFY_ROOT: root },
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
