#!/usr/bin/env python3
"""Build the Argentina Chamber of Deputies district map in src/data/districts.json.

Argentina elects 257 national deputies in 24 multi-member districts: the 23
provinces plus the Autonomous City of Buenos Aires (CABA). The legal seat
apportionment is still the one in Ley 22.847 (1983, 1980 census base, with the
5-seat floor and no district below its 1976 representation; Tierra del Fuego
raised from 2 to 5 on provincialisation by Ley 23.775). Each district is a
single constituency (Código Electoral Nacional, arts. 158-161) using closed
lists, D'Hondt highest averages and a threshold of 3% of the district's
electoral roll. The game approximates the roll threshold as 3% of the valid
votes cast in the district (per-group `threshold: 3`).

Geometry is the geoBoundaries ARG ADM1 provincial layer (Wikimedia Commons,
CC BY 2.5), projected north-up with an equirectangular projection (`y = -lat`),
fitted into the shared 1000 x 700 SVG canvas and simplified. The boundaries are
administrative provinces, which coincide with the 24 legal electoral districts,
so `mapKind` is "admin".

Weights are the official Cámara Nacional Electoral 2025 district electorates
(workbook "2025 Resumen distrito.xlsx"). Local bloc profiles come from the
official DINE 26 October 2025 Diputado nacional results by district (via
ximetria.ar district CSV exports, CC BY 4.0), mapped to the five Argentina game
blocs by a documented party-family heuristic. Where no 2025 list mapped to a
bloc in a district (Corrientes left, La Pampa provincial, Neuquén and San Luis
centre-right) a 1% floor of that district's mapped votes is applied before
normalisation so every district has all five game blocs; this is a documented
modelling choice, not an official result.

The reference tables live in scripts/data/argentina-diputados-2025.json.
The builder replaces only countries.ARGENTINA in src/data/districts.json and
preserves all other countries and top-level fields, writing atomically.

Usage: python3 scripts/build-argentina-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/argentina-diputados-2025.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/argentina')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'arg-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/ARG/ADM1/geoBoundaries-ARG-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'libertarian_youth_core',
    'hardline_peronist_resistance',
    'institutional_center_right',
    'provincial_stability_seekers',
    'squeezed_informal_workers',
]

# Current statutory apportionment: Ley 22.847 art. 4 (1980 census) as updated
# by Ley 23.775 for Tierra del Fuego. 24 districts, 257 seats.
EXPECTED_SEATS = {
    'caba': 25,
    'buenos-aires': 70,
    'catamarca': 5,
    'cordoba': 18,
    'corrientes': 7,
    'chaco': 7,
    'chubut': 5,
    'entre-rios': 9,
    'formosa': 5,
    'jujuy': 6,
    'la-pampa': 5,
    'la-rioja': 5,
    'mendoza': 10,
    'misiones': 7,
    'neuquen': 5,
    'rio-negro': 5,
    'salta': 7,
    'san-juan': 6,
    'san-luis': 5,
    'santa-cruz': 5,
    'santa-fe': 19,
    'santiago-del-estero': 7,
    'tucuman': 9,
    'tierra-del-fuego': 5,
}

# geoBoundaries ARG ADM1 shapeName -> district id. Note the source's
# "La Roja" typo and missing accents on several names.
FEATURE_IDS = {
    'Ciudad Autónoma de Buenos Aires': 'caba',
    'Buenos Aires': 'buenos-aires',
    'Catamarca': 'catamarca',
    'Córdoba': 'cordoba',
    'Corrientes': 'corrientes',
    'Chaco': 'chaco',
    'Chubut': 'chubut',
    'Entre Rios': 'entre-rios',
    'Formosa': 'formosa',
    'Jujuy': 'jujuy',
    'La Pampa': 'la-pampa',
    'La Roja': 'la-rioja',
    'Mendoza': 'mendoza',
    'Misiones': 'misiones',
    'Neuquén': 'neuquen',
    'Río Negro': 'rio-negro',
    'Salta': 'salta',
    'San Juan': 'san-juan',
    'San Luis': 'san-luis',
    'Santa Cruz': 'santa-cruz',
    'Santa Fe': 'santa-fe',
    'Santiago del Estero': 'santiago-del-estero',
    'Tucumán': 'tucuman',
    'Tierra del Fuego': 'tierra-del-fuego',
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(votes: dict[str, float]) -> dict[str, float]:
    if set(votes) != set(BLOC_IDS):
        raise RuntimeError(f'Unexpected bloc keys in reference: {sorted(votes)}')
    total = sum(float(votes[bloc]) for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('District has no positive 2025 mapped votes')
    values = {}
    for bloc in BLOC_IDS:
        value = float(votes[bloc])
        if value < 0:
            raise RuntimeError(f'Negative mapped votes for {bloc}')
        # 1% floor for a bloc with no mapped 2025 list, so all five game blocs
        # stay represented in every district.
        values[bloc] = value if value > 0 else total * 0.01
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def fit_projector(geoms, box_width: float, box_height: float, padding: float):
    min_x = min(geom.bounds[0] for geom in geoms)
    min_y = min(geom.bounds[1] for geom in geoms)
    max_x = max(geom.bounds[2] for geom in geoms)
    max_y = max(geom.bounds[3] for geom in geoms)
    inner_w = box_width - 2 * padding
    inner_h = box_height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = (box_width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (box_height - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    return project


def path_and_label(geom, min_area: float = 0.15) -> tuple[str, list[float]]:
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


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['ARGENTINA']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')

    ref_districts = reference['districts']
    if len(ref_districts) != 24:
        raise RuntimeError(f'Expected 24 reference districts, found {len(ref_districts)}')
    ref_ids = [entry['id'] for entry in ref_districts]
    if len(set(ref_ids)) != 24 or set(ref_ids) != set(EXPECTED_SEATS):
        raise RuntimeError('Reference district IDs do not match the 24 statutory districts')
    if sum(EXPECTED_SEATS.values()) != 257:
        raise RuntimeError('Statutory apportionment must total 257 seats')
    for entry in ref_districts:
        if entry['seats'] != EXPECTED_SEATS[entry['id']]:
            raise RuntimeError(f"{entry['id']}: expected {EXPECTED_SEATS[entry['id']]} seats, found {entry['seats']}")
        if not isinstance(entry['electorate'], int) or entry['electorate'] <= 0:
            raise RuntimeError(f"{entry['id']}: invalid electorate")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_IDS:
            raise RuntimeError(f'Unexpected geoBoundaries ARG ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[FEATURE_IDS[feature_name]] = geom
    if set(raw_geoms) != set(EXPECTED_SEATS) or len(raw['features']) != 24:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        district_id: shapely_transform(equirect, geom)
        for district_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 22)
    layout = {
        district_id: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for district_id, geom in projected.items()
    }

    districts = []
    groups = []
    for entry in sorted(ref_districts, key=lambda item: item['number']):
        district_id = entry['id']
        geom = layout[district_id]
        path, label = path_and_label(geom)
        districts.append({
            'id': district_id,
            'name': entry['name'],
            'nation': 'Argentina',
            'weight': entry['electorate'],
            'blocs': normalize_blocs(entry['votes2025']),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': entry['name'],
            'districtIds': [district_id],
            'seats': entry['seats'],
            'allocation': 'd-hondt',
            # Statutory threshold is 3% of the district's electoral roll;
            # the engine approximates it as 3% of valid votes cast there.
            'threshold': 3,
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'district',
            'many': 'districts',
        },
        'presidentialFirstRound': {
            'outrightPercent': 45,
            'minimumPercent': 40,
            'leadPercent': 10,
        },
        'source': {
            'source': (
                'Administrative provinces from geoBoundaries ARG ADM1 (Wikimedia Commons); '
                '257 Chamber of Deputies seats under Ley 22.847 (1983) as amended by Ley 23.775; '
                'Cámara Nacional Electoral 2025 district electorates; DINE 26 Oct 2025 Diputado nacional results'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/ARG/ADM1/',
            'license': 'GeoBoundaries ARG ADM1: Creative Commons Attribution 2.5 Generic',
            'note': (
                'Administrative provincial boundaries, not separate electoral-district geometry: each of the 23 '
                'provinces and the Autonomous City of Buenos Aires is one multi-member Chamber of Deputies '
                'constituency (Código Electoral Nacional arts. 158-161), allocating its Ley 22.847 seats by '
                'D’Hondt among lists reaching 3% of the district electoral roll. The game approximates the roll '
                'threshold with group threshold 3 (3% of valid votes cast in the district). Weights are official '
                'CNE 2025 district electorates. Local blocs map 26 Oct 2025 DINE district vote totals to the five '
                'game blocs by a documented party-family heuristic; a 1% floor is applied where no list mapped '
                'to a bloc. Not an official demographic or polling profile. Presidential campaigns are a single '
                'nationwide district (CEN art. 148); the same 24 provincial districts serve only as a projection '
                'layer under Constitution arts. 97-98 / CEN art. 149 first-round rule (>45% of valid affirmative '
                'votes, or at least 40% with a lead of more than 10 percentage points over the runner-up).'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Deputies',
                'description': (
                    'Argentina’s 257-seat Chamber of Deputies is elected in 24 multi-member districts: the 23 '
                    'provinces and the Autonomous City of Buenos Aires. Each district allocates its Ley 22.847 '
                    'seat entitlement by the D’Hondt highest-averages method among lists reaching 3% of the '
                    'district’s electoral roll; 129 seats form a majority. The game approximates the roll '
                    'threshold as 3% of valid votes cast in the district.'
                ),
                'summary': '257 seats · 24 districts · D’Hondt · 3% threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['ARGENTINA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated ARGENTINA: {len(entry["districts"])} districts, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 24 and len(entry['groups']) == 24 and total_seats == 257
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(group['allocation'] == 'd-hondt' and group['threshold'] == 3 for group in entry['groups'])
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'district', 'many': 'districts'}
    assert entry['presidentialFirstRound'] == {'outrightPercent': 45, 'minimumPercent': 40, 'leadPercent': 10}
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
