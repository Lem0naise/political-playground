#!/usr/bin/env python3
"""Build the Indonesia DPR RI district map in src/data/districts.json.

Indonesia elects 580 members of the People's Representative Council (DPR RI)
from 84 multi-member electoral districts (daerah pemilihan, dapil) in 38
provinces. Seats are allocated by the Sainte-Lague highest-averages method in
each dapil, and parties below the 4% national parliamentary threshold of valid
votes are excluded from seat allocation (UU 7/2017 arts. 414 and 415, as
confirmed for 2024 by MK Decision 116/PUU-XXI/2023). The 84 dapil, their seat
apportionment (PKPU 6/2023 Lampiran I) and their exact regency/city composition
come from the official KPU table, cross-checked against the PKPU 6/2023 PDF.

Geometry is derived, not official: each dapil polygon is the union of its
kabupaten/kota (regency/city) polygons from the Badan Informasi Geospasial
(BIG) 2026 administrative boundaries (simplified tier, packaged by
dmxsan/indonesia-admin-boundaries), projected north-up into the shared
1000x700 SVG space. Because dapil are legally composed of whole regencies and
cities, the union follows the official composition, but the source layer is an
administrative boundary layer, so mapKind is "admin". The 129 overseas polling
posts that vote in DKI Jakarta II have no polygon; their votes remain in the
dapil's 2024 totals.

Reference data in scripts/data/indonesia-dapil-2024.json records every dapil's
province, seat count, regency/city codes, 2024 party votes and the documented
party-to-bloc heuristic used to derive local game bloc profiles. The 2024
per-dapil party votes reproduce the official 580-seat result (PDI-P 110,
Golkar 102, Gerindra 86, NasDem 69, PKB 68, PKS 53, PAN 48, Demokrat 44) under
Sainte-Lague and the 4% national threshold.

Usage: python3 scripts/build-indonesia-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
REFERENCE_PATH = ROOT / 'scripts/data/indonesia-dapil-2024.json'
CACHE_DIR = Path('/tmp/opencode/geo/indonesia')
CACHE_DIR.mkdir(parents=True, exist_ok=True)
GEOMETRY_PATH = CACHE_DIR / 'idn-districts.geojson'
GEOMETRY_URL = (
    'https://raw.githubusercontent.com/dmxsan/indonesia-admin-boundaries/v2026.06/'
    'processed-data/simplified/03-districts/indonesia_districts.geojson'
)

BLOC_IDS = [
    'secular_nationalists',
    'traditionalist_muslims',
    'orthodox_islamists',
    'resource_oligarchs',
    'urban_reformers',
]

TOLERANCE = 0.4
MIN_AREA = 0.2
CANVAS_WIDTH = 1000.0
CANVAS_HEIGHT = 700.0
PADDING = 14.0


def fetch_geometry() -> None:
    if GEOMETRY_PATH.exists():
        return
    print(f'Downloading {GEOMETRY_URL}')
    request = urllib.request.Request(GEOMETRY_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        GEOMETRY_PATH.write_bytes(response.read())


def normalize_blocs(votes: dict[str, int], vote_to_bloc: dict[str, str]) -> dict[str, float]:
    totals = {bloc: 0 for bloc in BLOC_IDS}
    unmapped = sorted(set(votes) - set(vote_to_bloc))
    if unmapped:
        raise RuntimeError(f'Unmapped 2024 parties for bloc profile: {unmapped}')
    for party, value in votes.items():
        bloc = vote_to_bloc[party]
        if bloc not in totals:
            raise RuntimeError(f'Unknown bloc {bloc} for party {party}')
        totals[bloc] += value
    total = sum(totals.values())
    if total <= 0:
        raise RuntimeError('Dapil has no positive 2024 votes')
    rounded = {bloc: round(totals[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def path_and_label(geom) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= MIN_AREA]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = []
        for x, y in part.exterior.coords:
            point = (round(x, 1), round(y, 1))
            if not coords or point != coords[-1]:
                coords.append(point)
        closing = coords[-1]
        points = coords[:-1]
        # Drop a point that equals the closing vertex after rounding.
        if len(points) > 1 and points[-1] == closing:
            points = points[:-1]
        if len(points) < 3:
            continue
        pieces.append('M' + 'L'.join(f'{x:g} {y:g}' for x, y in points) + 'Z')
    if not pieces:
        raise RuntimeError('Dapil geometry produced no SVG path')
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def build_entry() -> dict:
    fetch_geometry()
    reference = json.loads(REFERENCE_PATH.read_text())
    dapils = sorted(reference['dapils'], key=lambda entry: entry['kpuCode'])
    if len(dapils) != 84:
        raise RuntimeError(f'Expected 84 dapil in reference, found {len(dapils)}')
    if sum(entry['seats'] for entry in dapils) != 580:
        raise RuntimeError('Reference dapil seats must total 580')
    if len({entry['id'] for entry in dapils}) != 84:
        raise RuntimeError('Duplicate dapil ids in reference')
    if len({entry['province'] for entry in dapils}) != 38:
        raise RuntimeError('Reference must cover 38 provinces')
    nations = {entry['province'] for entry in dapils}

    countries = json.loads(COUNTRIES_PATH.read_text())
    known_blocs = [bloc['id'] for bloc in countries['INDONESIA']['blocs']]
    if set(BLOC_IDS) != set(known_blocs):
        raise RuntimeError(f'Indonesia bloc mismatch: countries.json has {sorted(known_blocs)}')

    raw = json.loads(GEOMETRY_PATH.read_text())
    regency_geoms = {}
    for feature in raw['features']:
        props = feature['properties']
        code = str(props['KDPKAB']).replace('.', '')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if code in regency_geoms:
            raise RuntimeError(f'Duplicate regency code {code} in geometry source')
        regency_geoms[code] = geom
    if len(regency_geoms) != 514:
        raise RuntimeError(f'Expected 514 regency/city polygons, found {len(regency_geoms)}')

    used: dict[str, str] = {}
    building = []
    for entry in dapils:
        geoms = []
        for code in entry['regencyCodes']:
            if code not in regency_geoms:
                raise RuntimeError(f"{entry['name']}: regency code {code} missing from geometry")
            if code in used:
                raise RuntimeError(
                    f"{entry['name']}: regency {code} already assigned to {used[code]}")
            used[code] = entry['id']
            geoms.append(regency_geoms[code])
        if not geoms:
            raise RuntimeError(f"{entry['name']}: no regency polygons")
        merged = unary_union(geoms)
        if not merged.is_valid:
            merged = merged.buffer(0)
        building.append((entry, merged))

    unused = sorted(set(regency_geoms) - set(used))
    if unused:
        raise RuntimeError(f'Unassigned regency polygons: {unused[:10]}')

    # North-up equirectangular projection at Indonesia's mid-latitude.
    min_lon = min(geom.bounds[0] for _, geom in building)
    max_lon = max(geom.bounds[2] for _, geom in building)
    min_lat = min(geom.bounds[1] for _, geom in building)
    max_lat = max(geom.bounds[3] for _, geom in building)
    lon_scale = math.cos(math.radians((min_lat + max_lat) / 2))
    projected = []
    for entry, geom in building:
        projected.append((
            entry,
            shapely_transform(lambda x, y, z=None: (x * lon_scale, -y), geom),
        ))
    min_x = min(geom.bounds[0] for _, geom in projected)
    max_x = max(geom.bounds[2] for _, geom in projected)
    min_y = min(geom.bounds[1] for _, geom in projected)
    max_y = max(geom.bounds[3] for _, geom in projected)
    scale = min(
        (CANVAS_WIDTH - 2 * PADDING) / (max_x - min_x),
        (CANVAS_HEIGHT - 2 * PADDING) / (max_y - min_y),
    )
    offset_x = (CANVAS_WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (CANVAS_HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    vote_to_bloc = reference['voteToBloc']
    districts = []
    groups = []
    for entry, geom in projected:
        fitted = shapely_transform(
            lambda x, y, z=None: (x * scale + offset_x, y * scale + offset_y),
            geom,
        ).simplify(TOLERANCE, preserve_topology=True)
        path, label = path_and_label(fitted)
        blocs = normalize_blocs(entry['votes'], vote_to_bloc)
        metadata = {
            'id': entry['id'],
            'name': entry['name'],
            'nation': 'Indonesia',
            'region': entry['province'],
            'weight': int(entry['weight']),
            'blocs': blocs,
            'path': path,
            'label': label,
        }
        # Keep the untouched top-level "nation" value explicit in assertions.
        if metadata['nation'] != 'Indonesia' or metadata['region'] not in nations:
            raise RuntimeError(f"Invalid metadata for {entry['name']}")
        districts.append(metadata)
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': int(entry['seats']),
            'allocation': 'sainte-lague',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'thresholds': {'party': 4},
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {'one': 'province', 'many': 'provinces'},
        'presidentialSpread': {'thresholdPercent': 20, 'minRegions': 20},
        'source': {
            'source': (
                'BIG BATAS_KABKOTA_AR 2026 administrative boundaries via dmxsan/indonesia-admin-boundaries; '
                'KPU PKPU 6/2023 Lampiran I (84 dapil, 580 seats, 38 provinces); KPU 2024 DPR results via '
                'BIG DATA PEMILU (bedahdapil.com); UU 7/2017 arts. 414-416 and MK Decisions 116/PUU-XXI/2023, '
                '39/PUU-XVII/2019 and 62/PUU-XXII/2024; 1945 Constitution art. 6A(3)-(4)'
            ),
            'url': 'https://github.com/dmxsan/indonesia-admin-boundaries',
            'license': (
                'Badan Informasi Geospasial (BIG) open geospatial data; dmxsan/indonesia-admin-boundaries '
                'packaging (MIT); KPU election data'
            ),
            'note': (
                'Dapil polygons are unions of whole kabupaten/kota polygons following the official PKPU 6/2023 '
                'dapil composition, so mapKind is admin (not an official KPU boundary layer). Projected north-up '
                'with equirectangular at 2.5 degrees S into 1000x700. Seat apportionment is PKPU 6/2023 '
                '(84 dapil, 580 seats); allocation is Sainte-Lague per dapil with a 4% national threshold '
                '(votes not transferred). Local bloc profiles renormalise 2024 dapil party votes mapped by a '
                'documented party-to-bloc heuristic (not survey data), and weights are 2024 valid votes. '
                'Open-list candidate-level ranking is not modelled: only party/list votes decide seats. '
                'DKI Jakarta II includes 129 overseas polling posts that have no polygon but remain in its votes. '
                'Presidential mode projects the 84 dapil polygons into 38 provinces (presidentialUnit region): '
                'a ticket wins in round one only with more than 50% of the national vote and at least 20% in '
                'at least 20 of 38 provinces (UU 7/2017 art. 416; 1945 Constitution art. 6A(3)-(4)); otherwise '
                'the top two advance to a runoff. Party leaders stand as presidential tickets without a modelled '
                'vice-presidential running mate or presidential nomination threshold.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'People’s Representative Council (DPR)',
                'description': (
                    'Indonesia elects 580 DPR members in 84 multi-member electoral districts (dapil) across 38 '
                    'provinces. Each dapil allocates its seats by the Sainte-Laguë highest-averages method, and '
                    'parties below a 4% national threshold of valid votes are excluded from seat allocation. '
                    'The game simulates party-list votes; open-list candidate ranking is not modelled. '
                    'A majority is 291 seats.'
                ),
                'summary': '580 seats · 84 dapil · 38 provinces · Sainte-Laguë · 4% national threshold',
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
    data['countries']['INDONESIA'] = entry
    temp = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    temp.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated INDONESIA: {len(entry["districts"])} dapil, '
        f'{len({d["region"] for d in entry["districts"]})} provinces, '
        f'{total_seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 84 and len(entry['groups']) == 84 and total_seats == 580
    assert all(group['allocation'] == 'sainte-lague' for group in entry['groups'])
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700 for district in entry['districts'])


if __name__ == '__main__':
    main()
