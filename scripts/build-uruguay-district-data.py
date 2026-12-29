#!/usr/bin/env python3
"""Build the URUGUAY 19-department map in src/data/districts.json.

Uruguay's 19 departments serve both the standalone presidential campaign and
the Chamber of Representatives district-PR mode.

Presidential election (preserved from the original map):
  A nationwide two-round vote (Constitution Article 151, checked 29 December
  2026): the President and Vice-President are elected jointly and directly by
  the Cuerpo Electoral for a five-year term by an absolute majority of voters;
  if no candidacy obtains that majority on the last Sunday of October, a
  second election is held on the last Sunday of November between the two
  most-voted candidacies. Corte Electoral Circular N. 11906 (31 July 2024),
  Article 67, counts blank and null ballots when determining whether a
  candidacy has that majority. The game models a first-round win with more
  than 50% of valid candidate votes and otherwise a top-two runoff; blank/null
  ballots, party primaries and a joint Vice-President ticket are not modelled.
  The 19 departments are only a local projection, results-map and Declaration
  Night layer for the presidential campaign (presidentialUnit: "district",
  presidentialUnitLabels department/departments); they are not an electoral
  college.

Chamber of Representatives (district-pr mode):
  99 members elected for five years; 50 seats form a strict majority
  (Constitution Article 88). Apportionment for the 27 October 2024 election is
  Corte Electoral Circular N. 11.910 (19 August 2024), confirmed in Acta
  N. 10755 p. 2: Montevideo 38, Canelones 16, Maldonado 5, Colonia 4, Salto 4,
  Rivera/Paysandu/San Jose/Tacuarembo 3 each, and two each for the remaining
  ten departments (constitutional minimum of two). Deputies are elected by
  proportional representation (D'Hondt highest averages) taking account of the
  national vote for each lema, with no sub-lema accumulation (Constitution
  Article 88, 1996 reform). Ley 7.912 arts. 5-10 use a three-stage count:
  departmental whole quotients first, national D'Hondt allocation of all 99
  seats among lemas, then complementary departmental placement by descending
  cocientes, and finally D'Hondt among each lema's departmental lists. The
  game approximates this at party level with one D'Hondt group per department
  (99 seats, 19 department groups, no statutory threshold); sub-lemas,
  multiple lists and candidate ranking are not modelled, and the direct
  departmental allocation does not reproduce the real national-by-lema
  totals. The official 27 October 2024 national D'Hondt result was Frente
  Amplio 48, Partido Nacional 29, Partido Colorado 17, Identidad Soberana 2,
  Cabildo Abierto 2 and Partido Independiente 1.

Senate (mode copy only):
  30 senators elected for five years in one nationwide constituency by
  D'Hondt highest averages on the same party/lema vote; 16 seats form a
  majority (Constitution arts. 94-96). The Vice-President presides with voice
  and vote. Parties may present multiple Senate lists grouped in sub-lemas and
  sub-lema accumulation is permitted for the Senate (Constitution art. 96).
  The game's national-pr mode is the shared national vote-share campaign and
  does not allocate the 30 Senate seats separately; its mode copy documents
  the system.

Geometry:
  geoBoundaries URY ADM1 (boundary ID URY-ADM1-27058087, boundary year 2017,
  source OpenStreetMap / Wambacher, licence ODbL 1.0, simplified GeoJSON),
  cached at /tmp/opencode/geo/uruguay/ury-adm1-simplified.geojson (not
  committed). Projected north-up with an equirectangular projection
  (x = lon * cos(mid_lat), y = -lat) into the shared 1000 x 700 viewBox,
  fitted with padding and simplified with Shapely. mapKind is "admin".

Weights:
  Registered voters (habilitados) for the 27 October 2024 national election
  from Corte Electoral data reproduced in INE, Anuario Estadistico Nacional
  2024, Volumen N° 101, table 3.8.1, total 2,727,120. These are also the
  apportionment electorate basis.

Local blocs:
  Each department's five game bloc shares are derived from the official 27
  October 2024 electoral lema votes (INE table 3.8.2, identical to the
  presidential first round under the double simultaneous vote) using the
  documented party-family heuristic in
  scripts/data/uruguay-2024-presidential.json and this script. They are
  curated approximations, not official bloc data or polling.

Usage: python3 scripts/build-uruguay-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/uruguay-2024-presidential.json'
PARLIAMENTARY_REFERENCE_PATH = ROOT / 'scripts/data/uruguay-2024-parliamentary.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/uruguay')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'ury-adm1-simplified.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/URY/ADM1/'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/URY/ADM1/geoBoundaries-URY-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'broad_front_progressives',
    'national_party_traditionalists',
    'colorado_liberals',
    'cabildo_open_nationalists',
    'independent_social_liberals',
]

# 2024 lema votes -> game bloc heuristic (also verified by scripts/verify-uruguay-*.mjs).
# FA + AP = left/progressive; PN + PCN = traditionalist centre-right/rural;
# PC = liberal centre-right; CA + IS = right-wing populist/nationalist;
# PI + PERI + PCA + AR = small centrist/social-liberal/green/reform lists.
BLOC_LEMAS = {
    'broad_front_progressives': ['fa', 'ap'],
    'national_party_traditionalists': ['pn', 'pcn'],
    'colorado_liberals': ['pc'],
    'cabildo_open_nationalists': ['ca', 'is'],
    'independent_social_liberals': ['pi', 'peri', 'pca', 'ar'],
}

EXPECTED_REGISTERED = 2_727_120
EXPECTED_VALID_VOTES = 2_324_147
EXPECTED_DEPARTMENTS = 19
EXPECTED_CHAMBER_SEATS = 99
EXPECTED_CHAMBER_MAJORITY = 50
EXPECTED_SENATE_SEATS = 30
EXPECTED_SENATE_MAJORITY = 16


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Fetching metadata from {META_URL}')
    request = urllib.request.Request(META_URL, headers={'User-Agent': 'political-playground-uruguay-builder/1.0'})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            meta = json.loads(response.read().decode('utf-8'))
        download = meta.get('simplifiedGeometryGeoJSON') or SOURCE_URL
    except Exception:
        download = SOURCE_URL
    print(f'Downloading {download}')
    request = urllib.request.Request(download, headers={'User-Agent': 'political-playground-uruguay-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def derive_blocs(votes: dict[str, int]) -> dict[str, float]:
    values = {}
    for bloc in BLOC_IDS:
        total = sum(int(votes[lema]) for lema in BLOC_LEMAS[bloc])
        if total <= 0:
            raise RuntimeError(f'Bloc {bloc} has no mapped 2024 votes')
        values[bloc] = float(total)
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'Non-positive normalized bloc share: {rounded}')
    return rounded


def dhondt(votes: dict[str, int], seats: int) -> dict[str, int]:
    """Deterministic D'Hondt allocation used to validate the 2024 reference."""
    allocation = {key: 0 for key in votes}
    order = list(votes)
    for _ in range(seats):
        best = None
        best_quotient = -1.0
        for key in order:
            quotient = votes[key] / (allocation[key] + 1)
            if quotient > best_quotient:
                best = key
                best_quotient = quotient
        if best is None or votes[best] <= 0:
            break
        allocation[best] += 1
    return allocation


def fit_projector(geoms, box_width: float, box_height: float, padding: float):
    min_x = min(geom.bounds[0] for geom in geoms)
    min_y = min(geom.bounds[1] for geom in geoms)
    max_x = max(geom.bounds[2] for geom in geoms)
    max_y = max(geom.bounds[3] for geom in geoms)
    inner_w = box_width - 2 * padding
    inner_h = box_height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = (box_width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (box_height - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    return project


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
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    parliamentary = json.loads(PARLIAMENTARY_REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['URUGUAY']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: countries {known_blocs}')

    departments = reference['departments']
    if len(departments) != EXPECTED_DEPARTMENTS:
        raise RuntimeError(f'Expected {EXPECTED_DEPARTMENTS} departments, found {len(departments)}')
    ids = [entry['id'] for entry in departments]
    isos = [entry['iso'] for entry in departments]
    if len(set(ids)) != EXPECTED_DEPARTMENTS or len(set(isos)) != EXPECTED_DEPARTMENTS:
        raise RuntimeError('Duplicate department ids or ISO codes in reference')
    if sum(entry['registeredVoters'] for entry in departments) != EXPECTED_REGISTERED:
        raise RuntimeError('Registered-voter weights do not sum to 2,727,120')
    if sum(sum(entry['votes2024'].values()) for entry in departments) != EXPECTED_VALID_VOTES:
        raise RuntimeError('2024 first-round lema votes do not sum to 2,324,147')
    lemas = set(reference['lemaLabels'])
    for entry in departments:
        if set(entry['votes2024']) != lemas:
            raise RuntimeError(f"{entry['id']}: unexpected lema set")
        if sum(entry['votes2024'].values()) <= 0:
            raise RuntimeError(f"{entry['id']}: no 2024 votes")

    # Validate the 2024 parliamentary reference against the official totals.
    meta = parliamentary['meta']
    if meta['totalRegisteredVoters'] != EXPECTED_REGISTERED or meta['totalValidLemaVotes'] != EXPECTED_VALID_VOTES:
        raise RuntimeError('Parliamentary reference meta totals mismatch')
    chamber = parliamentary['chamber']
    senate = parliamentary['senate']
    if chamber['seats'] != EXPECTED_CHAMBER_SEATS or chamber['majority'] != EXPECTED_CHAMBER_MAJORITY:
        raise RuntimeError('Chamber seat/majority reference mismatch')
    if senate['seats'] != EXPECTED_SENATE_SEATS or senate['majority'] != EXPECTED_SENATE_MAJORITY:
        raise RuntimeError('Senate seat/majority reference mismatch')
    apportionment = chamber['apportionment']
    if set(apportionment) != set(ids):
        raise RuntimeError('Apportionment keys do not match department ids')
    if sum(apportionment.values()) != EXPECTED_CHAMBER_SEATS or any(seats < 2 for seats in apportionment.values()):
        raise RuntimeError('Apportionment must sum to 99 with at least 2 seats per department')

    national_votes = {lema: sum(entry['votes2024'][lema] for entry in departments) for lema in reference['lemaLabels']}
    for body, seats in ((chamber, EXPECTED_CHAMBER_SEATS), (senate, EXPECTED_SENATE_SEATS)):
        official = body['nationalSeatsByLema']
        if set(official) != set(lemas) or sum(official.values()) != seats:
            raise RuntimeError(f'National seat reference mismatch for {seats} seats')
        computed = dhondt(national_votes, seats)
        if {lema: count for lema, count in computed.items() if count} != {
            lema: count for lema, count in official.items() if count
        }:
            raise RuntimeError(f'2024 national D\'Hondt check failed for {seats} seats: {computed}')

    candidate_department = chamber['candidateDepartmentSeatsByLema']
    if set(candidate_department) != set(ids):
        raise RuntimeError('Candidate-department seat table keys mismatch')
    if sum(sum(row.values()) for row in candidate_department.values()) != EXPECTED_CHAMBER_SEATS:
        raise RuntimeError('Candidate-department seat table must sum to 99')
    candidate_totals = {lema: 0 for lema in lemas}
    for entry in departments:
        row = candidate_department[entry['id']]
        if any(lema not in lemas or not isinstance(count, int) or count < 1 for lema, count in row.items()):
            raise RuntimeError(f"Invalid candidate-department seats for {entry['id']}")
        for lema, count in row.items():
            candidate_totals[lema] += count
    if candidate_totals != chamber['nationalSeatsByLema']:
        raise RuntimeError('Candidate-department seat totals do not match national Chamber seats')

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms = {}
    for feature in raw['features']:
        props = feature['properties']
        iso = props.get('shapeISO')
        if iso not in isos:
            raise RuntimeError(f'Unexpected geoBoundaries URY ADM1 feature {props.get("shapeName")!r} ({iso})')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[iso] = geom
    if len(raw_geoms) != EXPECTED_DEPARTMENTS or len(raw['features']) != EXPECTED_DEPARTMENTS:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        iso: shapely_transform(equirect, geom)
        for iso, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        iso: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for iso, geom in projected.items()
    }

    districts = []
    groups = []
    for entry in departments:
        geom = layout[entry['iso']]
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'nation': 'Uruguay',
            'weight': entry['registeredVoters'],
            'blocs': derive_blocs(entry['votes2024']),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': apportionment[entry['id']],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Representatives',
                'description': (
                    'Uruguay’s 99-member Chamber of Representatives is elected for five years with at least two '
                    'seats per department; 50 seats form a majority. The 2024 Corte Electoral apportionment gives '
                    'Montevideo 38, Canelones 16, Maldonado 5, Colonia 4, Salto 4, Rivera, Paysandú, San José and '
                    'Tacuarembó 3 each, and two to each of the other ten departments. Deputies are allocated by '
                    'D’Hondt highest averages on the same party/lema vote as the presidential and Senate elections, '
                    'with no sub-lema accumulation (Constitution art. 88, 1996 reform). Real law first fixes each '
                    'lema’s 99-seat national total and then places seats in departments through the Ley 7.912 '
                    'whole-quotient and complementary cociente procedure before dividing each lema’s seats among '
                    'its lists. The game approximates this at party level with a D’Hondt allocation inside each of '
                    'the 19 departments; sub-lemas, multiple lists and candidate rankings are not modelled. There '
                    'is no statutory threshold (about 1% of valid votes is the effective threshold).'
                ),
                'summary': '99 seats · 19 departments · D’Hondt · 50 majority',
            },
            'national-pr': {
                'label': 'Senate — national vote share',
                'description': (
                    'Uruguay’s 30-member Senate (plus the Vice-President, who presides with voice and vote) is '
                    'elected for five years in one nationwide constituency by D’Hondt highest averages on the same '
                    'party/lema vote; 16 seats form a majority. Parties may present multiple Senate lists grouped in '
                    'sub-lemas, and Senate seats are distributed proportionally among sub-lemas and lists '
                    '(Constitution arts. 94–96). This game mode is the shared national vote-share campaign (the '
                    'party or coalition with more than 50% of the national vote forms a government); it does not '
                    'separately allocate the 30 Senate seats, and Senate sub-lemas and lists are not modelled.'
                ),
                'summary': '30 Senate seats · national vote share decides the result',
            },
        },
        'unitWords': {
            'district': {
                'one': 'department',
                'many': 'departments',
                'label': 'Departments',
            },
        },
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'department',
            'many': 'departments',
        },
        'source': {
            'source': (
                'Administrative departments from geoBoundaries URY ADM1 (OpenStreetMap / Wambacher, ODbL 1.0); '
                '19-department presidential projection layer and Chamber of Representatives district-PR map; '
                '27 October 2024 registered voters, lema votes and legislative returns from Corte Electoral '
                'Circular N.° 11.910 (19 August 2024), Acta N.° 10755 (November 2024) and INE Anuario Estadístico '
                'Nacional 2024 (tables 3.8.1–3.8.5); Constitution arts. 88, 94–96 and 151 and Ley 7.912'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/URY/ADM1/',
            'license': 'GeoBoundaries URY ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'note': (
                'Administrative department boundaries, not a dedicated electoral-boundary file; mapKind is "admin". '
                'Uruguay is a single nationwide presidential constituency (Constitution Article 151): the 19 departments '
                'are only a local projection, results-map and Declaration Night layer and are not an electoral college. '
                'Weights are the 27 October 2024 registered voters (habilitados) from Corte Electoral via INE Anuario '
                'Estadístico Nacional 2024 table 3.8.1 (total 2,727,120). Local bloc profiles map the 2024 lema votes '
                '(INE table 3.8.2, total 2,324,147) to the five Uruguay game blocs with the documented party-family '
                'heuristic in scripts/data/uruguay-2024-presidential.json; they are curated approximations, not official '
                'bloc data, polling or a prediction. Chamber (district-pr): 99 seats, 50-seat majority; 2024 apportionment '
                'from Corte Electoral Circular N.° 11.910 and Acta N.° 10755 p. 2 gives Montevideo 38, Canelones 16, '
                'Maldonado 5, Colonia 4, Salto 4, Rivera/Paysandú/San José/Tacuarembó 3 each and two for the other ten '
                'departments (constitutional minimum of two). Real law elects deputies by D’Hondt proportional '
                'representation on the national lema vote with no sub-lema accumulation (Constitution art. 88), using '
                'departmental whole quotients, a national 99-seat D’Hondt lema allocation, complementary departmental '
                'placement and list allocation under Ley 7.912 arts. 5–10; the official 2024 national result was FA 48, '
                'PN 29, PC 17, IS 2, CA 2 and PI 1. This game approximates the Chamber at party level with a D’Hondt '
                'allocation in each department, so it does not reproduce the national-by-lema totals; sub-lemas, '
                'multiple lists and candidate rankings are not modelled, and there is no statutory threshold. The INE '
                '3.8.5 candidate-department table differs from the seat apportionment for Canelones (18 v 16), Colonia '
                '(3 v 4) and Salto (3 v 4) because Ley 7.912 art. 9(c) proclaimed Identidad Soberana and Cabildo Abierto '
                'candidates from Canelones for seats allocated to Colonia and Salto. See '
                'scripts/data/uruguay-2024-parliamentary.json. Senate: the 30 senators are elected nationwide by D’Hondt '
                'on the same lema vote (16-seat majority, Constitution arts. 94–96, with sub-lemas permitted); the shared '
                'national-pr game mode documents the Senate but does not allocate its seats separately. Presidential '
                'nuance: the game models a >50% valid-vote first-round win and top-two runoff; real law uses an '
                'absolute majority of voters (blank and null ballots counted), and the double simultaneous vote, party '
                'primaries and joint President-Vice-President ticket are not modelled.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['URUGUAY'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated URUGUAY: {len(entry["districts"])} departments, {len(entry["groups"])} seat groups, {total_chars} path chars')
    assert len(entry['districts']) == 19 and len(entry['groups']) == 19
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_REGISTERED
    assert all(len(group['districtIds']) == 1 and group['allocation'] == 'd-hondt' for group in entry['groups'])
    assert sum(group['seats'] for group in entry['groups']) == EXPECTED_CHAMBER_SEATS
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'department', 'many': 'departments'}
    assert entry['unitWords']['district'] == {'one': 'department', 'many': 'departments', 'label': 'Departments'}
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    by_id = {district['id']: district for district in entry['districts']}
    # North-up / west-left sanity checks.
    assert by_id['artigas']['label'][1] < by_id['montevideo']['label'][1]
    assert by_id['rocha']['label'][0] > by_id['colonia']['label'][0]
    assert by_id['montevideo']['label'][1] > by_id['rivera']['label'][1]


if __name__ == '__main__':
    main()
