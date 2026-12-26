#!/usr/bin/env python3
"""Build the Netherlands kieskringen map entry in src/data/districts.json.

The 19 European kieskringen are unions of CBS 2022 municipalities, projected
and simplified into the shared 1000 x 700 SVG space. Kieskring 20 (Bonaire,
Sint Eustatius and Saba) is drawn as a clearly labelled schematic inset tile
because the cached CBS municipality layer covers the European Netherlands only.

Sources:
- Municipality boundaries + kieskring membership: Kiesraad electionmaps
  (https://github.com/kiesraad/electionmaps), map data CC BY 4.0 (CBS, Kadaster).
- Province boundaries (assignment of municipalities to province-wide
  kieskringen): geoBoundaries NLD ADM1 (CC0 1.0, Nationaal Georegister).

Usage: python3 scripts/build-netherlands-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
import warnings
from collections import Counter
from pathlib import Path

from shapely.geometry import box, shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)

SOURCES = {
    'municipalities': (
        CACHE / 'nld-cbs2022-wgs84.geojson',
        'https://raw.githubusercontent.com/kiesraad/electionmaps/main/cbs2022_april_wgs84.min.geo.json',
    ),
    'kieskringen': (
        CACHE / 'nld-kieskringen.json',
        'https://raw.githubusercontent.com/kiesraad/electionmaps/main/kieskringen_2022-01-01.json',
    ),
    'provinces': (
        CACHE / 'nld-adm1.geojson',
        'https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/NLD/ADM1/geoBoundaries-NLD-ADM1.geojson',
    ),
}

# Official kieskring numbers -> stable slug + user-friendly Dutch display name.
KIESKRINGEN = [
    (1, 'groningen', 'Groningen', 590_000),
    (2, 'leeuwarden', 'Leeuwarden', 650_000),
    (3, 'assen', 'Assen', 500_000),
    (4, 'zwolle', 'Zwolle', 1_170_000),
    (5, 'lelystad', 'Lelystad', 440_000),
    (6, 'nijmegen', 'Nijmegen', 600_000),
    (7, 'arnhem', 'Arnhem', 1_550_000),
    (8, 'utrecht', 'Utrecht', 1_060_000),
    (9, 'amsterdam', 'Amsterdam', 660_000),
    (10, 'haarlem', 'Haarlem', 800_000),
    (11, 'den-helder', 'Den Helder', 700_000),
    (12, 'den-haag', 'Den Haag', 430_000),
    (13, 'rotterdam', 'Rotterdam', 470_000),
    (14, 'dordrecht', 'Dordrecht', 650_000),
    (15, 'leiden', 'Leiden', 900_000),
    (16, 'middelburg', 'Middelburg', 390_000),
    (17, 'tilburg', 'Tilburg', 750_000),
    (18, 'den-bosch', 'Den Bosch', 1_050_000),
    (19, 'maastricht', 'Maastricht', 890_000),
    (20, 'bonaire', 'Bonaire', 27_000),
]

BLOC_IDS = [
    'metropolitan_liberals',
    'polder_conservatives',
    'green_left_socialists',
    'agrarian_populists',
    'moderate_centrists',
    'liberal_conservatives',
]

# Local voter-bloc mix per kieskring. Urban kieskringen lean metropolitan and
# green-left; the northern and eastern countryside leans polder/agrarian;
# Bonaire is a small Caribbean electorate with a distinct local mix.
BLOC_PROFILES = {
    1: [.22, .15, .27, .09, .15, .12],   # Groningen
    2: [.13, .30, .16, .22, .10, .09],   # Leeuwarden
    3: [.10, .32, .15, .21, .12, .10],   # Assen
    4: [.09, .30, .13, .23, .15, .10],   # Zwolle
    5: [.15, .27, .10, .21, .16, .11],   # Lelystad
    6: [.23, .14, .27, .05, .17, .14],   # Nijmegen
    7: [.21, .21, .21, .14, .11, .12],   # Arnhem
    8: [.25, .13, .24, .06, .17, .15],   # Utrecht
    9: [.36, .06, .27, .05, .14, .12],   # Amsterdam
    10: [.29, .13, .21, .06, .17, .14],  # Haarlem
    11: [.21, .31, .08, .14, .14, .12],  # Den Helder
    12: [.27, .15, .20, .08, .16, .14],  # Den Haag
    13: [.24, .18, .18, .12, .14, .14],  # Rotterdam
    14: [.20, .28, .11, .16, .13, .12],  # Dordrecht
    15: [.25, .16, .22, .06, .16, .15],  # Leiden
    16: [.12, .34, .09, .21, .13, .11],  # Middelburg
    17: [.20, .27, .10, .16, .15, .12],  # Tilburg
    18: [.13, .30, .10, .21, .14, .12],  # Den Bosch
    19: [.22, .28, .10, .13, .15, .12],  # Maastricht
    20: [.11, .24, .08, .18, .28, .11],  # Bonaire
}


def fetch_cached(path: Path, url: str) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    urllib.request.urlretrieve(url, path)


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    # Keep the serialized shares summing to exactly 1.0000.
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def path_and_label(geom, min_area: float = 0.4) -> tuple[str, list[float]]:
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
    for path, url in SOURCES.values():
        fetch_cached(path, url)

    municipality_data = json.loads(SOURCES['municipalities'][0].read_text())
    kieskring_data = json.loads(SOURCES['kieskringen'][0].read_text())
    province_data = json.loads(SOURCES['provinces'][0].read_text())

    province_geoms = {}
    for feature in province_data['features']:
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        province_geoms[feature['properties']['shapeName']] = geom

    municipalities: dict[str, object] = {}
    for feature in municipality_data['features']:
        name = feature['properties']['name']
        if name == 'Hoekse Waard':  # CBS layer spelling; Kieskraad uses Hoeksche Waard.
            name = 'Hoeksche Waard'
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        municipalities[name] = geom

    municipality_province: dict[str, str] = {}
    for name, geom in municipalities.items():
        point = geom.representative_point()
        hits = [province for province, province_geom in province_geoms.items() if province_geom.contains(point)]
        if len(hits) != 1:
            ranked = sorted(
                ((province_geom.intersection(geom).area, province) for province, province_geom in province_geoms.items()),
                reverse=True,
            )
            if not ranked or ranked[0][0] <= 0:
                raise RuntimeError(f'Could not place municipality {name} in a province')
            hits = [ranked[0][1]]
        municipality_province[name] = hits[0]

    # The Kiesraad rules are dated 2023, while the CBS geometry is 2022:
    # Weesp was merged into Amsterdam and is already represented by Amsterdam's
    # 2022 polygon, so drop it from the explicit municipality lists.
    merged_away = {'Weesp'}
    assignment: dict[str, int] = {}
    for entry in kieskring_data:
        number = entry['kieskringnummer']
        if number == 20:
            continue
        area = entry['gebied']
        names: list[str]
        if area.get('provincie'):
            province = area['provincie']
            names = [name for name, value in municipality_province.items() if value == province]
            excluded = set(area.get('exclusief', [])) - merged_away
            names = [name for name in names if name not in excluded]
        elif area.get('gemeenten'):
            names = [name for name in area['gemeenten'] if name in municipalities and name not in merged_away]
        else:
            raise RuntimeError(f'Unhandled kieskring rule: {entry}')
        for name in names:
            if name in assignment:
                raise RuntimeError(f'{name} assigned to kieskringen {assignment[name]} and {number}')
            assignment[name] = number

    missing = sorted(set(municipalities) - set(assignment))
    extra = sorted(set(assignment) - set(municipalities))
    if missing or extra:
        raise RuntimeError(f'Kieskring coverage mismatch: missing={missing}, extra={extra}')

    kies_geoms = {}
    for number in range(1, 20):
        members = [municipalities[name] for name, assigned in assignment.items() if assigned == number]
        if not members:
            raise RuntimeError(f'Kieskring {number} has no municipalities')
        kies_geoms[number] = unary_union(members)

    xs: list[float] = []
    ys: list[float] = []
    for geom in kies_geoms.values():
        min_x, min_y, max_x, max_y = geom.bounds
        xs.extend([min_x, max_x])
        ys.extend([min_y, max_y])
    mid_lat = (min(ys) + max(ys)) / 2
    lon_scale = math.cos(math.radians(mid_lat))
    projected_x = [x * lon_scale for x in xs]
    projected_y = [-y for y in ys]
    min_px, max_px = min(projected_x), max(projected_x)
    min_py, max_py = min(projected_y), max(projected_y)
    width, height, padding = 1000, 700, 28
    scale = min((width - 2 * padding) / (max_px - min_px), (height - 2 * padding) / (max_py - min_py))
    off_x = (width - (max_px - min_px) * scale) / 2
    off_y = (height - (max_py - min_py) * scale) / 2

    def project(x, y, z=None):
        return (x * lon_scale - min_px) * scale + off_x, (-y - min_py) * scale + off_y

    transformed = {
        number: shapely_transform(project, geom).simplify(0.35, preserve_topology=True)
        for number, geom in kies_geoms.items()
    }

    districts = []
    for number, district_id, display_name, weight in KIESKRINGEN:
        if number == 20:
            # Schematic inset tile, like France's small overseas collectivities.
            geom = box(800, 530, 940, 596)
            path = 'M800 530H940V596H800Z'
            label = [870, 563]
        else:
            geom = transformed[number]
            path, label = path_and_label(geom, 0.4)
        districts.append({
            'id': district_id,
            'name': display_name,
            'weight': weight,
            'blocs': normalize_blocs(BLOC_PROFILES[number]),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'official',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': 'CBS / Kadaster via Kiesraad electionmaps (municipal unions); Bonaire tile schematic',
            'url': 'https://github.com/kiesraad/electionmaps',
            'license': 'CC BY 4.0 (CBS, Kadaster); province geometry CC0 (Nationaal Georegister)',
        },
        'modeInfo': {
            'district-pr': {
                'label': 'National list PR',
                'description': 'One nationwide 150-seat Tweede Kamer election. Parties win seats by the D’Hondt highest-averages method across all 20 kieskringen; 76 seats form a majority.',
                'summary': '150 seats · national list across 20 kieskringen',
            },
        },
        'districts': districts,
        'groups': [{
            'id': 'netherlands',
            'name': 'Netherlands',
            'districtIds': [district['id'] for district in districts],
            'seats': 150,
            'allocation': 'd-hondt',
        }],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    data['countries']['NETHERLANDS'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated NETHERLANDS: {len(entry["districts"])} kieskringen, {total_chars} path chars')
    counts = Counter(entry['groups'][0]['districtIds'])
    assert len(counts) == 20 and len(entry['groups'][0]['districtIds']) == 20
    assert entry['groups'][0]['seats'] == 150
    assert sum(1 for district in entry['districts'] if abs(sum(district['blocs'].values()) - 1) < 1e-9) == 20


if __name__ == '__main__':
    main()
