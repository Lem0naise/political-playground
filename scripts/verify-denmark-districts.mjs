#!/usr/bin/env node
// Deterministic verification for the DENMARK Folketing map, the 2026 election
// result, the 2025 seat apportionment and the Danish constituency + leveling
// seat allocation rules.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const districtsFile = path.join(root, 'src/data/districts.json');
const referenceFile = path.join(root, 'scripts/data/denmark-storkredse-2026.json');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`Denmark district verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(districtsFile)) fail('src/data/districts.json is missing');
if (!fs.existsSync(referenceFile)) fail('scripts/data/denmark-storkredse-2026.json is missing');
if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import fs from 'node:fs';
import {
  allocateDistrictSeats,
  allocationMethodLabel,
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
import { buildAtlasRevealPlan } from ${JSON.stringify(path.join(root, 'src/lib/atlasReveal.ts'))};
import { generateLeaderName } from ${JSON.stringify(path.join(root, 'src/lib/leaderNames.ts'))};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const config = getCountryDistricts('DENMARK');
assert(config, 'DENMARK is missing from src/data/districts.json');
const countries = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/countries.json'))}, 'utf8'));
const partiesData = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/parties.json'))}, 'utf8'));
const eventVariables = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/event_variables.json'))}, 'utf8'));
const partyNames = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'public/data/party_names.json'))}, 'utf8'));
const places = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'src/data/places.json'))}, 'utf8'));
const leaderNames = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'src/data/leaderNames.json'))}, 'utf8'));
const reference = JSON.parse(fs.readFileSync(${JSON.stringify(referenceFile)}, 'utf8'));

const EXPECTED_CODES = ['A', 'B', 'C', 'F', 'H', 'I', 'M', 'O', 'V', 'Æ', 'Ø', 'Å'];
const EXPECTED_BLOCS = [
  'welfare_nationalists', 'green_progressives', 'market_liberals',
  'national_conservatives', 'provincial_pragmatists',
];
const EXPECTED_PARTIES = {
  A: { party: 'Social Democrats', leader: 'Mette Frederiksen' },
  B: { party: 'Social Liberals', leader: 'Martin Lidegaard' },
  C: { party: 'Conservatives', leader: 'Mona Juul' },
  F: { party: "Socialist People's Party", leader: 'Pia Olsen Dyhr' },
  H: { party: "Citizens' Party", leader: 'Lars Boje Mathiesen' },
  I: { party: 'Liberal Alliance', leader: 'Alex Vanopslagh' },
  M: { party: 'Moderates', leader: 'Lars Løkke Rasmussen' },
  O: { party: "Danish People's Party", leader: 'Morten Messerschmidt' },
  V: { party: 'Venstre', leader: 'Troels Lund Poulsen' },
  Æ: { party: 'Denmark Democrats', leader: 'Inger Støjberg' },
  Ø: { party: 'Red-Green Alliance', leader: 'Pelle Dragsted' },
  Å: { party: 'The Alternative', leader: 'Franciska Rosenkilde' },
};
const EXPECTED_TOTAL_SEATS = { A: 38, B: 10, C: 13, F: 20, H: 4, I: 16, M: 14, O: 16, V: 18, Æ: 10, Ø: 11, Å: 5 };
const EXPECTED_CONSTITUENCY_SEATS = { A: 37, B: 5, C: 11, F: 18, H: 0, I: 12, M: 10, O: 12, V: 15, Æ: 7, Ø: 7, Å: 1 };
const EXPECTED_LEVELING_SEATS = { A: 1, B: 5, C: 2, F: 2, H: 4, I: 4, M: 4, O: 4, V: 3, Æ: 3, Ø: 4, Å: 4 };
const EXPECTED_CONSTITUENCY_BY_STORKREDS = {
  koebenhavn: 17, 'koebenhavns-omegn': 11, nordsjaelland: 10, bornholm: 2, sjaelland: 20,
  fyn: 12, sydjylland: 17, oestjylland: 19, vestjylland: 13, nordjylland: 14,
};
const EXPECTED_REGISTERED_VOTERS = {
  koebenhavn: 555730, 'koebenhavns-omegn': 376921, nordsjaelland: 346650, bornholm: 29876,
  sjaelland: 638930, fyn: 380905, sydjylland: 521844, oestjylland: 618682,
  vestjylland: 387293, nordjylland: 446598,
};

// --- Country model, parties, places and naming data. ---
const denmark = countries.DENMARK;
assert(denmark, 'DENMARK is missing from countries.json');
assert(denmark.hos === 'King Frederik X', 'DENMARK head of state should be King Frederik X');
assert(denmark.headOfGovernmentTitle === 'Prime Minister', 'DENMARK headOfGovernmentTitle should be Prime Minister');
assert(Number.isFinite(denmark.pop) && denmark.pop >= 1000 && denmark.pop <= 50000,
  'DENMARK pop should be a reasonable synthetic electorate');
assert(denmark.leaderNameWeights?.danish > 0 && denmark.leaderNameWeights?.arabic > 0,
  'DENMARK leaderNameWeights should include danish and arabic pools');
assert(Object.values(denmark.leaderNameWeights).reduce((sum, weight) => sum + weight, 0) === 1,
  'DENMARK leaderNameWeights should sum to 1');
assert(Array.isArray(denmark.blocs) && denmark.blocs.length === 5, 'DENMARK must define five voter blocs');
assert(new Set(denmark.blocs.map(bloc => bloc.id)).size === 5, 'DENMARK bloc ids must be unique');
assert(EXPECTED_BLOCS.every(id => denmark.blocs.some(bloc => bloc.id === id)), 'DENMARK bloc ids mismatch');
assert(Math.abs(denmark.blocs.reduce((sum, bloc) => sum + bloc.weight, 0) - 1) < 1e-9,
  'DENMARK bloc weights must sum to 1');
const EXPECTED_BLOC_WEIGHTS = {
  welfare_nationalists: 0.25, green_progressives: 0.24, market_liberals: 0.24,
  national_conservatives: 0.13, provincial_pragmatists: 0.14,
};
for (const bloc of denmark.blocs) {
  assert(bloc.weight === EXPECTED_BLOC_WEIGHTS[bloc.id], 'DENMARK bloc weight mismatch for ' + bloc.id);
  assert(bloc.variance > 0, 'DENMARK bloc ' + bloc.id + ' needs positive variance');
}

const roster = partiesData.DENMARK;
assert(Array.isArray(roster) && roster.length === 12, 'DENMARK roster should have twelve parties');
assert(roster.length === EXPECTED_CODES.length, 'DENMARK roster length should match reference party codes');
for (const [index, code] of EXPECTED_CODES.entries()) {
  const expected = EXPECTED_PARTIES[code];
  const party = roster[index];
  assert(party, 'DENMARK roster missing index ' + index);
  assert(party.party === expected.party, 'DENMARK party ' + code + ' name expected ' + expected.party + ', found ' + party.party);
  assert(party.name === expected.leader, 'DENMARK party ' + code + ' leader expected ' + expected.leader + ', found ' + party.name);
  assert(party.id === index, 'DENMARK party ' + code + ' id should preserve ballot order');
  assert(/^#[0-9a-f]{6}$/i.test(party.colour), 'DENMARK party ' + code + ' has invalid colour');
  for (const axis of ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec']) {
    assert(Number.isFinite(party[axis]) && party[axis] >= -100 && party[axis] <= 100,
      'DENMARK party ' + code + ' has invalid ' + axis);
  }
}
assert(new Set(roster.map(party => party.colour.toLowerCase())).size === 12,
  'DENMARK party colours must be distinct');
assert(new Set(roster.map(party => party.party)).size === 12, 'DENMARK party names must be unique');
assert(new Set(roster.map(party => party.name)).size === 12, 'DENMARK leaders must be unique');
assert(reference.parties.length === 12 && reference.parties.every((party, index) =>
  party.code === EXPECTED_CODES[index] && party.englishName === roster[index].party),
  'reference parties should match the game roster order and names');

const vars = eventVariables.countrySpecific.DENMARK;
assert(vars, 'event_variables.json missing DENMARK bank');
for (const key of ['newspaper', 'company', 'region', 'city', 'foreign_country']) {
  assert(Array.isArray(vars[key]) && vars[key].length > 0, 'DENMARK event variables missing ' + key);
}
assert(Array.isArray(places.DENMARK) && places.DENMARK.length >= 5 && places.DENMARK.length <= 7,
  'places.json needs 5-7 curated DENMARK places');
const validTags = new Set(['port', 'housing', 'industry', 'border']);
const placeIds = new Set();
for (const place of places.DENMARK) {
  assert(/^[a-z0-9-]+$/.test(place.id) && !placeIds.has(place.id), 'DENMARK place id invalid or duplicate: ' + place.id);
  placeIds.add(place.id);
  assert(vars.city.includes(place.city), 'DENMARK place city not in variable bank: ' + place.city);
  assert(vars.region.includes(place.region), 'DENMARK place region not in variable bank: ' + place.region);
  assert(Array.isArray(place.tags) && place.tags.length > 0 && place.tags.every(tag => validTags.has(tag)),
    'DENMARK place has invalid tag: ' + place.id);
  assert(Array.isArray(place.blocs) && place.blocs.length > 0
    && place.blocs.every(id => EXPECTED_BLOCS.includes(id)), 'DENMARK place has invalid bloc: ' + place.id);
}
assert(placeIds.has('aarhus') && placeIds.has('copenhagen') && placeIds.has('odense')
  && placeIds.has('aalborg') && placeIds.has('esbjerg') && placeIds.has('roskilde') && placeIds.has('ronne'),
  'DENMARK places should cover the seven curated cities');
assert(!placeIds.has('rnne'), 'DENMARK place typo rnne should be fixed to ronne');
assert(partyNames.countries?.DENMARK, 'party_names.json missing DENMARK lexicon');
assert(leaderNames.danish.firstNames.length >= 40 && leaderNames.danish.lastNames.length >= 30,
  'danish leader-name pool should be expanded');
assert(new Set(leaderNames.danish.firstNames.map(name => name.toLowerCase())).size === leaderNames.danish.firstNames.length,
  'danish first names must be unique');
assert(new Set(leaderNames.danish.lastNames.map(name => name.toLowerCase())).size === leaderNames.danish.lastNames.length,
  'danish last names must be unique');
const sampleLeader = generateLeaderName('DENMARK', [], () => 0.01);
assert(typeof sampleLeader === 'string' && sampleLeader.length > 2, 'danish leader name generation failed');

// --- Data shape: 10 storkredse, 135 constituency + 40 leveling = 175 seats. ---
assert(config.mapKind === 'admin', 'Danish map should be admin (dissolved municipalities, not official electoral boundaries)');
assert(config.districts.length === 10, 'expected 10 Danish storkredse, found ' + config.districts.length);
assert(config.groups.length === 10, 'expected one constituency group per storkreds, found ' + config.groups.length);
const leveling = config.leveling;
assert(leveling && typeof leveling === 'object', 'DENMARK must configure leveling rules');
assert(leveling.totalSeats === 175, 'totalSeats should be 175, found ' + leveling.totalSeats);
assert(leveling.levelingSeats === 40, 'levelingSeats should be 40, found ' + leveling.levelingSeats);
assert(leveling.thresholdPercent === 2, 'threshold should be 2%, found ' + leveling.thresholdPercent);
assert(leveling.firstDivisor === 1, 'Denmark Hare allocation uses firstDivisor 1 for legacy validation');
assert(leveling.districtThresholdPercent === undefined, 'Denmark has no district-level threshold exception');
assert(leveling.nationalAllocation === 'hare-largest-remainder', 'Denmark must use Hare largest-remainder national allocation');
assert(leveling.constituencyWinQualifies === true, 'Denmark constituency winners must qualify for leveling seats');
assert(leveling.overhang === 'exclude-overhang', 'Denmark overhang should be exclude-overhang');
assert(leveling.placement === 'danish-regions', 'Denmark placement should be danish-regions');
assert(leveling.onePerDistrict === undefined, 'Denmark does not have one leveling seat per storkreds');
assert(leveling.tierLabels?.first === 'Constituency' && leveling.tierLabels?.second === 'Leveling',
  'Denmark tier labels should be Constituency / Leveling');
assert(Array.isArray(leveling.regions) && leveling.regions.length === 3,
  'Denmark leveling should configure three landsdele');
const expectedRegions = {
  hovedstaden: { name: 'Hovedstaden', levelingSeats: 12, districts: ['koebenhavn', 'koebenhavns-omegn', 'nordsjaelland', 'bornholm'] },
  'sjaelland-syddanmark': { name: 'Sjælland-Syddanmark', levelingSeats: 14, districts: ['sjaelland', 'fyn', 'sydjylland'] },
  'midtjylland-nordjylland': { name: 'Midtjylland-Nordjylland', levelingSeats: 14, districts: ['oestjylland', 'vestjylland', 'nordjylland'] },
};
for (const region of leveling.regions) {
  const expected = expectedRegions[region.id];
  assert(expected, 'unexpected leveling region ' + region.id);
  assert(region.name === expected.name && region.levelingSeats === expected.levelingSeats
    && JSON.stringify(region.districtIds) === JSON.stringify(expected.districts),
    'leveling region mismatch for ' + region.id);
}
assert(leveling.regions.reduce((sum, region) => sum + region.levelingSeats, 0) === 40,
  'leveling regions should sum to 40 seats');
assert(config.modes.length === 2 && config.modes.includes('district-pr') && config.modes.includes('national-pr'),
  'Denmark should offer only district-pr and national-pr');
assert(!config.modes.includes('district-fptp'), 'Denmark must not offer First Past the Post');
assert(config.nationalList === undefined, 'Denmark is not a nationwide single-list allocation');
assert(config.source?.source?.includes('geoBoundaries'), 'source attribution should credit geoBoundaries');
assert(/Danmarks Statistik/.test(config.source?.source ?? ''), 'source should credit Danmarks Statistik');
assert(/Bekendtgørelse nr\\. 526/.test(config.source?.source ?? ''), 'source should credit the 2025 apportionment order');
assert(/Folketingsvalgloven/.test(config.source?.source ?? ''), 'source should credit the Folketingsvalgloven');
assert(/Public Domain/.test(config.source?.license ?? ''), 'source licence should record Public Domain for geoBoundaries DNK ADM2');
assert(/175/.test(config.source?.note ?? '') && /135/.test(config.source?.note ?? '')
  && /40/.test(config.source?.note ?? '') && /2%/.test(config.source?.note ?? '')
  && /Greenland/.test(config.source?.note ?? '') && /Faroe/.test(config.source?.note ?? '')
  && /D’Hondt/.test(config.source?.note ?? '') && /Hare/.test(config.source?.note ?? '')
  && /2026/.test(config.source?.note ?? ''),
  'source note should explain 175 = 135 + 40, 2%, Greenland/Faroe exclusion, D’Hondt/Hare and the 2026 result');
assert(/admin/.test(config.source?.mapNote ?? ''), 'mapNote should explain the administrative geometry approximation');

// Reference snapshot structure and official 2026 totals.
assert(reference.election.validVotesTotal === 3567625, 'reference valid vote total should be 3,567,625');
assert(reference.election.partyVotesTotal === 3565189, 'reference party vote total should be 3,565,189');
assert(reference.election.independentsTotal === 2436, 'reference independent vote total should be 2,436');
assert(reference.election.registeredVotersTotal === 4303429, 'reference registered voter total should be 4,303,429');
assert(reference.storkredse.length === 10, 'reference should have 10 storkredse');
assert(Object.keys(reference.municipalityToStorkreds).length === 98,
  'reference should map 98 municipalities to storkredse');
assert(reference.municipalityToStorkreds.Copenhagen === 'koebenhavn',
  'geoBoundaries Copenhagen should map to Københavns Storkreds');
assert(reference.municipalityToStorkreds.Bornholm === 'bornholm', 'Bornholm should map to bornholm');
assert(reference.municipalityToStorkreds.Aarhus === 'oestjylland', 'Aarhus should map to Østjylland');
assert(reference.municipalityToStorkreds.Odense === 'fyn', 'Odense should map to Fyn');
assert(reference.municipalityToStorkreds.Aalborg === 'nordjylland', 'Aalborg should map to Nordjylland');
assert(reference.municipalityToStorkreds['Faaborg-Midtfyn'] === 'fyn',
  'Faaborg-Midtfyn should map to Fyn storkreds');
assert(new Set(Object.values(reference.municipalityToStorkreds)).size === 10,
  'municipality mapping should cover all 10 storkredse');

// --- 2025 Bekendtgørelse 526 apportionment formula from official inputs. ---
function largestRemainder(items, seats) {
  const total = items.reduce((sum, entry) => sum + entry.weight, 0);
  const exact = items.map(entry => ({ id: entry.id, weight: entry.weight, exact: entry.weight * seats / total }));
  const result = Object.fromEntries(exact.map(entry => [entry.id, Math.floor(entry.exact + 1e-12)]));
  const remainders = exact.map(entry => ({ ...entry, remainder: entry.exact - Math.floor(entry.exact + 1e-12) }))
    .sort((a, b) => b.remainder - a.remainder || b.weight - a.weight || a.id.localeCompare(b.id));
  let left = seats - Object.values(result).reduce((sum, value) => sum + value, 0);
  for (const entry of remainders) {
    if (left <= 0) break;
    result[entry.id] += 1;
    left -= 1;
  }
  return result;
}
const apportionment = reference.apportionment;
assert(apportionment.totalPopulation === 5992734, '2025 population total should be 5,992,734');
assert(apportionment.totalVoters2022 === 4269048, '2022 voter total should be 4,269,048');
assert(apportionment.totalAreaFactor20 === 859082, 'area factor total should be 859,082');
assert(apportionment.regions.length === 3, 'apportionment should define three landsdele');
const regionWeights = apportionment.regions.map(region => ({
  id: region.id, weight: region.population + region.voters2022 + region.areaFactor20,
}));
const regionTotalSeats = largestRemainder(regionWeights, 175);
const regionConstituencySeats = largestRemainder(regionWeights, 135);
const referenceById = new Map(reference.storkredse.map(entry => [entry.id, entry]));
for (const region of apportionment.regions) {
  assert(regionTotalSeats[region.id] === region.totalSeats,
    '175-seat apportionment mismatch for ' + region.id + ': ' + regionTotalSeats[region.id]);
  assert(regionConstituencySeats[region.id] === region.constituencySeats,
    '135-seat apportionment mismatch for ' + region.id + ': ' + regionConstituencySeats[region.id]);
  assert(region.constituencySeats + region.levelingSeats === region.totalSeats,
    region.id + ' constituency + leveling must equal total seats');
  const districtWeights = region.districtIds.map(id => {
    const entry = referenceById.get(id);
    assert(entry && entry.regionId === region.id, 'region references mismatched storkreds ' + id);
    return { id, weight: entry.population + entry.voters2022 + entry.areaFactor20 };
  });
  let computed;
  if (region.id === 'hovedstaden' && region.districtIds.includes('bornholm')) {
    assert(referenceById.get('bornholm').constituencySeats === 2, 'Bornholm must have 2 constituency seats');
    computed = largestRemainder(districtWeights.filter(entry => entry.id !== 'bornholm'), region.constituencySeats - 2);
    computed.bornholm = 2;
  } else {
    computed = largestRemainder(districtWeights, region.constituencySeats);
  }
  for (const id of region.districtIds) {
    assert(computed[id] === referenceById.get(id).constituencySeats,
      'storkreds apportionment mismatch for ' + id + ': ' + computed[id]);
    assert(referenceById.get(id).constituencySeats === EXPECTED_CONSTITUENCY_BY_STORKREDS[id],
      'reference constituency seats mismatch for ' + id);
  }
}
assert(Object.values(EXPECTED_CONSTITUENCY_BY_STORKREDS).reduce((sum, value) => sum + value, 0) === 135,
  'constituency seat table should sum to 135');
assert(apportionment.regions.reduce((sum, region) => sum + region.totalSeats, 0) === 175,
  'region total seats should sum to 175');
assert(apportionment.regions.reduce((sum, region) => sum + region.levelingSeats, 0) === 40,
  'region leveling seats should sum to 40');
assert(apportionment.sourceUrl.includes('retsinformation.dk/eli/lta/2025/526'),
  'apportionment source URL should cite Bekendtgørelse 526/2025');
assert(apportionment.legalBasis.includes('526') && apportionment.legalBasis.includes('22. maj 2025'),
  'apportionment legal basis should name Bekendtgørelse 526 of 22 May 2025');

// --- Map, weights, seats, geometry and local bloc heuristic. ---
const districtById = new Map(config.districts.map(d => [d.id, d]));
const groupById = new Map(config.groups.map(g => [g.id, g]));
assert(districtById.size === 10 && groupById.size === 10, 'duplicate district or group ids');
let districtSeatTotal = 0;
let weightTotal = 0;
for (const entry of reference.storkredse) {
  const district = districtById.get(entry.id);
  const group = groupById.get(entry.id);
  assert(district && group, 'missing district/group ' + entry.id);
  assert(group.districtIds.length === 1 && group.districtIds[0] === entry.id, entry.id + ' group should contain only its own storkreds');
  assert(group.seats === EXPECTED_CONSTITUENCY_BY_STORKREDS[entry.id],
    entry.id + ' constituency seats expected ' + EXPECTED_CONSTITUENCY_BY_STORKREDS[entry.id] + ', found ' + group.seats);
  assert(group.allocation === 'd-hondt', entry.id + ' group should use D’Hondt constituency seats');
  assert(group.firstDivisor === undefined, entry.id + ' D’Hondt group should not set a modified Sainte-Laguë divisor');
  assert(district.name === entry.name, entry.id + ' display name should match the official storkreds name');
  assert(district.nation === 'Denmark', entry.id + ' should have nation Denmark');
  assert(district.weight === entry.registeredVoters2026, entry.id + ' weight should equal 2026 registered voters');
  assert(district.weight === EXPECTED_REGISTERED_VOTERS[entry.id], entry.id + ' weight expected table mismatch');
  weightTotal += district.weight;
  districtSeatTotal += group.seats;
}
assert(districtSeatTotal === 135, 'constituency seats should sum to 135, found ' + districtSeatTotal);
assert(weightTotal === 4303429, 'registered-voter weights should sum to 4,303,429, found ' + weightTotal);

const BLOC_IDS = EXPECTED_BLOCS;
const MATRIX = reference.blocMatrix;
function expectedBlocs(partyVotes) {
  const mapped = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
  for (const [party, votes] of Object.entries(partyVotes)) {
    const weights = MATRIX[party];
    if (!weights) continue;
    for (const [bloc, weight] of Object.entries(weights)) {
      assert(BLOC_IDS.includes(bloc), 'unknown bloc in reference matrix: ' + bloc);
      mapped[bloc] += votes * weight;
    }
  }
  const total = BLOC_IDS.reduce((sum, id) => sum + mapped[id], 0);
  assert(total > 0, 'storkreds has no mapped party votes');
  const out = {};
  for (const id of BLOC_IDS.slice(0, -1)) out[id] = Math.round(mapped[id] / total * 10000) / 10000;
  out[BLOC_IDS[BLOC_IDS.length - 1]] = Math.round((1 - BLOC_IDS.slice(0, -1).reduce((sum, id) => sum + out[id], 0)) * 10000) / 10000;
  return out;
}
const weightedBlocAverage = Object.fromEntries(BLOC_IDS.map(id => [id, 0]));
for (const district of config.districts) {
  const ref = referenceById.get(district.id);
  const blocs = district.blocs ?? {};
  assert(Object.keys(blocs).length === 5, district.id + ' should carry all five blocs');
  for (const [bloc, share] of Object.entries(blocs)) {
    assert(EXPECTED_BLOCS.includes(bloc), district.id + ' uses unknown bloc ' + bloc);
    assert(share > 0 && share < 1, district.id + ' has non-positive/out-of-range share for ' + bloc);
    weightedBlocAverage[bloc] += share * district.weight;
  }
  const total = Object.values(blocs).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(total - 1) < 1e-9, district.id + ' bloc shares sum to ' + total);
  const expected = expectedBlocs(ref.partyVotes2026);
  for (const bloc of BLOC_IDS) {
    assert(Math.abs(blocs[bloc] - expected[bloc]) < 0.0002,
      district.id + ' bloc ' + bloc + ' expected ' + expected[bloc] + ', found ' + blocs[bloc]);
  }
}
for (const bloc of BLOC_IDS) {
  const average = weightedBlocAverage[bloc] / weightTotal;
  assert(Math.abs(average - EXPECTED_BLOC_WEIGHTS[bloc]) < 0.02,
    bloc + ' weighted bloc average ' + average + ' should be close to country weight ' + EXPECTED_BLOC_WEIGHTS[bloc]);
}

for (const district of config.districts) {
  assert(typeof district.path === 'string' && district.path.startsWith('M') && district.path.endsWith('Z'),
    district.id + ' path must be closed M...Z');
  const numbers = (district.path.match(/-?\\d+(?:\\.\\d+)?/g) ?? []).map(Number);
  assert(numbers.length >= 8 && numbers.length % 2 === 0 && numbers.every(Number.isFinite),
    district.id + ' path has malformed coordinates');
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    assert(numbers[i] >= 0 && numbers[i] <= 1000 && numbers[i + 1] >= 0 && numbers[i + 1] <= 700,
      district.id + ' path coordinate outside the 1000x700 map box');
  }
  assert(Array.isArray(district.label) && district.label.length === 2
    && Number.isFinite(district.label[0]) && Number.isFinite(district.label[1]),
    district.id + ' has invalid label anchor');
  assert(district.label[0] >= 0 && district.label[0] <= 1000
    && district.label[1] >= 0 && district.label[1] <= 700,
    district.id + ' label is outside the 1000x700 map box');
}
const labelX = id => districtById.get(id).label[0];
const labelY = id => districtById.get(id).label[1];
assert(labelY('nordjylland') < labelY('koebenhavn'), 'north-up: Nordjylland should be above København');
assert(labelY('koebenhavn') < labelY('sydjylland'), 'north-up: København should be above Sydjylland');
assert(labelX('vestjylland') < labelX('koebenhavn'), 'west-left: Vestjylland should be west of København');
assert(labelX('fyn') < labelX('sjaelland'), 'west-left: Fyn should be west of Sjælland');
assert(labelX('bornholm') > labelX('koebenhavn'), 'east-right: Bornholm should be east of København');
assert(labelY('bornholm') > labelY('koebenhavn'), 'south-down: Bornholm should be south of København');

// --- Official 24 March 2026 result reproduction. ---
const partyIds = reference.parties.map((_, index) => index + 1);
const partyIdOf = code => String(EXPECTED_CODES.indexOf(code) + 1);
const officialTallies = reference.storkredse.map(entry => ({
  districtId: entry.id,
  votes: Object.fromEntries(reference.parties.map((party, index) =>
    [String(index + 1), entry.partyVotes2026[party.code] ?? 0])),
}));
const official = allocateDistrictSeats('district-pr', config, officialTallies, partyIds);
assert(official.mode === 'district-pr', 'official fixture: wrong mode');
assert(official.totalSeats === 175, 'official fixture: totalSeats should be 175');
assert(official.districts.length === 10 && official.groups.length === 10, 'official fixture: wrong district/group count');
assert(Object.values(official.seatsByParty).reduce((sum, count) => sum + count, 0) === 175,
  'official fixture: party seats should sum to 175');
assert(Object.values(official.constituencySeatsByParty ?? {}).reduce((sum, count) => sum + count, 0) === 135,
  'official fixture: constituency seats should sum to 135');
assert(Object.values(official.levelingSeatsByParty ?? {}).reduce((sum, count) => sum + count, 0) === 40,
  'official fixture: leveling seats should sum to 40');
assert(Object.values(official.groups).reduce((sum, group) =>
  sum + Object.values(group.seats).reduce((total, count) => total + count, 0), 0) === 175,
  'official fixture: group seats should sum to 175');
for (const code of EXPECTED_CODES) {
  const id = partyIdOf(code);
  assert((official.seatsByParty[id] ?? 0) === EXPECTED_TOTAL_SEATS[code],
    'official fixture: total seats mismatch for ' + code + ': ' + (official.seatsByParty[id] ?? 0));
  assert((official.constituencySeatsByParty?.[id] ?? 0) === EXPECTED_CONSTITUENCY_SEATS[code],
    'official fixture: constituency seats mismatch for ' + code + ': ' + (official.constituencySeatsByParty?.[id] ?? 0));
  assert((official.levelingSeatsByParty?.[id] ?? 0) === EXPECTED_LEVELING_SEATS[code],
    'official fixture: leveling seats mismatch for ' + code + ': ' + (official.levelingSeatsByParty?.[id] ?? 0));
}
let cellMismatches = 0;
let levelingPlacements = 0;
for (const ref of reference.storkredse) {
  const group = official.groups.find(entry => entry.groupId === ref.id);
  assert(group, 'official fixture: missing group ' + ref.id);
  const fixed = groupById.get(ref.id).seats;
  const total = Object.values(group.seats).reduce((sum, count) => sum + count, 0);
  assert(total === fixed + Object.values(ref.officialLevelingSeats2026).reduce((sum, count) => sum + count, 0),
    ref.id + ' group total mismatch');
  for (const code of EXPECTED_CODES) {
    const id = partyIdOf(code);
    const expectedK = ref.officialConstituencySeats2026[code] ?? 0;
    const expectedT = ref.officialLevelingSeats2026[code] ?? 0;
    const expectedTotal = ref.officialTotalSeats2026[code] ?? 0;
    const gotTotal = group.seats[id] ?? 0;
    if (gotTotal !== expectedTotal) cellMismatches += 1;
    if (expectedT > 0) {
      levelingPlacements += Math.min(expectedT, Math.max(0, gotTotal - expectedK));
    }
  }
  // Compare group votes against official party votes.
  for (const code of EXPECTED_CODES) {
    assert((group.votes[partyIdOf(code)] ?? 0) === ref.partyVotes2026[code],
      ref.id + ' group votes mismatch for ' + code);
  }
}
assert(cellMismatches === 0, 'official fixture: all storkreds-party seat cells should match 2026 official result, mismatches ' + cellMismatches);
assert(levelingPlacements === 40, 'official fixture: exactly 40 leveling seats should be placed, got ' + levelingPlacements);
for (const region of leveling.regions) {
  const regionLeveling = official.groups.filter(group => region.districtIds.includes(group.groupId))
    .reduce((sum, group) => {
      const fixed = Object.fromEntries(EXPECTED_CODES.map(code =>
        [partyIdOf(code), referenceById.get(group.groupId).officialConstituencySeats2026[code] ?? 0]));
      return sum + Object.entries(group.seats).reduce((total, [id, count]) =>
        total + Math.max(0, count - (fixed[id] ?? 0)), 0);
    }, 0);
  assert(regionLeveling === region.levelingSeats,
    region.id + ' should place ' + region.levelingSeats + ' leveling seats, got ' + regionLeveling);
}
assert((official.seatsByParty[partyIdOf('A')] ?? 0) === 38
  && (official.constituencySeatsByParty?.[partyIdOf('A')] ?? 0) === 37
  && (official.levelingSeatsByParty?.[partyIdOf('A')] ?? 0) === 1,
  'Social Democrats should win 37 constituency + 1 leveling seat');
assert((official.seatsByParty[partyIdOf('H')] ?? 0) === 4
  && (official.constituencySeatsByParty?.[partyIdOf('H')] ?? 0) === 0
  && (official.levelingSeatsByParty?.[partyIdOf('H')] ?? 0) === 4,
  'Citizens’ Party should win 4 leveling seats without a constituency seat');
assert((official.seatsByParty[partyIdOf('Å')] ?? 0) === 5
  && (official.constituencySeatsByParty?.[partyIdOf('Å')] ?? 0) === 1
  && (official.levelingSeatsByParty?.[partyIdOf('Å')] ?? 0) === 4,
  'The Alternative should win 1 constituency + 4 leveling seats');

// --- D'Hondt fixed seats, 2% threshold boundary and constituency-win qualification. ---
function uniformDenmarkTallies(a, b, c) {
  return config.districts.map(district => ({
    districtId: district.id,
    votes: { '1': a, '2': b, '3': c },
  }));
}
const atThreshold = allocateDistrictSeats('district-pr', config, uniformDenmarkTallies(6000, 3800, 200), [1, 2, 3]);
assert(atThreshold.totalSeats === 175 && Object.values(atThreshold.seatsByParty).reduce((sum, count) => sum + count, 0) === 175,
  'exact 2% fixture should fill all 175 seats');
assert((atThreshold.levelingSeatsByParty?.['3'] ?? 0) > 0,
  'a party at exactly 2% national must be eligible for leveling seats');
assert((atThreshold.seatsByParty['3'] ?? 0)
  === (atThreshold.constituencySeatsByParty?.['3'] ?? 0) + (atThreshold.levelingSeatsByParty?.['3'] ?? 0),
  'threshold fixture: p3 constituency + leveling should equal total');
const belowThreshold = allocateDistrictSeats('district-pr', config, uniformDenmarkTallies(6000, 3801, 199), [1, 2, 3]);
assert(belowThreshold.totalSeats === 175 && Object.values(belowThreshold.seatsByParty).reduce((sum, count) => sum + count, 0) === 175,
  '1.99% fixture should still fill all 175 seats among qualifying parties');
assert((belowThreshold.levelingSeatsByParty?.['3'] ?? 0) === 0,
  'a party at 1.99% national with no constituency seat must win no leveling seats');
assert((belowThreshold.seatsByParty['3'] ?? 0) === 0,
  'a party at 1.99% national with no constituency seat must win no seats');

// Constituency win qualification below the national threshold: party 3 gets
// 1.6% nationwide but wins Bornholm's first seat; it must qualify for leveling
// only when constituencyWinQualifies is enabled.
const constituencyWinTallies = config.districts.map(district => {
  if (district.id === 'bornholm') {
    return { districtId: district.id, votes: { '1': 8000, '2': 3727, '3': 12000 } };
  }
  const base = Math.round(district.weight * 10);
  return { districtId: district.id, votes: { '1': base, '2': base, '3': 145000 } };
});
const withConstituencyWin = allocateDistrictSeats('district-pr', config, constituencyWinTallies, [1, 2, 3]);
const withoutConstituencyWin = allocateDistrictSeats('district-pr', {
  ...config, leveling: { ...config.leveling, constituencyWinQualifies: false },
}, constituencyWinTallies, [1, 2, 3]);
assert((withConstituencyWin.constituencySeatsByParty?.['3'] ?? 0) === 1,
  'constituency-win fixture: p3 should win exactly one constituency seat');
assert((withConstituencyWin.levelingSeatsByParty?.['3'] ?? 0) > 0,
  'constituency-win fixture: p3 below 2% should qualify for leveling when flag is true');
assert((withoutConstituencyWin.levelingSeatsByParty?.['3'] ?? 0) === 0
  && (withoutConstituencyWin.seatsByParty['3'] ?? 0) === 1,
  'constituency-win fixture: p3 below 2% keeps its seat but gets no leveling when flag is false');
assert(Object.values(withConstituencyWin.seatsByParty).reduce((sum, count) => sum + count, 0) === 175,
  'constituency-win fixture should fill 175 seats');

// D'Hondt versus modified Sainte-Laguë fixed-seat behaviour on a small fixture.
function fixedSeatConfig(allocation, firstDivisor) {
  return {
    mapKind: 'synthetic',
    modes: ['district-pr', 'national-pr'],
    leveling: {
      totalSeats: 4, levelingSeats: 2, thresholdPercent: 0, firstDivisor: 1,
      overhang: 'exclude-overhang', placement: 'comparison-number',
      nationalAllocation: 'hare-largest-remainder', constituencyWinQualifies: true,
    },
    districts: [
      { id: 'd1', name: 'D1', weight: 1, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] },
      { id: 'd2', name: 'D2', weight: 1, blocs: { a: 1 }, path: 'M0 0Z', label: [0, 0] },
    ],
    groups: [
      { id: 'd1', name: 'D1', districtIds: ['d1'], seats: 1, allocation, ...(firstDivisor ? { firstDivisor } : {}) },
      { id: 'd2', name: 'D2', districtIds: ['d2'], seats: 1, allocation, ...(firstDivisor ? { firstDivisor } : {}) },
    ],
  };
}
const dHondtFixture = allocateDistrictSeats('district-pr', fixedSeatConfig('d-hondt'), [
  { districtId: 'd1', votes: { '1': 100, '2': 60, '3': 40 } },
  { districtId: 'd2', votes: { '1': 100, '2': 60, '3': 40 } },
], [1, 2, 3]);
assert((dHondtFixture.constituencySeatsByParty?.['1'] ?? 0) === 2,
  'D’Hondt fixture: p1 should win both single-seat districts');

// Overhang: p1 wins both single-seat districts with 30% of the national vote;
// it keeps both seats, is excluded, and the remaining 2 seats are recalculated.
const overhangTallies = [
  { districtId: 'd1', votes: { '1': 30, '2': 25, '3': 25, '4': 20 } },
  { districtId: 'd2', votes: { '1': 30, '2': 20, '3': 25, '4': 25 } },
];
const overhang = allocateDistrictSeats('district-pr', fixedSeatConfig('d-hondt'), overhangTallies, [1, 2, 3, 4]);
assert(overhang.totalSeats === 4 && Object.values(overhang.seatsByParty).reduce((sum, count) => sum + count, 0) === 4,
  'overhang fixture should keep a 4-seat chamber');
assert((overhang.seatsByParty['1'] ?? 0) === 2 && (overhang.constituencySeatsByParty?.['1'] ?? 0) === 2,
  'overhang fixture: p1 should keep both constituency seats');
assert((overhang.levelingSeatsByParty?.['1'] ?? 0) === 0,
  'overhang fixture: p1 must not receive leveling seats');
assert(Object.values(overhang.levelingSeatsByParty ?? {}).reduce((sum, count) => sum + count, 0) === 2,
  'overhang fixture: two leveling seats should be placed');
assert((overhang.seatsByParty['2'] ?? 0) + (overhang.seatsByParty['3'] ?? 0) === 2,
  'overhang fixture: p2 and p3 should share the two recalculation seats');

// --- Zero-vote guard. ---
const emptyTallies = config.districts.map(district => ({ districtId: district.id, votes: {} }));
const empty = allocateDistrictSeats('district-pr', config, emptyTallies, [1, 2, 3]);
assert(empty.totalSeats === 175, 'zero-vote result should still report 175 seats');
assert(Object.keys(empty.seatsByParty).length === 0, 'zero-vote result must award no seats');
assert(empty.groups.length === 10 && empty.groups.every(group => Object.keys(group.seats).length === 0),
  'zero-vote groups must award no seats');
assert(Object.keys(empty.constituencySeatsByParty ?? {}).length === 0
  && Object.keys(empty.levelingSeatsByParty ?? {}).length === 0,
  'zero-vote tier records must be empty');

// --- Mandate helpers, sitting parliament and majority threshold. ---
const pollResults = reference.parties.map((party, index) => {
  const id = index + 1;
  const votes = officialTallies.reduce((sum, tally) => sum + (tally.votes[String(id)] ?? 0), 0);
  return {
    candidate: { id, party: expectedPartyNameForCode(party.code), name: EXPECTED_PARTIES[party.code].leader, colour: '#334455', vals: [0, 0, 0, 0, 0, 0, 0] },
    votes,
    percentage: votes / reference.election.partyVotesTotal * 100,
    seats: official.seatsByParty[String(id)] ?? 0,
  };
});
function expectedPartyNameForCode(code) {
  return EXPECTED_PARTIES[code].party;
}
const scores = mandateScores(pollResults);
assert(Math.abs(Object.values(scores).reduce((sum, share) => sum + share, 0) - 100) < 0.001,
  'mandateScores should sum to 100%');
assert(Math.abs(scores['Social Democrats'] - 38 / 175 * 100) < 0.001, 'Social Democrat seat share should be 38/175');
assert(mandateShareForParties(pollResults, ['Social Democrats']) === scores['Social Democrats'],
  'mandateShareForParties should return the seat share');
assert(mandateShareForCandidate(pollResults, 'Social Democrats') === scores['Social Democrats'],
  'mandateShareForCandidate should return the seat share');
assert(sortResultsByMandate(pollResults)[0].candidate.party === 'Social Democrats',
  'sortResultsByMandate should rank the largest seat winner first');
assert(scores['Social Democrats'] < 50, 'Social Democrats should be short of an 88-seat majority in the official 2026 result');
const sitting = buildSittingParliament('district-pr', pollResults, official);
assert(sitting?.totalSeats === 175 && sitting?.mode === 'district-pr', 'sitting parliament should record 175 seats and district-pr');
assert(sitting?.seatsByParty['Social Democrats'] === 38, 'sitting parliament seats should match result');

// --- Save normalization round-trip and corruption rejection. ---
const candidates = reference.parties.map((party, index) => ({
  id: index + 1, party: expectedPartyNameForCode(party.code), name: EXPECTED_PARTIES[party.code].leader,
  colour: '#112233', vals: [0, 0, 0, 0, 0, 0, 0],
}));
const countryData = {
  vals: { prog_cons: -50, nat_glob: 30, env_eco: -35, soc_cap: -45, pac_mil: -10, auth_ana: 35, rel_sec: 55 },
  pop: 5843, scale: 1000, headOfGovernmentTitle: 'Prime Minister',
};
const rawSave = {
  country: 'DENMARK', phase: 'results', totalPolls: 10, currentPoll: 10, completedCampaignWeeks: 0,
  countryData, candidates, playerCandidate: candidates[0], pollResults, campaignType: 'parliamentary',
  electoralSystem: { mode: 'district-pr' },
  districtResults: {
    mode: 'district-pr',
    districts: official.districts,
    groups: official.groups,
    seatsByParty: official.seatsByParty,
    constituencySeatsByParty: official.constituencySeatsByParty,
    levelingSeatsByParty: official.levelingSeatsByParty,
    totalSeats: 175,
  },
};
const normalized = normalizeGameState(rawSave);
assert(normalized, 'valid Denmark district save should normalize');
assert(normalized.electoralSystem?.mode === 'district-pr', 'Denmark mode should survive save normalization');
assert(normalized.districtResults?.totalSeats === 175, 'Denmark 175-seat result should survive save normalization');
assert(normalized.districtResults?.districts.length === 10, 'Denmark 10 storkredse should survive save normalization');
assert(normalized.districtResults?.groups.length === 10, 'Denmark 10 groups should survive save normalization');
assert(JSON.stringify(normalized.districtResults?.seatsByParty) === JSON.stringify(official.seatsByParty),
  'Denmark party seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.constituencySeatsByParty) === JSON.stringify(official.constituencySeatsByParty),
  'Denmark constituency seat totals should round-trip');
assert(JSON.stringify(normalized.districtResults?.levelingSeatsByParty) === JSON.stringify(official.levelingSeatsByParty),
  'Denmark leveling seat totals should round-trip');

function corrupt(mutate) {
  const copy = structuredClone(rawSave);
  mutate(copy);
  return normalizeGameState(copy)?.districtResults;
}
assert(corrupt(save => { save.districtResults.totalSeats = 174; }) === undefined,
  'Denmark result with wrong chamber total must be dropped');
assert(corrupt(save => { delete save.districtResults.levelingSeatsByParty; }) === undefined,
  'Denmark result without levelingSeatsByParty must be dropped');
assert(corrupt(save => { save.districtResults.levelingSeatsByParty['1'] = (save.districtResults.levelingSeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Denmark result with inconsistent leveling seat total must be dropped');
assert(corrupt(save => {
  const group = save.districtResults.groups[0];
  const key = Object.keys(group.seats)[0];
  group.seats[key] = (group.seats[key] ?? 0) + 1;
}) === undefined, 'Denmark result with inconsistent group seat total must be dropped');
assert(corrupt(save => { save.districtResults.seatsByParty['1'] = (save.districtResults.seatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Denmark result with inconsistent party seat total must be dropped');
assert(corrupt(save => { save.districtResults.constituencySeatsByParty['1'] = (save.districtResults.constituencySeatsByParty['1'] ?? 0) + 1; }) === undefined,
  'Denmark result with inconsistent constituency seat split must be dropped');

// --- Atlas model, tier breakdown and Declaration Night reveal plan. ---
const atlas = buildAtlasModel(normalized);
assert(atlas, 'Atlas model should build for the Denmark result');
assert(atlas.isLeveling === true, 'Atlas should mark Denmark as a leveling system');
assert(typeof atlas.levelingSummary === 'string'
  && atlas.levelingSummary.includes('175') && atlas.levelingSummary.includes('135')
  && atlas.levelingSummary.includes('40') && atlas.levelingSummary.includes('2%')
  && atlas.levelingSummary.includes('Hare quota') && atlas.levelingSummary.includes('D’Hondt')
  && atlas.levelingSummary.includes('1-3-5') && atlas.levelingSummary.includes('1-4-7'),
  'Atlas leveling summary should explain 175 = 135 + 40, 2%, Hare quota, D’Hondt and placement: ' + atlas.levelingSummary);
assert(atlas.tierLabels?.first === 'Constituency' && atlas.tierLabels?.second === 'Leveling',
  'Atlas tier labels should be Constituency / Leveling');
assert(atlas.totalSeats === 175 && atlas.majoritySeats === 88, 'Atlas should show 175 seats and an 88-seat majority');
assert(atlas.levels.includes('district') && !atlas.levels.includes('region') && !atlas.levels.includes('nation'),
  'Denmark map should expose only the storkreds level');
assert(atlas.unitWords.district.one === 'storkreds' && atlas.unitWords.district.many === 'storkredse',
  'Atlas should use storkreds/storkredse');
assert(winnerModeNoun(atlas) === 'seat leader', 'Atlas winner-mode noun for seat allocation should be seat leader');
assert(atlas.needsTalks === true, 'Official 2026 result has no single-party majority');
const aParty = atlas.parties.find(party => party.party === 'Social Democrats');
assert(aParty && aParty.seats === 38 && aParty.tierSeats?.first === 37 && aParty.tierSeats?.second === 1,
  'Atlas should expose Social Democrats as 37 constituency + 1 leveling seat');
const hParty = atlas.parties.find(party => party.party === "Citizens' Party");
assert(hParty && hParty.seats === 4 && hParty.tierSeats?.first === 0 && hParty.tierSeats?.second === 4,
  'Atlas should expose Citizens’ Party as 0 constituency + 4 leveling seats');
assert(atlas.districts.length === 10, 'Atlas should keep all 10 storkredse');
const bornholm = atlas.districts.find(district => district.id === 'bornholm');
assert(bornholm && bornholm.groupSeats && Object.values(bornholm.groupSeats).reduce((sum, count) => sum + count, 0) === 2,
  'Bornholm should show both seats in its group allocation');
assert(bornholm.groupName === 'Bornholms Storkreds', 'Atlas group name should be the storkreds name');
const reveal = buildAtlasRevealPlan(atlas);
assert(reveal, 'Declaration Night reveal plan should build');
assert(reveal.steps.length === 10 && reveal.districtOrder.length === 10, 'reveal plan should declare 10 storkredse');
assert(reveal.totalSeats === 175, 'reveal plan totalSeats should be 175');
assert(reveal.steps.reduce((sum, step) => sum + step.seatsCount, 0) === 175,
  'reveal plan seat counts should sum to 175');
assert(new Set(reveal.districtOrder).size === 10, 'reveal plan should cover each storkreds once');

// --- Modes, labels and copy. ---
assert(JSON.stringify(availableElectionModes('DENMARK')) === JSON.stringify(['district-pr', 'national-pr']),
  'Denmark should offer district-pr and national-pr');
assert(!isNationalListMode('DENMARK', 'district-pr'), 'Denmark has 10 separate storkreds groups, not one national list');
assert(districtSeatCount('DENMARK', 'district-pr') === 175, 'districtSeatCount should be 175');
assert(/Folketing/.test(electionModeLabel('DENMARK', 'district-pr')), 'mode label should name the Folketing');
const description = electionModeDescription('DENMARK', 'district-pr');
for (const token of ['175', '135', '40', '10 storkredse', '2%', 'D’Hondt', 'Hare', '88', 'Greenland', 'Faroe']) {
  assert(description.includes(token), 'mode description should include ' + token);
}
const summary = modeSummary('DENMARK', 'district-pr');
for (const token of ['175 seats', '10 storkredse', '135 constituency', '40 leveling', '2%', 'Hare largest remainder']) {
  assert(summary.includes(token), 'mode summary should include ' + token + ': ' + summary);
}
const danishWords = unitWordsForCountry('DENMARK');
assert(danishWords.district.one === 'storkreds' && danishWords.district.many === 'storkredse',
  'Danish map unit words should be storkreds/storkredse');
assert(allocationMethodLabel('d-hondt') === 'D’Hondt', 'D’Hondt allocation label should be D’Hondt');
assert(allocationMethodLabel('hare-largest-remainder') === 'Hare quota · largest remainder',
  'Hare allocation label should name Hare quota');

console.log('Denmark district verification');
console.log('  ' + config.districts.length + ' storkredse · 10 groups · 135 constituency + 40 leveling = 175 seats');
console.log('  Folketingsvalgloven: D’Hondt constituencies · 2% threshold / constituency-win qualification · Hare largest remainder · majority 88');
console.log('  Bekendtgørelse 526/2025 apportionment: 5,992,734 population · 4,269,048 voters · 859,082 area factor · 135 + 40 seats');
console.log('  Official 24 March 2026 result reproduced exactly (175 seats, all 10 storkredse, every kreds-/tillægsmandat); bloc heuristic, map orientation, Atlas and save round-trip passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'denmark-districts-'));
try {
  const entry = path.join(tempDir, 'verify-denmark-districts.ts');
  const bundle = path.join(tempDir, 'verify-denmark-districts.mjs');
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
