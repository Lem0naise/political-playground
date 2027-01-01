// Exercise persistence without starting a browser or constructing a full electorate.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({
  stdin: { contents: `
    export { normalizeGameState } from './src/lib/saveManager';
    export { recordLegacy } from './src/lib/recordLegacy';
    export { recordGovernmentTenure } from './src/lib/pollingHistory';
    export { VALUES } from './src/types/game';
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs', define: { 'import.meta.env': '{}' },
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { normalizeGameState, recordLegacy, recordGovernmentTenure, VALUES } = module.exports;

const candidate = { id: 1, party: 'Red', colour: '#ff0000', name: 'Leader', vals: VALUES.map(() => 0), is_player: true };
const state = normalizeGameState({
  country: 'UK', countryData: { pop: 100, scale: 10, vals: Object.fromEntries(VALUES.map(key => [key, 0])) },
  candidates: [candidate], playerCandidate: candidate, phase: 'campaign', totalPolls: 4, currentPoll: 3,
  pollResults: [{ candidate, votes: 70, percentage: 100 }],
});
assert.deepEqual(state.elections, []);
const government = recordGovernmentTenure(state, {
  ...state, incumbentGovernment: ['Red'], governmentMandate: { Red: 50 },
  incumbentCabinet: { Finance: ['Red'] }, governmentApproval: 52,
});
assert.equal(government.governmentTenures[0].mandatePercent, 50);
government.incumbentCabinet.Finance[0] = 'Blue';
assert.deepEqual(normalizeGameState(government).governmentTenures[0].cabinet.Finance, ['Red']);
const replacement = { ...candidate, name: 'New leader' };
const changed = recordLegacy(state, { ...state, candidates: [replacement] });
assert.equal(changed.politicalEvents[0].kind, 'leadership');
assert.equal(recordLegacy(changed, changed, true).politicalEvents.length, 1);
const final = { ...state, phase: 'results', currentPoll: 4 };
const before = structuredClone(final);
const random = Math.random;
let result;
try {
  Math.random = () => { throw Error('Archiving must not consume randomness'); };
  result = recordLegacy(state, final);
} finally {
  Math.random = random;
}
assert.deepEqual(final, before);
assert.equal(result.elections.length, 1);
assert.equal(result.elections[0].turnout, 70);
assert.equal(result.elections[0].parties[0].party, 'Red');
assert.equal(recordLegacy(result, result, true).elections.length, 1);
const saved = JSON.parse(JSON.stringify(result));
saved.elections.push(null, saved.elections[0], { term: 2, parties: [{}] });
const restored = normalizeGameState(saved);
assert.deepEqual(JSON.parse(JSON.stringify(restored.elections)), [saved.elections[0]]);
const openingRoundTrip = normalizeGameState({
  ...state,
  elections: [{ ...saved.elections[0], term: 0, week: 0, early: false }],
});
assert.equal(openingRoundTrip.elections.length, 1, 'Term 0 opening election must survive save normalization');
assert.equal(openingRoundTrip.elections[0].term, 0);
assert.equal(openingRoundTrip.elections[0].week, 0);
assert.equal(recordLegacy(final, final, true).elections.length, 1);
// A national vote cannot establish local winners. A presidential runoff can
// change the map without changing the first-round standings.
assert.equal(result.elections[0].holders, undefined);
const first = { candidateId: 1, party: 'Red', leader: 'Leader', isPlayer: true, colour: '#ff0000', votes: 40, percentage: 50 };
const second = { ...first, candidateId: 2, party: 'Blue', leader: 'Other', isPlayer: false, colour: '#0000ff' };
const presidential = {
  system: 'two-round', winnerId: 2, runoff: true, finalistIds: [1, 2],
  firstRound: { round: 1, results: [first, second] },
  secondRound: { round: 2, results: [{ ...second, votes: 48, percentage: 60 }, { ...first, votes: 32, percentage: 40 }] },
};
const election = recordLegacy(state, { ...final, country: 'BRAZIL', presidential, campaignType: 'presidential' }, true);
presidential.secondRound.results[0].leader = 'Later replacement';
const history = normalizeGameState(JSON.parse(JSON.stringify(election))).elections;
assert.equal(history[0].presidential.secondRound.results[0].leader, 'Other');
assert.equal(history[0].presidential.winnerId, 2);
assert.equal(history[0].turnout, 80);
const terms = Array.from({ length: 6 }, (_, i) => ({
  term: i + 1, startWeek: 1 + i * 4, polls: [{ week: 2, percentages: { Red: 90 }, approval: 56 }],
}));
const rolled = recordLegacy({ ...result, campaignTerm: 6, pastPollingTerms: terms.slice(0, 5) },
  { ...state, campaignTerm: 7, completedCampaignWeeks: 24, currentPoll: 0, pastPollingTerms: terms.slice(1) });
assert.deepEqual(rolled.olderPolls, terms[0].polls);
assert.deepEqual(normalizeGameState(rolled).olderPolls, terms[0].polls);
console.log('Political history verified · old saves, snapshots, repeat loads, poll retention and randomness');
