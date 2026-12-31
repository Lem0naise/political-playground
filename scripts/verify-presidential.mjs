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
  presidentialFirstRoundInfo,
  presidentialFirstRoundStatus,
  presidentialDistrictUnitKey,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  presidentialUnitCount,
  projectElectoralCollegeStates,
  projectPresidentialRegions,
  summarizePresidentialUnits,
  toPresidentialResultRows,
  usElectoralCollegeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
  PRESIDENTIAL_WITHDRAWAL_CHANCE,
  PRESIDENTIAL_WITHDRAWAL_ENDORSEMENT_CHANCE,
  PRESIDENTIAL_WITHDRAWAL_POLLS,
  PRESIDENTIAL_WITHDRAWAL_PRESSURE_CHANCE,
  PRESIDENTIAL_WITHDRAWAL_PRESSURE_POLLS,
  PRESIDENTIAL_WITHDRAWAL_THRESHOLD,
  PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD,
  PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR,
  PRESIDENTIAL_TWO_ROUND_WITHDRAWAL_FACTOR,
  MIN_PRESIDENTIAL_CANDIDATES,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import { getCountryDistricts, getCountryDistrictsForMode } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildOvertakeItems, buildWeeklyFeed } from ${JSON.stringify(path.join(root, 'src/lib/newsroom.ts'))};
import { MAX_FEED_ITEMS } from ${JSON.stringify(path.join(root, 'src/types/game.ts'))};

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

// Candidate state/region highlights: each candidate gets their best unit,
// units won and closest win/miss, and the round gets closest/most one-sided.
const unitSummary = summarizePresidentialUnits(fixtureRows, fixtureProjection);
assert(unitSummary && unitSummary.byCandidate.length === fixtureRows.length,
  'unit summary should cover every candidate');
const fixtureUnitNames = Object.keys(fixtureProjection.shares);
assert(unitSummary.byCandidate.every(candidate => candidate.totalUnits === fixtureUnitNames.length),
  'every candidate summary should cover all units');
assert(unitSummary.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === fixtureUnitNames.length,
  'unit wins across candidates should equal the number of units');
function fixtureUnitMargin(unit) {
  const ranked = fixtureRows
    .map(row => ({ id: row.candidateId, share: fixtureProjection.shares[unit][String(row.candidateId)] ?? 0 }))
    .sort((a, b) => b.share - a.share || a.id - b.id);
  return { leaderId: ranked[0].id, runnerUpId: ranked[1].id, margin: ranked[0].share - ranked[1].share };
}
const fixtureMargins = fixtureUnitNames.map(unit => ({ unit, ...fixtureUnitMargin(unit) }));
assert(unitSummary.closest && Math.abs(unitSummary.closest.margin
  - Math.min(...fixtureMargins.map(entry => entry.margin))) < 1e-9,
  'closest unit highlight should carry the smallest margin');
assert(unitSummary.biggest && Math.abs(unitSummary.biggest.margin
  - Math.max(...fixtureMargins.map(entry => entry.margin))) < 1e-9,
  'biggest unit highlight should carry the largest margin');
for (const candidate of unitSummary.byCandidate) {
  const shares = fixtureUnitNames.map(unit => ({
    unit,
    share: fixtureProjection.shares[unit][String(candidate.candidateId)] ?? 0,
  }));
  const best = shares.reduce((winner, item) =>
    item.share > winner.share || (item.share === winner.share && item.unit.localeCompare(winner.unit) < 0) ? item : winner);
  assert(candidate.bestUnit && candidate.bestUnit.unit === best.unit
    && Math.abs(candidate.bestUnit.share - best.share) < 1e-9,
    'best unit should be the candidate highest-share unit');
  const wins = fixtureMargins.filter(entry => entry.leaderId === candidate.candidateId);
  assert(candidate.unitsWon === wins.length, 'units won should match the candidate unit leads');
  if (wins.length) {
    assert(candidate.closestWin && Math.abs(candidate.closestWin.margin
      - Math.min(...wins.map(entry => entry.margin))) < 1e-9,
      'candidate closest win should be their narrowest won unit');
    assert(!candidate.closestMiss, 'candidate with wins should not also carry a closest miss');
  } else {
    const misses = fixtureMargins.filter(entry => entry.runnerUpId === candidate.candidateId);
    assert(!candidate.closestWin, 'candidate without wins should not carry a closest win');
    if (misses.length) {
      assert(candidate.closestMiss && Math.abs(candidate.closestMiss.margin
        - Math.min(...misses.map(entry => entry.margin))) < 1e-9,
        'candidate closest miss should be their narrowest runner-up unit');
    }
  }
}
assert(summarizePresidentialUnits([], fixtureProjection) === undefined,
  'unit summary should be undefined with no candidates');
assert(summarizePresidentialUnits(fixtureRows, undefined) === undefined,
  'unit summary should be undefined with no breakdown');

// Presidential withdrawals: 5% threshold, 10-poll pressure, 15-poll exit,
// endorsement only sometimes, player protected, at least two candidates stay.
assert(PRESIDENTIAL_WITHDRAWAL_THRESHOLD === 5, 'presidential withdrawal threshold should be 5%');
assert(PRESIDENTIAL_WITHDRAWAL_PRESSURE_POLLS === 10, 'withdrawal pressure should start at 10 polls');
assert(PRESIDENTIAL_WITHDRAWAL_POLLS === 15, 'withdrawal should unlock at 15 polls');
assert(MIN_PRESIDENTIAL_CANDIDATES === 2, 'withdrawal guard should keep at least two candidates');
const withdrawalCandidates = [
  { id: 1, name: 'Player', party: 'Player Party', is_player: true, colour: '#111111', vals: [0, 0, 0, 0, 0, 0, 0] },
  { id: 2, name: 'Low A', party: 'Low A', is_player: false, colour: '#222222', vals: [-80, 0, 0, 0, 0, 0, 0] },
  { id: 3, name: 'Low B', party: 'Low B', is_player: false, colour: '#333333', vals: [80, 0, 0, 0, 0, 0, 0] },
  { id: 4, name: 'Centre', party: 'Centre', is_player: false, colour: '#444444', vals: [0, 0, 0, 0, 0, 0, 0] },
  { id: 5, name: 'Big', party: 'Big', is_player: false, colour: '#555555', vals: [-10, 0, 0, 0, 0, 0, 0] },
];
const lowHistory = (count, lowShare = 4) => Array.from({ length: count }, (_, index) => ({
  week: index + 1,
  percentages: { 'Low A': lowShare, 'Low B': lowShare, 'Player Party': 1, Centre: 30, Big: 50 },
}));
const lowCurrent = { 'Low A': 4, 'Low B': 4, 'Player Party': 1, Centre: 30, Big: 51 };
const sequenceRandom = (...values) => {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
};
const shortWithdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, [], lowCurrent, () => 0);
assert(shortWithdrawal.notices.length === 0 && shortWithdrawal.candidates.length === withdrawalCandidates.length,
  'a single low poll should not trigger withdrawal pressure');
const earlyWithdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory(13), lowCurrent, () => 0);
assert(earlyWithdrawal.notices.length === 2
  && earlyWithdrawal.notices.every(notice => notice.withdrawn === false && !notice.endorsement),
  '14 low polls should produce only pressure warnings');
assert(earlyWithdrawal.candidates.length === withdrawalCandidates.length,
  'pressure warnings must not remove a candidate');
const withdrawWithEndorsement = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory(14), lowCurrent, () => 0);
assert(withdrawWithEndorsement.notices.length === 1 && withdrawWithEndorsement.notices[0].withdrawn === true,
  '15 low polls should allow withdrawal on a successful roll');
assert(withdrawWithEndorsement.notices[0].endorsement?.candidateId === 5,
  'endorsement should pick the withdrawing candidate closest ideological ally');
assert(withdrawWithEndorsement.candidates.length === 4
  && !withdrawWithEndorsement.candidates.some(candidate => candidate.id === 2),
  'withdrawn candidate should leave the roster');
const withdrawWithoutEndorsement = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(14), lowCurrent, sequenceRandom(0, 0.9),
);
assert(withdrawWithoutEndorsement.notices.length === 1 && withdrawWithoutEndorsement.notices[0].withdrawn === true
  && !withdrawWithoutEndorsement.notices[0].endorsement,
  'a withdrawal roll can succeed without an endorsement');
assert(withdrawWithoutEndorsement.candidates.length === 4
  && !withdrawWithoutEndorsement.candidates.some(candidate => candidate.id === 2),
  'non-endorsing withdrawal should still leave the roster');
const thresholdCurrent = { 'Low A': 5, 'Low B': 4, 'Player Party': 1, Centre: 30, Big: 60 };
const thresholdCheck = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(14), thresholdCurrent, () => 0,
);
assert(thresholdCheck.notices.length === 1 && thresholdCheck.notices[0].party === 'Low B'
  && thresholdCheck.candidates.length === 4 && thresholdCheck.candidates.some(candidate => candidate.id === 2),
  'a candidate at exactly 5% should be spared while a sub-5% candidate withdraws');
const playerProtected = checkForPresidentialWithdrawals(
  withdrawalCandidates,
  lowHistory(14, 4).map(snapshot => ({ ...snapshot, percentages: { ...snapshot.percentages, 'Low A': 20, 'Low B': 20, Centre: 30, Big: 29, 'Player Party': 1 } })),
  { 'Low A': 20, 'Low B': 20, 'Player Party': 1, Centre: 30, Big: 29 },
  () => 0,
);
assert(playerProtected.notices.length === 0
  && playerProtected.candidates.some(candidate => candidate.id === 1 && candidate.is_player),
  'player candidate must not be removed by the AI withdrawal check');
const twoCandidateGuard = checkForPresidentialWithdrawals(
  withdrawalCandidates.slice(1, 3), lowHistory(14), lowCurrent, () => 0,
);
assert(twoCandidateGuard.notices.length === 0 && twoCandidateGuard.candidates.length === 2,
  'withdrawals must never leave fewer than two candidates');
const threeCandidateGuard = checkForPresidentialWithdrawals(
  [withdrawalCandidates[0], withdrawalCandidates[1], withdrawalCandidates[2]], lowHistory(14), lowCurrent, () => 0,
);
assert(threeCandidateGuard.notices.length === 1 && threeCandidateGuard.candidates.length === 2,
  'a three-candidate race can lose one candidate but keep two');
assert(pickPresidentialEndorsement(withdrawalCandidates[1], withdrawalCandidates)?.candidateId === 5,
  'endorsement helper should choose nearest remaining ally');
assert(PRESIDENTIAL_WITHDRAWAL_CHANCE === 0.10 && PRESIDENTIAL_WITHDRAWAL_ENDORSEMENT_CHANCE === 0.5
  && PRESIDENTIAL_WITHDRAWAL_PRESSURE_CHANCE === 0.15,
  'withdrawal probability constants should stay explicit');
assert(PRESIDENTIAL_TWO_ROUND_WITHDRAWAL_FACTOR === 0.25,
  'two-round presidential elections should quarter withdrawal and pressure chances');
const twoRoundBlockedWithdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(14), lowCurrent, () => 0.03, { twoRound: true },
);
assert(twoRoundBlockedWithdrawal.notices.length === 0
  && twoRoundBlockedWithdrawal.candidates.length === withdrawalCandidates.length,
  'a roll between the quartered and base withdrawal chances must not withdraw in a two-round race');
const baseAllowedWithdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(14), lowCurrent, () => 0.03,
);
assert(baseAllowedWithdrawal.notices.length === 1 && baseAllowedWithdrawal.notices[0].withdrawn === true,
  'the same roll should still allow withdrawal in a non-two-round race');
const twoRoundBlockedPressure = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(13), lowCurrent, () => 0.04, { twoRound: true },
);
assert(twoRoundBlockedPressure.notices.length === 0,
  'two-round pressure should be quartered as well');
const baseAllowedPressure = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory(13), lowCurrent, () => 0.04,
);
assert(baseAllowedPressure.notices.length === 2
  && baseAllowedPressure.notices.every(notice => notice.withdrawn === false),
  'the same roll should still produce pressure outside two-round races');
assert(PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD === 10
  && PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR === 1.5,
  'single-round presidential elections should use a wider threshold and higher chance');
const singleRoundHistory = (count, lowShare = 7) => Array.from({ length: count }, (_, index) => ({
  week: index + 1,
  percentages: { 'Low A': lowShare, 'Low B': lowShare, 'Player Party': 1, Centre: 30, Big: 55 },
}));
const singleRoundCurrent = { 'Low A': 7, 'Low B': 7, 'Player Party': 1, Centre: 30, Big: 55 };
const singleRoundWithdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates, singleRoundHistory(14), singleRoundCurrent, () => 0, { singleRound: true },
);
assert(singleRoundWithdrawal.notices.length === 1 && singleRoundWithdrawal.notices[0].withdrawn === true
  && singleRoundWithdrawal.notices[0].voteShare === 7 && singleRoundWithdrawal.notices[0].threshold === 10,
  'single-round elections should allow candidates below 10% (including 7%) to withdraw');
const baseIgnoresSevenPercent = checkForPresidentialWithdrawals(
  withdrawalCandidates, singleRoundHistory(14), singleRoundCurrent, () => 0,
);
assert(baseIgnoresSevenPercent.notices.length === 0,
  'the default two-round threshold should still ignore candidates above 5%');
const singleRoundPressureRoll = checkForPresidentialWithdrawals(
  withdrawalCandidates, singleRoundHistory(13), singleRoundCurrent, () => 0.20, { singleRound: true },
);
assert(singleRoundPressureRoll.notices.length === 2
  && singleRoundPressureRoll.notices.every(notice => notice.withdrawn === false),
  'single-round pressure chance should be 1.5x the base chance');
const basePressureIgnoresRoll = checkForPresidentialWithdrawals(
  withdrawalCandidates, singleRoundHistory(13), singleRoundCurrent, () => 0.20,
);
assert(basePressureIgnoresRoll.notices.length === 0,
  'the default pressure chance should not fire on a 0.20 roll');

// Presidential overtakes are major news and single-round fields allow wider
// dropouts (5-10% can register below the 10% threshold).
const overtakeFixture = [
  { candidate: { id: 1, party: 'Alpha', name: 'Alpha leader' }, votes: 35, percentage: 35 },
  { candidate: { id: 2, party: 'Beta', name: 'Beta leader' }, votes: 30, percentage: 30 },
];
const presidentialOvertake = buildOvertakeItems(overtakeFixture, { Alpha: 20, Beta: 30 }, null, 'USA', true);
assert(presidentialOvertake.length === 1 && presidentialOvertake[0].priority === 'critical',
  'a presidential lead overtake should be critical news');
assert(presidentialOvertake[0].text.includes('Alpha leader') && presidentialOvertake[0].text.includes('Beta leader')
  && /presidential/i.test(presidentialOvertake[0].text)
  && (presidentialOvertake[0].detail ?? '').includes('Presidential race')
  && (presidentialOvertake[0].detail ?? '').includes('Alpha leader (Alpha)'),
  'presidential overtake should use candidate names in copy and party in detail');
const lowPresidentialOvertake = buildOvertakeItems([
  { candidate: { id: 3, party: 'Gamma', name: 'Gamma leader' }, votes: 8, percentage: 8 },
  { candidate: { id: 4, party: 'Delta', name: 'Delta leader' }, votes: 7, percentage: 7 },
], { Gamma: 6, Delta: 7 }, null, 'USA', true);
assert(lowPresidentialOvertake.length === 1
  && lowPresidentialOvertake[0].priority === 'critical'
  && /5%|10%|Presidential/.test(lowPresidentialOvertake[0].detail ?? ''),
  'presidential overtakes should include 5-10% candidates as major news');
assert(MAX_FEED_ITEMS === 5, 'weekly news feed should be capped at 5 entries');
const cappedFeed = buildWeeklyFeed({
  country: 'USA', eventVariables: null, week: 1,
  priority: Array.from({ length: 10 }, (_, index) => ({
    id: 'feed-' + index, text: 'Story ' + index, priority: 'high', category: 'polling',
  })),
  event: [], outcome: [], story: [], role: [], polling: [], trend: [], ambient: [], fallback: [],
});
assert(cappedFeed.length === MAX_FEED_ITEMS,
  'weekly feed should publish at most ' + MAX_FEED_ITEMS + ' entries, got ' + cappedFeed.length);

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
assert(presidentialSystemForCountry('SINGAPORE') === 'plurality', 'Singapore should map to plurality');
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


// USA layers: the 435-district House geometry and 100-seat Senate block layer
// must not leak into the 51-unit, 538-EV presidential Electoral College.
const usaPresidentialConfig = getCountryDistricts('USA');
const usaHouseConfig = getCountryDistrictsForMode('USA', 'district-fptp');
const usaSenateConfig = getCountryDistrictsForMode('USA', 'district-block');
assert(usaPresidentialConfig && usaPresidentialConfig.districts.length === 51 && usaPresidentialConfig.groups.length === 51,
  'USA presidential layer must include 50 states and DC');
assert(usaHouseConfig && usaHouseConfig.districts.length === 435 && usaHouseConfig.groups.length === 435,
  'USA House FPTP mode layer should provide 435 congressional districts');
assert(usaSenateConfig && usaSenateConfig.districts.length === 50 && usaSenateConfig.groups.length === 50
  && usaSenateConfig.districts.every(district => district.seats === 2),
  'USA Senate layer must provide 50 states with two seats each');
assert(usaHouseConfig.groups.every(group => group.seats === 1), 'every USA House district group must elect one member');
const usaElectoral = usElectoralCollegeSummary();
assert(usaElectoral.total === 538 && usaElectoral.majority === 270,
  'USA presidential Electoral College should be 538 EVs / 270 majority');
assert(usaPresidentialConfig.presidentialUnitLabels?.one === 'state or federal district'
  && usaPresidentialConfig.presidentialUnitLabels?.many === 'states and federal district',
  'USA presidential map should use state/federal-district wording');
const usaRows = [
  { candidate: { id: 1, party: 'Democratic Party', name: 'Democratic leader', colour: '#2563eb', vals: [0, 0, 0, 0, 0, 0, 0], is_player: true }, votes: 4000, percentage: 40 },
  { candidate: { id: 2, party: 'Republican Party', name: 'Republican leader', colour: '#dc2626', vals: [0, 0, 0, 0, 0, 0, 0], is_player: false }, votes: 3500, percentage: 35 },
  { candidate: { id: 3, party: 'Green Party', name: 'Green leader', colour: '#16a34a', vals: [0, 0, 0, 0, 0, 0, 0], is_player: false }, votes: 2500, percentage: 25 },
];
const usaBlocStats = countries.USA.blocs.map(bloc => ({
  blocId: bloc.id, blocName: bloc.id, week: 1, weight: bloc.weight, size: 1000,
  percentages: { 'Democratic Party': 42, 'Republican Party': 36, 'Green Party': 22 },
  leadingParty: 'Democratic Party', leadingPercentage: 42, turnout: 0.9,
  expectedVoters: 1000, actualVoters: 900, electorate: 1000,
}));
const usaElectoralProjection = projectElectoralCollegeStates('USA', usaBlocStats, usaRows);
assert(usaElectoralProjection && usaElectoralProjection.totalUnits === 538 && usaElectoralProjection.majorityUnits === 270,
  'USA Electoral College projection should total 538 EVs with 270 for a majority');
assert(Object.keys(usaElectoralProjection.leaders).length === 51, 'USA Electoral College should project all 50 states plus DC');
assert(usaElectoralProjection.electoralVotes.california === 54 && usaElectoralProjection.electoralVotes.texas === 40
  && usaElectoralProjection.electoralVotes.wyoming === 3 && usaElectoralProjection.electoralVotes['district-of-columbia'] === 3,
  'USA electoral votes should follow the 2020 apportionment + two Senate seats and DC');
assert(presidentialUnitCount(usaPresidentialConfig) === 51, 'USA presidential map units should be 50 states plus DC');

// Optional first-round win rule (Argentina model): default stays >50%, while
// a configured rule uses strict outright threshold plus inclusive minimum with
// a strictly greater lead over the runner-up.
const defaultFirstRound = presidentialFirstRoundInfo(undefined);
assert(!defaultFirstRound.custom && defaultFirstRound.outrightPercent === 50
  && defaultFirstRound.minimumPercent === undefined && defaultFirstRound.leadPercent === undefined,
  'missing first-round rule must keep the generic >50% threshold');
assert(!presidentialFirstRoundStatus(50, 40, undefined).met
  && presidentialFirstRoundStatus(50.1, 40, undefined).met,
  'default first-round threshold must remain strictly more than 50%');
const customFirstRoundRule = { outrightPercent: 45, minimumPercent: 40, leadPercent: 10 };
const customFirstRound = presidentialFirstRoundInfo({ presidentialFirstRound: customFirstRoundRule });
assert(customFirstRound.custom && customFirstRound.outrightPercent === 45
  && customFirstRound.minimumPercent === 40 && customFirstRound.leadPercent === 10,
  'custom first-round info should expose outright, minimum and lead thresholds');
const firstRoundExact45 = presidentialFirstRoundStatus(45, 38, customFirstRoundRule);
assert(!firstRoundExact45.outright && !firstRoundExact45.leadQualified && !firstRoundExact45.met,
  'exact 45% with a 7-point lead must not win outright');
const firstRoundOver45 = presidentialFirstRoundStatus(45.1, 44, customFirstRoundRule);
assert(firstRoundOver45.outright && firstRoundOver45.met,
  'more than 45% must win outright regardless of lead');
const firstRoundLead = presidentialFirstRoundStatus(40, 29.9, customFirstRoundRule);
assert(!firstRoundLead.outright && firstRoundLead.leadQualified && firstRoundLead.met,
  'at least 40% with a lead above 10 points must qualify');
assert(!presidentialFirstRoundStatus(40, 30, customFirstRoundRule).met
  && !presidentialFirstRoundStatus(40, 30.1, customFirstRoundRule).met
  && !presidentialFirstRoundStatus(39.9, 20, customFirstRoundRule).met,
  'exact 40%+10pt, 9.9pt lead and 39.9% must not qualify');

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
  const seededSummary = summarizePresidentialUnits(firstRound.results, firstRound.regions);
  assert(seededSummary && seededSummary.byCandidate.length === firstRound.results.length
    && seededSummary.byCandidate.every(candidate => candidate.totalUnits === 24),
    \`seed \${seed}: finalized first-round highlights should cover every candidate and region\`);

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
console.log('  Candidate highlights: closest/biggest unit, per-candidate best unit, wins and closest win/miss');
console.log('  Withdrawals: 5% threshold, 10-poll pressure, 15-poll exit, optional endorsement, player protected, 2-candidate guard');
console.log('  Framework: plurality system mapping/labels and district/nation presidential map units');
console.log('  USA layers: 435-district House layer isolated from 100-seat Senate and 538-EV presidential map');
console.log('  Optional first-round rule: default >50%; custom >45% or >=40% with >10pt lead boundaries');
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
