#!/usr/bin/env python3
"""Build the SWITZERLAND National Council and Council of States map.

Real-world system (checked 27 December 2026):
  - Federal Constitution art. 149: the National Council has 200 members,
    elected in the 26 cantons (each canton is a constituency, at least one
    seat per canton) every four years. The next election is 24 October 2027.
  - Federal Act on Political Rights (BPR, SR 161.1) art. 16-17 and the
    Federal Council ordinance of 27 August 2025 (AS 2025 541) apportion the
    200 seats from the 31 December 2024 permanent resident population. The
    apportionment procedure is a Hare-quota pre-allocation (guaranteeing each
    canton one seat) followed by largest remainders. For 2027 Lucerne gains
    one seat (9 -> 10) and Fribourg gains one (7 -> 8), while Bern loses one
    (24 -> 23) and Graubunden loses one (5 -> 4). The builder and verifier
    reproduce the official 2027 table from the population figures.
  - National Council allocation inside each canton follows the Hagenbach-
    Bischoff proportional system (commonly described as a variant of
    D'Hondt/highest averages) with no legal threshold; the six single-seat
    cantons elect by majority and are won by the plurality list. The game
    configures 26 `d-hondt` groups, a documented approximation: list
    connections/apparentments, sub-list sub-apportionment, panachage and
    open-list candidate ranking are not modelled.
  - Council of States (Constitution art. 150): 46 members -- two from each
    of the 20 full cantons and one from each of the six former half-cantons
    (Obwalden, Nidwalden, Basel-Stadt, Basel-Landschaft, Appenzell
    Ausserrhoden, Appenzell Innerrhoden). Cantons set their own election
    rules. Official sources (parlament.ch, checked 27 Dec 2026) record that
    Jura and Neuchatel use proportional representation, while the other 24
    cantons use majority (most with a second round). The game offers the
    `district-block` mode with 26 canton districts (seats = 2 or 1): the 24
    majority cantons use the block-vote approximation (local vote leader
    takes all seats in the canton), and Jura and Neuchatel are marked
    `method: "pr"` so their two seats are allocated by D'Hondt inside the
    district. This is labelled clearly as an approximation -- candidate-level
    two-round majority voting, ticket splitting and cantonal PR details are
    not modelled.
  - Geometry: geoBoundaries CHE ADM1 (26 cantons, 2022, sourced from the
    Federal Office of Topography swisstopo), simplified GeoJSON, projected
    north-up with a mid-latitude equirectangular projection into the shared
    1000 x 700 viewBox. Weights are official 31 Dec 2024 permanent resident
    populations (total 9,051,029). Local bloc profiles are a documented
    heuristic mapping of the official 2023 National Council canton party
    strengths (BFS elections.admin.ch data) onto the six Switzerland game
    blocs; they are not survey data or a historical replay.

Usage: python3 scripts/build-switzerland-district-data.py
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
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
REFERENCE_PATH = ROOT / 'scripts/data/switzerland-2023-national-council.json'
CACHE = Path('/tmp/opencode/geo/switzerland')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'che-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/CHE/ADM1/geoBoundaries-CHE-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'sovereigntist_farmers',
    'urban_social_liberals',
    'liberal_business_elite',
    'alpine_centrist_traditionalists',
    'neutrality_hardliners',
    'eco_pragmatists',
]

# Documented party-strength -> game-bloc heuristic. Every party maps across
# all six blocs with small positive weights so every canton has a full,
# positive profile; the dominant weights follow the party's social base.
PARTY_TO_BLOC = {
    'svp': {
        'sovereigntist_farmers': 0.50,
        'urban_social_liberals': 0.015,
        'liberal_business_elite': 0.05,
        'alpine_centrist_traditionalists': 0.12,
        'neutrality_hardliners': 0.30,
        'eco_pragmatists': 0.015,
    },
    'sp': {
        'sovereigntist_farmers': 0.02,
        'urban_social_liberals': 0.72,
        'liberal_business_elite': 0.03,
        'alpine_centrist_traditionalists': 0.04,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.18,
    },
    'fdp': {
        'sovereigntist_farmers': 0.03,
        'urban_social_liberals': 0.05,
        'liberal_business_elite': 0.62,
        'alpine_centrist_traditionalists': 0.10,
        'neutrality_hardliners': 0.02,
        'eco_pragmatists': 0.18,
    },
    'centre': {
        'sovereigntist_farmers': 0.12,
        'urban_social_liberals': 0.05,
        'liberal_business_elite': 0.10,
        'alpine_centrist_traditionalists': 0.68,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.04,
    },
    'greens': {
        'sovereigntist_farmers': 0.02,
        'urban_social_liberals': 0.60,
        'liberal_business_elite': 0.03,
        'alpine_centrist_traditionalists': 0.02,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.32,
    },
    'glp': {
        'sovereigntist_farmers': 0.01,
        'urban_social_liberals': 0.15,
        'liberal_business_elite': 0.22,
        'alpine_centrist_traditionalists': 0.03,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.58,
    },
    'evp': {
        'sovereigntist_farmers': 0.20,
        'urban_social_liberals': 0.12,
        'liberal_business_elite': 0.06,
        'alpine_centrist_traditionalists': 0.50,
        'neutrality_hardliners': 0.02,
        'eco_pragmatists': 0.10,
    },
    'edu': {
        'sovereigntist_farmers': 0.32,
        'urban_social_liberals': 0.02,
        'liberal_business_elite': 0.05,
        'alpine_centrist_traditionalists': 0.10,
        'neutrality_hardliners': 0.50,
        'eco_pragmatists': 0.01,
    },
    'pda': {
        'sovereigntist_farmers': 0.01,
        'urban_social_liberals': 0.75,
        'liberal_business_elite': 0.02,
        'alpine_centrist_traditionalists': 0.01,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.20,
    },
    'csp': {
        'sovereigntist_farmers': 0.08,
        'urban_social_liberals': 0.30,
        'liberal_business_elite': 0.03,
        'alpine_centrist_traditionalists': 0.45,
        'neutrality_hardliners': 0.02,
        'eco_pragmatists': 0.12,
    },
    'fga': {
        'sovereigntist_farmers': 0.01,
        'urban_social_liberals': 0.55,
        'liberal_business_elite': 0.01,
        'alpine_centrist_traditionalists': 0.02,
        'neutrality_hardliners': 0.01,
        'eco_pragmatists': 0.40,
    },
    'sd': {
        'sovereigntist_farmers': 0.45,
        'urban_social_liberals': 0.03,
        'liberal_business_elite': 0.05,
        'alpine_centrist_traditionalists': 0.10,
        'neutrality_hardliners': 0.35,
        'eco_pragmatists': 0.02,
    },
    'lega': {
        'sovereigntist_farmers': 0.30,
        'urban_social_liberals': 0.04,
        'liberal_business_elite': 0.12,
        'alpine_centrist_traditionalists': 0.22,
        'neutrality_hardliners': 0.30,
        'eco_pragmatists': 0.02,
    },
    'mcr': {
        'sovereigntist_farmers': 0.30,
        'urban_social_liberals': 0.06,
        'liberal_business_elite': 0.12,
        'alpine_centrist_traditionalists': 0.20,
        'neutrality_hardliners': 0.30,
        'eco_pragmatists': 0.02,
    },
    'others': {
        'sovereigntist_farmers': 0.22,
        'urban_social_liberals': 0.16,
        'liberal_business_elite': 0.16,
        'alpine_centrist_traditionalists': 0.20,
        'neutrality_hardliners': 0.14,
        'eco_pragmatists': 0.12,
    },
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL, headers={'User-Agent': 'political-playground-switzerland-builder/1.0'}
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def apportion_seats_2027(populations: dict[str, int], total_seats: int = 200) -> dict[str, int]:
    """Article 17 BPR: pre-allocation with rising distribution numbers,
    main allocation by the final distribution number, then largest remainders.
    """
    seats = {code: 0 for code in populations}
    remaining = dict(populations)
    allocated = 0
    first_distribution = math.ceil(sum(populations.values()) / total_seats)
    distribution = first_distribution
    while True:
        unassigned = total_seats - allocated
        if unassigned <= 0 or not remaining:
            break
        distribution = math.ceil(sum(remaining.values()) / unassigned)
        if allocated == 0:
            first_distribution = distribution
        below = [code for code, pop in remaining.items() if pop < distribution]
        if not below:
            break
        for code in below:
            seats[code] = 1
            allocated += 1
            del remaining[code]
    last_distribution = distribution
    for code, pop in remaining.items():
        base = pop // last_distribution
        seats[code] = base
        allocated += base
    leftover = total_seats - sum(seats.values())
    remainders = {code: remaining[code] % last_distribution for code in remaining}
    first_remainders = {code: remaining[code] % first_distribution for code in remaining}
    order = sorted(remaining, key=lambda code: (
        -remainders[code], -first_remainders[code], code
    ))
    if leftover < 0 or leftover > len(order):
        raise RuntimeError(f'Invalid leftover seat count {leftover}')
    for code in order[:leftover]:
        seats[code] += 1
    return seats


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values.get(key, 0.0) for key in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Switzerland canton bloc profile has no party mappings')
    rounded = {key: round(max(0.0, values.get(key, 0.0)) / total, 4) for key in BLOC_IDS}
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        raise RuntimeError(f'Switzerland canton bloc profile is not positive: {rounded}')
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def bloc_profile(canton: dict) -> dict[str, float]:
    strengths = canton['partyStrengths2023']
    values = {key: 0.0 for key in BLOC_IDS}
    for party, share in strengths.items():
        mapping = PARTY_TO_BLOC.get(party)
        if mapping is None:
            raise RuntimeError(f'No bloc mapping for party {party}')
        for bloc, weight in mapping.items():
            values[bloc] += share * weight
    return normalize_blocs(values)


def fit_projection(geoms: list) -> tuple:
    """Equirectangular projection at Switzerland's mid-latitude, north-up."""
    min_lon = min(geom.bounds[0] for geom in geoms)
    max_lon = max(geom.bounds[2] for geom in geoms)
    min_lat = min(geom.bounds[1] for geom in geoms)
    max_lat = max(geom.bounds[3] for geom in geoms)
    mid_lat = math.radians((min_lat + max_lat) / 2)
    cos_lat = math.cos(mid_lat)
    width = 1000.0
    height = 700.0
    padding = 24.0
    projected_width = (max_lon - min_lon) * cos_lat
    projected_height = max_lat - min_lat
    scale = min(
        (width - 2 * padding) / projected_width,
        (height - 2 * padding) / projected_height,
    )
    offset_x = (width - projected_width * scale) / 2 - min_lon * cos_lat * scale
    offset_y = (height - projected_height * scale) / 2 + max_lat * scale

    def project(lon, lat, z=None):
        return lon * cos_lat * scale + offset_x, -lat * scale + offset_y

    return project


def path_and_label(geom, min_area: float = 0.10) -> tuple[str, list[float]]:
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
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['SWITZERLAND']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Switzerland bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')

    cantons = reference['cantons']
    if len(cantons) != 26:
        raise RuntimeError(f'Reference must contain 26 cantons, found {len(cantons)}')
    populations = {canton['code']: canton['population2024'] for canton in cantons}
    if sum(populations.values()) != reference['national']['population2024']:
        raise RuntimeError('Canton populations do not sum to the official national total')
    computed = apportion_seats_2027(populations, 200)
    for canton in cantons:
        if computed[canton['code']] != canton['seats2027']:
            raise RuntimeError(
                f"2027 apportionment mismatch for {canton['code']}: "
                f"computed {computed[canton['code']]}, official {canton['seats2027']}"
            )
    if sum(c['seats2027'] for c in cantons) != 200:
        raise RuntimeError('2027 National Council seats must total 200')
    if sum(c['seats2023'] for c in cantons) != 200:
        raise RuntimeError('2023 National Council seats must total 200')
    if sum(c['councilSeats'] for c in cantons) != 46:
        raise RuntimeError('Council of States seats must total 46')
    for canton in cantons:
        if abs(sum(canton['partyStrengths2023'].values()) - 100) > 0.01:
            raise RuntimeError(f"Canton {canton['code']} 2023 party strengths must sum to 100")
        if sum(canton['partySeats2023'].values()) != canton['seats2023']:
            raise RuntimeError(f"Canton {canton['code']} 2023 party seats must total {canton['seats2023']}")
    council_pr = {c['code'] for c in cantons if c['councilMethod'] == 'pr'}
    council_half = {c['code'] for c in cantons if c['halfCanton']}
    if council_pr != {'JU', 'NE'}:
        raise RuntimeError(f'Unexpected Council of States PR cantons: {sorted(council_pr)}')
    if council_half != {'OW', 'NW', 'BS', 'BL', 'AR', 'AI'}:
        raise RuntimeError(f'Unexpected half-cantons: {sorted(council_half)}')

    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    geometry_by_code = {}
    for feature in raw['features']:
        iso = feature['properties'].get('shapeISO') or ''
        if not iso.startswith('CH-'):
            raise RuntimeError(f'Unexpected geoBoundaries ISO code {iso!r}')
        code = iso.split('-', 1)[1]
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if geom.is_empty:
            raise RuntimeError(f'Empty geometry for {code}')
        if code in geometry_by_code:
            raise RuntimeError(f'Duplicate geoBoundaries canton {code}')
        geometry_by_code[code] = geom
    expected_codes = {canton['code'] for canton in cantons}
    if set(geometry_by_code) != expected_codes:
        missing = sorted(expected_codes - set(geometry_by_code))
        extra = sorted(set(geometry_by_code) - expected_codes)
        raise RuntimeError(f'Switzerland geoBoundaries coverage mismatch: missing={missing}, extra={extra}')

    projector = fit_projection(list(geometry_by_code.values()))
    projected = {
        code: shapely_transform(projector, geom) for code, geom in geometry_by_code.items()
    }

    districts = []
    groups = []
    for canton in cantons:
        geom = projected[canton['code']].simplify(0.35, preserve_topology=True)
        path, label = path_and_label(geom)
        district = {
            'id': canton['id'],
            'name': canton['name'],
            'weight': canton['population2024'],
            'blocs': bloc_profile(canton),
            # Council of States seats; also used by the district-block mode.
            'seats': canton['councilSeats'],
            'path': path,
            'label': label,
        }
        if canton['councilMethod'] == 'pr':
            district['method'] = 'pr'
        districts.append(district)
        groups.append({
            'id': canton['id'],
            'name': canton['name'],
            'districtIds': [canton['id']],
            'seats': canton['seats2027'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'district-block', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries CHE ADM1 (26 cantons, 2022, Federal Office of Topography swisstopo); '
                'Federal Statistical Office (BFS) 2023 National Council canton results; Federal Council '
                'ordinance of 27 August 2025 on the 2027 National Council seat apportionment (AS 2025 541); '
                'Federal Constitution arts 149-150 and Federal Act on Political Rights (BPR, SR 161.1) arts 16-17'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/CHE/ADM1/',
            'license': (
                'Federal Office of Topography swisstopo License (geoBoundaries CHE ADM1; '
                'https://www.swisstopo.admin.ch/en/home/meta/conditions/geodata/ogd.html); '
                'BFS / elections.admin.ch official federal data'
            ),
            'note': (
                '26 real Swiss canton polygons from geoBoundaries CHE ADM1 (swisstopo, 2022), projected '
                'north-up into 1000×700. The cantons are the Legal constituencies for both chambers, but '
                'the geometry is a generalised administrative layer, so mapKind is admin. National Council: '
                '200 seats with the official 2027 apportionment from the 31 Dec 2024 resident population '
                '(Lucerne 10, Fribourg 8, Bern 23, Graubünden 4); 26 cantons are 26 D’Hondt groups as a '
                'documented approximation of Switzerland’s Hagenbach-Bischoff procedure (no threshold), '
                'which gives the plurality winner in the six single-seat cantons. List connections '
                '(Listenverbindungen), sub-list apportionment, panachage and open-list candidate ranking '
                'are not modelled. Council of States: 46 seats (2 per full canton, 1 per former half-canton). '
                'The 24 majority cantons use the block-vote approximation (the local vote leader takes all '
                'seats in the canton); Jura and Neuchâtel, the two cantons using proportional representation '
                'under cantonal law (checked 27 Dec 2026), are marked method "pr" and allocate their two '
                'seats by D’Hondt inside the district. Real two-round majority voting, candidate-level '
                'panachage and cantonal PR details are not modelled. Weights are official 31 Dec 2024 '
                'resident populations (total 9,051,029). Local bloc profiles are a documented heuristic '
                'mapping of official 2023 National Council canton party strengths onto the six game blocs.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'National Council — canton PR (2027 apportionment)',
                'description': (
                    'Switzerland’s 200-seat National Council is elected in the 26 cantons, each a '
                    'constituency with at least one seat. Seats use the official 2027 apportionment '
                    'from the 31 December 2024 resident population (Lucerne 10, Fribourg 8, Bern 23, '
                    'Graubünden 4; Zurich 36, Vaud 19, Aargau 16; 101 seats form a majority). Each '
                    'canton allocates its seats by D’Hondt highest averages as a documented approximation '
                    'of the Hagenbach-Bischoff procedure, with no legal threshold; the six single-seat '
                    'cantons are won by the local plurality. List connections/apparentments, sub-list '
                    'apportionment, panachage and open-list candidate ranking are not modelled.'
                ),
                'summary': '200 seats · 26 cantons · D’Hondt/Hagenbach-Bischoff approximation · 2027 apportionment',
            },
            'district-block': {
                'label': 'Council of States — cantonal approximation',
                'description': (
                    'The 46-seat Council of States has two members from each of the 20 full cantons '
                    'and one from each of the six former half-cantons (Obwalden, Nidwalden, Basel-Stadt, '
                    'Basel-Landschaft, Appenzell Ausserrhoden, Appenzell Innerrhoden); 24 seats form a '
                    'majority. This is an approximation using 26 canton districts: the 24 cantons that '
                    'elect by majority are modelled as winner-take-all block votes across the canton’s '
                    'seats, while Jura and Neuchâtel — the two cantons that use proportional '
                    'representation — allocate their two seats by D’Hondt. Two-round majority voting, '
                    'candidate-level votes and ticket-splitting are not modelled.'
                ),
                'summary': '46 seats · 26 cantons (2/1) · 24 majority + 2 PR approximation · 24 majority',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['SWITZERLAND'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    tmp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    council_seats = sum(district['seats'] for district in entry['districts'])
    print(
        f'Updated SWITZERLAND: {len(entry["districts"])} cantons, '
        f'{total_seats} National Council group seats, {council_seats} Council of States seats, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 26 and len(entry['groups']) == 26 and total_seats == 200
    assert council_seats == 46
    assert entry['modes'] == ['district-pr', 'district-block', 'national-pr']
    assert all(group['allocation'] == 'd-hondt' for group in entry['groups'])
    assert sum(1 for district in entry['districts'] if district.get('method') == 'pr') == 2
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])


if __name__ == '__main__':
    main()
