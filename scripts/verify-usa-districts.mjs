#!/usr/bin/env node
// Deterministic verification for the USA state map and House seat apportionment.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`USA district verification failed: ${message}`);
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
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 2020 Census apportionment (435 voting seats; DC and territories excluded).
const APPORTIONMENT_2020 = {
  Alabama: 7, Alaska: 1, Arizona: 9, Arkansas: 4, California: 52, Colorado: 8,
  Connecticut: 5, Delaware: 1, Florida: 28, Georgia: 14, Hawaii: 2, Idaho: 2,
  Illinois: 17, Indiana: 9, Iowa: 4, Kansas: 4, Kentucky: 6, Louisiana: 6,
  Maine: 2, Maryland: 8, Massachusetts: 9, Michigan: 13, Minnesota: 8,
  Mississippi: 4, Missouri: 8, Montana: 2, Nebraska: 3, Nevada: 4,
  'New Hampshire': 2, 'New Jersey': 12, 'New Mexico': 3, 'New York': 26,
  'North Carolina': 14, 'North Dakota': 1, Ohio: 15, Oklahoma: 5, Oregon: 6,
  Pennsylvania: 17, 'Rhode Island': 2, 'South Carolina': 7, 'South Dakota': 1,
  Tennessee: 9, Texas: 38, Utah: 4, Vermont: 1, Virginia: 11, Washington: 10,
  'West Virginia': 2, Wisconsin: 8, Wyoming: 1,
};
const EXCLUDED = ['District of Columbia', 'Puerto Rico', 'Guam', 'American Samoa', 'United States Virgin Islands', 'Northern Mariana Islands'];

const config = getCountryDistricts('USA');
assert(config, 'USA is missing from src/data/districts.json');
assert(config.districts.length === 50, \`expected 50 states, found \${config.districts.length}\`);
assert(config.groups.length === 50, \`expected one group per state, found \${config.groups.length}\`);
assert(Object.keys(APPORTIONMENT_2020).length === 50, 'reference apportionment must cover 50 states');
assert(Object.values(APPORTIONMENT_2020).reduce((sum, seats) => sum + seats, 0) === 435, 'reference apportionment must sum to 435');

const districtIds = new Set();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(district.name in APPORTIONMENT_2020, \`unexpected district \${district.name}\`);
  assert(!EXCLUDED.includes(district.name), \`\${district.name} should not be a separate district\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(typeof district.path === 'string' && district.path.length > 20, \`\${district.id} has no SVG path\`);
  assert(district.weight > 0, \`\${district.id} has no population weight\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.02, \`\${district.id} bloc shares sum to \${total}\`);
}
const groupIds = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, \`group \${group.id} must map one state\`);
  assert(group.name in APPORTIONMENT_2020, \`unexpected group \${group.name}\`);
  assert(group.seats === APPORTIONMENT_2020[group.name],
    \`\${group.name}: expected \${APPORTIONMENT_2020[group.name]} seats, found \${group.seats}\`);
  assert(group.allocation === undefined || group.allocation === 'sainte-lague', \`\${group.id} should use Sainte-Laguë\`);
  totalSeats += group.seats;
}
assert(totalSeats === 435, \`expected 435 House seats, found \${totalSeats}\`);
assert(config.districts.every(district => groupIds.has(district.id)), 'every state district needs a seat group');
assert(availableElectionModes('USA').includes('district-pr'), 'state proportional mode is not offered');
assert(availableElectionModes('USA').includes('district-fptp'), 'Senate first-past-the-post mode is not offered');
assert(availableElectionModes('USA').includes('national-pr'), 'national vote mode is not offered');
assert(!isNationalListMode('USA', 'district-pr'), 'USA should be 50 state delegations, not one national list');
assert(districtSeatCount('USA', 'district-pr') === 435, 'districtSeatCount for House mode should be 435');
assert(districtSeatCount('USA', 'district-fptp') === 50, 'districtSeatCount for Senate mode should be 50');
assert(electionModeLabel('USA', 'district-pr') === 'State proportional', 'country mode label override missing');
assert(electionModeLabel('USA', 'district-fptp') === 'Senate First Past the Post', 'Senate mode label override missing');
assert(/Sainte-Lagu/.test(electionModeDescription('USA', 'district-pr')), 'mode description should mention Sainte-Laguë');
assert(/one Senator/.test(electionModeDescription('USA', 'district-fptp')), 'Senate mode description should mention one Senator per state');
assert(/26 seats form a majority/.test(electionModeDescription('USA', 'district-fptp')), 'Senate mode description should mention 26-seat majority');
assert(/435 House seats/.test(modeSummary('USA', 'district-pr')), 'mode summary should mention 435 House seats');
assert(/50 Senate seats/.test(modeSummary('USA', 'district-fptp')), 'mode summary should mention 50 Senate seats');
assert(/Census/.test(config.source?.source ?? ''), 'source attribution should credit the U.S. Census Bureau');

// North must be at the top in SVG coordinates (lower y means further north).
const stateLabels = new Map(config.districts.map(district => [district.name, district.label]));
assert(stateLabels.get('Maine')[1] < stateLabels.get('Florida')[1], 'USA map is upside down: Maine should be above Florida');
assert(stateLabels.get('Washington')[1] < stateLabels.get('California')[1], 'USA map is upside down: Washington should be above California');
assert(stateLabels.get('Minnesota')[1] < stateLabels.get('Texas')[1], 'USA map is upside down: Minnesota should be above Texas');

// Reference Sainte-Laguë allocation for the fixed uniform fixture.
function referenceSainteLague(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const won = result[String(id)];
      const q = (votes[String(id)] ?? 0) / (2 * won + 1);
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
const votes = { 1: 43000, 2: 29000, 3: 13000, 4: 11000, 5: 4000 };
const tallies = config.districts.map(district => ({
  districtId: district.id,
  votes: Object.fromEntries(ids.map(id => [String(id), votes[id]])),
}));
const result = allocateDistrictSeats('district-pr', config, tallies, ids);
assert(result.mode === 'district-pr', 'allocation mode mismatch');
assert(result.totalSeats === 435, \`expected totalSeats 435, found \${result.totalSeats}\`);
assert(result.groups.length === 50, \`expected 50 state allocations, found \${result.groups.length}\`);
for (const group of result.groups) {
  const expected = referenceSainteLague(votes, ids, config.groups.find(entry => entry.id === group.groupId).seats);
  for (const id of ids) {
    assert((group.seats[String(id)] ?? 0) === expected[String(id)],
      \`\${group.groupId} party \${id}: expected \${expected[String(id)]} seats, found \${group.seats[String(id)] ?? 0}\`);
  }
  const sum = Object.values(group.seats).reduce((total, count) => total + count, 0);
  assert(sum === config.groups.find(entry => entry.id === group.groupId).seats, \`\${group.groupId} seat total mismatch\`);
}
const seatSum = Object.values(result.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(seatSum === 435, \`seat totals sum to \${seatSum}, expected 435\`);
for (const seats of Object.values(result.seatsByParty)) {
  assert(Number.isInteger(seats) && seats >= 0, \`invalid seat count \${seats}\`);
}

// Senate First Past the Post: one winner per state, 50 seats total.
const senateTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  // Party 2 wins Alabama; party 1 wins the other 49 states.
  votes: index === 0 ? { 1: 10, 2: 20, 3: 5 } : { 1: 20, 2: 10, 3: 5 },
}));
const senate = allocateDistrictSeats('district-fptp', config, senateTallies, [1, 2, 3]);
assert(senate.mode === 'district-fptp', 'Senate allocation mode mismatch');
assert(senate.totalSeats === 50, \`Senate should total 50 seats, found \${senate.totalSeats}\`);
assert(senate.groups.length === 0, 'FPTP Senate allocation should not create PR groups');
assert((senate.seatsByParty['1'] ?? 0) === 49 && (senate.seatsByParty['2'] ?? 0) === 1,
  \`Senate fixture expected 49/1 seats, found \${JSON.stringify(senate.seatsByParty)}\`);
assert(senate.districts.length === 50 && senate.districts.every(district => district.seats && Object.values(district.seats).reduce((sum, count) => sum + count, 0) === 1),
  'each state should award exactly one FPTP Senate seat');
const zeroVote = allocateDistrictSeats('district-fptp', config, config.districts.map(district => ({
  districtId: district.id, votes: {},
})), [1, 2, 3]);
assert((zeroVote.seatsByParty['1'] ?? 0) === 0 && Object.values(zeroVote.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'zero-vote Senate districts must award no seats');

console.log('USA district verification');
console.log(\`  \${config.districts.length} states · \${config.groups.length} state delegations · \${totalSeats} House seats · 50 Senate seats\`);
console.log(\`  Fixed uniform fixture (435 House seats): \${ids.map(id => \`party \${id} \${result.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log('  Senate FPTP fixture: party 1 49 seats · party 2 1 seat (50 total, one per state)');
console.log('Assertions passed: 50 states, upright map, House 2020 apportionment 435, Sainte-Laguë delegations, Senate FPTP 50.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'usa-districts-'));
try {
  const entry = path.join(tempDir, 'verify-usa-districts.ts');
  const bundle = path.join(tempDir, 'verify-usa-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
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
