// Deterministic verification for 8.2 campaign clarity helpers: qualitative
// signals (no raw utility units), threshold alignment, battleground counts,
// decision receipts, zero RNG consumption, and save compatibility.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({
  stdin: {
    contents: `
      export * from './src/lib/campaignClarity';
      export { normalizeGameState } from './src/lib/saveManager';
      export { VALUES } from './src/types/game';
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
  standingSignal,
  approvalEffectSignals,
  partyTrendSignal,
  ideologyShiftSignals,
  activeTrendSignals,
  battlegroundPulse,
  leadershipSecurity,
  coalitionCohesion,
  blocSalienceTags,
  partyRecentSeries,
  approvalRecentSeries,
  partyLifecycleTag,
  buildDecisionFeedback,
  buildPolicyFeedback,
  normalizeGameState,
  VALUES,
} = mod.exports;

// Guard: clarity helpers must never call Math.random().
const realRandom = Math.random;
let rngCalls = 0;
Math.random = () => {
  rngCalls += 1;
  return realRandom();
};

try {
  // 1. Standing is strictly qualitative — neutral below 120, tiered above, never raw utility numbers.
  assert.equal(standingSignal({ base_utility_modifier: 0 }), null);
  assert.equal(standingSignal({ base_utility_modifier: 119 }), null);
  assert.equal(standingSignal({ base_utility_modifier: -119 }), null);
  const s1 = standingSignal({ base_utility_modifier: 200 });
  const s2 = standingSignal({ base_utility_modifier: -450 });
  const s3 = standingSignal({ base_utility_modifier: 800 });
  assert.deepEqual(s1, { direction: 'up', strength: 1, label: 'Slight tailwind' });
  assert.deepEqual(s2, { direction: 'down', strength: 2, label: 'Headwind' });
  assert.deepEqual(s3, { direction: 'up', strength: 3, label: 'Strong tailwind' });
  for (const sig of [s1, s2, s3]) {
    assert.ok(!/\d/.test(sig.label), `Standing label must not expose raw utility numbers: ${sig.label}`);
  }
  // 1b. ~0% or heavily nascent-penalised parties must never show a misleading positive tailwind.
  assert.equal(standingSignal({ base_utility_modifier: 800, poll_percentage: 0 }), null);
  assert.equal(standingSignal({ base_utility_modifier: 800, poll_percentage: 0.7 }), null);
  assert.deepEqual(
    standingSignal({ base_utility_modifier: 800, poll_percentage: 1.0 }),
    { direction: 'up', strength: 3, label: 'Strong tailwind' },
  );
  assert.equal(standingSignal({ base_utility_modifier: 800, poll_percentage: 5, nascent_penalty: 800 }), null);
  assert.equal(standingSignal({ base_utility_modifier: 800, poll_percentage: 5, nascent_penalty: 5000 }), null);
  assert.deepEqual(
    standingSignal({ base_utility_modifier: 800, poll_percentage: 5, nascent_penalty: 400 }),
    { direction: 'up', strength: 3, label: 'Strong tailwind' },
  );
  assert.deepEqual(
    standingSignal({ base_utility_modifier: -450, poll_percentage: 0, nascent_penalty: 5000 }),
    { direction: 'down', strength: 2, label: 'Headwind' },
  );

  // 2. Approval vote & turnout signals
  assert.deepEqual(approvalEffectSignals({ approvalVoteEffect: 100, approvalTurnoutEffect: 0 }), []);
  assert.deepEqual(
    approvalEffectSignals({ approvalVoteEffect: -400, approvalTurnoutEffect: 0.05 }),
    [
      { label: 'Approval drag', tone: 'negative' },
      { label: 'Turnout drag', tone: 'negative' },
    ],
  );
  assert.deepEqual(
    approvalEffectSignals({ approvalVoteEffect: 300, approvalTurnoutEffect: 0 }),
    [{ label: 'Approval boost', tone: 'positive' }],
  );

  // 3. Party trend & ideology shift signals
  assert.deepEqual(
    partyTrendSignal({ trend: { type: 'scandal', topic: 'x', duration: 3, weeksRemaining: 2, weeklyEffect: -4 } }),
    { label: 'Scandal', weeks: 2, tone: 'negative' },
  );
  const shifts = ideologyShiftSignals(
    {
      eventDrifts: [
        { axisKey: 'env_eco', axisIndex: 2, weeklyShift: -3, weeksRemaining: 3, totalWeeks: 4 },
        { axisKey: 'soc_cap', axisIndex: 3, weeklyShift: 2, weeksRemaining: 2, totalWeeks: 4 },
      ],
    },
    'high-wealth-tax',
  );
  assert.equal(shifts.length, 2);
  assert.equal(shifts[0].label, 'Shifting → environmentalist');
  assert.equal(shifts[0].weeks, 3);

  // 4. Active national trends
  const trends = activeTrendSignals({
    activeTrend: [
      { id: 't1', shortTitle: 'Cost of living', title: 'Cost of living crisis', directionLabel: 'Economic left', remainingWeeks: 3 },
      { id: 't2', shortTitle: 'Expired', title: 'Expired', directionLabel: 'Conservative', remainingWeeks: 0 },
    ],
  });
  assert.deepEqual(trends, [{ id: 't1', title: 'Cost of living', direction: 'Economic left', weeks: 3 }]);

  // 5. Battleground pulse (district modes only, <= 3 pp margin)
  const player = { id: 1, party: 'Labour', colour: '#d00', name: 'A', vals: VALUES.map(() => 0), is_player: true, leadershipBaseline: 40 };
  const rival = { id: 2, party: 'Conservative', colour: '#00d', name: 'B', vals: VALUES.map(() => 0), is_player: false };
  const pulse = battlegroundPulse({
    campaignType: 'parliamentary',
    electoralSystem: { mode: 'district-fptp' },
    playerCandidate: player,
    districtResults: {
      mode: 'district-fptp',
      totalSeats: 4,
      seatsByParty: { 1: 2, 2: 2 },
      groups: [],
      districts: [
        { districtId: 'd1', votes: { 1: 42, 2: 40, 3: 18 }, squeezed: [], race: [], winners: [1] }, // ahead by 2 pp
        { districtId: 'd2', votes: { 2: 41, 1: 39, 3: 20 }, squeezed: [], race: [], winners: [2] }, // behind by 2 pp
        { districtId: 'd3', votes: { 1: 60, 2: 20, 3: 20 }, squeezed: [], race: [], winners: [1] }, // safe
        { districtId: 'd4', votes: { 2: 35, 3: 34, 1: 20, 4: 11 }, squeezed: [], race: [], winners: [2] }, // player 3rd
      ],
    },
  });
  assert.deepEqual(pulse, { total: 2, ahead: 1, behind: 1, thresholdPoints: 3 });
  assert.equal(battlegroundPulse({
    campaignType: 'presidential',
    electoralSystem: { mode: 'district-fptp' },
    playerCandidate: player,
    districtResults: { districts: [] },
  }), null);

  // 6. Leadership security matches checkForLeadershipChanges bands & immunity
  assert.equal(
    leadershipSecurity({ campaignType: 'parliamentary', currentPoll: 1, initialPollResults: { Labour: 40 }, pollResults: [{ candidate: player, percentage: 20 }] }, player),
    null,
  );
  assert.equal(
    leadershipSecurity({ campaignType: 'parliamentary', currentPoll: 4, initialPollResults: { Labour: 40 }, pollResults: [{ candidate: player, percentage: 35 }] }, player).level,
    'secure',
  );
  assert.equal(
    leadershipSecurity({ campaignType: 'parliamentary', currentPoll: 4, initialPollResults: { Labour: 40 }, pollResults: [{ candidate: player, percentage: 28 }] }, player).level,
    'watch',
  );
  assert.equal(
    leadershipSecurity({ campaignType: 'parliamentary', currentPoll: 4, initialPollResults: { Labour: 40 }, pollResults: [{ candidate: player, percentage: 20 }] }, player).level,
    'danger',
  );
  assert.equal(
    leadershipSecurity(
      { campaignType: 'parliamentary', currentPoll: 4, initialPollResults: { Labour: 40 }, pollResults: [{ candidate: { ...player, leaderCooldown: 8 }, percentage: 18 }] },
      { ...player, leaderCooldown: 8 },
    ).label,
    'Protected',
  );

  // 7. Coalition cohesion
  const cohesion = coalitionCohesion({
    incumbentGovernment: ['Labour', 'Lib Dem', 'Green'],
    candidates: [player, { ...rival, id: 3, party: 'Lib Dem' }, { ...rival, id: 4, party: 'Green' }],
    coalitionTension: { 'Lib Dem': 9, Green: 16 },
  });
  assert.equal(cohesion.length, 2);
  assert.equal(cohesion[0].label, 'Strained');
  assert.equal(cohesion[1].label, 'Brink');

  // 8. Bloc salience tags pick only axes strictly above 1.05
  assert.deepEqual(
    blocSalienceTags({ salience: { soc_cap: 1.8, env_eco: 1.4, prog_cons: 1.0, rel_sec: 0.7 } }),
    ['Economy', 'Environment'],
  );
  assert.deepEqual(blocSalienceTags({ salience: { soc_cap: 1.0 } }), []);

  // 9. Decision & policy feedback receipts
  const baseState = normalizeGameState({
    country: 'UK',
    countryData: { pop: 100, scale: 10, vals: Object.fromEntries(VALUES.map(key => [key, 0])) },
    candidates: [{ ...player, base_utility_modifier: 0 }, { ...rival, base_utility_modifier: 0 }],
    playerCandidate: { ...player, base_utility_modifier: 0 },
    phase: 'campaign',
    totalPolls: 10,
    currentPoll: 3,
    incumbentGovernment: ['Conservative'],
    governmentApproval: 52,
    pollResults: [{ candidate: player, votes: 40, percentage: 40 }],
  });
  const afterDecision = {
    ...baseState,
    playerCandidate: { ...player, base_utility_modifier: 300 },
    candidates: [{ ...player, base_utility_modifier: 300 }, { ...rival, base_utility_modifier: -150 }],
    governmentApproval: 49,
  };
  const feedback = buildDecisionFeedback(baseState, afterDecision, 'Back the housing bill', {
    text: 'Back the housing bill',
    effect: { soc_cap: -12 },
    boost: 15,
  });
  assert.equal(feedback.week, 3);
  assert.equal(feedback.kind, 'decision');
  assert.ok(feedback.signals.some(s => s.label === 'Standing ▲'));
  assert.ok(feedback.signals.some(s => s.label === 'Approval −3'));
  assert.ok(feedback.signals.some(s => s.label === 'Shifting → economically left'));
  assert.ok(feedback.signals.some(s => s.label === 'Gov under pressure'));

  const policyFeedback = buildPolicyFeedback(baseState, { title: 'Cut small business tax', axis: 'soc_cap', effect: 15 });
  assert.equal(policyFeedback.kind, 'policy');
  assert.equal(policyFeedback.signals[0].label, 'Shifting → market-oriented');

  // 10. Save compatibility: valid current-week receipt round-trips; stale/older saves drop cleanly
  const roundTripped = normalizeGameState({ ...baseState, lastDecisionFeedback: feedback });
  assert.deepEqual(roundTripped.lastDecisionFeedback, feedback);
  const stale = normalizeGameState({ ...baseState, lastDecisionFeedback: { ...feedback, week: 2 } });
  assert.equal(stale.lastDecisionFeedback, undefined);
  const legacySave = normalizeGameState(baseState);
  assert.equal(legacySave.lastDecisionFeedback, undefined);

  // 11. Series & lifecycle helpers
  const series = partyRecentSeries(
    { pollingHistory: [{ week: 1, percentages: { Labour: 38 } }, { week: 2, percentages: { Labour: 39 } }], currentPoll: 3, pollResults: [{ candidate: player, percentage: 40 }] },
    'Labour',
  );
  assert.deepEqual(series, [[1, 38], [2, 39], [3, 40]]);
  const appSeries = approvalRecentSeries({ pollingHistory: [{ week: 1, approval: 55 }, { week: 2, approval: 52 }], currentPoll: 3, governmentApproval: 49 });
  assert.deepEqual(appSeries, [[1, 55], [2, 52], [3, 49]]);
  assert.equal(partyLifecycleTag({ candidates: [{ ...player, nascent_penalty: 5000 }], politicalEvents: [], completedCampaignWeeks: 0, currentPoll: 2 }, 'Labour'), 'New party');

  assert.equal(rngCalls, 0, 'Clarity helpers must not consume Math.random()');
  console.log('Campaign clarity verified · qualitative signals, thresholds, receipts, zero RNG, save compatibility');
} finally {
  Math.random = realRandom;
}
