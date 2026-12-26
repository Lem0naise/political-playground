#!/usr/bin/env python3
"""Build the MALTA House of Representatives district map in src/data/districts.json.

Real-world system (checked 26 December 2026):
  - Constitution of Malta art. 56(1): proportional representation by single
    transferable vote (STV) in an odd number (9-15) of electoral divisions.
    Art. 52(1) fixes an odd number of members divisible by the divisions, each
    returning 5-7 members. General Elections Act (Cap. 354) art. 17 fixes the
    present statutory House at 65 members: 13 electoral divisions returning 5
    members each. Boundaries follow the Electoral Commission's divisions (last
    amended by Government Gazette notice of 22 July 2025). Art. 18: one
    transferable vote per voter (Droop quota in the count).
  - Art. 52(1) provisos add extra seats after the count when the two-party
    parliament's first-count vote share and seat share diverge, or when a
    party wins more than 50% of first-count votes without a proportionate seat
    share. There is no fixed four-seat cap in the constitutional text; the
    regulations set the calculation. Four seats were awarded in 2008 and 2013;
    two seats (to the PN) were awarded in 2017, 2022 and 2026.
  - Art. 52A (added by Act XX of 2021, in force 20 April 2021) adds up to 12
    seats for the under-represented sex in a two-party elected House when
    less than 40% of MPs are of that sex. The Additional seats formula,
    rounded down to the nearest even integer, is apportioned equally between
    the majority and minority parties, capped at 40% and 12 seats. It was
    activated in 2022 (6 + 6) and 2026 (6 + 6).
  - 30 May 2026 general election: 65 division seats (PL 36, PN 29) plus 2
    art. 52 top-up seats (PN) plus 12 art. 52A gender seats (6 PL, 6 PN) =
    79 seats (PL 42, PN 37; 40 for a majority). Registered voters 356,832.

Game implementation and approximation:
  - The game models elections at party level, not candidate level. This map config uses
    the existing `district-pr` mode with one single-division group per
    electoral division, 5 seats each (`droop-largest-remainder` allocation).
    That is a party-level proxy for STV's Droop quota: it reproduces many
    division outcomes from first-preference shares but does not model
    preference transfers, multiple candidates per party, surplus transfers,
    eliminations or casual elections. It is labelled as an approximation,
    never as exact STV. It also does not model the art. 52/52A corrective
    seats, so the chamber stays at the statutory 65 seats (33 majority).
  - Geometry comes from geoBoundaries MLT ADM1 (68 local councils, 2022,
    d-maps.com, metadata licence Public Domain; geoBoundaries project CC BY
    4.0). Local councils are dissolved into the 13 divisions using the
    Electoral Commission's locality list. Five councils are split at street
    level in law; each is assigned whole to its majority division (Birkirkara
    -> D8, Fgura -> D4, Marsaskala -> D3, Naxxar -> D8, Pietà -> D9). The map
    is therefore `mapKind: "admin"`, not official electoral geometry.
  - Weights are official registered voters by division at the 30 May 2026
    election. Local bloc mixes map the official 2026 first-count division
    votes (Labour, Nationalist, all minor lists combined) onto the five game
    blocs through a documented heuristic matrix, with small geographic
    adjustments for the urban coastal 10th district and Gozo (13th).

Usage: python3 scripts/build-malta-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/malta-2026-election.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/malta')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'geoBoundaries-MLT-ADM1_simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/MLT/ADM1/geoBoundaries-MLT-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'labour_working_class',
    'nationalist_traditionalists',
    'urban_professionals',
    'liberal_reformers',
    'parish_traditionalists',
]

# 2026 first-count party families -> five game blocs. This is a documented
# party-vote-to-bloc heuristic, not survey data or an election replay.
BLOC_MATRIX = {
    'labour': {
        'labour_working_class': 0.72,
        'urban_professionals': 0.16,
        'liberal_reformers': 0.12,
    },
    'nationalist': {
        'nationalist_traditionalists': 0.55,
        'urban_professionals': 0.20,
        'liberal_reformers': 0.07,
        'parish_traditionalists': 0.18,
    },
    'minor': {
        'liberal_reformers': 0.55,
        'urban_professionals': 0.35,
        'labour_working_class': 0.10,
    },
}

# Small documented geographic adjustments (applied after the party mapping,
# then renormalised): District 10 is the Sliema/St Julian's/Gżira/Pembroke
# coastal professional belt; District 13 is Gozo, where parish and village
# traditionalism is stronger than its close 2026 party split alone suggests.
GEOGRAPHIC_SHIFTS = {
    'district-10': {
        'urban_professionals': 0.04,
        'liberal_reformers': 0.02,
        'labour_working_class': -0.03,
        'nationalist_traditionalists': -0.03,
    },
    'district-13': {
        'parish_traditionalists': 0.05,
        'labour_working_class': -0.025,
        'nationalist_traditionalists': -0.025,
    },
}

RATIONALE_2026 = {
    'labour': 158444,
    'nationalist': 136723,
    'minor': 10869,
}
ELECTORATE_2026 = 356832
SEATS_PER_DIVISION = 5

MINOR_KEYS = ('adpd', 'momentum', 'ahwa_maltin', 'imperium_europa', 'independent')


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL, headers={'User-Agent': 'political-playground-malta-builder/1.0'}
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values.get(key, 0.0) for key in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Malta district bloc profile has no mapped votes')
    rounded = {key: round(max(0.0, values.get(key, 0.0)) / total, 4) for key in BLOC_IDS}
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        raise RuntimeError(f'Malta district bloc profile is not positive: {rounded}')
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def bloc_profile(division: dict) -> dict[str, float]:
    votes = division['votes']
    family = {
        'labour': votes['labour'],
        'nationalist': votes['nationalist'],
        'minor': sum(votes.get(key, 0) for key in MINOR_KEYS),
    }
    values = {key: 0.0 for key in BLOC_IDS}
    for name, count in family.items():
        for bloc, weight in BLOC_MATRIX[name].items():
            values[bloc] += count * weight
    for bloc, shift in GEOGRAPHIC_SHIFTS.get(division['id'], {}).items():
        values[bloc] += sum(family.values()) * shift
    return normalize_blocs(values)


def path_and_label(geom, min_area: float = 0.12) -> tuple[str, list[float]]:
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
    # Negate latitude so north is at the top of the SVG canvas.
    offset_y = (height - projected_height * scale) / 2 + max_lat * scale

    def project(lon, lat, z=None):
        return lon * lon_scale * scale + offset_x, -lat * scale + offset_y

    return project


def build_entry() -> dict:
    reference = json.loads(REFERENCE_PATH.read_text())
    countries = json.loads(COUNTRIES_PATH.read_text())
    known_blocs = [bloc['id'] for bloc in countries['MALTA']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Malta bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')

    divisions = reference['divisions']
    if len(divisions) != 13:
        raise RuntimeError(f'Reference must contain 13 divisions, found {len(divisions)}')
    if sum(division['electorate'] for division in divisions) != ELECTORATE_2026:
        raise RuntimeError('2026 registered voters must total 356,832')
    for family, expected in RATIONALE_2026.items():
        if family == 'minor':
            actual = sum(
                sum(division['votes'].get(key, 0) for key in MINOR_KEYS)
                for division in divisions
            )
        else:
            actual = sum(division['votes'][family] for division in divisions)
        if actual != expected:
            raise RuntimeError(f'2026 {family} first-count total {actual} != {expected}')
    assigned_councils: set[str] = set()
    for division in divisions:
        for council in division['localCouncils']:
            if council in assigned_councils:
                raise RuntimeError(f'Local council {council} assigned more than once')
            assigned_councils.add(council)
    if len(assigned_councils) != 68:
        raise RuntimeError(f'Expected 68 local councils, found {len(assigned_councils)}')

    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text())
    council_geoms = {}
    for feature in raw['features']:
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if name in council_geoms:
            raise RuntimeError(f'Duplicate geoBoundaries council {name}')
        council_geoms[name] = geom
    if set(council_geoms) != assigned_councils:
        missing = sorted(assigned_councils - set(council_geoms))
        extra = sorted(set(council_geoms) - assigned_councils)
        raise RuntimeError(f'Local council geometry coverage mismatch: missing={missing}, extra={extra}')

    dissolved = {}
    for division in divisions:
        merged = unary_union([council_geoms[name] for name in division['localCouncils']])
        if not merged.is_valid:
            merged = merged.buffer(0)
        dissolved[division['id']] = merged

    project = fit_projection(list(dissolved.values()))
    projected = {
        division_id: shapely_transform(project, geom).simplify(0.45, preserve_topology=True)
        for division_id, geom in dissolved.items()
    }

    districts = []
    groups = []
    for division in divisions:
        district_id = division['id']
        path, label = path_and_label(projected[district_id], 0.12)
        districts.append({
            'id': district_id,
            'name': division['name'],
            'weight': division['electorate'],
            'blocs': bloc_profile(division),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': division['name'],
            'districtIds': [district_id],
            'seats': SEATS_PER_DIVISION,
            'allocation': 'droop-largest-remainder',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries MLT ADM1 (68 local councils, 2022, d-maps.com); '
                'Electoral Commission of Malta 13 electoral divisions (Government Gazette '
                'notice 22 July 2025), 30 May 2026 registered voters and first-count votes; '
                'Constitution of Malta arts 52, 52A, 56; General Elections Act (Cap. 354) '
                'arts 17-18 and Thirteenth Schedule'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/MLT/ADM1/',
            'license': (
                'Public Domain (geoBoundaries MLT ADM1 metadata, d-maps.com; '
                'geoBoundaries project data CC BY 4.0); official Maltese legal and '
                'electoral tables (Electoral Commission of Malta, legislation.mt)'
            ),
            'note': (
                '13 electoral divisions returning 5 members each (65 statutory seats; '
                'Constitution art. 56, General Elections Act art. 17). Geometry dissolves '
                '68 geoBoundaries local councils into the 13 divisions from the Electoral '
                'Commission locality list; five councils split between divisions in law '
                '(Birkirkara, Fgura, Marsaskala, Naxxar, Pietà) are each assigned whole to '
                'their majority division, so boundaries are an administrative approximation, '
                'not official electoral polygons. Weights are official registered voters at '
                'the 30 May 2026 election (total 356,832). Local bloc mixes are a documented '
                'heuristic mapping of the official 2026 first-count division votes (Labour '
                '158,444; Nationalist 136,723; 10,869 minor/independent nationally) onto the '
                'five game blocs. Seat allocation is a party-level proxy for STV: each '
                'division elects 5 seats by Droop quota largest remainder from first '
                'preferences. Exact STV preference transfers, multiple candidates per '
                'party, casual elections, Article 52 proportionality top-up seats (2 in '
                '2026; no fixed 4-seat cap in the constitutional text) and Article 52A '
                'gender corrective seats (up to 12, activated in 2022 and 2026, total '
                'House 79) are not modelled; the modelled chamber stays at the statutory '
                '65 seats with 33 for a majority.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'House of Representatives — party-level STV approximation',
                'description': (
                    'Malta’s House of Representatives has 65 statutory seats: 13 electoral '
                    'divisions returning five members each, elected by single transferable '
                    'vote (Droop quota) under Constitution article 56 and General Elections '
                    'Act articles 17–18. This mode is a party-level approximation: each '
                    'division’s five seats are allocated by Droop quota and largest '
                    'remainder from first-preference shares. Preference transfers, '
                    'candidate-level ranking, casual elections, the Article 52 '
                    'proportionality top-up (two seats in 2026) and the Article 52A gender '
                    'corrective mechanism (up to 12 seats, used in 2022 and 2026) are not '
                    'modelled, so the chamber remains at 65 seats and 33 form a majority.'
                ),
                'summary': '65 seats · 13 divisions × 5 · party-level STV approximation · 33 majority',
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
    data['countries']['MALTA'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    tmp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated MALTA: {len(entry["districts"])} districts, '
        f'{len(entry["groups"])} groups, {total_seats} seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 13 and len(entry['groups']) == 13 and total_seats == 65
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(group['allocation'] == 'droop-largest-remainder' for group in entry['groups'])
    assert all(group['seats'] == 5 for group in entry['groups'])
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])


if __name__ == '__main__':
    main()
