#!/usr/bin/env node
// Standalone verification for the FRANCE district-FPTP data. Bundles a small
// TypeScript harness with the project's esbuild (no ts-node needed), runs a
// simulated France election against the shipped data, and asserts the seat
// total.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`France district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
const districts = JSON.parse(fs.readFileSync(districtsFile, 'utf8'));
if (!districts?.countries?.FRANCE) {
  console.log('No FRANCE entry in src/data/districts.json; skipping France district verification.');
  process.exit(0);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const runs = Number(
  process.argv.includes('--runs')
    ? process.argv[process.argv.indexOf('--runs') + 1]
    : process.argv.find(arg => arg.startsWith('--runs='))?.slice('--runs='.length)
    ?? '3',
);
const runCount = Number.isInteger(runs) && runs > 0 && runs <= 25 ? runs : 3;

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { allocateDistrictSeats } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import { availableElectionModes, getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};

const root = process.env.FRANCE_VERIFY_ROOT;
const runs = Number(process.env.FRANCE_VERIFY_RUNS);
const config = getCountryDistricts('FRANCE');
if (!config) {
  console.log('No FRANCE entry in src/data/districts.json; skipping France district verification.');
  process.exit(0);
}
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = countries.FRANCE;
const presets = partyCatalog.FRANCE ?? [];
if (!country || !presets.length) throw new Error('FRANCE country or party roster is missing');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
assert(config.districts.length === 577, \`expected 577 FRANCE districts, found \${config.districts.length}\`);
if (Array.isArray(config.modes)) {
  assert(availableElectionModes('FRANCE').includes('district-fptp'), 'FRANCE config does not offer district-fptp');
}
const knownBlocs = new Set((country.blocs ?? []).map(bloc => bloc.id));
const unknownBlocs = [...new Set(config.districts.flatMap(district =>
  Object.keys(district.blocs ?? {}).filter(blocId => !knownBlocs.has(blocId))))];
if (unknownBlocs.length) {
  console.log(\`Warning: FRANCE districts reference blocs missing from countries.json: \${unknownBlocs.join(', ')}\`);
}
const nations = [...new Set(config.districts.map(district => district.nation).filter(Boolean))];
const realPaths = config.districts.filter(district => district.path && district.path.length > 60).length;
console.log('France district verification');
console.log(\`  \${config.districts.length} districts · \${config.groups.length} groups · \${nations.length} nations · \${runs} FPTP run\${runs === 1 ? '' : 's'}\`);
console.log(\`  roster: \${presets.map(party => party.party).join(', ')}\`);

const seatRuns = new Map(presets.map(party => [party.party, []]));

for (let run = 1; run <= runs; run++) {
  resetEngineState();
  const candidates = presets.map((party, index) => createCandidate(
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
    party.scope,
  ));
  const data = generateVotingData(country);
  assignVoterDistricts('FRANCE', country);
  const { districtVotes } = conductPoll(data, candidates, 1, country, false, undefined, undefined, undefined, config);
  assert(Array.isArray(districtVotes) && districtVotes.length === config.districts.length,
    \`run \${run}: expected districtVotes for every district\`);
  const allocation = allocateDistrictSeats('district-fptp', config, districtVotes, candidates.map(candidate => candidate.id));
  assert(allocation.totalSeats === 577, \`run \${run}: expected total seat count 577, found \${allocation.totalSeats}\`);
  let seatSum = 0;
  for (const [partyId, seats] of Object.entries(allocation.seatsByParty)) {
    assert(Number.isInteger(seats) && seats >= 0, \`run \${run}: invalid seat count for party \${partyId}: \${seats}\`);
    seatSum += seats;
  }
  assert(seatSum === 577, \`run \${run}: winning seats sum to \${seatSum}, expected 577\`);
  for (const party of presets) {
    const candidate = candidates.find(entry => entry.party === party.party);
    const seats = allocation.seatsByParty[String(candidate.id)] ?? 0;
    assert(Number.isInteger(seats) && seats >= 0, \`run \${run}: negative or invalid seats for \${party.party}\`);
    seatRuns.get(party.party).push(seats);
  }
  const summary = candidates
    .map(candidate => \`\${candidate.party} \${allocation.seatsByParty[String(candidate.id)] ?? 0}\`)
    .sort((a, b) => Number(b.split(' ').at(-1)) - Number(a.split(' ').at(-1)))
    .join(' · ');
  console.log(\`  Run \${run}: \${summary}\`);
  resetEngineState();
}

// Mapped 2024 Assemblée nationale results (game-party aggregation of the
// 577 elected candidates; 1 unmodelled DIV seat is not in the roster).
const target2024 = {
  'renaissance': 161,
  'national rally': 143,
  'la france insoumise': 73,
  'socialist party': 69,
  'the republicans': 62,
  'the ecologists': 30,
  'regionalists': 24,
  'communist party': 14,
  'reconquête': 0,
};
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const rows = presets.map(party => {
  const values = seatRuns.get(party.party);
  const target = target2024[party.party.toLowerCase()];
  return {
    party: party.party,
    mean: mean(values),
    min: Math.min(...values),
    max: Math.max(...values),
    target,
  };
}).sort((a, b) => b.mean - a.mean || a.party.localeCompare(b.party));
const rosterTarget = rows.reduce((sum, row) => sum + (row.target ?? 0), 0);
const width = Math.max(12, ...rows.map(row => row.party.length)) + 2;
console.log('');
console.log('Seat summary'.padEnd(width) + 'Mean'.padStart(6) + '  Range'.padEnd(12) + '2024'.padStart(6) + '  Diff');
for (const row of rows) {
  const range = row.min === row.max ? String(row.min) : \`\${row.min}–\${row.max}\`;
  const target = row.target === undefined ? '—' : String(row.target);
  const diff = row.target === undefined ? '—' : \`\${row.mean - row.target > 0 ? '+' : ''}\${(row.mean - row.target).toFixed(1)}\`;
  console.log(
    row.party.padEnd(width)
    + row.mean.toFixed(1).padStart(6)
    + '  ' + range.padEnd(10)
    + target.padStart(6)
    + '  ' + diff,
  );
}
console.log('');
console.log(\`Assertions passed for \${runs} run\${runs === 1 ? '' : 's'}: total seats = 577, all party seat counts non-negative and sum to 577.\`);
console.log(\`2024 reference: bundled roster parties won \${rosterTarget} of 577 seats; parties not in the roster account for \${577 - rosterTarget} seat.\`);
console.log(\`  Mapped reference seats: Renaissance 161, National Rally 143, LFI 73, PS 69, Republicans 62, Ecologists 30, Regionalists 24, PCF 14, Reconquête 0; 1 unmodelled DIV.\`);
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'france-districts-'));
try {
  const entry = path.join(tempDir, 'verify-france-districts.ts');
  const bundle = path.join(tempDir, 'verify-france-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${bundle}`,
    `--alias:@=${path.join(root, 'src')}`,
  ], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    env: { ...process.env, FRANCE_VERIFY_ROOT: root, FRANCE_VERIFY_RUNS: String(runCount) },
    stdio: 'inherit',
  });
} catch (error) {
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
