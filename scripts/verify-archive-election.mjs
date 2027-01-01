// Focused checks for the compact completed-election archive snapshot.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({
  stdin: {
    contents: `
      export { archiveElection } from './src/lib/archiveElection';
      export { getCountryDistrictsForMode } from './src/lib/districts';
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
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { archiveElection, getCountryDistrictsForMode, VALUES } = module.exports;

function candidate(id, party, name, colour, isPlayer = false, vals = VALUES.map((_, i) => id * 10 + i)) {
  return { id, party, name, colour, is_player: isPlayer, vals };
}

const values = Object.fromEntries(VALUES.map((key, index) => [key, index * 10 - 30]));

// 1. National PR: core totals, leaders/colours/ideology, mood, blocs, transfers,
// and a detached snapshot that does not retain electorate rows or map geometry.
const red = candidate(1, 'Red', 'Rae Red', '#ef4444', true, VALUES.map((_, i) => i + 1));
const blue = candidate(2, 'Blue', 'Bea Blue', '#3b82f6', false, VALUES.map((_, i) => -i - 1));
const transfer = { from: 'Red', to: 'Blue', count: 12, fromTotal: 60, percentage: 20 };
const nationalState = {
  country: 'UK',
  countryData: { pop: 2000, scale: 100, vals: values },
  candidates: [red, blue],
  playerCandidate: red,
  pollResults: [
    { candidate: red, votes: 700, percentage: 58.33 },
    { candidate: blue, votes: 500, percentage: 41.67 },
  ],
  electoralSystem: { mode: 'national-pr' },
  campaignTerm: 2,
  completedCampaignWeeks: 4,
  currentPoll: 3,
  totalPolls: 3,
  incumbentGovernment: ['Blue'],
  blocStats: [{ blocName: 'Urban', percentages: { Red: 60, Blue: 40 } }],
  postElectionStats: { voterTransfers: [transfer] },
  votingData: [[1, 2, 3]],
};
const nationalBefore = JSON.stringify(nationalState);
const national = archiveElection(nationalState);
assert.equal(JSON.stringify(nationalState), nationalBefore, 'archiving must not mutate the game state');
assert.equal(national.term, 2);
assert.equal(national.week, 7, 'week should be campaign-wide across completed terms');
const opening = archiveElection(nationalState, { term: 0, week: 0, early: false, incumbents: [] });
assert.equal(opening.term, 0, 'opening election archives as Term 0');
assert.equal(opening.week, 0, 'opening election archives at Week 0');
assert.equal(opening.early, false, 'opening election is not an early/snap election');
assert.deepEqual(opening.incumbents, [], 'opening election has no prior incumbents');
assert.equal(national.country, 'UK');
assert.equal(national.mode, 'national-pr');
assert.equal(national.early, false);
assert.equal(national.scale, 100);
assert.equal(national.electorate, 2000);
assert.equal(national.turnout, 60, 'turnout is votes cast over electorate');
assert.deepEqual(national.mood, VALUES.map(key => values[key]));
assert.deepEqual(national.incumbents, ['Blue']);
assert.equal(national.parties.length, 2);
assert.equal(national.parties[0].party, 'Red');
assert.equal(national.parties[0].leader, 'Rae Red');
assert.equal(national.parties[0].colour, '#ef4444');
assert.equal(national.parties[0].isPlayer, true);
assert.deepEqual(national.parties[0].ideology, red.vals);
assert.equal(national.parties[0].seats, undefined, 'national PR has no district seats');
assert.notEqual(national.parties[0].ideology, red.vals, 'ideology must be cloned');
assert.deepEqual(national.transfers, [transfer]);
assert.notEqual(national.transfers, nationalState.postElectionStats.voterTransfers);
assert.deepEqual(national.blocs, [{ name: 'Urban', percentages: { Red: 60, Blue: 40 } }]);
assert.equal('votingData' in national, false);
assert.equal(JSON.stringify(national).includes('"path"'), false, 'map geometry must not be saved');
red.vals[0] = 999;
transfer.count = 999;
assert.notEqual(national.parties[0].ideology[0], 999, 'snapshot must not share candidate ideology arrays');
assert.equal(national.transfers[0].count, 12, 'snapshot must not share transfer entries');

// 2. Snap election: early flag and reported district geography.
const malta = getCountryDistrictsForMode('MALTA', 'district-pr');
assert.ok(malta && malta.districts.length >= 3, 'MALTA district map is required for the archive test');
const d1 = malta.districts[0];
const d2 = malta.districts[1];
const d3 = malta.districts[2];
const snapState = {
  ...nationalState,
  country: 'MALTA',
  countryData: { ...nationalState.countryData, pop: 1000 },
  electoralSystem: { mode: 'district-pr' },
  totalPolls: 10,
  currentPoll: 4,
  snapElection: { calledWeek: 1, electionWeek: 4, party: 'Red', leader: 'Rae Red' },
  pollResults: [
    { candidate: red, votes: 520, percentage: 52, seats: 2 },
    { candidate: blue, votes: 480, percentage: 48, seats: 1 },
  ],
  districtResults: {
    mode: 'district-pr',
    districts: [
      { districtId: d1.id, votes: { 1: 600, 2: 400 }, squeezed: [], race: [], winners: [1], seats: {} },
      { districtId: d2.id, votes: { 1: 500, 2: 500 }, squeezed: [], race: [], winners: [1], seats: {} },
      { districtId: d3.id, votes: { 1: 450, 2: 550 }, squeezed: [], race: [], winners: [2], seats: {} },
    ],
    groups: [],
    seatsByParty: { 1: 2, 2: 1 },
    totalSeats: 3,
  },
};
const snap = archiveElection(snapState);
assert.equal(snap.early, true, 'a snap election is marked early');
assert.equal(snap.mode, 'district-pr');
assert.equal(snap.totalSeats, 3);
assert.equal(snap.parties[0].seats, 2);
assert.equal(snap.holders[d1.id], 1);
assert.equal(snap.holders[d2.id], undefined, 'exact district ties are omitted');
assert.equal(snap.holders[d3.id], 2);
assert.deepEqual(snap.closest.map(contest => contest.name), [d3.name, d1.name]);
assert.equal(snap.closest[0].winner, 'Blue');
assert.equal(snap.closest[0].runnerUp, 'Red');
assert.equal(snap.closest[0].margin, 10);
assert.equal(snap.closest[1].winner, 'Red');
assert.equal(snap.closest[1].runnerUp, 'Blue');
assert.equal(snap.closest[1].margin, 20);
assert.equal(snap.regions.length, 3, 'district regions use the loaded map names');
const regionOne = snap.regions.find(region => region.name === d1.name);
assert.ok(regionOne);
assert.equal(regionOne.shares.Red, 60);
assert.equal(regionOne.shares.Blue, 40);

// 3. Presidential: first-round party rows, cloned rounds and map-labelled regions.
const sordland = getCountryDistrictsForMode('SORDLAND', 'national-pr');
assert.ok(sordland && sordland.districts.length >= 2, 'SORDLAND map is required for the archive test');
const s1 = sordland.districts[0];
const s2 = sordland.districts[1];
const p1 = candidate(11, 'Free', 'Fina Free', '#16a34a', true);
const p2 = candidate(12, 'Unity', 'Una Unity', '#f97316', false);
const presidential = {
  system: 'two-round',
  firstRound: {
    round: 1,
    results: [
      { candidateId: 11, party: 'Free', leader: 'Fina Free', colour: '#16a34a', isPlayer: true, votes: 600, percentage: 55 },
      { candidateId: 12, party: 'Unity', leader: 'Una Unity', colour: '#f97316', isPlayer: false, votes: 500, percentage: 45 },
    ],
    regions: {
      leaders: { [s1.id]: 11, [s2.id]: 12 },
      shares: {
        [s1.id]: { 11: 60, 12: 40 },
        [s2.id]: { 11: 45, 12: 55 },
      },
    },
  },
  winnerId: 11,
  runoff: false,
};
const presidentialState = {
  ...nationalState,
  country: 'SORDLAND',
  countryData: { ...nationalState.countryData, pop: 2000 },
  campaignType: 'presidential',
  electoralSystem: { mode: 'national-pr' },
  candidates: [p1, p2],
  playerCandidate: p1,
  pollResults: [],
  presidential,
  incumbentGovernment: [],
};
const archive = archiveElection(presidentialState);
assert.equal(archive.mode, 'national-pr');
assert.equal(archive.early, false);
assert.deepEqual(archive.parties.map(party => party.party), ['Free', 'Unity']);
assert.deepEqual(archive.parties[0].ideology, p1.vals);
assert.equal(archive.presidential.winnerId, 11);
assert.notEqual(archive.presidential, presidential, 'presidential result must be cloned');
assert.notEqual(archive.presidential.firstRound.results[0], presidential.firstRound.results[0]);
assert.equal(archive.holders[s1.id], 11);
assert.equal(archive.holders[s2.id], 12);
assert.deepEqual(archive.regions.map(region => region.name), [s1.name, s2.name].sort((a, b) => a.localeCompare(b)));
const region = archive.regions.find(item => item.name === s1.name);
assert.equal(region.shares.Free, 60);
assert.equal(region.shares.Unity, 40);
presidential.firstRound.results[0].votes = 1;
presidential.firstRound.regions.shares[s1.id][11] = 1;
assert.equal(archive.presidential.firstRound.results[0].votes, 600, 'presidential results must be immutable');
assert.equal(archive.regions.find(item => item.name === s1.name).shares.Free, 60);

console.log('Archive election verification passed · national PR, snap districts, map regions, presidential clone');
