#!/usr/bin/env node
// Deterministic verification for the NETHERLANDS district map and national-list
// D'Hondt allocation. Bundles a small TypeScript harness with local esbuild.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Netherlands district verification failed: ${message}`);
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

const config = getCountryDistricts('NETHERLANDS');
assert(config, 'NETHERLANDS is missing from src/data/districts.json');
assert(config.districts.length === 20, \`expected 20 kieskringen, found \${config.districts.length}\`);
assert(config.groups.length === 1, \`expected one nationwide list group, found \${config.groups.length}\`);
const group = config.groups[0];
assert(group.seats === 150, \`expected a 150-seat Tweede Kamer, found \${group.seats}\`);
assert(group.allocation === 'd-hondt', \`expected D'Hondt allocation, found \${group.allocation}\`);
assert(group.districtIds.length === 20, \`expected the national list to span 20 kieskringen, found \${group.districtIds.length}\`);
for (const district of config.districts) {
  assert(group.districtIds.includes(district.id), \`group does not include \${district.id}\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(typeof district.path === 'string' && district.path.length > 20, \`\${district.id} has no SVG path\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.02, \`\${district.id} bloc shares sum to \${total}\`);
}
assert(config.districts.some(district => district.id === 'bonaire'), 'Bonaire schematic inset is missing');
assert(availableElectionModes('NETHERLANDS').includes('district-pr'), 'national list mode is not offered');
assert(availableElectionModes('NETHERLANDS').includes('national-pr'), 'national vote mode is not offered');
assert(isNationalListMode('NETHERLANDS', 'district-pr'), 'Netherlands district-pr should be a national list');
assert(!isNationalListMode('NETHERLANDS', 'national-pr'), 'national-pr is not a district national list');
assert(districtSeatCount('NETHERLANDS', 'district-pr') === 150, 'districtSeatCount should be 150');
assert(electionModeLabel('NETHERLANDS', 'district-pr') === 'National list PR', 'country mode label override missing');
assert(/D.Hondt/.test(electionModeDescription('NETHERLANDS', 'district-pr')), 'mode description should mention D’Hondt');
assert(/150 seats/.test(modeSummary('NETHERLANDS', 'district-pr')), 'mode summary should mention 150 seats');
assert(config.source?.source?.includes('Kiesraad'), 'source attribution should credit Kiesraad electionmaps');

// Reference highest-averages allocation for the fixed fixture.
function referenceHighestAverages(votes, ids, seats, method) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const won = result[String(id)];
      const divisor = method === 'd-hondt' ? won + 1 : 2 * won + 1;
      const q = (votes[String(id)] ?? 0) / divisor;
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
const votes = { 1: 45000, 2: 32000, 3: 14000, 4: 7000, 5: 2000 };
const tallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? votes : {},
}));

const result = allocateDistrictSeats('district-pr', config, tallies, ids);
assert(result.mode === 'district-pr', 'allocation mode mismatch');
assert(result.totalSeats === 150, \`expected totalSeats 150, found \${result.totalSeats}\`);
assert(result.groups.length === 1 && result.groups[0].seats, 'expected one group allocation');
const actual = result.seatsByParty;
const expectedD = referenceHighestAverages(votes, ids, 150, 'd-hondt');
for (const id of ids) {
  assert(actual[String(id)] === expectedD[String(id)],
    \`party \${id}: expected \${expectedD[String(id)]} D'Hondt seats, found \${actual[String(id)]}\`);
  assert(Number.isInteger(actual[String(id)]) && actual[String(id)] >= 0, \`party \${id} has invalid seats\`);
}
const seatSum = Object.values(actual).reduce((sum, seats) => sum + seats, 0);
assert(seatSum === 150, \`seat totals sum to \${seatSum}, expected 150\`);
assert(config.groups[0].seats > 75, 'majority threshold is derived from 150 seats (76 to win)');

// A small 5-seat district fixture distinguishes D'Hondt from Sainte-Laguë.
const smallVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 };
const smallTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? smallVotes : {},
}));
const smallConfig = { ...config, groups: [{ ...group, seats: 5 }] };
const smallActual = allocateDistrictSeats('district-pr', smallConfig, smallTallies, ids).seatsByParty;
const smallD = referenceHighestAverages(smallVotes, ids, 5, 'd-hondt');
const smallS = referenceHighestAverages(smallVotes, ids, 5, 'sainte-lague');
for (const id of ids) {
  assert((smallActual[String(id)] ?? 0) === smallD[String(id)],
    \`5-seat fixture party \${id}: expected \${smallD[String(id)]} D'Hondt seats, found \${smallActual[String(id)] ?? 0}\`);
}
assert(JSON.stringify(smallD) !== JSON.stringify(smallS), '5-seat fixture should distinguish D’Hondt from Sainte-Laguë');
assert((smallActual['1'] ?? 0) > (smallActual['5'] ?? 0), 'D’Hondt fixture should favour the largest party');

console.log('Netherlands district verification');
console.log(\`  \${config.districts.length} kieskringen · 1 nationwide list · \${group.seats} seats · \${group.allocation}\`);
console.log(\`  Fixed fixture (150 seats): \${ids.map(id => \`party \${id} \${actual[String(id)]}\`).join(' · ')}\`);
console.log(\`  5-seat fixture D'Hondt: \${ids.map(id => smallD[String(id)]).join('/')} vs Sainte-Laguë: \${ids.map(id => smallS[String(id)]).join('/')}\`);
console.log('Assertions passed: 20 kieskringen, single 150-seat D’Hondt national list, deterministic allocation.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'netherlands-districts-'));
try {
  const entry = path.join(tempDir, 'verify-netherlands-districts.ts');
  const bundle = path.join(tempDir, 'verify-netherlands-districts.mjs');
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
