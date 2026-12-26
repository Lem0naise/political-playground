#!/usr/bin/env node
// Deterministic verification for electoral-system, save-normalization and
// party-continuity logic introduced for Political Playground 2.0.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Electoral logic verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import {
  allocateDistrictSeats,
  comparePollResults,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import { prepareCountry } from ${JSON.stringify(path.join(root, 'src/lib/setupParties.ts'))};
import {
  successorCabinet,
  successorLocalAffiliations,
} from ${JSON.stringify(path.join(root, 'src/lib/partyContinuity.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { recoverCaretaker } from ${JSON.stringify(path.join(root, 'src/lib/governmentConfidence.ts'))};
import { restoreCoalitionState } from ${JSON.stringify(path.join(root, 'src/lib/coalitionFlow.ts'))};
import {
  districtAllowsParty,
  getCountryDistricts,
  hasApplicableScope,
  sanitizePartyScope,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import { finalizePresidentialElection } from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. Poll result ordering has a stable tie-break (share, votes, ID).
const tieRows = [
  { candidate: { id: 3, party: 'Gamma', vals: [], colour: '#333333', name: 'G' }, percentage: 20, votes: 100 },
  { candidate: { id: 1, party: 'Alpha', vals: [], colour: '#111111', name: 'A' }, percentage: 20, votes: 100 },
  { candidate: { id: 2, party: 'Beta', vals: [], colour: '#222222', name: 'B' }, percentage: 20, votes: 110 },
];
const compared = [...tieRows].sort(comparePollResults);
assert(compared.map(row => row.candidate.id).join(',') === '2,1,3',
  \`comparePollResults tie-break expected 2,1,3, got \${compared.map(row => row.candidate.id)}\`);
const seatTie = tieRows.map((row, index) => ({ ...row, seats: index === 0 ? 10 : index === 1 ? 10 : 5 }));
const byMandate = sortResultsByMandate(seatTie);
assert(byMandate.map(row => row.candidate.id).join(',') === '1,3,2',
  \`sortResultsByMandate tie-break expected 1,3,2, got \${byMandate.map(row => row.candidate.id)}\`);

// 2. FPTP districts with no positive vote award no seat.
const fptpConfig = {
  mapKind: 'synthetic', modes: ['district-fptp'],
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [],
};
const fptp = allocateDistrictSeats('district-fptp', fptpConfig, [
  { districtId: 'a', votes: { 1: 0, 2: 0 } },
  { districtId: 'b', votes: { 1: 12, 2: 8 } },
], [1, 2]);
assert((fptp.seatsByParty['1'] ?? 0) === 1, 'FPTP should award the positive-vote district to party 1');
assert(!fptp.seatsByParty['2'], 'FPTP zero-vote district must not award a seat');
assert(fptp.districts[0].winners.length === 0, 'zero-vote district should have no winner');
assert(fptp.districts[1].winners[0] === 1, 'positive-vote district should elect party 1');

// 3. D'Hondt vs Sainte-Laguë and national-list seat totals.
const nl = getCountryDistricts('NETHERLANDS');
assert(nl && nl.groups[0].allocation === 'd-hondt', 'Netherlands national list should use D’Hondt');
const tallies = nl.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 } : {},
}));
const nlResult = allocateDistrictSeats('district-pr', nl, tallies, [1, 2, 3, 4, 5]);
assert(nlResult.totalSeats === 150, 'Netherlands should allocate 150 seats');
assert(Object.values(nlResult.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 150, 'Netherlands seat totals must sum to 150');
const sainteLagueConfig = {
  ...nl,
  groups: [{ ...nl.groups[0], seats: 5, allocation: 'sainte-lague' }],
};
const dHondtSmall = { ...nl, groups: [{ ...nl.groups[0], seats: 5 }] };
const smallResult = allocateDistrictSeats('district-pr', dHondtSmall, tallies, [1, 2, 3, 4, 5]);
const slResult = allocateDistrictSeats('district-pr', sainteLagueConfig, tallies, [1, 2, 3, 4, 5]);
assert(JSON.stringify(smallResult.seatsByParty) !== JSON.stringify(slResult.seatsByParty),
  'D’Hondt and Sainte-Laguë should allocate the 5-seat fixture differently');
assert(Object.values(smallResult.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 5, '5-seat fixture must total 5');
assert(nlResult.seatsByParty['1'] === nlResult.groups[0].seats['1'], 'single-group allocation should mirror seatsByParty');

// 4. Country setup clamps ideology offsets to [-100, 100].
const extreme = { vals: { prog_cons: 100, nat_glob: -100, env_eco: 100, soc_cap: -100, pac_mil: 100, auth_ana: -100, rel_sec: 100 } };
for (let i = 0; i < 40; i++) {
  const prepared = prepareCountry(extreme);
  for (const value of Object.values(prepared.vals)) {
    assert(value >= -100 && value <= 100, \`prepareCountry produced out-of-range axis value \${value}\`);
  }
}

// 5. Successor cabinet deduplicates merged holders, caps slots, drops empty offices.
const cabinet = successorCabinet({
  Finance: ['A', 'B'],
  'Junior Ministers': ['A', 'A', 'B', 'B', 'B'],
  'Deputy Prime Minister': ['B'],
}, new Map([['A', 'Merged'], ['B', 'Merged']]), ['Merged']);
assert(JSON.stringify(cabinet) === JSON.stringify({ Finance: ['Merged'], 'Junior Ministers': ['Merged'] }),
  \`successorCabinet expected deduped Finance/Junior Ministers, got \${JSON.stringify(cabinet)}\`);

// 6. Local slate merger keeps both slates' opening support.
const local = {
  seed: 1, nextRaceWeek: 1, mayors: {}, history: [],
  race: {
    cityId: 'test', startWeek: 1, voteWeek: 3,
    nominees: [
      { id: 'n1', name: 'One', party: 'Alpha', colour: '#112233', partyId: 1 },
      { id: 'n2', name: 'Two', party: 'Beta', colour: '#445566', partyId: 2 },
      { id: 'n3', name: 'Three', party: 'Gamma', colour: '#778899', partyId: 3 },
    ],
    opening: { n1: 20, n2: 10, n3: 70 },
    playerNomineeId: 'n1',
  },
};
const before = [
  { id: 1, party: 'Alpha' }, { id: 2, party: 'Beta' }, { id: 3, party: 'Gamma' },
];
const after = [{ id: 1, party: 'Alpha' }, { id: 4, party: 'Gamma' }];
const mergeNames = new Map([['Alpha', 'Alpha'], ['Beta', 'Alpha']]);
const mergedLocal = successorLocalAffiliations(local, before, after, mergeNames);
const race = mergedLocal.race;
assert(race.nominees.length === 2, \`merged race expected 2 slates, got \${race.nominees.length}\`);
const mergedOpening = Object.values(race.opening).reduce((sum, value) => sum + value, 0);
assert(Math.abs(mergedOpening - 100) < 0.001, \`merged opening shares should total 100, got \${mergedOpening}\`);
const gamma = race.nominees.find(nominee => nominee.party === 'Gamma');
const alpha = race.nominees.find(nominee => nominee.party === 'Alpha');
assert(gamma && alpha, 'merged race should keep Alpha and Gamma');
assert(Math.abs(race.opening[alpha.id] - 30) < 0.01 && Math.abs(race.opening[gamma.id] - 70) < 0.01,
  \`merged opening expected 30/70, got \${race.opening[alpha.id]}/\${race.opening[gamma.id]}\`);
// A separate fixture where total opening is already 100 must keep the 30% sum.
const local2 = { ...local, race: { ...local.race, opening: { n1: 20, n2: 10, n3: 70 } } };
const merged2 = successorLocalAffiliations(local2, before, after, mergeNames);
assert(Math.abs(merged2.race.opening[merged2.race.nominees.find(n => n.party === 'Alpha').id] - 30) < 0.01,
  'merged slate should keep the 20+10 opening share');

// 7. Save normalization rejects corrupt rosters and repairs presidential metadata.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'FRANCE', phase: 'campaign', totalPolls: 10, currentPoll: 3, countryData,
  candidates: [
    candidate(1, 'Alpha', { is_player: true, launchPollsRemaining: 4, scope: [' Bretagne ', 'England', 'Bretagne', ''] }),
    candidate(2, 'Beta'),
  ],
  playerCandidate: { id: 1, party: 'Alpha', name: 'Alpha leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0] },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-fptp' },
  districtResults: { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'France presidential campaign type should survive');
assert(normalized.electoralSystem?.mode === 'national-pr', 'presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'presidential save must clear district results');
assert(normalized.playerCandidate === normalized.candidates[0], 'playerCandidate must resolve to normalized roster entry');
assert((normalized.playerCandidate?.nascent_penalty ?? 0) > 0, 'legacy launchPollsRemaining should migrate to nascent penalty');
assert(normalized.playerCandidate?.scope === undefined,
  \`presidential save should drop even valid domestic scopes, got \${JSON.stringify(normalized.playerCandidate?.scope)}\`);
assert(normalized.candidates.every(candidate => candidate.scope === undefined), 'presidential saves have no scopes');

// Foreign scopes are dropped in France, while valid UK scopes survive in UK.
const franceParliamentarySave = structuredClone(rawSave);
franceParliamentarySave.campaignType = 'parliamentary';
franceParliamentarySave.electoralSystem = { mode: 'national-pr' };
delete franceParliamentarySave.districtResults;
franceParliamentarySave.candidates = [
  candidate(1, 'Conservatives', { is_player: true, scope: ['England', 'Scotland', 'Wales'] }),
  candidate(2, 'Renaissance', { scope: [' Bretagne ', 'Bretagne', 'England', ''] }),
  candidate(3, 'Unknown', { scope: ['Atlantis'] }),
];
const franceParliamentary = normalizeGameState(franceParliamentarySave);
assert(franceParliamentary, 'valid France parliamentary save should normalize');
assert(franceParliamentary.candidates[0].scope === undefined,
  'foreign UK scope must be removed in a France save');
assert(JSON.stringify(franceParliamentary.candidates[1].scope) === JSON.stringify(['Bretagne']),
  'valid domestic French scope should be trimmed/deduped and kept');
assert(franceParliamentary.candidates[2].scope === undefined,
  'scope matching no French district place must be removed');

const ukScopedSave = structuredClone(rawSave);
ukScopedSave.country = 'UK';
ukScopedSave.campaignType = 'parliamentary';
ukScopedSave.electoralSystem = { mode: 'district-fptp' };
delete ukScopedSave.districtResults;
ukScopedSave.candidates = [
  candidate(1, 'Conservatives', { is_player: true, scope: [' England ', 'Scotland', 'Wales', 'England', ''] }),
  candidate(2, 'SNP', { scope: ['Scotland'] }),
  candidate(3, 'Plaid Cymru', { scope: ['Wales'] }),
];
const ukScoped = normalizeGameState(ukScopedSave);
assert(ukScoped, 'valid UK parliamentary save should normalize');
assert(JSON.stringify(ukScoped.candidates[0].scope) === JSON.stringify(['England', 'Scotland', 'Wales']),
  'UK-wide scope should be trimmed/deduped and preserved in UK');
assert(JSON.stringify(ukScoped.candidates[1].scope) === JSON.stringify(['Scotland']),
  'SNP Scotland scope must survive UK save normalization');
assert(JSON.stringify(ukScoped.candidates[2].scope) === JSON.stringify(['Wales']),
  'Plaid Cymru Wales scope must survive UK save normalization');

const duplicateIds = structuredClone(rawSave);
duplicateIds.candidates[1].id = 1;
assert(normalizeGameState(duplicateIds) === null, 'duplicate candidate IDs must be rejected');
const duplicateParties = structuredClone(rawSave);
duplicateParties.candidates[1].party = ' Alpha ';
assert(normalizeGameState(duplicateParties) === null, 'duplicate trimmed party names must be rejected');
const unsupportedPresidential = structuredClone(rawSave);
unsupportedPresidential.country = 'UK';
unsupportedPresidential.electoralSystem = { mode: 'district-fptp' };
const ukNormalized = normalizeGameState(unsupportedPresidential);
assert(ukNormalized?.campaignType === 'parliamentary', 'presidential type must fall back for unsupported countries');

// Valid PR district results round-trip; duplicates are rejected.
const districtEntries = nl.districts.map(district => ({
  districtId: district.id, votes: { '1': 10 }, seats: {}, winners: [1], squeezed: [], race: [],
}));
const districtRaw = structuredClone(rawSave);
districtRaw.country = 'NETHERLANDS';
districtRaw.campaignType = 'parliamentary';
districtRaw.electoralSystem = { mode: 'district-pr' };
districtRaw.districtResults = {
  mode: 'district-pr',
  districts: districtEntries,
  groups: [{ groupId: nl.groups[0].id, votes: { '1': 100 }, seats: { '1': 150 } }],
  seatsByParty: { '1': 150 },
  totalSeats: 150,
};
const districtNormalized = normalizeGameState(districtRaw);
assert(districtNormalized?.districtResults?.districts.length === 20, 'valid Netherlands district results should load');
const duplicateDistricts = structuredClone(districtRaw);
duplicateDistricts.districtResults.districts[1] = { ...duplicateDistricts.districtResults.districts[0] };
assert(normalizeGameState(duplicateDistricts)?.districtResults === undefined,
  'duplicate district result entries must be dropped during normalization');
const badSeatTotal = structuredClone(districtRaw);
badSeatTotal.districtResults.seatsByParty = { '1': 120 };
assert(normalizeGameState(badSeatTotal)?.districtResults === undefined,
  'district seat totals inconsistent with totalSeats must be dropped');

// USA Senate FPTP district results round-trip with 50 single-member states.
const usa = getCountryDistricts('USA');
const senateEntries = usa.districts.map(district => ({
  districtId: district.id, votes: { '1': 60, '2': 40 }, seats: { '1': 1 }, winners: [1], squeezed: [], race: [],
}));
const senateRaw = structuredClone(rawSave);
senateRaw.country = 'USA';
senateRaw.campaignType = 'parliamentary';
senateRaw.electoralSystem = { mode: 'district-fptp' };
senateRaw.districtResults = {
  mode: 'district-fptp',
  districts: senateEntries,
  groups: [],
  seatsByParty: { '1': 50 },
  totalSeats: 50,
};
const senateNormalized = normalizeGameState(senateRaw);
assert(senateNormalized?.electoralSystem?.mode === 'district-fptp', 'USA Senate FPTP mode must survive save normalization');
assert(senateNormalized?.districtResults?.totalSeats === 50
  && senateNormalized.districtResults.districts.length === 50
  && senateNormalized.districtResults.groups.length === 0,
  'USA Senate FPTP results should normalize to 50 districts and no PR groups');
const senateBadCount = structuredClone(senateRaw);
senateBadCount.districtResults.seatsByParty = { '1': 51 };
assert(normalizeGameState(senateBadCount)?.districtResults === undefined,
  'USA Senate FPTP seat totals must not exceed totalSeats');

// 8. Presidential saves bypass caretaker/coalition recovery.
const presidentialState = { campaignType: 'presidential', phase: 'campaign', currentPoll: 5 };
assert(recoverCaretaker(presidentialState) === presidentialState, 'recoverCaretaker must skip presidential campaigns');
assert(restoreCoalitionState(presidentialState) === presidentialState, 'restoreCoalitionState must skip presidential campaigns');

// 9. Scope sanitization and district eligibility helpers.
const franceConfig = getCountryDistricts('FRANCE');
const ukConfig = getCountryDistricts('UK');
assert(franceConfig && ukConfig, 'France and UK district configs should exist');
assert(sanitizePartyScope(['England', 'Scotland', 'Wales'], 'FRANCE', 'presidential') === undefined,
  'presidential campaigns ignore all scopes');
assert(sanitizePartyScope(['England', 'Scotland', 'Wales'], 'FRANCE', 'parliamentary') === undefined,
  'foreign scopes are irrelevant in France');
assert(JSON.stringify(sanitizePartyScope([' Bretagne ', 'Bretagne', 'England', ''], 'FRANCE', 'parliamentary'))
  === JSON.stringify(['Bretagne']), 'French scope keeps only domestic places');
assert(JSON.stringify(sanitizePartyScope([' England ', 'Scotland', 'Wales', 'England'], 'UK', 'parliamentary'))
  === JSON.stringify(['England', 'Scotland', 'Wales']), 'UK scope is trimmed/deduped and preserved');
assert(sanitizePartyScope(['Scotland'], 'UK', 'presidential') === undefined,
  'presidential mode clears even valid UK scopes');
assert(!hasApplicableScope({ scope: ['England', 'Scotland', 'Wales'] }, 'FRANCE', 'parliamentary'),
  'UK party has no applicable scope in France');
assert(!hasApplicableScope({ scope: ['Bretagne'] }, 'FRANCE', 'presidential'),
  'presidential candidates never have an applicable scope');
assert(hasApplicableScope({ scope: ['Bretagne'] }, 'FRANCE', 'parliamentary'),
  'French regional scope applies in French parliamentary mode');
assert(hasApplicableScope({ scope: ['Scotland'] }, 'UK', 'parliamentary'),
  'SNP scope applies in UK parliamentary mode');
assert(!hasApplicableScope({ scope: ['Scotland'] }, 'FRANCE', 'parliamentary'),
  'SNP scope does not apply in France');
const franceDistrict = franceConfig.districts[0];
assert(districtAllowsParty(franceDistrict, { scope: ['England', 'Scotland', 'Wales'] }, franceConfig),
  'districtAllowsParty treats a foreign-only scope as unscoped');
assert(!districtAllowsParty({ nation: 'England' }, { scope: ['Scotland'] }, ukConfig),
  'SNP must not contest English districts in UK');
assert(districtAllowsParty({ nation: 'Scotland' }, { scope: ['Scotland'] }, ukConfig),
  'SNP still contests Scottish districts in UK');
assert(districtAllowsParty({ nation: 'Wales' }, { scope: ['Wales'] }, ukConfig),
  'Plaid Cymru still contests Welsh districts in UK');

// 10. French presidential fixture: Georgian-style unscoped parties and
// UK-scoped parties both get real votes, even when a district config is passed.
let seed = 0x5eed1234;
Math.random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const franceFixtureCountry = { pop: 800, scale: 1000, vals, blocs: [] };
resetEngineState();
const votingData = generateVotingData(franceFixtureCountry);
assignVoterDistricts('FRANCE', franceFixtureCountry);
const fixtureCandidates = [
  createCandidate(1, 'Georgian Dream leader', 'Georgian Dream', 10, -5, 5, 0, 0, 5, 0, '#111111'),
  createCandidate(2, 'Unity leader', 'Unity - National Movement', -5, 5, -5, 0, 0, -5, 0, '#222222'),
  createCandidate(3, 'Conservative leader', 'Conservatives', 15, -10, 10, 5, 5, 10, 5, '#333333', undefined, undefined, ['England', 'Scotland', 'Wales']),
  createCandidate(4, 'Green leader', 'Green Party', -10, 10, -10, -5, -5, -10, -5, '#444444', undefined, undefined, ['England', 'Scotland', 'Wales']),
];
// Passing France's district config here mirrors the old usesDistricts path
// that zeroed scoped foreign parties in every French district.
const detailedPoll = conductPoll(votingData, fixtureCandidates, 1, franceFixtureCountry, false, undefined, undefined, undefined, franceConfig);
const scopedRows = detailedPoll.results.filter(row => row.candidate.scope?.length);
assert(scopedRows.length === 2, 'fixture should include two UK-scoped parties');
for (const row of scopedRows) {
  assert(row.votes > 0 && row.percentage > 0,
    'foreign-scoped party should not be zeroed in France: ' + row.candidate.party + ' got ' + row.votes);
}
const detailedShareSum = detailedPoll.results.reduce((sum, row) => sum + row.percentage, 0);
assert(Math.abs(detailedShareSum - 100) < 0.05, 'poll percentages should sum to 100, got ' + detailedShareSum);
const detailedVoteSum = detailedPoll.results.reduce((sum, row) => sum + row.votes, 0);
assert(detailedVoteSum > 0, 'poll votes should be nonzero');
const finalized = finalizePresidentialElection({
  country: 'FRANCE', results: detailedPoll.results, blocStats: detailedPoll.blocStats,
  votingData, countryData: franceFixtureCountry, candidates: fixtureCandidates, pollNumber: 1,
});
assert(finalized && finalized.firstRound.results.length === 4,
  'presidential finalize should return four first-round rows');
for (const row of finalized.firstRound.results) {
  assert(row.votes > 0 && row.percentage > 0, 'presidential first round should give nonzero votes to ' + row.party);
}
const firstRoundSum = finalized.firstRound.results.reduce((sum, row) => sum + row.percentage, 0);
assert(Math.abs(firstRoundSum - 100) < 0.05,
  'presidential first-round shares should sum to 100, got ' + firstRoundSum);
if (finalized.secondRound) {
  for (const row of finalized.secondRound.results) {
    assert(row.votes > 0 && row.percentage > 0, 'presidential runoff should give nonzero votes to ' + row.party);
  }
  const secondRoundSum = finalized.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
  assert(Math.abs(secondRoundSum - 100) < 0.05,
    'presidential runoff shares should sum to 100, got ' + secondRoundSum);
}

console.log('Electoral logic verification');
console.log('  Poll tie-breaks, FPTP zero-vote guard, D’Hondt vs Sainte-Laguë, national-list totals');
console.log('  prepareCountry clamping, cabinet continuity, merged local slate opening shares');
console.log('  Save normalization: presidential cleanup, duplicate rejection, player resolution, district validation');
console.log('  USA Senate FPTP fixture: 49/1 seats and 50-state save round-trip');
console.log('  Scope sanitization and presidential foreign-scope poll fixture');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'electoral-logic-'));
try {
  const entry = path.join(tempDir, 'verify-electoral-logic.ts');
  const bundle = path.join(tempDir, 'verify-electoral-logic.mjs');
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
  execFileSync(process.execPath, [bundle], { cwd: root, stdio: 'inherit' });
} catch (error) {
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
