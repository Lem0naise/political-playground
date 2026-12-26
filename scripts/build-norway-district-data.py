#!/usr/bin/env python3
"""Build the NORWAY Storting map entry in src/data/districts.json.

Real-world system (checked 26 December 2026):
  - 169-seat Storting: 150 district seats across 19 valgdistrikter plus 19
    leveling seats (utjevningsmandater), one per valgdistrikt.
  - The 2025 apportionment (Kommunal- og distriktsdepartementet, 24 May 2024;
    population and area at 1 January 2024) gives each valgdistrikt a minimum
    of 4 seats including its leveling seat, using population + 1.8 x area
    (km²) and Sainte-Laguë highest averages. The resulting total-seat table
    (9, 20, 20, 7, 6, 8, 7, 6, 4, 6, 14, 16, 4, 8, 10, 5, 9, 6, 4 = 169;
    district seats 150) is reproduced by the builder's apportionment check.
  - District seats are allocated in each valgdistrikt by modified Sainte-Laguë
    (first divisor 1.4, then 3, 5, 7…) with no threshold (Valgloven 2023, in
    force 1 May 2024). Leveling seats: only parties with at least 4% of the
    national vote qualify. All 169 seats are allocated nationally among the
    qualifying parties with the same 1.4 divisor after setting aside district
    seats held by non-qualifying parties. If a qualifying party has won more
    district seats than its national entitlement, it keeps them, is excluded,
    and the remaining national seats are recalculated among the other
    qualifying parties. Leveling seats are placed one per valgdistrikt by
    weighted mandate quotient: votes/(1+2×district seats won) for a party with
    district seats (raw votes otherwise), divided by the district's votes per
    district seat. Verification against the official 2025 final result
    reproduces all 150 district seats, all 19 leveling seats and every
    placement exactly.

Map and reference data:
  - 19 valgdistrikter dissolved from geoBoundaries NOR ADM2 (356 unique 2021
    municipalities, Kartverket illustration data, CC0 1.0) using Statistics
    Norway classification 543 election-district correspondence (2022 list for
    the 2021 municipality names with Jevnaker moved to Akershus valgdistrikt
    per the 2025 apportionment; Ålesund includes 2024's Haram split, both in
    Møre og Romsdal valgdistrikt). Administrative unions, not an official
    electoral boundary file: mapKind "admin". North-up equirectangular
    projection fitted into 1000 x 700 SVG space.
  - Weights are official population at 1 January 2024 from the 2025
    apportionment table (total 5,550,203). Local bloc profiles are a documented
    heuristic from official 2025 valgdistrikt party votes in
    scripts/data/norway-valgdistrikter-2025.json mapped to the game's five
    Norway blocs (minor parties omitted, renormalised), not official
    demographics or polling.
  - Only countries.NORWAY is replaced; every other country and top-level field
    in districts.json is preserved and written atomically.

Usage: python3 scripts/build-norway-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/norway-valgdistrikter-2025.json'
CACHE = Path('/tmp/opencode/geo/norway')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'nor-adm2.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/NOR/ADM2/geoBoundaries-NOR-ADM2_simplified.geojson'
)
SOURCE_PAGE = 'https://www.regjeringen.no/no/aktuelt/fordeling-av-mandatene-for-stortingsvalget-i-2025/id3040582/'

BLOC_IDS = [
    'welfare_traditionalists',
    'green_socialists',
    'moderate_conservatives',
    'regional_agrarians',
    'right_wing_populists',
]

# Official 2025 valgdistrikt party votes -> the game's five Norway blocs.
# Minor parties are omitted and the mapped shares are renormalised per
# valgdistrikt.
BLOC_MATRIX = {
    'A': {'welfare_traditionalists': 1.0},
    'SV': {'green_socialists': 1.0},
    'MDG': {'green_socialists': 1.0},
    'RØDT': {'green_socialists': 1.0},
    'H': {'moderate_conservatives': 1.0},
    'V': {'moderate_conservatives': 1.0},
    'KRF': {'moderate_conservatives': 0.5, 'regional_agrarians': 0.3, 'welfare_traditionalists': 0.2},
    'SP': {'regional_agrarians': 1.0},
    'FRP': {'right_wing_populists': 1.0},
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 16.0
SIMPLIFY_TOLERANCE = 0.38
MIN_RING_AREA = 0.5


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL,
        headers={'User-Agent': 'political-playground-norway-district-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(party_votes: dict[str, float]) -> dict[str, float]:
    mapped = {bloc: 0.0 for bloc in BLOC_IDS}
    for party, votes in party_votes.items():
        weights = BLOC_MATRIX.get(party)
        if not weights:
            continue
        for bloc, weight in weights.items():
            mapped[bloc] += votes * weight
    total = sum(mapped.values())
    if total <= 0:
        raise RuntimeError('valgdistrikt has no mapped party votes')
    rounded = {bloc: round(mapped[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'zero bloc share in profile: {rounded}')
    return rounded


def verify_apportionment(valgdistrikter: list[dict]) -> None:
    """Reproduce the 2025 total-seat table from population + 1.8 x area."""
    total = 0
    weights = {}
    for entry in valgdistrikter:
        weight = entry['population'] + 1.8 * entry['areaKm2']
        weights[entry['id']] = weight
        total += entry['population']
    if total != 5550203:
        raise RuntimeError(f'Unexpected 1 Jan 2024 population total: {total}')
    seats = {entry['id']: 4 for entry in valgdistrikter}
    for _ in range(169 - 4 * len(valgdistrikter)):
        best = max(
            seats,
            key=lambda district_id: weights[district_id] / (2 * seats[district_id] + 1),
        )
        seats[best] += 1
    for entry in valgdistrikter:
        if seats[entry['id']] != entry['totalSeats']:
            raise RuntimeError(
                f"Apportionment mismatch for {entry['name']}: formula {seats[entry['id']]}, "
                f"reference {entry['totalSeats']}"
            )
        if entry['districtSeats'] + 1 != entry['totalSeats']:
            raise RuntimeError(f"{entry['name']} must have exactly one leveling seat")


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


def build_entry(reference: dict) -> dict:
    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))

    valgdistrikter = reference['valgdistrikter']
    if len(valgdistrikter) != 19:
        raise RuntimeError(f'expected 19 valgdistrikter, found {len(valgdistrikter)}')
    if sum(entry['districtSeats'] for entry in valgdistrikter) != 150:
        raise RuntimeError('district seats should sum to 150')
    verify_apportionment(valgdistrikter)

    municipality_to_district: dict[str, str] = reference['municipalityToDistrict']
    if len(municipality_to_district) != 356:
        raise RuntimeError(f'expected 356 municipality mappings, found {len(municipality_to_district)}')
    known_districts = {entry['id'] for entry in valgdistrikter}
    if set(municipality_to_district.values()) != known_districts:
        raise RuntimeError('municipality mapping references an unknown valgdistrikt')

    geometries: dict[str, list] = {entry['id']: [] for entry in valgdistrikter}
    seen_names: set[str] = set()
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        district_id = municipality_to_district.get(feature_name)
        if district_id is None:
            raise RuntimeError(f'unmapped municipality feature: {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geometries[district_id].append(geom)
        seen_names.add(feature_name)
    missing = sorted(set(municipality_to_district) - seen_names)
    if missing:
        raise RuntimeError(f'municipalities missing from geoBoundaries: {missing}')

    merged: dict[str, object] = {}
    for entry in valgdistrikter:
        if not geometries[entry['id']]:
            raise RuntimeError(f'no geometry for {entry["id"]}')
        geom = unary_union(geometries[entry['id']])
        if not geom.is_valid:
            geom = geom.buffer(0)
        merged[entry['id']] = geom

    all_bounds = [geom.bounds for geom in merged.values()]
    mid_lat = (min(bound[1] for bound in all_bounds) + max(bound[1] for bound in all_bounds)) / 2
    cos_lat = math.cos(math.radians(mid_lat))

    def equirectangular(lon: float, lat: float, z=None) -> tuple[float, float]:
        # SVG y grows downward, so negate latitude to keep north at the top.
        return math.radians(lon) * cos_lat, -math.radians(lat)

    projected = {
        district_id: shapely_transform(equirectangular, geom)
        for district_id, geom in merged.items()
    }
    xs: list[float] = []
    ys: list[float] = []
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
    groups = []
    for entry in valgdistrikter:
        geom = shapely_transform(fit, projected[entry['id']]).simplify(
            SIMPLIFY_TOLERANCE, preserve_topology=True,
        )
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'weight': entry['population'],
            'nation': 'Norway',
            'blocs': normalize_blocs(entry['partyVotes']),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': entry['districtSeats'],
            'allocation': 'sainte-lague',
            'firstDivisor': 1.4,
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries NOR ADM2 (2021 municipalities, Kartverket illustration data) dissolved into '
                'the 19 Storting valgdistrikter with SSB classification 543 correspondence (Jevnaker moved '
                'to Akershus for 2025); Valgdirektoratet final 2025 result; Kommunal- og '
                'distriktsdepartementet 2024 apportionment for the 2025 election'
            ),
            'url': SOURCE_PAGE,
            'license': (
                'CC0 1.0 Universal (geoBoundaries NOR ADM2, Kartverket illustration data); Norwegian '
                'official election and apportionment data public domain; game derivation original'
            ),
            'note': (
                'Current law (checked 26 December 2026; Valgloven 2023 in force 1 May 2024): Stortinget has '
                '169 seats — 150 district seats in 19 valgdistrikter plus 19 utjevningsmandater, one per '
                'valgdistrikt. The 2025 apportionment (population and area at 1 January 2024, 24 May 2024 '
                'decision) sets 9–20 total seats per valgdistrikt (minimum 4 including the leveling seat) from '
                'population + 1.8 × area km²; district seats are those totals minus the 19 leveling seats. '
                'District seats use modified Sainte-Laguë (first divisor 1.4, then 3, 5, 7…) with no threshold. '
                'Only parties with at least 4% nationally qualify for leveling seats: all 169 seats are '
                'allocated nationally among qualifiers with the same 1.4 divisor after setting aside fixed '
                'seats won by non-qualifying parties; an overhanging party keeps its district seats, is '
                'excluded, and the remaining national seats are recalculated among the other qualifiers. '
                'Leveling seats are placed one per valgdistrikt by weighted mandate quotient '
                'votes/(1+2×district seats) divided by district votes per district seat (raw votes where the '
                'party has no district seat). The official 2025 result is reproduced exactly. Weights are the '
                'official 1 January 2024 populations from the 2025 apportionment table (5,550,203 total). Local '
                'bloc shares are a documented heuristic from official 8 September 2025 valgdistrikt party votes '
                'mapped to the five game blocs (minor parties omitted, renormalised), not official demographics. '
                'The 19 polygons are dissolved administrative municipalities (not an official electoral boundary '
                'file), so mapKind is "admin"; Ålesund includes the 2024 Haram split, both in Møre og Romsdal '
                'valgdistrikt.'
            ),
            'mapNote': (
                'Valgdistrikter are dissolved administrative municipality polygons (geoBoundaries NOR ADM2, '
                'Kartverket 2021) matched to SSB classification 543 election-district correspondence, '
                'simplified for the game map; boundaries are approximate, not official electoral boundary '
                'geometry.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Storting proportional (district + leveling seats)',
                'description': (
                    'Norway elects 169 MPs: 150 district seats across 19 valgdistrikter and 19 leveling seats, '
                    'one per valgdistrikt. District seats use modified Sainte-Laguë (first divisor 1.4) with no '
                    'threshold. Parties need 4% nationally to share in the leveling allocation; a party keeps '
                    'district seats won below the threshold or above its national share, and the remaining '
                    'national seats are recalculated among the other qualifying parties. Leveling seats are '
                    'placed in the valgdistrikter with the highest weighted mandate quotients. 85 seats form a '
                    'majority.'
                ),
                'summary': '169 seats · 19 valgdistrikter · 150 district + 19 leveling · 4% threshold · modified Sainte-Laguë 1.4',
            },
        },
        'leveling': {
            'totalSeats': 169,
            'levelingSeats': 19,
            'thresholdPercent': 4,
            'firstDivisor': 1.4,
            'overhang': 'exclude-overhang',
            'placement': 'weighted-quotient',
            'onePerDistrict': True,
            'tierLabels': {'first': 'District', 'second': 'Leveling'},
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry(reference)
    data['countries']['NORWAY'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload, encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = entry['leveling']['totalSeats']
    print(
        f'Updated NORWAY: {len(entry["districts"])} valgdistrikter, '
        f'{sum(group["seats"] for group in entry["groups"])} district + '
        f'{entry["leveling"]["levelingSeats"]} leveling = {total_seats} seats, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 19 and len(entry['groups']) == 19 and total_seats == 169
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in entry['districts'])


if __name__ == '__main__':
    main()
