#!/usr/bin/env node
// Deterministic verification for the INDONESIA DPR RI 2024–29 map:
// 84 dapil / 38 provinces / 580 seats, Sainte-Lague per dapil with a 4%
// national threshold, and regency-union geometry.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const partiesFile = path.join(root, 'public/data/parties.json');
const countriesFile = path.join(root, 'public/data/countries.json');
const referenceFile = path.join(root, 'scripts/data/indonesia-dapil-2024.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Indonesia district verification failed: ${message}`);
  process.exit(1);
}

for (const file of [districtsFile, partiesFile, countriesFile, referenceFile]) {
  if (!fs.existsSync(file)) fail(`${path.relative(root, file)} is missing`);
}
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const snapshot = JSON.parse(fs.readFileSync(referenceFile, 'utf8'));
const indonesiaRoster = JSON.parse(fs.readFileSync(partiesFile, 'utf8')).INDONESIA ?? [];
for (const partyName of ['Gerindra Party', 'PDI-P', 'Golkar', 'NasDem', 'National Awakening Party (PKB)', 'Prosperous Justice Party (PKS)', 'Demokrat', 'National Mandate Party (PAN)']) {
  if (!indonesiaRoster.some(entry => entry.party === partyName)) {
    fail(`INDONESIA roster is missing ${partyName}`);
  }
}

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  mandateShareForParties,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isNationalListMode,
  modeSummary,
  thresholdPercentLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};
import { buildAtlasModel, unitWordsForCountry } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import {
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
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfo,
  presidentialSpreadStatus,
  presidentialSystemForCountry,
  projectPresidentialRegions,
  supportsPresidentialCampaign,
  toPresidentialResultRows,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialElection.ts'))};
import {
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from ${JSON.stringify(path.join(root, 'src/lib/presidentialReveal.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const snapshot = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(countriesFile)}, 'utf8'));
const KNOW_BLOCS = ['secular_nationalists', 'traditionalist_muslims', 'orthodox_islamists', 'resource_oligarchs', 'urban_reformers'];

// Official PKPU 6/2023 Lampiran I province totals: [dapil count, seats].
const EXPECTED_PROVINCES = {
  'Aceh': [2, 13],
  'North Sumatra': [3, 30],
  'West Sumatra': [2, 14],
  'Riau': [2, 13],
  'Jambi': [1, 8],
  'South Sumatra': [2, 17],
  'Bengkulu': [1, 4],
  'Lampung': [2, 20],
  'Bangka Belitung Islands': [1, 3],
  'Riau Islands': [1, 4],
  'Jakarta': [3, 21],
  'West Java': [11, 91],
  'Central Java': [10, 77],
  'Yogyakarta': [1, 8],
  'East Java': [11, 87],
  'Banten': [3, 22],
  'Bali': [1, 9],
  'West Nusa Tenggara': [2, 11],
  'East Nusa Tenggara': [2, 13],
  'West Kalimantan': [2, 12],
  'Central Kalimantan': [1, 6],
  'South Kalimantan': [2, 11],
  'East Kalimantan': [1, 8],
  'North Kalimantan': [1, 3],
  'North Sulawesi': [1, 6],
  'Central Sulawesi': [1, 7],
  'South Sulawesi': [3, 24],
  'Southeast Sulawesi': [1, 6],
  'Gorontalo': [1, 3],
  'West Sulawesi': [1, 4],
  'Maluku': [1, 4],
  'North Maluku': [1, 3],
  'Papua': [1, 3],
  'West Papua': [1, 3],
  'South Papua': [1, 3],
  'Central Papua': [1, 3],
  'Highland Papua': [1, 3],
  'Southwest Papua': [1, 3],
};
const EXPECTED_PROVINCE_IDS = Object.keys(EXPECTED_PROVINCES);
assert(EXPECTED_PROVINCE_IDS.length === 38, 'reference province table must have 38 entries');
assert(Object.values(EXPECTED_PROVINCES).reduce((sum, [, seats]) => sum + seats, 0) === 580,
  'reference province table must total 580 seats');
assert(Object.values(EXPECTED_PROVINCES).reduce((sum, [count]) => sum + count, 0) === 84,
  'reference province table must total 84 dapil');

// Snapshot consistency: 84 dapil, 38 provinces, 580 seats, 514 regency codes.
assert(snapshot.dapils.length === 84, 'snapshot must have 84 dapil');
assert(snapshot.provinces.length === 38, 'snapshot must have 38 provinces');
assert(snapshot.dapils.reduce((sum, entry) => sum + entry.seats, 0) === 580, 'snapshot seats must total 580');
const snapshotRegencies = snapshot.dapils.flatMap(entry => entry.regencyCodes);
assert(snapshotRegencies.length === 514 && new Set(snapshotRegencies).size === 514,
  'snapshot must assign exactly 514 unique kabupaten/kota codes');
const snapshotVoteTotal = Object.values(snapshot.nationalPartyVotes).reduce((sum, value) => sum + value, 0);
assert(snapshotVoteTotal === 151796539, \`snapshot national vote total mismatch: \${snapshotVoteTotal}\`);
for (const entry of snapshot.dapils) {
  assert(entry.regencyCodes.length > 0, \`\${entry.name} has no regencies\`);
  assert(entry.weight === Object.values(entry.votes).reduce((sum, value) => sum + value, 0),
    \`\${entry.name} weight should equal its 2024 valid votes\`);
  assert(Object.keys(entry.votes).length === 18, \`\${entry.name} should carry all 18 party vote totals\`);
  assert(entry.seats >= 3 && entry.seats <= 10, \`\${entry.name} seat count outside legal 3-10 range\`);
}
for (const party of Object.keys(snapshot.nationalPartyVotes)) {
  const total = snapshot.dapils.reduce((sum, entry) => sum + (entry.votes[party] ?? 0), 0);
  assert(total === snapshot.nationalPartyVotes[party], \`snapshot national total mismatch for \${party}\`);
}
assert(snapshot.eligibleParties2024.length === 8, '2024 national threshold should qualify 8 parties');
assert(snapshot.expectedSeats2024.PPP === undefined && snapshot.expectedSeats2024['PDI-P'] === 110
  && snapshot.expectedSeats2024.Golkar === 102 && snapshot.expectedSeats2024.Gerindra === 86
  && snapshot.expectedSeats2024.NasDem === 69 && snapshot.expectedSeats2024.PKB === 68
  && snapshot.expectedSeats2024.PKS === 53 && snapshot.expectedSeats2024.PAN === 48
  && snapshot.expectedSeats2024.Demokrat === 44, 'snapshot 2024 expected seat totals mismatch');
assert(Object.values(snapshot.expectedSeats2024).reduce((sum, seats) => sum + seats, 0) === 580,
  'snapshot 2024 expected seat totals must sum to 580');
const pppShare = snapshot.nationalPartyVotes.PPP / snapshotVoteTotal * 100;
assert(pppShare > 3.8 && pppShare < 4, \`PPP should sit just below 4% in 2024, got \${pppShare}\`);

// Country config, districts and groups.
const config = getCountryDistricts('INDONESIA');
assert(config, 'INDONESIA is missing from src/data/districts.json');
assert(config.mapKind === 'admin', \`expected admin mapKind for BIG regency unions, found \${config.mapKind}\`);
assert(config.districts.length === 84, \`expected 84 dapil, found \${config.districts.length}\`);
assert(config.groups.length === 84, \`expected 84 seat groups, found \${config.groups.length}\`);
assert(JSON.stringify(config.thresholds) === JSON.stringify({ party: 4 }),
  \`expected national thresholds {party:4}, found \${JSON.stringify(config.thresholds)}\`);
assert(JSON.stringify(config.modes) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Indonesia modes \${JSON.stringify(config.modes)}\`);

const knownBlocIds = new Set((countries.INDONESIA.blocs ?? []).map(bloc => bloc.id));
assert(knownBlocIds.size === 5 && KNOW_BLOCS.every(id => knownBlocIds.has(id)),
  'countries.json INDONESIA blocs mismatch');
const snapshotById = new Map(snapshot.dapils.map(entry => [entry.id, entry]));
const districtById = new Map();
const provinceCounts = {};
for (const district of config.districts) {
  assert(!districtById.has(district.id), \`duplicate district id \${district.id}\`);
  districtById.set(district.id, district);
  const ref = snapshotById.get(district.id);
  assert(ref, \`unexpected dapil \${district.id}\`);
  assert(district.name === ref.name, \`\${district.id} name mismatch: \${district.name} vs \${ref.name}\`);
  assert(district.nation === 'Indonesia', \`\${district.id} nation should be Indonesia, found \${district.nation}\`);
  assert(district.region === ref.province, \`\${district.id} region expected \${ref.province}, found \${district.region}\`);
  assert(EXPECTED_PROVINCE_IDS.includes(district.region), \`\${district.id} has unknown province \${district.region}\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid weight\`);
  assert(district.weight === ref.weight, \`\${district.id} weight should equal 2024 valid votes\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 canvas\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z')
    && district.path.length > 40 && /^[MLZ0-9.\\- ]+$/.test(district.path), \`\${district.id} has an invalid SVG path\`);
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g).map(Number);
  assert(numbers.length >= 6 && numbers.length % 2 === 0, \`\${district.id} path has odd coordinates\`);
  for (let i = 0; i < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      \`\${district.id} path leaves the 1000x700 canvas\`);
  }
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5 && KNOW_BLOCS.every(id => id in blocs),
    \`\${district.id} bloc keys mismatch\`);
  assert(Object.values(blocs).every(value => Number.isFinite(value) && value > 0 && value <= 1),
    \`\${district.id} has invalid bloc shares\`);
  const blocTotal = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(blocTotal - 1) < 0.001, \`\${district.id} bloc shares sum to \${blocTotal}\`);
  provinceCounts[district.region] = (provinceCounts[district.region] ?? 0) + 1;
}
for (const [province, [dapilCount]] of Object.entries(EXPECTED_PROVINCES)) {
  assert(provinceCounts[province] === dapilCount,
    \`\${province}: expected \${dapilCount} dapil, found \${provinceCounts[province] ?? 0}\`);
}
assert(Object.keys(provinceCounts).length === 38, 'all 38 provinces must have dapil');

const seatById = new Map();
const groupIds = new Set();
const provinceSeats = {};
let totalSeats = 0;
for (const group of config.groups) {
  assert(!groupIds.has(group.id), \`duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  const ref = snapshotById.get(group.id);
  assert(ref, \`unexpected group \${group.id}\`);
  assert(group.name === ref.name, \`group \${group.id} name mismatch\`);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id,
    \`group \${group.id} must map exactly one dapil\`);
  assert(group.seats === ref.seats, \`\${group.id}: expected \${ref.seats} seats, found \${group.seats}\`);
  assert(group.allocation === 'sainte-lague', \`\${group.id} should use Sainte-Lague\`);
  assert(group.threshold === undefined, \`\${group.id} must not carry a per-dapil threshold\`);
  assert(group.thresholdVoteGroupIds === undefined && group.majorityBonus === undefined,
    \`\${group.id} has unexpected threshold/bonus rules\`);
  seatById.set(group.id, group.seats);
  totalSeats += group.seats;
  provinceSeats[ref.province] = (provinceSeats[ref.province] ?? 0) + group.seats;
  // Snapshot blocs derived from 2024 votes should match the bundled profiles.
  const expectedBlocs = {};
  const raw = Object.fromEntries(KNOW_BLOCS.map(id => [id, 0]));
  for (const [party, votes] of Object.entries(ref.votes)) raw[snapshot.voteToBloc[party]] += votes;
  const rawTotal = Object.values(raw).reduce((sum, value) => sum + value, 0);
  for (const id of KNOW_BLOCS) expectedBlocs[id] = raw[id] / rawTotal;
  const district = districtById.get(group.id);
  for (const id of KNOW_BLOCS) {
    assert(Math.abs(district.blocs[id] - expectedBlocs[id]) < 0.001,
      \`\${group.id} bloc \${id} does not match the 2024 vote map\`);
  }
}
assert(totalSeats === 580, \`expected 580 DPR seats, found \${totalSeats}\`);
for (const [province, [, seats]] of Object.entries(EXPECTED_PROVINCES)) {
  assert(provinceSeats[province] === seats,
    \`\${province}: expected \${seats} seats, found \${provinceSeats[province] ?? 0}\`);
}
assert(config.districts.every(district => groupIds.has(district.id)), 'every dapil needs a seat group');
assert(seatById.get('aceh-i') === 7 && seatById.get('aceh-ii') === 6, 'Aceh apportionment mismatch');
assert(seatById.get('dki-jakarta-i') === 6 && seatById.get('dki-jakarta-ii') === 7 && seatById.get('dki-jakarta-iii') === 8,
  'Jakarta apportionment mismatch');
assert(seatById.get('jawa-barat-i') === 7 && seatById.get('jawa-barat-xi') === 10
  && seatById.get('jawa-timur-viii') === 10 && seatById.get('papua-barat-daya') === 3,
  'dapil apportionment spot checks failed');

// National bloc mix is the vote-weighted mix of the dapil profiles.
const weightedBlocs = Object.fromEntries(KNOW_BLOCS.map(id => [id, 0]));
for (const district of config.districts) {
  for (const id of KNOW_BLOCS) weightedBlocs[id] += district.blocs[id] * district.weight;
}
const weightTotal = config.districts.reduce((sum, district) => sum + district.weight, 0);
for (const id of KNOW_BLOCS) {
  weightedBlocs[id] /= weightTotal;
  assert(Math.abs(weightedBlocs[id] - snapshot.nationalBlocs[id]) < 0.001,
    \`weighted \${id} bloc share does not match 2024 national share\`);
}
assert(districtById.get('aceh-i').blocs.orthodox_islamists > districtById.get('bali').blocs.orthodox_islamists,
  'Aceh should have a stronger orthodox Islamist bloc than Bali');
assert(districtById.get('bali').blocs.secular_nationalists > districtById.get('aceh-i').blocs.secular_nationalists,
  'Bali should have a stronger secular nationalist bloc than Aceh');

// Upright map (north up, west left) and canvas placement.
const labelOf = id => districtById.get(id).label;
for (const [north, south] of [
  ['aceh-i', 'nusa-tenggara-timur-ii'],
  ['sulawesi-utara', 'sulawesi-selatan-i'],
  ['kalimantan-utara', 'kalimantan-selatan-ii'],
  ['papua', 'papua-selatan'],
]) {
  assert(labelOf(north)[1] < labelOf(south)[1], \`map is upside down: \${north} should be above \${south}\`);
}
for (const [west, east] of [
  ['aceh-i', 'sumatera-utara-i'],
  ['sumatera-utara-i', 'dki-jakarta-i'],
  ['dki-jakarta-i', 'jawa-timur-i'],
  ['jawa-timur-i', 'bali'],
  ['bali', 'maluku'],
  ['maluku', 'papua'],
  ['papua-barat-daya', 'papua'],
  ['papua', 'papua-selatan'],
]) {
  assert(labelOf(west)[0] < labelOf(east)[0], \`map is mirrored: \${west} should be left of \${east}\`);
}

// Modes and copy.
assert(JSON.stringify(availableElectionModes('INDONESIA')) === JSON.stringify(['district-pr', 'national-pr']),
  \`unexpected Indonesia modes \${JSON.stringify(availableElectionModes('INDONESIA'))}\`);
assert(!availableElectionModes('INDONESIA').includes('district-fptp'), 'Indonesia should not offer FPTP');
assert(!isNationalListMode('INDONESIA', 'district-pr'), 'Indonesia is 84 dapil, not one national list');
assert(districtSeatCount('INDONESIA', 'district-pr') === 580, 'districtSeatCount for Indonesia should be 580');
assert(electionModeLabel('INDONESIA', 'district-pr') === 'People’s Representative Council (DPR)',
  'Indonesia mode label mismatch');
const description = electionModeDescription('INDONESIA', 'district-pr');
assert(/Sainte-Laguë/.test(description) && /4%/.test(description) && /291/.test(description)
  && /84/.test(description) && /38/.test(description) && /open-list/i.test(description),
  'mode description should cover dapil count, Sainte-Laguë, 4% threshold, majority and open-list caveat');
const summary = modeSummary('INDONESIA', 'district-pr');
for (const fragment of ['580 seats', '84 dapil', '38 provinces', 'Sainte-Laguë', '4% national threshold']) {
  assert(summary.includes(fragment), \`mode summary should include "\${fragment}", found \${summary}\`);
}
assert(thresholdPercentLabel(4) === '4%' && thresholdPercentLabel(3.25) === '3.25%', 'threshold label formatting mismatch');
assert(unitWordsForCountry('INDONESIA').district.one === 'dapil'
  && unitWordsForCountry('INDONESIA').district.many === 'dapil'
  && unitWordsForCountry('INDONESIA').region.one === 'province'
  && unitWordsForCountry('INDONESIA').region.many === 'provinces',
  'Indonesia unit words mismatch');
assert(/BIG/.test(config.source?.source ?? '') && /PKPU 6\\/2023/.test(config.source?.source ?? '')
  && /bedahdapil/.test(config.source?.source ?? ''), 'source attribution should cite BIG, PKPU 6/2023 and 2024 results');
assert(/open-list/i.test(config.source?.note ?? '') && /not modelled/i.test(config.source?.note ?? ''),
  'source note should disclose that open-list candidate ranking is not modelled');

// Reference Sainte-Lague with an optional national threshold measured across all districts.
function referenceSainteLague(groups, nationalVotes, ids, thresholdPercent = 0) {
  const grandTotal = ids.reduce((sum, id) => sum + (nationalVotes[String(id)] ?? 0), 0);
  const eligible = new Set();
  if (thresholdPercent > 0) {
    if (grandTotal > 0) {
      for (const id of ids) {
        const share = (nationalVotes[String(id)] ?? 0) / grandTotal * 100;
        if (share >= thresholdPercent - 1e-9) eligible.add(id);
      }
    }
  } else {
    for (const id of ids) eligible.add(id);
  }
  const results = new Map();
  for (const group of groups) {
    const votes = group.votes;
    const ownIds = ids.filter(id => (votes[String(id)] ?? 0) > 0 && eligible.has(id));
    const allocation = {};
    for (let seat = 0; seat < group.seats; seat++) {
      let best;
      let bestQ = -1;
      for (const id of ownIds) {
        const won = allocation[String(id)] ?? 0;
        const q = (votes[String(id)] ?? 0) / (2 * won + 1);
        if (q > bestQ || (q === bestQ && best !== undefined
          && ((votes[String(id)] ?? 0) > (votes[String(best)] ?? 0)
            || ((votes[String(id)] ?? 0) === (votes[String(best)] ?? 0) && id < best)))) {
          best = id;
          bestQ = q;
        }
      }
      if (best === undefined) break;
      allocation[String(best)] = (allocation[String(best)] ?? 0) + 1;
    }
    results.set(group.id, allocation);
  }
  return results;
}

function assertMatchesReference(result, reference, ids, label) {
  for (const group of result.groups) {
    const expected = reference.get(group.groupId) ?? {};
    for (const id of ids) {
      const got = group.seats[String(id)] ?? 0;
      const want = expected[String(id)] ?? 0;
      assert(got === want, \`\${label} \${group.groupId} party \${id}: expected \${want}, found \${got}\`);
    }
  }
}

// Official 2024 result: 84 dapil, 18 parties, 4% national threshold, Sainte-Lague.
const partyNames = Object.keys(snapshot.nationalPartyVotes);
assert(partyNames.length === 18, 'snapshot should list 18 parties');
const partyId = new Map(partyNames.map((name, index) => [name, index + 1]));
const partyIds = partyNames.map(name => partyId.get(name));
const officialTallies = snapshot.dapils.map(entry => ({
  districtId: entry.id,
  votes: Object.fromEntries(partyNames.map(name => [String(partyId.get(name)), entry.votes[name] ?? 0])),
}));
const official = allocateDistrictSeats('district-pr', config, officialTallies, partyIds);
assert(official.mode === 'district-pr' && official.totalSeats === 580, '2024 DPR allocation totalSeats mismatch');
assert(official.groups.length === 84 && official.districts.length === 84, '2024 DPR allocation group/district count mismatch');
for (const name of partyNames) {
  const key = String(partyId.get(name));
  const expected = snapshot.expectedSeats2024[name] ?? 0;
  assert((official.seatsByParty[key] ?? 0) === expected,
    \`2024 DPR \${name}: expected \${expected} seats, found \${official.seatsByParty[key] ?? 0}\`);
}
assert(Object.values(official.seatsByParty).reduce((sum, count) => sum + count, 0) === 580,
  '2024 DPR seats must sum to 580');
assert((official.seatsByParty[String(partyId.get('PPP'))] ?? 0) === 0, 'PPP below 4% must win no seats in 2024');
const officialReference = referenceSainteLague(
  snapshot.dapils.map(entry => ({ id: entry.id, seats: entry.seats, votes: officialTallies.find(t => t.districtId === entry.id).votes })),
  Object.fromEntries(partyNames.map(name => [String(partyId.get(name)), snapshot.nationalPartyVotes[name]])),
  partyIds,
  4,
);
assertMatchesReference(official, officialReference, partyIds, '2024 official result');
// Threshold control: without the 4% filter, PPP would win seats.
const noThresholdConfig = { ...config, thresholds: undefined };
const noThreshold = allocateDistrictSeats('district-pr', noThresholdConfig, officialTallies, partyIds);
assert((noThreshold.seatsByParty[String(partyId.get('PPP'))] ?? 0) > 0,
  'without the 4% threshold, PPP should win seats');
assert(Object.values(noThreshold.seatsByParty).reduce((sum, count) => sum + count, 0) === 580,
  'no-threshold control must still fill 580 seats');

// Exact 4% boundary: national threshold is inclusive, measured nationally (not per dapil),
// and below-threshold votes are not transferred.
const boundaryConfig = {
  mapKind: 'admin',
  thresholds: { party: 4 },
  districts: [
    { id: 'a', name: 'A', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
    { id: 'b', name: 'B', weight: 1, blocs: {}, path: 'M0 0', label: [0, 0] },
  ],
  groups: [
    { id: 'a', name: 'A', districtIds: ['a'], seats: 100, allocation: 'sainte-lague' },
    { id: 'b', name: 'B', districtIds: ['b'], seats: 100, allocation: 'sainte-lague' },
  ],
};
const smallIds = [1, 2, 3, 4, 5];
// District a: party 5 has 3% locally; district b: party 5 has 5% locally; combined = exactly 4%.
const exactTallies = [
  { districtId: 'a', votes: { 1: 400000, 2: 300000, 3: 200000, 4: 70000, 5: 30000 } },
  { districtId: 'b', votes: { 1: 390000, 2: 290000, 3: 190000, 4: 80000, 5: 50000 } },
];
const exactNational = { 1: 790000, 2: 590000, 3: 390000, 4: 150000, 5: 80000 };
assert(exactNational[5] / 2000000 === 0.04, 'boundary fixture must put party 5 on exactly 4%');
const exactResult = allocateDistrictSeats('district-pr', boundaryConfig, exactTallies, smallIds);
const exactGroupA = exactResult.groups.find(group => group.groupId === 'a');
const exactGroupB = exactResult.groups.find(group => group.groupId === 'b');
assert((exactGroupA.seats['5'] ?? 0) > 0 && (exactGroupB.seats['5'] ?? 0) > 0,
  'party on exactly 4% nationally must be eligible in every dapil, even where it is below 4% locally');
const exactReference = referenceSainteLague([
  { id: 'a', seats: 100, votes: exactTallies[0].votes },
  { id: 'b', seats: 100, votes: exactTallies[1].votes },
], exactNational, smallIds, 4);
assertMatchesReference(exactResult, exactReference, smallIds, 'exact 4% boundary');

// One vote below 4% is excluded even in district b where its local share is above 4%.
const belowTallies = [
  { districtId: 'a', votes: { 1: 400000, 2: 300000, 3: 200000, 4: 70000, 5: 30000 } },
  { districtId: 'b', votes: { 1: 390001, 2: 290000, 3: 190000, 4: 80000, 5: 49999 } },
];
const belowNational = { 1: 790001, 2: 590000, 3: 390000, 4: 150000, 5: 79999 };
assert(belowNational[5] / 2000000 < 0.04, 'below-boundary fixture must be under 4%');
const belowResult = allocateDistrictSeats('district-pr', boundaryConfig, belowTallies, smallIds);
for (const group of belowResult.groups) {
  assert((group.seats['5'] ?? 0) === 0, \`party below 4% must win no seats in \${group.groupId}\`);
}
const belowReference = referenceSainteLague([
  { id: 'a', seats: 100, votes: belowTallies[0].votes },
  { id: 'b', seats: 100, votes: belowTallies[1].votes },
], belowNational, smallIds, 4);
assertMatchesReference(belowResult, belowReference, smallIds, 'below 4% boundary');
assert(belowResult.groups.every(group => Object.values(group.seats).reduce((sum, count) => sum + count, 0) === 100),
  'below-threshold exclusion must still fill each dapil (votes are not transferred)');
const belowNoThreshold = allocateDistrictSeats('district-pr', { ...boundaryConfig, thresholds: undefined }, belowTallies, smallIds);
assert(belowNoThreshold.groups.some(group => (group.seats['5'] ?? 0) > 0),
  'without the threshold the below-4% party would win seats');

// Zero-vote guards.
const zeroResult = allocateDistrictSeats('district-pr', boundaryConfig,
  boundaryConfig.districts.map(district => ({ districtId: district.id, votes: {} })), smallIds);
assert(Object.values(zeroResult.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'zero-vote dapil must award no seats');
const partialZero = allocateDistrictSeats('district-pr', boundaryConfig,
  [{ districtId: 'a', votes: { 1: 60000, 2: 40000, 3: 0, 4: 0, 5: 0 } }, { districtId: 'b', votes: {} }], smallIds);
assert((partialZero.groups.find(g => g.groupId === 'b').seats['1'] ?? 0) === 0,
  'empty dapil must award no seats when others have votes');
assert(Object.values(partialZero.groups.find(g => g.groupId === 'a').seats).reduce((sum, count) => sum + count, 0) === 100,
  'populated dapil should fill its seats');

// Full 580-seat uniform fixture across the real 84 dapil: party 5 is below 4% (3%)
// and must get no seats; every dapil matches a per-group reference allocation.
const uniformVotes = { 1: 40000, 2: 30000, 3: 20000, 4: 7000, 5: 3000 };
const uniformTallies = config.districts.map(district => ({ districtId: district.id, votes: uniformVotes }));
const uniform = allocateDistrictSeats('district-pr', config, uniformTallies, smallIds);
assert(uniform.mode === 'district-pr' && uniform.totalSeats === 580, 'uniform 580-seat fixture totalSeats mismatch');
assert(uniform.groups.length === 84, \`expected 84 group allocations, found \${uniform.groups.length}\`);
for (const group of uniform.groups) {
  const definition = config.groups.find(entry => entry.id === group.groupId);
  const expected = referenceSainteLague(
    [{ id: group.groupId, seats: definition.seats, votes: uniformVotes }],
    uniformVotes, smallIds, 4,
  ).get(group.groupId);
  for (const id of smallIds) {
    assert((group.seats[String(id)] ?? 0) === (expected[String(id)] ?? 0),
      \`uniform \${group.groupId} party \${id}: expected \${expected[String(id)] ?? 0}, found \${group.seats[String(id)] ?? 0}\`);
  }
  assert(Object.values(group.seats).reduce((sum, count) => sum + count, 0) === definition.seats,
    \`\${group.groupId} seat total mismatch\`);
}
assert(Object.values(uniform.seatsByParty).reduce((sum, count) => sum + count, 0) === 580,
  'uniform fixture seats must sum to 580');
assert((uniform.seatsByParty['5'] ?? 0) === 0, 'party at 3% in uniform fixture must win no seats');
assert(uniform.seatsByParty['1'] > uniform.seatsByParty['2']
  && uniform.seatsByParty['2'] > uniform.seatsByParty['3']
  && uniform.seatsByParty['3'] > uniform.seatsByParty['4']
  && (uniform.seatsByParty['4'] ?? 0) > 0, 'uniform fixture ordering looks wrong');

// Seat majority helper: 291 of 580 is the minimal majority.
const seatedParties = partyNames;
const fakeOne = { candidate: { id: 1, party: 'A', name: 'A' }, votes: 1, percentage: 0, seats: 291 };
const fakeTwo = { candidate: { id: 2, party: 'B', name: 'B' }, votes: 1, percentage: 0, seats: 289 };
assert(mandateShareForParties([fakeOne, fakeTwo], ['A']) > 50, '291 of 580 should be a majority');
assert(mandateShareForParties([{ ...fakeOne, seats: 290 }, { ...fakeTwo, seats: 290 }], ['A']) === 50,
  '290 of 580 should be exactly 50%');

// Save round-trip using the official 2024 allocation and 18-party roster.
const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
const candidates = partyNames.map(name => ({
  id: partyId.get(name),
  name: \`Leader \${name}\`,
  party: name,
  colour: '#112233',
  vals: [0, 0, 0, 0, 0, 0, 0],
  ...(name === 'PDI-P' ? { is_player: true } : {}),
}));
const pollResults = partyNames.map(name => ({
  candidate: candidates.find(candidate => candidate.party === name),
  votes: snapshot.nationalPartyVotes[name],
  percentage: snapshot.nationalPartyVotes[name] / snapshotVoteTotal * 100,
  seats: official.seatsByParty[String(partyId.get(name))] ?? 0,
}));
const rawSave = {
  country: 'INDONESIA',
  phase: 'results',
  totalPolls: 10,
  currentPoll: 10,
  countryData: { vals, pop: 200000000, scale: 1, headOfGovernmentTitle: 'President' },
  candidates,
  playerCandidate: candidates.find(candidate => candidate.party === 'PDI-P'),
  pollResults,
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: official,
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Indonesia district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Indonesia district-pr mode must survive save normalization');
assert(normalized.districtResults?.mode === 'district-pr', 'Indonesia districtResults mode must survive');
assert(normalized.districtResults?.totalSeats === 580, 'Indonesia totalSeats must survive');
assert(normalized.districtResults?.districts.length === 84, 'Indonesia 84 dapil results must survive');
assert(normalized.districtResults?.groups.length === 84, 'Indonesia 84 groups must survive');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(official.seatsByParty),
  'Indonesia seatsByParty must survive save round-trip');
assert(normalized.districtResults?.groups.every(group =>
  Object.values(group.seats).reduce((sum, count) => sum + count, 0) === seatById.get(group.groupId)),
  'normalized group seat totals must match the apportionment');
const badTotal = structuredClone(rawSave);
badTotal.districtResults = { ...official, totalSeats: 579 };
assert(normalizeGameState(badTotal)?.districtResults === undefined,
  'inconsistent 579 totalSeats should be dropped during save normalization');
const badGroups = structuredClone(rawSave);
badGroups.districtResults = { ...official, groups: official.groups.slice(1) };
assert(normalizeGameState(badGroups)?.districtResults === undefined,
  'missing dapil group should be dropped during save normalization');
const badGroupSeats = structuredClone(rawSave);
const firstGroup = structuredClone(badGroupSeats.districtResults.groups[0]);
firstGroup.seats['1'] = (firstGroup.seats['1'] ?? 0) + 1;
badGroupSeats.districtResults.groups[0] = firstGroup;
assert(normalizeGameState(badGroupSeats)?.districtResults === undefined,
  'over-filled dapil group should be dropped during save normalization');
const oldSave = { ...rawSave, districtResults: undefined, electoralSystem: { mode: 'national-pr' }, phase: 'campaign' };
assert(normalizeGameState(oldSave)?.electoralSystem?.mode === 'national-pr',
  'old national-pr saves without districtResults must still normalize');

// Atlas totals and Declaration Night reveal plan from the real 2024 result.
const model = buildAtlasModel(normalized);
assert(model, 'Atlas model should build for Indonesia');
assert(model.districts.length === 84, 'Atlas should show 84 dapil');
assert(model.regions.length === 38, \`Atlas should show 38 provinces, found \${model.regions.length}\`);
assert(!model.levels.includes('nation'), 'Indonesia should not add a redundant nation level');
assert(model.isFptp === false && model.nationalList === false, 'Indonesia is district PR, not FPTP/national list');
assert(model.totalSeats === 580 && model.majoritySeats === 291, 'Atlas total/majority seats mismatch');
assert(model.seatAllocationLevel === 'district', 'Atlas seat allocation should be at dapil level');
assert(model.unitWords.district.one === 'dapil' && model.unitWords.district.many === 'dapil'
  && model.unitWords.region.one === 'province', 'Atlas unit words mismatch');
assert(model.thresholdSummary === 'National threshold: 4% for parties',
  \`Atlas threshold summary mismatch: \${model.thresholdSummary}\`);
const regionByName = new Map(model.regions.map(region => [region.name, region]));
for (const [province, [, seats]] of Object.entries(EXPECTED_PROVINCES)) {
  const region = regionByName.get(province);
  assert(region, \`Atlas region missing \${province}\`);
  assert(region.totalSeats === seats, \`Atlas \${province} totalSeats expected \${seats}, found \${region.totalSeats}\`);
}
assert(model.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 580,
  'Atlas region seats must sum to 580');
assert(model.parties.find(party => party.party === 'PDI-P')?.seats === 110, 'Atlas PDI-P seats should be 110');
assert(model.parties.find(party => party.party === 'Golkar')?.seats === 102, 'Atlas Golkar seats should be 102');
const plan = buildAtlasRevealPlan(model);
assert(plan, 'Declaration Night reveal plan should build for Indonesia');
assert(plan.totalSeats === 580, \`reveal plan totalSeats expected 580, found \${plan.totalSeats}\`);
assert(plan.steps.length === 84, \`reveal plan should declare 84 dapil, found \${plan.steps.length}\`);
assert(plan.districtOrder.length === 84 && new Set(plan.districtOrder).size === 84,
  'reveal plan districtOrder must cover each dapil once');
assert(plan.steps.every(step => step.districtIds.length === 1 && step.id === step.districtIds[0]),
  'each dapil should be its own reveal wave');
assert(plan.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 580,
  'reveal steps must declare 580 seats');
for (const step of plan.steps) {
  assert(step.seatsCount === seatById.get(step.id),
    \`reveal step \${step.id} should award \${seatById.get(step.id)} seats, found \${step.seatsCount}\`);
}

// Presidential election mode: real Indonesian first-round rule — more than 50%
// nationally and at least 20% in more than half of the 38 provinces (20+).
assert(config.presidentialUnit === 'region', 'Indonesia presidential unit should be region');
assert(config.presidentialUnitLabels?.one === 'province' && config.presidentialUnitLabels?.many === 'provinces',
  'Indonesia presidential unit labels should be province/provinces');
assert(JSON.stringify(config.presidentialSpread) === JSON.stringify({ thresholdPercent: 20, minRegions: 20 }),
  'Indonesia presidential spread rule should be thresholdPercent 20, minRegions 20');
assert(supportsPresidentialCampaign('INDONESIA'), 'Indonesia should support presidential campaigns');
assert(presidentialSystemForCountry('INDONESIA') === 'two-round', 'Indonesia presidential system should be two-round');
const spreadInfo = presidentialSpreadInfo(config);
assert(spreadInfo && spreadInfo.thresholdPercent === 20 && spreadInfo.minRegions === 20 && spreadInfo.totalRegions === 38,
  'Indonesia spread info should expose 20% in 20 of 38 provinces');
const indonesiaSummary = presidentialCampaignSummary('INDONESIA');
assert(/Two-round/.test(indonesiaSummary) && />50%/.test(indonesiaSummary)
  && /20%/.test(indonesiaSummary) && /20\\+ provinces/.test(indonesiaSummary),
  'Indonesia campaign summary should mention >50% and 20% in 20+ provinces, got ' + indonesiaSummary);
const indonesiaCard = presidentialCampaignCardDescription('INDONESIA');
assert(/more than 50%/.test(indonesiaCard) && /20%/.test(indonesiaCard)
  && /20 of 38 provinces/.test(indonesiaCard) && /more than half/.test(indonesiaCard)
  && /runoff/.test(indonesiaCard),
  'Indonesia campaign card should explain both first-round conditions, got ' + indonesiaCard);
const indonesiaExplainer = presidentialCampaignExplainer('INDONESIA');
assert(/more than 50%/.test(indonesiaExplainer) && /20%/.test(indonesiaExplainer)
  && /20 of 38 provinces/.test(indonesiaExplainer) && /runoff/.test(indonesiaExplainer)
  && /running mate/.test(indonesiaExplainer),
  'Indonesia explainer should mention spread rule and ticket abstraction, got ' + indonesiaExplainer);
const indonesiaCandidateExplainer = presidentialCandidateExplainer('INDONESIA');
assert(/more than 50%/.test(indonesiaCandidateExplainer) && /20%/.test(indonesiaCandidateExplainer)
  && /20 of 38 provinces/.test(indonesiaCandidateExplainer) && /runoff/.test(indonesiaCandidateExplainer),
  'Indonesia candidate explainer should mention the spread rule');
assert(presidentialCampaignSummary('FRANCE') === 'Two-round national vote',
  'France presidential summary should remain generic without a spread rule');
assert(!/provinces/.test(presidentialCampaignExplainer('FRANCE')),
  'France presidential explainer should not mention provinces');

// Real Indonesia presidential projection: 38 provinces over the 84 dapil polygons.
const presPartyNames = ['PDI-P', 'Golkar', 'Gerindra'];
const presRows = [
  { candidateId: 1, party: presPartyNames[0], leader: 'Leader A', colour: '#112233', isPlayer: true, votes: 4200, percentage: 42 },
  { candidateId: 2, party: presPartyNames[1], leader: 'Leader B', colour: '#445566', isPlayer: false, votes: 3500, percentage: 35 },
  { candidateId: 3, party: presPartyNames[2], leader: 'Leader C', colour: '#778899', isPlayer: false, votes: 2300, percentage: 23 },
];
const blocOrder = (countries.INDONESIA.blocs ?? []).map(bloc => bloc.id);
const presBlocPercentages = {
  [blocOrder[0]]: { 0: 68, 1: 17, 2: 15 },
  [blocOrder[1]]: { 0: 25, 1: 50, 2: 25 },
  [blocOrder[2]]: { 0: 10, 1: 20, 2: 70 },
  [blocOrder[3]]: { 0: 20, 1: 65, 2: 15 },
  [blocOrder[4]]: { 0: 75, 1: 15, 2: 10 },
};
const presBlocStats = (countries.INDONESIA.blocs ?? []).map(bloc => ({
  blocId: bloc.id,
  blocName: bloc.id,
  week: 1,
  weight: bloc.weight,
  size: 1000,
  percentages: Object.fromEntries(presPartyNames.map((party, index) => [party, presBlocPercentages[bloc.id][index]])),
  leadingParty: presPartyNames[0],
  leadingPercentage: 52,
  turnout: 0.9,
  expectedVoters: 1000,
  actualVoters: 900,
  electorate: 1000,
}));
const indonesiaProjection = projectPresidentialRegions('INDONESIA', presBlocStats, presRows);
assert(indonesiaProjection, 'Indonesia presidential projection should resolve over 38 provinces');
const indonesiaProjectionRegions = Object.keys(indonesiaProjection.leaders);
assert(indonesiaProjectionRegions.length === 38,
  'Indonesia presidential projection should have 38 provinces, found ' + indonesiaProjectionRegions.length);
const indonesiaRegionWeights = presidentialRegionWeights('INDONESIA');
assert(indonesiaRegionWeights && Object.keys(indonesiaRegionWeights).length === 38,
  'Indonesia presidential weights should cover 38 provinces');
const indonesiaWeightSum = Object.values(indonesiaRegionWeights).reduce((sum, value) => sum + value, 0);
assert(Math.abs(indonesiaWeightSum - 1) < 1e-9, 'Indonesia presidential weights should sum to 1, got ' + indonesiaWeightSum);
const indonesiaLeaderIds = new Set(Object.values(indonesiaProjection.leaders));
assert(indonesiaLeaderIds.size > 1, 'Indonesia presidential projection should vary by province');
for (const region of indonesiaProjectionRegions) {
  const shares = indonesiaProjection.shares[region];
  assert(shares, 'missing province shares for ' + region);
  const values = Object.values(shares);
  assert(values.every(value => Number.isFinite(value) && value >= -1e-9 && value <= 100 + 1e-9),
    region + ' has an invalid projected share');
  const sum = values.reduce((total, value) => total + value, 0);
  assert(Math.abs(sum - 100) < 0.01, region + ' shares should sum to 100, got ' + sum);
  let bestId = presRows[0].candidateId;
  let bestValue = -Infinity;
  for (const row of presRows) {
    const value = shares[String(row.candidateId)] ?? 0;
    if (value > bestValue || (value === bestValue && row.candidateId < bestId)) {
      bestValue = value;
      bestId = row.candidateId;
    }
  }
  assert(indonesiaProjection.leaders[region] === bestId, region + ' leader should match top share');
}
for (const row of presRows) {
  let aggregated = 0;
  for (const region of indonesiaProjectionRegions) {
    aggregated += indonesiaRegionWeights[region] * (indonesiaProjection.shares[region]?.[String(row.candidateId)] ?? 0);
  }
  assert(Math.abs(aggregated - row.percentage) < 0.05,
    'Indonesia weighted province shares for ' + row.party + ' should match national result, got ' + aggregated);
}
const indonesiaMapUnits = presidentialMapUnits(config, indonesiaProjection);
assert(indonesiaMapUnits.length === 38,
  'Indonesia presidential map units should be 38 provinces, found ' + indonesiaMapUnits.length);
assert(indonesiaMapUnits.every(unit => indonesiaProjection.leaders[unit.key] !== undefined),
  'each Indonesia map unit should map to a province leader');
assert(indonesiaMapUnits.every((unit, index) => index === 0 || indonesiaMapUnits[index - 1].name.localeCompare(unit.name) <= 0),
  'Indonesia map units should be sorted by name');
const mappedProvinceKeys = new Set();
for (const district of config.districts) {
  const key = presidentialMapUnitKey(district, indonesiaProjection, config);
  assert(key && indonesiaProjection.leaders[key] !== undefined,
    district.id + ' should map to a presidential province');
  assert(presidentialMapUnitLabel(config, key) === district.region,
    district.id + ' map label should match its province');
  mappedProvinceKeys.add(key);
}
assert(mappedProvinceKeys.size === 38, 'all 38 provinces should be represented across the 84 dapil paths');
assert(config.districts.length === 84, 'Indonesia presidential map should still draw all 84 dapil polygons');
const indonesiaPresidentialPlan = buildPresidentialRevealPlan(config, indonesiaProjection);
assert(indonesiaPresidentialPlan, 'Indonesia presidential reveal plan should build');
assert(indonesiaPresidentialPlan.steps.length === 38,
  'Indonesia presidential reveal plan should have 38 steps, found ' + indonesiaPresidentialPlan.steps.length);
assert(new Set(indonesiaPresidentialPlan.regionOrder).size === 38,
  'Indonesia presidential reveal plan should declare each province once');
assert(indonesiaPresidentialPlan.totalMs > 0, 'Indonesia presidential reveal plan should have a duration');
const indonesiaProjectedSpread = presidentialSpreadStatus(indonesiaProjection, 1, config.presidentialSpread);
assert(indonesiaProjectedSpread.totalRegions === 38, 'projected spread status should count 38 provinces');
assert(presidentialSpreadStatus(undefined, 1, config.presidentialSpread).met === false,
  'missing regional breakdown should fail the spread rule closed');

// Deterministic synthetic 38-province fixtures for spread boundaries and runoffs.
const fixturePartyA = presPartyNames[0];
const fixturePartyB = presPartyNames[1];
const fixtureCandidates = [
  { ...createCandidate(1, 'Leader A', fixturePartyA, 30, -20, 15, 5, 0, -10, -5, '#112233'), is_player: true },
  { ...createCandidate(2, 'Leader B', fixturePartyB, -20, 15, -10, -5, 0, 10, 5, '#445566') },
];
const fixtureCountryData = {
  vals,
  pop: 120,
  scale: 1,
  hos: 'President',
  headOfGovernmentTitle: 'President',
  blocs: [],
};
resetEngineState();
const fixtureVotingData = generateVotingData(fixtureCountryData);

function buildSpreadFixture(sharesA, rule = { thresholdPercent: 20, minRegions: 20 }) {
  assert(sharesA.length === 38, 'spread fixture should define 38 provinces');
  const districts = [];
  const blocStats = [];
  let sumA = 0;
  for (let index = 0; index < sharesA.length; index += 1) {
    const shareA = sharesA[index];
    assert(shareA >= 0 && shareA <= 100, 'spread fixture share must be 0..100');
    const region = 'Test Province ' + String(index + 1).padStart(2, '0');
    const blocId = 'test_bloc_' + index;
    districts.push({
      id: 'test-district-' + index,
      name: 'Test District ' + (index + 1),
      nation: 'Indonesia',
      region,
      weight: 1,
      blocs: { [blocId]: 1 },
      path: 'M0 0Z',
      label: [0, 0],
    });
    blocStats.push({
      blocId,
      blocName: blocId,
      week: 1,
      weight: 1 / sharesA.length,
      size: 100,
      percentages: { [fixturePartyA]: shareA, [fixturePartyB]: 100 - shareA },
      leadingParty: fixturePartyA,
      leadingPercentage: shareA,
      turnout: 0.9,
      expectedVoters: 100,
      actualVoters: 90,
      electorate: 100,
    });
    sumA += shareA;
  }
  const avgA = sumA / sharesA.length;
  const results = fixtureCandidates.map((candidate, index) => ({
    candidate,
    votes: Math.round((index === 0 ? avgA : 100 - avgA) * 1000),
    percentage: index === 0 ? avgA : 100 - avgA,
  }));
  return {
    config: {
      mapKind: 'synthetic',
      presidentialUnit: 'region',
      presidentialUnitLabels: { one: 'province', many: 'provinces' },
      presidentialSpread: rule,
      districts,
      groups: [],
    },
    blocStats,
    results,
    avgA,
  };
}

function finalizeSpreadFixture(fixture, pollNumber = 10) {
  return finalizePresidentialElection({
    country: 'INDONESIA',
    results: fixture.results,
    blocStats: fixture.blocStats,
    votingData: fixtureVotingData,
    countryData: fixtureCountryData,
    candidates: fixtureCandidates,
    pollNumber,
    districtConfig: fixture.config,
  });
}

// Exact national 50% (not >50): all provinces clear 20% spread, but majority fails.
const sharesExact50 = new Array(38).fill(50);
const fixtureExact50 = buildSpreadFixture(sharesExact50);
assert(Math.abs(fixtureExact50.avgA - 50) < 1e-9, 'exact 50 fixture must be exactly 50%');
const resultExact50 = finalizeSpreadFixture(fixtureExact50);
assert(resultExact50, 'exact 50 presidential fixture should finalize');
assert(resultExact50.runoff === true, 'exactly 50% national vote must not win in round one');
assert(resultExact50.firstRound.results[0].percentage === 50,
  'exact 50 fixture should preserve a 50% first-round result, got ' + resultExact50.firstRound.results[0].percentage);
assert(resultExact50.secondRound, 'exact 50 fixture should proceed to a runoff');
const statusExact50 = presidentialSpreadStatus(resultExact50.firstRound.regions, 1, config.presidentialSpread);
assert(statusExact50.met === true && statusExact50.qualifyingRegions === 38,
  'exact 50 fixture should still satisfy the 20% spread in all 38 provinces');

// Exact 20% provincial boundary is inclusive: 19 provinces at 100%, one at exactly
// 20%, and 18 below 20% => 20 qualifying provinces, 51% national => first-round win.
const sharesTwenty = [...new Array(19).fill(100), 20, ...new Array(18).fill(1)];
const fixtureTwenty = buildSpreadFixture(sharesTwenty);
assert(Math.abs(fixtureTwenty.avgA - 51) < 1e-9, '20-province fixture must average 51%, got ' + fixtureTwenty.avgA);
const resultTwenty = finalizeSpreadFixture(fixtureTwenty);
assert(resultTwenty, '20-province spread fixture should finalize');
assert(resultTwenty.runoff === false, 'national majority plus 20 qualifying provinces should win round one');
assert(resultTwenty.winnerId === 1, 'the national leader should win the 20-province fixture');
assert(Object.keys(resultTwenty.firstRound.regions.leaders).length === 38,
  'no-runoff fixture should retain 38 province regions');
const statusTwenty = presidentialSpreadStatus(resultTwenty.firstRound.regions, 1, config.presidentialSpread);
assert(statusTwenty.qualifyingRegions === 20 && statusTwenty.met === true,
  'exact 20% province must be included: expected 20 qualifying provinces, got ' + statusTwenty.qualifyingRegions);
const boundaryShare = resultTwenty.firstRound.regions.shares['Test Province 20']?.['1'];
assert(typeof boundaryShare === 'number' && Math.abs(boundaryShare - 20) < 1e-6,
  'Test Province 20 should project exactly 20% for the leader, got ' + boundaryShare);

// 19 qualifying provinces (19 at 100%, 19 just below 20%) with >50% nationally =>
// national majority passes but spread fails, so the top two go to a runoff.
const sharesNineteen = [...new Array(19).fill(100), ...new Array(19).fill(19.99)];
const fixtureNineteen = buildSpreadFixture(sharesNineteen);
assert(fixtureNineteen.avgA > 50,
  '19-province fixture should have a national majority, got ' + fixtureNineteen.avgA);
const resultNineteen = finalizeSpreadFixture(fixtureNineteen);
assert(resultNineteen, '19-province spread fixture should finalize');
assert(resultNineteen.runoff === true,
  '19 qualifying provinces must fail the spread rule and trigger a runoff despite >50% national');
assert(resultNineteen.firstRound.results[0].percentage > 50,
  '19-province fixture should retain a >50% first-round leader');
const statusNineteen = presidentialSpreadStatus(resultNineteen.firstRound.regions, 1, config.presidentialSpread);
assert(statusNineteen.qualifyingRegions === 19 && statusNineteen.met === false,
  '19 qualifying provinces should fail spread: got ' + JSON.stringify(statusNineteen));
assert(resultNineteen.secondRound && resultNineteen.secondRound.results.length === 2,
  '19-province fixture should record a two-candidate runoff');
assert(resultNineteen.finalistIds?.length === 2 && resultNineteen.finalistIds[0] === 1
  && resultNineteen.finalistIds[1] === 2, 'top two should advance to the runoff');

// Save normalization: presidential saves force national-pr, clear district data,
// and preserve 38-province regional breakdowns for both no-runoff and runoff results.
const presSaveBase = structuredClone(rawSave);
presSaveBase.country = 'INDONESIA';
presSaveBase.campaignType = 'presidential';
presSaveBase.electoralSystem = { mode: 'district-pr' };
presSaveBase.districtResults = official;
presSaveBase.presidential = resultTwenty;
const normalizedNoRunoff = normalizeGameState(presSaveBase);
assert(normalizedNoRunoff, 'Indonesia no-runoff presidential save should normalize');
assert(normalizedNoRunoff.campaignType === 'presidential', 'Indonesia presidential campaign type should survive save');
assert(normalizedNoRunoff.electoralSystem?.mode === 'national-pr',
  'Indonesia presidential save must force national-pr');
assert(normalizedNoRunoff.districtResults === undefined,
  'Indonesia presidential save must clear district results');
assert(normalizedNoRunoff.presidential?.system === 'two-round',
  'Indonesia presidential save should retain the two-round system');
assert(normalizedNoRunoff.presidential?.runoff === false && normalizedNoRunoff.presidential?.secondRound === undefined,
  'Indonesia no-runoff presidential save should preserve runoff=false');
assert(Object.keys(normalizedNoRunoff.presidential?.firstRound.regions?.leaders ?? {}).length === 38,
  'Indonesia no-runoff save should preserve 38 first-round provinces');
assert(normalizedNoRunoff.presidential?.firstRound.results[0].percentage === 51,
  'Indonesia no-runoff save should preserve the 51% national result');

const runoffSave = structuredClone(presSaveBase);
const runoffResult = structuredClone(resultNineteen);
assert(runoffResult.secondRound, 'runoff fixture should have a second round');
if (!runoffResult.secondRound.regions) {
  runoffResult.secondRound.regions = structuredClone(resultNineteen.firstRound.regions);
}
runoffSave.presidential = runoffResult;
const normalizedRunoff = normalizeGameState(runoffSave);
assert(normalizedRunoff, 'Indonesia runoff presidential save should normalize');
assert(normalizedRunoff.presidential?.runoff === true && !!normalizedRunoff.presidential.secondRound,
  'Indonesia runoff save should preserve the second round');
assert(normalizedRunoff.presidential?.finalistIds?.length === 2
  && normalizedRunoff.presidential.finalistIds[0] === 1 && normalizedRunoff.presidential.finalistIds[1] === 2,
  'Indonesia runoff save should preserve finalist IDs');
assert(Object.keys(normalizedRunoff.presidential?.firstRound.regions?.leaders ?? {}).length === 38,
  'Indonesia runoff save should preserve 38 first-round provinces');
assert(Object.keys(normalizedRunoff.presidential?.secondRound?.regions?.leaders ?? {}).length === 38,
  'Indonesia runoff save should preserve 38 second-round provinces');
assert(presidentialRevealKey({ country: 'INDONESIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10 }, resultTwenty)
  !== presidentialRevealKey({ country: 'INDONESIA', campaignTerm: 1, completedCampaignWeeks: 0, currentPoll: 10 }, runoffResult),
  'Indonesia presidential reveal keys should distinguish no-runoff and runoff results');

console.log('Indonesia district verification');
console.log(\`  \${config.districts.length} dapil · \${model.regions.length} provinces · \${totalSeats} seats · Sainte-Laguë · 4% national threshold\`);
console.log('  2024 official result: PDI-P 110 · Golkar 102 · Gerindra 86 · NasDem 69 · PKB 68 · PKS 53 · PAN 48 · Demokrat 44');
console.log(\`  Threshold fixture: exact 4% included (even at 3% locally) · 3.99995% excluded in all dapil · zero-vote guard passed\`);
console.log('  Atlas: 84 dapil / 38 provinces / 580 seats / 291 majority · reveal plan 84 waves summing to 580');
console.log('  Presidential: 38 provinces over 84 dapil paths · reveal 38 steps · >50% and ≥20% in 20+ provinces rule');
console.log('  Presidential fixtures: exact 50% runoff · exact 20% included · 20 wins vs 19 runoff · save round-trip');
console.log('Assertions passed: geometry, blocs, apportionment, threshold, Sainte-Laguë reference, Atlas, reveal, presidential, save round-trip.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'indonesia-districts-'));
try {
  const entry = path.join(tempDir, 'verify-indonesia-districts.ts');
  const bundle = path.join(tempDir, 'verify-indonesia-districts.mjs');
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
