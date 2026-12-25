#!/usr/bin/env node
// Regenerate scripts/data/france-2024-matrix.json by probing the game's
// France voter-bloc model. The matrix records, per voter bloc, the share of
// that bloc (as a percentage of the whole bloc, including non-voters) that
// supports each France party in an unbiased mock poll.
//
// The probe runs against a copy of the country whose bloc weights are
// equalised. Bloc weights affect how many simulated voters are drawn from a
// bloc, not the conditional support of a bloc, so equalising them reduces
// Monte Carlo noise while leaving the fitted support distribution unchanged.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
const outFile = path.join(root, 'scripts/data/france-2024-matrix.json');

const runsArg = process.argv.find(arg => arg.startsWith('--runs='))?.slice('--runs='.length)
  ?? (process.argv.includes('--runs') ? process.argv[process.argv.indexOf('--runs') + 1] : '20');
const runs = Number(runsArg);
if (!Number.isInteger(runs) || runs < 1 || runs > 200) {
  console.error('--runs must be an integer between 1 and 200');
  process.exit(1);
}
if (!fs.existsSync(esbuild)) {
  console.error('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');
  process.exit(1);
}

const harness = `
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cloneCandidate,
  conductPoll,
  createCandidate,
  generateVotingData,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};

const root = process.env.FR_MATRIX_ROOT;
const runs = Number(process.env.FR_MATRIX_RUNS);
const outFile = process.env.FR_MATRIX_OUT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = structuredClone(countries.FRANCE);
const roster = partyCatalog.FRANCE ?? [];
if (!country || !roster.length) throw new Error('FRANCE country or party roster is missing');

const n = country.blocs.length;
for (const bloc of country.blocs) bloc.weight = 1 / n;

const candidates = roster.map((party, index) => createCandidate(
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

const totals = {};
for (const bloc of country.blocs) totals[bloc.id] = Object.fromEntries(roster.map(party => [party.party, 0]));

for (let run = 0; run < runs; run++) {
  const voters = generateVotingData(country);
  const result = conductPoll(voters, candidates.map(cloneCandidate), 1, country, true);
  for (const stats of result.blocStats ?? []) {
    const row = totals[stats.blocId];
    if (!row) continue;
    for (const party of roster) row[party.party] += (stats.percentages[party.party] ?? 0) / runs;
  }
}

const matrices = {};
for (const bloc of country.blocs) {
  matrices[bloc.id] = {};
  for (const party of roster) matrices[bloc.id][party.party] = Number((totals[bloc.id][party.party] ?? 0).toFixed(6));
}
const document = {
  meta: {
    country: 'FRANCE',
    generatedBy: 'scripts/generate-france-matrix.mjs',
    runs,
    note: 'Per-bloc party support percentages from an unbiased mock engine poll. Bloc sampling weights were equalised for the probe; values are percentages of the whole bloc including non-voters (row sums equal bloc turnout propensity x 100).',
  },
  matrices: { France: matrices },
};
writeFileSync(outFile, JSON.stringify(document, null, 2) + '\\n');
console.log(\`Wrote \${outFile}: \${Object.keys(matrices).length} blocs x \${roster.length} parties, \${runs} probe runs\`);
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'france-matrix-'));
try {
  const entry = path.join(tempDir, 'generate-france-matrix.ts');
  const bundle = path.join(tempDir, 'generate-france-matrix.mjs');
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
    env: { ...process.env, FR_MATRIX_ROOT: root, FR_MATRIX_RUNS: String(runs), FR_MATRIX_OUT: outFile },
    stdio: 'inherit',
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
