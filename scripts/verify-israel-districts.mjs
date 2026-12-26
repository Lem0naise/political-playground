#!/usr/bin/env node
// Deterministic verification for the ISRAEL district map and nationwide
// 120-seat Knesset allocation (Bader–Ofer/D'Hondt, 3.25% threshold).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Israel district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import { allocateDistrictSeats } from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, winnerModeNoun } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('ISRAEL');
assert(config, 'ISRAEL is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const knownBlocs = new Set((countries.ISRAEL?.blocs ?? []).map(bloc => bloc.id));
assert(knownBlocs.size === 5, 'ISRAEL country model should define 5 voter blocs');

// --- Data shape: 15 map districts, one nationwide 120-seat list. ---
assert(config.mapKind === 'admin', \`mapKind should be admin, found \${config.mapKind}\`);
assert(config.districts.length === 15, \`expected 15 map districts, found \${config.districts.length}\`);
assert(config.groups.length === 1, \`expected 1 national list group, found \${config.groups.length}\`);
const group = config.groups[0];
assert(group.id === 'israel', \`expected group id israel, found \${group.id}\`);
assert(group.seats === 120, \`expected a 120-seat Knesset, found \${group.seats}\`);
assert(group.allocation === 'd-hondt', \`expected D'Hondt allocation, found \${group.allocation}\`);
assert(group.threshold === 3.25, \`expected 3.25% threshold, found \${group.threshold}\`);
assert(group.districtIds.length === 15, \`national list should span 15 districts, found \${group.districtIds.length}\`);
const expectedDistricts = [
  "Be'er Sheva", 'Jerusalem', 'Ashqelon', 'Tel Aviv', 'Zefat', 'Rehovot', 'Ramla',
  'Petah Tiqwa', 'HaSharon', 'Haifa', 'Hadera', 'Akko', "Yizre'el", 'Golan', 'Kinneret',
];
assert(JSON.stringify(config.districts.map(district => district.name).sort()) === JSON.stringify([...expectedDistricts].sort()),
  'Israel map district names changed unexpectedly');
const districtIds = new Set();
let weightTotal = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(group.districtIds.includes(district.id), \`national list does not include \${district.id}\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid weight\`);
  weightTotal += district.weight;
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label anchor is outside the 1000x700 map\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    \`\${district.id} has no SVG path\`);
  const coords = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(coords.length >= 6 && coords.length % 2 === 0, \`\${district.id} has malformed path coordinates\`);
  for (let i = 0; i + 1 < coords.length; i += 2) {
    assert(coords[i] >= -1 && coords[i] <= 1001 && coords[i + 1] >= -1 && coords[i + 1] <= 701,
      \`\${district.id} path coordinate outside 1000x700 map\`);
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length > 0, \`\${district.id} has no bloc profile\`);
  for (const blocId of blocKeys) {
    assert(knownBlocs.has(blocId), \`\${district.id} uses unknown bloc \${blocId}\`);
    assert(district.blocs[blocId] > 0, \`\${district.id} has non-positive bloc share for \${blocId}\`);
  }
  const blocTotal = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocTotal - 1) < 0.001, \`\${district.id} bloc shares sum to \${blocTotal}\`);
}
assert(weightTotal === 114, \`expected curated map weights to total 114, found \${weightTotal}\`);
assert(new Set(group.districtIds).size === 15, 'national list contains duplicate district ids');

// North must be up in SVG coordinates (lower y = further north).
const labelY = name => config.districts.find(district => district.name === name).label[1];
const labelX = name => config.districts.find(district => district.name === name).label[0];
assert(labelY('Zefat') < labelY('Jerusalem'), 'map orientation: Zefat should be north of Jerusalem');
assert(labelY('Golan') < labelY('Jerusalem'), 'map orientation: Golan should be north of Jerusalem');
assert(labelY('Haifa') < labelY('Tel Aviv'), 'map orientation: Haifa should be north of Tel Aviv');
assert(labelY('Tel Aviv') < labelY("Be'er Sheva"), 'map orientation: Tel Aviv should be north of Be\\'er Sheva');
assert(labelY('Jerusalem') < labelY("Be'er Sheva"), 'map orientation: Jerusalem should be north of Be\\'er Sheva');
assert(labelX('Golan') > labelX('Tel Aviv'), 'map orientation: Golan should be east of Tel Aviv');
assert(labelX('Haifa') > labelX('Tel Aviv'), 'map orientation: Haifa should be east of Tel Aviv');

// --- Declared modes and copy. ---
const modes = availableElectionModes('ISRAEL');
assert(modes.includes('district-pr'), 'national Knesset list mode is not offered');
assert(modes.includes('national-pr'), 'national vote mode is not offered');
assert(!modes.includes('district-fptp'), 'Israel must not offer First Past the Post');
assert(isNationalListMode('ISRAEL', 'district-pr'), 'Israel district-pr should be a national list');
assert(!isNationalListMode('ISRAEL', 'national-pr'), 'national-pr is not a district national list');
assert(districtSeatCount('ISRAEL', 'district-pr') === 120, 'districtSeatCount should be 120');
assert(electionModeLabel('ISRAEL', 'district-pr').includes('Knesset'), 'mode label should name the Knesset');
assert(/Bader.Ofer/.test(electionModeDescription('ISRAEL', 'district-pr')), 'mode description should mention Bader–Ofer');
assert(/D.Hondt/.test(electionModeDescription('ISRAEL', 'district-pr')), 'mode description should mention D’Hondt');
assert(/3\\.25%/.test(electionModeDescription('ISRAEL', 'district-pr')), 'mode description should mention the 3.25% threshold');
assert(/61 seats form a majority/.test(electionModeDescription('ISRAEL', 'district-pr')), 'mode description should mention 61-seat majority');
assert(/not separate constituencies/.test(electionModeDescription('ISRAEL', 'district-pr')), 'mode description should say districts are not separate constituencies');
assert(/120 seats/.test(modeSummary('ISRAEL', 'district-pr')), 'mode summary should mention 120 seats');
assert(/3\\.25%/.test(modeSummary('ISRAEL', 'district-pr')), 'mode summary should mention the 3.25% threshold');
assert(/national list/.test(modeSummary('ISRAEL', 'district-pr')), 'mode summary should say national list');
assert(config.source?.source?.includes('geoBoundaries'), 'source attribution should credit geoBoundaries');
assert(/nationwide 120-seat/.test(config.source?.note ?? ''), 'source note should explain the nationwide list and map role');

// --- Reference pure Bader–Ofer/D'Hondt allocator (no surplus-vote agreements). ---
function referenceDHondt(votes, ids, seats, thresholdPercent) {
  const positive = ids.filter(id => (votes[id] ?? 0) > 0);
  const total = positive.reduce((sum, id) => sum + (votes[id] ?? 0), 0);
  let eligible = positive;
  if (thresholdPercent !== undefined && total > 0) {
    const passing = positive.filter(id => (votes[id] / total) * 100 >= thresholdPercent - 1e-9);
    if (passing.length) eligible = passing;
  }
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of eligible) {
      const won = result[String(id)];
      const q = (votes[id] ?? 0) / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[id] ?? 0) > (votes[best] ?? 0)
          || ((votes[id] ?? 0) === (votes[best] ?? 0) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

function talliesFromNational(config, votes, split = true) {
  const ids = Object.keys(votes).map(Number);
  if (!split) {
    return config.districts.map((district, index) => ({
      districtId: district.id,
      votes: Object.fromEntries(ids.map(id => [String(id), index === 0 ? votes[id] : 0])),
    }));
  }
  return config.districts.map((district, index) => {
    const votesForDistrict = {};
    for (const id of ids) {
      const base = Math.floor(votes[id] / config.districts.length);
      const extra = index < votes[id] % config.districts.length ? 1 : 0;
      if (base + extra > 0) votesForDistrict[String(id)] = base + extra;
    }
    return { districtId: district.id, votes: votesForDistrict };
  });
}

// 1. Official 2022 Knesset (25th) CEC list totals. Meretz (3.16%), Balad
// (2.91%) and the combined remaining lists (2.69%) miss the 3.25% threshold.
// Surplus-vote agreements are not modelled: the official 2022 result moved one
// seat from Labor to Likud through the Likud–Religious Zionism agreement, while
// pure Bader–Ofer/D'Hondt gives 31 Likud and 5 Labor.
const cec2022 = {
  1: 1115336, // Likud
  2: 847435,  // Yesh Atid
  3: 516470,  // Religious Zionism–Otzma Yehudit
  4: 432482,  // National Unity
  5: 392964,  // Shas
  6: 280194,  // United Torah Judaism
  7: 213687,  // Yisrael Beiteinu
  8: 194047,  // Ra'am
  9: 178735,  // Hadash–Ta'al
  10: 175992, // Labor
  11: 150793, // Meretz
  12: 138617, // Balad
  13: 127990, // Other lists combined
};
assert(Object.values(cec2022).reduce((sum, value) => sum + value, 0) === 4764742, '2022 CEC fixture must sum to 4,764,742 valid votes');
const ids2022 = Object.keys(cec2022).map(Number);
const tallies2022 = talliesFromNational(config, cec2022, true);
const result2022 = allocateDistrictSeats('district-pr', config, tallies2022, ids2022);
assert(result2022.mode === 'district-pr', 'allocation mode mismatch');
assert(result2022.totalSeats === 120, \`expected totalSeats 120, found \${result2022.totalSeats}\`);
assert(result2022.groups.length === 1 && result2022.groups[0].groupId === 'israel', 'expected one national group result');
for (const id of ids2022) {
  assert((result2022.groups[0].seats[String(id)] ?? 0) === (result2022.seatsByParty[String(id)] ?? 0),
    \`group seats should mirror seatsByParty for party \${id}\`);
}
const expected2022 = { 1: 31, 2: 24, 3: 14, 4: 12, 5: 11, 6: 7, 7: 6, 8: 5, 9: 5, 10: 5, 11: 0, 12: 0, 13: 0 };
for (const id of ids2022) {
  assert((result2022.seatsByParty[String(id)] ?? 0) === expected2022[id],
    \`2022 fixture party \${id}: expected \${expected2022[id]} seats, found \${result2022.seatsByParty[String(id)] ?? 0}\`);
}
for (const id of [11, 12, 13]) {
  assert(!result2022.seatsByParty[String(id)], \`party \${id} missed the 3.25% threshold and must win no seats\`);
}
for (const id of ids2022) {
  assert(result2022.groups[0].votes[String(id)] === cec2022[id], \`national group failed to sum district votes for party \${id}\`);
}
const expected2022Total = Object.values(result2022.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(expected2022Total === 120, \`seat totals sum to \${expected2022Total}, expected 120\`);
assert(result2022.districts.length === 15, 'national list result should keep all 15 regional districts');
for (const district of result2022.districts) {
  assert(Object.keys(district.seats).length === 0, \`district \${district.districtId} must not allocate leftover seats\`);
  assert(district.winners.length === 1, \`district \${district.districtId} should record a local vote leader only\`);
}

// 2. Threshold boundary: exactly 3.25% qualifies; 3.24% is excluded entirely.
const boundaryConfig = { ...config, groups: [{ ...group }] };
const boundaryTallies = talliesFromNational(config, { 1: 325, 2: 9675 }, false);
const boundary = allocateDistrictSeats('district-pr', boundaryConfig, boundaryTallies, [1, 2]);
assert((boundary.seatsByParty['1'] ?? 0) > 0, 'a list at exactly 3.25% must qualify and win seats');
const boundaryExpected = referenceDHondt({ 1: 325, 2: 9675 }, [1, 2], 120, 3.25);
for (const id of [1, 2]) {
  assert((boundary.seatsByParty[String(id)] ?? 0) === boundaryExpected[String(id)],
    \`boundary fixture party \${id}: expected \${boundaryExpected[String(id)]}, found \${boundary.seatsByParty[String(id)] ?? 0}\`);
}
const belowTallies = talliesFromNational(config, { 1: 324, 2: 9676 }, false);
const below = allocateDistrictSeats('district-pr', boundaryConfig, belowTallies, [1, 2]);
assert((below.seatsByParty['1'] ?? 0) === 0, 'a list below 3.25% must win no seats');
assert((below.seatsByParty['2'] ?? 0) === 120, 'all seats should go to the only qualifying list');
assert(Object.values(below.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 120, 'below-threshold fixture must still fill 120 seats');

// 3. No threshold configured keeps the old district-PR behaviour (all positive lists).
const noThresholdConfig = { ...config, groups: [{ ...group, threshold: undefined }] };
const noThreshold = allocateDistrictSeats('district-pr', noThresholdConfig,
  talliesFromNational(config, { 1: 324, 2: 9676 }, false), [1, 2]);
assert((noThreshold.seatsByParty['1'] ?? 0) > 0, 'omitting threshold should include all positive lists');

// 4. Tiny-list defensive fallback: if every list misses the threshold the chamber still fills.
const microVotes = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [index + 1, 1000]));
const microTallies = talliesFromNational(config, microVotes, false);
const micro = allocateDistrictSeats('district-pr', config, microTallies, Object.keys(microVotes).map(Number));
const microTotal = Object.values(micro.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(microTotal === 120, \`all-below-threshold fallback should still fill 120 seats, found \${microTotal}\`);

// 5. D'Hondt differs from Sainte-Laguë on a small fixture (Bader–Ofer check).
const smallVotes = { 1: 42000, 2: 26000, 3: 17000, 4: 10000, 5: 5000 };
const smallConfig = { ...config, groups: [{ ...group, seats: 5 }] };
const smallActual = allocateDistrictSeats('district-pr', smallConfig,
  talliesFromNational(config, smallVotes, false), [1, 2, 3, 4, 5]).seatsByParty;
const smallD = referenceDHondt(smallVotes, [1, 2, 3, 4, 5], 5, 3.25);
const smallS = (() => {
  const result = Object.fromEntries([1, 2, 3, 4, 5].map(id => [String(id), 0]));
  const total = Object.values(smallVotes).reduce((sum, value) => sum + value, 0);
  const eligible = [1, 2, 3, 4, 5].filter(id => smallVotes[id] / total * 100 >= 3.25);
  for (let seat = 0; seat < 5; seat++) {
    let best;
    let bestQ = -1;
    for (const id of eligible) {
      const q = smallVotes[id] / (2 * result[String(id)] + 1);
      if (q > bestQ || (q === bestQ && best !== undefined && (smallVotes[id] > smallVotes[best] || (smallVotes[id] === smallVotes[best] && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    result[String(best)] += 1;
  }
  return result;
})();
for (const id of [1, 2, 3, 4, 5]) {
  assert((smallActual[String(id)] ?? 0) === smallD[String(id)],
    \`5-seat fixture party \${id}: expected \${smallD[String(id)]} D'Hondt seats, found \${smallActual[String(id)] ?? 0}\`);
}
assert(JSON.stringify(smallD) !== JSON.stringify(smallS), '5-seat fixture should distinguish D’Hondt from Sainte-Laguë');

// --- Save normalization: new national results round-trip and legacy 15-group
// Israel district saves migrate to the nationwide allocation. ---
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Prime Minister' };
const candidate = (id, party) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
});
const candidates = [
  candidate(1, 'Likud'), candidate(2, 'Yesh Atid'), candidate(3, 'Religious Zionism'),
  candidate(4, 'National Unity'), candidate(5, 'Shas'), candidate(6, 'United Torah Judaism'),
  candidate(7, 'Yisrael Beiteinu'), candidate(8, "Ra'am"), candidate(9, 'Hadash–Ta\\'al'),
  candidate(10, 'Labor'), candidate(11, 'Meretz'), candidate(12, 'Balad'), candidate(13, 'Other lists'),
];
const pollVotes = ids2022.map(id => ({ candidate: candidates[id - 1], votes: Math.round(cec2022[id] / 1000), percentage: cec2022[id] / 4764742 * 100 }));
const districtEntries = tallies2022.map(tally => ({
  districtId: tally.districtId,
  votes: tally.votes,
  seats: {},
  winners: [1],
  squeezed: [],
  race: [],
}));
const newDistrictResults = {
  mode: 'district-pr',
  districts: districtEntries,
  groups: [{
    groupId: 'israel',
    votes: Object.fromEntries(ids2022.map(id => [String(id), cec2022[id]])),
    seats: result2022.seatsByParty,
  }],
  seatsByParty: result2022.seatsByParty,
  totalSeats: 120,
};
const rawSave = {
  country: 'ISRAEL', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults: pollVotes,
  electoralSystem: { mode: 'district-pr' },
  districtResults: newDistrictResults,
  campaignType: 'parliamentary',
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Israel national-list save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Israel national-list mode should survive normalization');
assert(normalized.districtResults?.totalSeats === 120, 'Israel saved seat total should be 120');
assert(normalized.districtResults?.groups.length === 1 && normalized.districtResults.groups[0].groupId === 'israel',
  'Israel saved result should keep one national group');
assert(JSON.stringify(normalized.districtResults.seatsByParty) === JSON.stringify(result2022.seatsByParty),
  'Israel saved seat totals should round-trip');

const legacyRaw = structuredClone(rawSave);
legacyRaw.districtResults = {
  mode: 'district-pr',
  districts: districtEntries,
  groups: config.districts.map((district, index) => ({
    groupId: district.id,
    votes: tallies2022[index].votes,
    seats: { 1: index === 0 ? 8 : 8 },
  })),
  seatsByParty: { 1: 120 },
  totalSeats: 120,
};
const legacyNormalized = normalizeGameState(legacyRaw);
assert(legacyNormalized?.districtResults?.groups.length === 1
  && legacyNormalized.districtResults.groups[0].groupId === 'israel',
  'legacy 15-group Israel district save should migrate to the national list');
assert(JSON.stringify(legacyNormalized.districtResults.seatsByParty) === JSON.stringify(result2022.seatsByParty),
  'legacy Israel save should be reallocated with the nationwide rules');
assert(legacyNormalized.districtResults.districts.every(district => Object.keys(district.seats).length === 0),
  'migrated legacy district results must not keep leftover per-district seats');

const legacyFptpRaw = structuredClone(rawSave);
legacyFptpRaw.electoralSystem = { mode: 'district-fptp' };
legacyFptpRaw.districtResults = {
  mode: 'district-fptp',
  districts: districtEntries.map(entry => ({ ...entry, seats: { 1: 1 } })),
  groups: [],
  seatsByParty: { 1: 15 },
  totalSeats: 15,
};
const legacyFptp = normalizeGameState(legacyFptpRaw);
assert(legacyFptp?.electoralSystem?.mode === 'national-pr', 'retired Israel FPTP save should fall back to national vote share');
assert(legacyFptp.districtResults === undefined, 'retired Israel FPTP district result should be dropped');

// --- Atlas model: nationwide list, local vote leaders, 120 seats / 61 majority. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Israel national-list result');
assert(atlas.nationalList === true, 'Atlas should mark Israel as a national list');
assert(atlas.nationalListThreshold === 3.25, 'Atlas should expose the 3.25% national threshold');
assert(atlas.totalSeats === 120 && atlas.majoritySeats === 61, 'Atlas should show 120 seats and a 61-seat majority');
assert(winnerModeNoun(atlas) === 'local vote leader', 'Atlas winner-mode noun should be local vote leader');
assert(atlas.levels.join(',') === 'district', 'Atlas answer should use the 15 admin districts as its only level');
for (const district of atlas.districts) {
  assert(district.groupName === 'Israel', \`Atlas district \${district.id} should sit in the Israel national list\`);
  for (const id of ids2022) {
    assert((district.groupSeats?.[String(id)] ?? 0) === (result2022.seatsByParty[String(id)] ?? 0),
      \`Atlas district \${district.id} should show national seats for party \${id}, not district seats\`);
  }
  assert(district.leaderId === district.winnerId, \`Atlas district \${district.id} should mark the local vote leader, not a separate seat winner\`);
}

console.log('Israel district verification');
console.log(\`  \${config.districts.length} regional districts · 1 nationwide list · \${group.seats} seats · \${group.allocation} · \${group.threshold}% threshold\`);
console.log(\`  2022 CEC fixture: \${ids2022.map(id => \`party \${id} \${result2022.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log(\`  Threshold boundary: 3.25% -> \${boundary.seatsByParty['1'] ?? 0} seats; 3.24% -> \${below.seatsByParty['1'] ?? 0} seats\`);
console.log(\`  5-seat fixture D'Hondt: \${smallD[1]}/\${smallD[2]}/\${smallD[3]}/\${smallD[4]}/\${smallD[5]} vs Sainte-Laguë: \${smallS[1]}/\${smallS[2]}/\${smallS[3]}/\${smallS[4]}/\${smallS[5]}\`);
console.log('Assertions passed: 15 districts, national 120-seat Bader–Ofer/D’Hondt list, 3.25% threshold, map orientation, save migration, Atlas labels.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'israel-districts-'));
try {
  const entry = path.join(tempDir, 'verify-israel-districts.ts');
  const bundle = path.join(tempDir, 'verify-israel-districts.mjs');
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
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
