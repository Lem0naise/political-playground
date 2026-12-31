#!/usr/bin/env node
// Deterministic verification for the BELGIUM 11-province district map and
// 150-seat district-PR allocation (D’Hondt with a 5% district threshold,
// documented in docs/maps/belgium.md). Also guards against the modes falling
// back to all three generic modes and accidentally re-offering First Past the Post.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Belgium district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import { allocateDistrictSeats } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('BELGIUM');
assert(config, 'BELGIUM is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const knownBlocs = new Set((countries.BELGIUM?.blocs ?? []).map(bloc => bloc.id));
assert(knownBlocs.size === 5, 'BELGIUM country model should define 5 voter blocs');

// --- Data shape: 11 provinces/Brussels, 11 single-district PR groups, 150 seats. ---
assert(config.mapKind === 'admin', \`mapKind should be admin, found \${config.mapKind}\`);
assert(config.districts.length === 11, \`expected 11 districts, found \${config.districts.length}\`);
assert(config.groups.length === 11, \`expected 11 seat groups, found \${config.groups.length}\`);

const EXPECTED = {
  brussels: { name: 'Brussels', weight: 14, seats: 16 },
  antwerp: { name: 'Antwerp', weight: 22, seats: 24 },
  hainaut: { name: 'Hainaut', weight: 16, seats: 17 },
  limburg: { name: 'Limburg', weight: 10, seats: 12 },
  'li-ge': { name: 'Liège', weight: 13, seats: 14 },
  luxembourg: { name: 'Luxembourg', weight: 4, seats: 4 },
  namur: { name: 'Namur', weight: 6, seats: 7 },
  'east-flanders': { name: 'East Flanders', weight: 18, seats: 20 },
  'flemish-brabant': { name: 'Flemish Brabant', weight: 14, seats: 15 },
  'walloon-brabant': { name: 'Walloon Brabant', weight: 5, seats: 5 },
  'west-flanders': { name: 'West Flanders', weight: 14, seats: 16 },
};
assert(Object.keys(EXPECTED).length === 11, 'reference should list 11 Belgian districts');
assert(Object.values(EXPECTED).reduce((sum, entry) => sum + entry.seats, 0) === 150,
  'reference Belgian seats should sum to 150');
assert(Object.values(EXPECTED).reduce((sum, entry) => sum + entry.weight, 0) === 136,
  'reference Belgian weights should sum to 136');

const districtById = new Map();
let weightTotal = 0;
for (const district of config.districts) {
  const expected = EXPECTED[district.id];
  assert(expected, \`unexpected district id \${district.id}\`);
  assert(!districtById.has(district.id), \`duplicate district id \${district.id}\`);
  districtById.set(district.id, district);
  assert(district.name === expected.name, \`\${district.id} name changed: \${district.name}\`);
  assert(district.weight === expected.weight, \`\${district.id} weight changed: \${district.weight}\`);
  weightTotal += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    \`\${district.id} path must be a closed SVG path\`);
  const coords = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(coords.length >= 8 && coords.length % 2 === 0 && coords.every(Number.isFinite),
    \`\${district.id} path has malformed coordinates\`);
  for (let i = 0; i + 1 < coords.length; i += 2) {
    assert(coords[i] >= -1 && coords[i] <= 1001 && coords[i + 1] >= -1 && coords[i + 1] <= 701,
      \`\${district.id} path coordinate outside the 1000x700 map\`);
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(Number.isFinite)
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} has an invalid label anchor\`);
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5, \`\${district.id} should use all five Belgium blocs\`);
  for (const [blocId, share] of Object.entries(blocs)) {
    assert(knownBlocs.has(blocId), \`\${district.id} uses unknown bloc \${blocId}\`);
    assert(typeof share === 'number' && share > 0, \`\${district.id} has non-positive bloc share for \${blocId}\`);
  }
  const blocTotal = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocTotal - 1) < 0.0002, \`\${district.id} bloc shares sum to \${blocTotal}\`);
}
assert(weightTotal === 136, \`expected curated weights to total 136, found \${weightTotal}\`);
assert([...districtById.keys()].length === 11, 'should have exactly 11 distinct district ids');

// Map orientation: north is up (lower SVG y) and west is left (lower SVG x).
const label = id => districtById.get(id).label;
assert(label('antwerp')[1] < label('hainaut')[1], 'map orientation: Antwerp should be north of Hainaut');
assert(label('luxembourg')[1] > label('antwerp')[1], 'map orientation: Luxembourg should be south of Antwerp');
assert(label('west-flanders')[0] < label('limburg')[0], 'map orientation: West Flanders should be west of Limburg');

// Seat groups cover every district exactly once with the official seat table.
const groupById = new Map();
const covered = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  const expected = EXPECTED[group.id];
  assert(expected, \`unexpected seat group \${group.id}\`);
  assert(!groupById.has(group.id), \`duplicate seat group \${group.id}\`);
  groupById.set(group.id, group);
  assert(group.name === expected.name, \`\${group.id} group name changed: \${group.name}\`);
  assert(group.seats === expected.seats, \`\${group.id} seats changed: \${group.seats}\`);
  totalSeats += group.seats;
  assert(Array.isArray(group.districtIds) && group.districtIds.length === 1
    && group.districtIds[0] === group.id,
    \`\${group.id} should contain exactly its own district\`);
  assert(!covered.has(group.districtIds[0]), \`district \${group.districtIds[0]} belongs to multiple groups\`);
  covered.add(group.districtIds[0]);
  assert(group.allocation === 'd-hondt', \`\${group.id} should use D’Hondt allocation, found \${group.allocation}\`);
  assert(group.threshold === 5, \`\${group.id} should use a 5% district threshold, found \${group.threshold}\`);
  assert(group.firstDivisor === undefined, \`\${group.id} should not override D’Hondt with a first divisor\`);
}
assert(covered.size === 11 && [...covered].every(id => districtById.has(id)),
  'groups should cover all 11 districts exactly once');
assert(totalSeats === 150, \`Belgium seats should total 150, found \${totalSeats}\`);

// --- Declared modes and copy. ---
const modes = availableElectionModes('BELGIUM');
assert(JSON.stringify(modes) === JSON.stringify(['district-pr', 'national-pr']),
  \`Belgium should declare only district-pr and national-pr, found \${JSON.stringify(modes)}\`);
assert(!modes.includes('district-fptp'), 'Belgium must not offer First Past the Post');
assert(Array.isArray(config.modes) && config.modes.length === 2,
  'Belgium must declare explicit modes instead of falling back to the generic three');
assert(config.modeInfo && config.modeInfo['district-pr'], 'Belgium needs modeInfo for district-pr');
assert(!isNationalListMode('BELGIUM', 'district-pr'),
  'Belgium district PR should use 11 district groups, not a single national list');
assert(districtSeatCount('BELGIUM', 'district-pr') === 150, 'districtSeatCount should be 150');
assert(districtSeatCount('BELGIUM', 'national-pr') === 0, 'national-pr has no district seats');
assert(/Belgian Chamber|Belgium/i.test(electionModeLabel('BELGIUM', 'district-pr')),
  'mode label should identify the Belgian Chamber');
assert(/district PR/i.test(electionModeLabel('BELGIUM', 'district-pr')),
  'mode label should describe district PR');
const description = electionModeDescription('BELGIUM', 'district-pr');
assert(/150/.test(description) && /11/.test(description), 'mode description should mention 150 seats and 11 districts');
assert(/D.Hondt/.test(electionModeLabel('BELGIUM', 'district-pr')),
  'mode label should mention the D’Hondt allocation');
assert(!/Sainte-Lagu/.test(description), 'mode description should no longer describe the legacy Sainte-Laguë approximation');
assert(/D.Hondt/.test(description), 'mode description should state the D’Hondt allocation rule');
assert(/5%/.test(description), 'mode description should state the 5% district threshold');
assert(/76 seats/.test(description), 'mode description should mention the 76-seat majority');
assert(/not|approximation/i.test(description), 'mode description should mark the game approximation honestly');
const summary = modeSummary('BELGIUM', 'district-pr');
assert(/150 seats/.test(summary) && /11 districts/.test(summary) && /76/.test(summary),
  \`mode summary incomplete: \${summary}\`);
assert(/D.Hondt/.test(summary), 'mode summary should mention D’Hondt');
assert(/5% threshold/.test(summary), 'mode summary should mention the 5% threshold');
assert(!/Sainte-Lagu/.test(summary), 'mode summary should not mention the legacy Sainte-Laguë rule');
assert(/geoBoundaries/.test(config.source?.source ?? ''), 'source attribution should credit geoBoundaries');
assert(/BEL\\/ADM2/.test(config.source?.url ?? ''), 'source URL should point to geoBoundaries BEL ADM2');
assert(/administrative|approximate|curated/i.test(config.source?.license ?? '') || config.mapKind === 'admin',
  'provenance should identify the administrative/curated map');

// --- Independent reference D’Hondt allocation (divisors 1, 2, 3, …) with an
// optional district threshold percentage (0–100, inclusive). ---
function referenceDHondt(votes, ids, seats, threshold = 0) {
  const allocation = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[id] ?? 0), 0);
  const positive = ids.filter(id => (votes[id] ?? 0) > 0);
  const eligible = threshold > 0 && total > 0
    ? positive.filter(id => ((votes[id] ?? 0) / total) * 100 >= threshold - 1e-12)
    : positive;
  const candidates = eligible.length ? eligible : positive;
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of candidates) {
      const v = votes[id] ?? 0;
      const won = allocation[String(id)];
      const q = v / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[id] ?? 0) > (votes[best] ?? 0)
          || ((votes[id] ?? 0) === (votes[best] ?? 0) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    allocation[String(best)] += 1;
  }
  return allocation;
}

function uniformTallies(votes) {
  return config.districts.map(district => ({ districtId: district.id, votes }));
}

const IDS = [1, 2, 3];
const uniformVotes = { 1: 62, 2: 24, 3: 14 };
const result = allocateDistrictSeats('district-pr', config, uniformTallies(uniformVotes), IDS);
assert(result.mode === 'district-pr', 'allocation mode mismatch');
assert(result.totalSeats === 150, \`expected totalSeats 150, found \${result.totalSeats}\`);
assert(result.districts.length === 11 && result.groups.length === 11, 'result should carry 11 districts and 11 groups');
const expectedTotals = { 1: 0, 2: 0, 3: 0 };
let groupSeatSum = 0;
for (const group of config.groups) {
  const groupResult = result.groups.find(entry => entry.groupId === group.id);
  assert(groupResult, \`missing result group \${group.id}\`);
  const ref = referenceDHondt(uniformVotes, IDS, group.seats, 5);
  for (const id of IDS) {
    assert((groupResult.seats[String(id)] ?? 0) === ref[String(id)],
      \`\${group.id}: party \${id} expected \${ref[String(id)]} seats, found \${groupResult.seats[String(id)] ?? 0}\`);
    expectedTotals[id] += ref[String(id)];
  }
  const groupSum = Object.values(groupResult.seats).reduce((sum, count) => sum + count, 0);
  assert(groupSum === group.seats, \`\${group.id} should allocate \${group.seats} seats, got \${groupSum}\`);
  groupSeatSum += groupSum;
}
assert(groupSeatSum === 150, \`group seat sum should be 150, got \${groupSeatSum}\`);
for (const id of IDS) {
  assert((result.seatsByParty[String(id)] ?? 0) === expectedTotals[id],
    \`party \${id} total expected \${expectedTotals[id]}, found \${result.seatsByParty[String(id)] ?? 0}\`);
}
assert((result.seatsByParty['1'] ?? 0) + (result.seatsByParty['2'] ?? 0) + (result.seatsByParty['3'] ?? 0) === 150,
  'party seat totals should sum to 150');

// D'Hondt must differ from the legacy Sainte-Laguë allocation on the same fixture.
const sainteLagueConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, allocation: 'sainte-lague' })),
};
const sainteLagueResult = allocateDistrictSeats('district-pr', sainteLagueConfig, uniformTallies(uniformVotes), IDS);
assert(JSON.stringify(result.seatsByParty) !== JSON.stringify(sainteLagueResult.seatsByParty),
  'Belgium D’Hondt should differ from legacy Sainte-Laguë on the uniform fixture');
assert((result.seatsByParty['1'] ?? 0) > (sainteLagueResult.seatsByParty['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë');

// --- 5% district threshold boundary: exactly 5.0% is included, 4.9% is excluded. ---
const BOUNDARY_IDS = [1, 2, 3, 4, 5];
const boundaryVotes = { 1: 450, 2: 300, 3: 151, 4: 50, 5: 49 }; // total 1000: party 4 = 5.0%, party 5 = 4.9%
const boundaryTallies = uniformTallies(boundaryVotes);
const boundaryResult = allocateDistrictSeats('district-pr', config, boundaryTallies, BOUNDARY_IDS);
assert((boundaryResult.seatsByParty['4'] ?? 0) > 0,
  'party at exactly 5.0% of district votes should remain eligible for seats');
assert((boundaryResult.seatsByParty['5'] ?? 0) === 0,
  'party below 5% of district votes must win no seats');
for (const group of config.groups) {
  const groupResult = boundaryResult.groups.find(entry => entry.groupId === group.id);
  assert(groupResult, \`missing boundary result group \${group.id}\`);
  const ref = referenceDHondt(boundaryVotes, BOUNDARY_IDS, group.seats, 5);
  for (const id of BOUNDARY_IDS) {
    assert((groupResult.seats[String(id)] ?? 0) === ref[String(id)],
      \`\${group.id}: boundary party \${id} expected \${ref[String(id)]} seats, found \${groupResult.seats[String(id)] ?? 0}\`);
  }
}
// Without the threshold the 4.9% party would win seats (proving the filter is active).
const thresholdlessConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, threshold: undefined })),
};
const thresholdlessResult = allocateDistrictSeats('district-pr', thresholdlessConfig, boundaryTallies, BOUNDARY_IDS);
assert((thresholdlessResult.seatsByParty['5'] ?? 0) > 0,
  'without the 5% threshold the 4.9% party should win seats');

// Local variation: a party that only stands strongly in one district wins only that district's seats.
const brusselsOnly = uniformTallies({ 1: 50, 2: 30, 3: 20 }).map(tally =>
  tally.districtId === 'brussels' ? tally : { districtId: tally.districtId, votes: { 1: 50, 2: 30, 3: 0 } });
const localResult = allocateDistrictSeats('district-pr', config, brusselsOnly, IDS);
assert((localResult.seatsByParty['3'] ?? 0) > 0, 'party 3 should win seats in Brussels where it has votes');
assert((localResult.seatsByParty['3'] ?? 0) <= 16, 'party 3 cannot win more than Brussels\\' 16 seats');
assert(localResult.totalSeats === 150, 'local fixture should still allocate 150 seats');

// Zero votes: no seats awarded, chamber metadata stays 150.
const empty = allocateDistrictSeats('district-pr', config, config.districts.map(district => ({ districtId: district.id, votes: {} })), IDS);
assert(empty.totalSeats === 150, 'zero-vote result should report 150 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');

// Single-party contest fills all 150 seats.
const single = allocateDistrictSeats('district-pr', config, uniformTallies({ 1: 100 }), [1]);
assert((single.seatsByParty['1'] ?? 0) === 150, 'single-party contest should fill all 150 seats');

// --- Save normalization round-trip, corruption rejection and retired FPTP fallback. ---
const candidates = [1, 2, 3].map(id => ({
  id, party: 'Party ' + id, name: 'Leader ' + id, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
}));
const countryData = {
  vals: { prog_cons: 10, nat_glob: -5, env_eco: 20, soc_cap: 15, pac_mil: 5, auth_ana: 0, rel_sec: 5 },
  pop: 11700, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const savePolls = [1, 2, 3].map((id, index) => ({
  candidate: candidates[index],
  votes: [5000, 3000, 2000][index],
  percentage: [50, 30, 20][index],
}));
const tallyMap = new Map(uniformTallies(uniformVotes).map(tally => [tally.districtId, tally]));
const districtEntries = config.districts.map(district => ({
  districtId: district.id,
  votes: tallyMap.get(district.id).votes,
  winners: [1],
  seats: {},
  squeezed: [],
  race: [],
}));
const rawSave = {
  country: 'BELGIUM', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults: savePolls,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: districtEntries,
    groups: result.groups,
    seatsByParty: result.seatsByParty,
    totalSeats: 150,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Belgium district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Belgium district-pr should survive save normalization');
assert(normalized.districtResults?.totalSeats === 150, 'Belgium 150-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 11, 'Belgium 11 districts should survive save normalization');
assert(normalized.districtResults?.groups.length === 11, 'Belgium 11 groups should survive save normalization');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(result.seatsByParty),
  'Belgium seat totals should round-trip');

const badTotal = structuredClone(rawSave);
badTotal.districtResults.totalSeats = 149;
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'Belgium result with a wrong chamber total must be dropped');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups = badGroup.districtResults.groups.map((group, index) =>
  index === 0 ? { ...group, seats: { ...group.seats, 1: (group.seats['1'] ?? 0) + 1 } } : group);
assert(normalizeGameState(badGroup)?.districtResults === undefined,
  'Belgium result with an inconsistent group seat total must be dropped');

const oldFptpSave = structuredClone(rawSave);
oldFptpSave.electoralSystem = { mode: 'district-fptp' };
oldFptpSave.districtResults = {
  mode: 'district-fptp',
  districts: districtEntries.map(entry => ({ ...entry, winners: [1], seats: { 1: 1 } })),
  groups: [],
  seatsByParty: { 1: 11 },
  totalSeats: 11,
};
const fallback = normalizeGameState(oldFptpSave);
assert(fallback?.electoralSystem?.mode === 'national-pr',
  'retired Belgium FPTP saves should fall back to national vote share');
assert(fallback.districtResults === undefined, 'retired Belgium FPTP results should be dropped');

// --- Atlas model: 11 local districts and 11 single-district PR groups, 150 seats / 76 majority. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for Belgium district results');
assert(atlas.totalSeats === 150 && atlas.majoritySeats === 76, 'Atlas should show 150 seats and a 76-seat majority');
assert(atlas.districts.length === 11, 'Atlas should show 11 districts');
for (const district of atlas.districts) {
  assert(district.hasResult, \`Atlas district \${district.id} should have a result\`);
  assert(district.groupThreshold === 5, \`Atlas district \${district.id} should expose the 5% district threshold\`);
}
assert(atlas.config.groups.every(group => group.allocation === 'd-hondt' && group.threshold === 5),
  'Atlas config should keep D’Hondt allocation and the 5% threshold');

console.log('Belgium district verification');
console.log(\`  \${config.districts.length} districts · \${config.groups.length} groups · \${totalSeats} seats · district-pr + national-pr\`);
console.log(\`  Modes: \${modes.join(', ')} · label: \${electionModeLabel('BELGIUM', 'district-pr')}\`);
console.log('  Fixtures: uniform 150-seat D’Hondt split, 5% threshold boundary (4.9% excluded / 5.0% included), D’Hondt vs Sainte-Laguë, Brussels-only party, zero votes, single-party sweep');
console.log('  Save round-trip, corruption rejection, retired FPTP fallback and Atlas totals passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'belgium-districts-'));
try {
  const entry = path.join(tempDir, 'verify-belgium-districts.ts');
  const bundle = path.join(tempDir, 'verify-belgium-districts.mjs');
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
