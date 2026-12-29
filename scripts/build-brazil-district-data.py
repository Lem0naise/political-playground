#!/usr/bin/env python3
"""Build the Brazil Chamber of Deputies map in src/data/districts.json.

Brazil elects 513 federal deputies in 27 multi-member constituencies: the 26
states and the Federal District. Each state elects its constitutionally
apportioned delegation (8 to 70 seats; 513 total, kept for 2026 by the STF's
ADO 38 decision) by open-list proportional representation. Seats are allocated
per state in two phases: party/federation electoral-quotient seats (floor of
party votes / electoral quotient) and remaining "sobras" by D'Hondt highest
averages (votes / (seats + 1)). The electoral quotient (QE) is valid votes
divided by state seats, rounded to the nearest integer with exactly .5 rounded
down. In the first sobras phase only lists with at least 80% of the rounded QE
may compete; if no list clears that gate, a second sobras phase opens to every
list.

At party level this is equivalent to D'Hondt per state among lists meeting 80%
of the rounded QE (with the all-positive-lists fallback when none qualifies).
The game represents that statutory gate directly with
`quotientThreshold: {"percent": 80, "rounding": "half-down"}` on each state
group, so the engine computes the rounded QE from actual votes rather than
approximating it with a fixed percentage. Candidate-level rules (10% of the
quotient for quotient seats, 20% for first-phase sobras) and open-list
candidate ranking depend on individual candidates and are documented as not
modelled. The game also does not model pre-election federations or the
performance clause, which gates party-fund/radio access rather than seats.

The bundled map uses the 27 state polygons from geoBoundaries BRA ADM1
(Wikimedia Commons, CC BY 2.5), projected with a north-up equirectangular
projection. Weights are 2026 state population estimates. Local bloc profiles
are curated game constants derived from each state's 2026 Chamber seat
composition by party and mapped onto the five existing Brazil blocs; they are
not official vote shares.

Usage: python3 scripts/build-brazil-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo/brazil')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'bra-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/BRA/ADM1/geoBoundaries-BRA-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'lulista_loyalists',
    'bolsonarista_faithful',
    'urban_southeast_moderates',
    'agrobusiness_nationalists',
    'evangelical_moralists',
]

# 2026 Chamber seat composition by state from the TSE result (via Wikipedia's
# "2026 Brazilian legislative election" results-by-federative-unit table):
# PL, FE Brasil (PT/PCdoB/PV), UPB (UNIÃO+PP), PSD, Republicanos, MDB,
# Podemos, Others. Used only to derive local bloc profiles.
SEATS_2026 = {
    'AC': (1, 1, 4, 0, 1, 1, 0, 0),
    'AL': (0, 0, 4, 2, 0, 2, 0, 1),
    'AP': (1, 1, 3, 0, 0, 0, 1, 2),
    'AM': (2, 0, 2, 1, 1, 2, 0, 0),
    'BA': (4, 10, 8, 6, 3, 1, 0, 7),
    'CE': (4, 3, 3, 3, 1, 2, 0, 6),
    'DF': (3, 2, 0, 0, 1, 1, 0, 1),
    'ES': (2, 2, 3, 0, 1, 0, 1, 1),
    'GO': (4, 2, 4, 2, 1, 2, 1, 1),
    'MA': (4, 2, 3, 0, 1, 5, 0, 3),
    'MG': (21, 13, 6, 2, 3, 1, 1, 6),
    'MS': (3, 1, 2, 0, 2, 0, 0, 0),
    'MT': (3, 1, 2, 0, 1, 0, 1, 0),
    'PA': (3, 2, 1, 2, 0, 6, 2, 1),
    'PB': (2, 2, 3, 1, 3, 0, 1, 0),
    'PE': (2, 4, 4, 2, 2, 1, 3, 7),
    'PI': (0, 4, 1, 2, 1, 2, 0, 0),
    'PR': (5, 6, 6, 4, 2, 1, 2, 4),
    'RJ': (15, 8, 6, 4, 1, 1, 0, 11),
    'RN': (3, 3, 2, 0, 0, 0, 0, 0),
    'RO': (3, 0, 2, 1, 0, 0, 2, 0),
    'RR': (1, 0, 2, 0, 3, 0, 2, 0),
    'RS': (8, 6, 5, 2, 2, 3, 2, 3),
    'SC': (7, 3, 1, 1, 1, 1, 1, 1),
    'SE': (0, 1, 3, 2, 1, 0, 0, 1),
    'SP': (19, 11, 5, 6, 6, 4, 6, 13),
    'TO': (1, 0, 2, 0, 3, 0, 1, 1),
}

# Each party group's seats map onto the five existing Brazil blocs. Curated
# heuristic, not survey data or official vote shares.
PARTY_TO_BLOCS = {
    #                LUL   BOL   URB   AGRO  EVAN
    'PL':          (0.00, 0.80, 0.00, 0.08, 0.12),
    'FE':          (0.90, 0.00, 0.10, 0.00, 0.00),
    'UPB':         (0.00, 0.15, 0.30, 0.35, 0.20),
    'PSD':         (0.25, 0.00, 0.30, 0.25, 0.20),
    'REP':         (0.00, 0.30, 0.20, 0.15, 0.35),
    'MDB':         (0.25, 0.00, 0.40, 0.20, 0.15),
    'PODE':        (0.00, 0.30, 0.35, 0.15, 0.20),
    'OTHERS':      (0.35, 0.05, 0.40, 0.10, 0.10),
}

# 2026 state population estimates (IBGE via Wikipedia "Federative units of
# Brazil"), current apportionment (513 seats, LC 78/1993 kept for 2026 by the
# STF in ADO 38) and macro-region for Atlas aggregates.
STATES = {
    'AC': {'id': 'acre', 'name': 'Acre', 'region': 'North', 'population': 887794, 'seats': 8},
    'AL': {'id': 'alagoas', 'name': 'Alagoas', 'region': 'Northeast', 'population': 3221128, 'seats': 9},
    'AP': {'id': 'amapa', 'name': 'Amapá', 'region': 'North', 'population': 809953, 'seats': 8},
    'AM': {'id': 'amazonas', 'name': 'Amazonas', 'region': 'North', 'population': 4360926, 'seats': 8},
    'BA': {'id': 'bahia', 'name': 'Bahia', 'region': 'Northeast', 'population': 14889472, 'seats': 39},
    'CE': {'id': 'ceara', 'name': 'Ceará', 'region': 'Northeast', 'population': 9302211, 'seats': 22},
    'DF': {'id': 'distrito-federal', 'name': 'Distrito Federal', 'region': 'Central-West', 'population': 3009996, 'seats': 8},
    'ES': {'id': 'espirito-santo', 'name': 'Espírito Santo', 'region': 'Southeast', 'population': 4150692, 'seats': 10},
    'GO': {'id': 'goias', 'name': 'Goiás', 'region': 'Central-West', 'population': 7495033, 'seats': 17},
    'MA': {'id': 'maranhao', 'name': 'Maranhão', 'region': 'Northeast', 'population': 7024557, 'seats': 18},
    'MG': {'id': 'minas-gerais', 'name': 'Minas Gerais', 'region': 'Southeast', 'population': 21460311, 'seats': 53},
    'MS': {'id': 'mato-grosso-do-sul', 'name': 'Mato Grosso do Sul', 'region': 'Central-West', 'population': 2946317, 'seats': 8},
    'MT': {'id': 'mato-grosso', 'name': 'Mato Grosso', 'region': 'Central-West', 'population': 3950330, 'seats': 8},
    'PA': {'id': 'para', 'name': 'Pará', 'region': 'North', 'population': 8756324, 'seats': 17},
    'PB': {'id': 'paraiba', 'name': 'Paraíba', 'region': 'Northeast', 'population': 4182828, 'seats': 12},
    'PE': {'id': 'pernambuco', 'name': 'Pernambuco', 'region': 'Northeast', 'population': 9583176, 'seats': 25},
    'PI': {'id': 'piaui', 'name': 'Piauí', 'region': 'Northeast', 'population': 3392617, 'seats': 10},
    'PR': {'id': 'parana', 'name': 'Paraná', 'region': 'South', 'population': 11952524, 'seats': 30},
    'RJ': {'id': 'rio-de-janeiro', 'name': 'Rio de Janeiro', 'region': 'Southeast', 'population': 17225410, 'seats': 46},
    'RN': {'id': 'rio-grande-do-norte', 'name': 'Rio Grande do Norte', 'region': 'Northeast', 'population': 3463737, 'seats': 8},
    'RO': {'id': 'rondonia', 'name': 'Rondônia', 'region': 'North', 'population': 1757338, 'seats': 8},
    'RR': {'id': 'roraima', 'name': 'Roraima', 'region': 'North', 'population': 761012, 'seats': 8},
    'RS': {'id': 'rio-grande-do-sul', 'name': 'Rio Grande do Sul', 'region': 'South', 'population': 11233317, 'seats': 31},
    'SC': {'id': 'santa-catarina', 'name': 'Santa Catarina', 'region': 'South', 'population': 8312691, 'seats': 16},
    'SE': {'id': 'sergipe', 'name': 'Sergipe', 'region': 'Northeast', 'population': 2307255, 'seats': 8},
    'SP': {'id': 'sao-paulo', 'name': 'São Paulo', 'region': 'Southeast', 'population': 46179008, 'seats': 70},
    'TO': {'id': 'tocantins', 'name': 'Tocantins', 'region': 'North', 'population': 1595994, 'seats': 8},
}

# geoBoundaries BRA ADM1 shapeName (ASCII, with source typos) -> UF code.
FEATURE_NAMES = {
    'Acre': 'AC',
    'Alagoas': 'AL',
    'Amapa': 'AP',
    'Amazonas': 'AM',
    'Bahia': 'BA',
    'Ceara': 'CE',
    'Distrito Federal': 'DF',
    'Espirito Santo': 'ES',
    'Goias': 'GO',
    'Maranhao': 'MA',
    'Minas Gerais': 'MG',
    'Mato Grosso do Sul': 'MS',
    'Mato Grosso': 'MT',
    'Para': 'PA',
    'Paraiba': 'PB',
    'Pernambuco': 'PE',
    'Piaui': 'PI',
    'Parana': 'PR',
    'Rio de Jeneiro': 'RJ',
    'Rio Granda do Norte': 'RN',
    'Rondonia': 'RO',
    'Roraima': 'RR',
    'Rio Grande do Sul': 'RS',
    'Santa Catarina': 'SC',
    'Sergipe': 'SE',
    'Sao Paulo': 'SP',
    'Tocantins': 'TO',
}

EXPECTED_2026_SEATS = {
    'SP': 70, 'MG': 53, 'RJ': 46, 'BA': 39, 'RS': 31, 'PR': 30, 'PE': 25,
    'CE': 22, 'MA': 18, 'GO': 17, 'PA': 17, 'SC': 16, 'PB': 12, 'ES': 10,
    'PI': 10, 'AL': 9, 'AC': 8, 'AM': 8, 'AP': 8, 'DF': 8, 'MS': 8, 'MT': 8,
    'RN': 8, 'RO': 8, 'RR': 8, 'SE': 8, 'TO': 8,
}


def derive_blocs(uf: str) -> list[float]:
    seats = SEATS_2026[uf]
    totals = [0.0] * len(BLOC_IDS)
    for count, party in zip(seats, ['PL', 'FE', 'UPB', 'PSD', 'REP', 'MDB', 'PODE', 'OTHERS']):
        for index, weight in enumerate(PARTY_TO_BLOCS[party]):
            totals[index] += count * weight
    # Every bloc stays positive and plausible after normalisation.
    for index in range(len(totals)):
        totals[index] = max(totals[index], 0.04)
    return totals


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))

    def project(x, y, z=None):
        return x * cos_lat, -y

    return project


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


def path_and_label(geom, min_area: float = 0.2) -> tuple[str, list[float]]:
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


def verify_apportionment() -> None:
    if len(STATES) != 27:
        raise RuntimeError(f'Expected 26 states plus the Federal District, found {len(STATES)}')
    seats = {uf: data['seats'] for uf, data in STATES.items()}
    if seats != EXPECTED_2026_SEATS:
        raise RuntimeError(f'Seat table mismatch: {seats}')
    if sum(seats.values()) != 513:
        raise RuntimeError(f'Chamber apportionment totals {sum(seats.values())}, expected 513')
    if min(seats.values()) != 8 or max(seats.values()) != 70:
        raise RuntimeError('Apportionment must stay within the constitutional 8-70 range')
    for uf, counts in SEATS_2026.items():
        if sum(counts) != seats[uf]:
            raise RuntimeError(f'{uf} 2026 seat composition sums to {sum(counts)}, expected {seats[uf]}')


def build_entry() -> dict:
    fetch_cached()
    verify_apportionment()

    raw = json.loads(CACHE_PATH.read_text())
    raw_geoms = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_NAMES:
            raise RuntimeError(f'Unexpected geoBoundaries feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[feature_name] = geom

    if len(raw_geoms) != len(FEATURE_NAMES):
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features for {len(FEATURE_NAMES)} UFs')

    projector = equirect_projector(-14)
    projected = {
        uf: shapely_transform(projector, raw_geoms[feature_name])
        for feature_name, uf in FEATURE_NAMES.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 22)
    layout = {uf: shapely_transform(fit, geom) for uf, geom in projected.items()}

    districts = []
    groups = []
    for uf in sorted(STATES, key=lambda code: STATES[code]['id']):
        info = STATES[uf]
        geom = layout[uf].simplify(0.12, preserve_topology=True)
        path, label = path_and_label(geom, 0.2)
        districts.append({
            'id': info['id'],
            'name': info['name'],
            'nation': 'Brazil',
            'region': info['region'],
            'weight': info['population'],
            'blocs': normalize_blocs(derive_blocs(uf)),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': info['id'],
            'name': info['name'],
            'districtIds': [info['id']],
            'seats': info['seats'],
            'allocation': 'd-hondt',
            # Statutory sobras gate: 80% of the state electoral quotient,
            # where QE = valid votes / seats rounded half down.
            'quotientThreshold': {'percent': 80, 'rounding': 'half-down'},
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        # Presidential campaigns use each of the 27 federative units (states
        # plus the Federal District) as a map unit, not the 5 macro-regions.
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {'one': 'state', 'many': 'states'},
        'source': {
            'source': 'Brazilian states from geoBoundaries BRA ADM1 (Wikimedia Commons); 2026 Chamber apportionment (LC 78/1993, maintained by STF ADO 38) and TSE 2026 state seat composition; 2026 IBGE population estimates',
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/BRA/ADM1/',
            'license': 'GeoBoundaries BRA ADM1: Creative Commons Attribution 2.5 Generic',
            'note': 'Administrative state boundaries, not electoral districts: each state and the Federal District is one multi-member constituency. Local bloc profiles are curated game constants derived from 2026 state seat composition by party, not official vote shares. Party-level district-PR with an 80%-of-rounded-electoral-quotient (QE, half-down) per-state gate; open-list candidate ranking and candidate-level 10%/20% rules are not modelled.',
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Deputies',
                'description': 'Each of Brazil’s 27 federative units (26 states and the Federal District) elects its apportioned federal deputies by open-list proportional representation. Party and federation totals win electoral-quotient seats and D’Hondt sobras; the electoral quotient is valid votes divided by state seats, rounded to the nearest integer with .5 rounded down, and lists below 80% of that quotient cannot win seats (if none clears the gate, all positive lists compete). 257 of the 513 seats form a majority. The game models party-level totals only: open-list candidate ranking and candidate-level 10%/20% quotient rules are not simulated.',
                'summary': '513 seats · 27 states · D’Hondt · 80% QE sobras gate',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['BRAZIL'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated BRAZIL: {len(entry["districts"])} states, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 27 and len(entry['groups']) == 27 and total_seats == 513
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'state', 'many': 'states'}
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(group['allocation'] == 'd-hondt' for group in entry['groups'])
    assert all(group.get('quotientThreshold') == {'percent': 80, 'rounding': 'half-down'}
               for group in entry['groups'])
    assert all('threshold' not in group for group in entry['groups'])
    assert sorted(len(group['districtIds']) for group in entry['groups']) == [1] * 27


if __name__ == '__main__':
    main()
