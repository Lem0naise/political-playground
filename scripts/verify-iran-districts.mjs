#!/usr/bin/env node
// Deterministic verification for Iran's 31-province map and two-round
// presidential campaign: framework registration and country copy, map
// geometry/weights/bloc profiles, projection anchoring and variation,
// Declaration Night units, withdrawals, continuation and save round-trips.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Iran verification failed: ${message}`);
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
  presidentialFirstRoundInfoForCountry,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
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
  PRESIDENTIAL_REVEAL_MIN_MS,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { canContinuePresidentialElection, continuePresidentialElection } from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import { availableElectionModes, getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.IRAN_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = countries.IRAN;
const presets = partyCatalog.IRAN ?? [];
const config = getCountryDistricts('IRAN');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(country, 'IRAN country definition is missing');
assert(config, 'IRAN map config is missing from src/data/districts.json');

const EXPECTED_BLOCS = [
  'revolutionary_loyalists',
  'z_generation_dissenters',
  'urban_middle_reformists',
  'traditional_bazaari_merchants',
  'marginalized_ethnic_minorities',
];
const EXPECTED_DISTRICTS = 31;
const EXPECTED_CENSUS_2016 = 79926270;
const EXPECTED_WEIGHTS = {
  tehran: 13267637,
  'razavi-khorasan': 6434501,
  isfahan: 5120850,
  fars: 4851274,
  khuzestan: 4710509,
  'east-azerbaijan': 3909652,
  mazandaran: 3283582,
  'west-azerbaijan': 3265219,
  kerman: 3164718,
  'sistan-and-baluchestan': 2775014,
  alborz: 2712400,
  ilam: 580158,
  semnan: 702360,
  qom: 1292283,
  yazd: 1138533,
};

// 1. Framework registration and country-specific copy.
assert(supportsPresidentialCampaign('IRAN'), 'IRAN should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('IRAN'), 'PRESIDENTIAL_COUNTRIES should include IRAN');
assert(presidentialSystemForCountry('IRAN') === 'two-round', 'IRAN should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'IRAN') === 'two-round',
  'legacy IRAN presidential results should default to two-round');
assert(presidentialSystemLabel('IRAN') === 'Two-round national vote', 'IRAN system label should be two-round');
const iranSummary = presidentialCampaignSummary('IRAN');
assert(/Two-round national vote/.test(iranSummary) && /Guardian Council/.test(iranSummary),
  'IRAN setup summary should describe the two-round vote and Guardian Council candidate vetting');
assert(presidentialSpreadInfoForCountry('IRAN') === undefined,
  'IRAN should not configure a presidential spread rule');
const iranFirstRound = presidentialFirstRoundInfoForCountry('IRAN');
assert(iranFirstRound.custom === false && iranFirstRound.outrightPercent === 50,
  'IRAN should use the generic strict >50% first-round rule');

const iranCard = presidentialCampaignCardDescription('IRAN');
const iranExplainer = presidentialCampaignExplainer('IRAN');
const iranCandidate = presidentialCandidateExplainer('IRAN');
assert(/two-round/i.test(iranCard) && /more than 50%/.test(iranCard) && /following Friday/.test(iranCard)
  && /four-year/.test(iranCard) && /Supreme Leader is the head of state/.test(iranCard)
  && /Guardian Council/.test(iranCard) && /not free or fair/.test(iranCard)
  && /party’s leader/.test(iranCard),
  'IRAN campaign card should state the two-round rule, Friday runoff, Supreme Leader, Guardian Council and unfree environment');
assert(/Iran/.test(iranExplainer) && /four-year/.test(iranExplainer) && /absolutely|absolute majority/.test(iranExplainer)
  && /more than 50%/.test(iranExplainer) && /following Friday/.test(iranExplainer)
  && /Supreme Leader is the head of state/.test(iranExplainer)
  && /Guardian Council vets and filters candidates/.test(iranExplainer)
  && /not free or fair/.test(iranExplainer)
  && /not modelled/.test(iranExplainer) && /theocratic structure/.test(iranExplainer)
  && /party’s leader/.test(iranExplainer) && /no running mate/.test(iranExplainer)
  && /31 provinces/.test(iranExplainer) && /do not elect the president/.test(iranExplainer)
  && /Parliamentary seats are not used/.test(iranExplainer),
  'IRAN explainer should describe the law, head of state, Guardian Council, unfree environment, non-modelling and projection-only provinces');
assert(/party’s leader/.test(iranCandidate) && /two-round/.test(iranCandidate)
  && /more than 50%/.test(iranCandidate) && /following Friday/.test(iranCandidate)
  && /Supreme Leader is the head of state/.test(iranCandidate) && /Guardian Council/.test(iranCandidate)
  && /not free or fair/.test(iranCandidate) && /not modelled/.test(iranCandidate)
  && /running mate/.test(iranCandidate) && /term/i.test(iranCandidate) && /re-election/.test(iranCandidate),
  'IRAN candidate explainer should describe the rule, veto context and candidate/term abstractions');
assert(presets.length >= 1 && presets[0].party === 'Principlists',
  'IRAN should keep its existing Principlists roster available for presidential campaigns');
assert(country.hos === 'Mojtaba Khamenei', 'IRAN head of state should reflect the current Supreme Leader (Mojtaba Khamenei)');

// 2. Map schema, metadata, geometry and weights.
assert(config.mapKind === 'admin', 'IRAN map should be admin kind');
assert(JSON.stringify(config.modes) === JSON.stringify(['national-pr']),
  'IRAN should offer only national vote share for parliamentary campaigns');
assert(config.modes.includes('national-pr'), 'IRAN modes must include national-pr');
assert(!availableElectionModes('IRAN').includes('district-fptp'), 'IRAN should not offer FPTP');
assert(!availableElectionModes('IRAN').includes('district-pr'), 'IRAN should not offer district-PR');
assert(config.presidentialUnit === 'district', 'IRAN presidentialUnit should be district');
assert(config.presidentialUnitLabels?.one === 'province' && config.presidentialUnitLabels?.many === 'provinces',
  'IRAN presidential unit labels should be province/provinces');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'IRAN should not configure spread or custom first-round rules');
assert(unitWordsForCountry('IRAN').district.one === 'district', 'IRAN has no Atlas-specific district override');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /Statistical Centre of Iran 2016 census/.test(config.source?.source ?? '')
  && /2024 presidential election/.test(config.source?.source ?? ''),
  'IRAN source should credit geoBoundaries, the 2016 census and the 2024 provincial results');
assert(/Open Data Commons Open Database License/.test(config.source?.license ?? '')
  && /ODbL/.test(config.source?.license ?? ''), 'IRAN source licence should be ODbL 1.0');
assert(/not modelled/i.test(config.source?.note ?? '') && /Guardian Council/.test(config.source?.note ?? '')
  && /electoral college/i.test(config.source?.note ?? '') && /schema placeholders/i.test(config.source?.note ?? ''),
  'IRAN source note should explain the non-modelled theocratic structure and dormant groups');

assert(config.districts.length === EXPECTED_DISTRICTS,
  \`expected 31 provinces, found \${config.districts.length}\`);
assert(config.groups.length === EXPECTED_DISTRICTS,
  \`expected 31 dormant placeholder groups, found \${config.groups.length}\`);
assert(JSON.stringify(country.blocs.map(bloc => bloc.id)) === JSON.stringify(EXPECTED_BLOCS),
  'IRAN country blocs should match the five expected country bloc ids');

const districtById = new Map();
const districtIds = new Set();
const labelById = new Map();
let totalWeight = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate IRAN district id \${district.id}\`);
  assert(/^[a-z0-9-]+$/.test(district.id), \`invalid IRAN district slug \${district.id}\`);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(typeof district.name === 'string' && district.name.length > 0, \`\${district.id} has no name\`);
  assert(district.nation === 'Iran', \`\${district.id} nation should be Iran\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid weight\`);
  totalWeight += district.weight;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 canvas\`);
  labelById.set(district.id, district.label);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    \`\${district.id} has an invalid SVG path\`);
  assert(district.path.length > 200 && district.path.split('M').length >= 2,
    \`\${district.id} path is unexpectedly short\`);
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === EXPECTED_BLOCS.length && EXPECTED_BLOCS.every(id => (district.blocs?.[id] ?? 0) > 0),
    \`\${district.id} must use all five IRAN blocs with positive shares\`);
  assert(blocKeys.every(id => EXPECTED_BLOCS.includes(id)), \`\${district.id} uses an unknown bloc\`);
  const sum = Object.values(district.blocs).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 1) < 0.001, \`\${district.id} bloc shares sum to \${sum}\`);
}
assert(totalWeight === EXPECTED_CENSUS_2016,
  \`2016 census weights should sum to \${EXPECTED_CENSUS_2016}, got \${totalWeight}\`);
for (const [id, weight] of Object.entries(EXPECTED_WEIGHTS)) {
  assert(districtById.get(id)?.weight === weight,
    \`\${id} weight should be \${weight}, found \${districtById.get(id)?.weight}\`);
}
const uniquePaths = new Set(config.districts.map(district => district.path));
assert(uniquePaths.size === EXPECTED_DISTRICTS, 'every IRAN province should have a distinct path');

// Orientation: north is up (smaller y) and west is left (smaller x).
assert(labelById.get('west-azerbaijan')[0] < labelById.get('east-azerbaijan')[0],
  'West Azerbaijan should sit west of East Azerbaijan');
assert(labelById.get('ardabil')[1] < labelById.get('hormozgan')[1],
  'Ardabil should sit north of Hormozgan');
assert(labelById.get('tehran')[1] < labelById.get('isfahan')[1],
  'Tehran should sit north of Isfahan');
assert(labelById.get('sistan-and-baluchestan')[0] > labelById.get('khuzestan')[0],
  'Sistan and Baluchestan should sit east of Khuzestan');

// Dormant groups cover every province exactly once.
const groupDistrictIds = new Set();
for (const group of config.groups) {
  assert(group.districtIds.length === 1 && group.seats === 1,
    \`group \${group.id} should be a one-province dormant placeholder\`);
  assert(!groupDistrictIds.has(group.districtIds[0]), \`duplicate group for \${group.districtIds[0]}\`);
  assert(districtIds.has(group.districtIds[0]), \`group \${group.id} references an unknown district\`);
  groupDistrictIds.add(group.districtIds[0]);
}
assert(groupDistrictIds.size === EXPECTED_DISTRICTS, 'every IRAN province should have a dormant group');

// Local profiles should reflect 2024 geography broadly and keep the
// population-weighted national mix near the country bloc weights.
for (const bloc of EXPECTED_BLOCS) {
  const weighted = config.districts.reduce(
    (sum, district) => sum + district.blocs[bloc] * district.weight,
    0,
  ) / totalWeight;
  const countryWeight = country.blocs.find(entry => entry.id === bloc).weight;
  assert(Math.abs(weighted - countryWeight) < 0.05,
    \`weighted \${bloc} share \${weighted.toFixed(3)} should stay near country weight \${countryWeight}\`);
}
assert(districtById.get('qom').blocs.revolutionary_loyalists
  > districtById.get('tehran').blocs.revolutionary_loyalists,
  'Qom should be more revolutionary-loyalist than Tehran');
assert(districtById.get('qom').blocs.revolutionary_loyalists > 0.30,
  'Qom should have a strong revolutionary-loyalist profile');
assert(districtById.get('qom').blocs.traditional_bazaari_merchants
  > districtById.get('tehran').blocs.traditional_bazaari_merchants,
  'Qom should have a stronger bazaari profile than Tehran');
assert(districtById.get('tehran').blocs.z_generation_dissenters > 0.28,
  'Tehran should have a large Z-generation dissenter profile');
assert(districtById.get('east-azerbaijan').blocs.marginalized_ethnic_minorities > 0.35,
  'East Azerbaijan should have a large marginalized ethnic-minority profile');
assert(districtById.get('east-azerbaijan').blocs.revolutionary_loyalists < 0.12,
  'East Azerbaijan should have a small revolutionary-loyalist profile');
assert(districtById.get('sistan-and-baluchestan').blocs.marginalized_ethnic_minorities > 0.28,
  'Sistan and Baluchestan should have a large marginalized ethnic-minority profile');

// 3. Presidential projection units, weights, fixtures and anchoring.
const weights = presidentialRegionWeights('IRAN');
assert(weights, 'IRAN presidential weights should be defined');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === EXPECTED_DISTRICTS, \`expected 31 weighted provinces, found \${weightKeys.length}\`);
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, \`IRAN presidential weights should sum to 1, got \${weightSum}\`);
assert(Math.abs(weights.tehran - 13267637 / EXPECTED_CENSUS_2016) < 1e-12,
  'Tehran weight should equal its 2016 census share');
assert(Math.abs(weights.ilam - 580158 / EXPECTED_CENSUS_2016) < 1e-12,
  'Ilam weight should equal its 2016 census share');

const fixtureSpecs = [
  { name: 'Reformist Leader', party: 'Reformist', vals: [-35, 40, 10, -25, -35, 45, 35], colour: '#0ea5e9' },
  { name: 'Principlist Leader', party: 'Principlist', vals: [80, -80, 60, -20, 45, -95, -100], colour: '#16a34a' },
  { name: 'Pragmatic Leader', party: 'Pragmatic', vals: [25, -10, 30, 15, 10, -30, -45], colour: '#f59e0b' },
  { name: 'Clerical Leader', party: 'Clerical', vals: [90, -75, 55, -30, 55, -90, -100], colour: '#7c3aed' },
];
const candidates = fixtureSpecs.map((spec, index) => createCandidate(
  index + 1,
  spec.name,
  spec.party,
  spec.vals[0], spec.vals[1], spec.vals[2], spec.vals[3], spec.vals[4], spec.vals[5], spec.vals[6],
  spec.colour,
  0,
  0,
));
const fixtureParties = candidate => candidate.party;
const fixtureBlocSupport = {
  revolutionary_loyalists: [10, 55, 25, 10],
  z_generation_dissenters: [55, 15, 20, 10],
  urban_middle_reformists: [50, 20, 25, 5],
  traditional_bazaari_merchants: [15, 45, 30, 10],
  marginalized_ethnic_minorities: [60, 10, 25, 5],
};
const fixtureBlocStats = country.blocs.map(bloc => {
  const support = fixtureBlocSupport[bloc.id];
  const percentages = Object.fromEntries(candidates.map((candidate, index) => [candidate.party, support[index]]));
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: candidates[0].party,
    leadingPercentage: support[0],
    turnout: 0.8,
    expectedVoters: 1000,
    actualVoters: 800,
    electorate: 1000,
  };
});
const sharesToPollResults = shares => shares.map((percentage, index) => ({
  candidate: candidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));

function checkBreakdown(label, breakdown, rows) {
  assert(breakdown, \`\${label}: provincial breakdown is missing\`);
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === EXPECTED_DISTRICTS,
    \`\${label}: expected 31 provinces, found \${regions.length}\`);
  assert(regions.every(region => districtIds.has(region) && breakdown.shares[region]),
    \`\${label}: leaders and shares must cover the 31 district ids\`);
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, \`\${label}: provincial share profiles are identical\`);
  for (const region of regions) {
    const values = Object.values(breakdown.shares[region]);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      \`\${label}: \${region} has an invalid share\`);
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, \`\${label}: \${region} shares sum to \${sum}, expected ~100\`);
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = breakdown.shares[region][String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[region] === bestId,
      \`\${label}: \${region} leader \${breakdown.leaders[region]} does not match top share \${bestId}\`);
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (weights[region] ?? 0) * (breakdown.shares[region][String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.08,
      \`\${label}: \${row.party} weighted provincial average \${aggregated.toFixed(3)} differs from national \${row.percentage.toFixed(3)}\`);
  }
}

const fixtureRows = toPresidentialResultRows(sharesToPollResults([36, 34, 20, 10]));
const campaignProjection = projectPresidentialRegions('IRAN', fixtureBlocStats, fixtureRows);
checkBreakdown('campaign fixture projection', campaignProjection, fixtureRows);
const fixtureLeaders = new Set(Object.values(campaignProjection.leaders));
assert(fixtureLeaders.size > 1, 'IRAN projection should produce more than one provincial leader');
const weightedProfiles = new Set(Object.values(campaignProjection.shares).map(shares =>
  Object.values(shares).map(value => value.toFixed(1)).join('/')));
assert(weightedProfiles.size > 5, 'IRAN provincial profiles should vary widely across provinces');

// 4. Finalize: over-50% first-round win, exact-50% runoff boundary and transfers.
const majorityResults = sharesToPollResults([52, 24, 16, 8]);
const majorityFinal = finalizePresidentialElection({
  country: 'IRAN',
  results: majorityResults,
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates,
  pollNumber: 1,
});
assert(majorityFinal, 'IRAN majority fixture should finalize');
assert(majorityFinal.system === 'two-round' && majorityFinal.runoff === false,
  'IRAN over-50% result should record a first-round two-round win without runoff');
assert(majorityFinal.winnerId === candidates[0].id, 'IRAN over-50% winner should be the national leader');
assert(majorityFinal.secondRound === undefined && majorityFinal.finalistIds === undefined,
  'IRAN first-round win must not create second-round fields');
checkBreakdown('majority fixture first round', majorityFinal.firstRound.regions, majorityFinal.firstRound.results);
assert(majorityFinal.firstRound.regions.shares.tehran !== undefined,
  'IRAN first-round breakdown should key provinces by district id');

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

seedRandom(2026);
resetEngineState();
const smallCountry = { ...country, pop: 1200, scale: 1 };
const exactHalfVotingData = generateVotingData(smallCountry);
const exactHalfResults = sharesToPollResults([50, 30, 12, 8]);
const exactHalfFinal = finalizePresidentialElection({
  country: 'IRAN',
  results: exactHalfResults,
  blocStats: fixtureBlocStats,
  votingData: exactHalfVotingData,
  countryData: smallCountry,
  candidates,
  pollNumber: 1,
});
assert(exactHalfFinal, 'IRAN exact-50% fixture should finalize');
assert(exactHalfFinal.runoff === true && exactHalfFinal.secondRound,
  'exactly 50% should not win round one; the top two should advance to a runoff');
assert(exactHalfFinal.finalistIds?.[0] === candidates[0].id && exactHalfFinal.finalistIds?.[1] === candidates[1].id,
  \`exact-50% finalists should be the top two, got \${JSON.stringify(exactHalfFinal.finalistIds)}\`);
checkBreakdown('exact-50% first round', exactHalfFinal.firstRound.regions, exactHalfFinal.firstRound.results);

let runoffFinal;
for (const seed of [7, 42, 2026]) {
  seedRandom(seed);
  resetEngineState();
  const votingData = generateVotingData(smallCountry);
  conductPoll(votingData, candidates, 1, smallCountry, false);
  const pollResults = sharesToPollResults([39, 35, 17, 9]);
  const finalized = finalizePresidentialElection({
    country: 'IRAN',
    results: pollResults,
    blocStats: fixtureBlocStats,
    votingData,
    countryData: smallCountry,
    candidates,
    pollNumber: 1,
  });
  assert(finalized, \`seed \${seed}: IRAN runoff fixture should finalize\`);
  assert(finalized.runoff === true && finalized.secondRound, \`seed \${seed}: IRAN no-majority should trigger runoff\`);
  assert(finalized.finalistIds?.length === 2
    && finalized.finalistIds[0] === candidates[0].id
    && finalized.finalistIds[1] === candidates[1].id,
    \`seed \${seed}: finalists should be the top two first-round candidates\`);
  assert(finalized.secondRound.results.length === 2, \`seed \${seed}: runoff should have two finalists\`);
  const secondSum = finalized.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
  assert(Math.abs(secondSum - 100) < 0.05, \`seed \${seed}: runoff shares should sum to 100\`);
  const secondSorted = [...finalized.secondRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  assert(finalized.winnerId === secondSorted[0].candidateId,
    \`seed \${seed}: runoff winner should be the runoff vote leader\`);
  checkBreakdown(\`seed \${seed} runoff first round\`, finalized.firstRound.regions, finalized.firstRound.results);
  checkBreakdown(\`seed \${seed} runoff second round\`, finalized.secondRound.regions, finalized.secondRound.results);
  const transfers = finalized.secondRound.transfers;
  assert(Array.isArray(transfers) && transfers.length > 0, \`seed \${seed}: runoff transfers are missing\`);
  const finalistSet = new Set(finalized.finalistIds);
  const candidateSet = new Set(candidates.map(candidate => candidate.id));
  assert(transfers.every(entry => entry.count > 0
    && (entry.fromCandidateId === null || candidateSet.has(entry.fromCandidateId))
    && (entry.toCandidateId === null || finalistSet.has(entry.toCandidateId))),
    \`seed \${seed}: transfers reference invalid candidates\`);
  const transferTotal = transfers.reduce((sum, entry) => sum + entry.count, 0);
  assert(transferTotal === votingData[0].length,
    \`seed \${seed}: transfers should cover every voter (got \${transferTotal}, expected \${votingData[0].length})\`);
  assert(transfers.some(entry => entry.fromCandidateId !== null && !finalistSet.has(entry.fromCandidateId)
    && entry.toCandidateId !== null),
    \`seed \${seed}: eliminated voters should flow into a runoff finalist\`);
  runoffFinal = finalized;
}
assert(runoffFinal, 'IRAN runoff fixture is missing for map/save tests');
const campaignProjectionAgain = projectPresidentialRegions(
  'IRAN',
  fixtureBlocStats,
  toPresidentialResultRows(sharesToPollResults([39, 35, 17, 9])),
);
assert(JSON.stringify(campaignProjectionAgain) === JSON.stringify(runoffFinal.firstRound.regions),
  'IRAN campaign projection should match the finalized first-round provincial breakdown');

// 5. Map units, labels, highlights, reveal plan and declared shares.
const units = presidentialMapUnits(config, runoffFinal.firstRound.regions);
assert(units.length === EXPECTED_DISTRICTS, \`expected 31 provincial map units, found \${units.length}\`);
assert(new Set(units.map(unit => unit.key)).size === EXPECTED_DISTRICTS,
  'IRAN map units should be unique');
assert(units.every(unit => unit.electoralVotes === undefined),
  'IRAN provinces must not carry electoral votes');
assert(units.some(unit => unit.key === 'tehran' && unit.name === 'Tehran'),
  'IRAN map units should use display province names');
assert(presidentialMapUnitLabel(config, 'sistan-and-baluchestan') === 'Sistan and Baluchestan',
  'IRAN map label should resolve a province display name');
for (const district of config.districts) {
  assert(presidentialMapUnitKey(district, runoffFinal.firstRound.regions, config) === district.id,
    \`\${district.id} should map to its own presidential unit\`);
}
const summary = summarizePresidentialUnits(runoffFinal.firstRound.results, runoffFinal.firstRound.regions);
assert(summary && summary.byCandidate.length === 4
  && summary.byCandidate.every(candidate => candidate.totalUnits === EXPECTED_DISTRICTS),
  'IRAN unit highlights should cover the 31 provinces');
assert(summary.closest && summary.biggest, 'IRAN unit highlights should include closest and largest-margin provinces');
assert(summary.closest.unit !== summary.biggest.unit, 'closest and biggest provinces should differ in fixture');

const plan = buildPresidentialRevealPlan(config, runoffFinal.firstRound.regions);
assert(plan && plan.steps.length === EXPECTED_DISTRICTS,
  \`expected a 31-step Declaration Night plan, found \${plan?.steps.length ?? 0}\`);
assert(plan.regionOrder.length === EXPECTED_DISTRICTS && new Set(plan.regionOrder).size === EXPECTED_DISTRICTS,
  'Declaration Night should declare all 31 provinces exactly once');
assert(plan.regionOrder.every(region => districtIds.has(region)),
  'IRAN reveal steps should use district ids');
assert(plan.steps.every((step, index) => index === 0 || step.atMs > plan.steps[index - 1].atMs),
  'Declaration Night step times should increase');
assert(plan.totalMs >= PRESIDENTIAL_REVEAL_MIN_MS && plan.totalMs === plan.steps.at(-1).atMs
  && plan.lastRegion === plan.steps.at(-1).region,
  'Declaration Night should last at least 10 seconds and match its final step');
const runoffPlan = buildPresidentialRevealPlan(config, runoffFinal.secondRound.regions);
assert(runoffPlan && runoffPlan.steps.length === EXPECTED_DISTRICTS,
  'IRAN runoff Declaration Night plan should also cover 31 provinces');
const declaredAll = presidentialDeclaredShares(runoffFinal.secondRound.regions, runoffPlan.regionOrder, weights);
for (const row of runoffFinal.secondRound.results) {
  assert(Math.abs((declaredAll[row.candidateId] ?? 0) - row.percentage) < 0.08,
    \`IRAN fully declared runoff share for \${row.leader} should converge to the national share\`);
}
const officialRunoffRevealKey = presidentialRevealKey(
  { country: 'IRAN', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  runoffFinal,
);
assert(typeof officialRunoffRevealKey === 'string' && officialRunoffRevealKey.includes('IRAN')
  && officialRunoffRevealKey.includes('runoff'),
  'IRAN reveal key should include country and runoff state');

// 6. Withdrawals and continuation work with Iran candidates.
const withdrawalCandidates = candidates.map((candidate, index) => ({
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
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0, { twoRound: true });
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'IRAN low-polling minor candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === withdrawalCandidates.length - 1
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'IRAN withdrawal should remove only the low-polling candidate and keep the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'IRAN withdrawal endorsement should pick the closest remaining ideological ally');

// 7. Save normalization round-trip, legacy defaults and continuation.
const saveCandidates = candidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const rawSave = {
  country: 'IRAN',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 4,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  previousElection: { mode: 'district-pr', seatsByParty: { Reformist: 1 }, parties: ['Reformist'] },
  sittingParliament: { seatsByParty: { Reformist: 1 }, totalSeats: 1, mode: 'district-pr' },
  presidential: JSON.parse(JSON.stringify(runoffFinal)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[2].id,
    party: withdrawalCandidates[2].party,
    leader: withdrawalCandidates[2].name,
    colour: withdrawalCandidates[2].colour,
    week: 3,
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
assert(normalized, 'valid IRAN presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'IRAN presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'IRAN presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'IRAN presidential save must clear district results');
assert(normalized.previousElection === undefined && normalized.sittingParliament === undefined,
  'IRAN presidential save must clear parliamentary artifacts');
assert(normalized.presidential?.system === 'two-round', 'IRAN presidential system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'IRAN runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential?.firstRound.regions?.leaders ?? {}).length === EXPECTED_DISTRICTS,
  'IRAN first-round 31-province breakdown should round-trip');
assert(Object.keys(normalized.presidential?.secondRound?.regions?.leaders ?? {}).length === EXPECTED_DISTRICTS,
  'IRAN runoff 31-province breakdown should round-trip');
assert(JSON.stringify(normalized.presidential?.firstRound.regions) === JSON.stringify(runoffFinal.firstRound.regions),
  'IRAN first-round shares should round-trip unchanged');
assert(JSON.stringify(normalized.presidential?.secondRound?.regions) === JSON.stringify(runoffFinal.secondRound.regions),
  'IRAN runoff shares should round-trip unchanged');
assert(normalized.presidential?.firstRound.regions?.shares.tehran !== undefined,
  'IRAN save should retain province shares keyed by district id');
assert(normalized.presidential.secondRound?.transfers?.length === runoffFinal.secondRound.transfers.length,
  'IRAN runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'IRAN presidential withdrawals and endorsement should round-trip');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy IRAN presidential save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy IRAN presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy IRAN first-round-only save should not invent a runoff');
assert(Object.keys(legacyNormalized?.presidential?.firstRound.regions?.leaders ?? {}).length === EXPECTED_DISTRICTS,
  'legacy IRAN save should retain its first-round province breakdown');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 2;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'IRAN campaign-phase presidential save should normalize without a result');

assert(canContinuePresidentialElection(normalized), 'finished IRAN presidential result should be continuable');
const continued = continuePresidentialElection(normalized);
assert(continued.country === 'IRAN' && continued.phase === 'campaign' && continued.currentPoll === 0
  && continued.campaignType === 'presidential' && continued.presidential === undefined
  && continued.presidentialWithdrawals === undefined,
  'continuing an IRAN presidential result should start a fresh campaign in Iran with no stale result');
assert(continued.campaignTerm === (normalized.campaignTerm ?? 1) + 1,
  'continuing an IRAN presidential election should advance the term');
assert(continued.incumbentGovernment?.[0] === normalized.candidates.find(candidate =>
  candidate.id === runoffFinal.winnerId)?.party,
  'the IRAN winner should become the incumbent president party in the next election');

console.log('Iran map and presidential verification');
console.log('  Registration: IRAN qualifies for two-round presidential campaigns; country-specific copy covers the Supreme Leader, Guardian Council vetting and unfree environment');
console.log('  Map: 31 admin provinces over geoBoundaries IRN ADM1, 2016 census weights (79,926,270), five positive bloc profiles');
console.log('  Projection: 31 province units, weighted national anchoring, varying profiles/leaders, 31-step Declaration Night reveal');
console.log('  Election: >50% first-round win, exact-50% runoff, seeded runoff transfers covering every voter, withdrawal framework');
console.log('  Saves: national-pr normalization, 31-province first/second-round round-trip, legacy system default, continuation');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iran-verify-'));
try {
  const entry = path.join(tempDir, 'verify-iran-districts.ts');
  const bundle = path.join(tempDir, 'verify-iran-districts.mjs');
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
    env: { ...process.env, IRAN_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.stderr?.length) console.error(String(error.stderr));
  if (error?.stdout?.length) console.error(String(error.stdout));
  if (!error?.status) console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = error?.status || 1;
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
