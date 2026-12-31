import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];
const AXES = ['prog_cons', 'nat_glob', 'env_eco', 'soc_cap', 'pac_mil', 'auth_ana', 'rel_sec'];

function readJson(relativePath) {
  const filePath = path.join(root, relativePath);
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`${relativePath}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function validateUnitWords(where, words) {
  if (!words || typeof words !== 'object' || Array.isArray(words)) {
    errors.push(`${where} must be an object`);
    return;
  }
  for (const level of ['district', 'region', 'nation']) {
    if (words[level] === undefined) continue;
    const entry = words[level];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${where}.${level} must be an object`);
      continue;
    }
    for (const field of ['one', 'many', 'label']) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) {
        errors.push(`${where}.${level}.${field} must be a non-empty string`);
      }
    }
  }
}

function hasInertBlocKeys(blocs) {
  return Array.isArray(blocs) && blocs.some(
    (bloc) => bloc && (Object.hasOwn(bloc, 'turnout') || Object.hasOwn(bloc, 'partyAffinity'))
  );
}

const countries = readJson('public/data/countries.json');
const parties = readJson('public/data/parties.json');
const events = readJson('public/data/events.json');
const eventVariables = readJson('public/data/event_variables.json');
const stories = readJson('public/data/stories.json');
const partyNames = readJson('public/data/party_names.json');
const localElections = readJson('src/data/localElections.json');
const leaderNames = readJson('src/data/leaderNames.json');
const districts = readJson('src/data/districts.json');

function validNameList(list, minimum) {
  return Array.isArray(list) && list.length >= minimum
    && list.every(name => typeof name === 'string' && name.trim() === name && name.length > 0 && !/[{}]/.test(name))
    && new Set(list.map(name => name.normalize('NFC').toLowerCase())).size === list.length;
}

for (const [id, pool] of Object.entries(leaderNames ?? {})) {
  if (!/^[a-z][a-z0-9_]*$/.test(id) || !pool || typeof pool !== 'object') {
    errors.push(`leaderNames.json: invalid pool ${id}`);
    continue;
  }
  const valid = Object.hasOwn(pool, 'fullNames')
    ? validNameList(pool.fullNames, 10) && !pool.firstNames && !pool.lastNames && !pool.order
    : validNameList(pool.firstNames, 10) && validNameList(pool.lastNames, 10)
      && (pool.order === undefined || pool.order === 'family-first');
  if (!valid) errors.push(`leaderNames.json: invalid names or order in ${id}`);
}
if (!leaderNames?.anglo) errors.push('leaderNames.json: missing anglo fallback');
for (const [country, data] of Object.entries(countries ?? {})) {
  const weights = data?.leaderNameWeights;
  if (!weights || typeof weights !== 'object' || Array.isArray(weights) || !Object.keys(weights).length
    || Object.entries(weights).some(([id, weight]) => !Object.hasOwn(leaderNames ?? {}, id) || !Number.isFinite(weight) || weight <= 0)
    || !Number.isFinite(Object.values(weights).reduce((sum, weight) => sum + weight, 0))) {
    errors.push(`countries.json: ${country} needs positive leaderNameWeights for existing pools`);
  }
}

const places = readJson('src/data/places.json');
const placeTags = new Set(['port', 'housing', 'industry', 'border']);
const eventVariableKeys = Object.keys(eventVariables?.generic ?? {});
if (!eventVariableKeys.length) errors.push('event_variables.json: missing generic bank');
for (const [key, names] of Object.entries(eventVariables?.generic ?? {})) {
  if (!Array.isArray(names) || names.length < 4
    || names.some(name => typeof name !== 'string' || !name.trim() || name.trim() !== name || /[{}]/.test(name))) {
    errors.push(`event_variables.json: invalid generic ${key} bank`);
    continue;
  }
  if (new Set(names.map(name => name.normalize('NFC').toLowerCase())).size !== names.length) {
    errors.push(`event_variables.json: duplicate generic ${key}`);
  }
}
for (const [country, bank] of Object.entries(eventVariables?.countrySpecific ?? {})) {
  for (const key of Object.keys(bank ?? {})) {
    if (!eventVariableKeys.includes(key)) {
      errors.push(`event_variables.json: unknown ${country} variable key ${key}`);
    }
  }
  for (const key of eventVariableKeys) {
    const names = bank?.[key];
    if (!Array.isArray(names) || names.length < 4
      || names.some(name => typeof name !== 'string' || !name.trim() || name.trim() !== name || /[{}]/.test(name))) {
      errors.push(`event_variables.json: invalid ${country} ${key} bank`);
      continue;
    }
    if (new Set(names.map(name => name.normalize('NFC').toLowerCase())).size !== names.length) {
      errors.push(`event_variables.json: duplicate ${country} ${key}`);
    }
  }
  const entries = places?.[country];
  if (!Array.isArray(entries) || !entries.length) {
    errors.push(`places.json: no curated places for ${country}`);
    continue;
  }
  const ids = new Set();
  const cities = new Set();
  for (const place of entries) {
    if (!place || typeof place.id !== 'string' || !/^[a-z0-9-]+$/.test(place.id)
      || ids.has(place.id) || cities.has(place.city) || !bank.city?.includes(place.city)
      || (place.region !== undefined && !bank.region?.includes(place.region))) {
      errors.push(`places.json: unknown or duplicate place in ${country} / ${place?.id}`);
      continue;
    }
    if (typeof place.region !== 'string' || !place.region.trim() || !bank.region?.includes(place.region)) {
      errors.push(`places.json: ${country} / ${place.id} needs a region from its event-variable bank`);
      continue;
    }
    ids.add(place.id);
    cities.add(place.city);
    if (!Array.isArray(place.tags) || !place.tags.length || place.tags.some(tag => !placeTags.has(tag))) {
      errors.push(`places.json: unknown place tag in ${country} / ${place.id}`);
    }
    if (place.blocs !== undefined && (!Array.isArray(place.blocs) || place.blocs.some(id =>
      !countries?.[country]?.blocs?.some(bloc => bloc.id === id)))) {
      errors.push(`places.json: unknown bloc in ${country} / ${place.id}`);
    }
  }
}
for (const country of Object.keys(places ?? {})) {
  if (!countries?.[country]) errors.push(`places.json: unknown country ${country}`);
}


for (const [country, cities] of Object.entries(localElections ?? {})) {
  const knownCities = eventVariables?.countrySpecific?.[country]?.city ?? [];
  if (!countries?.[country] || !Array.isArray(cities)) {
    errors.push(`localElections.json: invalid scenario ${country}`);
    continue;
  }
  const ids = new Set();
  for (const city of cities) {
    if (!city || typeof city.id !== 'string' || !/^[a-z0-9_-]+$/.test(city.id) || ids.has(city.id)) {
      errors.push(`localElections.json: missing or duplicate city id in ${country}`);
      continue;
    }
    ids.add(city.id);
    if (!knownCities.includes(city.name) || !countries[country].blocs?.some(bloc => bloc.id === city.blocId)
      || !places?.[country]?.some(place => place.id === city.id && place.city === city.name)) {
      errors.push(`localElections.json: unknown city or bloc for ${country} / ${city.id}`);
    }
    if ([city.title, city.issue, city.context, city.pledge].some(value => typeof value !== 'string' || !value.trim())
      || !Array.isArray(city.nominees) || city.nominees.length < 6 || new Set(city.nominees).size !== city.nominees.length
      || city.nominees.some(name => typeof name !== 'string' || !name.trim())) {
      errors.push(`localElections.json: incomplete contest for ${country} / ${city.id}`);
    }
  }
}

const ELECTION_MODES = [
  'national-pr', 'district-fptp', 'district-pr', 'district-block', 'parallel-mixed', 'mixed-member-pr',
  'semi-linked-mixed', 'compensatory-pr',
];
const ALLOCATION_METHODS = ['sainte-lague', 'd-hondt', 'hare-largest-remainder', 'droop-largest-remainder', 'block'];

if (districts?.countries) {
  for (const [countryName, config] of Object.entries(districts.countries)) {
    const country = countries?.[countryName];
    if (!country) {
      errors.push(`districts.json: unknown country ${countryName}`);
      continue;
    }
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      errors.push(`districts.json: invalid config for ${countryName}`);
      continue;
    }
    if (!Array.isArray(config.districts) || config.districts.length === 0) {
      errors.push(`districts.json: ${countryName} has no districts array`);
    }
    const offersDistrictMode = !Array.isArray(config.modes)
      || config.modes.some(mode => ELECTION_MODES.includes(mode) && mode !== 'national-pr');
    if (!Array.isArray(config.groups)) {
      errors.push(`districts.json: ${countryName} has no seat groups array`);
    } else if (config.groups.length === 0 && offersDistrictMode) {
      errors.push(`districts.json: ${countryName} has no seat groups array`);
    }
    if (config.nationalList !== undefined && typeof config.nationalList !== 'boolean') {
      errors.push(`districts.json: ${countryName} nationalList must be a boolean`);
    }
    if (config.presidentialUnit !== undefined && !['region', 'district', 'nation'].includes(config.presidentialUnit)) {
      errors.push(`districts.json: ${countryName} presidentialUnit must be region, district or nation`);
    }
    const presidentialUnitLabels = config.presidentialUnitLabels;
    if (presidentialUnitLabels !== undefined) {
      if (!presidentialUnitLabels || typeof presidentialUnitLabels !== 'object' || Array.isArray(presidentialUnitLabels)) {
        errors.push(`districts.json: ${countryName} presidentialUnitLabels must be an object`);
      } else {
        for (const field of ['one', 'many']) {
          if (typeof presidentialUnitLabels[field] !== 'string' || !presidentialUnitLabels[field].trim()) {
            errors.push(`districts.json: ${countryName} presidentialUnitLabels.${field} must be a non-empty string`);
          }
        }
      }
    }
    if (config.presidentialUnit && Array.isArray(config.districts)) {
      const regionNames = new Set(config.districts
        .map(district => district?.region)
        .filter(region => typeof region === 'string' && region.trim()));
      for (const district of config.districts) {
        if (config.presidentialUnit === 'nation'
          && (typeof district?.nation !== 'string' || !district.nation.trim())) {
          errors.push(`districts.json: ${countryName}/${district?.id} needs a nation for presidentialUnit nation`);
        }
        if (config.presidentialUnit === 'region'
          && typeof district?.region !== 'string' && typeof district?.presidentialMapRegion !== 'string') {
          errors.push(`districts.json: ${countryName}/${district?.id} needs a region or presidentialMapRegion for presidentialUnit region`);
        }
        if (config.presidentialUnit === 'region' && typeof district?.presidentialMapRegion === 'string'
          && district.presidentialMapRegion.trim() && regionNames.size > 0
          && !regionNames.has(district.presidentialMapRegion)) {
          errors.push(`districts.json: ${countryName}/${district?.id} presidentialMapRegion must match a district region`);
        }
      }
    }
    if (config.presidentialSpread !== undefined) {
      const spread = config.presidentialSpread;
      if (!spread || typeof spread !== 'object' || Array.isArray(spread)) {
        errors.push(`districts.json: ${countryName} presidentialSpread must be an object`);
      } else {
        for (const key of Object.keys(spread)) {
          if (!['thresholdPercent', 'minRegions', 'nationalRule', 'scopeLabel'].includes(key)) {
            errors.push(`districts.json: ${countryName} presidentialSpread has unknown key ${key}`);
          }
        }
        if (spread.nationalRule !== undefined && !['majority', 'highest'].includes(spread.nationalRule)) {
          errors.push(`districts.json: ${countryName} presidentialSpread.nationalRule must be majority or highest`);
        }
        if (spread.scopeLabel !== undefined && (typeof spread.scopeLabel !== 'string' || !spread.scopeLabel.trim())) {
          errors.push(`districts.json: ${countryName} presidentialSpread.scopeLabel must be a non-empty string`);
        }
        if (typeof spread.thresholdPercent !== 'number' || !Number.isFinite(spread.thresholdPercent)
          || spread.thresholdPercent <= 0 || spread.thresholdPercent > 100) {
          errors.push(`districts.json: ${countryName} presidentialSpread.thresholdPercent must be a percentage in (0, 100]`);
        }
        if (!Number.isInteger(spread.minRegions) || spread.minRegions <= 0) {
          errors.push(`districts.json: ${countryName} presidentialSpread.minRegions must be a positive integer`);
        }
        if (Array.isArray(config.districts) && config.districts.length && Number.isInteger(spread.minRegions)
          && spread.minRegions > 0) {
          const units = new Set();
          for (const district of config.districts) {
            if (!district || typeof district !== 'object') continue;
            let key;
            if (config.presidentialUnit === 'district') key = district.id;
            else if (config.presidentialUnit === 'nation') key = district.nation;
            else key = district.region || district.id || district.name;
            if (typeof key === 'string' && key) units.add(key);
          }
          if (units.size && spread.minRegions > units.size) {
            errors.push(`districts.json: ${countryName} presidentialSpread.minRegions (${spread.minRegions}) exceeds its ${units.size} presidential units`);
          }
        }
      }
    }
    if (config.presidentialFirstRound !== undefined) {
      const firstRound = config.presidentialFirstRound;
      if (!firstRound || typeof firstRound !== 'object' || Array.isArray(firstRound)) {
        errors.push(`districts.json: ${countryName} presidentialFirstRound must be an object`);
      } else {
        for (const key of Object.keys(firstRound)) {
          if (!['outrightPercent', 'minimumPercent', 'leadPercent'].includes(key)) {
            errors.push(`districts.json: ${countryName} presidentialFirstRound has unknown key ${key}`);
          }
        }
        if (typeof firstRound.outrightPercent !== 'number' || !Number.isFinite(firstRound.outrightPercent)
          || firstRound.outrightPercent <= 0 || firstRound.outrightPercent > 100) {
          errors.push(`districts.json: ${countryName} presidentialFirstRound.outrightPercent must be a percentage in (0, 100]`);
        }
        if (firstRound.minimumPercent !== undefined
          && (typeof firstRound.minimumPercent !== 'number' || !Number.isFinite(firstRound.minimumPercent)
            || firstRound.minimumPercent <= 0 || firstRound.minimumPercent > 100)) {
          errors.push(`districts.json: ${countryName} presidentialFirstRound.minimumPercent must be a percentage in (0, 100]`);
        }
        if (firstRound.leadPercent !== undefined
          && (typeof firstRound.leadPercent !== 'number' || !Number.isFinite(firstRound.leadPercent)
            || firstRound.leadPercent < 0 || firstRound.leadPercent > 100)) {
          errors.push(`districts.json: ${countryName} presidentialFirstRound.leadPercent must be between 0 and 100`);
        }
        if ((firstRound.minimumPercent === undefined) !== (firstRound.leadPercent === undefined)) {
          errors.push(`districts.json: ${countryName} presidentialFirstRound minimumPercent and leadPercent must be provided together`);
        }
        if (typeof firstRound.outrightPercent === 'number' && typeof firstRound.minimumPercent === 'number'
          && Number.isFinite(firstRound.outrightPercent) && Number.isFinite(firstRound.minimumPercent)
          && firstRound.minimumPercent > firstRound.outrightPercent) {
          errors.push(`districts.json: ${countryName} presidentialFirstRound.minimumPercent must not exceed outrightPercent`);
        }
      }
    }
    if (config.modes === undefined) {
      errors.push(`districts.json: ${countryName} must declare explicit modes`);
    } else if (!Array.isArray(config.modes) || config.modes.length === 0) {
      errors.push(`districts.json: ${countryName} modes must be a non-empty array`);
    } else {
      const seenModes = new Set();
      for (const mode of config.modes) {
        if (typeof mode !== 'string' || !ELECTION_MODES.includes(mode)) {
          errors.push(`districts.json: ${countryName} has unknown election mode ${JSON.stringify(mode)}`);
        }
        if (seenModes.has(mode)) errors.push(`districts.json: ${countryName} lists duplicate election mode ${mode}`);
        seenModes.add(mode);
      }
      if (!seenModes.has('national-pr')) {
        errors.push(`districts.json: ${countryName} modes must include national-pr`);
      }
      if (seenModes.has('district-fptp') && !(Array.isArray(config.districts) && config.districts.length)) {
        errors.push(`districts.json: ${countryName} offers district-fptp with no districts`);
      }
      if (seenModes.has('district-pr') && !(Array.isArray(config.groups) && config.groups.length)) {
        errors.push(`districts.json: ${countryName} offers district-pr with no seat groups`);
      }
      if (seenModes.has('district-block') && !(Array.isArray(config.districts) && config.districts.length)) {
        errors.push(`districts.json: ${countryName} offers district-block with no districts`);
      }
      if (seenModes.has('parallel-mixed')
        && (!(Array.isArray(config.districts) && config.districts.length) || !(Array.isArray(config.groups) && config.groups.length))) {
        errors.push(`districts.json: ${countryName} offers parallel-mixed without districts and seat groups`);
      }
      if (seenModes.has('mixed-member-pr') && !config.mixedMember) {
        errors.push(`districts.json: ${countryName} offers mixed-member-pr without mixedMember rules`);
      }
      if (seenModes.has('semi-linked-mixed') && !config.semiLinked) {
        errors.push(`districts.json: ${countryName} offers semi-linked-mixed without semiLinked rules`);
      }
      if (seenModes.has('compensatory-pr') && !config.compensatoryPr) {
        errors.push(`districts.json: ${countryName} offers compensatory-pr without compensatoryPr rules`);
      }
    }
    if (config.modeInfo !== undefined) {
      if (!config.modeInfo || typeof config.modeInfo !== 'object' || Array.isArray(config.modeInfo)) {
        errors.push(`districts.json: ${countryName} modeInfo must be an object`);
      } else {
        for (const [mode, info] of Object.entries(config.modeInfo)) {
          if (!ELECTION_MODES.includes(mode)) errors.push(`districts.json: ${countryName} modeInfo has unknown mode ${mode}`);
          if (Array.isArray(config.modes) && config.modes.length && !config.modes.includes(mode)) {
            errors.push(`districts.json: ${countryName} modeInfo.${mode} is not listed in modes`);
          }
          if (!info || typeof info !== 'object' || Array.isArray(info)) {
            errors.push(`districts.json: ${countryName} modeInfo.${mode} must be an object`);
            continue;
          }
          for (const field of ['label', 'shortLabel', 'description', 'summary']) {
            if (info[field] !== undefined && (typeof info[field] !== 'string' || !info[field].trim())) {
              errors.push(`districts.json: ${countryName} modeInfo.${mode}.${field} must be a non-empty string`);
            }
          }
        }
      }
    }
    if (config.mixedMember !== undefined) {
      const mixed = config.mixedMember;
      if (!mixed || typeof mixed !== 'object' || Array.isArray(mixed)) {
        errors.push(`districts.json: ${countryName} mixedMember must be an object`);
      } else {
        if (!Number.isInteger(mixed.totalSeats) || mixed.totalSeats <= 0) {
          errors.push(`districts.json: ${countryName} mixedMember.totalSeats must be a positive integer`);
        }
        if (mixed.thresholdPercent !== undefined
          && (typeof mixed.thresholdPercent !== 'number' || !Number.isFinite(mixed.thresholdPercent)
            || mixed.thresholdPercent < 0 || mixed.thresholdPercent > 100)) {
          errors.push(`districts.json: ${countryName} mixedMember.thresholdPercent must be between 0 and 100`);
        }
        if (mixed.thresholdConstituencyWins !== undefined
          && (!Number.isInteger(mixed.thresholdConstituencyWins) || mixed.thresholdConstituencyWins < 0)) {
          errors.push(`districts.json: ${countryName} mixedMember.thresholdConstituencyWins must be a non-negative integer`);
        }
        if (mixed.regionalLists !== undefined && typeof mixed.regionalLists !== 'boolean') {
          errors.push(`districts.json: ${countryName} mixedMember.regionalLists must be a boolean`);
        }
        if (mixed.overhang !== undefined && !['unseat', 'expand'].includes(mixed.overhang)) {
          errors.push(`districts.json: ${countryName} mixedMember.overhang must be unseat or expand`);
        }
        if (mixed.overhang === 'expand' && mixed.regionalLists !== false) {
          errors.push(`districts.json: ${countryName} mixedMember.overhang expand requires regionalLists: false`);
        }
        if (mixed.voteLabels !== undefined) {
          if (!mixed.voteLabels || typeof mixed.voteLabels !== 'object' || Array.isArray(mixed.voteLabels)) {
            errors.push(`districts.json: ${countryName} mixedMember.voteLabels must be an object`);
          } else {
            for (const field of ['first', 'second']) {
              if (typeof mixed.voteLabels[field] !== 'string' || !mixed.voteLabels[field].trim()) {
                errors.push(`districts.json: ${countryName} mixedMember.voteLabels.${field} must be a non-empty string`);
              }
            }
            for (const key of Object.keys(mixed.voteLabels)) {
              if (key !== 'first' && key !== 'second') {
                errors.push(`districts.json: ${countryName} mixedMember.voteLabels has unknown key ${key}`);
              }
            }
          }
        }
        for (const key of Object.keys(mixed)) {
          if (!['totalSeats', 'thresholdPercent', 'thresholdConstituencyWins', 'regionalLists', 'overhang', 'voteLabels'].includes(key)) {
            errors.push(`districts.json: ${countryName} mixedMember has unknown key ${key}`);
          }
        }
      }
    }
    if (config.parallelMixed !== undefined) {
      const parallel = config.parallelMixed;
      if (!parallel || typeof parallel !== 'object' || Array.isArray(parallel)) {
        errors.push(`districts.json: ${countryName} parallelMixed must be an object`);
      } else {
        for (const key of Object.keys(parallel)) {
          if (!['nationalPr', 'thresholdPercent', 'maxTotalSeats', 'maxOverrepresentationPoints', 'tierLabels', 'prRegionNoun', 'vacantDistrictSeats'].includes(key)) {
            errors.push(`districts.json: ${countryName} parallelMixed has unknown key ${key}`);
          }
        }
        if (parallel.tierLabels !== undefined) {
          if (!parallel.tierLabels || typeof parallel.tierLabels !== 'object' || Array.isArray(parallel.tierLabels)
            || typeof parallel.tierLabels.first !== 'string' || !parallel.tierLabels.first.trim()
            || typeof parallel.tierLabels.second !== 'string' || !parallel.tierLabels.second.trim()) {
            errors.push(`districts.json: ${countryName} parallelMixed.tierLabels must have non-empty first and second labels`);
          }
        }
        if (parallel.prRegionNoun !== undefined
          && (typeof parallel.prRegionNoun !== 'string' || !parallel.prRegionNoun.trim())) {
          errors.push(`districts.json: ${countryName} parallelMixed.prRegionNoun must be a non-empty string`);
        }
        if (parallel.nationalPr !== undefined && typeof parallel.nationalPr !== 'boolean') {
          errors.push(`districts.json: ${countryName} parallelMixed.nationalPr must be a boolean`);
        }
        if (parallel.thresholdPercent !== undefined
          && (typeof parallel.thresholdPercent !== 'number' || !Number.isFinite(parallel.thresholdPercent)
            || parallel.thresholdPercent < 0 || parallel.thresholdPercent > 100)) {
          errors.push(`districts.json: ${countryName} parallelMixed.thresholdPercent must be between 0 and 100`);
        }
        if (parallel.maxTotalSeats !== undefined
          && (!Number.isInteger(parallel.maxTotalSeats) || parallel.maxTotalSeats <= 0)) {
          errors.push(`districts.json: ${countryName} parallelMixed.maxTotalSeats must be a positive integer`);
        }
        if (parallel.maxOverrepresentationPoints !== undefined
          && (typeof parallel.maxOverrepresentationPoints !== 'number'
            || !Number.isFinite(parallel.maxOverrepresentationPoints)
            || parallel.maxOverrepresentationPoints < 0
            || parallel.maxOverrepresentationPoints > 100)) {
          errors.push(`districts.json: ${countryName} parallelMixed.maxOverrepresentationPoints must be between 0 and 100`);
        }
        if (parallel.vacantDistrictSeats !== undefined
          && (!Number.isInteger(parallel.vacantDistrictSeats) || parallel.vacantDistrictSeats < 0)) {
          errors.push(`districts.json: ${countryName} parallelMixed.vacantDistrictSeats must be a non-negative integer`);
        }
      }
    }
    if (config.semiLinked !== undefined) {
      const linked = config.semiLinked;
      if (!linked || typeof linked !== 'object' || Array.isArray(linked)) {
        errors.push(`districts.json: ${countryName} semiLinked must be an object`);
      } else {
        if (!Number.isInteger(linked.totalSeats) || linked.totalSeats <= 0) {
          errors.push(`districts.json: ${countryName} semiLinked.totalSeats must be a positive integer`);
        }
        if (!Number.isInteger(linked.prSeats) || linked.prSeats <= 0) {
          errors.push(`districts.json: ${countryName} semiLinked.prSeats must be a positive integer`);
        }
        if (Number.isInteger(linked.totalSeats) && Number.isInteger(linked.prSeats)
          && linked.totalSeats <= linked.prSeats) {
          errors.push(`districts.json: ${countryName} semiLinked.totalSeats must exceed prSeats`);
        }
        if (linked.linkagePercent !== undefined
          && (typeof linked.linkagePercent !== 'number' || !Number.isFinite(linked.linkagePercent)
            || linked.linkagePercent < 0 || linked.linkagePercent > 100)) {
          errors.push(`districts.json: ${countryName} semiLinked.linkagePercent must be between 0 and 100`);
        }
        if (linked.thresholdPercent !== undefined
          && (typeof linked.thresholdPercent !== 'number' || !Number.isFinite(linked.thresholdPercent)
            || linked.thresholdPercent < 0 || linked.thresholdPercent > 100)) {
          errors.push(`districts.json: ${countryName} semiLinked.thresholdPercent must be between 0 and 100`);
        }
        if (linked.thresholdConstituencyWins !== undefined
          && (!Number.isInteger(linked.thresholdConstituencyWins) || linked.thresholdConstituencyWins < 0)) {
          errors.push(`districts.json: ${countryName} semiLinked.thresholdConstituencyWins must be a non-negative integer`);
        }
        const modes = Array.isArray(config.modes) ? config.modes : [];
        if (modes.includes('semi-linked-mixed')) {
          if (!Array.isArray(config.districts) || linked.totalSeats !== config.districts.length + linked.prSeats) {
            errors.push(`districts.json: ${countryName} semiLinked.totalSeats must equal districts + prSeats`);
          }
          if (!Array.isArray(config.groups) || config.groups.length !== 1) {
            errors.push(`districts.json: ${countryName} semi-linked-mixed requires one national PR seat group`);
          } else {
            const group = config.groups[0];
            if (!group || group.seats !== linked.prSeats) {
              errors.push(`districts.json: ${countryName} semi-linked national group seats must equal semiLinked.prSeats`);
            }
            if (group && Array.isArray(group.districtIds)
              && Array.isArray(config.districts)
              && (group.districtIds.length !== config.districts.length
                || config.districts.some(district => !group.districtIds.includes(district.id)))) {
              errors.push(`districts.json: ${countryName} semi-linked national group must cover every district`);
            }
          }
        }
      }
    }
    if (config.compensatoryPr !== undefined) {
      const compensatory = config.compensatoryPr;
      if (!compensatory || typeof compensatory !== 'object' || Array.isArray(compensatory)) {
        errors.push(`districts.json: ${countryName} compensatoryPr must be an object`);
      } else {
        if (!Number.isInteger(compensatory.totalSeats) || compensatory.totalSeats <= 0) {
          errors.push(`districts.json: ${countryName} compensatoryPr.totalSeats must be a positive integer`);
        }
        if (!Number.isInteger(compensatory.nationalListSeats) || compensatory.nationalListSeats <= 0) {
          errors.push(`districts.json: ${countryName} compensatoryPr.nationalListSeats must be a positive integer`);
        }
        if (compensatory.maxRemainderSeats !== undefined
          && (!Number.isInteger(compensatory.maxRemainderSeats) || compensatory.maxRemainderSeats < 0)) {
          errors.push(`districts.json: ${countryName} compensatoryPr.maxRemainderSeats must be a non-negative integer`);
        }
        if (Number.isInteger(compensatory.totalSeats) && Number.isInteger(compensatory.nationalListSeats)
          && Array.isArray(config.groups)
          && config.groups.reduce((sum, group) => sum + (Number.isInteger(group?.seats) ? group.seats : 0), 0)
            + compensatory.nationalListSeats !== compensatory.totalSeats) {
          errors.push(`districts.json: ${countryName} compensatoryPr nationalListSeats plus group seats must equal totalSeats`);
        }
      }
    }
    if (config.thresholds !== undefined) {
      const thresholds = config.thresholds;
      if (!thresholds || typeof thresholds !== 'object' || Array.isArray(thresholds)) {
        errors.push(`districts.json: ${countryName} thresholds must be an object`);
      } else {
        for (const key of Object.keys(thresholds)) {
          if (key !== 'party' && key !== 'coalition') {
            errors.push(`districts.json: ${countryName} thresholds has unknown key ${key}`);
          }
        }
        if (typeof thresholds.party !== 'number' || !Number.isFinite(thresholds.party)
          || thresholds.party <= 0 || thresholds.party > 100) {
          errors.push(`districts.json: ${countryName} thresholds.party must be a percentage in (0, 100]`);
        }
        if (thresholds.coalition !== undefined
          && (typeof thresholds.coalition !== 'number' || !Number.isFinite(thresholds.coalition)
            || thresholds.coalition <= 0 || thresholds.coalition > 100)) {
          errors.push(`districts.json: ${countryName} thresholds.coalition must be a percentage in (0, 100]`);
        }
      }
    }
    if (config.listTier !== undefined) {
      const tier = config.listTier;
      if (!tier || typeof tier !== 'object' || Array.isArray(tier)) {
        errors.push(`districts.json: ${countryName} listTier must be an object`);
      } else {
        for (const key of Object.keys(tier)) {
          if (key !== 'seats' && key !== 'labels') {
            errors.push(`districts.json: ${countryName} listTier has unknown key ${key}`);
          }
        }
        if (!Number.isInteger(tier.seats) || tier.seats <= 0) {
          errors.push(`districts.json: ${countryName} listTier.seats must be a positive integer`);
        }
        if (tier.labels !== undefined) {
          if (!tier.labels || typeof tier.labels !== 'object' || Array.isArray(tier.labels)) {
            errors.push(`districts.json: ${countryName} listTier.labels must be an object`);
          } else {
            for (const field of ['first', 'second']) {
              if (typeof tier.labels[field] !== 'string' || !tier.labels[field].trim()) {
                errors.push(`districts.json: ${countryName} listTier.labels.${field} must be a non-empty string`);
              }
            }
            for (const key of Object.keys(tier.labels)) {
              if (key !== 'first' && key !== 'second') {
                errors.push(`districts.json: ${countryName} listTier.labels has unknown key ${key}`);
              }
            }
          }
        }
        const modes = Array.isArray(config.modes) ? config.modes : [];
        if (!modes.includes('district-pr')) {
          errors.push(`districts.json: ${countryName} listTier requires the district-pr mode`);
        }
        if (config.nationalList !== true) {
          errors.push(`districts.json: ${countryName} listTier requires nationalList: true`);
        }
        if (!Array.isArray(config.groups) || config.groups.length !== 1) {
          errors.push(`districts.json: ${countryName} listTier requires one national seat group`);
        } else {
          const group = config.groups[0];
          if (Number.isInteger(tier.seats) && Number.isInteger(group?.seats) && tier.seats >= group.seats) {
            errors.push(`districts.json: ${countryName} listTier.seats must be less than the group seat total`);
          }
          if (Array.isArray(config.districts) && group && Array.isArray(group.districtIds)
            && (group.districtIds.length !== config.districts.length
              || config.districts.some(district => !group.districtIds.includes(district.id)))) {
            errors.push(`districts.json: ${countryName} listTier national group must cover every district`);
          }
        }
      }
    }
    const districtIds = new Set();
    const knownBlocs = new Set((country.blocs ?? []).map(bloc => bloc.id));
    for (const district of Array.isArray(config.districts) ? config.districts : []) {
      if (!district || typeof district.id !== 'string' || !/^[a-z0-9-]+$/.test(district.id) || districtIds.has(district.id)) {
        errors.push(`districts.json: invalid or duplicate district id in ${countryName}`);
        continue;
      }
      districtIds.add(district.id);
      if (typeof district.name !== 'string' || !district.name.trim()) errors.push(`districts.json: ${countryName}/${district.id} has no name`);
      if (typeof district.weight !== 'number' || !Number.isFinite(district.weight) || district.weight <= 0) errors.push(`districts.json: ${countryName}/${district.id} has invalid weight`);
      if (typeof district.path !== 'string' || !district.path.startsWith('M')) errors.push(`districts.json: ${countryName}/${district.id} has invalid path`);
      if (!Array.isArray(district.label) || district.label.length !== 2) errors.push(`districts.json: ${countryName}/${district.id} has invalid label`);
      for (const field of ['nation', 'region', 'kind']) {
        if (district[field] !== undefined && (typeof district[field] !== 'string' || !district[field].trim())) {
          errors.push(`districts.json: ${countryName}/${district.id} has invalid ${field}`);
        }
      }
      if (district.seats !== undefined && (!Number.isInteger(district.seats) || district.seats < 1)) {
        errors.push(`districts.json: ${countryName}/${district.id} has invalid seats`);
      }
      if (district.method !== undefined && !['fptp', 'sntv', 'pr'].includes(district.method)) {
        errors.push(`districts.json: ${countryName}/${district.id} has invalid method ${JSON.stringify(district.method)}`);
      }
      if (district.presidentialMapRegion !== undefined
        && (typeof district.presidentialMapRegion !== 'string' || !district.presidentialMapRegion.trim())) {
        errors.push(`districts.json: ${countryName}/${district.id} has invalid presidentialMapRegion`);
      }
      if (district.method === 'sntv' && (!Number.isInteger(district.seats) || district.seats < 1)) {
        errors.push(`districts.json: ${countryName}/${district.id} sntv district must declare positive integer seats`);
      }
      if (district.method === 'sntv' && Array.isArray(config.modes) && !config.modes.includes('parallel-mixed')) {
        errors.push(`districts.json: ${countryName}/${district.id} sntv district requires parallel-mixed mode`);
      }
      if (district.method === 'pr' && (!Number.isInteger(district.seats) || district.seats < 1)) {
        errors.push(`districts.json: ${countryName}/${district.id} pr district must declare positive integer seats`);
      }
      if (district.method === 'pr' && Array.isArray(config.modes) && !config.modes.includes('district-block')) {
        errors.push(`districts.json: ${countryName}/${district.id} pr district requires district-block mode`);
      }
      const blocs = district.blocs ?? {};
      const blocSum = Object.values(blocs).reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0);
      if (Object.keys(blocs).length === 0 || Math.abs(blocSum - 1) > 0.01) errors.push(`districts.json: ${countryName}/${district.id} bloc shares must sum to 1`);
      for (const blocId of Object.keys(blocs)) {
        if (!knownBlocs.has(blocId)) errors.push(`districts.json: ${countryName}/${district.id} uses unknown bloc ${blocId}`);
      }
    }
    const groupIds = new Set((Array.isArray(config.groups) ? config.groups : [])
      .map(group => group?.id).filter(id => typeof id === 'string'));
    const validGroupRefs = (value, field, groupId) => {
      if (value === undefined) return;
      if (!Array.isArray(value) || value.length === 0
        || value.some(id => typeof id !== 'string' || !groupIds.has(id))) {
        errors.push(`districts.json: ${countryName}/${groupId} has invalid ${field}`);
      }
    };
    const covered = new Set();
    for (const group of Array.isArray(config.groups) ? config.groups : []) {
      if (!group || typeof group.id !== 'string' || typeof group.name !== 'string'
        || !Number.isInteger(group.seats) || group.seats < 1
        || (group.allocation !== undefined && !ALLOCATION_METHODS.includes(group.allocation))) {
        errors.push(`districts.json: invalid group in ${countryName}`);
        continue;
      }
      if (group.guaranteedSeats !== undefined && (!Number.isInteger(group.guaranteedSeats)
        || group.guaranteedSeats < 0 || group.guaranteedSeats > group.seats)) {
        errors.push(`districts.json: ${countryName}/${group.id} guaranteedSeats must be a non-negative integer no greater than seats`);
      }
      if (group.firstDivisor !== undefined && (typeof group.firstDivisor !== 'number'
        || !Number.isFinite(group.firstDivisor) || group.firstDivisor <= 0)) {
        errors.push(`districts.json: ${countryName}/${group.id} firstDivisor must be a positive number`);
      }
      if (group.integerQuota !== undefined && typeof group.integerQuota !== 'boolean') {
        errors.push(`districts.json: ${countryName}/${group.id} integerQuota must be a boolean`);
      }
      if (group.integerQuota === true && group.allocation !== 'hare-largest-remainder') {
        errors.push(`districts.json: ${countryName}/${group.id} integerQuota requires hare-largest-remainder`);
      }
      if (group.threshold !== undefined && (typeof group.threshold !== 'number'
        || !Number.isFinite(group.threshold) || group.threshold < 0 || group.threshold > 100)) {
        errors.push(`districts.json: ${countryName}/${group.id} threshold must be a percentage between 0 and 100`);
      }
      if (group.quotientThreshold !== undefined) {
        if (group.threshold !== undefined) {
          errors.push(`districts.json: ${countryName}/${group.id} cannot combine threshold and quotientThreshold`);
        }
        const quotientThreshold = group.quotientThreshold;
        if (!quotientThreshold || typeof quotientThreshold !== 'object' || Array.isArray(quotientThreshold)) {
          errors.push(`districts.json: ${countryName}/${group.id} quotientThreshold must be an object`);
        } else {
          for (const key of Object.keys(quotientThreshold)) {
            if (!['percent', 'rounding'].includes(key)) {
              errors.push(`districts.json: ${countryName}/${group.id} quotientThreshold has unknown key ${key}`);
            }
          }
          if (typeof quotientThreshold.percent !== 'number' || !Number.isFinite(quotientThreshold.percent)
            || quotientThreshold.percent <= 0 || quotientThreshold.percent > 100) {
            errors.push(`districts.json: ${countryName}/${group.id} quotientThreshold.percent must be a percentage in (0, 100]`);
          }
          if (quotientThreshold.rounding !== 'half-down') {
            errors.push(`districts.json: ${countryName}/${group.id} quotientThreshold.rounding must be "half-down"`);
          }
        }
      }
      validGroupRefs(group.thresholdVoteGroupIds, 'thresholdVoteGroupIds', group.id);
      if (group.thresholdException !== undefined) {
        const exception = group.thresholdException;
        if (!exception || typeof exception !== 'object' || Array.isArray(exception)) {
          errors.push(`districts.json: ${countryName}/${group.id} thresholdException must be an object`);
        } else {
          for (const key of Object.keys(exception)) {
            if (!['regionalGroupId', 'thresholdPercent', 'regionalOnly'].includes(key)) {
              errors.push(`districts.json: ${countryName}/${group.id} thresholdException has unknown key ${key}`);
            }
          }
          if (typeof exception.regionalGroupId !== 'string' || !groupIds.has(exception.regionalGroupId)) {
            errors.push(`districts.json: ${countryName}/${group.id} thresholdException.regionalGroupId must reference a group`);
          }
          if (typeof exception.thresholdPercent !== 'number' || !Number.isFinite(exception.thresholdPercent)
            || exception.thresholdPercent <= 0 || exception.thresholdPercent > 100) {
            errors.push(`districts.json: ${countryName}/${group.id} thresholdException.thresholdPercent must be a percentage in (0, 100]`);
          }
          if (exception.regionalOnly !== undefined && typeof exception.regionalOnly !== 'boolean') {
            errors.push(`districts.json: ${countryName}/${group.id} thresholdException.regionalOnly must be a boolean`);
          }
        }
      }
      if (group.majorityBonus !== undefined) {
        const bonus = group.majorityBonus;
        if (!bonus || typeof bonus !== 'object' || Array.isArray(bonus)
          || typeof bonus.thresholdPct !== 'number' || !Number.isFinite(bonus.thresholdPct)
          || bonus.thresholdPct <= 0 || bonus.thresholdPct > 100
          || !Number.isInteger(bonus.seats) || bonus.seats < 1 || bonus.seats > group.seats
          || !Number.isInteger(bonus.capSeats) || bonus.capSeats < bonus.seats || bonus.capSeats > 10000) {
          errors.push(`districts.json: ${countryName}/${group.id} has invalid majorityBonus`);
          continue;
        }
        validGroupRefs(bonus.voteGroupIds, 'majorityBonus.voteGroupIds', group.id);
        validGroupRefs(bonus.capGroupIds, 'majorityBonus.capGroupIds', group.id);
        if (bonus.sliding !== undefined) {
          const sliding = bonus.sliding;
          if (!sliding || typeof sliding !== 'object' || Array.isArray(sliding)
            || typeof sliding.stepPct !== 'number' || !Number.isFinite(sliding.stepPct)
            || sliding.stepPct <= 0 || sliding.stepPct > 100
            || !Number.isInteger(sliding.seatsPerStep) || sliding.seatsPerStep < 1
            || !Number.isInteger(sliding.maxSeats) || sliding.maxSeats < bonus.seats
            || sliding.maxSeats > group.seats || sliding.maxSeats > bonus.capSeats) {
            errors.push(`districts.json: ${countryName}/${group.id} has invalid majorityBonus.sliding`);
          }
        }
      }
      if (!Array.isArray(group.districtIds) || group.districtIds.length === 0) errors.push(`districts.json: ${countryName}/${group.id} has no districts`);
      for (const districtId of Array.isArray(group.districtIds) ? group.districtIds : []) {
        if (!districtIds.has(districtId)) errors.push(`districts.json: ${countryName}/${group.id} references unknown district ${districtId}`);
        if (covered.has(districtId)) errors.push(`districts.json: ${countryName} district ${districtId} belongs to multiple groups`);
        covered.add(districtId);
      }
    }
    if (offersDistrictMode) {
      for (const districtId of districtIds) {
        if (!covered.has(districtId)) errors.push(`districts.json: ${countryName} district ${districtId} is not in a seat group`);
      }
    }
    if (config.leveling !== undefined) {
      const leveling = config.leveling;
      if (!leveling || typeof leveling !== 'object' || Array.isArray(leveling)) {
        errors.push(`districts.json: ${countryName} leveling must be an object`);
      } else {
        const allowedKeys = new Set([
          'totalSeats', 'levelingSeats', 'thresholdPercent', 'firstDivisor', 'districtThresholdPercent',
          'overhang', 'placement', 'onePerDistrict', 'tierLabels', 'nationalAllocation',
          'constituencyWinQualifies', 'regions',
        ]);
        for (const key of Object.keys(leveling)) {
          if (!allowedKeys.has(key)) errors.push(`districts.json: ${countryName} leveling has unknown key ${key}`);
        }
        if (!Number.isInteger(leveling.totalSeats) || leveling.totalSeats <= 0) {
          errors.push(`districts.json: ${countryName} leveling.totalSeats must be a positive integer`);
        }
        if (!Number.isInteger(leveling.levelingSeats) || leveling.levelingSeats <= 0) {
          errors.push(`districts.json: ${countryName} leveling.levelingSeats must be a positive integer`);
        }
        if (typeof leveling.thresholdPercent !== 'number' || !Number.isFinite(leveling.thresholdPercent)
          || leveling.thresholdPercent <= 0 || leveling.thresholdPercent > 100) {
          errors.push(`districts.json: ${countryName} leveling.thresholdPercent must be a percentage in (0, 100]`);
        }
        if (typeof leveling.firstDivisor !== 'number' || !Number.isFinite(leveling.firstDivisor)
          || leveling.firstDivisor <= 0) {
          errors.push(`districts.json: ${countryName} leveling.firstDivisor must be a positive number`);
        }
        if (leveling.districtThresholdPercent !== undefined
          && (typeof leveling.districtThresholdPercent !== 'number'
            || !Number.isFinite(leveling.districtThresholdPercent)
            || leveling.districtThresholdPercent <= 0 || leveling.districtThresholdPercent > 100)) {
          errors.push(`districts.json: ${countryName} leveling.districtThresholdPercent must be a percentage in (0, 100]`);
        }
        if (!['return-surplus', 'exclude-overhang'].includes(leveling.overhang)) {
          errors.push(`districts.json: ${countryName} leveling.overhang must be return-surplus or exclude-overhang`);
        }
        if (!['comparison-number', 'weighted-quotient', 'danish-regions'].includes(leveling.placement)) {
          errors.push(`districts.json: ${countryName} leveling.placement must be comparison-number, weighted-quotient or danish-regions`);
        }
        if (leveling.onePerDistrict !== undefined && typeof leveling.onePerDistrict !== 'boolean') {
          errors.push(`districts.json: ${countryName} leveling.onePerDistrict must be a boolean`);
        }
        if (leveling.placement === 'weighted-quotient' && leveling.onePerDistrict !== true) {
          errors.push(`districts.json: ${countryName} leveling weighted-quotient placement requires onePerDistrict`);
        }
        if (leveling.onePerDistrict === true && leveling.placement !== 'weighted-quotient') {
          errors.push(`districts.json: ${countryName} leveling onePerDistrict requires weighted-quotient placement`);
        }
        if (leveling.nationalAllocation !== undefined
          && !['sainte-lague', 'hare-largest-remainder'].includes(leveling.nationalAllocation)) {
          errors.push(`districts.json: ${countryName} leveling.nationalAllocation must be sainte-lague or hare-largest-remainder`);
        }
        if (leveling.constituencyWinQualifies !== undefined
          && typeof leveling.constituencyWinQualifies !== 'boolean') {
          errors.push(`districts.json: ${countryName} leveling.constituencyWinQualifies must be a boolean`);
        }
        if (leveling.placement === 'danish-regions') {
          if (!Array.isArray(leveling.regions) || leveling.regions.length === 0) {
            errors.push(`districts.json: ${countryName} leveling danish-regions placement requires a regions array`);
          } else {
            const regionIds = new Set();
            const coveredDistricts = new Set();
            const knownDistricts = new Set((Array.isArray(config.districts) ? config.districts : [])
              .map(district => district?.id).filter(id => typeof id === 'string'));
            let regionLevelingTotal = 0;
            for (const region of leveling.regions) {
              if (!region || typeof region !== 'object' || Array.isArray(region)) {
                errors.push(`districts.json: ${countryName} leveling region must be an object`);
                continue;
              }
              if (typeof region.id !== 'string' || !region.id.trim() || regionIds.has(region.id)) {
                errors.push(`districts.json: ${countryName} leveling region has invalid or duplicate id`);
              } else {
                regionIds.add(region.id);
              }
              if (region.name !== undefined && (typeof region.name !== 'string' || !region.name.trim())) {
                errors.push(`districts.json: ${countryName} leveling region ${region.id} has invalid name`);
              }
              if (!Number.isInteger(region.levelingSeats) || region.levelingSeats <= 0) {
                errors.push(`districts.json: ${countryName} leveling region ${region.id} levelingSeats must be a positive integer`);
              } else {
                regionLevelingTotal += region.levelingSeats;
              }
              if (!Array.isArray(region.districtIds) || region.districtIds.length === 0) {
                errors.push(`districts.json: ${countryName} leveling region ${region.id} has no districtIds`);
              } else {
                for (const districtId of region.districtIds) {
                  if (!knownDistricts.has(districtId)) {
                    errors.push(`districts.json: ${countryName} leveling region ${region.id} references unknown district ${districtId}`);
                  } else if (coveredDistricts.has(districtId)) {
                    errors.push(`districts.json: ${countryName} leveling region ${region.id} repeats district ${districtId}`);
                  } else {
                    coveredDistricts.add(districtId);
                  }
                }
              }
            }
            if (knownDistricts.size > 0 && coveredDistricts.size !== knownDistricts.size) {
              errors.push(`districts.json: ${countryName} leveling regions must cover every district exactly once`);
            }
            if (Number.isInteger(leveling.levelingSeats) && regionLevelingTotal !== leveling.levelingSeats) {
              errors.push(`districts.json: ${countryName} leveling region seats must sum to leveling.levelingSeats (${leveling.levelingSeats})`);
            }
          }
        } else if (leveling.regions !== undefined) {
          errors.push(`districts.json: ${countryName} leveling.regions requires danish-regions placement`);
        }
        if (leveling.tierLabels !== undefined) {
          if (!leveling.tierLabels || typeof leveling.tierLabels !== 'object' || Array.isArray(leveling.tierLabels)) {
            errors.push(`districts.json: ${countryName} leveling.tierLabels must be an object`);
          } else {
            for (const field of ['first', 'second']) {
              if (typeof leveling.tierLabels[field] !== 'string' || !leveling.tierLabels[field].trim()) {
                errors.push(`districts.json: ${countryName} leveling.tierLabels.${field} must be a non-empty string`);
              }
            }
          }
        }
        if (Array.isArray(config.modes) && config.modes.length && !config.modes.includes('district-pr')) {
          errors.push(`districts.json: ${countryName} leveling requires the district-pr mode`);
        }
        if (Number.isInteger(leveling.totalSeats) && Number.isInteger(leveling.levelingSeats)
          && Array.isArray(config.groups)) {
          const fixedSeats = config.groups.reduce((sum, group) =>
            sum + (Number.isInteger(group?.seats) ? group.seats : 0), 0);
          if (fixedSeats + leveling.levelingSeats !== leveling.totalSeats) {
            errors.push(`districts.json: ${countryName} leveling.totalSeats must equal group seats + levelingSeats`);
          }
        }
        if (Array.isArray(config.districts) && Array.isArray(config.groups)
          && (config.groups.length !== config.districts.length
            || config.groups.some(group => !Array.isArray(group?.districtIds) || group.districtIds.length !== 1))) {
          errors.push(`districts.json: ${countryName} leveling requires one single-district seat group per district`);
        }
        if (leveling.onePerDistrict === true && Array.isArray(config.districts)
          && Number.isInteger(leveling.levelingSeats) && leveling.levelingSeats !== config.districts.length) {
          errors.push(`districts.json: ${countryName} leveling.onePerDistrict requires one leveling seat per district`);
        }
      }
    }
    if (config.unitWords !== undefined) {
      validateUnitWords(`districts.json: ${countryName} unitWords`, config.unitWords);
    }
    if (config.modeLayers !== undefined) {
      const layers = config.modeLayers;
      if (!layers || typeof layers !== 'object' || Array.isArray(layers)) {
        errors.push(`districts.json: ${countryName} modeLayers must be an object`);
      } else {
        for (const [mode, layer] of Object.entries(layers)) {
          if (!ELECTION_MODES.includes(mode)) {
            errors.push(`districts.json: ${countryName} modeLayers has unknown mode ${mode}`);
            continue;
          }
          if (Array.isArray(config.modes) && config.modes.length && !config.modes.includes(mode)) {
            errors.push(`districts.json: ${countryName} modeLayers.${mode} is not offered in modes`);
          }
          if (!layer || typeof layer !== 'object' || Array.isArray(layer)) {
            errors.push(`districts.json: ${countryName} modeLayers.${mode} must be an object`);
            continue;
          }
          const layerDistricts = Array.isArray(layer.districts) ? layer.districts : [];
          const layerGroups = Array.isArray(layer.groups) ? layer.groups : [];
          if (!layerDistricts.length) errors.push(`districts.json: ${countryName} modeLayers.${mode} needs districts`);
          if (!layerGroups.length) errors.push(`districts.json: ${countryName} modeLayers.${mode} needs groups`);
          if (layer.unitWords !== undefined) {
            validateUnitWords(`districts.json: ${countryName} modeLayers.${mode}.unitWords`, layer.unitWords);
          }
          const layerIds = new Set();
          const knownBlocs = new Set((country.blocs ?? []).map(bloc => bloc.id));
          for (const district of layerDistricts) {
            if (!district || typeof district.id !== 'string' || !/^[a-z0-9-]+$/.test(district.id)
              || layerIds.has(district.id)) {
              errors.push(`districts.json: invalid or duplicate district id in ${countryName} modeLayers.${mode}`);
              continue;
            }
            layerIds.add(district.id);
            if (typeof district.name !== 'string' || !district.name.trim()) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has no name`);
            }
            if (typeof district.weight !== 'number' || !Number.isFinite(district.weight) || district.weight <= 0) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid weight`);
            }
            if (typeof district.path !== 'string' || !district.path.startsWith('M')) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid path`);
            }
            if (!Array.isArray(district.label) || district.label.length !== 2) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid label`);
            }
            for (const field of ['nation', 'region', 'kind']) {
              if (district[field] !== undefined && (typeof district[field] !== 'string' || !district[field].trim())) {
                errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid ${field}`);
              }
            }
            if (district.seats !== undefined && (!Number.isInteger(district.seats) || district.seats < 1)) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid seats`);
            }
            if (district.method !== undefined && !['fptp', 'sntv', 'pr'].includes(district.method)) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} has invalid method ${JSON.stringify(district.method)}`);
            }
            const blocs = district.blocs ?? {};
            const blocSum = Object.values(blocs).reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0);
            if (Object.keys(blocs).length === 0 || Math.abs(blocSum - 1) > 0.01) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} bloc shares must sum to 1`);
            }
            for (const blocId of Object.keys(blocs)) {
              if (!knownBlocs.has(blocId)) {
                errors.push(`districts.json: ${countryName} modeLayers.${mode}/${district.id} uses unknown bloc ${blocId}`);
              }
            }
          }
          const layerGroupIds = new Set();
          const covered = new Set();
          for (const group of layerGroups) {
            if (!group || typeof group.id !== 'string' || layerGroupIds.has(group.id)
              || typeof group.name !== 'string' || !group.name.trim()
              || !Number.isInteger(group.seats) || group.seats < 1
              || (group.allocation !== undefined && !ALLOCATION_METHODS.includes(group.allocation))) {
              errors.push(`districts.json: invalid group in ${countryName} modeLayers.${mode}`);
              continue;
            }
            layerGroupIds.add(group.id);
            if (group.guaranteedSeats !== undefined && (!Number.isInteger(group.guaranteedSeats)
              || group.guaranteedSeats < 0 || group.guaranteedSeats > group.seats)) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}.${group.id} guaranteedSeats must be a non-negative integer no greater than seats`);
            }
            if (!Array.isArray(group.districtIds) || !group.districtIds.length) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode}.${group.id} has no districts`);
              continue;
            }
            for (const districtId of group.districtIds) {
              if (!layerIds.has(districtId)) {
                errors.push(`districts.json: ${countryName} modeLayers.${mode}.${group.id} references unknown district ${districtId}`);
              }
              if (covered.has(districtId)) {
                errors.push(`districts.json: ${countryName} modeLayers.${mode} district ${districtId} belongs to multiple groups`);
              }
              covered.add(districtId);
            }
          }
          for (const districtId of layerIds) {
            if (!covered.has(districtId)) {
              errors.push(`districts.json: ${countryName} modeLayers.${mode} district ${districtId} is not in a seat group`);
            }
          }
        }
      }
    }
  }
}

if (countries) {
  for (const [name, country] of Object.entries(countries)) {
    const title = country?.headOfGovernmentTitle;
    if (typeof title !== 'string' || !title.trim()) {
      errors.push(`countries.json: ${name} is missing headOfGovernmentTitle`);
    }
    if (country?.participation !== undefined && (typeof country.participation !== 'number' || !Number.isFinite(country.participation) || country.participation < 0.35 || country.participation > 0.98)) {
      errors.push(`countries.json: ${name} has invalid participation (${country.participation}; expected 0.35..0.98)`);
    }
    if (hasInertBlocKeys(country?.blocs)) {
      errors.push(`countries.json: ${name} still has turnout/partyAffinity in a bloc`);
    }
  }
}

if (parties) {
  for (const [listName, list] of Object.entries(parties)) {
    if (!Array.isArray(list)) {
      errors.push(`parties.json: ${listName} is not an array`);
      continue;
    }
    for (const [index, party] of list.entries()) {
      if (!party || typeof party.party !== 'string' || !party.party.trim()) {
        errors.push(`parties.json: ${listName}[${index}] has no party name`);
      }
      if (typeof party?.colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(party.colour)) {
        errors.push(`parties.json: ${listName}[${index}] has invalid colour`);
      }
      const hasAxes = AXES.every((axis) => typeof party?.[axis] === 'number');
      const hasValuesArray = Array.isArray(party?.vals) && party.vals.length === 7;
      if (!hasAxes && !hasValuesArray) {
        errors.push(`parties.json: ${listName}[${index}] has invalid values`);
      }
      if (party?.coalition !== undefined && typeof party.coalition !== 'boolean') {
        errors.push(`parties.json: ${listName}[${index}] coalition must be a boolean`);
      }
      if (party?.coalition === true && !districts?.countries?.[listName]?.thresholds?.coalition) {
        errors.push(`parties.json: ${listName}[${index}] marks a coalition but ${listName} has no coalition threshold`);
      }
      if (party?.scope !== undefined) {
        if (!Array.isArray(party.scope)
          || party.scope.some(place => typeof place !== 'string' || !place.trim() || place.trim() !== place)) {
          errors.push(`parties.json: ${listName}[${index}] scope must be an array of non-empty strings`);
        } else {
          const seenPlaces = new Set();
          for (const place of party.scope) {
            const key = place.normalize('NFC').toLowerCase();
            if (seenPlaces.has(key)) errors.push(`parties.json: ${listName}[${index}] repeats scope ${place}`);
            seenPlaces.add(key);
          }
          const config = districts?.countries?.[listName];
          const knownPlaces = config && Array.isArray(config.districts)
            ? new Set(config.districts.flatMap(district => [district?.nation, district?.region])
              .filter(place => typeof place === 'string' && place.trim()))
            : undefined;
          if (knownPlaces?.size) {
            for (const place of party.scope) {
              if (!knownPlaces.has(place)) {
                errors.push(`parties.json: ${listName}[${index}] scope ${place} does not match a district nation or region`);
              }
            }
          }
        }
      }
    }
  }
}

const VALID_ROLES = new Set(['government', 'opposition', 'challenger', 'any']);

// Event categories drive trend weighting and axis targeting in event selection.
// If almost every event matches almost every axis the weighting is a no-op, so
// the spread across the deck is treated as a data invariant.
const EVENT_AXIS_MIN_EVENTS = 10;
const EVENT_AXIS_MAX_SHARE = 0.65;
const eventAxisCounts = Object.fromEntries(AXES.map((axis) => [axis, 0]));

if (!Array.isArray(events)) {
  errors.push('events.json: expected an array of events');
} else {
  for (const [index, event] of events.entries()) {
    if (!event || !Array.isArray(event.choices) || event.choices.length === 0) {
      errors.push(`events.json: event ${index} has no choices`);
    }
    if (event?.role !== undefined && !VALID_ROLES.has(event.role)) {
      errors.push(`events.json: event ${index} has invalid role ${event.role}`);
    }
    if (event?.modern !== undefined && typeof event.modern !== 'boolean') {
      errors.push(`events.json: event ${index} has an invalid modern setting flag`);
    }
    const categories = event?.categories;
    if (!Array.isArray(categories) || categories.length === 0) {
      errors.push(`events.json: event ${index} has no categories`);
    } else {
      if (categories.length > 3) {
        errors.push(`events.json: event ${index} has ${categories.length} categories (max 3)`);
      }
      const uniqueCategories = new Set(categories);
      if (uniqueCategories.size !== categories.length) {
        errors.push(`events.json: event ${index} repeats a category`);
      }
      for (const category of uniqueCategories) {
        if (!AXES.includes(category)) {
          errors.push(`events.json: event ${index} has unknown category ${category}`);
        } else {
          eventAxisCounts[category] += 1;
        }
      }
    }
    const choices = Array.isArray(event?.choices) ? event.choices : [];
    for (const [choiceIndex, choice] of choices.entries()) {
      if (choice?.approval !== undefined && typeof choice.approval !== 'number') {
        errors.push(`events.json: event ${index} choice ${choiceIndex} has a non-numeric approval`);
      }
    }
  }

  for (const axis of AXES) {
    const count = eventAxisCounts[axis];
    if (count < EVENT_AXIS_MIN_EVENTS) {
      errors.push(
        `events.json: only ${count} events are tagged ${axis} ` +
        `(need at least ${EVENT_AXIS_MIN_EVENTS})`
      );
    }
    if (events.length > 0 && count / events.length > EVENT_AXIS_MAX_SHARE) {
      errors.push(
        `events.json: ${axis} is on ${Math.round((count / events.length) * 100)}% of events ` +
        `(max ${Math.round(EVENT_AXIS_MAX_SHARE * 100)}%) — trend weighting stops discriminating`
      );
    }
  }
}

// ── stories.json ────────────────────────────────────────────────────────────
const STORY_KINDS = new Set(['crisis', 'scandal', 'economy', 'sport', 'culture', 'foreign', 'disaster', 'policy']);
/** Tokens the story engine supplies at render time (see storyEngine.RUNTIME_TOKENS). */
const RUNTIME_TOKENS = new Set([
  'player_party', 'player_name', 'gov_party', 'gov_list', 'lead_party', 'lead_title', 'lead_officeholder',
  'newspaper', 'role_word', 'junior_partner', 'week', 'approval',
  'approval_clause', 'country', 'turnout_bloc', 'turnout_drop', 'split_parent', 'split_parties', 'choice_text',
]);
const storyTokenPool = new Set([...RUNTIME_TOKENS, ...Object.keys(eventVariables?.generic ?? {})]);

let currentStoryVariables = new Set();

function checkStoryTokens(where, text) {
  if (typeof text !== 'string') {
    errors.push(`stories.json: ${where} is not a string`);
    return;
  }
  for (const match of text.matchAll(/\{(\w+)\}/g)) {
    const token = match[1];
    if (!storyTokenPool.has(token)) {
      errors.push(`stories.json: ${where} uses unknown variable {${token}}`);
    } else if (!RUNTIME_TOKENS.has(token) && !currentStoryVariables.has(token)) {
      errors.push(`stories.json: ${where} uses undeclared variable {${token}} (add it to the story's variables)`);
    }
  }
}

function checkBeat(where, beat) {
  if (!beat || !Array.isArray(beat.headlines) || beat.headlines.length === 0) {
    errors.push(`stories.json: ${where} has no headlines`);
    return;
  }
  for (const [i, headline] of beat.headlines.entries()) checkStoryTokens(`${where}.headlines[${i}]`, headline);
  for (const group of ['leftHeadlines', 'rightHeadlines', 'details']) {
    if (beat[group] === undefined) continue;
    if (!Array.isArray(beat[group])) {
      errors.push(`stories.json: ${where}.${group} is not an array`);
      continue;
    }
    for (const [i, line] of beat[group].entries()) checkStoryTokens(`${where}.${group}[${i}]`, line);
  }
}

if (stories) {
  const list = Array.isArray(stories.stories) ? stories.stories : null;
  if (!list) {
    errors.push('stories.json: missing "stories" array');
  } else if (list.length < 16) {
    errors.push(`stories.json: only ${list.length} stories (expected at least 16)`);
  } else {
    const ids = new Set();
    for (const story of list) {
      const id = story?.id;
      if (typeof id !== 'string' || !id) {
        errors.push('stories.json: a story has no id');
        continue;
      }
      if (ids.has(id)) errors.push(`stories.json: duplicate story id ${id}`);
      ids.add(id);
      if (typeof story.title !== 'string' || !story.title) errors.push(`stories.json: ${id} has no title`);
      if (!STORY_KINDS.has(story.kind)) errors.push(`stories.json: ${id} has invalid kind ${story.kind}`);
      if (!VALID_ROLES.has(story.role ?? 'any')) errors.push(`stories.json: ${id} has invalid role ${story.role}`);
      if (story.countries !== undefined && (!Array.isArray(story.countries) || !story.countries.length
        || story.countries.some(country => typeof country !== 'string' || (countries && !Object.hasOwn(countries, country))))) {
        errors.push(`stories.json: ${id} lists an unknown or invalid country`);
      }
      if (story.requires !== undefined && !['coalition', 'pivotal-partner', 'turnout-drop', 'party-split'].includes(story.requires)) {
        errors.push(`stories.json: ${id} has an unknown campaign requirement`);
      }
      for (const axis of story.categories ?? []) {
        if (!AXES.includes(axis)) errors.push(`stories.json: ${id} has unknown category ${axis}`);
      }
      currentStoryVariables = new Set(Array.isArray(story.variables) ? story.variables : []);
      if (story.placeTag !== undefined && (!placeTags.has(story.placeTag) || !currentStoryVariables.has('city'))) {
        errors.push(`stories.json: ${id} needs a known place tag and a city variable`);
      }
      for (const variable of story.variables ?? []) {
        if (!storyTokenPool.has(variable)) errors.push(`stories.json: ${id} declares unknown variable {${variable}}`);
      }
      for (const [variable, value] of Object.entries(story.fixedVariables ?? {})) {
        if (!currentStoryVariables.has(variable) || typeof value !== 'string' || !value.trim()) {
          errors.push(`stories.json: ${id} has invalid fixed variable {${variable}}`);
        }
      }
      if (!Array.isArray(story.beats) || story.beats.length < 4) {
        errors.push(`stories.json: ${id} needs at least 4 beats`);
      } else {
        story.beats.forEach((beat, index) => checkBeat(`${id}.beats[${index}]`, beat));
      }
      const climax = story.climax;
      if (!climax || typeof climax.beat !== 'number') {
        errors.push(`stories.json: ${id} has no climax beat`);
      } else if (Array.isArray(story.beats) && (climax.beat < 1 || climax.beat >= story.beats.length)) {
        errors.push(`stories.json: ${id} climax beat ${climax.beat} is outside its beats`);
      }
      const event = climax?.event;
      if (!event) {
        errors.push(`stories.json: ${id} has no climax event`);
      } else {
        checkStoryTokens(`${id}.climax.title`, event.title);
        checkStoryTokens(`${id}.climax.description`, event.description);
        if (!Array.isArray(event.choices) || event.choices.length < 2) {
          errors.push(`stories.json: ${id} climax event needs at least 2 choices`);
        }
        for (const [i, choice] of (event.choices ?? []).entries()) {
          checkStoryTokens(`${id}.climax.choices[${i}]`, choice.text);
          if (choice.governmentText) checkStoryTokens(`${id}.climax.choices[${i}].governmentText`, choice.governmentText);
          if (choice.oppositionText) checkStoryTokens(`${id}.climax.choices[${i}].oppositionText`, choice.oppositionText);
          if (choice.challengerText) checkStoryTokens(`${id}.climax.choices[${i}].challengerText`, choice.challengerText);
          if (choice.coalitionResponse !== undefined && !['concede', 'dare', 'leak'].includes(choice.coalitionResponse)) {
            errors.push(`stories.json: ${id} choice ${i} has an invalid coalition response`);
          }
          if (typeof choice.boost !== 'number') errors.push(`stories.json: ${id} choice ${i} has no numeric boost`);
          for (const key of Object.keys(choice.effect ?? {})) {
            if (!AXES.includes(key)) errors.push(`stories.json: ${id} choice ${i} has unknown effect axis ${key}`);
          }
        }
      }
      if (climax?.choiceAftermath !== undefined) {
        if (!Array.isArray(climax.choiceAftermath) || climax.choiceAftermath.length !== (event?.choices?.length ?? 0)) {
          errors.push(`stories.json: ${id} needs one authored aftermath per decision`);
        } else {
          climax.choiceAftermath.forEach((beats, index) => {
            if (!Array.isArray(beats) || !beats.length) errors.push(`stories.json: ${id}.choiceAftermath[${index}] is empty`);
            else beats.forEach((beat, beatIndex) => checkBeat(`${id}.choiceAftermath[${index}][${beatIndex}]`, beat));
          });
        }
      }
      for (const stance of ['strong', 'moderate', 'soft']) {
        const beats = story.aftermath?.[stance];
        if (!Array.isArray(beats) || beats.length === 0) {
          errors.push(`stories.json: ${id} aftermath.${stance} is empty`);
          continue;
        }
        beats.forEach((beat, index) => checkBeat(`${id}.aftermath.${stance}[${index}]`, beat));
      }
    }
  }
}

if (countries && eventVariables) {
  const countryKeys = new Set(Object.keys(countries));
  const variableKeys = new Set(Object.keys(eventVariables.countrySpecific ?? {}));
  for (const key of countryKeys) {
    if (!variableKeys.has(key)) errors.push(`event_variables.json: missing countrySpecific key ${key}`);
  }
  for (const key of variableKeys) {
    if (!countryKeys.has(key)) errors.push(`event_variables.json: unknown countrySpecific key ${key}`);
  }
}

// ── party_names.json ─────────────────────────────────────────────────────────
const LEXICON_FIELDS = {
  modifiers: 5,
  nouns: 4,
  themes: 3,
};

function checkLexicon(where, lexicon) {
  if (!lexicon || typeof lexicon !== 'object' || Array.isArray(lexicon)) {
    errors.push(`party_names.json: ${where} is not an object`);
    return;
  }
  for (const [field, minimum] of Object.entries(LEXICON_FIELDS)) {
    const list = lexicon[field];
    if (!Array.isArray(list)) {
      errors.push(`party_names.json: ${where}.${field} is not an array`);
      continue;
    }
    if (list.length < minimum) {
      errors.push(`party_names.json: ${where}.${field} needs at least ${minimum} entries`);
    }
    const seen = new Set();
    for (const [index, word] of list.entries()) {
      if (typeof word !== 'string') {
        errors.push(`party_names.json: ${where}.${field}[${index}] is not a string`);
        continue;
      }
      const trimmed = word.trim();
      if (!trimmed) errors.push(`party_names.json: ${where}.${field}[${index}] is empty`);
      else if (trimmed.length < 2 || trimmed.length > 28) {
        errors.push(`party_names.json: ${where}.${field}[${index}] "${trimmed}" is outside 2–28 characters`);
      }
      if (/[{}]/.test(trimmed)) errors.push(`party_names.json: ${where}.${field}[${index}] contains braces`);
      if (seen.has(trimmed.toLowerCase())) errors.push(`party_names.json: ${where}.${field} has duplicate "${trimmed}"`);
      seen.add(trimmed.toLowerCase());
    }
  }
  if (lexicon.legacy !== undefined && !Array.isArray(lexicon.legacy)) {
    errors.push(`party_names.json: ${where}.legacy is not an array`);
  }
}

if (partyNames) {
  if (partyNames.schemaVersion !== 1) {
    errors.push('party_names.json: schemaVersion must be 1');
  }
  checkLexicon('generic', partyNames.generic);
  const lexicons = partyNames.countries;
  if (!lexicons || typeof lexicons !== 'object' || Array.isArray(lexicons)) {
    errors.push('party_names.json: missing "countries" object');
  } else if (countries) {
    const countryKeys = new Set(Object.keys(countries));
    const lexiconKeys = new Set(Object.keys(lexicons));
    for (const key of countryKeys) {
      if (!lexiconKeys.has(key)) errors.push(`party_names.json: missing lexicon for ${key}`);
    }
    for (const key of lexiconKeys) {
      if (!countryKeys.has(key)) errors.push(`party_names.json: unknown country ${key}`);
    }
    for (const [key, lexicon] of Object.entries(lexicons)) {
      checkLexicon(key, lexicon);
    }
  }
}

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} error(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  const partyCount = parties
    ? Object.values(parties).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0)
    : 0;
  console.log(
    `Data valid: ${Object.keys(countries ?? {}).length} countries, ` +
    `${Object.keys(parties ?? {}).length} party lists / ${partyCount} parties, ` +
    `${(events ?? []).length} events, ` +
    `${(stories?.stories ?? []).length} story arcs, ` +
    `${Object.keys(eventVariables?.countrySpecific ?? {}).length} country variable sets, ` +
    `${Object.keys(partyNames?.countries ?? {}).length} party-name lexicons, ` +
    `${Object.keys(districts?.countries ?? {}).length} district maps.`
  );
  console.log(
    `Event categories: ${AXES.map((axis) => `${axis} ${eventAxisCounts[axis]}`).join(', ')}`
  );

  // `--names` prints the raw vocabulary per country so reviewers can eyeball the
  // flavour without duplicating the name-composition logic here.
  if (process.argv.includes('--names') && partyNames?.countries) {
    for (const [country, lexicon] of Object.entries(partyNames.countries)) {
      console.log(
        `${country}: ${lexicon.modifiers.join(', ')} | ${lexicon.nouns.join(', ')}` +
        `${lexicon.themes?.length ? ` | ${lexicon.themes.join(', ')}` : ''}`
      );
    }
  }
}
