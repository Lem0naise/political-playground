#!/usr/bin/env python3
"""Build the GERMANY entry in src/data/districts.json.

The map is the real 299-Wahlkreis geography for the 21st Bundestag election
(23 February 2025), using the official generalised Wahlkreis layer published
by Die Bundeswahlleiterin / Statistisches Bundesamt with Geobasis-DE/BKG
geoinformation. The same official feature service carries the preliminary
final 2025 results per Wahlkreis; those second-vote shares are converted into
the game's six voter-bloc local profiles so that each Wahlkreis has a real,
distinct political geography rather than a synthetic split.

Geometry source:
  https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/Wahlergebnisse_2025_Wahlkreise/FeatureServer/0
  (Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden 2024/2025,
   Wahlkreiskarte für die Wahl zum 21. Deutschen Bundestag;
   Grundlage der Geoinformationen © Geobasis-DE / BKG 2024,
   Datenlizenz Deutschland – Namensnennung 2.0)
Download page: https://www.bundeswahlleiterin.de/bundestagswahlen/2025/wahlkreiseinteilung/downloads.html

The cached GeoJSON lives at /tmp/opencode/geo/germany/wahlkreise-2025.geojson
and is downloaded if missing. Only countries.GERMANY is replaced; every other
country and top-level field in districts.json is preserved.

Usage: python3 scripts/build-germany-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
import warnings
from collections import defaultdict
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo/germany')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'wahlkreise-2025.geojson'
DOWNLOAD_URL = (
    'https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/'
    'Wahlergebnisse_2025_Wahlkreise/FeatureServer/0/query?where=1%3D1&'
    'outFields=*&outSR=4326&f=geojson&resultRecordCount=2000'
)
SOURCE_PAGE = 'https://www.bundeswahlleiterin.de/bundestagswahlen/2025/wahlkreiseinteilung/downloads.html'
SOURCE_SERVICE = (
    'https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/'
    'Wahlergebnisse_2025_Wahlkreise/FeatureServer/0'
)

LAND_SLUGS = {
    'Schleswig-Holstein': 'schleswig-holstein',
    'Mecklenburg-Vorpommern': 'mecklenburg-vorpommern',
    'Hamburg': 'hamburg',
    'Niedersachsen': 'niedersachsen',
    'Bremen': 'bremen',
    'Brandenburg': 'brandenburg',
    'Sachsen-Anhalt': 'sachsen-anhalt',
    'Berlin': 'berlin',
    'Nordrhein-Westfalen': 'nordrhein-westfalen',
    'Sachsen': 'sachsen',
    'Hessen': 'hessen',
    'Thüringen': 'thueringen',
    'Rheinland-Pfalz': 'rheinland-pfalz',
    'Bayern': 'bayern',
    'Baden-Württemberg': 'baden-wuerttemberg',
    'Saarland': 'saarland',
}

BLOC_IDS = [
    'christian_democrats',
    'social_democrats',
    'green_urbanites',
    'right_wing_populists',
    'market_liberals',
    'anti_establishment_left',
]

# Official second-vote shares (2025 preliminary final result) -> game blocs.
# CDU and CSU are one parliamentary group in the game roster; BSW and Die Linke
# are both folded into the anti-establishment-left bloc; small parties are
# excluded and the six mapped shares are renormalised per Wahlkreis.
PARTY_BLOC_FIELDS = {
    'christian_democrats': ['cdu_2_vorl', 'csu_2_vorl'],
    'social_democrats': ['spd_2_vorl'],
    'green_urbanites': ['grün_2_vorl'],
    'right_wing_populists': ['afd_2_vorl'],
    'market_liberals': ['fdp_2_vorl'],
    'anti_establishment_left': ['link_2_vorl', 'bsw_2_vorl'],
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 16.0
SIMPLIFY_TOLERANCE = 0.45
MIN_RING_AREA = 0.55


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {DOWNLOAD_URL}')
    request = urllib.request.Request(
        DOWNLOAD_URL,
        headers={
            'User-Agent': 'political-playground-germany-district-builder/1.0',
            'Accept': 'application/geo+json, application/json',
        },
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def number(value) -> float:
    return float(value) if isinstance(value, (int, float)) else 0.0


def normalize_blocs(raw: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, raw.get(bloc, 0.0)) for bloc in BLOC_IDS)
    if total <= 0:
        raise ValueError('Wahlkreis has no usable second-vote shares')
    rounded = {bloc: round(max(0.0, raw.get(bloc, 0.0)) / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def path_and_label(geom, min_area: float = MIN_RING_AREA) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    parts = [part for part in parts if not part.is_empty]
    kept = [part for part in parts if part.area >= min_area]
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
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    features = sorted(raw.get('features', []), key=lambda feature: feature['properties']['WKR_NR'])
    if len(features) != 299:
        raise RuntimeError(f'expected 299 Wahlkreise, found {len(features)}')
    if len({feature['properties']['WKR_NR'] for feature in features}) != 299:
        raise RuntimeError('duplicate Wahlkreis numbers in source')
    if len({feature['properties']['WKR_NAME'] for feature in features}) != 299:
        raise RuntimeError('duplicate Wahlkreis names in source')

    lands = sorted(
        {feature['properties']['LAND_NAME'] for feature in features},
        key=lambda name: (min(f['properties']['LAND_NR'] for f in features if f['properties']['LAND_NAME'] == name), name),
    )
    if set(lands) != set(LAND_SLUGS):
        raise RuntimeError(f'unexpected Länder: {sorted(set(lands) ^ set(LAND_SLUGS))}')

    raw_geoms = {}
    for feature in features:
        nr = feature['properties']['WKR_NR']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[nr] = geom

    all_bounds = [geom.bounds for geom in raw_geoms.values()]
    mid_lat = (min(bound[1] for bound in all_bounds) + max(bound[1] for bound in all_bounds)) / 2
    cos_lat = math.cos(math.radians(mid_lat))

    def equirectangular(lon: float, lat: float, z=None) -> tuple[float, float]:
        # SVG y increases downward, so negate latitude to keep north at the top.
        return math.radians(lon) * cos_lat, -math.radians(lat)

    projected = {nr: shapely_transform(equirectangular, geom) for nr, geom in raw_geoms.items()}
    xs = []
    ys = []
    for geom in projected.values():
        for part in (geom.geoms if geom.geom_type == 'MultiPolygon' else [geom]):
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    inner_w = MAP_WIDTH - 2 * MAP_PADDING
    inner_h = MAP_HEIGHT - 2 * MAP_PADDING
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    offset_x = (MAP_WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (MAP_HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    def fit(x: float, y: float, z=None) -> tuple[float, float]:
        return x * scale + offset_x, y * scale + offset_y

    districts = []
    group_members: dict[str, list[str]] = defaultdict(list)
    for feature in features:
        props = feature['properties']
        nr = int(props['WKR_NR'])
        land = props['LAND_NAME']
        district_id = f'wk-{nr:03d}'
        geom = shapely_transform(fit, projected[nr]).simplify(SIMPLIFY_TOLERANCE, preserve_topology=True)
        path, label = path_and_label(geom)
        raw_blocs = {
            bloc: sum(number(props.get(field)) for field in fields)
            for bloc, fields in PARTY_BLOC_FIELDS.items()
        }
        electorate = number(props.get('Wahlb_Zweitstimmen_Vorläufig'))
        if electorate <= 0:
            electorate = number(props.get('Wahlb_Erststimmen_Vor'))
        if electorate <= 0:
            raise RuntimeError(f'Wahlkreis {nr} has no electorate weight')
        districts.append({
            'id': district_id,
            'name': props['WKR_NAME'],
            'weight': int(round(electorate)),
            'region': land,
            'blocs': normalize_blocs(raw_blocs),
            'path': path,
            'label': label,
        })
        group_members[LAND_SLUGS[land]].append(district_id)

    candidates = {
        'mixedMember': {
            'totalSeats': 630,
            'thresholdPercent': 5,
            'thresholdConstituencyWins': 3,
            'regionalLists': True,
        },
        'mapKind': 'official',
        'modes': ['mixed-member-pr', 'national-pr'],
        'source': {
            'source': 'Die Bundeswahlleiterin / Statistisches Bundesamt Wahlkreise 2025 (Geobasis-DE/BKG)',
            'url': SOURCE_PAGE,
            'license': 'Datenlizenz Deutschland – Namensnennung 2.0 (Geobasis-DE/BKG); © Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden 2024/2025',
            'note': (
                '299 official generalised Wahlkreis boundaries for the 21st Bundestag election, '
                'projected into the shared 1000x700 SVG space. Local bloc profiles are derived '
                'from official 2025 preliminary final second-vote shares via the ArcGIS feature '
                'service at ' + SOURCE_SERVICE + '; CDU and CSU are combined, BSW and Die Linke '
                'map to the anti-establishment-left bloc, and other parties are omitted before '
                'renormalising each Wahlkreis. Weights use the official eligible-voter counts.'
            ),
        },
        'modeInfo': {
            'mixed-member-pr': {
                'label': 'Bundestag personalised PR',
                'description': (
                    '299 Wahlkreise elect one MP each by first-vote FPTP, but the fixed 630-seat '
                    'Bundestag is apportioned by second votes using Sainte-Laguë. Parties need 5% '
                    'of second votes or three constituency wins. Constituency winners are seated '
                    'only within their party’s Land entitlement, so excess winners are not seated; '
                    'no overhang or balance seats are added and 316 seats form a majority.'
                ),
                'summary': '630 seats · 299 Wahlkreise · 16 Land lists · 5% / 3-seat threshold',
            },
        },
        'districts': districts,
        'groups': [
            {
                'id': LAND_SLUGS[land],
                'name': land,
                'districtIds': sorted(group_members[LAND_SLUGS[land]]),
                # Metadata: number of Wahlkreise in the Land. Mixed-member
                # allocation computes each Land's seat total dynamically from
                # second votes and does not read this field as a fixed quota.
                'seats': len(group_members[LAND_SLUGS[land]]),
            }
            for land in lands
        ],
    }
    return candidates


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    data['countries']['GERMANY'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated GERMANY: {len(entry["districts"])} Wahlkreise, {len(entry["groups"])} Länder, '
        f'{entry["mixedMember"]["totalSeats"]} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 299
    assert len(entry['groups']) == 16
    assert sum(group['seats'] for group in entry['groups']) == 299
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(len(group['districtIds']) == group['seats'] for group in entry['groups'])
    assert all(district['path'].startswith('M') and district['path'].endswith('Z') for district in entry['districts'])


if __name__ == '__main__':
    main()
