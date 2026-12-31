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
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  applyIncumbentAdvantage,
  applyTacticalSqueeze,
  comparePollResults,
  INCUMBENT_ADVANTAGE_POINTS,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import { calibrateDistrictBlocShares } from ${JSON.stringify(path.join(root, 'src/lib/districtProjection.ts'))};
import { countryOrderWeights, orderCountryEntries } from ${JSON.stringify(path.join(root, 'src/lib/countryOrder.ts'))};
import { prepareCountry } from ${JSON.stringify(path.join(root, 'src/lib/setupParties.ts'))};
import {
  successorCabinet,
  successorLocalAffiliations,
} from ${JSON.stringify(path.join(root, 'src/lib/partyContinuity.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildSittingParliament, buildPreviousElection } from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};
import {
  governmentPollingShare,
  governmentProjectedSeats,
  sittingGovernmentSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/governmentConfidence.ts'))};
import { recordGovernmentHistory } from ${JSON.stringify(path.join(root, 'src/lib/pollingHistory.ts'))};
import { recoverCaretaker } from ${JSON.stringify(path.join(root, 'src/lib/governmentConfidence.ts'))};
import { advanceCoalition, restoreCoalitionState, startGovernmentFormation } from ${JSON.stringify(path.join(root, 'src/lib/coalitionFlow.ts'))};
import {
  districtAllowsParty,
  getAllDistrictIds,
  getCountryDistricts,
  getCountryDistrictsForMode,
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
import {
  PRESIDENTIAL_COUNTRIES,
  buildPresidentialResultRows,
  finalizePresidentialElection,
  presidentialMapUnitKey,
  presidentialMapUnits,
  presidentialSystemForCountry,
  projectElectoralCollegeStates,
  supportsPresidentialCampaign,
  usElectoralCollegeSummary,
  US_ELECTORAL_COLLEGE_MAJORITY,
  US_ELECTORAL_COLLEGE_TOTAL,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
  PRESIDENTIAL_REVEAL_MIN_MS,
  PRESIDENTIAL_REVEAL_CLOSE_EXTRA_MS,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};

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

// 2b. Small local incumbent-party advantage conserves votes and can only flip
// genuinely close seats.
assert(INCUMBENT_ADVANTAGE_POINTS === 2, 'local incumbency advantage should stay small (2 points)');
const incumbentRaw = { 1: 50, 2: 30, 3: 20 };
const incumbentBoosted = applyIncumbentAdvantage(incumbentRaw, [1, 2, 3], 2);
const incumbentTotal = Object.values(incumbentBoosted).reduce((sum, votes) => sum + votes, 0);
assert(JSON.stringify(incumbentRaw) === JSON.stringify({ 1: 50, 2: 30, 3: 20 }),
  'incumbency advantage must not mutate raw district votes');
assert(Math.abs(incumbentTotal - 100) < 1e-9, 'incumbency advantage should conserve total votes');
assert(Math.abs(incumbentBoosted[2] - 32) < 1e-9,
  \`incumbent should gain \${INCUMBENT_ADVANTAGE_POINTS} points, got \${incumbentBoosted[2]}\`);
const incumbentConfig = {
  ...fptpConfig,
  districts: [{ ...fptpConfig.districts[0] }],
};
const incumbentCandidates = [{ id: 1, party: 'Alpha' }, { id: 2, party: 'Beta' }];
const closeTallies = [{ districtId: 'a', votes: { 1: 510, 2: 490 } }];
const plainClose = allocateDistrictSeats('district-fptp', incumbentConfig, closeTallies, incumbentCandidates);
assert(plainClose.districts[0].winners[0] === 1, 'without incumbency the narrow leader should win');
const heldClose = allocateDistrictSeats('district-fptp', incumbentConfig, closeTallies, incumbentCandidates, undefined, {
  incumbentPartiesByDistrict: { a: 'Beta' },
});
assert(heldClose.districts[0].winners[0] === 2,
  'a 2-point local incumbent advantage should be able to hold a seat within 2 points');
const safeTallies = [{ districtId: 'a', votes: { 1: 800, 2: 200 } }];
const safeResult = allocateDistrictSeats('district-fptp', incumbentConfig, safeTallies, incumbentCandidates, undefined, {
  incumbentPartiesByDistrict: { a: 'Beta' },
});
assert(safeResult.districts[0].winners[0] === 1,
  'a small incumbent advantage must not overturn a landslide');

// 2c. Tactical squeeze sends each squeezed candidate's moved voters to their
// preferred second choice among the top two, with proportional fallback.
const squeezeRaw = { 1: 40, 2: 30, 3: 20 };
const close = (a, b) => Math.abs(a - b) < 1e-9;
const squeezeMoved = 20 * 0.15 * ((((30 - 20) / 90 * 100) - 5) / 15);
const squeezeToLeader = applyTacticalSqueeze(squeezeRaw, [1, 2, 3], {
  leaderId: '1', runnerUpId: '2', toLeader: { '3': 1 },
});
assert(close(squeezeToLeader.votes['3'], 20 - squeezeMoved)
  && close(squeezeToLeader.votes['1'], 40 + squeezeMoved)
  && close(squeezeToLeader.votes['2'], 30),
  \`second-choice squeeze should send all moved votes to the leader, got \${JSON.stringify(squeezeToLeader.votes)}\`);
const squeezeToRunner = applyTacticalSqueeze(squeezeRaw, [1, 2, 3], {
  leaderId: '1', runnerUpId: '2', toLeader: { '3': 0 },
});
assert(close(squeezeToRunner.votes['3'], 20 - squeezeMoved)
  && close(squeezeToRunner.votes['1'], 40)
  && close(squeezeToRunner.votes['2'], 30 + squeezeMoved),
  \`second-choice squeeze should send all moved votes to the runner-up, got \${JSON.stringify(squeezeToRunner.votes)}\`);
const squeezeReversed = applyTacticalSqueeze(squeezeRaw, [1, 2, 3], {
  leaderId: '2', runnerUpId: '1', toLeader: { '3': 0 },
});
assert(close(squeezeReversed.votes['1'], 40 + squeezeMoved) && close(squeezeReversed.votes['2'], 30),
  \`second-choice squeeze should invert shares when the top two swap order, got \${JSON.stringify(squeezeReversed.votes)}\`);
const squeezeFallback = applyTacticalSqueeze(squeezeRaw, [1, 2, 3]);
assert(close(squeezeFallback.votes['3'], 20 - squeezeMoved)
  && close(squeezeFallback.votes['1'], 40 + squeezeMoved * 4 / 7)
  && close(squeezeFallback.votes['2'], 30 + squeezeMoved * 3 / 7),
  \`tactical squeeze without second-choice data should keep the proportional fallback, got \${JSON.stringify(squeezeFallback.votes)}\`);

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

// USA Senate FPTP district results round-trip with 50 single-member states
// on the single-seat district-block layer, separate from the 435-seat House.
const usa = getCountryDistricts('USA');
const usaSenate = getCountryDistrictsForMode('USA', 'district-block');
const senateEntries = usaSenate.districts.map(district => ({
  districtId: district.id, votes: { '1': 60, '2': 40 }, seats: { '1': 2 }, winners: [1], squeezed: [], race: [],
}));
const senateRaw = structuredClone(rawSave);
senateRaw.country = 'USA';
senateRaw.campaignType = 'parliamentary';
senateRaw.electoralSystem = { mode: 'district-block' };
senateRaw.districtResults = {
  mode: 'district-block',
  districts: senateEntries,
  groups: [],
  seatsByParty: { '1': 100 },
  totalSeats: 100,
};
const senateNormalized = normalizeGameState(senateRaw);
assert(senateNormalized?.electoralSystem?.mode === 'district-block', 'USA Senate block mode must survive save normalization');
assert(senateNormalized?.districtResults?.mode === 'district-block'
  && senateNormalized?.districtResults?.totalSeats === 100
  && senateNormalized.districtResults.districts.length === 50
  && senateNormalized.districtResults.groups.length === 0,
  'USA Senate block results should normalize to 50 districts and no PR groups');
const senateBadCount = structuredClone(senateRaw);
senateBadCount.districtResults.seatsByParty = { '1': 101 };
assert(normalizeGameState(senateBadCount)?.districtResults === undefined,
  'USA Senate FPTP seat totals must not exceed totalSeats');
assert(usaSenate && usaSenate.districts.length === 50 && usaSenate.districts !== usa.districts
  && usaSenate.districts.every(district => district.seats === 2),
  'USA Senate mode should resolve to its dedicated 50-state, two-seats-each layer');

// Legacy USA Senate saves stored the mode as district-fptp with 50 state
// districts; migration must move the campaign, results and baselines to the
// new single-seat Senate key (district-block) instead of the House layer.
const legacySenateRaw = structuredClone(senateRaw);
legacySenateRaw.electoralSystem = { mode: 'district-fptp' };
legacySenateRaw.districtResults.mode = 'district-fptp';
const legacyStateHolders = Object.fromEntries(usaSenate.districts.map(district => [district.id, 'Alpha']));
legacySenateRaw.previousElection = {
  mode: 'district-fptp',
  seatsByParty: { Alpha: 100 },
  parties: ['Alpha', 'Beta'],
  districtHolders: legacyStateHolders,
};
legacySenateRaw.sittingParliament = {
  mode: 'district-fptp',
  seatsByParty: { Alpha: 100 },
  totalSeats: 100,
  parties: ['Alpha', 'Beta'],
  districtHolders: legacyStateHolders,
};
const legacySenateNormalized = normalizeGameState(legacySenateRaw);
assert(legacySenateNormalized?.electoralSystem?.mode === 'district-block',
  'legacy 50-state USA Senate save must migrate from district-fptp to district-block');
assert(legacySenateNormalized?.districtResults?.mode === 'district-block'
  && legacySenateNormalized.districtResults.totalSeats === 100
  && legacySenateNormalized.districtResults.districts.length === 50
  && legacySenateNormalized.districtResults.groups.length === 0,
  'legacy USA Senate results should migrate to district-block');
assert(legacySenateNormalized?.previousElection?.mode === 'district-block'
  && legacySenateNormalized?.sittingParliament?.mode === 'district-block',
  'legacy USA Senate election baselines should migrate to district-block');

// USA House results round-trip on the 435-district district-fptp mode layer.
const usaHouse = getCountryDistrictsForMode('USA', 'district-fptp');
assert(usaHouse && usaHouse.districts.length === 435 && usaHouse.groups.length === 435,
  'USA House mode should use 435 single-member districts');
const houseRaw = structuredClone(rawSave);
houseRaw.country = 'USA';
houseRaw.campaignType = 'parliamentary';
houseRaw.electoralSystem = { mode: 'district-fptp' };
houseRaw.districtResults = {
  mode: 'district-fptp',
  districts: usaHouse.districts.map(district => ({
    districtId: district.id,
    votes: { '1': 100 },
    seats: { '1': 1 },
    winners: [1],
    squeezed: [],
    race: [],
  })),
  groups: [],
  seatsByParty: { '1': 435 },
  totalSeats: 435,
};
const houseNormalized = normalizeGameState(houseRaw);
assert(houseNormalized?.electoralSystem?.mode === 'district-fptp', 'USA House FPTP mode must survive save normalization');
assert(houseNormalized?.districtResults?.mode === 'district-fptp'
  && houseNormalized?.districtResults?.totalSeats === 435
  && houseNormalized.districtResults.districts.length === 435
  && houseNormalized.districtResults.groups.length === 0,
  'USA House FPTP results should normalize to 435 districts and no PR groups');
const houseBadTotal = structuredClone(houseRaw);
houseBadTotal.districtResults.totalSeats = 50;
assert(normalizeGameState(houseBadTotal)?.districtResults === undefined,
  'USA House FPTP results must match the 435-district layer');

// Legacy 435-district House district-pr saves migrate to district-fptp, drop
// their one-seat PR groups and relabel stored election baselines.
const legacyHouseRaw = structuredClone(houseRaw);
legacyHouseRaw.electoralSystem = { mode: 'district-pr' };
legacyHouseRaw.districtResults = {
  mode: 'district-pr',
  districts: houseRaw.districtResults.districts,
  groups: usaHouse.groups.map(group => ({
    groupId: group.id,
    votes: { '1': 100 },
    seats: { '1': 1 },
  })),
  seatsByParty: { '1': 435 },
  totalSeats: 435,
};
const legacyHouseHolders = Object.fromEntries(usaHouse.districts.map(district => [district.id, 'Alpha']));
legacyHouseRaw.previousElection = {
  mode: 'district-pr',
  seatsByParty: { Alpha: 435 },
  parties: ['Alpha', 'Beta'],
  districtHolders: legacyHouseHolders,
};
legacyHouseRaw.sittingParliament = {
  mode: 'district-pr',
  seatsByParty: { Alpha: 435 },
  totalSeats: 435,
  parties: ['Alpha', 'Beta'],
  districtHolders: legacyHouseHolders,
};
const legacyHouseNormalized = normalizeGameState(legacyHouseRaw);
assert(legacyHouseNormalized?.electoralSystem?.mode === 'district-fptp',
  'legacy 435-district USA House save must migrate from district-pr to district-fptp');
assert(legacyHouseNormalized?.districtResults?.mode === 'district-fptp'
  && legacyHouseNormalized.districtResults.totalSeats === 435
  && legacyHouseNormalized.districtResults.districts.length === 435
  && legacyHouseNormalized.districtResults.groups.length === 0,
  'legacy 435-district USA House results should migrate to district-fptp with no PR groups');
assert(legacyHouseNormalized?.previousElection?.mode === 'district-fptp'
  && legacyHouseNormalized?.sittingParliament?.mode === 'district-fptp',
  'legacy USA House election baselines should migrate to district-fptp');

// Legacy 50-state at-large State proportional House results are not valid for
// the 435-district House layer; drop them but keep the campaign on House FPTP.
const oldStatePrRaw = structuredClone(rawSave);
oldStatePrRaw.country = 'USA';
oldStatePrRaw.campaignType = 'parliamentary';
oldStatePrRaw.electoralSystem = { mode: 'district-pr' };
oldStatePrRaw.districtResults = {
  mode: 'district-pr',
  districts: usa.districts.map(district => ({
    districtId: district.id, votes: { '1': 100 }, seats: { '1': district.name === 'California' ? 52 : 1 }, winners: [1], squeezed: [], race: [],
  })),
  groups: usa.groups.map(group => ({ groupId: group.id, votes: { '1': 100 }, seats: { '1': group.seats } })),
  seatsByParty: { '1': 435 },
  totalSeats: 435,
};
const oldStatePrNormalized = normalizeGameState(oldStatePrRaw);
assert(oldStatePrNormalized?.electoralSystem?.mode === 'district-fptp',
  'legacy 50-state USA House mode should migrate to House FPTP');
assert(oldStatePrNormalized?.districtResults === undefined,
  'legacy 50-state at-large USA House results should be dropped after the 435-district upgrade');
assert(getAllDistrictIds('USA')?.has('california') && getAllDistrictIds('USA')?.has('ca-12'),
  'USA save validation should accept both state and congressional district IDs');

// Incumbent district holders survive previous-election and sitting-parliament snapshots.
const holderFixtureState = {
  electoralSystem: { mode: 'district-fptp' },
  campaignTerm: 2,
  candidates: [
    { id: 1, party: 'Alpha' },
    { id: 2, party: 'Beta' },
  ],
  pollResults: [],
  districtResults: {
    mode: 'district-fptp',
    districts: [
      { districtId: 'alabama', votes: {}, squeezed: [], race: [], winners: [1], seats: { '1': 1 } },
      { districtId: 'alaska', votes: {}, squeezed: [], race: [], winners: [2], seats: { '2': 1 } },
    ],
    groups: [],
    seatsByParty: { '1': 1, '2': 1 },
    totalSeats: 2,
  },
};
const capturedPrevious = buildPreviousElection(holderFixtureState);
assert(capturedPrevious?.districtHolders?.alabama === 'Alpha'
  && capturedPrevious.districtHolders?.alaska === 'Beta',
  'buildPreviousElection should record each district seat holder by party');
const capturedSitting = buildSittingParliament(
  'district-fptp',
  [{ candidate: { id: 1, party: 'Alpha' }, votes: 10, percentage: 50 },
   { candidate: { id: 2, party: 'Beta' }, votes: 10, percentage: 50 }],
  holderFixtureState.districtResults,
  { term: 2 },
);
assert(capturedSitting?.districtHolders?.alabama === 'Alpha'
  && capturedSitting.districtHolders?.alaska === 'Beta',
  'buildSittingParliament should record district seat holders');
const saveWithHolders = structuredClone(senateRaw);
saveWithHolders.previousElection = {
  mode: 'district-fptp',
  seatsByParty: { Alpha: 50 },
  parties: ['Alpha'],
  districtHolders: { alabama: 'Alpha', alaska: 'Beta' },
};
saveWithHolders.sittingParliament = {
  seatsByParty: { Alpha: 50 },
  totalSeats: 50,
  mode: 'district-fptp',
  districtHolders: { alabama: 'Alpha' },
};
const normalizedHolders = normalizeGameState(saveWithHolders);
assert(normalizedHolders?.previousElection?.districtHolders?.alabama === 'Alpha'
  && normalizedHolders.previousElection.districtHolders?.alaska === 'Beta',
  'save normalization must preserve previous-election district holders');
assert(normalizedHolders.sittingParliament?.districtHolders?.alabama === 'Alpha',
  'save normalization must preserve sitting-parliament district holders');

// Government metrics distinguish projected seats, polling vote share and sitting seats.
const governmentPollFixture = [
  { candidate: { id: 1, party: 'Alpha' }, percentage: 40, seats: 100 },
  { candidate: { id: 2, party: 'Beta' }, percentage: 25, seats: 150 },
  { candidate: { id: 3, party: 'Gamma' }, percentage: 35, seats: 200 },
];
assert(governmentPollingShare(governmentPollFixture, ['Alpha', 'Beta']) === 65,
  'governmentPollingShare should sum current poll percentages');
assert(governmentProjectedSeats(governmentPollFixture, ['Alpha', 'Beta']) === 250,
  'governmentProjectedSeats should sum projected seats if election held today');
assert(sittingGovernmentSeats({ sittingParliament: { mode: 'district-fptp', totalSeats: 650, seatsByParty: { Alpha: 300, Beta: 50 } } }, ['Alpha', 'Beta'])?.seats === 350,
  'sittingGovernmentSeats should sum existing seats from the sitting parliament baseline');
const historyState = {
  country: 'UK',
  currentPoll: 1,
  candidates: [{ party: 'Alpha' }, { party: 'Beta' }, { party: 'Gamma' }],
  incumbentGovernment: ['Alpha', 'Beta'],
  governmentApproval: 55,
  pollResults: governmentPollFixture,
  pollingHistory: [{ week: 1, percentages: { Alpha: 40, Beta: 25, Gamma: 35 } }],
};
const recordedHistory = recordGovernmentHistory(historyState, historyState);
assert(recordedHistory.pollingHistory[0].governmentPollingShare === 65,
  'recordGovernmentHistory should snapshot polling vote share');
assert(recordedHistory.pollingHistory[0].governmentSeats === 250,
  'recordGovernmentHistory should snapshot projected government seats');

// 8. USA presidential Electoral College projection, contingent election, reveal and saves.
assert(supportsPresidentialCampaign('FRANCE'), 'FRANCE should support presidential campaigns');
assert(supportsPresidentialCampaign('USA'), 'USA should support presidential campaigns');
assert(supportsPresidentialCampaign('BRAZIL'), 'BRAZIL should support presidential campaigns');
assert(supportsPresidentialCampaign('TURKEY'), 'TURKEY should support presidential campaigns');
assert(supportsPresidentialCampaign('POLAND'), 'POLAND should support presidential campaigns');
assert(supportsPresidentialCampaign('ARGENTINA'), 'ARGENTINA should support presidential campaigns');
assert(supportsPresidentialCampaign('INDONESIA'), 'INDONESIA should support presidential campaigns');
assert(supportsPresidentialCampaign('KENYA'), 'KENYA should support presidential campaigns');
assert(supportsPresidentialCampaign('MEXICO'), 'MEXICO should support presidential campaigns');
assert(supportsPresidentialCampaign('SOUTH KOREA'), 'SOUTH KOREA should support presidential campaigns');
assert(supportsPresidentialCampaign('TAIWAN'), 'TAIWAN should support presidential campaigns');
assert(supportsPresidentialCampaign('CHILE'), 'CHILE should support presidential campaigns');
assert(supportsPresidentialCampaign('FINLAND'), 'FINLAND should support presidential campaigns');
assert(supportsPresidentialCampaign('PORTUGAL'), 'PORTUGAL should support presidential campaigns');
assert(supportsPresidentialCampaign('CZECHIA'), 'CZECHIA should support presidential campaigns');
assert(supportsPresidentialCampaign('NIGERIA'), 'NIGERIA should support presidential campaigns');
assert(supportsPresidentialCampaign('COLOMBIA'), 'COLOMBIA should support presidential campaigns');
assert(supportsPresidentialCampaign('EGYPT'), 'EGYPT should support presidential campaigns');
assert(supportsPresidentialCampaign('AUSTRIA'), 'AUSTRIA should support presidential campaigns');
assert(supportsPresidentialCampaign('UKRAINE'), 'UKRAINE should support presidential campaigns');
assert(supportsPresidentialCampaign('IRELAND'), 'IRELAND should support presidential campaigns');
assert(supportsPresidentialCampaign('SINGAPORE'), 'SINGAPORE should support presidential campaigns');
assert(supportsPresidentialCampaign('RUSSIA'), 'RUSSIA should support presidential campaigns');
assert(supportsPresidentialCampaign('URUGUAY'), 'URUGUAY should support presidential campaigns');
assert(supportsPresidentialCampaign('IRAN'), 'IRAN should support presidential campaigns');
assert(supportsPresidentialCampaign('SORDLAND'), 'SORDLAND should support presidential campaigns');
assert(!supportsPresidentialCampaign('UK'), 'UK should not support presidential campaigns');
assert(PRESIDENTIAL_COUNTRIES.length === 26 && ['FRANCE', 'USA', 'BRAZIL', 'TURKEY', 'POLAND', 'ARGENTINA', 'INDONESIA', 'KENYA', 'MEXICO', 'SOUTH KOREA', 'TAIWAN', 'CHILE', 'FINLAND', 'PORTUGAL', 'CZECHIA', 'NIGERIA', 'COLOMBIA', 'EGYPT', 'AUSTRIA', 'UKRAINE', 'IRELAND', 'SINGAPORE', 'RUSSIA', 'URUGUAY', 'IRAN', 'SORDLAND'].every(country => PRESIDENTIAL_COUNTRIES.includes(country)),
  'PRESIDENTIAL_COUNTRIES should include FRANCE, USA, BRAZIL, TURKEY, POLAND, ARGENTINA, INDONESIA, KENYA, MEXICO, SOUTH KOREA, TAIWAN, CHILE, FINLAND, PORTUGAL, CZECHIA, NIGERIA, COLOMBIA, EGYPT, AUSTRIA, UKRAINE, IRELAND, SINGAPORE, RUSSIA, URUGUAY, IRAN, SORDLAND');
assert(presidentialSystemForCountry('FRANCE') === 'two-round', 'FRANCE should use two-round');
assert(presidentialSystemForCountry('USA') === 'electoral-college', 'USA should use electoral-college');
assert(presidentialSystemForCountry('BRAZIL') === 'two-round', 'BRAZIL should use two-round');
assert(presidentialSystemForCountry('TURKEY') === 'two-round', 'TURKEY should use two-round');
assert(presidentialSystemForCountry('POLAND') === 'two-round', 'POLAND should use two-round');
assert(presidentialSystemForCountry('ARGENTINA') === 'two-round', 'ARGENTINA should use two-round');
assert(presidentialSystemForCountry('INDONESIA') === 'two-round', 'INDONESIA should use two-round');
assert(presidentialSystemForCountry('KENYA') === 'two-round', 'KENYA should use two-round');
assert(presidentialSystemForCountry('MEXICO') === 'plurality', 'MEXICO should use plurality');
assert(presidentialSystemForCountry('SOUTH KOREA') === 'plurality', 'SOUTH KOREA should use plurality');
assert(presidentialSystemForCountry('TAIWAN') === 'plurality', 'TAIWAN should use plurality');
assert(presidentialSystemForCountry('CHILE') === 'two-round', 'CHILE should use two-round');
assert(presidentialSystemForCountry('FINLAND') === 'two-round', 'FINLAND should use two-round');
assert(presidentialSystemForCountry('PORTUGAL') === 'two-round', 'PORTUGAL should use two-round');
assert(presidentialSystemForCountry('CZECHIA') === 'two-round', 'CZECHIA should use two-round');
assert(presidentialSystemForCountry('NIGERIA') === 'plurality-spread', 'NIGERIA should use plurality-spread');
assert(presidentialSystemForCountry('COLOMBIA') === 'two-round', 'COLOMBIA should use two-round');
assert(presidentialSystemForCountry('EGYPT') === 'two-round', 'EGYPT should use two-round');
assert(presidentialSystemForCountry('AUSTRIA') === 'two-round', 'AUSTRIA should use two-round');
assert(presidentialSystemForCountry('UKRAINE') === 'two-round', 'UKRAINE should use two-round');
assert(presidentialSystemForCountry('SINGAPORE') === 'plurality', 'SINGAPORE should use plurality');
assert(presidentialSystemForCountry('RUSSIA') === 'two-round', 'RUSSIA should use two-round');
assert(presidentialSystemForCountry('URUGUAY') === 'two-round', 'URUGUAY should use two-round');
assert(presidentialSystemForCountry('IRAN') === 'two-round', 'IRAN should use two-round');
assert(presidentialSystemForCountry('SORDLAND') === 'plurality', 'SORDLAND should use plurality');
const electoralSummary = usElectoralCollegeSummary();
assert(electoralSummary.total === US_ELECTORAL_COLLEGE_TOTAL && electoralSummary.total === 538,
  'USA Electoral College should have 538 electoral votes, got ' + electoralSummary.total);
assert(electoralSummary.majority === US_ELECTORAL_COLLEGE_MAJORITY && electoralSummary.majority === 270,
  'USA Electoral College majority should be 270, got ' + electoralSummary.majority);

const usConfig = getCountryDistricts('USA');
assert(usConfig && usConfig.districts.length === 51 && usConfig.groups.length === 51, 'USA needs 50 states plus DC districts and groups');
const usBlocIds = [
  'progressive_urbanites', 'young_renters', 'college_suburbanites', 'suburban_centrists',
  'organised_labour', 'black_working_class', 'hispanic_working_class', 'rural_traditionalists',
  'evangelical_conservatives', 'maga_populists', 'mainline_business_republicans', 'libertarian_tech',
];
const usCandidate = (id, party) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 1,
});
const usParties = ['Alpha', 'Beta', 'Gamma'];
const usPollResults = [34, 33, 33].map((percentage, index) => ({
  candidate: usCandidate(index + 1, usParties[index]),
  votes: Math.round(percentage * 100),
  percentage,
}));
const usBlocStats = (rows) => usBlocIds.map((blocId, blocIndex) => ({
  blocId, blocName: blocId, size: 100, weight: 1 / usBlocIds.length, leadingParty: 'Alpha', leadingPercentage: 20,
  expectedVoters: 100, actualVoters: 100, turnout: 1,
  percentages: Object.fromEntries(usParties.map((party, partyIndex) => [party, rows[partyIndex]?.[blocIndex] ?? 0])),
}));

// Majority fixture: Alpha sweeps enough state blocs to clear 268 EVs.
const majorityBlocs = usBlocStats([
  [60, 58, 55, 52, 60, 55, 58, 45, 40, 44, 42, 38],
  [25, 25, 25, 25, 25, 25, 25, 30, 35, 35, 35, 35],
  [15, 17, 20, 23, 15, 20, 17, 25, 25, 21, 23, 27],
]);
const majorityProjection = projectElectoralCollegeStates('USA', majorityBlocs, usPollResults);
assert(majorityProjection, 'USA Electoral College projection must resolve');
assert(majorityProjection.unit === 'electoral-votes', 'general election state breakdown unit mismatch');
assert(majorityProjection.totalUnits === 538 && majorityProjection.majorityUnits === 270, 'EV totals/majority mismatch');
assert(Object.keys(majorityProjection.leaders).length === 51, 'all 50 states and DC should have a projected winner');
assert(majorityProjection.electoralVotes.alabama === 9, 'Alabama should have 9 electoral votes (7 House + 2 Senate)');
assert(majorityProjection.electoralVotes.california === 54, 'California should have 54 electoral votes (52 House + 2 Senate)');
assert(majorityProjection.electoralVotes.texas === 40, 'Texas should have 40 electoral votes (38 House + 2 Senate)');
assert(majorityProjection.electoralVotes.wyoming === 3, 'Wyoming should have 3 electoral votes (1 House + 2 Senate)');
assert(majorityProjection.electoralVotes['district-of-columbia'] === 3, 'District of Columbia should have 3 electoral votes');
const evSum = Object.values(majorityProjection.electoralVotes).reduce((sum, value) => sum + value, 0);
assert(evSum === 538, 'state electoral votes must sum to 538, got ' + evSum);
for (const district of usConfig.districts) {
  const shares = majorityProjection.shares[district.id];
  assert(shares, 'missing state shares for ' + district.id);
  const shareSum = Object.values(shares).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(shareSum - 100) < 0.01, district.id + ' shares should sum to 100, got ' + shareSum);
  const leaderId = majorityProjection.leaders[district.id];
  for (const [candidateId, share] of Object.entries(shares)) {
    assert(share <= (shares[String(leaderId)] ?? 0) + 0.000001,
      district.id + ' leader must have the highest share');
  }
  assert(presidentialMapUnitKey(district, majorityProjection) === district.id,
    'USA map key should follow the state district id');
}
const majorityResult = finalizePresidentialElection({
  country: 'USA', results: usPollResults, blocStats: majorityBlocs, votingData: [],
  countryData: { vals, pop: 35000, scale: 1, hos: 'President' }, candidates: usPollResults.map(row => row.candidate), pollNumber: 10,
});
assert(majorityResult?.system === 'electoral-college', 'USA result must record the electoral-college system');
assert(majorityResult.runoff === false, 'a 270+ EV winner should be elected without a contingent round');
assert(majorityResult.winnerId === 1, 'Alpha should win the majority fixture');
assert(majorityResult.firstRound.states?.leaders.california !== undefined, 'first round should retain state results');
const firstRowsEv = majorityResult.firstRound.results.reduce((sum, row) => sum + (row.electoralVotes ?? 0), 0);
assert(firstRowsEv === 538, 'candidate electoral-vote totals should sum to 538, got ' + firstRowsEv);
assert(majorityResult.firstRound.results.find(row => row.candidateId === 1)?.electoralVotes > 270,
  'winning row should carry its electoral-vote total');
assert(buildPresidentialResultRows(usPollResults).length === 3, 'row builder should keep every candidate');

// Deterministic tie fixture: equal support everywhere picks the lower candidate ID.
const tieBlocs = usBlocStats([
  Array(12).fill(50), Array(12).fill(50), Array(12).fill(0),
]);
const tieProjection = projectElectoralCollegeStates('USA', tieBlocs, usPollResults);
assert(tieProjection && Object.values(tieProjection.leaders).every(id => id === 1),
  'equal state shares must resolve deterministically to the lower candidate ID');

// Contingent fixture: no candidate reaches 268, so the top two meet in the House
// contingent election and state delegations decide the winner.
const contingentBlocs = usBlocStats([
  [15, 15, 20, 20, 25, 25, 25, 55, 55, 55, 25, 20],
  [55, 55, 30, 25, 40, 50, 50, 25, 25, 25, 15, 15],
  [30, 30, 50, 55, 35, 25, 25, 20, 20, 20, 60, 65],
]);
const contingentProjection = projectElectoralCollegeStates('USA', contingentBlocs, usPollResults);
assert(contingentProjection, 'contingent fixture should project');
assert(Object.values(contingentProjection.totals).every(total => total < 270),
  'contingent fixture must not have an EV majority, got ' + JSON.stringify(contingentProjection.totals));
const contingentResult = finalizePresidentialElection({
  country: 'USA', results: usPollResults, blocStats: contingentBlocs, votingData: [],
  countryData: { vals, pop: 35000, scale: 1, hos: 'President' }, candidates: usPollResults.map(row => row.candidate), pollNumber: 10,
});
assert(contingentResult?.system === 'electoral-college' && contingentResult.runoff === true,
  'no EV majority should trigger a contingent election');
assert(contingentResult.secondRound?.states?.unit === 'state-delegations', 'second round should use state delegations');
assert(contingentResult.secondRound.states.totalUnits === 50 && contingentResult.secondRound.states.majorityUnits === 26,
  'contingent election should have 50 state delegations and a 26-delegation majority');
assert(contingentResult.finalistIds?.length === 2 && contingentResult.finalistIds.includes(2) && contingentResult.finalistIds.includes(1),
  'top two electoral-vote finishers should advance, got ' + JSON.stringify(contingentResult.finalistIds));
const delegationTotal = Object.values(contingentResult.secondRound.states.totals).reduce((sum, value) => sum + value, 0);
assert(delegationTotal === 50, 'state delegation votes must sum to 50, got ' + delegationTotal);
assert(Object.keys(contingentResult.secondRound.states.leaders).length === 50,
  'all 50 state delegations should cast a vote');
assert(Object.values(contingentResult.secondRound.states.leaders).every(id => contingentResult.finalistIds.includes(id)),
  'state delegation winners must be one of the two finalists');
assert(contingentResult.winnerId === 1 && contingentResult.secondRound.states.totals['1'] === 30,
  'fixture should resolve to Alpha with 30 state delegations');
assert(contingentResult.secondRound.results.reduce((sum, row) => sum + row.votes, 0) === 50,
  'contingent result rows should total 50 state delegations');
const secondShareSum = contingentResult.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
assert(Math.abs(secondShareSum - 100) < 0.01, 'contingent result rows should total 100%');

const usUnits = presidentialMapUnits(usConfig, majorityProjection);
assert(usUnits.length === 51 && usUnits[0].name <= usUnits[usUnits.length - 1].name, 'state map units should be sorted and complete');
const usPlan = buildPresidentialRevealPlan(usConfig, majorityResult.firstRound.states);
assert(usPlan && usPlan.steps.length === 51 && usPlan.regionOrder.length === 51 && usPlan.totalMs >= PRESIDENTIAL_REVEAL_MIN_MS,
  'USA Declaration Night plan should cover all 50 states and DC and last at least 10 seconds');
const usPlanContingent = buildPresidentialRevealPlan(usConfig, contingentResult.secondRound.states);
assert(usPlanContingent && usPlanContingent.steps.length === 50
  && usPlanContingent.totalMs >= PRESIDENTIAL_REVEAL_MIN_MS,
  'contingent Declaration Night plan should cover all 50 states and last at least 10 seconds');
const closeStateShaes = Object.fromEntries(Object.keys(majorityResult.firstRound.states.shares).map(state => [
  state, { '1': 50.5, '2': 49.5 },
]));
const closeStateBreakdown = {
  ...majorityResult.firstRound.states,
  shares: closeStateShaes,
  leaders: Object.fromEntries(Object.keys(majorityResult.firstRound.states.leaders).map(state => [state, 1])),
};
const closePlan = buildPresidentialRevealPlan(usConfig, closeStateBreakdown);
const wideStateShaes = Object.fromEntries(Object.keys(majorityResult.firstRound.states.shares).map(state => [
  state, { '1': 70, '2': 20, '3': 10 },
]));
const wideStateBreakdown = {
  ...majorityResult.firstRound.states,
  shares: wideStateShaes,
  leaders: Object.fromEntries(Object.keys(majorityResult.firstRound.states.leaders).map(state => [state, 1])),
};
const widePlan = buildPresidentialRevealPlan(usConfig, wideStateBreakdown);
assert(closePlan && widePlan && closePlan.totalMs > widePlan.totalMs
  && closePlan.totalMs - widePlan.totalMs > PRESIDENTIAL_REVEAL_CLOSE_EXTRA_MS * 0.5,
  'a close presidential race should extend the reveal well beyond a landslide');
assert(closePlan.steps.every((step, index) => index === 0 || step.atMs > closePlan.steps[index - 1].atMs),
  'presidential reveal steps should be strictly ordered');

// Continuing a presidential result re-runs the election with the same roster
// and the previous winner as incumbent president.
const presidentialContinuationFixture = structuredClone(rawSave);
presidentialContinuationFixture.phase = 'results';
presidentialContinuationFixture.currentPoll = 10;
presidentialContinuationFixture.campaignTerm = 1;
presidentialContinuationFixture.completedCampaignWeeks = 0;
presidentialContinuationFixture.presidential = majorityResult;
presidentialContinuationFixture.presidentialWithdrawals = [{
  candidateId: 2, party: 'Beta', leader: 'Beta leader', colour: '#445566', week: 3, voteShare: 2,
}];
presidentialContinuationFixture.candidates[1] = { ...presidentialContinuationFixture.candidates[1], withdrawn: true };
assert(canContinuePresidentialElection(presidentialContinuationFixture),
  'a presidential results screen should be continuable');
const continuedPresidential = continuePresidentialElection(presidentialContinuationFixture);
assert(continuedPresidential.phase === 'campaign' && continuedPresidential.currentPoll === 0,
  'continuing a presidential election should prepare the next pre-campaign week');
assert(continuedPresidential.campaignTerm === 2 && continuedPresidential.completedCampaignWeeks === 10,
  'continuing should advance the term and campaign calendar');
assert(continuedPresidential.campaignType === 'presidential' && continuedPresidential.electoralSystem?.mode === 'national-pr',
  'continuing should keep the presidential national-ballot mode');
assert(continuedPresidential.candidates.length === presidentialContinuationFixture.candidates.length
  && continuedPresidential.candidates.every((candidate, index) =>
    candidate.id === presidentialContinuationFixture.candidates[index].id && !candidate.withdrawn),
  'continuing should keep the same candidates and clear prior withdrawals');
assert(continuedPresidential.presidential === undefined && continuedPresidential.presidentialWithdrawals === undefined,
  'continuing should clear the previous result and withdrawals');
assert(continuedPresidential.incumbentGovernment?.[0] ===
  continuedPresidential.candidates.find(candidate => candidate.id === majorityResult.winnerId)?.party,
  'the previous presidential winner should become the incumbent government party');
assert(continuedPresidential.playerCandidate?.id === presidentialContinuationFixture.playerCandidate.id,
  'the player candidate should remain selected in the next presidential term');
assert(continuedPresidential.pollResults.length === 0 && continuedPresidential.pollingHistory.length === 0,
  'the next presidential campaign should start without stale polling history');
assert(!canContinuePresidentialElection({ ...presidentialContinuationFixture, phase: 'campaign' }),
  'continuing should require a finished presidential result');
const nonResultPresidential = { ...presidentialContinuationFixture, phase: 'campaign' };
assert(continuePresidentialElection(nonResultPresidential) === nonResultPresidential,
  'continuing a non-result presidential state should be a no-op');
const revealState = { country: 'USA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10 };
assert(presidentialRevealKey(revealState, contingentResult) !== presidentialRevealKey(revealState, majorityResult),
  'USA reveal keys should distinguish different results');

// USA presidential saves force national-pr, clear district artifacts and keep state EV data.
const usaPresidentialSave = structuredClone(rawSave);
usaPresidentialSave.country = 'USA';
usaPresidentialSave.candidates = [candidate(1, 'Alpha', { is_player: true }), candidate(2, 'Beta'), candidate(3, 'Gamma')];
usaPresidentialSave.playerCandidate = usaPresidentialSave.candidates[0];
usaPresidentialSave.campaignType = 'presidential';
usaPresidentialSave.electoralSystem = { mode: 'district-fptp' };
usaPresidentialSave.districtResults = { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 };
usaPresidentialSave.previousElection = { mode: 'district-fptp', seatsByParty: { Alpha: 50 }, parties: ['Alpha'] };
usaPresidentialSave.sittingParliament = { seatsByParty: { Alpha: 50 }, totalSeats: 50, mode: 'district-fptp' };
usaPresidentialSave.presidential = contingentResult;
const usaNormalized = normalizeGameState(usaPresidentialSave);
assert(usaNormalized?.campaignType === 'presidential', 'USA presidential campaign type should survive');
assert(usaNormalized.electoralSystem?.mode === 'national-pr', 'USA presidential save must force national-pr');
assert(usaNormalized.districtResults === undefined, 'USA presidential save must clear district results');
assert(usaNormalized.previousElection === undefined && usaNormalized.sittingParliament === undefined,
  'USA presidential save must clear parliament/election artifacts');
assert(usaNormalized.presidential?.system === 'electoral-college', 'USA presidential system should round-trip');
assert(usaNormalized.presidential.firstRound.states?.leaders.california !== undefined,
  'USA presidential state leaders should round-trip');
assert(usaNormalized.presidential.firstRound.states?.electoralVotes.california === 54,
  'USA presidential state electoral votes should round-trip');
assert(usaNormalized.presidential.firstRound.results.every(row => typeof row.electoralVotes === 'number'),
  'USA row electoral-vote totals should round-trip');
assert(usaNormalized.presidential.secondRound?.states?.unit === 'state-delegations'
  && usaNormalized.presidential.secondRound.states.totals['1'] === 30,
  'USA contingent election should round-trip');
const usaBadStates = structuredClone(usaPresidentialSave);
usaBadStates.presidential.firstRound.states = { ...usaBadStates.presidential.firstRound.states, unit: 'broken' };
const usaBadNormalized = normalizeGameState(usaBadStates);
assert(usaBadNormalized?.presidential?.firstRound.states === undefined
  && usaBadNormalized.presidential.firstRound.results.length === 3,
  'malformed state breakdown should be dropped without losing candidate rows');
const franceDefaultSystem = structuredClone(rawSave);
franceDefaultSystem.presidential = {
  firstRound: { round: 1, results: [{ candidateId: 1, party: 'Alpha', leader: 'Alpha leader', colour: '#112233', isPlayer: true, votes: 60, percentage: 60 }] },
  winnerId: 1,
  runoff: false,
};
const franceDefaultNormalized = normalizeGameState(franceDefaultSystem);
assert(franceDefaultNormalized?.presidential?.system === 'two-round', 'legacy France presidential saves should default to two-round');
const franceRunoffTransferSave = structuredClone(rawSave);
franceRunoffTransferSave.candidates = [candidate(1, 'Alpha', { is_player: true }), candidate(2, 'Beta')];
franceRunoffTransferSave.playerCandidate = franceRunoffTransferSave.candidates[0];
franceRunoffTransferSave.presidential = {
  system: 'two-round',
  firstRound: { round: 1, results: [
    { candidateId: 1, party: 'Alpha', leader: 'Alpha leader', colour: '#112233', isPlayer: true, votes: 60, percentage: 60 },
    { candidateId: 2, party: 'Beta', leader: 'Beta leader', colour: '#445566', isPlayer: false, votes: 40, percentage: 40 },
  ] },
  secondRound: {
    round: 2,
    results: [
      { candidateId: 2, party: 'Beta', leader: 'Beta leader', colour: '#445566', isPlayer: false, votes: 60, percentage: 60 },
      { candidateId: 1, party: 'Alpha', leader: 'Alpha leader', colour: '#112233', isPlayer: true, votes: 40, percentage: 40 },
    ],
    transfers: [
      { fromCandidateId: 1, toCandidateId: 2, count: 35 },
      { fromCandidateId: 1, toCandidateId: 1, count: 25 },
      { fromCandidateId: null, toCandidateId: 2, count: 5 },
      { fromCandidateId: 2, toCandidateId: 2, count: 35 },
      { fromCandidateId: 'bad', toCandidateId: 1, count: 9 },
    ],
  },
  winnerId: 2,
  finalistIds: [1, 2],
  runoff: true,
};
const franceRunoffNormalized = normalizeGameState(franceRunoffTransferSave);
assert(franceRunoffNormalized?.presidential?.secondRound?.transfers?.length === 4,
  'runoff transfer matrix should round-trip and drop malformed entries');
assert(franceRunoffNormalized.presidential.secondRound.transfers.some(entry =>
  entry.fromCandidateId === null && entry.toCandidateId === 2 && entry.count === 5),
  'abstention runoff flows should preserve null candidate ids');

// 9. Presidential saves bypass caretaker/coalition recovery.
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

// 11. District projections reconcile exactly with national poll totals and
// retain local geographic differences (Finland's old miscalibrated profiles
// were the regression trigger).
const verifyRoot = ${JSON.stringify(root)};
const cal = calibrateDistrictBlocShares([
  { id: 'a', weight: 100, blocs: { x: 0.7, y: 0.2, z: 0.1 } },
  { id: 'b', weight: 300, blocs: { x: 0.1, y: 0.7, z: 0.2 } },
], ['x', 'y', 'z'], [0.5, 0.3, 0.2]);
assert(cal.converged, 'district bloc calibration should converge');
const calMargins = cal.weightedMix;
assert(Math.abs(calMargins[0] - 0.5) < 1e-6
  && Math.abs(calMargins[1] - 0.3) < 1e-6
  && Math.abs(calMargins[2] - 0.2) < 1e-6,
  'calibrated weighted bloc mix should match target, got ' + JSON.stringify(calMargins));
for (const shares of cal.sharesByDistrictId.values()) {
  assert(Math.abs(shares.reduce((sum, value) => sum + value, 0) - 1) < 1e-8,
    'each calibrated district should remain a valid composition');
}
const calA = cal.sharesByDistrictId.get('a');
const calB = cal.sharesByDistrictId.get('b');
assert(calA[0] > calB[0] && calB[1] > calA[1],
  'calibration should preserve relative local bloc differences');

const finlandCountryRaw = JSON.parse(fs.readFileSync(verifyRoot + '/public/data/countries.json', 'utf8')).FINLAND;
const finlandPartiesRaw = JSON.parse(fs.readFileSync(verifyRoot + '/public/data/parties.json', 'utf8')).FINLAND;
const finlandConfig = getCountryDistricts('FINLAND');
assert(finlandConfig && finlandPartiesRaw.length > 1, 'Finland fixture should be available');
let finSeed = 0x51a7;
Math.random = () => { finSeed = (Math.imul(finSeed, 1664525) + 1013904223) >>> 0; return finSeed / 4294967296; };
resetEngineState();
const finlandCountry = prepareCountry(structuredClone(finlandCountryRaw));
const finlandCandidates = finlandPartiesRaw.map((p, i) => createCandidate(
  i + 1, p.name, p.party, p.prog_cons, p.nat_glob, p.env_eco, p.soc_cap, p.pac_mil, p.auth_ana, p.rel_sec,
  p.colour, undefined, undefined, p.scope, p.coalition,
));
const finlandData = generateVotingData(finlandCountry);
assignVoterDistricts('FINLAND', finlandCountry);
const finlandPoll = conductPoll(finlandData, finlandCandidates, 1, finlandCountry, false, undefined, undefined, undefined, finlandConfig);
const finPartyById = new Map(finlandPoll.results.map(row => [String(row.candidate.id), row.candidate.party]));
const finDistrictTotals = new Map();
for (const district of finlandPoll.districtVotes ?? []) {
  for (const [id, votes] of Object.entries(district.votes)) {
    const party = finPartyById.get(id);
    if (!party) continue;
    finDistrictTotals.set(party, (finDistrictTotals.get(party) ?? 0) + votes);
  }
}
const finDistrictTotalVotes = [...finDistrictTotals.values()].reduce((sum, value) => sum + value, 0);
assert(finDistrictTotalVotes > 0, 'Finland district projection should produce votes');
let finMaxDiff = 0;
for (const row of finlandPoll.results) {
  const districtShare = (finDistrictTotals.get(row.candidate.party) ?? 0) / finDistrictTotalVotes * 100;
  finMaxDiff = Math.max(finMaxDiff, Math.abs(districtShare - row.percentage));
}
assert(finMaxDiff < 1e-4, 'Finland district aggregate should match national poll shares, max diff ' + finMaxDiff);
const finLocalShares = (finlandPoll.districtVotes ?? []).map(district => {
  const votes = district.votes;
  const total = Object.values(votes).reduce((sum, value) => sum + value, 0);
  return { votes, total };
});
let finLocalRange = 0;
for (const row of finlandPoll.results) {
  const shares = finLocalShares.filter(entry => entry.total > 0).map(entry =>
    (Number(entry.votes[String(row.candidate.id)] ?? 0) / entry.total) * 100);
  if (shares.length) finLocalRange = Math.max(finLocalRange, Math.max(...shares) - Math.min(...shares));
}
assert(finLocalRange > 1, 'Finland districts should retain local variation after calibration, got ' + finLocalRange);
const finNationalRounded = finlandPoll.results.reduce((sum, row) => sum + row.votes, 0);
const finVoteDiff = Math.abs(finDistrictTotalVotes - finNationalRounded) / Math.max(1, finNationalRounded);
assert(finVoteDiff < 0.002,
  'district vote totals should sum to the national raw vote total, relative diff ' + finVoteDiff);

// 12. Country-picker order blends session randomness with 30-day popularity.
const orderEntries = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'].map(key => [key, key]);
const orderWithoutPopularity = orderCountryEntries(orderEntries, undefined, 12345);
const orderWithoutPopularityAgain = orderCountryEntries(orderEntries, undefined, 12345);
assert(JSON.stringify(orderWithoutPopularity) === JSON.stringify(orderWithoutPopularityAgain),
  'country ordering should be deterministic for a fixed seed and popularity');
assert(orderWithoutPopularity.length === orderEntries.length
  && new Set(orderWithoutPopularity.map(([key]) => key)).size === orderEntries.length,
  'country ordering should preserve every entry exactly once');
let differentOrder = false;
for (let seed = 1; seed <= 20; seed++) {
  if (JSON.stringify(orderCountryEntries(orderEntries, undefined, seed)) !== JSON.stringify(orderWithoutPopularity)) {
    differentOrder = true;
    break;
  }
}
assert(differentOrder, 'country ordering should vary across session seeds');
assert(countryOrderWeights(['AAA', 'BBB'], { AAA: 30, BBB: 10 })[0] > countryOrderWeights(['AAA', 'BBB'], { AAA: 30, BBB: 10 })[1],
  'popular countries should receive a higher ordering weight');
let popularRankTotal = 0;
const rankSeeds = 200;
for (let seed = 1; seed <= rankSeeds; seed++) {
  const ranked = orderCountryEntries(orderEntries, { AAA: 300, BBB: 10 }, seed);
  popularRankTotal += ranked.findIndex(([key]) => key === 'AAA');
}
const averagePopularRank = popularRankTotal / rankSeeds;
assert(averagePopularRank < 2, 'a heavily played country should usually rank near the top, avg ' + averagePopularRank);
const popularKeyMap = orderCountryEntries(orderEntries, { AAA: 300 }, 42);
assert(popularKeyMap.length === orderEntries.length, 'popular ordering should preserve all countries');

// 13. Week 0 opening election & AI coalition fast-forward.
{
  const alpha = createCandidate(1, 'Ada', 'Alpha', -10, 0, 0, -10, 0, 0, 0, '#112233');
  const beta = createCandidate(2, 'Ben', 'Beta', -5, 5, 0, -5, 0, 0, 0, '#445566');
  const gamma = createCandidate(3, 'Cara', 'Gamma', 60, -40, 20, 50, 20, -20, -20, '#778899');
  gamma.is_player = true;
  const openingCountry = { pop: 1000, scale: 100, vals, headOfGovernmentTitle: 'Prime Minister' };

  const majorityStart = startGovernmentFormation({
    country: 'UK',
    countryData: openingCountry,
    phase: 'campaign',
    currentPoll: 1,
    totalPolls: 20,
    candidates: [alpha, beta, gamma],
    playerCandidate: gamma,
    electoralSystem: { mode: 'district-fptp' },
    pollResults: [
      { candidate: alpha, votes: 550, percentage: 55, seats: 380, seatTotal: 650 },
      { candidate: beta, votes: 300, percentage: 30, seats: 200, seatTotal: 650 },
      { candidate: gamma, votes: 150, percentage: 15, seats: 70, seatTotal: 650 },
    ],
    politicalNews: [],
  }, { openingElection: true });
  assert(majorityStart.phase === 'campaign', 'majority opening election should stay in campaign phase');
  assert(JSON.stringify(majorityStart.incumbentGovernment) === JSON.stringify(['Alpha']),
    'majority opening election should seat winning party immediately');
  assert(majorityStart.governmentApproval === 55, 'opening majority should start at baseline approval');
  assert(majorityStart.politicalNews[0]?.text.includes('Opening election: Alpha wins 380 of 650 seats'),
    'opening majority should post an opening-election headline');

  const hungStart = startGovernmentFormation({
    country: 'FINLAND',
    countryData: openingCountry,
    phase: 'campaign',
    currentPoll: 1,
    totalPolls: 20,
    candidates: [alpha, beta, gamma],
    playerCandidate: gamma,
    electoralSystem: { mode: 'district-pr' },
    pollResults: [
      { candidate: alpha, votes: 350, percentage: 35, seats: 72, seatTotal: 200 },
      { candidate: beta, votes: 320, percentage: 32, seats: 66, seatTotal: 200 },
      { candidate: gamma, votes: 330, percentage: 33, seats: 62, seatTotal: 200 },
    ],
    politicalNews: [],
  }, { openingElection: true });
  assert(hungStart.phase === 'coalition' && hungStart.coalitionState?.openingElection === true,
    'hung opening election should enter coalition phase with openingElection=true');
  const fastForwarded = advanceCoalition(hungStart, { type: 'fast-forward' }, Date.now());
  assert(fastForwarded.coalitionState?.negotiationPhase === 'complete'
    || Boolean(fastForwarded.coalitionState?.offer)
    || Boolean(fastForwarded.coalitionState?.isPlayerLead),
    'fast-forward should complete AI talks or pause for player action');
  assert(fastForwarded.coalitionState?.openingElection === true,
    'fast-forward must preserve openingElection flag');

  const legacyWeekOne = restoreCoalitionState({
    country: 'UK',
    countryData: openingCountry,
    phase: 'campaign',
    currentPoll: 1,
    totalPolls: 20,
    candidates: [alpha, beta, gamma],
    playerCandidate: gamma,
    electoralSystem: { mode: 'district-fptp' },
    pollResults: [
      { candidate: alpha, votes: 550, percentage: 55, seats: 380, seatTotal: 650 },
      { candidate: beta, votes: 300, percentage: 30, seats: 200, seatTotal: 650 },
      { candidate: gamma, votes: 150, percentage: 15, seats: 70, seatTotal: 650 },
    ],
    politicalNews: [],
  });
  assert(legacyWeekOne.incumbentGovernment?.[0] === 'Alpha',
    'legacy Week 1 save without government should form opening government on load');
}

console.log('Electoral logic verification');
console.log('  Poll tie-breaks, FPTP zero-vote guard, D’Hondt vs Sainte-Laguë, national-list totals');
console.log('  prepareCountry clamping, cabinet continuity, merged local slate opening shares');
console.log('  Save normalization: presidential cleanup, duplicate rejection, player resolution, district validation, district-holder round-trip');
console.log('  Government graph metrics: polling vote share vs projected seats vs sitting seats');
console.log('  District projection calibration: exact national reconciliation with preserved local variation');
console.log('  Country-picker ordering: deterministic weighted random mix with 30-day popularity');
console.log('  USA modes: 435-district House FPTP, 100-seat Senate block (50 states x 2), legacy save migrations');
console.log('  Scope sanitization and presidential foreign-scope poll fixture');
console.log('  USA presidential Electoral College: 538 EVs / 270 majority, 2020 state EVs + DC, contingent election, reveal plan, save cleanup');
console.log('  Presidential rematch: same candidates, winner as incumbent, term/calendar rollover, 10s+ close-sensitive reveal pacing');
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
