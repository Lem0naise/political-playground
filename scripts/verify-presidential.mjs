#!/usr/bin/env node
// Deterministic verification for the French presidential regional projection:
// regional shares reflect district bloc composition, vary by region, sum to
// 100, and aggregate back to the national vote that elects the President.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Presidential verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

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
import {
  finalizePresidentialElection,
  presidentialDeclaredShares,
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  projectPresidentialRegions,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};

const root = process.env.PRESIDENTIAL_VERIFY_ROOT;
const config = getCountryDistricts('FRANCE');
assert(config, 'FRANCE district config is missing');
assert(config.districts.length === 577, \`expected 577 FRANCE districts, found \${config.districts.length}\`);

const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = countries.FRANCE;
const presets = partyCatalog.FRANCE ?? [];
assert(country && presets.length >= 5, 'FRANCE country or party roster is missing');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const weights = presidentialRegionWeights('FRANCE');
assert(weights, 'regional weights should be defined for FRANCE');
const weightRegions = Object.keys(weights);
assert(weightRegions.length === 24, \`expected 24 weighted regions, found \${weightRegions.length}\`);
const weightSum = weightRegions.reduce((sum, region) => sum + weights[region], 0);
assert(Math.abs(weightSum - 1) < 1e-9, \`regional weights should sum to 1, got \${weightSum}\`);

function checkBreakdown(label, breakdown, rows) {
  assert(breakdown, \`\${label}: regional breakdown is missing\`);
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 24, \`\${label}: expected 24 regions, found \${regions.length}\`);
  assert(regions.every(region => breakdown.shares[region]), \`\${label}: every leader region needs shares\`);

  const leaderIds = new Set(Object.values(breakdown.leaders));
  assert(leaderIds.size > 1, \`\${label}: expected more than one regional leader, got \${leaderIds.size}\`);
  const profiles = new Set(
    regions.map(region => Object.values(breakdown.shares[region])
      .map(value => value.toFixed(1))
      .join('/')),
  );
  assert(profiles.size > 1, \`\${label}: regional share profiles are identical across regions\`);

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

  // Population-weighted regional aggregation must reproduce national shares.
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (weights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    const diff = Math.abs(aggregated - row.percentage);
    assert(diff < 0.05,
      \`\${label}: \${row.party} regional weighted average \${aggregated.toFixed(3)} differs from national \${row.percentage.toFixed(3)}\`);
  }
}

// 1. Direct projection fixture: local bloc composition alone should produce
//    distinct regional profiles and still aggregate to national shares.
const fixtureParties = ['National Rally', 'Renaissance', 'La France Insoumise', 'The Republicans', 'Socialist Party'];
const fixtureRows = [
  { candidateId: 1, party: fixtureParties[0], leader: 'A', colour: '#1d4ed8', isPlayer: false, votes: 3100, percentage: 31 },
  { candidateId: 2, party: fixtureParties[1], leader: 'B', colour: '#f59e0b', isPlayer: false, votes: 2400, percentage: 24 },
  { candidateId: 3, party: fixtureParties[2], leader: 'C', colour: '#dc2626', isPlayer: false, votes: 1700, percentage: 17 },
  { candidateId: 4, party: fixtureParties[3], leader: 'D', colour: '#0f766e', isPlayer: false, votes: 1500, percentage: 15 },
  { candidateId: 5, party: fixtureParties[4], leader: 'E', colour: '#db2777', isPlayer: false, votes: 1300, percentage: 13 },
];
const fixtureBlocStats = (country.blocs ?? []).map((bloc, index) => {
  const right = index % 3 === 0;
  const left = index % 3 === 1;
  const regional = index % 3 === 2;
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages: {
      [fixtureParties[0]]: right ? 46 : regional ? 15 : 12,
      [fixtureParties[1]]: right ? 18 : regional ? 20 : 26,
      [fixtureParties[2]]: right ? 8 : regional ? 30 : 28,
      [fixtureParties[3]]: right ? 18 : regional ? 12 : 10,
      [fixtureParties[4]]: right ? 10 : regional ? 23 : 24,
    },
    leadingParty: fixtureParties[0],
    leadingPercentage: 46,
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});
const fixtureProjection = projectPresidentialRegions('FRANCE', fixtureBlocStats, fixtureRows);
checkBreakdown('fixture', fixtureProjection, fixtureRows);

// Live Declaration Night race shares start at zero and converge on the
// national percentages once every weighted region has reported.
const emptyDeclared = presidentialDeclaredShares(fixtureProjection, [], weights);
assert(Object.keys(emptyDeclared).length === 0, 'no declared regions should yield no race shares');
const fixtureRegions = Object.keys(fixtureProjection.leaders);
const firstRegion = fixtureRegions[0];
const secondRegion = fixtureRegions[1];
const oneRegion = presidentialDeclaredShares(fixtureProjection, [firstRegion], weights);
for (const row of fixtureRows) {
  const expected = fixtureProjection.shares[firstRegion][String(row.candidateId)];
  assert(Math.abs(oneRegion[row.candidateId] - expected) < 1e-9,
    \`single declared region should show \${row.party} at \${expected}%, got \${oneRegion[row.candidateId]}\`);
}
const allDeclared = presidentialDeclaredShares(fixtureProjection, fixtureRegions, weights);
for (const row of fixtureRows) {
  assert(Math.abs(allDeclared[row.candidateId] - row.percentage) < 0.05,
    \`fully declared race share for \${row.party} should converge to \${row.percentage}%, got \${allDeclared[row.candidateId]}\`);
}
const declaredTwice = presidentialDeclaredShares(
  fixtureProjection,
  [firstRegion, firstRegion, secondRegion],
  weights,
);
const declaredOnce = presidentialDeclaredShares(fixtureProjection, [firstRegion, secondRegion], weights);
for (const row of fixtureRows) {
  assert(Math.abs(declaredTwice[row.candidateId] - declaredOnce[row.candidateId]) < 1e-12,
    'duplicate declared region keys must not double-count race shares');
}
const fallbackEqual = presidentialDeclaredShares(
  { shares: { North: { '1': 60, '2': 40 }, South: { '1': 40, '2': 60 } } },
  ['North', 'South'],
);
assert(Math.abs(fallbackEqual[1] - 50) < 1e-9 && Math.abs(fallbackEqual[2] - 50) < 1e-9,
  'race shares without region weights should average regions equally');
assert(Object.keys(presidentialDeclaredShares({ shares: {} }, ['missing'])).length === 0,
  'declared region without shares should be ignored');

// Generic presidential framework: plurality systems and configurable map units.
assert(presidentialSystemForCountry('MEXICO') === 'plurality', 'Mexico should map to plurality');
assert(presidentialSystemForCountry('SOUTH KOREA') === 'plurality', 'South Korea should map to plurality');
assert(presidentialSystemForCountry('TAIWAN') === 'plurality', 'Taiwan should map to plurality');
assert(presidentialSystemForCountry('POLAND') === 'two-round', 'Poland should map to two-round');
assert(presidentialSystemForCountry('BRAZIL') === 'two-round', 'Brazil should map to two-round');
assert(presidentialSystemForResult({ system: 'plurality' }, 'FRANCE') === 'plurality',
  'saved plurality system should survive normalization');
assert(presidentialSystemLabel('plurality').includes('Single-round'), 'plurality label should be distinct');
assert(!presidentialSystemLabel('plurality').includes('Two-round'), 'plurality label must not mention two rounds');
const nationConfig = {
  mapKind: 'synthetic',
  presidentialUnit: 'nation',
  districts: [{ id: 'a', name: 'Alpha', region: 'North', nation: 'Nation A', blocs: {}, path: 'M0 0Z', label: [0, 0], weight: 1 }],
  groups: [],
};
const nationBreakdown = { leaders: { 'Nation A': 1 }, shares: { 'Nation A': { '1': 100 } } };
assert(presidentialDistrictUnitKey(nationConfig.districts[0], nationConfig) === 'Nation A',
  'nation presidential unit should group districts by nation');
assert(presidentialMapUnitKey(nationConfig.districts[0], nationBreakdown, nationConfig) === 'Nation A',
  'nation-keyed map unit should resolve against breakdown leaders');
assert(presidentialMapUnitLabel(nationConfig, 'Nation A') === 'Nation A', 'nation label should return the nation name');
const districtConfig = { ...nationConfig, presidentialUnit: 'district' };
const districtBreakdown = { leaders: { a: 1 }, shares: { a: { '1': 100 } } };
assert(presidentialDistrictUnitKey(districtConfig.districts[0], districtConfig) === 'a',
  'district presidential unit should use district ids');
assert(presidentialMapUnitKey(districtConfig.districts[0], districtBreakdown, districtConfig) === 'a',
  'district-keyed map unit should resolve against breakdown leaders');
assert(presidentialMapUnitLabel(districtConfig, 'a') === 'Alpha', 'district label should use district display name');
assert(presidentialMapUnitKey(nationConfig.districts[0], districtBreakdown, nationConfig) === undefined,
  'nation-keyed districts should not match a district-keyed breakdown');

// 2. Seeded realistic finalize: the first-round campaign projection matches the
//    finalized snapshot, and a runoff sample also carries a valid regional layer.
let sawRunoff = false;
for (const seed of [1, 42, 98765]) {
  seedRandom(seed);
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
  const poll = conductPoll(data, candidates, 1, country, false, undefined, undefined, undefined, config);
  assert(poll.blocStats?.length, \`seed \${seed}: poll is missing bloc statistics\`);

  const finalized = finalizePresidentialElection({
    country: 'FRANCE',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: data,
    countryData: country,
    candidates,
    pollNumber: 1,
  });
  assert(finalized, \`seed \${seed}: presidential finalize returned no result\`);

  const firstRound = finalized.firstRound;
  checkBreakdown(\`seed \${seed} round 1\`, firstRound.regions, firstRound.results);

  // Campaign uses the shared helper on the live poll rows; it must match.
  const campaignProjection = projectPresidentialRegions(
    'FRANCE',
    poll.blocStats,
    toPresidentialResultRows(poll.results),
  );
  assert(JSON.stringify(campaignProjection) === JSON.stringify(firstRound.regions),
    \`seed \${seed}: campaign projection differs from finalized first-round regions\`);

  // Winner remains decided by the national vote, not the regional map.
  const firstSorted = [...firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  if (!finalized.runoff) {
    assert(finalized.winnerId === firstSorted[0].candidateId,
      \`seed \${seed}: first-round winner should be the national vote leader\`);
  } else {
    sawRunoff = true;
    assert(finalized.secondRound?.regions, \`seed \${seed}: runoff regional breakdown is missing\`);
    checkBreakdown(\`seed \${seed} round 2\`, finalized.secondRound.regions, finalized.secondRound.results);
    const secondSorted = [...finalized.secondRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(finalized.winnerId === secondSorted[0].candidateId,
      \`seed \${seed}: runoff winner should be the national runoff leader\`);
    assert(finalized.finalistIds?.length === 2, \`seed \${seed}: runoff should record two finalists\`);
    const transfers = finalized.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0, \`seed \${seed}: runoff transfers are missing\`);
    const finalists = new Set(finalized.finalistIds);
    const candidateIds = new Set(candidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      \`seed \${seed}: runoff transfers reference invalid candidates\`);
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === data[0].length,
      \`seed \${seed}: runoff transfers should cover every voter (got \${totalFlow}, expected \${data[0].length})\`);
    assert(transfers.some(entry => entry.fromCandidateId !== null && !finalists.has(entry.fromCandidateId)
      && entry.toCandidateId !== null),
      \`seed \${seed}: eliminated first-round voters should flow into a runoff finalist\`);
  }
}
assert(sawRunoff, 'expected at least one seeded sample to reach the two-round runoff');

console.log('Presidential regional projection verification');
console.log('  Fixture: local bloc mix yields distinct regional leaders/profiles, shares total 100');
console.log('  Weighted regional aggregation matches national vote shares');
console.log('  Live race bars: empty start, declared-region shares, weighted convergence, duplicate/missing guards');
console.log('  Framework: plurality system mapping/labels and district/nation presidential map units');
console.log('  Seeded French finalize: campaign helper matches snapshot; runoff regions valid; national vote elects winner');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-presidential.ts');
  const bundle = path.join(tempDir, 'verify-presidential.mjs');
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
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PRESIDENTIAL_VERIFY_ROOT: root },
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
