#!/usr/bin/env node
// Deterministic verification for the PORTUGAL Assembly of the Republic map,
// official 2025 apportionment, D'Hondt per-constituency allocation, official
// 2025 constituency-vote-derived bloc profiles and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/portugal-2025-results.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Portugal district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/portugal-2025-results.json is missing');
if (!fs.existsSync(countriesFile)) fail('public/data/countries.json is missing');
if (!fs.existsSync(partiesFile)) fail('public/data/parties.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const reference = JSON.parse(fs.readFileSync(referenceFile, 'utf8'));
const countries = JSON.parse(fs.readFileSync(countriesFile, 'utf8'));
const partyCatalog = JSON.parse(fs.readFileSync(partiesFile, 'utf8'));
const portugalBlocs = (countries.PORTUGAL?.blocs ?? []).map(bloc => bloc.id);
if (portugalBlocs.length !== 5) fail(`PORTUGAL in countries.json should define five blocs, found ${portugalBlocs.length}`);
const portugalAllPresets = partyCatalog.PORTUGAL ?? [];
if (portugalAllPresets.length !== 7) fail(`PORTUGAL in parties.json should define seven party presets, found ${portugalAllPresets.length}`);
const portugalPresets = portugalAllPresets.slice(0, 5);

const harness = `
import {
  allocateDistrictSeats,
  mandateScores,
  mandateShareForCandidate,
  mandateShareForParties,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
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
  presidentialSpreadInfo,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  summarizePresidentialUnits,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { buildAtlasModel, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const REFERENCE = ${JSON.stringify(reference)};
const COUNTRY_BLOCS = ${JSON.stringify(portugalBlocs)};
const PORTUGAL_COUNTRY = ${JSON.stringify(countries.PORTUGAL)};
const PORTUGAL_PRESETS = ${JSON.stringify(portugalPresets)};

const EXPECTED_SEATS = {
  aveiro: 16, beja: 3, braga: 19, braganca: 3, 'castelo-branco': 4,
  coimbra: 9, evora: 3, faro: 9, guarda: 3, leiria: 10, lisbon: 48,
  portalegre: 2, porto: 40, santarem: 9, setubal: 19,
  'viana-do-castelo': 5, 'vila-real': 5, viseu: 8, azores: 5, madeira: 6,
  europe: 2, 'rest-of-world': 2,
};
const EXPECTED_NAMES = {
  aveiro: 'Aveiro', beja: 'Beja', braga: 'Braga', braganca: 'Bragança',
  'castelo-branco': 'Castelo Branco', coimbra: 'Coimbra', evora: 'Évora', faro: 'Faro',
  guarda: 'Guarda', leiria: 'Leiria', lisbon: 'Lisbon', portalegre: 'Portalegre',
  porto: 'Porto', santarem: 'Santarém', setubal: 'Setúbal',
  'viana-do-castelo': 'Viana do Castelo', 'vila-real': 'Vila Real', viseu: 'Viseu',
  azores: 'Azores', madeira: 'Madeira', europe: 'Europe', 'rest-of-world': 'Rest of World',
};
const EXPECTED_REGIONS = {
  aveiro: 'Mainland', beja: 'Mainland', braga: 'Mainland', braganca: 'Mainland',
  'castelo-branco': 'Mainland', coimbra: 'Mainland', evora: 'Mainland', faro: 'Mainland',
  guarda: 'Mainland', leiria: 'Mainland', lisbon: 'Mainland', portalegre: 'Mainland',
  porto: 'Mainland', santarem: 'Mainland', setubal: 'Mainland',
  'viana-do-castelo': 'Mainland', 'vila-real': 'Mainland', viseu: 'Mainland',
  azores: 'Azores', madeira: 'Madeira', europe: 'Europe', 'rest-of-world': 'Rest of World',
};

function sumRecord(record) {
  return Object.values(record ?? {}).reduce((sum, value) => sum + value, 0);
}
function sumSeats(record) {
  return sumRecord(record);
}
function round4(value) {
  return Math.round(value * 10000) / 10000;
}

// Official 2025 apportionment: 20 domestic constituencies share 226 seats by
// D'Hondt on the 20 March 2025 elector roll; Europe and Rest of World elect 2
// each. This reproduces CNE Mapa Oficial n.º 1/2025 exactly.
function referenceApportion(entries, seats) {
  const allocation = Object.fromEntries(entries.map(entry => [entry.id, 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const entry of entries) {
      const q = entry.weight / (allocation[entry.id] + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && (entry.weight > entries.find(item => item.id === best).weight
          || (entry.weight === entries.find(item => item.id === best).weight && entry.id < best)))) {
        best = entry.id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    allocation[best] += 1;
  }
  return allocation;
}

// Independent D'Hondt reference for fixtured district votes (no threshold).
function referenceDHondt(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const value = votes[String(id)] ?? 0;
      if (value <= 0) continue;
      const won = result[String(id)];
      const q = value / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && (value > (votes[String(best)] ?? 0)
          || (value === (votes[String(best)] ?? 0) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

function deriveBlocs(row) {
  const v = row.votes;
  const other = row.validVotes - v.ad - v.ps - v.ch - v.il;
  const values = [v.ps, v.ad, v.ch, v.il, other];
  const total = values.reduce((sum, value) => sum + value, 0);
  const raw = Object.fromEntries(COUNTRY_BLOCS.map((id, index) => [id, values[index] / total]));
  return { raw, other };
}

// 1. Reference data and official apportionment consistency.
assert(REFERENCE.constituencies.length === 22, 'reference must list 22 constituencies');
assert(Object.keys(EXPECTED_SEATS).length === 22, 'seat table reference must cover 22 constituencies');
assert(sumRecord(EXPECTED_SEATS) === 230, 'reference seat table must sum to 230');
assert(REFERENCE.meta.chamber === 230 && REFERENCE.meta.majoritySeats === 116,
  'reference chamber/majority metadata must be 230 / 116');
assert(REFERENCE.meta.totalElectors === 10850615, 'reference elector total must be 10,850,615');
assert(REFERENCE.meta.totalValidVotes === 6059321, 'reference valid-vote total must be 6,059,321');
assert(REFERENCE.meta.totalsByList.ad === 2008488 && REFERENCE.meta.totalsByList.ps === 1442546
  && REFERENCE.meta.totalsByList.ch === 1438554 && REFERENCE.meta.totalsByList.il === 338974,
  'reference party totals must match the official CNE totals');
assert(REFERENCE.constituencies.reduce((sum, row) => sum + row.electors, 0) === 10850615,
  'reference elector weights must sum to 10,850,615');
assert(REFERENCE.constituencies.reduce((sum, row) => sum + row.validVotes, 0) === 6059321,
  'reference valid votes must sum to 6,059,321');
for (const key of ['ad', 'ps', 'ch', 'il']) {
  assert(REFERENCE.constituencies.reduce((sum, row) => sum + row.votes[key], 0) === REFERENCE.meta.totalsByList[key],
    'reference ' + key + ' vote total mismatch');
}
for (const row of REFERENCE.constituencies) {
  assert(row.seats === EXPECTED_SEATS[row.id], 'reference seat mismatch for ' + row.id);
  const voteSum = row.votes.ad + row.votes.ps + row.votes.ch + row.votes.il;
  assert(voteSum <= row.validVotes, row.id + ' party votes exceed valid votes');
  assert(row.validVotes - voteSum > 0, row.id + ' residual other vote share should be positive');
}
const domesticRows = REFERENCE.constituencies.filter(row => row.geoIso);
const emigrationRows = REFERENCE.constituencies.filter(row => !row.geoIso);
assert(domesticRows.length === 20 && emigrationRows.length === 2, 'expected 20 domestic + 2 emigration constituencies');
assert(sumRecord(Object.fromEntries(domesticRows.map(row => [row.id, row.seats]))) === 226,
  'domestic constituencies must elect 226 deputies');
assert(emigrationRows.every(row => row.seats === 2), 'Europe and Rest of World must elect 2 deputies each');
const computedApportionment = referenceApportion(domesticRows.map(row => ({ id: row.id, weight: row.electors })), 226);
for (const row of domesticRows) {
  assert(computedApportionment[row.id] === row.seats,
    "D'Hondt apportionment mismatch for " + row.id + ': computed ' + computedApportionment[row.id] + ', official ' + row.seats);
}

// 2. Config, provenance, districts, groups and modes.
const config = getCountryDistricts('PORTUGAL');
assert(config, 'PORTUGAL is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Portugal mapKind should be admin, found ' + config.mapKind);
assert(config.districts.length === 22, 'expected 22 constituencies, found ' + config.districts.length);
assert(config.groups.length === 22, 'expected 22 seat groups, found ' + config.groups.length);
assert(config.thresholds === undefined, 'Portugal must not configure a national threshold');
assert(/geoBoundaries/.test(config.source?.source ?? '') && /CNE/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and CNE');
assert(/Lei n.º 14\\/79/.test(config.source?.source ?? ''), 'source attribution should cite Lei n.º 14/79');
assert(/ODbL|Open Data Commons/.test(config.source?.license ?? ''), 'source licence should record ODbL');
assert(/schematic|non-geographic/i.test(config.source?.note ?? ''), 'source note should mark the overseas tiles as schematic');
assert(/north-up/i.test(config.source?.note ?? ''), 'source note should describe the north-up projection');

const referenceById = new Map(REFERENCE.constituencies.map(row => [row.id, row]));
const districtById = new Map();
const districtIds = new Set();
const regionCounts = {};
for (const district of config.districts) {
  assert(typeof district.id === 'string' && !districtIds.has(district.id), 'duplicate or invalid district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  const row = referenceById.get(district.id);
  assert(row, 'unexpected constituency ' + district.id);
  assert(district.name === EXPECTED_NAMES[district.id],
    district.id + ' name expected ' + EXPECTED_NAMES[district.id] + ', found ' + district.name);
  assert(district.nation === 'Portugal', district.id + ' nation should be Portugal, found ' + district.nation);
  assert(district.region === EXPECTED_REGIONS[district.id],
    district.id + ' region expected ' + EXPECTED_REGIONS[district.id] + ', found ' + district.region);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  assert(district.weight === row.electors, district.id + ' weight must equal the official 20 March 2025 elector count');
  assert(Number.isFinite(district.weight) && district.weight > 0, district.id + ' has invalid weight');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    district.id + ' has no SVG path');
  assert(!/NaN|Infinity/.test(district.path), district.id + ' path contains invalid numbers');
  assert(Array.isArray(district.label) && district.label.length === 2
    && district.label.every(value => Number.isFinite(value))
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700, district.id + ' label is outside the 1000x700 canvas');

  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === 5 && COUNTRY_BLOCS.every(id => blocKeys.includes(id)),
    district.id + ' must use exactly the five PORTUGAL blocs');
  assert(COUNTRY_BLOCS.every(id => (district.blocs[id] ?? 0) > 0),
    district.id + ' must have positive shares for all five blocs');
  const blocSum = sumRecord(district.blocs);
  assert(Math.abs(blocSum - 1) < 1e-9, district.id + ' bloc shares sum to ' + blocSum);
  const derived = deriveBlocs(row);
  for (const id of COUNTRY_BLOCS) {
    assert(Math.abs(district.blocs[id] - derived.raw[id]) < 0.0002,
      district.id + ' bloc ' + id + ' differs from the official 2025 vote-derived share');
  }
  assert(row.votes.ad > 0 && row.votes.ps > 0 && row.votes.ch > 0 && row.votes.il > 0,
    district.id + ' reference rows must have positive AD/PS/CH/IL votes');
}
assert(regionCounts.Mainland === 18 && regionCounts.Azores === 1 && regionCounts.Madeira === 1
  && regionCounts.Europe === 1 && regionCounts['Rest of World'] === 1,
  'Portugal should have 18 Mainland constituencies plus four single-constituency regions');
assert(referenceById.get('azores').adList === 'PPD/PSD.CDS-PP.PPM (PSD/CDS/PPM)',
  'Azores AD row should be the PSD/CDS/PPM list');
assert(sumRecord(Object.fromEntries(config.districts.map(d => [d.id, d.weight]))) === 10850615,
  'district weights must sum to the official 10,850,615 electors');

const seenGroups = new Set();
let totalSeats = 0;
for (const group of config.groups) {
  assert(!seenGroups.has(group.id), 'duplicate group id ' + group.id);
  seenGroups.add(group.id);
  assert(group.id in EXPECTED_SEATS, 'unexpected group ' + group.id);
  assert(group.name === EXPECTED_NAMES[group.id], 'group ' + group.id + ' name mismatch');
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    'group ' + group.id + ' must map exactly one constituency');
  assert(group.seats === EXPECTED_SEATS[group.id],
    group.id + ': expected ' + EXPECTED_SEATS[group.id] + ' seats, found ' + group.seats);
  assert(group.allocation === 'd-hondt', group.id + " should use D'Hondt");
  assert(group.threshold === undefined, group.id + ' must not set a legal threshold');
  assert(group.thresholdVoteGroupIds === undefined, group.id + ' must not set thresholdVoteGroupIds');
  assert(group.majorityBonus === undefined, group.id + ' must not set a majority bonus');
  totalSeats += group.seats;
}
assert(totalSeats === 230, 'expected 230 Assembly seats, found ' + totalSeats);
assert(config.districts.every(district => seenGroups.has(district.id)), 'every constituency needs a seat group');
assert(EXPECTED_SEATS.lisbon === 48 && EXPECTED_SEATS.porto === 40 && EXPECTED_SEATS.braga === 19
  && EXPECTED_SEATS.setubal === 19 && EXPECTED_SEATS.aveiro === 16 && EXPECTED_SEATS.portalegre === 2
  && EXPECTED_SEATS.europe === 2 && EXPECTED_SEATS['rest-of-world'] === 2,
  'official 2025 apportionment spot checks failed');
assert(districtById.get('lisbon').weight > districtById.get('porto').weight
  && districtById.get('porto').weight > districtById.get('braga').weight
  && districtById.get('braga').weight > districtById.get('portalegre').weight,
  'elector weights are out of order');
assert(districtById.get('europe').weight > districtById.get('rest-of-world').weight,
  'emigration elector weights are out of order');

// Modes and copy.
assert(JSON.stringify(availableElectionModes('PORTUGAL')) === JSON.stringify(['district-pr', 'national-pr']),
  'unexpected Portugal modes ' + JSON.stringify(availableElectionModes('PORTUGAL')));
assert(!availableElectionModes('PORTUGAL').includes('district-fptp'), 'Portugal should not offer FPTP');
assert(!isNationalListMode('PORTUGAL', 'district-pr'), 'Portugal is 22 separate constituency groups, not one national list');
assert(districtSeatCount('PORTUGAL', 'district-pr') === 230, 'districtSeatCount for Portugal should be 230');
assert(electionModeLabel('PORTUGAL', 'district-pr') === 'Assembly of the Republic (D’Hondt)',
  'Portugal mode label override missing');
const description = electionModeDescription('PORTUGAL', 'district-pr');
assert(/D.Hondt/.test(description), 'mode description should mention D’Hondt');
assert(/22 constituencies/.test(description), 'mode description should mention 22 constituencies');
assert(/no legal threshold/i.test(description), 'mode description should mention that there is no legal threshold');
assert(/230/.test(description) && /116/.test(description), 'mode description should mention 230 seats and 116 majority');
assert(modeSummary('PORTUGAL', 'district-pr') === '230 seats · 22 constituencies · D’Hondt · no legal threshold',
  'Portugal mode summary mismatch: ' + modeSummary('PORTUGAL', 'district-pr'));
assert(unitWordsForCountry('PORTUGAL').district.one === 'constituency',
  'Portugal district unit word should be constituency');
assert(config.presidentialUnit === 'district',
  'Portugal presidentialUnit should be district, found ' + JSON.stringify(config.presidentialUnit));
assert(config.presidentialUnitLabels?.one === 'constituency' && config.presidentialUnitLabels?.many === 'constituencies',
  'Portugal presidentialUnitLabels should be constituency/constituencies, found ' + JSON.stringify(config.presidentialUnitLabels));
assert(config.presidentialSpread === undefined, 'Portugal should not configure a presidential spread rule');

// 3. North-up / west-left orientation on mainland districts only.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['viana-do-castelo', 'faro'], ['braganca', 'faro'], ['braga', 'lisbon'],
  ['porto', 'setubal'], ['guarda', 'faro'], ['evora', 'faro'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1],
    'map is upside down: ' + north + ' should be above ' + south);
}
for (const [west, east] of [
  ['lisbon', 'braganca'], ['porto', 'braganca'], ['aveiro', 'guarda'],
  ['leiria', 'guarda'], ['setubal', 'evora'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0],
    'map is mirrored: ' + west + ' should be left of ' + east);
}

// 4. D'Hondt fixtures per constituency against an independent reference.
const ids = [1, 2, 3, 4, 5];
const actualTallies = REFERENCE.constituencies.map(row => {
  const other = row.validVotes - row.votes.ad - row.votes.ps - row.votes.ch - row.votes.il;
  return {
    districtId: row.id,
    votes: {
      1: row.votes.ps, // urban_socialists
      2: row.votes.ad, // conservative_traditionalists
      3: row.votes.ch, // anti_establishment_nationalists
      4: row.votes.il, // liberal_reformists
      5: other, // radical_progressives (residual lists)
    },
  };
});
const actualResult = allocateDistrictSeats('district-pr', config, actualTallies, ids);
assert(actualResult.mode === 'district-pr', 'allocation mode mismatch');
assert(actualResult.totalSeats === 230, 'expected totalSeats 230, found ' + actualResult.totalSeats);
assert(actualResult.groups.length === 22, 'expected 22 group allocations, found ' + actualResult.groups.length);
const actualExpectedByParty = Object.fromEntries(ids.map(id => [String(id), 0]));
for (const group of config.groups) {
  const tally = actualTallies.find(entry => entry.districtId === group.id);
  const actualGroup = actualResult.groups.find(entry => entry.groupId === group.id);
  assert(actualGroup, 'missing group result ' + group.id);
  const expected = referenceDHondt(tally.votes, ids, group.seats);
  assert(sumSeats(actualGroup.seats) === group.seats, group.id + ' seat total mismatch');
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      group.id + ' party ' + id + ': expected ' + expected[String(id)] + " D'Hondt seats, found " + (actualGroup.seats[String(id)] ?? 0));
    actualExpectedByParty[String(id)] += expected[String(id)];
  }
}
for (const id of ids) {
  assert((actualResult.seatsByParty[String(id)] ?? 0) === actualExpectedByParty[String(id)],
    'party ' + id + ' aggregate seat mismatch');
}
assert(sumSeats(actualResult.seatsByParty) === 230, 'actual 5-bloc fixture must total 230 seats');
assert(JSON.stringify(actualResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, actualTallies, ids)),
  'allocation must be deterministic');

// Uniform fixture across all 22 groups.
const uniformVotes = { 1: 40000, 2: 30000, 3: 18000, 4: 8000, 5: 4000 };
const uniformTallies = config.districts.map(district => ({ districtId: district.id, votes: uniformVotes }));
const uniformResult = allocateDistrictSeats('district-pr', config, uniformTallies, ids);
assert(uniformResult.totalSeats === 230 && uniformResult.groups.length === 22, 'uniform fixture shape mismatch');
for (const group of config.groups) {
  const actualGroup = uniformResult.groups.find(entry => entry.groupId === group.id);
  const expected = referenceDHondt(uniformVotes, ids, group.seats);
  for (const id of ids) {
    assert((actualGroup.seats[String(id)] ?? 0) === expected[String(id)],
      'uniform fixture ' + group.id + ' party ' + id + ' mismatch');
  }
}
assert(sumSeats(uniformResult.seatsByParty) === 230, 'uniform fixture must total 230 seats');

// D'Hondt vs Sainte-Laguë must actually differ for this chamber.
const sainteLagueConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, allocation: 'sainte-lague' })),
};
const sainteLagueResult = allocateDistrictSeats('district-pr', sainteLagueConfig, actualTallies, ids);
assert(JSON.stringify(sainteLagueResult.seatsByParty) !== JSON.stringify(actualResult.seatsByParty),
  "D'Hondt and Sainte-Laguë should differ on the 5-bloc fixture");

// Zero-vote guard: all-empty balloting awards no seats and never invents seats.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(zeroResult.totalSeats === 230, 'zero-vote result should keep configured chamber size 230');
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote constituencies must award no seats');
assert(zeroResult.groups.every(group => sumSeats(group.seats) === 0), 'zero-vote groups must award no seats');
assert(Object.values(zeroResult.seatsByParty).every(count => count >= 0), 'zero-vote result must not be negative');
// One zero-vote constituency leaves only its own seats unfilled; others allocate normally.
const oneZeroTallies = uniformTallies.map(entry => entry.districtId === 'portalegre'
  ? { districtId: 'portalegre', votes: {} } : entry);
const oneZeroResult = allocateDistrictSeats('district-pr', config, oneZeroTallies, ids);
const portalegreGroup = oneZeroResult.groups.find(group => group.groupId === 'portalegre');
assert(portalegreGroup && sumSeats(portalegreGroup.seats) === 0,
  'a zero-vote Portalegre must award no seats');
assert(oneZeroResult.totalSeats === 230, 'one zero-vote district should keep totalSeats 230');
assert(sumSeats(oneZeroResult.seatsByParty) === 228,
  'one zero-vote 2-seat district should leave 228 seats awarded in the fixture');

// 5. Mandate helpers use allocated seats, not vote shares.
const nationalVotes = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
for (const tally of actualTallies) {
  for (const id of ids) nationalVotes[id] += tally.votes[id];
}
const totalNationalVotes = ids.reduce((sum, id) => sum + nationalVotes[id], 0);
const fixturePolls = ids.map(id => ({
  candidate: {
    id, name: 'Leader ' + id, party: 'Party ' + id, colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 2,
  },
  votes: nationalVotes[id],
  percentage: nationalVotes[id] / totalNationalVotes * 100,
  seats: actualResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (actualResult.seatsByParty[String(id)] ?? 0) / 230 * 100;
assert(Math.abs(mandateShareForCandidate(fixturePolls, 'Party 1') - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return constituency seat share in district mode');
assert(Math.abs(mandateShareForParties(fixturePolls, ['Party 1', 'Party 2'])
  - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum constituency seat shares');
assert(Math.abs((mandateScores(fixturePolls)['Party 1'] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose constituency seat shares');
const topSeatParty = Object.entries(actualResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(fixturePolls)[0].candidate.party === 'Party ' + topSeatParty,
  'sortResultsByMandate should rank by seat totals');
assert(116 / 230 * 100 > 50 && 115 / 230 * 100 <= 50, 'strict majority boundary should be 116 of 230');

// 6. Atlas model: 22 constituencies, 5 regions, 230 seats, 116 majority.
const atlasCandidates = ids.map(id => ({
  id, name: 'Leader ' + id, party: 'Party ' + id, colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: false,
}));
const atlasState = {
  country: 'PORTUGAL',
  countryData: {
    pop: 10120, scale: 1000,
    vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 },
  },
  candidates: atlasCandidates,
  pollResults: fixturePolls.map(poll => ({
    ...poll,
    candidate: atlasCandidates.find(candidate => candidate.id === poll.candidate.id),
  })),
  districtResults: actualResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Portugal district results');
assert(atlas.totalSeats === 230 && atlas.majoritySeats === 116, 'Atlas majority should be 116 of 230');
assert(atlas.districts.length === 22 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 22 constituencies');
assert(atlas.regions.length === 5, 'Atlas should build 5 regions, found ' + atlas.regions.length);
const regionSeats = Object.fromEntries(atlas.regions.map(region => [region.name, region.totalSeats]));
assert(regionSeats.Mainland === 215 && regionSeats.Azores === 5 && regionSeats.Madeira === 6
  && regionSeats.Europe === 2 && regionSeats['Rest of World'] === 2,
  'Atlas regional seat totals mismatch: ' + JSON.stringify(regionSeats));
assert(atlas.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 230,
  'Atlas regional seat totals must sum to 230');
assert(atlas.thresholdSummary === null, 'Portugal has no national threshold summary');
assert(atlas.nationalList === false, 'Portugal is not a national-list PR mode');
assert(atlas.unitWords.district.one === 'constituency', 'Atlas district unit word should be constituency');

// 7. Save normalization round-trip and corruption rejection.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = ids.map(id => ({
  id, party: 'Party ' + id, name: 'Leader ' + id, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
  ...(id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'PORTUGAL', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: { vals, pop: 10120, scale: 1000, headOfGovernmentTitle: 'Prime Minister' },
  candidates,
  playerCandidate: candidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: actualResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Portugal district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Portugal district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Portugal districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 230, 'Portugal totalSeats 230 must survive');
assert(normalized.districtResults?.districts.length === 22, 'Portugal 22 districts must survive');
assert(normalized.districtResults?.groups.length === 22, 'Portugal 22 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(actualResult.seatsByParty),
  'Portugal seatsByParty must survive save round-trip');
const badTotalSave = structuredClone(rawSave);
badTotalSave.districtResults = { ...actualResult, totalSeats: 229 };
assert(normalizeGameState(badTotalSave)?.districtResults === undefined,
  'inconsistent Portugal totalSeats should be dropped during save normalization');
const badGroupSave = structuredClone(rawSave);
badGroupSave.districtResults.groups[0] = { ...badGroupSave.districtResults.groups[0], seats: {} };
assert(normalizeGameState(badGroupSave)?.districtResults === undefined,
  'a group with missing seats should be rejected during save normalization');

// 8. Presidential election mode: two-round national vote with the 22
//    constituencies as a local projection/map layer (18 mainland districts,
//    Azores, Madeira, Europe and Rest of World; the overseas units are
//    schematic non-geographic tiles).
assert(supportsPresidentialCampaign('PORTUGAL'), 'Portugal should offer the presidential campaign type');
assert(presidentialSystemForCountry('PORTUGAL') === 'two-round', 'Portugal presidential system should be two-round');
assert(presidentialSystemLabel('PORTUGAL') === 'Two-round national vote', 'Portugal presidential system label mismatch');
assert(presidentialCampaignSummary('PORTUGAL') === 'Two-round national vote', 'Portugal presidential summary mismatch');
const portugalCard = presidentialCampaignCardDescription('PORTUGAL');
assert(portugalCard.includes('two-round national vote') && portugalCard.includes('validly expressed votes')
  && portugalCard.includes('blank ballots excluded'),
  'Portugal presidential card should describe the two-round national vote and blank-ballot exclusion');
const portugalExplainer = presidentialCampaignExplainer('PORTUGAL');
assert(portugalExplainer.includes('single nationwide constituency')
  && portugalExplainer.includes('more than 50%') && portugalExplainer.includes('blank ballots excluded')
  && portugalExplainer.includes('second round') && portugalExplainer.includes('21st day')
  && portugalExplainer.includes('five-year term')
  && portugalExplainer.includes('22 constituencies')
  && portugalExplainer.includes('do not elect the President'),
  'Portugal presidential explainer should describe the national two-round law, five-year term and local-only 22-constituency map');
const portugalCandidateExplainer = presidentialCandidateExplainer('PORTUGAL');
assert(portugalCandidateExplainer.includes('validly expressed votes')
  && portugalCandidateExplainer.includes('blank ballots excluded')
  && portugalCandidateExplainer.includes('second round'),
  'Portugal candidate explainer should describe the valid-vote majority and second round');

const portugalWeights = presidentialRegionWeights('PORTUGAL');
assert(portugalWeights, 'Portugal presidential constituency weights should resolve');
const portugalWeightKeys = Object.keys(portugalWeights);
assert(portugalWeightKeys.length === 22,
  'Portugal presidential weights should cover 22 constituencies, found ' + portugalWeightKeys.length);
assert(portugalWeightKeys.every(key => districtIds.has(key)),
  'Portugal presidential weights should use the 22 district ids');
const portugalWeightSum = portugalWeightKeys.reduce((sum, key) => sum + portugalWeights[key], 0);
assert(Math.abs(portugalWeightSum - 1) < 1e-9,
  'Portugal presidential weights should sum to 1, got ' + portugalWeightSum);
const portugalWeightTotal = config.districts.reduce((sum, district) => sum + district.weight, 0);
for (const district of config.districts) {
  assert(Math.abs((portugalWeights[district.id] ?? 0) - district.weight / portugalWeightTotal) < 1e-12,
    district.id + ' presidential weight should equal its 2025 elector share');
  assert(presidentialDistrictUnitKey(district, config) === district.id,
    district.id + ' should resolve to its own presidential district unit');
}

const portugalCountry = PORTUGAL_COUNTRY;
const portugalPresets = PORTUGAL_PRESETS;
assert(portugalCountry && Array.isArray(portugalPresets) && portugalPresets.length === 5,
  'PORTUGAL country definition and five-party roster should be loaded for presidential fixtures');
function makePortugalCandidates() {
  return portugalPresets.map((party, index) => createCandidate(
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
function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const portugalFixtureParties = makePortugalCandidates().map(candidate => candidate.party);
const portugalSharesToPollResults = shares => shares.map((percentage, index) => ({
  candidate: makePortugalCandidates()[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const portugalBlocProfiles = [
  [40, 30, 15, 9, 6],
  [25, 38, 12, 15, 10],
  [32, 24, 22, 10, 12],
];
const portugalFixtureBlocStats = (portugalCountry.blocs ?? []).map((bloc, index) => {
  const profile = portugalBlocProfiles[index % portugalBlocProfiles.length];
  const percentages = Object.fromEntries(
    portugalFixtureParties.map((party, partyIndex) => [party, profile[partyIndex]]),
  );
  return {
    blocId: bloc.id,
    blocName: bloc.id,
    week: 1,
    weight: bloc.weight,
    size: 1000,
    percentages,
    leadingParty: portugalFixtureParties[0],
    leadingPercentage: profile[0],
    turnout: 0.9,
    expectedVoters: 1000,
    actualVoters: 900,
    electorate: 1000,
  };
});

function checkPortugalPresidentialBreakdown(label, breakdown, rows) {
  assert(breakdown, label + ': constituency breakdown is missing');
  const units = Object.keys(breakdown.leaders);
  assert(units.length === 22, label + ': expected 22 constituency units, found ' + units.length);
  assert(new Set(units).size === 22, label + ': constituency keys must be unique');
  assert(units.every(unit => districtIds.has(unit) && breakdown.shares[unit]),
    label + ': every presidential unit should be a district id with shares');
  const profiles = new Set(units.map(unit => Object.values(breakdown.shares[unit])
    .map(value => value.toFixed(1))
    .join('/')));
  assert(profiles.size > 1, label + ': constituency share profiles are identical');
  for (const unit of units) {
    const shares = breakdown.shares[unit];
    const values = Object.values(shares);
    assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
      label + ': ' + unit + ' has an invalid share');
    const sum = values.reduce((total, value) => total + value, 0);
    assert(Math.abs(sum - 100) < 0.01, label + ': ' + unit + ' shares sum to ' + sum + ', expected ~100');
    let bestId = rows[0].candidateId;
    let bestValue = -Infinity;
    for (const row of rows) {
      const value = shares[String(row.candidateId)] ?? 0;
      if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
        bestValue = value;
        bestId = row.candidateId;
      }
    }
    assert(breakdown.leaders[unit] === bestId,
      label + ': ' + unit + ' leader ' + breakdown.leaders[unit] + ' does not match top share ' + bestId);
  }
  for (const row of rows) {
    let weighted = 0;
    for (const unit of units) {
      weighted += (portugalWeights[unit] ?? 0) * (breakdown.shares[unit]?.[String(row.candidateId)] ?? 0);
    }
    // Regional district tallies are reconciled inside each region; electorate-weighted
    // averages can differ from the national share by sampling noise in a small poll.
    assert(Math.abs(weighted - row.percentage) < 0.2,
      label + ': ' + row.party + ' weighted constituency average ' + weighted.toFixed(3) + ' differs from national ' + row.percentage.toFixed(3));
  }
}

// 8a. Over-50% fixture: strictly more than 50% of validly expressed votes wins
//     round one outright, with no runoff.
const portugalMajorityCandidates = makePortugalCandidates();
const portugalMajorityPollResults = [52, 24, 12, 7, 5].map((percentage, index) => ({
  candidate: portugalMajorityCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const portugalMajorityRows = toPresidentialResultRows(portugalMajorityPollResults);
const portugalMajorityProjection = projectPresidentialRegions(
  'PORTUGAL',
  portugalFixtureBlocStats,
  portugalMajorityRows,
);
assert(portugalMajorityProjection, 'Portugal majority fixture projection should resolve');
checkPortugalPresidentialBreakdown('majority fixture projection', portugalMajorityProjection, portugalMajorityRows);
const portugalMajorityFinal = finalizePresidentialElection({
  country: 'PORTUGAL',
  results: portugalMajorityPollResults,
  blocStats: portugalFixtureBlocStats,
  votingData: [],
  countryData: portugalCountry,
  candidates: portugalMajorityCandidates,
  pollNumber: 1,
});
assert(portugalMajorityFinal, 'Portugal majority fixture should finalize');
assert(portugalMajorityFinal.system === 'two-round' && portugalMajorityFinal.runoff === false,
  'Portugal majority fixture should record a first-round two-round win without a runoff');
assert(!portugalMajorityFinal.secondRound && !portugalMajorityFinal.finalistIds,
  'Portugal first-round majority should not include runoff fields');
assert(portugalMajorityFinal.winnerId === portugalMajorityCandidates[0].id,
  'Portugal majority fixture should elect the over-50% candidate');
assert(JSON.stringify(portugalMajorityFinal.firstRound.regions) === JSON.stringify(portugalMajorityProjection),
  'Portugal majority finalize breakdown should match the campaign projection');
checkPortugalPresidentialBreakdown('majority fixture final', portugalMajorityFinal.firstRound.regions, portugalMajorityFinal.firstRound.results);

// 8b. Exact-50%/runoff boundary fixture: exactly 50% is not a first-round win.
seedRandom(20260118);
resetEngineState();
const portugalSmallCountry = { ...portugalCountry, pop: 1200, scale: 1 };
const portugalHalfCandidates = makePortugalCandidates();
const portugalHalfVotingData = generateVotingData(portugalSmallCountry);
assignVoterDistricts('PORTUGAL', portugalSmallCountry);
const portugalHalfPoll = conductPoll(portugalHalfVotingData, portugalHalfCandidates, 1, portugalSmallCountry, false);
assert(portugalHalfPoll.blocStats?.length, 'Portugal boundary fixture poll should include bloc statistics');
const portugalHalfResults = [50, 25, 13, 7, 5].map((percentage, index) => ({
  candidate: portugalHalfCandidates[index],
  votes: Math.round(percentage * 10000),
  percentage,
}));
const portugalHalfFinal = finalizePresidentialElection({
  country: 'PORTUGAL',
  results: portugalHalfResults,
  blocStats: portugalFixtureBlocStats,
  votingData: portugalHalfVotingData,
  countryData: portugalSmallCountry,
  candidates: portugalHalfCandidates,
  pollNumber: 1,
});
assert(portugalHalfFinal, 'Portugal exact-50% fixture should finalize');
assert(portugalHalfFinal.system === 'two-round' && portugalHalfFinal.runoff === true
  && !!portugalHalfFinal.secondRound,
  'Portugal fixture with exactly 50% should advance to a runoff');
assert(portugalHalfFinal.finalistIds?.length === 2
  && portugalHalfFinal.finalistIds[0] === portugalHalfCandidates[0].id
  && portugalHalfFinal.finalistIds[1] === portugalHalfCandidates[1].id,
  'Portugal exact-50% fixture finalists should be the top two candidates');
assert(portugalHalfFinal.secondRound.results.length === 2,
  'Portugal exact-50% runoff should contain two finalist rows');
checkPortugalPresidentialBreakdown('exact-50% fixture first round', portugalHalfFinal.firstRound.regions, portugalHalfFinal.firstRound.results);
checkPortugalPresidentialBreakdown('exact-50% fixture runoff', portugalHalfFinal.secondRound.regions, portugalHalfFinal.secondRound.results);
const portugalHalfTransfers = portugalHalfFinal.secondRound.transfers;
assert(Array.isArray(portugalHalfTransfers) && portugalHalfTransfers.length > 0,
  'Portugal runoff fixture should record voter transfer flows');
const portugalHalfFlow = portugalHalfTransfers.reduce((sum, entry) => sum + entry.count, 0);
assert(portugalHalfFlow === portugalHalfVotingData[0].length,
  'Portugal runoff transfers should cover every voter, got ' + portugalHalfFlow + ' expected ' + portugalHalfVotingData[0].length);

// 8c. Seeded campaign poll + finalize: campaign projection matches the
//     finalized first-round breakdown; runoff carries 22-unit breakdowns and
//     transfer flows covering the whole electorate.
seedRandom(20260126);
resetEngineState();
const portugalSeededCountry = { ...portugalCountry, pop: 1500, scale: 1 };
const portugalSeededCandidates = makePortugalCandidates();
const portugalVotingData = generateVotingData(portugalSeededCountry);
assignVoterDistricts('PORTUGAL', portugalSeededCountry);
const portugalPoll = conductPoll(portugalVotingData, portugalSeededCandidates, 1, portugalSeededCountry, false);
assert(portugalPoll.blocStats?.length, 'Portugal seeded poll should include bloc statistics');
const portugalFinalized = finalizePresidentialElection({
  country: 'PORTUGAL',
  results: portugalPoll.results,
  blocStats: portugalPoll.blocStats,
  votingData: portugalVotingData,
  countryData: portugalSeededCountry,
  candidates: portugalSeededCandidates,
  pollNumber: 1,
});
assert(portugalFinalized, 'Portugal seeded presidential finalize should return a result');
assert(portugalFinalized.system === 'two-round', 'Portugal seeded result should record the two-round system');
assert(portugalFinalized.runoff === true && !!portugalFinalized.secondRound,
  'Portugal seeded result should advance to a runoff');
assert(portugalFinalized.finalistIds?.length === 2, 'Portugal seeded runoff should record two finalists');
assert(portugalFinalized.secondRound.results.length === 2, 'Portugal seeded runoff should contain two finalist rows');
assert(portugalFinalized.firstRound.results.every(row => typeof row.leader === 'string' && row.leader.length > 0),
  'Portugal presidential rows should be person-first with candidate names');
checkPortugalPresidentialBreakdown('seeded round 1', portugalFinalized.firstRound.regions, portugalFinalized.firstRound.results);
checkPortugalPresidentialBreakdown('seeded round 2', portugalFinalized.secondRound.regions, portugalFinalized.secondRound.results);
const portugalCampaignProjection = projectPresidentialRegions(
  'PORTUGAL',
  portugalPoll.blocStats,
  toPresidentialResultRows(portugalPoll.results),
);
assert(JSON.stringify(portugalCampaignProjection) === JSON.stringify(portugalFinalized.firstRound.regions),
  'Portugal campaign constituency projection should match the finalized first-round breakdown');
const portugalUnitSummary = summarizePresidentialUnits(
  portugalFinalized.firstRound.results,
  portugalFinalized.firstRound.regions,
);
assert(portugalUnitSummary && portugalUnitSummary.byCandidate.length === portugalSeededCandidates.length
  && portugalUnitSummary.byCandidate.every(candidate => candidate.totalUnits === 22),
  'Portugal first-round highlights should cover every candidate and all 22 constituencies');

const portugalSeededTransfers = portugalFinalized.secondRound.transfers;
assert(Array.isArray(portugalSeededTransfers) && portugalSeededTransfers.length > 0,
  'Portugal seeded runoff should record transfer flows');
const portugalFinalists = new Set(portugalFinalized.finalistIds);
const portugalCandidateIds = new Set(portugalSeededCandidates.map(candidate => candidate.id));
assert(portugalSeededTransfers.every(entry => entry.count > 0
  && (entry.fromCandidateId === null || portugalCandidateIds.has(entry.fromCandidateId))
  && (entry.toCandidateId === null || portugalFinalists.has(entry.toCandidateId))),
  'Portugal runoff transfers should reference valid candidates');
const portugalSeededFlow = portugalSeededTransfers.reduce((sum, entry) => sum + entry.count, 0);
assert(portugalSeededFlow === portugalVotingData[0].length,
  'Portugal seeded transfers should cover every voter, got ' + portugalSeededFlow);
assert(portugalSeededTransfers.some(entry => entry.fromCandidateId !== null && !portugalFinalists.has(entry.fromCandidateId)
  && entry.toCandidateId !== null),
  'Portugal eliminated first-round voters should flow into a runoff finalist');

// 8d. Map units, Declaration Night reveal and live runoff shares.
const portugalUnits = presidentialMapUnits(config, portugalFinalized.firstRound.regions);
assert(portugalUnits.length === 22, 'Portugal presidential map should yield 22 constituency units, found ' + portugalUnits.length);
assert(new Set(portugalUnits.map(unit => unit.key)).size === 22, 'Portugal presidential map unit keys must be unique');
assert(portugalUnits.every(unit => districtIds.has(unit.key)
  && unit.name === EXPECTED_NAMES[unit.key] && unit.electoralVotes === undefined),
  'Portugal map units should be the 22 named constituencies with no electoral votes');
assert(portugalUnits.some(unit => unit.key === 'europe' && unit.name === 'Europe')
  && portugalUnits.some(unit => unit.key === 'rest-of-world' && unit.name === 'Rest of World'),
  'Portugal presidential map should include the Europe and Rest of World schematic tiles');
for (const district of config.districts) {
  assert(presidentialMapUnitKey(district, portugalFinalized.firstRound.regions, config) === district.id,
    district.id + ' should map to its own presidential constituency unit');
  assert(presidentialMapUnitLabel(config, district.id) === district.name,
    district.id + ' presidential map label should use the constituency name');
}
const portugalFirstRevealPlan = buildPresidentialRevealPlan(config, portugalFinalized.firstRound.regions);
assert(portugalFirstRevealPlan && portugalFirstRevealPlan.steps.length === 22,
  'Portugal first-round Declaration Night plan should have 22 steps');
assert(portugalFirstRevealPlan.regionOrder.length === 22
  && new Set(portugalFirstRevealPlan.regionOrder).size === 22,
  'Portugal Declaration Night should declare all 22 constituencies exactly once');
assert(portugalFirstRevealPlan.regionOrder.every(unit => districtIds.has(unit)),
  'Portugal Declaration Night order should use district ids');
assert(portugalFirstRevealPlan.steps.every((step, index) =>
  index === 0 || step.atMs > portugalFirstRevealPlan.steps[index - 1].atMs),
  'Portugal Declaration Night step times should increase');
assert(portugalFirstRevealPlan.totalMs === portugalFirstRevealPlan.steps[21].atMs
  && portugalFirstRevealPlan.lastRegion === portugalFirstRevealPlan.steps[21].region,
  'Portugal Declaration Night total duration and last unit should match the final step');
const portugalSecondRevealPlan = buildPresidentialRevealPlan(config, portugalFinalized.secondRound.regions);
assert(portugalSecondRevealPlan && portugalSecondRevealPlan.steps.length === 22,
  'Portugal runoff Declaration Night plan should have 22 steps');
const portugalRevealState = { country: 'PORTUGAL', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 4 };
const portugalMajorityRevealKey = presidentialRevealKey(portugalRevealState, portugalMajorityFinal);
const portugalRunoffRevealKey = presidentialRevealKey(portugalRevealState, portugalFinalized);
assert(portugalMajorityRevealKey.startsWith('presidential|PORTUGAL|') && portugalMajorityRevealKey.includes('|first|'),
  'Portugal majority reveal key should identify the first-round result');
assert(portugalRunoffRevealKey.startsWith('presidential|PORTUGAL|') && portugalRunoffRevealKey.includes('|runoff|'),
  'Portugal runoff reveal key should identify the runoff result');
assert(portugalMajorityRevealKey !== portugalRunoffRevealKey,
  'Portugal reveal keys should distinguish majority and runoff results');
const portugalRunoffRace = presidentialDeclaredShares(
  portugalFinalized.secondRound.regions,
  portugalSecondRevealPlan.regionOrder,
  portugalWeights,
);
for (const row of portugalFinalized.secondRound.results) {
  assert(Math.abs((portugalRunoffRace[row.candidateId] ?? 0) - row.percentage) < 0.05,
    'Portugal fully declared runoff share for ' + row.party + ' should converge to national ' + row.percentage);
}

// 8e. Presidential snapshot save round-trip and legacy default.
const portugalSaveCandidates = portugalSeededCandidates.map((candidate, index) => ({
  id: candidate.id,
  party: candidate.party,
  name: candidate.name,
  colour: candidate.colour,
  vals: [...candidate.vals],
  is_player: index === 0,
}));
const portugalPresidentialSave = {
  country: 'PORTUGAL',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: {
    vals: portugalCountry.vals,
    pop: portugalCountry.pop,
    scale: portugalCountry.scale,
    headOfGovernmentTitle: portugalCountry.headOfGovernmentTitle ?? 'Prime Minister',
  },
  candidates: portugalSaveCandidates,
  playerCandidate: { ...portugalSaveCandidates[0] },
  campaignType: 'presidential',
  electoralSystem: { mode: 'district-pr' },
  districtResults: actualResult,
  presidential: portugalFinalized,
};
const portugalNormalized = normalizeGameState(JSON.parse(JSON.stringify(portugalPresidentialSave)));
assert(portugalNormalized, 'Portugal presidential snapshot should normalize');
assert(portugalNormalized.campaignType === 'presidential', 'Portugal presidential campaign type should survive save normalization');
assert(portugalNormalized.electoralSystem?.mode === 'national-pr', 'Portugal presidential save must force national-pr');
assert(portugalNormalized.districtResults === undefined, 'Portugal presidential save must clear district results');
assert(portugalNormalized.presidential?.system === 'two-round', 'Portugal presidential system should round-trip');
assert(portugalNormalized.presidential?.winnerId === portugalFinalized.winnerId,
  'Portugal presidential winner should round-trip');
assert(portugalNormalized.presidential?.runoff === true && !!portugalNormalized.presidential.secondRound,
  'Portugal runoff round should round-trip');
assert(portugalNormalized.presidential?.finalistIds?.length === 2,
  'Portugal presidential finalist ids should round-trip');
assert(Object.keys(portugalNormalized.presidential?.firstRound.regions?.leaders ?? {}).length === 22,
  'Portugal first-round 22-constituency breakdown should round-trip');
assert(Object.keys(portugalNormalized.presidential?.secondRound?.regions?.leaders ?? {}).length === 22,
  'Portugal runoff 22-constituency breakdown should round-trip');
assert(JSON.stringify(portugalNormalized.presidential?.firstRound.regions) === JSON.stringify(portugalFinalized.firstRound.regions),
  'Portugal first-round constituency shares should survive unchanged');
assert(JSON.stringify(portugalNormalized.presidential?.secondRound?.regions) === JSON.stringify(portugalFinalized.secondRound.regions),
  'Portugal runoff constituency shares should survive unchanged');
assert(portugalNormalized.presidential?.firstRound.regions?.shares.europe !== undefined
  && portugalNormalized.presidential?.firstRound.regions?.shares['rest-of-world'] !== undefined,
  'Portugal presidential save should retain the schematic overseas constituency projections');
assert(Array.isArray(portugalNormalized.presidential?.secondRound?.transfers)
  && portugalNormalized.presidential.secondRound.transfers.length > 0,
  'Portugal runoff transfer flows should survive save normalization');
const legacyPortugalSave = structuredClone(portugalPresidentialSave);
delete legacyPortugalSave.presidential.system;
const legacyPortugalNormalized = normalizeGameState(JSON.parse(JSON.stringify(legacyPortugalSave)));
assert(legacyPortugalNormalized?.presidential?.system === 'two-round',
  'Legacy Portugal presidential snapshots without a system should default to two-round');

console.log('Portugal district verification');
console.log('  ' + config.districts.length + ' constituencies · ' + config.groups.length + " D'Hondt groups · " + totalSeats + ' seats · no legal threshold');
console.log('  Official 2025 apportionment: Lisbon 48 · Porto 40 · Braga/Setúbal 19 · Aveiro 16 · Portalegre/Europe/Rest of World 2');
console.log('  Weights: 10,850,615 registered electors (CNE Mapa Oficial n.º 1/2025, 20 March 2025)');
console.log('  2025 5-bloc vote fixture: ' + ids.map(id => 'bloc ' + id + ' ' + (actualResult.seatsByParty[String(id)] ?? 0)).join(' · '));
console.log('  Atlas: 5 regions (Mainland 215, Azores 5, Madeira 6, Europe 2, Rest of World 2); majority 116');
console.log('  Presidential: two-round national vote; 22-constituency map/projection/reveal; >50% valid-vote win; 21-day runoff; transfers and save round-trip.');
console.log("  Assertions passed: 22 constituencies, 230 seats, official apportionment, D'Hondt fixtures, zero-vote guard, mandate helpers, save round-trip, Portugal presidential mode.");
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'portugal-districts-'));
try {
  const entry = path.join(tempDir, 'verify-portugal-districts.ts');
  const bundle = path.join(tempDir, 'verify-portugal-districts.mjs');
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
