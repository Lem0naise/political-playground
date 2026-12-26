#!/usr/bin/env python3
"""Build the United States multiparty state map in src/data/districts.json.

The game models two alternate federal elections on the same 50-state map:
- district-pr: 435 House seats under the 2020 Census apportionment, elected
  by party-list proportional representation in each state (Sainte-Laguë), with
  each state's full delegation elected at large.
- district-fptp: 50 Senate seats, one per state, elected by first-past-the-post.

Alaska and Hawaii are placed in standard insets; the 48 contiguous states use
an Albers equal-area projection converted to SVG's downward y-axis (north up).
The District of Columbia and territories are not separate voting delegations,
so they are not districts.

Boundary source: geoBoundaries USA ADM1 (U.S. Census Bureau cartographic
boundary file, public domain). Election-system weighting is a game abstraction.

Usage: python3 scripts/build-usa-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import MultiPolygon, box, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'usa-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/USA/ADM1/geoBoundaries-USA-ADM1.geojson'
)

EXCLUDED = {
    'District of Columbia',
    'Puerto Rico',
    'American Samoa',
    'United States Virgin Islands',
    'Guam',
    'Commonwealth of the Northern Mariana Islands',
}

BLOC_IDS = [
    'maga_populists',
    'progressive_urbanites',
    'suburban_moderates',
    'libertarian_disrupters',
    'traditionalist_minorities',
]

# 2020 Census apportionment (435 voting House seats).
HOUSE_SEATS = {
    'Alabama': 7, 'Alaska': 1, 'Arizona': 9, 'Arkansas': 4, 'California': 52,
    'Colorado': 8, 'Connecticut': 5, 'Delaware': 1, 'Florida': 28, 'Georgia': 14,
    'Hawaii': 2, 'Idaho': 2, 'Illinois': 17, 'Indiana': 9, 'Iowa': 4,
    'Kansas': 4, 'Kentucky': 6, 'Louisiana': 6, 'Maine': 2, 'Maryland': 8,
    'Massachusetts': 9, 'Michigan': 13, 'Minnesota': 8, 'Mississippi': 4, 'Missouri': 8,
    'Montana': 2, 'Nebraska': 3, 'Nevada': 4, 'New Hampshire': 2, 'New Jersey': 12,
    'New Mexico': 3, 'New York': 26, 'North Carolina': 14, 'North Dakota': 1, 'Ohio': 15,
    'Oklahoma': 5, 'Oregon': 6, 'Pennsylvania': 17, 'Rhode Island': 2, 'South Carolina': 7,
    'South Dakota': 1, 'Tennessee': 9, 'Texas': 38, 'Utah': 4, 'Vermont': 1,
    'Virginia': 11, 'Washington': 10, 'West Virginia': 2, 'Wisconsin': 8, 'Wyoming': 1,
}

# 2020 Census resident population, used as map/population weights. The value
# does not change seat shares within a single state, but keeps population-based
# map scaling and future aggregate views grounded in real state sizes.
STATE_POPULATION = {
    'Alabama': 5_024_279, 'Alaska': 733_391, 'Arizona': 7_151_502, 'Arkansas': 3_011_524,
    'California': 39_538_223, 'Colorado': 5_773_714, 'Connecticut': 3_605_944, 'Delaware': 989_948,
    'Florida': 21_538_187, 'Georgia': 10_711_908, 'Hawaii': 1_455_271, 'Idaho': 1_839_106,
    'Illinois': 12_812_508, 'Indiana': 6_785_528, 'Iowa': 3_190_369, 'Kansas': 2_937_880,
    'Kentucky': 4_505_836, 'Louisiana': 4_657_757, 'Maine': 1_362_359, 'Maryland': 6_177_224,
    'Massachusetts': 7_029_917, 'Michigan': 10_077_331, 'Minnesota': 5_706_494, 'Mississippi': 2_961_279,
    'Missouri': 6_154_913, 'Montana': 1_084_225, 'Nebraska': 1_961_504, 'Nevada': 3_104_614,
    'New Hampshire': 1_377_529, 'New Jersey': 9_288_994, 'New Mexico': 2_117_522, 'New York': 20_201_249,
    'North Carolina': 10_439_388, 'North Dakota': 779_094, 'Ohio': 11_799_448, 'Oklahoma': 3_959_353,
    'Oregon': 4_237_256, 'Pennsylvania': 13_002_700, 'Rhode Island': 1_097_379, 'South Carolina': 5_118_425,
    'South Dakota': 886_667, 'Tennessee': 6_910_840, 'Texas': 29_145_505, 'Utah': 3_271_616,
    'Vermont': 643_077, 'Virginia': 8_631_393, 'Washington': 7_705_281, 'West Virginia': 1_793_716,
    'Wisconsin': 5_893_718, 'Wyoming': 576_851,
}

# Local voter-bloc mix: [maga populists, progressive urbanites, suburban moderates,
# libertarian disrupters, traditionalist minorities].
BLOC_PROFILES = {
    'Alabama': [.42, .14, .20, .08, .16],
    'Alaska': [.36, .10, .22, .22, .10],
    'Arizona': [.34, .20, .26, .12, .08],
    'Arkansas': [.46, .10, .22, .10, .12],
    'California': [.20, .36, .30, .09, .05],
    'Colorado': [.28, .28, .30, .10, .04],
    'Connecticut': [.26, .29, .32, .09, .04],
    'Delaware': [.27, .28, .30, .09, .06],
    'Florida': [.34, .18, .28, .10, .10],
    'Georgia': [.34, .22, .28, .10, .06],
    'Hawaii': [.12, .34, .28, .08, .18],
    'Idaho': [.46, .10, .24, .17, .03],
    'Illinois': [.29, .31, .28, .07, .05],
    'Indiana': [.40, .14, .30, .10, .06],
    'Iowa': [.38, .16, .30, .10, .06],
    'Kansas': [.44, .12, .28, .11, .05],
    'Kentucky': [.42, .14, .28, .10, .06],
    'Louisiana': [.42, .15, .24, .09, .10],
    'Maine': [.32, .22, .32, .11, .03],
    'Maryland': [.25, .32, .32, .07, .04],
    'Massachusetts': [.18, .36, .34, .08, .04],
    'Michigan': [.32, .23, .30, .10, .05],
    'Minnesota': [.30, .25, .32, .09, .04],
    'Mississippi': [.42, .16, .20, .07, .15],
    'Missouri': [.42, .15, .29, .09, .05],
    'Montana': [.42, .13, .28, .14, .03],
    'Nebraska': [.46, .10, .28, .12, .04],
    'Nevada': [.32, .24, .28, .12, .04],
    'New Hampshire': [.30, .22, .34, .12, .02],
    'New Jersey': [.27, .30, .33, .07, .03],
    'New Mexico': [.30, .26, .24, .10, .10],
    'New York': [.24, .36, .28, .08, .04],
    'North Carolina': [.34, .21, .30, .09, .06],
    'North Dakota': [.46, .10, .28, .13, .03],
    'Ohio': [.36, .18, .31, .10, .05],
    'Oklahoma': [.46, .11, .25, .12, .06],
    'Oregon': [.27, .30, .30, .10, .03],
    'Pennsylvania': [.34, .22, .31, .08, .05],
    'Rhode Island': [.25, .30, .34, .08, .03],
    'South Carolina': [.38, .16, .26, .10, .10],
    'South Dakota': [.44, .10, .28, .14, .04],
    'Tennessee': [.42, .14, .28, .10, .06],
    'Texas': [.38, .16, .27, .11, .08],
    'Utah': [.38, .10, .30, .17, .05],
    'Vermont': [.22, .32, .33, .11, .02],
    'Virginia': [.30, .25, .33, .08, .04],
    'Washington': [.24, .33, .31, .09, .03],
    'West Virginia': [.48, .11, .25, .10, .06],
    'Wisconsin': [.34, .20, .33, .09, .04],
    'Wyoming': [.46, .08, .26, .17, .03],
}


def fetch_cached() -> None:
    if not CACHE_PATH.exists():
        print(f'Downloading {SOURCE_URL}')
        urllib.request.urlretrieve(SOURCE_URL, CACHE_PATH)


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def albers_projector(lon0: float, lat0: float, lat1: float, lat2: float):
    """Albers equal-area conic projection returning projected (x, y)."""
    rad = math.radians
    n = (math.sin(rad(lat1)) + math.sin(rad(lat2))) / 2
    c = math.cos(rad(lat1)) ** 2 + 2 * n * math.sin(rad(lat1))
    rho0 = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat0)))) / n

    def project(lon: float, lat: float) -> tuple[float, float]:
        rho = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat)))) / n
        theta = n * rad(lon - lon0)
        # Standard Albers has y increasing north; SVG coordinates increase
        # downward, so negate y here to keep north at the top in every inset.
        return rho * math.sin(theta), rho * math.cos(theta) - rho0

    return project


def project_geometry(geom, projector, normalize_lon: bool = False):
    def project(x, y, z=None):
        if normalize_lon:
            x = [(value - 360 if value > 0 else value) for value in x] if isinstance(x, (list, tuple)) else (x - 360 if x > 0 else x)
        return projector(x, y)

    return shapely_transform(project, geom)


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


def build_entry() -> dict:
    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text())
    raw_states = {}
    for feature in raw['features']:
        name = feature['properties']['shapeName']
        if name in EXCLUDED:
            continue
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_states[name] = geom

    missing = sorted(set(HOUSE_SEATS) - set(raw_states))
    extra = sorted(set(raw_states) - set(HOUSE_SEATS))
    if missing or extra:
        raise RuntimeError(f'USA state coverage mismatch: missing={missing}, extra={extra}')
    if sum(HOUSE_SEATS.values()) != 435:
        raise RuntimeError('House seat apportionment must total 435')

    # Contiguous 48 states.
    main_projection = albers_projector(-96, 37.5, 29.5, 45.5)
    main_names = [name for name in HOUSE_SEATS if name not in ('Alaska', 'Hawaii')]
    main_geoms = {name: project_geometry(raw_states[name], main_projection) for name in main_names}
    main_transform = fit_projector(list(main_geoms.values()), 1000, 555, 18)
    main_layout = {name: shapely_transform(main_transform, geom) for name, geom in main_geoms.items()}

    # Alaska inset: fold the Aleutians across the dateline, drop tiny specks.
    alaska_projection = albers_projector(-154, 60, 55, 65)
    alaska_raw = raw_states['Alaska']
    alaska_parts = []
    for part in (alaska_raw.geoms if alaska_raw.geom_type == 'MultiPolygon' else [alaska_raw]):
        point = part.representative_point()
        lon = point.x - 360 if point.x > 0 else point.x
        if -180 <= lon <= -129 and 50 <= part.bounds[1] <= 72 and part.area >= 0.02:
            alaska_parts.append(part)
    alaska_geom = MultiPolygon(alaska_parts) if len(alaska_parts) > 1 else alaska_parts[0]
    alaska_projected = project_geometry(alaska_geom, alaska_projection, normalize_lon=True)
    alaska_fit = fit_projector([alaska_projected], 220, 150, 6)
    alaska_layout = shift_geometry(shapely_transform(alaska_fit, alaska_projected), 25, 548)

    # Hawaii inset: keep the main Hawaiian islands, dropping the far NW chain.
    hawaii_projection = albers_projector(-157, 20.5, 19, 22)
    hawaii_raw = raw_states['Hawaii'].intersection(box(-161.5, 18.5, -154.5, 22.5))
    hawaii_projected = project_geometry(hawaii_raw, hawaii_projection, normalize_lon=True)
    hawaii_fit = fit_projector([hawaii_projected], 140, 95, 5)
    hawaii_layout = shift_geometry(shapely_transform(hawaii_fit, hawaii_projected), 270, 590)

    layout = {**main_layout, 'Alaska': alaska_layout, 'Hawaii': hawaii_layout}
    tolerance = {'Alaska': 0.35, 'Hawaii': 0.25}

    districts = []
    for state in sorted(HOUSE_SEATS, key=slugify):
        geom = layout[state].simplify(tolerance.get(state, 0.35), preserve_topology=True)
        path, label = path_and_label(geom, 0.15 if state not in ('Alaska', 'Hawaii') else 0.08)
        districts.append({
            'id': slugify(state),
            'name': state,
            'weight': STATE_POPULATION[state],
            'blocs': normalize_blocs(BLOC_PROFILES[state]),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'district-fptp', 'national-pr'],
        'source': {
            'source': 'U.S. Census Bureau cartographic boundaries via geoBoundaries',
            'url': 'https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html',
            'license': 'Public Domain',
        },
        'modeInfo': {
            'district-pr': {
                'label': 'State proportional',
                'description': 'Each state elects its House delegation in proportion to the party vote there using Sainte-Laguë. The 435 seats follow the 2020 Census apportionment; 218 seats form a majority.',
                'summary': '435 House seats · 50 state delegations',
            },
            'district-fptp': {
                'label': 'Senate First Past the Post',
                'description': 'Each state elects one Senator by first-past-the-post, with the winner taking that state\'s Senate seat. These 50 Senate seats are separate from the 435-seat House; 26 seats form a majority.',
                'summary': '50 Senate seats · one per state',
            },
        },
        'districts': districts,
        'groups': [
            {
                'id': slugify(state),
                'name': state,
                'districtIds': [slugify(state)],
                'seats': HOUSE_SEATS[state],
            }
            for state in sorted(HOUSE_SEATS, key=slugify)
        ],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    data['countries']['USA'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated USA: {len(entry["districts"])} states, {total_seats} House seats, {total_chars} path chars')
    assert len(entry['districts']) == 50 and len(entry['groups']) == 50 and total_seats == 435
    assert entry['modes'] == ['district-pr', 'district-fptp', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert sorted(len(group['districtIds']) for group in entry['groups']) == [1] * 50


if __name__ == '__main__':
    main()
