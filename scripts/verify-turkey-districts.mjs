#!/usr/bin/env node
// Deterministic verification for the TURKEY Grand National Assembly district map,
// YSK 2026/109 apportionment, 7% national threshold, D'Hondt per electoral
// district, Atlas aggregation/reveal and save normalization.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/turkey-2026-data.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Turkey district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/turkey-2026-data.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const reference = JSON.parse(fs.readFileSync(referenceFile, 'utf8'));
if (reference.meta?.chamber !== 600 || reference.provinces.length !== 81) fail('reference metadata is malformed');
if (reference.meta?.thresholdPercent !== 7) fail('reference threshold should be 7%');

const harness = `
import { readFileSync } from 'node:fs';
import {
  allocateDistrictSeats,
  mandateScores,
  mandateShareForCandidate,
  mandateShareForParties,
  sortResultsByMandate,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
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
  presidentialSystemForCountry,
  presidentialSystemLabel,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};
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
  buildAtlasModel,
  unitWordsForCountry,
  winnerModeNoun,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const turkeyCountry = JSON.parse(
  readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'),
).TURKEY;

// Official 27 February 2026 YSK Decision No. 2026/109 apportionment
// (Resmî Gazete 3 March 2026, based on 31 December 2025 TÜİK population).
// 600 seats: 77 whole provinces (418 seats) + Ankara 37, Bursa 21, İstanbul 96,
// İzmir 28 split into 3+2+3+2 districts (total 87 districts).
const APPORTIONMENT_2026 = {
  adana: 15, adiyaman: 5, afyonkarahisar: 6, agri: 4, aksaray: 4, amasya: 3,
  'ankara-1': 13, 'ankara-2': 11, 'ankara-3': 13,
  antalya: 18, ardahan: 2, artvin: 2, aydin: 8, balikesir: 9, bartin: 2,
  batman: 5, bayburt: 1, bilecik: 2, bingol: 3, bitlis: 3, bolu: 3, burdur: 3,
  'bursa-1': 11, 'bursa-2': 10,
  canakkale: 4, cankiri: 2, corum: 4, denizli: 7, diyarbakir: 12, duzce: 3,
  edirne: 4, elazig: 5, erzincan: 2, erzurum: 5, eskisehir: 7, gaziantep: 14,
  giresun: 4, gumushane: 2, hakkari: 3, hatay: 10, igdir: 2, isparta: 4,
  'istanbul-1': 35, 'istanbul-2': 25, 'istanbul-3': 36,
  'izmir-1': 14, 'izmir-2': 14,
  kahramanmaras: 8, karabuk: 2, karaman: 3, kars: 3, kastamonu: 3, kayseri: 10,
  kirikkale: 3, kirklareli: 3, kirsehir: 2, kilis: 2, kocaeli: 14, konya: 15,
  kutahya: 4, malatya: 6, manisa: 10, mardin: 6, mersin: 13, mugla: 8, mus: 3,
  nevsehir: 3, nigde: 3, ordu: 6, osmaniye: 4, rize: 3, sakarya: 8, samsun: 9,
  siirt: 3, sinop: 2, sivas: 5, sanliurfa: 15, sirnak: 4, tekirdag: 8, tokat: 5,
  trabzon: 6, tunceli: 2, usak: 3, van: 8, yalova: 3, yozgat: 3, zonguldak: 5,
};
const PROVINCE_SEATS_2026 = {
  Adana: 15, Adıyaman: 5, Afyonkarahisar: 6, Ağrı: 4, Aksaray: 4, Amasya: 3,
  Ankara: 37, Antalya: 18, Ardahan: 2, Artvin: 2, Aydın: 8, Balıkesir: 9,
  Bartın: 2, Batman: 5, Bayburt: 1, Bilecik: 2, Bingöl: 3, Bitlis: 3, Bolu: 3,
  Burdur: 3, Bursa: 21, Çanakkale: 4, Çankırı: 2, Çorum: 4, Denizli: 7,
  Diyarbakır: 12, Düzce: 3, Edirne: 4, Elazığ: 5, Erzincan: 2, Erzurum: 5,
  Eskişehir: 7, Gaziantep: 14, Giresun: 4, Gümüşhane: 2, Hakkâri: 3, Hatay: 10,
  Iğdır: 2, Isparta: 4, İstanbul: 96, İzmir: 28, Kahramanmaraş: 8, Karabük: 2,
  Karaman: 3, Kars: 3, Kastamonu: 3, Kayseri: 10, Kırıkkale: 3, Kırklareli: 3,
  Kırşehir: 2, Kilis: 2, Kocaeli: 14, Konya: 15, Kütahya: 4, Malatya: 6,
  Manisa: 10, Mardin: 6, Mersin: 13, Muğla: 8, Muş: 3, Nevşehir: 3, Niğde: 3,
  Ordu: 6, Osmaniye: 4, Rize: 3, Sakarya: 8, Samsun: 9, Siirt: 3, Sinop: 2,
  Sivas: 5, Şanlıurfa: 15, Şırnak: 4, Tekirdağ: 8, Tokat: 5, Trabzon: 6,
  Tunceli: 2, Uşak: 3, Van: 8, Yalova: 3, Yozgat: 3, Zonguldak: 5,
};
const EXPECTED_REGIONS = [
  'Aegean', 'Black Sea', 'Central Anatolia', 'Eastern Anatolia', 'Marmara',
  'Mediterranean', 'Southeastern Anatolia',
];
const REGION_SEATS_2026 = {
  Aegean: 74, 'Black Sea': 65, 'Central Anatolia': 97, 'Eastern Anatolia': 51,
  Marmara: 172, Mediterranean: 75, 'Southeastern Anatolia': 66,
};
const EXPECTED_REGION_BY_PROVINCE = {
  Adana: 'Mediterranean', Adıyaman: 'Southeastern Anatolia', Afyonkarahisar: 'Aegean',
  Ağrı: 'Eastern Anatolia', Aksaray: 'Central Anatolia', Amasya: 'Black Sea',
  Ankara: 'Central Anatolia', Antalya: 'Mediterranean', Ardahan: 'Eastern Anatolia',
  Artvin: 'Black Sea', Aydın: 'Aegean', Balıkesir: 'Marmara', Bartın: 'Black Sea',
  Batman: 'Southeastern Anatolia', Bayburt: 'Black Sea', Bilecik: 'Marmara',
  Bingöl: 'Eastern Anatolia', Bitlis: 'Eastern Anatolia', Bolu: 'Black Sea',
  Burdur: 'Mediterranean', Bursa: 'Marmara', Çanakkale: 'Marmara', Çankırı: 'Central Anatolia',
  Çorum: 'Black Sea', Denizli: 'Aegean', Diyarbakır: 'Southeastern Anatolia', Düzce: 'Black Sea',
  Edirne: 'Marmara', Elazığ: 'Eastern Anatolia', Erzincan: 'Eastern Anatolia', Erzurum: 'Eastern Anatolia',
  Eskişehir: 'Central Anatolia', Gaziantep: 'Southeastern Anatolia', Giresun: 'Black Sea',
  Gümüşhane: 'Black Sea', Hakkâri: 'Eastern Anatolia', Hatay: 'Mediterranean', Iğdır: 'Eastern Anatolia',
  Isparta: 'Mediterranean', İstanbul: 'Marmara', İzmir: 'Aegean', Kahramanmaraş: 'Mediterranean',
  Karabük: 'Black Sea', Karaman: 'Central Anatolia', Kars: 'Eastern Anatolia', Kastamonu: 'Black Sea',
  Kayseri: 'Central Anatolia', Kırıkkale: 'Central Anatolia', Kırklareli: 'Marmara', Kırşehir: 'Central Anatolia',
  Kilis: 'Southeastern Anatolia', Kocaeli: 'Marmara', Konya: 'Central Anatolia', Kütahya: 'Aegean',
  Malatya: 'Eastern Anatolia', Manisa: 'Aegean', Mardin: 'Southeastern Anatolia', Mersin: 'Mediterranean',
  Muğla: 'Aegean', Muş: 'Eastern Anatolia', Nevşehir: 'Central Anatolia', Niğde: 'Central Anatolia',
  Ordu: 'Black Sea', Osmaniye: 'Mediterranean', Rize: 'Black Sea', Sakarya: 'Marmara', Samsun: 'Black Sea',
  Siirt: 'Southeastern Anatolia', Sinop: 'Black Sea', Sivas: 'Central Anatolia', Şanlıurfa: 'Southeastern Anatolia',
  Şırnak: 'Southeastern Anatolia', Tekirdağ: 'Marmara', Tokat: 'Black Sea', Trabzon: 'Black Sea',
  Tunceli: 'Eastern Anatolia', Uşak: 'Aegean', Van: 'Eastern Anatolia', Yalova: 'Marmara',
  Yozgat: 'Central Anatolia', Zonguldak: 'Black Sea',
};
const EXPECTED_SPLIT_SEATS = {
  'ankara-1': 13, 'ankara-2': 11, 'ankara-3': 13,
  'bursa-1': 11, 'bursa-2': 10,
  'istanbul-1': 35, 'istanbul-2': 25, 'istanbul-3': 36,
  'izmir-1': 14, 'izmir-2': 14,
};
const EXPECTED_SPLIT_POPULATION = {
  'ankara-1': 2074540, 'ankara-2': 1780819, 'ankara-3': 2054961,
  'bursa-1': 1682476, 'bursa-2': 1580535,
  'istanbul-1': 5697256, 'istanbul-2': 4188178, 'istanbul-3': 5868619,
  'izmir-1': 2206593, 'izmir-2': 2297592,
};
const BLOC_IDS = [
  'anatolian_conservatives',
  'kemalist_secularists',
  'grey_wolf_nationalists',
  'pro_kurdish_reformists',
  'disaffected_urban_youth',
];

// 1. Config, apportionment, coverage and provenance.
const config = getCountryDistricts('TURKEY');
assert(config, 'TURKEY is missing from src/data/districts.json');
assert(config.mapKind === 'admin', \`expected admin mapKind for ilçe-derived geometry, found \${config.mapKind}\`);
assert(config.presidentialUnit === 'nation',
  \`expected presidentialUnit nation for provinces, found \${config.presidentialUnit}\`);
assert(config.presidentialUnitLabels?.one === 'province' && config.presidentialUnitLabels?.many === 'provinces',
  'expected presidentialUnitLabels province/provinces');
assert(config.districts.length === 87, \`expected 87 electoral districts, found \${config.districts.length}\`);
assert(config.groups.length === 87, \`expected 87 seat groups, found \${config.groups.length}\`);
assert(Object.keys(APPORTIONMENT_2026).length === 87, 'reference apportionment must cover 87 districts');
assert(Object.keys(PROVINCE_SEATS_2026).length === 81, 'reference province table must cover 81 provinces');
assert(Object.values(APPORTIONMENT_2026).reduce((sum, seats) => sum + seats, 0) === 600,
  'reference apportionment must sum to 600');
assert(Object.values(PROVINCE_SEATS_2026).reduce((sum, seats) => sum + seats, 0) === 600,
  'province seat table must sum to 600');
assert(config.thresholds?.party === 7 && config.thresholds?.coalition === 7,
  \`expected a 7% party and alliance/coalition threshold, found \${JSON.stringify(config.thresholds)}\`);
assert(JSON.stringify(availableElectionModes('TURKEY')) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Turkey modes \${JSON.stringify(availableElectionModes('TURKEY'))}\`);
assert(!availableElectionModes('TURKEY').includes('district-fptp')
  && !availableElectionModes('TURKEY').includes('district-block'), 'Turkey should not offer FPTP or block vote for the Assembly');
assert(!isNationalListMode('TURKEY', 'district-pr'), 'Turkey is 87 separate district groups, not one national list');
assert(districtSeatCount('TURKEY', 'district-pr') === 600, 'districtSeatCount should be 600');
assert(electionModeLabel('TURKEY', 'district-pr') === 'Grand National Assembly (D’Hondt)',
  \`unexpected mode label \${electionModeLabel('TURKEY', 'district-pr')}\`);
const modeDescription = electionModeDescription('TURKEY', 'district-pr');
assert(/D.Hondt/.test(modeDescription) && /600/.test(modeDescription) && /87/.test(modeDescription)
  && /7%/.test(modeDescription) && /301/.test(modeDescription),
  'mode description should mention D’Hondt, 600 seats, 87 districts, 7% and a 301-seat majority');
const summary = modeSummary('TURKEY', 'district-pr');
assert(/600 seats/.test(summary) && /87 electoral districts/.test(summary) && /D.Hondt/.test(summary)
  && /7%/.test(summary), \`mode summary incomplete: \${summary}\`);
assert(/geoBoundaries/.test(config.source?.source ?? '') && /YSK Decision No\\. 2026\\/109/.test(config.source?.source ?? ''),
  'source attribution should credit geoBoundaries and YSK Decision No. 2026/109');
assert(/ODbL|Open Database/.test(config.source?.license ?? ''), 'source licence should record ODbL');
assert(/ilçe/.test(config.source?.note ?? '') && /Albers/.test(config.source?.note ?? ''),
  'source note should document ilçe unions and the projection');
const unitWords = unitWordsForCountry('TURKEY');
assert(unitWords.district.one === 'electoral district' && unitWords.district.many === 'electoral districts'
  && unitWords.district.label === 'Electoral districts', 'district unit words mismatch');
assert(unitWords.region.one === 'geographic region' && unitWords.region.many === 'geographic regions'
  && unitWords.region.label === 'Geographic regions', 'region unit words mismatch');
assert(unitWords.nation.one === 'province' && unitWords.nation.many === 'provinces'
  && unitWords.nation.label === 'Provinces', 'nation unit words mismatch');

const districtIds = new Set();
const districtById = new Map();
const seatsByProvince = {};
const regionSeats = {};
let totalSeats = 0;
let totalWeight = 0;
let pathChars = 0;
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  districtById.set(district.id, district);
  assert(district.id in APPORTIONMENT_2026, \`unexpected electoral district \${district.id}\`);
  assert(typeof district.name === 'string' && district.name.trim().length > 0, \`\${district.id} has no name\`);
  assert(typeof district.nation === 'string' && district.nation in PROVINCE_SEATS_2026,
    \`\${district.id} has unknown province/nation \${district.nation}\`);
  assert(EXPECTED_REGION_BY_PROVINCE[district.nation] === district.region,
    \`\${district.id}: \${district.nation} should be in \${EXPECTED_REGION_BY_PROVINCE[district.nation]}, found \${district.region}\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid population weight\`);
  totalWeight += district.weight;
  seatsByProvince[district.nation] = (seatsByProvince[district.nation] ?? 0) + APPORTIONMENT_2026[district.id];
  regionSeats[district.region] = (regionSeats[district.region] ?? 0) + APPORTIONMENT_2026[district.id];
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 map\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 20, \`\${district.id} has no closed SVG path\`);
  pathChars += district.path.length;
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length >= 6 && numbers.length % 2 === 0, \`\${district.id} path has malformed coordinates\`);
  for (let i = 0; i < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      \`\${district.id} path coordinate outside the 1000x700 map\`);
  }
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === BLOC_IDS.length && BLOC_IDS.every(id => (district.blocs?.[id] ?? -1) > 0),
    \`\${district.id} must use all five Turkey blocs with positive shares\`);
  const blocSum = Object.values(district.blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocSum - 1) < 0.0005, \`\${district.id} bloc shares sum to \${blocSum}\`);
}
assert(pathChars > 50000, \`Turkey map paths look truncated (\${pathChars} chars)\`);
assert(totalWeight === 86092168, \`weights should sum to TÜİK 2025 population 86,092,168, found \${totalWeight}\`);
assert(new Set(config.districts.map(district => district.nation)).size === 81 && Object.keys(seatsByProvince).length === 81,
  'expected all 81 provinces covered by the 87 districts');
for (const [province, seats] of Object.entries(PROVINCE_SEATS_2026)) {
  assert(seatsByProvince[province] === seats,
    \`\${province}: expected \${seats} seats, found \${seatsByProvince[province]}\`);
}
assert(Object.keys(regionSeats).length === 7, 'expected 7 geographic regions');
for (const region of EXPECTED_REGIONS) {
  assert(regionSeats[region] === REGION_SEATS_2026[region],
    \`\${region}: expected \${REGION_SEATS_2026[region]} seats, found \${regionSeats[region]}\`);
}
// The ten split-province districts are distinct and have their official seats and populations.
for (const [id, seats] of Object.entries(EXPECTED_SPLIT_SEATS)) {
  assert(districtById.get(id)?.weight === EXPECTED_SPLIT_POPULATION[id],
    \`\${id}: expected population \${EXPECTED_SPLIT_POPULATION[id]}, found \${districtById.get(id)?.weight}\`);
  const splitGroup = config.groups.find(group => group.id === id);
  assert(splitGroup?.seats === seats, \`\${id}: expected \${seats} seats, found \${splitGroup?.seats}\`);
  const numbers = districtById.get(id).path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < numbers.length; i += 2) {
    minX = Math.min(minX, numbers[i]); maxX = Math.max(maxX, numbers[i]);
    minY = Math.min(minY, numbers[i + 1]); maxY = Math.max(maxY, numbers[i + 1]);
  }
  assert(maxX - minX > 1 && maxY - minY > 1, \`\${id} should be a real polygon, not an empty placeholder\`);
}
assert(new Set(Object.keys(EXPECTED_SPLIT_SEATS).map(id => districtById.get(id).path)).size === 10,
  'split-province district paths must be distinct');
// 2026 reapportionment differs from the 2023 election; assert the headline changes.
assert(districtById.get('istanbul-1') && config.groups.find(g => g.id === 'istanbul-1').seats === 35
  && config.groups.find(g => g.id === 'istanbul-2').seats === 25
  && config.groups.find(g => g.id === 'istanbul-3').seats === 36, 'İstanbul 2026 apportionment should be 35/25/36');
assert(seatsByProvince.Ankara === 37 && seatsByProvince.Bursa === 21 && seatsByProvince.İzmir === 28,
  'Ankara/Bursa/İzmir 2026 totals should be 37/21/28');
assert(seatsByProvince.İstanbul === 96 && seatsByProvince.Antalya === 18 && seatsByProvince.Eskişehir === 7
  && seatsByProvince.Muğla === 8 && seatsByProvince.Şanlıurfa === 15 && seatsByProvince.Tunceli === 2,
  '2026 gains (İstanbul down from 98; Antalya/Eskişehir/Muğla/Şanlıurfa/Tunceli up) not reflected');
assert(seatsByProvince.Erzurum === 5 && seatsByProvince.Hatay === 10 && seatsByProvince.Karabük === 2
  && seatsByProvince.Kütahya === 4 && seatsByProvince.Yozgat === 3, '2026 losses not reflected');
assert(seatsByProvince.Bayburt === 1 && seatsByProvince.Ankara === 37 && seatsByProvince.Adana === 15
  && seatsByProvince.Gaziantep === 14 && seatsByProvince.Konya === 15 && seatsByProvince.Kocaeli === 14,
  'reference province apportionment mismatch');

const groupIds = new Set();
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.id in APPORTIONMENT_2026, \`unexpected group \${group.id}\`);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, \`group \${group.id} must map exactly one district\`);
  assert(group.seats === APPORTIONMENT_2026[group.id],
    \`\${group.id}: expected \${APPORTIONMENT_2026[group.id]} seats, found \${group.seats}\`);
  assert(group.allocation === 'd-hondt', \`\${group.id} should use D'Hondt\`);
  assert(group.threshold === undefined, \`\${group.id} should use the national 7% threshold, not a district threshold\`);
  totalSeats += group.seats;
}
assert(totalSeats === 600, \`expected 600 seats, found \${totalSeats}\`);
assert(config.districts.every(district => groupIds.has(district.id)), 'every district needs a seat group');

// Calibration spot-checks: 2023 district votes mapped to game blocs.
const adana = districtById.get('adana');
assert(Math.abs(adana.blocs.anatolian_conservatives - 440010 / 1425851) < 0.00006, 'Adana AKP bloc share mismatch');
assert(Math.abs(adana.blocs.disaffected_urban_youth - (153214 * 0.5 + 128351) / 1425851) < 0.00006,
  'Adana half-İYİ+other share should fold into disaffected_urban_youth');
assert(Math.abs(adana.blocs.grey_wolf_nationalists - (157286 + 153214 * 0.5) / 1425851) < 0.00006,
  'Adana MHP+half-İYİ share should fold into grey_wolf_nationalists');
const hakkari = districtById.get('hakkari');
assert(Math.abs(hakkari.blocs.pro_kurdish_reformists - 62.29 / 100) < 0.0002, 'Hakkâri YSP bloc share mismatch');
const istanbul3 = districtById.get('istanbul-3');
assert(Math.abs(istanbul3.blocs.pro_kurdish_reformists - 10.68 / 100) < 0.0002,
  'İstanbul 3 should use the 2023 İstanbul (III) result, not the province aggregate');

// North up (lower SVG y) and west left (lower SVG x); Albers conic orientation.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['edirne', 'antalya'], ['sinop', 'antalya'], ['trabzon', 'hatay'], ['samsun', 'adana'],
  ['ankara-2', 'ankara-1'], ['istanbul-2', 'bursa-1'], ['erzurum', 'sanliurfa'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], \`map is upside down: \${north} should be above \${south}\`);
}
for (const [west, east] of [
  ['edirne', 'hakkari'], ['izmir-1', 'van'], ['istanbul-3', 'istanbul-1'],
  ['bursa-1', 'bursa-2'], ['ankara-3', 'ankara-2'], ['canakkale', 'sirnak'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], \`map is mirrored: \${west} should be left of \${east}\`);
}
// The whole country is inside the shared viewBox with reasonable padding.
const allLabels = config.districts.map(district => district.label);
assert(Math.min(...allLabels.map(label => label[0])) > 25 && Math.max(...allLabels.map(label => label[0])) < 975,
  'map labels should span the 1000-wide canvas');
assert(Math.min(...allLabels.map(label => label[1])) > 60 && Math.max(...allLabels.map(label => label[1])) < 640,
  'map labels should span the 700-high canvas vertically');

// 2. Reference D'Hondt and threshold helpers.
function referenceDHondt(votes, ids, seats, eligibleIds) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  const eligible = eligibleIds ?? ids;
  const candidates = eligible.filter(id => (votes[String(id)] ?? 0) > 0);
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of candidates) {
      const won = result[String(id)];
      const q = (votes[String(id)] ?? 0) / (won + 1);
      if (q > bestQ || (q === bestQ && best !== undefined
        && (((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0))
          || (((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0)) && id < best)))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

function eligibleFor(tallies, ids, threshold = 7) {
  const totals = Object.fromEntries(ids.map(id => [String(id), 0]));
  let grand = 0;
  for (const tally of tallies) {
    for (const id of ids) {
      const value = tally.votes[String(id)] ?? 0;
      totals[String(id)] += value;
      grand += value;
    }
  }
  if (grand <= 0) return [];
  return ids.filter(id => (totals[String(id)] / grand) * 100 + 1e-9 >= threshold);
}

function referenceGroupAllocation(tallies, groups, ids, threshold = 7) {
  const eligible = eligibleFor(tallies, ids, threshold);
  const result = {};
  for (const group of groups) {
    const groupVotes = Object.fromEntries(ids.map(id => [String(id), 0]));
    for (const districtId of group.districtIds) {
      const tally = tallies.find(entry => entry.districtId === districtId);
      if (!tally) continue;
      for (const id of ids) groupVotes[String(id)] += tally.votes[String(id)] ?? 0;
    }
    result[group.id] = referenceDHondt(groupVotes, ids, group.seats, eligible);
  }
  return result;
}

function sumSeats(record) {
  return Object.values(record ?? {}).reduce((sum, count) => sum + count, 0);
}

function assertMatchesReference(result, tallies, ids, label) {
  const expected = referenceGroupAllocation(tallies, config.groups, ids);
  const expectedParty = {};
  for (const group of config.groups) {
    const groupResult = result.groups.find(entry => entry.groupId === group.id);
    assert(groupResult, \`\${label}: missing group result \${group.id}\`);
    assert(sumSeats(groupResult.seats) === group.seats, \`\${label}: \${group.id} seat total mismatch\`);
    for (const id of ids) {
      assert((groupResult.seats[String(id)] ?? 0) === expected[group.id][String(id)],
        \`\${label}: \${group.id} party \${id} expected \${expected[group.id][String(id)]} D'Hondt seats, found \${groupResult.seats[String(id)] ?? 0}\`);
      expectedParty[String(id)] = (expectedParty[String(id)] ?? 0) + expected[group.id][String(id)];
    }
  }
  for (const id of ids) {
    assert((result.seatsByParty[String(id)] ?? 0) === expectedParty[String(id)],
      \`\${label}: party \${id} expected \${expectedParty[String(id)]} total seats, found \${result.seatsByParty[String(id)] ?? 0}\`);
  }
}

const ids = [1, 2, 3, 4, 5];
const uniform = votes => config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));

// 3. Full 600-seat fixture: exact 7% party 4 qualifies, 3% party 5 is excluded.
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const uniformTallies = uniform(uniformVotes);
const uniformResult = allocateDistrictSeats('district-pr', config, uniformTallies, ids);
assert(uniformResult.mode === 'district-pr', 'allocation mode mismatch');
assert(uniformResult.totalSeats === 600, \`expected totalSeats 600, found \${uniformResult.totalSeats}\`);
assert(uniformResult.groups.length === 87, \`expected 87 group allocations, found \${uniformResult.groups.length}\`);
assertMatchesReference(uniformResult, uniformTallies, ids, 'uniform 600-seat fixture');
assert((uniformResult.seatsByParty['5'] ?? 0) === 0, 'party at 3% must win no seats nationally');
assert((uniformResult.seatsByParty['4'] ?? 0) > 0, 'party at exactly 7% must qualify for seats');
assert(sumSeats(uniformResult.seatsByParty) === 600, 'full fixture seat totals must sum to 600');
assert((uniformResult.seatsByParty['1'] ?? 0) > (uniformResult.seatsByParty['2'] ?? 0)
  && (uniformResult.seatsByParty['2'] ?? 0) > (uniformResult.seatsByParty['3'] ?? 0)
  && (uniformResult.seatsByParty['3'] ?? 0) > (uniformResult.seatsByParty['4'] ?? 0),
  'D’Hondt fixture ordering looks wrong');
assert(JSON.stringify(uniformResult) === JSON.stringify(allocateDistrictSeats('district-pr', config, uniformTallies, ids)),
  'allocation must be deterministic');
assert(sumSeats(uniformResult.groups.find(group => group.groupId === 'bayburt').seats) === 1,
  'Bayburt single-seat district must award exactly 1 seat');
assert(sumSeats(uniformResult.groups.find(group => group.groupId === 'istanbul-3').seats) === 36,
  'İstanbul 3 must award 36 seats');
assert(sumSeats(uniformResult.groups.find(group => group.groupId === 'ankara-2').seats) === 11,
  'Ankara 2 must award 11 seats');

// D'Hondt must differ from Sainte-Laguë on a fixture that separates the methods.
const slConfig = {
  ...config,
  groups: config.groups.map(group => ({ ...group, allocation: 'sainte-lague' })),
};
const slResult = allocateDistrictSeats('district-pr', slConfig, uniformTallies, ids);
assert(JSON.stringify(slResult.groups) !== JSON.stringify(uniformResult.groups),
  'fixture should distinguish D’Hondt from Sainte-Laguë');
assert((uniformResult.seatsByParty['1'] ?? 0) > (slResult.seatsByParty['1'] ?? 0),
  'D’Hondt should reward the largest party more than Sainte-Laguë on this fixture');

// 4. Below-threshold votes are not transferred: 4.9% party 5 excluded.
const belowVotes = { 1: 42100, 2: 28000, 3: 15000, 4: 10000, 5: 4900 };
const belowTallies = uniform(belowVotes);
const belowResult = allocateDistrictSeats('district-pr', config, belowTallies, ids);
assert((belowResult.seatsByParty['5'] ?? 0) === 0, 'party at 4.9% must win no seats');
assertMatchesReference(belowResult, belowTallies, ids, '4.9% exclusion fixture');
assert(sumSeats(belowResult.seatsByParty) === 600, 'below-threshold fixture must still allocate all 600 seats among qualifying lists');

// 7% boundary: exactly 7% qualifies; 6.9% fails; compare per-district allocations.
const exactTallies = uniform({ 1: 42000, 2: 28000, 3: 23000, 4: 7000 });
const shortTallies = uniform({ 1: 42100, 2: 28000, 3: 23000, 4: 6900 });
const exactResult = allocateDistrictSeats('district-pr', config, exactTallies, ids.slice(0, 4));
const shortResult = allocateDistrictSeats('district-pr', config, shortTallies, ids.slice(0, 4));
assert((exactResult.seatsByParty['4'] ?? 0) > 0, 'party at exactly 7% must qualify');
assert((shortResult.seatsByParty['4'] ?? 0) === 0, 'party at 6.9% must fail');
assertMatchesReference(exactResult, exactTallies, ids.slice(0, 4), 'exact 7% fixture');
assertMatchesReference(shortResult, shortTallies, ids.slice(0, 4), '6.9% exclusion fixture');
assert(sumSeats(exactResult.seatsByParty) === 600 && sumSeats(shortResult.seatsByParty) === 600,
  '7% boundary fixtures must total 600 seats');

// Candidate metadata with coalition flags is accepted and uses the same 7% threshold
// (the game has no alliance vote-pooling mechanic).
const metaIds = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, coalition: true }];
const exactCoalition = allocateDistrictSeats('district-pr', config, exactTallies, metaIds);
const shortCoalition = allocateDistrictSeats('district-pr', config, shortTallies, metaIds);
assert((exactCoalition.seatsByParty['4'] ?? 0) === (exactResult.seatsByParty['4'] ?? 0),
  'coalition-flagged list at 7% should qualify like a party list');
assert((shortCoalition.seatsByParty['4'] ?? 0) === 0, 'coalition-flagged list at 6.9% must fail the 7% threshold');

// 5. Threshold is national, not per district: 20% in one district but ~1.2% nationally wins nothing.
const concentratedTallies = config.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { 1: 40000, 2: 30000, 3: 10000, 4: 20000 }
    : { 1: 49000, 2: 40000, 3: 10000, 4: 1000 },
}));
const concentratedResult = allocateDistrictSeats('district-pr', config, concentratedTallies, ids.slice(0, 4));
assert((concentratedResult.seatsByParty['4'] ?? 0) === 0,
  'a party below 7% nationally must win no seats even with a 20% local result');
assert((concentratedResult.seatsByParty['3'] ?? 0) > 0, 'a qualifying party can still win seats');
assertMatchesReference(concentratedResult, concentratedTallies, ids.slice(0, 4), 'national threshold fixture');
assert(sumSeats(concentratedResult.seatsByParty) === 600, 'national threshold fixture must total 600 seats');
// Without the threshold, party 4 would win seats in the first district (proving the test bites).
const firstOnly = referenceGroupAllocation(concentratedTallies, config.groups.slice(0, 1), ids.slice(0, 4), 0);
assert((firstOnly[config.groups[0].id]['4'] ?? 0) > 0, 'control: 20% local party would win a seat without the threshold');

// 6. Empty and all-zero guards.
const zeroResult = allocateDistrictSeats('district-pr', config,
  config.districts.map(district => ({ districtId: district.id, votes: {} })), ids);
assert(sumSeats(zeroResult.seatsByParty) === 0, 'zero-vote districts must award no seats');
assert(zeroResult.totalSeats === 600, 'configured chamber size should remain 600');
assert(zeroResult.groups.length === 87 && zeroResult.groups.every(group => sumSeats(group.seats) === 0),
  'zero-vote groups must award no seats');

// Every list below the threshold: no seats are invented (seats stay empty until a fresh election).
const manyIds = Array.from({ length: 20 }, (_, index) => index + 1);
const allBelowVotes = Object.fromEntries(manyIds.map(id => [String(id), 5000]));
const allBelowResult = allocateDistrictSeats('district-pr', config, uniform(allBelowVotes), manyIds);
assert(sumSeats(allBelowResult.seatsByParty) === 0, 'all lists below 7% must award no seats');
assert(allBelowResult.totalSeats === 600, 'configured chamber size should remain 600');
assert(allBelowResult.groups.every(group => sumSeats(group.seats) === 0),
  'below-threshold groups must not fall back to filling seats in Turkey');

// 7. Mandate helpers use seat totals, not raw vote shares.
const partyName = id => \`Party \${id}\`;
const mandatePolls = ids.map(id => ({
  candidate: {
    id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
    vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 1,
  },
  votes: uniformVotes[id] * config.districts.length,
  percentage: uniformVotes[id] / 1000,
  seats: uniformResult.seatsByParty[String(id)] ?? 0,
}));
const seatShare = id => (uniformResult.seatsByParty[String(id)] ?? 0) / 600 * 100;
assert(Math.abs(mandateShareForCandidate(mandatePolls, partyName(1)) - seatShare(1)) < 1e-9,
  'mandateShareForCandidate should return seat share in district mode');
assert(Math.abs(mandateShareForParties(mandatePolls, [partyName(1), partyName(2)]) - (seatShare(1) + seatShare(2))) < 1e-9,
  'mandateShareForParties should sum seat shares in district mode');
assert(Math.abs((mandateScores(mandatePolls)[partyName(1)] ?? 0) - seatShare(1)) < 1e-9,
  'mandateScores should expose seat shares in district mode');
assert((mandateShareForCandidate(mandatePolls, partyName(1)) > 50) === ((uniformResult.seatsByParty['1'] ?? 0) > 300),
  'strict majority boundary should be 301 of 600 seats');
const topSeatParty = Object.entries(uniformResult.seatsByParty)
  .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0];
assert(sortResultsByMandate(mandatePolls)[0].candidate.party === partyName(topSeatParty),
  'sortResultsByMandate should rank by seat totals');

// 8. Atlas model: 87 districts, 7 geographic regions, 81 provinces, totals 600, 7% summary, reveal plan.
const atlasCandidates = ids.map(id => ({
  id, name: \`Leader \${id}\`, party: partyName(id), colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0], is_player: id === 1, coalition: false,
}));
const atlasState = {
  country: 'TURKEY',
  countryData: { pop: 86092168, scale: 1, vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
  candidates: atlasCandidates,
  pollResults: atlasCandidates.map((candidate, index) => ({
    candidate,
    votes: uniformVotes[index + 1] * config.districts.length,
    percentage: uniformVotes[index + 1] / 1000,
    seats: uniformResult.seatsByParty[String(index + 1)] ?? 0,
  })),
  districtResults: uniformResult,
  initialPollResults: {},
  campaignTerm: 1,
};
const atlas = buildAtlasModel(atlasState);
assert(atlas, 'Atlas model should build for Turkey district results');
assert(atlas.totalSeats === 600 && atlas.majoritySeats === 301, 'Atlas majority should be 301 of 600');
assert(atlas.districts.length === 87 && atlas.districts.every(district => district.hasResult),
  'Atlas should show results for all 87 electoral districts');
assert(JSON.stringify(atlas.levels) === JSON.stringify(['district', 'region', 'nation']),
  \`Atlas levels should be district/region/nation, found \${JSON.stringify(atlas.levels)}\`);
assert(atlas.regions.length === 7, \`Atlas should group districts into 7 geographic regions, found \${atlas.regions.length}\`);
assert(atlas.regions.every(region => region.totalSeats > 0), 'every geographic region should have seats');
assert(atlas.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 600,
  'Atlas geographic region totals should sum to 600');
for (const region of atlas.regions) {
  assert(region.totalSeats === REGION_SEATS_2026[region.name],
    \`Atlas region \${region.name}: expected \${REGION_SEATS_2026[region.name]} seats, found \${region.totalSeats}\`);
}
assert(atlas.nations.length === 81, \`Atlas should show 81 provinces, found \${atlas.nations.length}\`);
assert(atlas.nations.every(nation => nation.totalSeats > 0), 'every province should have seats');
assert(atlas.nations.reduce((sum, nation) => sum + nation.totalSeats, 0) === 600,
  'Atlas province totals should sum to 600');
for (const [province, seats] of Object.entries(PROVINCE_SEATS_2026)) {
  const nation = atlas.nationMap.get(province);
  assert(nation, \`Atlas is missing province \${province}\`);
  assert(nation.totalSeats === seats,
    \`Atlas province \${province}: expected \${seats} seats, found \${nation.totalSeats}\`);
}
assert(atlas.nationMap.get('İstanbul')?.members.length === 3, 'İstanbul province should aggregate 3 districts');
assert(atlas.nationMap.get('Ankara')?.members.length === 3, 'Ankara province should aggregate 3 districts');
assert(atlas.nationMap.get('Bursa')?.members.length === 2, 'Bursa province should aggregate 2 districts');
assert(atlas.nationMap.get('İzmir')?.members.length === 2, 'İzmir province should aggregate 2 districts');
assert(atlas.regionMap.get('Marmara')?.members.length === 14, 'Marmara should aggregate 14 districts');
assert(atlas.seatAllocationLevel === 'district', 'Atlas allocation table should be by electoral district');
assert(atlas.unitWords.district.label === 'Electoral districts' && atlas.unitWords.region.label === 'Geographic regions'
  && atlas.unitWords.nation.label === 'Provinces', 'Atlas unit labels mismatch');
assert(winnerModeNoun(atlas) === 'seat leader', 'Turkey district-PR winner noun should be seat leader');
assert((atlas.partyMap.get('5')?.seats ?? -1) === 0, 'Atlas should show zero seats for the below-threshold party');
assert(atlas.seatParties.length === 4 && atlas.seatParties.every(party => party.seats > 0),
  'Atlas seat parties should exclude zero-seat lists');
assert(atlas.thresholdSummary === 'National threshold: 7% for parties · 7% for coalitions',
  \`unexpected threshold summary: \${atlas.thresholdSummary}\`);
assert(atlas.config.mapKind === 'admin', 'Atlas config should keep admin map kind');
assert(atlas.searchItems.length === 87 + 7 + 81, \`expected 175 search items, found \${atlas.searchItems.length}\`);
assert(atlas.searchItems.some(item => item.name === 'İstanbul 1' && item.level === 'district'),
  'Atlas search should include İstanbul 1');
assert(atlas.searchItems.some(item => item.name === 'Marmara' && item.level === 'region'),
  'Atlas search should include geographic regions');
assert(atlas.searchItems.some(item => item.name === 'Ankara' && item.level === 'nation'),
  'Atlas search should include provinces');

const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Declaration Night reveal plan should build for Turkey');
assert(reveal.steps.length === 87, \`expected 87 reveal steps, found \${reveal.steps.length}\`);
assert(reveal.totalSeats === 600, \`expected 600 reveal seats, found \${reveal.totalSeats}\`);
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 600,
  'reveal steps must sum to 600 seats');
assert(reveal.districtOrder.length === 87 && new Set(reveal.districtOrder).size === 87
  && reveal.districtOrder.every(id => districtIds.has(id)), 'reveal plan must cover every electoral district once');
for (const step of reveal.steps) {
  assert(step.districtIds.length === 1 && districtIds.has(step.districtIds[0]), 'each reveal step should declare one district');
  assert(sumSeats(step.seats) === step.seatsCount, 'reveal step seats must add up to its seat count');
  assert(step.seatsCount > 0, 'every district should declare at least one seat');
}
assert(reveal.totalMs > 0 && reveal.steps.every((step, index) => index === 0 || step.atMs > reveal.steps[index - 1].atMs),
  'reveal steps should be scheduled in increasing time order');

// 9. Save normalization: round-trip and corruption rejection.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const saveCandidates = ids.map(id => ({
  id, party: partyName(id), name: \`Leader \${id}\`, colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
  ...(id === 1 ? { is_player: true } : {}),
}));
const rawSave = {
  country: 'TURKEY', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: { vals, pop: 86092168, scale: 1, headOfGovernmentTitle: 'President' },
  candidates: saveCandidates,
  playerCandidate: saveCandidates[0],
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: uniformResult,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Turkey district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Turkey district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Turkey districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 600, 'Turkey totalSeats must survive');
assert(normalized.districtResults?.districts.length === 87, 'Turkey 87 districts must survive');
assert(normalized.districtResults?.groups.length === 87, 'Turkey 87 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(uniformResult.seatsByParty),
  'Turkey seatsByParty must survive save round-trip');
assert((normalized.districtResults?.seatsByParty['5'] ?? 0) === 0,
  'below-threshold party must remain at zero seats after save normalization');

const wrongTotal = structuredClone(rawSave);
wrongTotal.districtResults = { ...uniformResult, totalSeats: 601 };
assert(normalizeGameState(wrongTotal)?.districtResults === undefined,
  'inconsistent Turkey totalSeats should be dropped during save normalization');
const missingGroup = structuredClone(rawSave);
missingGroup.districtResults = { ...uniformResult, groups: uniformResult.groups.slice(0, 86) };
assert(normalizeGameState(missingGroup)?.districtResults === undefined,
  'missing Turkey seat group should be dropped during save normalization');
const missingDistrict = structuredClone(rawSave);
missingDistrict.districtResults = { ...uniformResult, districts: uniformResult.districts.slice(0, 86) };
assert(normalizeGameState(missingDistrict)?.districtResults === undefined,
  'missing Turkey district should be dropped during save normalization');
const wrongGroupSeats = structuredClone(rawSave);
wrongGroupSeats.districtResults = {
  ...uniformResult,
  groups: uniformResult.groups.map(group => group.groupId === 'bayburt' ? { ...group, seats: {} } : group),
};
assert(normalizeGameState(wrongGroupSeats)?.districtResults === undefined,
  'wrong group seat total should be dropped during save normalization');
const wrongPartyTotal = structuredClone(rawSave);
wrongPartyTotal.districtResults = {
  ...uniformResult,
  seatsByParty: { ...uniformResult.seatsByParty, 1: (uniformResult.seatsByParty['1'] ?? 0) + 1 },
};
assert(normalizeGameState(wrongPartyTotal)?.districtResults === undefined,
  'party seat total not summing to 600 should be dropped during save normalization');

// 10. Presidential election: directly elected two-round national vote projected
// onto 81 provinces over the 87 Assembly district geometries.
assert(supportsPresidentialCampaign('TURKEY'), 'Turkey should support presidential campaigns');
assert(presidentialSystemForCountry('TURKEY') === 'two-round', 'Turkey presidential system must be two-round');
assert(presidentialSystemLabel('TURKEY') === 'Two-round national vote',
  'Turkey presidential label should be two-round, got ' + presidentialSystemLabel('TURKEY'));
assert(presidentialCampaignSummary('TURKEY') === 'Two-round national vote',
  'Turkey presidential summary should be two-round, got ' + presidentialCampaignSummary('TURKEY'));
assert(/two-round/.test(presidentialCampaignCardDescription('TURKEY')),
  'Turkey presidential card should describe the two-round vote');
assert(/more than 50%/.test(presidentialCampaignExplainer('TURKEY'))
  && /second round/.test(presidentialCampaignExplainer('TURKEY')),
  'Turkey presidential explainer should state more than 50% and the second round');
assert(/more than 50%/.test(presidentialCandidateExplainer('TURKEY'))
  && /runoff/.test(presidentialCandidateExplainer('TURKEY')),
  'Turkey presidential candidate explainer should state the 50% threshold and runoff');

const turkeyWeights = presidentialRegionWeights('TURKEY');
assert(turkeyWeights, 'Turkey presidential province weights should be defined');
const turkeyProvinces = Object.keys(turkeyWeights);
assert(turkeyProvinces.length === 81, 'expected 81 weighted provinces, got ' + turkeyProvinces.length);
assert(new Set(turkeyProvinces).size === 81, 'province weight keys must be unique');
const turkeyWeightSum = turkeyProvinces.reduce((sum, province) => sum + turkeyWeights[province], 0);
assert(Math.abs(turkeyWeightSum - 1) < 1e-9, 'Turkey province weights should sum to 1');
assert(new Set(config.districts.map(district => presidentialDistrictUnitKey(district, config))).size === 81,
  'the 87 district paths must map to exactly 81 province units');
assert(config.districts.every(district => presidentialDistrictUnitKey(district, config) === district.nation),
  'every Turkey district must key its presidential unit by province');
for (const [province, memberIds] of [
  ['İstanbul', ['istanbul-1', 'istanbul-2', 'istanbul-3']],
  ['Ankara', ['ankara-1', 'ankara-2', 'ankara-3']],
  ['Bursa', ['bursa-1', 'bursa-2']],
  ['İzmir', ['izmir-1', 'izmir-2']],
]) {
  const memberWeight = memberIds.reduce((sum, id) => sum + districtById.get(id).weight, 0);
  assert(Math.abs(turkeyWeights[province] - memberWeight / totalWeight) < 1e-12,
    province + ' province weight should aggregate all member districts');
}

const turkeyParties = [
  'Justice and Development Party',
  "Republican People's Party",
  'MHP',
  'DEM Party',
];
const turkeyCandidateVals = [
  [85, -75, 50, 0, 40, -85, -80],
  [-5, -40, 10, -10, 10, 30, 85],
  [95, -98, 80, 40, 95, -90, -60],
  [-70, -60, -50, -95, -85, 85, 90],
];
const turkeyCandidates = turkeyParties.map((party, index) => ({
  id: index + 1,
  name: 'Leader ' + (index + 1),
  party,
  colour: ['#ea580c', '#dc2626', '#ab4444', '#9333ea'][index],
  vals: turkeyCandidateVals[index],
  is_player: index === 0,
}));
function turkeyPollResults(percentages) {
  return percentages.map((percentage, index) => ({
    candidate: turkeyCandidates[index],
    votes: Math.round(percentage * 10000),
    percentage,
  }));
}
const turkeyBlocRows = [
  [52, 17, 20, 11],
  [18, 52, 8, 22],
  [38, 12, 40, 10],
  [10, 18, 6, 66],
  [20, 38, 18, 24],
];
function turkeyBlocStats() {
  assert(turkeyCountry.blocs && turkeyCountry.blocs.length === BLOC_IDS.length,
    'Turkey country should define the five country blocs');
  return turkeyCountry.blocs.map((bloc, index) => {
    const row = turkeyBlocRows[index % turkeyBlocRows.length];
    const percentages = {};
    turkeyParties.forEach((party, partyIndex) => { percentages[party] = row[partyIndex]; });
    let leaderIndex = 0;
    for (let i = 1; i < row.length; i++) {
      if (row[i] > row[leaderIndex]) leaderIndex = i;
    }
    return {
      blocId: bloc.id,
      blocName: bloc.id,
      week: 1,
      weight: bloc.weight,
      size: 1000,
      percentages,
      leadingParty: turkeyParties[leaderIndex],
      leadingPercentage: row[leaderIndex],
      turnout: 0.9,
      expectedVoters: 1000,
      actualVoters: 900,
      electorate: 1000,
    };
  });
}

const turkeyFixtureResults = turkeyPollResults([38, 30, 18, 14]);
const turkeyFixtureRows = toPresidentialResultRows(turkeyFixtureResults);
const turkeyProjection = projectPresidentialRegions('TURKEY', turkeyBlocStats(), turkeyFixtureRows);
assert(turkeyProjection, 'Turkey presidential projection should resolve');
const turkeyProjectionProvinces = Object.keys(turkeyProjection.leaders);
assert(turkeyProjectionProvinces.length === 81,
  'projection should have 81 provinces, got ' + turkeyProjectionProvinces.length);
assert(Object.keys(turkeyProjection.shares).length === 81, 'projection should have shares for 81 provinces');
assert(new Set(Object.values(turkeyProjection.leaders)).size > 1, 'projection should produce regional variation in leaders');
const turkeyProfiles = new Set(turkeyProjectionProvinces.map(province =>
  Object.values(turkeyProjection.shares[province]).map(value => value.toFixed(1)).join('/')));
assert(turkeyProfiles.size > 1, 'projection should produce distinct province share profiles');
for (const province of turkeyProjectionProvinces) {
  const shares = turkeyProjection.shares[province];
  assert(shares, 'missing projected shares for ' + province);
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    province + ' has an invalid projected share');
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, province + ' projected shares should sum to 100, got ' + sum);
  let bestId = turkeyFixtureRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of turkeyFixtureRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(turkeyProjection.leaders[province] === bestId, province + ' leader should match its top projected share');
}
for (const row of turkeyFixtureRows) {
  let aggregated = 0;
  for (const province of turkeyProvinces) {
    aggregated += turkeyWeights[province] * (turkeyProjection.shares[province]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'weighted province average for ' + row.party + ' should match national share ' + row.percentage + ', got ' + aggregated);
}

const turkeyBreakdown = { leaders: turkeyProjection.leaders, shares: turkeyProjection.shares };
const turkeyMapUnits = presidentialMapUnits(config, turkeyBreakdown);
assert(turkeyMapUnits.length === 81, 'map should expose 81 province units over 87 paths, got ' + turkeyMapUnits.length);
assert(new Set(turkeyMapUnits.map(unit => unit.key)).size === 81, 'province map units should be unique');
assert(turkeyMapUnits.some(unit => unit.key === 'İstanbul' && unit.name === 'İstanbul'),
  'province map should expose İstanbul once');
assert(turkeyMapUnits.some(unit => unit.key === 'Ankara' && unit.name === 'Ankara'),
  'province map should expose Ankara once');
for (const district of config.districts) {
  assert(presidentialMapUnitKey(district, turkeyBreakdown, config) === district.nation,
    district.id + ' map path should resolve to its province');
  assert(presidentialMapUnitLabel(config, district.nation) === district.nation,
    district.nation + ' map label should be its province name');
}
assert(config.districts.filter(district =>
  presidentialMapUnitKey(district, turkeyBreakdown, config) === 'İstanbul').length === 3,
  'İstanbul province should map all three district geometries to one unit');

const declaredNone = presidentialDeclaredShares(turkeyProjection, [], turkeyWeights);
assert(Object.keys(declaredNone).length === 0, 'no declared provinces should yield no race shares');
const declaredAll = presidentialDeclaredShares(turkeyProjection, turkeyProvinces, turkeyWeights);
for (const row of turkeyFixtureRows) {
  assert(Math.abs(declaredAll[row.candidateId] - row.percentage) < 0.05,
    'all 81 declared provinces should converge on the national share for ' + row.party);
}
const declaredTwice = presidentialDeclaredShares(turkeyProjection, [turkeyProvinces[0], turkeyProvinces[0]], turkeyWeights);
const declaredOnce = presidentialDeclaredShares(turkeyProjection, [turkeyProvinces[0]], turkeyWeights);
for (const row of turkeyFixtureRows) {
  assert(Math.abs(declaredTwice[row.candidateId] - declaredOnce[row.candidateId]) < 1e-12,
    'duplicate declared provinces must not double count race shares');
}

const turkeyPlan = buildPresidentialRevealPlan(config, turkeyProjection);
assert(turkeyPlan, 'Turkey presidential Declaration Night plan should build');
assert(turkeyPlan.steps.length === 81, 'expected 81 province reveal steps, got ' + turkeyPlan.steps.length);
assert(turkeyPlan.regionOrder.length === 81 && new Set(turkeyPlan.regionOrder).size === 81,
  'reveal plan should declare all 81 provinces once');
assert(turkeyProvinces.every(province => turkeyPlan.regionOrder.includes(province)),
  'reveal plan should include every projected province');
assert(turkeyPlan.totalMs > 0 && turkeyPlan.steps.every((step, index) =>
  index === 0 || step.atMs > turkeyPlan.steps[index - 1].atMs),
  'reveal steps should be scheduled in increasing time order');
assert(turkeyPlan.lastRegion === turkeyPlan.regionOrder[80], 'reveal last province should be the final step');

const turkeyCountryData = { ...turkeyCountry, pop: 1200 };
const noRunoff = finalizePresidentialElection({
  country: 'TURKEY',
  results: turkeyPollResults([52, 26, 12, 10]),
  blocStats: turkeyBlocStats(),
  votingData: [],
  countryData: turkeyCountryData,
  candidates: turkeyCandidates,
  pollNumber: 10,
});
assert(noRunoff, 'over-50% fixture should finalize a first-round winner');
assert(noRunoff.system === 'two-round', 'Turkey presidential result should record two-round');
assert(noRunoff.runoff === false && !noRunoff.secondRound,
  'a candidate over 50% in round one should win without a runoff');
assert(noRunoff.winnerId === 1, 'the first-round majority candidate should win');
assert(noRunoff.firstRound.regions && Object.keys(noRunoff.firstRound.regions.leaders).length === 81,
  'finalized first round should carry an 81-province breakdown');
for (const shares of Object.values(noRunoff.firstRound.regions.shares)) {
  assert(Math.abs(Object.values(shares).reduce((sum, value) => sum + value, 0) - 100) < 0.01,
    'finalized province shares should sum to 100');
}
assert(JSON.stringify(projectPresidentialRegions('TURKEY', turkeyBlocStats(), toPresidentialResultRows(turkeyPollResults([52, 26, 12, 10]))))
  === JSON.stringify(noRunoff.firstRound.regions),
  'campaign projection helper should match the finalized first-round breakdown');

const originalRandom = Math.random;
let runoffRandomState = 0x5eed1234 >>> 0;
Math.random = () => {
  runoffRandomState = (Math.imul(runoffRandomState, 1664525) + 1013904223) >>> 0;
  return runoffRandomState / 4294967296;
};
let runoffFinalized;
try {
  resetEngineState();
  const votingData = generateVotingData(turkeyCountryData);
  runoffFinalized = finalizePresidentialElection({
    country: 'TURKEY',
    results: turkeyPollResults([38, 30, 18, 14]),
    blocStats: turkeyBlocStats(),
    votingData,
    countryData: turkeyCountryData,
    candidates: turkeyCandidates,
    pollNumber: 10,
  });
} finally {
  Math.random = originalRandom;
}
assert(runoffFinalized, 'two-round fixture should finalize a runoff');
assert(runoffFinalized.system === 'two-round' && runoffFinalized.runoff === true,
  'a first round with no majority should trigger a runoff');
assert(JSON.stringify(runoffFinalized.finalistIds) === JSON.stringify([1, 2]),
  'the top two first-round candidates should advance, got ' + JSON.stringify(runoffFinalized.finalistIds));
assert(runoffFinalized.secondRound && runoffFinalized.secondRound.results.length === 2,
  'runoff should contain exactly two finalists');
const runoffShareSum = runoffFinalized.secondRound.results.reduce((sum, row) => sum + row.percentage, 0);
assert(Math.abs(runoffShareSum - 100) < 0.01, 'runoff shares should sum to 100, got ' + runoffShareSum);
assert(runoffFinalized.secondRound.results.every(row => row.votes > 0),
  'both runoff finalists should receive votes');
const runoffSorted = [...runoffFinalized.secondRound.results].sort((a, b) =>
  b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
assert(runoffFinalized.winnerId === runoffSorted[0].candidateId,
  'the runoff national vote leader should become President');
assert(runoffFinalized.secondRound.regions
  && Object.keys(runoffFinalized.secondRound.regions.leaders).length === 81,
  'runoff should carry its own 81-province breakdown');
for (const [province, shares] of Object.entries(runoffFinalized.secondRound.regions.shares)) {
  const sum = Object.values(shares).reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, 'runoff ' + province + ' shares should sum to 100, got ' + sum);
}
for (const row of runoffFinalized.secondRound.results) {
  let aggregated = 0;
  for (const province of turkeyProvinces) {
    aggregated += turkeyWeights[province]
      * (runoffFinalized.secondRound.regions.shares[province]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'runoff weighted province average for ' + row.party + ' should match national share');
}

// Presidential save round-trip: force national-pr, clear parliamentary
// artifacts, preserve 81 provinces (including split-province aggregation).
const presidentialSave = structuredClone(rawSave);
presidentialSave.campaignType = 'presidential';
presidentialSave.electoralSystem = { mode: 'district-pr' };
presidentialSave.districtResults = uniformResult;
presidentialSave.previousElection = { mode: 'district-pr', seatsByParty: { '1': 300 }, parties: ['Party 1'] };
presidentialSave.sittingParliament = { seatsByParty: { '1': 300 }, totalSeats: 600, mode: 'district-pr' };
presidentialSave.presidential = noRunoff;
const normalizedPresidential = normalizeGameState(presidentialSave);
assert(normalizedPresidential && normalizedPresidential.campaignType === 'presidential',
  'Turkey presidential save should normalize');
assert(normalizedPresidential.electoralSystem?.mode === 'national-pr',
  'Turkey presidential save must force national-pr');
assert(normalizedPresidential.districtResults === undefined,
  'Turkey presidential save must clear district results');
assert(normalizedPresidential.previousElection === undefined && normalizedPresidential.sittingParliament === undefined,
  'Turkey presidential save must clear parliamentary election artifacts');
assert(normalizedPresidential.presidential?.system === 'two-round',
  'Turkey presidential system should round-trip as two-round');
assert(normalizedPresidential.presidential.runoff === false && normalizedPresidential.presidential.winnerId === 1,
  'no-runoff presidential result should round-trip');
const savedRegions = normalizedPresidential.presidential.firstRound.regions;
assert(savedRegions && Object.keys(savedRegions.leaders).length === 81
  && Object.keys(savedRegions.shares).length === 81,
  'saved presidential round should preserve 81 province units');
for (const province of turkeyProvinces) {
  assert(savedRegions.leaders[province] !== undefined && savedRegions.shares[province] !== undefined,
    'saved presidential breakdown missing province ' + province);
}
assert(savedRegions.leaders['İstanbul'] !== undefined
  && Math.abs(Object.values(savedRegions.shares['İstanbul']).reduce((sum, value) => sum + value, 0) - 100) < 0.01,
  'saved breakdown should aggregate the three İstanbul districts into one province unit');
assert(JSON.stringify(normalizedPresidential.presidential.firstRound.regions)
  === JSON.stringify(noRunoff.firstRound.regions),
  'province breakdown should round-trip unchanged');
assert(presidentialMapUnits(config, savedRegions).length === 81,
  'map units from a saved breakdown should remain 81 provinces');
for (const row of normalizedPresidential.presidential.firstRound.results) {
  let aggregated = 0;
  for (const province of turkeyProvinces) {
    aggregated += turkeyWeights[province] * (savedRegions.shares[province]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'saved weighted province average for ' + row.party + ' should match national share');
}

const legacyPresidentialSave = structuredClone(presidentialSave);
delete legacyPresidentialSave.presidential.system;
assert(normalizeGameState(legacyPresidentialSave)?.presidential?.system === 'two-round',
  'legacy Turkey presidential saves should default to two-round');

const runoffSave = structuredClone(presidentialSave);
runoffSave.presidential = runoffFinalized;
const normalizedRunoff = normalizeGameState(runoffSave);
assert(normalizedRunoff?.presidential?.runoff === true
  && normalizedRunoff.presidential.system === 'two-round',
  'Turkey runoff presidential save should round-trip');
assert(normalizedRunoff.presidential.secondRound?.results.length === 2
  && Object.keys(normalizedRunoff.presidential.secondRound.regions?.leaders ?? {}).length === 81,
  'runoff save should preserve two finalists and 81 province units');
assert(normalizedRunoff.presidential.finalistIds?.[0] === 1
  && normalizedRunoff.presidential.finalistIds?.[1] === 2,
  'runoff save should preserve finalist IDs');
const turkeyRevealState = { country: 'TURKEY', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10 };
assert(presidentialRevealKey(turkeyRevealState, runoffFinalized)
  !== presidentialRevealKey(turkeyRevealState, noRunoff),
  'Turkey reveal keys should distinguish runoff and first-round results');

console.log('Turkey district verification');
console.log(\`  \${config.districts.length} electoral districts · \${Object.keys(seatsByProvince).length} provinces · 7 geographic regions · \${totalSeats} Assembly seats · 7% national threshold\`);
console.log(\`  YSK 2026/109 apportionment: İstanbul 96 (35/25/36) · Ankara 37 (13/11/13) · Bursa 21 (11/10) · İzmir 28 (14/14) · Bayburt 1\`);
console.log(\`  Uniform 600-seat fixture: \${ids.map(id => \`party \${id} \${uniformResult.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log('  Threshold fixtures: exact 7% included; 6.9% and 4.9% excluded; 20% local / 1.2% national excluded; zero-vote and all-below guards; no vote transfer.');
console.log(\`  Map: north-up Albers conic, \${pathChars} path chars; Atlas 7 regions / 81 provinces sum to 600; save round-trip preserves 87 districts and 87 groups.\`);
console.log('  Presidential two-round: 81 province units over 87 paths, 100% shares, weighted national match, 81-step reveal, over-50% and runoff fixtures, save round-trip.');
console.log('Assertions passed: 87 districts, 81 provinces, 600 seats, 2026 YSK apportionment, 7% threshold, D’Hondt, Atlas, reveal, presidential, save.');
`;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'turkey-districts-'));
try {
  const entry = path.join(tempDir, 'verify-turkey-districts.ts');
  const bundle = path.join(tempDir, 'verify-turkey-districts.mjs');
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
