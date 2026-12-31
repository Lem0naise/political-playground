#!/usr/bin/env node
// Deterministic verification for Sordland's fictional lore-based presidential
// campaign and schematic seven-region map: registration/copy, map schema and
// provenance, geometry/weights/blocs, projection anchoring and variation,
// plurality results, 7-step Declaration Night reveal, withdrawals, continuation
// and save normalization/round-trip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Sordland presidential verification failed: ${message}`);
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
  presidentialSystemForCountry,
  presidentialSystemForResult,
  presidentialSystemLabel,
  presidentialUnitCount,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
  PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR,
  PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
  PRESIDENTIAL_REVEAL_MIN_MS,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import { availableElectionModes, getCountryDistricts } from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { displayCountryName } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

const root = process.env.SORDLAND_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const partyCatalog = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const districtsData = JSON.parse(readFileSync(path.join(root, 'src/data/districts.json'), 'utf8'));
const country = countries.SORDLAND;
const allPresets = partyCatalog.SORDLAND ?? [];
assert(allPresets.length === 5, 'SORDLAND expanded roster should have five parties');
const presets = allPresets.slice(0, 4);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(country, 'SORDLAND country definition is missing');
assert(Array.isArray(presets) && presets.length === 4, 'SORDLAND fixture roster should contain four parties');

const BLOC_IDS = [
  'sollist_loyalists',
  'democratic_reformers',
  'hardline_nationalists',
  'socialist_intelligentsia',
  'bludish_minority',
  'apolitical_agrarians',
];
const REGION_IDS = [
  'greater-holsord', 'nargis', 'bergia', 'gruni', 'agnland', 'gelsland', 'lorren',
];
const REGION_NAMES = {
  'greater-holsord': 'Greater Holsord',
  nargis: 'Nargis',
  bergia: 'Bergia',
  gruni: 'Gruni',
  agnland: 'Agnland',
  gelsland: 'Gelsland',
  lorren: 'Lorren',
};
const REGION_WEIGHTS = {
  'greater-holsord': 11240000,
  nargis: 5740000,
  bergia: 6960000,
  gruni: 4880000,
  agnland: 2810000,
  gelsland: 2550000,
  lorren: 2810000,
};

// 1. Framework registration, system mapping and country-specific copy.
assert(supportsPresidentialCampaign('SORDLAND'), 'SORDLAND should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('SORDLAND'), 'PRESIDENTIAL_COUNTRIES should include SORDLAND');
assert(presidentialSystemForCountry('SORDLAND') === 'plurality', 'SORDLAND should map to single-round plurality');
assert(presidentialSystemForResult(undefined, 'SORDLAND') === 'plurality',
  'legacy SORDLAND presidential results should default to plurality');
assert(presidentialSystemLabel('SORDLAND').includes('Single-round'),
  'SORDLAND system label should describe a single round');
assert(!presidentialSystemLabel('SORDLAND').includes('Two-round'),
  'SORDLAND system label must not mention two rounds');
assert(presidentialCampaignSummary('SORDLAND') === 'Single-round national vote · most votes wins · four-year term',
  'SORDLAND setup summary should describe single-round plurality and the four-year term');
assert(displayCountryName('SORDLAND') === 'Sordland', 'displayCountryName should title-case SORDLAND');

const card = presidentialCampaignCardDescription('SORDLAND');
const explainer = presidentialCampaignExplainer('SORDLAND');
const candidateExplainer = presidentialCandidateExplainer('SORDLAND');
assert(/fictional/i.test(card) && /lore-based/i.test(card) && /party’s leader/i.test(card)
  && /single nationwide vote/i.test(card) && /most votes/i.test(card) && /four-year term/i.test(card),
  'SORDLAND campaign card should label the fictional model, single nationwide vote and four-year term');
assert(/fictional/i.test(explainer) && /lore-based/i.test(explainer) && /Suzerain/.test(explainer)
  && /single nationwide round/i.test(explainer) && /no runoff/i.test(explainer)
  && /four-year term/i.test(explainer) && /250-seat Grand National Assembly/i.test(explainer)
  && /seat linkage/i.test(explainer) && /party’s leader/i.test(explainer)
  && /Vice-President\\/running mate/i.test(explainer) && /constitutional amendment/i.test(explainer)
  && /seven regions/i.test(explainer) && /do not elect the President/i.test(explainer)
  && /27 December 2026/.test(explainer),
  'SORDLAND explainer should describe the lore model, plurality, seven regions and unmodelled mechanics');
assert(/fictional/i.test(candidateExplainer) && /lore-based/i.test(candidateExplainer)
  && /party’s leader/i.test(candidateExplainer) && /single round/i.test(candidateExplainer)
  && /four-year term/i.test(candidateExplainer) && /Vice-President\\/running mate/i.test(candidateExplainer)
  && /constitutional amendment/i.test(candidateExplainer) && /seat linkage/i.test(candidateExplainer),
  'SORDLAND candidate explainer should describe the leader-as-candidate abstraction and unmodelled mechanics');
assert(presidentialSystemForResult({ system: 'plurality' }, 'FRANCE') === 'plurality',
  'other countries keep saved systems');
assert(presidentialSystemForCountry('MEXICO') === 'plurality' && presidentialSystemForCountry('FRANCE') === 'two-round'
  && presidentialSystemForCountry('USA') === 'electoral-college',
  'existing presidential countries must keep their systems');

// 2. Map schema, provenance, modes, weights, blocs and schematic geometry.
assert(Object.keys(districtsData.countries).length >= 30,
  'districts.json should preserve existing maps and add SORDLAND');
const config = getCountryDistricts('SORDLAND');
assert(config, 'SORDLAND is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'SORDLAND should use the admin mapKind required for the map layer');
assert(Array.isArray(config.modes) && config.modes.length === 1 && config.modes[0] === 'national-pr',
  'SORDLAND should offer only national-pr in parliamentary mode; the map is for presidential projection');
assert(getCountryDistricts('FRANCE')?.districts.length === 577
  && getCountryDistricts('BRAZIL')?.districts.length === 27
  && getCountryDistricts('USA')?.districts.length === 51,
  'existing country maps must remain intact');
assert(Array.isArray(config.modes) && config.modes.includes('national-pr')
  && !config.modes.includes('district-fptp') && !config.modes.includes('district-pr'),
  'SORDLAND should not offer unmodelled GNA district modes');
assert(availableElectionModes('SORDLAND').join(',') === 'national-pr',
  'availableElectionModes should return national-pr for SORDLAND');

assert(config.presidentialUnit === 'district', 'SORDLAND should key presidential units by district');
assert(config.presidentialUnitLabels?.one === 'region' && config.presidentialUnitLabels?.many === 'regions',
  'SORDLAND presidential unit labels should be region/regions');
assert(Array.isArray(config.districts) && config.districts.length === 7,
  'SORDLAND should have seven region districts, found ' + config.districts?.length);
assert(Array.isArray(config.groups) && config.groups.length === 1
  && config.groups[0].id === 'grand-national-assembly' && config.groups[0].seats === 250
  && config.groups[0].districtIds.length === 7
  && config.groups[0].districtIds.every(id => REGION_IDS.includes(id)),
  'SORDLAND should carry one 250-seat GNA metadata group covering all seven regions');

const source = config.source ?? {};
assert(/schematic/i.test(source.source ?? '') && /lore/i.test(source.source ?? '')
  && /Suzerain/i.test(source.source ?? '') && /population/i.test(source.source ?? ''),
  'SORDLAND source should credit the schematic lore diagram and 1954 population estimates');
assert(/codex\\.torporgames\\.com|suzerain\\.wiki\\.gg/.test(source.url ?? ''),
  'SORDLAND source URL should cite the Suzerain lore source');
assert(/original schematic/i.test(source.license ?? '') && /not official/i.test(source.license ?? ''),
  'SORDLAND licence should mark the geometry as original schematic, not official');
assert(/schematic/i.test(source.mapNote ?? '') && /not official/i.test(source.mapNote ?? '')
  && /Torpor Games/i.test(source.mapNote ?? '') && /proprietary|not redistributed/i.test(source.mapNote ?? ''),
  'SORDLAND mapNote should document the fan/schematic provenance and proprietary official map');
assert(/fictional/i.test(source.note ?? '') && /Suzerain/i.test(source.note ?? '')
  && /27 December 2026/.test(source.note ?? '')
  && /vice-president/i.test(source.note ?? '') && /constitutional amendment/i.test(source.note ?? '')
  && /seat linkage/i.test(source.note ?? '') && /curated/i.test(source.note ?? '')
  && /not modelled/i.test(source.note ?? ''),
  'SORDLAND source note should document the fictional model, checked date, bloc approximation and limitations');

const countryBlocs = (country.blocs ?? []).map(bloc => bloc.id);
assert(JSON.stringify(countryBlocs) === JSON.stringify(BLOC_IDS),
  'SORDLAND country blocs should remain the six expected blocs');
const districtById = new Map();
let weightTotal = 0;
for (const district of config.districts) {
  assert(REGION_IDS.includes(district.id) && !districtById.has(district.id),
    'unexpected or duplicate SORDLAND district id ' + district.id);
  assert(district.name === REGION_NAMES[district.id],
    district.id + ' should be named ' + REGION_NAMES[district.id]);
  assert(district.nation === 'Sordland' && district.region === district.name,
    district.id + ' should carry Sordland nation and its region name');
  assert(district.weight === REGION_WEIGHTS[district.id],
    district.id + ' weight should match the c. 1954 population estimate');
  weightTotal += district.weight;
  assert(Object.keys(district.blocs ?? {}).length === 6
    && BLOC_IDS.every(bloc => Object.hasOwn(district.blocs, bloc)),
    district.id + ' should contain all six country blocs');
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-9, district.id + ' bloc shares should sum to 1, got ' + blocSum);
  assert(Object.values(district.blocs).every(value => Number.isFinite(value) && value > 0 && value < 1),
    district.id + ' bloc shares should all be positive probabilities');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path should be a closed SVG path');
  assert(district.path.length > 100, district.id + ' schematic path looks too small');
  const pairs = [...district.path.matchAll(/(-?\\d+(?:\\.\\d+)?) (-?\\d+(?:\\.\\d+)?)/g)]
    .map(match => [Number(match[1]), Number(match[2])]);
  assert(pairs.length >= 10, district.id + ' schematic polygon should have at least 10 points');
  assert(pairs.every(([x, y]) => x >= 0 && x <= 1000 && y >= 0 && y <= 700),
    district.id + ' path coordinates must fit the 1000x700 viewBox');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value))
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label should sit within the 1000x700 viewBox');
  districtById.set(district.id, district);
}
assert(weightTotal === 36990000, 'SORDLAND weights should total 36,990,000, got ' + weightTotal);

// Curated regional profiles should show the documented political geography:
// Bergia highest Bludish share; Lorren highest socialist share; Gelsland
// highest reformer share; Agnes/Agnland most Sollist-loyal; Gruni highest
// agrarian/nationalist weighting.
const highest = key => [...config.districts].sort((a, b) => b.blocs[key] - a.blocs[key])[0].id;
assert(highest('bludish_minority') === 'bergia', 'Bergia should carry the highest Bludish-minority share');
assert(highest('socialist_intelligentsia') === 'lorren', 'Lorren should carry the highest socialist share');
assert(highest('democratic_reformers') === 'gelsland', 'Gelsland should carry the highest reformer share');
assert(highest('sollist_loyalists') === 'agnland', 'Agnland should carry the highest Sollist-loyalist share');
assert(highest('apolitical_agrarians') === 'gruni', 'Gruni should carry the highest agrarian share');

// Schematic relative positions: north is up and the lore geography roughly holds.
const labels = Object.fromEntries(config.districts.map(district => [district.id, district.label]));
assert(labels.agnland[1] < labels.nargis[1], 'Agnland should lie north of Nargis');
assert(labels.nargis[1] < labels.bergia[1], 'Nargis should lie north of Bergia');
assert(labels.bergia[0] < labels['greater-holsord'][0] && labels.bergia[1] > labels.nargis[1],
  'Bergia should lie west of Greater Holsord and south of Nargis');
assert(labels.lorren[0] > labels['greater-holsord'][0], 'Lorren should lie east of Greater Holsord');
assert(labels.gruni[1] > labels.lorren[1] && labels.gruni[0] > labels['greater-holsord'][0],
  'Gruni should lie south-east, below Lorren');
assert(labels.gelsland[0] > labels.nargis[0] && labels.gelsland[1] < labels['greater-holsord'][1],
  'Gelsland should lie east of Nargis and north of Greater Holsord');

// 3. Presidential weights and map units.
const weights = presidentialRegionWeights('SORDLAND');
assert(weights, 'SORDLAND presidential region weights should resolve');
const weightKeys = Object.keys(weights).sort();
assert(JSON.stringify(weightKeys) === JSON.stringify([...REGION_IDS].sort()),
  'SORDLAND weights should cover the seven regions');
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'SORDLAND weights should sum to 1, got ' + weightSum);
assert(Math.abs(weights['greater-holsord'] - 11240000 / 36990000) < 1e-12
  && Math.abs(weights.gelsland - 2550000 / 36990000) < 1e-12,
  'SORDLAND weights should match the c. 1954 regional populations');
assert(presidentialUnitCount(config) === 7, 'presidentialUnitCount should be 7 for SORDLAND');

// 4. Projection anchoring and regional variation.
const fixtureRows = [
  { candidateId: 1, party: 'United Sordland Party', leader: 'USP leader', colour: '#ef4444', isPlayer: true, votes: 3900, percentage: 39 },
  { candidateId: 2, party: "People's Freedom and Justice Party (PFJP)", leader: 'PFJP leader', colour: '#3b82f6', isPlayer: false, votes: 2800, percentage: 28 },
  { candidateId: 3, party: 'National Front', leader: 'NFP leader', colour: '#22c55e', isPlayer: false, votes: 1900, percentage: 19 },
  { candidateId: 4, party: 'Communist Party of Sordland (CPS)', leader: 'KP leader', colour: '#eab308', isPlayer: false, votes: 1400, percentage: 14 },
];
const blocSupport = {
  sollist_loyalists: [80, 10, 5, 5],
  democratic_reformers: [5, 80, 5, 10],
  hardline_nationalists: [20, 5, 70, 5],
  socialist_intelligentsia: [10, 20, 5, 65],
  bludish_minority: [10, 35, 0, 55],
  apolitical_agrarians: [60, 15, 20, 5],
};
const fixtureBlocStats = BLOC_IDS.map((blocId, index) => ({
  blocId,
  blocName: blocId,
  week: 1,
  weight: country.blocs[index].weight,
  size: 1000,
  percentages: Object.fromEntries(fixtureRows.map((row, rowIndex) => [row.party, blocSupport[blocId][rowIndex]])),
  leadingParty: fixtureRows[0].party,
  leadingPercentage: blocSupport[blocId][0],
  turnout: 0.9,
  expectedVoters: 1000,
  actualVoters: 900,
  electorate: 1000,
}));

const fixtureProjection = projectPresidentialRegions('SORDLAND', fixtureBlocStats, fixtureRows);
assert(fixtureProjection, 'SORDLAND campaign projection should resolve with bloc statistics');
const projectedRegions = Object.keys(fixtureProjection.leaders).sort();
assert(JSON.stringify(projectedRegions) === JSON.stringify([...REGION_IDS].sort()),
  'SORDLAND projection should cover the seven regions');
const profiles = new Set(projectedRegions.map(region => fixtureRows
  .map(row => (fixtureProjection.shares[region]?.[String(row.candidateId)] ?? 0).toFixed(1))
  .join('/')));
assert(profiles.size > 1, 'SORDLAND regional share profiles should vary with local bloc composition');
assert(new Set(Object.values(fixtureProjection.leaders)).size > 1,
  'SORDLAND regions should produce more than one leader');
for (const region of projectedRegions) {
  const shares = fixtureProjection.shares[region];
  const values = fixtureRows.map(row => shares?.[String(row.candidateId)] ?? 0);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    region + ' has an invalid projected share');
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, region + ' projected shares should sum to 100, got ' + sum);
  let bestId = fixtureRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of fixtureRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(fixtureProjection.leaders[region] === bestId, region + ' leader should match its top projected share');
}
for (const row of fixtureRows) {
  let aggregated = 0;
  for (const region of projectedRegions) {
    aggregated += (weights[region] ?? 0) * (fixtureProjection.shares[region]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    row.party + ' weighted regional average ' + aggregated.toFixed(3)
      + ' should match national ' + row.percentage.toFixed(3));
}

// A different bloc-support pattern should change the regional map while still
// anchoring to the same national vote.
const alternateBlocStats = fixtureBlocStats.map((bloc, index) => ({
  ...bloc,
  percentages: Object.fromEntries(fixtureRows.map((row, rowIndex) => [
    row.party,
    blocSupport[BLOC_IDS[(index + rowIndex + 1) % BLOC_IDS.length]][rowIndex],
  ])),
}));
const alternateProjection = projectPresidentialRegions('SORDLAND', alternateBlocStats, fixtureRows);
assert(alternateProjection
  && JSON.stringify(alternateProjection.shares) !== JSON.stringify(fixtureProjection.shares),
  'SORDLAND projection should track different bloc support patterns');

// Map units, keys and labels.
const units = presidentialMapUnits(config, fixtureProjection);
assert(units.length === 7, 'SORDLAND map should expose seven region units, got ' + units.length);
assert(new Set(units.map(unit => unit.key)).size === 7 && new Set(units.map(unit => unit.name)).size === 7,
  'SORDLAND map units should have unique keys and names');
for (const district of config.districts) {
  const key = presidentialDistrictUnitKey(district, config);
  assert(key === district.id, district.id + ' should use its district id as the presidential key');
  assert(presidentialMapUnitKey(district, fixtureProjection, config) === district.id,
    district.id + ' should resolve to its key');
  assert(presidentialMapUnitLabel(config, district.id) === district.name,
    district.id + ' should use its display name as the map label');
}
const sortedUnitNames = units.map(unit => unit.name);
assert(JSON.stringify(sortedUnitNames) === JSON.stringify([...sortedUnitNames].sort((a, b) => a.localeCompare(b))),
  'SORDLAND map units should sort by name');

// 5. Plurality result below 50%, 7-step reveal and live declaration convergence.
function pollResult(candidate, row) {
  return { candidate, votes: row.votes, percentage: row.percentage };
}
const fixtureCandidates = presets.map((party, index) => createCandidate(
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
const fixturePollResults = fixtureCandidates.map((candidate, index) =>
  pollResult(candidate, fixtureRows[index]));
const pluralityResult = finalizePresidentialElection({
  country: 'SORDLAND',
  results: fixturePollResults,
  blocStats: fixtureBlocStats,
  votingData: [],
  countryData: country,
  candidates: fixtureCandidates,
  pollNumber: 1,
});
assert(pluralityResult, 'SORDLAND finalize should return a result');
assert(pluralityResult.system === 'plurality', 'SORDLAND result should record system plurality');
assert(pluralityResult.runoff === false, 'SORDLAND plurality must not schedule a runoff');
assert(pluralityResult.secondRound === undefined && !Object.hasOwn(pluralityResult, 'secondRound'),
  'SORDLAND plurality must not include a second round');
assert(pluralityResult.finalistIds === undefined, 'SORDLAND plurality must not record finalists');
assert(pluralityResult.winnerId === fixtureCandidates[0].id,
  'SORDLAND plurality winner should be the national vote leader');
assert(pluralityResult.firstRound.results[0].percentage === 39
  && pluralityResult.firstRound.results[0].percentage < 50,
  'SORDLAND fixture should elect a candidate below 50%');
assert(pluralityResult.firstRound.results.length === 4,
  'SORDLAND first round should retain all four candidates');
assert(pluralityResult.firstRound.regions
  && Object.keys(pluralityResult.firstRound.regions.leaders).length === 7
  && Object.keys(pluralityResult.firstRound.regions.shares).length === 7,
  'SORDLAND finalized first round should keep the seven-region breakdown');
assert(JSON.stringify(pluralityResult.firstRound.regions) === JSON.stringify(fixtureProjection),
  'SORDLAND finalized regions should match the campaign projection');

const campaignRows = toPresidentialResultRows(fixturePollResults);
assert(campaignRows.length === 4 && campaignRows[0].candidateId === fixtureCandidates[0].id,
  'SORDLAND poll rows should be person-first and sorted by share');
const campaignProjection = projectPresidentialRegions('SORDLAND', fixtureBlocStats, campaignRows);
assert(JSON.stringify(campaignProjection) === JSON.stringify(pluralityResult.firstRound.regions),
  'SORDLAND campaign projection helper should match the finalized breakdown');

const revealPlan = buildPresidentialRevealPlan(config, pluralityResult.firstRound.regions);
assert(revealPlan, 'SORDLAND presidential reveal plan should build');
assert(revealPlan.steps.length === 7 && revealPlan.regionOrder.length === 7,
  'SORDLAND reveal should have seven region steps, got ' + revealPlan.steps.length);
assert(new Set(revealPlan.regionOrder).size === 7
  && revealPlan.regionOrder.every(region => REGION_IDS.includes(region)),
  'SORDLAND reveal should declare each region once');
assert(revealPlan.steps.every((step, index) => step.region === revealPlan.regionOrder[index]
  && step.atMs >= 0 && (index === 0 || step.atMs >= revealPlan.steps[index - 1].atMs)),
  'SORDLAND reveal steps should be chronological');
assert(revealPlan.totalMs === revealPlan.steps[6].atMs && revealPlan.lastRegion === revealPlan.regionOrder[6],
  'SORDLAND reveal total/last region mismatch');
assert(revealPlan.totalMs >= 0 && revealPlan.totalMs <= 17000,
  'SORDLAND reveal duration should stay within the pacing envelope, got ' + revealPlan.totalMs);
assert(revealPlan.closeness !== undefined && revealPlan.closeness >= 0 && revealPlan.closeness <= 1,
  'SORDLAND reveal should compute race closeness');

const declaredOne = presidentialDeclaredShares(
  pluralityResult.firstRound.regions,
  [revealPlan.regionOrder[0]],
  weights,
);
assert(Math.abs(declaredOne[fixtureCandidates[0].id]
  - pluralityResult.firstRound.regions.shares[revealPlan.regionOrder[0]][String(fixtureCandidates[0].id)]) < 1e-9,
  'one declared region should show that region share');
const declaredAll = presidentialDeclaredShares(
  pluralityResult.firstRound.regions,
  revealPlan.regionOrder,
  weights,
);
for (const row of fixtureRows) {
  assert(Math.abs(declaredAll[row.candidateId] - row.percentage) < 0.05,
    'fully declared SORDLAND race should converge to ' + row.percentage + '%, got ' + declaredAll[row.candidateId]);
}
assert(presidentialDeclaredShares(pluralityResult.firstRound.regions, [], weights)['1'] === undefined,
  'empty declaration set should have no live shares');

const revealKey = presidentialRevealKey(
  { country: 'SORDLAND', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 1 },
  pluralityResult,
);
assert(revealKey.startsWith('presidential|SORDLAND|') && revealKey.includes('|first|')
  && revealKey.includes(String(pluralityResult.winnerId)),
  'SORDLAND reveal key should identify the country, first round and winner');

// Seeded realistic SORDLAND poll via the actual engine/blocs.
function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let seededChecks = 0;
for (const seed of [7, 1953, 20261227]) {
  seedRandom(seed);
  resetEngineState();
  const seededCandidates = presets.map((party, index) => createCandidate(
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
  const data = generateVotingData(country);
  assignVoterDistricts('SORDLAND', country);
  const poll = conductPoll(data, seededCandidates, 1, country, false);
  assert(poll.blocStats?.length === 6, 'seed ' + seed + ': SORDLAND poll should report six blocs');
  const seededRows = toPresidentialResultRows(poll.results);
  const seededCampaign = projectPresidentialRegions('SORDLAND', poll.blocStats, seededRows);
  assert(seededCampaign && Object.keys(seededCampaign.leaders).length === 7,
    'seed ' + seed + ': campaign projection should cover seven regions');
  const finalized = finalizePresidentialElection({
    country: 'SORDLAND',
    results: poll.results,
    blocStats: poll.blocStats,
    votingData: data,
    countryData: country,
    candidates: seededCandidates,
    pollNumber: 1,
  });
  assert(finalized, 'seed ' + seed + ': seeded finalize should return a result');
  assert(finalized.system === 'plurality' && finalized.runoff === false
    && finalized.secondRound === undefined,
    'seed ' + seed + ': seeded result should be single-round plurality with no runoff');
  const sorted = [...finalized.firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  assert(finalized.winnerId === sorted[0].candidateId,
    'seed ' + seed + ': seeded winner should be the national vote leader');
  assert(JSON.stringify(finalized.firstRound.regions) === JSON.stringify(seededCampaign),
    'seed ' + seed + ': seeded campaign projection should match finalized regions');
  for (const row of seededRows) {
    let aggregated = 0;
    for (const region of Object.keys(seededCampaign.leaders)) {
      aggregated += (weights[region] ?? 0) * (seededCampaign.shares[region]?.[String(row.candidateId)] ?? 0);
    }
    assert(Math.abs(aggregated - row.percentage) < 0.05,
      'seed ' + seed + ': weighted regions should match national share for ' + row.party);
  }
  seededChecks += 1;
}
assert(seededChecks === 3, 'seeded SORDLAND polls should run three times');

// 6. Withdrawals use the single-round plurality framework.
assert(PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD === 10
  && PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR === 1.5,
  'single-round withdrawal constants should stay 10% and 1.5x');
const withdrawalCandidates = fixtureCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[1].party;
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: {
    [withdrawalCandidates[0].party]: 55,
    [lowParty]: 8,
    [withdrawalCandidates[2].party]: 22,
    [withdrawalCandidates[3].party]: 15,
  },
}));
const lowCurrent = {
  [withdrawalCandidates[0].party]: 55,
  [lowParty]: 8,
  [withdrawalCandidates[2].party]: 22,
  [withdrawalCandidates[3].party]: 15,
};
const withdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory, lowCurrent, () => 0, { singleRound: true },
);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty && withdrawal.notices[0].threshold === 10,
  'SORDLAND single-round withdrawal should allow an 8% candidate to stand down');
assert(withdrawal.candidates.length === 3
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'SORDLAND withdrawal should keep the player and remaining field');
assert(withdrawal.notices[0].endorsement?.candidateId
  === pickPresidentialEndorsement(withdrawalCandidates[1], withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[1].id))?.candidateId,
  'SORDLAND withdrawal endorsement should pick the closest remaining ally');
const singleRoundAllowed = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory, lowCurrent, () => 0.12, { singleRound: true },
);
assert(singleRoundAllowed.notices.length === 1 && singleRoundAllowed.notices[0].withdrawn === true,
  'SORDLAND single-round withdrawal chance should be 1.5x the base chance');
const baseBlocked = checkForPresidentialWithdrawals(
  withdrawalCandidates, lowHistory, lowCurrent, () => 0.12,
);
assert(baseBlocked.notices.length === 0,
  'the default non-single-round chance should not fire on a 0.12 roll');

// 7. Save normalization/round-trip, legacy defaults and continuation.
const saveCandidates = fixtureCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['England'] } : {}),
}));
const rawSave = {
  country: 'SORDLAND',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: country,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  campaignTerm: 1,
  electoralSystem: { mode: 'district-fptp' },
  districtResults: { mode: 'district-fptp', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  previousElection: { seatsByParty: {} },
  sittingParliament: { seatsByParty: {} },
  presidential: JSON.parse(JSON.stringify(pluralityResult)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[1].id,
    party: withdrawalCandidates[1].party,
    leader: withdrawalCandidates[1].name,
    colour: withdrawalCandidates[1].colour,
    week: 4,
    voteShare: 8,
    lowPolls: 15,
    endorsement: {
      candidateId: withdrawalCandidates[0].id,
      party: withdrawalCandidates[0].party,
      leader: withdrawalCandidates[0].name,
    },
  }],
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid SORDLAND presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'SORDLAND campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'SORDLAND presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'SORDLAND presidential save must clear district results');
assert(normalized.previousElection === undefined && normalized.sittingParliament === undefined,
  'SORDLAND presidential save must clear parliamentary artifacts');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'SORDLAND presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'plurality', 'SORDLAND system should round-trip as plurality');
assert(normalized.presidential?.runoff === false && normalized.presidential.secondRound === undefined
  && normalized.presidential.finalistIds === undefined,
  'SORDLAND plurality save must not gain a runoff or second round');
assert(normalized.presidential?.winnerId === fixtureCandidates[0].id,
  'SORDLAND plurality winner should round-trip');
assert(Object.keys(normalized.presidential?.firstRound.regions?.leaders ?? {}).length === 7,
  'SORDLAND save should retain all seven region leaders');
assert(JSON.stringify(normalized.presidential?.firstRound.regions)
  === JSON.stringify(pluralityResult.firstRound.regions),
  'SORDLAND regional breakdown should round-trip unchanged');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'SORDLAND withdrawals and endorsement should round-trip');

// Plurality saves with stray runoff fields get cleaned, legacy saves default
// to plurality, and a second normalize is idempotent.
const straySave = structuredClone(rawSave);
straySave.presidential.runoff = true;
straySave.presidential.secondRound = structuredClone(pluralityResult.firstRound);
straySave.presidential.secondRound.round = 2;
straySave.presidential.finalistIds = [saveCandidates[0].id, saveCandidates[1].id];
assert(normalizeGameState(straySave)?.presidential?.secondRound === undefined
  && normalizeGameState(straySave)?.presidential?.runoff === false,
  'SORDLAND plurality save should strip stray second-round/runoff fields');
const legacySave = structuredClone(rawSave);
delete legacySave.presidential.system;
legacySave.presidential.runoff = false;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.presidential?.system === 'plurality',
  'legacy SORDLAND presidential saves without a system should default to plurality');
assert(legacyNormalized?.presidential?.runoff === false
  && Object.keys(legacyNormalized.presidential.firstRound.regions?.leaders ?? {}).length === 7,
  'legacy SORDLAND save should preserve the seven regions without inventing a runoff');
const normalizedAgain = normalizeGameState(JSON.parse(JSON.stringify(normalized)));
assert(JSON.stringify(normalizedAgain?.presidential) === JSON.stringify(normalized.presidential),
  'SORDLAND save normalization should be idempotent');

const campaignSave = structuredClone(rawSave);
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'SORDLAND campaign-phase presidential save should normalize without a result');

assert(canContinuePresidentialElection(normalized), 'SORDLAND result should allow presidential continuation');
const continued = continuePresidentialElection(normalized);
assert(continued.phase === 'campaign' && continued.campaignType === 'presidential'
  && continued.campaignTerm === 2 && continued.currentPoll === 0,
  'SORDLAND continuation should start a fresh presidential campaign term');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'SORDLAND continuation should clear the prior result and withdrawals');
assert(continued.electoralSystem?.mode === 'national-pr',
  'SORDLAND continuation should keep the national presidential ballot');
assert(continued.incumbentGovernment?.length === 1
  && continued.incumbentGovernment[0] === normalized.presidential.firstRound.results[0].party,
  'SORDLAND continuation should record the previous winner as incumbent president');
assert(continued.candidates.length === normalized.candidates.length
  && continued.candidates.some(candidate => candidate.is_player),
  'SORDLAND continuation should keep the same roster and player candidate');

console.log('Sordland presidential verification');
console.log('  Registration: SORDLAND uses plurality, single nationwide round, four-year term and fictional lore copy');
console.log('  Map: 7 schematic admin regions, 36,990,000 population weights, six-bloc profiles, source/provenance');
console.log('  Projection: regional variation, 100% region sums and weighted national anchoring over seven regions');
console.log('  Results: below-50% plurality winner, no runoff, seven-region breakdown and 7-step Declaration Night reveal');
console.log('  Withdrawals: single-round 10% threshold / 1.5x chance, player protection and optional endorsement');
console.log('  Saves: plurality round-trip, seven-region breakdown, withdrawals, legacy defaults and continuation');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sordland-presidential-verify-'));
try {
  const entry = path.join(tempDir, 'verify-sordland-presidential.ts');
  const bundle = path.join(tempDir, 'verify-sordland-presidential.mjs');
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
    env: { ...process.env, SORDLAND_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.stdout) process.stderr.write(String(error.stdout));
  if (error?.stderr) process.stderr.write(String(error.stderr));
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
