#!/usr/bin/env node
// Deterministic verification for the SOUTH KOREA country data, National Assembly
// map, 300-seat semi-linked mixed-member system (254 FPTP + 46 PR list), saves
// and 17-region presidential mode.
// Run directly: node scripts/verify-south-korea-districts.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const prReferenceFile = path.join(root, 'scripts/data/south-korea-2024-pr.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`South Korea district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(prReferenceFile)) fail('scripts/data/south-korea-2024-pr.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const prReference = JSON.parse(fs.readFileSync(prReferenceFile, 'utf8'));

// ---- Country data depth (checked 27 Dec 2026) -----------------------------
function readJsonFile(relativePath) {
  const filePath = path.join(root, relativePath);
  if (!fs.existsSync(filePath)) fail(`${relativePath} is missing`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function checkData(condition, message) {
  if (!condition) fail(`country data: ${message}`);
}

const countries = readJsonFile('public/data/countries.json');
const parties = readJsonFile('public/data/parties.json');
const eventVariables = readJsonFile('public/data/event_variables.json');
const places = readJsonFile('src/data/places.json');
const leaderNames = readJsonFile('src/data/leaderNames.json');
const southKorea = countries['SOUTH KOREA'];
checkData(southKorea, 'SOUTH KOREA is missing from countries.json');
checkData(southKorea.hos === 'Lee Jae-myung', 'head of state should be President Lee Jae-myung (in office since 4 June 2025)');
checkData(southKorea.headOfGovernmentTitle === 'President', 'head of government title should remain President');
checkData(JSON.stringify(southKorea.leaderNameWeights) === JSON.stringify({ korean_m: 0.5, korean_f: 0.5 }),
  'leaderNameWeights should use the gendered korean_m/korean_f pools at 0.5/0.5');
const koreanPoolIds = ['korean_m', 'korean_f'];
for (const poolId of koreanPoolIds) {
  const pool = leaderNames[poolId];
  checkData(pool && Array.isArray(pool.firstNames) && pool.firstNames.length >= 10
    && Array.isArray(pool.lastNames) && pool.lastNames.length >= 10 && pool.order === 'family-first',
    `leaderNames.json ${poolId} should have at least 10 first/last names and family-first order`);
  checkData(new Set(pool.firstNames.map(name => name.toLowerCase())).size === pool.firstNames.length
    && new Set(pool.lastNames.map(name => name.toLowerCase())).size === pool.lastNames.length,
    `leaderNames.json ${poolId} should not repeat names`);
}
const koreanMaleNames = new Set(leaderNames.korean_m.firstNames.map(name => name.toLowerCase()));
checkData(!leaderNames.korean_f.firstNames.some(name => koreanMaleNames.has(name.toLowerCase())),
  'korean_m and korean_f first-name pools should be disjoint');
checkData(leaderNames.korean && leaderNames.korean.order === 'family-first',
  'legacy korean pool should remain available for existing countries such as North Korea');

const EXPECTED_ROSTER = [
  ['Kim Min-seok', 'Democratic Party of Korea', '#2563eb'],
  ['Jang Dong-hyeok', 'People Power Party', '#dc2626'],
  ['Shin Jang-sik', 'Rebuilding Korea Party', '#0ea5e9'],
  ['Lee Ki-in', 'Reform Party', '#f97316'],
  ['Kim Jong-hoon', 'Progressive Party', '#9333ea'],
  ['Yang Gyeong-gyu', 'Justice Party', '#eab308'],
  ['Oh Jun-ho', 'Basic Income Party', '#2dd4bf'],
  ['Song Chi-yong', 'Social Democratic Party', '#16a34a'],
];
const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];
const koreaRoster = parties['SOUTH KOREA'];
checkData(Array.isArray(koreaRoster) && koreaRoster.length === EXPECTED_ROSTER.length,
  `expected ${EXPECTED_ROSTER.length} playable South Korea parties, found ${koreaRoster?.length}`);
for (const [index, [leader, partyName, colour]] of EXPECTED_ROSTER.entries()) {
  const party = koreaRoster[index];
  checkData(party?.id === index && party?.name === leader && party?.party === partyName && party?.colour === colour,
    `roster entry ${index} should be ${leader} / ${partyName} / ${colour}`);
  checkData(/^#[0-9a-f]{6}$/i.test(party?.colour ?? ''), `${partyName} colour should be a 6-digit hex value`);
  for (const axis of AXES) {
    checkData(Number.isFinite(party?.[axis]) && party[axis] >= -100 && party[axis] <= 100,
      `${partyName} ${axis} should be a number in -100..100`);
  }
}
checkData(new Set(koreaRoster.map(party => party.party)).size === koreaRoster.length, 'party names should be unique');
checkData(new Set(koreaRoster.map(party => party.name)).size === koreaRoster.length, 'leader names should be unique');
checkData(new Set(koreaRoster.map(party => party.colour.toLowerCase())).size === koreaRoster.length,
  'party colours should be visually distinct');
const partyByParty = Object.fromEntries(koreaRoster.map(party => [party.party, party]));
checkData(partyByParty['People Power Party'].prog_cons > 0 && partyByParty['People Power Party'].soc_cap > 0
  && partyByParty['People Power Party'].pac_mil > 50, 'People Power Party platform should be conservative, pro-market and security-focused');
checkData(partyByParty['Democratic Party of Korea'].prog_cons < 0 && partyByParty['Democratic Party of Korea'].soc_cap < 0
  && partyByParty['Democratic Party of Korea'].nat_glob > 0, 'Democratic Party platform should be centre-left and internationalist');
checkData(partyByParty['Rebuilding Korea Party'].prog_cons < partyByParty['Democratic Party of Korea'].prog_cons
  && partyByParty['Rebuilding Korea Party'].soc_cap < partyByParty['Democratic Party of Korea'].soc_cap,
  'Rebuilding Korea Party should sit to the left of the Democratic Party');
checkData(partyByParty['Progressive Party'].soc_cap < -60 && partyByParty['Progressive Party'].env_eco < -50
  && partyByParty['Progressive Party'].pac_mil < -30, 'Progressive Party platform should be left-wing, ecological and anti-militarist');
checkData(partyByParty['Reform Party'].soc_cap > 60 && partyByParty['Reform Party'].auth_ana > 50,
  'Reform Party platform should be market-liberal and anti-statist');
checkData(partyByParty['Basic Income Party'].prog_cons < -60 && partyByParty['Basic Income Party'].soc_cap < 0,
  'Basic Income Party platform should be socially liberal and redistribution-focused');

const koreaBank = eventVariables.countrySpecific?.['SOUTH KOREA'];
checkData(koreaBank && typeof koreaBank === 'object', 'event_variables.json is missing the SOUTH KOREA bank');
const EXPECTED_BANK_MINIMUMS = {
  newspaper: 8, company: 12, organisation: 8, region: 8, city: 16, foreign_country: 8,
};
for (const [key, minimum] of Object.entries(EXPECTED_BANK_MINIMUMS)) {
  const list = koreaBank?.[key];
  checkData(Array.isArray(list) && list.length >= minimum,
    `event_variables SOUTH KOREA ${key} should have at least ${minimum} entries`);
  checkData(list.every(entry => typeof entry === 'string' && entry.trim() === entry && entry.length > 0 && !/[{}]/.test(entry)),
    `event_variables SOUTH KOREA ${key} entries should be clean non-empty strings`);
  checkData(new Set(list.map(entry => entry.normalize('NFC').toLowerCase())).size === list.length,
    `event_variables SOUTH KOREA ${key} should not repeat entries`);
}
for (const organisation of ['National Assembly', 'Bank of Korea', 'Constitutional Court', 'National Election Commission']) {
  checkData(koreaBank.organisation.includes(organisation),
    `event_variables SOUTH KOREA organisation bank should include ${organisation}`);
}

const koreaPlaces = places['SOUTH KOREA'];
const EXPECTED_PLACE_IDS = ['incheon', 'busan', 'mokpo', 'seoul', 'daegu', 'gwangju', 'sejong'];
checkData(Array.isArray(koreaPlaces) && koreaPlaces.length >= 5 && koreaPlaces.length <= 7,
  'places.json SOUTH KOREA should have 5–7 curated places');
checkData(koreaPlaces.length === 7 && EXPECTED_PLACE_IDS.every(id => koreaPlaces.some(place => place.id === id)),
  'places.json SOUTH KOREA should list the seven curated cities');
checkData(new Set(koreaPlaces.map(place => place.id)).size === koreaPlaces.length
  && new Set(koreaPlaces.map(place => place.city)).size === koreaPlaces.length,
  'places.json SOUTH KOREA ids and cities should be unique');
const koreaBlocIds = new Set(southKorea.blocs.map(bloc => bloc.id));
for (const place of koreaPlaces) {
  checkData(koreaBank.city.includes(place.city), `place ${place.id} city should appear in the city bank`);
  checkData(koreaBank.region.includes(place.region), `place ${place.id} region should appear in the region bank`);
  checkData(Array.isArray(place.tags) && place.tags.length > 0
    && place.tags.every(tag => ['port', 'housing', 'industry', 'border'].includes(tag)),
    `place ${place.id} should have curated place tags`);
  checkData(Array.isArray(place.blocs) && place.blocs.length > 0 && place.blocs.every(bloc => koreaBlocIds.has(bloc)),
    `place ${place.id} should map to known South Korea voter blocs`);
}

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  mandateScores,
  mandateShareForParties,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  isSemiLinkedMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  unitWordsForCountry,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { buildSittingParliament } from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};
import {
  finalizePresidentialElection,
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import { buildPresidentialRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const PR_REFERENCE = ${JSON.stringify(prReference)};

const EXPECTED_REGIONS = {
  Seoul: 48, Busan: 18, Daegu: 12, Incheon: 14, Gwangju: 8, Daejeon: 7,
  Ulsan: 6, Sejong: 2, Gyeonggi: 60, Gangwon: 8, 'North Chungcheong': 8,
  'South Chungcheong': 11, 'North Jeolla': 10, 'South Jeolla': 10,
  'North Gyeongsang': 13, 'South Gyeongsang': 16, Jeju: 3,
};
const COUNTRY_BLOCS = [
  'conservative_establishment', 'liberal_democrats', 'meritocratic_young_men',
  'progressive_young_women', 'real_estate_pragmatists',
];

const config = getCountryDistricts('SOUTH KOREA');
assert(config, 'SOUTH KOREA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'South Korea geometry is constituency geography dissolved from admin-dong boundaries, so mapKind must be admin');
assert(/OhmyNews/.test(config.source?.source ?? ''), 'source should credit OhmyNews 2024_22_elec_map');
assert(/NEC/.test(config.source?.source ?? ''), 'source should credit NEC 2024 counting data');
assert(/MIT/.test(config.source?.license ?? ''), 'geometry license should record MIT');
assert(/KOGL/.test(config.source?.license ?? '') && /CC BY-SA/.test(config.source?.license ?? ''),
  'license should record NEC KOGL and Wikipedia CC BY-SA names');
assert(/26 Dec 2026/.test(config.source?.note ?? '') && /29 Jan 2026/.test(config.source?.note ?? ''),
  'source note should state law status date and Constitutional Court ruling');
assert(/9 Nov 2026/.test(config.source?.note ?? ''), 'source note should mention 2026 boundary commission launch');
assert(/semi-linked/.test(config.source?.note ?? ''), 'source note should explain semi-linked law status');

// ---- Law/config metadata ---------------------------------------------------
assert(JSON.stringify(availableElectionModes('SOUTH KOREA')) === JSON.stringify(['semi-linked-mixed', 'national-pr']),
  'South Korea should offer semi-linked-mixed first and national-pr');
assert(config.semiLinked, 'semiLinked rules are missing');
assert(config.semiLinked.totalSeats === 300, 'semiLinked.totalSeats should be 300');
assert(config.semiLinked.prSeats === 46, 'semiLinked.prSeats should be 46');
assert(config.semiLinked.linkagePercent === 50, 'semiLinked.linkagePercent should be 50');
assert(config.semiLinked.thresholdPercent === undefined && config.semiLinked.thresholdConstituencyWins === undefined,
  'no statutory PR threshold/constituency-win barrier is in force after 29 Jan 2026');
assert(config.districts.length === 254, \`expected 254 constituencies, found \${config.districts.length}\`);
assert(config.groups.length === 1, \`expected one national PR group, found \${config.groups.length}\`);
assert(config.presidentialUnit === 'region',
  'South Korea presidential mode should aggregate the 254 districts into 17 regions');
assert(config.presidentialUnitLabels?.one === 'region' && config.presidentialUnitLabels?.many === 'regions',
  'South Korea presidential unit labels should be region/regions');
const nationalGroup = config.groups[0];
assert(nationalGroup.id === 'national-pr' && nationalGroup.seats === 46 && nationalGroup.name === 'National PR list',
  'national PR group should be national-pr with 46 seats');
assert(nationalGroup.districtIds.length === 254, 'national PR group should cover all 254 constituencies');
assert(new Set(nationalGroup.districtIds).size === 254, 'national PR group district list must not repeat districts');

assert(isDistrictMode('semi-linked-mixed'), 'semi-linked-mixed must be a district mode');
assert(isSemiLinkedMode('semi-linked-mixed'), 'isSemiLinkedMode should identify the new mode');
assert(!isNationalListMode('SOUTH KOREA', 'semi-linked-mixed'), 'semi-linked mode is not district-pr nationalList');
assert(districtSeatCount('SOUTH KOREA', 'semi-linked-mixed') === 300, 'districtSeatCount should be 300');
assert(districtSeatCount('SOUTH KOREA', 'national-pr') === 0, 'national-pr should have no district seat count');
assert(electionModeLabel('SOUTH KOREA', 'semi-linked-mixed') === 'National Assembly semi-linked PR', 'mode label override missing');
const description = electionModeDescription('SOUTH KOREA', 'semi-linked-mixed');
assert(/254/.test(description) && /46/.test(description) && /50%/.test(description),
  'description should mention 254 constituencies, 46 PR seats and 50% linkage');
assert(/Constitutional Court/.test(description) && /29 January 2026/.test(description),
  'description should state the 29 January 2026 Constitutional Court ruling');
assert(/151/.test(description), 'description should mention the 151-seat majority');
const summary = modeSummary('SOUTH KOREA', 'semi-linked-mixed');
assert(/300 seats/.test(summary) && /254 constituency FPTP/.test(summary) && /46 national PR list/.test(summary) && /50% linkage/.test(summary),
  \`unexpected mode summary: \${summary}\`);
const words = unitWordsForCountry('SOUTH KOREA');
assert(words.district.one === 'constituency' && words.district.many === 'constituencies' && words.district.label === 'Constituencies',
  'district unit words should be constituency/constituencies');
assert(words.region.one === 'region' && words.region.many === 'regions' && /Provinces/.test(words.region.label),
  'region unit words should use regions and provinces');

// ---- Map data --------------------------------------------------------------
const districtIds = new Set();
const districtNames = new Set();
const regionCounts = {};
const blocTotals = Object.fromEntries(COUNTRY_BLOCS.map(bloc => [bloc, 0]));
let totalWeight = 0;
let totalPathChars = 0;
for (const district of config.districts) {
  assert(/^kr-\\d{7}$/.test(district.id), \`unexpected district id \${district.id}\`);
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(typeof district.name === 'string' && district.name.trim().length > 3, \`\${district.id} missing name\`);
  assert(!districtNames.has(district.name), \`duplicate district name \${district.name}\`);
  districtNames.add(district.name);
  assert(district.nation === 'South Korea', \`\${district.id} nation should be South Korea\`);
  assert(district.region in EXPECTED_REGIONS, \`\${district.id} has unknown region \${district.region}\`);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid electorate weight\`);
  totalWeight += district.weight;
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 viewBox\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, \`\${district.id} has invalid SVG path\`);
  totalPathChars += district.path.length;
  const coordinates = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(coordinates.length > 2 && coordinates.every(Number.isFinite), \`\${district.id} path has non-finite coordinates\`);
  for (let i = 0; i + 1 < coordinates.length; i += 2) {
    assert(coordinates[i] >= 0 && coordinates[i] <= 1000 && coordinates[i + 1] >= 0 && coordinates[i + 1] <= 700,
      \`\${district.id} path is outside the 1000x700 viewBox\`);
  }
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === COUNTRY_BLOCS.length, \`\${district.id} should list all 5 country blocs\`);
  let blocSum = 0;
  for (const bloc of COUNTRY_BLOCS) {
    assert(Number.isFinite(blocs[bloc]) && blocs[bloc] > 0, \`\${district.id} bloc \${bloc} must be positive\`);
    blocSum += blocs[bloc];
    blocTotals[bloc] += district.weight * blocs[bloc];
  }
  assert(Math.abs(blocSum - 1) < 0.0002, \`\${district.id} bloc shares sum to \${blocSum}\`);
  assert(nationalGroup.districtIds.includes(district.id), \`\${district.id} not covered by the national PR group\`);
}
for (const [region, count] of Object.entries(EXPECTED_REGIONS)) {
  assert(regionCounts[region] === count, \`\${region}: expected \${count} constituencies, found \${regionCounts[region]}\`);
}
assert(Object.keys(regionCounts).length === 17, 'expected all 17 regions');
assert(totalWeight === 44245552, \`expected 44,245,552 registered 2024 electors, found \${totalWeight}\`);
assert(totalPathChars > 50000 && totalPathChars < 250000, \`unexpected geometry size \${totalPathChars} path chars\`);
const byName = new Map(config.districts.map(district => [district.name, district]));
assert(byName.get('Seoul Jongno')?.weight === 126041, 'Seoul Jongno electorate weight should be 126,041 (NEC 2024)');
assert(byName.get('Busan Haeundae A')?.weight === 185494, 'Busan Haeundae A electorate weight should be 185,494');
for (const bloc of COUNTRY_BLOCS) {
  const share = blocTotals[bloc] / totalWeight;
  const target = { conservative_establishment: 0.32, liberal_democrats: 0.30, meritocratic_young_men: 0.13,
    progressive_young_women: 0.10, real_estate_pragmatists: 0.15 }[bloc];
  assert(Math.abs(share - target) < 0.002, \`electorate-weighted \${bloc} share \${share.toFixed(4)} should be anchored near \${target}\`);
}
const regionShare = (region, bloc) => {
  let weight = 0;
  let total = 0;
  for (const district of config.districts) {
    if (district.region !== region) continue;
    weight += district.weight;
    total += district.weight * district.blocs[bloc];
  }
  return total / weight;
};
assert(regionShare('North Gyeongsang', 'conservative_establishment') > regionShare('North Gyeongsang', 'liberal_democrats') + 0.2,
  'North Gyeongsang should lean conservative from official 2024 vote geography');
assert(regionShare('South Jeolla', 'liberal_democrats') > regionShare('South Jeolla', 'conservative_establishment') + 0.2,
  'South Jeolla should lean liberal from official 2024 vote geography');
assert(regionShare('South Jeolla', 'progressive_young_women') > regionShare('North Gyeongsang', 'progressive_young_women') + 0.1,
  'progressive bloc should be stronger in South Jeolla than North Gyeongsang');
assert(regionShare('Gwangju', 'progressive_young_women') > regionShare('Seoul', 'progressive_young_women'),
  'Gwangju should have a stronger progressive bloc than Seoul');

// North must be up (lower SVG y is further north), west left.
const label = name => {
  const district = byName.get(name);
  assert(district, \`missing fixture district \${name}\`);
  return district.label;
};
assert(label('Seoul Jongno')[1] < label('Busan Haeundae A')[1], 'map is upside down: Seoul should be above Busan');
assert(label('Gangwon Sokcho-Goseong-Yangyang-Inje')[1] < label('Jeju Seogwipo')[1], 'map is upside down: Gangwon should be above Jeju');
assert(label('Seoul Jongno')[1] < label('Jeju Jeju A')[1], 'map is upside down: Seoul should be above Jeju');
assert(label('Incheon Yeonsu A')[0] < label('Ulsan Dong')[0], 'map is mirrored: Incheon should be left of Ulsan');
assert(label('South Jeolla Mokpo')[0] < label('North Gyeongsang Buk, Pohang')[0], 'map is mirrored: Mokpo should be left of Pohang');
assert(label('Seoul Jongno')[0] < label('Gangwon Chuncheon-Cheorwon-Hwacheon-Yanggu A')[0], 'Seoul should be left of Chuncheon');

// ---- Allocation engine -----------------------------------------------------
const uniformIds = [1, 2, 3, 4];
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 10000 };
const uniformTallies = config.districts.map(district => ({
  districtId: district.id,
  votes: Object.fromEntries(uniformIds.map(id => [String(id), uniformVotes[id]])),
}));
const uniform = allocateDistrictSeats('semi-linked-mixed', config, uniformTallies, uniformIds);
assert(uniform.mode === 'semi-linked-mixed', 'allocation mode mismatch');
assert(uniform.totalSeats === 300, \`expected totalSeats 300, got \${uniform.totalSeats}\`);
assert(uniform.districts.length === 254, \`expected 254 district results, got \${uniform.districts.length}\`);
assert(uniform.groups.length === 1 && uniform.groups[0].groupId === 'national-pr', 'expected one national PR group result');
assert(uniform.districts.every(district => district.winners[0] === 1 && district.seats['1'] === 1),
  'uniform fixture should elect party 1 in all 254 constituencies');
assert(uniform.constituencySeatsByParty['1'] === 254, 'party 1 should hold 254 constituency seats');
assert(uniform.listSeatsByParty['1'] === undefined, 'party 1 already exceeds its proportional entitlement and should win 0 PR seats');
assert(uniform.listSeatsByParty['2'] === 23 && uniform.listSeatsByParty['3'] === 15 && uniform.listSeatsByParty['4'] === 8,
  \`uniform adjusted PR seats expected 2=23,3=15,4=8, got \${JSON.stringify(uniform.listSeatsByParty)}\`);
assert(Object.values(uniform.listSeatsByParty).reduce((sum, n) => sum + n, 0) === 46, 'PR list seats should sum to 46');
assert(Object.values(uniform.groups[0].seats).reduce((sum, n) => sum + n, 0) === 46, 'group result seats should sum to 46');
const uniformSeatTotal = Object.values(uniform.seatsByParty).reduce((sum, n) => sum + n, 0);
assert(uniformSeatTotal === 300, \`seatsByParty should sum to 300, got \${uniformSeatTotal}\`);
assert(uniform.seatsByParty['1'] === 254 && uniform.seatsByParty['2'] === 23 && uniform.seatsByParty['3'] === 15 && uniform.seatsByParty['4'] === 8,
  'uniform combined seats mismatch');

function makeConfig(districtCount, totalSeats, prSeats, extra = {}) {
  const districtIds = Array.from({ length: districtCount }, (_, index) => \`d\${index + 1}\`);
  return {
    mapKind: 'synthetic',
    modes: ['semi-linked-mixed', 'national-pr'],
    semiLinked: { totalSeats, prSeats, linkagePercent: 50, ...extra },
    districts: districtIds.map((id, index) => ({
      id, name: \`District \${index + 1}\`, weight: 1, blocs: {}, path: 'M0 0L1 0L1 1Z', label: [0, 0],
    })),
    groups: [{ id: 'national-pr', name: 'National PR list', districtIds, seats: prSeats }],
  };
}
function makeTallies(districtIds, votesFor, secondVotesFor) {
  return districtIds.map((districtId, index) => ({
    districtId,
    votes: votesFor(index),
    ...(secondVotesFor ? { secondVotes: secondVotesFor(index) } : {}),
  }));
}
const zeroDistrictVotes = counts => Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v]));

// Residual branch: L < PR seats, remainder allocated by PR vote share.
const residualConfig = makeConfig(6, 10, 4);
const residualTallies = residualConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index < 4 ? { 1: 60, 2: 30, 3: 10 } : { 2: 60, 1: 30, 3: 10 },
}));
const residualSecond = residualConfig.districts.map(district => ({
  districtId: district.id,
  votes: { 1: 400, 2: 350, 3: 250 },
}));
const residual = allocateDistrictSeats('semi-linked-mixed', residualConfig, residualTallies, [1, 2, 3], residualSecond);
assert(JSON.stringify(residual.listSeatsByParty) === JSON.stringify({ 1: 1, 2: 2, 3: 1 }),
  \`residual fixture PR seats expected 1=1,2=2,3=1, got \${JSON.stringify(residual.listSeatsByParty)}\`);
assert(JSON.stringify(residual.seatsByParty) === JSON.stringify({ 1: 5, 2: 4, 3: 1 }),
  \`residual fixture combined seats expected 1=5,2=4,3=1, got \${JSON.stringify(residual.seatsByParty)}\`);
assert(residual.totalSeats === 10, 'residual fixture totalSeats should be 10');

// Adjustment branch and half-up linkage rounding: L > PR seats, scaled down.
const halfConfig = makeConfig(5, 10, 5);
const halfTallies = halfConfig.districts.map(district => ({ districtId: district.id, votes: { 3: 60, 1: 20, 2: 20 } }));
const halfSecond = halfConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? { 1: 500, 2: 300, 3: 200 } : {},
}));
const half = allocateDistrictSeats('semi-linked-mixed', halfConfig, halfTallies, [1, 2, 3], halfSecond);
assert(JSON.stringify(half.listSeatsByParty) === JSON.stringify({ 1: 3, 2: 2 }),
  \`half-up linked rounding fixture expected PR seats 1=3,2=2, got \${JSON.stringify(half.listSeatsByParty)}\`);
assert(JSON.stringify(half.seatsByParty) === JSON.stringify({ 1: 3, 2: 2, 3: 5 }),
  \`half-up linked rounding fixture combined seats mismatch: \${JSON.stringify(half.seatsByParty)}\`);

// Threshold boundary fixture (historical 3% / 5-win rule, used for 2020-2024).
// 80 districts won by party 1; PR votes total 1000 (party1 921, party2 30 = 3.00%,
// party3 29 = 2.90%, party4 20 = 2.00%).
const thresholdConfig = makeConfig(80, 100, 20, { thresholdPercent: 3, thresholdConstituencyWins: 5 });
const thresholdBaseVotes = { 1: 60, 2: 30, 3: 10, 4: 0 };
const thresholdTallies = makeTallies(
  thresholdConfig.districts.map(d => d.id),
  () => thresholdBaseVotes,
);
const thresholdSecond = thresholdConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? { 1: 921, 2: 30, 3: 29, 4: 20 } : {},
}));
const thresholdResult = allocateDistrictSeats('semi-linked-mixed', thresholdConfig, thresholdTallies, [1, 2, 3, 4], thresholdSecond);
assert(thresholdResult.listSeatsByParty['2'] === 2, 'exact 3% party at the threshold should qualify and win 2 linked PR seats');
assert(thresholdResult.listSeatsByParty['3'] === undefined && thresholdResult.listSeatsByParty['4'] === undefined,
  'parties below 3% without 5 constituency wins must be excluded');
assert(thresholdResult.listSeatsByParty['1'] === 18, 'threshold fixture party 1 should win 18 PR seats');
assert(thresholdResult.seatsByParty['1'] === 98 && thresholdResult.seatsByParty['2'] === 2,
  'threshold fixture combined seats mismatch');

// Current no-threshold rule: the same profile gives seat(s) to parties below 3%
// because the statutory 3% / 5-seat barriers were struck down on 29 Jan 2026.
const noThresholdConfig = makeConfig(80, 100, 20);
const noThresholdResult = allocateDistrictSeats('semi-linked-mixed', noThresholdConfig, thresholdTallies, [1, 2, 3, 4], thresholdSecond);
assert((noThresholdResult.listSeatsByParty['3'] ?? 0) > 0 && (noThresholdResult.listSeatsByParty['4'] ?? 0) > 0,
  'with no threshold in force, 2.9% and 2.0% parties should win linked PR seats');
assert(noThresholdResult.listSeatsByParty['2'] === 3, \`no-threshold party 2 expected 3 PR seats, got \${noThresholdResult.listSeatsByParty['2']}\`);
assert(noThresholdResult.listSeatsByParty['1'] === 15, \`no-threshold party 1 expected 15 PR seats, got \${noThresholdResult.listSeatsByParty['1']}\`);

// 5 constituency wins alternative qualification, zero PR votes allowed but no
// seats; 2% PR party with 5 wins gets linked rounding (.5 -> 1) and survives.
const altWinsConfig = makeConfig(254, 300, 46, { thresholdPercent: 3, thresholdConstituencyWins: 5 });
const altTallies = makeTallies(
  altWinsConfig.districts.map(d => d.id),
  index => index < 5 ? { 2: 60, 1: 30 } : { 1: 60, 2: 30 },
);
const altSecond = altWinsConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? { 1: 980, 2: 20 } : {},
}));
const altWinsResult = allocateDistrictSeats('semi-linked-mixed', altWinsConfig, altTallies, [1, 2], altSecond);
assert(altWinsResult.listSeatsByParty['1'] === 45 && altWinsResult.listSeatsByParty['2'] === 1,
  \`5-win alternative fixture PR seats expected 1=45,2=1, got \${JSON.stringify(altWinsResult.listSeatsByParty)}\`);
assert(altWinsResult.seatsByParty['1'] === 294 && altWinsResult.seatsByParty['2'] === 6,
  \`5-win alternative fixture combined seats expected 1=294,2=6, got \${JSON.stringify(altWinsResult.seatsByParty)}\`);
const altWinsFailConfig = makeConfig(254, 300, 46, { thresholdPercent: 3, thresholdConstituencyWins: 6 });
const altWinsFail = allocateDistrictSeats('semi-linked-mixed', altWinsFailConfig, altTallies, [1, 2], altSecond);
assert(altWinsFail.listSeatsByParty['2'] === undefined, 'a 2% party with only 5 wins must fail a 6-win alternative');
assert(altWinsFail.seatsByParty['1'] === 295 && altWinsFail.seatsByParty['2'] === 5,
  \`6-win cutoff combined seats expected 1=295,2=5, got \${JSON.stringify(altWinsFail.seatsByParty)}\`);

// Official 2024 PR reference: 4 qualified parties + 2 non-seat-allocating
// constituency winners (base 300 - 2 = 298) reproduce People Future 18,
// Democratic Alliance 14, Rebuilding Korea 12, Reform 2.
const refConfig = makeConfig(3, 300, 46, { thresholdPercent: 3, thresholdConstituencyWins: 5 });
const refTallies = refConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? { 4: 60, 5: 20, 6: 20 } : index === 1 ? { 5: 60, 4: 20, 6: 20 } : { 6: 60, 4: 20, 5: 20 },
}));
const refSecond = refConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0 ? {
    1: 10395264, 2: 7567459, 3: 6874278, 4: 1025775,
  } : {},
}));
const refResult = allocateDistrictSeats('semi-linked-mixed', refConfig, refTallies, [1, 2, 3, 4, 5, 6], refSecond);
assert(refResult.listSeatsByParty['1'] === PR_REFERENCE.seatAllocatingParties[0].prSeats
  && refResult.listSeatsByParty['2'] === PR_REFERENCE.seatAllocatingParties[1].prSeats
  && refResult.listSeatsByParty['3'] === PR_REFERENCE.seatAllocatingParties[2].prSeats
  && refResult.listSeatsByParty['4'] === PR_REFERENCE.seatAllocatingParties[3].prSeats,
  \`official 2024 PR reference expected 18/14/12/2, got \${JSON.stringify(refResult.listSeatsByParty)}\`);
assert(Object.values(refResult.listSeatsByParty).reduce((sum, n) => sum + n, 0) === 46, 'official 2024 PR reference should total 46');
assert(refResult.listSeatsByParty['5'] === undefined && refResult.listSeatsByParty['6'] === undefined,
  'non-qualified constituency-only parties must not win list seats');
assert(refResult.constituencySeatsByParty['4'] === 1 && refResult.constituencySeatsByParty['5'] === 1 && refResult.constituencySeatsByParty['6'] === 1,
  'official 2024 reference constituency seats mismatch');

// Zero-vote guard: no district winners, no PR seats, chamber size still 300.
const zeroTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const zero = allocateDistrictSeats('semi-linked-mixed', config, zeroTallies, uniformIds);
assert(zero.totalSeats === 300, 'zero-vote semi-linked election should still report a 300-seat chamber');
assert(zero.districts.length === 254 && zero.districts.every(d => d.winners.length === 0 && Object.keys(d.seats).length === 0),
  'zero-vote districts must elect nobody');
assert(Object.keys(zero.seatsByParty).length === 0 && Object.keys(zero.listSeatsByParty ?? {}).length === 0,
  'zero-vote election must award no seats');
assert(zero.groups.length === 1 && Object.keys(zero.groups[0].seats).length === 0, 'zero-vote PR group must award no seats');
const noConfig = allocateDistrictSeats('semi-linked-mixed', { ...config, semiLinked: undefined, modes: ['semi-linked-mixed'] }, uniformTallies, uniformIds);
assert(noConfig.totalSeats === 0 && Object.keys(noConfig.seatsByParty).length === 0,
  'missing semiLinked rules must fail closed with zero seats');

// ---- Saves, mandate helpers, Atlas ----------------------------------------
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'President' };
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'SOUTH KOREA', phase: 'results', totalPolls: 10, currentPoll: 10, countryData,
  candidates: [
    candidate(1, 'Alpha', { is_player: true }),
    candidate(2, 'Beta'),
    candidate(3, 'Gamma'),
    candidate(4, 'Delta'),
  ],
  playerCandidate: candidate(1, 'Alpha', { is_player: true }),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'semi-linked-mixed' },
  districtResults: uniform,
  previousElection: { seatsByParty: { Alpha: 240, Beta: 40, Gamma: 20 }, parties: ['Alpha', 'Beta', 'Gamma'], mode: 'semi-linked-mixed', term: 1 },
  sittingParliament: { seatsByParty: { Alpha: 240, Beta: 40, Gamma: 20 }, parties: ['Alpha', 'Beta', 'Gamma'], totalSeats: 300, mode: 'semi-linked-mixed', term: 1 },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid South Korea semi-linked save should normalize');
assert(normalized.electoralSystem?.mode === 'semi-linked-mixed', 'semi-linked mode must survive save normalization');
assert(normalized.districtResults?.mode === 'semi-linked-mixed', 'districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 300, 'saved districtResults totalSeats should be 300');
assert(normalized.districtResults?.districts.length === 254, 'save should keep 254 district results');
assert(normalized.districtResults?.groups.length === 1 && normalized.districtResults.groups[0].groupId === 'national-pr',
  'save should keep one national PR group');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(uniform.seatsByParty),
  'save should preserve seat totals');
assert(normalized.previousElection?.mode === 'semi-linked-mixed', 'previousElection should accept semi-linked mode');
assert(normalized.sittingParliament?.mode === 'semi-linked-mixed' && normalized.sittingParliament.totalSeats === 300,
  'sittingParliament should accept semi-linked mode');

const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...wrongTotal.districtResults, totalSeats: 254 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined, 'save with 254 total seats must be rejected');
const wrongTotal434 = structuredClone(rawSave);
wrongTotal434.districtResults = { ...wrongTotal434.districtResults, totalSeats: 434 };
assert(normalizeGameState(wrongTotal434)?.districtResults === undefined, 'save with 434 total seats must be rejected');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults.groups = [];
assert(normalizeGameState(missingGroup)?.districtResults === undefined, 'save missing the national PR group must be rejected');
const badGroupId = structuredClone(rawSave);
badGroupId.districtResults.groups = [{ ...badGroupId.districtResults.groups[0], groupId: 'other' }];
assert(normalizeGameState(badGroupId)?.districtResults === undefined, 'save with wrong PR group id must be rejected');
const shortPrGroup = structuredClone(rawSave);
shortPrGroup.districtResults.groups[0].seats = { 2: 22, 3: 15, 4: 8 };
assert(normalizeGameState(shortPrGroup)?.districtResults === undefined, 'save with 45 PR group seats must be rejected');
const badPartySum = structuredClone(rawSave);
badPartySum.districtResults.seatsByParty = { 1: 253, 2: 23, 3: 15, 4: 8 };
assert(normalizeGameState(badPartySum)?.districtResults === undefined, 'save with 299 seatsByParty total must be rejected');
const badListSeats = structuredClone(rawSave);
badListSeats.districtResults.listSeatsByParty = { ...badListSeats.districtResults.listSeatsByParty, 2: 24 };
assert(normalizeGameState(badListSeats)?.districtResults === undefined, 'save with inconsistent list/constituency seat breakdown must be rejected');
const missingDistrict = structuredClone(rawSave);
missingDistrict.districtResults.districts = missingDistrict.districtResults.districts.slice(0, 253);
assert(normalizeGameState(missingDistrict)?.districtResults === undefined, 'save missing a constituency result must be rejected');
const doubleSeat = structuredClone(rawSave);
doubleSeat.districtResults.districts[0].seats = { 1: 2 };
assert(normalizeGameState(doubleSeat)?.districtResults === undefined, 'save with two seats in a constituency must be rejected');

const state = normalized;
state.pollResults = state.candidates.map((c, index) => ({
  candidate: c, votes: 300 - index * 50, percentage: (4 - index) / 10 * 100,
  seats: uniform.seatsByParty[String(c.id)] ?? 0,
}));
state.initialPollResults = Object.fromEntries(state.pollResults.map(r => [r.candidate.party, r.percentage]));
state.previousPollResults = { ...state.initialPollResults };

assert(mandateShareForParties(state.pollResults, ['Alpha']) > 50, 'Alpha should hold a seat majority');
assert(Math.abs(mandateShareForParties(state.pollResults, ['Beta', 'Gamma', 'Delta']) - 46 / 300 * 100) < 0.001,
  'minor parties coalition seat share should be 46/300');
assert(sortResultsByMandate(state.pollResults)[0].candidate.party === 'Alpha', 'mandate sort should put Alpha first');
assert(Math.abs(Object.values(mandateScores(state.pollResults)).reduce((sum, value) => sum + value, 0) - 100) < 0.001,
  'mandateScores should sum to 100');
const sitting = buildSittingParliament('semi-linked-mixed', state.pollResults, uniform, { term: 1 });
assert(sitting && sitting.totalSeats === 300 && sitting.seatsByParty.Alpha === 254,
  'buildSittingParliament should keep 300 seats and district totals for semi-linked mode');

const model = buildAtlasModel(state);
assert(model, 'Atlas model should build for South Korea semi-linked results');
assert(model.isSemiLinked && model.isFptp && !model.isParallelMixed && !model.mixedMember && !model.nationalList,
  'Atlas flags should identify semi-linked mixed-member');
assert(winnerModeNoun(model) === 'constituency winner', 'winner mode noun should be constituency winner');
assert(model.totalSeats === 300 && model.majoritySeats === 151,
  \`Atlas majority should be 151 of 300, got \${model.majoritySeats} of \${model.totalSeats}\`);
assert(model.levels.includes('district') && model.levels.includes('region') && !model.levels.includes('nation'),
  'Atlas should expose district and region levels only');
assert(model.regions.length === 17, \`Atlas should expose 17 regions, found \${model.regions.length}\`);
const regionSeatTotal = model.regions.reduce((sum, region) => sum + region.totalSeats, 0);
assert(regionSeatTotal === 254, \`regions should sum to 254 constituency seats only, found \${regionSeatTotal}\`);
const seoul = model.regionMap.get('Seoul');
assert(seoul && seoul.totalSeats === 48 && seoul.seats['1'] === 48,
  \`Seoul region should have 48 constituency seats, found \${seoul?.totalSeats}\`);
const jeju = model.regionMap.get('Jeju');
assert(jeju && jeju.totalSeats === 3 && jeju.members.length === 3, 'Jeju region should have 3 constituencies');
const jongno = model.districtMap.get('kr-2110101');
assert(jongno && jongno.name === 'Seoul Jongno' && jongno.winnerId === '1' && jongno.winnerSeats === 1,
  'Seoul Jongno district unit should show party 1 as constituency winner');
assert(jongno.groupSeats === null, 'semi-linked district must not carry local PR group seats');
assert(model.partyMap.get('1')?.seats === 254 && model.partyMap.get('2')?.seats === 23,
  'Atlas party seats should include constituency + national PR list seats');
const plan = buildAtlasRevealPlan(model);
assert(plan, 'Declaration Night reveal plan should build');
assert(plan.steps.length === 255, \`expected 254 constituency waves + 1 PR wave, found \${plan.steps.length}\`);
assert(plan.districtOrder.length === 254, 'reveal plan should declare all 254 constituencies');
const revealSeats = plan.steps.reduce((sum, step) => sum + step.seatsCount, 0);
assert(revealSeats === 300, \`reveal plan seats should sum to 300, found \${revealSeats}\`);
assert(plan.steps[plan.steps.length - 1].id === 'pr:national-pr'
  && plan.steps[plan.steps.length - 1].districtIds.length === 0
  && plan.steps[plan.steps.length - 1].seatsCount === 46,
  'final reveal wave should award the 46 national PR list seats without re-declaring districts');

// ---- Presidential election mode (single-round plurality) ------------------
assert(supportsPresidentialCampaign('SOUTH KOREA'), 'South Korea should offer the presidential campaign type');
assert(presidentialSystemForCountry('SOUTH KOREA') === 'plurality',
  'South Korea presidential system should be single-round plurality');
assert(presidentialSystemLabel('SOUTH KOREA').includes('Single-round'),
  'South Korea presidential system label should describe the single round');
assert(!presidentialSystemLabel('SOUTH KOREA').includes('Two-round'),
  'South Korea presidential system label must not mention two rounds');
assert(presidentialCampaignSummary('SOUTH KOREA') === 'Single-round national vote · most votes wins',
  'South Korea setup summary should describe single-round plurality');
assert(/single nationwide vote/.test(presidentialCampaignCardDescription('SOUTH KOREA')),
  'South Korea campaign card should describe a single nationwide vote');
assert(/no runoff/.test(presidentialCampaignExplainer('SOUTH KOREA')),
  'South Korea explainer should state there is no runoff');
assert(/single round/.test(presidentialCandidateExplainer('SOUTH KOREA')),
  'South Korea candidate explainer should describe a single round');

const koreaWeights = presidentialRegionWeights('SOUTH KOREA');
assert(koreaWeights, 'South Korea presidential region weights should exist');
assert(Object.keys(koreaWeights).length === 17,
  \`expected 17 South Korea presidential projection units, found \${Object.keys(koreaWeights).length}\`);
const koreaWeightSum = Object.values(koreaWeights).reduce((sum, value) => sum + value, 0);
assert(Math.abs(koreaWeightSum - 1) < 1e-9,
  \`South Korea presidential weights should sum to 1, got \${koreaWeightSum}\`);

const presidentialFixtureCandidates = [
  candidate(1, 'Alpha', { is_player: true, name: 'Alpha leader' }),
  candidate(2, 'Beta'),
  candidate(3, 'Gamma'),
];
const presidentialFixtureRows = [
  { candidateId: 1, party: 'Alpha', leader: 'Alpha leader', colour: '#112233', isPlayer: true, votes: 4100, percentage: 41 },
  { candidateId: 2, party: 'Beta', leader: 'Beta leader', colour: '#223344', isPlayer: false, votes: 3400, percentage: 34 },
  { candidateId: 3, party: 'Gamma', leader: 'Gamma leader', colour: '#334455', isPlayer: false, votes: 2500, percentage: 25 },
];
const presidentialPollResults = presidentialFixtureCandidates.map((candidateEntry, index) => ({
  candidate: candidateEntry,
  votes: presidentialFixtureRows[index].votes,
  percentage: presidentialFixtureRows[index].percentage,
}));
const presidentialBlocStats = COUNTRY_BLOCS.map((blocId, index) => ({
  blocId,
  blocName: blocId,
  week: 1,
  weight: 1 / COUNTRY_BLOCS.length,
  size: 1000,
  percentages: {
    Alpha: index === 0 ? 48 : index === 1 ? 35 : index === 2 ? 25 : index === 3 ? 22 : 30,
    Beta: index === 0 ? 32 : index === 1 ? 40 : index === 2 ? 45 : index === 3 ? 30 : 35,
    Gamma: index === 0 ? 20 : index === 1 ? 25 : index === 2 ? 30 : index === 3 ? 48 : 35,
  },
  leadingParty: 'Alpha',
  leadingPercentage: 48,
  turnout: 0.8,
  expectedVoters: 1000,
  actualVoters: 800,
  electorate: 1000,
}));

const koreaCampaignProjection = projectPresidentialRegions(
  'SOUTH KOREA',
  presidentialBlocStats,
  toPresidentialResultRows(presidentialPollResults),
);
assert(koreaCampaignProjection, 'South Korea campaign projection should exist with bloc data');
const koreaProjectionRegions = Object.keys(koreaCampaignProjection.leaders);
assert(koreaProjectionRegions.length === 17,
  \`expected 17 South Korea projection regions, found \${koreaProjectionRegions.length}\`);
for (const region of koreaProjectionRegions) {
  const shares = koreaCampaignProjection.shares[region];
  assert(shares, \`South Korea projection is missing shares for \${region}\`);
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    \`South Korea projection has an invalid share in \${region}\`);
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01,
    \`South Korea \${region} projected shares sum to \${sum}, expected 100\`);
}
for (const row of presidentialFixtureRows) {
  let aggregated = 0;
  for (const region of koreaProjectionRegions) {
    aggregated += (koreaWeights[region] ?? 0) * (koreaCampaignProjection.shares[region]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    \`South Korea \${row.party} weighted regional projection \${aggregated.toFixed(3)} differs from national \${row.percentage.toFixed(3)}\`);
}

const pluralityResult = finalizePresidentialElection({
  country: 'SOUTH KOREA',
  results: presidentialPollResults,
  blocStats: presidentialBlocStats,
  votingData: [],
  countryData,
  candidates: presidentialFixtureCandidates,
  pollNumber: 10,
});
assert(pluralityResult, 'South Korea plurality finalize should return a result');
assert(pluralityResult.system === 'plurality', 'South Korea finalize system should be plurality');
assert(pluralityResult.runoff === false, 'South Korea plurality winner below 50% must not trigger a runoff');
assert(pluralityResult.secondRound === undefined && !Object.hasOwn(pluralityResult, 'secondRound'),
  'South Korea plurality result must not carry a second round');
assert(pluralityResult.winnerId === 1, 'South Korea plurality winner should be the highest vote candidate');
assert(pluralityResult.firstRound.results[0].candidateId === 1
  && pluralityResult.firstRound.results[0].percentage < 50,
  'plurality fixture should elect a winner with less than 50% of the vote');
assert(JSON.stringify(pluralityResult.firstRound.regions) === JSON.stringify(koreaCampaignProjection),
  'South Korea finalized regions should match the campaign projection');

const koreaPresidentialUnits = presidentialMapUnits(config, pluralityResult.firstRound.regions);
assert(koreaPresidentialUnits.length === 17,
  \`expected 17 South Korea presidential map units, found \${koreaPresidentialUnits.length}\`);
assert(new Set(koreaPresidentialUnits.map(unit => unit.key)).size === 17,
  'South Korea presidential map units should be unique regions');
assert(koreaPresidentialUnits.every(unit => typeof unit.name === 'string' && unit.name.length > 0),
  'South Korea presidential map units should have names');
const firstDistrict = config.districts[0];
assert(presidentialMapUnitKey(firstDistrict, pluralityResult.firstRound.regions, config) === firstDistrict.region,
  'South Korea presidential map key should group a constituency into its region');
assert(presidentialMapUnitLabel(config, firstDistrict.region) === firstDistrict.region,
  'South Korea presidential map unit label should be the region name');
const koreaPresidentialPlan = buildPresidentialRevealPlan(config, pluralityResult.firstRound.regions);
assert(koreaPresidentialPlan, 'South Korea presidential reveal plan should build');
assert(koreaPresidentialPlan.steps.length === 17,
  \`expected 17-step South Korea presidential reveal, found \${koreaPresidentialPlan.steps.length}\`);
assert(koreaPresidentialPlan.regionOrder.length === 17,
  'South Korea presidential reveal should order all 17 regions');
assert(koreaPresidentialPlan.totalMs > 0, 'South Korea presidential reveal should have a positive duration');
assert(koreaPresidentialPlan.regionOrder.every(region => Object.hasOwn(koreaWeights, region)),
  'South Korea presidential reveal should only declare the 17 regions');

const presidentialSave = structuredClone(rawSave);
presidentialSave.campaignType = 'presidential';
presidentialSave.candidates = presidentialFixtureCandidates.map(entry => ({ ...entry }));
presidentialSave.playerCandidate = presidentialSave.candidates[0];
presidentialSave.electoralSystem = { mode: 'semi-linked-mixed' };
presidentialSave.districtResults = uniform;
presidentialSave.presidential = pluralityResult;
presidentialSave.pollResults = presidentialPollResults.map((row, index) => ({
  ...row,
  change: 0,
}));
const normalizedPresidential = normalizeGameState(presidentialSave);
assert(normalizedPresidential, 'valid South Korea presidential save should normalize');
assert(normalizedPresidential.campaignType === 'presidential',
  'South Korea presidential campaign type should survive save normalization');
assert(normalizedPresidential.electoralSystem?.mode === 'national-pr',
  'South Korea presidential save should force national-pr');
assert(normalizedPresidential.districtResults === undefined,
  'South Korea presidential save should clear district results');
assert(normalizedPresidential.previousElection === undefined && normalizedPresidential.sittingParliament === undefined,
  'South Korea presidential save should clear parliamentary artifacts');
assert(normalizedPresidential.presidential?.system === 'plurality',
  'South Korea plurality system should round-trip in saves');
assert(normalizedPresidential.presidential?.runoff === false
  && normalizedPresidential.presidential?.secondRound === undefined,
  'South Korea plurality save should not gain a runoff or second round');
assert(normalizedPresidential.presidential?.winnerId === 1,
  'South Korea plurality winner should round-trip');
assert(Object.keys(normalizedPresidential.presidential?.firstRound.regions?.leaders ?? {}).length === 17,
  'South Korea presidential save should keep all 17 regional units');
assert(JSON.stringify(normalizedPresidential.presidential?.firstRound.regions)
  === JSON.stringify(pluralityResult.firstRound.regions),
  'South Korea regional breakdown should round-trip unchanged');
const legacyPresidentialSave = structuredClone(presidentialSave);
delete legacyPresidentialSave.presidential.system;
assert(normalizeGameState(legacyPresidentialSave)?.presidential?.system === 'plurality',
  'South Korea presidential saves without a system should default to plurality');

console.log('South Korea district verification');
console.log(\`  \${config.districts.length} constituencies · 17 regions · \${config.semiLinked.prSeats} national PR seats · \${uniform.totalSeats} total seats\`);
console.log(\`  Uniform fixture: 254 constituency seats + 46 adjusted PR seats (party 1 254, party 2 23, party 3 15, party 4 8)\`);
console.log('  Residual and adjusted linked fixtures, 3% / 2.9% boundary, 5-win alternative, half-up rounding and zero-vote guard passed.');
console.log('  Official 2024 PR reference reproduced: People Future 18, Democratic Alliance 14, Rebuilding Korea 12, Reform 2.');
console.log('  Save round-trip/rejection, mandate helpers and Atlas model (17 regions / 254 constituency seats / 46-seat final reveal wave) passed.');
console.log('  Presidential plurality mode: single-round winner below 50% (no runoff), 17 projection units, 17-step reveal, save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'south-korea-districts-'));
try {
  const entry = path.join(tempDir, 'verify-south-korea-districts.ts');
  const bundle = path.join(tempDir, 'verify-south-korea-districts.mjs');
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
  console.log('  Country data: President Lee Jae-myung, 8-party roster, 7 bloc-tagged places, enriched event variables and korean_m/korean_f name pools passed.');
} catch (error) {
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
