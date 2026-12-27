#!/usr/bin/env python3
"""Build the COLOMBIA Chamber of Representatives map in src/data/districts.json.

Real-world system checked 27 December 2026:
  - Congress elected on 8 March 2026 for the 2026-2030 term. The Chamber of
    Representatives has 182 seats: 161 territorial seats elected in 33
    department/Capital District constituencies (Constitution arts. 176-177;
    Decreto 0721 de 2025), 16 Special Transitory Peace Constituencies
    (CITREP), two Afro-descendant constituencies, one indigenous constituency,
    one overseas constituency and one seat for the runner-up vice-presidential
    candidate under the opposition statute. The Raizal seat created by Acto
    Legislativo 02/2015 was not filled for 2026-2030 because the implementing
    law had not been enacted (Decreto 719 de 2025). The 2022-2026 Chamber had
    188 seats including five Comunes seats and the unfilled Raizal seat.
  - Chamber allocation (Constitution art. 263): more than two seats ->
    "cifra repartidora" (D'Hondt highest averages) among lists reaching 50%
    of the electoral quotient (total valid votes / seats); exactly two seats ->
    Hare quota ("cuociente electoral") among lists exceeding 30% of the quota.
    The engine implements these as per-group thresholds: 50/seats percent for
    D'Hondt groups and 15% (30% of a 2-seat quota) for Hare groups.
  - Territorial seat apportionment is unchanged from the 2002 distribution
    (based on the 1985 census; EU EOM Colombia 2026 Annex II): 161 seats across
    32 departments plus Bogota D.C. Special/non-territorial seats have no
    department geometry; they are approximated here by distributing the 21
    non-territorial seats across the 33 departments by largest remainder using
    the official 2026 registered electorate, giving a 182-seat departmental
    chamber. This is a documented modelling approximation.
  - Senate (not a separate engine mode): 103 seats for 2026-2030 - 100 elected
    nationwide by cifra repartidora with a 3% threshold, two elected by the
    special indigenous constituency and one by the presidential runner-up
    (Decreto 0720 de 2025). The game's `national-pr` alternative is the shared
    national vote-share mode; its modeInfo explains the Senate composition.

Geometry:
  geoBoundaries COL ADM1 (boundary year 2024, source Instituto Geografico
  Agustin Codazzi - IGAC, licence CC BY 4.0). There are 33 features matching
  the 32 departments plus the Capital District. The mainland 32 are projected
  north-up equirectangularly into the main panel; San Andres, Providencia and
  Santa Catalina use their real polygons in an enlarged inset because their
  Caribbean location would otherwise shrink the mainland dramatically.
  `mapKind` is "admin": administrative departments, not a dedicated
  parliamentary constituency boundary file.

Weights:
  Official 2026 Congress registered electorate by department (Registraduria
  Nacional del Estado Civil, 18 February 2026; 40,036,238 domestic voters,
  1,250,846 abroad excluded from the 33 department map).

Local blocs:
  The six game blocs are derived from the official 31 May 2026 first-round
  presidential votes by department (de la Espriella, Cepeda, Valencia,
  Fajardo and all other candidates) through the fixed candidate-to-bloc matrix
  below, plus documented geographic uplifts for ethnic/territorial, Uribista,
  Catholic-conservative, regional-machine and urban-liberal geography. A 0.8%
  floor keeps all six blocs positive. These are curated game approximations,
  not polling or a replay of the election.

Usage: python3 scripts/build-colombia-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/colombia-2026.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/colombia')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'col-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/COL/ADM1/geoBoundaries-COL-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'progresismo_popular',
    'uribismo_seguridad',
    'conservadurismo_catolico',
    'centro_liberal_urbano',
    'maquinarias_regionales',
    'pueblos_territoriales',
]

# Candidate vote basket -> six game blocs. Rows are normalised automatically.
BLOC_MATRIX = {
    'deLaEspriella': {
        'progresismo_popular': 0.03,
        'uribismo_seguridad': 0.42,
        'conservadurismo_catolico': 0.20,
        'centro_liberal_urbano': 0.12,
        'maquinarias_regionales': 0.23,
        'pueblos_territoriales': 0.00,
    },
    'cepeda': {
        'progresismo_popular': 0.60,
        'uribismo_seguridad': 0.02,
        'conservadurismo_catolico': 0.04,
        'centro_liberal_urbano': 0.10,
        'maquinarias_regionales': 0.08,
        'pueblos_territoriales': 0.16,
    },
    'valencia': {
        'progresismo_popular': 0.03,
        'uribismo_seguridad': 0.48,
        'conservadurismo_catolico': 0.28,
        'centro_liberal_urbano': 0.11,
        'maquinarias_regionales': 0.10,
        'pueblos_territoriales': 0.00,
    },
    'fajardo': {
        'progresismo_popular': 0.16,
        'uribismo_seguridad': 0.08,
        'conservadurismo_catolico': 0.10,
        'centro_liberal_urbano': 0.50,
        'maquinarias_regionales': 0.12,
        'pueblos_territoriales': 0.04,
    },
    'others': {
        'progresismo_popular': 0.18,
        'uribismo_seguridad': 0.10,
        'conservadurismo_catolico': 0.10,
        'centro_liberal_urbano': 0.24,
        'maquinarias_regionales': 0.20,
        'pueblos_territoriales': 0.18,
    },
}

# Documented geographic uplifts applied as a share of valid candidate votes
# before normalisation. They distinguish blocs that share a presidential
# basket (for example ethnic/territorial Pacific and Amazon, Uribista
# Antioquia/Santanderes, Caribbean regional machines and Bogota professionals).
GEOGRAPHIC_SHIFTS = {
    'pueblos_territoriales': {
        'choco': 0.15, 'cauca': 0.10, 'narino': 0.09, 'valle-del-cauca': 0.03,
        'amazonas': 0.12, 'guainia': 0.12, 'vaupes': 0.13, 'putumayo': 0.08,
        'guaviare': 0.07, 'vichada': 0.08, 'la-guajira': 0.09,
        'san-andres': 0.12, 'caqueta': 0.05,
    },
    'uribismo_seguridad': {
        'antioquia': 0.08, 'santander': 0.05, 'norte-de-santander': 0.06,
        'casanare': 0.05, 'meta': 0.04, 'caldas': 0.03, 'risaralda': 0.03,
        'quindio': 0.02,
    },
    'conservadurismo_catolico': {
        'boyaca': 0.06, 'caldas': 0.04, 'huila': 0.07, 'tolima': 0.05,
        'narino': 0.02, 'cauca': 0.02, 'santander': 0.02,
    },
    'maquinarias_regionales': {
        'atlantico': 0.06, 'bolivar': 0.08, 'cordoba': 0.08, 'sucre': 0.09,
        'magdalena': 0.07, 'cesar': 0.07, 'la-guajira': 0.06,
        'cundinamarca': 0.05, 'tolima': 0.04, 'bogota-dc': 0.03,
    },
    'centro_liberal_urbano': {
        'bogota-dc': 0.10, 'valle-del-cauca': 0.05, 'antioquia': 0.04,
        'atlantico': 0.04, 'santander': 0.03, 'risaralda': 0.02, 'quindio': 0.02,
    },
    'progresismo_popular': {
        'bogota-dc': 0.04, 'valle-del-cauca': 0.03, 'atlantico': 0.03,
    },
}

MAIN_BOX = (25.0, 20.0, 665.0, 660.0)
SAN_ANDRES_BOX = (715.0, 500.0, 260.0, 165.0)
MAIN_PADDING = 16.0
INSET_PADDING = 14.0
MAIN_SIMPLIFY = 0.45
INSET_SIMPLIFY = 0.15


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL, headers={'User-Agent': 'political-playground-colombia-builder/1.0'}
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def validate_reference(reference: dict) -> dict[str, dict]:
    departments = reference['departments']
    if len(departments) != 33:
        raise RuntimeError(f'Expected 33 departments, found {len(departments)}')
    if reference['blocs'] != BLOC_IDS:
        raise RuntimeError('Reference bloc ids do not match builder BLOC_IDS')
    totals = reference['nationalTotals']
    if sum(d['electorate2026'] for d in departments) != totals['domesticRegisteredVoters']:
        raise RuntimeError('Department electorates do not sum to the domestic 2026 census')
    if totals['domesticRegisteredVoters'] != 40_036_238:
        raise RuntimeError('Domestic 2026 electorate should be 40,036,238')
    if sum(d['territorialSeats'] for d in departments) != 161:
        raise RuntimeError('Territorial Chamber seats should sum to 161')
    if sum(d['chamberSeats'] for d in departments) != 182:
        raise RuntimeError('Approximated Chamber seats should sum to 182')
    # Recompute the largest-remainder allocation of the 21 non-territorial seats.
    total = totals['domesticRegisteredVoters']
    quota = total / 21
    floors = {d['id']: int(d['electorate2026'] // quota) for d in departments}
    remainder = {d['id']: d['electorate2026'] - floors[d['id']] * quota for d in departments}
    remaining = 21 - sum(floors.values())
    for district_id in sorted(remainder, key=lambda key: (-remainder[key], key))[:remaining]:
        floors[district_id] += 1
    for department in departments:
        if department['additionalSeats'] != floors[department['id']]:
            raise RuntimeError(f"{department['id']}: non-territorial seat approximation mismatch")
        if department['chamberSeats'] != department['territorialSeats'] + department['additionalSeats']:
            raise RuntimeError(f"{department['id']}: chamberSeats mismatch")
    # Reconcile the departmental 2026 first-round table with national totals
    # (department rows exclude the overseas consulates).
    first = totals['firstRound2026']
    for key, overseas_key in [
        ('deLaEspriella', 'overseasDeLaEspriella'),
        ('cepeda', 'overseasCepeda'),
        ('valencia', 'overseasValencia'),
        ('fajardo', 'overseasFajardo'),
        ('others', 'overseasOthers'),
        ('blankInvalid', 'overseasBlankInvalid'),
    ]:
        if sum(d['firstRound2026'][key] for d in departments) + first[overseas_key] != first[key]:
            raise RuntimeError(f'First-round departmental totals mismatch for {key}')
    second = totals['secondRound2026']
    for key, overseas_key in [
        ('deLaEspriella', 'overseasDeLaEspriella'),
        ('cepeda', 'overseasCepeda'),
        ('blank', 'overseasBlank'),
        ('invalid', 'overseasInvalid'),
    ]:
        if sum(d['secondRound2026'][key] for d in departments) + second[overseas_key] != second[key]:
            raise RuntimeError(f'Second-round departmental totals mismatch for {key}')
    return {department['id']: department for department in departments}


def derive_blocs(department: dict) -> dict[str, float]:
    votes = department['firstRound2026']
    basket = {
        'deLaEspriella': votes['deLaEspriella'],
        'cepeda': votes['cepeda'],
        'valencia': votes['valencia'],
        'fajardo': votes['fajardo'],
        'others': votes['others'],
    }
    total = sum(basket.values())
    if total <= 0:
        raise RuntimeError(f"{department['id']}: no candidate votes")
    matrix = {
        candidate: {
            bloc: weight / sum(row.values())
            for bloc, weight in row.items()
        }
        for candidate, row in BLOC_MATRIX.items()
    }
    profile = {bloc: 0.0 for bloc in BLOC_IDS}
    for candidate, count in basket.items():
        for bloc in BLOC_IDS:
            profile[bloc] += count * matrix[candidate][bloc]
    for bloc, shifts in GEOGRAPHIC_SHIFTS.items():
        shift = shifts.get(department['id'], 0.0)
        if shift:
            profile[bloc] += total * shift
    floor = total * 0.008
    profile = {bloc: max(floor, profile[bloc]) for bloc in BLOC_IDS}
    grand = sum(profile.values())
    rounded = {bloc: round(profile[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f"{department['id']}: non-positive bloc profile {rounded}")
    return rounded


def fit_projector(geometries, box: tuple[float, float, float, float], padding: float):
    x0, y0, width, height = box
    xs: list[float] = []
    ys: list[float] = []
    for geom in geometries:
        parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
        for part in parts:
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    inner_w = width - 2 * padding
    inner_h = height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = x0 + (width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = y0 + (height - (max_y - min_y) * scale) / 2 - min_y * scale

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
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    departments = validate_reference(reference)
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['COLOMBIA']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Colombia bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')

    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    geo_geoms = {}
    for feature in raw['features']:
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geo_geoms[name] = geom
    if len(geo_geoms) != 33:
        raise RuntimeError(f'Expected 33 geoBoundaries COL ADM1 features, found {len(geo_geoms)}')
    expected_geo = {department['geoName'] for department in departments.values()}
    if set(geo_geoms) != expected_geo:
        raise RuntimeError(f'geoBoundaries names mismatch: missing={sorted(expected_geo - set(geo_geoms))}')

    san_andres_id = 'san-andres'
    mainland = {
        district_id: geo_geoms[department['geoName']]
        for district_id, department in departments.items()
        if district_id != san_andres_id
    }
    san_andres = geo_geoms[departments[san_andres_id]['geoName']]
    all_mainland = list(mainland.values())
    min_lat = min(geom.bounds[1] for geom in all_mainland)
    max_lat = max(geom.bounds[3] for geom in all_mainland)
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(lon, lat, z=None):
        return lon * cos_lat, -lat

    mainland_projected = {
        district_id: shapely_transform(equirect, geom)
        for district_id, geom in mainland.items()
    }
    main_fit = fit_projector(list(mainland_projected.values()), MAIN_BOX, MAIN_PADDING)
    layouts = {
        district_id: shapely_transform(main_fit, geom).simplify(MAIN_SIMPLIFY, preserve_topology=True)
        for district_id, geom in mainland_projected.items()
    }
    san_projected = shapely_transform(equirect, san_andres)
    san_fit = fit_projector([san_projected], SAN_ANDRES_BOX, INSET_PADDING)
    layouts[san_andres_id] = shapely_transform(san_fit, san_projected).simplify(
        INSET_SIMPLIFY, preserve_topology=True
    )

    districts = []
    groups = []
    for department in reference['departments']:
        district_id = department['id']
        seats = department['chamberSeats']
        path, label = path_and_label(
            layouts[district_id], 0.01 if district_id == san_andres_id else 0.15
        )
        districts.append({
            'id': district_id,
            'name': department['name'],
            'nation': 'Colombia',
            'region': department['region'],
            'weight': department['electorate2026'],
            'blocs': derive_blocs(department),
            'path': path,
            'label': label,
        })
        if seats >= 3:
            group = {
                'id': district_id,
                'name': department['name'],
                'districtIds': [district_id],
                'seats': seats,
                'allocation': 'd-hondt',
                'threshold': round(50 / seats, 4),
            }
        else:
            group = {
                'id': district_id,
                'name': department['name'],
                'districtIds': [district_id],
                'seats': seats,
                'allocation': 'hare-largest-remainder',
                'threshold': 15,
            }
        groups.append(group)

    source_note = (
        'Administrative departments from geoBoundaries COL ADM1 (IGAC, boundary year 2024, CC BY 4.0); '
        '33 features: 32 departments plus Bogota, D.C. (mainland projected north-up; San Andres, '
        'Providencia y Santa Catalina shown in a real-geometry inset). Weights are the official '
        '2026 Congress registered electorate by department (Registraduria Nacional del Estado Civil, '
        '18 Feb 2026; 40,036,238 domestic voters; 1,250,846 overseas voters excluded from the map). '
        'Chamber: 182 seats for 2026-2030 = 161 territorial seats in the 33 departments (EU EOM 2026 '
        'Annex II; apportionment unchanged from 2002) + 21 non-territorial seats (16 CITREP, 2 Afro, '
        '1 indigenous, 1 overseas, 1 opposition vice-presidential runner-up). Because the game maps '
        'departmental groups only, the 21 non-territorial seats are approximated across departments '
        'by largest remainder on the 2026 electorate, producing 182 departmental group seats. Each '
        'department >=3 seats uses cifra repartidora (D\'Hondt) with a threshold of 50% of the '
        'electoral quotient (50/seats % of valid votes); 2-seat departments use the constitutional '
        '2-member cuociente electoral (Hare largest remainder) with a 30%-of-quotient threshold '
        '(15% of valid votes). This matches the party-level rule but not the special constituencies '
        'or open-list candidate ranking. Local six-bloc profiles are a documented heuristic mapping '
        'of the official 31 May 2026 first-round presidential votes by department plus geographic '
        'uplifts (not polling or an election replay). Senate for 2026-2030 has 103 seats (100 '
        'nationwide by cifra repartidora with a 3% threshold, 2 indigenous, 1 opposition); the '
        'game national-pr mode uses national vote share rather than separate Senate seat allocation. '
        'Presidential campaigns use the 33 departments only as a local projection layer, not an '
        'electoral college.'
    )
    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries COL ADM1 (Instituto Geografico Agustin Codazzi - IGAC); '
                'Registraduria Nacional del Estado Civil 2026 electoral census and 2026 presidential/'
                'congressional results; Constitution of Colombia arts. 171, 176, 190 and 263; '
                'Decretos 0720 and 0721 de 2025; EU EOM Colombia 2026 Final Report Annex II'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/COL/ADM1/',
            'license': 'GeoBoundaries COL ADM1: Creative Commons Attribution 4.0 International (CC BY 4.0)',
            'note': source_note,
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Representatives',
                'description': (
                    'Colombia’s Chamber of Representatives has 182 seats for 2026–2030: 161 territorial '
                    'seats in 32 departments plus Bogotá, D.C., and 21 non-territorial seats (16 peace '
                    'constituencies, two Afro-descendant, one indigenous, one overseas and one opposition '
                    'seat). The game approximates the 21 special seats by distributing them across the 33 '
                    'departments using the 2026 electorate. Departments electing three or more members use '
                    'the cifra repartidora (D’Hondt highest averages) among lists reaching 50% of the '
                    'electoral quotient; two-member departments use the Hare quota among lists exceeding '
                    '30% of the quota. Party-level seats are modelled; open-list preference votes and '
                    'candidate ranking are not. 92 seats form a majority.'
                ),
                'summary': '182 seats · 33 departments · cifra repartidora · 92 majority',
            },
            'national-pr': {
                'label': 'Senate — national vote share',
                'description': (
                    'Colombia’s Senate has 103 seats for 2026–2030: 100 elected nationwide by the cifra '
                    'repartidora with a 3% vote threshold, two elected by the special indigenous '
                    'constituency and one by the second-placed presidential candidate under the opposition '
                    'statute. This game mode is the shared national vote-share campaign (the party or '
                    'coalition with more than 50% of the national vote forms a government); it does not '
                    'allocate the 100 Senate seats or the special constituencies separately.'
                ),
                'summary': '103 Senate seats · national vote share decides the result',
            },
        },
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'department',
            'many': 'departments',
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['COLOMBIA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated COLOMBIA: {len(entry["districts"])} districts, '
        f'{len(entry["groups"])} groups, {total_seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 33 and len(entry['groups']) == 33 and total_seats == 182
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'department', 'many': 'departments'}
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])


if __name__ == '__main__':
    main()
