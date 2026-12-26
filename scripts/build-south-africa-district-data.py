#!/usr/bin/env python3
"""Build the SOUTH AFRICA entry in src/data/districts.json.

South Africa elects the 400-seat National Assembly by a two-tier closed-list
proportional system (Electoral Act 73 of 1998, Schedule 1A, as substituted by
the Electoral Amendment Act 1 of 2023):

* 200 regional list seats are reserved for the nine provinces. Each province's
  regional seats are fixed before every election from the voters' roll; the
  2024 determination (Gazette 50179, Notice 2336 of 2024) gives Eastern Cape
  25, Free State 10, Gauteng 47, KwaZulu-Natal 41, Limpopo 20, Mpumalanga 15,
  North West 13, Northern Cape 5 and Western Cape 24. Regional seats are
  allocated by the Droop quota (floor(valid votes / (seats + 1)) + 1) with
  largest remainders by surplus votes.
* 200 national list seats are compensatory: parties' votes on both the
  regional and national ballots are pooled to allocate all 400 seats by the
  same Droop quota, largest remainders up to five seats and then the highest
  average of votes per seat already awarded. A party's national list seats are
  its overall entitlement minus its regional seats.

Geometry: nine real ADM1 province polygons from geoBoundaries ZAF ADM1
(OCHA ROSEA / South African Municipal Demarcation Board, CC BY 3.0 IGO),
cached under /tmp/opencode/geo/south-africa/zaf-adm1-simplified.geojson.
The map is an administrative boundary layer (mapKind: "admin"), not an
official IEC regional-ballot boundary file, and is projected north-up into the
shared 1000x700 SVG space.

Weights are the official 2024 registered-voter counts per province used for
the seat determination. Local six-bloc profiles are derived from the official
29 May 2024 regional ballot votes for the six roster parties (ANC, DA, MK,
EFF, IFP, PA), mapped one-to-one to the country's six game blocs and
renormalised; other parties are omitted. They are not synthetic polling and
the game's national-vote simulation will not necessarily reproduce the 2024
seat result.

Only countries.SOUTH AFRICA is replaced; every other country and top-level
field is preserved.

Usage: python3 scripts/build-south-africa-district-data.py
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
RESULTS_PATH = ROOT / 'scripts/data/south-africa-2024.json'
CACHE = Path('/tmp/opencode/geo/south-africa')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'zaf-adm1-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/ZAF/ADM1/geoBoundaries-ZAF-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'anc_loyalists',
    'liberal_modernizers',
    'zuma_populists',
    'radical_socialists',
    'traditionalist_conservatives',
    'minority_protectionists',
]

# Party -> game bloc mapping used to derive local profiles from the official
# 2024 regional ballot. Every roster party maps to one existing country bloc.
PARTY_BLOCS = {
    'African National Congress': 'anc_loyalists',
    'Democratic Alliance': 'liberal_modernizers',
    'uMkhonto weSizwe': 'zuma_populists',
    'Economic Freedom Fighters': 'radical_socialists',
    'Inkatha Freedom Party': 'traditionalist_conservatives',
    'Patriotic Alliance': 'minority_protectionists',
}

# Official 2024 regional seat determination (Gazette 50179, Notice 2336 of
# 23 February 2024) and registered voters as at that determination.
PROVINCES = {
    'Eastern Cape': {
        'id': 'eastern-cape', 'name': 'Eastern Cape', 'seats': 25, 'voters': 3430591,
        'geo': 'Eastern Cape',
    },
    'Free State': {
        'id': 'free-state', 'name': 'Free State', 'seats': 10, 'voters': 1453120,
        'geo': 'Free State',
    },
    'Gauteng': {
        'id': 'gauteng', 'name': 'Gauteng', 'seats': 47, 'voters': 6489177,
        'geo': 'Gauteng',
    },
    'KwaZulu-Natal': {
        'id': 'kwazulu-natal', 'name': 'KwaZulu-Natal', 'seats': 41, 'voters': 5723821,
        'geo': 'KwaZulu-Natal',
    },
    'Limpopo': {
        'id': 'limpopo', 'name': 'Limpopo', 'seats': 20, 'voters': 2770581,
        'geo': 'Limpopo',
    },
    'Mpumalanga': {
        'id': 'mpumalanga', 'name': 'Mpumalanga', 'seats': 15, 'voters': 2018043,
        'geo': 'Mpumalanga',
    },
    'North West': {
        'id': 'north-west', 'name': 'North West', 'seats': 13, 'voters': 1761652,
        'geo': 'North West',
    },
    'Northern Cape': {
        'id': 'northern-cape', 'name': 'Northern Cape', 'seats': 5, 'voters': 653656,
        'geo': 'Nothern Cape',  # geoBoundaries spelling
    },
    'Western Cape': {
        'id': 'western-cape', 'name': 'Western Cape', 'seats': 24, 'voters': 3290440,
        'geo': 'Western Cape',
    },
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 24.0
SIMPLIFY_TOLERANCE_PX = 0.55
MIN_PART_AREA_PX = 4.0


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'political-playground-south-africa-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(raw: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, raw.get(bloc, 0.0)) for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('province has no usable regional ballot shares')
    rounded = {bloc: round(max(0.0, raw.get(bloc, 0.0)) / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def path_and_label(geom, min_area: float) -> tuple[str, list[float]]:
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
    results = json.loads(RESULTS_PATH.read_text(encoding='utf-8'))
    if {province['name'] for province in results['provinces']} != set(PROVINCES):
        raise RuntimeError('fixture provinces do not match builder provinces')
    if sum(province['seats'] for province in results['provinces']) != 200:
        raise RuntimeError('2024 regional seat determination must total 200')
    for province in results['provinces']:
        if province['seats'] != PROVINCES[province['name']]['seats']:
            raise RuntimeError(f"seat count mismatch for {province['name']}")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    features = {}
    for feature in raw.get('features', []):
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        features[name] = geom
    expected_geo = {meta['geo'] for meta in PROVINCES.values()}
    if set(features) != expected_geo:
        raise RuntimeError(f'geoBoundaries ZAF ADM1 coverage mismatch: {sorted(set(features) ^ expected_geo)}')

    # North-up equirectangular projection in degree-like units (x scaled by
    # cos(mid-latitude), latitude negated so SVG y grows southward).
    all_bounds = [features[meta['geo']].bounds for meta in PROVINCES.values()]
    mid_lat = (min(b[1] for b in all_bounds) + max(b[3] for b in all_bounds)) / 2
    cos_lat = math.cos(math.radians(mid_lat))

    def project(lon, lat, z=None):
        return lon * cos_lat, -lat

    projected = {name: shapely_transform(project, geom) for name, geom in features.items()}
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

    def fit(x, y, z=None):
        return x * scale + offset_x, y * scale + offset_y

    districts = []
    groups = []
    for province in results['provinces']:
        name = province['name']
        meta = PROVINCES[name]
        geom = shapely_transform(fit, projected[meta['geo']])
        geom = geom.simplify(SIMPLIFY_TOLERANCE_PX, preserve_topology=True)
        path, label = path_and_label(geom, MIN_PART_AREA_PX)
        raw_blocs = {bloc: 0.0 for bloc in BLOC_IDS}
        for party, bloc in PARTY_BLOCS.items():
            raw_blocs[bloc] += province['votes'].get(party, 0)
        blocs = normalize_blocs(raw_blocs)
        districts.append({
            'id': meta['id'],
            'name': meta['name'],
            'weight': meta['voters'],
            'nation': 'South Africa',
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': meta['id'],
            'name': meta['name'],
            'districtIds': [meta['id']],
            'seats': meta['seats'],
            'allocation': 'droop-largest-remainder',
        })

    entry = {
        'mapKind': 'admin',
        'modes': ['compensatory-pr', 'national-pr'],
        'modeInfo': {
            'compensatory-pr': {
                'label': 'National Assembly',
                'description': (
                    '400 seats: 200 regional list seats elected in the nine provinces by Droop quota '
                    'and largest remainder, plus 200 compensatory national list seats. Overall party '
                    'entitlements pool both regional and national ballots over all 400 seats so the '
                    'chamber is proportional; a majority of 201 seats forms a government.'
                ),
                'summary': '400 seats · 200 regional list + 200 national list · 9 provinces',
            },
        },
        'compensatoryPr': {
            'totalSeats': 400,
            'nationalListSeats': 200,
            'maxRemainderSeats': 5,
        },
        'source': {
            'source': (
                'Electoral Commission of South Africa (IEC) 2024 seat determination '
                '(Gazette 50179, Notice 2336 of 2024); Electoral Act 73 of 1998 Schedule 1A '
                '(as substituted by Electoral Amendment Act 1 of 2023); geoBoundaries ZAF ADM1 '
                '(OCHA ROSEA / South African Municipal Demarcation Board)'
            ),
            'url': 'https://www.elections.org.za/content/Elections/2024-National-and-provincial-elections/NPE-Seat-calculation-process/',
            'license': (
                'geoBoundaries ZAF ADM1: CC BY 3.0 IGO (OCHA ROSEA / South African Municipal '
                'Demarcation Board). IEC results and seat determination: public official data.'
            ),
            'note': (
                'Nine real administrative province polygons projected north-up into the shared '
                '1000x700 SVG space (mapKind admin, not an official IEC regional-ballot boundary '
                'file). Weights are the 2024 registered-voter counts from Gazette 50179. Local '
                'six-bloc profiles are derived from the official 29 May 2024 regional ballot '
                'votes for the six roster parties (ANC, DA, MK, EFF, IFP, PA), mapped one-to-one '
                'to the country blocs and renormalised; other parties are omitted. The game uses '
                'one projected voter preference for both ballots and does not model independent '
                'candidates.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }
    return entry


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    data['countries']['SOUTH AFRICA'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated SOUTH AFRICA: {len(entry["districts"])} provinces, {len(entry["groups"])} regional groups, '
        f'{entry["compensatoryPr"]["totalSeats"]} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 9 and len(entry['groups']) == 9
    assert sum(group['seats'] for group in entry['groups']) == 200
    assert entry['compensatoryPr']['nationalListSeats'] + sum(group['seats'] for group in entry['groups']) == 400
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(district['path'].startswith('M') and district['path'].endswith('Z') for district in entry['districts'])


if __name__ == '__main__':
    main()
