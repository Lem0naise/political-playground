#!/usr/bin/env python3
"""Build the Spain Congress of Deputies map in src/data/districts.json.

Spain elects 350 deputies in 52 multi-member constituencies: the 50 provinces
plus Ceuta and Melilla. Each constituency allocates its apportioned seats by
D'Hondt highest averages, excluding lists below 3% of valid votes in that
constituency (LOREG arts. 162-163).

The bundled map uses the 52 province/city polygons from geoBoundaries
ESP ADM2 (INE-derived), projected with a north-up equirectangular projection.
The Canary Islands and the two autonomous cities are placed in enlarged
insets for legibility. Population weights are the official 1 January 2026
provincial population figures (BOE Real Decreto 1089/2026), and the seat
apportionment is the 29 November 2026 Congress allocation (BOE Real Decreto
806/2026): 2 seats per province (1 each for Ceuta and Melilla) plus 248 by
population. The script also checks that the statutory largest-remainder
formula reproduces the official allocation.

Local voter-bloc mixes are curated game constants informed by Spanish
regional-party geography, not official election results.

Usage: python3 scripts/build-spain-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'spain-adm2.geojson'
SOURCE_URL = 'https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/ESP/ADM2/geoBoundaries-ESP-ADM2.geojson'

BLOC_IDS = [
    'social_democratic_loyalists',
    'conservative_traditionalists',
    'peripheral_nationalists',
    'right_wing_populists',
    'urban_metropolitan_left',
]

# Feature name in geoBoundaries ESP ADM2 -> display metadata, official
# 1 Jan 2026 population (BOE RD 1089/2026), 2026 Congress seats (BOE RD
# 806/2026) and curated local bloc profile [PSOE-leaning, PP-leaning,
# peripheral-nationalist, Vox-leaning, urban-left].
#
# Seat totals changed at the 2026 election relative to 2023: Madrid 37 -> 38
# and Cádiz 9 -> 8; all other constituencies are unchanged. The builder
# verifies the statutory apportionment against these official figures.
PROVINCES = {
    'Alava': {
        'id': 'alava', 'name': 'Álava', 'region': 'Basque Country', 'population': 344734, 'seats': 4,
        'blocs': [0.28, 0.18, 0.34, 0.08, 0.12],
    },
    'Albacete': {
        'id': 'albacete', 'name': 'Albacete', 'region': 'Castilla-La Mancha', 'population': 392599, 'seats': 4,
        'blocs': [0.30, 0.32, 0.06, 0.20, 0.12],
    },
    'Alicante': {
        'id': 'alicante', 'name': 'Alicante', 'region': 'Valencian Community', 'population': 2078737, 'seats': 12,
        'blocs': [0.28, 0.30, 0.10, 0.17, 0.15],
    },
    'Almeria': {
        'id': 'almeria', 'name': 'Almería', 'region': 'Andalusia', 'population': 785387, 'seats': 6,
        'blocs': [0.28, 0.30, 0.04, 0.24, 0.14],
    },
    'Asturias': {
        'id': 'asturias', 'name': 'Asturias', 'region': 'Asturias', 'population': 1021412, 'seats': 7,
        'blocs': [0.34, 0.24, 0.10, 0.14, 0.18],
    },
    'Avila': {
        'id': 'avila', 'name': 'Ávila', 'region': 'Castile and León', 'population': 161489, 'seats': 3,
        'blocs': [0.26, 0.38, 0.06, 0.20, 0.10],
    },
    'Badajoz': {
        'id': 'badajoz', 'name': 'Badajoz', 'region': 'Extremadura', 'population': 665304, 'seats': 5,
        'blocs': [0.38, 0.26, 0.06, 0.16, 0.14],
    },
    'Balears, Illes': {
        'id': 'balearic-islands', 'name': 'Illes Balears', 'region': 'Balearic Islands', 'population': 1251089, 'seats': 8,
        'blocs': [0.26, 0.28, 0.12, 0.14, 0.20],
    },
    'Barcelona': {
        'id': 'barcelona', 'name': 'Barcelona', 'region': 'Catalonia', 'population': 6029711, 'seats': 32,
        'blocs': [0.23, 0.16, 0.31, 0.10, 0.20],
    },
    'Bizkaia': {
        'id': 'bizkaia', 'name': 'Bizkaia', 'region': 'Basque Country', 'population': 1172964, 'seats': 8,
        'blocs': [0.24, 0.12, 0.46, 0.04, 0.14],
    },
    'Burgos': {
        'id': 'burgos', 'name': 'Burgos', 'region': 'Castile and León', 'population': 364703, 'seats': 4,
        'blocs': [0.28, 0.36, 0.06, 0.18, 0.12],
    },
    'Caceres': {
        'id': 'caceres', 'name': 'Cáceres', 'region': 'Extremadura', 'population': 388680, 'seats': 4,
        'blocs': [0.36, 0.28, 0.06, 0.16, 0.14],
    },
    'Cadiz': {
        'id': 'cadiz', 'name': 'Cádiz', 'region': 'Andalusia', 'population': 1262495, 'seats': 8,
        'blocs': [0.32, 0.20, 0.06, 0.18, 0.24],
    },
    'Cantabria': {
        'id': 'cantabria', 'name': 'Cantabria', 'region': 'Cantabria', 'population': 597469, 'seats': 5,
        'blocs': [0.30, 0.30, 0.08, 0.18, 0.14],
    },
    'Castellon': {
        'id': 'castellon', 'name': 'Castellón', 'region': 'Valencian Community', 'population': 641556, 'seats': 5,
        'blocs': [0.28, 0.32, 0.10, 0.18, 0.12],
    },
    'Ciudad Real': {
        'id': 'ciudad-real', 'name': 'Ciudad Real', 'region': 'Castilla-La Mancha', 'population': 497626, 'seats': 5,
        'blocs': [0.32, 0.30, 0.06, 0.20, 0.12],
    },
    'Cordoba': {
        'id': 'cordoba', 'name': 'Córdoba', 'region': 'Andalusia', 'population': 772789, 'seats': 6,
        'blocs': [0.34, 0.24, 0.06, 0.18, 0.18],
    },
    'Coruna': {
        'id': 'a-coruna', 'name': 'A Coruña', 'region': 'Galicia', 'population': 1143934, 'seats': 8,
        'blocs': [0.30, 0.30, 0.16, 0.11, 0.13],
    },
    'Cuenca': {
        'id': 'cuenca', 'name': 'Cuenca', 'region': 'Castilla-La Mancha', 'population': 199187, 'seats': 3,
        'blocs': [0.28, 0.36, 0.06, 0.20, 0.10],
    },
    'Gipuzkoa': {
        'id': 'gipuzkoa', 'name': 'Gipuzkoa', 'region': 'Basque Country', 'population': 735658, 'seats': 6,
        'blocs': [0.20, 0.08, 0.54, 0.03, 0.15],
    },
    'Girona': {
        'id': 'girona', 'name': 'Girona', 'region': 'Catalonia', 'population': 840880, 'seats': 6,
        'blocs': [0.18, 0.16, 0.44, 0.08, 0.14],
    },
    'Granada': {
        'id': 'granada', 'name': 'Granada', 'region': 'Andalusia', 'population': 953294, 'seats': 7,
        'blocs': [0.30, 0.28, 0.06, 0.20, 0.16],
    },
    'Guadalajara': {
        'id': 'guadalajara', 'name': 'Guadalajara', 'region': 'Castilla-La Mancha', 'population': 291010, 'seats': 3,
        'blocs': [0.28, 0.28, 0.08, 0.20, 0.16],
    },
    'Huelva': {
        'id': 'huelva', 'name': 'Huelva', 'region': 'Andalusia', 'population': 539595, 'seats': 5,
        'blocs': [0.34, 0.24, 0.06, 0.20, 0.16],
    },
    'Huesca': {
        'id': 'huesca', 'name': 'Huesca', 'region': 'Aragon', 'population': 233343, 'seats': 3,
        'blocs': [0.28, 0.30, 0.12, 0.18, 0.12],
    },
    'Jaen': {
        'id': 'jaen', 'name': 'Jaén', 'region': 'Andalusia', 'population': 618382, 'seats': 5,
        'blocs': [0.36, 0.26, 0.04, 0.20, 0.14],
    },
    'Leon': {
        'id': 'leon', 'name': 'León', 'region': 'Castile and León', 'population': 448630, 'seats': 4,
        'blocs': [0.32, 0.28, 0.08, 0.16, 0.16],
    },
    'Lleida': {
        'id': 'lleida', 'name': 'Lleida', 'region': 'Catalonia', 'population': 463160, 'seats': 4,
        'blocs': [0.20, 0.22, 0.38, 0.10, 0.10],
    },
    'Rioja, La': {
        'id': 'la-rioja', 'name': 'La Rioja', 'region': 'La Rioja', 'population': 330095, 'seats': 4,
        'blocs': [0.30, 0.34, 0.06, 0.18, 0.12],
    },
    'Lugo': {
        'id': 'lugo', 'name': 'Lugo', 'region': 'Galicia', 'population': 327891, 'seats': 4,
        'blocs': [0.30, 0.34, 0.16, 0.10, 0.10],
    },
    'Madrid': {
        'id': 'madrid', 'name': 'Madrid', 'region': 'Madrid', 'population': 7168732, 'seats': 38,
        'blocs': [0.24, 0.30, 0.06, 0.20, 0.20],
    },
    'Malaga': {
        'id': 'malaga', 'name': 'Málaga', 'region': 'Andalusia', 'population': 1811696, 'seats': 11,
        'blocs': [0.26, 0.26, 0.06, 0.20, 0.22],
    },
    'Murcia': {
        'id': 'murcia', 'name': 'Murcia', 'region': 'Murcia', 'population': 1608332, 'seats': 10,
        'blocs': [0.26, 0.34, 0.04, 0.24, 0.12],
    },
    'Navarra': {
        'id': 'navarra', 'name': 'Navarra', 'region': 'Navarre', 'population': 689934, 'seats': 5,
        'blocs': [0.24, 0.20, 0.28, 0.12, 0.16],
    },
    'Ourense': {
        'id': 'ourense', 'name': 'Ourense', 'region': 'Galicia', 'population': 306818, 'seats': 4,
        'blocs': [0.28, 0.34, 0.16, 0.12, 0.10],
    },
    'Palencia': {
        'id': 'palencia', 'name': 'Palencia', 'region': 'Castile and León', 'population': 160265, 'seats': 3,
        'blocs': [0.28, 0.38, 0.05, 0.19, 0.10],
    },
    'Palmas, Las': {
        'id': 'las-palmas', 'name': 'Las Palmas', 'region': 'Canary Islands', 'population': 1178002, 'seats': 8,
        'blocs': [0.30, 0.26, 0.10, 0.16, 0.18],
    },
    'Pontevedra': {
        'id': 'pontevedra', 'name': 'Pontevedra', 'region': 'Galicia', 'population': 949431, 'seats': 7,
        'blocs': [0.30, 0.28, 0.16, 0.12, 0.14],
    },
    'Salamanca': {
        'id': 'salamanca', 'name': 'Salamanca', 'region': 'Castile and León', 'population': 330199, 'seats': 4,
        'blocs': [0.26, 0.38, 0.05, 0.21, 0.10],
    },
    'Santa Cruz de Tenerife': {
        'id': 'santa-cruz-de-tenerife', 'name': 'Santa Cruz de Tenerife', 'region': 'Canary Islands', 'population': 1090937, 'seats': 7,
        'blocs': [0.30, 0.26, 0.10, 0.16, 0.18],
    },
    'Segovia': {
        'id': 'segovia', 'name': 'Segovia', 'region': 'Castile and León', 'population': 160548, 'seats': 3,
        'blocs': [0.26, 0.38, 0.05, 0.20, 0.11],
    },
    'Sevilla': {
        'id': 'sevilla', 'name': 'Sevilla', 'region': 'Andalusia', 'population': 1996328, 'seats': 12,
        'blocs': [0.34, 0.22, 0.06, 0.16, 0.22],
    },
    'Soria': {
        'id': 'soria', 'name': 'Soria', 'region': 'Castile and León', 'population': 90852, 'seats': 2,
        'blocs': [0.26, 0.42, 0.05, 0.19, 0.08],
    },
    'Tarragona': {
        'id': 'tarragona', 'name': 'Tarragona', 'region': 'Catalonia', 'population': 889785, 'seats': 6,
        'blocs': [0.24, 0.20, 0.32, 0.12, 0.12],
    },
    'Teruel': {
        'id': 'teruel', 'name': 'Teruel', 'region': 'Aragon', 'population': 137551, 'seats': 3,
        'blocs': [0.28, 0.34, 0.10, 0.20, 0.08],
    },
    'Toledo': {
        'id': 'toledo', 'name': 'Toledo', 'region': 'Castilla-La Mancha', 'population': 768003, 'seats': 6,
        'blocs': [0.30, 0.30, 0.06, 0.20, 0.14],
    },
    'Valencia': {
        'id': 'valencia', 'name': 'Valencia', 'region': 'Valencian Community', 'population': 2804756, 'seats': 16,
        'blocs': [0.28, 0.28, 0.10, 0.16, 0.18],
    },
    'Valladolid': {
        'id': 'valladolid', 'name': 'Valladolid', 'region': 'Castile and León', 'population': 533712, 'seats': 5,
        'blocs': [0.30, 0.32, 0.06, 0.18, 0.14],
    },
    'Zamora': {
        'id': 'zamora', 'name': 'Zamora', 'region': 'Castile and León', 'population': 165144, 'seats': 3,
        'blocs': [0.28, 0.40, 0.05, 0.19, 0.08],
    },
    'Zaragoza': {
        'id': 'zaragoza', 'name': 'Zaragoza', 'region': 'Aragon', 'population': 1005465, 'seats': 7,
        'blocs': [0.28, 0.28, 0.10, 0.16, 0.18],
    },
    'Ceuta': {
        'id': 'ceuta', 'name': 'Ceuta', 'region': 'Ceuta', 'population': 84207, 'seats': 1,
        'blocs': [0.24, 0.34, 0.08, 0.24, 0.10],
    },
    'Melilla': {
        'id': 'melilla', 'name': 'Melilla', 'region': 'Melilla', 'population': 86675, 'seats': 1,
        'blocs': [0.28, 0.32, 0.10, 0.20, 0.10],
    },
}
EXCLUDED_FROM_MAIN = {'Ceuta', 'Melilla', 'Palmas, Las', 'Santa Cruz de Tenerife'}


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))

    def project(x, y, z=None):
        return x * cos_lat, -y

    return project


def project_geometry(geom, projector):
    return shapely_transform(projector, geom)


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

    def project(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    return project


def shift_geometry(geom, dx: float, dy: float):
    return shapely_transform(lambda x, y, z=None: (x + dx, y + dy), geom)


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


def verify_apportionment() -> None:
    seats = {name: data['seats'] for name, data in PROVINCES.items()}
    if sum(seats.values()) != 350:
        raise RuntimeError(f'Congress seat apportionment totals {sum(seats.values())}, expected 350')
    province_names = [name for name in PROVINCES if name not in ('Ceuta', 'Melilla')]
    if len(province_names) != 50 or len(PROVINCES) != 52:
        raise RuntimeError('Expected 50 provinces plus Ceuta and Melilla')
    total_population = sum(PROVINCES[name]['population'] for name in province_names)
    quota = total_population / 248
    computed = {name: 2 + int(PROVINCES[name]['population'] / quota) for name in province_names}
    remainders = {
        name: PROVINCES[name]['population'] / quota - int(PROVINCES[name]['population'] / quota)
        for name in province_names
    }
    remaining = 350 - sum(computed.values()) - 2
    for name in sorted(province_names, key=lambda item: (-remainders[item], -PROVINCES[item]['population'])):
        if remaining <= 0:
            break
        computed[name] += 1
        remaining -= 1
    computed['Ceuta'] = 1
    computed['Melilla'] = 1
    mismatches = {
        name: (computed[name], PROVINCES[name]['seats'])
        for name in PROVINCES
        if computed[name] != PROVINCES[name]['seats']
    }
    if mismatches:
        raise RuntimeError(f'Statutory population apportionment mismatch: {mismatches}')


def build_entry() -> dict:
    fetch_cached()
    verify_apportionment()

    raw = json.loads(CACHE_PATH.read_text())
    raw_geoms = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[feature_name] = geom

    missing = sorted(set(PROVINCES) - set(raw_geoms))
    extra = sorted(set(raw_geoms) - set(PROVINCES))
    if missing or extra:
        raise RuntimeError(f'Spain ADM2 coverage mismatch: missing={missing}, extra={extra}')

    projector = equirect_projector(40)

    # Main panel: peninsular Spain and the Balearic Islands. The Canary
    # Islands and the autonomous cities are enlarged real-geometry insets.
    main_names = [name for name in PROVINCES if name not in EXCLUDED_FROM_MAIN]
    main_projected = {name: project_geometry(raw_geoms[name], projector) for name in main_names}
    main_transform = fit_projector(list(main_projected.values()), 1000, 700, 22)
    layout = {
        name: shapely_transform(main_transform, geom)
        for name, geom in main_projected.items()
    }

    # Canary Islands inset (bottom-right, clear of the mainland and Balearics).
    canary_names = ['Santa Cruz de Tenerife', 'Palmas, Las']
    canary_projected = {name: project_geometry(raw_geoms[name], projector) for name in canary_names}
    canary_fit = fit_projector(list(canary_projected.values()), 310, 185, 9)
    for name, geom in canary_projected.items():
        layout[name] = shift_geometry(shapely_transform(canary_fit, geom), 668, 492)

    # Ceuta and Melilla real-geometry zoom insets (top-right, north-up).
    inset_specs = {
        'Ceuta': (88, 48, 4, 890, 24),
        'Melilla': (88, 48, 4, 890, 86),
    }
    for name, (width, height, padding, dx, dy) in inset_specs.items():
        projected = project_geometry(raw_geoms[name], projector)
        fit = fit_projector([projected], width, height, padding)
        layout[name] = shift_geometry(shapely_transform(fit, projected), dx, dy)

    tolerance = {
        'Ceuta': 0.12,
        'Melilla': 0.12,
        'Santa Cruz de Tenerife': 0.22,
        'Palmas, Las': 0.22,
    }
    min_area = {
        'Ceuta': 4.0,
        'Melilla': 4.0,
        'Santa Cruz de Tenerife': 0.22,
        'Palmas, Las': 0.22,
    }

    districts = []
    for feature_name in sorted(PROVINCES, key=lambda name: PROVINCES[name]['id']):
        info = PROVINCES[feature_name]
        geom = layout[feature_name].simplify(tolerance.get(feature_name, 0.38), preserve_topology=True)
        path, label = path_and_label(geom, min_area.get(feature_name, 0.18))
        districts.append({
            'id': info['id'],
            'name': info['name'],
            'nation': 'Spain',
            'region': info['region'],
            'weight': info['population'],
            'blocs': normalize_blocs(info['blocs']),
            'path': path,
            'label': label,
        })

    groups = [
        {
            'id': info['id'],
            'name': info['name'],
            'districtIds': [info['id']],
            'seats': info['seats'],
            'allocation': 'd-hondt',
            'threshold': 0.03,
        }
        for feature_name in sorted(PROVINCES, key=lambda name: PROVINCES[name]['id'])
        for info in [PROVINCES[feature_name]]
    ]

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': 'Spanish provinces from geoBoundaries ESP ADM2 (INE); population and 2026 Congress apportionment from BOE Real Decreto 1089/2026 and Real Decreto 806/2026',
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/ESP/ADM2/',
            'license': 'National Institute of Statistics (INE) Data License; official Spanish legal tables (BOE)',
            'note': 'Real province boundaries; Canary Islands and Ceuta/Melilla are enlarged real-geometry insets. Local bloc profiles are curated game constants.',
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Congress of Deputies',
                'description': 'Each of Spain’s 52 constituencies (50 provinces plus Ceuta and Melilla) elects its apportioned deputies by D’Hondt highest averages. Lists below 3% of valid votes in a constituency are excluded; 176 of the 350 seats form a majority.',
                'summary': '350 seats · 52 constituencies · 3% threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['SPAIN'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated SPAIN: {len(entry["districts"])} constituencies, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 52 and len(entry['groups']) == 52 and total_seats == 350
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(group['allocation'] == 'd-hondt' and group['threshold'] == 0.03 for group in entry['groups'])
    assert sorted(len(group['districtIds']) for group in entry['groups']) == [1] * 52


if __name__ == '__main__':
    main()
