#!/usr/bin/env python3
"""Build the CANADA entry in src/data/districts.json.

System modelled: House of Commons, 343 single-member ridings elected by
first past the post (172 seats for a majority). The 343 seats follow the
2023 Representation Order (Representation Order of 2023, SI/2023-57, based
on the 2021 Census and the 2022 seat-allocation formula: 10 provinces +
3 territories). On 16 September 2026, Bill C-25 renamed 17 electoral
districts; this builder uses the current Elections Canada names.

Geometry source:
  Statistics Canada, 2026 Census - Generalized cartographic boundary files,
  Federal Electoral Districts (2023 Representation Order), layer
  lfed000c26s_e (released 18 November 2026, Open Government Licence -
  Canada). Cartographic boundaries show the land mass and coastal islands,
  avoiding the legal offshore water wedges (to 90 N) present in the digital
  boundary files. Cached at:
    /tmp/opencode/geo/canada/statcan-fed-generalized-2026.geojson
  Service:
    https://geo.statcan.gc.ca/geo_wa/rest/services/2026/Generalized_cartographic_boundary_files/MapServer/3

Names, seat allocation and weights:
  Elections Canada, "Canada's Federal Electoral Districts" (343 list with
  Bill C-25 name changes effective 16 September 2026), cached at
  /tmp/opencode/geo/canada/343list.html; and the official 45th General
  Election (28 April 2025) summary table 11 ("Voting results by electoral
  district") cached at /tmp/opencode/geo/canada/table11.csv. Weights are the
  official 2025 general-election elector counts per riding.

Local voter-bloc profiles:
  Curated deterministic game constants. They use province/territory,
  riding population density (electors / Statistics Canada land area in km2)
  and a small set of urban/suburban/remote name keywords. They are NOT
  election results and do not reproduce the 2025 or any other real election.

The builder replaces only countries.CANADA in src/data/districts.json and
preserves every other country and top-level field.

Usage: python3 scripts/build-canada-district-data.py
"""
from __future__ import annotations

import csv
import html
import io
import json
import math
import os
import re
import unicodedata
import urllib.request
from pathlib import Path

import geopandas as gpd
from shapely.affinity import affine_transform
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo/canada')
CACHE.mkdir(parents=True, exist_ok=True)
GEOJSON_PATH = CACHE / 'statcan-fed-generalized-2026.geojson'
LIST_PATH = CACHE / '343list.html'
TABLE11_PATH = CACHE / 'table11.csv'

GEOJSON_URL = (
    'https://geo.statcan.gc.ca/geo_wa/rest/services/2026/'
    'Generalized_cartographic_boundary_files/MapServer/3/query?'
    'where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=2000'
)
LIST_URL = 'https://www.elections.ca/content.aspx?section=res&dir=cir/red/343list&document=index&lang=e'
TABLE11_URL = 'https://www.elections.ca/res/rep/off/ovrGE45/62/data_donnees/table_tableau11.csv'
SOURCE_URL = 'https://www12.statcan.gc.ca/census-recensement/2026/geo/sip-pis/boundary-limites/index2026-eng.cfm?year=26'

# Official House of Commons seat allocation, 2022-2032 (Elections Canada,
# "House of Commons Seat Allocation by Province, 2022-2032").
APPORTIONMENT = [
    ('10', 'Newfoundland and Labrador', 'nl', 7),
    ('11', 'Prince Edward Island', 'pe', 4),
    ('12', 'Nova Scotia', 'ns', 11),
    ('13', 'New Brunswick', 'nb', 10),
    ('24', 'Quebec', 'qc', 78),
    ('35', 'Ontario', 'on', 122),
    ('46', 'Manitoba', 'mb', 14),
    ('47', 'Saskatchewan', 'sk', 14),
    ('48', 'Alberta', 'ab', 37),
    ('59', 'British Columbia', 'bc', 43),
    ('60', 'Yukon', 'yt', 1),
    ('61', 'Northwest Territories', 'nt', 1),
    ('62', 'Nunavut', 'nu', 1),
]
PROVINCE_BY_PREFIX = {prefix: (name, slug, seats) for prefix, name, slug, seats in APPORTIONMENT}
TOTAL_SEATS = sum(seats for _, _, _, seats in APPORTIONMENT)

# Bill C-25 (S.C. 2026, c. 20) renamed 17 electoral districts effective
# 16 September 2026. The Statistics Canada 2026 boundary file still carries
# the pre-rename names (or bilingual forms); map them explicitly to the
# current Elections Canada names.
RENAMED_2026 = {
    'Cape Spear': 'Cape Spear—Mount Pearl—Paradise',
    'Central Newfoundland': 'Coast of Bays—Central—Notre Dame',
    'Terra Nova—The Peninsulas': 'The Eastern Peninsulas',
    'Halifax West': "Halifax West—Peggy's Cove",
    'Saint John—St. Croix': 'New Brunswick Southwest',
    'Argenteuil—La Petite-Nation': 'Argenteuil—Papineau—Des Collines',
    'Beauharnois—Salaberry—Soulanges—Huntingdon': 'Vallée-du-Haut-Saint-Laurent',
    'Jonquière': 'Jonquière—Hébertville—Pays-des-Bleuets',
    'Longueuil—Charles-LeMoyne': 'Longueuil—Charles-LeMoyne—Greenfield Park',
    'Portneuf—Jacques-Cartier': 'Saint-Augustin—Portneuf—Jacques-Cartier',
    'Richmond—Arthabaska': 'Richmond—Arthabaska—des-Sources',
    'Rimouski—La Matapédia': 'Rimouski-Neigette—Mitis—Matapédia—Les Basques',
    'Brantford—Brant South—Six Nations': 'Brantford—Brant South',
    'New Tecumseth—Gwillimbury': 'York—South Simcoe',
    'York Centre': 'North York',
    'Saskatoon—University': 'Saskatoon East',
    'Cariboo—Prince George': 'Cariboo—Prince George—Omineca',
}
RENAMED_TO_OLD = {new: old for old, new in RENAMED_2026.items()}

BLOC_IDS = [
    'urban_progressives',
    'working_class_squeezed',
    'suburban_moderates',
    'western_populists',
    'quebec_sovereigntists',
]

MAP_WIDTH = 1000.0
MAP_HEIGHT = 700.0
MAP_PADDING = 16.0
# Map units are SVG coordinates; 1 SVG unit is about 6.8 km at Canada's
# mid-latitude under this fit. Adaptive simplification keeps compact paths
# while preserving small urban ridings.
SIMPLIFY_BASE = 0.30
SIMPLIFY_AREA_FACTOR = 0.05
SIMPLIFY_MIN = 0.06
MIN_PART_AREA = 0.004
LCC_CRS = '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-96 +datum=NAD83 +units=m +no_defs'


def fetch(url: str, destination: Path, accept: str = '*/*') -> None:
    if destination.exists() and destination.stat().st_size > 0:
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(url, headers={
        'User-Agent': 'political-playground-canada-district-builder/1.0',
        'Accept': accept,
    })
    with urllib.request.urlopen(request, timeout=180) as response:
        destination.write_bytes(response.read())


def normalize_alias(text: str) -> str:
    text = unicodedata.normalize('NFC', text)
    for source, target in (('’', "'"), ('‘', "'"), ('œ', 'oe'), ('Œ', 'OE'), ('æ', 'ae'), ('Æ', 'AE')):
        text = text.replace(source, target)
    text = re.sub(r'[\u2010-\u2015\u2212]', '—', text)
    text = text.replace('--', '—')
    return re.sub(r'\s+', ' ', text).strip()


def ascii_lower(text: str) -> str:
    text = text.replace('œ', 'oe').replace('Œ', 'OE').replace('æ', 'ae').replace('Æ', 'AE')
    text = ''.join(ch for ch in unicodedata.normalize('NFKD', text) if not unicodedata.combining(ch))
    return text.lower()


def slugify(text: str) -> str:
    ascii_text = ascii_lower(text).replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', ascii_text).strip('-')


def parse_current_names() -> dict[str, str]:
    raw = LIST_PATH.read_text(encoding='utf-8', errors='replace')
    names: dict[str, str] = {}
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', raw, re.S):
        cells = [html.unescape(re.sub(r'<[^>]+>', '', cell)).replace('\xa0', ' ').strip()
                 for cell in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', row, re.S)]
        if len(cells) >= 2 and re.fullmatch(r'\d{5}', cells[0]):
            name = re.sub(r'\s+', ' ', cells[1].replace('\\*', '').replace('*', '')).strip()
            if cells[0] in names:
                raise RuntimeError(f'duplicate electoral district code {cells[0]} in 343 list')
            names[cells[0]] = name
    if len(names) != 343:
        raise RuntimeError(f'expected 343 names from Elections Canada list, found {len(names)}')
    for old, new in RENAMED_2026.items():
        if new not in names.values():
            raise RuntimeError(f'Bill C-25 renamed district missing from 343 list: {new}')
    return names


def parse_table11() -> dict[str, dict[str, int | str]]:
    rows: dict[str, dict[str, int | str]] = {}
    with TABLE11_PATH.open(encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            code = str(row['Electoral District Number/Numéro de circonscription']).strip()
            if not re.fullmatch(r'\d{5}', code):
                continue
            if code in rows:
                raise RuntimeError(f'duplicate electoral district code {code} in table 11')
            rows[code] = {
                'province': row['Province'],
                'name': row['Electoral District Name/Nom de circonscription'],
                'population': int(row['Population']),
                'electors': int(row['Electors/Électeurs']),
            }
    if len(rows) != 343:
        raise RuntimeError(f'expected 343 districts in Elections Canada table 11, found {len(rows)}')
    if sum(int(row['electors']) for row in rows.values()) != 28_731_275:
        raise RuntimeError('unexpected 2025 elector total in Elections Canada table 11')
    if sum(int(row['population']) for row in rows.values()) != 36_991_981:
        raise RuntimeError('unexpected population total in Elections Canada table 11')
    return rows


def region_for(code: str) -> tuple[str, str]:
    prefix = code[:2]
    if prefix not in PROVINCE_BY_PREFIX:
        raise RuntimeError(f'unknown electoral district code prefix {prefix}')
    name, slug, _ = PROVINCE_BY_PREFIX[prefix]
    return name, slug


def has_any(name_ascii: str, tokens: tuple[str, ...]) -> bool:
    return any(token in name_ascii for token in tokens)


def normalized_profile(raw: dict[str, float]) -> dict[str, float]:
    values = {bloc: weight for bloc, weight in raw.items() if weight > 0.0}
    total = sum(values.values())
    if total <= 0:
        raise RuntimeError('empty bloc profile')
    rounded: dict[str, float] = {}
    for bloc in BLOC_IDS:
        if bloc in values:
            share = round(values[bloc] / total, 4)
            if share > 0:
                rounded[bloc] = share
    diff = round(1.0 - sum(rounded.values()), 4)
    if diff:
        largest = max(rounded, key=rounded.get)
        rounded[largest] = round(rounded[largest] + diff, 4)
    if abs(sum(rounded.values()) - 1.0) > 1e-9 or any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'invalid normalized bloc profile: {rounded}')
    return rounded


def interpolate_profile(points: list[tuple[float, dict[str, float]]], density: float) -> dict[str, float]:
    """Linearly interpolate a bloc profile over log(1 + density) anchors."""
    if density <= points[0][0]:
        return normalized_profile(points[0][1])
    if density >= points[-1][0]:
        return normalized_profile(points[-1][1])
    x = math.log1p(density)
    for index in range(len(points) - 1):
        left_density, left = points[index]
        right_density, right = points[index + 1]
        if density > right_density:
            continue
        left_x = math.log1p(left_density)
        right_x = math.log1p(right_density)
        weight = 0.0 if right_x == left_x else (x - left_x) / (right_x - left_x)
        keys = set(left) | set(right)
        blended = {
            key: left.get(key, 0.0) * (1 - weight) + right.get(key, 0.0) * weight
            for key in keys
        }
        return normalized_profile(blended)
    return normalized_profile(points[-1][1])


WESTERN_PROVINCES = {'Manitoba', 'Saskatchewan', 'Alberta', 'British Columbia'}


def normalize_and_dedupe_profiles(districts: list[dict]) -> None:
    # Remove western-populist share outside the four western provinces and
    # renormalise the remaining blocs.
    for district in districts:
        if district['region'] not in WESTERN_PROVINCES and 'western_populists' in district['blocs']:
            removed = district['blocs'].pop('western_populists')
            total = sum(district['blocs'].values())
            if total > 0:
                for bloc in list(district['blocs']):
                    district['blocs'][bloc] = round(
                        district['blocs'][bloc] + removed * (district['blocs'][bloc] / total), 4)
            s = sum(district['blocs'].values())
            largest = max(district['blocs'], key=district['blocs'].get)
            district['blocs'][largest] = round(district['blocs'][largest] + (1 - s), 4)
    # Break any remaining exact duplicate profiles with a small deterministic
    # transfer between the first two blocs (preserves the curated heuristic).
    seen: set[str] = set()
    for district in districts:
        signature = json.dumps(district['blocs'], sort_keys=True)
        if signature not in seen:
            seen.add(signature)
            continue
        import hashlib
        h = int(hashlib.sha256(district['id'].encode()).hexdigest()[:8], 16)
        keys = sorted(district['blocs'])
        a = keys[h % len(keys)]
        b = keys[(h // len(keys)) % len(keys)]
        if a == b:
            b = keys[(keys.index(a) + 1) % len(keys)]
        for attempt in range(20):
            candidate = dict(district['blocs'])
            delta = 0.0005 + ((h + attempt) % 5) * 0.0002
            if candidate[a] > delta + 0.001 and candidate[b] > 0.001:
                candidate[a] = round(candidate[a] - delta, 4)
                candidate[b] = round(candidate[b] + delta, 4)
                total = sum(candidate.values())
                largest = max(candidate, key=candidate.get)
                candidate[largest] = round(candidate[largest] + (1 - total), 4)
                cand_sig = json.dumps(candidate, sort_keys=True)
                if cand_sig not in seen:
                    district['blocs'] = candidate
                    seen.add(cand_sig)
                    break
            keys = keys[1:] + keys[:1]
            h = (h * 1664525 + 1013904223) & 0xFFFFFFFF

def bloc_profile(region: str, name: str, density: float) -> dict[str, float]:
    """Curated game-bloc profile from province, population density and name tokens.

    Density is official 2025 electors divided by Statistics Canada land area
    (electors per km2). Between anchor points, shares vary continuously with
    log density. These shares are game constants, not election results.
    """
    key = ascii_lower(name)
    if region == 'Quebec':
        if has_any(key, ('lac-saint-louis', 'pierrefonds', 'dollard', 'notre-dame-de-grace', 'westmount', 'mount-royal', 'vaudreuil', 'brossard', 'saint-lambert')):
            return normalized_profile({
                'urban_progressives': 0.20, 'working_class_squeezed': 0.10,
                'suburban_moderates': 0.56, 'quebec_sovereigntists': 0.14,
            })
        if has_any(key, ('argenteuil', 'hull', 'aylmer', 'gatineau', 'pontiac')):
            return normalized_profile({
                'urban_progressives': 0.22, 'working_class_squeezed': 0.08,
                'suburban_moderates': 0.56, 'quebec_sovereigntists': 0.14,
            })
        if has_any(key, (
            'quebec centre', 'beauport', 'charlesbourg', 'louis-hebert', 'louis-saint-laurent',
            'portneuf', 'levis', 'bellechasse', 'montmorency', 'cote-du-sud', 'saint-augustin',
            'saint-maurice', 'trois-rivieres', 'berthier', 'joliette', 'becancour', 'drummond',
            'richmond', 'shefford', 'saint-jean', 'saint-hyacinthe', 'mirabel',
        )):
            return normalized_profile({
                'urban_progressives': 0.16, 'working_class_squeezed': 0.18,
                'suburban_moderates': 0.40, 'quebec_sovereigntists': 0.26,
            })
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.06, 'working_class_squeezed': 0.16, 'suburban_moderates': 0.26, 'quebec_sovereigntists': 0.52}),
            (80.0, {'urban_progressives': 0.10, 'working_class_squeezed': 0.14, 'suburban_moderates': 0.28, 'quebec_sovereigntists': 0.48}),
            (400.0, {'urban_progressives': 0.12, 'working_class_squeezed': 0.12, 'suburban_moderates': 0.34, 'quebec_sovereigntists': 0.42}),
            (800.0, {'urban_progressives': 0.20, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.56, 'quebec_sovereigntists': 0.16}),
            (2000.0, {'urban_progressives': 0.34, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.44, 'quebec_sovereigntists': 0.14}),
            (4000.0, {'urban_progressives': 0.46, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.32, 'quebec_sovereigntists': 0.14}),
        ], density)

    if region == 'Ontario':
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.10, 'working_class_squeezed': 0.36, 'suburban_moderates': 0.44, 'western_populists': 0.10}),
            (300.0, {'urban_progressives': 0.14, 'working_class_squeezed': 0.22, 'suburban_moderates': 0.52, 'western_populists': 0.12}),
            (900.0, {'urban_progressives': 0.22, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.64, 'western_populists': 0.06}),
            (2000.0, {'urban_progressives': 0.26, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.62, 'western_populists': 0.04}),
            (3500.0, {'urban_progressives': 0.46, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.42, 'western_populists': 0.04}),
            (5000.0, {'urban_progressives': 0.50, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.38, 'western_populists': 0.04}),
        ], density)

    if region == 'British Columbia':
        if has_any(key, (
            'victoria', 'esquimalt', 'saanich', 'nanaimo', 'courtenay', 'cowichan',
            'north island', 'powell river', 'new westminster', 'burnaby', 'vancouver',
        )):
            return normalized_profile({
                'urban_progressives': 0.44, 'working_class_squeezed': 0.08,
                'suburban_moderates': 0.40, 'western_populists': 0.08,
            })
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.10, 'working_class_squeezed': 0.14, 'suburban_moderates': 0.50, 'western_populists': 0.26}),
            (600.0, {'urban_progressives': 0.16, 'working_class_squeezed': 0.10, 'suburban_moderates': 0.56, 'western_populists': 0.18}),
            (1500.0, {'urban_progressives': 0.26, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.60, 'western_populists': 0.06}),
            (3500.0, {'urban_progressives': 0.46, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.42, 'western_populists': 0.04}),
        ], density)

    if region == 'Alberta':
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.04, 'working_class_squeezed': 0.24, 'suburban_moderates': 0.26, 'western_populists': 0.46}),
            (700.0, {'urban_progressives': 0.10, 'working_class_squeezed': 0.12, 'suburban_moderates': 0.48, 'western_populists': 0.30}),
            (1800.0, {'urban_progressives': 0.40, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.46, 'western_populists': 0.06}),
        ], density)

    if region in ('Saskatchewan', 'Manitoba'):
        if has_any(key, ('churchill', 'desnethe', 'keewatinook', 'missinippi')):
            return normalized_profile({
                'urban_progressives': 0.50, 'working_class_squeezed': 0.08,
                'suburban_moderates': 0.38, 'western_populists': 0.04,
            })
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.04, 'working_class_squeezed': 0.22, 'suburban_moderates': 0.34, 'western_populists': 0.40}),
            (600.0, {'urban_progressives': 0.14, 'working_class_squeezed': 0.12, 'suburban_moderates': 0.50, 'western_populists': 0.24}),
            (1600.0, {'urban_progressives': 0.26, 'working_class_squeezed': 0.08, 'suburban_moderates': 0.62, 'western_populists': 0.04}),
        ], density)

    if region == 'Prince Edward Island':
        return normalized_profile({
            'urban_progressives': 0.18, 'working_class_squeezed': 0.07,
            'suburban_moderates': 0.68, 'western_populists': 0.07,
        })

    if region == 'Newfoundland and Labrador':
        if has_any(key, ("st. john's", "st john's", 'st-johns')):
            return normalized_profile({
                'urban_progressives': 0.40, 'working_class_squeezed': 0.05,
                'suburban_moderates': 0.50, 'western_populists': 0.05,
            })
        if 'labrador' in key:
            return normalized_profile({
                'urban_progressives': 0.24, 'working_class_squeezed': 0.07,
                'suburban_moderates': 0.60, 'western_populists': 0.09,
            })
        return normalized_profile({
            'urban_progressives': 0.18, 'working_class_squeezed': 0.07,
            'suburban_moderates': 0.66, 'western_populists': 0.09,
        })

    if region in ('Nova Scotia', 'New Brunswick'):
        return interpolate_profile([
            (0.0, {'urban_progressives': 0.18, 'working_class_squeezed': 0.07, 'suburban_moderates': 0.68, 'western_populists': 0.07}),
            (250.0, {'urban_progressives': 0.18, 'working_class_squeezed': 0.07, 'suburban_moderates': 0.68, 'western_populists': 0.07}),
            (800.0, {'urban_progressives': 0.22, 'working_class_squeezed': 0.06, 'suburban_moderates': 0.66, 'western_populists': 0.06}),
            (2000.0, {'urban_progressives': 0.36, 'working_class_squeezed': 0.05, 'suburban_moderates': 0.55, 'western_populists': 0.04}),
        ], density)

    if region == 'Yukon':
        return normalized_profile({
            'urban_progressives': 0.24, 'working_class_squeezed': 0.08,
            'suburban_moderates': 0.62, 'western_populists': 0.06,
        })

    if region in ('Northwest Territories', 'Nunavut'):
        return normalized_profile({
            'urban_progressives': 0.48, 'working_class_squeezed': 0.08,
            'suburban_moderates': 0.38, 'western_populists': 0.06,
        })

    raise RuntimeError(f'no bloc rules for region {region}')

def build_geometry() -> tuple[dict[str, dict], dict[str, float]]:
    raw = json.loads(GEOJSON_PATH.read_text(encoding='utf-8'))
    features = raw.get('features', [])
    if len(features) != 343:
        raise RuntimeError(f'expected 343 features in StatCan generalized FED file, found {len(features)}')
    codes = [str(feature['properties']['FEDUID']) for feature in features]
    if len(set(codes)) != 343:
        raise RuntimeError('duplicate FEDUID in StatCan generalized FED file')
    geometries = [shape(feature['geometry']) for feature in features]
    frame = gpd.GeoDataFrame({'code': codes}, geometry=geometries, crs=4326)
    frame = frame.to_crs(LCC_CRS)
    min_x, min_y, max_x, max_y = frame.total_bounds
    width = max_x - min_x
    height = max_y - min_y
    inner_w = MAP_WIDTH - 2 * MAP_PADDING
    inner_h = MAP_HEIGHT - 2 * MAP_PADDING
    scale = min(inner_w / width, inner_h / height)
    offset_x = (MAP_WIDTH - width * scale) / 2 - min_x * scale
    offset_y = (MAP_HEIGHT - height * scale) / 2 + max_y * scale
    frame['geometry'] = frame.geometry.apply(
        lambda geom: affine_transform(geom, [scale, 0, 0, -scale, offset_x, offset_y])
    )

    result: dict[str, dict] = {}
    for code, geom in zip(codes, frame.geometry):
        area = geom.area
        tolerance = max(SIMPLIFY_MIN, min(SIMPLIFY_BASE, math.sqrt(max(area, 1e-6)) * SIMPLIFY_AREA_FACTOR))
        simplified = geom.simplify(tolerance, preserve_topology=False)
        if simplified.is_empty:
            simplified = geom.simplify(tolerance * 0.25, preserve_topology=False)
        parts = list(simplified.geoms) if simplified.geom_type == 'MultiPolygon' else [simplified]
        parts = [part for part in parts if not part.is_empty and part.area >= MIN_PART_AREA]
        if not parts:
            simplified = geom.simplify(tolerance * 0.1, preserve_topology=False)
            parts = list(simplified.geoms) if simplified.geom_type == 'MultiPolygon' else [simplified]
            parts = [part for part in parts if not part.is_empty and part.area > 0]
        if not parts:
            parts = [geom]
        parts.sort(key=lambda part: part.area, reverse=True)

        pieces: list[str] = []
        kept_parts = []
        for part in parts:
            points: list[tuple[float, float]] = []
            for x, y in part.exterior.coords[:-1]:
                point = (round(float(x), 1), round(float(y), 1))
                if not points or point != points[-1]:
                    points.append(point)
            if len(points) > 1 and points[0] == points[-1]:
                points.pop()
            if len(points) < 3:
                continue
            kept_parts.append(part)
            pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in points) + 'Z')
        if not pieces:
            raise RuntimeError(f'riding {code} produced no usable SVG path')
        anchor_part = kept_parts[0]
        point = anchor_part.representative_point()
        label = [round(float(point.x), 1), round(float(point.y), 1)]
        if not (0 <= label[0] <= MAP_WIDTH and 0 <= label[1] <= MAP_HEIGHT):
            raise RuntimeError(f'riding {code} label anchor is outside the canvas: {label}')
        path = ''.join(pieces)
        if not path.startswith('M') or not path.endswith('Z'):
            raise RuntimeError(f'riding {code} path is malformed')
        result[code] = {'path': path, 'label': label}
    return result, {'scale_px_per_km': scale * 1000.0, 'bounds': list(frame.total_bounds)}


def build_entry() -> dict:
    fetch(GEOJSON_URL, GEOJSON_PATH, 'application/geo+json, application/json')
    fetch(LIST_URL, LIST_PATH, 'text/html')
    fetch(TABLE11_URL, TABLE11_PATH, 'text/csv')

    names = parse_current_names()
    table11 = parse_table11()
    if set(names) != set(table11):
        raise RuntimeError('Elections Canada 343 list and 2025 results table disagree on district codes')

    raw_geo = json.loads(GEOJSON_PATH.read_text(encoding='utf-8'))
    source_names = {str(f['properties']['FEDUID']): f['properties']['FEDNAME'] for f in raw_geo['features']}
    if set(source_names) != set(names):
        raise RuntimeError('StatCan FED codes do not match Elections Canada 343 codes')

    for code, current_name in names.items():
        parts = [part.strip() for part in str(source_names[code]).split(' / ')]
        allowed = {normalize_alias(current_name)}
        old_name = RENAMED_TO_OLD.get(current_name)
        if old_name:
            allowed.add(normalize_alias(old_name))
        if not any(normalize_alias(part) in allowed for part in parts):
            raise RuntimeError(
                f'name mapping missing for {code}: source {source_names[code]!r}, current {current_name!r}'
            )

    geometry_by_code, projection_info = build_geometry()

    districts: list[dict] = []
    counts_by_region: dict[str, int] = {}
    ids: set[str] = set()
    for code in sorted(names):
        region, _ = region_for(code)
        counts_by_region[region] = counts_by_region.get(region, 0) + 1
        name = names[code]
        slug = slugify(name)
        if not re.fullmatch(r'[a-z0-9-]+', slug) or slug in ids:
            raise RuntimeError(f'invalid or duplicate district slug for {code} {name}: {slug}')
        ids.add(slug)
        electors = int(table11[code]['electors'])
        land_area = None
        for feature in raw_geo['features']:
            if str(feature['properties']['FEDUID']) == code:
                land_area = float(feature['properties']['LANDAREA'])
                break
        if not land_area or land_area <= 0:
            raise RuntimeError(f'missing land area for {code}')
        density = electors / land_area
        geometry = geometry_by_code[code]
        districts.append({
            'id': slug,
            'name': name,
            'weight': electors,
            'nation': 'Canada',
            'region': region,
            'blocs': bloc_profile(region, name, density),
            'path': geometry['path'],
            'label': geometry['label'],
        })
    normalize_and_dedupe_profiles(districts)

    for prefix, region, _, seats in APPORTIONMENT:
        found = counts_by_region.get(region, 0)
        if found != seats:
            raise RuntimeError(f'{region}: expected {seats} ridings, found {found}')
    if len(districts) != TOTAL_SEATS:
        raise RuntimeError(f'expected {TOTAL_SEATS} ridings, found {len(districts)}')

    groups = []
    for _, region, slug, seats in APPORTIONMENT:
        members = [district['id'] for district in districts if district['region'] == region]
        if len(members) != seats:
            raise RuntimeError(f'group {region} member count mismatch')
        groups.append({
            'id': slug,
            'name': region,
            'districtIds': members,
            'seats': seats,
        })

    entry = {
        'mapKind': 'official',
        'modes': ['district-fptp', 'national-pr'],
        'modeInfo': {
            'district-fptp': {
                'label': 'House of Commons first past the post',
                'description': (
                    'Canada is divided into 343 single-member ridings across the 10 provinces and '
                    '3 territories. The candidate with the most votes in each riding wins its seat; '
                    '172 of the 343 seats are needed for a majority. The Bloc Québécois contests '
                    'Quebec ridings only.'
                ),
                'summary': '343 ridings · 10 provinces & 3 territories · 172 for a majority',
            },
        },
        'source': {
            'source': (
                'Statistics Canada 2026 Census generalized cartographic boundary file '
                '(Federal Electoral Districts, 2023 Representation Order) + Elections Canada '
                '343 riding list (Bill C-25 names to 16 Sep 2026) and 2025 general election results'
            ),
            'url': SOURCE_URL,
            'license': 'Open Government Licence – Canada',
            'note': (
                '343 official federal electoral districts (2023 Representation Order): '
                '10 provinces + 3 territories; current names reflect Bill C-25 '
                '(17 district renames effective 16 Sep 2026). Geometry is the official Statistics Canada '
                'generalized land cartographic boundary file, projected north-up with Lambert '
                'conformal conic. Weights are official 2025 general-election elector counts. '
                'Local voter-bloc profiles are curated province/density heuristics, not election results.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }
    print('Projection:', projection_info)
    return entry


def main() -> None:
    original = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    original_without_canada = {key: value for key, value in original.items() if key != 'countries'}
    other_countries = {key: value for key, value in original['countries'].items() if key != 'CANADA'}
    entry = build_entry()
    updated = {
        **original,
        'countries': {**original['countries'], 'CANADA': entry},
    }
    for key, value in other_countries.items():
        if updated['countries'][key] != value:
            raise RuntimeError(f'builder mutated unrelated country {key}')
    for key, value in original_without_canada.items():
        if updated[key] != value:
            raise RuntimeError(f'builder mutated top-level field {key}')

    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(updated, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    os.replace(temp_path, DISTRICTS_PATH)

    path_chars = sum(len(district['path']) for district in entry['districts'])
    total_weight = sum(district['weight'] for district in entry['districts'])
    print(
        f'Updated CANADA: {len(entry["districts"])} ridings, {len(entry["groups"])} province/territory groups, '
        f'{sum(group["seats"] for group in entry["groups"])} seats, {path_chars:,} path chars, '
        f'{total_weight:,} electors'
    )
    assert len(entry['districts']) == 343 and len(entry['groups']) == 13
    assert sum(group['seats'] for group in entry['groups']) == 343
    assert sum(district['weight'] for district in entry['districts']) == 28_731_275
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])
    assert all(len(district['path']) > 20 for district in entry['districts'])


if __name__ == '__main__':
    main()
