#!/usr/bin/env node
// Deterministic verification for Kenya's National Assembly map:
// 290 constituency FPTP districts + 47 one-seat county woman groups (337
// modelled seats; 12 nominated seats unmodelled), official 2022/2026/2027
// reference data, geometry provenance, curated five-bloc profiles, allocation,
// Atlas/reveal plumbing, save normalization and preservation of the 47-county
// presidential base layer.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/kenya-constituencies-2027.json');
const countiesFile = path.join(root, 'scripts/data/kenya-counties-2022.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error('Kenya district verification failed: ' + message);
  process.exit(1);
}

for (const file of [districtsFile, referenceFile, countiesFile, countriesFile, partiesFile]) {
  if (!fs.existsSync(file)) fail(path.relative(root, file) + ' is missing');
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import path from 'node:path';
import {
  allocateDistrictSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  getCountryDistrictsForMode,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  displayCountryName,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import {
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfoForCountry,
  presidentialSystemForCountry,
  supportsPresidentialCampaign,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};

const verifyRoot = process.env.KENYA_VERIFY_ROOT;
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const BLOCS = [
  'hustler_nation_loyalists',
  'gen_z_tribeless_activists',
  'mount_kenya_pragmatists',
  'broad_based_coalitionists',
  'marginalized_pastoralists',
];
const COUNTRY = readJson('public/data/countries.json').KENYA;
const PARTY_PRESETS = readJson('public/data/parties.json').KENYA;
const reference = readJson('scripts/data/kenya-constituencies-2027.json');
const countyReference = readJson('scripts/data/kenya-counties-2022.json');

// 1. Country/base layer preservation and National Assembly mode metadata.
const base = getCountryDistricts('KENYA');
const config = getCountryDistrictsForMode('KENYA', 'parallel-mixed');
const nationalPr = getCountryDistrictsForMode('KENYA', 'national-pr');
assert(base && config && nationalPr, 'KENYA config or mode layers are missing');
assert(base.mapKind === 'admin' && config.mapKind === 'admin', 'KENYA mapKind must remain admin');
assert(JSON.stringify(base.modes) === JSON.stringify(['parallel-mixed', 'national-pr']),
  'KENYA modes should be parallel-mixed and national-pr');
assert(JSON.stringify(availableElectionModes('KENYA')) === JSON.stringify(['parallel-mixed', 'national-pr']),
  'availableElectionModes(KENYA) mismatch');
assert(!availableElectionModes('KENYA').includes('district-fptp'), 'KENYA must not offer a separate FPTP mode');

// Base layer unchanged: 47 counties, presidential spread, 2022 county weights.
assert(base.districts.length === 47, 'base KENYA layer must retain 47 counties');
assert(base.groups.length === 1 && base.groups[0].districtIds.length === 47,
  'base KENYA groups must retain the 47-county metadata group');
assert(base.presidentialUnit === 'region' && base.presidentialUnitLabels?.one === 'county'
  && base.presidentialUnitLabels?.many === 'counties', 'presidential county unit labels changed');
assert(JSON.stringify(base.presidentialSpread) === JSON.stringify({ thresholdPercent: 25, minRegions: 24 }),
  'presidential spread rule changed');
assert(base.districts.reduce((sum, d) => sum + d.weight, 0) === 22110015,
  'base county weights must remain 22,110,015');
assert(nationalPr.districts.length === 47 && nationalPr.groups.length === 1,
  'national-pr mode must keep the 47-county base layer');
assert(JSON.stringify(nationalPr.districts.map(d => d.id)) === JSON.stringify(base.districts.map(d => d.id)),
  'national-pr must not be replaced by the constituency layer');
const countyByCode = new Map(reference.counties.map(c => [c.code, c.name]));
const countyBlocsByName = new Map(base.districts.map(d => [d.name, d.blocs]));
const baseCountyNames = new Set(base.districts.map(d => d.name));
assert(baseCountyNames.size === 47, 'base county names must be unique');

assert(supportsPresidentialCampaign('KENYA'), 'KENYA must still support presidential campaigns');
assert(presidentialSystemForCountry('KENYA') === 'two-round', 'KENYA presidential system should remain two-round');
const spread = presidentialSpreadInfoForCountry('KENYA');
assert(spread && spread.thresholdPercent === 25 && spread.minRegions === 24 && spread.totalRegions === 47,
  'KENYA presidential spread info must remain 25% in 24 of 47 counties');
const baseWeights = presidentialRegionWeights('KENYA');
assert(baseWeights && Object.keys(baseWeights).length === 47, 'presidential weights must remain 47 counties');
assert(presidentialMapUnits(base, {
  shares: Object.fromEntries(base.districts.map(d => [d.name, { 1: 55, 2: 45 }])),
  leaders: Object.fromEntries(base.districts.map((d, i) => [d.name, i % 2 === 0 ? 1 : 2])),
}).length === 47, 'presidential map units must remain 47 counties');

// 2. National Assembly mode copy, composition and layer shape.
assert(isDistrictMode('parallel-mixed'), 'parallel-mixed must be a district mode');
assert(!isNationalListMode('KENYA', 'parallel-mixed'), 'National Assembly is not national-list district-pr');
assert(districtSeatCount('KENYA', 'parallel-mixed') === 337,
  'National Assembly should count 290 district seats + 47 county groups = 337 modelled seats');
assert(electionModeLabel('KENYA', 'parallel-mixed') === 'National Assembly',
  'KENYA parallel-mixed label should be National Assembly');
const description = electionModeDescription('KENYA', 'parallel-mixed');
for (const required of ['349', '290', '47', '12', '90', '97', '337', '169', 'Senate', '67',
  '10 August 2027', 'not modelled', 'boundary review']) {
  assert(description.includes(required), 'National Assembly description missing ' + required);
}
const summary = modeSummary('KENYA', 'parallel-mixed');
for (const required of ['337', '349', '290', '47', '12', '169']) {
  assert(summary.includes(required), 'National Assembly summary missing ' + required);
}
assert(electionModeLabel('KENYA', 'national-pr') === 'National vote share',
  'national-pr label should remain the generic national vote share');

assert(config.districts.length === 290, 'National Assembly layer must have 290 constituencies');
assert(config.groups.length === 47, 'National Assembly layer must have 47 county woman groups');
assert(config.source && /OCHA COD-AB|geoBoundaries KEN ADM2/.test(config.source.source),
  'layer source must cite OCHA/geoBoundaries KEN ADM2');
assert(/ADM2/.test(config.source.url ?? ''), 'layer source URL should be the geoBoundaries KEN ADM2 metadata');
assert(/CC BY 3\\.0 IGO/.test(config.source.license ?? ''), 'layer licence should record CC BY 3.0 IGO');
const layerNote = config.source.note ?? '';
for (const required of ['290', '349', '47', '12', '337', '169', 'nominated', 'not modelled',
  '2027', '25,425,975', '25,442,749', '8 December 2026', 'Kura254', 'Gazette Notice 9950',
  '13', 'curated', 'stale', 'legacy', 'roster', 'Senate', 'mapKind remains admin']) {
  assert(layerNote.includes(required), 'layer source note missing ' + required);
}
assert(/geoBoundaries KEN ADM1/.test(base.source?.source ?? '') && /IEBC/.test(base.source?.source ?? '')
  && /Constitution of Kenya/.test(base.source?.source ?? ''), 'base source attribution changed');
assert(/Public Domain/.test(base.source?.license ?? '') && /not official/i.test(base.source?.note ?? '')
  && /Diaspora/i.test(base.source?.note ?? '') && /curated heuristic/i.test(base.source?.note ?? ''),
  'base county source note should retain provenance, Diaspora and heuristic caveats');

// 3. Reference snapshot: 290 official constituencies, 2022 and 2026/2027 data.
assert(reference.constituencies.length === 290, 'reference must contain 290 constituencies');
assert(reference.blocs.join(',') === BLOCS.join(','), 'reference bloc order mismatch');
assert(reference.counties.length === 47, 'reference must contain 47 counties');
const refByCode = new Map(reference.constituencies.map(c => [c.code, c]));
const refByName = new Map(reference.constituencies.map(c => [c.name, c]));
assert(refByCode.size === 290 && refByName.size === 290, 'reference codes and names must be unique');
assert([...refByCode.keys()].sort((a, b) => a - b).every((code, i) => code === i + 1),
  'reference constituency codes must be 1..290');
assert(reference.national.nationalAssemblyVotingMembers === 349
  && reference.national.constituencySeats === 290
  && reference.national.countyWomanSeats === 47
  && reference.national.nominatedSeats === 12, 'National Assembly composition total check failed');
assert(290 + 47 + 12 === 349, 'National Assembly 349 seat sum failed');
assert(reference.national.senateVotingMembers === 67
  && reference.national.senateElectedSeats === 47
  && reference.national.senateNominatedSeats === 20 && 47 + 20 === 67,
  'Senate 67 seat composition check failed');
assert(reference.national.registeredVoters2022 === 22102532,
  '2022 constituency register total must be 22,102,532');
assert(reference.national.registeredVoters2026 === 25425975,
  '2026 constituency register status total must be 25,425,975');
assert(reference.national.registeredVoters2026OfficialTotal === 25442749,
  '2026 official headline register total must be 25,442,749');
assert(reference.national.youthRegistered2026 === 9857997,
  '2026 youth (18-35) constituency total must be 9,857,997');
assert(reference.national.mp2022CandidateVotes === 14171640,
  '2022 MP candidate vote total must be 14,171,640');
assert(reference.national.mp2022WinnerPartyMatches === 290
  && reference.national.mp2022WinnerVoteDifferences === 13,
  '2022 MP archive/Gazette cross-check counts mismatch');
assert(reference.mp2022WinnerVoteDifferences.length === 13,
  '13 Gazette/archive winner-vote differences must be listed');
const refIds = new Set();
const diffCodes = new Set();
for (const diff of reference.mp2022WinnerVoteDifferences) {
  assert(!diffCodes.has(diff.code) && refByCode.has(diff.code), 'duplicate or unknown vote difference code');
  diffCodes.add(diff.code);
  assert(diff.gazetteVotes !== diff.archiveWinnerVotes, 'listed winner-vote difference must differ');
  const rc = refByCode.get(diff.code);
  assert(rc.mp2022.winnerVotes === diff.gazetteVotes && rc.mp2022.winnerParty === diff.winnerParty,
    'vote difference ' + diff.code + ' must agree with official winner metadata');
}
let sum2022 = 0;
let sum2026 = 0;
let sumYouth = 0;
let sumMpVotes = 0;
for (const entry of reference.constituencies) {
  assert(!refIds.has(entry.id), 'duplicate constituency id ' + entry.id);
  refIds.add(entry.id);
  assert(/^[a-z0-9-]+$/.test(entry.id), 'invalid constituency id ' + entry.id);
  assert(countyByCode.get(entry.countyCode) === entry.countyName,
    entry.name + ' county code/name mismatch');
  assert(baseCountyNames.has(entry.countyName), entry.name + ' county missing from base layer');
  assert(typeof entry.geometryName === 'string' && entry.geometryName.length > 0,
    entry.name + ' missing geometry feature name');
  assert(Number.isInteger(entry.registeredVoters2022) && entry.registeredVoters2022 > 0,
    entry.name + ' invalid 2022 registered-voter weight');
  assert(Number.isInteger(entry.registeredVoters2026) && entry.registeredVoters2026 > 0,
    entry.name + ' invalid 2026 registered-voter weight');
  assert(Number.isInteger(entry.youthRegistered2026) && entry.youthRegistered2026 > 0
    && entry.youthRegistered2026 <= entry.registeredVoters2026,
    entry.name + ' invalid 2026 youth weight');
  sum2022 += entry.registeredVoters2022;
  sum2026 += entry.registeredVoters2026;
  sumYouth += entry.youthRegistered2026;
  const mp = entry.mp2022;
  assert(typeof mp.winner === 'string' && mp.winner.length > 0, entry.name + ' missing 2022 winner');
  assert(typeof mp.winnerParty === 'string' && mp.winnerParty.length > 0, entry.name + ' missing 2022 winner party');
  assert(Number.isInteger(mp.winnerVotes) && mp.winnerVotes > 0, entry.name + ' invalid 2022 winner votes');
  const partySum = Object.values(mp.parties).reduce((sum, value) => sum + value, 0);
  assert(partySum === mp.totalVotes && mp.totalVotes > 0, entry.name + ' 2022 party vote sum mismatch');
  sumMpVotes += mp.totalVotes;
  assert(Number.isInteger(mp.parties[mp.winnerParty]) && mp.parties[mp.winnerParty] > 0,
    entry.name + ' winner party must exist in the party vote map');
  if (!diffCodes.has(entry.code)) {
    assert(mp.parties[mp.winnerParty] >= mp.winnerVotes,
      entry.name + ' winner party total must cover winner votes unless listed as a Gazette/archive difference');
  }
  assert(Object.values(mp.parties).every(value => Number.isInteger(value) && value > 0),
    entry.name + ' party votes must be positive integers');
}
assert(sum2022 === 22102532, 'reference 2022 constituency weights sum mismatch');
assert(sum2026 === 25425975, 'reference 2026 constituency weights sum mismatch');
assert(sumYouth === 9857997, 'reference 2026 youth weights sum mismatch');
assert(sumMpVotes === 14171640, 'reference 2022 MP vote sum mismatch');

// 4. Geometry, weights, county groups and source provenance.
const districtByName = new Map();
const districtById = new Map();
let weightSum = 0;
let pathChars = 0;
for (const district of config.districts) {
  assert(!districtByName.has(district.name), 'duplicate KENYA constituency ' + district.name);
  districtByName.set(district.name, district);
  districtById.set(district.id, district);
  const ref = refByName.get(district.name);
  assert(ref, 'constituency not in official reference: ' + district.name);
  assert(district.id === 'ke-' + String(ref.code).padStart(3, '0') + '-' + ref.id,
    district.name + ' id should be code-based and stable');
  assert(district.nation === 'Kenya', district.name + ' nation must be Kenya');
  assert(district.region === ref.countyName, district.name + ' region must be its official county');
  assert(district.weight === ref.registeredVoters2026,
    district.name + ' weight should equal 8 Dec 2026 constituency registered-voter status');
  weightSum += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && /^[MLZ0-9.\\- ]+$/.test(district.path) && district.path.length > 40,
    district.name + ' has an invalid SVG path');
  pathChars += district.path.length;
  const nums = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(nums.length >= 6 && nums.length % 2 === 0, district.name + ' path has malformed coordinates');
  for (let i = 0; i < nums.length; i += 2) {
    assert(nums[i] >= 0 && nums[i] <= 1000 && nums[i + 1] >= 0 && nums[i + 1] <= 700,
      district.name + ' path leaves the 1000x700 canvas');
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value) && value >= 0)
    && district.label[0] <= 1000 && district.label[1] <= 700,
    district.name + ' has an invalid label');
}
assert(districtByName.size === 290, 'all 290 constituencies must be mapped');
assert(weightSum === 25425975, 'constituency weights must sum to 25,425,975');
assert(pathChars > 100000, '290-constituency paths unexpectedly short: ' + pathChars);

const groupIds = new Set();
const covered = new Set();
const groupsByCounty = new Map();
for (const group of config.groups) {
  assert(!groupIds.has(group.id), 'duplicate county group id ' + group.id);
  groupIds.add(group.id);
  assert(group.seats === 1 && group.allocation === 'hare-largest-remainder',
    group.id + ' must be a one-seat Hare/largest-remainder county group');
  assert(group.districtIds.length > 0 && new Set(group.districtIds).size === group.districtIds.length,
    group.id + ' has duplicate or missing districts');
  let countyName = null;
  for (const id of group.districtIds) {
    const district = districtById.get(id);
    assert(district, group.id + ' references unknown district ' + id);
    assert(!covered.has(id), id + ' belongs to multiple county groups');
    covered.add(id);
    countyName = countyName ?? district.region;
    assert(district.region === countyName, group.id + ' mixes counties');
  }
  assert(typeof group.name === 'string' && group.name.includes(countyName)
    && /County woman representative$/.test(group.name), group.id + ' name should identify its county woman seat');
  groupsByCounty.set(countyName, group);
}
assert(covered.size === 290 && [...districtById.keys()].every(id => covered.has(id)),
  'county groups must partition all 290 constituencies');
assert(groupsByCounty.size === 47, 'county groups must cover all 47 counties');
for (const county of reference.counties) {
  const group = groupsByCounty.get(county.name);
  assert(group, 'missing county group for ' + county.name);
  const expected = reference.constituencies
    .filter(c => c.countyName === county.name)
    .sort((a, b) => a.code - b.code)
    .map(c => 'ke-' + String(c.code).padStart(3, '0') + '-' + c.id);
  assert(JSON.stringify(group.districtIds) === JSON.stringify(expected),
    county.name + ' group should list its constituencies in code order');
}

// Geographic orientation (north up, west left) and source strings.
const labelOf = name => districtByName.get(name).label;
assert(labelOf('Mandera East')[1] < labelOf('Voi')[1], 'map is upside down: Mandera East should be above Voi');
assert(labelOf('Turkana North')[1] < labelOf('Kajiado South')[1], 'map is upside down: Turkana North above Kajiado South');
assert(labelOf('Moyale')[1] < labelOf('Lamu West')[1], 'map is upside down: Moyale above Lamu West');
assert(labelOf('Westlands')[0] < labelOf('Embakasi East')[0], 'map is mirrored: Westlands should be left of Embakasi East');
assert(labelOf('Westlands')[0] < labelOf('Garissa Township')[0], 'map is mirrored: Westlands left of Garissa Township');
assert(labelOf('Bondo')[0] < labelOf('Garissa Township')[0], 'map is mirrored: Bondo left of Garissa Township');

// 5. Curated five-bloc profiles: recompute from reference and county base profiles.
const heuristic = reference.profileHeuristic;
assert(heuristic.partyAdjustment === 0.75 && heuristic.youthAdjustment === 0.5 && heuristic.floor === 0.01,
  'documented profile heuristic constants changed');
assert(Array.isArray(heuristic.defaultPartyBlocWeights)
  && heuristic.defaultPartyBlocWeights.length === 5, 'default party-bloc weights missing');
for (const [party, vector] of Object.entries(heuristic.partyBlocWeights)) {
  assert(Array.isArray(vector) && vector.length === 5 && vector.every(v => v > 0 && v < 1),
    'party-bloc vector invalid for ' + party);
  assert(Math.abs(vector.reduce((sum, v) => sum + v, 0) - 1) < 1e-4,
    'party-bloc vector must sum to 1 for ' + party);
}
for (const key of ['UDA', 'ODM', 'JP', 'WDM', 'DAP-K', 'ANC', 'FORD-KENYA', 'KANU', 'UDM', 'IND']) {
  assert(heuristic.partyBlocWeights[key], 'missing party-bloc vector for ' + key);
}
assert(Math.abs(heuristic.defaultPartyBlocWeights.reduce((sum, v) => sum + v, 0) - 1) < 1e-4,
  'default party-bloc weights must sum to 1');

function signalFor(parties) {
  const total = Object.values(parties).reduce((sum, v) => sum + v, 0);
  if (total <= 0) throw new Error('empty party vote map');
  const out = [0, 0, 0, 0, 0];
  for (const [party, votes] of Object.entries(parties)) {
    const vector = heuristic.partyBlocWeights[party] ?? heuristic.defaultPartyBlocWeights;
    for (let i = 0; i < 5; i += 1) out[i] += (votes / total) * vector[i];
  }
  return out;
}
const countyPooledParties = new Map();
const countyYouthTotals = new Map();
for (const entry of reference.constituencies) {
  let pooled = countyPooledParties.get(entry.countyName);
  if (!pooled) {
    pooled = {};
    countyPooledParties.set(entry.countyName, pooled);
    countyYouthTotals.set(entry.countyName, { youth: 0, total: 0 });
  }
  for (const [party, votes] of Object.entries(entry.mp2022.parties)) {
    pooled[party] = (pooled[party] ?? 0) + votes;
  }
  const totals = countyYouthTotals.get(entry.countyName);
  totals.youth += entry.youthRegistered2026;
  totals.total += entry.registeredVoters2026;
}
const countySignals = new Map([...countyPooledParties.entries()].map(([name, parties]) => [name, signalFor(parties)]));
function expectedBlocs(entry) {
  const countyBlocs = countyBlocsByName.get(entry.countyName);
  const countySignal = countySignals.get(entry.countyName);
  const signal = signalFor(entry.mp2022.parties);
  const values = BLOCS.map((bloc, i) => countyBlocs[bloc] + heuristic.partyAdjustment * (signal[i] - countySignal[i]));
  const youthShare = entry.youthRegistered2026 / entry.registeredVoters2026;
  const countyYouth = countyYouthTotals.get(entry.countyName);
  const delta = heuristic.youthAdjustment * (youthShare - countyYouth.youth / countyYouth.total);
  values[1] += delta;
  let others = 0;
  for (let i = 0; i < 5; i += 1) if (i !== 1) others += values[i];
  if (Math.abs(delta) > 1e-12 && others > 0) {
    for (let i = 0; i < 5; i += 1) {
      if (i !== 1) values[i] -= delta * values[i] / others;
    }
  }
  const floored = values.map(value => Math.max(heuristic.floor, value));
  const grand = floored.reduce((sum, value) => sum + value, 0);
  const rounded = {};
  let accumulated = 0;
  for (let i = 0; i < 4; i += 1) {
    rounded[BLOCS[i]] = Math.round(floored[i] / grand * 10000) / 10000;
    accumulated += rounded[BLOCS[i]];
  }
  rounded[BLOCS[4]] = Math.round((1 - accumulated) * 10000) / 10000;
  return rounded;
}

const profileSignatures = new Set();
const weightedMix = Object.fromEntries(BLOCS.map(id => [id, 0]));
for (const district of config.districts) {
  const ref = refByName.get(district.name);
  const expected = expectedBlocs(ref);
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5 && BLOCS.every(id => typeof blocs[id] === 'number'),
    district.name + ' must carry all five game blocs');
  const total = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.001, district.name + ' bloc shares sum to ' + total);
  assert(Object.values(blocs).every(value => Number.isFinite(value) && value > 0 && value < 1),
    district.name + ' has an invalid bloc share');
  for (const id of BLOCS) {
    assert(Math.abs(blocs[id] - expected[id]) <= 0.00011,
      district.name + ' bloc ' + id + ' mismatch: ' + blocs[id] + ' vs ' + expected[id]);
    weightedMix[id] += blocs[id] * district.weight;
  }
  profileSignatures.add(BLOCS.map(id => blocs[id].toFixed(4)).join('/'));
}
for (const id of BLOCS) weightedMix[id] /= weightSum;
assert(profileSignatures.size === 290, 'all 290 constituency profiles must be distinct, found ' + profileSignatures.size);
const expectedMix = {
  hustler_nation_loyalists: 0.3319,
  gen_z_tribeless_activists: 0.1702,
  mount_kenya_pragmatists: 0.1196,
  broad_based_coalitionists: 0.342,
  marginalized_pastoralists: 0.0362,
};
for (const id of BLOCS) {
  assert(Math.abs(weightedMix[id] - expectedMix[id]) < 0.001,
    'weighted national mix mismatch for ' + id + ': ' + weightedMix[id] + ' vs ' + expectedMix[id]);
}
assert(districtByName.get('Westlands').blocs.gen_z_tribeless_activists > 0.35
  && districtByName.get('Westlands').blocs.gen_z_tribeless_activists
    > districtByName.get('Westlands').blocs.hustler_nation_loyalists,
  'Westlands should lean strongly to gen Z tribeless activists');
assert(districtByName.get('Embakasi East').blocs.gen_z_tribeless_activists > 0.35,
  'Embakasi East should lean strongly to gen Z tribeless activists');
assert(districtByName.get('Nyeri Town').blocs.mount_kenya_pragmatists > 0.45,
  'Nyeri Town should lean to Mount Kenya pragmatists');
assert(districtByName.get('Mandera West').blocs.marginalized_pastoralists > 0.15
  && districtByName.get('Tiaty').blocs.marginalized_pastoralists > 0.2,
  'Mandera West and Tiaty should carry strong marginalized pastoralist shares');
assert(districtByName.get('Alego Usonga').blocs.broad_based_coalitionists > 0.75
  && districtByName.get('Bondo').blocs.broad_based_coalitionists > 0.75,
  'Siaya constituencies should lean to broad-based coalitionists');
assert(districtByName.get('Soy').blocs.hustler_nation_loyalists > 0.6,
  'Soy should lean to hustler nation loyalists');
assert(districtByName.get('Kisumu Central').blocs.gen_z_tribeless_activists > 0.35,
  'Kisumu Central should carry an urban gen Z share');

// 6. Allocation: 290 FPTP district seats + 47 one-seat county woman groups.
const ids = [1, 2, 3, 4];
const uniform = { 1: 40000, 2: 30000, 3: 20000, 4: 10000 };
const tallies = config.districts.map(d => ({ districtId: d.id, votes: { ...uniform } }));
const result = allocateDistrictSeats('parallel-mixed', config, tallies, ids);
assert(result.mode === 'parallel-mixed', 'allocation mode mismatch');
assert(result.totalSeats === 337, 'modelled total seats should be 337, got ' + result.totalSeats);
assert(result.districts.length === 290, 'allocation should return 290 district results');
assert(result.groups.length === 47, 'allocation should return 47 county group results');
assert(result.districts.every(d => d.winners.length === 1 && d.winners[0] === 1 && d.seats['1'] === 1),
  'uniform fixture: party 1 should win all 290 constituencies');
const districtSeatTotal = result.districts.reduce((sum, d) =>
  sum + Object.values(d.seats).reduce((a, b) => a + b, 0), 0);
const groupSeatTotal = result.groups.reduce((sum, g) =>
  sum + Object.values(g.seats).reduce((a, b) => a + b, 0), 0);
assert(districtSeatTotal === 290 && groupSeatTotal === 47, 'seat tier totals must be 290 + 47');
const partySeatTotal = Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0);
assert(partySeatTotal === 337 && result.seatsByParty['1'] === 337,
  'parallel-mixed seats must simply add district and county-group seats (no compensation)');
const groupDefs = new Map(config.groups.map(group => [group.id, group]));
for (const groupResult of result.groups) {
  const def = groupDefs.get(groupResult.groupId);
  assert(def, 'group result references unknown group ' + groupResult.groupId);
  const groupSeatSum = Object.values(groupResult.seats).reduce((a, b) => a + b, 0);
  assert(groupSeatSum === 1 && groupResult.seats['1'] === 1,
    def.name + ' should award its single seat to party 1 in the uniform fixture');
}

// Varied fixture: county group seat follows the county-wide raw vote sum.
const variedTallies = config.districts.map(d => {
  if (d.region === 'Nyeri') return { districtId: d.id, votes: { 1: 100, 2: 200, 3: 300, 4: 400 } };
  if (d.region === 'Mombasa') return { districtId: d.id, votes: { 1: 200, 2: 100, 3: 400, 4: 300 } };
  return { districtId: d.id, votes: { ...uniform } };
});
const varied = allocateDistrictSeats('parallel-mixed', config, variedTallies, ids);
const variedGroup = varied.groups.find(g => g.groupId === groupsByCounty.get('Nyeri').id);
assert(variedGroup && variedGroup.seats['4'] === 1
  && Object.values(variedGroup.seats).reduce((a, b) => a + b, 0) === 1,
  'Nyeri county woman seat should follow the county-wide party vote leader');
const mombasaGroup = varied.groups.find(g => g.groupId === groupsByCounty.get('Mombasa').id);
assert(mombasaGroup && mombasaGroup.seats['3'] === 1
  && Object.values(mombasaGroup.seats).reduce((a, b) => a + b, 0) === 1,
  'Mombasa county woman seat should follow the county-wide party vote leader');
assert(varied.seatsByParty['1'] + varied.seatsByParty['2'] + varied.seatsByParty['3'] + varied.seatsByParty['4'] === 337,
  'varied fixture seat totals should still sum to 337');

// Zero-vote guard.
const zero = allocateDistrictSeats('parallel-mixed', config, config.districts.map(d => ({
  districtId: d.id, votes: {},
})), ids);
assert(Object.values(zero.seatsByParty).reduce((sum, n) => sum + n, 0) === 0,
  'zero-vote election must award no seats');
assert(zero.totalSeats === 337, 'zero-vote election still reports 337 modelled seats');
assert(zero.districts.every(d => d.winners.length === 0), 'zero-vote districts must have no winner');
assert(zero.groups.every(g => Object.keys(g.seats).length === 0), 'zero-vote county groups must be empty');

// 7. Save normalization round-trip and rejection for the National Assembly.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 5400, scale: 10000, headOfGovernmentTitle: 'President' };
const candidate = (id, preset, extra = {}) => ({
  id,
  party: preset.party,
  name: preset.name,
  colour: preset.colour,
  vals: [preset.prog_cons, preset.nat_glob, preset.env_eco, preset.soc_cap, preset.pac_mil, preset.auth_ana, preset.rel_sec],
  ...extra,
});
const candidates = PARTY_PRESETS.slice(0, 4).map((preset, i) => candidate(i + 1, preset, i === 0 ? { is_player: true } : {}));
const rawSave = {
  country: 'KENYA',
  phase: 'campaign',
  totalPolls: 12,
  currentPoll: 12,
  completedCampaignWeeks: 12,
  countryData,
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'parallel-mixed' },
  districtResults: result,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Kenya National Assembly parallel-mixed save should normalize');
assert(normalized.electoralSystem?.mode === 'parallel-mixed', 'parallel-mixed mode must survive normalization');
assert(normalized.districtResults?.mode === 'parallel-mixed', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 337, 'save districtResults totalSeats should be 337');
assert(normalized.districtResults?.districts.length === 290, 'save should keep 290 constituency results');
assert(normalized.districtResults?.groups.length === 47, 'save should keep 47 county group results');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(result.seatsByParty),
  'save should preserve National Assembly seat totals');

const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...wrongTotal.districtResults, totalSeats: 336 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  'save with 336 total seats must be rejected');
const wrongGroupSeats = structuredClone(rawSave);
wrongGroupSeats.districtResults.groups = wrongGroupSeats.districtResults.groups.map((g, i) =>
  i === 0 ? { ...g, seats: { 1: 2 } } : g);
assert(normalizeGameState(wrongGroupSeats)?.districtResults === undefined,
  'save with a two-seat county group must be rejected');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = missingGroup.districtResults.groups.slice(0, 46);
assert(normalizeGameState(missingGroup)?.districtResults === undefined,
  'save missing a county group must be rejected');
const badPartySum = structuredClone(rawSave);
badPartySum.districtResults.seatsByParty = { 1: 336 };
assert(normalizeGameState(badPartySum)?.districtResults === undefined,
  'save with inconsistent seatsByParty total must be rejected');
const twoWinners = structuredClone(rawSave);
twoWinners.districtResults.districts = twoWinners.districtResults.districts.map((d, i) =>
  i === 0 ? { ...d, winners: [1, 2], seats: { 1: 1, 2: 1 } } : d);
assert(normalizeGameState(twoWinners)?.districtResults === undefined,
  'single-member constituency with two winners must be rejected');

const withPrev = structuredClone(rawSave);
withPrev.previousElection = {
  seatsByParty: {
    [candidates[0].party]: 200, [candidates[1].party]: 100,
    [candidates[2].party]: 25, [candidates[3].party]: 12,
  },
  parties: candidates.map(c => c.party),
  mode: 'parallel-mixed',
  term: 1,
};
withPrev.sittingParliament = {
  seatsByParty: withPrev.previousElection.seatsByParty,
  parties: withPrev.previousElection.parties,
  totalSeats: 337,
  mode: 'parallel-mixed',
  term: 1,
};
const normalizedPrev = normalizeGameState(withPrev);
assert(normalizedPrev?.previousElection?.mode === 'parallel-mixed' && normalizedPrev.previousElection.term === 1,
  'previousElection must accept parallel-mixed 337-seat results');
assert(normalizedPrev?.sittingParliament?.mode === 'parallel-mixed'
  && normalizedPrev.sittingParliament.totalSeats === 337,
  'sittingParliament must accept parallel-mixed 337 seats');

// 8. Atlas and Declaration Night reveal.
const state = normalized;
state.pollResults = candidates.map((c, index) => ({
  candidate: c,
  votes: 400 - index * 80,
  percentage: (4 - index) / 10 * 100,
  seats: result.seatsByParty[String(c.id)] ?? 0,
}));
state.initialPollResults = Object.fromEntries(state.pollResults.map(r => [r.candidate.party, r.percentage]));
state.previousPollResults = { ...state.initialPollResults };
const model = buildAtlasModel(state);
assert(model, 'Atlas model should build for Kenya National Assembly results');
assert(model.isParallelMixed && model.isFptp && !model.nationalList,
  'Atlas flags should identify parallel mixed-member majoritarian mode');
assert(model.totalSeats === 337 && model.majoritySeats === 169,
  'Atlas majority should be 169 of 337 modelled seats, got ' + model.majoritySeats + ' of ' + model.totalSeats);
assert(model.districts.length === 290, 'Atlas should expose 290 constituencies');
assert(model.regions.length === 47, 'Atlas should expose 47 county regions');
assert(model.unitWords.district.one === 'constituency' && model.unitWords.district.many === 'constituencies'
  && model.unitWords.district.label === 'Constituencies', 'constituency unit words mismatch');
assert(model.unitWords.region.one === 'county' && model.unitWords.region.many === 'counties'
  && model.unitWords.region.label === 'Counties', 'county unit words mismatch');
assert(model.countryTitle === 'Kenya' && displayCountryName('KENYA') === 'Kenya', 'country display name mismatch');
assert(winnerModeNoun(model) === 'district winner', 'winner noun for parallel-mixed should be district winner');
const regionByName = new Map(model.regions.map(r => [r.name, r]));
assert(regionByName.get('Nairobi')?.totalSeats === 18,
  'Nairobi region should sum 17 constituency seats + 1 county woman seat = 18');
assert(regionByName.get('Mombasa')?.totalSeats === 7,
  'Mombasa region should sum 6 constituency seats + 1 county woman seat = 7');
const regionSeatTotal = model.regions.reduce((sum, r) => sum + r.totalSeats, 0);
assert(regionSeatTotal === 337, 'all 47 county regions should total 337 seats, got ' + regionSeatTotal);
assert(model.seatParties.reduce((sum, p) => sum + p.seats, 0) === 337,
  'Atlas party seats should sum to 337');
assert(model.result.groups.length === 47, 'Atlas result should keep 47 county group results');
const nairobiDistrict = model.districtMap.get('ke-001-changamwe');
assert(nairobiDistrict && nairobiDistrict.region === 'Mombasa' && nairobiDistrict.method === 'fptp'
  && nairobiDistrict.winnerId === '1', 'Changamwe should map to Mombasa and party 1');

const plan = buildAtlasRevealPlan(model);
assert(plan, 'Declaration Night plan should build');
assert(plan.steps.length === 337, 'reveal should declare 290 constituencies + 47 county women seats = 337 steps');
assert(plan.totalSeats === 337, 'reveal totalSeats should be 337');
assert(plan.districtOrder.length === 290 && new Set(plan.districtOrder).size === 290,
  'reveal should declare 290 unique constituency paths');
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 337,
  'reveal steps should award all 337 modelled seats');
const prSteps = plan.steps.filter(step => step.id.startsWith('pr:'));
assert(prSteps.length === 47 && prSteps.every(step => step.seatsCount === 1 && step.districtIds.length === 0),
  '47 county woman group waves should each award one seat without re-declaring districts');

console.log('Kenya National Assembly verification');
console.log('  Base: 47 counties · 22,110,015 registered voters · presidential 25% in 24/47 spread preserved');
console.log('  National Assembly layer: 290 constituencies + 47 one-seat county groups = 337 modelled seats (of 349)');
console.log('  2022 MP candidate archive cross-checked against Gazette 9950: 290/290 winning parties, 13 vote differences');
console.log('  2026 register status: 25,425,975 constituency voters (headline 25,442,749); 13 nominated seats not modelled');
console.log('  Geometry: OCHA COD-AB / geoBoundaries KEN ADM2 290 features · 0 duplicate profiles · 337-step reveal');
console.log('Assertions passed: copy, base preservation, reference, geometry, profiles, allocation, save, Atlas, reveal.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kenya-districts-'));
try {
  const entry = path.join(tempDir, 'verify-kenya-districts.ts');
  const bundle = path.join(tempDir, 'verify-kenya-districts.mjs');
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
  execFileSync(process.execPath, [bundle], { cwd: root, env: { ...process.env, KENYA_VERIFY_ROOT: root }, stdio: 'inherit' });
} catch (error) {
  if (error?.stderr?.length) console.error(String(error.stderr));
  if (error?.stdout?.length) console.error(String(error.stdout));
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
