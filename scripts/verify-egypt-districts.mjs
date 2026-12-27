#!/usr/bin/env node
// Deterministic verification for Egypt's 27-governorate map and standalone
// two-round presidential campaign: NEA 2023 governorate reference totals,
// CAPMAS weights, five-bloc heuristic profiles, map geometry/orientation,
// presidential rule/copy, projection anchoring/variation, Declaration Night
// reveal, withdrawals, continuation and save normalization round-trip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/egypt-2023.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Egypt verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/egypt-2023.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
  setEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};
import {
  availableElectionModes,
  getCountryDistricts,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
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
  presidentialUnitCount,
  projectPresidentialRegions,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.EGYPT_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const parties = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const districts = JSON.parse(readFileSync(path.join(root, 'src/data/districts.json'), 'utf8'));
const reference = JSON.parse(readFileSync(path.join(root, 'scripts/data/egypt-2023.json'), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const country = countries.EGYPT;
const presets = parties.EGYPT ?? [];
assert(country, 'EGYPT country definition is missing');
assert(Array.isArray(presets) && presets.length === 3, 'EGYPT party roster should have three parties');
assert(country.blocs?.length === 5, 'EGYPT should have five country blocs');
const blocIds = country.blocs.map(bloc => bloc.id);
const EXPECTED_BLOCS = [
  'state_security_loyalists',
  'urban_secular_modernists',
  'squeezed_working_class',
  'underground_traditionalists',
  'nile_basin_farmers',
];
assert(JSON.stringify(blocIds) === JSON.stringify(EXPECTED_BLOCS), 'EGYPT country bloc IDs changed unexpectedly');

// 1. Reference data (official NEA 2023 governorate results + CAPMAS 2026 weights).
assert(Array.isArray(reference.governorates) && reference.governorates.length === 27,
  'egypt-2023.json should contain all 27 governorates');
assert(JSON.stringify(reference.blocs) === JSON.stringify(EXPECTED_BLOCS),
  'reference bloc list must match countries.json');
const refIds = reference.governorates.map(entry => entry.id);
assert(new Set(refIds).size === 27, 'reference governorate IDs must be unique');
const refTotals = reference.governorates.reduce((totals, entry) => {
  const sum = Object.values(entry.votes).reduce((total, value) => total + value, 0);
  assert(sum === entry.valid, entry.id + ': candidate votes must sum to valid votes');
  assert(entry.turnout === entry.valid + entry.invalid, entry.id + ': turnout must equal valid + invalid');
  return {
    turnout: totals.turnout + entry.turnout,
    invalid: totals.invalid + entry.invalid,
    valid: totals.valid + entry.valid,
    sisi: totals.sisi + entry.votes.el_sisi,
    omar: totals.omar + entry.votes.omar,
    zahran: totals.zahran + entry.votes.zahran,
    yamama: totals.yamama + entry.votes.yamama,
    population: totals.population + entry.population,
  };
}, { turnout: 0, invalid: 0, valid: 0, sisi: 0, omar: 0, zahran: 0, yamama: 0, population: 0 });
assert(refTotals.turnout === 44777668 && refTotals.invalid === 489307 && refTotals.valid === 44288361,
  'reference vote totals should match official NEA national figures');
assert(refTotals.sisi === 39702451 && refTotals.omar === 1986352
  && refTotals.zahran === 1776952 && refTotals.yamama === 822606,
  'reference candidate totals should match official NEA national figures');
assert(refTotals.population === 109533500, 'reference CAPMAS population weights should total 109,533,500');

// 2. Presidential registration, system and country-specific copy/law framing.
assert(supportsPresidentialCampaign('EGYPT'), 'EGYPT should support the presidential campaign');
assert(PRESIDENTIAL_COUNTRIES.includes('EGYPT'), 'PRESIDENTIAL_COUNTRIES should include EGYPT');
assert(presidentialSystemForCountry('EGYPT') === 'two-round', 'EGYPT should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'EGYPT') === 'two-round',
  'legacy EGYPT presidential results should default to two-round');
assert(presidentialSystemLabel('EGYPT') === 'Two-round national vote', 'EGYPT system label mismatch');
assert(presidentialSpreadInfoForCountry('EGYPT') === undefined, 'EGYPT should not configure a regional spread rule');
assert(!presidentialFirstRoundInfoForCountry('EGYPT').custom
  && presidentialFirstRoundInfoForCountry('EGYPT').outrightPercent === 50,
  'EGYPT should keep the generic strict >50% first-round majority rule');
const summary = presidentialCampaignSummary('EGYPT');
assert(/Two-round national vote/.test(summary) && /27 governorates/.test(summary),
  'EGYPT summary should name the two-round vote and 27 governorates: ' + summary);
const card = presidentialCampaignCardDescription('EGYPT');
assert(/party’s leader/i.test(card) && /two-round/i.test(card) && /absolute majority/i.test(card)
  && /50%/.test(card) && /runoff/i.test(card) && /27 governorates/.test(card)
  && /projection layer/i.test(card),
  'EGYPT campaign card should explain the majority/runoff rule and governorate projection: ' + card);
const explainer = presidentialCampaignExplainer('EGYPT');
assert(/Egypt/.test(explainer) && /direct secret ballot/i.test(explainer) && /six-year term/i.test(explainer)
  && /two consecutive terms/i.test(explainer) && /more than 50%/.test(explainer)
  && /valid votes/.test(explainer) && /runoff/.test(explainer) && /seven days/.test(explainer)
  && /27 governorates/.test(explainer) && /not an electoral college/i.test(explainer)
  && /national popular vote/.test(explainer) && /party’s leader/i.test(explainer)
  && /nomination and vetting/i.test(explainer) && /state dominance/i.test(explainer)
  && /vice-presidential running mate/i.test(explainer) && /term limits/i.test(explainer)
  && /curated approximations/i.test(explainer) && /not official polling/i.test(explainer)
  && /Parliamentary seats are not used/i.test(explainer),
  'EGYPT explainer should cover law, term, runoff, map limits, curation and candidate abstraction');
const candidateExplainer = presidentialCandidateExplainer('EGYPT');
assert(/party’s leader/i.test(candidateExplainer) && /direct two-round vote/i.test(candidateExplainer)
  && /more than 50%/.test(candidateExplainer) && /runoff/.test(candidateExplainer)
  && /nomination and vetting/i.test(candidateExplainer) && /state dominance/i.test(candidateExplainer)
  && /vice-presidential running mate/i.test(candidateExplainer) && /primaries/i.test(candidateExplainer)
  && /eligibility rules/i.test(candidateExplainer) && /two-term limits/i.test(candidateExplainer),
  'EGYPT candidate explainer should describe the two-round vote and candidate abstraction');
assert(displayCountryName('EGYPT') === 'Egypt', 'displayCountryName should render EGYPT as Egypt');

// 3. Map configuration, geometry, weights and local bloc profiles.
const config = getCountryDistricts('EGYPT');
assert(config, 'EGYPT is missing from src/data/districts.json');
assert(JSON.stringify(availableElectionModes('EGYPT')) === JSON.stringify(['national-pr']),
  'EGYPT should offer national-pr (plus the separate presidential campaign type) only');
assert(config.mapKind === 'admin', 'EGYPT mapKind should be admin');
assert(config.presidentialUnit === 'district', 'EGYPT presidentialUnit should be district');
assert(JSON.stringify(config.presidentialUnitLabels) === JSON.stringify({ one: 'governorate', many: 'governorates' }),
  'EGYPT presidentialUnitLabels should be governorate/governorates');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'EGYPT map should not configure spread or custom first-round rules');
assert(typeof config.source?.source === 'string' && /geoBoundaries/.test(config.source.source)
  && /CAPMAS/.test(config.source.source) && /NEA/.test(config.source.source)
  && /2023/.test(config.source.source),
  'source attribution should credit geoBoundaries, CAPMAS and NEA 2023');
assert(/Open Data Commons Open Database License/.test(config.source?.license ?? ''),
  'source licence should record ODbL 1.0');
assert(/27 governorates/.test(config.source?.note ?? '') && /administrative/.test(config.source?.note ?? '')
  && /heuristic/i.test(config.source?.note ?? '')
  && /curated approximations/.test(config.source?.note ?? '')
  && /not official polling/i.test(config.source?.note ?? '')
  && /electoral college/i.test(config.source?.note ?? ''),
  'source note should document administrative geometry, 27 governorates, heuristic profiles and limits');
assert(config.districts.length === 27, 'EGYPT should have 27 governorate districts, found ' + config.districts.length);
assert(Array.isArray(config.groups) && config.groups.length === 1
  && config.groups[0].districtIds.length === 27,
  'EGYPT should carry one metadata group covering all 27 governorates');
assert(presidentialUnitCount(config) === 27, 'EGYPT presidential unit count should be 27');

const districtById = new Map(config.districts.map(district => [district.id, district]));
assert(districtById.size === 27, 'EGYPT district IDs must be unique');
assert(new Set(config.districts.map(district => district.name)).size === 27,
  'EGYPT district display names must be unique');
const EXPECTED_WEIGHTS = {
  cairo: 10500000,
  giza: 9900000,
  sharqia: 8200000,
  alexandria: 5700000,
  'south-sinai': 120700,
};
const totalWeight = config.districts.reduce((sum, district) => sum + district.weight, 0);
assert(totalWeight === 109533500, 'EGYPT governorate weights should sum to 109,533,500, got ' + totalWeight);
for (const [id, weight] of Object.entries(EXPECTED_WEIGHTS)) {
  assert(districtById.get(id)?.weight === weight,
    id + ' weight should be ' + weight + ', got ' + districtById.get(id)?.weight);
}
for (const district of config.districts) {
  assert(/^[a-z0-9-]+$/.test(district.id), district.id + ' has an invalid slug');
  assert(typeof district.name === 'string' && district.name.trim(), district.id + ' has no name');
  assert(district.nation === 'Egypt', district.id + ' nation should be Egypt');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === 5 && EXPECTED_BLOCS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must use all five EGYPT blocs with positive shares');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.01, district.id + ' bloc shares should sum to 1, got ' + blocSum);
  assert(typeof district.path === 'string' && district.path.startsWith('M')
    && district.path.endsWith('Z') && district.path.length > 50,
    district.id + ' has an invalid SVG path');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value) && value >= 0 && value <= 1000),
    district.id + ' has an invalid label');
  assert(district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length >= 6 && numbers.every(Number.isFinite), district.id + ' path has invalid coordinates');
  for (let index = 0; index < numbers.length; index += 2) {
    const x = numbers[index];
    const y = numbers[index + 1];
    assert(x >= -1 && x <= 1001 && y >= -1 && y <= 701,
      district.id + ' path coordinate outside canvas: ' + x + ',' + y);
  }
}
assert(new Set(config.districts.map(district => district.label.join(','))).size === 27,
  'governorate label points should be distinct');
const labelOf = id => {
  const district = districtById.get(id);
  assert(district, 'missing governorate ' + id);
  return district.label;
};
assert(labelOf('cairo')[1] < labelOf('aswan')[1], 'north-up orientation: Cairo should be above Aswan');
assert(labelOf('matrouh')[0] < labelOf('north-sinai')[0],
  'east-west orientation: Matrouh should be left of North Sinai');
assert(labelOf('new-valley')[0] < labelOf('red-sea')[0],
  'east-west orientation: New Valley should be left of Red Sea');
assert(Math.abs(labelOf('cairo')[0] - labelOf('giza')[0]) < 150
  && Math.abs(labelOf('cairo')[1] - labelOf('giza')[1]) < 150,
  'Cairo and Giza labels should sit in the Greater Cairo area');
const cairoBlocs = districtById.get('cairo').blocs;
const aswanBlocs = districtById.get('aswan').blocs;
assert(cairoBlocs.urban_secular_modernists > aswanBlocs.urban_secular_modernists
  && aswanBlocs.underground_traditionalists > cairoBlocs.underground_traditionalists
  && aswanBlocs.nile_basin_farmers > cairoBlocs.nile_basin_farmers,
  'curated local profiles should distinguish urban Cairo from rural Upper Egypt Aswan');

const weights = presidentialRegionWeights('EGYPT');
assert(weights, 'EGYPT presidential weights should resolve');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 27 && weightKeys.every(key => districtById.has(key)),
  'EGYPT presidential weights should cover all 27 governorate IDs');
assert(Math.abs(weightKeys.reduce((sum, key) => sum + weights[key], 0) - 1) < 1e-9,
  'EGYPT presidential weights should sum to 1');
assert(Math.abs(weights.cairo - 10500000 / 109533500) < 1e-12
  && Math.abs(weights['south-sinai'] - 120700 / 109533500) < 1e-12,
  'EGYPT presidential weights should follow CAPMAS governorate populations');

// 4. Seeded poll, projection anchoring/variation, highlights and finalization.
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

function checkBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': governorate breakdown is missing');
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 27, label + ': expected 27 governorates, found ' + regions.length);
  assert(regions.every(region => districtById.has(region) && breakdown.shares[region]),
    label + ': leaders and shares must cover all 27 governorates');
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': governorate share profiles should vary by local blocs');
  for (const region of regions) {
    const shares = breakdown.shares[region];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + region + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + region + ' shares sum to ' + sum);
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[region] === bestId, label + ': ' + region + ' leader mismatch');
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (weights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      label + ': weighted governorate average for ' + row.party + ' (' + aggregated.toFixed(3)
      + ') differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 27, label + ': map units should be 27 governorates');
  assert(units.every(unit => districtById.get(unit.key)?.name === unit.name),
    label + ': map units should carry governorate names');
  assert(new Set(units.map(unit => unit.name)).size === 27, label + ': governorate names must be unique');
  for (const district of config.districts) {
    assert(presidentialMapUnitKey(district, breakdown, config) === district.id,
      district.id + ' should map to its own governorate unit');
    assert(presidentialMapUnitLabel(config, district.id) === district.name,
      district.id + ' label should be its governorate name');
  }
}

seedRandom(20261227);
resetEngineState();
const candidates = makeCandidates();
const votingData = generateVotingData(country);
assignVoterDistricts('EGYPT', country);
const poll = conductPoll(
  votingData,
  candidates,
  1,
  country,
  false,
  undefined,
  undefined,
  undefined,
  config,
  { recordChoices: true },
);
assert(poll.blocStats?.length, 'EGYPT seeded poll should include bloc statistics');
const campaignRows = toPresidentialResultRows(poll.results);
const campaignProjection = projectPresidentialRegions('EGYPT', poll.blocStats, campaignRows);
checkBreakdown('campaign projection', campaignProjection, campaignRows);
const baseEngineState = getEngineState();

const oppositionId = String(candidates[1].id);
const cairoOppositionShare = campaignProjection.shares.cairo[oppositionId] ?? 0;
const aswanOppositionShare = campaignProjection.shares.aswan[oppositionId] ?? 0;
assert(Number.isFinite(cairoOppositionShare) && Number.isFinite(aswanOppositionShare)
  && Math.abs(cairoOppositionShare - aswanOppositionShare) > 0.1,
  'Cairo and Aswan projections should differ under the same national poll');
assert(cairoOppositionShare > aswanOppositionShare,
  'urban Cairo should project more opposition support than rural Upper Egypt Aswan');

const firstFinalized = finalizePresidentialElection({
  country: 'EGYPT',
  results: poll.results,
  blocStats: poll.blocStats,
  votingData: votingData.map(row => [...row]),
  countryData: country,
  candidates,
  pollNumber: 1,
});
assert(firstFinalized, 'EGYPT seeded finalize should return a result');
assert(firstFinalized.system === 'two-round', 'EGYPT result should record two-round');
checkBreakdown('seeded final first round', firstFinalized.firstRound.regions, firstFinalized.firstRound.results);
assert(JSON.stringify(firstFinalized.firstRound.regions) === JSON.stringify(campaignProjection),
  'EGYPT campaign projection should match finalized first-round breakdown');
const seededSorted = [...firstFinalized.firstRound.results].sort((a, b) =>
  b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
if (!firstFinalized.runoff) {
  assert(firstFinalized.winnerId === seededSorted[0].candidateId && seededSorted[0].percentage > 50,
    'EGYPT first-round winner should exceed 50% and lead nationally');
} else {
  assert(firstFinalized.secondRound, 'EGYPT runoff should have a second round');
  checkBreakdown('seeded runoff', firstFinalized.secondRound.regions, firstFinalized.secondRound.results);
}
const seededSummary = summarizePresidentialUnits(
  firstFinalized.firstRound.results,
  firstFinalized.firstRound.regions,
);
assert(seededSummary && seededSummary.byCandidate.length === firstFinalized.firstRound.results.length,
  'EGYPT first-round highlights should cover every candidate');
assert(seededSummary.byCandidate.every(entry => entry.totalUnits === 27),
  'EGYPT candidate highlights should cover all 27 governorates');
assert(seededSummary.byCandidate.reduce((sum, entry) => sum + entry.unitsWon, 0) === 27,
  'EGYPT governorate wins should sum to 27');
assert(seededSummary.closest && seededSummary.biggest
  && seededSummary.closest.margin <= seededSummary.biggest.margin,
  'EGYPT unit highlights should identify closest and most one-sided governorates');

// Exact majority boundary and forced runoff with voter transfers.
function restoreEngine(overrides) {
  setEngineState({
    lastChoices: overrides?.lastChoices ?? (baseEngineState.lastChoices ? [...baseEngineState.lastChoices] : null),
    initialChoices: baseEngineState.initialChoices ? [...baseEngineState.initialChoices] : null,
    voterBlocIds: baseEngineState.voterBlocIds ? [...baseEngineState.voterBlocIds] : null,
    voterBlocIntentions: baseEngineState.voterBlocIntentions ? [...baseEngineState.voterBlocIntentions] : null,
    voterBlocOrigins: baseEngineState.voterBlocOrigins ? [...baseEngineState.voterBlocOrigins] : null,
    voterDistricts: baseEngineState.voterDistricts ? [...baseEngineState.voterDistricts] : null,
    voterAttachments: baseEngineState.voterAttachments ? [...baseEngineState.voterAttachments] : null,
    openingStreaks: baseEngineState.openingStreaks ? [...baseEngineState.openingStreaks] : null,
    initialPartyNames: baseEngineState.initialPartyNames ? { ...baseEngineState.initialPartyNames } : undefined,
    highestCandidateId: baseEngineState.highestCandidateId,
  });
}
function fixtureResults(percentages, votesCount) {
  return candidates.map((candidate, index) => ({
    candidate,
    votes: Math.round((percentages[index] / 100) * votesCount),
    percentage: percentages[index],
  }));
}
restoreEngine();
const exact50 = finalizePresidentialElection({
  country: 'EGYPT',
  results: fixtureResults([50, 30, 20], 1000000),
  blocStats: poll.blocStats,
  votingData: votingData.map(row => [...row]),
  countryData: country,
  candidates,
  pollNumber: 4,
});
assert(exact50 && exact50.runoff === true && exact50.secondRound,
  'exact 50% should not win round one in EGYPT; top two should advance to a runoff');
assert(exact50.finalistIds?.[0] === candidates[0].id && exact50.finalistIds?.[1] === candidates[1].id,
  'EGYPT runoff finalists should be the top two first-round candidates');
checkBreakdown('forced runoff round 2', exact50.secondRound.regions, exact50.secondRound.results);
assert(exact50.secondRound.transfers?.length > 0, 'EGYPT runoff should record voter transfers');
const transferTotal = exact50.secondRound.transfers.reduce((sum, entry) => sum + entry.count, 0);
assert(transferTotal === votingData[0].length,
  'EGYPT runoff transfers should cover every voter, got ' + transferTotal);
const finalistSet = new Set(exact50.finalistIds);
assert(exact50.secondRound.transfers.every(entry => entry.count > 0
  && (entry.fromCandidateId === null || candidates.some(candidate => candidate.id === entry.fromCandidateId))
  && (entry.toCandidateId === null || finalistSet.has(entry.toCandidateId))),
  'EGYPT runoff transfers should reference valid candidates/finalists');
const exact50Sorted = [...exact50.secondRound.results].sort((a, b) =>
  b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
assert(exact50.winnerId === exact50Sorted[0].candidateId,
  'EGYPT runoff winner should be the national runoff vote leader');
restoreEngine();
const over50 = finalizePresidentialElection({
  country: 'EGYPT',
  results: fixtureResults([50.1, 29.9, 20], 1000000),
  blocStats: poll.blocStats,
  votingData: votingData.map(row => [...row]),
  countryData: country,
  candidates,
  pollNumber: 4,
});
assert(over50 && over50.runoff === false && over50.secondRound === undefined
  && over50.winnerId === candidates[0].id,
  'EGYPT candidate over 50% should win round one without a runoff');
checkBreakdown('first-round win', over50.firstRound.regions, over50.firstRound.results);

// 5. Declaration Night reveal plans and live declared shares.
const revealPlan = buildPresidentialRevealPlan(config, exact50.firstRound.regions);
assert(revealPlan, 'EGYPT should build a Declaration Night reveal plan');
assert(revealPlan.steps.length === 27 && revealPlan.regionOrder.length === 27,
  'EGYPT reveal should declare 27 governorates');
assert(new Set(revealPlan.regionOrder).size === 27
  && revealPlan.regionOrder.every(region => districtById.has(region)),
  'EGYPT reveal should declare each governorate exactly once');
assert(revealPlan.steps.every((step, index) => step.region === revealPlan.regionOrder[index]
  && step.atMs >= 0 && (index === 0 || step.atMs >= revealPlan.steps[index - 1].atMs)),
  'EGYPT reveal steps should be chronological');
assert(revealPlan.totalMs >= 10000 && revealPlan.lastRegion === revealPlan.regionOrder[26],
  'EGYPT reveal should last at least 10 seconds and end on its final governorate');
const runoffPlan = buildPresidentialRevealPlan(config, exact50.secondRound.regions);
assert(runoffPlan && runoffPlan.steps.length === 27, 'EGYPT runoff reveal should declare 27 governorates');
const revealKey = presidentialRevealKey(
  { country: 'EGYPT', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 },
  exact50,
);
assert(revealKey.startsWith('presidential|EGYPT|') && revealKey.includes('|runoff'),
  'EGYPT reveal key should be stable and include country/runoff state');
const allRegions = Object.keys(exact50.firstRound.regions.leaders);
assert(Object.keys(presidentialDeclaredShares(exact50.firstRound.regions, [], weights)).length === 0,
  'EGYPT declared shares should start empty');
const allDeclared = presidentialDeclaredShares(exact50.firstRound.regions, allRegions, weights);
for (const row of exact50.firstRound.results) {
  assert(Math.abs(allDeclared[row.candidateId] - row.percentage) < 0.05,
    'EGYPT fully declared governorate shares should converge for ' + row.party);
}
const runoffDeclared = presidentialDeclaredShares(
  exact50.secondRound.regions,
  Object.keys(exact50.secondRound.regions.leaders),
  weights,
);
for (const row of exact50.secondRound.results) {
  assert(Math.abs(runoffDeclared[row.candidateId] - row.percentage) < 0.05,
    'EGYPT fully declared runoff shares should converge for ' + row.party);
}

// 6. Withdrawal framework, continuation and save normalization round-trip.
const withdrawalCandidates = candidates.map((candidate, index) => ({ ...candidate, is_player: index === 0 }));
const lowParty = withdrawalCandidates[2].party;
const lowPercentages = {
  [withdrawalCandidates[0].party]: 50,
  [withdrawalCandidates[1].party]: 45,
  [lowParty]: 5,
};
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: { ...lowPercentages, [lowParty]: 4 },
}));
const withdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates,
  lowHistory,
  { ...lowPercentages, [lowParty]: 4 },
  () => 0,
);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'EGYPT low-polling AI candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 2
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'EGYPT withdrawal should leave two candidates including the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[2],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[2].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'EGYPT withdrawal endorsement should pick the closest remaining ideological ally');

const saveCandidates = candidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 1 ? { scope: ['Cairo'] } : {}),
}));
const rawSave = {
  country: 'EGYPT',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  campaignTerm: 1,
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  presidential: JSON.parse(JSON.stringify(exact50)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[2].id,
    party: withdrawalCandidates[2].party,
    leader: withdrawalCandidates[2].name,
    colour: withdrawalCandidates[2].colour,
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
const normalized = normalizeGameState(JSON.parse(JSON.stringify(rawSave)));
assert(normalized, 'valid EGYPT presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'EGYPT campaignType should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'EGYPT presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'EGYPT presidential save must clear district results');
assert(normalized.previousElection === undefined && normalized.sittingParliament === undefined,
  'EGYPT presidential save should clear parliamentary artifacts');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'EGYPT presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'EGYPT system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'EGYPT runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential?.firstRound.regions?.leaders ?? {}).length === 27
  && Object.keys(normalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 27,
  'EGYPT first- and second-round 27-governorate breakdowns should survive');
assert(JSON.stringify(normalized.presidential?.firstRound.regions) === JSON.stringify(exact50.firstRound.regions)
  && JSON.stringify(normalized.presidential?.secondRound?.regions) === JSON.stringify(exact50.secondRound.regions),
  'EGYPT governorate shares should survive unchanged');
assert(normalized.presidential?.secondRound?.transfers?.length === exact50.secondRound.transfers.length,
  'EGYPT runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === candidates[0].id,
  'EGYPT withdrawals and endorsement should round-trip');
const normalizedAgain = normalizeGameState(JSON.parse(JSON.stringify(normalized)));
assert(normalizedAgain?.campaignType === 'presidential'
  && normalizedAgain.presidential?.system === 'two-round'
  && normalizedAgain.presidential?.runoff === true
  && Object.keys(normalizedAgain.presidential?.firstRound.regions?.leaders ?? {}).length === 27,
  'EGYPT presidential save should round-trip cleanly');

const legacySave = JSON.parse(JSON.stringify(rawSave));
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy EGYPT presidential saves without system should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy EGYPT first-round-only save should not invent a runoff');

const winnerSave = JSON.parse(JSON.stringify(rawSave));
winnerSave.presidential = JSON.parse(JSON.stringify(over50));
delete winnerSave.presidentialWithdrawals;
const winnerNormalized = normalizeGameState(winnerSave);
assert(winnerNormalized?.presidential?.runoff === false
  && winnerNormalized.presidential?.system === 'two-round'
  && winnerNormalized.presidential?.secondRound === undefined
  && winnerNormalized.presidential?.finalistIds === undefined
  && Object.keys(winnerNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 27,
  'EGYPT first-round winner save should normalize without runoff fields');

const campaignSave = JSON.parse(JSON.stringify(rawSave));
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'EGYPT campaign-phase presidential save should normalize without a result');

assert(canContinuePresidentialElection(normalized),
  'EGYPT completed presidential result should allow continuation');
const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignType === 'presidential'
  && continued.currentPoll === 0 && continued.campaignTerm === 2,
  'EGYPT continuation should prepare the next presidential campaign term');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'EGYPT continuation should clear the previous result and withdrawals');
assert(continued.incumbentGovernment?.length === 1
  && continued.incumbentGovernment[0] === normalized.presidential.firstRound.results
    .find(row => row.candidateId === normalized.presidential.winnerId)?.party,
  'EGYPT continuation should record the previous winner as incumbent');
assert(continued.playerCandidate?.id === normalized.playerCandidate?.id,
  'EGYPT continuation should preserve the player candidate');

console.log('Egypt district and presidential verification');
console.log('  Map: 27 governorates, CAPMAS population 109,533,500, ODbL admin geometry, 5-bloc profiles');
console.log('  Reference: NEA 2023 valid votes 44,288,361 (Sisi 39,702,451) and turnout 44,777,668 match');
console.log('  Presidential: two-round >50% rule, copy, 27 governorate projection/reveal/highlights');
console.log('  Projection: weighted governorate aggregation anchored to national shares; local profiles vary');
console.log('  Runoff: exact-50 boundary, transfers cover every voter, 27-governorate runoff projection');
console.log('  Saves: two-round runoff/transfers/governorate rounds/withdrawals round-trip; continuation works');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'egypt-verify-'));
try {
  const entry = path.join(tempDir, 'verify-egypt-districts.ts');
  const bundle = path.join(tempDir, 'verify-egypt-districts.mjs');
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
    env: { ...process.env, EGYPT_VERIFY_ROOT: root },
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
