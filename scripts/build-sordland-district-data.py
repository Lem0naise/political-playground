#!/usr/bin/env python3
"""Build the Sordland presidential projection map in src/data/districts.json.

Sordland is the fictional Republic of Sordland from Suzerain (Torpor Games).
No open-licensed geographic dataset exists for it, and the official Codex map
image belongs to Torpor Games; it is not redistributed or traced here. This
builder instead defines an original, clearly schematic seven-region diagram
in the standard 1000 x 700 viewBox, laid out from the public lore descriptions
of the seven regions' borders and relative positions (Nargis in the west,
Agnland along the north-east coast, Gelsland in the centre-east, Bergia in the
south-west, Greater Holsord in the centre-south, Lorren in the east and Gruni
in the south-east). The shared-edge graph plus deterministic edge wobble makes
a compact, reproducible, gap-free schematic. It is not official geography.

Weights are the c. 1954 regional population estimates reported on the
Suzerain Wiki / official Codex (total ~37 million). Local bloc profiles are
curated game constants derived from the documented regional political
geography of the 1953 election and regional economic/social lore, mapped onto
Sordland's six blocs in public/data/countries.json. They are approximations,
not polling or official results.

The builder replaces only countries.SORDLAND in src/data/districts.json and
preserves all other countries and top-level fields, writing atomically.

Usage: python3 scripts/build-sordland-district-data.py
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'

BLOC_IDS = [
    'sollist_loyalists',
    'democratic_reformers',
    'hardline_nationalists',
    'socialist_intelligentsia',
    'bludish_minority',
    'apolitical_agrarians',
]

# Relative schematic positions in the 1000 x 700 canvas. North is up (smaller
# y); the Markian Sea lies to the north/east and the Antacean Sea to the east.
POINTS: dict[str, tuple[float, float]] = {
    # Outer boundary, clockwise from the north-west.
    'o0': (110, 205),
    'o1': (185, 135),
    'o2': (330, 98),
    'o3': (430, 125),
    'o4': (505, 110),
    'o5': (615, 145),
    'o6': (675, 200),
    'o7': (640, 265),
    'o8': (690, 312),
    'o9': (765, 305),
    'o10': (820, 345),
    'o11': (848, 372),
    'o12': (888, 392),
    'o13': (940, 365),
    'o14': (988, 360),
    'o15': (972, 428),
    'o16': (988, 500),
    'o17': (935, 565),
    'o18': (895, 620),
    'o19': (785, 650),
    'o20': (700, 625),
    'o21': (600, 648),
    'o22': (500, 625),
    'o23': (400, 632),
    'o24': (300, 610),
    'o25': (210, 565),
    'o26': (165, 500),
    'o27': (170, 430),
    'o28': (105, 355),
    'o29': (95, 290),
    # Interior boundary nodes.
    'a1': (475, 205),
    'a2': (575, 245),
    'g1': (610, 365),
    'g2': (540, 400),
    'q1': (470, 420),
    'q2': (570, 455),
    'g3': (700, 410),
    'b1': (310, 455),
    'b2': (510, 545),
    'l1': (805, 440),
    'r1': (760, 485),
    'm1': (735, 565),
    'n1': (880, 520),
}

# Region polygons as cycles of point names sharing edges with their neighbours.
REGION_CYCLES: dict[str, list[str]] = {
    'nargis': ['o0', 'o1', 'o2', 'o3', 'a1', 'a2', 'o7', 'o8', 'g1', 'g2', 'q1', 'b1', 'o27', 'o28', 'o29'],
    'agnland': ['o3', 'o4', 'o5', 'o6', 'o7', 'a2', 'a1'],
    'gelsland': ['o8', 'o9', 'o10', 'o11', 'g3', 'q2', 'q1', 'g2', 'g1'],
    'bergia': ['o23', 'o24', 'o25', 'o26', 'o27', 'b1', 'q1', 'q2', 'b2'],
    'greater-holsord': ['o11', 'o12', 'l1', 'r1', 'm1', 'o20', 'o21', 'o22', 'o23', 'b2', 'q2', 'g3'],
    'lorren': ['o12', 'o13', 'o14', 'o15', 'o16', 'n1', 'r1', 'l1'],
    'gruni': ['o16', 'o17', 'o18', 'o19', 'o20', 'm1', 'r1', 'n1'],
}

# c. 1954 regional population estimates (Suzerain Wiki / official Codex).
REGIONS = [
    {
        'id': 'greater-holsord',
        'name': 'Greater Holsord',
        'shortName': 'Holsord',
        'weight': 11240000,
        'label': (650.0, 540.0),
        'blocs': {
            'sollist_loyalists': 0.42,
            'democratic_reformers': 0.25,
            'hardline_nationalists': 0.16,
            'socialist_intelligentsia': 0.10,
            'bludish_minority': 0.03,
            'apolitical_agrarians': 0.04,
        },
    },
    {
        'id': 'nargis',
        'name': 'Nargis',
        'shortName': 'Nargis',
        'weight': 5740000,
        'label': (345.0, 305.0),
        'blocs': {
            'sollist_loyalists': 0.40,
            'democratic_reformers': 0.30,
            'hardline_nationalists': 0.10,
            'socialist_intelligentsia': 0.11,
            'bludish_minority': 0.03,
            'apolitical_agrarians': 0.06,
        },
    },
    {
        'id': 'bergia',
        'name': 'Bergia',
        'shortName': 'Bergia',
        'weight': 6960000,
        'label': (345.0, 535.0),
        'blocs': {
            'sollist_loyalists': 0.24,
            'democratic_reformers': 0.07,
            'hardline_nationalists': 0.13,
            'socialist_intelligentsia': 0.09,
            'bludish_minority': 0.40,
            'apolitical_agrarians': 0.07,
        },
    },
    {
        'id': 'gruni',
        'name': 'Gruni',
        'shortName': 'Gruni',
        'weight': 4880000,
        'label': (845.0, 565.0),
        'blocs': {
            'sollist_loyalists': 0.31,
            'democratic_reformers': 0.20,
            'hardline_nationalists': 0.19,
            'socialist_intelligentsia': 0.12,
            'bludish_minority': 0.02,
            'apolitical_agrarians': 0.16,
        },
    },
    {
        'id': 'agnland',
        'name': 'Agnland',
        'shortName': 'Agnland',
        'weight': 2810000,
        'label': (535.0, 180.0),
        'blocs': {
            'sollist_loyalists': 0.52,
            'democratic_reformers': 0.20,
            'hardline_nationalists': 0.08,
            'socialist_intelligentsia': 0.05,
            'bludish_minority': 0.01,
            'apolitical_agrarians': 0.14,
        },
    },
    {
        'id': 'gelsland',
        'name': 'Gelsland',
        'shortName': 'Gelsland',
        'weight': 2550000,
        'label': (690.0, 380.0),
        'blocs': {
            'sollist_loyalists': 0.29,
            'democratic_reformers': 0.41,
            'hardline_nationalists': 0.09,
            'socialist_intelligentsia': 0.11,
            'bludish_minority': 0.02,
            'apolitical_agrarians': 0.08,
        },
    },
    {
        'id': 'lorren',
        'name': 'Lorren',
        'shortName': 'Lorren',
        'weight': 2810000,
        'label': (885.0, 450.0),
        'blocs': {
            'sollist_loyalists': 0.22,
            'democratic_reformers': 0.30,
            'hardline_nationalists': 0.07,
            'socialist_intelligentsia': 0.34,
            'bludish_minority': 0.02,
            'apolitical_agrarians': 0.05,
        },
    },
]

# Ensure all six game blocs are present and each profile sums to 1.
for region in REGIONS:
    assert list(region['blocs']) == BLOC_IDS, region['id']
    assert abs(sum(region['blocs'].values()) - 1) < 1e-9, region['id']


def round_point(point: tuple[float, float]) -> tuple[float, float]:
    return round(point[0], 1), round(point[1], 1)


def edge_inner_points(a: str, b: str) -> list[tuple[float, float]]:
    """Deterministic gentle wobble shared by both regions along an edge."""
    pa = POINTS[a]
    pb = POINTS[b]
    dx = pb[0] - pa[0]
    dy = pb[1] - pa[1]
    length = math.hypot(dx, dy)
    if length < 1e-6:
        return []
    canonical_start, canonical_end = sorted((a, b))
    seed = int(hashlib.sha256(f'{canonical_start}:{canonical_end}'.encode()).hexdigest()[:8], 16)
    phase1 = (seed % 360) * math.pi / 180
    phase2 = ((seed >> 8) % 360) * math.pi / 180
    steps = max(2, min(6, round(length / 75)))
    amplitude = min(4.2, max(1.2, length * 0.032))
    nx = -dy / length
    ny = dx / length
    # Generate from the canonical direction so both adjacent regions share the
    # exact same points.
    p_start = POINTS[canonical_start]
    p_end = POINTS[canonical_end]
    cdx = p_end[0] - p_start[0]
    cdy = p_end[1] - p_start[1]
    clen = math.hypot(cdx, cdy)
    cnx = -cdy / clen
    cny = cdx / clen
    canonical_points: list[tuple[float, float]] = []
    for index in range(1, steps):
        t = index / steps
        envelope = math.sin(math.pi * t)
        wave = 0.6 * math.sin(2 * math.pi * t + phase1) + 0.4 * math.sin(3 * math.pi * t + phase2)
        offset = amplitude * envelope * wave
        canonical_points.append((
            p_start[0] + cdx * t + cnx * offset,
            p_start[1] + cdy * t + cny * offset,
        ))
    if (a, b) == (canonical_start, canonical_end):
        return canonical_points
    return list(reversed(canonical_points))


def region_polygon(cycle: list[str]) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    for index, start in enumerate(cycle):
        end = cycle[(index + 1) % len(cycle)]
        points.append(POINTS[start])
        points.extend(edge_inner_points(start, end))
    cleaned: list[tuple[float, float]] = []
    for point in points:
        if not cleaned or point != cleaned[-1]:
            cleaned.append(point)
    return [round_point(point) for point in cleaned]


def path_from_polygon(polygon: list[tuple[float, float]]) -> str:
    if len(polygon) < 3:
        raise RuntimeError('Polygon needs at least three points')
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in polygon) + 'Z'


def build_entry() -> dict:
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    sordland = countries.get('SORDLAND')
    if not sordland:
        raise RuntimeError('public/data/countries.json has no SORDLAND entry')
    known_blocs = [bloc['id'] for bloc in sordland.get('blocs', [])]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'SORDLAND bloc mismatch: countries={known_blocs}, builder={BLOC_IDS}')

    if set(REGION_CYCLES) != {region['id'] for region in REGIONS}:
        raise RuntimeError('Region cycles and region metadata ids do not match')

    districts = []
    for region in REGIONS:
        polygon = region_polygon(REGION_CYCLES[region['id']])
        path = path_from_polygon(polygon)
        label = [round(region['label'][0], 1), round(region['label'][1], 1)]
        if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
            raise RuntimeError(f"Label for {region['id']} falls outside the 1000x700 canvas")
        districts.append({
            'id': region['id'],
            'name': region['name'],
            'nation': 'Sordland',
            'region': region['name'],
            'weight': region['weight'],
            'blocs': {bloc: round(share, 4) for bloc, share in region['blocs'].items()},
            'path': path,
            'label': label,
        })

    # Each district profile must use known blocs and sum to 1 after rounding.
    for district in districts:
        shared = sum(district['blocs'].values())
        district['blocs'][BLOC_IDS[-1]] = round(
            district['blocs'][BLOC_IDS[-1]] + (1 - shared), 4
        )
        if abs(sum(district['blocs'].values()) - 1) > 1e-9:
            raise RuntimeError(f"{district['id']} bloc shares do not sum to 1")

    all_ids = [district['id'] for district in districts]
    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        # Presidential projection uses the seven lore regions (one district
        # each). No parliamentary district mode is offered for Sordland.
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {'one': 'region', 'many': 'regions'},
        'source': {
            'source': (
                'Original schematic seven-region diagram drawn for The Political Playground from '
                'Suzerain lore (Torpor Games): Republic of Sordland and Regions pages on the Suzerain '
                'Wiki and official Codex; c. 1954 regional population estimates; 1953 election '
                'regional political geography'
            ),
            'url': 'https://codex.torporgames.com/regions',
            'license': (
                'Original schematic game geometry generated by '
                'scripts/build-sordland-district-data.py (not official or canon geography; no '
                'Torpor Games map image is redistributed or traced)'
            ),
            'mapNote': (
                'Schematic fan/lore-based diagram, not official Sordland geography: the seven '
                'regions are arranged approximately from their documented borders and relative '
                'positions and share stylised, gap-free edges. No open-licensed geographic dataset '
                'for Sordland exists; the official Codex map is proprietary to Torpor Games.'
            ),
            'note': (
                'Fictional country from Suzerain (Torpor Games). Presidential election model '
                'checked 27 December 2026: the President is directly elected in a single nationwide '
                'round by plurality for a four-year term (Anton Rayne, 250-seat Grand National '
                'Assembly). Each party leader stands as candidate. The real-game vice-president/'
                'running mate, constitutional amendment mechanics, GNA seat linkage and the 10% '
                'Assembly threshold are not modelled. Region weights use c. 1954 population '
                'estimates (~37 million total); local six-bloc profiles are curated game constants '
                'derived from documented regional political geography and lore, not polls or '
                'official results. The single 250-seat group is metadata only; Sordland offers no '
                'parliamentary district mode.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'grand-national-assembly',
                'name': 'Grand National Assembly (250 seats; metadata only)',
                'districtIds': all_ids,
                'seats': 250,
                'allocation': 'sainte-lague',
            },
        ],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['SORDLAND'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8',
    )
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated SORDLAND: {len(entry["districts"])} regions, {total_chars} path chars')
    assert len(entry['districts']) == 7 and len(entry['groups']) == 1
    assert entry['groups'][0]['seats'] == 250
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'region', 'many': 'regions'}
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(set(district['blocs']) == set(BLOC_IDS) for district in entry['districts'])
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert sum(district['weight'] for district in entry['districts']) == 36990000
    for district in entry['districts']:
        assert district['path'].startswith('M') and district['path'].endswith('Z')
        assert 0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700


if __name__ == '__main__':
    main()
