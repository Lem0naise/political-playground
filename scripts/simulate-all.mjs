// Seeded poll-kernel regression check. Hold the roster fixed to isolate voting
// and seat allocation from weekly decisions, coalitions and party lifecycle.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  runs: { type: 'string', default: '1' }, weeks: { type: 'string', default: '2' },
  seed: { type: 'string', default: '83' }, country: { type: 'string' },
} });
const runs = Number(values.runs);
const weeks = Number(values.weeks);
assert.ok(Number.isSafeInteger(runs) && runs > 0 && Number.isSafeInteger(weeks) && weeks > 0);
assert.ok(Number.isSafeInteger(Number(values.seed)));
const bundle = await build({
  stdin: { contents: `
    export * from '@/lib/gameEngine';
    export * from '@/lib/districts';
    export { allocateDistrictSeats } from '@/lib/electoralSystems';
    export { prepareCountry, collectSetupParties } from '@/lib/setupParties';
    export { VALUES } from '@/types/game';
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'esm', tsconfig: 'tsconfig.json',
});
const engine = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const countries = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const parties = JSON.parse(readFileSync('public/data/parties.json', 'utf8'));
const requested = values.country?.toUpperCase();
const selected = requested && countries[requested] ? [requested] : requested?.split(',') ?? Object.keys(countries);
const originalRandom = Math.random;
try {
  for (const country of selected) {
    assert.ok(countries[country], 'Unknown country ' + country);
    const defaultRoster = parties[country]?.length;
    const roster = engine.collectSetupParties(parties, defaultRoster ? [country] : ['UK', 'FRANCE']);
    assert.ok(roster.length, country + ' missing test roster');
    const mode = engine.availableElectionModes(country).find(mode => mode !== 'national-pr');
    const config = engine.getCountryDistrictsForMode(country, mode);
    let turnout = 0;
    let maxSwing = 0;
    for (let run = 0; run < runs; run++) {
      let seed = Number(values.seed) + run;
      for (const char of country) seed = Math.imul(seed, 31) + char.charCodeAt(0);
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
      engine.resetEngineState();
      const data = engine.prepareCountry(structuredClone(countries[country]));
      const candidates = roster.map((p, i) => engine.createCandidate(i, p.name, p.party,
        ...engine.VALUES.map(axis => p[axis]), p.colour, p.swing, p.nascent_penalty,
        engine.sanitizePartyScope(p.scope, country, 'parliamentary'), p.coalition));
      const voters = engine.generateVotingData(data);
      const district = mode || candidates.some(p => p.scope?.length) ? config : undefined;
      if (district) engine.assignVoterDistricts(country, data, district);
      const previous = new Map();
      for (let week = 1; week <= weeks; week++) {
        const poll = engine.conductPoll(voters, candidates, week, data, false, undefined, undefined, undefined, district);
        if (week === 1) engine.snapshotInitialChoices(candidates);
        const votes = poll.results.reduce((sum, row) => sum + row.votes, 0);
        assert.ok(votes >= 0 && votes <= data.pop, country + ' invalid turnout');
        turnout += votes / data.pop;
        for (const row of poll.results) {
          assert.ok(row.percentage >= 0 && row.percentage <= 100, country + ' invalid vote share');
          const id = row.candidate.id;
          if (previous.has(id)) maxSwing = Math.max(maxSwing, Math.abs(previous.get(id) - row.percentage));
          previous.set(id, row.percentage);
        }
        if (mode && week === weeks) {
          assert.ok(poll.districtVotes, country + ' missing district votes');
          const result = engine.allocateDistrictSeats(mode, district, poll.districtVotes, candidates);
          const seats = Object.values(result.seatsByParty);
          assert.ok(seats.every(n => Number.isInteger(n) && n >= 0) && result.totalSeats > 0);
          assert.equal(seats.reduce((a, b) => a + b, 0), result.totalSeats, country + ' seats');
        }
      }
      const transfers = engine.getVoterTransferMatrix(candidates);
      assert.equal(transfers.reduce((sum, row) => sum + row.count, 0), data.pop, country + ' transfers');
    }
    console.log(country + (defaultRoster ? '' : ' (UK/France test roster)'), mode ?? 'national-pr', (100 * turnout / runs / weeks).toFixed(1) + '% turnout',
      maxSwing.toFixed(2) + ' pp maximum swing', maxSwing >= 10 ? 'REVIEW' : '');
  }
} finally {
  Math.random = originalRandom;
}
