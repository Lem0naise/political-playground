#!/usr/bin/env node
// Deterministic verification for the Japan House of Representatives map,
// 289 district FPTP + 176 PR block parallel mixed-member system, and save flow.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Japan district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import {
  allocateDistrictSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Statutory PR block seats (Public Offices Election Act, Schedule 2, 2022
// revision in force for the 2024 general election) and single-member counts.
const BLOCKS = {
  Hokkaido: { pr: 8, smd: 12 },
  Tohoku: { pr: 12, smd: 21 },
  'North Kanto': { pr: 19, smd: 33 },
  'South Kanto': { pr: 23, smd: 36 },
  Tokyo: { pr: 19, smd: 30 },
  'Hokuriku-Shinetsu': { pr: 10, smd: 18 },
  Tokai: { pr: 21, smd: 33 },
  Kinki: { pr: 28, smd: 45 },
  Chugoku: { pr: 10, smd: 17 },
  Shikoku: { pr: 6, smd: 10 },
  Kyushu: { pr: 20, smd: 34 },
};
const PREFECTURES = [
  'Hokkaido', 'Aomori', 'Iwate', 'Miyagi', 'Akita', 'Yamagata', 'Fukushima',
  'Ibaraki', 'Tochigi', 'Gunma', 'Saitama', 'Chiba', 'Tokyo', 'Kanagawa',
  'Niigata', 'Toyama', 'Ishikawa', 'Fukui', 'Yamanashi', 'Nagano', 'Gifu',
  'Shizuoka', 'Aichi', 'Mie', 'Shiga', 'Kyoto', 'Osaka', 'Hyogo', 'Nara',
  'Wakayama', 'Tottori', 'Shimane', 'Okayama', 'Hiroshima', 'Yamaguchi',
  'Tokushima', 'Kagawa', 'Ehime', 'Kochi', 'Fukuoka', 'Saga', 'Nagasaki',
  'Kumamoto', 'Oita', 'Miyazaki', 'Kagoshima', 'Okinawa',
];
const COUNTRY_BLOCS = new Set([
  'conservative_establishment', 'urban_pragmatists', 'pacifist_progressives',
  'neoliberal_reformists', 'komeito_buddhists',
]);

const config = getCountryDistricts('JAPAN');
assert(config, 'JAPAN is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'Japan should use official 2022 district boundaries');
assert(config.districts.length === 289, \`expected 289 single-member districts, found \${config.districts.length}\`);
assert(config.groups.length === 11, \`expected 11 PR blocks, found \${config.groups.length}\`);
assert(Object.keys(BLOCKS).length === 11, 'reference must cover 11 blocks');
assert(Object.values(BLOCKS).reduce((sum, b) => sum + b.pr, 0) === 176, 'reference PR seats must sum to 176');
assert(Object.values(BLOCKS).reduce((sum, b) => sum + b.smd, 0) === 289, 'reference SMD seats must sum to 289');

const districtIds = new Set();
const prefectures = new Set();
const smdByBlock = Object.fromEntries(Object.keys(BLOCKS).map(name => [name, 0]));
let totalWeight = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(typeof district.name === 'string' && district.name.length > 2, \`\${district.id} has no name\`);
  assert(PREFECTURES.includes(district.nation), \`\${district.id} unknown prefecture \${district.nation}\`);
  prefectures.add(district.nation);
  assert(district.region in BLOCKS, \`\${district.id} unknown PR block \${district.region}\`);
  smdByBlock[district.region] += 1;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20, \`\${district.id} has no SVG path\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label outside 1000x700 canvas\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid population weight\`);
  totalWeight += district.weight;
  const blocIds = Object.keys(district.blocs ?? {});
  assert(blocIds.length === COUNTRY_BLOCS.size, \`\${district.id} should list all 5 Japanese blocs\`);
  let blocSum = 0;
  for (const [id, value] of Object.entries(district.blocs ?? {})) {
    assert(COUNTRY_BLOCS.has(id), \`\${district.id} uses unknown bloc \${id}\`);
    assert(Number.isFinite(value) && value > 0, \`\${district.id} has non-positive bloc \${id}\`);
    blocSum += value;
  }
  assert(Math.abs(blocSum - 1) < 0.01, \`\${district.id} bloc shares sum to \${blocSum}\`);
}
assert(prefectures.size === 47, \`expected all 47 prefectures, found \${prefectures.size}\`);
for (const prefecture of PREFECTURES) assert(prefectures.has(prefecture), \`missing prefecture \${prefecture}\`);
assert(totalWeight > 100000000, \`unexpectedly small population weight sum \${totalWeight}\`);

const groupIds = new Set();
const coveredDistricts = new Set();
let prSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.name in BLOCKS, \`unexpected block \${group.name}\`);
  assert(group.seats === BLOCKS[group.name].pr, \`\${group.name}: expected \${BLOCKS[group.name].pr} PR seats, found \${group.seats}\`);
  assert(group.allocation === 'd-hondt', \`\${group.name} should use D’Hondt\`);
  assert(Array.isArray(group.districtIds) && group.districtIds.length === BLOCKS[group.name].smd,
    \`\${group.name}: expected \${BLOCKS[group.name].smd} member districts, found \${group.districtIds?.length}\`);
  for (const id of group.districtIds) {
    assert(districtIds.has(id), \`\${group.name} references unknown district \${id}\`);
    assert(!coveredDistricts.has(id), \`district \${id} belongs to multiple blocks\`);
    coveredDistricts.add(id);
    const district = config.districts.find(entry => entry.id === id);
    assert(district.region === group.name, \`district \${id} region should match group \${group.name}\`);
  }
  prSeats += group.seats;
}
assert(prSeats === 176, \`PR seats total \${prSeats}, expected 176\`);
assert(coveredDistricts.size === 289 && config.districts.every(d => coveredDistricts.has(d.id)), 'every district must belong to exactly one PR block');
for (const [name, counts] of Object.entries(BLOCKS)) {
  assert(smdByBlock[name] === counts.smd, \`\${name}: expected \${counts.smd} districts, found \${smdByBlock[name]}\`);
}

assert(availableElectionModes('JAPAN').includes('parallel-mixed'), 'parallel-mixed mode is not offered');
assert(availableElectionModes('JAPAN').includes('national-pr'), 'national-pr mode is not offered');
assert(!availableElectionModes('JAPAN').includes('district-pr'), 'Japan should not offer standalone district-pr');
assert(!isNationalListMode('JAPAN', 'parallel-mixed'), 'Japan is not a national-list PR system');
assert(isDistrictMode('parallel-mixed'), 'parallel-mixed must count as a district mode');
assert(districtSeatCount('JAPAN', 'parallel-mixed') === 465, \`districtSeatCount should be 465, got \${districtSeatCount('JAPAN', 'parallel-mixed')}\`);
assert(electionModeLabel('JAPAN', 'parallel-mixed') === 'Parallel mixed-member', 'Japan mode label override missing');
assert(/D.Hondt/.test(electionModeDescription('JAPAN', 'parallel-mixed')), 'description should mention D’Hondt');
assert(/parallel, not compensatory/.test(electionModeDescription('JAPAN', 'parallel-mixed')), 'description should state parallel not compensatory');
assert(/233/.test(electionModeDescription('JAPAN', 'parallel-mixed')), 'description should state the 233-seat majority');
assert(/465 seats/.test(modeSummary('JAPAN', 'parallel-mixed')), 'mode summary should mention 465 seats');
assert(/289 district FPTP/.test(modeSummary('JAPAN', 'parallel-mixed')), 'mode summary should mention 289 district FPTP');
assert(/176 PR/.test(modeSummary('JAPAN', 'parallel-mixed')), 'mode summary should mention 176 PR');
assert(/Sankei/.test(config.source?.source ?? '') && /gtfs-gis/.test(config.source?.source ?? ''),
  'source attribution should credit the map and census data sources');
assert(/2026/.test(config.source?.note ?? ''), 'source note should mention the enacted 2026 reform');

// North must be up in SVG coordinates (lower y = further north).
const label = name => config.districts.find(d => d.name === name)?.label;
assert(label('Hokkaido 1')[1] < label('Okinawa 1')[1], 'Japan map is upside down: Hokkaido should be above Okinawa');
assert(label('Aomori 1')[1] < label('Tokyo 1')[1], 'Japan map is upside down: Aomori should be above Tokyo');
assert(label('Iwate 1')[1] < label('Osaka 1')[1], 'Japan map is upside down: Iwate should be above Osaka');
assert(label('Tokyo 1')[1] < label('Kagoshima 1')[1], 'Japan map is upside down: Tokyo should be above Kagoshima');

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

const ids = [1, 2, 3, 4];
const uniform = { 1: 40000, 2: 30000, 3: 20000, 4: 10000 };
const tallies = config.districts.map(district => ({
  districtId: district.id,
  votes: Object.fromEntries(ids.map(id => [String(id), uniform[id]])),
}));
const result = allocateDistrictSeats('parallel-mixed', config, tallies, ids);
assert(result.mode === 'parallel-mixed', 'allocation mode mismatch');
assert(result.totalSeats === 465, \`expected totalSeats 465, found \${result.totalSeats}\`);
assert(result.districts.length === 289, \`expected 289 district results, found \${result.districts.length}\`);
assert(result.groups.length === 11, \`expected 11 PR block results, found \${result.groups.length}\`);
const smdTotal = result.districts.reduce((sum, d) => sum + Object.values(d.seats).reduce((s, n) => s + n, 0), 0);
const prTotal = result.groups.reduce((sum, g) => sum + Object.values(g.seats).reduce((s, n) => s + n, 0), 0);
assert(smdTotal === 289, \`district tier should award 289 seats, found \${smdTotal}\`);
assert(prTotal === 176, \`PR tier should award 176 seats, found \${prTotal}\`);
const seatSum = Object.values(result.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(seatSum === 465, \`combined seats sum to \${seatSum}, expected 465\`);
assert(result.seatsByParty['1'] === 289 + result.groups.reduce((sum, g) => sum + (g.seats['1'] ?? 0), 0),
  'parallel seats must add district and PR seats without compensation');
for (const group of result.groups) {
  const def = config.groups.find(entry => entry.id === group.groupId);
  const expected = referenceDHondt(group.votes, ids, def.seats);
  for (const id of ids) {
    assert((group.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.groupId} party \${id}: expected \${expected[String(id)]} PR seats, found \${group.seats[String(id)] ?? 0}\`);
  }
  assert(Object.values(group.seats).reduce((sum, count) => sum + count, 0) === def.seats,
    \`\${group.groupId} PR seat total mismatch\`);
}
// Every uniform district is won by party 1 in SMD, and party 1 also leads PR.
assert(result.districts.every(d => d.winners[0] === 1 && d.seats['1'] === 1), 'uniform fixture should elect party 1 in every district');

// Small parallel config: party 1 sweeps both districts; 2 PR seats split 1-1
// by D'Hondt. Parallel result is 3-1, not a compensatory 2-2.
const smallConfig = {
  mapKind: 'synthetic',
  modes: ['parallel-mixed'],
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] },
  ],
  groups: [{ id: 'block', name: 'Block', districtIds: ['a', 'b'], seats: 2, allocation: 'd-hondt' }],
};
const small = allocateDistrictSeats('parallel-mixed', smallConfig, [
  { districtId: 'a', votes: { 1: 60, 2: 40 } },
  { districtId: 'b', votes: { 1: 60, 2: 40 } },
], [1, 2]);
assert(small.totalSeats === 4, 'small parallel config should total 4 seats');
assert(small.seatsByParty['1'] === 3 && small.seatsByParty['2'] === 1,
  \`parallel non-compensatory fixture expected 3-1, got \${JSON.stringify(small.seatsByParty)}\`);

// Zero-vote districts award no FPTP seat and zero-vote blocks allocate no PR seats.
const zero = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id, votes: {},
})), ids);
assert(Object.values(zero.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'zero-vote parallel election must award no seats');
assert(zero.totalSeats === 465, 'zero-vote parallel election still reports a 465-seat chamber');
assert(zero.districts.every(d => d.winners.length === 0), 'zero-vote districts should have no winner');

// Save normalization round-trip for parallel-mixed results.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'JAPAN', phase: 'campaign', totalPolls: 10, currentPoll: 10, countryData,
  candidates: [
    candidate(1, 'Alpha', { is_player: true }),
    candidate(2, 'Beta'),
    candidate(3, 'Gamma'),
    candidate(4, 'Delta'),
  ],
  playerCandidate: candidate(1, 'Alpha', { is_player: true }),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: result,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Japan parallel-mixed save should normalize');
assert(normalized.electoralSystem?.mode === 'parallel-mixed', 'parallel-mixed mode must survive save normalization');
assert(normalized.districtResults?.mode === 'parallel-mixed', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 465, 'save districtResults totalSeats should be 465');
assert(normalized.districtResults?.districts.length === 289, 'save should keep 289 district results');
assert(normalized.districtResults?.groups.length === 11, 'save should keep 11 PR group results');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(result.seatsByParty),
  'save should preserve seat totals');

const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...wrongTotal.districtResults, totalSeats: 434 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  'parallel-mixed save with 434 total must be rejected while the 465-seat system is active');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = missingGroup.districtResults.groups.slice(0, 10);
assert(normalizeGameState(missingGroup)?.districtResults === undefined,
  'parallel-mixed save missing a PR block must be rejected');
const badPartySum = structuredClone(rawSave);
badPartySum.districtResults.seatsByParty = { 1: 464 };
assert(normalizeGameState(badPartySum)?.districtResults === undefined,
  'parallel-mixed save with inconsistent seatsByParty total must be rejected');

// Atlas model: 11 PR-block regions, 47 prefecture nations, 465 total seats.
const state = normalized;
state.pollResults = state.candidates.map((c, index) => ({
  candidate: c, votes: 300 - index * 50, percentage: (4 - index) / 10 * 100,
  seats: result.seatsByParty[String(c.id)] ?? 0,
}));
state.initialPollResults = Object.fromEntries(state.pollResults.map(r => [r.candidate.party, r.percentage]));
state.previousPollResults = { ...state.initialPollResults };
const model = buildAtlasModel(state);
assert(model, 'Atlas model should build for Japan parallel-mixed results');
assert(model.isParallelMixed && model.isFptp && !model.nationalList, 'Atlas flags should identify parallel mixed-member');
assert(model.totalSeats === 465 && model.majoritySeats === 233, \`Atlas majority should be 233 of 465, got \${model.majoritySeats} of \${model.totalSeats}\`);
assert(model.regions.length === 11, \`Atlas should expose 11 PR-block regions, found \${model.regions.length}\`);
assert(model.nations.length === 47, \`Atlas should expose 47 prefectures, found \${model.nations.length}\`);
const regionSeatTotal = model.regions.reduce((sum, region) => sum + region.totalSeats, 0);
assert(regionSeatTotal === 465, \`PR-block regions should total 465 seats, found \${regionSeatTotal}\`);
const hokkaido = model.regions.find(region => region.name === 'Hokkaido');
assert(hokkaido && hokkaido.totalSeats === 20, \`Hokkaido block should total 20 seats (12 SMD + 8 PR), found \${hokkaido?.totalSeats}\`);
const hokkaidoPr = referenceDHondt(uniform, ids, 8);
assert(hokkaido.seats['1'] === 12 + hokkaidoPr['1'],
  \`Hokkaido party 1 should have 12 SMD + \${hokkaidoPr['1']} PR seats, found \${hokkaido.seats['1']}\`);
const tokyoDistrict = model.districtMap.get('jp-13-01');
const tokyoPrTotal = Object.values(tokyoDistrict?.groupSeats ?? {}).reduce((sum, count) => sum + count, 0);
assert(tokyoDistrict && tokyoDistrict.winnerId === '1' && tokyoPrTotal === 19,
  \`Tokyo district should show its FPTP winner and 19-seat PR block allocation, found \${tokyoPrTotal}\`);

console.log('Japan district verification');
console.log(\`  \${config.districts.length} single-member districts · \${config.groups.length} PR blocks · \${prSeats} PR seats · 465 total\`);
console.log(\`  Uniform fixture: 289 district FPTP seats + 176 D’Hondt PR seats = \${seatSum} seats; party 1 \${result.seatsByParty['1']} seats\`);
console.log('  Small parallel non-compensatory fixture: 3-1 (not 2-2)');
console.log('  Save round-trip and Atlas model (11 blocks / 47 prefectures / 465 seats) passed.');
console.log('Assertions passed: 289+176=465, 11 statutory blocks, D’Hondt PR, parallel seats, upright map, save/Atlas plumbing.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'japan-districts-'));
try {
  const entry = path.join(tempDir, 'verify-japan-districts.ts');
  const bundle = path.join(tempDir, 'verify-japan-districts.mjs');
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
