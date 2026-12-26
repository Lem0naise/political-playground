#!/usr/bin/env python3
"""Build the Finland Eduskunta district map in src/data/districts.json.

Finland's 200-seat Parliament (Eduskunta) is elected in 13 multi-member
electoral districts (vaalipiirit): 12 mainland districts and Åland. Each district
allocates its apportioned seats by the D'Hondt highest-averages method with no
national threshold. The 2027 election apportionment is set by Government Decree
968/2026 (5 November 2026, in force 6 November 2026 - 30 April 2027): 199 seats
across the 12 mainland districts plus Åland's fixed single seat.

Geometry comes from Statistics Finland's open WFS municipality and electoral
district layers (kunta4500k_2026 and vaalipiiri4500k_2026, EPSG:3067, CC BY 4.0).
The 13 districts are rebuilt by dissolving the 308 municipalities according to
the legal district composition in Vaalilaki (714/1998) section 5, using the
official vaalit.fi municipality list effective 1 January 2027 stored in
scripts/data/finland-vaalipiirit-2027.json. The dissolved municipality unions are
checked against the Statistics Finland electoral-district layer. The reference
file also holds official 2023 district-level party votes and 2023 eligible-voter
counts. Local bloc profiles are a documented party-vote-to-game-bloc heuristic,
not official survey data or an election replay.

Usage: python3 scripts/build-finland-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import unicodedata
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/finland-vaalipiirit-2027.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/finland')
CACHE.mkdir(parents=True, exist_ok=True)

WFS_BASE = 'https://geo.stat.fi/geoserver/tilastointialueet/wfs'
SOURCES = {
    'municipalities': (
        CACHE / 'kunta4500k_2026.geojson',
        f'{WFS_BASE}?service=WFS&version=2.0.0&request=GetFeature'
        '&typeNames=tilastointialueet:kunta4500k_2026&outputFormat=application/json',
    ),
    'districts': (
        CACHE / 'vaalipiiri4500k_2026.geojson',
        f'{WFS_BASE}?service=WFS&version=2.0.0&request=GetFeature'
        '&typeNames=tilastointialueet:vaalipiiri4500k_2026&outputFormat=application/json',
    ),
}

BLOC_IDS = [
    'helsinki_progressives',
    'security_first_conservatives',
    'welfare_loyalists',
    'rural_traditionalists',
    'nordic_industrial_workers',
]

# Official 2027 apportionment (Valtioneuvoston asetus 968/2026) keyed by code.
SEATS_2027 = {
    '01': 23,  # Helsinki
    '02': 37,  # Uusimaa
    '03': 18,  # Varsinais-Suomi
    '04': 8,   # Satakunta
    '05': 1,   # Åland
    '06': 13,  # Häme
    '07': 20,  # Pirkanmaa
    '08': 15,  # Kaakkois-Suomi
    '09': 15,  # Savo-Karjala
    '10': 16,  # Vaasa
    '11': 10,  # Keski-Suomi
    '12': 18,  # Oulu
    '13': 6,   # Lappi
}
MUNICIPALITY_COUNTS = {
    '01': 1,
    '02': 25,
    '03': 27,
    '04': 16,
    '05': 16,
    '06': 21,
    '07': 23,
    '08': 26,
    '09': 32,
    '10': 40,
    '11': 22,
    '12': 38,
    '13': 21,
}

# Heuristic mapping from the nine 2023 parliamentary parties (plus Åland's four
# local lists) to the five FINLAND game blocs. Weights sum to 1 per party. The
# game has four party rosters but five voter blocs; each party's vote is split
# across the blocs that best match its social base and ideology. Minor lists
# that won no seats are omitted and the mapped votes are renormalised.
PARTY_TO_BLOC = {
    'kokoomus': {
        'security_first_conservatives': 0.85,
        'helsinki_progressives': 0.15,
    },
    'sdp': {
        'welfare_loyalists': 0.80,
        'nordic_industrial_workers': 0.20,
    },
    'ps': {
        'security_first_conservatives': 0.50,
        'rural_traditionalists': 0.50,
    },
    'keskusta': {
        'rural_traditionalists': 0.85,
        'welfare_loyalists': 0.15,
    },
    'vihreat': {
        'helsinki_progressives': 0.80,
        'welfare_loyalists': 0.20,
    },
    'vasemmistoliitto': {
        'nordic_industrial_workers': 0.35,
        'welfare_loyalists': 0.35,
        'helsinki_progressives': 0.30,
    },
    'rkp': {
        'security_first_conservatives': 0.35,
        'helsinki_progressives': 0.25,
        'rural_traditionalists': 0.25,
        'welfare_loyalists': 0.15,
    },
    'kd': {
        'security_first_conservatives': 0.55,
        'rural_traditionalists': 0.45,
    },
    'liike_nyt': {
        'security_first_conservatives': 0.60,
        'nordic_industrial_workers': 0.15,
        'helsinki_progressives': 0.15,
        'rural_traditionalists': 0.10,
    },
    'aland_fa': {
        'rural_traditionalists': 0.50,
        'security_first_conservatives': 0.20,
        'helsinki_progressives': 0.12,
        'welfare_loyalists': 0.10,
        'nordic_industrial_workers': 0.08,
    },
    'aland_hi': {
        'helsinki_progressives': 0.70,
        'welfare_loyalists': 0.15,
        'nordic_industrial_workers': 0.05,
        'rural_traditionalists': 0.05,
        'security_first_conservatives': 0.05,
    },
    'aland_os': {
        'security_first_conservatives': 0.55,
        'rural_traditionalists': 0.30,
        'helsinki_progressives': 0.05,
        'welfare_loyalists': 0.05,
        'nordic_industrial_workers': 0.05,
    },
    'aland_vj': {
        'welfare_loyalists': 0.60,
        'nordic_industrial_workers': 0.20,
        'helsinki_progressives': 0.10,
        'rural_traditionalists': 0.05,
        'security_first_conservatives': 0.05,
    },
}


def fetch_cached(path: Path, url: str) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        path.write_bytes(response.read())


def slugify(text: str) -> str:
    normalized = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('ascii')
    return re.sub(r'[^a-z0-9]+', '-', normalized.lower()).strip('-')


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values.get(key, 0.0) for key in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Finland district bloc profile has no mapped votes')
    return {key: values.get(key, 0.0) / total for key in BLOC_IDS}


def round_blocs(values: dict[str, float]) -> dict[str, float]:
    rounded = {key: round(values.get(key, 0.0), 4) for key in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        raise RuntimeError(f'Rounded Finland bloc profile has non-positive share: {rounded}')
    return rounded


def bloc_profile(party_votes: dict[str, int]) -> dict[str, float]:
    values = {key: 0.0 for key in BLOC_IDS}
    for party, votes in party_votes.items():
        if not votes:
            continue
        weights = PARTY_TO_BLOC.get(party)
        if weights is None:
            continue
        for bloc, weight in weights.items():
            values[bloc] += votes * weight
    return normalize_blocs(values)


def calibrate_profiles(
    profiles: dict[str, dict[str, float]], weights: dict[str, int], targets: dict[str, float],
) -> dict[str, dict[str, float]]:
    """Iterative proportional fitting: electorate-weighted district mean -> targets.

    Raw 2023 party-vote profiles preserve local geography, but their national
    average differs from the shipped FINLAND game bloc weights. Multiplying each
    bloc column by a common factor per iteration (then renormalising each
    district to 1) keeps within-district relative tendencies while matching the
    country model's national mix exactly.
    """
    total_w = sum(weights.values())
    if total_w <= 0:
        raise RuntimeError('Finland district weights must sum to a positive value')
    target_total = sum(targets.values())
    normalized_targets = {key: targets[key] / target_total for key in BLOC_IDS}
    factors = {key: 1.0 for key in BLOC_IDS}
    calibrated: dict[str, dict[str, float]] = {}
    for _ in range(500):
        calibrated = {}
        for district_id, profile in profiles.items():
            den = sum(profile[key] * factors[key] for key in BLOC_IDS)
            if den <= 0:
                raise RuntimeError(f'{district_id}: calibrated bloc profile has zero total')
            calibrated[district_id] = {key: profile[key] * factors[key] / den for key in BLOC_IDS}
        mean = {
            key: sum(calibrated[district_id][key] * weights[district_id] / total_w
                     for district_id in profiles)
            for key in BLOC_IDS
        }
        if max(abs(mean[key] - normalized_targets[key]) for key in BLOC_IDS) < 1e-12:
            break
        for key in BLOC_IDS:
            factors[key] *= normalized_targets[key] / max(1e-12, mean[key])
    else:
        raise RuntimeError('Finland district bloc calibration did not converge')
    return {district_id: round_blocs(profile) for district_id, profile in calibrated.items()}


def load_geometry(feature_key: str, identifier: str) -> dict[str, object]:
    raw = json.loads(SOURCES[feature_key][0].read_text())
    result = {}
    for feature in raw['features']:
        props = feature['properties']
        key = str(props[identifier])
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if key in result:
            raise RuntimeError(f'Duplicate {feature_key} geometry for {key}')
        result[key] = geom
    return result


def path_and_label(geom, min_area: float = 0.18) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = list(part.exterior.coords)
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def fit_projection(geoms: list) -> tuple:
    """Project EPSG:3067 metres into the 1000x700 SVG space, north up (y=-y)."""
    min_x = min(geom.bounds[0] for geom in geoms)
    max_x = max(geom.bounds[2] for geom in geoms)
    min_y = min(geom.bounds[1] for geom in geoms)
    max_y = max(geom.bounds[3] for geom in geoms)
    width = 1000.0
    height = 700.0
    padding = 20.0
    scale = min(
        (width - 2 * padding) / (max_x - min_x),
        (height - 2 * padding) / (max_y - min_y),
    )
    offset_x = (width - (max_x - min_x) * scale) / 2 - min_x * scale
    # Negate latitude/northing so north is at the top of the SVG canvas.
    offset_y = (height - (max_y - min_y) * scale) / 2 + max_y * scale

    def project(x, y, z=None):
        return x * scale + offset_x, -y * scale + offset_y

    return project


def build_entry() -> dict:
    reference = json.loads(REFERENCE_PATH.read_text())
    countries = json.loads(COUNTRIES_PATH.read_text())
    known_blocs = [bloc['id'] for bloc in countries['FINLAND']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Finland bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')
    national_targets = {bloc['id']: float(bloc['weight']) for bloc in countries['FINLAND']['blocs']}
    if any(national_targets.get(key, 0.0) <= 0 for key in BLOC_IDS):
        raise RuntimeError('FINLAND country bloc weights must all be positive')

    ref_districts = reference['districts']
    if len(ref_districts) != 13:
        raise RuntimeError(f'Reference must contain 13 districts, found {len(ref_districts)}')
    if sum(district['seats2027'] for district in ref_districts) != 200:
        raise RuntimeError('2027 seat apportionment must total 200')
    if sum(district['seats2023'] for district in ref_districts) != 200:
        raise RuntimeError('2023 seat apportionment must total 200')
    if sum(district['electors2023'] for district in ref_districts) != 4540437:
        raise RuntimeError('2023 eligible voters must total 4,540,437')

    for party, weights in PARTY_TO_BLOC.items():
        if abs(sum(weights.values()) - 1.0) > 1e-9:
            raise RuntimeError(f'Bloc weights for {party} do not sum to 1')
        if any(bloc not in BLOC_IDS for bloc in weights):
            raise RuntimeError(f'Bloc mapping for {party} uses an unknown bloc')

    assigned_codes: set[str] = set()
    for district in ref_districts:
        code = district['code']
        if SEATS_2027.get(code) != district['seats2027']:
            raise RuntimeError(f'{code}: seat apportionment mismatch')
        if len(district['municipalities']) != MUNICIPALITY_COUNTS[code]:
            raise RuntimeError(f'{code}: municipality count mismatch')
        if district['id'] != slugify(district['name']):
            raise RuntimeError(f'{code}: district id does not match slugified name')
        for municipality in district['municipalities']:
            municipality_code = municipality['code']
            if municipality_code in assigned_codes:
                raise RuntimeError(f'Municipality {municipality_code} assigned more than once')
            assigned_codes.add(municipality_code)
    if len(assigned_codes) != 308:
        raise RuntimeError(f'Expected 308 municipalities, found {len(assigned_codes)}')

    for cache_path, url in SOURCES.values():
        fetch_cached(cache_path, url)

    municipality_geoms = load_geometry('municipalities', 'kunta')
    official_district_geoms = load_geometry('districts', 'vaalipiiri')
    if set(municipality_geoms) != assigned_codes:
        missing = sorted(set(municipality_geoms) - assigned_codes)
        extra = sorted(assigned_codes - set(municipality_geoms))
        raise RuntimeError(f'Municipality geometry coverage mismatch: missing={missing}, extra={extra}')
    if set(official_district_geoms) != {district['code'] for district in ref_districts}:
        raise RuntimeError('Statistics Finland district layer does not match the 13 reference districts')

    dissolved = {}
    for district in ref_districts:
        code = district['code']
        geoms = [municipality_geoms[m['code']] for m in district['municipalities']]
        merged = unary_union(geoms)
        if not merged.is_valid:
            merged = merged.buffer(0)
        official_geom = official_district_geoms[code]
        symmetric_difference = merged.symmetric_difference(official_geom).area
        if symmetric_difference > official_geom.area * 1e-6:
            raise RuntimeError(
                f'{code}: dissolved municipalities differ from official district layer '
                f'({symmetric_difference:.3f} m²)'
            )
        dissolved[code] = merged

    project = fit_projection(list(dissolved.values()))
    projected = {
        code: shapely_transform(project, geom).simplify(0.55, preserve_topology=True)
        for code, geom in dissolved.items()
    }

    raw_profiles = {
        district['id']: bloc_profile(district['partyVotes2023'])
        for district in ref_districts
    }
    calibrated_profiles = calibrate_profiles(
        raw_profiles,
        {district['id']: district['electors2023'] for district in ref_districts},
        national_targets,
    )

    districts = []
    groups = []
    for district in ref_districts:
        code = district['code']
        district_id = district['id']
        path, label = path_and_label(projected[code], 0.16)
        blocs = calibrated_profiles[district_id]
        districts.append({
            'id': district_id,
            'name': district['name'],
            'weight': district['electors2023'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': district['name'],
            'districtIds': [district_id],
            'seats': district['seats2027'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'Statistics Finland municipality-based statistical units (kunta4500k_2026 and '
                'vaalipiiri4500k_2026); 13 vaalipiirit per Vaalilaki (714/1998) 5 §; 2027 '
                'apportionment per Valtioneuvoston asetus 968/2026; official 2023 Eduskuntavaalit '
                'district votes and eligible voters'
            ),
            'url': WFS_BASE,
            'license': (
                'Creative Commons Attribution 4.0 International (Statistics Finland); '
                'official Finnish legal tables (Finlex / vaalit.fi)'
            ),
            'note': (
                'The 13 electoral districts are exact legal unions of the 308 municipalities under '
                'the 1 January 2027 composition; geometry dissolves Statistics Finland 1:4.5M '
                'municipality boundaries into those districts (administrative/statistical source, '
                'not an official election-authority boundary file). Weights are official 2023 '
                'eligible voters by district. Local bloc mixes begin as a documented heuristic '
                'mapping of official 2023 district party votes (nine parliamentary parties, plus '
                'Åland local lists) onto the five game blocs (minor lists omitted and renormalised) '
                'and are then iteratively calibrated (IPF) so the electorate-weighted national mix '
                'matches the FINLAND country bloc weights in public/data/countries.json.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Eduskunta — district D’Hondt',
                'description': (
                    'Finland’s 200-seat Eduskunta (Parliament) is elected in 13 multi-member '
                    'vaalipiirit: 12 mainland districts and Åland. Each district allocates its '
                    'apportioned seats by the D’Hondt highest-averages method, with no national '
                    'or district vote threshold. The 2027 apportionment assigns 199 seats to the '
                    'mainland districts and 1 to Åland; 101 seats form a majority.'
                ),
                'summary': '200 seats · 13 vaalipiirit · D’Hondt · no threshold · 2027 apportionment',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['FINLAND'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    tmp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated FINLAND: {len(entry["districts"])} districts, '
        f'{len(entry["groups"])} groups, {total_seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 13 and len(entry['groups']) == 13 and total_seats == 200
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(group['allocation'] == 'd-hondt' for group in entry['groups'])
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])
    total_weight = sum(district['weight'] for district in entry['districts'])
    country_weights = {bloc['id']: bloc['weight'] for bloc in json.loads(COUNTRIES_PATH.read_text())['FINLAND']['blocs']}
    for bloc in BLOC_IDS:
        mean = sum(district['blocs'][bloc] * district['weight'] for district in entry['districts']) / total_weight
        assert abs(mean - country_weights[bloc]) < 0.001, (bloc, mean, country_weights[bloc])


if __name__ == '__main__':
    main()
