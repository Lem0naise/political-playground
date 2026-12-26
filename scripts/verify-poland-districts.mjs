#!/usr/bin/env node
// Deterministic verification for the POLAND Sejm district map, apportionment,
// D'Hondt allocation, nationwide 5%/8% thresholds and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Poland district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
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
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { setupPartyFromCandidate } from ${JSON.stringify(path.join(root, 'src/lib/setupParties.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const EXPECTED_SEATS = {
  'Legnica': 12, 'Wałbrzych': 8, 'Wrocław': 14, 'Bydgoszcz': 12, 'Toruń': 13,
  'Lublin': 15, 'Chełm': 12, 'Zielona Góra': 12, 'Łódź': 10, 'Piotrków Trybunalski': 9,
  'Sieradz': 12, 'Chrzanów': 8, 'Kraków': 14, 'Nowy Sącz': 10, 'Tarnów': 9,
  'Płock': 10, 'Radom': 9, 'Siedlce': 12, 'Warszawa I': 20, 'Warszawa II': 12,
  'Opole': 12, 'Krosno': 11, 'Rzeszów': 15, 'Białystok': 14, 'Gdańsk': 12,
  'Słupsk': 14, 'Bielsko-Biała': 9, 'Częstochowa': 7, 'Gliwice': 9, 'Rybnik': 9,
  'Katowice': 12, 'Sosnowiec': 9, 'Kielce': 16, 'Elbląg': 8, 'Olsztyn': 10,
  'Kalisz': 12, 'Konin': 9, 'Piła': 9, 'Poznań': 10, 'Koszalin': 8, 'Szczecin': 12,
};
const BLOC_IDS = [
  'catholic_conservative_ruralists',
  'liberal_urban_professionals',
  'sovereigntist_libertarians',
  'centrist_agrarians',
  'secular_progressive_youth',
];

// 1. Map, coverage, apportionment and metadata.
const config = getCountryDistricts('POLAND');
assert(config, 'POLAND is missing from src/data/districts.json');
assert(config.districts.length === 41, \`expected 41 okręgi, found \${config.districts.length}\`);
assert(config.groups.length === 41, \`expected 41 seat groups, found \${config.groups.length}\`);
assert(Object.keys(EXPECTED_SEATS).length === 41, 'reference seat table must cover 41 okręgi');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 460, 'reference seats must sum to 460');
assert(config.thresholds?.party === 5 && config.thresholds?.coalition === 8,
  \`expected 5% party / 8% coalition thresholds, found \${JSON.stringify(config.thresholds)}\`);

const districtIds = new Set();
const groupIds = new Set();
let totalSeats = 0;
for (const [index, district] of config.districts.entries()) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(district.name in EXPECTED_SEATS, \`unexpected okręg name \${district.name}\`);
  assert(district.id.startsWith(\`okreg-\${index + 1}-\`), \`district \${district.id} should encode okręg \${index + 1}\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 map\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    \`\${district.id} has no SVG path\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has no population weight\`);
  assert(typeof district.region === 'string' && district.region.length > 0, \`\${district.id} has no voivodeship\`);
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    \`\${district.id} must use all five Poland blocs with positive shares\`);
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), \`\${district.id} uses an unknown bloc\`);
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, \`\${district.id} bloc shares sum to \${blocSum}\`);
}
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    \`group \${group.id} must map exactly one okręg\`);
  assert(group.seats === EXPECTED_SEATS[group.name],
    \`\${group.name}: expected \${EXPECTED_SEATS[group.name]} seats, found \${group.seats}\`);
  assert(group.seats >= 7 && group.seats <= 20, \`\${group.name} seats outside 7-20 range\`);
  assert(group.allocation === 'd-hondt', \`\${group.name} should use D'Hondt\`);
  totalSeats += group.seats;
}
assert(totalSeats === 460, \`expected 460 seats, found \${totalSeats}\`);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');
assert(new Set(config.districts.map(district => district.region)).size === 16, 'expected 16 voivodeship regions');

// Modes, unit copy and source attribution.
assert(availableElectionModes('POLAND').includes('district-pr'), 'Sejm district-pr mode is not offered');
assert(availableElectionModes('POLAND').includes('national-pr'), 'national vote mode is not offered');
assert(!availableElectionModes('POLAND').includes('district-fptp'), 'Poland should not offer FPTP for the Sejm');
assert(!isNationalListMode('POLAND', 'district-pr'), 'Poland is 41 okręgi, not one national list');
assert(districtSeatCount('POLAND', 'district-pr') === 460, 'districtSeatCount should be 460');
assert(/Sejm/i.test(electionModeLabel('POLAND', 'district-pr')), 'mode label should mention the Sejm');
assert(/D.Hondt/.test(electionModeDescription('POLAND', 'district-pr')), 'mode description should mention D’Hondt');
assert(/5%/.test(electionModeDescription('POLAND', 'district-pr')) && /8%/.test(electionModeDescription('POLAND', 'district-pr')),
  'mode description should mention 5% and 8% thresholds');
assert(/231/.test(electionModeDescription('POLAND', 'district-pr')), 'mode description should mention 231-seat majority');
assert(/460/.test(modeSummary('POLAND', 'district-pr')) && /41/.test(modeSummary('POLAND', 'district-pr'))
  && /5%/.test(modeSummary('POLAND', 'district-pr')) && /8%/.test(modeSummary('POLAND', 'district-pr')),
  'mode summary should include 460 seats, 41 okręgi and 5%/8% thresholds');
assert(/PKW|Election Code/.test(config.source?.source ?? '') && /geoBoundaries/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and PKW/Election Code data');
assert(/Open Database|ODbL/.test(config.source?.license ?? ''), 'source licence should record ODbL');
assert(/2017|OSM|OpenStreetMap/.test(config.source?.note ?? '') || /2017|OSM|OpenStreetMap/.test(config.source?.source ?? ''),
  'provenance should note the 2017 OSM/geoBoundaries geometry');

// North must be at the top in SVG coordinates (lower y means further north).
const labelOf = name => config.districts.find(district => district.name === name)?.label ?? [0, 0];
assert(labelOf('Gdańsk')[1] < labelOf('Kraków')[1], 'Poland map is upside down: Gdańsk should be above Kraków');
assert(labelOf('Szczecin')[1] < labelOf('Rzeszów')[1], 'Poland map is upside down: Szczecin should be above Rzeszów');
assert(labelOf('Białystok')[1] < labelOf('Nowy Sącz')[1], 'Poland map is upside down: Białystok should be above Nowy Sącz');
assert(labelOf('Koszalin')[1] < labelOf('Tarnów')[1], 'Poland map is upside down: Koszalin should be above Tarnów');
assert(labelOf('Szczecin')[0] < labelOf('Białystok')[0], 'Poland map is mirrored: Szczecin should be west of Białystok');
assert(labelOf('Wrocław')[0] < labelOf('Lublin')[0], 'Poland map is mirrored: Wrocław should be west of Lublin');

// Reference highest-averages allocation for fixtures.
function referenceHighestAverages(votes, ids, seats, method = 'd-hondt') {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const won = result[String(id)];
      const divisor = method === 'd-hondt' ? won + 1 : 2 * won + 1;
      const q = (votes[String(id)] ?? 0) / divisor;
      if (q > bestQ || (q === bestQ && best !== undefined
        && (((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0))
          || (((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0)) && id < best)))) {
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

// 2. Full D'Hondt fixture: exact 5% party passes the threshold (edge case).
const fullVotes = { 1: 42000, 2: 28000, 3: 15000, 4: 10000, 5: 5000 };
const fullResult = allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids);
assert(fullResult.mode === 'district-pr', 'allocation mode mismatch');
assert(fullResult.totalSeats === 460, \`expected totalSeats 460, found \${fullResult.totalSeats}\`);
assert(fullResult.groups.length === 41, \`expected 41 group allocations, found \${fullResult.groups.length}\`);
const fullExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const [index, group] of config.groups.entries()) {
  const expected = referenceHighestAverages(fullVotes, ids, group.seats);
  const actualGroup = fullResult.groups.find(entry => entry.groupId === group.id);
  assert(actualGroup, \`missing group result \${group.id}\`);
  assert(sumSeats(actualGroup.seats) === group.seats, \`\${group.id} seat total mismatch\`);
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.id} party \${id}: expected \${expected[String(id)]} D'Hondt seats, found \${actualGroup.seats[String(id)] ?? 0}\`);
    fullExpected[String(id)] += expected[String(id)];
  }
  assert(actualGroup.seats && index < 41, 'group result missing');
}
for (const id of ids) {
  assert((fullResult.seatsByParty[String(id)] ?? 0) === fullExpected[String(id)],
    \`party \${id}: expected \${fullExpected[String(id)]} seats, found \${fullResult.seatsByParty[String(id)] ?? 0}\`);
}
assert((fullResult.seatsByParty['5'] ?? 0) > 0, 'party at exactly 5% must qualify');
assert(sumSeats(fullResult.seatsByParty) === 460, 'full fixture seat totals must sum to 460');
assert(JSON.stringify(fullResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniform(fullVotes), ids)),
  'allocation must be deterministic');

// D'Hondt must differ from Sainte-Laguë on a fixture that separates the methods.
const slGroup = { ...config.groups[0], seats: 7 };
const dHondtSeven = referenceHighestAverages({ 1: 42000, 2: 28000, 3: 15000, 4: 10000 }, [1, 2, 3, 4], 7, 'd-hondt');
const slSeven = referenceHighestAverages({ 1: 42000, 2: 28000, 3: 15000, 4: 10000 }, [1, 2, 3, 4], 7, 'sainte-lague');
assert(JSON.stringify(dHondtSeven) !== JSON.stringify(slSeven), 'fixture should separate D’Hondt from Sainte-Laguë');
assert(config.groups.some(group => group.allocation === 'd-hondt'), 'Poland groups should declare D’Hondt');

// 3. Below 5% party gets no seats even though 10% is above any natural district quota.
const belowVotes = { 1: 42100, 2: 28000, 3: 15000, 4: 10000, 5: 4900 };
const belowResult = allocateDistrictSeats('district-pr', config, uniform(belowVotes), ids);
assert((belowResult.seatsByParty['5'] ?? 0) === 0, 'party at 4.9% must win no seats');
const belowExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceHighestAverages(belowVotes, [1, 2, 3, 4], group.seats);
  for (const id of [1, 2, 3, 4]) belowExpected[String(id)] += expected[String(id)];
}
for (const id of [1, 2, 3, 4]) {
  assert((belowResult.seatsByParty[String(id)] ?? 0) === belowExpected[String(id)],
    \`below-threshold party 4/5 fixture: party \${id} seat mismatch\`);
}
assert(sumSeats(belowResult.seatsByParty) === 460, 'below-threshold fixture still allocates all 460 seats');

// 4. Coalition lists face the 8% threshold; identical tallies passed as plain
// party IDs use 5% (backwards-compatible numeric candidate input).
const coalitionBelowVotes = { 1: 42100, 2: 25000, 3: 24000, 4: 6000, 5: 2900 };
const coalitionMeta = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }, { id: 5 }];
const coalitionResult = allocateDistrictSeats('district-pr', config, uniform(coalitionBelowVotes), coalitionMeta);
assert((coalitionResult.seatsByParty['4'] ?? 0) === 0, 'coalition at 6% must fail the 8% threshold');
assert((coalitionResult.seatsByParty['5'] ?? 0) === 0, 'party at 2.9% must fail the 5% threshold');
const coalitionExpected = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const expected = referenceHighestAverages(coalitionBelowVotes, [1, 2, 3], group.seats);
  for (const id of [1, 2, 3]) coalitionExpected[String(id)] += expected[String(id)];
}
for (const id of [1, 2, 3]) {
  assert((coalitionResult.seatsByParty[String(id)] ?? 0) === coalitionExpected[String(id)],
    \`coalition-threshold fixture: party \${id} seat mismatch\`);
}
const numericOnly = allocateDistrictSeats('district-pr', config, uniform(coalitionBelowVotes), ids);
assert((numericOnly.seatsByParty['4'] ?? 0) > 0,
  'numeric candidate IDs should default to the 5% party threshold');
assert(JSON.stringify(coalitionResult.seatsByParty) !== JSON.stringify(numericOnly.seatsByParty),
  'coalition metadata must change the allocation outcome');

// Exact 8% coalition boundary passes; 7.9% fails.
const coalitionExact = allocateDistrictSeats('district-pr', config,
  uniform({ 1: 42000, 2: 28000, 3: 22000, 4: 8000 }),
  [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }]);
assert((coalitionExact.seatsByParty['4'] ?? 0) > 0, 'coalition at exactly 8% must qualify');
const coalitionShort = allocateDistrictSeats('district-pr', config,
  uniform({ 1: 42100, 2: 28000, 3: 22000, 4: 7900 }),
  [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }]);
assert((coalitionShort.seatsByParty['4'] ?? 0) === 0, 'coalition at 7.9% must fail');
assert(sumSeats(coalitionExact.seatsByParty) === 460 && sumSeats(coalitionShort.seatsByParty) === 460,
  'coalition fixtures must allocate all 460 seats');

// 5. Threshold is national: a party with 20% in one okręg but 1.46% nationally
// still wins no seats.
const concentrated = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { 1: 40000, 2: 30000, 3: 10000, 4: 20000 }
    : { 1: 49000, 2: 40000, 3: 10000, 4: 1000 },
}));
const concentratedResult = allocateDistrictSeats('district-pr', config, concentrated, [1, 2, 3, 4]);
assert((concentratedResult.seatsByParty['4'] ?? 0) === 0,
  'a party below 5% nationally must win no seats even with a 20% local result');
assert(sumSeats(concentratedResult.seatsByParty) === 460, 'national threshold fixture must total 460 seats');

// 6. Empty / zero-vote edge case: no crash, no invented seats, no negatives.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 460, 'configured chamber size should remain 460');

// 7. Mandate helpers use the threshold-filtered seats, not raw vote shares.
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
const seatShare = id => (fullResult.seatsByParty[String(id)] ?? 0) / 460 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, [partyName(1), partyName(2)]) - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(fixturePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
const topSeatParty = Object.entries(fullResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by threshold-filtered seat totals');

// 8. Atlas model reflects threshold seats, voivodeship aggregation and copy.
const atlasCandidates = ids.map(id => ({
  id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false, coalition: id === 4,
}));
const atlasState = {
  country: 'POLAND',
  countryData: { pop: 4100000, scale: 1, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: ids.map(id => ({
    candidate: atlasCandidates.find(candidate => candidate.id === id),
    votes: coalitionBelowVotes[id],
    percentage: coalitionBelowVotes[id] / 1000,
    seats: coalitionResult.seatsByParty[String(id)] ?? 0,
  })),
  districtResults: coalitionResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Poland district results');
assert(atlas.totalSeats === 460 && atlas.majoritySeats === 231, 'Atlas majority should be 231 of 460');
assert(atlas.districts.length === 41 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 41 okręgi');
assert(atlas.regions.length === 16, \`Atlas should group 41 okręgi into 16 voivodeships, found \${atlas.regions.length}\`);
assert(atlas.regions.every(region => region.totalSeats > 0), 'every voivodeship aggregate should have seats');
assert(atlas.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 460,
  'Atlas voivodeship seat totals should sum to 460');
assert((atlas.partyMap.get('4')?.seats ?? -1) === 0, 'Atlas should show zero seats for the below-threshold coalition');
assert(atlas.thresholdSummary && /5%/.test(atlas.thresholdSummary) && /8%/.test(atlas.thresholdSummary),
  \`Atlas threshold summary missing 5%/8%: \${atlas.thresholdSummary}\`);
assert(atlas.seatParties.every(party => party.seats > 0), 'Atlas seat parties should exclude zero-seat lists');

// 9. Save normalization keeps coalition flags and validates 41-group results.
const saveVotes = { 1: 50000, 2: 30000, 3: 20000 };
const saveResult = allocateDistrictSeats('district-pr', config, uniform(saveVotes), [1, 2, 3]);
const rawSave = {
  country: 'POLAND', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: {
    vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 },
    pop: 4100000, scale: 1, headOfGovernmentTitle: 'Prime Minister',
  },
  candidates: [
    { id: 1, party: 'Civic Coalition', name: 'Donald Tusk', colour: '#2563eb', vals: [0, 0, 0, 0, 0, 0, 0], coalition: true },
    { id: 2, party: 'Law and Justice', name: 'Karol Nawrocki', colour: '#5469a6', vals: [0, 0, 0, 0, 0, 0, 0], coalition: 'yes' },
    { id: 3, party: 'The Left', name: 'Magdalena Biejat', colour: '#dc2626', vals: [0, 0, 0, 0, 0, 0, 0] },
  ],
  playerCandidate: { id: 1, party: 'Civic Coalition', name: 'Donald Tusk', colour: '#2563eb', vals: [0, 0, 0, 0, 0, 0, 0] },
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: saveResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Poland district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Poland electoral mode must survive save normalization');
assert(normalized.districtResults?.totalSeats === 460 && normalized.districtResults?.groups.length === 41,
  'Poland district results should round-trip with 41 groups and 460 seats');
assert(normalized.candidates.find(candidate => candidate.id === 1)?.coalition === true,
  'coalition flag should survive save normalization');
assert(normalized.candidates.find(candidate => candidate.id === 2)?.coalition === undefined,
  'malformed coalition flag should be stripped during save normalization');
assert(setupPartyFromCandidate(normalized.candidates.find(candidate => candidate.id === 1)).coalition === true,
  'setupPartyFromCandidate should preserve the coalition flag');

console.log('Poland district verification');
console.log(\`  \${config.districts.length} okręgi · \${config.groups.length} D'Hondt groups · \${totalSeats} Sejm seats · 5% / 8% national thresholds\`);
console.log(\`  Full fixture (460 seats): \${ids.map(id => \`party \${id} \${fullResult.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log(\`  4.9% party fixture: party 5 excluded · total \${sumSeats(belowResult.seatsByParty)} seats\`);
console.log(\`  6% coalition fixture: coalition excluded, 6% party included · total \${sumSeats(coalitionResult.seatsByParty)} seats\`);
console.log('  Atlas: 16 voivodeships sum to 460; save round-trip preserves coalition flags and 41 groups.');
console.log('Assertions passed: 41 okręgi, 460 seats, D’Hondt, 5%/8% thresholds, edge cases, upright map.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poland-districts-'));
try {
  const entry = path.join(tempDir, 'verify-poland-districts.ts');
  const bundle = path.join(tempDir, 'verify-poland-districts.mjs');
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
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
