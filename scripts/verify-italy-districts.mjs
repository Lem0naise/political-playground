#!/usr/bin/env node
// Deterministic verification for the ITALY Chamber map and the
// Law 180/2026 allocation rules (threshold, Hare largest remainder, bonus, cap).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Italy district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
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
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import { buildSittingParliament } from ${JSON.stringify(path.join(root, 'src/lib/electionHistory.ts'))};
import { normalizeGameState } from ${JSON.stringify(path.join(root, 'src/lib/saveManager.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const EXPECTED_BLOCS = [
  'conservative_sovereigntists', 'urban_progressivists', 'southern_populists',
  'moderate_pro_business', 'radical_greens_left',
];
const EXPECTED_GROUPS = {
  italia: 384, 'valle-d-aosta': 1, 'trentino-alto-adige': 7, 'estero-europa': 3, 'estero-resto': 5,
};
const IDS = [1, 2, 3, 4, 5, 6];

const config = getCountryDistricts('ITALY');
assert(config, 'ITALY is missing from src/data/districts.json');
assert(config.mapKind === 'admin', 'Italian regional map should be marked admin (not official constituencies)');
assert(config.districts.length === 22, \`expected 20 regions + 2 overseas tiles, found \${config.districts.length}\`);
assert(config.groups.length === 5, \`expected 5 seat groups, found \${config.groups.length}\`);
assert(config.nationalList === true, 'Italy must declare nationalList for its nationwide Chamber allocation');

let totalSeats = 0;
for (const group of config.groups) {
  assert(EXPECTED_GROUPS[group.id] === group.seats,
    \`\${group.id}: expected \${EXPECTED_GROUPS[group.id]} seats, found \${group.seats}\`);
  assert(group.allocation === 'hare-largest-remainder', \`\${group.id} should use Hare largest remainder\`);
  assert(group.integerQuota === true, \`\${group.id} should use the law's integer Hare quotient\`);
  totalSeats += group.seats;
}
assert(totalSeats === 400, \`expected 400 Chamber seats, found \${totalSeats}\`);

const ordinary = config.groups.find(group => group.id === 'italia');
assert(ordinary.threshold === 3, 'ordinary group must apply the 3% list threshold');
assert(ordinary.majorityBonus && ordinary.majorityBonus.thresholdPct === 42
  && ordinary.majorityBonus.seats === 70 && ordinary.majorityBonus.capSeats === 220,
  'majority bonus should be 70 seats at 42% capped at 220');
assert(ordinary.thresholdVoteGroupIds?.length === 5, 'threshold must be measured across all national groups');
assert(ordinary.majorityBonus.voteGroupIds?.length === 5, 'bonus ranking must use all national groups');
assert(ordinary.majorityBonus.capGroupIds?.length === 3
  && !ordinary.majorityBonus.capGroupIds.includes('estero-europa')
  && !ordinary.majorityBonus.capGroupIds.includes('estero-resto'),
  '220 cap includes special regions but excludes overseas seats');
const taa = config.groups.find(group => group.id === 'trentino-alto-adige');
assert(taa.threshold === 3, 'Trentino-Alto Adige should apply the national 3% threshold');
assert(taa.thresholdVoteGroupIds?.length === 5, 'TAA threshold must be measured across all national groups');
assert(taa.thresholdException?.regionalGroupId === 'trentino-alto-adige'
  && taa.thresholdException?.thresholdPercent === 20
  && taa.thresholdException?.regionalOnly !== false,
  'TAA should exempt regional-only lists reaching 20% in the region');

assert(availableElectionModes('ITALY').includes('district-pr'), 'Chamber proportional mode is not offered');
assert(availableElectionModes('ITALY').includes('national-pr'), 'national vote mode is not offered');
assert(availableElectionModes('ITALY')[0] === 'district-pr', 'Chamber proportional should be the first (default) mode');
assert(isNationalListMode('ITALY', 'district-pr'), 'Italy should be treated as a national-list mode');
assert(districtSeatCount('ITALY', 'district-pr') === 400, 'districtSeatCount should be 400');
assert(/Law 180\\/2026/.test(electionModeLabel('ITALY', 'district-pr')), 'mode label should cite Law 180/2026');
assert(/Hare/.test(electionModeDescription('ITALY', 'district-pr')), 'mode description should mention Hare quota');
assert(/42%/.test(electionModeDescription('ITALY', 'district-pr')), 'mode description should mention the 42% bonus');
assert(/220/.test(electionModeDescription('ITALY', 'district-pr')), 'mode description should mention the 220 cap');
assert(/400/.test(modeSummary('ITALY', 'district-pr')), 'mode summary should mention 400 seats');

const districtIds = new Set();
const covered = new Set();
for (const district of config.districts) {
  assert(!districtIds.has(district.id), \`duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(typeof district.name === 'string' && district.name.length > 0, \`\${district.id} has no name\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(district.label[0] >= 0 && district.label[0] <= 1000 && district.label[1] >= 0 && district.label[1] <= 700,
    \`\${district.id} label is outside the 1000x700 map box\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    \`\${district.id} has no closed SVG path\`);
  assert(district.weight > 0, \`\${district.id} has no population weight\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 0.001, \`\${district.id} bloc shares sum to \${total}\`);
  for (const bloc of Object.keys(district.blocs ?? {})) {
    assert(EXPECTED_BLOCS.includes(bloc), \`\${district.id} uses unknown bloc \${bloc}\`);
  }
  const numbers = district.path.match(/-?\\d+(?:\\.\\d+)?/g)?.map(Number) ?? [];
  assert(numbers.length > 2 && numbers.every(Number.isFinite), \`\${district.id} path has invalid coordinates\`);
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      \`\${district.id} path is outside the 1000x700 map box\`);
  }
  assert(district.label.length === 2, \`\${district.id} label malformed\`);
}
for (const group of config.groups) {
  assert(Array.isArray(group.districtIds) && group.districtIds.length > 0, \`\${group.id} has no districts\`);
  for (const id of group.districtIds) {
    assert(districtIds.has(id), \`\${group.id} references unknown district \${id}\`);
    assert(!covered.has(id), \`district \${id} belongs to multiple groups\`);
    covered.add(id);
  }
}
assert(covered.size === config.districts.length, 'every Italian district must belong to exactly one seat group');
assert(ordinary.districtIds.length === 18
  && !ordinary.districtIds.includes('aosta-valley')
  && !ordinary.districtIds.includes('trentino-alto-adige'),
  'ordinary national pool must cover the 18 non-special regions');
assert(config.groups.find(group => group.id === 'valle-d-aosta').districtIds.join() === 'aosta-valley',
  'Aosta Valley must be a separate single-seat group');
assert(config.groups.find(group => group.id === 'trentino-alto-adige').districtIds.join() === 'trentino-alto-adige',
  'Trentino-Alto Adige must be a separate 7-seat group');
assert(config.groups.find(group => group.id === 'estero-europa').districtIds.join() === 'overseas-europe',
  'overseas Europe must be a separate 3-seat group');
assert(config.groups.find(group => group.id === 'estero-resto').districtIds.join() === 'overseas-rest-of-world',
  'overseas Rest of World must be a separate 5-seat group');

// North must be at the top in SVG coordinates (lower y means further north).
const labels = new Map(config.districts.map(district => [district.id, district.label]));
assert(labels.get('trentino-alto-adige')[1] < labels.get('sicily')[1], 'Italy map is upside down: Trentino-Alto Adige should be above Sicily');
assert(labels.get('lombardy')[1] < labels.get('lazio')[1], 'Italy map is upside down: Lombardy should be above Lazio');
assert(labels.get('veneto')[1] < labels.get('calabria')[1], 'Italy map is upside down: Veneto should be above Calabria');
assert(labels.get('piedmont')[1] < labels.get('campania')[1], 'Italy map is upside down: Piedmont should be above Campania');
assert(labels.get('aosta-valley')[1] < labels.get('sardinia')[1], 'Italy map is upside down: Aosta Valley should be above Sardinia');
assert(labels.get('overseas-europe')[1] < labels.get('overseas-rest-of-world')[1], 'overseas inset tiles should be stacked');

// Independent reference for Italy's integer-quotient Hare largest remainder.
function referenceHare(votes, ids, seats, integerQuota = true) {
  const eligible = ids.filter(id => (votes[String(id)] ?? 0) > 0);
  if (seats <= 0 || eligible.length === 0) return Object.fromEntries(ids.map(id => [String(id), 0]));
  const total = eligible.reduce((sum, id) => sum + (votes[String(id)] ?? 0), 0);
  if (total <= 0) return Object.fromEntries(ids.map(id => [String(id), 0]));
  const exactQuota = total / seats;
  const floorQuota = Math.floor(exactQuota + 1e-9);
  const build = (quota) => {
    const allocation = Object.fromEntries(ids.map(id => [String(id), 0]));
    const rows = eligible.map(id => {
      const value = votes[String(id)] ?? 0;
      const exact = value / quota;
      const base = Math.min(seats, Math.floor(exact + 1e-9));
      allocation[String(id)] = base;
      return { id, base, remainder: exact - base, votes: value };
    });
    return { allocation, rows, assigned: rows.reduce((sum, row) => sum + row.base, 0) };
  };
  let quota = integerQuota && floorQuota > 0 ? floorQuota : exactQuota;
  let built = build(quota);
  if (built.assigned > seats && quota !== exactQuota) {
    quota = exactQuota;
    built = build(quota);
  }
  const allocation = built.allocation;
  const rows = built.rows;
  let remaining = seats - built.assigned;
  rows.sort((a, b) => b.remainder - a.remainder || b.votes - a.votes || a.id - b.id);
  let index = 0;
  while (remaining > 0) {
    const row = rows[index % rows.length];
    allocation[String(row.id)] += 1;
    remaining -= 1;
    index += 1;
  }
  return allocation;
}

// Build district tallies from one share vector per group. Shares sum to 100.
// Scale to 100_000 votes per district so the law's integer quota behaves as in
// a real election (quotient > seat count) rather than hitting the tiny-tally guard.
function makeTallies(groupShares, ids = IDS) {
  return config.groups.flatMap(group => group.districtIds.map(districtId => ({
    districtId,
    votes: Object.fromEntries(ids.map((id, index) => [String(id), (groupShares[group.id][index] ?? 0) * 10_000])),
  })));
}

function sumGroupVotes(tallies, group, ids = IDS) {
  const districtIds = new Set(group.districtIds);
  const votes = Object.fromEntries(ids.map(id => [String(id), 0]));
  for (const tally of tallies) {
    if (!districtIds.has(tally.districtId)) continue;
    for (const id of ids) votes[String(id)] += tally.votes[String(id)] ?? 0;
  }
  return votes;
}

function splitGroupResult(result, groupId) {
  return result.groups.find(group => group.groupId === groupId);
}

// 1. No bonus, 3% threshold excludes party 6; Hare allocates all five groups.
const noBonusShares = {
  italia: [40, 25, 15, 8, 10, 2],
  'valle-d-aosta': [50, 30, 20, 0, 0, 0],
  'trentino-alto-adige': [35, 25, 15, 10, 10, 5],
  'estero-europa': [30, 25, 20, 10, 10, 5],
  'estero-resto': [25, 25, 20, 10, 10, 10],
};
const noBonusTallies = makeTallies(noBonusShares);
const noBonus = allocateDistrictSeats('district-pr', config, noBonusTallies, IDS);
assert(noBonus.totalSeats === 400, 'no-bonus result must total 400 seats');
assert(noBonus.groups.length === 5, 'no-bonus result must contain 5 group allocations');
const noBonusSeatSum = Object.values(noBonus.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(noBonusSeatSum === 400, \`no-bonus seatsByParty must sum to 400, got \${noBonusSeatSum}\`);

const allVotes = Object.fromEntries(IDS.map(id => [String(id), 0]));
for (const group of config.groups) {
  const votes = sumGroupVotes(noBonusTallies, group);
  for (const id of IDS) allVotes[String(id)] += votes[String(id)];
}
const allTotal = IDS.reduce((sum, id) => sum + allVotes[String(id)], 0);
const qualified = IDS.filter(id => allVotes[String(id)] / allTotal * 100 >= 3 - 1e-9);
assert(qualified.join() === '1,2,3,4,5', \`expected parties 1-5 to qualify and 6 to miss 3%, got \${qualified}\`);
const ordinaryVotes = sumGroupVotes(noBonusTallies, ordinary);
const expectedNoBonusOrdinary = referenceHare(ordinaryVotes, qualified, 384);
for (const id of IDS) {
  const actual = splitGroupResult(noBonus, 'italia').seats[String(id)] ?? 0;
  const expected = expectedNoBonusOrdinary[String(id)] ?? 0;
  assert(actual === expected, \`no-bonus ordinary party \${id}: expected \${expected}, found \${actual}\`);
}
assert((splitGroupResult(noBonus, 'italia').seats['6'] ?? 0) === 0, 'party below 3% must win no ordinary seats');
assert(noBonus.seatsByParty['6'] === undefined || noBonus.seatsByParty['6'] === 0, 'party below 3% must win no seats at all');
assert((splitGroupResult(noBonus, 'trentino-alto-adige').seats['6'] ?? 0) === 0,
  'a list below 3% nationally should win no Trentino-Alto Adige seats without the 20% exception');
for (const group of config.groups.filter(entry => entry.id !== 'italia')) {
  const groupIds = group.id === 'trentino-alto-adige' ? qualified : IDS;
  const votes = sumGroupVotes(noBonusTallies, group);
  const expected = referenceHare(votes, groupIds, group.seats);
  const actual = splitGroupResult(noBonus, group.id).seats;
  for (const id of IDS) {
    assert((actual[String(id)] ?? 0) === (expected[String(id)] ?? 0),
      \`\${group.id} party \${id}: expected \${expected[String(id)] ?? 0}, found \${actual[String(id)] ?? 0}\`);
  }
}

// 2. Votes in special regions and overseas count toward the national threshold.
// Party 6 has only 2.5% of ordinary votes but 30% in both overseas constituencies.
const thresholdShares = {
  italia: [38, 24, 16, 10, 9.5, 2.5],
  'valle-d-aosta': [40, 30, 20, 10, 0, 0],
  'trentino-alto-adige': [35, 25, 15, 10, 10, 5],
  'estero-europa': [25, 15, 10, 10, 10, 30],
  'estero-resto': [25, 15, 10, 10, 10, 30],
};
const thresholdTallies = makeTallies(thresholdShares);
const thresholdResult = allocateDistrictSeats('district-pr', config, thresholdTallies, IDS);
const thresholdVotes = Object.fromEntries(IDS.map(id => [String(id), 0]));
for (const group of config.groups) {
  const votes = sumGroupVotes(thresholdTallies, group);
  for (const id of IDS) thresholdVotes[String(id)] += votes[String(id)];
}
const thresholdTotal = IDS.reduce((sum, id) => sum + thresholdVotes[String(id)], 0);
const party6Share = thresholdVotes['6'] / thresholdTotal * 100;
assert(party6Share >= 3 && party6Share < 6, \`party 6 national share fixture expected 3-6%, got \${party6Share}\`);
assert((splitGroupResult(thresholdResult, 'italia').seats['6'] ?? 0) > 0,
  'a list at 3% nationally (boosted by special-region/overseas votes) should win ordinary seats');

// 3. Bonus at 42%: 70 bonus seats, ordinary pool becomes 314; party 6 exactly 3% qualifies.
const bonusShares = {
  italia: [43, 25, 15, 10, 4, 3],
  'valle-d-aosta': [43, 25, 15, 10, 4, 3],
  'trentino-alto-adige': [43, 25, 15, 10, 4, 3],
  'estero-europa': [43, 25, 15, 10, 4, 3],
  'estero-resto': [43, 25, 15, 10, 4, 3],
};
const bonusTallies = makeTallies(bonusShares);
const bonusResult = allocateDistrictSeats('district-pr', config, bonusTallies, IDS);
assert(bonusResult.totalSeats === 400, 'bonus result must total 400 seats');
assert(Object.values(bonusResult.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 400,
  'bonus seatsByParty must sum to 400');
const bonusOrdinaryVotes = sumGroupVotes(bonusTallies, ordinary);
const bonusProportional = referenceHare(bonusOrdinaryVotes, IDS, 314);
assert((splitGroupResult(bonusResult, 'italia').seats['1'] ?? 0) === (bonusProportional['1'] ?? 0) + 70,
  'leading list at 43% should get 70 bonus seats on top of its 314-seat Hare share');
for (const id of IDS.slice(1)) {
  assert((splitGroupResult(bonusResult, 'italia').seats[String(id)] ?? 0) === (bonusProportional[String(id)] ?? 0),
    \`bonus fixture party \${id} should have only its 314-pool share\`);
}
assert((splitGroupResult(bonusResult, 'italia').seats['6'] ?? 0) === (bonusProportional['6'] ?? 0),
  'a list exactly at 3% must be admitted');
for (const group of config.groups.filter(entry => entry.id !== 'italia')) {
  const votes = sumGroupVotes(bonusTallies, group);
  const expected = referenceHare(votes, IDS, group.seats);
  const actual = splitGroupResult(bonusResult, group.id).seats;
  for (const id of IDS) {
    assert((actual[String(id)] ?? 0) === (expected[String(id)] ?? 0),
      \`bonus \${group.id} party \${id}: expected \${expected[String(id)] ?? 0}, found \${actual[String(id)] ?? 0}\`);
  }
}
// The 43% winner stays below the 220 domestic cap in this fixture.
const bonusSpecialSeats = config.groups
  .filter(group => group.id === 'valle-d-aosta' || group.id === 'trentino-alto-adige')
  .reduce((sum, group) => sum + (splitGroupResult(bonusResult, group.id).seats['1'] ?? 0), 0);
assert((splitGroupResult(bonusResult, 'italia').seats['1'] ?? 0) + bonusSpecialSeats <= 220,
  '43% bonus fixture should not hit the 220 cap');
assert((splitGroupResult(bonusResult, 'italia').seats['1'] ?? 0) === (bonusProportional['1'] ?? 0) + 70,
  'uncapped bonus fixture must keep all 70 bonus seats');

// 4. Boundary just below 42%: no bonus.
const belowShares = {
  italia: [41.9, 26.1, 15, 10, 4, 3],
  'valle-d-aosta': [41.9, 26.1, 15, 10, 4, 3],
  'trentino-alto-adige': [41.9, 26.1, 15, 10, 4, 3],
  'estero-europa': [41.9, 26.1, 15, 10, 4, 3],
  'estero-resto': [41.9, 26.1, 15, 10, 4, 3],
};
const belowResult = allocateDistrictSeats('district-pr', config, makeTallies(belowShares), IDS);
const belowOrdinaryVotes = sumGroupVotes(makeTallies(belowShares), ordinary);
const belowExpected = referenceHare(belowOrdinaryVotes, IDS, 384);
for (const id of IDS) {
  assert((splitGroupResult(belowResult, 'italia').seats[String(id)] ?? 0) === (belowExpected[String(id)] ?? 0),
    \`below-42% fixture party \${id} should use the full 384-seat Hare pool\`);
}

// 5. Cap fixture: leading list at 55% exceeds 220 domestic seats after bonus.
// Its domestic total is capped at 220 (including VdA/TAA seats); overseas seats
// are excluded from the cap and can push the overall total above 220.
const capShares = {
  italia: [55, 20, 10, 8, 4, 3],
  'valle-d-aosta': [55, 20, 10, 8, 4, 3],
  'trentino-alto-adige': [55, 20, 10, 8, 4, 3],
  'estero-europa': [55, 20, 10, 8, 4, 3],
  'estero-resto': [55, 20, 10, 8, 4, 3],
};
const capTallies = makeTallies(capShares);
const capResult = allocateDistrictSeats('district-pr', config, capTallies, IDS);
assert(capResult.totalSeats === 400, 'cap result must total 400 seats');
assert(Object.values(capResult.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 400,
  'cap seatsByParty must sum to 400');
const capVda = splitGroupResult(capResult, 'valle-d-aosta').seats['1'] ?? 0;
const capTaa = splitGroupResult(capResult, 'trentino-alto-adige').seats['1'] ?? 0;
const capOrdinary = splitGroupResult(capResult, 'italia').seats['1'] ?? 0;
const capEurope = splitGroupResult(capResult, 'estero-europa').seats['1'] ?? 0;
const capRest = splitGroupResult(capResult, 'estero-resto').seats['1'] ?? 0;
assert(capOrdinary + capVda + capTaa === 220,
  \`bonus winner should be capped at 220 domestic seats, got \${capOrdinary + capVda + capTaa}\`);
assert(capOrdinary === 220 - capVda - capTaa,
  'cap should reduce the ordinary-group allocation after counting special-region seats');
assert(capEurope > 0 && capRest > 0, 'overseas seats should still be allocated separately to the winner');
assert(capOrdinary + capVda + capTaa + capEurope + capRest > 220,
  'the overseas seats are excluded from the 220 cap');
const capOthersOrdinary = IDS.slice(1).reduce(
  (sum, id) => sum + (splitGroupResult(capResult, 'italia').seats[String(id)] ?? 0), 0);
assert(capOthersOrdinary === 384 - capOrdinary,
  \`cap fixture other ordinary seats should total \${384 - capOrdinary}, got \${capOthersOrdinary}\`);
const capOrdinaryVotes = sumGroupVotes(capTallies, ordinary);
const capExpectedOthers = referenceHare(capOrdinaryVotes, IDS.slice(1), 384 - capOrdinary);
for (const id of IDS.slice(1)) {
  const seats = splitGroupResult(capResult, 'italia').seats[String(id)] ?? 0;
  assert(Number.isInteger(seats) && seats >= 0, \`invalid cap redistributed seat count \${seats}\`);
  assert(seats === (capExpectedOthers[String(id)] ?? 0),
    \`cap fixture other party \${id}: expected \${capExpectedOthers[String(id)] ?? 0}, found \${seats}\`);
}

// 6. Empty ballot guard: zero tallies allocate no seats while reporting 400 total.
const empty = allocateDistrictSeats('district-pr', config, config.districts.map(district => ({
  districtId: district.id, votes: {},
})), IDS);
assert(empty.totalSeats === 400, 'zero-vote allocation should still report the 400-seat chamber');
assert(Object.values(empty.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 0,
  'zero-vote allocation must award no seats');

// 7. Trentino-Alto Adige threshold and 20% regional-only exception.
// Party 6 runs only in TAA with 25% there (~1.1% nationally) and is admitted by
// the 20% exception; party 7 is also TAA-only but has only 10%, so misses both
// the 3% national threshold and the 20% exception.
const IDS7 = [1, 2, 3, 4, 5, 6, 7];
const regionalShares = {
  italia: [40, 25, 15, 10, 10, 0, 0],
  'valle-d-aosta': [40, 25, 15, 10, 10, 0, 0],
  'trentino-alto-adige': [25, 15, 10, 5, 10, 25, 10],
  'estero-europa': [40, 25, 15, 10, 10, 0, 0],
  'estero-resto': [40, 25, 15, 10, 10, 0, 0],
};
const regionalTallies = makeTallies(regionalShares, IDS7);
const regionalResult = allocateDistrictSeats('district-pr', config, regionalTallies, IDS7);
const regionalNational = Object.fromEntries(IDS7.map(id => [String(id), 0]));
let regionalNationalTotal = 0;
for (const group of config.groups) {
  const votes = sumGroupVotes(regionalTallies, group, IDS7);
  for (const id of IDS7) {
    regionalNational[String(id)] += votes[String(id)];
    regionalNationalTotal += votes[String(id)];
  }
}
assert(regionalNational['6'] / regionalNationalTotal * 100 < 3
  && regionalNational['7'] / regionalNationalTotal * 100 < 3,
  'TAA-only minority fixtures should be below the 3% national threshold');
const regionalTaaVotes = sumGroupVotes(regionalTallies, taa, IDS7);
const regionalExpected = referenceHare(regionalTaaVotes, [1, 2, 3, 4, 5, 6], 7);
const regionalTaa = splitGroupResult(regionalResult, 'trentino-alto-adige');
assert((regionalTaa.seats['6'] ?? 0) > 0,
  'TAA-only list at 25% should qualify through the 20% regional exception');
assert((regionalTaa.seats['7'] ?? 0) === 0,
  'TAA-only list at 10% should miss both the national and regional thresholds');
for (const id of [1, 2, 3, 4, 5, 6]) {
  assert((regionalTaa.seats[String(id)] ?? 0) === (regionalExpected[String(id)] ?? 0),
    \`TAA exception fixture party \${id}: expected \${regionalExpected[String(id)] ?? 0}, found \${regionalTaa.seats[String(id)] ?? 0}\`);
}
assert(Object.values(regionalResult.seatsByParty).reduce((sum, seats) => sum + seats, 0) === 400,
  'TAA exception fixture must still fill all 400 seats');

// Outside any vote makes the list no longer regional-only (unless configured otherwise).
const outsideTallies = structuredClone(regionalTallies);
for (const tally of outsideTallies) {
  if (tally.districtId === 'piedmont') tally.votes['6'] = 1;
}
assert((allocateDistrictSeats('district-pr', config, outsideTallies, IDS7)
  .groups.find(group => group.groupId === 'trentino-alto-adige').seats['6'] ?? 0) === 0,
  'a list with a vote outside TAA should not use the regional-only exception');
const nonRegionalOnlyConfig = structuredClone(config);
const nonRegionalOnlyTaa = nonRegionalOnlyConfig.groups.find(group => group.id === 'trentino-alto-adige');
nonRegionalOnlyTaa.thresholdException = { ...nonRegionalOnlyTaa.thresholdException, regionalOnly: false };
assert((allocateDistrictSeats('district-pr', nonRegionalOnlyConfig, outsideTallies, IDS7)
  .groups.find(group => group.groupId === 'trentino-alto-adige').seats['6'] ?? 0) > 0,
  'regionalOnly: false should permit the exception despite outside votes');

// 8. Integer Hare quotient changes allocation where exact quota would not.
// Votes 276/172/286 for 7 seats: floor(734/7) = 104 gives [3,1,3];
// exact quota 104.857 gives [2,2,3].
const miniConfig = {
  mapKind: 'admin',
  modes: ['district-pr'],
  districts: [{
    id: 'd', name: 'District', weight: 1, blocs: { a: 1 },
    path: 'M0 0L10 0L10 10Z', label: [5, 5],
  }],
  groups: [{ id: 'g', name: 'Group', districtIds: ['d'], seats: 7, allocation: 'hare-largest-remainder', integerQuota: true }],
};
const miniTallies = [{ districtId: 'd', votes: { '1': 276, '2': 172, '3': 286 } }];
const integerResult = allocateDistrictSeats('district-pr', miniConfig, miniTallies, [1, 2, 3]);
assert(JSON.stringify(integerResult.groups[0].seats) === JSON.stringify({ 1: 3, 2: 1, 3: 3 }),
  \`integer quota fixture expected {1:3,2:1,3:3}, got \${JSON.stringify(integerResult.groups[0].seats)}\`);
const exactConfig = { ...miniConfig, groups: [{ ...miniConfig.groups[0], integerQuota: false }] };
const exactResult = allocateDistrictSeats('district-pr', exactConfig, miniTallies, [1, 2, 3]);
assert(JSON.stringify(exactResult.groups[0].seats) === JSON.stringify({ 1: 2, 2: 2, 3: 3 }),
  \`exact quota control expected {1:2,2:2,3:3}, got \${JSON.stringify(exactResult.groups[0].seats)}\`);

// 9. Mandate helpers and Parliament baseline use seat shares.
const pollResults = IDS
  .filter(id => (bonusResult.seatsByParty[String(id)] ?? 0) > 0)
  .map(id => ({
    candidate: { id, party: \`Party \${id}\`, name: \`Leader \${id}\`, colour: '#334455', vals: [] },
    votes: 1000 - id * 10,
    percentage: 100 / 6,
    seats: bonusResult.seatsByParty[String(id)] ?? 0,
  }));
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, share) => sum + share, 0) - 100) < 0.001,
  'mandateScores should sum to 100% across seat-winning parties');
const topParty = sortResultsByMandate(pollResults)[0].candidate.party;
const topShare = mandateShareForParties(pollResults, [topParty]);
assert(topShare === scores[topParty], 'mandateShareForParties should match the seat share');
assert(topShare > 50, 'bonus fixture winner should have a seat majority');
const sitting = buildSittingParliament('district-pr', pollResults, bonusResult);
assert(sitting?.totalSeats === 400, 'sitting parliament should record all 400 Chamber seats');
assert(sitting?.mode === 'district-pr', 'sitting parliament mode should survive for Italy');

// 10. Save normalization accepts the Italy result shape (5 groups, 22 districts, 400 seats).
const candidate = (id, party, extra = {}) => ({
  id, party, name: party + ' leader', colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0], ...extra,
});
const rawSave = {
  country: 'ITALY', phase: 'campaign', totalPolls: 10, currentPoll: 3,
  countryData: {
    vals: { prog_cons: 35, nat_glob: -30, env_eco: 25, soc_cap: 10, pac_mil: -10, auth_ana: -5, rel_sec: -25 },
    pop: 59110, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
  },
  candidates: [candidate(1, 'Party 1', { is_player: true }), candidate(2, 'Party 2')],
  playerCandidate: candidate(1, 'Party 1', { is_player: true }),
  campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: config.districts.map(district => ({
      districtId: district.id,
      votes: { '1': 100, '2': 50 },
      winners: [1],
      seats: {},
      squeezed: [],
      race: [],
    })),
    groups: bonusResult.groups,
    seatsByParty: bonusResult.seatsByParty,
    totalSeats: 400,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Italy district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Italy mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 400, 'Italy 400-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 22, 'Italy 22-district result should survive');
assert(normalized.districtResults?.groups.length === 5, 'Italy 5-group result should survive');
const badParties = structuredClone(rawSave);
badParties.districtResults.seatsByParty = { 1: 399 };
assert(normalizeGameState(badParties)?.districtResults === undefined,
  'Italy result with inconsistent party seat total must be dropped');
const badGroup = structuredClone(rawSave);
badGroup.districtResults.groups = badGroup.districtResults.groups.map(group =>
  group.groupId === 'italia' ? { ...group, seats: { ...group.seats, 1: 1 } } : group);
assert(normalizeGameState(badGroup)?.districtResults === undefined,
  'Italy result with an inconsistent group seat total must be dropped');

console.log('Italy district verification');
console.log(\`  \${config.districts.length} districts (20 regions + 2 overseas tiles) · \${config.groups.length} groups · \${totalSeats} seats\`);
console.log('  Law 180/2026: 3% threshold · integer Hare quotient · 42% / 70-seat bonus · 220 cap · TAA 20% minority exception');
console.log('  Fixtures: no-bonus threshold, cross-group threshold, 43% bonus, 41.9% no-bonus, 55% cap, TAA exception, integer quota, zero ballots');
console.log('  Save normalization and mandate helpers passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'italy-districts-'));
try {
  const entry = path.join(tempDir, 'verify-italy-districts.ts');
  const bundle = path.join(tempDir, 'verify-italy-districts.mjs');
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
