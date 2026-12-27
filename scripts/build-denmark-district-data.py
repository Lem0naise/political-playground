#!/usr/bin/env python3
"""Build the DENMARK Folketing map entry in src/data/districts.json.

Real-world system (checked 27 December 2026):
  - 175-seat Folketing elected in Denmark: 135 constituency seats
    (kredsmandater) across 10 storkredse plus 40 leveling seats
    (tillægsmandater). Greenland and the Faroe Islands elect 2 members each
    under separate laws and sit outside the 175-seat Danish allocation.
  - Seat apportionment: Bekendtgørelse nr. 526 af 22 maj 2025 (in force
    1 June 2025) fixes the distribution using population at 1 January 2025,
    voters at the 1 November 2022 general election and 20 x area in km²
    (Bornholm guaranteed at least 2 constituency seats). The builder
    reproduces the 135-seat table from those inputs.
  - Constituency seats: D'Hondt within each storkreds (§76).
  - Leveling seats: a party qualifies by winning at least one constituency
    seat, or 2% of valid votes nationwide (or the regional-average route in
    §77(1)(2), which is not modelled separately). All 175 seats are allocated
    among qualifying parties by Hare quota / largest remainder (§77), then
    each party's leveling entitlement is its total minus its constituency
    seats. An overhanging party keeps its constituency seats and the remaining
    seats are recalculated among the others (§77(4)). Each party's leveling
    seats go to the three landsdele by Sainte-Laguë divisors 1-3-5... skipping
    its constituency seats there (§78; Hovedstaden 12, Sjælland-Syddanmark 14,
    Midtjylland-Nordjylland 14), then to storkredse within each landsdel by
    divisors 1-4-7... skipping its constituency seats there (§79).
    The official 24 March 2026 result is reproduced exactly in the verifier
    (all 175 seats, every storkreds-party kreds- and tillægsmandat).

Map and reference data:
  - 10 storkredse dissolved from the 98 municipalities of geoBoundaries DNK
    ADM2 (2018, Public Domain, Wikimedia Commons). Administrative unions, not
    an official electoral boundary file: mapKind "admin". North-up
    equirectangular projection fitted into 1000 x 700 SVG space.
  - Weights are official registered voters at the 24 March 2026 election
    (4,303,429 total). Local bloc profiles are a documented heuristic from
    the official 2026 storkreds party votes in
    scripts/data/denmark-storkredse-2026.json mapped to the game's five
    Denmark blocs (not official demographics or a forecast).
  - Only countries.DENMARK is replaced; every other country and top-level
    field in districts.json is preserved and written atomically.

Usage: python3 scripts/build-denmark-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
import warnings
from fractions import Fraction
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/denmark-storkredse-2026.json'
CACHE = Path('/tmp/opencode/geo/denmark')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'dnk-adm2-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/DNK/ADM2/geoBoundaries-DNK-ADM2_simplified.geojson'
)
SOURCE_PAGE = 'https://www.retsinformation.dk/eli/lta/2025/526'

BLOC_IDS = [
    'welfare_nationalists',
    'green_progressives',
    'market_liberals',
    'national_conservatives',
    'provincial_pragmatists',
]

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 16.0
SIMPLIFY_TOLERANCE = 0.34
MIN_RING_AREA = 0.5


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL,
        headers={'User-Agent': 'political-playground-denmark-district-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def largest_remainder(items: list[tuple[str, int]], seats: int) -> dict[str, int]:
    total = sum(weight for _, weight in items)
    if total <= 0:
        raise RuntimeError('apportionment weights must be positive')
    exact = [(name, Fraction(weight * seats, total)) for name, weight in items]
    allocation = {name: int(value) for name, value in exact}
    remainders = sorted(
        ((name, value - int(value), weight) for (name, value), (_, weight) in zip(exact, items)),
        key=lambda entry: (-entry[1], -entry[2], entry[0]),
    )
    left = seats - sum(allocation.values())
    for name, _, _ in remainders[:left]:
        allocation[name] += 1
    return allocation


def verify_apportionment(reference: dict) -> None:
    """Reproduce the 2025 Bekendtgørelse 526 seat table from its inputs."""
    apportionment = reference['apportionment']
    regions = apportionment['regions']
    if len(regions) != 3:
        raise RuntimeError(f'expected 3 landsdele, found {len(regions)}')
    if sum(region['population'] for region in regions) != apportionment['totalPopulation']:
        raise RuntimeError('region populations do not match totalPopulation')
    if sum(region['voters2022'] for region in regions) != apportionment['totalVoters2022']:
        raise RuntimeError('region voters do not match totalVoters2022')
    if sum(region['areaFactor20'] for region in regions) != apportionment['totalAreaFactor20']:
        raise RuntimeError('region area factors do not match totalAreaFactor20')
    region_weights = [
        (region['id'], region['population'] + region['voters2022'] + region['areaFactor20'])
        for region in regions
    ]
    total_by_region = largest_remainder(region_weights, 175)
    constituency_by_region = largest_remainder(region_weights, 135)
    district_by_id = {entry['id']: entry for entry in reference['storkredse']}
    for region in regions:
        if total_by_region[region['id']] != region['totalSeats']:
            raise RuntimeError(
                f"total seat mismatch for {region['name']}: "
                f"{total_by_region[region['id']]} vs {region['totalSeats']}"
            )
        if constituency_by_region[region['id']] != region['constituencySeats']:
            raise RuntimeError(
                f"constituency seat mismatch for {region['name']}: "
                f"{constituency_by_region[region['id']]} vs {region['constituencySeats']}"
            )
        if region['constituencySeats'] + region['levelingSeats'] != region['totalSeats']:
            raise RuntimeError(f"{region['name']} total seats must equal constituency + leveling")
        district_ids = region['districtIds']
        district_weights = []
        for district_id in district_ids:
            entry = district_by_id.get(district_id)
            if entry is None:
                raise RuntimeError(f'{region["name"]} references unknown storkreds {district_id}')
            if entry['regionId'] != region['id']:
                raise RuntimeError(f'{district_id} has wrong regionId')
            district_weights.append((district_id, entry['population'] + entry['voters2022'] + entry['areaFactor20']))
        if region['id'] == 'hovedstaden' and 'bornholm' in district_ids:
            # §10(4): Bornholm is guaranteed two constituency seats first.
            bornholm = district_by_id['bornholm']
            if bornholm['constituencySeats'] != 2:
                raise RuntimeError('Bornholm must have exactly 2 constituency seats')
            remaining_ids = [district_id for district_id in district_ids if district_id != 'bornholm']
            remaining_weights = [(district_id, weight) for district_id, weight in district_weights
                                 if district_id != 'bornholm']
            allocation = largest_remainder(remaining_weights, region['constituencySeats'] - 2)
            allocation['bornholm'] = 2
            if set(remaining_ids) != set(k for k in allocation if k != 'bornholm'):
                raise RuntimeError('Bornholm guarantee left uncovered districts')
        else:
            allocation = largest_remainder(district_weights, region['constituencySeats'])
        for district_id in district_ids:
            if allocation.get(district_id) != district_by_id[district_id]['constituencySeats']:
                raise RuntimeError(
                    f"constituency seat mismatch for {district_id}: "
                    f"{allocation.get(district_id)} vs {district_by_id[district_id]['constituencySeats']}"
                )


def normalize_blocs(party_votes: dict[str, float], matrix: dict[str, dict[str, float]]) -> dict[str, float]:
    mapped = {bloc: 0.0 for bloc in BLOC_IDS}
    for party, votes in party_votes.items():
        weights = matrix.get(party)
        if not weights:
            continue
        for bloc, weight in weights.items():
            if bloc not in mapped:
                raise RuntimeError(f'unknown bloc {bloc} in reference matrix')
            mapped[bloc] += votes * weight
    total = sum(mapped.values())
    if total <= 0:
        raise RuntimeError('storkreds has no mapped party votes')
    rounded = {bloc: round(mapped[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'zero bloc share in profile: {rounded}')
    if abs(sum(rounded.values()) - 1.0) > 1e-9:
        raise RuntimeError(f'bloc profile does not sum to 1: {rounded}')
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


def build_entry(reference: dict) -> dict:
    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))

    storkredse = reference['storkredse']
    if len(storkredse) != 10:
        raise RuntimeError(f'expected 10 storkredse, found {len(storkredse)}')
    if sum(entry['constituencySeats'] for entry in storkredse) != 135:
        raise RuntimeError('constituency seats should sum to 135')
    if sum(entry['registeredVoters2026'] for entry in storkredse) != 4303429:
        raise RuntimeError('registered-voter weights should sum to 4,303,429')
    verify_apportionment(reference)

    municipality_to_storkreds: dict[str, str] = reference['municipalityToStorkreds']
    if len(municipality_to_storkreds) != 98:
        raise RuntimeError(f'expected 98 municipality mappings, found {len(municipality_to_storkreds)}')
    known_districts = {entry['id'] for entry in storkredse}
    if set(municipality_to_storkreds.values()) != known_districts:
        raise RuntimeError('municipality mapping references an unknown storkreds')

    geometries: dict[str, list] = {entry['id']: [] for entry in storkredse}
    seen_names: set[str] = set()
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        district_id = municipality_to_storkreds.get(feature_name)
        if district_id is None:
            raise RuntimeError(f'unmapped municipality feature: {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geometries[district_id].append(geom)
        seen_names.add(feature_name)
    missing = sorted(set(municipality_to_storkreds) - seen_names)
    if missing:
        raise RuntimeError(f'municipalities missing from geoBoundaries: {missing}')

    merged: dict[str, object] = {}
    for entry in storkredse:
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

    bloc_matrix = reference['blocMatrix']
    districts = []
    groups = []
    for entry in storkredse:
        geom = shapely_transform(fit, projected[entry['id']]).simplify(
            SIMPLIFY_TOLERANCE, preserve_topology=True,
        )
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'weight': entry['registeredVoters2026'],
            'nation': 'Denmark',
            'blocs': normalize_blocs(entry['partyVotes2026'], bloc_matrix),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': entry['constituencySeats'],
            'allocation': 'd-hondt',
        })

    region_order = ['hovedstaden', 'sjaelland-syddanmark', 'midtjylland-nordjylland']
    regions_by_id = {region['id']: region for region in reference['apportionment']['regions']}
    leveling_regions = [
        {
            'id': region_id,
            'name': regions_by_id[region_id]['name'],
            'districtIds': regions_by_id[region_id]['districtIds'],
            'levelingSeats': regions_by_id[region_id]['levelingSeats'],
        }
        for region_id in region_order
    ]

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries DNK ADM2 (98 municipalities, 2018, Wikimedia Commons) dissolved into the '
                '10 Folketing storkredse using the official municipality-to-storkreds table; Danmarks Statistik '
                'Folketing election 24 March 2026 (result and registered voters); Bekendtgørelse nr. 526 af '
                '22 May 2025 seat apportionment; Folketingsvalgloven LBK nr 805 af 11 September 2026'
            ),
            'url': SOURCE_PAGE,
            'license': (
                'Public Domain (geoBoundaries DNK ADM2, Wikimedia Commons municipality map); Danish '
                'official election, apportionment and statute data public domain; game derivation original'
            ),
            'note': (
                'Current law (checked 27 December 2026): the Folketing has 179 members; 175 are elected in '
                'Denmark — 135 kredsmandater across 10 storkredse plus 40 tillægsmandater — while Greenland '
                'and the Faroe Islands elect 2 members each under separate laws and are excluded from the 175 '
                'and this map. Seat apportionment follows Bekendtgørelse nr. 526 af 22 May 2025 (in force '
                '1 June 2025) from 1 January 2025 population + 1 November 2022 voters + 20 × area in km², '
                'with Bornholm guaranteed 2 constituency seats: København 17, Københavns Omegn 11, Nordsjælland '
                '10, Bornholm 2, Sjælland 20, Fyn 12, Sydjylland 17, Østjylland 19, Vestjylland 13, Nordjylland '
                '14. Constituency seats use D’Hondt within each storkreds. A party qualifies for leveling seats '
                'by winning a constituency seat, reaching 2% of valid votes nationwide, or the regional-average '
                'route (the last is not separately modelled). All 175 seats are allocated among qualifying '
                'parties by Hare quota / largest remainder (2026: 3,565,189 qualifying party votes, quota '
                '20,372.51); each party’s leveling seats are its total entitlement minus its constituency seats, '
                'and an overhanging party keeps its constituency seats while the remaining seats are recalculated '
                'among the others. Each party’s leveling seats go to the three landsdele by Sainte-Laguë '
                'divisors 1-3-5… (Hovedstaden 12, Sjælland-Syddanmark 14, Midtjylland-Nordjylland 14; fixed '
                'seats skipped) and then to storkredse by divisors 1-4-7… (fixed seats skipped). The official '
                '24 March 2026 result is reproduced exactly: A 38, B 10, C 13, F 20, H 4, I 16, M 14, O 16, '
                'V 18, Æ 10, Ø 11, Å 5. Weights are the official 24 March 2026 registered voters (4,303,429 '
                'total). Local bloc shares are a documented heuristic from the official 2026 storkreds party '
                'votes mapped to the five game blocs, not official demographics. The 10 polygons are dissolved '
                'administrative municipalities, not an official electoral boundary file, so mapKind is "admin".'
            ),
            'mapNote': (
                'Storkredse are dissolved administrative municipality polygons (geoBoundaries DNK ADM2, 2018, '
                '98 municipalities) matched to the official municipality-to-storkreds table, simplified for '
                'the game map; boundaries are approximate, not official electoral boundary geometry.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Folketing proportional (constituency + leveling seats)',
                'description': (
                    'Denmark elects 175 MPs: 135 constituency seats across 10 storkredse and 40 leveling seats. '
                    'Constituency seats use D’Hondt. Parties qualifying by 2% nationally or a constituency win '
                    'share all 175 seats by Hare quota and largest remainder; overhanging parties keep their '
                    'constituency seats and the rest are recalculated among the others. Leveling seats are '
                    'placed in the three landsdele (12/14/14) and then the storkredse by Sainte-Laguë divisors '
                    '1-3-5 and 1-4-7. 88 seats form a majority. Greenland and the Faroe Islands elect 2 members '
                    'each outside the 175.'
                ),
                'summary': '175 seats · 10 storkredse · 135 constituency + 40 leveling · 2% threshold · Hare largest remainder',
            },
        },
        'leveling': {
            'totalSeats': 175,
            'levelingSeats': 40,
            'thresholdPercent': 2,
            'firstDivisor': 1,
            'overhang': 'exclude-overhang',
            'placement': 'danish-regions',
            'nationalAllocation': 'hare-largest-remainder',
            'constituencyWinQualifies': True,
            'tierLabels': {'first': 'Constituency', 'second': 'Leveling'},
            'regions': leveling_regions,
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry(reference)
    data['countries']['DENMARK'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload, encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = entry['leveling']['totalSeats']
    print(
        f'Updated DENMARK: {len(entry["districts"])} storkredse, '
        f'{sum(group["seats"] for group in entry["groups"])} constituency + '
        f'{entry["leveling"]["levelingSeats"]} leveling = {total_seats} seats, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 10 and len(entry['groups']) == 10 and total_seats == 175
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in entry['districts'])


if __name__ == '__main__':
    main()
