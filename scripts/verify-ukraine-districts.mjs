#!/usr/bin/env node
// Deterministic verification for Ukraine's presidential projection map and
// standalone two-round presidential campaign (27 administrative regions) and
// the Verkhovna Rada 25-region open-list PR map (450 seats, 5% threshold,
// 9 guaranteed seats per qualifying party, Hare largest remainder), including
// geometry/orientation, weights/blocs, allocation, polls and saves.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/ukraine-2026-reference.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Ukraine verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/ukraine-2026-reference.json is missing');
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
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  getCountryDistrictsForMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { allocateDistrictSeats } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import {
  checkForPresidentialWithdrawals,
  pickPresidentialEndorsement,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialWithdrawals.ts'))};
import {
  canContinuePresidentialElection,
  continuePresidentialElection,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialContinuation.ts'))};
import {
  PRESIDENTIAL_COUNTRIES,
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialDeclaredShares,
  presidentialDistrictUnitKey,
  presidentialFirstRoundInfo,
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
  PRESIDENTIAL_REVEAL_MIN_MS,
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { buildAtlasModel, displayCountryName, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const root = process.env.UKRAINE_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const parties = JSON.parse(readFileSync(path.join(root, 'public/data/parties.json'), 'utf8'));
const reference = JSON.parse(readFileSync(path.join(root, 'scripts/data/ukraine-2026-reference.json'), 'utf8'));

const BLOC_IDS = [
  'victory_at_all_costs',
  'exhausted_realists',
  'euro_atlantic_liberals',
  'military_technocrats',
  'rural_traditionalists',
];
const countryBlocs = (countries.UKRAINE?.blocs ?? []).map(bloc => bloc.id);
assert(JSON.stringify(countryBlocs) === JSON.stringify(BLOC_IDS),
  'Ukraine reference blocs must match public/data/countries.json');
assert(Array.isArray(parties.UKRAINE) && parties.UKRAINE.length >= 8,
  'Ukraine roster should carry the expanded party list');
assert(reference.country === 'UKRAINE' && reference.checkedDate === '2026-12-27',
  'Ukraine reference metadata mismatch');
assert(Object.keys(reference.populations ?? {}).length === 27,
  'reference must contain 27 regional population weights');
const referenceWeightTotal = Object.values(reference.populations)
  .reduce((sum, item) => sum + item.population, 0);
assert(referenceWeightTotal === 43941483,
  'reference pre-war population weights must total 43,941,483, got ' + referenceWeightTotal);
assert(Object.keys(reference.firstRound2019 ?? {}).length === 25
  && Object.keys(reference.secondRound2019 ?? {}).length === 25,
  'reference 2019 results should cover the 25 Ukrainian-controlled voting regions');
assert(!reference.firstRound2019.crimea && !reference.firstRound2019.sevastopol
  && !reference.secondRound2019.crimea && !reference.secondRound2019.sevastopol,
  'Crimea and Sevastopol must have no 2019 Ukrainian election results');

// 1. Map config, modes, groups, geometry, weights and bloc profiles.
const config = getCountryDistricts('UKRAINE');
assert(config, 'UKRAINE is missing from src/data/districts.json');
assert(config.mapKind === 'admin',
  'Ukraine should use an admin mapKind (administrative regions, not electoral boundaries)');
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  'Ukraine should offer district-pr (Verkhovna Rada PR) and national-pr, found ' + JSON.stringify(config.modes));
assert(JSON.stringify(availableElectionModes('UKRAINE')) === JSON.stringify(['district-pr', 'national-pr']),
  'availableElectionModes for Ukraine should be district-pr and national-pr');
assert(config.presidentialUnit === 'district', 'Ukraine presidentialUnit must be district');
assert(config.presidentialUnitLabels?.one === 'region' && config.presidentialUnitLabels?.many === 'regions',
  'Ukraine presidentialUnitLabels should be region/regions');
assert(config.presidentialSpread === undefined && config.presidentialFirstRound === undefined,
  'Ukraine should use the generic >50% two-round rule with no spread or custom first-round config');
assert(presidentialUnitCount(config) === 27, 'Ukraine presidential projection should resolve 27 units');
assert(config.districts.length === 27, 'expected 27 Ukrainian regions, found ' + config.districts.length);
assert(config.groups.length === 1, 'expected one metadata-only group for Ukraine, found ' + config.groups.length);
assert(config.groups[0].seats === 1 && config.groups[0].districtIds.length === 27,
  'Ukraine metadata group should cover all 27 regions and not allocate parliamentary seats');
assert(JSON.stringify(config.groups[0].districtIds) === JSON.stringify(config.districts.map(d => d.id)),
  'Ukraine metadata group should reference every district id');
assert(typeof config.source?.source === 'string'
  && /geoBoundaries/.test(config.source.source)
  && /State Statistics Service of Ukraine/.test(config.source.source)
  && /Central Election Commission/.test(config.source.source),
  'source attribution should credit geoBoundaries, Derzhstat and the CEC');
assert(/Open Database License \\(ODbL\\) 1\\.0/.test(config.source?.license ?? ''),
  'source licence should record ODbL 1.0');
assert(/Crimea/.test(config.source?.note ?? '') && /Sevastopol/.test(config.source?.note ?? '')
  && /martial law/i.test(config.source?.note ?? '') && /43,941,483/.test(config.source?.note ?? '')
  && /25 electoral regions/.test(config.source?.note ?? '')
  && /225\\+225 parallel mixed/.test(config.source?.note ?? '')
  && /not current law/.test(config.source?.note ?? ''),
  'source note should document Crimea/Sevastopol, weights, 25 electoral regions, 225/225 not current law and martial-law caveat');
assert(/Crimea/.test(config.source?.mapNote ?? '') && /Sevastopol/.test(config.source?.mapNote ?? '')
  && /not omitted/i.test(config.source?.mapNote ?? ''),
  'mapNote should document full internationally recognised territory coverage');

const districtIds = new Set();
const districtById = new Map();
let totalWeight = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  assert(/^[a-z0-9-]+$/.test(district.id), 'invalid district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.nation === 'Ukraine', district.id + ' nation should be Ukraine');
  assert(typeof district.name === 'string' && district.name.trim().length > 0,
    district.id + ' needs a display name');
  assert(reference.populations[district.id]?.name === district.name,
    district.id + ' name should match the reference display name');
  assert(Number.isFinite(district.weight) && district.weight > 0,
    district.id + ' has an invalid population weight');
  assert(district.weight === reference.populations[district.id].population,
    district.id + ' weight should match the reference population');
  totalWeight += district.weight;
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value))
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M')
    && district.path.endsWith('Z') && district.path.length > 100,
    district.id + ' has invalid SVG path');
  assert(!/NaN|undefined/.test(district.path), district.id + ' path contains invalid coordinates');
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify([...blocKeys].sort()) === JSON.stringify([...BLOC_IDS].sort()),
    district.id + ' must have exactly the five Ukraine blocs');
  const blocValues = BLOC_IDS.map(bloc => district.blocs[bloc]);
  assert(blocValues.every(value => Number.isFinite(value) && value > 0 && value < 1),
    district.id + ' bloc shares should be positive and below 1');
  const blocSum = blocValues.reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 1e-9, district.id + ' bloc shares should sum to 1, got ' + blocSum);
}
assert(totalWeight === 43941483, 'total regional weight should be 43,941,483, got ' + totalWeight);
assert(new Set(config.districts.map(district => district.name)).size === 27,
  'all 27 Ukrainian region names should be unique');
assert(new Set(config.districts.map(district => district.path)).size === 27,
  'all 27 Ukrainian region paths should be unique');
for (const required of [
  'crimea', 'sevastopol', 'kyiv-city', 'kyiv-oblast', 'lviv', 'donetsk', 'luhansk',
  'kharkiv', 'odesa', 'dnipropetrovsk', 'zaporizhzhia', 'chernihiv', 'zakarpattia',
]) {
  assert(districtById.has(required), 'Ukraine map is missing ' + required);
}
assert(districtById.get('crimea').name === 'Autonomous Republic of Crimea',
  'Crimea display name mismatch');
assert(districtById.get('kyiv-city').name === 'Kyiv' && districtById.get('kyiv-oblast').name === 'Kyiv Oblast',
  'Kyiv city and Kyiv Oblast must be separate units');
assert(districtById.get('odesa').name === 'Odesa Oblast'
  && districtById.get('zaporizhzhia').name === 'Zaporizhzhia Oblast',
  'display names should use standard Odesa/Zaporizhzhia spellings');
assert(districtById.get('kyiv-city').weight === 2962180
  && districtById.get('donetsk').weight === 4100280
  && districtById.get('crimea').weight === 1967259
  && districtById.get('sevastopol').weight === 385870
  && districtById.get('lviv').weight === 2497750,
  'key regional population weights should match the committed 2021/2014 reference');

// Geography: north-up, west-left orientation and distinct small-city polygons.
const lviv = districtById.get('lviv');
const kyiv = districtById.get('kyiv-city');
const luhansk = districtById.get('luhansk');
const chernihiv = districtById.get('chernihiv');
const crimea = districtById.get('crimea');
const sevastopol = districtById.get('sevastopol');
assert(lviv.label[0] < kyiv.label[0] && kyiv.label[0] < luhansk.label[0],
  'Ukraine map should run west-to-east (Lviv, Kyiv, Luhansk)');
assert(chernihiv.label[1] < kyiv.label[1] && kyiv.label[1] < crimea.label[1],
  'Ukraine map should run north-to-south (Chernihiv, Kyiv, Crimea)');
assert(sevastopol.label[0] < crimea.label[0] && sevastopol.label[1] > crimea.label[1],
  'Sevastopol should sit south-west of the Crimea label');
assert(districtById.get('zakarpattia').label[0] < districtById.get('odesa').label[0],
  'Zakarpattia should sit west of Odesa');
assert(crimea.path.length > 500 && sevastopol.path.length > 200 && kyiv.path.length > 500,
  'Crimea, Sevastopol and Kyiv city should have real distinct paths');

// Bloc heuristic sanity: western euro-atlantic strength, eastern/southern
// exhausted-realist strength, and Crimea/Sevastopol placeholders documented.
assert(lviv.blocs.euro_atlantic_liberals > 0.25 && lviv.blocs.victory_at_all_costs > 0.30,
  'Lviv should lean euro_atlantic_liberals and victory_at_all_costs');
assert(lviv.blocs.euro_atlantic_liberals > districtById.get('donetsk').blocs.euro_atlantic_liberals
  && lviv.blocs.euro_atlantic_liberals > districtById.get('luhansk').blocs.euro_atlantic_liberals,
  'western euro-atlantic share should exceed Donetsk/Luhansk');
assert(districtById.get('luhansk').blocs.exhausted_realists > 0.45
  && districtById.get('donetsk').blocs.exhausted_realists > 0.40
  && districtById.get('kharkiv').blocs.exhausted_realists > 0.30,
  'Donetsk, Luhansk and Kharkiv should lean exhausted_realists');
assert(districtById.get('kyiv-city').blocs.euro_atlantic_liberals > 0.20
  && districtById.get('dnipropetrovsk').blocs.victory_at_all_costs > 0.34,
  'Kyiv and Dnipropetrovsk should show urban/eastern differences');
assert(crimea.blocs.exhausted_realists > 0.60 && sevastopol.blocs.exhausted_realists > 0.60,
  'Crimea and Sevastopol curated placeholders should lean exhausted_realists');
assert(crimea.blocs.euro_atlantic_liberals > 0 && sevastopol.blocs.euro_atlantic_liberals > 0,
  'Crimea and Sevastopol placeholders should keep all five blocs represented');
const populationWeightedBlocs = Object.fromEntries(BLOC_IDS.map(bloc => [bloc, 0]));
for (const district of config.districts) {
  for (const bloc of BLOC_IDS) {
    populationWeightedBlocs[bloc] += district.blocs[bloc] * district.weight / totalWeight;
  }
}
assert(Math.abs(BLOC_IDS.reduce((sum, bloc) => sum + populationWeightedBlocs[bloc], 0) - 1) < 1e-9,
  'population-weighted national bloc mix should sum to 1');
assert(populationWeightedBlocs.victory_at_all_costs > 0.30
  && populationWeightedBlocs.exhausted_realists > 0.28
  && populationWeightedBlocs.euro_atlantic_liberals > 0.14,
  'population-weighted bloc mix should approximate the country weights');

// 1b. Verkhovna Rada parliamentary layer: current law is 25-region open-list
// PR (not the abolished 225 FPTP + 225 list parallel-mixed system).
assert(reference.parliamentary?.checkedDate === '2026-12-29',
  'parliamentary reference metadata should be checked on 2026-12-29');
const parliamentaryRef = reference.parliamentary;
assert(parliamentaryRef.system?.seats === 450 && parliamentaryRef.system?.majoritySeats === 226
  && parliamentaryRef.system?.thresholdPercent === 5
  && parliamentaryRef.system?.guaranteedNationalListSeatsPerParty === 9
  && parliamentaryRef.system?.electoralRegions === 25,
  'parliamentary reference should record 450 seats, 226 majority, 5% threshold, 9 guaranteed seats and 25 regions');
assert(/225 single-member/i.test(parliamentaryRef.law?.note ?? '')
  && /225\\+225/.test(parliamentaryRef.law?.note ?? '')
  && /not current law/i.test(parliamentaryRef.law?.note ?? ''),
  'parliamentary reference should state the 225/225 system is not current law');
assert(Array.isArray(parliamentaryRef.electoralRegions) && parliamentaryRef.electoralRegions.length === 25,
  'reference must contain the 25 legal electoral regions');
const regionSpecById = new Map();
const coveredMembers = new Set();
for (const [index, spec] of parliamentaryRef.electoralRegions.entries()) {
  assert(spec.number === index + 1, 'electoral region numbers should run 1..25');
  assert(typeof spec.id === 'string' && /^[a-z0-9-]+$/.test(spec.id) && !regionSpecById.has(spec.id),
    'electoral region ids should be unique slugs');
  assert(typeof spec.name === 'string' && spec.name.trim().length > 0, 'electoral region needs a name');
  assert(typeof spec.ukrainianName === 'string' && spec.ukrainianName.trim().length > 0,
    spec.id + ' needs the legal Ukrainian name');
  assert(Array.isArray(spec.members) && spec.members.length > 0, spec.id + ' needs member ADM1 units');
  for (const member of spec.members) {
    assert(member in reference.populations, spec.id + ' references unknown ADM1 unit ' + member);
    assert(!coveredMembers.has(member), 'ADM1 unit assigned to two electoral regions: ' + member);
    coveredMembers.add(member);
  }
  regionSpecById.set(spec.id, spec);
}
assert(coveredMembers.size === 27, 'electoral regions must partition all 27 ADM1 units');
assert(JSON.stringify(regionSpecById.get('southern')?.members) === JSON.stringify(['kherson', 'crimea', 'sevastopol']),
  'Southern electoral region must merge Kherson, Crimea and Sevastopol');
assert(regionSpecById.get('kyiv-city') && regionSpecById.get('kyiv-oblast')
  && regionSpecById.get('dnipropetrovsk') && regionSpecById.get('kirovohrad'),
  'Kyiv city, Kyiv Oblast, Dnipropetrovsk and Kirovohrad electoral regions must remain distinct');

const layerConfig = getCountryDistrictsForMode('UKRAINE', 'district-pr');
assert(layerConfig, 'UKRAINE district-pr layer should resolve');
assert(layerConfig.districts.length === 25, 'expected 25 electoral regions in the Rada layer, found ' + layerConfig.districts.length);
assert(layerConfig.groups.length === 1, 'expected one nationwide Rada seat group');
const parliamentaryGroup = layerConfig.groups[0];
assert(parliamentaryGroup.id === 'ukraine-national-list' && parliamentaryGroup.seats === 450,
  'Rada group should be a 450-seat national list');
assert(parliamentaryGroup.allocation === 'hare-largest-remainder', 'Rada group should use Hare largest remainder');
assert(parliamentaryGroup.threshold === 5, 'Rada group should apply a 5% threshold');
assert(parliamentaryGroup.guaranteedSeats === 9, 'Rada group should guarantee 9 seats per qualifying party');
assert(parliamentaryGroup.districtIds.length === 25
  && layerConfig.districts.every(district => parliamentaryGroup.districtIds.includes(district.id)),
  'Rada national list should span all 25 electoral regions');
assert(JSON.stringify(layerConfig.groups?.[0]?.districtIds) !== JSON.stringify(config.groups[0].districtIds),
  'Rada layer must not reuse the 27-region presidential metadata group');
assert(config.thresholds?.party === 5 && config.thresholds?.coalition === undefined,
  'Ukraine national threshold should be 5% for parties only');
assert(config.nationalList === true, 'Ukraine should flag its nationwide district-pr list');
assert(isNationalListMode('UKRAINE', 'district-pr') === true,
  'Ukraine district-pr should be recognised as a national-list mode');
assert(isNationalListMode('UKRAINE', 'national-pr') === false,
  'Ukraine national-pr should not be a district national list');
assert(districtSeatCount('UKRAINE', 'district-pr') === 450, 'Rada district seat count should be 450');
assert(electionModeLabel('UKRAINE', 'district-pr') === 'Verkhovna Rada (open-list PR)',
  'Rada mode label mismatch');
const radaDescription = electionModeDescription('UKRAINE', 'district-pr');
assert(/450/.test(radaDescription) && /25/.test(radaDescription) && /5%/.test(radaDescription)
  && /9/.test(radaDescription) && /Hare/.test(radaDescription) && /226/.test(radaDescription)
  && /open-list/i.test(radaDescription) && /martial law/i.test(radaDescription),
  'Rada mode description should cover 450 seats, 25 regions, 5%, 9 guaranteed seats, Hare quota, 226 majority and martial-law suspension');
const radaSummary = modeSummary('UKRAINE', 'district-pr');
assert(/450 seats/.test(radaSummary) && /25 electoral regions/.test(radaSummary)
  && /5% threshold/.test(radaSummary) && /9 guaranteed seats/.test(radaSummary)
  && /Hare quota/.test(radaSummary),
  'Rada mode summary mismatch: ' + radaSummary);
assert(unitWordsForCountry('UKRAINE', 'district-pr').district.one === 'electoral region'
  && unitWordsForCountry('UKRAINE', 'district-pr').district.many === 'electoral regions',
  'Rada layer should label its units electoral regions');
assert(unitWordsForCountry('UKRAINE', 'national-pr').district.one === 'region',
  'Ukraine base layer should keep region labels for presidential mode');

const layerById = new Map();
let layerWeightTotal = 0;
for (const district of layerConfig.districts) {
  assert(!layerById.has(district.id), 'duplicate Rada district id ' + district.id);
  layerById.set(district.id, district);
  assert(regionSpecById.has(district.id), 'unexpected Rada district id ' + district.id);
  assert(district.nation === 'Ukraine', district.id + ' Rada district should be in Ukraine');
  assert(district.name === regionSpecById.get(district.id).name, district.id + ' name should match reference');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value))
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' Rada label is outside the 1000x700 canvas');
  assert(typeof district.path === 'string' && district.path.startsWith('M')
    && district.path.endsWith('Z') && district.path.length > 1000,
    district.id + ' Rada path is invalid');
  assert(!/NaN|undefined/.test(district.path), district.id + ' Rada path contains invalid coordinates');
  const spec = regionSpecById.get(district.id);
  const expectedWeight = spec.members.reduce((sum, member) => sum + reference.populations[member].population, 0);
  assert(district.weight === expectedWeight,
    district.id + ' weight should equal the sum of member populations');
  layerWeightTotal += district.weight;
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(JSON.stringify([...blocKeys].sort()) === JSON.stringify([...BLOC_IDS].sort()),
    district.id + ' Rada district must have exactly the five Ukraine blocs');
  for (const bloc of BLOC_IDS) {
    const expected = spec.members.reduce((sum, member) =>
      sum + districtById.get(member).blocs[bloc] * districtById.get(member).weight, 0) / expectedWeight;
    assert(Math.abs(district.blocs[bloc] - expected) < 2e-4,
      district.id + ' ' + bloc + ' should be the population-weighted average of member regions');
  }
  const blocSum = BLOC_IDS.reduce((sum, bloc) => sum + district.blocs[bloc], 0);
  assert(Math.abs(blocSum - 1) < 1e-9, district.id + ' Rada bloc shares should sum to 1');
  if (spec.members.length === 1) {
    assert(district.path === districtById.get(spec.members[0]).path
      && JSON.stringify(district.label) === JSON.stringify(districtById.get(spec.members[0]).label),
      district.id + ' should reuse its single ADM1 geometry unchanged');
  }
}
assert(layerWeightTotal === 43941483, 'Rada electoral-region weights should total 43,941,483, got ' + layerWeightTotal);
assert(layerById.size === 25, 'Rada layer should contain 25 unique electoral regions');
for (const removed of ['kherson', 'crimea', 'sevastopol']) {
  assert(!layerById.has(removed), removed + ' should be merged into the Southern electoral region, not separate');
}
const southern = layerById.get('southern');
assert(southern.weight === 3369836, 'Southern electoral region weight should be 3,369,836');
assert(southern.blocs.exhausted_realists > 0.50 && southern.blocs.euro_atlantic_liberals < 0.10,
  'Southern electoral region should inherit the merged Kherson/Crimea/Sevastopol profile');
assert(new Set(layerConfig.districts.map(district => district.path)).size === 25,
  'all 25 Rada electoral-region paths should be unique');
assert(layerById.get('lviv').label[0] < layerById.get('kyiv-city').label[0]
  && layerById.get('kyiv-city').label[0] < layerById.get('luhansk').label[0],
  'Rada map should run west-to-east (Lviv, Kyiv, Luhansk)');
assert(layerById.get('chernihiv').label[1] < layerById.get('kyiv-city').label[1]
  && layerById.get('kyiv-city').label[1] < southern.label[1]
  && layerById.get('zaporizhzhia').label[1] < southern.label[1],
  'Rada map should run north-to-south (Chernihiv, Kyiv, Southern)');
assert(layerById.get('zakarpattia').label[0] < layerById.get('odesa').label[0],
  'Rada Zakarpattia should sit west of Odesa');

function pathBounds(pathData) {
  const numbers = [];
  const re = /(-?\\d+(?:\\.\\d+)?) (-?\\d+(?:\\.\\d+)?)/g;
  let match;
  while ((match = re.exec(pathData)) !== null) numbers.push([Number(match[1]), Number(match[2])]);
  return {
    minX: Math.min(...numbers.map(point => point[0])),
    maxX: Math.max(...numbers.map(point => point[0])),
    minY: Math.min(...numbers.map(point => point[1])),
    maxY: Math.max(...numbers.map(point => point[1])),
  };
}
const southernBounds = pathBounds(southern.path);
const membersBounds = ['kherson', 'crimea', 'sevastopol'].map(member => pathBounds(districtById.get(member).path));
for (const bounds of membersBounds) {
  assert(Math.abs(southernBounds.minX - Math.min(...membersBounds.map(item => item.minX))) <= 1.5
    && Math.abs(southernBounds.maxX - Math.max(...membersBounds.map(item => item.maxX))) <= 1.5
    && Math.abs(southernBounds.minY - Math.min(...membersBounds.map(item => item.minY))) <= 1.5
    && Math.abs(southernBounds.maxY - Math.max(...membersBounds.map(item => item.maxY))) <= 1.5,
    'Southern path bounds should cover the union of Kherson, Crimea and Sevastopol');
  break;
}
assert(southern.path !== districtById.get('crimea').path
  && southern.path !== districtById.get('kherson').path
  && southern.path !== districtById.get('sevastopol').path
  && southern.path.length > 1000,
  'Southern electoral region should be a dissolved union polygon, not a single member path');

// Allocation fixture: party 5 at 4% is excluded; 4 qualifying parties get 9
// guaranteed seats each and the other 414 seats by Hare largest remainder.
const radaIds = [1, 2, 3, 4, 5];
const radaVotes = { 1: 50, 2: 25, 3: 10, 4: 10, 5: 4 };
const radaTallies = layerConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? radaVotes : {},
}));
const radaAllocation = allocateDistrictSeats('district-pr', layerConfig, radaTallies, radaIds);
assert(radaAllocation.mode === 'district-pr' && radaAllocation.totalSeats === 450,
  'Rada fixture should allocate a 450-seat chamber');
assert(radaAllocation.groups.length === 1 && radaAllocation.groups[0].groupId === 'ukraine-national-list',
  'Rada fixture should produce one national-list group');
const radaSeatTotal = Object.values(radaAllocation.seatsByParty).reduce((sum, count) => sum + count, 0);
assert(radaSeatTotal === 450, 'Rada fixture seats should sum to 450, got ' + radaSeatTotal);
assert((radaAllocation.seatsByParty['5'] ?? 0) === 0,
  'party below the 5% threshold must win no Rada seats');
for (const id of [1, 2, 3, 4]) {
  assert((radaAllocation.seatsByParty[String(id)] ?? 0) >= 9,
    'qualifying party ' + id + ' should receive at least 9 guaranteed seats');
}
assert(radaAllocation.seatsByParty['1'] > radaAllocation.seatsByParty['2']
  && radaAllocation.seatsByParty['2'] > radaAllocation.seatsByParty['4'],
  'Rada seats should preserve vote ordering after the guaranteed seats');

// Exact 5% qualifies (threshold is inclusive); 4% does not.
const boundaryVotes = { 1: 50, 2: 45, 3: 5 };
const boundaryTallies = layerConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? boundaryVotes : {},
}));
const boundaryAllocation = allocateDistrictSeats('district-pr', layerConfig, boundaryTallies, [1, 2, 3]);
assert((boundaryAllocation.seatsByParty['3'] ?? 0) >= 9,
  'party at exactly 5% should qualify and receive guaranteed Rada seats');
assert(Object.values(boundaryAllocation.seatsByParty).reduce((sum, count) => sum + count, 0) === 450,
  'boundary Rada allocation should total 450 seats');
const belowVotes = { 1: 50, 2: 46, 3: 4 };
const belowTallies = layerConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? belowVotes : {},
}));
const belowAllocation = allocateDistrictSeats('district-pr', layerConfig, belowTallies, [1, 2, 3]);
assert((belowAllocation.seatsByParty['3'] ?? 0) === 0
  && Object.values(belowAllocation.seatsByParty).reduce((sum, count) => sum + count, 0) === 450,
  'party below 5% should be excluded while the chamber still fills 450 seats');
assert((radaAllocation.seatsByParty['1'] ?? 0) === 227
  && (radaAllocation.seatsByParty['2'] ?? 0) === 118
  && (radaAllocation.seatsByParty['3'] ?? 0) === 53
  && (radaAllocation.seatsByParty['4'] ?? 0) === 52,
  'Rada fixture should guarantee 9 seats each then allocate 414 by Hare largest remainder, got '
  + JSON.stringify(radaAllocation.seatsByParty));

// 2. Executive system and setup/methodology copy.
assert(supportsPresidentialCampaign('UKRAINE'), 'UKRAINE should support the presidential campaign type');
assert(PRESIDENTIAL_COUNTRIES.includes('UKRAINE'), 'PRESIDENTIAL_COUNTRIES should include UKRAINE');
assert(presidentialSystemForCountry('UKRAINE') === 'two-round',
  'UKRAINE should map to the two-round system');
assert(presidentialSystemForResult(undefined, 'UKRAINE') === 'two-round',
  'legacy UKRAINE presidential results should default to two-round');
assert(presidentialSystemLabel('UKRAINE') === 'Two-round national vote',
  'UKRAINE system label should be two-round');
assert(presidentialCampaignSummary('UKRAINE') === 'Two-round national vote · 27 regions',
  'UKRAINE summary should describe the two-round vote and 27 regions');
assert(displayCountryName('UKRAINE') === 'Ukraine', 'displayCountryName should title-case UKRAINE');
assert(presidentialSpreadInfoForCountry('UKRAINE') === undefined,
  'UKRAINE should not configure a presidential spread rule');
assert(!presidentialFirstRoundInfo(config).custom
  && presidentialFirstRoundInfo(config).outrightPercent === 50,
  'UKRAINE should use the generic strictly-over-50% rule');

const card = presidentialCampaignCardDescription('UKRAINE');
const explainer = presidentialCampaignExplainer('UKRAINE');
const candidateExplainer = presidentialCandidateExplainer('UKRAINE');
assert(/two-round/i.test(card) && /five-year term/i.test(card)
  && /more than 50% of votes cast/.test(card) && /third Sunday after election day/.test(card)
  && /martial law/i.test(card) && /as if held/i.test(card),
  'UKRAINE card should explain two-round rule, timing, term and martial-law caveat');
assert(/Ukraine/.test(explainer) && /single nationwide constituency/.test(explainer)
  && /more than 50% of votes cast/.test(explainer) && /five-year term/.test(explainer)
  && /third Sunday after election day/.test(explainer)
  && /voters who took part/.test(explainer) && /invalid ballots/.test(explainer)
  && /27 regions/.test(explainer) && /Autonomous Republic of Crimea/.test(explainer)
  && /Kyiv and Sevastopol/.test(explainer) && /projections only/.test(explainer)
  && /do not elect the President/.test(explainer)
  && /internationally recognised territory/.test(explainer)
  && /no vice-president/i.test(explainer) && /two-consecutive-term limit/.test(explainer)
  && /24 February 2022/.test(explainer) && /regular 2024 presidential election did not take place/.test(explainer)
  && /Parliamentary seats are not used/.test(explainer),
  'UKRAINE explainer should cover law, regions, martial law and limitations');
assert(/party’s leader/i.test(candidateExplainer) && /two-round/i.test(candidateExplainer)
  && /more than 50% of votes cast/.test(candidateExplainer) && /third Sunday/.test(candidateExplainer)
  && /age 35/.test(candidateExplainer) && /ten years’ residence/.test(candidateExplainer)
  && /two-consecutive-term limit/.test(candidateExplainer) && /running mate/.test(candidateExplainer)
  && /martial law/i.test(candidateExplainer)
  && /2024 presidential election did not take place/.test(candidateExplainer),
  'UKRAINE candidate explainer should describe two-round voting, eligibility abstraction and martial law');

// 3. Presidential projection, reveal, runoff, withdrawals and saves.
const weights = presidentialRegionWeights('UKRAINE');
assert(weights, 'UKRAINE presidential weights should resolve');
const weightKeys = Object.keys(weights);
assert(weightKeys.length === 27, 'UKRAINE weights should cover 27 regions, found ' + weightKeys.length);
assert(weightKeys.every(key => districtById.has(key)), 'UKRAINE weights should use district ids');
const weightSum = weightKeys.reduce((sum, key) => sum + weights[key], 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'UKRAINE weights should sum to 1, got ' + weightSum);
assert(Math.abs(weights['kyiv-city'] - 2962180 / 43941483) < 1e-12
  && Math.abs(weights.crimea - 1967259 / 43941483) < 1e-12,
  'UKRAINE weights should match the committed population weights');

const ukraineCountry = countries.UKRAINE;
const ukraineAllPresets = parties.UKRAINE ?? [];
assert(ukraineCountry && Array.isArray(ukraineAllPresets) && ukraineAllPresets.length >= 8,
  'UKRAINE country definition and expanded roster are required for the presidential fixture');
const ukrainePresets = ukraineAllPresets.slice(0, 5);

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

seedRandom(20261227);
resetEngineState();
const ukraineCandidates = ukrainePresets.map((party, index) => createCandidate(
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
const votingData = generateVotingData(ukraineCountry);
assignVoterDistricts('UKRAINE', ukraineCountry);
const poll = conductPoll(
  votingData,
  ukraineCandidates,
  1,
  ukraineCountry,
  false,
  undefined,
  undefined,
  undefined,
  config,
  { recordChoices: true },
);
assert(poll.blocStats?.length, 'UKRAINE presidential fixture poll should include bloc statistics');
const baseEngine = getEngineState();

function setEngineFromBase(overrides) {
  const snapshot = baseEngine;
  setEngineState({
    lastChoices: snapshot.lastChoices ? [...snapshot.lastChoices] : null,
    initialChoices: snapshot.initialChoices ? [...snapshot.initialChoices] : null,
    voterBlocIds: snapshot.voterBlocIds ? [...snapshot.voterBlocIds] : null,
    voterBlocIntentions: snapshot.voterBlocIntentions ? [...snapshot.voterBlocIntentions] : null,
    voterBlocOrigins: snapshot.voterBlocOrigins ? [...snapshot.voterBlocOrigins] : null,
    voterDistricts: snapshot.voterDistricts ? [...snapshot.voterDistricts] : null,
    voterAttachments: snapshot.voterAttachments ? [...snapshot.voterAttachments] : null,
    openingStreaks: snapshot.openingStreaks ? [...snapshot.openingStreaks] : null,
    initialPartyNames: snapshot.initialPartyNames ? { ...snapshot.initialPartyNames } : undefined,
    highestCandidateId: snapshot.highestCandidateId,
    ...(overrides ?? {}),
  });
}

function checkBreakdown(label, breakdown, rows, options) {
  assert(breakdown, label + ': regional breakdown is missing');
  const regions = Object.keys(breakdown.leaders);
  assert(regions.length === 27, label + ': expected 27 regions, found ' + regions.length);
  assert(new Set(regions).size === 27, label + ': region keys must be unique');
  assert(regions.every(region => districtById.has(region) && breakdown.shares[region]),
    label + ': leaders and shares must cover the 27 regions');
  const profiles = new Set(regions.map(region => Object.values(breakdown.shares[region])
    .map(value => value.toFixed(1)).join('/')));
  assert(profiles.size > 1, label + ': regional share profiles should vary by local bloc composition');
  const leaders = new Set(Object.values(breakdown.leaders));
  if (options?.requireMultipleLeaders !== false) {
    assert(leaders.size > 1, label + ': expected more than one regional leader');
  }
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
    assert(breakdown.leaders[region] === bestId,
      label + ': ' + region + ' leader does not match top share');
  }
  if (options?.checkAnchoring !== false) {
    for (const row of rows) {
      let aggregated = 0;
      for (const region of regions) {
        aggregated += (weights[region] ?? 0) * (breakdown.shares[region]?.[String(row.candidateId)] ?? 0);
      }
      assert(Math.abs(aggregated - row.percentage) < 0.05,
        label + ': ' + row.party + ' weighted regional average ' + aggregated.toFixed(3)
        + ' differs from national ' + row.percentage.toFixed(3));
    }
  }
  const units = presidentialMapUnits(config, breakdown);
  assert(units.length === 27, label + ': map units should be 27 regions, found ' + units.length);
  assert(new Set(units.map(unit => unit.key)).size === 27
    && new Set(units.map(unit => unit.name)).size === 27,
    label + ': map unit keys and names should be unique');
  assert(units.every(unit => districtById.get(unit.key)?.name === unit.name),
    label + ': map units should carry the region names');
  for (const district of config.districts) {
    assert(presidentialDistrictUnitKey(district, config) === district.id,
      district.id + ' presidential district key should be its district id');
    assert(presidentialMapUnitKey(district, breakdown, config) === district.id,
      district.id + ' map key should resolve to its district id');
    assert(presidentialMapUnitLabel(config, district.id) === district.name,
      district.id + ' map label should match its display name');
  }
}

const campaignRows = toPresidentialResultRows(poll.results);
const campaignProjection = projectPresidentialRegions('UKRAINE', poll.blocStats, campaignRows);
checkBreakdown('campaign projection', campaignProjection, campaignRows);
const unitSummary = summarizePresidentialUnits(campaignRows, campaignProjection);
assert(unitSummary && unitSummary.byCandidate.length === campaignRows.length,
  'UKRAINE unit highlights should cover every candidate');
assert(unitSummary.byCandidate.every(item => item.totalUnits === 27),
  'UKRAINE candidate highlights should cover all 27 regions');
assert(unitSummary.byCandidate.reduce((sum, item) => sum + item.unitsWon, 0) === 27,
  'UKRAINE unit wins should total 27 across candidates');
assert(unitSummary.closest && unitSummary.biggest
  && unitSummary.closest.margin <= unitSummary.biggest.margin,
  'UKRAINE closest/biggest region highlights should be populated');

function finalizeFixture(entries) {
  const results = entries.map(entry => {
    const candidate = ukraineCandidates.find(item => item.id === entry.candidateId);
    assert(candidate, 'unknown UKRAINE fixture candidate ' + entry.candidateId);
    return { candidate, votes: Math.round(entry.percentage * 100), percentage: entry.percentage };
  });
  setEngineFromBase();
  return finalizePresidentialElection({
    country: 'UKRAINE',
    results,
    blocStats: poll.blocStats,
    votingData: votingData.map(row => [...row]),
    countryData: ukraineCountry,
    candidates: ukraineCandidates,
    pollNumber: 10,
    districtConfig: config,
  });
}

function shares(percentages) {
  return percentages.map((percentage, index) => ({
    candidateId: ukraineCandidates[index].id,
    percentage,
  }));
}

const firstRoundWin = finalizeFixture(shares([55, 25, 10, 6, 4]));
assert(firstRoundWin && firstRoundWin.system === 'two-round' && firstRoundWin.runoff === false,
  'UKRAINE >50% first-round winner should resolve without a runoff');
assert(firstRoundWin.winnerId === ukraineCandidates[0].id,
  'UKRAINE first-round winner should be the national vote leader');
assert(firstRoundWin.secondRound === undefined && firstRoundWin.finalistIds === undefined,
  'UKRAINE first-round win must not carry runoff fields');
checkBreakdown('first-round win projection', firstRoundWin.firstRound.regions, firstRoundWin.firstRound.results, { requireMultipleLeaders: false, checkAnchoring: false });

const boundaryResult = finalizeFixture(shares([50, 30, 10, 6, 4]));
assert(boundaryResult && boundaryResult.system === 'two-round' && boundaryResult.runoff === true,
  'UKRAINE exact 50% should advance the top two to a repeat vote');
assert(JSON.stringify(boundaryResult.finalistIds) === JSON.stringify([
  ukraineCandidates[0].id, ukraineCandidates[1].id,
]), 'UKRAINE top two first-round candidates should advance');
assert(boundaryResult.secondRound && boundaryResult.secondRound.round === 2
  && boundaryResult.secondRound.results.length === 2,
  'UKRAINE runoff should contain two finalists');
checkBreakdown('boundary runoff projection', boundaryResult.secondRound.regions, boundaryResult.secondRound.results, { requireMultipleLeaders: false, checkAnchoring: false });
assert(Array.isArray(boundaryResult.secondRound.transfers) && boundaryResult.secondRound.transfers.length > 0,
  'UKRAINE runoff should record voter transfers');
const transferTotal = boundaryResult.secondRound.transfers
  .reduce((sum, entry) => sum + entry.count, 0);
assert(transferTotal === votingData[0].length,
  'UKRAINE runoff transfers should cover every voter');
const finalists = new Set(boundaryResult.finalistIds);
assert(boundaryResult.secondRound.transfers.every(entry => entry.count > 0
  && (entry.fromCandidateId === null || ukraineCandidates.some(candidate => candidate.id === entry.fromCandidateId))
  && (entry.toCandidateId === null || finalists.has(entry.toCandidateId))),
  'UKRAINE runoff transfers should reference valid candidates/finalists');

setEngineFromBase();
const seededFinalized = finalizePresidentialElection({
  country: 'UKRAINE',
  results: poll.results,
  blocStats: poll.blocStats,
  votingData: votingData.map(row => [...row]),
  countryData: ukraineCountry,
  candidates: ukraineCandidates,
  pollNumber: 1,
});
assert(seededFinalized, 'UKRAINE seeded finalize should return a result');
assert(seededFinalized.system === 'two-round', 'UKRAINE result must record two-round');
assert(JSON.stringify(seededFinalized.firstRound.regions) === JSON.stringify(campaignProjection),
  'UKRAINE campaign projection should match finalized first-round projection');
assert(seededFinalized.runoff === false || seededFinalized.runoff === true,
  'UKRAINE runoff flag should be boolean');
if (seededFinalized.runoff) {
  assert(seededFinalized.secondRound?.regions,
    'UKRAINE seeded runoff should include a second-round regional breakdown');
  checkBreakdown('seeded runoff projection', seededFinalized.secondRound.regions, seededFinalized.secondRound.results);
}

const plan = buildPresidentialRevealPlan(config, seededFinalized.firstRound.regions);
assert(plan, 'UKRAINE presidential result should build a reveal plan');
assert(plan.steps.length === 27 && plan.regionOrder.length === 27,
  'UKRAINE reveal should have 27 region steps, found ' + plan.steps.length);
assert(new Set(plan.regionOrder).size === 27
  && plan.regionOrder.every(region => districtById.has(region)),
  'UKRAINE reveal should declare each of the 27 regions once');
assert(plan.steps.every((step, index) => step.region === plan.regionOrder[index]
  && step.atMs >= 0 && (index === 0 || step.atMs >= plan.steps[index - 1].atMs)),
  'UKRAINE reveal steps should be chronological');
assert(plan.lastRegion === plan.regionOrder[26] && plan.totalMs === plan.steps[26].atMs,
  'UKRAINE reveal total/last region mismatch');
assert(plan.totalMs >= PRESIDENTIAL_REVEAL_MIN_MS,
  'UKRAINE reveal should respect the minimum reveal length');
const revealKey = presidentialRevealKey(
  { country: 'UKRAINE', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 1 },
  seededFinalized,
);
assert(revealKey.startsWith('presidential|UKRAINE|')
  && revealKey.includes(seededFinalized.runoff ? '|runoff' : '|first'),
  'UKRAINE reveal key mismatch: ' + revealKey);

const runoffPlan = buildPresidentialRevealPlan(config, boundaryResult.secondRound.regions);
assert(runoffPlan && runoffPlan.steps.length === 27,
  'UKRAINE runoff reveal plan should declare 27 regions');
const declared = presidentialDeclaredShares(
  boundaryResult.secondRound.regions,
  Object.keys(boundaryResult.secondRound.regions.leaders),
  weights,
);
for (const row of boundaryResult.secondRound.results) {
  assert(Math.abs(declared[row.candidateId] - row.percentage) < 0.05,
    'UKRAINE runoff declared shares should converge for ' + row.party);
}
assert(Object.keys(presidentialDeclaredShares(boundaryResult.secondRound.regions, [], weights)).length === 0,
  'UKRAINE declared shares should start empty');

// 4. Withdrawal framework with Ukraine's candidates.
const withdrawalCandidates = ukraineCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
}));
const lowParty = withdrawalCandidates[4].party;
const lowPercentages = {
  [withdrawalCandidates[0].party]: 28,
  [withdrawalCandidates[1].party]: 27,
  [withdrawalCandidates[2].party]: 22,
  [withdrawalCandidates[3].party]: 19,
  [lowParty]: 4,
};
const lowHistory = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  percentages: { ...lowPercentages },
}));
const withdrawal = checkForPresidentialWithdrawals(
  withdrawalCandidates,
  lowHistory,
  { ...lowPercentages },
  () => 0,
);
assert(withdrawal.notices.length === 1 && withdrawal.notices[0].withdrawn === true
  && withdrawal.notices[0].party === lowParty,
  'UKRAINE low-polling AI candidate should withdraw after 15 polls');
assert(withdrawal.candidates.length === 4
  && withdrawal.candidates.every(candidate => candidate.party !== lowParty)
  && withdrawal.candidates.some(candidate => candidate.is_player),
  'UKRAINE withdrawal should remove the low candidate and keep the player');
assert(withdrawal.notices[0].endorsement?.candidateId
  === pickPresidentialEndorsement(
    withdrawalCandidates[4],
    withdrawalCandidates.filter(candidate => candidate.id !== withdrawalCandidates[4].id),
  )?.candidateId,
  'UKRAINE withdrawal endorsement should pick the closest remaining ideological ally');

// 5. Presidential save normalization, round-trip and continuation.
const saveCandidates = ukraineCandidates.map((candidate, index) => ({
  ...candidate,
  is_player: index === 0,
  ...(index === 2 ? { scope: ['Crimea'] } : {}),
}));
const rawSave = {
  country: 'UKRAINE',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: ukraineCountry,
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  votingData: [],
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: { mode: 'district-pr', districts: [], groups: [], seatsByParty: {}, totalSeats: 0 },
  previousElection: { seats: {} },
  sittingParliament: { seats: {} },
  presidential: JSON.parse(JSON.stringify(boundaryResult)),
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[4].id,
    party: withdrawalCandidates[4].party,
    leader: withdrawalCandidates[4].name,
    colour: withdrawalCandidates[4].colour,
    week: 5,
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
assert(normalized, 'valid UKRAINE presidential save should normalize');
assert(normalized.campaignType === 'presidential', 'UKRAINE campaign type should survive normalization');
assert(normalized.electoralSystem?.mode === 'national-pr', 'UKRAINE presidential save must force national-pr');
assert(normalized.districtResults === undefined, 'UKRAINE presidential save must clear district results');
assert(normalized.previousElection === undefined && normalized.sittingParliament === undefined,
  'UKRAINE presidential save must clear parliamentary term artifacts');
assert(normalized.candidates.every(candidate => candidate.scope === undefined),
  'UKRAINE presidential saves should drop candidate scopes');
assert(normalized.presidential?.system === 'two-round', 'UKRAINE system should round-trip as two-round');
assert(normalized.presidential?.runoff === true && normalized.presidential.finalistIds?.length === 2,
  'UKRAINE runoff and finalists should round-trip');
assert(Object.keys(normalized.presidential?.firstRound.regions?.leaders ?? {}).length === 27
  && Object.keys(normalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 27,
  'UKRAINE first- and second-round 27-region breakdowns should round-trip');
assert(JSON.stringify(normalized.presidential?.firstRound.regions) === JSON.stringify(boundaryResult.firstRound.regions)
  && JSON.stringify(normalized.presidential?.secondRound?.regions) === JSON.stringify(boundaryResult.secondRound.regions),
  'UKRAINE regional shares should round-trip unchanged');
assert(JSON.stringify(normalized.presidential?.secondRound?.transfers) === JSON.stringify(boundaryResult.secondRound.transfers),
  'UKRAINE runoff transfers should round-trip unchanged');
assert(normalized.presidentialWithdrawals?.length === 1
  && normalized.presidentialWithdrawals[0].endorsement?.candidateId === withdrawalCandidates[0].id,
  'UKRAINE withdrawals and endorsement should round-trip');
const normalizedAgain = normalizeGameState(JSON.parse(JSON.stringify(normalized)));
assert(normalizedAgain?.campaignType === 'presidential'
  && normalizedAgain.presidential?.system === 'two-round'
  && normalizedAgain.presidential?.runoff === true
  && Object.keys(normalizedAgain.presidential?.firstRound.regions?.leaders ?? {}).length === 27,
  'UKRAINE presidential save should round-trip cleanly');
const legacySave = JSON.parse(JSON.stringify(rawSave));
delete legacySave.presidential.system;
const legacyNormalized = normalizeGameState(legacySave);
assert(legacyNormalized?.presidential?.system === 'two-round',
  'legacy UKRAINE presidential saves without system should default to two-round');
const firstRoundOnly = finalizeFixture(shares([55, 25, 10, 6, 4]));
const firstRoundSave = JSON.parse(JSON.stringify(rawSave));
firstRoundSave.presidential = JSON.parse(JSON.stringify(firstRoundOnly));
delete firstRoundSave.presidentialWithdrawals;
const firstRoundNormalized = normalizeGameState(firstRoundSave);
assert(firstRoundNormalized?.presidential?.runoff === false
  && firstRoundNormalized.presidential?.system === 'two-round'
  && firstRoundNormalized.presidential?.secondRound === undefined
  && firstRoundNormalized.presidential?.finalistIds === undefined,
  'UKRAINE first-round winner save should normalize without runoff fields');
assert(Object.keys(firstRoundNormalized?.presidential?.firstRound.regions?.leaders ?? {}).length === 27,
  'UKRAINE first-round winner save should keep its 27-region breakdown');
const campaignSave = JSON.parse(JSON.stringify(rawSave));
campaignSave.phase = 'campaign';
campaignSave.currentPoll = 3;
delete campaignSave.presidential;
delete campaignSave.presidentialWithdrawals;
const campaignNormalized = normalizeGameState(campaignSave);
assert(campaignNormalized?.campaignType === 'presidential' && campaignNormalized.presidential === undefined,
  'UKRAINE campaign-phase presidential save should normalize without a result');

const continuationFixture = JSON.parse(JSON.stringify({
  ...rawSave,
  phase: 'results',
  currentPoll: 10,
  campaignTerm: 1,
  completedCampaignWeeks: 0,
  presidential: boundaryResult,
  presidentialWithdrawals: [{
    candidateId: withdrawalCandidates[4].id,
    party: withdrawalCandidates[4].party,
    leader: withdrawalCandidates[4].name,
    colour: withdrawalCandidates[4].colour,
    week: 5,
    voteShare: 4.2,
    lowPolls: 15,
  }],
}));
continuationFixture.candidates[4] = { ...continuationFixture.candidates[4], withdrawn: true };
assert(canContinuePresidentialElection(continuationFixture),
  'a UKRAINE presidential results screen should be continuable');
const continued = continuePresidentialElection(continuationFixture);
assert(continued.phase === 'campaign' && continued.campaignTerm === 2 && continued.currentPoll === 0,
  'continuing a UKRAINE presidential election should start the next pre-campaign week');
assert(continued.campaignType === 'presidential' && continued.electoralSystem?.mode === 'national-pr',
  'continuing should keep the presidential national-ballot mode');
assert(continued.candidates.length === continuationFixture.candidates.length
  && continued.candidates.every(candidate => !candidate.withdrawn),
  'continuing should clear withdrawals for the next presidential election');
assert(continued.presidential === undefined && continued.presidentialWithdrawals === undefined,
  'continuing should clear the previous result and withdrawal record');
const winnerParty = boundaryResult.secondRound.results
  .find(row => row.candidateId === boundaryResult.winnerId)?.party
  ?? boundaryResult.firstRound.results.find(row => row.candidateId === boundaryResult.winnerId)?.party;
assert(winnerParty && continued.incumbentGovernment?.includes(winnerParty),
  'the previous UKRAINE presidential winner should become the incumbent government party');
assert(continued.playerCandidate?.id === continuationFixture.playerCandidate.id,
  'the player candidate should remain selected for the next UKRAINE presidential term');

// 6. Parliamentary layer poll, allocation and save round-trip.
resetEngineState();
seedRandom(20261229);
const radaVotingData = generateVotingData(ukraineCountry);
assignVoterDistricts('UKRAINE', ukraineCountry, layerConfig);
const radaPoll = conductPoll(
  radaVotingData,
  ukraineCandidates,
  1,
  ukraineCountry,
  false,
  undefined,
  undefined,
  undefined,
  layerConfig,
  { recordChoices: true },
);
assert(Array.isArray(radaPoll.districtVotes) && radaPoll.districtVotes.length === 25,
  'UKRAINE Rada poll should produce 25 district tallies');
const polledDistrictIds = new Set(radaPoll.districtVotes.map(tally => tally.districtId));
assert(polledDistrictIds.size === 25 && layerConfig.districts.every(district => polledDistrictIds.has(district.id)),
  'UKRAINE Rada poll tallies should cover all 25 electoral regions');
assert(radaPoll.districtVotes.every(tally => Object.keys(tally.votes ?? {}).length > 0
  && Object.values(tally.votes).some(value => value > 0)),
  'every UKRAINE Rada electoral region should report positive votes');
const radaPollAllocation = allocateDistrictSeats(
  'district-pr',
  layerConfig,
  radaPoll.districtVotes,
  ukraineCandidates.map(candidate => candidate.id),
);
assert(radaPollAllocation.totalSeats === 450,
  'UKRAINE Rada poll allocation should be a 450-seat chamber');
assert(Object.values(radaPollAllocation.seatsByParty).reduce((sum, count) => sum + count, 0) === 450,
  'UKRAINE Rada poll seat totals should sum to 450');
assert(radaPollAllocation.groups.length === 1 && radaPollAllocation.districts.length === 25,
  'UKRAINE Rada poll allocation should carry 25 districts and 1 national group');

const radaSave = {
  country: 'UKRAINE',
  phase: 'results',
  totalPolls: 12,
  currentPoll: 12,
  countryData: ukraineCountry,
  candidates: ukraineCandidates.map((candidate, index) => ({ ...candidate, is_player: index === 0 })),
  playerCandidate: { ...ukraineCandidates[0], is_player: true },
  votingData: [],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: JSON.parse(JSON.stringify(radaPollAllocation)),
};
const normalizedRada = normalizeGameState(JSON.parse(JSON.stringify(radaSave)));
assert(normalizedRada, 'valid UKRAINE Rada save should normalize');
assert(normalizedRada.campaignType === 'parliamentary'
  && normalizedRada.electoralSystem?.mode === 'district-pr',
  'UKRAINE Rada save should keep parliamentary district-pr mode');
assert(normalizedRada.districtResults?.mode === 'district-pr'
  && normalizedRada.districtResults.totalSeats === 450
  && normalizedRada.districtResults.districts.length === 25
  && normalizedRada.districtResults.groups.length === 1,
  'UKRAINE Rada save should round-trip 25 districts, 1 group and 450 seats');
assert(JSON.stringify(normalizedRada.districtResults.seatsByParty)
  === JSON.stringify(radaPollAllocation.seatsByParty),
  'UKRAINE Rada save seat totals should round-trip unchanged');
normalizedRada.pollResults = radaPoll.results.map(row => ({
  ...row,
  seats: radaPollAllocation.seatsByParty[String(row.candidate.id)] ?? 0,
}));
normalizedRada.initialPollResults = Object.fromEntries(normalizedRada.pollResults.map(row => [row.candidate.party, row.percentage]));
normalizedRada.previousPollResults = { ...normalizedRada.initialPollResults };
const radaModel = buildAtlasModel(normalizedRada);
assert(radaModel, 'Atlas model should build for Ukraine Rada district-pr results');
assert(radaModel.nationalList && !radaModel.isFptp && !radaModel.isParallelMixed,
  'Atlas flags should identify Ukraine as a national-list PR contest');
assert(radaModel.totalSeats === 450 && radaModel.majoritySeats === 226,
  'Atlas majority should be 226 of 450, got ' + radaModel.majoritySeats + ' of ' + radaModel.totalSeats);
assert(radaModel.districts.length === 25 && radaModel.nationalListThreshold === 5,
  'Atlas should show 25 electoral regions and a 5% national-list threshold');
assert(radaModel.unitWords.district.one === 'electoral region',
  'Atlas should label Ukraine Rada units as electoral regions');
assert(radaModel.levels.length === 1 && radaModel.levels[0] === 'district',
  'Rada layer should expose only the 25 electoral-region level (no 27-region base rollup)');
assert(radaModel.districts.every(district => district.hasResult && district.winnerId),
  'every Rada map region should show its local vote leader');
const radaReveal = buildAtlasRevealPlan(radaModel);
assert(radaReveal && radaReveal.steps.length === 25 && radaReveal.districtOrder.length === 25,
  'Rada Declaration Night should reveal 25 electoral regions');
assert(radaReveal.steps[radaReveal.steps.length - 1].seatsCount
  === Object.values(radaPollAllocation.seatsByParty).reduce((sum, count) => sum + count, 0),
  'Rada reveal final step should award all 450 national-list seats');

const legacy27RadaSave = JSON.parse(JSON.stringify(radaSave));
legacy27RadaSave.districtResults.districts = legacy27RadaSave.districtResults.districts.slice(0, 27);
legacy27RadaSave.districtResults.districts = config.districts.map(district => ({
  districtId: district.id, votes: {}, squeezed: [], race: [], winners: [], seats: {},
}));
const normalizedLegacyRada = normalizeGameState(JSON.parse(JSON.stringify(legacy27RadaSave)));
assert(normalizedLegacyRada && normalizedLegacyRada.districtResults === undefined,
  'a 27-district Rada result must not load against the 25-region layer');

console.log('Ukraine presidential map and campaign verification');
console.log('  27 regions: 24 oblasts + Autonomous Republic of Crimea + Kyiv + Sevastopol (all included)');
console.log('  Weights: 43,941,483 pre-war population (2021 mainland, 2014 Crimea/Sevastopol)');
console.log('  Blocs: 2019 first-round regional heuristic for five country blocs; Crimea/Sevastopol curated placeholders');
console.log('  Map: admin geometry, ODbL 1.0, north-up/west-left, 27 distinct paths and labels');
console.log('  Presidential: two-round, >50% votes cast, third-Sunday repeat vote, 27-region projection/reveal/highlights');
console.log('  Rada: district-pr layer 25 electoral regions, 450 seats, 5% threshold, 9 guaranteed seats, Hare quota');
console.log('  Saves: 27-region presidential breakdowns, 25-region Rada results, runoff transfers, withdrawals, continuation and legacy defaults verified');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ukraine-verify-'));
try {
  const entry = path.join(tempDir, 'verify-ukraine-districts.ts');
  const bundle = path.join(tempDir, 'verify-ukraine-districts.mjs');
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
    env: { ...process.env, UKRAINE_VERIFY_ROOT: root },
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
