// Verification for simulated presidential districts:
// - presidential elections use the base state/region map for individual voters
// - national totals, state/region shares, Electoral College and spread maps all
//   derive from the same district tallies
// - regional ground-game focus applies to presidential states/regions
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({
  stdin: {
    contents: `
      export { getCountryDistricts, getPresidentialDistrictConfig, presidentialDistrictUnitKey } from './src/lib/districts';
      export { campaignRegionLabel, eligibleCampaignRegions, mergeRegionalFocusIntoEffects } from './src/lib/campaignStrategy';
      export { assignVoterDistricts, conductPoll, createCandidate, initElectorate, resetEngineState } from './src/lib/gameEngine';
      export { buildDistrictLocalTables } from './src/lib/ballotContext';
      export { buildPresidentialResultRows, finalizePresidentialElection, projectPresidentialBreakdownFromDistrictVotes } from './src/lib/presidentialElection';
      export { buildPresidentialAtlasModel } from './src/lib/presidentialAtlas';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  define: { 'import.meta.env': '{}' },
});

const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
  createRequire(import.meta.url),
  mod,
  mod.exports,
);

const {
  getCountryDistricts,
  getPresidentialDistrictConfig,
  campaignRegionLabel,
  eligibleCampaignRegions,
  mergeRegionalFocusIntoEffects,
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  initElectorate,
  resetEngineState,
  buildDistrictLocalTables,
  buildPresidentialResultRows,
  finalizePresidentialElection,
  projectPresidentialBreakdownFromDistrictVotes,
  buildPresidentialAtlasModel,
} = mod.exports;

const countries = JSON.parse(fs.readFileSync('public/data/countries.json', 'utf8'));

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function usaCandidates() {
  return [
    createCandidate(1, 'Alice', 'Party A', -30, 10, -10, -20, -10, 20, 10, '#e11d48'),
    createCandidate(2, 'Bob', 'Party B', 30, -10, 10, 30, 20, -20, -10, '#2563eb'),
    createCandidate(3, 'Cara', 'Party C', 0, 0, 0, -10, -20, 40, 20, '#16a34a'),
  ];
}

function runUsaPoll(seed, focusRegion) {
  const oldRandom = Math.random;
  Math.random = seeded(seed);
  try {
    resetEngineState();
    const country = countries.USA;
    const cfg = getPresidentialDistrictConfig('USA');
    const votingData = initElectorate(country);
    assignVoterDistricts('USA', country, cfg);
    const candidates = usaCandidates();
    const regionalEffects = focusRegion
      ? mergeRegionalFocusIntoEffects(undefined, { region: focusRegion, weeksActive: 4 }, candidates[0])
      : undefined;
    const poll = conductPoll(
      votingData, candidates, 1, country, true,
      undefined, undefined, undefined, cfg,
      regionalEffects ? { regionalEffects, regionalFocusPenalty: -35 } : undefined,
    );
    const projection = projectPresidentialBreakdownFromDistrictVotes('USA', poll.districtVotes, cfg);
    return { poll, projection, cfg };
  } finally {
    Math.random = oldRandom;
  }
}

// USA: 435 congressional districts + DC at-large beneath the 51 state/DC units,
// 538 EV, district voter tallies drive the map and Electoral College.
const usaConfig = getCountryDistricts('USA');
const usaPresConfig = getPresidentialDistrictConfig('USA');
assert.equal(usaPresConfig.districts.length, 436,
  'USA presidential polling config should use 435 House districts plus DC at-large');
assert.equal(usaPresConfig.districts.filter(d => d.region === 'california').length, 52,
  'Presidential config should tag all 52 California congressional districts with the california state unit key');
assert.equal(usaPresConfig.districts.find(d => d.id === 'district-of-columbia')?.region, 'district-of-columbia',
  'DC should remain its own at-large state-equivalent presidential unit');

const base = runUsaPoll(17, null);
assert.equal(base.poll.districtVotes?.length, 436, 'US presidential poll should produce 435 district + DC tallies');
assert.equal(base.projection.states.districts?.length, 436, 'Presidential projection should persist all local district tallies');
assert.equal(base.projection.states.districts?.find(d => d.districtId === 'ca-1')?.unitKey, 'california',
  'Local district breakdowns should carry their state unit key');
const usaRows = buildPresidentialResultRows(base.poll.results);
const usaAtlas = buildPresidentialAtlasModel({
  country: 'USA', breakdown: base.projection.states, rows: usaRows, candidates: usaCandidates(),
});
assert.equal(usaAtlas?.districts.length, 51, 'Presidential display adapter should render one unit per state/DC');
const caUnit = usaAtlas?.districtMap.get('california');
assert.ok(caUnit && caUnit.path.length > 20 && caUnit.winnerId && Object.keys(caUnit.blocs).length > 0,
  'Presidential display adapter should expose geometry, winner and local blocs');
assert.ok(Math.abs(Object.values(caUnit.shares).reduce((sum, value) => sum + value, 0) - 100) < 1e-6,
  'Presidential display adapter unit shares should sum to 100');
assert.equal(Object.keys(base.projection.states.leaders).length, 51, 'Breakdown should cover all 50 states and DC');
assert.equal(base.projection.states.totalUnits, 538, 'Electoral College total should be 538');
assert.equal(base.projection.states.majorityUnits, 270, 'Electoral College majority should be 270');
const evSum = Object.values(base.projection.states.totals).reduce((sum, value) => sum + value, 0);
assert.equal(evSum, 538, 'State EV winners should sum to the full Electoral College');
for (const [state, shares] of Object.entries(base.projection.states.shares)) {
  const total = Object.values(shares).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 100) < 1e-6, `${state} shares should sum to 100`);
  const top = Object.entries(shares).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0];
  assert.equal(Number(top[0]), base.projection.states.leaders[state], `${state} leader should be top share`);
}
const districtVoteTotal = base.poll.districtVotes.reduce((sum, tally) =>
  sum + Object.values(tally.votes).reduce((inner, votes) => inner + votes, 0), 0);
const pollVoteTotal = base.poll.results.reduce((sum, row) => sum + row.votes, 0);
assert.ok(Math.abs(districtVoteTotal - pollVoteTotal) < 1,
  'District tallies should reconcile to the national poll vote total');

// Finalization uses the same district tallies, not a separate national projection
const finalized = finalizePresidentialElection({
  country: 'USA',
  results: base.poll.results,
  blocStats: base.poll.blocStats,
  votingData: [],
  countryData: countries.USA,
  candidates: usaCandidates(),
  pollNumber: 10,
  districtVotes: base.poll.districtVotes,
  districtConfig: usaPresConfig,
});
assert.ok(finalized?.firstRound.states, 'Finalized US election should include state breakdown');
assert.deepEqual(finalized.firstRound.states.leaders, base.projection.states.leaders,
  'Election-night state winners should match live district projections');
assert.equal(finalized.firstRound.states.totalUnits, 538);
assert.equal(finalized.firstRound.states.districts?.length, 436,
  'Finalized US election should retain local district results beneath state totals');
assert.ok(finalized.winnerId === 1 || finalized.winnerId === 2 || finalized.winnerId === 3 || !!finalized.finalistIds,
  'Electoral College finalization should resolve a winner or contingent election');

// Presidential focus regions and labels
const eligible = eligibleCampaignRegions({
  country: 'USA',
  campaignType: 'presidential',
  electoralSystem: { mode: 'national-pr' },
  candidates: usaCandidates(),
  playerCandidate: null,
});
assert.equal(eligible.length, 51, 'All 50 states and DC should be eligible ground-game regions');
assert.ok(eligible.includes('california'));
assert.equal(campaignRegionLabel('USA', 'presidential', 'california'), 'California');

// Local tables only lift the focused state; another state is untouched
const candidates = usaCandidates();
const focusedEffects = mergeRegionalFocusIntoEffects(undefined, { region: 'california', weeksActive: 4 }, candidates[0]);
const focusedTable = buildDistrictLocalTables(usaPresConfig, candidates, focusedEffects, true);
const plainTable = buildDistrictLocalTables(usaPresConfig, candidates, undefined, true);
const caIndex = usaPresConfig.districts.findIndex(d => d.region === 'california');
const txIndex = usaPresConfig.districts.findIndex(d => d.region === 'texas');
assert.ok(focusedTable.utility[caIndex * candidates.length] > plainTable.utility[caIndex * candidates.length],
  'Focused state should receive a utility boost');
assert.ok(focusedTable.turnout[caIndex * candidates.length] > plainTable.turnout[caIndex * candidates.length],
  'Focused state should receive a turnout boost');
assert.equal(focusedTable.utility[txIndex * candidates.length], plainTable.utility[txIndex * candidates.length],
  'Non-focused state utility should stay unchanged');

// Focused state moves its own share; untouched states keep their share
const focusedPoll = runUsaPoll(17, 'california');
const caBefore = base.projection.states.shares.california;
const caAfter = focusedPoll.projection.states.shares.california;
assert.ok(caAfter['1'] > caBefore['1'], 'Focusing California should increase the player candidate share there');
for (const id of Object.keys(base.projection.states.shares.texas)) {
  assert.ok(Math.abs(
    (focusedPoll.projection.states.shares.texas[id] ?? 0) - (base.projection.states.shares.texas[id] ?? 0),
  ) < 1e-6, 'Focusing California should not visibly alter Texas shares');
}


// Non-US presidential map: Kenya's 47 counties come from the same simulated district voters
{
  const oldRandom = Math.random;
  Math.random = seeded(23);
  try {
    resetEngineState();
    const country = countries.KENYA;
    const cfg = getPresidentialDistrictConfig('KENYA');
    const votingData = initElectorate(country);
    assignVoterDistricts('KENYA', country, cfg);
    const candidates = usaCandidates();
    const poll = conductPoll(votingData, candidates, 1, country, true, undefined, undefined, undefined, cfg);
    const projection = projectPresidentialBreakdownFromDistrictVotes('KENYA', poll.districtVotes, cfg);
    assert.equal(Object.keys(projection.regions.leaders).length, 47, 'Kenya breakdown should cover all 47 counties');
    const kenyaRegions = eligibleCampaignRegions({
      country: 'KENYA',
      campaignType: 'presidential',
      electoralSystem: { mode: 'national-pr' },
      candidates,
      playerCandidate: null,
    });
    assert.equal(kenyaRegions.length, 47, 'Kenya should expose 47 county ground-game regions');
    const finalKenya = finalizePresidentialElection({
      country: 'KENYA',
      results: poll.results,
      blocStats: poll.blocStats,
      votingData,
      countryData: country,
      candidates,
      pollNumber: 10,
      districtVotes: poll.districtVotes,
      districtConfig: cfg,
    });
    assert.deepEqual(finalKenya.firstRound.regions.leaders, projection.regions.leaders,
      'Kenya election-night county breakdown should match the live district projection');
    const kenyaAtlas = buildPresidentialAtlasModel({
      country: 'KENYA', breakdown: projection.regions, rows: buildPresidentialResultRows(poll.results), candidates,
    });
    assert.equal(kenyaAtlas?.districts.length, 47, 'Presidential display adapter should work for non-US regional maps');
  } finally {
    Math.random = oldRandom;
  }
}

console.log('Presidential simulated districts verified · 435+DC local district tallies, 50-state + DC Electoral College, focus isolation, election-night consistency');
