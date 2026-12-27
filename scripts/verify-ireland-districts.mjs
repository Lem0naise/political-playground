#!/usr/bin/env node
// Deterministic verification for Ireland's county map and standalone
// presidential campaign: explicit two-round approximation copy, STV/IRV
// disclosure, real county geometry/weights, documented 2024-election bloc
// heuristic, projection anchoring/variation, majority/runoff boundaries,
// 26-county Declaration Night reveal, withdrawals, continuation and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/ireland-2024-general.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Ireland district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/ireland-2024-general.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  availableElectionModes,
  districtSeatCount,
  electionModeLabel,
  getCountryDistricts,
  modeSummary,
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
import { continuePresidentialElection } from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const VERIFY_ROOT = process.env.IRELAND_VERIFY_ROOT;
const snapshot = JSON.parse(readFileSync(path.join(VERIFY_ROOT, 'scripts/data/ireland-2024-general.json'), 'utf8'));
const countries = JSON.parse(readFileSync(path.join(VERIFY_ROOT, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(VERIFY_ROOT, 'public/data/parties.json'), 'utf8'));
const country = countries.IRELAND;
const presets = partyCatalog.IRELAND ?? [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. Registration, real-law reference snapshot and explicit approximation copy.
assert(country, 'IRELAND country definition is missing');
assert(country.hos === 'Catherine Connolly', 'IRELAND head of state should be Catherine Connolly after the 2025 election');
assert(Array.isArray(country.blocs) && country.blocs.length === 5, 'IRELAND should keep its five country blocs');
assert(presets.length === 4, 'IRELAND party roster should contain four parties');

const BLOC_IDS = [
  'civil_war_centrists',
  'sovereigntist_republicans',
  'metropolitan_liberals',
  'rural_agri_populists',
  'neutrality_hardliners',
];
assert(JSON.stringify(country.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'IRELAND country bloc order changed');

assert(snapshot.counties.length === 26, 'Ireland reference must contain 26 counties');
assert(snapshot.counties.reduce((sum, county) => sum + county.population2022, 0) === 5149139,
  'Ireland reference 2022 county populations must total 5,149,139');
assert(snapshot.constituencies.length === 43, 'Ireland reference must contain 43 Dáil constituencies');
assert(snapshot.constituencies.reduce((sum, item) => sum + item.seats, 0) === 174,
  'Ireland reference Dáil constituencies must total 174 seats');
assert(snapshot.national.validBallots === 2202454 && snapshot.national.electorate === 3689896,
  'Ireland 2024 national totals mismatch');
const snapshotValidSum = snapshot.constituencies.reduce((sum, item) => sum + item.validBallots, 0);
assert(Math.abs(snapshotValidSum - snapshot.national.validBallots) <= 1,
  'Ireland 2024 constituency valid ballots should match the national total within one ballot');

const p2025 = snapshot.presidential2025;
assert(p2025.date === '2025-10-24' && p2025.inaugurationDate === '2025-11-11',
  '2025 presidential election dates mismatch');
assert(p2025.electorate === 3614450 && p2025.validPoll === 1442698 && p2025.spoiled === 213738,
  '2025 presidential official totals mismatch');
assert(p2025.counts[0].name.includes('Connolly') && p2025.counts[0].votes === 914143
  && p2025.counts[1].votes === 424987 && p2025.counts[2].votes === 103568,
  '2025 presidential candidate totals mismatch');

assert(supportsPresidentialCampaign('IRELAND'), 'IRELAND should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('IRELAND'), 'PRESIDENTIAL_COUNTRIES should include IRELAND');
assert(presidentialSystemForCountry('IRELAND') === 'two-round',
  'IRELAND should use two-round as an explicit STV/IRV approximation');
assert(presidentialSystemForResult(undefined, 'IRELAND') === 'two-round',
  'legacy IRELAND presidential results should default to two-round');
assert(presidentialSystemLabel('IRELAND') === 'Approx. two-round (real: STV/IRV)',
  'IRELAND system label must mark the two-round approximation');
assert(presidentialSystemLabel('two-round') === 'Two-round national vote',
  'generic two-round label should be unchanged');
assert(presidentialCampaignSummary('IRELAND') === 'Approx. two-round only · real system: STV/IRV',
  'IRELAND setup summary must mark the approximation and real STV/IRV rule');
assert(displayCountryName('IRELAND') === 'Ireland', 'displayCountryName should title-case IRELAND');

const card = presidentialCampaignCardDescription('IRELAND');
const explainer = presidentialCampaignExplainer('IRELAND');
const candidateExplainer = presidentialCandidateExplainer('IRELAND');
assert(/two-round/i.test(card) && /not accurate/i.test(card) && /single transferable vote/i.test(card)
  && /instant-runoff/i.test(card) && /seven-year/i.test(card) && /maximum two terms/i.test(card)
  && /walkover/i.test(card) && /ceremonial/i.test(card),
  'IRELAND card must flag the inaccurate two-round approximation and describe real STV/IRV');
assert(/two-round/i.test(explainer) && /not accurate/i.test(explainer)
  && /single transferable vote/i.test(explainer) && /instant-runoff/i.test(explainer)
  && /Article 12/i.test(explainer) && /seven-year/i.test(explainer) && /two terms/i.test(explainer)
  && /50% of valid votes plus one/i.test(explainer) && /walkover/i.test(explainer)
  && /35/i.test(explainer) && /20 Oireachtas/i.test(explainer) && /four local authorities/i.test(explainer)
  && /24 October 2025/i.test(explainer) && /63\\.36%/.test(explainer) && /914,143/.test(explainer)
  && /26 counties/i.test(explainer) && /do not elect the President/i.test(explainer)
  && /party’s leader/i.test(explainer) && /not simulated/i.test(explainer),
  'IRELAND campaign explainer must cover real law, 2025 result, counties and limitations');
assert(/inaccurate two-round approximation/i.test(candidateExplainer)
  && /single transferable vote/i.test(candidateExplainer) && /instant-runoff/i.test(candidateExplainer)
  && /50% of valid votes \\+ 1/i.test(candidateExplainer) && /walkover/i.test(candidateExplainer)
  && /seven-year term/i.test(candidateExplainer) && /renewable/i.test(candidateExplainer)
  && /aged 35/i.test(candidateExplainer) && /not modelled/i.test(candidateExplainer),
  'IRELAND candidate explainer must flag the approximation and candidate/term rules');
assert(presidentialSpreadInfoForCountry('IRELAND') === undefined,
  'IRELAND should not configure a presidential spread rule');

// 2. Map geometry, units, weights, source disclosure and documented blocs.
const config = getCountryDistricts('IRELAND');
assert(config, 'IRELAND is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Ireland mapKind should be admin');
assert(JSON.stringify(config.modes) === JSON.stringify(['national-pr']),
  'Ireland modes should remain [national-pr], found ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('IRELAND')) === JSON.stringify(['national-pr']),
  'availableElectionModes should be [national-pr]');
assert(!availableElectionModes('IRELAND').includes('district-pr'), 'Ireland should not offer district-pr');
assert(!availableElectionModes('IRELAND').includes('district-fptp'), 'Ireland should not offer district-fptp');
assert(config.districts.length === 26, 'Ireland map should have 26 counties, found ' + config.districts.length);
assert(Array.isArray(config.groups) && config.groups.length === 1,
  'Ireland needs one dormant schema group');
assert(config.groups[0].seats === 174 && config.groups[0].districtIds.length === 26,
  'Ireland dormant group should cover all 26 counties with 174 seats');
assert(config.presidentialUnit === 'district', 'Ireland presidentialUnit should be district');
assert(config.presidentialUnitLabels?.one === 'county' && config.presidentialUnitLabels?.many === 'counties',
  'Ireland presidentialUnitLabels should be county/counties');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /Ordnance Survey Ireland/.test(config.source?.source ?? ''),
  'Ireland source should credit geoBoundaries IRL ADM1 / Ordnance Survey Ireland');
assert(/DHLGH|2024/.test(config.source?.source ?? '') && /Census 2022|CSO/.test(config.source?.source ?? ''),
  'Ireland source should credit 2024 election results and CSO 2022 census');
assert(/CC BY 4\\.0/.test(config.source?.license ?? '') && /CC BY-SA 4\\.0/.test(config.source?.license ?? ''),
  'Ireland source licence should record CC BY 4.0 and CC BY-SA 4.0');
assert(/STV/.test(config.source?.note ?? '') && /approximation/.test(config.source?.note ?? '')
  && /not official presidential|no district parliamentary mode/i.test(config.source?.note ?? ''),
  'Ireland source note should disclose STV approximation and map purpose');

const countyById = new Map(snapshot.counties.map(county => [county.id, county]));
const districtIds = new Set();
const districtById = new Map();
for (const [index, district] of config.districts.entries()) {
  assert(!districtIds.has(district.id), 'duplicate county id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const county = countyById.get(district.id);
  assert(county, 'unexpected county ' + district.id);
  assert(district.name === county.name, district.id + ' display name mismatch');
  assert(district.nation === 'Ireland', district.id + ' should have nation Ireland');
  assert(district.weight === county.population2022,
    district.id + ': weight ' + district.weight + ' should equal 2022 population ' + county.population2022);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]),
    district.id + ' has no label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside 1000x700');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must start with M and end with Z');
  assert(district.path.length > 500, district.id + ' path is unexpectedly short');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 4 && numbers.every(Number.isFinite), district.id + ' has non-finite path coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path outside 1000x700');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must have all five positive Ireland blocs');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses unknown bloc');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-6, district.id + ' blocs sum to ' + blocSum);
  assert(district.id === snapshot.counties[index].id, 'district order should match the snapshot county order');
}

// Recompute the documented 2024 general-election bloc heuristic exactly.
const countyVotes = {};
for (const county of snapshot.counties) {
  countyVotes[county.id] = Object.fromEntries(snapshot.parties.map(party => [party, 0]));
}
for (const item of snapshot.constituencies) {
  assert(Math.abs(Object.values(item.countyAllocations).reduce((sum, value) => sum + value, 0) - 1) < 0.002,
    item.id + ' county allocations should sum to 1');
  for (const [countyId, fraction] of Object.entries(item.countyAllocations)) {
    assert(countyVotes[countyId], item.id + ' references unknown county ' + countyId);
    for (const party of snapshot.parties) {
      countyVotes[countyId][party] += item.validBallots * fraction * (item.partyShares[party] / 100);
    }
  }
}
for (const district of config.districts) {
  const votes = countyVotes[district.id];
  const ruralPool = votes.II + votes.Ind + votes.Other;
  const expected = {
    civil_war_centrists: votes.FF + votes.FG,
    sovereigntist_republicans: votes.SF + votes.Aon,
    metropolitan_liberals: votes.SD + votes.Lab + votes['PBP-S'] + votes.GP,
    rural_agri_populists: ruralPool * (2 / 3),
    neutrality_hardliners: ruralPool * (1 / 3),
  };
  const total = Object.values(expected).reduce((sum, value) => sum + value, 0);
  for (const bloc of BLOC_IDS) {
    const share = expected[bloc] / total;
    assert(Math.abs(district.blocs[bloc] - share) <= 0.0005,
      district.id + ' bloc ' + bloc + ' differs from the documented 2024 heuristic');
  }
}

const nationalBlocMix = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const bloc of BLOC_IDS) nationalBlocMix[bloc] += district.weight * district.blocs[bloc];
}
for (const bloc of BLOC_IDS) nationalBlocMix[bloc] /= 5149139;
for (const bloc of country.blocs) {
  assert(Math.abs(nationalBlocMix[bloc.id] - bloc.weight) < 0.09,
    'national bloc mix ' + bloc.id + ' should stay near country weight '
    + bloc.weight + ', found ' + nationalBlocMix[bloc.id]);
}
assert(new Set(config.districts.map(district => JSON.stringify(district.blocs))).size >= 20,
  'county profiles should preserve real geographic variation');

// North up (lower SVG y), west left (lower SVG x).
const labelOf = id => {
  const district = districtById.get(id);
  assert(district, 'missing county ' + id);
  return district.label;
};
for (const [north, south] of [
  ['donegal', 'cork'],
  ['donegal', 'kerry'],
  ['mayo', 'waterford'],
  ['louth', 'wicklow'],
  ['cavan', 'wexford'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['kerry', 'dublin'],
  ['galway', 'dublin'],
  ['mayo', 'meath'],
  ['donegal', 'louth'],
  ['clare', 'wicklow'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored: ' + west + ' should be west of ' + east);
}
assert(labelOf('donegal')[1] < labelOf('dublin')[1] && labelOf('louth')[1] < labelOf('dublin')[1],
  'Donegal and Louth should sit north of Dublin');

assert(/National vote share/i.test(electionModeLabel('IRELAND', 'national-pr')),
  'Ireland parliamentary mode should remain National vote share');
assert(/Vote share/i.test(modeSummary('IRELAND', 'national-pr')),
  'Ireland national-pr summary should remain vote share');
assert(districtSeatCount('IRELAND', 'district-pr') === 174,
  'dormant national group metadata should report 174 seats if queried');

// 3. Presidential weights, map units, projection anchoring and variation.
const weights = presidentialRegionWeights('IRELAND');
assert(weights, 'Ireland presidential county weights should resolve');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 26, 'Ireland weights should cover 26 counties, found ' + weightKeys.length);
assert(weightKeys.every(key => districtIds.has(key)), 'Ireland weights should use county ids');
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'Ireland county weights should sum to 1, got ' + weightSum);
for (const key of weightKeys) {
  const expected = countyById.get(key).population2022 / 5149139;
  assert(Math.abs(weights[key] - expected) < 1e-12,
    key + ' weight should be its share of the 5,149,139 2022 population');
}

const irishParties = presets.map(party => party.party);
const irishBlocProfiles = [
  [34, 38, 12, 9, 7],
  [22, 30, 20, 16, 12],
  [18, 19, 39, 14, 10],
  [30, 22, 14, 24, 10],
  [24, 28, 22, 12, 14],
];
const fixtureBlocStats = (country.blocs ?? []).map((bloc, index) => {
  const profile = irishBlocProfiles[index % irishBlocProfiles.length];
  const percentages = Object.fromEntries(
    irishParties.map((party, partyIndex) => [party, profile[partyIndex]]),
  );
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: irishParties[0],
    leadingPercentage: profile[0],
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function makeCandidates() {
  return presets.map((party, index) => createCandidate(
    index,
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

function sharesToPollResults(candidates, shares) {
  return shares.map((percentage, index) => ({
    candidate: candidates[index],
    votes: Math.round(percentage * 10000),
    percentage,
  }));
}

function checkBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': county breakdown is missing');
  const counties = Object.keys(breakdown.leaders);
  assert(counties.length === 26, label + ': expected 26 counties, found ' + counties.length);
  assert(new Set(counties).size === 26, label + ': county keys must be unique');
  assert(counties.every(county => districtIds.has(county)),
    label + ': every county key must match a district id');
  const profiles = new Set(counties.map(county => Object.values(breakdown.shares[county])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': county share profiles should vary');
  for (const county of counties) {
    const shares = breakdown.shares[county];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + county + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + county + ' shares sum to ' + sum);
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[county] === bestId,
      label + ': ' + county + ' leader does not match top share');
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const county of counties) {
      aggregated += (weights[county] ?? 0) * (breakdown.shares[county]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      label + ': ' + row.party + ' weighted county average ' + aggregated.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 26, label + ': map units should yield 26 counties');
  assert(units.every(unit => districtIds.has(unit.key) && unit.name === districtById.get(unit.key)?.name),
    label + ': map unit keys/names should match county districts');
  assert(units.every(unit => unit.electoralVotes === undefined),
    label + ': Irish counties are not an electoral college');
  assert(new Set(units.map(unit => unit.name)).size === 26, label + ': county names should be unique');
}

for (const district of config.districts) {
  assert(presidentialDistrictUnitKey(district, config) === district.id,
    district.id + ' should resolve to its own presidential unit');
  assert(presidentialMapUnitLabel(config, district.id) === district.name,
    district.id + ' map label mismatch');
}

const fixtureCandidates = makeCandidates();
const fixtureResults = sharesToPollResults(fixtureCandidates, [38, 27, 22, 13]);
const fixtureRows = toPresidentialResultRows(fixtureResults);
const fixtureProjection = projectPresidentialRegions('IRELAND', fixtureBlocStats, fixtureRows);
checkBreakdown('fixture projection', fixtureProjection, fixtureRows);
assert(presidentialMapUnitKey(config.districts.find(d => d.id === 'dublin'), fixtureProjection, config) === 'dublin',
  'presidentialMapUnitKey should resolve Dublin');

// 4. Finalization rule: two-round approximation exact wordings.
const majorityResults = sharesToPollResults(fixtureCandidates, [52, 24, 15, 9]);
const majorityFinal = finalizePresidentialElection({
  country: 'IRELAND',
  results: majorityResults,
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates: fixtureCandidates,
  pollNumber: 1,
});
assert(majorityFinal, 'Ireland majority fixture should finalize');
assert(majorityFinal.system === 'two-round' && majorityFinal.runoff === false,
  'Ireland majority fixture should record a first-round two-round win without runoff');
assert(!majorityFinal.secondRound, 'Ireland majority fixture should not include a second round');
assert(majorityFinal.winnerId === fixtureCandidates[0].id,
  'Ireland majority fixture should elect the over-50% candidate');
checkBreakdown('majority fixture final', majorityFinal.firstRound.regions, majorityFinal.firstRound.results);
const majoritySummary = summarizePresidentialUnits(
  majorityFinal.firstRound.results, majorityFinal.firstRound.regions);
assert(majoritySummary && majoritySummary.byCandidate.length === 4
  && majoritySummary.byCandidate.every(candidate => candidate.totalUnits === 26),
  'Ireland highlights should cover every candidate and 26 counties');
assert(majoritySummary.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 26,
  'Ireland units won should total 26');

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smallCountry = { ...country, pop: 1600, scale: 1 };
seedRandom(20251024);
resetEngineState();
const boundaryCandidates = makeCandidates();
const boundaryData = generateVotingData(smallCountry);
const boundaryFinal = finalizePresidentialElection({
  country: 'IRELAND',
  results: sharesToPollResults(boundaryCandidates, [50, 30, 12, 8]),
  blocStats: fixtureBlocStats,
  votingData: boundaryData,
  countryData: smallCountry,
  candidates: boundaryCandidates,
  pollNumber: 1,
});
assert(boundaryFinal && boundaryFinal.system === 'two-round' && boundaryFinal.runoff === true
  && !!boundaryFinal.secondRound,
  'exactly 50% in round one must not win outright in Ireland');
assert(boundaryFinal.finalistIds?.length === 2
  && boundaryFinal.finalistIds[0] === boundaryCandidates[0].id
  && boundaryFinal.finalistIds[1] === boundaryCandidates[1].id,
  'Ireland top two first-round candidates should advance to the runoff');
checkBreakdown('exact-50 first round', boundaryFinal.firstRound.regions, boundaryFinal.firstRound.results);
checkBreakdown('exact-50 second round', boundaryFinal.secondRound.regions, boundaryFinal.secondRound.results);

// 5. Seeded realistic polls: campaign projection matches final, runoffs carry
//    county breakdowns and every-voter transfers; reveal covers 26 counties.
let runoffFixture = null;
let sawRunoff = false;
for (const seed of [1, 42, 2025]) {
  seedRandom(seed);
  resetEngineState();
  const seededCandidates = makeCandidates();
  const seededData = generateVotingData(smallCountry);
  assignVoterDistricts('IRELAND', smallCountry);
  const seededPoll = conductPoll(seededData, seededCandidates, 1, smallCountry, false);
  assert(seededPoll.blocStats?.length, 'seed ' + seed + ': missing bloc statistics');
  const seededFinal = finalizePresidentialElection({
    country: 'IRELAND',
    results: seededPoll.results,
    blocStats: seededPoll.blocStats,
    votingData: seededData,
    countryData: smallCountry,
    candidates: seededCandidates,
    pollNumber: 1,
  });
  assert(seededFinal, 'seed ' + seed + ': Ireland finalize returned no result');
  assert(seededFinal.system === 'two-round', 'seed ' + seed + ': Ireland system should be two-round');
  checkBreakdown('seed ' + seed + ' round 1', seededFinal.firstRound.regions, seededFinal.firstRound.results);
  const campaignProjection = projectPresidentialRegions(
    'IRELAND',
    seededPoll.blocStats,
    toPresidentialResultRows(seededPoll.results),
  );
  assert(JSON.stringify(campaignProjection) === JSON.stringify(seededFinal.firstRound.regions),
    'seed ' + seed + ': campaign projection differs from finalized first round');
  if (!seededFinal.runoff) {
    const firstSorted = [...seededFinal.firstRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(seededFinal.winnerId === firstSorted[0].candidateId,
      'seed ' + seed + ': first-round winner should be the national vote leader');
  } else {
    sawRunoff = true;
    if (!runoffFixture) runoffFixture = seededFinal;
    assert(seededFinal.secondRound?.regions, 'seed ' + seed + ': runoff county breakdown is missing');
    checkBreakdown('seed ' + seed + ' round 2', seededFinal.secondRound.regions, seededFinal.secondRound.results);
    const transfers = seededFinal.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': runoff transfers are missing');
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === seededData[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter');
  }
}
assert(sawRunoff && runoffFixture, 'expected at least one seeded Ireland sample to reach a runoff');

const revealPlan = buildPresidentialRevealPlan(config, runoffFixture.firstRound.regions);
assert(revealPlan, 'Ireland reveal plan is missing');
assert(revealPlan.steps.length === 26 && revealPlan.regionOrder.length === 26,
  'Ireland reveal plan should declare 26 counties');
assert(new Set(revealPlan.regionOrder).size === 26, 'Ireland reveal plan counties must be unique');
assert(revealPlan.regionOrder.every(county => districtIds.has(county)),
  'Ireland reveal plan should use county ids');
assert(revealPlan.totalMs >= 10000, 'Ireland reveal plan should last at least 10 seconds');
const revealKey = presidentialRevealKey(
  { country: 'IRELAND', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  runoffFixture,
);
assert(typeof revealKey === 'string' && revealKey.includes('IRELAND'),
  'Ireland reveal key should be stable and include country');

const declaredAll = presidentialDeclaredShares(runoffFixture.firstRound.regions, revealPlan.regionOrder, weights);
for (const row of runoffFixture.firstRound.results) {
  const share = declaredAll[row.candidateId];
  assert(typeof share === 'number' && Math.abs(share - row.percentage) < 0.05,
    'Ireland declared shares should converge to the national share for ' + row.party);
}
const declaredHalf = presidentialDeclaredShares(
  runoffFixture.firstRound.regions, revealPlan.regionOrder.slice(0, 13), weights);
assert(Object.keys(declaredHalf).length > 0, 'partial Ireland declaration should report some candidate shares');

// 6. Withdrawals use the shared framework with Ireland candidates.
const withdrawalCandidates = fixtureCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[1].party;
const highParty = withdrawalCandidates[0].party;
const otherParty = withdrawalCandidates[2].party;
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: { [highParty]: 70, [lowParty]: 4, [otherParty]: 26 },
}));
const lowCurrent = { [highParty]: 70, [lowParty]: 4, [otherParty]: 26 };
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'Ireland low-polling AI candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 3
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'Ireland withdrawal should keep the protected player and remaining field');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'Ireland withdrawal endorsement should pick the closest remaining ideological ally');

// 7. Save normalization, legacy defaults and continuation.
const saveCandidates = fixtureCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const rawSave = {
  country: 'IRELAND',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-fptp' },
  districtResults: { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(runoffFixture)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[1].id,
    party: lowParty,
    leader: withdrawalCandidates[1].name,
    colour: withdrawalCandidates[1].colour,
    week: 4,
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
assert(normalized, 'valid Ireland presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'Ireland campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'Ireland presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'Ireland presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'Ireland presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'Ireland presidential system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'Ireland runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential.firstRound.regions?.leaders ?? {}).length === 26
  && Object.keys(normalized.presidential.secondRound?.regions?.leaders ?? {}).length === 26,
  'Ireland saved rounds should preserve all 26 county breakdowns');
assert(normalized.presidential.secondRound?.transfers?.length
  === runoffFixture.secondRound.transfers.length,
  'Ireland runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'Ireland presidential withdrawals and endorsement should round-trip');

const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignTerm === (normalized.campaignTerm ?? 1) + 1,
  'Ireland presidential continuation should start the next term in campaign phase');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'Ireland continuation should clear prior result and withdrawals');
assert(continued.electoralSystem?.mode === 'national-pr', 'Ireland continuation should stay national-pr');
assert(continued.incumbentGovernment?.[0]
  === normalized.candidates.find(candidate => candidate.id === normalized.presidential.winnerId)?.party,
  'Ireland continuation should record the winner as incumbent president');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy Ireland save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy Ireland presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy Ireland first-round-only save should not invent a runoff');
assert(Object.keys(legacyNormalized?.presidential?.firstRound.regions?.leaders ?? {}).length === 26,
  'legacy Ireland save should preserve county breakdowns');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'Ireland campaign-phase presidential save should normalize without a result');

console.log('  Ireland map: 26 counties, 5,149,139 census weights, documented 2024 bloc heuristic, north-up/west-left geometry');
console.log('  Registration: IRELAND presidential campaign uses two-round only as an explicit inaccurate STV/IRV approximation');
console.log('  Copy: setup summary/card, explainers and candidate explainer disclose STV/IRV, law, 2025 result and limits');
console.log('  Projection: 26-county weighted anchoring, variation, map units and candidate highlights');
console.log('  Rule/reveal: >50% wins, exact 50% runoff, 26-step Declaration Night, transfers and live convergence');
console.log('  Saves: withdrawals, county breakdowns, runoff transfers, legacy default and presidential continuation round-trip');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ireland-verify-'));
try {
  const entry = path.join(tempDir, 'verify-ireland-districts.ts');
  const bundle = path.join(tempDir, 'verify-ireland-districts.mjs');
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
    env: { ...process.env, IRELAND_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.stderr) process.stderr.write(String(error.stderr));
  if (error?.stdout) process.stdout.write(String(error.stdout));
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
