#!/usr/bin/env node
// Deterministic verification for the Singapore GE2025 SMC/GRC map and block-vote seat allocation.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Singapore district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import {
  allocateDistrictSeats,
  mandateShareForParties,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  districtSeatsAtStake,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Official GE2025 composition (EBRC 2025 White Paper, Cmd 34 of 2025).
const SMC = [
  'Bukit Gombak', 'Bukit Panjang', 'Hougang', 'Jalan Kayu', 'Jurong Central',
  'Kebun Baru', 'Marymount', 'Mountbatten', 'Pioneer', 'Potong Pasir',
  'Queenstown', 'Radin Mas', 'Sembawang West', 'Tampines Changkat', 'Yio Chu Kang',
];
const GRC4 = [
  'Bishan-Toa Payoh', 'Chua Chu Kang', 'Holland-Bukit Timah', 'Jalan Besar',
  'Marsiling-Yew Tee', 'Pasir Ris-Changi', 'Punggol', 'Sengkang',
];
const GRC5 = [
  'Aljunied', 'Ang Mo Kio', 'East Coast', 'Jurong East-Bukit Batok',
  'Marine Parade-Braddell Heights', 'Nee Soon', 'Sembawang', 'Tampines',
  'Tanjong Pagar', 'West Coast-Jurong West',
];
assert(SMC.length === 15 && GRC4.length === 8 && GRC5.length === 10, 'reference division lists are wrong');
assert(SMC.length + GRC4.length * 4 + GRC5.length * 5 === 97, 'reference seats must total 97');

const config = getCountryDistricts('SINGAPORE');
assert(config, 'SINGAPORE is missing from src/data/districts.json');
assert(config.districts.length === 33, 'expected 33 electoral divisions, found ' + config.districts.length);
assert(config.groups.length === 33, 'expected one metadata group per division, found ' + config.groups.length);
assert(config.mapKind === 'official', 'Singapore map must be marked official');
assert(/Elections Department|ELD/.test(config.source?.source ?? ''), 'source should credit the Elections Department');
assert(/data\\.gov\\.sg/.test(config.source?.url ?? ''), 'source URL should point to data.gov.sg');
assert(/Singapore Open Data Licence/.test(config.source?.license ?? ''), 'source licence should be Singapore Open Data Licence');

const modes = availableElectionModes('SINGAPORE');
assert(modes.includes('district-block'), 'SMC/GRC block vote mode is not offered');
assert(modes.includes('national-pr'), 'national vote mode is not offered');
assert(!modes.includes('district-pr'), 'Singapore must not offer a separate district-PR mode for GRCs');
assert(!modes.includes('district-fptp'), 'Singapore must not offer the old single-seat FPTP mode');
assert(isDistrictMode('district-block'), 'district-block must be a district mode');
assert(!isDistrictMode('national-pr'), 'national-pr must not be a district mode');
assert(!isNationalListMode('SINGAPORE', 'district-block'), 'block mode is not a national PR list');
assert(districtSeatCount('SINGAPORE', 'district-block') === 97, 'districtSeatCount should be 97');
assert(districtSeatCount('SINGAPORE', 'national-pr') === 0, 'national-pr seat count should be 0');
assert(electionModeLabel('SINGAPORE', 'district-block') === 'SMC & GRC block vote', 'mode label override missing');
assert(/15 Single Member Constituencies/.test(electionModeDescription('SINGAPORE', 'district-block')), 'description should mention 15 SMCs');
assert(/18 Group Representation Constituencies/.test(electionModeDescription('SINGAPORE', 'district-block')), 'description should mention 18 GRCs');
assert(/49 of 97 seats/.test(electionModeDescription('SINGAPORE', 'district-block')), 'description should mention the 49-seat majority');
assert(/97 seats/.test(modeSummary('SINGAPORE', 'district-block')), 'mode summary should mention 97 seats');
assert(/15 SMCs/.test(modeSummary('SINGAPORE', 'district-block')) && /18 GRCs/.test(modeSummary('SINGAPORE', 'district-block')),
  'mode summary should mention 15 SMCs and 18 GRCs');
const words = unitWordsForCountry('SINGAPORE');
assert(words.district.one === 'constituency' && words.district.many === 'constituencies', 'Singapore unit words should be constituencies');

const expectedByName = new Map([
  ...SMC.map(name => [name, { seats: 1, kind: 'SMC' }]),
  ...GRC4.map(name => [name, { seats: 4, kind: '4-member GRC' }]),
  ...GRC5.map(name => [name, { seats: 5, kind: '5-member GRC' }]),
]);
const districtNames = new Set(config.districts.map(district => district.name));
assert(districtNames.size === 33, 'district names must be unique');
for (const expected of expectedByName.keys()) {
  assert(districtNames.has(expected), 'missing electoral division ' + expected);
}
let totalDistrictSeats = 0;
let grc4Count = 0;
let grc5Count = 0;
let smcCount = 0;
const districtIds = new Set();
const paths = new Map();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  const expected = expectedByName.get(district.name);
  assert(expected, 'unexpected electoral division ' + district.name);
  assert(district.seats === expected.seats, district.name + ': expected ' + expected.seats + ' seats, found ' + district.seats);
  assert(district.kind === expected.kind, district.name + ': expected kind ' + expected.kind + ', found ' + district.kind);
  assert(districtSeatsAtStake(district) === expected.seats, district.name + ': seatsAtStake mismatch');
  if (expected.seats === 1) smcCount += 1;
  else if (expected.seats === 4) grc4Count += 1;
  else grc5Count += 1;
  totalDistrictSeats += district.seats;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 viewBox');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' has an invalid SVG path');
  assert(district.path.length > 50, district.id + ' path is unexpectedly tiny');
  assert(!paths.has(district.path), district.id + ' reuses another division path');
  paths.set(district.path, district.id);
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has an invalid weight');
  const blocSum = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Object.keys(district.blocs ?? {}).length > 0 && Math.abs(blocSum - 1) < 0.01,
    district.id + ' bloc shares sum to ' + blocSum);
}
assert(smcCount === 15 && grc4Count === 8 && grc5Count === 10, 'division type counts do not match GE2025');
assert(totalDistrictSeats === 97, 'district seats total ' + totalDistrictSeats + ', expected 97');
assert(config.districts.reduce((sum, district) => sum + district.weight, 0) === 2753226,
  'official GE2025 elector weights should sum to 2,753,226');

// Groups are dormant single-division metadata for completeness; no multi-division PR region exists.
for (const group of config.groups) {
  assert(group.districtIds.length === 1, 'group ' + group.id + ' must cover exactly one division');
  const district = config.districts.find(entry => entry.id === group.districtIds[0]);
  assert(district, 'group ' + group.id + ' references an unknown district');
  assert(group.id === district.id && group.name === district.name, 'group ' + group.id + ' should mirror its division');
  assert(group.seats === district.seats, 'group ' + group.id + ' seats should match its division');
  assert(group.allocation === undefined, 'group ' + group.id + ' should not configure a PR allocation');
}

// Geometry sanity: paths stay inside the viewBox, span the island, and north is up.
let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
for (const district of config.districts) {
  const nums = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(nums.length >= 6 && nums.length % 2 === 0, district.id + ' has malformed path coordinates');
  for (let i = 0; i < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    assert(x >= 0 && x <= 1000 && y >= 0 && y <= 700, district.id + ' path leaves the 1000x700 viewBox');
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
}
assert(minX <= 25 && maxX >= 975 && maxY - minY > 500, 'Singapore map does not fill the viewBox plausibly');
const label = name => config.districts.find(district => district.name === name)?.label;
assert(label('Sembawang')[1] < label('Radin Mas')[1], 'map is upside down: Sembawang should be above Radin Mas');
assert(label('Nee Soon')[1] < label('Tanjong Pagar')[1], 'map is upside down: Nee Soon should be above Tanjong Pagar');
assert(label('Punggol')[1] < label('Queenstown')[1], 'map is upside down: Punggol should be above Queenstown');
assert(label('Sembawang')[1] < label('Jurong East-Bukit Batok')[1], 'map is upside down: northern Sembawang should be above western Jurong East-Bukit Batok');

// Every district to party 1: winner takes all 97 seats, no PR group allocation.
const ids = [1, 2, 3, 4];
const uniformTallies = config.districts.map(district => ({
  districtId: district.id,
  votes: { 1: 40, 2: 35, 3: 15, 4: 10 },
}));
const uniform = allocateDistrictSeats('district-block', config, uniformTallies, ids);
assert(uniform.mode === 'district-block', 'allocation mode mismatch');
assert(uniform.totalSeats === 97, 'expected totalSeats 97, found ' + uniform.totalSeats);
assert(uniform.groups.length === 0, 'block mode must not create district-PR group results');
assert(uniform.seatsByParty['1'] === 97 && Object.keys(uniform.seatsByParty).length === 1,
  'uniform block fixture expected party 1 to win all 97 seats, got ' + JSON.stringify(uniform.seatsByParty));
assert(uniform.districts.length === 33, 'expected 33 district results');
for (const result of uniform.districts) {
  const district = config.districts.find(entry => entry.id === result.districtId);
  const awarded = Object.values(result.seats).reduce((sum, count) => sum + count, 0);
  assert(awarded === district.seats, district.id + ': expected ' + district.seats + ' seats awarded, found ' + awarded);
  assert(result.winners.length === 1 && result.winners[0] === 1, district.id + ': expected one winning party');
  assert(result.seats['1'] === district.seats, district.id + ': winning party should take every seat');
}

// Targeted fixture: 5-seat GRC and 4-seat GRC award the whole block, SMC awards 1, zero-vote district none.
const targetedTallies = uniformTallies.map(tally => {
  if (tally.districtId === 'aljunied') return { districtId: tally.districtId, votes: { 1: 30, 2: 50, 3: 15, 4: 5 } };
  if (tally.districtId === 'bishan-toa-payoh') return { districtId: tally.districtId, votes: { 1: 35, 2: 15, 3: 45, 4: 5 } };
  if (tally.districtId === 'hougang') return { districtId: tally.districtId, votes: { 1: 40, 2: 12, 4: 48 } };
  if (tally.districtId === 'pioneer') return { districtId: tally.districtId, votes: { 1: 0, 2: 0, 3: 0, 4: 0 } };
  return tally;
});
const targeted = allocateDistrictSeats('district-block', config, targetedTallies, ids);
assert(targeted.groups.length === 0, 'block mode must not create PR groups');
assert(targeted.totalSeats === 97, 'targeted fixture totalSeats should stay 97');
assert((targeted.seatsByParty['1'] ?? 0) === 86, 'expected party 1 to win 86 seats, got ' + (targeted.seatsByParty['1'] ?? 0));
assert((targeted.seatsByParty['2'] ?? 0) === 5, 'Aljunied 5-seat GRC should award all 5 seats to party 2');
assert((targeted.seatsByParty['3'] ?? 0) === 4, 'Bishan-Toa Payoh 4-seat GRC should award all 4 seats to party 3');
assert((targeted.seatsByParty['4'] ?? 0) === 1, 'Hougang SMC should award 1 seat to party 4');
assert(Object.values(targeted.seatsByParty).reduce((sum, count) => sum + count, 0) === 96,
  'zero-vote Pioneer SMC should leave 96 seats awarded');
const byId = new Map(targeted.districts.map(result => [result.districtId, result]));
const aljunied = byId.get('aljunied');
assert(aljunied.winners[0] === 2 && aljunied.seats['2'] === 5 && Object.keys(aljunied.seats).length === 1,
  'Aljunied must be won winner-take-all by party 2 with 5 seats');
const bishan = byId.get('bishan-toa-payoh');
assert(bishan.winners[0] === 3 && bishan.seats['3'] === 4 && Object.keys(bishan.seats).length === 1,
  'Bishan-Toa Payoh must award all 4 seats to party 3, not split them proportionally');
const hougang = byId.get('hougang');
assert(hougang.winners[0] === 4 && hougang.seats['4'] === 1, 'Hougang SMC must award one seat to its top party');
const pioneer = byId.get('pioneer');
assert(pioneer.winners.length === 0 && Object.keys(pioneer.seats).length === 0, 'zero-vote SMC must award no seat');

// SMC FPTP behavior: block mode must match district-fptp exactly on the 15 single-member divisions.
const smcConfig = {
  ...config,
  modes: ['district-fptp', 'district-block'],
  districts: config.districts.filter(district => district.seats === 1),
  groups: config.groups.filter(group => SMC.includes(group.name)),
};
const smcTallies = [
  { districtId: 'bukit-gombak', votes: { 1: 32, 2: 45, 3: 14, 4: 9 } },
  { districtId: 'hougang', votes: { 1: 30, 2: 18, 3: 44, 4: 8 } },
  { districtId: 'radin-mas', votes: { 1: 36, 2: 34, 3: 25, 4: 5 } },
  { districtId: 'pioneer', votes: { 1: 0, 2: 0, 3: 0, 4: 0 } },
];
const smcBlock = allocateDistrictSeats('district-block', smcConfig, smcTallies, ids);
const smcFptp = allocateDistrictSeats('district-fptp', smcConfig, smcTallies, ids);
assert(smcBlock.totalSeats === 15 && smcFptp.totalSeats === 15, 'SMC fixtures should total 15 seats');
assert(smcBlock.groups.length === 0 && smcFptp.groups.length === 0, 'SMC fixtures should create no PR groups');
assert(JSON.stringify(smcBlock.seatsByParty) === JSON.stringify(smcFptp.seatsByParty),
  'SMC block awards must match FPTP awards');
assert(JSON.stringify(smcBlock.districts) === JSON.stringify(smcFptp.districts),
  'SMC block tactical-squeeze results must match FPTP results');
const gombak = smcBlock.districts.find(result => result.districtId === 'bukit-gombak');
assert(gombak.winners[0] === 2 && gombak.seats['2'] === 1, 'Bukit Gombak SMC should elect party 2');
const radin = smcBlock.districts.find(result => result.districtId === 'radin-mas');
assert(radin.squeezed.includes(3) && radin.rawVotes && radin.rawVotes['3'] > radin.votes['3'],
  'SMC tactical squeeze should shift third-place party 3 support toward the top two');
const smcZero = smcBlock.districts.find(result => result.districtId === 'pioneer');
assert(smcZero.winners.length === 0 && Object.keys(smcZero.seats).length === 0, 'SMC zero-vote guard failed');

// Save normalization: block results round-trip, and malformed/unsupported shapes are rejected.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'SINGAPORE', phase: 'results', totalPolls: 10, currentPoll: 10, countryData,
  candidates: [
    candidate(1, 'People\\'s Action Party', { is_player: true }),
    candidate(2, "Workers' Party"),
    candidate(3, 'Progress Singapore Party'),
    candidate(4, 'Singapore Democratic Party'),
  ],
  playerCandidate: { id: 1, party: "People's Action Party", name: 'People\\'s Action Party leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0] },
  electoralSystem: { mode: 'district-block' },
  districtResults: uniform,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Singapore block save should normalize');
assert(normalized.electoralSystem?.mode === 'district-block', 'block mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-block', 'block district results mode must survive normalization');
assert(normalized.districtResults?.totalSeats === 97, 'block district results totalSeats should be 97');
assert(normalized.districtResults?.districts.length === 33 && normalized.districtResults?.groups.length === 0,
  'block save should have 33 districts and no PR groups');
const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults.totalSeats = 33;
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  'block save with totalSeats 33 (old per-planning-area count) must be rejected');
const wrongGrcSeats = structuredClone(rawSave);
wrongGrcSeats.districtResults.districts.find(entry => entry.districtId === 'aljunied').seats = { '1': 4 };
assert(normalizeGameState(wrongGrcSeats)?.districtResults === undefined,
  'block save with 4 seats in a 5-member GRC must be rejected');
const prResidue = structuredClone(rawSave);
prResidue.electoralSystem = { mode: 'district-pr' };
assert(normalizeGameState(prResidue)?.electoralSystem?.mode === 'national-pr',
  'unsupported district-pr save for Singapore should fall back to national-pr');

// Atlas / reveal model: 97 seats, 49-seat majority, multi-seat districts, no PR artifacts.
const candidates = rawSave.candidates;
const pollResults = candidates.map((entry, index) => ({
  candidate: entry,
  votes: index === 0 ? 70000 : 10000,
  percentage: index === 0 ? 70 : 10,
  seats: uniform.seatsByParty[String(entry.id)] ?? 0,
}));
const atlasState = {
  country: 'SINGAPORE',
  countryData,
  candidates,
  pollResults,
  initialPollResults: { 'People\\'s Action Party': 70, "Workers' Party": 10, 'Progress Singapore Party': 10, 'Singapore Democratic Party': 10 },
  districtResults: uniform,
  incumbentGovernment: [],
  campaignTerm: 1,
  completedCampaignWeeks: 0,
  currentPoll: 10,
};
const model = buildAtlasModel(atlasState);
assert(model, 'Atlas model should build for Singapore block results');
assert(model.isFptp && model.isBlockVote && !model.nationalList, 'Atlas should treat Singapore as block winner-take-all');
assert(model.totalSeats === 97 && model.majoritySeats === 49, 'Atlas should expose 97 seats and a 49-seat majority');
assert(model.levels.length === 1 && model.levels[0] === 'district', 'Singapore should have a single district map level');
assert(model.regions.length === 0 && model.nations.length === 0, 'Singapore should not invent region/nation aggregate levels');
assert(model.seatParties.length === 1 && model.seatParties[0].seats === 97, 'Atlas party seat totals should sum to 97');
const atlasAljunied = model.districtMap.get('aljunied');
assert(atlasAljunied && atlasAljunied.winnerSeats === 5 && atlasAljunied.seatsAtStake === 5,
  'Atlas Aljunied unit should carry 5 winner seats at stake');
assert(atlasAljunied.kind === '5-member GRC', 'Atlas Aljunied kind should be 5-member GRC');
assert(winnerModeNoun(model) === 'winner', 'Singapore block units should still use winner terminology');
const plan = buildAtlasRevealPlan(model);
assert(plan && plan.steps.length === 33, 'Reveal plan should declare 33 divisions');
assert(plan.totalSeats === 97, 'Reveal plan totalSeats should be 97');
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 97,
  'Reveal plan steps should award all 97 seats');
const aljuniedStep = plan.steps.find(step => step.id === 'aljunied');
assert(aljuniedStep && aljuniedStep.seatsCount === 5 && aljuniedStep.seats['1'] === 5,
  'Aljunied reveal step should award 5 seats at once');
assert(mandateShareForParties(pollResults, ["People's Action Party"]) === 100,
  'Seat-based mandate share should use the 97 elected seats');

console.log('Singapore district verification');
console.log('  33 electoral divisions (15 SMCs, 8 four-member GRCs, 10 five-member GRCs) · 97 seats');
console.log('  Official GE2025 boundary paths verified upright and inside the 1000x700 viewBox');
console.log('  Fixture: Aljunied 5-seat GRC -> party 2 takes all 5; Bishan-Toa Payoh 4-seat GRC -> party 3 takes all 4');
console.log('  SMC block awards match FPTP; zero-vote SMC awards none; no district-PR groups');
console.log('  Atlas/reveal model: 33 divisions, 97 seats, 49-seat majority, block saves round-trip');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'singapore-districts-'));
try {
  const entry = path.join(tempDir, 'verify-singapore-districts.ts');
  const bundle = path.join(tempDir, 'verify-singapore-districts.mjs');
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
