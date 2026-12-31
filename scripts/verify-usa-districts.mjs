#!/usr/bin/env node
// Deterministic verification for the USA base layer (538-EV Electoral College),
// the 100-seat Senate layer (50 states x 2 seats) and the 435-district House layer.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`USA district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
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
  isNationalListMode,
  modeSummary,
} from ${JSON.stringify(path.join(root, 'src/lib/districts.ts'))};
import {
  buildAtlasModel,
  unitWordsForCountry,
} from ${JSON.stringify(path.join(root, 'src/lib/resultsAtlas.ts'))};
import { shortElectionModeLabel } from ${JSON.stringify(path.join(root, 'src/lib/countryMetadata.ts'))};
import {
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  generateVotingData,
  resetEngineState,
} from ${JSON.stringify(path.join(root, 'src/lib/gameEngine.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 2020 Census apportionment (435 voting seats; DC and territories excluded).
const APPORTIONMENT_2020 = {
  Alabama: 7, Alaska: 1, Arizona: 9, Arkansas: 4, California: 52, Colorado: 8,
  Connecticut: 5, Delaware: 1, Florida: 28, Georgia: 14, Hawaii: 2, Idaho: 2,
  Illinois: 17, Indiana: 9, Iowa: 4, Kansas: 4, Kentucky: 6, Louisiana: 6,
  Maine: 2, Maryland: 8, Massachusetts: 9, Michigan: 13, Minnesota: 8,
  Mississippi: 4, Missouri: 8, Montana: 2, Nebraska: 3, Nevada: 4,
  'New Hampshire': 2, 'New Jersey': 12, 'New Mexico': 3, 'New York': 26,
  'North Carolina': 14, 'North Dakota': 1, Ohio: 15, Oklahoma: 5, Oregon: 6,
  Pennsylvania: 17, 'Rhode Island': 2, 'South Carolina': 7, 'South Dakota': 1,
  Tennessee: 9, Texas: 38, Utah: 4, Vermont: 1, Virginia: 11, Washington: 10,
  'West Virginia': 2, Wisconsin: 8, Wyoming: 1,
};
const EXCLUDED = ['Puerto Rico', 'Guam', 'American Samoa', 'United States Virgin Islands', 'Northern Mariana Islands'];
const US_BLOC_IDS = [
  'progressive_urbanites', 'young_renters', 'college_suburbanites', 'suburban_centrists',
  'organised_labour', 'black_working_class', 'hispanic_working_class', 'rural_traditionalists',
  'evangelical_conservatives', 'maga_populists', 'mainline_business_republicans', 'libertarian_tech',
];

const config = getCountryDistricts('USA');
assert(config, 'USA is missing from src/data/districts.json');
const houseConfig = getCountryDistrictsForMode('USA', 'district-fptp');
const senateConfig = getCountryDistrictsForMode('USA', 'district-block');
assert(houseConfig && housesAreDifferent(config, houseConfig), 'USA House mode should use its own 435-district district-fptp layer');
assert(senateConfig && senateConfig !== config && senateConfig.districts.length === 50
  && senateConfig.districts.every(district => district.seats === 2),
  'USA Senate mode should use its dedicated 50-state, two-seats-each layer');
function housesAreDifferent(base, house) {
  return base !== house && house.districts.length === 435;
}

// ---- Base 51-unit layer: 50 states + DC for the 538-EV Electoral College ----
assert(config.districts.length === 51, \`expected 50 states + DC, found \${config.districts.length}\`);
assert(config.groups.length === 51, \`expected one seat group per state plus DC, found \${config.groups.length}\`);
assert(Object.keys(APPORTIONMENT_2020).length === 50, 'reference apportionment must cover 50 states');
assert(Object.values(APPORTIONMENT_2020).reduce((sum, seats) => sum + seats, 0) === 435, 'reference apportionment must sum to 435');
assert(config.presidentialUnitLabels?.one === 'state or federal district' && config.presidentialUnitLabels?.many === 'states and federal district',
  'USA presidential layer should include DC wording');
assert(unitWordsForCountry('USA', 'district-block').district.one === 'state',
  'Senate map should use state wording');

const stateIds = new Set();
for (const district of config.districts) {
  assert(!stateIds.has(district.id), \`duplicate state district id \${district.id}\`);
  stateIds.add(district.id);
  const isDc = district.name === 'District of Columbia';
  assert(isDc || district.name in APPORTIONMENT_2020, \`unexpected state district \${district.name}\`);
  assert(!EXCLUDED.includes(district.name), \`\${district.name} should not be a separate state district\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(typeof district.path === 'string' && district.path.length > 20, \`\${district.id} has no SVG path\`);
  assert(district.weight > 0, \`\${district.id} has no population weight\`);
  assert(Object.keys(district.blocs ?? {}).length === US_BLOC_IDS.length, \`\${district.id} should carry all 12 US blocs\`);
  assert(US_BLOC_IDS.every(id => Object.hasOwn(district.blocs ?? {}, id)), \`\${district.id} is missing a US bloc\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 1e-6, \`\${district.id} bloc shares sum to \${total}\`);
}
const stateGroupIds = new Set();
let stateSeats = 0;
for (const group of config.groups) {
  assert(!stateGroupIds.has(group.id), \`duplicate state group id \${group.id}\`);
  stateGroupIds.add(group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, \`group \${group.id} must map one state\`);
  assert(group.name in APPORTIONMENT_2020 || group.name === 'District of Columbia', \`unexpected state group \${group.name}\`);
  const expectedSeats = group.name === 'District of Columbia' ? 1 : APPORTIONMENT_2020[group.name];
  assert(group.seats === expectedSeats,
    \`\${group.name}: expected \${expectedSeats} House seats, found \${group.seats}\`);
  assert(group.allocation === undefined || group.allocation === 'sainte-lague', \`\${group.id} should use Sainte-Laguë\`);
  stateSeats += group.seats;
}
assert(stateSeats === 436, \`expected 435 House seats plus DC's 1 EV House seat on the base layer, found \${stateSeats}\`);
assert(config.districts.every(district => stateGroupIds.has(district.id)), 'every state district needs a state seat group');

// North must be at the top in SVG coordinates (lower y means further north).
const stateLabels = new Map(config.districts.map(district => [district.name, district.label]));
assert(stateLabels.get('Maine')[1] < stateLabels.get('Florida')[1], 'USA state map is upside down: Maine should be above Florida');
assert(stateLabels.get('Washington')[1] < stateLabels.get('California')[1], 'USA state map is upside down: Washington should be above California');
assert(stateLabels.get('Minnesota')[1] < stateLabels.get('Texas')[1], 'USA state map is upside down: Minnesota should be above Texas');

// ---- 435-district House layer ----
assert(houseConfig, 'USA House mode layer is missing');
assert(houseConfig.districts.length === 435, \`expected 435 congressional districts, found \${houseConfig.districts.length}\`);
assert(houseConfig.groups.length === 435, \`expected one group per congressional district, found \${houseConfig.groups.length}\`);
assert(houseConfig.modes.join(',') === 'district-fptp,district-block,national-pr', 'USA mode order changed unexpectedly');
assert(houseConfig.mapKind === 'official', 'USA map should mark the Census congressional boundaries as official');
assert(/Census/.test(config.source?.source ?? '') && /Census/.test(houseConfig.source?.source ?? ''),
  'source attribution should credit the U.S. Census Bureau on both layers');
assert(/119th/.test(config.source?.note ?? '') || /119th/.test(houseConfig.source?.note ?? ''),
  'source note should identify the 119th Congress boundaries');
assert(/2026/.test(config.source?.note ?? '') || /2026/.test(houseConfig.source?.note ?? ''),
  'source note should document the 2026 election-geography input');
assert(unitWordsForCountry('USA', 'district-fptp').district.one === 'congressional district',
  'House map should use congressional district wording');
assert(unitWordsForCountry('USA', 'district-fptp').region?.one === 'state',
  'House map region aggregation should use state wording');

const districtIds = new Set();
const districtRegions = new Set();
const atLargeStates = new Set();
const districtNames = new Set();
let districtWeightTotal = 0;
let minWeight = Infinity;
for (const district of houseConfig.districts) {
  assert(/^[a-z0-9-]+$/.test(district.id) && !districtIds.has(district.id), \`invalid or duplicate district id \${district.id}\`);
  districtIds.add(district.id);
  assert(typeof district.name === 'string' && district.name.length > 0 && !districtNames.has(district.name),
    \`invalid or duplicate district name \${district.name}\`);
  districtNames.add(district.name);
  assert(typeof district.region === 'string' && district.region in APPORTIONMENT_2020,
    \`\${district.id} needs a valid state region\`);
  districtRegions.add(district.region);
  if (district.id.endsWith('-al')) atLargeStates.add(district.region);
  assert(!EXCLUDED.some(name => String(district.name).startsWith(name)), \`\${district.name} should not be a district\`);
  assert(Number.isFinite(district.label?.[0]) && Number.isFinite(district.label?.[1]), \`\${district.id} has no label anchor\`);
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.length > 20,
    \`\${district.id} has no SVG path\`);
  assert(Number.isFinite(district.weight) && district.weight > 0, \`\${district.id} has no population weight\`);
  minWeight = Math.min(minWeight, district.weight);
  districtWeightTotal += district.weight;
  const blocKeys = Object.keys(district.blocs ?? {});
  assert(blocKeys.length === US_BLOC_IDS.length && US_BLOC_IDS.every(id => Object.hasOwn(district.blocs ?? {}, id)),
    \`\${district.id} should carry all 12 US blocs\`);
  const total = Object.values(district.blocs ?? {}).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 1e-6, \`\${district.id} bloc shares sum to \${total}\`);
  assert(Object.values(district.blocs ?? {}).every(value => Number.isFinite(value) && value >= 0), \`\${district.id} has a bad bloc share\`);
}
assert(districtIds.size === 435, 'House map should contain 435 unique districts');
assert(districtRegions.size === 50, \`House map should cover 50 states, found \${districtRegions.size}\`);
assert(atLargeStates.size === 6, \`expected six at-large states, found \${atLargeStates.size}\`);
assert(minWeight > 400000 && districtWeightTotal > 300000000 && districtWeightTotal < 370000000,
  \`unexpected congressional district population weights (total \${districtWeightTotal}, min \${minWeight})\`);
// Each state must have its 2020 apportionment number of House districts.
for (const [state, seats] of Object.entries(APPORTIONMENT_2020)) {
  const count = houseConfig.districts.filter(district => district.region === state).length;
  assert(count === seats, \`\${state}: expected \${seats} congressional districts, found \${count}\`);
}
const houseLabels = new Map(houseConfig.districts.map(district => [district.region, district.label]));
assert(houseLabels.get('Maine')[1] < houseLabels.get('Florida')[1], 'USA House map is upside down: Maine should be above Florida');
assert(houseLabels.get('Washington')[1] < houseLabels.get('California')[1], 'USA House map is upside down: Washington should be above California');

const houseGroupIds = new Set();
let houseSeatTotal = 0;
for (const group of houseConfig.groups) {
  assert(!houseGroupIds.has(group.id), \`duplicate House group id \${group.id}\`);
  houseGroupIds.add(group.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === group.id, \`House group \${group.id} must map one district\`);
  assert(districtIds.has(group.id), \`House group \${group.id} references an unknown district\`);
  assert(group.seats === 1, \`House group \${group.id} must elect one member\`);
  houseSeatTotal += group.seats;
}
assert(houseSeatTotal === 435, \`expected 435 House seats on the district layer, found \${houseSeatTotal}\`);

// ---- Mode metadata / seats ----
assert(availableElectionModes('USA').includes('district-fptp'), 'House first-past-the-post mode is not offered');
assert(availableElectionModes('USA').includes('district-block'), 'Senate first-past-the-post mode is not offered');
assert(availableElectionModes('USA').includes('national-pr'), 'national vote mode is not offered');
assert(!availableElectionModes('USA').includes('district-pr'), 'retired USA district-pr mode should not be offered');
assert(!isNationalListMode('USA', 'district-fptp'), 'USA House mode should be 435 single-member districts, not one national list');
assert(districtSeatCount('USA', 'district-fptp') === 435, 'districtSeatCount for House mode should be 435');
assert(districtSeatCount('USA', 'district-block') === 100, 'districtSeatCount for Senate mode should be 100');
assert(electionModeLabel('USA', 'district-fptp') === 'House First Past the Post', 'House mode label override missing');
assert(electionModeLabel('USA', 'district-block') === 'Senate Block Vote', 'Senate mode label override missing');
assert(shortElectionModeLabel('USA', 'district-fptp') === 'House FPTP', 'House short mode label override missing');
assert(shortElectionModeLabel('USA', 'district-block') === 'Senate Block', 'Senate short mode label override missing');
assert(/435/.test(electionModeDescription('USA', 'district-fptp'))
  && /single-member/.test(electionModeDescription('USA', 'district-fptp')),
  'House mode description should mention 435 single-member districts');
assert(/first-past-the-post/i.test(electionModeDescription('USA', 'district-fptp')),
  'House mode description should explain first-past-the-post');
assert(/tactical squeeze/i.test(electionModeDescription('USA', 'district-fptp'))
  && /incumbency/i.test(electionModeDescription('USA', 'district-fptp')),
  'House mode description should document tactical squeeze and incumbency');
assert(/two Senators/.test(electionModeDescription('USA', 'district-block')), 'Senate mode description should mention two Senators per state');
assert(/51 seats form a majority/.test(electionModeDescription('USA', 'district-block')), 'Senate mode description should mention 51-seat majority');
assert(/435 House seats/.test(modeSummary('USA', 'district-fptp')), 'House mode summary should mention 435 House seats');
assert(/435 congressional districts/.test(modeSummary('USA', 'district-fptp')), 'House mode summary should mention 435 congressional districts');
assert(/100 Senate seats/.test(modeSummary('USA', 'district-block')), 'Senate mode summary should mention 100 Senate seats');

// House fixture: real FPTP semantics across the 435 single-member districts.
// Most districts favour party 1; one favours party 2 and one favours party 3 so
// the fixture checks per-district plurality allocation rather than a national PR total.
const ids = [1, 2, 3, 4, 5];
const votes = { 1: 43000, 2: 29000, 3: 13000, 4: 11000, 5: 4000 };
const houseTallies = houseConfig.districts.map((district, index) => ({
  districtId: district.id,
  votes: index === 0
    ? { 1: 20000, 2: 30000, 3: 10000 }
    : index === 1
      ? { 1: 20000, 2: 10000, 3: 30000 }
      : Object.fromEntries(ids.map(id => [String(id), votes[id]])),
}));
const result = allocateDistrictSeats('district-fptp', houseConfig, houseTallies, ids);
assert(result.mode === 'district-fptp', 'House allocation mode mismatch');
assert(result.totalSeats === 435, \`expected totalSeats 435, found \${result.totalSeats}\`);
assert(result.groups.length === 0, \`FPTP House allocation should have no PR groups, found \${result.groups.length}\`);
assert(result.districts.length === 435, \`expected 435 district results, found \${result.districts.length}\`);
for (const districtResult of result.districts) {
  const tally = houseTallies.find(entry => entry.districtId === districtResult.districtId);
  assert(tally, \`missing fixture tally for \${districtResult.districtId}\`);
  const seats = Object.values(districtResult.seats).reduce((total, count) => total + count, 0);
  assert(seats === 1, \`\${districtResult.districtId} should award exactly one House seat\`);
  assert(districtResult.winners.length === 1 && districtResult.seats[String(districtResult.winners[0])] === 1,
    \`\${districtResult.districtId} should elect one plurality winner\`);
}
const houseSeatSum = Object.values(result.seatsByParty).reduce((sum, seats) => sum + seats, 0);
assert(houseSeatSum === 435, \`House seat totals sum to \${houseSeatSum}, expected 435\`);
assert((result.seatsByParty['1'] ?? 0) === 433 && (result.seatsByParty['2'] ?? 0) === 1 && (result.seatsByParty['3'] ?? 0) === 1,
  \`House fixture expected 433/1/1 seats, found \${JSON.stringify(result.seatsByParty)}\`);
for (const seats of Object.values(result.seatsByParty)) {
  assert(Number.isInteger(seats) && seats >= 0, \`invalid seat count \${seats}\`);
}
// FPTP House districts apply tactical squeeze and the 2-point local incumbent edge.
const squeezedDistrict = result.districts.find(entry => entry.districtId === houseConfig.districts[1].id);
assert(squeezedDistrict?.squeezed.includes(2)
  && squeezedDistrict.rawVotes['2'] > squeezedDistrict.votes['2'],
  'House FPTP fixture should squeeze third-place party 2 toward the top two');
const incumbentHouseTallies = houseTallies.map((entry, index) => index === 0
  ? { districtId: entry.districtId, votes: { 1: 29500, 2: 29500, 3: 1000 } }
  : entry);
const incumbentResult = allocateDistrictSeats('district-fptp', houseConfig, incumbentHouseTallies,
  [{ id: 1, party: 'Party 1' }, { id: 2, party: 'Party 2' }, { id: 3, party: 'Party 3' }],
  undefined, { incumbentPartiesByDistrict: { [houseConfig.districts[0].id]: 'Party 2' } });
const incumbentSeat = incumbentResult.districts.find(entry => entry.districtId === houseConfig.districts[0].id);
assert(incumbentSeat?.winners[0] === 2
  && incumbentSeat.rawVotes['2'] > 29500 && incumbentSeat.rawVotes['1'] < 29500,
  'House FPTP should give the previous district holder the local incumbency advantage');

// Senate block vote on its dedicated 50-state layer: two seats per state,
// 100 seats total, separate from the 435-seat House.
const senateTallies = senateConfig.districts.map((district, index) => ({
  districtId: district.id,
  // Party 2 wins Alabama; party 1 wins the other 49 states.
  votes: index === 0 ? { 1: 10, 2: 20, 3: 5 } : { 1: 20, 2: 10, 3: 5 },
}));
const senate = allocateDistrictSeats('district-block', senateConfig, senateTallies, [1, 2, 3]);
assert(senate.mode === 'district-block', 'Senate allocation mode mismatch');
assert(senate.totalSeats === 100, \`Senate should total 100 seats, found \${senate.totalSeats}\`);
assert(senate.groups.length === 0, 'block Senate allocation should not create PR groups');
assert((senate.seatsByParty['1'] ?? 0) === 98 && (senate.seatsByParty['2'] ?? 0) === 2,
  \`Senate fixture expected 98/2 seats, found \${JSON.stringify(senate.seatsByParty)}\`);
assert(senate.districts.length === 50 && senate.districts.every(district => district.seats && Object.values(district.seats).reduce((sum, count) => sum + count, 0) === 2),
  'each state should award both Senate seats to its winner');
const zeroVote = allocateDistrictSeats('district-block', senateConfig, senateConfig.districts.map(district => ({
  districtId: district.id, votes: {},
})), [1, 2, 3]);
assert((zeroVote.seatsByParty['1'] ?? 0) === 0 && Object.values(zeroVote.seatsByParty).reduce((sum, count) => sum + count, 0) === 0,
  'zero-vote Senate districts must award no seats');

// The mode layer must not leak into the base state layer used by the
// Presidential Electoral College (538 EVs / 270 majority).
assert(config.districts.length === 51 && config.groups.reduce((sum, group) => sum + group.seats, 0) === 436,
  'base layer must remain the 50-state + DC Electoral College map');

// Engine integration: a seeded poll uses the 435-district layer for the House
// and the dedicated 50-state Senate layer, with district tallies matching each
// layer's districts and reconciling to the national vote total.
const usaCountry = JSON.parse(readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8')).USA;
let seed = 0x5eed1234;
Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
resetEngineState();
const testCandidates = [
  createCandidate(1, 'Alex Rivera', 'Democratic Party', -42, 40, -38, -30, -18, 30, 20, '#2563eb'),
  createCandidate(2, 'Jordan Hale', 'Republican Party', 68, -40, 42, 50, 30, -32, -55, '#dc2626'),
  createCandidate(3, 'Samira Green', 'Green Party', -96, 55, -100, -80, -78, 65, 84, '#16a34a'),
];
const testData = generateVotingData(usaCountry);
assignVoterDistricts('USA', usaCountry, houseConfig);
const housePoll = conductPoll(testData, testCandidates, 1, usaCountry, false, undefined, undefined, undefined, houseConfig);
const polledHouseTallies = housePoll.districtVotes ?? [];
assert(polledHouseTallies.length === 435, 'House poll should produce 435 district tallies, got ' + polledHouseTallies.length);
assert(polledHouseTallies.every(tally => houseConfig.districts.some(district => district.id === tally.districtId)),
  'House district tallies should match the 435-district layer IDs');
const houseAllocation = allocateDistrictSeats('district-fptp', houseConfig, polledHouseTallies, testCandidates);
assert(houseAllocation.mode === 'district-fptp' && houseAllocation.groups.length === 0,
  'polled House allocation should use real district-fptp semantics with no PR groups');
assert(houseAllocation.totalSeats === 435
  && Object.values(houseAllocation.seatsByParty).reduce((sum, value) => sum + value, 0) === 435,
  'polled House allocation should fill all 435 seats');
assert(houseAllocation.districts.some(district => district.squeezed.length > 0),
  'polled House FPTP districts should apply tactical squeeze where third parties trail');
assignVoterDistricts('USA', usaCountry, senateConfig);
const senatePoll = conductPoll(testData, testCandidates, 1, usaCountry, false, undefined, undefined, undefined, senateConfig);
const polledSenateTallies = senatePoll.districtVotes ?? [];
assert(polledSenateTallies.length === 50, 'Senate poll should produce 50 state tallies, got ' + polledSenateTallies.length);
const senateAllocation = allocateDistrictSeats('district-block', senateConfig, polledSenateTallies, testCandidates);
assert(senateAllocation.totalSeats === 100
  && Object.values(senateAllocation.seatsByParty).reduce((sum, value) => sum + value, 0) === 100,
  'polled Senate allocation should fill all 100 seats');

// Results Atlas builds the 435-district House map with 50 state region roll-ups
// and the mode-layer unit words, and keeps 435 seats / 218 majority.
const houseAtlasState = {
  country: 'USA',
  countryData: usaCountry,
  candidates: testCandidates,
  pollResults: housePoll.results.map(result => ({
    ...result,
    seats: houseAllocation.seatsByParty[String(result.candidate.id)] ?? 0,
  })),
  districtResults: houseAllocation,
  initialPollResults: {},
  campaignTerm: 1,
};
const houseAtlas = buildAtlasModel(houseAtlasState);
assert(houseAtlas, 'Atlas model should build for the USA 435-district House layer');
assert(houseAtlas.totalSeats === 435 && houseAtlas.majoritySeats === 218,
  'USA House Atlas should expose 435 seats with a 218 majority');
assert(houseAtlas.districts.length === 435 && houseAtlas.districtMap.size === 435,
  'USA House Atlas should expose 435 congressional districts');
assert(houseAtlas.regions.length === 50 && houseAtlas.nations.length === 0,
  'USA House Atlas should aggregate districts to the 50 states');
assert(houseAtlas.unitWords.district.one === 'congressional district'
  && houseAtlas.unitWords.region.one === 'state',
  'USA House Atlas should use congressional district and state unit words');
assert(houseAtlas.mode === 'district-fptp' && houseAtlas.isFptp && !houseAtlas.isBlockVote,
  'USA House Atlas should use FPTP mode, reveal and unit semantics');
const houseAtlasDistrict = houseAtlas.districtMap.get(houseConfig.districts[0].id);
assert(houseAtlasDistrict?.method === 'fptp' && houseAtlasDistrict.winnerId !== null,
  'USA House Atlas districts should report FPTP winners');

// The two-seat Senate district-block layer presents as a block vote.
const senateAtlasState = {
  country: 'USA',
  countryData: usaCountry,
  candidates: testCandidates,
  pollResults: senatePoll.results.map(result => ({
    ...result,
    seats: senateAllocation.seatsByParty[String(result.candidate.id)] ?? 0,
  })),
  districtResults: senateAllocation,
  initialPollResults: {},
  campaignTerm: 1,
};
const senateAtlas = buildAtlasModel(senateAtlasState);
assert(senateAtlas && senateAtlas.mode === 'district-block', 'USA Senate Atlas model should build');
assert(senateAtlas.totalSeats === 100 && senateAtlas.majoritySeats === 51,
  'USA Senate Atlas should expose 100 seats with a 51 majority');
assert(senateAtlas.isBlockVote,
  'USA Senate Atlas should present two-seat states as block vote');
assert(senateAtlas.districts.length === 50
  && senateAtlas.districts.every(district => district.method === 'block'),
  'USA Senate Atlas should expose 50 two-seat state block districts');
assert(senateAtlas.unitWords.district.one === 'state',
  'USA Senate Atlas should use state wording');

console.log('USA district verification');
console.log(\`  Base layer: \${config.districts.length} units (50 states + DC) · \${config.groups.length} groups · \${stateSeats} EV House seats + 102 Senate EVs = 538 EVs / 270 majority\`);
console.log(\`  House layer: \${houseConfig.districts.length} congressional districts · \${houseConfig.groups.length} one-seat metadata groups · 435 House seats · district-fptp\`);
console.log(\`  Fixed FPTP House fixture (435 House seats): \${ids.map(id => \`party \${id} \${result.seatsByParty[String(id)] ?? 0}\`).join(' · ')}\`);
console.log('  Senate block fixture: party 1 98 seats · party 2 2 seats (100 total, two per state)');
console.log('Assertions passed: 51-unit Electoral College base, upright maps, 119th Congress House boundaries 435, district profiles, FPTP House tactical squeeze/incumbency, Senate block vote 100, Electoral College 538 preserved.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'usa-districts-'));
try {
  const entry = path.join(tempDir, 'verify-usa-districts.ts');
  const bundle = path.join(tempDir, 'verify-usa-districts.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${bundle}`,
    `--alias:@=${path.join(root, 'src')}`,
  ], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, [bundle], { cwd: root, stdio: 'inherit' });
} catch (error) {
  if (error?.stderr) console.error(String(error.stderr));
  if (error?.stdout) console.error(String(error.stdout));
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
