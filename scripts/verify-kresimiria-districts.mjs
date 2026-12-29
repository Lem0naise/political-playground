#!/usr/bin/env node
// Deterministic verification for the Republic of Kresimiria map, two-seat
// district D'Hondt allocation, 2022 reference fixture, military_conservatives
// bloc and save/Atlas plumbing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Kresimiria district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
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
  modeSummary,
  districtMethod,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  unitWordsForCountry,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan, ATLAS_REVEAL_MIN_MS } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { countryCardTags, countryDisplayName } from ${JSON.stringify(path.join(root, 'src/lib/countryMetadata.ts'))};
import {
  conductPoll,
  createCandidate,
  generateVotingData,
  getEngineState,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};

const verifyRoot = ${JSON.stringify(root)};
const readJson = relative => JSON.parse(fs.readFileSync(path.join(verifyRoot, relative), 'utf8'));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const COUNTRY = 'KRESIMIRIA, REPUBLIC OF';
const config = getCountryDistricts(COUNTRY);
assert(config, 'Kresimiria must have a districts.json entry');
const countries = readJson('public/data/countries.json');
const country = countries[COUNTRY];
const parties = readJson('public/data/parties.json')[COUNTRY];
const mapSource = readJson('scripts/data/kresimiria-map.json');
const electionSource = readJson('scripts/data/kresimiria-2022-election.json');
const BLOC_IDS = [
  'statist_establishment',
  'urban_liberals',
  'northern_eco_socialists',
  'religious_nationalists',
  'military_conservatives',
  'bosken_separatists',
];
const EXPECTED_NAMES = {
  sinj: 'I (Sinj)',
  kakerovecska: 'II (Kakerovecska)',
  pologradska: 'III (Pologradska)',
  severnivaraje: 'IV (Severnivaraje)',
  moskiprovac: 'V (Moskiprovac)',
  viskogorje: 'VI (Viskogorje)',
  'ravna-skrad': 'VII (Ravna Skrad)',
  zahodecelska: 'VIII (Zahodecelska)',
  decelska: 'IX (Decelska)',
  moraviskameja: 'X (Moraviskameja)',
};

// 1. Country blocs, new military_conservatives bloc and roster sanity.
assert(Array.isArray(country.blocs) && country.blocs.length === 6, 'Kresimiria must have six voter blocs');
assert(country.blocs.map(bloc => bloc.id).join(',') === BLOC_IDS.join(','), 'Kresimiria bloc order/ids must match six-bloc contract');
const weightSum = country.blocs.reduce((sum, bloc) => sum + bloc.weight, 0);
assert(Math.abs(weightSum - 1) < 1e-9, 'Kresimiria bloc weights must sum to 1');
const military = country.blocs.find(bloc => bloc.id === 'military_conservatives');
assert(military, 'military_conservatives bloc missing');
assert(military.weight === 0.12, 'military_conservatives weight should be 0.12');
assert(military.variance >= 20, 'military_conservatives should be broad (variance >= 20)');
for (const axis of ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec']) {
  assert(typeof military.center[axis] === 'number', 'military_conservatives center missing ' + axis);
  assert(military.salience[axis] === undefined || military.salience[axis] > 0, 'military_conservatives salience invalid ' + axis);
}
assert(parties.length === 6, 'Kresimiria should retain its six-party roster');

// 2. Mode metadata, country card and unit words.
assert(config.mapKind === 'synthetic', 'Kresimiria mapKind must be synthetic');
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']), 'Kresimiria modes must be district-pr + national-pr');
const mode = 'district-pr';
assert(electionModeLabel(COUNTRY, mode).includes('Assembly of the Republic'), 'Kresimiria mode label');
assert(electionModeDescription(COUNTRY, mode).includes('D’Hondt'), 'Kresimiria description must mention D’Hondt');
assert(electionModeDescription(COUNTRY, mode).toLowerCase().includes('approximation'), 'Kresimiria description must label approximation');
assert(modeSummary(COUNTRY, mode).includes('20 seats') && modeSummary(COUNTRY, mode).includes('10 districts') && modeSummary(COUNTRY, mode).includes('11 majority'),
  'Kresimiria mode summary must state 20 seats, 10 districts, 11 majority');
assert(districtSeatCount(COUNTRY, mode) === 20, 'Kresimiria district seat count must be 20');
assert(availableElectionModes(COUNTRY).join(',') === 'district-pr,national-pr', 'Kresimiria available modes');
const card = countryCardTags(COUNTRY);
assert(card.hasMap && card.districtCount === 10, 'Kresimiria card must show 10 districts and a map');
assert(unitWordsForCountry(COUNTRY, mode).district.one === 'district', 'Kresimiria unit word should be district');
assert(countryDisplayName(COUNTRY) === 'Kresimiria, Republic of', 'Kresimiria display name');

// 3. District/map structure, equal weights, six-bloc local profiles and geometry.
assert(config.districts.length === 10 && config.groups.length === 10, 'Kresimiria must have 10 districts and 10 groups');
const ids = config.districts.map(district => district.id);
assert(ids.join(',') === Object.keys(EXPECTED_NAMES).join(','), 'Kresimiria district id order');
for (const district of config.districts) {
  assert(district.name === EXPECTED_NAMES[district.id], 'Kresimiria district name ' + district.id);
  assert(district.weight === 1, 'Kresimiria district weights must all be 1 (equal 10% districts)');
  assert(district.nation === undefined && district.region === undefined, 'Kresimiria should be a single Atlas district level');
  assert(district.method === undefined && district.seats === undefined, 'Kresimiria districts should use normal district-pr definitions');
  assert(Object.keys(district.blocs).length === 6, 'Kresimiria local profile must include all six blocs');
  assert(JSON.stringify(Object.keys(district.blocs)) === JSON.stringify(BLOC_IDS), 'Kresimiria local profile bloc keys/order');
  const sum = Object.values(district.blocs).reduce((a, b) => a + b, 0);
  assert(Math.abs(sum - 1) < 1e-9, 'Kresimiria local bloc shares must sum to 1 for ' + district.id);
  assert(Object.values(district.blocs).every(value => value > 0), 'Kresimiria local profiles should stay positive (not overfit)');
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'), 'Kresimiria path shape');
  assert(Array.isArray(district.label) && district.label.length === 2, 'Kresimiria label shape');
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700, 'Kresimiria label in viewBox');
}
for (const group of config.groups) {
  assert(group.seats === 2, 'Kresimiria groups must have two seats');
  assert(group.allocation === 'd-hondt', 'Kresimiria groups must use D’Hondt');
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, 'Kresimiria one district per group');
  assert(group.threshold === undefined, 'Kresimiria no threshold');
}
assert(config.groups.reduce((sum, group) => sum + group.seats, 0) === 20, 'Kresimiria total seats 20');
assert(config.thresholds === undefined && config.leveling === undefined && config.mixedMember === undefined, 'Kresimiria no unrelated rules');
assert(config.districts.every(district => districtMethod(district) === 'fptp'), 'Kresimiria district method unused/default');

function parsePath(pathString) {
  const points = [];
  const re = /[ML](-?\\d+(?:\\.\\d+)?) (-?\\d+(?:\\.\\d+)?)/g;
  let match;
  while ((match = re.exec(pathString))) points.push([Number(match[1]), Number(match[2])]);
  return points;
}
function pointInPolygon(point, polygon) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}
function polygonArea(points) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return Math.abs(area / 2);
}
const seenPaths = new Set();
for (const district of config.districts) {
  const points = parsePath(district.path);
  assert(points.length >= 10, 'Kresimiria district path too short: ' + district.id);
  assert(points.every(([x, y]) => x >= 0 && x <= 1000 && y >= 0 && y <= 700), 'Kresimiria path outside viewBox: ' + district.id);
  assert(polygonArea(points) > 500, 'Kresimiria district area too small: ' + district.id);
  assert(!seenPaths.has(district.path), 'Kresimiria district paths must be unique');
  seenPaths.add(district.path);
  assert(pointInPolygon(district.label, points), 'Kresimiria label must lie inside its district: ' + district.id);
}
// Map source transform check (same padding/aspect fit as builder).
const imageW = mapSource.source.imageSize[0];
const imageH = mapSource.source.imageSize[1];
const scale = Math.min((1000 - 2 * 24) / imageW, (700 - 2 * 24) / imageH);
const offX = (1000 - imageW * scale) / 2;
const offY = (700 - imageH * scale) / 2;
assert(mapSource.districts.length === 10, 'map source should have 10 districts');
for (const sourceDistrict of mapSource.districts) {
  const def = config.districts.find(district => district.id === sourceDistrict.id);
  assert(def && def.name === sourceDistrict.name, 'map source district must match config: ' + sourceDistrict.id);
  const expectedLabel = [
    Math.round((offX + sourceDistrict.label[0] * scale) * 10) / 10,
    Math.round((offY + sourceDistrict.label[1] * scale) * 10) / 10,
  ];
  assert(Math.abs(def.label[0] - expectedLabel[0]) < 0.11 && Math.abs(def.label[1] - expectedLabel[1]) < 0.11,
    'config label must match transformed source label: ' + sourceDistrict.id);
}

// 4. 2022 source consistency and deterministic allocation fixture.
assert(electionSource.districts.length === 10, '2022 snapshot must have 10 districts');
const codes = new Set();
const nationalTotals = {};
for (const district of electionSource.districts) {
  const total = district.candidates.reduce((sum, candidate) => sum + candidate.share, 0);
  assert(Math.abs(total - 100) < 0.06, '2022 district shares must sum to 100: ' + district.id);
  const electedCount = district.candidates.filter(candidate => candidate.elected).length;
  assert(electedCount === 2, '2022 district must elect 2 candidates: ' + district.id);
  const perCode = {};
  for (const candidate of district.candidates) {
    codes.add(candidate.code);
    perCode[candidate.code] = (perCode[candidate.code] ?? 0) + candidate.share;
    if (!candidate.code.startsWith('IND')) nationalTotals[candidate.code] = (nationalTotals[candidate.code] ?? 0) + candidate.share / 10;
  }
  assert(Object.keys(perCode).length >= 2, '2022 district fixture needs at least 2 lists');
}
assert(JSON.stringify([...codes].sort()) === JSON.stringify(['BD', 'BLF', 'CRF', 'IND_HRDLICKA', 'IND_MAJ', 'IND_VOLANSKY', 'NP', 'SoK', 'VJ'].sort()),
  '2022 snapshot candidate codes');
for (const [code, expected] of Object.entries(electionSource.nationalShares)) {
  assert(Math.abs((nationalTotals[code] ?? 0) - expected) < 0.06, '2022 national share mismatch for ' + code);
}
const codeList = [...codes].sort();
const candidateForCode = new Map(codeList.map((code, index) => [code, { id: index + 1, party: code, name: code }]));
const tallies = electionSource.districts.map(district => ({
  districtId: district.id,
  votes: Object.fromEntries(Object.entries(district.candidates.reduce((acc, candidate) => {
    acc[candidate.code] = (acc[candidate.code] ?? 0) + candidate.share;
    return acc;
  }, {})).map(([code, share]) => [String(candidateForCode.get(code).id), share])),
}));
const fixture = allocateDistrictSeats('district-pr', config, tallies, codeList.map(code => candidateForCode.get(code)));
assert(fixture.totalSeats === 20 && fixture.groups.length === 10 && fixture.districts.length === 10, 'Kresimiria fixture total/district/group counts');
const actualByDistrict = new Map(fixture.groups.map(group => [group.groupId, group.seats]));
const expectedTotals = {};
for (const district of electionSource.districts) {
  const expectedSeats = {};
  for (const candidate of district.candidates) {
    if (!candidate.elected) continue;
    const code = candidate.code;
    expectedSeats[code] = (expectedSeats[code] ?? 0) + 1;
    expectedTotals[code] = (expectedTotals[code] ?? 0) + 1;
  }
  const actualGroup = actualByDistrict.get(district.id);
  assert(actualGroup, 'missing fixture group for ' + district.id);
  const actualSeats = Object.fromEntries(Object.entries(actualGroup).filter(([, seats]) => seats > 0).map(([id, seats]) => [codeList[Number(id) - 1], seats]));
  assert(JSON.stringify(actualSeats) === JSON.stringify(expectedSeats),
    '2022 fixture seat mismatch for ' + district.id + ': expected ' + JSON.stringify(expectedSeats) + ', got ' + JSON.stringify(actualSeats));
}
const actualTotals = Object.fromEntries(Object.entries(fixture.seatsByParty).map(([id, seats]) => [codeList[Number(id) - 1], seats]));
const canonical = value => Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
assert(JSON.stringify(canonical(actualTotals)) === JSON.stringify(canonical(expectedTotals)),
  '2022 fixture national seat totals mismatch: expected ' + JSON.stringify(expectedTotals) + ', got ' + JSON.stringify(actualTotals));

// 5. New military_conservatives bloc: Vjetrusa gets most of its support from it, without exact party cloning.
let seed = 0x4b52455a; // "KREZ"
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
resetEngineState();
const votingData = generateVotingData(country);
const blocIds = getEngineState().voterBlocIds;
const liveCandidates = parties.map((p, i) => createCandidate(i, p.name, p.party, p.prog_cons, p.nat_glob, p.env_eco, p.soc_cap, p.pac_mil, p.auth_ana, p.rel_sec, p.colour));
const livePoll = conductPoll(votingData, liveCandidates, 0, country, false, undefined, undefined, undefined, undefined, { recordChoices: true });
const vjetrusa = liveCandidates.find(candidate => candidate.party === 'Vjetrusa');
const sons = liveCandidates.find(candidate => candidate.party === 'Sons of Kresimir');
const militaryIndex = country.blocs.findIndex(bloc => bloc.id === 'military_conservatives');
const supportByBloc = new Map();
const vjetrusaSources = [];
for (let i = 0; i < votingData[0].length; i++) {
  const choice = livePoll.voterChoices[i];
  const blocIndex = blocIds[i];
  if (!supportByBloc.has(blocIndex)) supportByBloc.set(blocIndex, new Map());
  supportByBloc.get(blocIndex).set(liveCandidates[choice], (supportByBloc.get(blocIndex).get(liveCandidates[choice]) ?? 0) + 1);
  if (choice >= 0 && liveCandidates[choice].party === 'Vjetrusa') vjetrusaSources.push(blocIndex);
}
assert(vjetrusaSources.length > 0, 'Vjetrusa should receive votes in the deterministic opening poll');
const vjetrusaFromMilitary = vjetrusaSources.filter(index => index === militaryIndex).length / vjetrusaSources.length;
assert(vjetrusaFromMilitary > 0.75, 'Vjetrusa should get most of its support from military_conservatives, got ' + vjetrusaFromMilitary.toFixed(3));
const militarySupport = supportByBloc.get(militaryIndex);
const militaryTotal = [...militarySupport.values()].reduce((a, b) => a + b, 0);
const militaryVJShare = (militarySupport.get(vjetrusa) ?? 0) / militaryTotal;
assert(militaryVJShare > 0.55 && militaryVJShare < 0.95, 'military_conservatives should lean Vjetrusa without being a party clone, got ' + militaryVJShare.toFixed(3));
assert(Object.entries(military.center).filter(([axis, value]) => value !== vjetrusa.vals[['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'].indexOf(axis)]).length >= 4,
  'military_conservatives center should differ from Vjetrusa on several axes');

// 6. Save normalization, retired-mode fallback, Atlas and Declaration Night.
const savedCandidates = parties.map((p, i) => ({
  id: i + 1, party: p.party, name: p.name, colour: p.colour,
  vals: [p.prog_cons, p.nat_glob, p.env_eco, p.soc_cap, p.pac_mil, p.auth_ana, p.rel_sec],
  is_player: i === 0,
}));
const partyCodes = ['BD', 'CRF', 'NP', 'SoK', 'VJ', 'BLF'];
const liveTallies = electionSource.districts.map(district => {
  const raw = {};
  for (const candidate of district.candidates) {
    if (candidate.code.startsWith('IND')) continue;
    raw[candidate.code] = (raw[candidate.code] ?? 0) + candidate.share;
  }
  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  const votes = {};
  for (const code of partyCodes) votes[String(partyCodes.indexOf(code) + 1)] = ((raw[code] ?? 0) / total) * 100;
  return { districtId: district.id, votes };
});
const liveDistrictResult = allocateDistrictSeats('district-pr', config, liveTallies, savedCandidates.map(candidate => candidate.id));
assert(liveDistrictResult.totalSeats === 20, 'live Kresimiria fixture should allocate 20 seats');
assert(Object.values(liveDistrictResult.seatsByParty).reduce((a, b) => a + b, 0) === 20, 'live Kresimiria fixture seat sum');
const pollResults = savedCandidates.map((candidate, index) => {
  const partyCode = partyCodes[index];
  const share = electionSource.nationalShares[partyCode];
  return { candidate: savedCandidates[index], votes: Math.round(share * 100), percentage: share };
});
const countryData = {
  vals: country.vals,
  pop: country.pop,
  scale: country.scale,
  headOfGovernmentTitle: country.headOfGovernmentTitle,
  blocs: country.blocs,
};
const rawSave = {
  country: COUNTRY,
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  completedCampaignWeeks: 0,
  countryData,
  candidates: savedCandidates,
  playerCandidate: savedCandidates[0],
  pollResults,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: liveDistrictResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Kresimiria district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Kresimiria district-pr should survive normalization');
assert(normalized.districtResults?.totalSeats === 20, 'Kresimiria 20 seats should survive normalization');
assert(normalized.districtResults?.districts.length === 10 && normalized.districtResults?.groups.length === 10, 'Kresimiria 10 districts/groups should survive normalization');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(liveDistrictResult.seatsByParty), 'Kresimiria seatsByParty should round-trip');
const badTotal = structuredClone(rawSave);
badTotal.districtResults.totalSeats = 19;
assert(normalizeGameState(badTotal)?.districtResults === undefined, 'wrong Kresimiria total must be dropped');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups[0].seats = { ...badGroup.districtResults.groups[0].seats };
const firstGroupKey = Object.keys(badGroup.districtResults.groups[0].seats)[0] ?? '1';
badGroup.districtResults.groups[0].seats[firstGroupKey] = (badGroup.districtResults.groups[0].seats[firstGroupKey] ?? 0) + 1;
assert(normalizeGameState(badGroup)?.districtResults === undefined, 'inconsistent Kresimiria group seats must be dropped');
const oldModeSave = structuredClone(rawSave);
oldModeSave.electoralSystem = { mode: 'district-fptp' };
oldModeSave.districtResults = { ...liveDistrictResult, mode: 'district-fptp', groups: [], totalSeats: 10 };
const fallback = normalizeGameState(oldModeSave);
assert(fallback?.electoralSystem?.mode === 'national-pr', 'unoffered Kresimiria FPTP mode should fall back to national-pr');
assert(fallback.districtResults === undefined, 'unoffered Kresimiria FPTP result should drop');

const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas should build for Kresimiria district-pr');
assert(atlas.totalSeats === 20 && atlas.majoritySeats === 11, 'Atlas Kresimiria 20 seats / 11 majority');
assert(atlas.districts.length === 10 && atlas.districts.every(district => district.hasResult), 'Atlas Kresimiria 10 districts');
assert(atlas.regions.length === 0 && atlas.nations.length === 0, 'Atlas Kresimiria single district level');
assert(atlas.levels.join(',') === 'district', 'Atlas Kresimiria levels');
assert(atlas.unitWords.district.one === 'district', 'Atlas Kresimiria district word');
assert(atlas.partyMap.get('4')?.seats === liveDistrictResult.seatsByParty['4'], 'Atlas Kresimiria Vjetrusa seats');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Kresimiria Declaration Night plan should build');
assert(reveal.districtOrder.length === 10, 'Kresimiria reveal should have 10 districts');
assert(reveal.totalSeats === 20, 'Kresimiria reveal total 20 seats');
assert(reveal.totalMs >= ATLAS_REVEAL_MIN_MS, 'Kresimiria reveal should meet minimum duration');

console.log('Kresimiria district verification');
console.log('  10 equal districts × 2 seats = 20 seats · 11 majority · party-level two-seat D\\'Hondt approximation');
console.log('  2022 fixture: BD 6 · CRF 5 · NP 4 · BLF 2 · VJ 1 · SoK 1 · IND_MAJ 1');
console.log('  military_conservatives: Vjetrusa ' + (vjetrusaFromMilitary * 100).toFixed(1) + '% source, '
  + (militaryVJShare * 100).toFixed(1) + '% of military bloc support');
console.log('  Map geometry, labels, save round-trip, retired-mode fallback, Atlas and Declaration Night passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kresimiria-districts-'));
try {
  const entry = path.join(tempDir, 'verify-kresimiria-districts.ts');
  const bundle = path.join(tempDir, 'verify-kresimiria-districts.mjs');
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
