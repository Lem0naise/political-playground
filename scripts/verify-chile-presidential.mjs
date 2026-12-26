#!/usr/bin/env node
// Deterministic verification for Chile's standalone presidential campaign:
// law/copy mapping, national-only results without a regional map, two-round
// threshold/runoff/transfers, withdrawal framework, reveal-plan fallback and
// save normalization/legacy defaults.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Chile presidential verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialRegionWeights,
  presidentialSpreadInfoForCountry,
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  projectPresidentialRegions,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.PRESIDENTIAL_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = countries.CHILE;
const presets = partyCatalog.CHILE ?? [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(country, 'CHILE country definition is missing');
assert(presets.length >= 3, 'CHILE party roster should have at least three parties');

// 1. Framework registration and setup copy.
assert(supportsPresidentialCampaign('CHILE'), 'CHILE should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('CHILE'), 'PRESIDENTIAL_COUNTRIES should include CHILE');
assert(presidentialSystemForCountry('CHILE') === 'two-round', 'CHILE should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'CHILE') === 'two-round',
  'legacy CHILE presidential results should default to two-round');
assert(presidentialSystemLabel('CHILE') === 'Two-round national vote', 'CHILE system label should be two-round');
assert(presidentialCampaignSummary('CHILE') === 'Two-round national vote',
  'CHILE setup summary should describe a two-round national vote');
assert(displayCountryName('CHILE') === 'Chile', 'displayCountryName should title-case CHILE');

const card = presidentialCampaignCardDescription('CHILE');
const explainer = presidentialCampaignExplainer('CHILE');
const candidateExplainer = presidentialCandidateExplainer('CHILE');
assert(/two-round/i.test(card) && /50%/.test(card) && /runoff/i.test(card),
  'CHILE campaign card should explain the two-round majority rule and runoff');
assert(/Chile/.test(explainer) && /direct national vote/i.test(explainer)
  && /more than 50%/.test(explainer) && /blank and null/i.test(explainer)
  && /fourth Sunday/i.test(explainer) && /16 regions/.test(explainer)
  && /reporting units/i.test(explainer) && /not an electoral college/i.test(explainer)
  && /no regional map/i.test(explainer) && /party’s leader/i.test(explainer)
  && /not modelled/i.test(explainer),
  'CHILE campaign explainer should describe the law, regions, no map and party-leader abstraction');
assert(/party’s leader/i.test(candidateExplainer) && /two-round/i.test(candidateExplainer)
  && /more than 50%/.test(candidateExplainer) && /runoff/i.test(candidateExplainer)
  && /running mate/i.test(candidateExplainer) && /primary/i.test(candidateExplainer)
  && /term-limit/i.test(candidateExplainer),
  'CHILE candidate explainer should describe two-round voting and the candidate abstraction');
assert(presidentialSpreadInfoForCountry('CHILE') === undefined,
  'CHILE should not configure a presidential spread rule');
assert(presidentialRegionWeights('CHILE') === undefined,
  'CHILE should not have regional projection weights');

// 2. No district map: national-only projections, breakdowns and reveal plan.
assert(getCountryDistricts('CHILE') === undefined, 'CHILE should have no bundled district map');

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCandidates() {
  return presets.map((party, index) => createCandidate(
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
}

const baseCandidates = makeCandidates();

// 3. First-round win fixture: strictly more than 50% resolves without a runoff.
const winResults = baseCandidates.map((candidate, index) => ({
  candidate,
  votes: [600, 250, 150][index],
  percentage: [60, 25, 15][index],
}));
const firstRoundWin = finalizePresidentialElection({
  country: 'CHILE',
  results: winResults,
  votingData: [],
  countryData: country,
  candidates: baseCandidates,
  pollNumber: 1,
});
assert(firstRoundWin, 'CHILE first-round win fixture returned no result');
assert(firstRoundWin.system === 'two-round' && firstRoundWin.runoff === false,
  'a candidate over 50% should win in round one without a runoff');
assert(firstRoundWin.winnerId === baseCandidates[0].id, 'first-round winner should be the national vote leader');
assert(firstRoundWin.secondRound === undefined && firstRoundWin.finalistIds === undefined,
  'first-round win must not create second-round fields');
assert(firstRoundWin.firstRound.regions === undefined && firstRoundWin.firstRound.states === undefined,
  'CHILE first-round snapshot should be national-only');
assert(buildPresidentialRevealPlan(undefined, firstRoundWin.firstRound.regions) === null,
  'CHILE reveal plan should be null without a map or breakdown');

// 4. Exact 50% boundary: exactly half is not a first-round majority.
resetEngineState();
seedRandom(50);
const boundaryData = generateVotingData(country);
const boundaryResults = baseCandidates.map((candidate, index) => ({
  candidate,
  votes: [500, 300, 200][index],
  percentage: [50, 30, 20][index],
}));
const boundaryFinalized = finalizePresidentialElection({
  country: 'CHILE',
  results: boundaryResults,
  votingData: boundaryData,
  countryData: country,
  candidates: baseCandidates,
  pollNumber: 1,
});
assert(boundaryFinalized && boundaryFinalized.runoff === true && boundaryFinalized.secondRound,
  'exactly 50% should not win round one; the top two should advance to a runoff');
assert(boundaryFinalized.finalistIds?.[0] === baseCandidates[0].id
  && boundaryFinalized.finalistIds?.[1] === baseCandidates[1].id,
  'the top two first-round candidates should advance to the runoff');
assert(boundaryFinalized.firstRound.regions === undefined
  && boundaryFinalized.secondRound.regions === undefined
  && boundaryFinalized.firstRound.states === undefined
  && boundaryFinalized.secondRound.states === undefined,
  'CHILE runoff snapshots should remain national-only');

// 5. Seeded realistic CHILE poll: finalize matches national vote, carries runoff
//    transfers, and never invents a regional/states breakdown.
let runoffFixture;
let sawRunoff = false;
for (const seed of [1, 42, 2025]) {
  seedRandom(seed);
  resetEngineState();
  const candidates = makeCandidates();
  const data = generateVotingData(country);
  const poll = conductPoll(data, candidates, 1, country, false);
  assert(poll.blocStats?.length, 'seed ' + seed + ': CHILE poll is missing bloc statistics');
  const finalized = finalizePresidentialElection({
    country: 'CHILE',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: data,
    countryData: country,
    candidates,
    pollNumber: 1,
  });
  assert(finalized, 'seed ' + seed + ': CHILE finalize returned no result');
  assert(finalized.system === 'two-round', 'seed ' + seed + ': CHILE system should be two-round');
  const firstRound = finalized.firstRound;
  assert(firstRound.results.length === candidates.length, 'seed ' + seed + ': first-round rows missing candidates');
  const firstSum = firstRound.results.reduce((sum, row) => sum + row.percentage, 0);
  assert(Math.abs(firstSum - 100) < 0.05, 'seed ' + seed + ': first-round shares should sum to 100, got ' + firstSum);
  assert(firstRound.regions === undefined && firstRound.states === undefined,
    'seed ' + seed + ': CHILE first round must have no regional/states breakdown');
  assert(projectPresidentialRegions('CHILE', poll.blocStats, toPresidentialResultRows(poll.results)) === undefined,
    'seed ' + seed + ': CHILE campaign projection must be undefined without a district map');
  assert(summarizePresidentialUnits(firstRound.results, firstRound.regions) === undefined,
    'seed ' + seed + ': CHILE unit highlights should be undefined without a breakdown');

  const sorted = [...firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  if (!finalized.runoff) {
    assert(finalized.winnerId === sorted[0].candidateId,
      'seed ' + seed + ': first-round winner should be the national vote leader');
    assert(sorted[0].percentage > 50, 'seed ' + seed + ': no-runoff result should exceed 50%');
  } else {
    sawRunoff = true;
    assert(finalized.secondRound, 'seed ' + seed + ': runoff result is missing secondRound');
    assert(finalized.secondRound.results.length === 2, 'seed ' + seed + ': runoff should have two finalists');
    assert(finalized.secondRound.regions === undefined && finalized.secondRound.states === undefined,
      'seed ' + seed + ': CHILE runoff must have no regional/states breakdown');
    const secondSum = finalized.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
    assert(Math.abs(secondSum - 100) < 0.05, 'seed ' + seed + ': runoff shares should sum to 100, got ' + secondSum);
    const secondSorted = [...finalized.secondRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(finalized.winnerId === secondSorted[0].candidateId,
      'seed ' + seed + ': runoff winner should be the national runoff leader');
    assert(finalized.finalistIds?.length === 2
      && finalized.finalistIds[0] === sorted[0].candidateId
      && finalized.finalistIds[1] === sorted[1].candidateId,
      'seed ' + seed + ': top two first-round candidates should be the finalists');
    const transfers = finalized.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': CHILE runoff transfers are missing');
    const finalists = new Set(finalized.finalistIds);
    const candidateIds = new Set(candidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      'seed ' + seed + ': runoff transfers reference invalid candidates');
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === data[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter (got ' + totalFlow + ', expected ' + data[0].length + ')');
    const breakdown = buildPresidentialRevealPlan(undefined, finalized.secondRound.regions);
    assert(breakdown === null, 'seed ' + seed + ': CHILE runoff reveal plan should be null');
    runoffFixture = finalized;
  }
}
assert(sawRunoff, 'expected at least one seeded CHILE sample to reach the two-round runoff');
assert(runoffFixture, 'CHILE runoff fixture is missing for save tests');

const declaredEmpty = presidentialDeclaredShares({ shares: {} }, ['Arica']);
assert(Object.keys(declaredEmpty).length === 0,
  'CHILE declared shares should be empty without a regional breakdown');
const revealState = { country: 'CHILE', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 };
const revealKey = presidentialRevealKey(revealState, runoffFixture);
assert(typeof revealKey === 'string' && revealKey.includes('CHILE') && revealKey.includes('runoff'),
  'CHILE reveal key should be stable and include country/runoff state');

// 6. Withdrawal framework works with CHILE candidates and leaves a valid field.
const withdrawalCandidates = baseCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[1].party;
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: {
    [withdrawalCandidates[0].party]: 70,
    [lowParty]: 4,
    [withdrawalCandidates[2].party]: 26,
  },
}));
const lowCurrent = {
  [withdrawalCandidates[0].party]: 70,
  [lowParty]: 4,
  [withdrawalCandidates[2].party]: 26,
};
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'CHILE low-polling minor candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 2
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'CHILE withdrawal should leave two candidates including the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'CHILE withdrawal endorsement should pick the closest remaining ideological ally');

// 7. Save normalization round-trip and legacy defaults.
const saveCandidates = baseCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const rawSave = {
  country: 'CHILE',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-fptp' },
  districtResults: { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(runoffFixture)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[1].id,
    party: withdrawalCandidates[1].party,
    leader: withdrawalCandidates[1].name,
    colour: withdrawalCandidates[1].colour,
    week: 4,
    voteShare: 4.2,
    lowPolls: 15,
    endorsement: {
      candidateId: withdrawalCandidates[0].id,
      party: withdrawalCandidates[0].party,
      leader: withdrawalCandidates[0].name,
    },
  }],
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid CHILE presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'CHILE presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'CHILE presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'CHILE presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'CHILE presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'CHILE presidential system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'CHILE runoff and finalists should round-trip');
assert(normalized.presidential.firstRound.regions === undefined
  && normalized.presidential.secondRound?.regions === undefined
  && normalized.presidential.firstRound.states === undefined
  && normalized.presidential.secondRound?.states === undefined,
  'CHILE saved rounds should remain national-only without regional/states breakdowns');
assert(normalized.presidential.secondRound?.transfers?.length === runoffFixture.secondRound.transfers.length,
  'CHILE runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'CHILE presidential withdrawals and endorsement should round-trip');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy CHILE presidential save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy CHILE presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy CHILE first-round-only save should not invent a runoff');
assert(legacyNormalized?.presidential?.firstRound.regions === undefined,
  'legacy CHILE save should not invent a regional breakdown');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'CHILE campaign-phase presidential save should normalize without a result');

console.log('Chile presidential verification');
console.log('  Registration: CHILE qualifies for presidential campaigns and uses two-round');
console.log('  Setup copy: two-round majority, valid-vote threshold, fourth-Sunday runoff, regions are reporting units');
console.log('  No map: no district config, national-only snapshots, undefined projection/highlights, null reveal plan');
console.log('  Threshold: >50% wins round one; exactly 50% advances the top two to a runoff');
console.log('  Seeded runoff: national winner, two finalists, runoff transfers cover every voter, no regional breakdown');
console.log('  Withdrawals: 5% framework removes a low-polling CHILE AI candidate, keeps player and minimum field, endorses ally');
console.log('  Saves: two-round system, runoff/transfers, national-only rounds and withdrawals round-trip; legacy saves default to two-round');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chile-presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-chile-presidential.ts');
  const bundle = path.join(tempDir, 'verify-chile-presidential.mjs');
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
