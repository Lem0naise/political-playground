#!/usr/bin/env node
// Deterministic checks for the country-data hygiene audit (checked 27 Dec 2026):
// current heads of state, party leaders, explicit district modes and place
// region metadata. Sources and checked dates are recorded in docs/data-hygiene.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));

const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const eventVariables = readJson('public/data/event_variables.json');
const places = readJson('src/data/places.json');
const districts = readJson('src/data/districts.json');

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
}

const EXPECTED_HEADS_OF_STATE = {
  POLAND: 'Karol Nawrocki',
  GREECE: 'Konstantinos Tasoulas',
  UK: 'King Charles III',
  CANADA: 'King Charles III',
  JAPAN: 'Emperor Naruhito',
  GERMANY: 'Frank-Walter Steinmeier',
  BELGIUM: 'King Philippe',
};
for (const [country, expected] of Object.entries(EXPECTED_HEADS_OF_STATE)) {
  check(countries[country]?.hos === expected,
    `countries.json: ${country}.hos expected ${JSON.stringify(expected)}, found ${JSON.stringify(countries[country]?.hos)}`);
}

const EXPECTED_LEADERS = {
  UK: {
    Conservatives: 'Kemi Badenoch',
    'Liberal Democrats': 'Ed Davey',
    Labour: 'Andy Burnham',
    'Green Party': 'Zack Polanski',
    'Reform UK': 'Nigel Farage',
    SNP: 'John Swinney',
    'Plaid Cymru': 'Rhun ap Iorwerth',
    'Sinn Féin': 'Mary Lou McDonald',
    DUP: 'Gavin Robinson',
    Alliance: 'Naomi Long',
    UUP: 'Jon Burrows',
    SDLP: 'Claire Hanna',
    TUV: 'Jim Allister',
  },
  NI: {
    'Sinn Fein': "Michelle O'Neill",
    DUP: 'Gavin Robinson',
    APNI: 'Naomi Long',
    UUP: 'Jon Burrows',
    SDLP: 'Claire Hanna',
  },
  POLAND: {
    'Civic Coalition': 'Donald Tusk',
    'Law and Justice': 'Jarosław Kaczyński',
    Confederation: 'Sławomir Mentzen',
    'Third Way': 'Władysław Kosiniak-Kamysz',
    'The Left': 'Włodzimierz Czarzasty',
  },
  GREECE: {
    'New Democracy': 'Kyriakos Mitsotakis',
    SYRIZA: 'Rena Dourou',
    'Movement for Change': 'Nikos Androulakis',
    'Communist Party': 'Dimitris Koutsoumpas',
    Solution: 'Kyriakos Velopoulos',
  },
  CANADA: {
    'Liberal Party': 'Mark Carney',
    'Conservative Party': 'Pierre Poilievre',
    'New Democratic Party': 'Avi Lewis',
    'Bloc Québécois': 'Yves-François Blanchet',
    'Green Party': 'Mike Morrice',
  },
  JAPAN: {
    'Liberal Democratic Party': 'Sanae Takaichi',
    'Constitutional Democratic Party': 'Shunichi Mizuoka',
    Ishin: 'Hirofumi Yoshimura',
    Komeito: 'Mitsunari Okamoto',
  },
  GERMANY: {
    'Social Democratic Party': 'Lars Klingbeil',
    'Christian Democratic Union': 'Friedrich Merz',
    'Alliance 90/The Greens': 'Franziska Brantner',
    'Alternative for Germany': 'Alice Weidel',
    'Free Democratic Party': 'Wolfgang Kubicki',
    BSW: 'Fabio De Masi',
    'The Left': 'Heidi Reichinnek',
  },
};

for (const [listName, expectedByParty] of Object.entries(EXPECTED_LEADERS)) {
  const list = parties[listName];
  check(Array.isArray(list), `parties.json: missing roster ${listName}`);
  if (!Array.isArray(list)) continue;
  const byParty = new Map(list.map(candidate => [candidate.party, candidate]));
  for (const [partyName, expectedName] of Object.entries(expectedByParty)) {
    const candidate = byParty.get(partyName);
    check(candidate, `parties.json: ${listName} is missing party ${partyName}`);
    if (candidate) {
      check(candidate.name === expectedName,
        `parties.json: ${listName}/${partyName} leader expected ${JSON.stringify(expectedName)}, found ${JSON.stringify(candidate.name)}`);
    }
  }
}

const EXPECTED_PLACE_REGIONS = {
  INDIA: { kochi: 'Western Ghats' },
  ITALY: { genoa: 'Liguria' },
  MEXICO: { veracruz: 'the Gulf Coast' },
};
for (const [country, expected] of Object.entries(EXPECTED_PLACE_REGIONS)) {
  for (const [id, region] of Object.entries(expected)) {
    const place = places[country]?.find(entry => entry.id === id);
    check(place, `places.json: ${country}/${id} is missing`);
    if (place) {
      check(place.region === region,
        `places.json: ${country}/${id} region expected ${JSON.stringify(region)}, found ${JSON.stringify(place.region)}`);
    }
  }
}

for (const [country, entries] of Object.entries(places)) {
  const bank = eventVariables.countrySpecific?.[country]?.region ?? [];
  for (const place of entries) {
    check(typeof place.region === 'string' && place.region.trim().length > 0,
      `places.json: ${country}/${place.id} has no region`);
    check(bank.includes(place.region),
      `places.json: ${country}/${place.id} region ${JSON.stringify(place.region)} is not in its event-variable region bank`);
  }
}

for (const [country, config] of Object.entries(districts.countries ?? {})) {
  check(Array.isArray(config.modes) && config.modes.length > 0,
    `districts.json: ${country} must declare explicit modes`);
  for (const mode of Object.keys(config.modeInfo ?? {})) {
    check(Array.isArray(config.modes) && config.modes.includes(mode),
      `districts.json: ${country} modeInfo.${mode} is not listed in modes`);
  }
}
const belgium = districts.countries?.BELGIUM;
check(JSON.stringify(belgium?.modes) === JSON.stringify(['district-pr', 'national-pr']),
  `districts.json: BELGIUM modes expected district-pr and national-pr, found ${JSON.stringify(belgium?.modes)}`);
check(belgium?.modeInfo?.['district-pr']?.label && belgium?.modeInfo?.['district-pr']?.description,
  'districts.json: BELGIUM needs district-pr modeInfo label and description');

if (failures.length) {
  console.error('Data hygiene verification failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(`${failures.length} failure(s).`);
  process.exit(1);
}

console.log('Data hygiene verification');
console.log('  heads of state: Poland, Greece, UK, Canada, Japan, Germany, Belgium');
console.log('  party leaders: UK, NI, Poland, Greece, Canada, Japan, Germany');
console.log('  place regions: all countries + Kochi, Genoa, Veracruz; event-variable banks');
console.log('  district modes: all bundled maps explicit; Belgium restricted to district-pr + national-pr');
console.log('Assertions passed.');
