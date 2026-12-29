#!/usr/bin/env node
// Deterministic verification for the GREECE Hellenic Parliament map and the
// Law 4654/2020 allocation rules (300 seats, 3% threshold, sliding bonus).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Greece district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  allocateNationalListTierSeats,
  majorityBonusSeats,
  mandateScores,
  mandateShareForParties,
  mandateShareForCandidate,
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
import { buildSittingParliament } from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('GREECE');
assert(config, 'GREECE is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const knownBlocs = new Set((countries.GREECE?.blocs ?? []).map(bloc => bloc.id));
const EXPECTED_BLOCS = [
  'neoliberal_modernizers', 'orthodox_traditionalists', 'social_democratic_pragmatists',
  'patriotic_populists', 'anti_establishment_radicals',
];
assert(knownBlocs.size === 5 && EXPECTED_BLOCS.every(id => knownBlocs.has(id)),
  'GREECE country model should define the five expected blocs');

const reference = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'scripts/data/greece-constituencies-2023.json'))}, 'utf8'));

// --- Data shape: 59 constituencies, one 300-seat national allocation group. ---
assert(config.mapKind === 'admin', 'Greek map should be admin (municipalities dissolved into constituencies, not official electoral polygons)');
assert(config.districts.length === 59, 'expected 59 Greek electoral constituencies, found ' + config.districts.length);
assert(config.groups.length === 1, 'expected one national allocation group, found ' + config.groups.length);
const group = config.groups[0];
assert(group.id === 'greece', 'expected group id greece, found ' + group.id);
assert(group.seats === 300, 'expected 300 Hellenic Parliament seats, found ' + group.seats);
assert(group.allocation === 'hare-largest-remainder', 'Greece must use Hare largest remainder, found ' + group.allocation);
assert(group.threshold === 3, 'expected a 3% national threshold, found ' + group.threshold);
assert(group.districtIds.length === 59, 'national group should span all 59 constituencies, found ' + group.districtIds.length);
assert(group.majorityBonus && group.majorityBonus.thresholdPct === 25
  && group.majorityBonus.seats === 20 && group.majorityBonus.capSeats === 300,
  'majority bonus should be 20 seats at 25% with 300-seat cap');
assert(group.majorityBonus.sliding
  && group.majorityBonus.sliding.stepPct === 0.5
  && group.majorityBonus.sliding.seatsPerStep === 1
  && group.majorityBonus.sliding.maxSeats === 50,
  'majority bonus should slide by +1 seat per full 0.5 point to a 50-seat maximum');
assert(config.nationalList === true, 'Greece must declare nationalList for its nationwide allocation');
assert(config.listTier && config.listTier.seats === 15
  && config.listTier.labels?.first === 'Constituency'
  && config.listTier.labels?.second === 'State list',
  'Greece must split 15 State-list seats as a party-level listTier');
assert(Array.isArray(config.modes) && config.modes.join(',') === 'district-pr,national-pr',
  'Greece should offer only district-pr and national-pr');
assert(config.source?.source?.includes('geoBoundaries'), 'source attribution should credit geoBoundaries');
assert(/PD 26\\/2012/.test(config.source?.source ?? ''), 'source should cite PD 26/2012 constituencies');
assert(/PD 8\\/2023/.test(config.source?.source ?? ''), 'source should cite PD 8/2023 apportionment');
assert(/Law 4654\\/2020/.test(config.source?.note ?? ''), 'source note should cite Law 4654/2020');
assert(/3%/.test(config.source?.note ?? '') && /50/.test(config.source?.note ?? ''),
  'source note should explain the 3% threshold and 50-seat bonus cap');
assert(/mount athos/i.test(config.source?.note ?? '') || /Mount Athos/.test(config.source?.note ?? ''),
  'source note should explain Mount Athos omission');
assert(/5285\\/2026/.test(config.source?.note ?? ''), 'source note should note Law 5285/2026 timing');

// --- Official PD 8/2023 apportionment and weights. ---
const EXPECTED_SEATS = {
  achaea: 9, 'aetolia-acarnania': 7, arcadia: 3, argolis: 3, arta: 2,
  'athens-a': 13, 'athens-b1-north': 16, 'athens-b2-west': 12, 'athens-b3-south': 19,
  boeotia: 3, cephalonia: 1, chalkidiki: 3, chania: 4, chios: 2, corfu: 3,
  corinthia: 4, cyclades: 4, dodecanese: 5, drama: 3, 'east-attica': 12,
  elis: 5, euboea: 6, evros: 4, evrytania: 1, florina: 2, grevena: 1,
  heraklion: 8, imathia: 4, ioannina: 5, karditsa: 4, kastoria: 1, kavala: 4,
  kilkis: 3, kozani: 4, laconia: 3, larissa: 8, lasithi: 2, lefkada: 1,
  lesbos: 3, magnesia: 5, messenia: 5, pella: 4, phocis: 1, phthiotis: 4,
  pieria: 4, 'piraeus-a': 5, 'piraeus-b': 8, preveza: 2, rethymno: 2,
  rhodope: 3, samos: 1, serres: 5, thesprotia: 1, 'thessaloniki-a': 17,
  'thessaloniki-b': 9, trikala: 4, 'west-attica': 4, xanthi: 3, zakynthos: 1,
};
assert(Object.keys(EXPECTED_SEATS).length === 59, 'expected seat table should have 59 entries');
assert(Object.values(EXPECTED_SEATS).reduce((sum, seats) => sum + seats, 0) === 285,
  'constituency seat table should sum to 285');

const EXPECTED_REGION_COUNTS = {
  'Attica': 8, 'Central Greece': 5, 'Central Macedonia': 8, 'Crete': 4,
  'Eastern Macedonia and Thrace': 5, 'Epirus': 4, 'Ionian Islands': 4,
  'North Aegean': 3, 'Peloponnese': 5, 'South Aegean': 2, 'Thessaly': 4,
  'West Greece': 3, 'Western Macedonia': 4,
};
const regionCounts = {};
const districtById = new Map();
const districtIds = new Set();
let weightTotal = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), 'duplicate district id ' + district.id);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(typeof district.name === 'string' && district.name.length > 0, district.id + ' has no name');
  assert(Number.isInteger(district.weight) && district.weight > 0, district.id + ' has invalid population weight');
  weightTotal += district.weight;
  assert(district.nation === 'Greece', district.id + ' should have nation Greece');
  assert(typeof district.region === 'string' && EXPECTED_REGION_COUNTS[district.region],
    district.id + ' has unexpected region ' + district.region);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), district.id + ' has no label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 map box');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must be closed M...Z');
  const numbers = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(numbers.length >= 8 && numbers.length % 2 === 0 && numbers.every(Number.isFinite),
    district.id + ' path has malformed coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path coordinate outside the 1000x700 map box');
  }
}
assert(weightTotal === 9715375, 'legal-population weights should total 9,715,375, found ' + weightTotal);
assert(Object.keys(EXPECTED_REGION_COUNTS).length === 13, 'Greece should have 13 regions');
for (const [region, count] of Object.entries(EXPECTED_REGION_COUNTS)) {
  assert(regionCounts[region] === count, region + ' should contain ' + count + ' constituencies, found ' + (regionCounts[region] ?? 0));
}
const quota = weightTotal / 285;
const floorSeats = Object.fromEntries(config.districts.map(district => [district.id, Math.floor(district.weight / quota)]));
const remainders = Object.fromEntries(config.districts.map(district => [district.id, district.weight - floorSeats[district.id] * quota]));
const leftoverSeats = 285 - Object.values(floorSeats).reduce((sum, seats) => sum + seats, 0);
assert(leftoverSeats === 29, 'PD 8/2023 should allocate 256 floor seats and 29 remainder seats, got leftover ' + leftoverSeats);
const largestRemainders = Object.keys(remainders).sort((a, b) => remainders[b] - remainders[a]);
for (const id of largestRemainders.slice(0, leftoverSeats)) floorSeats[id] += 1;
for (const district of config.districts) {
  assert(floorSeats[district.id] === EXPECTED_SEATS[district.id],
    district.id + ': PD 8/2023 apportionment expected ' + EXPECTED_SEATS[district.id] + ', formula gave ' + floorSeats[district.id]);
}
for (const [id, expectedSeats] of Object.entries(EXPECTED_SEATS)) {
  assert(districtById.has(id), 'missing constituency ' + id);
  assert(reference.districts.find(entry => entry.id === id)?.seats === expectedSeats, 'reference seat mismatch for ' + id);
}
for (const district of config.districts) {
  assert(group.districtIds.includes(district.id), 'national group missing district ' + district.id);
  assert(new Set(group.districtIds).size === 59, 'national group has duplicate district ids');
}

// --- Local bloc heuristics match the committed June 2023 reference ---
// independently re-mapped here (minor lists omitted and renormalised).
const BLOC_IDS = EXPECTED_BLOCS;
const MATRIX = {
  nd: [0.60, 0.25, 0.00, 0.15, 0.00],
  syriza: [0.00, 0.00, 0.70, 0.00, 0.30],
  pasok: [0.15, 0.00, 0.85, 0.00, 0.00],
  kke: [0.00, 0.00, 0.20, 0.00, 0.80],
  sp: [0.00, 0.40, 0.00, 0.60, 0.00],
  el: [0.00, 0.30, 0.00, 0.70, 0.00],
  niki: [0.00, 1.00, 0.00, 0.00, 0.00],
  pe: [0.00, 0.00, 0.20, 0.00, 0.80],
  m25: [0.00, 0.00, 0.20, 0.00, 0.80],
};
function expectedBlocs(results) {
  const mapped = [0, 0, 0, 0, 0];
  for (const [party, share] of Object.entries(results)) {
    const weights = MATRIX[party];
    if (!weights) continue;
    for (let i = 0; i < 5; i++) mapped[i] += share * weights[i];
  }
  const total = mapped.reduce((sum, value) => sum + value, 0);
  const out = {};
  for (let i = 0; i < 4; i++) out[BLOC_IDS[i]] = Math.round(mapped[i] / total * 10000) / 10000;
  out[BLOC_IDS[4]] = Math.round((1 - BLOC_IDS.slice(0, 4).reduce((sum, id) => sum + out[id], 0)) * 10000) / 10000;
  return out;
}
const weightedAverage = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
let blocWeightTotal = 0;
for (const district of config.districts) {
  const ref = reference.districts.find(entry => entry.id === district.id);
  assert(ref, 'reference JSON missing ' + district.id);
  assert(ref.population === district.weight, district.id + ' reference population mismatch');
  assert(ref.adm3.length > 0, district.id + ' should list ADM3 municipalities');
  assert(Object.keys(district.blocs ?? {}).length === 5, district.id + ' should carry all five blocs');
  for (const [bloc, share] of Object.entries(district.blocs)) {
    assert(knownBlocs.has(bloc), district.id + ' uses unknown bloc ' + bloc);
    assert(share > 0 && share < 1, district.id + ' has non-positive/out-of-range bloc share for ' + bloc);
    weightedAverage[bloc] += share * district.weight;
  }
  const total = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 1e-9, district.id + ' bloc shares sum to ' + total);
  const expected = expectedBlocs(ref.results2023);
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(district.blocs[bloc] - expected[bloc]) < 0.0002,
      district.id + ' bloc ' + bloc + ' expected ' + expected[bloc] + ', found ' + district.blocs[bloc]);
  }
  blocWeightTotal += district.weight;
}
assert(blocWeightTotal === weightTotal, 'bloc weighting total mismatch');
// Documented mapped national average (population-weighted) must remain in a
// plausible range; the synthetic game blocs are not a 1:1 copy of 2023 parties.
assert(weightedAverage.neoliberal_modernizers / weightTotal > 0.25 && weightedAverage.neoliberal_modernizers / weightTotal < 0.30,
  'mapped modernizers average out of expected range');
assert(weightedAverage.anti_establishment_radicals / weightTotal > 0.15 && weightedAverage.anti_establishment_radicals / weightTotal < 0.19,
  'mapped anti-establishment average out of expected range');

// --- Map orientation: north must be up (lower SVG y), west left (lower x). ---
const labels = new Map(config.districts.map(district => [district.id, district.label]));
const labelY = id => labels.get(id)[1];
const labelX = id => labels.get(id)[0];
assert(labelY('thessaloniki-a') < labelY('athens-a'), 'map orientation: Thessaloniki A should be north of Athens A');
assert(labelY('athens-a') < labelY('heraklion'), 'map orientation: Athens A should be north of Heraklion');
assert(labelY('evros') < labelY('chania'), 'map orientation: Evros should be north of Chania');
assert(labelY('florina') < labelY('laconia'), 'map orientation: Florina should be north of Laconia');
assert(labelX('corfu') < labelX('athens-a'), 'map orientation: Corfu should be west of Athens');
assert(labelX('athens-a') < labelX('lesbos'), 'map orientation: Athens should be west of Lesbos');
assert(labelX('lesbos') < labelX('dodecanese'), 'map orientation: Lesbos should be west of the Dodecanese');
assert(labelX('achaea') < labelX('athens-a') && labelX('athens-a') < labelX('evros'),
  'map orientation: east-west order should be Achaea < Athens < Evros');
assert(Math.min(...config.districts.map(d => d.label[0])) > 40 && Math.max(...config.districts.map(d => d.label[0])) < 960,
  'mainland/island labels should sit comfortably inside the map width');
assert(Math.min(...config.districts.map(d => d.label[1])) > 20 && Math.max(...config.districts.map(d => d.label[1])) < 680,
  'labels should sit comfortably inside the map height');

// --- Modes, copy and Atlas labels. ---
const modes = availableElectionModes('GREECE');
assert(modes.includes('district-pr'), 'Hellenic Parliament proportional mode is not offered');
assert(modes.includes('national-pr'), 'national vote mode is not offered');
assert(!modes.includes('district-fptp'), 'Greece must not offer First Past the Post');
assert(isNationalListMode('GREECE', 'district-pr'), 'Greece district-pr should be a national-list allocation');
assert(!isNationalListMode('GREECE', 'national-pr'), 'national-pr is not a district national list');
assert(districtSeatCount('GREECE', 'district-pr') === 300, 'districtSeatCount should be 300');
assert(/Law 4654\\/2020/.test(electionModeLabel('GREECE', 'district-pr')), 'mode label should cite Law 4654/2020');
assert(/3%/.test(electionModeDescription('GREECE', 'district-pr')), 'mode description should mention the 3% threshold');
assert(/59/.test(electionModeDescription('GREECE', 'district-pr')), 'mode description should mention 59 constituencies');
assert(/15/.test(electionModeDescription('GREECE', 'district-pr')), 'mode description should mention the 15 State-list seats');
assert(/151/.test(electionModeDescription('GREECE', 'district-pr')), 'mode description should mention the 151-seat majority');
assert(/25%/.test(electionModeDescription('GREECE', 'district-pr')) && /40%/.test(electionModeDescription('GREECE', 'district-pr')),
  'mode description should mention the 25%-40% sliding bonus');
assert(/Hare/.test(electionModeDescription('GREECE', 'district-pr')), 'mode description should mention Hare quota');
assert(/Article 100\\(1\\)-?\\(3\\)/.test(electionModeDescription('GREECE', 'district-pr'))
  && /State-list seats are split out/.test(electionModeDescription('GREECE', 'district-pr')),
  'mode description should explain the separate party-level State-list tier');
assert(!/not separate constituencies/.test(electionModeDescription('GREECE', 'district-pr')),
  'Greece has real constituencies; description must not call them non-constituencies');
assert(/300 seats/.test(modeSummary('GREECE', 'district-pr')) && /3%/.test(modeSummary('GREECE', 'district-pr'))
  && /20–50|20-50/.test(modeSummary('GREECE', 'district-pr')), 'mode summary should mention 300 seats, 3% and 20–50 bonus');
const greekWords = unitWordsForCountry('GREECE');
assert(greekWords.district.one === 'constituency' && greekWords.district.many === 'constituencies',
  'Greek map unit words should be constituency/constituencies');

// --- Reference Hare + bonus allocation for fixtures. ---
function referenceHare(votes, ids, seats) {
  const eligible = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  const out = Object.fromEntries(ids.map(id => [String(id), 0]));
  if (seats <= 0 || eligible.length === 0) return out;
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (total <= 0) return out;
  const quota = total / seats;
  const rows = eligible.map(id => {
    const value = votes[String(id)] ?? 0;
    const exact = value / quota;
    const base = Math.min(seats, Math.floor(exact + 1e-9));
    out[String(id)] = base;
    return { id, base, remainder: exact - base, votes: value };
  });
  let remaining = seats - rows.reduce((sum, row) => sum + row.base, 0);
  rows.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let index = 0;
  while (remaining > 0) {
    const row = rows[index % rows.length];
    out[String(row.id)] += 1;
    remaining -= 1;
    index += 1;
  }
  return out;
}
function referenceBonusSeats(share, rule) {
  if (share < rule.thresholdPct - 1e-9) return 0;
  const base = rule.seats;
  if (!rule.sliding) return base;
  const steps = Math.max(0, Math.floor((share - rule.thresholdPct) / rule.sliding.stepPct + 1e-9));
  return Math.min(rule.sliding.maxSeats, base + steps * rule.sliding.seatsPerStep);
}
function referenceStateList(votes, ids, seats = 15, threshold = 3) {
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  if (total <= 0 || positive.length === 0) return {};
  let eligible = positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-9);
  if (eligible.length === 0) eligible = positive;
  const eligibleTotal = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const measure = Math.floor(eligibleTotal / seats);
  const out = {};
  const rows = eligible.map(id => {
    const value = votes[String(id)] ?? 0;
    const base = measure > 0 ? Math.min(seats, Math.floor(value / measure + 1e-9)) : 0;
    out[String(id)] = base;
    return { id, base, remainder: value - base * measure, votes: value };
  });
  let assigned = rows.reduce((sum, row) => sum + row.base, 0);
  if (assigned > seats) {
    const trim = [...rows].sort((a, b) => a.remainder - b.remainder || a.votes - b.votes || b.id - a.id);
    for (const row of trim) {
      while (assigned > seats && out[String(row.id)] > 0) {
        out[String(row.id)] -= 1;
        assigned -= 1;
      }
    }
  }
  rows.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let remaining = seats - assigned;
  let index = 0;
  while (remaining > 0 && rows.length > 0) {
    out[String(rows[index % rows.length].id)] += 1;
    remaining -= 1;
    index += 1;
  }
  return Object.fromEntries(Object.entries(out).filter(([, count]) => count > 0));
}
function referenceAllocation(votes, ids, threshold, bonusRule) {
  const out = Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = ids.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  const positive = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  if (total <= 0 || positive.length === 0) return out;
  let eligible = threshold === undefined ? positive
    : positive.filter(id => ((votes[String(id)] ?? 0) / total) * 100 >= threshold - 1e-9);
  if (eligible.length === 0) eligible = positive;
  let leader;
  for (const id of ids) {
    const value = votes[String(id)] ?? 0;
    if (value <= 0) continue;
    if (leader === undefined || value > (votes[String(leader)] ?? 0) || (value === (votes[String(leader)] ?? 0) && id < leader)) leader = id;
  }
  const share = leader !== undefined ? (votes[String(leader)] ?? 0) / total * 100 : 0;
  const bonus = bonusRule ? referenceBonusSeats(share, bonusRule) : 0;
  const pool = new Set(eligible);
  if (leader !== undefined && bonus > 0) pool.add(leader);
  const proportional = referenceHare(votes, [...pool], 300 - bonus);
  for (const [key, count] of Object.entries(proportional)) out[key] = count;
  if (leader !== undefined && bonus > 0) out[String(leader)] += bonus;
  return out;
}

const IDS = [1, 2, 3, 4, 5, 6, 7];
function makeTallies(shares, ids = IDS) {
  // Every constituency carries the same relative shares so national totals
  // reproduce the fixture shares exactly (one national allocation group).
  return config.districts.map(district => ({
    districtId: district.id,
    votes: Object.fromEntries(ids.map((id, index) => [String(id), shares[index] ?? 0])),
  }));
}
function nationalVotes(shares, ids = IDS) {
  return Object.fromEntries(ids.map((id, index) => [String(id), (shares[index] ?? 0) * config.districts.length]));
}
const bonusRule = group.majorityBonus;
function assertAllocation(shares, label, bonusForCheck = true) {
  const ids = IDS.slice(0, shares.length);
  const votes = nationalVotes(shares, ids);
  const result = allocateDistrictSeats('district-pr', config, makeTallies(shares, ids), ids);
  assert(result.mode === 'district-pr', label + ': wrong mode');
  assert(result.totalSeats === 300, label + ': totalSeats should be 300, got ' + result.totalSeats);
  assert(result.districts.length === 59, label + ': should keep all 59 districts');
  assert(result.groups.length === 1 && result.groups[0].groupId === 'greece', label + ': wrong group result');
  assert(Object.values(result.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 300,
    label + ': seatsByParty should sum to 300');
  assert(Object.values(result.groups[0].seats).reduce((sum, seats) => sum + seats, 0) === 300,
    label + ': group seats should sum to 300');
  const expected = referenceAllocation(votes, ids, 3, bonusForCheck ? bonusRule : undefined);
  for (const id of ids) {
    assert((result.seatsByParty[String(id)] ?? 0) === expected[String(id)],
      label + ': party ' + id + ' expected ' + expected[String(id)] + ', got ' + (result.seatsByParty[String(id)] ?? 0));
    assert((result.groups[0].seats[String(id)] ?? 0) === expected[String(id)],
      label + ': group seats for party ' + id + ' mismatch');
  }
  for (const district of result.districts) {
    assert(Object.keys(district.seats).length === 0, label + ': districts must not allocate seats');
    assert(district.winners.length === 1, label + ': district should record a local vote leader only');
  }
  const expectedState = referenceStateList(votes, ids, 15, 3);
  const stateSeats = result.listSeatsByParty ?? {};
  const constituencySeats = result.constituencySeatsByParty ?? {};
  assert(Object.values(stateSeats).reduce((sum, seats) => sum + seats, 0) === 15,
    label + ': State-list tier should sum to 15 seats');
  assert(Object.values(constituencySeats).reduce((sum, seats) => sum + seats, 0) === 285,
    label + ': constituency tier should sum to 285 seats');
  for (const id of ids) {
    assert((stateSeats[String(id)] ?? 0) === (expectedState[String(id)] ?? 0),
      label + ': State-list seats for party ' + id + ' expected ' + (expectedState[String(id)] ?? 0)
        + ', got ' + (stateSeats[String(id)] ?? 0));
    assert((constituencySeats[String(id)] ?? 0) + (stateSeats[String(id)] ?? 0)
      === (result.seatsByParty[String(id)] ?? 0),
      label + ': State-list plus constituency seats should equal total for party ' + id);
  }
  return result;
}

// 0. Article 100(1)-(3) State-list tier uses the floored national electoral
// measure, not a fractional Hare quota: 20 votes / 3 seats gives measure 6,
// so 7-7-6 fills one seat each rather than a Hare quota remainder split.
const measureFixture = allocateNationalListTierSeats(
  { 1: 7, 2: 7, 3: 6 }, [1, 2, 3], 3,
);
assert(measureFixture['1'] === 1 && measureFixture['2'] === 1 && measureFixture['3'] === 1,
  'State-list measure should use floor(total/seats) and unallocated seats by unused remainders, got '
    + JSON.stringify(measureFixture));
const measureTrimmed = allocateNationalListTierSeats(
  { 1: 20, 2: 20, 3: 19 }, [1, 2, 3], 15,
);
assert(Object.values(measureTrimmed).reduce((sum, seats) => sum + seats, 0) === 15
  && measureTrimmed['1'] === 6 && measureTrimmed['2'] === 6 && measureTrimmed['3'] === 3,
  'State-list measure overfill guard should trim the smallest remainder first, got ' + JSON.stringify(measureTrimmed));
const cappedState = allocateNationalListTierSeats(
  { 1: 50, 2: 30, 3: 20 }, [1, 2, 3], 5, { 1: 1, 2: 10, 3: 10 },
);
assert((cappedState['1'] ?? 0) === 1 && Object.values(cappedState).reduce((sum, seats) => sum + seats, 0) === 5,
  'State-list allocation must respect party seat capacities, got ' + JSON.stringify(cappedState));
const tinyState = allocateNationalListTierSeats(
  { 1: 2, 2: 1, 3: 1 }, [1, 2, 3], 5, { 1: 10, 2: 10, 3: 10 },
);
assert(tinyState['1'] === 3 && tinyState['2'] === 1 && tinyState['3'] === 1,
  'State-list zero-measure guard should fall back to largest remainder, got ' + JSON.stringify(tinyState));

// 1. Direct sliding bonus boundary tests.
assert(majorityBonusSeats(bonusRule, 24.99) === 0, 'bonus below 25% must be zero');
assert(majorityBonusSeats(bonusRule, 25) === 20, 'exact 25% should award 20 bonus seats');
assert(majorityBonusSeats(bonusRule, 25.4) === 20, '25.4% still sits in the first 0.5-point step (20 bonus seats)');
assert(majorityBonusSeats(bonusRule, 25.5) === 21, 'exact 25.5% should award 21 bonus seats');
assert(majorityBonusSeats(bonusRule, 27.5) === 25, '27.5% should award 25 bonus seats');
assert(majorityBonusSeats(bonusRule, 30) === 30, '30% should award 30 bonus seats');
assert(majorityBonusSeats(bonusRule, 35) === 40, '35% should award 40 bonus seats');
assert(majorityBonusSeats(bonusRule, 37.5) === 45, '37.5% should award 45 bonus seats');
assert(majorityBonusSeats(bonusRule, 39.5) === 49, '39.5% should award 49 bonus seats');
assert(majorityBonusSeats(bonusRule, 40) === 50, 'exact 40% should cap at 50 bonus seats');
assert(majorityBonusSeats(bonusRule, 40.1) === 50, 'above 40% must stay capped at 50');
assert(majorityBonusSeats(bonusRule, 100) === 50, '100% must stay capped at 50');
assert(majorityBonusSeats({ thresholdPct: 42, seats: 70 }, 41.9) === 0, 'fixed bonus below threshold must be zero');
assert(majorityBonusSeats({ thresholdPct: 42, seats: 70 }, 42) === 70, 'fixed bonus rule must keep 70 seats at 42%');

// 2. No bonus below 25%: all 300 seats by Hare.
assertAllocation([24.9, 22.1, 20, 13, 10, 7, 3], '24.9% no bonus');
// 3. Exact 25% threshold: 20 bonus seats, 280-seat proportional pool.
assertAllocation([25, 23, 20, 12, 10, 6, 4], '25% bonus 20');
// 4. 0.5-point step boundaries: 25.4% no step, 25.5% one step.
assertAllocation([25.4, 22.6, 20, 12, 10, 10], '25.4% bonus 20');
assertAllocation([25.5, 22.5, 20, 12, 10, 10], '25.5% bonus 21');
// 5. Sliding scale mid/top boundaries: 39.5% => 49, 40% => 50, 55% => 50.
assertAllocation([39.5, 22.5, 15, 10, 8, 5], '39.5% bonus 49');
assertAllocation([40, 22, 15, 10, 8, 5], '40% bonus 50');
assertAllocation([55, 20, 10, 5, 5, 5], '55% bonus cap 50');
// 6. Threshold boundaries: exactly 3% qualifies; 2.99% is excluded and its
// votes still count in the threshold denominator.
const exactThreshold = assertAllocation([24, 23, 20, 15, 10, 5, 3], '3% inclusive');
assert((exactThreshold.seatsByParty['7'] ?? 0) > 0, 'a list at exactly 3% must win seats');
const belowThreshold = assertAllocation([24, 23, 20, 15, 10, 5.01, 2.99], '2.99% below threshold');
assert((belowThreshold.seatsByParty['7'] ?? 0) === 0, 'a list at 2.99% must win no seats');
// Threshold with bonus: exact 3% list still qualifies alongside a 40% leader.
assertAllocation([40, 20, 15, 10, 7, 5, 3], '40% bonus with exact 3%');
// 7. Zero votes: no seats, chamber total remains 300.
const emptyTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const empty = allocateDistrictSeats('district-pr', config, emptyTallies, IDS);
assert(empty.totalSeats === 300, 'zero-vote result should still report 300 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');
assert(empty.groups.length === 1 && Object.keys(empty.groups[0].seats).length === 0, 'zero-vote group must award no seats');
// 8. One-party landslide: 50 bonus + 250 proportional = 300.
const landslide = assertAllocation([100], 'single party 100%', true);
assert((landslide.seatsByParty['1'] ?? 0) === 300, 'single-party contest should fill all 300 seats');

// 9. Deliberate reference contrast: a 24% leader gets no bonus; at 25% the
// bonus changes the seat split even with the same other-party ratios.
const noBonusContrast = allocateDistrictSeats('district-pr', config,
  makeTallies([24, 25, 20, 15, 10, 6], [1, 2, 3, 4, 5, 6]), [1, 2, 3, 4, 5, 6]);
const bonusContrast = allocateDistrictSeats('district-pr', config,
  makeTallies([25, 24, 20, 15, 10, 6], [1, 2, 3, 4, 5, 6]), [1, 2, 3, 4, 5, 6]);
assert((bonusContrast.seatsByParty['1'] ?? 0) > (noBonusContrast.seatsByParty['1'] ?? 0) + 10,
  'crossing 25% should add the 20-seat bonus and increase the leader');

// --- Mandate helpers and sitting parliament. ---
const fixture = allocateDistrictSeats('district-pr', config,
  makeTallies([42, 20, 15, 10, 8, 5], [1, 2, 3, 4, 5, 6]), [1, 2, 3, 4, 5, 6]);
assert((fixture.seatsByParty['1'] ?? 0) > 150, '42% leader fixture should produce a single-party majority over 150');
const pollResults = [1, 2, 3, 4, 5, 6]
  .filter(id => (fixture.seatsByParty[String(id)] ?? 0) > 0)
  .map(id => ({
    candidate: { id, party: 'Party ' + id, name: 'Leader ' + id, colour: '#334455', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes: (7 - id) * 1000,
    percentage: 100 / 6,
    seats: fixture.seatsByParty[String(id)] ?? 0,
  }));
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, share) => sum + share, 0) - 100) < 0.001,
  'mandateScores should sum to 100%');
assert(mandateShareForParties(pollResults, ['Party 1']) === scores['Party 1'],
  'mandateShareForParties should match the seat share');
assert(mandateShareForCandidate(pollResults, 'Party 1') === scores['Party 1'],
  'mandateShareForCandidate should match the seat share');
assert(sortResultsByMandate(pollResults)[0].candidate.party === 'Party 1',
  'sortResultsByMandate should rank the seat winner first');
assert(scores['Party 1'] > 50, 'fixture leader should hold a majority of seats');
const sitting = buildSittingParliament('district-pr', pollResults, fixture);
assert(sitting?.totalSeats === 300, 'sitting parliament should record 300 seats');
assert(sitting?.mode === 'district-pr', 'sitting parliament mode should survive for Greece');
assert(sitting?.seatsByParty['Party 1'] === fixture.seatsByParty['1'], 'sitting parliament seats should match result');

// --- Save normalization round-trip and corruption rejection. ---
const candidate = (id, party) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
});
const candidates = [1, 2, 3, 4, 5, 6].map(id => candidate(id, 'Party ' + id));
const countryData = {
  vals: { prog_cons: 20, nat_glob: -25, env_eco: 15, soc_cap: 0, pac_mil: 60, auth_ana: -10, rel_sec: -60 },
  pop: 10430, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const savePolls = [1, 2, 3, 4, 5, 6].map(id => ({
  candidate: candidates[id - 1],
  votes: (7 - id) * 1000,
  percentage: [42, 20, 15, 10, 8, 5][id - 1],
}));
const tallyByDistrict = new Map(makeTallies([42, 20, 15, 10, 8, 5], [1, 2, 3, 4, 5, 6]).map(t => [t.districtId, t]));
const districtEntries = config.districts.map(district => ({
  districtId: district.id,
  votes: tallyByDistrict.get(district.id).votes,
  winners: [1],
  seats: {},
  squeezed: [],
  race: [],
}));
const rawSave = {
  country: 'GREECE', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults: savePolls,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: districtEntries,
    groups: fixture.groups,
    seatsByParty: fixture.seatsByParty,
    listSeatsByParty: fixture.listSeatsByParty,
    constituencySeatsByParty: fixture.constituencySeatsByParty,
    totalSeats: 300,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Greece district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Greece mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 300, 'Greece 300-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 59, 'Greece 59-district result should survive save normalization');
assert(normalized.districtResults?.groups.length === 1
  && normalized.districtResults.groups[0].groupId === 'greece', 'Greece national group should survive save normalization');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(fixture.seatsByParty),
  'Greece seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults.listSeatsByParty) === JSON.stringify(fixture.listSeatsByParty)
  && JSON.stringify(normalized.districtResults.constituencySeatsByParty) === JSON.stringify(fixture.constituencySeatsByParty),
  'Greece State-list and constituency tier seats should round-trip');
const legacySave = structuredClone(rawSave);
delete legacySave.districtResults.listSeatsByParty;
delete legacySave.districtResults.constituencySeatsByParty;
const normalizedLegacy = normalizeGameState(legacySave);
assert(normalizedLegacy?.districtResults?.mode === 'district-pr'
  && normalizedLegacy.districtResults.listSeatsByParty === undefined,
  'Older Greece saves without tier fields should still normalize');

const badTiers = structuredClone(rawSave);
badTiers.districtResults.listSeatsByParty = { ...fixture.listSeatsByParty, 1: 10 };
assert(normalizeGameState(badTiers)?.districtResults === undefined,
  'Greece result with inconsistent State-list tier total must be dropped');
const badTierParty = structuredClone(rawSave);
badTierParty.districtResults.listSeatsByParty = {
  ...fixture.listSeatsByParty,
  1: (fixture.listSeatsByParty['1'] ?? 0) + 1,
  2: Math.max(0, (fixture.listSeatsByParty['2'] ?? 0) - 1),
};
if (fixture.listSeatsByParty['2'] > 0) {
  assert(normalizeGameState(badTierParty)?.districtResults === undefined,
    'Greece result whose tier seats disagree with party totals must be dropped');
}

const badParties = structuredClone(rawSave);
badParties.districtResults.seatsByParty = { 1: 299, 2: 0 };
assert(normalizeGameState(badParties)?.districtResults === undefined,
  'Greece result with inconsistent party seat total must be dropped');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups = [{
  ...fixture.groups[0],
  seats: { ...fixture.groups[0].seats, 1: (fixture.groups[0].seats['1'] ?? 0) - 1 },
}];
assert(normalizeGameState(badGroup)?.districtResults === undefined,
  'Greece result with an inconsistent group seat total must be dropped');

// --- Atlas model: national pool, local vote leaders, 59 constituencies / 13 regions. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Greece result');
assert(atlas.nationalList === true, 'Atlas should mark Greece as a national list');
assert(atlas.nationalListThreshold === 3, 'Atlas should expose the 3% national threshold');
assert(atlas.totalSeats === 300 && atlas.majoritySeats === 151, 'Atlas should show 300 seats and a 151-seat majority');
assert(winnerModeNoun(atlas) === 'local vote leader', 'Atlas winner-mode noun should be local vote leader');
assert(atlas.levels.includes('district') && atlas.levels.includes('region'), 'Atlas should expose districts and regions');
assert(atlas.regions.length === 13, 'Atlas should aggregate 13 administrative regions, found ' + atlas.regions.length);
assert(atlas.tierLabels?.first === 'Constituency' && atlas.tierLabels?.second === 'State list',
  'Atlas should show constituency and State-list tier columns for Greece');
for (const party of atlas.parties) {
  const key = party.key;
  const expectedState = fixture.listSeatsByParty[key] ?? 0;
  const expectedConstituency = fixture.constituencySeatsByParty[key] ?? 0;
  assert(party.tierSeats?.second === expectedState && party.tierSeats?.first === expectedConstituency,
    'Atlas tier seats mismatch for ' + party.party);
  assert((party.tierSeats?.first ?? 0) + (party.tierSeats?.second ?? 0) === party.seats,
    'Atlas tier seats should sum to party seats for ' + party.party);
}
assert(atlas.unitWords.district.one === 'constituency' && atlas.unitWords.district.many === 'constituencies',
  'Atlas should use constituency/constituencies for Greece');
for (const district of atlas.districts) {
  assert(district.groupName === 'Hellenic Parliament (national allocation)', 'Atlas district group name changed');
  for (const [id, seats] of Object.entries(fixture.seatsByParty)) {
    assert((district.groupSeats?.[id] ?? 0) === seats,
      'Atlas district ' + district.id + ' should show national seats for party ' + id);
  }
  assert(district.leaderId === district.winnerId, 'Atlas district ' + district.id + ' should mark local vote leader');
}

console.log('Greece district verification');
console.log('  ' + config.districts.length + ' constituencies · 13 regions · 1 national group · ' + group.seats + ' seats (285 + 15 State list)');
console.log('  Law 4654/2020: 3% threshold · Hare largest remainder · sliding bonus 20 seats at 25% to 50 at 40%');
console.log('  Article 100(1)-(3): 15 State-list seats split at party level by floor measure + largest unused remainders');
console.log('  PD 8/2023: 9,715,375 legal population · 256 floor + 29 remainder seats = 285 constituency seats');
console.log('  Fixtures: 24.9% no bonus, 25% / 25.4% / 25.5%, 39.5% / 40% / 55% cap, 3% inclusive / 2.99% below, zero votes, 100%');
console.log('  Map orientation, Atlas model, mandate helpers and save normalization passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'greece-districts-'));
try {
  const entry = path.join(tempDir, 'verify-greece-districts.ts');
  const bundle = path.join(tempDir, 'verify-greece-districts.mjs');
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
