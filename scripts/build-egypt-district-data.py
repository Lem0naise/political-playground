#!/usr/bin/env python3
"""Build the Egypt 27-governorate map in src/data/districts.json.

Egypt's presidential election is a single national contest decided by a direct
two-round popular vote (Constitution art. 143; Law No. 22 of 2014, art. 39).
The 27 governorates are administrative units and are bundled as an analytical
presidential projection/map layer only; this builder does not invent a
parliamentary district-PR system for Egypt, so `modes` offers national-pr and
the single seat group is metadata required by the shared district schema.

Geometry is the geoBoundaries EGY ADM1 simplified layer (OpenStreetMap /
Wambacher, ODbL 1.0), projected north-up equirectangular into the shared
1000 x 700 viewBox. Weights are rounded CAPMAS September 2026 governorate
population estimates. Local five-bloc profiles are a curated heuristic:
official NEA 2023 presidential governorate vote counts split the electorate
into Sisi and opposition shares, each distributed over the five game blocs
using documented regional/candidate tables. They are not polling or official
bloc membership.

The reference table lives in scripts/data/egypt-2023.json. This builder
replaces only countries.EGYPT in src/data/districts.json and preserves all
other countries and top-level fields, writing atomically.

Usage: python3 scripts/build-egypt-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/egypt-2023.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/egypt')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'egy-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/EGY/ADM1/geoBoundaries-EGY-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'state_security_loyalists',
    'urban_secular_modernists',
    'squeezed_working_class',
    'underground_traditionalists',
    'nile_basin_farmers',
]

# geoBoundaries EGY ADM1 shapeName -> governorate id. The source has two
# "Governate" typos (Minya, Luxor) and older spellings (Gharbiyya, Monufia).
FEATURE_IDS = {
    'Cairo Governorate': 'cairo',
    'Alexandria Governorate': 'alexandria',
    'Port Said Governorate': 'port-said',
    'Suez Governorate': 'suez',
    'Damietta Governorate': 'damietta',
    'Dakahlia Governorate': 'dakahlia',
    'Al Sharqia Governorate': 'sharqia',
    'Qalyubia Governorate': 'qalyubia',
    'Kafr el-Sheikh Governorate': 'kafr-el-sheikh',
    'Gharbiyya Governorate': 'gharbia',
    'Monufia Governorate': 'menoufia',
    'Beheira Governorate': 'beheira',
    'Ismailia Governorate': 'ismailia',
    'Giza Governorate': 'giza',
    'Beni Suef Governorate': 'beni-suef',
    'Faiyum Governorate': 'faiyum',
    'Minya Governate': 'minya',
    'Asyut Governorate': 'asyut',
    'Sohag Governorate': 'sohag',
    'Qena Governorate': 'qena',
    'Aswan Governorate': 'aswan',
    'Luxor Governate': 'luxor',
    'Red Sea Governorate': 'red-sea',
    'New Valley Governorate': 'new-valley',
    'Matrouh Governorate': 'matrouh',
    'North Sinai Governorate': 'north-sinai',
    'South Sinai Governorate': 'south-sinai',
}

# Regional allocation of the loyal (Sisi) 2023 vote across the five game
# blocs, in BLOC_IDS order. Informed by national-election geography and the
# 2020 parliamentary PR regions: Greater Cairo, urban coastal, Suez Canal,
# rural Nile Delta, Upper Egypt and the frontier/desert governorates.
LOYAL_BY_REGION = {
    'Greater Cairo': [0.58, 0.10, 0.18, 0.12, 0.02],
    'Urban coastal': [0.54, 0.14, 0.20, 0.10, 0.02],
    'Suez Canal': [0.58, 0.08, 0.19, 0.12, 0.03],
    'Nile Delta': [0.56, 0.02, 0.20, 0.12, 0.10],
    'Upper Egypt': [0.56, 0.02, 0.19, 0.16, 0.07],
    'Frontier': [0.60, 0.08, 0.15, 0.13, 0.04],
}

# Allocation of each opposition candidate's 2023 governorate vote across the
# five game blocs (rows sum to 1). Curated heuristic: Zahran (social
# democrats) skews urban/secular, Omar (Republican People's Party) skews
# urban/working-class, Yamama (Wafd) skews traditionalist.
OPPOSITION_BY_CANDIDATE = {
    'zahran': [0.00, 0.55, 0.15, 0.25, 0.05],
    'omar': [0.05, 0.30, 0.35, 0.20, 0.10],
    'yamama': [0.05, 0.15, 0.25, 0.45, 0.10],
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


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


def bloc_profile(entry: dict) -> dict[str, float]:
    votes = entry['votes']
    valid = entry['valid']
    if valid <= 0:
        raise RuntimeError(f"{entry['id']}: invalid vote total")
    s = votes['el_sisi'] / valid
    opposition_shares = {
        'omar': votes['omar'] / valid,
        'zahran': votes['zahran'] / valid,
        'yamama': votes['yamama'] / valid,
    }
    loyal = LOYAL_BY_REGION[entry['region']]
    values = [s * loyal[index] for index in range(len(BLOC_IDS))]
    for candidate, shares in opposition_shares.items():
        mapping = OPPOSITION_BY_CANDIDATE[candidate]
        for index in range(len(BLOC_IDS)):
            values[index] += shares * mapping[index]
    total = sum(values)
    if total <= 0 or any(value <= 0 for value in values):
        raise RuntimeError(f"{entry['id']}: invalid bloc profile")
    rounded = {bloc: round(values[index] / total, 4) for index, bloc in enumerate(BLOC_IDS)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['EGYPT']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')

    governorates = reference['governorates']
    if len(governorates) != 27:
        raise RuntimeError(f'Expected 27 governorates, found {len(governorates)}')
    ids = [entry['id'] for entry in governorates]
    if len(set(ids)) != 27 or set(ids) != set(FEATURE_IDS.values()):
        raise RuntimeError('Reference governorate IDs do not match the 27 geoBoundaries features')
    if sum(entry['valid'] for entry in governorates) != 44288361:
        raise RuntimeError('Reference valid votes do not match the official national total')
    if sum(entry['votes']['el_sisi'] for entry in governorates) != 39702451:
        raise RuntimeError('Reference Sisi votes do not match the official national total')

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_IDS:
            raise RuntimeError(f'Unexpected geoBoundaries EGY ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[FEATURE_IDS[feature_name]] = geom
    if set(raw_geoms) != set(ids) or len(raw['features']) != 27:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        governorate_id: shapely_transform(equirect, geom)
        for governorate_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        governorate_id: shapely_transform(fit, geom).simplify(0.4, preserve_topology=True)
        for governorate_id, geom in projected.items()
    }

    districts = []
    for entry in sorted(governorates, key=lambda item: item['name']):
        district_id = entry['id']
        geom = layout[district_id]
        path, label = path_and_label(geom)
        districts.append({
            'id': district_id,
            'name': entry['name'],
            'nation': 'Egypt',
            'weight': entry['population'],
            'blocs': bloc_profile(entry),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'governorate',
            'many': 'governorates',
        },
        'source': {
            'source': (
                'Administrative governorates from geoBoundaries EGY ADM1 (OpenStreetMap / Wambacher); '
                'CAPMAS September 2026 governorate population estimates; NEA 10-12 December 2023 '
                'presidential election results by governorate'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/EGY/ADM1/',
            'license': 'GeoBoundaries EGY ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'note': (
                'Egypt’s 27 governorates are administrative units and serve as an analytical presidential '
                'projection/map layer only: the presidency is decided by the national popular vote in a '
                'direct two-round election (Constitution art. 143; Law No. 22 of 2014 arts. 1, 39). '
                'Governorates are not an electoral college or separate presidential constituencies. '
                'mapKind is admin. Weights are rounded CAPMAS September 2026 population estimates. '
                'Local bloc profiles split official NEA 2023 governorate vote totals for el-Sisi, Omar, '
                'Zahran and Yamama over a documented regional/candidate heuristic; they are curated '
                'approximations, not official polling or bloc membership. Only national-pr and the '
                'presidential campaign are offered; the single metadata group is not a seat-allocation mode.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'egypt',
                'name': 'Egypt (governorates metadata)',
                'districtIds': [district['id'] for district in districts],
                'seats': 1,
            },
        ],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['EGYPT'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_population = sum(district['weight'] for district in entry['districts'])
    print(f'Updated EGYPT: {len(entry["districts"])} districts, {total_chars} path chars, population {total_population}')
    assert len(entry['districts']) == 27 and len(entry['groups']) == 1
    assert entry['groups'][0]['districtIds'] == [district['id'] for district in entry['districts']]
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'governorate', 'many': 'governorates'}
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert total_population == 109533500


if __name__ == '__main__':
    main()
