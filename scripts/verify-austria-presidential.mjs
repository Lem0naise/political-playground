#!/usr/bin/env node
// Deterministic verification for Austria's standalone presidential campaign:
// law/system registration and copy, the 9-Bundesländer map geometry/units,
// documented weights and curated bloc profiles, projection anchoring and
// variation, Declaration Night reveal, withdrawals, continuation and save
// normalization/legacy defaults.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Austria presidential verification failed: ${message}`);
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
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialDistrictUnitKey,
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
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import {
  availableElectionModes,
  getCountryDistricts,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.PRESIDENTIAL_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const reference = JSON.parse(readFileSync(path.join(root, 'scripts/data/austria-2024-nationalrat.json'), 'utf8'));
const country = countries.AUSTRIA;
const presets = partyCatalog.AUSTRIA ?? [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const BLOC_IDS = [
  'sovereigntist_blue_collar',
  'urban_progressive_liberals',
  'catholic_conservative_farmers',
  'secular_socialist_workers',
  'neutrality_loyalists',
];
const EXPECTED_STATES = {
  burgenland: { name: 'Burgenland', weight: 233738, seats: 7 },
  kaernten: { name: 'Kärnten', weight: 432330, seats: 12 },
  niederoesterreich: { name: 'Niederösterreich', weight: 1296084, seats: 37 },
  oberoesterreich: { name: 'Oberösterreich', weight: 1097771, seats: 32 },
  salzburg: { name: 'Salzburg', weight: 391220, seats: 11 },
  steiermark: { name: 'Steiermark', weight: 951115, seats: 27 },
  tirol: { name: 'Tirol', weight: 539833, seats: 16 },
  vorarlberg: { name: 'Vorarlberg', weight: 276039, seats: 8 },
  wien: { name: 'Wien', weight: 1127929, seats: 33 },
};
const PARTY_TO_BLOCS = {
  'ÖVP': [0.17, 0.12, 0.59, 0.04, 0.08],
  'SPÖ': [0.12, 0.14, 0.04, 0.61, 0.09],
  'FPÖ': [0.90, 0.00, 0.02, 0.02, 0.06],
  'GRÜNE': [0.00, 0.86, 0.00, 0.10, 0.04],
  'NEOS': [0.02, 0.80, 0.10, 0.03, 0.05],
  'BIER': [0.18, 0.48, 0.05, 0.14, 0.15],
  'MFG': [0.60, 0.05, 0.10, 0.05, 0.20],
  'BGE': [0.20, 0.30, 0.10, 0.30, 0.10],
  'LMP': [0.15, 0.35, 0.05, 0.35, 0.10],
  'GAZA': [0.35, 0.25, 0.05, 0.25, 0.10],
  'KPÖ': [0.04, 0.20, 0.00, 0.58, 0.18],
  'KEINE': [0.20, 0.25, 0.10, 0.25, 0.20],
};

assert(country, 'AUSTRIA country definition is missing');
assert(presets.length === 5, 'AUSTRIA party roster should have five parties');
assert(JSON.stringify((country.blocs ?? []).map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'AUSTRIA country blocs should match the five game blocs');

// Reference snapshot consistency (official BMI 2024 National Council and 2022
// presidential figures committed under scripts/data).
assert(reference.nationalCouncil2024.states.length === 9,
  'reference snapshot should contain 9 states');
assert(reference.nationalCouncil2024.national.registeredVoters === 6346059,
  '2024 National Council registered voters should total 6,346,059');
assert(reference.nationalCouncil2024.national.validVotes === 4882888,
  '2024 National Council valid votes should total 4,882,888');
assert(reference.presidential2022.national.validVotes === 4056729,
  '2022 presidential valid votes should total 4,056,729');
assert(reference.presidential2022.national.candidateVotes.van_der_bellen === 2299590
  && reference.presidential2022.national.candidateVotes.rosenkranz === 717097,
  '2022 presidential reference totals should match the official BMI result');
for (const state of reference.nationalCouncil2024.states) {
  const expected = EXPECTED_STATES[state.id];
  assert(expected, 'unexpected reference state ' + state.id);
  assert(state.name === expected.name, state.id + ' reference name mismatch');
  assert(state.registeredVoters === expected.weight, state.id + ' reference registered voters mismatch');
  assert(state.nationalCouncilStateSeats === expected.seats, state.id + ' reference state seats mismatch');
  assert(state.validVotes === Object.values(state.partyVotes).reduce((sum, value) => sum + value, 0),
    state.id + ' 2024 party votes should sum to valid votes');
}

// 1. Framework registration and setup copy.
assert(supportsPresidentialCampaign('AUSTRIA'), 'AUSTRIA should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('AUSTRIA'), 'PRESIDENTIAL_COUNTRIES should include AUSTRIA');
assert(presidentialSystemForCountry('AUSTRIA') === 'two-round', 'AUSTRIA should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'AUSTRIA') === 'two-round',
  'legacy AUSTRIA presidential results should default to two-round');
assert(presidentialSystemLabel('AUSTRIA') === 'Two-round national vote', 'AUSTRIA system label should be two-round');
assert(presidentialCampaignSummary('AUSTRIA') === 'Two-round national vote · 6-year term',
  'AUSTRIA setup summary should describe the two-round system and six-year term, got ' + presidentialCampaignSummary('AUSTRIA'));
assert(displayCountryName('AUSTRIA') === 'Austria', 'displayCountryName should title-case AUSTRIA');
assert(unitWordsForCountry('AUSTRIA').district.one === 'state'
  && unitWordsForCountry('AUSTRIA').district.many === 'states',
  'AUSTRIA atlas unit words should be state/states');

const card = presidentialCampaignCardDescription('AUSTRIA');
const explainer = presidentialCampaignExplainer('AUSTRIA');
const candidateExplainer = presidentialCandidateExplainer('AUSTRIA');
assert(/two-round/i.test(card) && /50%/.test(card) && /six-year/.test(card)
  && /second ballot/.test(card) && /nine states/.test(card),
  'AUSTRIA campaign card should explain the two-round rule, six-year term and state projection layer');
assert(/Austria/.test(explainer) && /equal, direct, personal, free and secret suffrage/.test(explainer)
  && /more than 50% of all valid votes/.test(explainer) && /six-year term/.test(explainer)
  && /fourth Sunday/.test(explainer) && /fifth Sunday/.test(explainer)
  && /two consecutive six-year terms/.test(explainer)
  && /Bundesländer/.test(explainer) && /Burgenland/.test(explainer) && /Wien/.test(explainer)
  && /Landeswahlkreise/.test(explainer) && /do not elect the president/.test(explainer)
  && /6,000-signature/.test(explainer) && /independent candidacies/.test(explainer)
  && /age-35/.test(explainer) && /party’s leader/i.test(explainer)
  && /not modelled/.test(explainer),
  'AUSTRIA campaign explainer should describe the constitutional rules, nine states and limitations');
assert(/party’s leader/i.test(candidateExplainer) && /two-round/i.test(candidateExplainer)
  && /more than 50%/.test(candidateExplainer) && /second ballot/.test(candidateExplainer)
  && /no running mate/i.test(candidateExplainer) && /independent candidacies/.test(candidateExplainer)
  && /6,000-signature/.test(candidateExplainer) && /age-35/.test(candidateExplainer)
  && /term-limit/.test(candidateExplainer) && /not modelled/.test(candidateExplainer),
  'AUSTRIA candidate explainer should describe voting and the candidate abstraction limits');
assert(presidentialSpreadInfoForCountry('AUSTRIA') === undefined,
  'AUSTRIA should not configure a presidential spread rule');

// 2. Map config, geometry, units, weights and curated bloc profiles.
const config = getCountryDistricts('AUSTRIA');
assert(config, 'AUSTRIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'AUSTRIA mapKind should be admin (administrative state boundaries)');
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'AUSTRIA should offer district-pr and national-pr as its parliamentary modes, found ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('AUSTRIA')) === JSON.stringify(['district-pr', 'national-pr']),
  'availableElectionModes should return [district-pr, national-pr] for AUSTRIA');
assert(config.presidentialUnit === 'district', 'AUSTRIA presidentialUnit should be district');
assert(config.presidentialUnitLabels?.one === 'state' && config.presidentialUnitLabels?.many === 'states',
  'AUSTRIA presidentialUnitLabels should be state/states');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'AUSTRIA should use the generic two-round >50% presidential rule');
assert(config.districts.length === 9, 'expected 9 AUSTRIA states, found ' + config.districts.length);
assert(config.groups.length === 9, 'expected 9 AUSTRIA metadata seat groups, found ' + config.groups.length);
assert(/geoBoundaries AUT ADM1/.test(config.source?.source ?? '')
  && /Federal Office for Metrology and Survey/.test(config.source?.source ?? '')
  && /2024 National Council/.test(config.source?.source ?? '')
  && /2022 presidential/.test(config.source?.source ?? '')
  && /BGBl\\. II Nr\\. 180\\/2023/.test(config.source?.source ?? ''),
  'AUSTRIA source should credit geoBoundaries and the BMI election references');
assert(/Creative Commons Attribution-ShareAlike 2\\.0/.test(config.source?.license ?? ''),
  'AUSTRIA source licence should record CC BY-SA 2.0');
assert(/heuristic/i.test(config.source?.note ?? '')
  && /not official bloc membership/i.test(config.source?.note ?? '')
  && /Landeswahlkreise/.test(config.source?.note ?? '')
  && /presidential/i.test(config.source?.note ?? ''),
  'AUSTRIA source note should document the bloc heuristic, presidential unit and legal basis');

const districtIds = new Set();
const districtById = new Map();
let totalWeight = 0;
let totalSeats = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const expected = EXPECTED_STATES[district.id];
  assert(expected, 'unexpected district id ' + district.id);
  assert(district.name === expected.name, district.id + ' name mismatch');
  assert(district.nation === 'Austria', district.id + ' nation should be Austria');
  assert(district.weight === expected.weight, district.id + ' weight mismatch');
  totalWeight += district.weight;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]),
    district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M')
    && district.path.endsWith('Z') && district.path.length > 1000,
    district.id + ' has invalid SVG path');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 4 && numbers.every(Number.isFinite), district.id + ' path has non-finite coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path outside 1000x700');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify(blocKeys) === JSON.stringify(BLOC_IDS),
    district.id + ' should use the five Austria blocs in order');
  assert(blocKeys.every(id => district.blocs[id] > 0 && district.blocs[id] < 1),
    district.id + ' should have positive, sub-1 shares for every bloc');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.001, district.id + ' bloc shares sum to ' + blocSum);

  // Recompute from the committed official 2024 state party votes and the
  // documented matrix to ensure the bundled profile matches the builder.
  const referenceState = reference.nationalCouncil2024.states.find(state => state.id === district.id);
  const derived = [0, 0, 0, 0, 0];
  for (const [party, votes] of Object.entries(referenceState.partyVotes)) {
    const weights = PARTY_TO_BLOCS[party];
    assert(weights && Math.abs(weights.reduce((sum, value) => sum + value, 0) - 1) < 1e-9,
      'verifier party-to-bloc matrix mismatch for ' + party);
    weights.forEach((weight, index) => { derived[index] += votes * weight; });
  }
  const derivedSum = derived.reduce((sum, value) => sum + value, 0);
  const rounded = derived.map(value => Math.round((value / derivedSum) * 10000) / 10000);
  rounded[rounded.length - 1] = Math.round((1 - rounded.slice(0, -1).reduce((sum, value) => sum + value, 0)) * 10000) / 10000;
  BLOC_IDS.forEach((bloc, index) => {
    assert(Math.abs(district.blocs[bloc] - rounded[index]) < 1e-9,
      district.id + ' ' + bloc + ' should match the 2024 heuristic derivation');
  });
}
assert(totalWeight === 6346059, 'AUSTRIA weights should total 6,346,059, found ' + totalWeight);
assert(JSON.stringify([...districtIds]) === JSON.stringify(Object.keys(EXPECTED_STATES)),
  'district order should follow the official Landeswahlkreis order');

const groupIds = new Set();
for (const group of config.groups) {
  assert(EXPECTED_STATES[group.id], 'unexpected group id ' + group.id);
  assert(!groupIds.has(group.id), 'duplicate group id ' + group.id);
  groupIds.add(group.id);
  assert(JSON.stringify(group.districtIds) === JSON.stringify([group.id]),
    group.id + ' group should cover its state');
  assert(group.seats === EXPECTED_STATES[group.id].seats, group.id + ' metadata seat count mismatch');
  assert(group.allocation === 'hare-largest-remainder', group.id + ' metadata allocation should be hare-largest-remainder');
  totalSeats += group.seats;
}
assert(totalSeats === 183, 'metadata state seat contingents should total 183, found ' + totalSeats);

// Geography orientation: west-left/north-up and real geographic ordering.
const label = id => districtById.get(id).label;
assert(label('vorarlberg')[0] < label('tirol')[0]
  && label('tirol')[0] < label('salzburg')[0]
  && label('salzburg')[0] < label('burgenland')[0],
  'map should run west-to-east from Vorarlberg/Tirol to Burgenland');
assert(label('tirol')[1] < label('kaernten')[1]
  && label('niederoesterreich')[1] < label('kaernten')[1],
  'northern states should sit above Kärnten (north-up)');

// Curated bloc geography checks and national mix vs country calibration.
const blocShare = (id, bloc) => districtById.get(id).blocs[bloc];
assert(blocShare('kaernten', 'sovereigntist_blue_collar') > blocShare('wien', 'sovereigntist_blue_collar'),
  'Kärnten should be more sovereigntist than Wien');
assert(blocShare('wien', 'urban_progressive_liberals') > blocShare('kaernten', 'urban_progressive_liberals'),
  'Wien should be more urban-progressive than Kärnten');
assert(blocShare('wien', 'secular_socialist_workers') > blocShare('tirol', 'secular_socialist_workers'),
  'Wien should be more secular-socialist than Tirol');
assert(blocShare('salzburg', 'catholic_conservative_farmers') > blocShare('wien', 'catholic_conservative_farmers'),
  'Salzburg should be more Catholic-conservative than Wien');
const nationalMix = Object.fromEntries(BLOC_IDS.map(blocId => [
  blocId,
  config.districts.reduce((sum, district) => sum + district.blocs[blocId] * district.weight, 0) / totalWeight,
]));
const countryMix = Object.fromEntries(country.blocs.map(bloc => [bloc.id, bloc.weight]));
for (const blocId of BLOC_IDS) {
  assert(Math.abs(nationalMix[blocId] - countryMix[blocId]) < 0.03,
    blocId + ' derived national mix ' + nationalMix[blocId].toFixed(4)
    + ' should stay near country weight ' + countryMix[blocId]);
}

// 3. Projection anchoring/variation, boundary fixtures and seeded polls.
const weights = presidentialRegionWeights('AUSTRIA');
assert(weights, 'AUSTRIA presidential region weights should resolve');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 9, 'AUSTRIA weights should cover 9 states, found ' + weightKeys.length);
assert(weightKeys.every(key => districtIds.has(key)), 'AUSTRIA weights should use state ids');
assert(Math.abs(weightKeys.reduce((sum, key) => sum + weights[key], 0) - 1) < 1e-9,
  'AUSTRIA presidential weights should sum to 1');
for (const key of weightKeys) {
  assert(Math.abs(weights[key] - EXPECTED_STATES[key].weight / 6346059) < 1e-12,
    key + ' presidential weight should be its share of 2024 registered voters');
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

function makeCandidates() {
  return presets.map((party, index) => createCandidate(
    index + 1,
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
}

const fixtureParties = presets.map(party => party.party);
const fixtureProfiles = [
  [14, 44, 24, 6, 12], // sovereigntist-leaning
  [10, 10, 18, 34, 28], // urban-progressive
  [40, 20, 20, 10, 10], // Catholic-conservative
  [10, 20, 48, 12, 10], // secular-socialist
  [24, 30, 18, 12, 16], // neutrality-leaning
];
const fixtureBlocStats = (country.blocs ?? []).map((bloc, index) => {
  const profile = fixtureProfiles[index % fixtureProfiles.length];
  const percentages = Object.fromEntries(
    fixtureParties.map((party, partyIndex) => [party, profile[partyIndex]]),
  );
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: fixtureParties[profile.indexOf(Math.max(...profile))],
    leadingPercentage: Math.max(...profile),
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function sharesToPollResults(candidates, shares) {
  return shares.map((percentage, index) => ({
    candidate: candidates[index],
    votes: Math.round(percentage * 10000),
    percentage,
  }));
}

function checkBreakdown(labelText, breakdown, rows) {
  assert(breakdown, labelText + ': state breakdown is missing');
  const states = Object.keys(breakdown.leaders);
  assert(states.length === 9, labelText + ': expected 9 states, found ' + states.length);
  assert(new Set(states).size === 9, labelText + ': state keys must be unique');
  assert(states.every(state => districtIds.has(state)),
    labelText + ': every state key must match a district id');
  assert(states.every(state => breakdown.shares[state]),
    labelText + ': every declared state needs shares');
  const profiles = new Set(states.map(state => Object.values(breakdown.shares[state])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, labelText + ': state share profiles should differ geographically');
  for (const state of states) {
    const shares = breakdown.shares[state];
    const values = Object.values(shares);
    assert(values.length === rows.length, labelText + ': ' + state + ' share count mismatch');
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      labelText + ': ' + state + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, labelText + ': ' + state + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[state] === bestId,
      labelText + ': ' + state + ' leader ' + breakdown.leaders[state] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const state of states) {
      aggregated += (weights[state] ?? 0) * (breakdown.shares[state]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      labelText + ': ' + row.party + ' weighted state average ' + aggregated.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 9, labelText + ': map units should yield 9 states, found ' + units.length);
  assert(units.every(unit => districtIds.has(unit.key)),
    labelText + ': map unit keys should be state ids');
  assert(units.every(unit => unit.name === districtById.get(unit.key)?.name),
    labelText + ': map unit names should be state display names');
  assert(units.every(unit => unit.electoralVotes === undefined),
    labelText + ': Austrian states are not an electoral college');
  assert(new Set(units.map(unit => unit.name)).size === 9,
    labelText + ': map unit names should be unique');
}

// Projection fixture: local bloc composition produces different state leaders
// and profiles, while the weighted average matches national shares.
const fixtureCandidates = makeCandidates();
// National shares close to the fixture bloc profiles' own mix keep the
// anchoring correction small enough for local geography to pick different
// state leaders.
const fixtureRows = fixtureCandidates.map((candidate, index) => ({
  candidateId: candidate.id,
  party: candidate.party,
  leader: candidate.name,
  colour: candidate.colour,
  isPlayer: index === 0,
  votes: [180000, 270000, 260000, 140000, 150000][index],
  percentage: [18, 27, 26, 14, 15][index],
}));
const fixtureProjection = projectPresidentialRegions('AUSTRIA', fixtureBlocStats, fixtureRows);
checkBreakdown('fixture projection', fixtureProjection, fixtureRows);
const fixtureLeaderIds = new Set(Object.values(fixtureProjection.leaders));
assert(fixtureLeaderIds.size > 1, 'fixture projection should produce more than one state leader');
const fixtureSummary = summarizePresidentialUnits(fixtureRows, fixtureProjection);
assert(fixtureSummary && fixtureSummary.byCandidate.length === 5
  && fixtureSummary.byCandidate.every(candidate => candidate.totalUnits === 9)
  && fixtureSummary.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 9,
  'Austria unit highlights should cover all 5 candidates and 9 states');

// First-round majority fixture: strictly more than 50% wins outright.
const majorityCandidates = makeCandidates();
const majorityResults = sharesToPollResults(majorityCandidates, [52, 24, 12, 7, 5]);
const majorityFinal = finalizePresidentialElection({
  country: 'AUSTRIA',
  results: majorityResults,
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates: majorityCandidates,
  pollNumber: 1,
});
assert(majorityFinal, 'Austria majority fixture should finalize');
assert(majorityFinal.system === 'two-round' && majorityFinal.runoff === false,
  'Austria majority fixture should record a first-round two-round win');
assert(!majorityFinal.secondRound, 'Austria majority fixture should not include a second round');
assert(majorityFinal.winnerId === majorityCandidates[0].id,
  'Austria majority fixture should elect the over-50% candidate');
checkBreakdown('majority fixture final', majorityFinal.firstRound.regions, majorityFinal.firstRound.results);

// Exact 50% is not enough: it goes to a runoff between the top two.
seedRandom(20280114);
resetEngineState();
const smallCountry = { ...country, pop: 1600, scale: 1 };
const fiftyCandidates = makeCandidates();
const fiftyVotingData = generateVotingData(smallCountry);
const fiftyResults = sharesToPollResults(fiftyCandidates, [50, 30, 12, 5, 3]);
const fiftyFinal = finalizePresidentialElection({
  country: 'AUSTRIA',
  results: fiftyResults,
  blocStats: fixtureBlocStats,
  votingData: fiftyVotingData,
  countryData: smallCountry,
  candidates: fiftyCandidates,
  pollNumber: 1,
});
assert(fiftyFinal && fiftyFinal.system === 'two-round' && fiftyFinal.runoff === true
  && !!fiftyFinal.secondRound,
  'exactly 50% in round one must not win outright in Austria');
assert(fiftyFinal.finalistIds?.length === 2
  && fiftyFinal.finalistIds[0] === fiftyCandidates[0].id
  && fiftyFinal.finalistIds[1] === fiftyCandidates[1].id,
  'Austria top two first-round candidates should advance to the runoff');
checkBreakdown('exact-50 first round', fiftyFinal.firstRound.regions, fiftyFinal.firstRound.results);
checkBreakdown('exact-50 second round', fiftyFinal.secondRound.regions, fiftyFinal.secondRound.results);

// Seeded full polls: campaign projection matches final snapshot; at least one
// seed reaches a runoff with a 9-state breakdown.
let sawRunoff = false;
let runoffFixture = null;
for (const seed of [1, 42, 98765]) {
  seedRandom(seed);
  resetEngineState();
  const seededCandidates = makeCandidates();
  const seededVotingData = generateVotingData(smallCountry);
  assignVoterDistricts('AUSTRIA', smallCountry);
  const seededPoll = conductPoll(seededVotingData, seededCandidates, 1, smallCountry, false);
  assert(seededPoll.blocStats?.length, 'seed ' + seed + ': Austria poll is missing bloc statistics');
  const seededFinal = finalizePresidentialElection({
    country: 'AUSTRIA',
    results: seededPoll.results,
    blocStats: seededPoll.blocStats,
    votingData: seededVotingData,
    countryData: smallCountry,
    candidates: seededCandidates,
    pollNumber: 1,
  });
  assert(seededFinal, 'seed ' + seed + ': Austria finalize returned no result');
  assert(seededFinal.system === 'two-round', 'seed ' + seed + ': Austria should record two-round');
  checkBreakdown('seed ' + seed + ' round 1', seededFinal.firstRound.regions, seededFinal.firstRound.results);
  const campaignProjection = projectPresidentialRegions(
    'AUSTRIA',
    seededPoll.blocStats,
    toPresidentialResultRows(seededPoll.results),
  );
  assert(JSON.stringify(campaignProjection) === JSON.stringify(seededFinal.firstRound.regions),
    'seed ' + seed + ': campaign projection differs from finalized first round');
  const firstSorted = [...seededFinal.firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  if (!seededFinal.runoff) {
    assert(seededFinal.winnerId === firstSorted[0].candidateId,
      'seed ' + seed + ': first-round winner should be the national vote leader');
  } else {
    sawRunoff = true;
    if (!runoffFixture) runoffFixture = seededFinal;
    assert(seededFinal.secondRound?.regions, 'seed ' + seed + ': runoff state breakdown missing');
    checkBreakdown('seed ' + seed + ' round 2', seededFinal.secondRound.regions, seededFinal.secondRound.results);
    const secondSorted = [...seededFinal.secondRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(seededFinal.winnerId === secondSorted[0].candidateId,
      'seed ' + seed + ': runoff winner should be the runoff vote leader');
    const transfers = seededFinal.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': runoff transfers missing');
    const finalists = new Set(seededFinal.finalistIds);
    const candidateIds = new Set(seededCandidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      'seed ' + seed + ': runoff transfers reference invalid candidates');
    assert(transfers.reduce((sum, entry) => sum + entry.count, 0) === seededVotingData[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter');
  }
}
assert(sawRunoff && runoffFixture, 'expected at least one seeded Austria sample to reach a runoff');

// 4. Map keys, 9-state Declaration Night reveal and live declared shares.
for (const district of config.districts) {
  assert(presidentialDistrictUnitKey(district, config) === district.id,
    district.id + ' should be its own presidential unit');
  assert(presidentialMapUnitKey(district, majorityFinal.firstRound.regions, config) === district.id,
    district.id + ' should map to its state in the presidential breakdown');
}
assert(presidentialMapUnitLabel(config, 'wien') === 'Wien',
  'Austria presidential map labels should use state names');
const majorityPlan = buildPresidentialRevealPlan(config, majorityFinal.firstRound.regions);
assert(majorityPlan && majorityPlan.steps.length === 9,
  'expected a 9-step Austria Declaration Night plan, found ' + (majorityPlan?.steps.length ?? 0));
assert(majorityPlan.regionOrder.length === 9 && new Set(majorityPlan.regionOrder).size === 9,
  'Declaration Night should declare all 9 states exactly once');
assert(majorityPlan.regionOrder.every(state => state in majorityFinal.firstRound.regions.leaders),
  'Declaration Night order should use state keys');
assert(majorityPlan.steps.every((step, index) =>
  index === 0 || step.atMs > majorityPlan.steps[index - 1].atMs),
  'Declaration Night step times should increase');
assert(majorityPlan.totalMs >= 10000 && majorityPlan.totalMs === majorityPlan.steps[8].atMs
  && majorityPlan.lastRegion === majorityPlan.steps[8].region,
  'Declaration Night should last at least 10s and end on the final state step');
const runoffPlan = buildPresidentialRevealPlan(config, runoffFixture.secondRound.regions);
assert(runoffPlan && runoffPlan.steps.length === 9
  && new Set(runoffPlan.regionOrder).size === 9,
  'Austria runoff reveal plan should have 9 state steps');
assert(presidentialRevealKey(
  { country: 'AUSTRIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  majorityFinal,
) !== presidentialRevealKey(
  { country: 'AUSTRIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  runoffFixture,
), 'Austria reveal fingerprints should distinguish results');
const declaredShares = presidentialDeclaredShares(
  runoffFixture.secondRound.regions,
  runoffPlan.regionOrder,
  weights,
);
for (const row of runoffFixture.secondRound.results) {
  assert(Math.abs((declaredShares[row.candidateId] ?? 0) - row.percentage) < 0.05,
    'Austria fully declared share for ' + row.leader + ' should converge to national runoff share');
}

// 5. Withdrawal framework with Austria candidates.
const withdrawalCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[1].party;
const lowHistory = Array.from({ length: 15 }, (_, index) => ({
  week: index + 1,
  percentages: {
    [withdrawalCandidates[0].party]: 60,
    [lowParty]: 4,
    [withdrawalCandidates[2].party]: 20,
    [withdrawalCandidates[3].party]: 8,
    [withdrawalCandidates[4].party]: 8,
  },
}));
const lowCurrent = {
  [withdrawalCandidates[0].party]: 60,
  [lowParty]: 4,
  [withdrawalCandidates[2].party]: 20,
  [withdrawalCandidates[3].party]: 8,
  [withdrawalCandidates[4].party]: 8,
};
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'Austria low-polling candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 4
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'Austria withdrawal should keep four candidates including the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'Austria withdrawal endorsement should pick the closest remaining ideological ally');

// 6. Save normalization round-trip, legacy defaults and continuation.
const saveCandidates = makeCandidates().map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const rawSave = {
  country: 'AUSTRIA',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: {
    vals: country.vals,
    pop: country.pop,
    scale: country.scale,
    headOfGovernmentTitle: country.headOfGovernmentTitle ?? 'Chancellor',
  },
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(runoffFixture)),
  presidentialWithdrawals: [{
    candidateId: saveCandidates[1].id,
    party: saveCandidates[1].party,
    leader: saveCandidates[1].name,
    colour: saveCandidates[1].colour,
    week: 4,
    voteShare: 4.2,
    lowPolls: 15,
    endorsement: {
      candidateId: saveCandidates[0].id,
      party: saveCandidates[0].party,
      leader: saveCandidates[0].name,
    },
  }],
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid AUSTRIA presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'AUSTRIA presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'AUSTRIA presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'AUSTRIA presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'AUSTRIA presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'AUSTRIA presidential system should round-trip');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'AUSTRIA runoff and finalists should round-trip');
assert(normalized.presidential?.winnerId === runoffFixture.winnerId,
  'AUSTRIA presidential winner should round-trip');
assert(Object.keys(normalized.presidential?.firstRound.regions?.leaders ?? {}).length === 9
  && Object.keys(normalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 9,
  'AUSTRIA saved rounds should preserve 9-state breakdowns');
assert(JSON.stringify(normalized.presidential?.firstRound.regions)
  === JSON.stringify(runoffFixture.firstRound.regions)
  && JSON.stringify(normalized.presidential?.secondRound?.regions)
  === JSON.stringify(runoffFixture.secondRound.regions),
  'AUSTRIA state breakdowns should survive normalization unchanged');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === saveCandidates[0].id,
  'AUSTRIA presidential withdrawals and endorsement should round-trip');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy AUSTRIA presidential save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy AUSTRIA presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false
  && legacyNormalized.presidential.secondRound === undefined,
  'legacy AUSTRIA first-round-only save should not invent a runoff');
assert(legacyNormalized?.presidential?.firstRound.regions !== undefined,
  'legacy AUSTRIA save should preserve first-round state breakdown');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'AUSTRIA campaign-phase presidential save should normalize without a result');

assert(normalized && canContinuePresidentialElection(normalized),
  'AUSTRIA finished presidential result should be continuable');
const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignTerm === 2 && continued.currentPoll === 0
  && continued.campaignType === 'presidential' && continued.electoralSystem?.mode === 'national-pr'
  && continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'AUSTRIA continuation should start the next presidential term with fresh state');
assert(continued.candidates.every(candidate => !candidate.withdrawn)
  && continued.incumbentGovernment?.includes(
    saveCandidates.find(candidate => candidate.id === runoffFixture.winnerId)?.party ?? ''),
  'AUSTRIA continuation should clear withdrawals and record the winner as incumbent president');

console.log('Austria presidential verification');
console.log('  Registration: AUSTRIA qualifies for presidential campaigns and uses the two-round system');
console.log('  Copy: direct suffrage, >50% first-round win, second ballot fourth Sunday, 6-year/two-term rule, 9 states, limits');
console.log('  Map: 9 Bundesländer from geoBoundaries AUT ADM1, 6,346,059 registered-voter weights, curated 5-bloc heuristic profiles');
console.log('  Units: 9 Bundesländer base layer for presidential (district-pr adds a 39-Regionalwahlkreis mode layer); 9 metadata seat groups (183)');
console.log('  Projection: 9-state shares sum to 100, vary geographically and anchor to national shares; >50% wins, exact 50% runoff');
console.log('  Reveal/saves: 9-step Declaration Night plan, withdrawals, continuation and presidential save round-trip/legacy defaults pass');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'austria-presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-austria-presidential.ts');
  const bundle = path.join(tempDir, 'verify-austria-presidential.mjs');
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
