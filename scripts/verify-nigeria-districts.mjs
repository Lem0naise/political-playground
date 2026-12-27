#!/usr/bin/env node
// Deterministic verification for Nigeria's presidential map and election:
// section 134 qualified-plurality rule, 37 state/FCT units, 2023 weights and
// curated bloc profiles from state results, projection anchoring/variation,
// Declaration Night reveal, second-election selection and third-election
// fallback boundaries, withdrawals wiring and presidential save round-trips.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const referenceFile = path.join(root, 'scripts/data/nigeria-2023.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Nigeria verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, countriesFile, referenceFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import { conductPoll, createCandidate, generateVotingData, resetEngineState } from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfo,
  presidentialSpreadInfoForCountry,
  presidentialSpreadStatus,
  presidentialStateMajorityCount,
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  presidentialUnitCount,
  projectPresidentialRegions,
  selectPresidentialSecondElectionCandidates,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { checkForPresidentialWithdrawals, presidentialWithdrawalOptionsForSystem } from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import { buildPresidentialRevealPlan, presidentialRevealKey } from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { availableElectionModes, getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { canContinuePresidentialElection, continuePresidentialElection } from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.NIGERIA_VERIFY_ROOT;
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(countriesFile)}, 'utf8'));
const reference = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const country = countries.NIGERIA;
const config = getCountryDistricts('NIGERIA');
const BLOC_IDS = ['northern_traditionalists', 'middle_belt_communities', 'southwest_yoruba_urban', 'southeast_igbo_traders', 'niger_delta_communities'];

// 1. Registration, system and copy.
assert(country, 'NIGERIA country definition is missing');
assert(country.blocs?.length === 5, 'NIGERIA should have five blocs');
assert(BLOC_IDS.every(id => country.blocs.some(bloc => bloc.id === id)), 'NIGERIA bloc ids mismatch');
assert(Math.abs(country.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9, 'NIGERIA national bloc weights should sum to 1');
assert(supportsPresidentialCampaign('NIGERIA'), 'NIGERIA should support presidential campaigns');
assert(PRESIDENTIAL_COUNTRIES.includes('NIGERIA'), 'PRESIDENTIAL_COUNTRIES should include NIGERIA');
assert(presidentialSystemForCountry('NIGERIA') === 'plurality-spread', 'NIGERIA should map to plurality-spread');
assert(presidentialSystemForResult(undefined, 'NIGERIA') === 'plurality-spread', 'legacy NIGERIA saves should default to plurality-spread');
assert(presidentialSystemLabel('NIGERIA') === 'Qualified plurality · 25% spread', 'NIGERIA system label mismatch');
assert(presidentialSystemLabel('plurality-spread').includes('25% spread'), 'plurality-spread label should mention spread');
assert(displayCountryName('NIGERIA') === 'Nigeria', 'displayCountryName should title-case NIGERIA');
assert(presidentialCampaignSummary('NIGERIA') === 'Qualified plurality · 25% in 25 of 37 state/FCT units',
  'NIGERIA summary mismatch: ' + presidentialCampaignSummary('NIGERIA'));
const card = presidentialCampaignCardDescription('NIGERIA');
assert(/highest number of votes/i.test(card) && /25%/.test(card) && /25 of the 37 state.FCT units/i.test(card)
  && /Federal Capital Territory/.test(card) && /second election/i.test(card) && /third election/i.test(card),
  'NIGERIA campaign card should explain the spread and second/third-election rules');
const explainer = presidentialCampaignExplainer('NIGERIA');
assert(/section 134/.test(explainer) && /highest number of votes/i.test(explainer)
  && /25%/.test(explainer) && /25 of 37/.test(explainer) && /Federal Capital Territory/.test(explainer)
  && /Supreme Court/.test(explainer) && /21 days/.test(explainer)
  && /majority of votes in the highest number of states/i.test(explainer)
  && /simple majority/i.test(explainer) && /16 January 2027/.test(explainer)
  && /not an electoral college/i.test(explainer) && /not modelled/i.test(explainer),
  'NIGERIA explainer should cover section 134, FCT counting, timing and limitations');
const candidateExplainer = presidentialCandidateExplainer('NIGERIA');
assert(/party’s leader/i.test(candidateExplainer) && /25%/.test(candidateExplainer)
  && /25 of the 37 state.FCT units/i.test(candidateExplainer) && /second election/i.test(candidateExplainer)
  && /simple majority/i.test(candidateExplainer) && /not modelled/i.test(candidateExplainer),
  'NIGERIA candidate explainer should cover the qualified-plurality rule and abstraction');

// 2. Map geometry, units, weights, blocs and source metadata.
assert(config, 'NIGERIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'NIGERIA mapKind should be admin');
assert(JSON.stringify(config.modes) === JSON.stringify(['national-pr']), 'NIGERIA should offer only national-pr among parliamentary modes');
assert(Array.isArray(config.groups) && config.groups.length === 0, 'NIGERIA map-only config should have no seat groups');
assert(JSON.stringify(availableElectionModes('NIGERIA')) === JSON.stringify(['national-pr']),
  'NIGERIA available modes should be national-pr only');
assert(config.presidentialUnit === 'district', 'NIGERIA presidentialUnit should be district');
assert(config.presidentialUnitLabels?.one === 'state' && config.presidentialUnitLabels?.many === 'states',
  'NIGERIA unit labels should be state/states');
assert(JSON.stringify(config.presidentialSpread) === JSON.stringify({
  thresholdPercent: 25,
  minRegions: 25,
  nationalRule: 'highest',
  scopeLabel: 'state and FCT units',
}), 'NIGERIA presidentialSpread mismatch: ' + JSON.stringify(config.presidentialSpread));
assert(presidentialUnitCount(config) === 37, 'NIGERIA should have 37 presidential units');
const spreadInfo = presidentialSpreadInfo(config);
assert(spreadInfo && spreadInfo.thresholdPercent === 25 && spreadInfo.minRegions === 25 && spreadInfo.totalRegions === 37,
  'NIGERIA spread info should expose 25% in 25 of 37 units');
assert(/highest number of votes/i.test(spreadInfo.conditionText) && /25%/.test(spreadInfo.conditionText)
  && /25 of 37 state and FCT units/.test(spreadInfo.conditionText),
  'NIGERIA spread condition text mismatch: ' + spreadInfo.conditionText);
assert(presidentialSpreadInfoForCountry('NIGERIA')?.conditionText === spreadInfo.conditionText,
  'spread info by country should match config info');
assert(/GRID3/.test(config.source?.source ?? '') && /INEC 2023/.test(config.source?.source ?? '')
  && /geoBoundaries NGA ADM1/.test(config.source?.source ?? ''),
  'NIGERIA source attribution should cite GRID3 geoBoundaries and INEC 2023 data');
assert(/Creative Commons Attribution 4\.0/.test(config.source?.license ?? ''), 'NIGERIA licence should be CC BY 4.0');
assert(/Supreme Court/.test(config.source?.note ?? '') && /25 of 37/.test(config.source?.note ?? '')
  && /curated game constants/.test(config.source?.note ?? '') && /not survey data/i.test(config.source?.note ?? ''),
  'NIGERIA source note should document FCT counting and curated heuristic');
assert(Array.isArray(config.districts) && config.districts.length === 37, 'NIGERIA should have 37 state/FCT districts');
assert(config.districts.some(d => d.id === 'federal-capital-territory' && d.name === 'Federal Capital Territory'),
  'NIGERIA should include the Federal Capital Territory unit');
const districtById = new Map();
let registeredTotal = 0;
for (const district of config.districts) {
  assert(!districtById.has(district.id), 'duplicate NIGERIA district id ' + district.id);
  districtById.set(district.id, district);
  assert(district.nation === 'Nigeria', district.id + ' nation should be Nigeria');
  assert(typeof district.region === 'string' && district.region.trim(), district.id + ' should have a geopolitical zone region');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' weight invalid');
  registeredTotal += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && /^[MLZ0-9.\\- ]+$/.test(district.path), district.id + ' invalid SVG path');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g).map(Number);
  assert(numbers.length >= 8 && numbers.length % 2 === 0, district.id + ' path coordinate count invalid');
  for (let i = 0; i < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path leaves the 1000x700 canvas');
  }
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700, district.id + ' label invalid');
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5 && BLOC_IDS.every(id => id in blocs), district.id + ' bloc keys mismatch');
  assert(Object.values(blocs).every(value => Number.isFinite(value) && value > 0 && value <= 1),
    district.id + ' invalid bloc share');
  assert(Math.abs(Object.values(blocs).reduce((sum, value) => sum + value, 0) - 1) < 1e-6,
    district.id + ' bloc shares should sum to 1');
}
assert(registeredTotal === 93469008 && registeredTotal === reference.national.registeredVoters,
  'NIGERIA weights should sum to INEC 2023 registered voters 93,469,008, got ' + registeredTotal);
const weightedBlocs = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const id of BLOC_IDS) weightedBlocs[id] += district.blocs[id] * district.weight;
}
for (const id of BLOC_IDS) weightedBlocs[id] /= registeredTotal;
for (const bloc of country.blocs) {
  assert(Math.abs(weightedBlocs[bloc.id] - bloc.weight) < 0.001,
    'weighted bloc ' + bloc.id + ' does not match countries.json weight');
}
// Reference-table reproduction: weights, state votes, party-to-bloc heuristic.
const referenceById = new Map(reference.states.map(state => [state.id, state]));
assert(reference.states.length === 37, 'reference should list 37 state/FCT rows');
for (const state of reference.states) {
  const district = districtById.get(state.id);
  assert(district, 'missing district for reference state ' + state.id);
  assert(district.name === state.name, state.id + ' name mismatch');
  assert(district.weight === state.registeredVoters, state.id + ' weight should match 2023 registered voters');
  const totalVotes = Object.values(state.votes2023).reduce((sum, value) => sum + value, 0);
  const expected = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const party of ['APC', 'PDP', 'LP', 'NNPP']) {
    for (const bloc of BLOC_IDS) expected[bloc] += state.votes2023[party] / totalVotes * reference.partyToBlocs[party][bloc];
  }
  const grand = Object.values(expected).reduce((sum, value) => sum + value, 0);
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(district.blocs[bloc] - expected[bloc] / grand) < 0.001,
      state.id + ' bloc ' + bloc + ' does not match 2023 heuristic');
  }
}
for (const party of ['APC', 'PDP', 'LP', 'NNPP']) {
  const total = reference.states.reduce((sum, state) => sum + state.votes2023[party], 0);
  assert(total === reference.national.majorPartyVotes2023[party], 'reference ' + party + ' national total mismatch');
}
assert(Object.values(reference.national.majorPartyVotes2023).reduce((sum, value) => sum + value, 0) === 23377466,
  'reference four-party vote total mismatch');
// Upright map checks (north is up, west is left).
const labelOf = id => districtById.get(id).label;
assert(labelOf('sokoto')[1] < labelOf('lagos')[1], 'map is upside down: Sokoto should be above Lagos');
assert(labelOf('kano')[1] < labelOf('enugu')[1], 'map is upside down: Kano should be above Enugu');
assert(labelOf('borno')[1] < labelOf('rivers')[1], 'map is upside down: Borno should be above Rivers');
assert(labelOf('lagos')[0] < labelOf('federal-capital-territory')[0], 'map is mirrored: Lagos should be west of the FCT');
assert(labelOf('federal-capital-territory')[0] < labelOf('borno')[0], 'map is mirrored: FCT should be west of Borno');

// 3. Real map projection: 37 states/FCT, anchored, local variation and reveal.
const presPartyNames = ['All Progressives Congress', "People's Democratic Party", 'Labour Party'];
const presRows = [
  { candidateId: 1, party: presPartyNames[0], leader: 'Candidate A', colour: '#16a34a', isPlayer: true, votes: 4000, percentage: 40 },
  { candidateId: 2, party: presPartyNames[1], leader: 'Candidate B', colour: '#dc2626', isPlayer: false, votes: 3500, percentage: 35 },
  { candidateId: 3, party: presPartyNames[2], leader: 'Candidate C', colour: '#eab308', isPlayer: false, votes: 2500, percentage: 25 },
];
const presBlocPercentages = {
  northern_traditionalists: { 0: 55, 1: 35, 2: 10 },
  middle_belt_communities: { 0: 30, 1: 45, 2: 25 },
  southwest_yoruba_urban: { 0: 50, 1: 20, 2: 30 },
  southeast_igbo_traders: { 0: 10, 1: 20, 2: 70 },
  niger_delta_communities: { 0: 25, 1: 40, 2: 35 },
};
const presBlocStats = country.blocs.map(bloc => ({
  blocId: bloc.id,
  blocName: bloc.id,
  week: 1,
  weight: bloc.weight,
  size: 1000,
  percentages: Object.fromEntries(presPartyNames.map((party, index) => [party, presBlocPercentages[bloc.id][index]])),
  leadingParty: presPartyNames[0],
  leadingPercentage: 55,
  turnout: 0.9,
  expectedVoters: 1000,
  actualVoters: 900,
  electorate: 1000,
}));
const projection = projectPresidentialRegions('NIGERIA', presBlocStats, presRows);
assert(projection, 'NIGERIA presidential projection should resolve over 37 states/FCT');
const projectedUnits = Object.keys(projection.leaders).sort((a, b) => a.localeCompare(b));
assert(projectedUnits.length === 37, 'NIGERIA projection should have 37 units, found ' + projectedUnits.length);
assert(projectedUnits.includes('federal-capital-territory'), 'NIGERIA projection should include the FCT');
const regionWeights = presidentialRegionWeights('NIGERIA');
assert(regionWeights && Object.keys(regionWeights).length === 37, 'NIGERIA region weights should cover 37 units');
assert(Math.abs(Object.values(regionWeights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
  'NIGERIA region weights should sum to 1');
assert(Math.abs(regionWeights['federal-capital-territory'] - 1570307 / 93469008) < 1e-9,
  'FCT weight should be its 2023 registered-voter share');
const projectedLeaders = new Set(Object.values(projection.leaders));
assert(projectedLeaders.size > 1, 'NIGERIA projection should vary by state');
for (const unit of projectedUnits) {
  const shares = projection.shares[unit];
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    unit + ' has invalid projected share');
  assert(Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) < 0.01, unit + ' shares should sum to 100');
  let bestId = presRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of presRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(projection.leaders[unit] === bestId, unit + ' leader should match its top share');
}
for (const row of presRows) {
  let aggregated = 0;
  for (const unit of projectedUnits) aggregated += regionWeights[unit] * (projection.shares[unit]?.[String(row.candidateId)] ?? 0);
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'weighted state shares for ' + row.party + ' should match national result, got ' + aggregated);
}
const mapUnits = presidentialMapUnits(config, projection);
assert(mapUnits.length === 37, 'NIGERIA map units should be 37');
assert(mapUnits.some(unit => unit.key === 'federal-capital-territory' && unit.name === 'Federal Capital Territory'),
  'map units should label the FCT');
assert(mapUnits.every((unit, index) => index === 0 || mapUnits[index - 1].name.localeCompare(unit.name) <= 0),
  'map units should be sorted by name');
for (const district of config.districts) {
  const key = presidentialMapUnitKey(district, projection, config);
  assert(key === district.id && projection.leaders[key] !== undefined, district.id + ' should map to its own state unit');
  assert(presidentialMapUnitLabel(config, key) === district.name, district.id + ' map label mismatch');
}
const unitSummary = summarizePresidentialUnits(toPresidentialResultRows(
  presRows.map(row => ({ candidate: { id: row.candidateId, name: row.leader, party: row.party, colour: row.colour, vals: [0,0,0,0,0,0,0] }, votes: row.votes, percentage: row.percentage })),
), projection);
assert(unitSummary && unitSummary.byCandidate.length === 3 && unitSummary.byCandidate.every(item => item.totalUnits === 37),
  'NIGERIA highlights should cover all candidates and 37 units');
assert(unitSummary.closest && unitSummary.biggest, 'NIGERIA highlights should include closest and most one-sided units');
const revealPlan = buildPresidentialRevealPlan(config, projection);
assert(revealPlan && revealPlan.steps.length === 37 && new Set(revealPlan.regionOrder).size === 37,
  'NIGERIA reveal plan should declare 37 units once');
assert(revealPlan.totalMs >= 10000, 'NIGERIA reveal should last at least 10 seconds');
const leads = revealPlan.steps.map(step => {
  const values = Object.values(projection.shares[step.region]).sort((a, b) => b - a);
  return values[0] - values[1];
});
assert(leads.every((lead, index) => index === 0 || leads[index - 1] >= lead - 1e-9),
  'NIGERIA reveal should declare widest leads first');
const declaredShares = presidentialDeclaredShares(projection, revealPlan.steps.slice(0, 18).map(step => step.region), regionWeights);
assert(Object.keys(declaredShares).length === 3, 'NIGERIA declared shares should track all three candidates');

// 4. Boundary fixtures for the 37-unit qualified-plurality rule.
const VALS_ZERO = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeFixtureCountry(blocs = []) {
  return {
    vals: { ...VALS_ZERO },
    pop: 120,
    scale: 1,
    hos: 'President',
    headOfGovernmentTitle: 'President',
    blocs,
  };
}
function makeCandidate(id, name, vals, colour) {
  return createCandidate(id, name, 'Party ' + name, ...vals, colour);
}
const candidateA = makeCandidate(1, 'Alpha', [0, 0, 0, 0, 0, 0, 0], '#111827');
const candidateB = makeCandidate(2, 'Beta', [100, 100, 100, 100, 100, 100, 100], '#991b1b');
const candidateC = makeCandidate(3, 'Gamma', [50, 50, 50, 50, 50, 50, 50], '#ca8a04');
function resetVotingData(countryData, seed = 1) {
  resetEngineState();
  seedRandom(seed);
  return generateVotingData(countryData);
}
// Boundary fixture over the real 37 unit ids (so the FCT is one counted unit):
// each unit gets a unique synthetic bloc so regional shares are explicit.
function buildSpreadFixture(sharesA, candidates = [candidateA, candidateB]) {
  assert(sharesA.length === 37, 'spread fixture must define 37 units');
  assert(candidates.length === 2 || candidates.length === 1, 'spread fixture supports one or two candidates');
  const districts = config.districts.map((district, index) => ({
    id: district.id,
    name: district.name,
    nation: 'Nigeria',
    weight: 1,
    blocs: { ['test_bloc_' + index]: 1 },
    path: 'M0 0Z',
    label: [0, 0],
  }));
  const blocStats = [];
  let sumA = 0;
  for (let index = 0; index < sharesA.length; index += 1) {
    const shareA = sharesA[index];
    assert(shareA >= 0 && shareA <= 100, 'fixture share out of range');
    const shareB = 100 - shareA;
    blocStats.push({
      blocId: 'test_bloc_' + index,
      blocName: 'Test bloc ' + index,
      week: 1,
      weight: 1 / 37,
      size: 100,
      percentages: candidates.length === 1
        ? { [candidates[0].party]: 100 }
        : { [candidates[0].party]: shareA, [candidates[1].party]: shareB },
      leadingParty: candidates[0].party,
      leadingPercentage: shareA,
      turnout: 0.9,
      expectedVoters: 100,
      actualVoters: 90,
      electorate: 100,
    });
    sumA += shareA;
  }
  const avgA = sumA / sharesA.length;
  const results = candidates.length === 1
    ? [{ candidate: candidates[0], votes: 1000, percentage: 100 }]
    : candidates.map((candidate, index) => ({
        candidate,
        votes: Math.round((index === 0 ? avgA : 100 - avgA) * 1000),
        percentage: index === 0 ? avgA : 100 - avgA,
      }));
  return {
    config: {
      mapKind: 'synthetic',
      presidentialUnit: 'district',
      presidentialUnitLabels: { one: 'state', many: 'states' },
      presidentialSpread: { thresholdPercent: 25, minRegions: 25, nationalRule: 'highest' },
      districts,
      groups: [],
    },
    blocStats,
    results,
  };
}
function finalizeSpreadFixture(fixture, candidates = [candidateA, candidateB]) {
  const fixtureCountry = makeFixtureCountry();
  const votingData = resetVotingData(fixtureCountry, 21);
  return finalizePresidentialElection({
    country: 'NIGERIA',
    results: fixture.results,
    blocStats: fixture.blocStats,
    votingData,
    countryData: fixtureCountry,
    candidates,
    pollNumber: 10,
    districtConfig: fixture.config,
  });
}
// Direct inclusive 25% boundary, 25 of 37 vs 24 of 37 unit count.
const spreadRule = { thresholdPercent: 25, minRegions: 25 };
function spreadStatusFor(sharesA) {
  const shares = Object.fromEntries(sharesA.map((share, index) => ['unit-' + index, { '1': share, '2': 100 - share }]));
  return presidentialSpreadStatus({ leaders: {}, shares }, 1, spreadRule);
}
assert(presidentialSpreadStatus(undefined, 1, spreadRule).met === false, 'missing regions must fail spread closed');
assert(spreadStatusFor(new Array(37).fill(25)).met === true, 'exact 25% in 37 units should meet spread');
assert(spreadStatusFor(new Array(37).fill(24.999)).met === false, '24.999% must not meet the 25% spread');
assert(spreadStatusFor([...new Array(24).fill(100), ...new Array(13).fill(25)]).qualifyingRegions === 37,
  'all 37 units at >=25 should count');
// 25 qualifying units with national plurality -> first-election win.
const shares25 = [...new Array(20).fill(100), ...new Array(5).fill(25), ...new Array(12).fill(1)];
assert(Math.abs(shares25.reduce((sum, value) => sum + value, 0) / 37 - 57.7567567568) < 1e-6,
  '25-unit boundary fixture average mismatch');
const fixture25 = buildSpreadFixture(shares25);
const result25 = finalizeSpreadFixture(fixture25);
assert(result25 && result25.system === 'plurality-spread', '25-unit fixture should finalize as plurality-spread');
assert(result25.runoff === false && result25.secondRound === undefined && result25.thirdRound === undefined,
  'national leader with 25 qualifying units should win the first election');
assert(result25.winnerId === 1, '25-unit fixture winner should be the national leader');
assert(presidentialSpreadStatus(result25.firstRound.regions, 1, spreadRule).qualifyingRegions === 25,
  '25-unit fixture should retain 25 qualifying units');
assert(Object.values(result25.firstRound.regions.shares[config.districts[20].id]).every(value => value >= 0),
  'fixture state shares should remain valid');
// 24 qualifying units with the same national plurality -> no first-election win.
const shares24 = [...new Array(19).fill(100), ...new Array(5).fill(25), ...new Array(13).fill(1)];
assert(Math.abs(shares24.reduce((sum, value) => sum + value, 0) / 37 - 55.0810810811) < 1e-6,
  '24-unit boundary fixture average mismatch');
const fixture24 = buildSpreadFixture(shares24);
const result24 = finalizeSpreadFixture(fixture24);
assert(result24 && result24.runoff === true && result24.secondRound,
  '24 qualifying units must fail the spread test and trigger a second election');
assert(presidentialSpreadStatus(result24.firstRound.regions, 1, spreadRule).qualifyingRegions === 24,
  '24-unit fixture should count 24 qualifying units');
assert(result24.finalistIds?.length === 2 && result24.finalistIds[0] === 1 && result24.finalistIds[1] === 2,
  '24-unit fixture should advance the correct finalists');
// Two candidates: exact 50% is not a majority and must go to a second election.
const fixturesForTwo = buildSpreadFixture(new Array(37).fill(50), [candidateA, candidateB]);
const resultTwo50 = finalizeSpreadFixture(fixturesForTwo, [candidateA, candidateB]);
assert(resultTwo50 && resultTwo50.runoff === true && resultTwo50.secondRound,
  'two-candidate exact 50% must not win the first election');
assert(resultTwo50.firstRound.results[0].percentage === 50, 'exact 50 fixture should preserve the 50% result');
// Two candidates: a majority plus spread wins in the first election.
const fixturesTwoWin = buildSpreadFixture(new Array(37).fill(75), [candidateA, candidateB]);
const resultTwoWin = finalizeSpreadFixture(fixturesTwoWin, [candidateA, candidateB]);
assert(resultTwoWin && resultTwoWin.runoff === false && resultTwoWin.winnerId === 1,
  'two-candidate majority with full spread should win the first election');
// Uncontested/single candidate guard.
const singleFixture = buildSpreadFixture(new Array(37).fill(100), [candidateA]);
const singleResult = finalizeSpreadFixture(singleFixture, [candidateA]);
assert(singleResult && singleResult.runoff === false && singleResult.winnerId === 1,
  'single-candidate fixture should resolve to the sole candidate');

// Second-election candidate selection helper: strict state majorities, FCT unit,
// and tie-break by total votes.
const majoritiesBreakdown = {
  leaders: { s1: 2, s2: 2, s3: 3, s4: 3, fct: 3 },
  shares: {
    s1: { '1': 25, '2': 55, '3': 20 },
    s2: { '1': 20, '2': 55, '3': 25 },
    s3: { '1': 30, '2': 20, '3': 50 },
    s4: { '1': 30, '2': 20, '3': 50 },
    fct: { '1': 25, '2': 20, '3': 55 },
  },
};
assert(presidentialStateMajorityCount(majoritiesBreakdown, 2) === 2, 'strict >50 state majorities should count 2 for Beta');
assert(presidentialStateMajorityCount(majoritiesBreakdown, 3) === 1, 'exactly 50% in a state is not a majority');
assert(presidentialStateMajorityCount(majoritiesBreakdown, 1) === 0, 'Alpha has no state majorities in the fixture');
const selectionTie = selectPresidentialSecondElectionCandidates([
  { candidateId: 1, votes: 6000, percentage: 55 },
  { candidateId: 2, votes: 2600, percentage: 24 },
  { candidateId: 3, votes: 2400, percentage: 21 },
], majoritiesBreakdown);
assert(selectionTie?.firstId === 1 && selectionTie?.secondId === 2,
  'second-election challenger should be the remaining candidate with most state majorities');
const selectionTie2 = selectPresidentialSecondElectionCandidates([
  { candidateId: 1, votes: 6000, percentage: 55 },
  { candidateId: 2, votes: 1400, percentage: 12 },
  { candidateId: 3, votes: 3600, percentage: 33 },
], {
  leaders: { s1: 2, s2: 3 },
  shares: { s1: { '2': 60, '3': 40 }, s2: { '3': 60, '2': 40 } },
});
assert(selectionTie2?.firstId === 1 && selectionTie2?.secondId === 3,
  'equal state-majority tie should go to the candidate with higher total votes');

// Synthetic 37-state fixtures for a second election that passes the spread
// test and a second election that fails it, triggering section 134(5).
function makePolarConfig(weightsA, weightsB) {
  const districts = Array.from({ length: 37 }, (_, index) => ({
    id: 'state-' + String(index + 1).padStart(2, '0'),
    name: 'State ' + String(index + 1).padStart(2, '0'),
    nation: 'Nigeria',
    weight: index < 24 ? weightsA : weightsB,
    blocs: index < 24 ? { polar_a: 1 } : { polar_b: 1 },
    path: 'M0 0Z',
    label: [0, 0],
  }));
  return {
    mapKind: 'synthetic',
    presidentialUnit: 'district',
    presidentialUnitLabels: { one: 'state', many: 'states' },
    presidentialSpread: { thresholdPercent: 25, minRegions: 25, nationalRule: 'highest' },
    districts,
    groups: [],
  };
}
function firstRoundBlocStats(candidates) {
  const [alpha, beta] = candidates;
  return ['polar_a', 'polar_b'].map(id => ({
    blocId: id,
    blocName: id,
    week: 1,
    weight: 0.5,
    size: 100,
    percentages: id === 'polar_a'
      ? { [alpha.party]: 100, [beta.party]: 0 }
      : { [alpha.party]: 0, [beta.party]: 100 },
    leadingParty: id === 'polar_a' ? alpha.party : beta.party,
    leadingPercentage: 100,
    turnout: 0.9,
    expectedVoters: 100,
    actualVoters: 90,
    electorate: 100,
  }));
}
const PASS_BLOCS = [
  { id: 'polar_a', weight: 0.5, variance: 20, center: { ...VALS_ZERO } },
  { id: 'polar_b', weight: 0.5, variance: 20, center: { ...VALS_ZERO } },
];
const PASS_COUNTRY = makeFixtureCountry(PASS_BLOCS);
const passConfig = makePolarConfig(1, 1);
const passVotingData = resetVotingData(PASS_COUNTRY, 31);
conductPoll(passVotingData, [candidateA, candidateB, candidateC], 1, PASS_COUNTRY, false);
const passFinalize = finalizePresidentialElection({
  country: 'NIGERIA',
  results: [
    { candidate: candidateA, votes: 6000, percentage: 60 },
    { candidate: candidateB, votes: 3000, percentage: 30 },
    { candidate: candidateC, votes: 1000, percentage: 10 },
  ],
  blocStats: firstRoundBlocStats([candidateA, candidateB]),
  votingData: passVotingData,
  countryData: PASS_COUNTRY,
  candidates: [candidateA, candidateB, candidateC],
  pollNumber: 10,
  districtConfig: passConfig,
});
assert(passFinalize && passFinalize.runoff === true && passFinalize.secondRound,
  'pass fixture should reach a second election');
assert(passFinalize.thirdRound === undefined, 'pass fixture should resolve in the second election');
assert(passFinalize.secondRound.results.length === 2 && passFinalize.secondRound.regions,
  'pass fixture second election should carry two candidates and 37-state regions');
assert(passFinalize.finalistIds?.[0] === 1 && passFinalize.finalistIds?.[1] === 2,
  'pass fixture should select Alpha and Beta for the second election');
const passSecondSpread = presidentialSpreadStatus(passFinalize.secondRound.regions, passFinalize.winnerId, spreadRule);
assert(passSecondSpread.met === true && passSecondSpread.qualifyingRegions >= 25,
  'second-election winner in pass fixture should meet the spread');
assert(passFinalize.secondRound.transfers?.length > 0, 'pass fixture should record second-election voter flows');
assert(passFinalize.winnerId === 1, 'pass fixture should elect Alpha in the second election');

const THIRD_BLOCS = [
  { id: 'polar_a', weight: 0.8, variance: 15, center: { ...VALS_ZERO } },
  { id: 'polar_b', weight: 0.2, variance: 15, center: { prog_cons: 100, nat_glob: 100, env_eco: 100, soc_cap: 100, pac_mil: 100, auth_ana: 100, rel_sec: 100 } },
];
const THIRD_COUNTRY = makeFixtureCountry(THIRD_BLOCS);
const thirdConfig = makePolarConfig(100, 1);
const thirdVotingData = resetVotingData(THIRD_COUNTRY, 37);
const thirdFinalize = finalizePresidentialElection({
  country: 'NIGERIA',
  results: [
    { candidate: candidateA, votes: 6000, percentage: 60 },
    { candidate: candidateB, votes: 3000, percentage: 30 },
    { candidate: candidateC, votes: 1000, percentage: 10 },
  ],
  blocStats: firstRoundBlocStats([candidateA, candidateB]),
  votingData: thirdVotingData,
  countryData: THIRD_COUNTRY,
  candidates: [candidateA, candidateB, candidateC],
  pollNumber: 10,
  districtConfig: thirdConfig,
});
assert(thirdFinalize && thirdFinalize.runoff === true && thirdFinalize.secondRound,
  'third-election fixture should reach a second election');
const thirdSecondSpread = presidentialSpreadStatus(thirdFinalize.secondRound.regions, 1, spreadRule);
assert(thirdSecondSpread.met === false,
  'third-election fixture second election should fail the 25% spread for Alpha');
assert(thirdFinalize.thirdRound?.round === 3, 'failed second election should trigger a third election');
assert(thirdFinalize.thirdRound.results.length === 2 && thirdFinalize.thirdRound.regions,
  'third election should carry both candidates and 37-state regions');
assert(thirdFinalize.thirdRound.results.some(row => row.candidateId === thirdFinalize.winnerId),
  'third-election winner should be one of the two candidates');
assert(thirdFinalize.finalistIds?.length === 2, 'third-election finalist ids should be preserved');

// 5. Withdrawals wiring: qualified plurality uses the single-round framework.
assert(presidentialWithdrawalOptionsForSystem('plurality-spread').singleRound === true,
  'plurality-spread should use single-round withdrawal options');
assert(!presidentialWithdrawalOptionsForSystem('plurality-spread').twoRound,
  'plurality-spread must not use two-round withdrawal options');
const withdrawalRoster = [candidateA, candidateB, candidateC].map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalRoster[2].party;
const lowHistory = Array.from({ length: 15 }, (_, index) => ({
  week: index + 1,
  percentages: { [withdrawalRoster[0].party]: 60, [withdrawalRoster[1].party]: 32, [lowParty]: 8 },
}));
const withdrawal = checkForPresidentialWithdrawals(
  withdrawalRoster,
  lowHistory.slice(0, 14),
  { [withdrawalRoster[0].party]: 60, [withdrawalRoster[1].party]: 32, [lowParty]: 8 },
  () => 0,
  presidentialWithdrawalOptionsForSystem('plurality-spread'),
);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty && withdrawal.notices[0].threshold === 10,
  'NIGERIA single-round withdrawal framework should withdraw a sub-10% candidate');

// 6. Save normalization, legacy defaults and continuation.
const fixtureCandidates = [candidateA, candidateB, candidateC].map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const rawSave = {
  country: 'NIGERIA',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: fixtureCandidates,
  playerCandidate: fixtureCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(thirdFinalize)),
  presidentialWithdrawals: [{
    candidateId: 3,
    party: candidateC.party,
    leader: candidateC.name,
    colour: candidateC.colour,
    week: 4,
    voteShare: 8.2,
    lowPolls: 15,
    endorsement: { candidateId: 1, party: candidateA.party, leader: candidateA.name },
  }],
};
assert(rawSave.presidential.thirdRound, 'third-election save fixture should include a third round');
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid NIGERIA presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'NIGERIA presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'NIGERIA presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'NIGERIA presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined), 'presidential saves should drop scopes');
assert(normalized.presidential?.system === 'plurality-spread', 'NIGERIA system should round-trip as plurality-spread');
assert(normalized.presidential?.runoff === true, 'NIGERIA multi-stage result should round-trip as runoff');
assert(normalized.presidential?.firstRound.regions && Object.keys(normalized.presidential.firstRound.regions.leaders).length === 37,
  'NIGERIA first-round 37-state breakdown should round-trip');
assert(normalized.presidential?.secondRound?.regions && Object.keys(normalized.presidential.secondRound.regions.leaders).length === 37,
  'NIGERIA second-election 37-state breakdown should round-trip');
assert(normalized.presidential?.thirdRound?.round === 3 && normalized.presidential.thirdRound.regions
  && Object.keys(normalized.presidential.thirdRound.regions.leaders).length === 37,
  'NIGERIA third-election breakdown should round-trip');
assert(normalized.presidential?.finalistIds?.length === 2, 'NIGERIA finalist ids should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1 && normalized.presidentialWithdrawals[0].endorsement?.candidateId === 1,
  'NIGERIA withdrawals and endorsements should round-trip');
const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
delete legacySave.presidential.thirdRound;
legacySave.presidential.runoff = false;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.presidential?.system === 'plurality-spread',
  'legacy NIGERIA presidential saves without a system should default to plurality-spread');
assert(legacyNormalized.presidential.secondRound?.regions, 'legacy NIGERIA save should keep its second-election regions');
assert(legacyNormalized.presidential.thirdRound === undefined, 'legacy NIGERIA save without a third round should stay two-stage');
const firstOnly = structuredClone(rawSave);
delete firstOnly.presidential.system;
firstOnly.presidential = {
  firstRound: result25.firstRound,
  winnerId: result25.winnerId,
  runoff: false,
};
const firstOnlyNormalized = normalizeGameState(firstOnly);
assert(firstOnlyNormalized?.presidential?.system === 'plurality-spread'
  && firstOnlyNormalized.presidential.runoff === false
  && firstOnlyNormalized.presidential.secondRound === undefined
  && firstOnlyNormalized.presidential.thirdRound === undefined,
  'first-election-only NIGERIA save should round-trip without inventing later stages');
assert(canContinuePresidentialElection(normalized), 'NIGERIA result should be continuable');
const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignTerm === 2 && continued.currentPoll === 0,
  'continuing NIGERIA presidential election should start the next pre-campaign week');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'continuing NIGERIA presidential election should clear previous result and withdrawals');
assert(continued.incumbentGovernment?.includes(fixtureCandidates[normalized.presidential.winnerId - 1].party),
  'continuing NIGERIA presidential election should install the winner as incumbent');
assert(continued.candidates.some(candidate => candidate.is_player), 'continued NIGERIA election should keep the player');
// Reveal key includes country and stage state.
const revealKey = presidentialRevealKey({ country: 'NIGERIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 12 }, thirdFinalize);
assert(revealKey.includes('NIGERIA') && revealKey.includes('runoff'), 'NIGERIA reveal key should be stable and include country/runoff state');
const revealKeyAgain = presidentialRevealKey({ country: 'NIGERIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 12 }, structuredClone(thirdFinalize));
assert(revealKey === revealKeyAgain, 'NIGERIA reveal key should be deterministic');

console.log('Nigeria presidential & map verification');
console.log('  Registration: NIGERIA qualifies and uses qualified plurality · 25% spread');
console.log('  Copy: summary/card/explainer/candidate explainer cover section 134, 25 of 37 units and second/third elections');
console.log('  Map: 37 state/FCT polygons, bounding canvas, north-up/west-left, 2023 INEC weights and five-bloc heuristic');
console.log('  Projection: 37 units, weighted anchoring to national shares, geographic variation, highlights and 37-step reveal');
console.log('  Boundaries: 25 of 37 vs 24 of 37 spread, inclusive 25% state threshold, two-candidate majority and 50% tie');
console.log('  Second/third elections: candidate selection, state majorities (strict >50%), pass fixture and third-election fallback');
console.log('  Withdrawals: qualified plurality uses single-round 10% withdrawal framework');
console.log('  Saves: 37-state first/second/third rounds, FCT, withdrawals, legacy defaults and continuation round-trip');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nigeria-verify-'));
try {
  const entry = path.join(tempDir, 'verify-nigeria-districts.ts');
  const bundle = path.join(tempDir, 'verify-nigeria-districts.mjs');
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
    env: { ...process.env, NIGERIA_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.stderr) console.error(error.stderr.toString());
  if (error?.stdout) console.error(error.stdout.toString());
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
