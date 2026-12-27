#!/usr/bin/env python3
"""Build the MALAYSIA Dewan Rakyat map in src/data/districts.json.

Current system (checked 27 December 2026):
  - Federal Constitution of Malaysia (reprint as at 30 November 2025),
    Article 46: 222 elected members of the Dewan Rakyat (209 from the 13
    states and 13 from the three Federal Territories); Article 116: one
    member per federal constituency. The 222 seats by state/territory are:
    Perlis 3, Kedah 15, Kelantan 14, Terengganu 8, Penang 13, Perak 24,
    Pahang 14, Selangor 22, Kuala Lumpur 11, Putrajaya 1, Negeri Sembilan 8,
    Melaka 6, Johor 26, Labuan 1, Sabah 25, Sarawak 31.
  - Elections are first-past-the-post in single-member constituencies
    (Election Act 1958; Constitution Part VIII, Arts 113-120). A simple
    majority of 222 is 112 seats. The Yang di-Pertuan Agong is elected by
    the Conference of Rulers and the Prime Minister is appointed from the
    Dewan Rakyat, so there is no standalone presidential election.
  - The 15th general election was held on 19 November 2022 (Padang Serai
    polling on 7 December 2022). As of 27 December 2026 no 16th general
    election had been held; the King decreed on 27 December 2026 that GE16
    be held no later than June 2027. The 2026 state elections (Johor,
    Negeri Sembilan, Melaka, Sarawak) do not alter the federal GE15 baseline.

Game implementation and approximation:
  - No reliable open 222-constituency geometry or machine-readable official
    SPR boundary set was available for bundling, so this entry is an honest
    state-level district-pr interim model, not a 222-seat FPTP map. The map
    uses the 16 geoBoundaries MYS ADM1 states/federal territories as districts
    and as one seat group each, with the exact federal seat apportionment
    above (total 222 seats, 112 majority) and D'Hondt allocation per state.
    It cannot reproduce single-member constituency outcomes, local
    gerrymandering/FPTP seat bonuses, or individual constituency results; the
    labels and source note say so explicitly.
  - Geometry comes from geoBoundaries MYS ADM1 (OpenStreetMap / Wambacher,
    ODbL 1.0, boundary year 2017, simplified GeoJSON), cached under
    /tmp/opencode/geo/malaysia/ and not committed. It is administrative
    state/territory geometry (`mapKind: "admin"`), not official electoral
    boundaries. Kuala Lumpur, Putrajaya and Labuan are tiny on the national
    map; they remain real polygons and are selectable in lists and on the map.
  - Weights are official GE15 registered electorates by state/territory from
    the Tindak Malaysia/MECo 2022 federal results dataset (total 21,173,638).
  - Local six-bloc profiles map official GE15 state party votes (PH including
    MUDA, PN, BN, GPS, GRS, Warisan, and other minor parties/independents;
    valid votes 15,613,980) onto the six game blocs through a documented
    heuristic matrix. Peninsular states cap the borneo_indigenous share at
    1% and redistribute the remainder proportionally. These are curated game
    profiles, not census data or a forecast.

Usage: python3 scripts/build-malaysia-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/malaysia-2022-election.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/malaysia')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'geoBoundaries-MYS-ADM1_simplified.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/MYS/ADM1/'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/MYS/ADM1/geoBoundaries-MYS-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'malay_heartland',
    'malay_urban_middle',
    'chinese_malaysian',
    'indian_malaysian',
    'borneo_indigenous',
    'urban_reformists',
]

# GE15 state party/coalition vote -> six game blocs. Each row sums to 1.
# This is a documented party-vote-to-bloc heuristic, not survey data and not
# an election replay. PH includes MUDA votes cast under the PH banner.
BLOC_MATRIX = {
    'ph': {
        'malay_heartland': 0.10,
        'malay_urban_middle': 0.16,
        'chinese_malaysian': 0.40,
        'indian_malaysian': 0.10,
        'borneo_indigenous': 0.05,
        'urban_reformists': 0.19,
    },
    'bn': {
        'malay_heartland': 0.42,
        'malay_urban_middle': 0.22,
        'chinese_malaysian': 0.14,
        'indian_malaysian': 0.07,
        'borneo_indigenous': 0.12,
        'urban_reformists': 0.03,
    },
    'pn': {
        'malay_heartland': 0.55,
        'malay_urban_middle': 0.30,
        'chinese_malaysian': 0.04,
        'indian_malaysian': 0.05,
        'borneo_indigenous': 0.01,
        'urban_reformists': 0.05,
    },
    'gps': {
        'malay_heartland': 0.05,
        'malay_urban_middle': 0.08,
        'chinese_malaysian': 0.13,
        'indian_malaysian': 0.01,
        'borneo_indigenous': 0.72,
        'urban_reformists': 0.01,
    },
    'grs': {
        'malay_heartland': 0.05,
        'malay_urban_middle': 0.02,
        'chinese_malaysian': 0.03,
        'indian_malaysian': 0.01,
        'borneo_indigenous': 0.87,
        'urban_reformists': 0.02,
    },
    'warisan': {
        'malay_heartland': 0.05,
        'malay_urban_middle': 0.02,
        'chinese_malaysian': 0.02,
        'indian_malaysian': 0.01,
        'borneo_indigenous': 0.87,
        'urban_reformists': 0.03,
    },
    'other': {
        'malay_heartland': 0.20,
        'malay_urban_middle': 0.15,
        'chinese_malaysian': 0.12,
        'indian_malaysian': 0.06,
        'borneo_indigenous': 0.12,
        'urban_reformists': 0.35,
    },
}
BORNEO_STATES = {'sabah', 'sarawak', 'labuan'}
PENINSULAR_BORNEO_CAP = 0.01

EXPECTED_SEATS = {
    'perlis': 3,
    'kedah': 15,
    'kelantan': 14,
    'terengganu': 8,
    'penang': 13,
    'perak': 24,
    'pahang': 14,
    'selangor': 22,
    'kuala-lumpur': 11,
    'putrajaya': 1,
    'negeri-sembilan': 8,
    'melaka': 6,
    'johor': 26,
    'labuan': 1,
    'sabah': 25,
    'sarawak': 31,
}
EXPECTED_ELECTORATE = 21_173_638
EXPECTED_VALID_VOTES = 15_613_980
EXPECTED_NATIONAL_VOTES = {
    'bn': 3_459_988,
    'ph': 5_931_856,
    'pn': 4_719_665,
    'gps': 662_601,
    'grs': 194_652,
    'warisan': 281_611,
    'other': 363_607,
}

# Tiny territories need tighter simplification so the polygon survives.
SIMPLIFY_BY_STATE = {
    'kuala-lumpur': 0.08,
    'putrajaya': 0.05,
    'labuan': 0.08,
    'penang': 0.18,
    'perlis': 0.18,
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Fetching metadata from {META_URL}')
    request = urllib.request.Request(META_URL, headers={'User-Agent': 'political-playground-malaysia-builder/1.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        meta = json.loads(response.read().decode('utf-8'))
    download = meta.get('simplifiedGeometryGeoJSON') or meta.get('gjDownloadURL') or SOURCE_URL
    print(f'Downloading {download}')
    request = urllib.request.Request(download, headers={'User-Agent': 'political-playground-malaysia-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values.get(key, 0.0) for key in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Malaysia district bloc profile has no mapped votes')
    rounded = {key: round(max(0.0, values.get(key, 0.0)) / total, 4) for key in BLOC_IDS}
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        raise RuntimeError(f'Malaysia district bloc profile is not positive: {rounded}')
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def bloc_profile(state: dict) -> dict[str, float]:
    votes = state['votes']
    values = {key: 0.0 for key in BLOC_IDS}
    for group, weight in votes.items():
        if weight <= 0:
            continue
        row = BLOC_MATRIX[group]
        for bloc in BLOC_IDS:
            values[bloc] += weight * row[bloc]
    total = sum(values.values())
    if state['id'] not in BORNEO_STATES:
        cap_total = PENINSULAR_BORNEO_CAP * total
        if values['borneo_indigenous'] > cap_total:
            excess = values['borneo_indigenous'] - cap_total
            values['borneo_indigenous'] = cap_total
            other_total = total - cap_total
            for bloc in BLOC_IDS:
                if bloc != 'borneo_indigenous':
                    values[bloc] += excess * values[bloc] / other_total
    return normalize_blocs(values)


def validate_reference(reference: dict) -> None:
    states = reference['states']
    if len(states) != 16:
        raise RuntimeError(f'Expected 16 states/federal territories, found {len(states)}')
    if {state['id'] for state in states} != set(EXPECTED_SEATS):
        raise RuntimeError('Reference state ids do not match the expected 16 units')
    for state in states:
        if state['seats'] != EXPECTED_SEATS[state['id']]:
            raise RuntimeError(f"{state['id']}: seats {state['seats']} != {EXPECTED_SEATS[state['id']]}")
        if sum(state['votes'].values()) != state['validVotes']:
            raise RuntimeError(f"{state['id']}: party votes do not sum to valid votes")
        if state['region'] not in {'Peninsular Malaysia', 'Sarawak', 'Sabah', 'Labuan'}:
            raise RuntimeError(f"{state['id']}: unexpected region {state['region']}")
    if sum(state['seats'] for state in states) != 222:
        raise RuntimeError('Seat apportionment does not total 222')
    if sum(state['electorate'] for state in states) != EXPECTED_ELECTORATE:
        raise RuntimeError('State electorates do not total 21,173,638')
    if sum(state['validVotes'] for state in states) != EXPECTED_VALID_VOTES:
        raise RuntimeError('State valid votes do not total 15,613,980')
    for group, expected in EXPECTED_NATIONAL_VOTES.items():
        actual = sum(state['votes'][group] for state in states)
        if actual != expected:
            raise RuntimeError(f'{group}: national vote total {actual} != {expected}')


def fit_projection(geoms: list) -> tuple:
    """Equirectangular projection at mid-latitude, north-up in 1000x700 SVG."""
    min_lon = min(geom.bounds[0] for geom in geoms)
    max_lon = max(geom.bounds[2] for geom in geoms)
    min_lat = min(geom.bounds[1] for geom in geoms)
    max_lat = max(geom.bounds[3] for geom in geoms)
    lon_scale = math.cos(math.radians((min_lat + max_lat) / 2))
    width = 1000.0
    height = 700.0
    padding = 24.0
    projected_width = (max_lon - min_lon) * lon_scale
    projected_height = max_lat - min_lat
    scale = min(
        (width - 2 * padding) / projected_width,
        (height - 2 * padding) / projected_height,
    )
    offset_x = (width - projected_width * scale) / 2 - min_lon * lon_scale * scale
    offset_y = (height - projected_height * scale) / 2 + max_lat * scale

    def project(lon, lat, z=None):
        return lon * lon_scale * scale + offset_x, -lat * scale + offset_y

    return project


def path_and_label(geom, min_area: float = 0.12) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = list(part.exterior.coords)
        if len(coords) < 4:
            continue
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    if not pieces:
        raise RuntimeError('Geometry disappeared during SVG path generation')
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def build_entry() -> dict:
    reference = json.loads(REFERENCE_PATH.read_text())
    validate_reference(reference)
    countries = json.loads(COUNTRIES_PATH.read_text())
    known_blocs = [bloc['id'] for bloc in countries['MALAYSIA']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Malaysia bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')

    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    geoms_by_iso = {}
    for feature in raw['features']:
        iso = feature['properties'].get('shapeISO')
        if not iso:
            continue
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geoms_by_iso[iso] = geom
    expected_isos = {state['iso'] for state in reference['states']}
    if set(geoms_by_iso) != expected_isos:
        missing = sorted(expected_isos - set(geoms_by_iso))
        extra = sorted(set(geoms_by_iso) - expected_isos)
        raise RuntimeError(f'geoBoundaries state coverage mismatch: missing={missing}, extra={extra}')

    project = fit_projection([geoms_by_iso[state['iso']] for state in reference['states']])
    projected: dict[str, object] = {}
    for state in reference['states']:
        tolerance = SIMPLIFY_BY_STATE.get(state['id'], 0.35)
        geom = shapely_transform(project, geoms_by_iso[state['iso']])
        simplified = geom.simplify(tolerance, preserve_topology=True)
        if simplified.is_empty:
            simplified = geom
        projected[state['id']] = simplified

    districts = []
    groups = []
    for state in reference['states']:
        state_id = state['id']
        path, label = path_and_label(projected[state_id])
        districts.append({
            'id': state_id,
            'name': state['name'],
            'region': state['region'],
            'weight': state['electorate'],
            'blocs': bloc_profile(state),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': state_id,
            'name': state['name'],
            'districtIds': [state_id],
            'seats': state['seats'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries MYS ADM1 (16 states and federal territories; OpenStreetMap / '
                'Wambacher, boundary year 2017, ODbL 1.0); Federal Constitution of Malaysia '
                'Arts 46 and 116 (222 elected members, one per federal constituency); '
                'Election Commission of Malaysia GE15 (19 Nov 2022, Padang Serai 7 Dec 2022) '
                'results compiled by Tindak Malaysia (HISTORICAL-ELECTION-RESULTS / MECo) '
                'and BERNAMA/ElectionData.MY'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/MYS/ADM1/',
            'license': (
                'Open Data Commons Open Database License 1.0 (geoBoundaries MYS ADM1, '
                'OpenStreetMap / Wambacher); Tindak Malaysia HISTORICAL-ELECTION-RESULTS '
                '(MECo) and official Malaysian election tables used as reference data'
            ),
            'note': (
                'Interim state-level proportional model of Malaysia’s 222-seat Dewan Rakyat, '
                'not an official 222-constituency FPTP map. The real system elects one member '
                'per single-member federal constituency by first past the post; 112 seats form '
                'a majority. Because reliable open 222-constituency boundary geometry was not '
                'available, the map uses the 16 geoBoundaries MYS ADM1 states/federal '
                'territories as districts, each a multi-member group holding that state’s '
                'exact constitutional federal seat allocation: Perlis 3, Kedah 15, Kelantan '
                '14, Terengganu 8, Penang 13, Perak 24, Pahang 14, Selangor 22, Kuala Lumpur '
                '11, Putrajaya 1, Negeri Sembilan 8, Melaka 6, Johor 26, Labuan 1, Sabah 25 '
                'and Sarawak 31. Seats are allocated per state by D’Hondt with no threshold, '
                'an explicitly heuristic approximation that cannot reproduce constituency-level '
                'FPTP winners, local majorities, gerrymandering or FPTP seat bonuses. Weights '
                'are official GE15 registered electorates by state/territory (21,173,638 total). '
                'Local bloc profiles are a documented heuristic mapping of GE15 state party votes '
                '(valid votes 15,613,980: PH incl. MUDA 5,931,856; PN 4,719,665; BN 3,459,988; '
                'GPS 662,601; GRS 194,652; Warisan 281,611; other 363,607) onto six game blocs, '
                'with peninsular borneo_indigenous capped at 1%. No 16th general election had '
                'been held as of 27 December 2026; GE15 remains the federal baseline. Kuala '
                'Lumpur, Putrajaya and Labuan are tiny real polygons on the national map '
                '(administrative geometry, mapKind admin).'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Dewan Rakyat — state-level proportional interim model',
                'description': (
                    'Malaysia elects 222 Dewan Rakyat members by first past the post in '
                    'single-member federal constituencies, with 112 seats forming a majority. '
                    'The Yang di-Pertuan Agong is elected by the Conference of Rulers and the '
                    'Prime Minister is drawn from Parliament, so there is no standalone '
                    'presidential election. This mode is an honest interim state-level '
                    'approximation: the 16 states and federal territories hold their exact '
                    'constitutional seat allocations (222 total) and allocate them within each '
                    'state by D’Hondt from state-level vote shares. It cannot reproduce '
                    'constituency-level FPTP winners, local majority effects or the seat bonus '
                    'of single-member contests, and uses administrative state geometry rather '
                    'than official constituency boundaries.'
                ),
                'summary': '222 seats · 16 states & federal territories · state-level PR interim model · 112 majority',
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
    data['countries']['MALAYSIA'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    tmp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated MALAYSIA: {len(entry["districts"])} districts, '
        f'{len(entry["groups"])} groups, {total_seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 16 and len(entry['groups']) == 16 and total_seats == 222
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(group['allocation'] == 'd-hondt' for group in entry['groups'])
    assert all(abs(sum(district['blocs'].values()) - 1) < 0.001 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_ELECTORATE


if __name__ == '__main__':
    main()
