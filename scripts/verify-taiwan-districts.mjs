#!/usr/bin/env node
// Deterministic verification for Taiwan's Legislative Yuan map:
// 73 regional FPTP constituencies + 2 indigenous 3-seat SNTV constituencies
// + 34 national party-list PR seats (Hare quota / largest remainder, 5%),
// 113 seats total, plus Atlas, reveal, and save round-trip checks.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Taiwan district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
  allocationMethodLabel,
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
import { buildAtlasModel, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const COUNTRY_BLOCS = new Set([
  'pan_green_sovereigntists', 'pan_blue_traditionalists', 'pragmatic_youth',
  'deep_green_radicals', 'local_patronage_factions',
]);
const COUNTY_SEATS = {
  'Taipei City': 8, 'New Taipei City': 12, 'Taoyuan City': 6, 'Taichung City': 8,
  'Tainan City': 6, 'Kaohsiung City': 8, 'Keelung City': 1, 'Hsinchu City': 1,
  'Chiayi City': 1, 'Hsinchu County': 2, 'Miaoli County': 2, 'Changhua County': 4,
  'Nantou County': 2, 'Yunlin County': 2, 'Chiayi County': 2, 'Pingtung County': 2,
  'Yilan County': 1, 'Hualien County': 1, 'Taitung County': 1, 'Penghu County': 1,
  'Kinmen County': 1, 'Lienchiang County': 1,
};

const config = getCountryDistricts('TAIWAN');
assert(config, 'TAIWAN is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'Taiwan should use official village-dissolved constituency boundaries');
assert(config.districts.length === 75, \`expected 75 districts, found \${config.districts.length}\`);
assert(config.groups.length === 1, \`expected 1 national party-list group, found \${config.groups.length}\`);

const fp = config.districts.filter(d => d.method !== 'sntv');
const sntv = config.districts.filter(d => d.method === 'sntv');
assert(fp.length === 73, \`expected 73 regional FPTP districts, found \${fp.length}\`);
assert(sntv.length === 2, \`expected 2 indigenous SNTV districts, found \${sntv.length}\`);
assert(sntv.every(d => d.seats === 3 && d.kind?.includes('SNTV')), 'indigenous districts must be 3-seat SNTV');
assert(fp.every(d => (d.seats ?? 1) === 1), 'regional districts must be single-member');
const totalDistrictSeats = config.districts.reduce((sum, d) => sum + (d.seats ?? 1), 0);
assert(totalDistrictSeats === 79, \`district tier should be 73 + 6 = 79 seats, found \${totalDistrictSeats}\`);
const group = config.groups[0];
assert(group.id === 'taiwan-national-list', 'unexpected national group id');
assert(group.seats === 34, \`PR group should have 34 seats, found \${group.seats}\`);
assert(group.allocation === 'hare-largest-remainder', 'PR allocation must be Hare quota / largest remainder');
assert(group.threshold === 5, 'PR threshold must be 5%');
assert(group.districtIds.length === 75 && new Set(group.districtIds).size === 75,
  'national group must cover all 75 districts exactly once');
const allIds = new Set(config.districts.map(d => d.id));
assert(group.districtIds.every(id => allIds.has(id)), 'national group references unknown districts');
const totalSeats = totalDistrictSeats + group.seats;
assert(totalSeats === 113, \`expected 113 seats, found \${totalSeats}\`);
assert(73 + 6 + 34 === 113 && fp.length + 6 + 34 === 113 && totalDistrictSeats + group.seats === 113,
  'seat composition mismatch');

// Apportionment by county/city (2020 redistricting, in force for 2024 and 2028 unless the 2027 review changes it).
const byRegion = new Map();
for (const d of config.districts) {
  assert(d.nation === 'Taiwan', \`\${d.id} nation should be Taiwan\`);
  if (d.region) byRegion.set(d.region, (byRegion.get(d.region) ?? 0) + 1);
}
assert(byRegion.size === 22, \`expected 22 county/city regions, found \${byRegion.size}\`);
for (const [county, seats] of Object.entries(COUNTY_SEATS)) {
  assert(byRegion.get(county) === seats, \`\${county}: expected \${seats} districts, found \${byRegion.get(county)}\`);
}
assert(config.districts.filter(d => !d.region).length === 2, 'only the 2 indigenous districts are outside county/city regions');

// Weights and data provenance match the aggregated 2024 CEC stats file.
const stats = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'scripts/data/taiwan-2024-legislative.json'), 'utf8'));
const statsTotals = [
  ...Object.values(stats.regional).map(s => s.total),
  stats.indigenous.plains.total,
  stats.indigenous.mountain.total,
].sort((a, b) => a - b);
const districtWeights = config.districts.map(d => d.weight).sort((a, b) => a - b);
assert(JSON.stringify(statsTotals) === JSON.stringify(districtWeights),
  'district weights must equal 2024 valid votes from the CEC stats file');
const weightSum = config.districts.reduce((sum, d) => sum + d.weight, 0);
assert(weightSum === 13627057, \`weights should sum to 13627057, found \${weightSum}\`);
assert(config.districts.every(d => Number.isFinite(d.weight) && d.weight > 0), 'weights must be positive');

// Blocs: known IDs, positive, sum to 1; weighted national mix matches country blocs.
const countries = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/countries.json'), 'utf8'));
const countryBlocs = countries.TAIWAN.blocs;
assert(JSON.stringify(new Set(countryBlocs.map(b => b.id))) === JSON.stringify(COUNTRY_BLOCS),
  'TAIWAN country blocs changed');
const countryWeights = Object.fromEntries(countryBlocs.map(b => [b.id, b.weight]));
const mix = Object.fromEntries([...COUNTRY_BLOCS].map(id => [id, 0]));
const labelIds = new Set();
for (const d of config.districts) {
  assert(!labelIds.has(d.id), \`duplicate district id \${d.id}\`);
  labelIds.add(d.id);
  assert(typeof d.name === 'string' && d.name.length > 2, \`\${d.id} has no name\`);
  assert(typeof d.path === 'string' && d.path.startsWith('M') && d.path.endsWith('Z') && d.path.length > 100,
    \`\${d.id} has an invalid path\`);
  assert(/^[MLZ0-9 .-]+$/.test(d.path), \`\${d.id} path uses unsupported commands\`);
  assert(Array.isArray(d.label) && Number.isFinite(d.label[0]) && Number.isFinite(d.label[1]), \`\${d.id} has no label\`);
  assert(d.label[0] >= 0 && d.label[0] <= 1000 && d.label[1] >= 0 && d.label[1] <= 700,
    \`\${d.id} label outside 1000x700 canvas\`);
  const nums = d.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(nums.length >= 6 && nums.length % 2 === 0, \`\${d.id} has malformed path coordinates\`);
  const xs = nums.filter((_, i) => i % 2 === 0);
  const ys = nums.filter((_, i) => i % 2 === 1);
  assert(Math.min(...xs) >= 0 && Math.max(...xs) <= 1000 && Math.min(...ys) >= 0 && Math.max(...ys) <= 700,
    \`\${d.id} path outside 1000x700 viewBox\`);
  const blocIds = Object.keys(d.blocs ?? {});
  assert(blocIds.length === COUNTRY_BLOCS.size, \`\${d.id} must list all 5 Taiwan blocs\`);
  let blocSum = 0;
  for (const [id, value] of Object.entries(d.blocs)) {
    assert(COUNTRY_BLOCS.has(id), \`\${d.id} uses unknown bloc \${id}\`);
    assert(Number.isFinite(value) && value > 0, \`\${d.id} has non-positive bloc \${id}\`);
    blocSum += value;
    mix[id] += (value * d.weight) / weightSum;
  }
  assert(Math.abs(blocSum - 1) < 0.001, \`\${d.id} bloc shares sum to \${blocSum}\`);
}
for (const [id, expected] of Object.entries(countryWeights)) {
  assert(Math.abs(mix[id] - expected) < 0.01,
    \`weighted national bloc mix for \${id} is \${mix[id].toFixed(4)}, expected \${expected}\`);
}

// Map orientation: north up, east right; outlying counties and indigenous insets on the right.
const label = name => config.districts.find(d => d.name === name)?.label;
assert(label('Taipei City 1')[1] < label('Kaohsiung City 1')[1], 'map is upside down: Taipei should be above Kaohsiung');
assert(label('Keelung City')[1] < label('Tainan City 1')[1], 'map is upside down: Keelung should be above Tainan');
assert(label('Yilan County')[1] < label('Hualien County')[1], 'map is upside down: Yilan should be above Hualien');
assert(label('Hualien County')[1] < label('Taitung County')[1], 'map is upside down: Hualien should be above Taitung');
assert(label('Penghu County')[0] < label('Kaohsiung City 1')[0], 'Penghu should be west (left) of Kaohsiung');
assert(label('Hualien County')[0] < label('Taitung County')[0] || label('Taitung County')[0] > label('Chiayi County 1')[0],
  'eastern counties should be to the right of the western plain');
assert(label('Kinmen County')[0] > 750 && label('Lienchiang County')[0] > 750,
  'Kinmen and Lienchiang insets should sit in the right-hand column');
assert(label('Kinmen County')[1] < label('Lienchiang County')[1], 'Kinmen inset should sit above Lienchiang');
assert(label('Plains indigenous')[1] < label('Mountain indigenous')[1], 'indigenous inset panels should be stacked');
assert(label('Plains indigenous')[0] > 750 && label('Mountain indigenous')[0] > 750,
  'indigenous inset panels should sit in the right-hand column');
const mainLabels = config.districts.filter(d => d.method !== 'sntv' && d.region !== 'Kinmen County' && d.region !== 'Lienchiang County');
assert(mainLabels.every(d => d.label[0] < 700), 'main island/Penghu districts should stay in the main panel');

// Source and current-law metadata.
assert(/taiwan-atlas/.test(config.source?.source ?? '') && /MIT/.test(config.source?.license ?? ''),
  'source must credit taiwan-atlas and MIT geometry licence');
assert(/Ministry of the Interior/.test(config.source?.source ?? '') && /CEC|taiwanvotes/.test(config.source?.source ?? ''),
  'source should credit MoI boundaries and CEC/votes data');
assert(/2027/.test(config.source?.note ?? '') && /2028/.test(config.source?.note ?? ''),
  'source note should mention the 2027 review / 2028 election');
assert(/Hare|largest remainder/i.test(config.source?.note ?? '') || /Hare|largest remainder/i.test(config.modeInfo?.['parallel-mixed']?.description ?? ''),
  'mode copy should explain Hare quota / largest remainder');

// Modes and copy.
assert(availableElectionModes('TAIWAN').includes('parallel-mixed'), 'parallel-mixed mode is not offered');
assert(availableElectionModes('TAIWAN').includes('national-pr'), 'national-pr mode is not offered');
assert(!availableElectionModes('TAIWAN').includes('district-fptp'), 'Taiwan must not offer a separate FPTP mode');
assert(!isNationalListMode('TAIWAN', 'parallel-mixed'), 'Taiwan is not a district-pr national-list mode');
assert(isDistrictMode('parallel-mixed'), 'parallel-mixed must count as a district mode');
assert(districtSeatCount('TAIWAN', 'parallel-mixed') === 113, \`districtSeatCount should be 113, got \${districtSeatCount('TAIWAN', 'parallel-mixed')}\`);
assert(electionModeLabel('TAIWAN', 'parallel-mixed') === 'Legislative Yuan parallel mixed', 'Taiwan mode label override missing');
const desc = electionModeDescription('TAIWAN', 'parallel-mixed');
assert(/73 regional single-member/.test(desc) && /single non-transferable vote/.test(desc), 'description should explain FPTP + SNTV');
assert(/Hare quota/.test(desc) && /largest remainders/.test(desc), 'description should explain Hare quota / largest remainder');
assert(/5%/.test(desc) && /parallel, not compensatory/.test(desc) && /57 seats/.test(desc),
  'description should state 5% threshold, parallel non-compensatory, 57 majority');
const summary = modeSummary('TAIWAN', 'parallel-mixed');
assert(/113 seats/.test(summary) && /73 regional FPTP/.test(summary) && /6 indigenous SNTV/.test(summary)
  && /34 national PR/.test(summary) && /5% threshold/.test(summary), \`mode summary inaccurate: \${summary}\`);
assert(allocationMethodLabel('hare-largest-remainder') === 'Hare quota · largest remainder', 'allocation method label wrong');

function referenceHareLargest(votes, ids, seats, thresholdPercent = 0) {
  const totalAll = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const eligible = ids.filter(id => {
    const v = votes[String(id)] ?? 0;
    if (v <= 0) return false;
    if (thresholdPercent > 0 && v * 100 < thresholdPercent * totalAll - 1e-9) return false;
    return true;
  });
  const out = Object.fromEntries(ids.map(id => [String(id), 0]));
  if (!eligible.length || seats <= 0) return out;
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (total <= 0) return out;
  const quota = total / seats;
  const rows = eligible.map(id => {
    const v = votes[String(id)] ?? 0;
    const exact = v / quota;
    const base = Math.min(seats, Math.floor(exact + 1e-9));
    return { id, base, remainder: exact - base, votes: v };
  });
  let assigned = 0;
  for (const row of rows) { out[String(row.id)] = row.base; assigned += row.base; }
  rows.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let remaining = seats - assigned;
  let index = 0;
  while (remaining > 0) {
    const row = rows[index % rows.length];
    out[String(row.id)] += 1;
    remaining -= 1;
    index += 1;
  }
  return out;
}

const ids = [1, 2, 3, 4]; // 1 DPP, 2 KMT, 3 TPP, 4 NPP-like minor list
const uniform = { 1: 40000, 2: 30000, 3: 20000, 4: 10000 };
const tallies = config.districts.map(d => ({ districtId: d.id, votes: { ...uniform } }));
const result = allocateDistrictSeats('parallel-mixed', config, tallies, ids);
assert(result.mode === 'parallel-mixed', 'allocation mode mismatch');
assert(result.totalSeats === 113, \`expected totalSeats 113, found \${result.totalSeats}\`);
assert(result.districts.length === 75, \`expected 75 district results, found \${result.districts.length}\`);
assert(result.groups.length === 1, \`expected 1 PR group result, found \${result.groups.length}\`);
const districtSeatTotal = result.districts.reduce((sum, r) =>
  sum + Object.values(r.seats).reduce((s, n) => s + n, 0), 0);
const prSeatTotal = result.groups.reduce((sum, g) =>
  sum + Object.values(g.seats).reduce((s, n) => s + n, 0), 0);
assert(districtSeatTotal === 79, \`district tier should award 79 seats, found \${districtSeatTotal}\`);
assert(prSeatTotal === 34, \`PR tier should award 34 seats, found \${prSeatTotal}\`);
const seatSum = Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0);
assert(seatSum === 113, \`combined seats sum to \${seatSum}, expected 113\`);
const fpResults = result.districts.filter(r => r.districtId !== 'tw-plains-indigenous' && r.districtId !== 'tw-mountain-indigenous');
assert(fpResults.every(r => r.winners.length === 1 && r.winners[0] === 1 && r.seats['1'] === 1 && r.seats['2'] === undefined),
  'uniform fixture: party 1 should win all 73 FPTP districts');
const sntvResults = result.districts.filter(r => r.districtId === 'tw-plains-indigenous' || r.districtId === 'tw-mountain-indigenous');
for (const r of sntvResults) {
  assert(JSON.stringify(r.winners) === JSON.stringify([1, 2, 3]), \`SNTV top-3 winner mismatch in \${r.districtId}: \${JSON.stringify(r.winners)}\`);
  assert(r.seats['1'] === 1 && r.seats['2'] === 1 && r.seats['3'] === 1 && r.seats['4'] === undefined,
    'SNTV winners should each win exactly one seat');
  assert(r.squeezed.length === 0, 'SNTV districts must not use FPTP tactical squeeze');
}
const prGroup = result.groups[0];
const groupVotes = prGroup.votes;
const expectedPr = referenceHareLargest(groupVotes, ids, 34, 5);
for (const id of ids) {
  assert((prGroup.seats[String(id)] ?? 0) === expectedPr[String(id)],
    \`PR party \${id}: expected \${expectedPr[String(id)]} seats, found \${prGroup.seats[String(id)] ?? 0}\`);
}
assert((result.seatsByParty['1'] ?? 0) === 73 + 2 + (prGroup.seats['1'] ?? 0),
  'parallel mixed seats must add district and PR seats with no compensation');
assert((result.seatsByParty['2'] ?? 0) === 2 + (prGroup.seats['2'] ?? 0), 'party 2 district + PR seats mismatch');
assert((result.seatsByParty['3'] ?? 0) === 2 + (prGroup.seats['3'] ?? 0), 'party 3 district + PR seats mismatch');

// SNTV edge cases: order by votes, ties by lower ID, no sell-out to top-two squeeze, zero-vote guard.
const sntvOrder = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id,
  votes: d.id === 'tw-plains-indigenous' ? { 1: 10, 2: 30, 3: 20, 4: 40 } : { ...uniform },
})), ids);
const sntvTop = sntvOrder.districts.find(r => r.districtId === 'tw-plains-indigenous');
assert(JSON.stringify(sntvTop.winners) === JSON.stringify([4, 2, 3]), \`SNTV should elect top 3 by votes, got \${JSON.stringify(sntvTop.winners)}\`);
assert(sntvTop.seats['4'] === 1 && sntvTop.seats['1'] === undefined, 'SNTV seat assignment mismatch');
assert(sntvTop.votes['1'] === 10 && sntvTop.votes['4'] === 40, 'SNTV votes must not be tactically squeezed');
const sntvTie = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id,
  votes: d.id === 'tw-mountain-indigenous' ? { 1: 50, 2: 50, 3: 50, 4: 50 } : { ...uniform },
})), ids);
const sntvTieResult = sntvTie.districts.find(r => r.districtId === 'tw-mountain-indigenous');
assert(JSON.stringify(sntvTieResult.winners) === JSON.stringify([1, 2, 3]), 'SNTV tie should break by candidate ID');
const sntvPartial = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id,
  votes: d.id === 'tw-plains-indigenous' ? { 1: 100, 2: 0, 3: 0, 4: 0 } : { ...uniform },
})), ids);
const sntvPartialResult = sntvPartial.districts.find(r => r.districtId === 'tw-plains-indigenous');
assert(JSON.stringify(sntvPartialResult.winners) === JSON.stringify([1]) && sntvPartialResult.seats['1'] === 1
  && Object.keys(sntvPartialResult.seats).length === 1, 'zero-vote candidates must not win SNTV seats');

// Real 2024 party-list shares: DPP/KMT/TPP/others (NPP below 5%) => 13/13/8/0.
const shares2024 = { 1: 4982062, 2: 4764576, 3: 3040615, 4: 353412 };
const total2024 = 13776736;
const real2024 = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id,
  votes: Object.fromEntries(ids.map(id => [String(id), d.weight * shares2024[id] / total2024])),
})), ids);
const pr2024 = real2024.groups[0];
assert((pr2024.seats['1'] ?? 0) === 13 && (pr2024.seats['2'] ?? 0) === 13
  && (pr2024.seats['3'] ?? 0) === 8 && (pr2024.seats['4'] ?? 0) === 0,
  \`2024 reference PR seats should be 13/13/8/0, got \${JSON.stringify(pr2024.seats)}\`);
const expected2024 = referenceHareLargest(pr2024.votes, ids, 34, 5);
for (const id of ids) assert((pr2024.seats[String(id)] ?? 0) === expected2024[String(id)], '2024 PR reference mismatch');

// Threshold boundary and below-threshold exclusion with a synthetic 34-seat Hare list.
const synthConfig = {
  mapKind: 'synthetic',
  modes: ['parallel-mixed'],
  districts: [{ id: 'a', name: 'A', weight: 1, nation: 'Test', blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0] }],
  groups: [{ id: 'list', name: 'List', districtIds: ['a'], seats: 34, allocation: 'hare-largest-remainder', threshold: 5 }],
};
const exactBoundary = allocateDistrictSeats('parallel-mixed', synthConfig, [{
  districtId: 'a', votes: { 1: 450, 2: 300, 3: 200, 4: 50 },
}], ids);
const expectedExact = referenceHareLargest({ 1: 450, 2: 300, 3: 200, 4: 50 }, ids, 34, 5);
for (const id of ids) {
  assert((exactBoundary.groups[0].seats[String(id)] ?? 0) === expectedExact[String(id)],
    \`exactly 5% must qualify; party \${id} mismatch\`);
}
assert(exactBoundary.groups[0].seats['4'] === 2, \`exactly 5% list should win 2 seats, got \${exactBoundary.groups[0].seats['4']}\`);
const belowBoundary = allocateDistrictSeats('parallel-mixed', synthConfig, [{
  districtId: 'a', votes: { 1: 451, 2: 300, 3: 200, 4: 49 },
}], ids);
const expectedBelow = referenceHareLargest({ 1: 451, 2: 300, 3: 200, 4: 49 }, ids, 34, 5);
for (const id of ids) {
  assert((belowBoundary.groups[0].seats[String(id)] ?? 0) === expectedBelow[String(id)],
    \`below 5% list must be excluded (votes also out of denominator); party \${id} mismatch\`);
}
assert((belowBoundary.groups[0].seats['4'] ?? 0) === 0, '4.9% list must win no seats');
assert(belowBoundary.groups[0].seats['1'] === 16 && belowBoundary.groups[0].seats['2'] === 11
  && belowBoundary.groups[0].seats['3'] === 7, \`expected 16/11/7 after excluding 4.9% list, got \${JSON.stringify(belowBoundary.groups[0].seats)}\`);

// Zero-vote guards: no district seats and no PR seats, chamber size still reported.
const zero = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id, votes: {},
})), ids);
assert(Object.values(zero.seatsByParty).reduce((sum, n) => sum + n, 0) === 0, 'zero-vote election must award no seats');
assert(zero.totalSeats === 113, 'zero-vote election still reports a 113-seat chamber');
assert(zero.districts.every(d => d.winners.length === 0), 'zero-vote districts should have no winner');
assert(zero.groups[0] && Object.keys(zero.groups[0].seats).length === 0, 'zero-vote PR group should award no seats');
const zeroSynth = allocateDistrictSeats('parallel-mixed', synthConfig, [{ districtId: 'a', votes: {} }], ids);
assert(Object.keys(zeroSynth.groups[0].seats).length === 0, 'zero-vote synthetic PR group must be empty');
const zeroSntv = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id,
  votes: d.id === 'tw-plains-indigenous' ? { 1: 5, 2: 0, 3: 0, 4: 0 } : { ...uniform },
})), ids);
assert(zeroSntv.districts.find(r => r.districtId === 'tw-plains-indigenous').seats['1'] === 1,
  'sanity: positive candidate wins when others have zero');

// Save normalization round-trip and corruption rejection.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'President' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'TAIWAN', phase: 'campaign', totalPolls: 10, currentPoll: 10, countryData,
  candidates: [
    candidate(1, 'Democratic Progressive Party', { is_player: true }),
    candidate(2, 'Kuomintang'),
    candidate(3, "Taiwan People's Party"),
    candidate(4, 'New Power Party'),
  ],
  playerCandidate: candidate(1, 'Democratic Progressive Party', { is_player: true }),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: result,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Taiwan parallel-mixed save should normalize');
assert(normalized.electoralSystem?.mode === 'parallel-mixed', 'parallel-mixed mode must survive save normalization');
assert(normalized.districtResults?.mode === 'parallel-mixed', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 113, 'save districtResults totalSeats should be 113');
assert(normalized.districtResults?.districts.length === 75, 'save should keep 75 district results');
assert(normalized.districtResults?.groups.length === 1, 'save should keep 1 national PR group result');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(result.seatsByParty),
  'save should preserve seat totals');

const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...wrongTotal.districtResults, totalSeats: 112 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined, 'save with 112 total seats must be rejected');
const wrongGroupSeats = structuredClone(rawSave);
wrongGroupSeats.districtResults.groups = wrongGroupSeats.districtResults.groups.map(g => ({ ...g, seats: { 1: 33 } }));
assert(normalizeGameState(wrongGroupSeats)?.districtResults === undefined, 'save with 33 PR seats must be rejected');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = [];
assert(normalizeGameState(missingGroup)?.districtResults === undefined, 'save missing national PR group must be rejected');
const badPartySum = structuredClone(rawSave);
badPartySum.districtResults.seatsByParty = { 1: 112 };
assert(normalizeGameState(badPartySum)?.districtResults === undefined, 'save with inconsistent seatsByParty total must be rejected');
const badSntvOverflow = structuredClone(rawSave);
badSntvOverflow.districtResults.districts = badSntvOverflow.districtResults.districts.map(d =>
  d.districtId === 'tw-plains-indigenous'
    ? { ...d, winners: [1, 2, 3, 4], seats: { 1: 1, 2: 1, 3: 1, 4: 1 } }
    : d);
assert(normalizeGameState(badSntvOverflow)?.districtResults === undefined, 'SNTV district with 4 winners must be rejected');
const badSntvMultiSeat = structuredClone(rawSave);
badSntvMultiSeat.districtResults.districts = badSntvMultiSeat.districtResults.districts.map(d =>
  d.districtId === 'tw-mountain-indigenous'
    ? { ...d, winners: [1], seats: { 1: 2 } }
    : d);
assert(normalizeGameState(badSntvMultiSeat)?.districtResults === undefined, 'SNTV winner with 2 seats must be rejected');
const badFptpTwoWinners = structuredClone(rawSave);
badFptpTwoWinners.districtResults.districts = badFptpTwoWinners.districtResults.districts.map(d =>
  d.districtId === 'tw-taipei-1'
    ? { ...d, winners: [1, 2], seats: { 1: 1, 2: 1 } }
    : d);
assert(normalizeGameState(badFptpTwoWinners)?.districtResults === undefined, 'single-member district with 2 winners must be rejected');

// Previous election and sitting parliament shapes accept the mode.
const withPrev = structuredClone(rawSave);
withPrev.previousElection = {
  seatsByParty: {
    'Democratic Progressive Party': 51, Kuomintang: 52, "Taiwan People's Party": 8,
    'New Power Party': 1, Independent: 1,
  },
  parties: ['Democratic Progressive Party', 'Kuomintang', "Taiwan People's Party", 'New Power Party', 'Independent'],
  mode: 'parallel-mixed', term: 11,
};
withPrev.sittingParliament = {
  seatsByParty: {
    'Democratic Progressive Party': 51, Kuomintang: 52, "Taiwan People's Party": 8,
    'New Power Party': 1, Independent: 1,
  },
  parties: ['Democratic Progressive Party', 'Kuomintang', "Taiwan People's Party", 'New Power Party', 'Independent'],
  totalSeats: 113, mode: 'parallel-mixed', term: 11,
};
const normalizedPrev = normalizeGameState(withPrev);
assert(normalizedPrev?.previousElection?.mode === 'parallel-mixed', 'previousElection must accept parallel-mixed');
assert(normalizedPrev?.previousElection?.term === 11, 'previousElection term should survive');
assert(normalizedPrev?.sittingParliament?.mode === 'parallel-mixed' && normalizedPrev.sittingParliament.totalSeats === 113,
  'sittingParliament must accept parallel-mixed 113 seats');

// Atlas model: 113 seats, 57 majority, 75 districts, 22 counties/cities, 34 national PR.
const state = normalized;
state.pollResults = state.candidates.map((c, index) => ({
  candidate: c, votes: 400 - index * 80, percentage: (4 - index) / 10 * 100,
  seats: result.seatsByParty[String(c.id)] ?? 0,
}));
state.initialPollResults = Object.fromEntries(state.pollResults.map(r => [r.candidate.party, r.percentage]));
state.previousPollResults = { ...state.initialPollResults };
const model = buildAtlasModel(state);
assert(model, 'Atlas model should build for Taiwan parallel-mixed results');
assert(model.isParallelMixed && model.isFptp && !model.nationalList, 'Atlas flags should identify parallel mixed-member');
assert(model.hasSntv && model.prNationalList, 'Atlas should flag SNTV districts and national party-list PR');
assert(model.totalSeats === 113 && model.majoritySeats === 57,
  \`Atlas majority should be 57 of 113, got \${model.majoritySeats} of \${model.totalSeats}\`);
assert(model.districts.length === 75, \`Atlas should expose 75 districts, found \${model.districts.length}\`);
assert(model.regions.length === 22, \`Atlas should expose 22 county/city regions, found \${model.regions.length}\`);
assert(model.unitWords.district.one === 'constituency' && model.unitWords.district.many === 'constituencies',
  'Taiwan district unit words should be constituency/constituencies');
assert(model.unitWords.region.one === 'county or city' && model.unitWords.region.many === 'counties and cities',
  'Taiwan region unit words should be county or city / counties and cities');
assert(model.countryTitle === 'Taiwan', 'country title should be Taiwan');
assert(winnerModeNoun(model) === 'elected member', 'winner mode noun for SNTV Taiwan should be elected member');
assert(/5%/.test(model.thresholdSummary ?? ''), \`threshold summary should mention 5%: \${model.thresholdSummary}\`);
const regionTotal = model.regions.reduce((sum, r) => sum + r.totalSeats, 0);
assert(regionTotal === 73, \`county/city regions should total 73 geographic seats, found \${regionTotal}\`);
const regionByName = new Map(model.regions.map(r => [r.name, r]));
assert(regionByName.get('Taipei City')?.totalSeats === 8, 'Taipei City region should total 8 seats');
assert(regionByName.get('New Taipei City')?.totalSeats === 12, 'New Taipei City region should total 12 seats');
assert(regionByName.get('Hsinchu County')?.totalSeats === 2, 'Hsinchu County region should total 2 seats');
assert(regionByName.get('Tainan City')?.totalSeats === 6, 'Tainan City region should total 6 seats');
assert(regionByName.get('Kaohsiung City')?.totalSeats === 8, 'Kaohsiung City region should total 8 seats');
assert(regionByName.get('Pingtung County')?.totalSeats === 2, 'Pingtung County region should total 2 seats');
assert(regionByName.get('Kinmen County')?.totalSeats === 1, 'Kinmen County region should total 1 seat');
assert(regionByName.get('Lienchiang County')?.totalSeats === 1, 'Lienchiang County region should total 1 seat');
// No region aggregate may swallow the 34-seat national party-list allocation.
assert(model.regions.every(r => r.totalSeats <= 12), 'no county/city region should include the national PR seats');
const taipeiRegionSeats = Object.values(regionByName.get('Taipei City')?.seats ?? {}).reduce((a, b) => a + b, 0);
assert(taipeiRegionSeats === 8, 'Taipei City region seats should sum to 8');
const groupTotal = model.result.groups.reduce((sum, g) => sum + Object.values(g.seats).reduce((a, b) => a + b, 0), 0);
assert(groupTotal === 34, \`PR group result should total 34 seats, found \${groupTotal}\`);
const partySeatsTotal = model.seatParties.reduce((sum, p) => sum + p.seats, 0);
assert(partySeatsTotal === 113, \`Atlas party seats should sum to 113, found \${partySeatsTotal}\`);
const plains = model.districtMap.get('tw-plains-indigenous');
assert(plains?.method === 'sntv' && plains.seatsAtStake === 3 && plains.winnerIds.length === 3
  && Object.values(plains.winnerSeatCounts).reduce((a, b) => a + b, 0) === 3,
  'Atlas SNTV district should expose 3 seated winners and 3 seats');
assert(Object.values(plains.groupSeats ?? {}).reduce((a, b) => a + b, 0) === 34,
  'district detail should expose the 34-seat national party-list allocation');
assert(model.districtMap.get('tw-taipei-1')?.method === 'fptp'
  && model.districtMap.get('tw-taipei-1')?.winnerId === '1', 'Taipei 1 should be an FPTP district won by party 1');

// Declaration Night reveal: 75 district steps + 1 national PR wave, 113 seats total.
const plan = buildAtlasRevealPlan(model);
assert(plan, 'reveal plan should build');
assert(plan.steps.length === 76, \`expected 75 district steps + 1 PR wave, found \${plan.steps.length}\`);
assert(plan.totalSeats === 113, \`reveal totalSeats should be 113, found \${plan.totalSeats}\`);
assert(plan.districtOrder.length === 75 && new Set(plan.districtOrder).size === 75,
  'reveal should declare 75 unique districts');
const revealSeatSum = plan.steps.reduce((sum, step) => sum + step.seatsCount, 0);
assert(revealSeatSum === 113, \`reveal steps should award 113 seats, found \${revealSeatSum}\`);
const sntvSteps = plan.steps.filter(step => step.id === 'tw-plains-indigenous' || step.id === 'tw-mountain-indigenous');
assert(sntvSteps.length === 2 && sntvSteps.every(step => step.seatsCount === 3 && step.districtIds.length === 1),
  'SNTV districts should declare all 3 seats together');
const prStep = plan.steps.find(step => step.id === 'pr:taiwan-national-list');
assert(prStep && prStep.seatsCount === 34 && prStep.districtIds.length === 0,
  'national PR wave should award 34 seats without re-declaring districts');

console.log('Taiwan district verification');
console.log(\`  \${config.districts.length} districts (73 regional FPTP + 2 indigenous 3-seat SNTV) · 34 national PR · 113 seats\`);
console.log(\`  Uniform fixture: 79 district seats + 34 Hare/5% PR seats = \${seatSum} seats; party 1 \${result.seatsByParty['1']} seats\`);
console.log(\`  2024 party-list shares reference: DPP \${pr2024.seats['1']} / KMT \${pr2024.seats['2']} / TPP \${pr2024.seats['3']} / minor \${pr2024.seats['4'] ?? 0}\`);
console.log('  Threshold edge fixtures: exact 5% qualifies; 4.9% excluded with its votes out of the quota denominator.');
console.log('  Save round-trip, corruption rejection, Atlas (22 regions / 73 local seats / 34 PR) and 76-step reveal passed.');
console.log('Assertions passed: 113 seats, 73 FPTP + 2x3 SNTV + 34 Hare PR, 5% threshold, upright map, save/Atlas/reveal plumbing.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taiwan-districts-'));
try {
  const entry = path.join(tempDir, 'verify-taiwan-districts.ts');
  const bundle = path.join(tempDir, 'verify-taiwan-districts.mjs');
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
