#!/usr/bin/env node
// Deterministic verification for the GERMANY 299-Wahlkreis map and the fixed
// 630-seat mixed-member proportional (Bundestag 2025 reform) allocation.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Germany district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import {
  allocateDistrictSeats,
  allocateMixedMemberSeats,
} from ${JSON.stringify(path.join(root, 'src/lib/electoralSystems.ts'))};
import {
  availableElectionModes,
  districtSeatCount,
  electionModeDescription,
  electionModeLabel,
  getCountryDistricts,
  isDistrictMode,
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { unitWordsForCountry, buildAtlasModel } from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('GERMANY');
assert(config, 'GERMANY is missing from src/data/districts.json');
assert(config.mapKind === 'official', 'Germany mapKind should be official (real Wahlkreis boundaries)');
assert(/Bundeswahlleiterin/.test(config.source?.source ?? ''), 'source should credit Die Bundeswahlleiterin');
assert(/Namensnennung|2\\.0/.test(config.source?.license ?? ''), 'source license should record dl-de/by-2.0 attribution');
assert(config.source?.url === 'https://www.bundeswahlleiterin.de/bundestagswahlen/2025/wahlkreiseinteilung/downloads.html',
  'source URL should point to the official 2025 Wahlkreis download page');
assert(config.modes?.length === 2 && config.modes.includes('mixed-member-pr') && config.modes.includes('national-pr'),
  'Germany should offer mixed-member-pr and national-pr');

// ---- Geography and metadata -------------------------------------------------
const LAND_COUNTS = {
  'Schleswig-Holstein': 11,
  'Mecklenburg-Vorpommern': 6,
  'Hamburg': 6,
  'Niedersachsen': 30,
  'Bremen': 2,
  'Brandenburg': 10,
  'Sachsen-Anhalt': 8,
  'Berlin': 12,
  'Nordrhein-Westfalen': 64,
  'Sachsen': 16,
  'Hessen': 22,
  'Thüringen': 8,
  'Rheinland-Pfalz': 15,
  'Bayern': 47,
  'Baden-Württemberg': 38,
  'Saarland': 4,
};
assert(Object.keys(LAND_COUNTS).length === 16, 'reference should list 16 Länder');
assert(Object.values(LAND_COUNTS).reduce((sum, n) => sum + n, 0) === 299, 'reference Wahlkreis counts should sum to 299');
assert(config.districts.length === 299, \`expected 299 Wahlkreise, found \${config.districts.length}\`);
assert(config.groups.length === 16, \`expected 16 Länder groups, found \${config.groups.length}\`);
assert(config.mixedMember?.totalSeats === 630, 'mixedMember.totalSeats should be 630');
assert(config.mixedMember?.thresholdPercent === 5, 'mixedMember.thresholdPercent should be 5');
assert(config.mixedMember?.thresholdConstituencyWins === 3, 'mixedMember.thresholdConstituencyWins should be 3');
assert(config.mixedMember?.regionalLists === true, 'mixedMember.regionalLists should be true for Länder lists');

const districtIds = new Set();
const districtNames = new Set();
const regionCounts = {};
let weightTotal = 0;
for (const district of config.districts) {
  assert(/^wk-\\d{3}$/.test(district.id), \`unexpected district id \${district.id}\`);
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(typeof district.name === 'string' && district.name.trim(), \`\${district.id} missing name\`);
  assert(!districtNames.has(district.name), \`duplicate district name \${district.name}\`);
  districtNames.add(district.name);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has invalid electorate weight\`);
  weightTotal += district.weight;
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z') && district.path.length > 20,
    \`\${district.id} has invalid SVG path\`);
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1])
    && district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} has invalid label anchor\`);
  assert(district.region in LAND_COUNTS, \`\${district.id} has unknown Land \${district.region}\`);
  regionCounts[district.region] = (regionCounts[district.region] ?? 0) + 1;
  const blocs = district.blocs ?? {};
  const keys = Object.keys(blocs);
  assert(keys.length === 6, \`\${district.id} should have 6 bloc shares\`);
  const expectedBlocs = ['christian_democrats', 'social_democrats', 'green_urbanites', 'right_wing_populists', 'market_liberals', 'anti_establishment_left'];
  for (const key of expectedBlocs) {
    assert(keys.includes(key), \`\${district.id} missing bloc \${key}\`);
    assert(Number.isFinite(blocs[key]) && blocs[key] > 0, \`\${district.id} bloc \${key} should be positive\`);
  }
  const total = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.0002, \`\${district.id} bloc shares sum to \${total}\`);
}
for (const [land, count] of Object.entries(LAND_COUNTS)) {
  assert(regionCounts[land] === count, \`\${land}: expected \${count} Wahlkreise, found \${regionCounts[land]}\`);
}
assert(Math.abs(weightTotal - 60490603) <= 5, \`expected ~60,490,603 eligible voters across Wahlkreise, found \${weightTotal}\`);

// Groups cover every Wahlkreis once and carry real Land metadata.
const groupIds = new Set();
const covered = new Set();
let groupMetadataTotal = 0;
for (const group of config.groups) {
  assert(typeof group.id === 'string' && group.id && !groupIds.has(group.id), \`invalid/duplicate group id \${group.id}\`);
  groupIds.add(group.id);
  assert(group.name in LAND_COUNTS, \`unexpected Land group \${group.name}\`);
  assert(Array.isArray(group.districtIds) && group.districtIds.length === LAND_COUNTS[group.name],
    \`\${group.name} should cover \${LAND_COUNTS[group.name]} Wahlkreise\`);
  assert(group.seats === LAND_COUNTS[group.name], \`\${group.name} metadata seats should equal its Wahlkreis count\`);
  groupMetadataTotal += group.seats;
  for (const id of group.districtIds) {
    assert(districtIds.has(id), \`\${group.id} references unknown district \${id}\`);
    assert(!covered.has(id), \`district \${id} belongs to multiple groups\`);
    covered.add(id);
    const district = config.districts.find(entry => entry.id === id);
    assert(district?.region === group.name, \`district \${id} region does not match group \${group.name}\`);
  }
}
assert(covered.size === 299, \`groups cover \${covered.size} districts, expected 299\`);
assert(groupMetadataTotal === 299, 'Land metadata seat fields should sum to 299');

// North must be up (lower SVG y) and west left (lower SVG x).
const labelOf = name => config.districts.find(district => district.name === name)?.label;
const north = labelOf('Flensburg – Schleswig');
const south = labelOf('Oberallgäu');
const west = labelOf('Aachen I');
const east = labelOf('Görlitz');
assert(north && south && north[1] < south[1], 'map is upside down: Flensburg should sit above Oberallgäu');
assert(west && east && west[0] < east[0], 'map east/west is reversed: Aachen should sit left of Görlitz');
for (const name of ['Kiel', 'Rostock – Landkreis Rostock II', 'München-Nord']) {
  assert(config.districts.some(district => district.name === name), \`expected real Wahlkreis name \${name}\`);
}

// Labels and copy.
const words = unitWordsForCountry('GERMANY');
assert(words.district.one === 'Wahlkreis' && words.district.many === 'Wahlkreise', 'district unit words should be Wahlkreis/Wahlkreise');
assert(words.region.one === 'Land' && words.region.many === 'Länder', 'region unit words should be Land/Länder');
assert(availableElectionModes('GERMANY').includes('mixed-member-pr'), 'mixed-member-pr mode not offered');
assert(availableElectionModes('GERMANY').includes('national-pr'), 'national-pr mode not offered');
assert(isDistrictMode('mixed-member-pr'), 'mixed-member-pr should be a district mode');
assert(!isNationalListMode('GERMANY', 'mixed-member-pr'), 'Germany should use Land groups, not one national list');
assert(districtSeatCount('GERMANY', 'mixed-member-pr') === 630, 'districtSeatCount should be 630');
assert(electionModeLabel('GERMANY', 'mixed-member-pr') === 'Bundestag personalised PR', 'country mode label override missing');
const description = electionModeDescription('GERMANY', 'mixed-member-pr');
for (const fragment of ['630', '299', '5%', 'three constituency wins', 'Sainte-Laguë', 'overhang', '316']) {
  assert(description.includes(fragment), \`mode description should mention \${fragment}\`);
}
const summary = modeSummary('GERMANY', 'mixed-member-pr');
assert(summary.includes('630 seats') && summary.includes('299 Wahlkreise') && summary.includes('16 Land lists'),
  \`mode summary mismatch: \${summary}\`);

// ---- Reference allocation helpers -----------------------------------------
function referenceSainteLague(votes, ids, seats) {
  const result = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (let seat = 0; seat < seats; seat++) {
    let best;
    let bestQ = -1;
    for (const id of ids) {
      const key = String(id);
      const won = result[key];
      const q = (votes[key] ?? votes[id] ?? 0) / (2 * won + 1);
      const bestKey = best === undefined ? undefined : String(best);
      if (q > bestQ || (q === bestQ && best !== undefined
        && ((votes[key] ?? votes[id] ?? 0) > (votes[bestKey] ?? votes[best] ?? 0)
          || ((votes[key] ?? votes[id] ?? 0) === (votes[bestKey] ?? votes[best] ?? 0) && Number(id) < Number(best))))) {
        best = id;
        bestQ = q;
      }
    }
    if (best === undefined) break;
    result[String(best)] += 1;
  }
  return result;
}

// ---- Real 299-Wahlkreis uniform fixture: 630 seats, no overhang -----------
{
  const ids = [1, 2, 3, 4, 5];
  const votes = { 1: 40000, 2: 30000, 3: 15000, 4: 10000, 5: 5000 };
  const tallies = config.districts.map(district => ({ districtId: district.id, votes: { ...votes } }));
  const result = allocateDistrictSeats('mixed-member-pr', config, tallies, ids);
  assert(result.mode === 'mixed-member-pr', 'mode mismatch');
  assert(result.totalSeats === 630, \`expected totalSeats 630, found \${result.totalSeats}\`);
  assert(result.districts.length === 299 && result.groups.length === 16, 'fixture should cover 299 districts and 16 Länder groups');
  const expected = referenceSainteLague(votes, ids, 630);
  const seatSum = Object.values(result.seatsByParty).reduce((sum, count) => sum + count, 0);
  assert(seatSum === 630, \`seat totals sum to \${seatSum}, expected 630\`);
  for (const id of ids) {
    const key = String(id);
    assert((result.seatsByParty[key] ?? 0) === expected[key], \`party \${id}: expected \${expected[key]} seats, found \${result.seatsByParty[key] ?? 0}\`);
    const direct = result.constituencySeatsByParty?.[key] ?? 0;
    const list = result.listSeatsByParty?.[key] ?? 0;
    assert(Number.isInteger(direct) && Number.isInteger(list) && direct + list === (result.seatsByParty[key] ?? 0),
      \`party \${id}: direct+list seats must equal total seats\`);
  }
  for (const group of result.groups) {
    const groupDirect = Object.values(group.constituencySeats ?? {}).reduce((sum, n) => sum + n, 0);
    const groupList = Object.values(group.listSeats ?? {}).reduce((sum, n) => sum + n, 0);
    const groupTotal = Object.values(group.seats ?? {}).reduce((sum, n) => sum + n, 0);
    assert(groupDirect + groupList === groupTotal, \`\${group.groupId}: direct+list must equal total\`);
  }
  const orphans = result.districts.filter(district => district.firstVoteWinner !== undefined && district.winners.length === 0);
  assert(orphans.length > 0, 'uniform fixture should exercise excess constituency winners not seated');
  for (const orphan of orphans) {
    assert(orphan.seats && Object.keys(orphan.seats).length === 0, \`\${orphan.districtId}: unseated winner must hold no seat\`);
  }
  // Re-running the same fixture is deterministic.
  const again = allocateMixedMemberSeats(config, tallies, ids);
  assert(JSON.stringify(again.seatsByParty) === JSON.stringify(result.seatsByParty), 'allocation must be deterministic');
}

// ---- Synthetic config for threshold / Land / overhang edge cases ----------
function makeConfig(totalSeats = 100) {
  const district = id => ({ id, name: id, weight: 10, blocs: {}, path: 'M0 0Z', label: [0, 0] });
  return {
    mapKind: 'demo',
    modes: ['mixed-member-pr', 'national-pr'],
    mixedMember: { totalSeats, thresholdPercent: 5, thresholdConstituencyWins: 3, regionalLists: true },
    districts: ['d1', 'd2', 'd3', 'd4', 'd5'].map(district),
    groups: [
      { id: 'north', name: 'North', districtIds: ['d1', 'd2', 'd3'], seats: 3 },
      { id: 'south', name: 'South', districtIds: ['d4', 'd5'], seats: 2 },
    ],
  };
}
const demo = makeConfig(100);

// Exactly 5% is eligible; below 5% with no 3 wins is not.
{
  const ids = [1, 2, 3, 4, 5];
  // Shares: 50 / 30 / 14 / 5 / 1 (sum 100).
  const second = { 1: 5000, 2: 3000, 3: 1400, 4: 500, 5: 100 };
  const first = { 1: 9000, 2: 1000 };
  const tallies = demo.districts.map(d => ({ districtId: d.id, votes: first }));
  const secondTallies = demo.districts.map(d => ({ districtId: d.id, votes: second }));
  const result = allocateDistrictSeats('mixed-member-pr', demo, tallies, ids, secondTallies);
  const expected = referenceSainteLague(second, [1, 2, 3, 4], 100);
  assert(result.totalSeats === 100, 'synthetic totalSeats should be 100');
  for (const id of [1, 2, 3, 4]) {
    assert((result.seatsByParty[String(id)] ?? 0) === expected[String(id)],
      \`5% fixture party \${id}: expected \${expected[String(id)]}, found \${result.seatsByParty[String(id)] ?? 0}\`);
  }
  assert((result.seatsByParty['5'] ?? 0) === 0, 'party below 5% should not receive seats');
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 100, '100 seats must be allocated');
}

// Below 5%, two constituency wins are not enough; the winners are unseated.
{
  const ids = [1, 2, 3, 4, 5];
  const second = { 1: 5000, 2: 2500, 3: 1900, 4: 490, 5: 110 };
  const firstTallies = demo.districts.map((d, index) => ({
    districtId: d.id,
    votes: index < 2 ? { 4: 800, 1: 200 } : { 1: 800, 2: 200 },
  }));
  const secondTallies = demo.districts.map(d => ({ districtId: d.id, votes: second }));
  const result = allocateDistrictSeats('mixed-member-pr', demo, firstTallies, ids, secondTallies);
  const expected = referenceSainteLague(second, [1, 2, 3], 100);
  assert((result.seatsByParty['4'] ?? 0) === 0, 'party with 4.9% and 2 direct wins must be excluded');
  assert((result.constituencySeatsByParty?.['4'] ?? 0) === 0, 'excluded party must not seat its constituency winners');
  assert((result.listSeatsByParty?.['4'] ?? 0) === 0, 'excluded party must not receive list seats');
  const firstTwo = result.districts.slice(0, 2);
  assert(firstTwo.every(d => d.firstVoteWinner === 4 && d.winners.length === 0 && Object.keys(d.seats).length === 0),
    'two direct wins below threshold must be unseated');
  for (const id of [1, 2, 3]) {
    assert((result.seatsByParty[String(id)] ?? 0) === expected[String(id)], \`party \${id} allocation changed by excluded party\`);
  }
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 100, '100 seats must still be allocated');
}

// Below 5%, three constituency wins qualify the party (basic mandate clause).
{
  const ids = [1, 2, 3, 4];
  // Shares: 50 / 25 / 20 / 5? use party 4 at 4.9%, others 50.1/25/20.
  const second = { 1: 5010, 2: 2500, 3: 2000, 4: 490 };
  const firstTallies = demo.districts.map((d, index) => ({
    districtId: d.id,
    votes: index < 3 ? { 4: 800, 1: 200 } : { 1: 800, 2: 200 },
  }));
  const secondTallies = demo.districts.map(d => ({ districtId: d.id, votes: second }));
  const result = allocateDistrictSeats('mixed-member-pr', demo, firstTallies, ids, secondTallies);
  const expected = referenceSainteLague(second, [1, 2, 3, 4], 100);
  for (const id of ids) {
    assert((result.seatsByParty[String(id)] ?? 0) === expected[String(id)],
      \`3-win fixture party \${id}: expected \${expected[String(id)]}, found \${result.seatsByParty[String(id)] ?? 0}\`);
  }
  assert((result.seatsByParty['4'] ?? 0) > 0, 'party with 3 direct wins and 4.9% must receive seats');
  assert((result.constituencySeatsByParty?.['4'] ?? 0) === 3, 'party with 3 direct wins should seat all 3 covered winners');
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 100, '100 seats must be allocated');
}

// Overhang is removed, not added: party wins all 5 seats with 2% and gets 2 seats.
// Constituency winners are seated in descending first-vote share / Land order.
{
  const ids = [1, 2, 3];
  const second = { 1: 200, 2: 4900, 3: 4900 };
  // First-vote shares (party 1 vs party 2, only two positive candidates): 80/70/60/56/52%.
  const margins = [80, 70, 60, 56, 52];
  const firstTallies = demo.districts.map((d, index) => ({
    districtId: d.id,
    votes: { 1: margins[index], 2: 100 - margins[index] },
  }));
  const secondTallies = demo.districts.map(d => ({ districtId: d.id, votes: second }));
  const result = allocateDistrictSeats('mixed-member-pr', demo, firstTallies, ids, secondTallies);
  const expected = referenceSainteLague(second, [1, 2, 3], 100);
  assert((result.seatsByParty['1'] ?? 0) === expected['1'], 'overhang fixture party 1 total must equal its proportional entitlement');
  assert((result.seatsByParty['1'] ?? 0) === 2, '2% with 5 direct wins and 3-win eligibility should yield 2 seats');
  assert(Object.values(result.seatsByParty).reduce((sum, n) => sum + n, 0) === 100, 'overhang must not add seats');
  assert((result.listSeatsByParty?.['1'] ?? 0) === 0, 'party 1 has no list seat when direct winners exceed entitlement');
  assert((result.constituencySeatsByParty?.['1'] ?? 0) === 2, 'party 1 should seat exactly two direct winners');
  // Land distribution for party 1: 2 seats across north (3 districts) and south (2) -> 1 and 1.
  const north = result.groups.find(g => g.groupId === 'north');
  const south = result.groups.find(g => g.groupId === 'south');
  assert((north?.constituencySeats?.['1'] ?? 0) === 1 && (south?.constituencySeats?.['1'] ?? 0) === 1,
    'Land entitlement should give party 1 one covered direct seat in each group');
  const seatedDistricts = result.districts.filter(d => d.winners.includes(1)).map(d => d.districtId);
  // North entitlement covers d1 (80%) only; south entitlement covers d4 (56%) only.
  assert(JSON.stringify(seatedDistricts) === JSON.stringify(['d1', 'd4']),
    \`expected top first-vote-share winners d1/d4 seated, got \${JSON.stringify(seatedDistricts)}\`);
  const orphans = result.districts.filter(d => d.firstVoteWinner === 1 && d.winners.length === 0);
  assert(orphans.length === 3, \`expected 3 unseated constituency winners, got \${orphans.length}\`);
}

// Split-ticket ballots: first-vote winner and second-vote list allocation diverge.
{
  const ids = [1, 2, 3];
  const firstTallies = demo.districts.map(d => ({ districtId: d.id, votes: { 2: 800, 1: 200 } }));
  const second = { 1: 5000, 2: 3000, 3: 2000 };
  const secondTallies = demo.districts.map(d => ({ districtId: d.id, votes: second }));
  const result = allocateDistrictSeats('mixed-member-pr', demo, firstTallies, ids, secondTallies);
  assert((result.seatsByParty['1'] ?? 0) === 50 && (result.listSeatsByParty?.['1'] ?? 0) === 50
    && (result.constituencySeatsByParty?.['1'] ?? 0) === 0, 'party 1 should win 50 list seats from second votes only');
  assert((result.seatsByParty['2'] ?? 0) === 30 && (result.constituencySeatsByParty?.['2'] ?? 0) === 5
    && (result.listSeatsByParty?.['2'] ?? 0) === 25, 'party 2 should win 5 direct + 25 list seats');
  assert((result.seatsByParty['3'] ?? 0) === 20 && (result.listSeatsByParty?.['3'] ?? 0) === 20,
    'party 3 should win 20 list seats');
  // Land list distribution: party 1 shares 50 seats across north 3/5 and south 2/5
  // according to Sainte-Laguë. Reference per group shares 3:2.
  const north = result.groups.find(g => g.groupId === 'north');
  const south = result.groups.find(g => g.groupId === 'south');
  const northVotes = { north: 3000, south: 2000 };
  const groupExpected = referenceSainteLague(northVotes, ['north', 'south'], 50);
  assert((north?.seats['1'] ?? 0) === groupExpected.north && (south?.seats['1'] ?? 0) === groupExpected.south,
    \`Land list split mismatch: expected \${groupExpected.north}/\${groupExpected.south}, got \${north?.seats['1'] ?? 0}/\${south?.seats['1'] ?? 0}\`);
}

// Empty / malformed / no-eligible-party cases stay deterministic and safe.
{
  const empty = allocateDistrictSeats('mixed-member-pr', demo, [], []);
  assert(empty.totalSeats === 100 && Object.keys(empty.seatsByParty).length === 0, 'empty tallies should award no seats');
  assert(empty.districts.length === 5 && empty.districts.every(d => d.winners.length === 0 && Object.keys(d.seats).length === 0),
    'empty tallies should produce no district winners');
  assert(empty.groups.length === 2, 'empty tallies should still emit Land groups');
  const zero = allocateDistrictSeats('mixed-member-pr', demo, demo.districts.map(d => ({ districtId: d.id, votes: {} })), [1, 2, 3]);
  assert(Object.values(zero.seatsByParty).reduce((sum, n) => sum + n, 0) === 0, 'zero-vote election awards no seats');
  const malformed = allocateDistrictSeats('mixed-member-pr', demo, demo.districts.map(d => ({
    districtId: d.id, votes: { 1: Number.NaN, 2: -50, 3: 0 },
  })), [1, 2, 3]);
  assert(Object.values(malformed.seatsByParty).reduce((sum, n) => sum + n, 0) === 0, 'NaN/negative votes must be ignored');
  const zeroSecond = allocateDistrictSeats('mixed-member-pr', demo,
    demo.districts.map(d => ({ districtId: d.id, votes: { 1: 800, 2: 200 } })),
    [1, 2, 3],
    demo.districts.map(d => ({ districtId: d.id, votes: {} })));
  assert(Object.values(zeroSecond.seatsByParty).reduce((sum, n) => sum + n, 0) === 0,
    'zero second votes cannot fund seats even with direct wins');
  const noRule = allocateDistrictSeats('mixed-member-pr', { ...demo, mixedMember: undefined },
    demo.districts.map(d => ({ districtId: d.id, votes: { 1: 100 } })), [1, 2]);
  assert(noRule.totalSeats === 0 && Object.keys(noRule.seatsByParty).length === 0,
    'missing mixedMember config should fail closed with zero seats');
  const noEligibleConfig = { ...demo, mixedMember: { totalSeats: 100, thresholdPercent: 50, thresholdConstituencyWins: 3 } };
  const noEligibleFirst = demo.districts.map((d, index) => ({
    districtId: d.id,
    votes: index < 2 ? { 1: 800, 2: 200 } : index < 4 ? { 2: 800, 1: 200 } : { 3: 800, 1: 200 },
  }));
  const noEligibleSecond = demo.districts.map(d => ({ districtId: d.id, votes: { 1: 3000, 2: 3000, 3: 2000, 4: 2000 } }));
  const noEligible = allocateDistrictSeats('mixed-member-pr', noEligibleConfig, noEligibleFirst, [1, 2, 3, 4], noEligibleSecond);
  assert(Object.values(noEligible.seatsByParty).reduce((sum, n) => sum + n, 0) === 0,
    'when no party clears threshold or 3 wins, no seats are awarded');
  assert(noEligible.districts.filter(d => d.winners.length === 0).length === 5,
    'no eligible party means all constituency winners are unseated');
}

// ---- Save round-trip and Atlas model for mixed-member results -------------
{
  const ids = [1, 2, 3];
  const votes = { 1: 45000, 2: 35000, 3: 20000 };
  const tallies = config.districts.map(d => ({ districtId: d.id, votes })); // party 1 wins every Wahlkreis: overhang
  const result = allocateDistrictSeats('mixed-member-pr', config, tallies, ids);
  assert(result.districts.some(d => d.firstVoteWinner !== undefined && d.winners.length === 0), 'save fixture should include an unseated winner');
  const vals = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
  const countryData = { vals, pop: 1000, scale: 1, headOfGovernmentTitle: 'Chancellor' };
  const candidate = (id, party) => ({
    id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
    ...(id === 1 ? { is_player: true } : {}),
  });
  const rawSave = {
    country: 'GERMANY', phase: 'results', totalPolls: 10, currentPoll: 10,
    countryData,
    candidates: [candidate(1, 'Alpha'), candidate(2, 'Beta'), candidate(3, 'Gamma')],
    playerCandidate: candidate(1, 'Alpha'),
    campaignType: 'parliamentary',
    electoralSystem: { mode: 'mixed-member-pr' },
    pollResults: [
      { candidate: { ...candidate(1, 'Alpha'), vals: [] }, votes: 450, percentage: 45, seats: result.seatsByParty['1'] ?? 0 },
      { candidate: { ...candidate(2, 'Beta'), vals: [] }, votes: 350, percentage: 35, seats: result.seatsByParty['2'] ?? 0 },
      { candidate: { ...candidate(3, 'Gamma'), vals: [] }, votes: 200, percentage: 20, seats: result.seatsByParty['3'] ?? 0 },
    ],
    initialPollResults: { Alpha: 45, Beta: 35, Gamma: 20 },
    previousPollResults: { Alpha: 45, Beta: 35, Gamma: 20 },
    districtResults: result,
  };
  const normalized = normalizeGameState(rawSave);
  assert(normalized, 'valid GERMANY mixed-member save should normalize');
  assert(normalized.electoralSystem?.mode === 'mixed-member-pr', 'mixed-member-pr mode must survive save normalization');
  const saved = normalized.districtResults;
  assert(saved?.mode === 'mixed-member-pr' && saved.totalSeats === 630 && saved.districts.length === 299 && saved.groups.length === 16,
    'mixed-member district results should round-trip 299 districts, 16 Land groups and 630 seats');
  assert(Object.values(saved.seatsByParty).reduce((sum, n) => sum + n, 0) === 630, 'normalized seats should total 630');
  const unseatedBefore = result.districts.filter(d => d.firstVoteWinner !== undefined && d.winners.length === 0).length;
  const unseatedAfter = saved.districts.filter(d => d.firstVoteWinner !== undefined && d.winners.length === 0).length;
  assert(unseatedBefore === unseatedAfter && unseatedAfter > 0, 'firstVoteWinner/seat coverage should survive save round-trip');
  assert(saved.districts.every(d => d.secondVotes && Object.keys(d.secondVotes).length === 3), 'secondVotes should survive save round-trip');
  assert(saved.groups.every(g => g.constituencySeats && g.listSeats), 'Land direct/list breakdown should survive save round-trip');
  assert(saved.listSeatsByParty && saved.constituencySeatsByParty, 'top-level list/direct seat totals should survive save round-trip');

  // Corrupt saves are rejected.
  const badTotal = structuredClone(rawSave);
  badTotal.districtResults = { ...result, totalSeats: 629 };
  assert(normalizeGameState(badTotal)?.districtResults === undefined, 'wrong fixed chamber size must drop mixed-member results');
  const badFirst = structuredClone(rawSave);
  badFirst.districtResults.districts[0] = { ...badFirst.districtResults.districts[0], firstVoteWinner: '1' };
  assert(normalizeGameState(badFirst)?.districtResults === undefined, 'non-numeric firstVoteWinner must be rejected');
  const badSeats = structuredClone(rawSave);
  badSeats.districtResults = { ...result, seatsByParty: { ...result.seatsByParty, '1': (result.seatsByParty['1'] ?? 0) + 1 } };
  assert(normalizeGameState(badSeats)?.districtResults === undefined, 'inflated party seat total must be rejected');
  const badGroups = structuredClone(rawSave);
  badGroups.districtResults.groups = result.groups.slice(1);
  assert(normalizeGameState(badGroups)?.districtResults === undefined, 'missing Land group result must be rejected');

  // Atlas model must understand mixed-member geography and orphaned seats.
  const model = buildAtlasModel(normalized);
  assert(model, 'Atlas model should build for normalized mixed-member state');
  assert(model.mixedMember === true && model.isFptp === false && model.nationalList === false, 'Atlas mode flags mismatch');
  assert(model.totalSeats === 630 && model.majoritySeats === 316, 'Atlas majority should be 316 of 630');
  assert(model.unitWords.district.one === 'Wahlkreis' && model.unitWords.region.one === 'Land', 'Atlas unit words should be German');
  assert(model.levels.includes('district') && model.levels.includes('region'), 'Atlas should expose Wahlkreis and Land levels');
  const orphan = model.districts.find(d => d.hasResult && d.firstVoteWinnerId && !d.winnerId);
  assert(orphan, 'Atlas should expose an unseated first-vote winner as firstVoteWinnerId with no winnerId');
  const seated = model.districts.find(d => d.hasResult && d.winnerId);
  assert(seated && seated.firstVoteWinnerId === seated.winnerId, 'seated Wahlkreis winner should expose matching firstVoteWinnerId');
}

console.log('Germany district verification');
console.log(\`  \${config.districts.length} Wahlkreise · \${config.groups.length} Länder · \${config.mixedMember.totalSeats} seats · \${config.mixedMember.thresholdPercent}% / \${config.mixedMember.thresholdConstituencyWins}-win threshold\`);
console.log('  Real 299-Wahlkreis uniform fixture: 630 seats, Sainte-Laguë totals, excess direct winners unseated');
console.log('  Thresholds: exact 5% eligible, 2 direct wins below 5% excluded/unseated, 3 direct wins eligible');
console.log('  Overhang removed by Land entitlement and first-vote-share ranking; split-ticket Land lists checked');
console.log('  Empty/malformed inputs fail closed; 630-seat save round-trip and Atlas mixed-member model checked');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'germany-districts-'));
try {
  const entry = path.join(tempDir, 'verify-germany-districts.ts');
  const bundle = path.join(tempDir, 'verify-germany-districts.mjs');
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
