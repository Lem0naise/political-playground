#!/usr/bin/env node
// Deterministic verification for Chile's standalone presidential campaign and
// its 16-region administrative map layer: law/copy mapping, schema/modes,
// real administrative geometry and weights, curated 2025 bloc profiles,
// regional projection anchored to national shares, 16-step Declaration Night
// reveal, unit highlights, two-round boundary/runoff/transfers, withdrawals
// and presidential save normalization/legacy defaults.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Chile presidential verification failed: ${message}`);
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
  availableElectionModes,
  getCountryDistricts,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.PRESIDENTIAL_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const country = countries.CHILE;
const allPresets = partyCatalog.CHILE ?? [];
assert(allPresets.length >= 5, 'CHILE expanded roster should have at least five parties');
const presets = allPresets.slice(0, 3);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(country, 'CHILE country definition is missing');
assert(presets.length === 3, 'CHILE fixture roster should have three parties');

// 1. Framework registration and setup copy.
assert(supportsPresidentialCampaign('CHILE'), 'CHILE should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('CHILE'), 'PRESIDENTIAL_COUNTRIES should include CHILE');
assert(presidentialSystemForCountry('CHILE') === 'two-round', 'CHILE should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'CHILE') === 'two-round',
  'legacy CHILE presidential results should default to two-round');
assert(presidentialSystemLabel('CHILE') === 'Two-round national vote', 'CHILE system label should be two-round');
assert(presidentialCampaignSummary('CHILE') === 'Two-round national vote',
  'CHILE setup summary should describe a two-round national vote');
assert(displayCountryName('CHILE') === 'Chile', 'displayCountryName should title-case CHILE');

const card = presidentialCampaignCardDescription('CHILE');
const explainer = presidentialCampaignExplainer('CHILE');
const candidateExplainer = presidentialCandidateExplainer('CHILE');
assert(/two-round/i.test(card) && /50%/.test(card) && /runoff/i.test(card)
  && /blank and null/i.test(card) && /fourth Sunday/i.test(card) && /16-region map/i.test(card),
  'CHILE campaign card should explain the two-round majority rule, blank/null treatment, runoff and 16-region projection layer');
assert(/Chile/.test(explainer) && /direct national vote/i.test(explainer)
  && /more than 50%/.test(explainer) && /blank and null/i.test(explainer)
  && /fourth Sunday/i.test(explainer) && /16 administrative regions/.test(explainer)
  && /local projection layer/i.test(explainer) && /not constituencies or an electoral college/i.test(explainer)
  && /anchored to the national vote/i.test(explainer) && /party’s leader/i.test(explainer)
  && /not modelled/i.test(explainer) && !/no regional map/i.test(explainer),
  'CHILE campaign explainer should describe the law, 16-region projection layer and party-leader abstraction');
assert(/party’s leader/i.test(candidateExplainer) && /two-round/i.test(candidateExplainer)
  && /more than 50%/.test(candidateExplainer) && /runoff/i.test(candidateExplainer)
  && /16 regions/.test(candidateExplainer) && /do not elect the president/i.test(candidateExplainer)
  && /running mate/i.test(candidateExplainer) && /primary/i.test(candidateExplainer)
  && /term-limit/i.test(candidateExplainer),
  'CHILE candidate explainer should describe two-round voting, the projection layer and the candidate abstraction');
assert(presidentialSpreadInfoForCountry('CHILE') === undefined,
  'CHILE should not configure a presidential spread rule');

// 2. Chile map schema, administrative geometry, weights and curated blocs.
const EXPECTED_REGIONS = [
  ['arica-y-parinacota', 'Arica y Parinacota', 244569],
  ['tarapaca', 'Tarapacá', 369806],
  ['antofagasta', 'Antofagasta', 635416],
  ['atacama', 'Atacama', 299180],
  ['coquimbo', 'Coquimbo', 832864],
  ['valparaiso', 'Valparaíso', 1896053],
  ['metropolitana-de-santiago', 'Metropolitana de Santiago', 7400741],
  ['ohiggins', "Libertador General Bernardo O'Higgins", 987228],
  ['maule', 'Maule', 1123008],
  ['nuble', 'Ñuble', 512289],
  ['biobio', 'Biobío', 1613059],
  ['la-araucania', 'La Araucanía', 1010423],
  ['los-rios', 'Los Ríos', 398230],
  ['los-lagos', 'Los Lagos', 890284],
  ['aysen', 'Aysén del General Carlos Ibáñez del Campo', 100745],
  ['magallanes', 'Magallanes y de la Antártica Chilena', 166537],
];
const EXPECTED_POPULATION_TOTAL = 18480432;
const BLOC_IDS = [
  'radical_student_left',
  'center_left_concertacion',
  'traditional_right_elite',
  'hardline_nationalist_right',
  'disenchanted_working_class',
];
const config = getCountryDistricts('CHILE');
assert(config, 'CHILE should have a bundled 16-region map config');
assert(config.mapKind === 'admin', 'CHILE mapKind should be admin');
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'CHILE modes should offer district-pr and national-pr, got ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('CHILE')) === JSON.stringify(['district-pr', 'national-pr']),
  'availableElectionModes(CHILE) should be [district-pr, national-pr]');
assert(availableElectionModes('CHILE').includes('district-pr')
  && !availableElectionModes('CHILE').includes('district-fptp'),
  'CHILE should offer district-pr but not FPTP');
assert(config.presidentialUnit === 'region', 'CHILE presidentialUnit should be region');
assert(config.presidentialUnitLabels?.one === 'region' && config.presidentialUnitLabels?.many === 'regions',
  'CHILE presidential unit labels should be region/regions');
assert(config.districts.length === 16, 'CHILE map should have 16 real administrative regions');
assert(config.groups.length === 16, 'CHILE config should have 16 metadata district groups');
assert(unitWordsForCountry('CHILE').district.one === 'region'
  && unitWordsForCountry('CHILE').district.many === 'regions',
  'CHILE Atlas/setup unit words should be region/regions');
assert(config.source?.source?.includes('geoBoundaries CHL ADM1')
  && config.source.source.includes('2024 INE Census')
  && config.source.source.includes('2025 SERVEL'),
  'CHILE source should cite geoBoundaries CHL ADM1, INE weights and SERVEL votes');
assert(config.source?.url === 'https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/',
  'CHILE source URL should be the geoBoundaries CHL ADM1 metadata page');
assert(/Creative Commons Attribution 3\.0 IGO/i.test(config.source?.license ?? ''),
  'CHILE geometry licence should record CC BY 3.0 IGO');
assert(/not constituencies or an electoral college/i.test(config.source?.note ?? '')
  && /separate 28-district district-pr mode layer/i.test(config.source?.note ?? '')
  && /Easter Island/i.test(config.source?.note ?? '')
  && /not polling/i.test(config.source?.note ?? ''),
  'CHILE base source note should record the non-electoral-college status, the 28-district mode layer, island omission and curated-heuristic limit');
assert(config.modeInfo?.['district-pr']?.label === 'Chamber of Deputies'
  && /28 multi-member electoral districts/.test(config.modeInfo?.['district-pr']?.description ?? '')
  && /D’Hondt/.test(config.modeInfo?.['district-pr']?.description ?? '')
  && /no legal vote threshold/i.test(config.modeInfo?.['district-pr']?.description ?? ''),
  'CHILE district-pr mode copy should describe the 28-district D’Hondt Chamber system');
assert(/national vote-share/.test(config.modeInfo?.['national-pr']?.description ?? '')
  && /28-district Chamber/.test(config.modeInfo?.['national-pr']?.description ?? ''),
  'CHILE national-pr mode copy should point to the separate 28-district Chamber mode');

const expectedPopulationTotal = EXPECTED_REGIONS.reduce((sum, entry) => sum + entry[2], 0);
assert(expectedPopulationTotal === EXPECTED_POPULATION_TOTAL, 'expected 2024 Census regional populations must total 18,480,432');
assert(config.districts.reduce((sum, district) => sum + district.weight, 0) === EXPECTED_POPULATION_TOTAL,
  'CHILE district weights must sum to the official 2024 Census population (18,480,432)');
assert(JSON.stringify(config.districts.map(district => district.id)) === JSON.stringify(EXPECTED_REGIONS.map(entry => entry[0])),
  'CHILE regions should follow the north-to-south administrative order');
assert(JSON.stringify(config.districts.map(district => district.name)) === JSON.stringify(EXPECTED_REGIONS.map(entry => entry[1])),
  'CHILE region names should match the official 16 regions');

const nationalBlocMix = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const [index, district] of config.districts.entries()) {
  const [expectedId, expectedName, expectedWeight] = EXPECTED_REGIONS[index];
  const group = config.groups[index];
  assert(district.id === expectedId && district.name === expectedName, 'CHILE region order mismatch at ' + expectedId);
  assert(district.nation === 'Chile', district.id + ' should have nation Chile');
  assert(district.region === expectedName, district.id + ' should key its regional unit by its official region name');
  assert(district.weight === expectedWeight, district.id + ' population weight mismatch');
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no valid label');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label outside the 1000x700 viewBox');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must start with M and end with Z');
  assert(district.path.length > 200, district.id + ' path is unexpectedly short');
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 4 && numbers.every(Number.isFinite), district.id + ' has non-finite path coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path coordinate outside the 1000x700 viewBox');
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? 0) > 0),
    district.id + ' must have all five positive CHILE blocs');
  assert(blocKeys.every(id => BLOC_IDS.includes(id)), district.id + ' uses an unknown bloc');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-6, district.id + ' blocs sum to ' + blocSum);
  for (const bloc of BLOC_IDS) nationalBlocMix[bloc] += district.weight * district.blocs[bloc];
  assert(group.id === expectedId && group.name === expectedName && group.seats === 1
    && group.districtIds.length === 1 && group.districtIds[0] === expectedId,
    district.id + ' metadata group mismatch');
}
for (const bloc of BLOC_IDS) nationalBlocMix[bloc] /= EXPECTED_POPULATION_TOTAL;
assert(JSON.stringify(country.blocs.map(bloc => bloc.id)) === JSON.stringify(BLOC_IDS),
  'CHILE builder/verifier bloc list should match countries.json');
// The curated 2025 presidential mapping should keep the country's real
// electoral geography: a hardline-right-leaning national mix, stronger
// disenchanted-working-class profile in the north, and more left support in
// the metropolitan south-central core.
assert(Math.abs(nationalBlocMix.radical_student_left - 0.133) < 0.01
  && Math.abs(nationalBlocMix.center_left_concertacion - 0.158) < 0.01
  && Math.abs(nationalBlocMix.traditional_right_elite - 0.188) < 0.01
  && Math.abs(nationalBlocMix.hardline_nationalist_right - 0.361) < 0.01
  && Math.abs(nationalBlocMix.disenchanted_working_class - 0.160) < 0.01,
  'CHILE population-weighted bloc mix should match the curated 2025 presidential heuristic, got ' + JSON.stringify(nationalBlocMix));
const regionById = new Map(config.districts.map(district => [district.id, district]));
assert(regionById.get('antofagasta').blocs.disenchanted_working_class > regionById.get('metropolitana-de-santiago').blocs.disenchanted_working_class,
  'northern Antofagasta should be more disenchanted-working-class than Metropolitana');
assert(regionById.get('metropolitana-de-santiago').blocs.radical_student_left > regionById.get('nuble').blocs.radical_student_left,
  'Metropolitana should be more radical_student_left than Ñuble');
assert(regionById.get('la-araucania').blocs.hardline_nationalist_right > regionById.get('metropolitana-de-santiago').blocs.hardline_nationalist_right,
  'La Araucanía should be more hardline_nationalist_right than Metropolitana');
// North-up orientation and a compact continental strip.
assert(regionById.get('arica-y-parinacota').label[1] < regionById.get('metropolitana-de-santiago').label[1]
  && regionById.get('metropolitana-de-santiago').label[1] < regionById.get('magallanes').label[1],
  'CHILE region labels should run north to south');
const fullPaths = config.districts.map(district => district.path).join('');
const pathNumbers = fullPaths.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
const xs = pathNumbers.filter((_, index) => index % 2 === 0);
const ys = pathNumbers.filter((_, index) => index % 2 === 1);
assert(Math.max(...xs) - Math.min(...xs) < 250 && Math.max(...ys) - Math.min(...ys) > 600,
  'CHILE should render as a tall narrow real-geometry strip north-up');

const weights = presidentialRegionWeights('CHILE');
assert(weights, 'CHILE should now have regional projection weights');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 16 && weightKeys.every(key => key === regionById.get(config.districts.find(district => district.region === key).id).region),
  'CHILE weights should cover all 16 region names');
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'CHILE regional weights should sum to 1, got ' + weightSum);
assert(Math.abs(weights['Metropolitana de Santiago'] - 7400741 / EXPECTED_POPULATION_TOTAL) < 1e-9,
  'Metropolitana weight should be its 2024 Census population share');
assert(Math.abs(weights['Magallanes y de la Antártica Chilena'] - 166537 / EXPECTED_POPULATION_TOTAL) < 1e-9,
  'Magallanes weight should be its 2024 Census population share');

// 3. Deterministic fixture projection anchored to national shares.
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

const baseCandidates = makeCandidates();
const fixturePartyNames = presets.slice(0, 3).map(party => party.party);
const fixtureRows = [
  { candidateId: 1, party: fixturePartyNames[0], leader: 'A', colour: '#1d4ed8', isPlayer: false, votes: 3600, percentage: 36 },
  { candidateId: 2, party: fixturePartyNames[1], leader: 'B', colour: '#f59e0b', isPlayer: false, votes: 3300, percentage: 33 },
  { candidateId: 3, party: fixturePartyNames[2], leader: 'C', colour: '#dc2626', isPlayer: false, votes: 3100, percentage: 31 },
];
const fixtureBlocPercentages = {
  radical_student_left: [55, 15, 30],
  center_left_concertacion: [40, 25, 35],
  traditional_right_elite: [20, 45, 35],
  hardline_nationalist_right: [10, 55, 35],
  disenchanted_working_class: [35, 30, 35],
};
const fixtureBlocStats = (country.blocs ?? []).map(bloc => {
  const [first, second, third] = fixtureBlocPercentages[bloc.id];
  const percentages = {
    [fixturePartyNames[0]]: first,
    [fixturePartyNames[1]]: second,
    [fixturePartyNames[2]]: third,
  };
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: fixturePartyNames[0],
    leadingPercentage: first,
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function checkBreakdown(label, breakdown, rows, requireMultipleLeaders = false) {
  assert(breakdown, label + ': regional breakdown is missing');
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 16, label + ': expected 16 regions, found ' + regions.length);
  const expectedNames = new Set(EXPECTED_REGIONS.map(entry => entry[1]));
  assert(regions.every(region => expectedNames.has(region)), label + ': unexpected region key');
  assert(regions.every(region => breakdown.shares[region]), label + ': every leader region needs shares');
  const leaderIds = new Set(Object.values(breakdown.leaders));
  if (requireMultipleLeaders) {
    assert(leaderIds.size > 1, label + ': expected more than one regional leader, got ' + leaderIds.size);
  }
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1))
    .join('/')));
  assert(profiles.size > 1, label + ': regional share profiles are identical across regions');
  for (const region of regions) {
    const shares = breakdown.shares[region];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + region + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + region + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[region] === bestId,
      label + ': ' + region + ' leader ' + breakdown.leaders[region] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let aggregated = 0;
    for (const region of regions) {
      aggregated += (weights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    const diff = Math.abs(aggregated - row.percentage);
    assert(diff < 0.05,
      label + ': ' + row.party + ' regional weighted average ' + aggregated.toFixed(3)
      + ' differs from national ' + row.percentage.toFixed(3));
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 16, label + ': presidentialMapUnits should return 16 regions');
  assert(units.every(unit => expectedNames.has(unit.name) && unit.key === unit.name),
    label + ': map units should be labelled with the official region names');
  for (const district of config.districts) {
    const key = presidentialMapUnitKey(district, breakdown, config);
    assert(key === district.region, label + ': district ' + district.id + ' should resolve to its region key');
    assert(presidentialMapUnitLabel(config, key) === district.region,
      label + ': district ' + district.id + ' region label mismatch');
  }
  const plan = buildPresidentialRevealPlan(config, breakdown);
  assert(plan && plan.steps.length === 16 && plan.regionOrder.length === 16,
    label + ': Declaration Night plan should have 16 steps');
  assert(plan.steps.every((step, index) => index === 0 || step.atMs > plan.steps[index - 1].atMs),
    label + ': reveal steps should advance in time');
  assert(plan.totalMs >= 10000 && plan.steps.at(-1).atMs === plan.totalMs,
    label + ': reveal should last at least 10 seconds and end on the last step');
  assert(new Set(plan.regionOrder).size === 16 && plan.regionOrder.every(region => expectedNames.has(region)),
    label + ': reveal order should cover all 16 regions');
  const orderedMargins = plan.regionOrder.map(region => {
    const shares = Object.values(breakdown.shares[region] ?? {}).filter(Number.isFinite).sort((a, b) => b - a);
    return shares.length >= 2 ? shares[0] - shares[1] : shares[0] ?? 0;
  });
  for (let index = 1; index < orderedMargins.length; index += 1) {
    assert(orderedMargins[index - 1] >= orderedMargins[index] - 1e-9,
      label + ': regions should be declared from widest lead to closest');
  }
  const summary = summarizePresidentialUnits(rows, breakdown);
  assert(summary && summary.byCandidate.length === rows.length && summary.closest && summary.biggest,
    label + ': unit highlights should cover every candidate and the closest/biggest units');
  assert(summary.byCandidate.every(candidate => candidate.totalUnits === 16),
    label + ': every candidate highlight should cover all 16 regions');
  assert(summary.byCandidate.reduce((sum, candidate) => sum + candidate.unitsWon, 0) === 16,
    label + ': unit wins across candidates should equal 16');
  const unitMargins = plan.regionOrder.map(region => {
    const ranked = rows.map(row => ({
      id: row.candidateId,
      share: breakdown.shares[region]?.[String(row.candidateId)] ?? 0,
    })).sort((a, b) => b.share - a.share || a.id - b.id);
    return { leaderId: ranked[0].id, runnerUpId: ranked[1].id, margin: ranked[0].share - ranked[1].share };
  });
  assert(Math.abs(summary.closest.margin - Math.min(...unitMargins.map(entry => entry.margin))) < 1e-9,
    label + ': closest unit highlight should carry the smallest margin');
  assert(Math.abs(summary.biggest.margin - Math.max(...unitMargins.map(entry => entry.margin))) < 1e-9,
    label + ': biggest unit highlight should carry the largest margin');
  for (const candidate of summary.byCandidate) {
    const shares = plan.regionOrder.map(region => ({
      unit: region,
      share: breakdown.shares[region]?.[String(candidate.candidateId)] ?? 0,
    }));
    const best = shares.reduce((winner, item) =>
      item.share > winner.share || (item.share === winner.share && item.unit.localeCompare(winner.unit) < 0) ? item : winner);
    assert(candidate.bestUnit && candidate.bestUnit.unit === best.unit
      && Math.abs(candidate.bestUnit.share - best.share) < 1e-9,
      label + ': best unit should be the candidate highest-share region');
    const wins = unitMargins.filter(entry => entry.leaderId === candidate.candidateId);
    assert(candidate.unitsWon === wins.length, label + ': units won should match the candidate regional leads');
  }
  const fullDeclared = presidentialDeclaredShares(breakdown, plan.regionOrder, weights);
  for (const row of rows) {
    assert(Math.abs((fullDeclared[row.candidateId] ?? 0) - row.percentage) < 0.05,
      label + ': declared shares should converge on the national percentage');
  }
  const partialDeclared = presidentialDeclaredShares(breakdown, plan.regionOrder.slice(0, 4), weights);
  assert(Object.keys(partialDeclared).length === rows.length
    && Object.values(partialDeclared).every(value => Number.isFinite(value) && value >= 0 && value <= 100),
    label + ': partial declared shares should stay valid for every candidate');
  assert(presidentialDeclaredShares(breakdown, [], weights) && Object.keys(presidentialDeclaredShares(breakdown, [], weights)).length === 0,
    label + ': zero declared regions should produce empty live shares');
  return plan;
}

const fixtureProjection = projectPresidentialRegions('CHILE', fixtureBlocStats, fixtureRows);
checkBreakdown('fixture', fixtureProjection, fixtureRows, true);
assert(presidentialDistrictUnitKey(config.districts[0], config) === config.districts[0].region,
  'presidentialDistrictUnitKey should resolve region keys for CHILE');

// 4. First-round win fixture (>50%) with a 16-region breakdown and reveal.
const firstRoundWin = finalizePresidentialElection({
  country: 'CHILE',
  results: [
    { candidate: baseCandidates[0], votes: 6000, percentage: 60 },
    { candidate: baseCandidates[1], votes: 2500, percentage: 25 },
    { candidate: baseCandidates[2], votes: 1500, percentage: 15 },
  ],
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates: baseCandidates,
  pollNumber: 1,
});
assert(firstRoundWin, 'CHILE first-round win fixture returned no result');
assert(firstRoundWin.system === 'two-round' && firstRoundWin.runoff === false,
  'a candidate over 50% should win in round one without a runoff');
assert(firstRoundWin.winnerId === baseCandidates[0].id, 'first-round winner should be the national vote leader');
assert(firstRoundWin.secondRound === undefined && firstRoundWin.finalistIds === undefined,
  'first-round win must not create second-round fields');
assert(firstRoundWin.firstRound.regions && firstRoundWin.firstRound.states === undefined,
  'CHILE first-round snapshot should carry 16 regions and no states');
const winPlan = checkBreakdown('first-round win', firstRoundWin.firstRound.regions, firstRoundWin.firstRound.results);
assert(winPlan.steps.length === 16, 'first-round win Declaration Night should have 16 steps');

// 5. Exact 50% boundary: exactly half is not a first-round majority.
resetEngineState();
seedRandom(50);
const boundaryData = generateVotingData(country);
const boundaryFinalized = finalizePresidentialElection({
  country: 'CHILE',
  results: [
    { candidate: baseCandidates[0], votes: 500, percentage: 50 },
    { candidate: baseCandidates[1], votes: 300, percentage: 30 },
    { candidate: baseCandidates[2], votes: 200, percentage: 20 },
  ],
  blocStats: fixtureBlocStats,
  votingData: boundaryData,
  countryData: country,
  candidates: baseCandidates,
  pollNumber: 1,
});
assert(boundaryFinalized && boundaryFinalized.runoff === true && boundaryFinalized.secondRound,
  'exactly 50% should not win round one; the top two should advance to a runoff');
assert(boundaryFinalized.finalistIds?.[0] === baseCandidates[0].id
  && boundaryFinalized.finalistIds?.[1] === baseCandidates[1].id,
  'the top two first-round candidates should advance to the runoff');
assert(boundaryFinalized.firstRound.regions && boundaryFinalized.firstRound.states === undefined,
  'CHILE boundary first-round snapshot should carry 16 regions');
assert(boundaryFinalized.secondRound.regions && boundaryFinalized.secondRound.states === undefined,
  'CHILE boundary runoff snapshot should carry 16 regions');
checkBreakdown('boundary first round', boundaryFinalized.firstRound.regions, [
  { candidateId: baseCandidates[0].id, party: baseCandidates[0].party, percentage: 50 },
  { candidateId: baseCandidates[1].id, party: baseCandidates[1].party, percentage: 30 },
  { candidateId: baseCandidates[2].id, party: baseCandidates[2].party, percentage: 20 },
]);
checkBreakdown('boundary runoff', boundaryFinalized.secondRound.regions, boundaryFinalized.secondRound.results);

// 6. Seeded realistic CHILE polls: regional projection, runoff, transfers,
//    reveal order, highlights and declared-share convergence.
let runoffFixture;
let sawRunoff = false;
for (const seed of [1, 42, 2025]) {
  seedRandom(seed);
  resetEngineState();
  const candidates = makeCandidates();
  const data = generateVotingData(country);
  const poll = conductPoll(data, candidates, 1, country, false);
  assert(poll.blocStats?.length, 'seed ' + seed + ': CHILE poll is missing bloc statistics');
  const rows = toPresidentialResultRows(poll.results);
  const campaignProjection = projectPresidentialRegions('CHILE', poll.blocStats, rows);
  assert(campaignProjection, 'seed ' + seed + ': CHILE campaign projection should be defined');
  checkBreakdown('seed ' + seed + ' campaign', campaignProjection, rows);
  const finalized = finalizePresidentialElection({
    country: 'CHILE',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: data,
    countryData: country,
    candidates,
    pollNumber: 1,
  });
  assert(finalized, 'seed ' + seed + ': CHILE finalize returned no result');
  assert(finalized.system === 'two-round', 'seed ' + seed + ': CHILE system should be two-round');
  const firstRound = finalized.firstRound;
  assert(firstRound.results.length === candidates.length, 'seed ' + seed + ': first-round rows missing candidates');
  const firstSum = firstRound.results.reduce((sum, row) => sum + row.percentage, 0);
  assert(Math.abs(firstSum - 100) < 0.05, 'seed ' + seed + ': first-round shares should sum to 100, got ' + firstSum);
  assert(firstRound.regions && firstRound.states === undefined,
    'seed ' + seed + ': CHILE first round should carry 16 regions and no states');
  checkBreakdown('seed ' + seed + ' first round', firstRound.regions, firstRound.results);
  assert(summarizePresidentialUnits(firstRound.results, firstRound.regions)?.byCandidate.every(candidate => candidate.totalUnits === 16),
    'seed ' + seed + ': CHILE first-round unit highlights should cover 16 regions');
  const sorted = [...firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  if (!finalized.runoff) {
    assert(finalized.winnerId === sorted[0].candidateId,
      'seed ' + seed + ': first-round winner should be the national vote leader');
    assert(sorted[0].percentage > 50, 'seed ' + seed + ': no-runoff result should exceed 50%');
  } else {
    sawRunoff = true;
    assert(finalized.secondRound, 'seed ' + seed + ': runoff result is missing secondRound');
    assert(finalized.secondRound.results.length === 2, 'seed ' + seed + ': runoff should have two finalists');
    assert(finalized.secondRound.regions && finalized.secondRound.states === undefined,
      'seed ' + seed + ': CHILE runoff should carry 16 regions and no states');
    const secondSum = finalized.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
    assert(Math.abs(secondSum - 100) < 0.05, 'seed ' + seed + ': runoff shares should sum to 100, got ' + secondSum);
    const secondSorted = [...finalized.secondRound.results].sort((a, b) =>
      b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
    assert(finalized.winnerId === secondSorted[0].candidateId,
      'seed ' + seed + ': runoff winner should be the national runoff leader');
    assert(finalized.finalistIds?.length === 2
      && finalized.finalistIds[0] === sorted[0].candidateId
      && finalized.finalistIds[1] === sorted[1].candidateId,
      'seed ' + seed + ': top two first-round candidates should be the finalists');
    const transfers = finalized.secondRound.transfers;
    assert(Array.isArray(transfers) && transfers.length > 0,
      'seed ' + seed + ': CHILE runoff transfers are missing');
    const finalists = new Set(finalized.finalistIds);
    const candidateIds = new Set(candidates.map(candidate => candidate.id));
    assert(transfers.every(entry => entry.count > 0
      && (entry.fromCandidateId === null || candidateIds.has(entry.fromCandidateId))
      && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
      'seed ' + seed + ': runoff transfers reference invalid candidates');
    const totalFlow = transfers.reduce((sum, entry) => sum + entry.count, 0);
    assert(totalFlow === data[0].length,
      'seed ' + seed + ': runoff transfers should cover every voter (got ' + totalFlow + ', expected ' + data[0].length + ')');
    const runoffPlan = checkBreakdown('seed ' + seed + ' runoff', finalized.secondRound.regions, finalized.secondRound.results);
    assert(runoffPlan.steps.length === 16, 'seed ' + seed + ': CHILE runoff reveal plan should have 16 steps');
    runoffFixture = finalized;
  }
}
assert(sawRunoff, 'expected at least one seeded CHILE sample to reach the two-round runoff');
assert(runoffFixture, 'CHILE runoff fixture is missing for save tests');

const sampleRegions = runoffFixture.firstRound.regions;
const declaredSubset = presidentialDeclaredShares(sampleRegions, ['Metropolitana de Santiago', 'Valparaíso'], weights);
assert(Object.keys(declaredSubset).length === runoffFixture.firstRound.results.length,
  'CHILE declared shares should cover every candidate once regions report');
assert(Object.values(declaredSubset).every(value => Number.isFinite(value) && value >= 0 && value <= 100),
  'CHILE declared shares should stay valid percentages');
const declaredEmpty = presidentialDeclaredShares(sampleRegions, []);
assert(Object.keys(declaredEmpty).length === 0,
  'CHILE declared shares should be empty with no declared regions');
const revealState = { country: 'CHILE', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 };
const revealKey = presidentialRevealKey(revealState, runoffFixture);
assert(typeof revealKey === 'string' && revealKey.includes('CHILE') && revealKey.includes('runoff'),
  'CHILE reveal key should be stable and include country/runoff state');

// 7. Withdrawal framework works with CHILE candidates and leaves a valid field.
const withdrawalCandidates = baseCandidates.map((candidate, index) => ({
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
const withdrawal = checkForPresidentialWithdrawals(withdrawalCandidates, lowHistory, lowCurrent, () => 0);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'CHILE low-polling minor candidate should withdraw after 15 low polls');
assert(withdrawal.candidates.length === 2
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'CHILE withdrawal should leave two candidates including the protected player');
const expectedEndorsement = pickPresidentialEndorsement(
  withdrawalCandidates[1],
  withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id),
);
assert(withdrawal.notices[0].endorsement?.candidateId === expectedEndorsement?.candidateId,
  'CHILE withdrawal endorsement should pick the closest remaining ideological ally');

// 8. Save normalization round-trip of the 16-region breakdowns and legacy defaults.
const saveCandidates = baseCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const rawSave = {
  country: 'CHILE',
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
    party: withdrawalCandidates[1].party,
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
assert(normalized, 'valid CHILE presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'CHILE presidential campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'CHILE presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'CHILE presidential save must clear district results');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'CHILE presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'CHILE presidential system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'CHILE runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential.firstRound.regions?.leaders ?? {}).length === 16
  && Object.keys(normalized.presidential.firstRound.regions?.shares ?? {}).length === 16,
  'CHILE first-round 16-region breakdown should round-trip');
assert(Object.keys(normalized.presidential.secondRound?.regions?.leaders ?? {}).length === 16
  && Object.keys(normalized.presidential.secondRound?.regions?.shares ?? {}).length === 16,
  'CHILE second-round 16-region breakdown should round-trip');
assert(JSON.stringify(normalized.presidential.firstRound.regions) === JSON.stringify(runoffFixture.firstRound.regions)
  && JSON.stringify(normalized.presidential.secondRound.regions) === JSON.stringify(runoffFixture.secondRound.regions),
  'CHILE saved regional leaders and shares should be preserved exactly');
assert(normalized.presidential.firstRound.states === undefined
  && normalized.presidential.secondRound?.states === undefined,
  'CHILE saved rounds should not invent state breakdowns');
assert(normalized.presidential.secondRound?.transfers?.length === runoffFixture.secondRound.transfers.length,
  'CHILE runoff transfers should round-trip');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'CHILE presidential withdrawals and endorsement should round-trip');

const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
delete legacySave.presidential.firstRound.regions;
delete legacySave.presidential.secondRound.regions;
legacySave.presidential.runoff = false;
delete legacySave.presidential.secondRound;
delete legacySave.presidential.finalistIds;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.campaignType === 'presidential', 'legacy CHILE presidential save should stay presidential');
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy CHILE presidential saves should default to two-round');
assert(legacyNormalized?.presidential?.runoff === false && legacyNormalized.presidential.secondRound === undefined,
  'legacy CHILE first-round-only save should not invent a runoff');
assert(legacyNormalized?.presidential?.firstRound.regions === undefined,
  'legacy CHILE save without regional data should not invent regions');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'CHILE campaign-phase presidential save should normalize without a result');

console.log('Chile presidential verification');
console.log('  Registration: CHILE qualifies for presidential campaigns and uses two-round');
console.log('  Setup copy: two-round majority, valid-vote threshold, fourth-Sunday runoff, 16-region projection layer');
console.log('  Map layer: 16 real administrative regions, admin geometry, INE 2024 populations, curated 2025 SERVEL bloc profiles');
console.log('  Modes: district-pr (28-district Chamber layer) and national-pr; base 16-region presidential layer preserved');
console.log('  Projection: 16 regions, shares sum to 100, population-weighted averages anchored to national shares');
console.log('  Reveal/highlights: 16-step Declaration Night order, declared-share convergence, 16-unit highlights');
console.log('  Threshold: >50% wins round one; exactly 50% advances the top two to a runoff');
console.log('  Seeded runoff: national winner, two finalists, 16-region rounds, runoff transfers cover every voter');
console.log('  Withdrawals: 5% framework removes a low-polling CHILE AI candidate, keeps player and minimum field, endorses ally');
console.log('  Saves: two-round system, 16-region breakdowns, runoff/transfers and withdrawals round-trip; legacy saves default to two-round');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chile-presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-chile-presidential.ts');
  const bundle = path.join(tempDir, 'verify-chile-presidential.mjs');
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
