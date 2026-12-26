#!/usr/bin/env python3
"""Build the Turkey Grand National Assembly district map in src/data/districts.json.

Turkey elects 600 MPs in 87 multi-member electoral districts (secim cevresi):
77 provinces electing 1–18 MPs as one district and four large provinces split
into numbered districts — Ankara 1–3 (37), Bursa 1–2 (21), Istanbul 1–3 (96)
and Izmir 1–2 (28). Seats are allocated per district by the D'Hondt method
among parties that clear the nationwide 7% threshold (Law No. 7393 of 31 March
2022 amending Law No. 2839).

Reference data in scripts/data/turkey-2026-data.json records the official
apportionment and the composition of the ten split-province districts from
YSK Decision No. 2026/109 of 27 February 2026 (Resmi Gazete 3 March 2026,
based on 31 December 2025 TUIK population), plus 2023 district vote totals for
the local game-bloc profiles.

Geometry comes from geoBoundaries TUR ADM1 (81 provinces) and ADM2 (973 ilce)
based on OpenStreetMap boundaries. Each electoral district is the exact union
of the whole ilce units assigned to it by the official YSK 2026/109 tables.
The map is projected with a north-up Albers equal-area conic projection into
the shared 1000 x 700 SVG space.

Usage: python3 scripts/build-turkey-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/turkey-2026-data.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/turkey')
CACHE.mkdir(parents=True, exist_ok=True)

SOURCES = {
    'adm1': (
        CACHE / 'tur-adm1-simplified.geojson',
        'https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM1/',
    ),
    'adm2': (
        CACHE / 'tur-adm2-simplified.geojson',
        'https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM2/',
    ),
}

BLOC_IDS = [
    'anatolian_conservatives',
    'kemalist_secularists',
    'grey_wolf_nationalists',
    'pro_kurdish_reformists',
    'disaffected_urban_youth',
]

# 2023 general election list -> game bloc weights. AKP, CHP, MHP and YSP map
# one-to-one to the corresponding programmatic blocs; the Good Party (IYI) is
# split evenly between the nationalist and anti-establishment urban-youth
# blocs, and all remaining smaller lists are folded into the urban-youth bloc.
# This is a documented calibration heuristic, not an official classification.
VOTE_TO_BLOC = {
    'akp': {'anatolian_conservatives': 1.0},
    'chp': {'kemalist_secularists': 1.0},
    'mhp': {'grey_wolf_nationalists': 1.0},
    'iyi': {'grey_wolf_nationalists': 0.5, 'disaffected_urban_youth': 0.5},
    'ysp': {'pro_kurdish_reformists': 1.0},
    'other': {'disaffected_urban_youth': 1.0},
}

# geoBoundaries / OSM uses the English name for the Princes' Islands.
GEO_ALIASES = {
    'Prince Islands': 'Adalar',
}

TOTAL_PROVINCES = 81
TOTAL_DISTRICTS = 87
TOTAL_SEATS = 600
TOTAL_ILCE = 973
TOTAL_POPULATION_2025 = 86_092_168
SIMPLIFY_TOLERANCE = 0.6
MIN_RING_AREA = 0.8


def normalize_name(text: str) -> str:
    text = GEO_ALIASES.get(text, text)
    text = text.strip().replace('İ', 'i').replace('I', 'i').replace('ı', 'i')
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('ascii')
    return re.sub(r'[^a-z0-9]+', '', text.lower())


def fetch_cached(path: Path, metadata_url: str) -> None:
    if path.exists():
        return
    print(f'Downloading {metadata_url}')
    request = urllib.request.Request(metadata_url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=60) as response:
        meta = json.loads(response.read().decode('utf-8'))
    download = meta.get('simplifiedGeometryGeoJSON') or meta.get('gjDownloadURL')
    if not download:
        raise RuntimeError(f'No geoBoundaries geometry URL in metadata for {metadata_url}')
    download_request = urllib.request.Request(download, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(download_request, timeout=180) as response:
        path.write_bytes(response.read())


def normalize_blocs(votes: dict[str, float]) -> dict[str, float]:
    totals = {bloc: 0.0 for bloc in BLOC_IDS}
    for key, value in votes.items():
        for bloc, weight in VOTE_TO_BLOC.get(key, {}).items():
            totals[bloc] += value * weight
    grand = sum(totals.values())
    if grand <= 0:
        raise RuntimeError('District has no positive 2023 votes for bloc profiling')
    rounded = {bloc: round(totals[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'Bloc profile must stay positive: {rounded}')
    return rounded


def albers_projector(lon0: float, lat0: float, lat1: float, lat2: float):
    """Albers equal-area conic; SVG y grows downward so north is up."""
    rad = math.radians
    n = (math.sin(rad(lat1)) + math.sin(rad(lat2))) / 2
    c = math.cos(rad(lat1)) ** 2 + 2 * n * math.sin(rad(lat1))
    rho0 = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat0)))) / n

    def project(lon: float, lat: float) -> tuple[float, float]:
        rho = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat)))) / n
        theta = n * rad(lon - lon0)
        return rho * math.sin(theta), rho * math.cos(theta) - rho0

    return project


def project_geometry(geom, projector):
    return shapely_transform(lambda x, y, z=None: projector(x, y), geom)


def fit_projector(geoms, box_width: float, box_height: float, padding: float):
    xs: list[float] = []
    ys: list[float] = []
    for geom in geoms:
        parts = list(geom.geoms) if hasattr(geom, 'geoms') else [geom]
        for part in parts:
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    inner_w = box_width - 2 * padding
    inner_h = box_height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = (box_width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (box_height - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x: float, y: float, z=None) -> tuple[float, float]:
        return x * scale + off_x, y * scale + off_y

    return project


def path_and_label(geom, min_area: float = MIN_RING_AREA) -> tuple[str, list[float]]:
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


def load_reference() -> tuple[dict, list[dict]]:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    provinces = reference['provinces']
    split = reference['splitProvinces']
    results = reference['results2023']

    if len(provinces) != TOTAL_PROVINCES:
        raise RuntimeError(f'Expected {TOTAL_PROVINCES} provinces, found {len(provinces)}')
    if sum(province['seats2026'] for province in provinces) != TOTAL_SEATS:
        raise RuntimeError(f'Province seat table must sum to {TOTAL_SEATS}')
    if sum(province['population2025'] for province in provinces) != TOTAL_POPULATION_2025:
        raise RuntimeError('Province 2025 populations must sum to 86,092,168')
    if len(split) != 4 or {entry['province'] for entry in split} != {'Ankara', 'Bursa', 'İstanbul', 'İzmir'}:
        raise RuntimeError('Unexpected split-province set')

    split_districts = 0
    for entry in split:
        districts = entry['districts']
        split_districts += len(districts)
        if sum(district['seats'] for district in districts) != entry['seats2026']:
            raise RuntimeError(f'{entry["province"]} split seats do not sum to province total')
        if sum(district['population2025'] for district in districts) != entry['population2025']:
            raise RuntimeError(f'{entry["province"]} split populations do not sum to province total')
        names = [district['id'] for district in districts]
        if len(names) != len(set(names)):
            raise RuntimeError(f'Duplicate district id in {entry["province"]}')
    if len(provinces) - len(split) + split_districts != TOTAL_DISTRICTS:
        raise RuntimeError(f'Expected {TOTAL_DISTRICTS} electoral districts')

    # Expected 87 districts: 77 whole provinces plus ten split districts.
    expected_ids = {
        province['slug'] for province in provinces
        if province['name'] not in {entry['province'] for entry in split}
    }
    expected_ids.update(district['id'] for entry in split for district in entry['districts'])
    if set(results) != expected_ids:
        raise RuntimeError(
            f'2023 reference result coverage mismatch: missing={sorted(expected_ids - set(results))}, '
            f'extra={sorted(set(results) - expected_ids)}'
        )
    for district_id, row in results.items():
        if sum(row['votes'].values()) != row['validVotes']:
            raise RuntimeError(f'{district_id}: 2023 vote components do not sum to valid votes')
        if any(value <= 0 for value in row['votes'].values()):
            raise RuntimeError(f'{district_id}: expected positive votes for every 2023 list')
    return reference, split


def build_entry() -> dict:
    for path, metadata_url in SOURCES.values():
        fetch_cached(path, metadata_url)

    reference, split = load_reference()
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['TURKEY']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Turkey bloc mismatch: expected {known_blocs}, got {BLOC_IDS}')

    adm1 = json.loads(SOURCES['adm1'][0].read_text(encoding='utf-8'))
    adm2 = json.loads(SOURCES['adm2'][0].read_text(encoding='utf-8'))
    provinces_geom = {}
    for feature in adm1['features']:
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        provinces_geom[name] = geom
    reference_provinces = {province['name']: province for province in reference['provinces']}
    if len(provinces_geom) != TOTAL_PROVINCES:
        raise RuntimeError(f'Expected {TOTAL_PROVINCES} ADM1 provinces, found {len(provinces_geom)}')
    if {normalize_name(name) for name in provinces_geom} != {normalize_name(name) for name in reference_provinces}:
        raise RuntimeError('geoBoundaries ADM1 province names do not match the reference table')

    province_by_norm = {normalize_name(name): name for name in provinces_geom}
    # Assign every ilce to the province containing its representative point.
    units_by_province: dict[str, dict[str, object]] = {}
    for feature in adm2['features']:
        raw_name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        point = geom.representative_point()
        containing = [name for name, province_geom in provinces_geom.items() if province_geom.covers(point)]
        if len(containing) == 1:
            province = containing[0]
        else:
            overlaps = sorted(
                ((province_geom.intersection(geom).area, name) for name, province_geom in provinces_geom.items()),
                reverse=True,
            )
            if not overlaps or overlaps[0][0] <= 0:
                raise RuntimeError(f'Cannot assign ADM2 {raw_name} to a province')
            province = overlaps[0][1]
        key = normalize_name(raw_name)
        province_units = units_by_province.setdefault(province, {})
        if key in province_units:
            raise RuntimeError(f'Duplicate ADM2 unit {raw_name} ({key}) in {province}')
        province_units[key] = (raw_name, geom)

    if sum(len(units) for units in units_by_province.values()) != TOTAL_ILCE:
        raise RuntimeError(f'Expected {TOTAL_ILCE} ADM2 ilce units')

    split_by_province = {entry['province']: entry for entry in split}
    # Ordered district definitions: reference province order, split subdistricts in order.
    district_defs: list[dict] = []
    for province_entry in reference['provinces']:
        province_name = province_entry['name']
        province_key = normalize_name(province_name)
        province_geom_name = province_by_norm[province_key]
        province_units = units_by_province.get(province_geom_name, {})
        if province_name in split_by_province:
            split_entry = split_by_province[province_name]
            used: set[str] = set()
            for district in split_entry['districts']:
                keys = [normalize_name(ilce) for ilce in district['ilceler']]
                if len(keys) != len(set(keys)):
                    raise RuntimeError(f'{district["name"]}: duplicate ilce in official composition')
                missing = [ilce for ilce, key in zip(district['ilceler'], keys) if key not in province_units]
                if missing:
                    raise RuntimeError(f'{district["name"]}: missing ADM2 units {missing}')
                duplicate = [ilce for ilce, key in zip(district['ilceler'], keys) if key in used]
                if duplicate:
                    raise RuntimeError(f'{district["name"]}: units assigned twice {duplicate}')
                used.update(keys)
                geoms = [province_units[key][1] for key in keys]
                merged = unary_union(geoms)
                if not merged.is_valid:
                    merged = merged.buffer(0)
                district_defs.append({
                    'id': district['id'],
                    'name': district['name'],
                    'nation': province_name,
                    'region': province_entry['region'],
                    'seats': district['seats'],
                    'weight': district['population2025'],
                    'geom': merged,
                })
            extra = sorted(set(province_units) - used)
            if extra:
                raise RuntimeError(f'{province_name}: unassigned ADM2 units {extra}')
        else:
            if not province_units:
                raise RuntimeError(f'{province_name}: no ADM2 units found')
            merged = unary_union([unit[1] for unit in province_units.values()])
            if not merged.is_valid:
                merged = merged.buffer(0)
            district_defs.append({
                'id': province_entry['slug'],
                'name': province_name,
                'nation': province_name,
                'region': province_entry['region'],
                'seats': province_entry['seats2026'],
                'weight': province_entry['population2025'],
                'geom': merged,
            })

    if len(district_defs) != TOTAL_DISTRICTS:
        raise RuntimeError(f'Expected {TOTAL_DISTRICTS} districts, found {len(district_defs)}')
    if sum(district['seats'] for district in district_defs) != TOTAL_SEATS:
        raise RuntimeError(f'District seats must sum to {TOTAL_SEATS}')
    if len({district['id'] for district in district_defs}) != TOTAL_DISTRICTS:
        raise RuntimeError('Duplicate district id')

    projector = albers_projector(35, 39, 36, 42)
    projected = [(item, project_geometry(item['geom'], projector)) for item in district_defs]
    fit = fit_projector([geom for _, geom in projected], 1000, 700, 18)

    districts = []
    groups = []
    for item, geom in projected:
        fitted = shapely_transform(fit, geom).simplify(SIMPLIFY_TOLERANCE, preserve_topology=True)
        path, label = path_and_label(fitted)
        row = reference['results2023'][item['id']]
        districts.append({
            'id': item['id'],
            'name': item['name'],
            'nation': item['nation'],
            'region': item['region'],
            'weight': item['weight'],
            'blocs': normalize_blocs(row['votes']),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': item['id'],
            'name': item['name'],
            'districtIds': [item['id']],
            'seats': item['seats'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'presidentialUnit': 'nation',
        'presidentialUnitLabels': {'one': 'province', 'many': 'provinces'},
        'modes': ['district-pr', 'national-pr'],
        'thresholds': {'party': 7, 'coalition': 7},
        'source': {
            'source': (
                'geoBoundaries TUR ADM1 (81 provinces) and ADM2 (973 ilçe; OpenStreetMap / OSM Boundaries, 2021); '
                '87 electoral districts as exact unions of ilçe per YSK Decision No. 2026/109; '
                '31 Dec 2025 TÜİK population; 2023 YSK district vote reference'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM2/',
            'license': (
                'Open Data Commons Open Database License 1.0 (geoBoundaries ADM2, OpenStreetMap); '
                'Creative Commons Attribution-ShareAlike 2.0 (geoBoundaries ADM1, OpenStreetMap); '
                'official YSK/TÜİK legal tables'
            ),
            'note': (
                'The 87 electoral districts are the exact legal unions of whole ilçe units listed in the YSK '
                '2026/109 tables (Ankara 1–3, Bursa 1–2, İstanbul 1–3, İzmir 1–2 and 77 whole provinces). '
                'Geometry is geoBoundaries 2021 OSM administrative boundaries, not an official YSK boundary '
                'file. The map uses a north-up Albers equal-area conic projection. Local bloc mixes renormalise '
                'the 14 May 2023 district vote totals: AKP→anatolian_conservatives, CHP→kemalist_secularists, '
                'MHP→grey_wolf_nationalists, YSP→pro_kurdish_reformists, İYİ split evenly between '
                'grey_wolf_nationalists and disaffected_urban_youth, other lists→disaffected_urban_youth. '
                'The 2023 election used slightly different seat numbers (İstanbul 98, Ankara 36, Bursa 20); '
                'the 2026 YSK apportionment is mapped 1:1 onto the same district geographies.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Grand National Assembly (D’Hondt)',
                'description': (
                    'Turkey’s 600 Grand National Assembly seats are elected in 87 multi-member electoral districts '
                    'by the D’Hondt highest-averages method. Parties need at least 7% of the valid votes nationwide '
                    'to win seats; votes for below-threshold lists are not transferred. 301 seats form a majority.'
                ),
                'summary': '600 seats · 87 electoral districts · D’Hondt · 7% national threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    data['countries']['TURKEY'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    tmp_path.replace(DISTRICTS_PATH)

    total_chars = sum(len(district['path']) for district in entry['districts'])
    seats = sum(group['seats'] for group in entry['groups'])
    provinces = {district['nation'] for district in entry['districts']}
    regions = {district['region'] for district in entry['districts']}
    print(
        f'Updated TURKEY: {len(entry["districts"])} electoral districts, {len(provinces)} provinces, '
        f'{len(regions)} geographic regions, {seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == TOTAL_DISTRICTS and len(entry['groups']) == TOTAL_DISTRICTS
    assert seats == TOTAL_SEATS and len(provinces) == TOTAL_PROVINCES
    assert entry['presidentialUnit'] == 'nation'
    assert entry['presidentialUnitLabels'] == {'one': 'province', 'many': 'provinces'}
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
