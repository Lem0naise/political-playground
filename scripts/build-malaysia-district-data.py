#!/usr/bin/env python3
"""Build the MALAYSIA Dewan Rakyat FPTP map in src/data/districts.json.

System (checked 27 December 2026):
  - Federal Constitution of Malaysia (reprint as at 30 November 2025),
    Article 46: 222 elected members of the Dewan Rakyat (209 from the 13
    states and 13 from the three Federal Territories); Article 116: one
    member per federal constituency. The 222 seats by state/territory are:
    Perlis 3, Kedah 15, Kelantan 14, Terengganu 8, Penang 13, Perak 24,
    Pahang 14, Selangor 22, Kuala Lumpur 11, Putrajaya 1, Negeri Sembilan 8,
    Melaka 6, Johor 26, Labuan 1, Sabah 25, Sarawak 31.
  - Elections are first-past-the-post in 222 single-member federal
    constituencies (Election Act 1958; Constitution Part VIII, Arts 113-120).
    A simple majority of 222 is 112 seats. There is no second round, no
    nationwide party-list tier and no legal party threshold. The Yang
    di-Pertuan Agong is elected by the Conference of Rulers and the Prime
    Minister is appointed from the Dewan Rakyat, so there is no standalone
    presidential election.
  - The 15th general election (GE15) was held on 19 November 2022 (Padang
    Serai polled on 7 December 2022). As of 27 December 2026 no 16th general
    election had been held.

Geometry source:
  - Department of Statistics Malaysia (DOSM) open data repository,
    datasets/geodata/electoral_0_parlimen.geojson: 222 electoral parliamentary
    constituency polygons (P.001-P.222), 13 states and 3 federal territories,
    licensed under the Department of Statistics Malaysia Open Data License.
    Cached under /tmp/opencode/geo/malaysia/ and not committed.
  - mapKind is "official": the source is DOSM's electoral parliamentary
    constituency layer, not a state-level administrative approximation. The
    two invalid Sabah multipolygons in the source are repaired with buffer(0)
    before display projection and simplification.
  - Projected equirectangular at Malaysia's mid-latitude (longitude scaled by
    cos(latitude), north up), fitted into the shared 1000x700 SVG viewBox.
    Paths are simplified adaptively in SVG units and tiny offshore islets are
    omitted for a compact display map.

Names, weights and local bloc profiles:
  - Read scripts/data/malaysia-2022-election.json, the committed GE15
    reference derived from Tindak Malaysia's 2022 federal parliament results
    CSV (compiled from SPR / data.gov.my) and BERNAMA / ElectionData.MY.
    Every constituency carries its official GE15 registered electorate
    (total 21,173,638), valid votes (total 15,613,980) and party/coalition
    votes grouped as BN, PH (including 74,392 MUDA votes cast under the PH
    banner in six seats), PN, GPS, GRS, Warisan and other (GTA + minor
    parties + independents, 363,607).
  - Each constituency's six game-bloc profile is derived from its own GE15
    party votes through the documented BLOC_MATRIX heuristic, with peninsular
    borneo_indigenous capped at 1% and the remainder redistributed, then
    IPF-anchored to the MALAYSIA country bloc weights in
    public/data/countries.json using electorate weights. These are curated
    game constants, not census data, official bloc membership or a forecast.

The builder replaces only countries.MALAYSIA in src/data/districts.json,
preserving every other country and top-level field byte-for-byte.

Usage: python3 scripts/build-malaysia-district-data.py [--refresh]
Dependencies: Python 3.10+, shapely.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import urllib.request
from collections import OrderedDict
from pathlib import Path
from typing import Any

from shapely.affinity import affine_transform
from shapely.geometry import MultiPolygon, Polygon, shape

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/malaysia-2022-election.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/malaysia')
CACHE.mkdir(parents=True, exist_ok=True)
GEOJSON_PATH = CACHE / 'dosm-electoral_0_parlimen.geojson'
GEOJSON_URL = (
    'https://raw.githubusercontent.com/dosm-malaysia/data-open/main/'
    'datasets/geodata/electoral_0_parlimen.geojson'
)
SOURCE_URL = (
    'https://github.com/dosm-malaysia/data-open/blob/main/'
    'datasets/geodata/electoral_0_parlimen.geojson'
)

WIDTH = 1000.0
HEIGHT = 700.0
PAD = 20.0
MIN_PART_AREA_SVG = 0.05
SIMPLIFY_MAX = 0.35
SIMPLIFY_MIN = 0.02
SIMPLIFY_AREA_COEFF = 0.045

BLOC_IDS = [
    'malay_heartland',
    'malay_urban_middle',
    'chinese_malaysian',
    'indian_malaysian',
    'borneo_indigenous',
    'urban_reformists',
]

# GE15 party/coalition vote -> six game blocs. Each row sums to 1.
# This is a documented party-vote-to-bloc heuristic, not survey data and not
# an election replay. PH includes MUDA votes cast under the PH banner.
BLOC_MATRIX: dict[str, dict[str, float]] = {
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
for _group, _row in BLOC_MATRIX.items():
    if abs(sum(_row.values()) - 1.0) > 1e-9:
        raise RuntimeError(f'bloc matrix row {_group} does not sum to 1')

# Canonical state/territory names: these are the district `region` values and
# the scope names used by GPS (Sarawak), GRS (Sabah) and Warisan (Sabah/Labuan).
STATE_ORDER = [
    'Perlis', 'Kedah', 'Kelantan', 'Terengganu', 'Penang', 'Perak', 'Pahang',
    'Selangor', 'Kuala Lumpur', 'Putrajaya', 'Negeri Sembilan', 'Melaka',
    'Johor', 'Labuan', 'Sabah', 'Sarawak',
]
STATE_SLUG = {
    'Perlis': 'perlis',
    'Kedah': 'kedah',
    'Kelantan': 'kelantan',
    'Terengganu': 'terengganu',
    'Penang': 'penang',
    'Perak': 'perak',
    'Pahang': 'pahang',
    'Selangor': 'selangor',
    'Kuala Lumpur': 'kuala-lumpur',
    'Putrajaya': 'putrajaya',
    'Negeri Sembilan': 'negeri-sembilan',
    'Melaka': 'melaka',
    'Johor': 'johor',
    'Labuan': 'labuan',
    'Sabah': 'sabah',
    'Sarawak': 'sarawak',
}
EXPECTED_STATE_SEATS = {
    'Perlis': 3,
    'Kedah': 15,
    'Kelantan': 14,
    'Terengganu': 8,
    'Penang': 13,
    'Perak': 24,
    'Pahang': 14,
    'Selangor': 22,
    'Kuala Lumpur': 11,
    'Putrajaya': 1,
    'Negeri Sembilan': 8,
    'Melaka': 6,
    'Johor': 26,
    'Labuan': 1,
    'Sabah': 25,
    'Sarawak': 31,
}
# DOSM / Tindak source state labels -> canonical region names.
DOSM_STATE_TO_CANONICAL = {
    'Perlis': 'Perlis',
    'Kedah': 'Kedah',
    'Kelantan': 'Kelantan',
    'Terengganu': 'Terengganu',
    'Pulau Pinang': 'Penang',
    'Perak': 'Perak',
    'Pahang': 'Pahang',
    'Selangor': 'Selangor',
    'W.P. Kuala Lumpur': 'Kuala Lumpur',
    'W.P. Putrajaya': 'Putrajaya',
    'Negeri Sembilan': 'Negeri Sembilan',
    'Melaka': 'Melaka',
    'Johor': 'Johor',
    'W.P. Labuan': 'Labuan',
    'Sabah': 'Sabah',
    'Sarawak': 'Sarawak',
}
BORNEO_REGIONS = {'Labuan', 'Sabah', 'Sarawak'}
PENINSULAR_BORNEO_CAP = 0.01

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
EXPECTED_GE15_SEATS = {
    'bn': 30,
    'ph': 82,
    'pn': 74,
    'gps': 23,
    'grs': 6,
    'warisan': 3,
    'other': 4,
}
VOTE_GROUPS = ['bn', 'ph', 'pn', 'gps', 'grs', 'warisan', 'other']
IPF_ITERATIONS = 60
PROFILE_DECIMALS = 5


def slug(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def fetch_cached(refresh: bool = False) -> None:
    if GEOJSON_PATH.exists() and not refresh:
        return
    print(f'Downloading {GEOJSON_URL}')
    tmp = GEOJSON_PATH.with_suffix('.geojson.tmp')
    request = urllib.request.Request(
        GEOJSON_URL,
        headers={'User-Agent': 'political-playground-malaysia-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=180) as response, tmp.open('wb') as out:
        shutil.copyfileobj(response, out)
    tmp.replace(GEOJSON_PATH)


def load_reference() -> dict[str, Any]:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    if reference.get('sourceCsv', {}).get('rows') != 222:
        raise RuntimeError('reference sourceCsv.rows should be 222')
    if len(reference.get('sourceCsv', {}).get('sha256', '')) != 64:
        raise RuntimeError('reference sourceCsv.sha256 should be a SHA-256 hex digest')
    national = reference['national']
    if national['seats'] != 222 or national['majoritySeats'] != 112:
        raise RuntimeError('reference national seats must be 222 with 112 majority')
    if national['registeredVoters'] != EXPECTED_ELECTORATE:
        raise RuntimeError('reference registered voters must be 21,173,638')
    if national['validVotes'] != EXPECTED_VALID_VOTES:
        raise RuntimeError('reference valid votes must be 15,613,980')
    for group, expected in EXPECTED_NATIONAL_VOTES.items():
        if national['votes'][group] != expected:
            raise RuntimeError(f'{group}: national votes {national["votes"][group]} != {expected}')

    states = reference['states']
    if len(states) != 16:
        raise RuntimeError(f'expected 16 states/federal territories, found {len(states)}')
    if [state['name'] for state in states] != STATE_ORDER:
        raise RuntimeError('reference state order/names do not match the canonical 16 units')
    for state in states:
        if state['seats'] != EXPECTED_STATE_SEATS[state['name']]:
            raise RuntimeError(
                f'{state["name"]}: seats {state["seats"]} != {EXPECTED_STATE_SEATS[state["name"]]}'
            )
        if state['id'] != STATE_SLUG[state['name']]:
            raise RuntimeError(f'{state["name"]}: unexpected slug {state["id"]}')
        if sum(state['votes'].values()) != state['validVotes']:
            raise RuntimeError(f'{state["name"]}: party votes do not sum to valid votes')
    if sum(state['seats'] for state in states) != 222:
        raise RuntimeError('state seat apportionment does not total 222')
    if sum(state['electorate'] for state in states) != EXPECTED_ELECTORATE:
        raise RuntimeError('state electorates do not total 21,173,638')
    if sum(state['validVotes'] for state in states) != EXPECTED_VALID_VOTES:
        raise RuntimeError('state valid votes do not total 15,613,980')
    for group, expected in EXPECTED_NATIONAL_VOTES.items():
        actual = sum(state['votes'][group] for state in states)
        if actual != expected:
            raise RuntimeError(f'{group}: state vote total {actual} != {expected}')
    for group, expected in EXPECTED_GE15_SEATS.items():
        actual = sum(state['seatsWon'][group] for state in states)
        if actual != expected:
            raise RuntimeError(f'{group}: GE15 seat total {actual} != {expected}')

    constituencies = reference['constituencies']
    if len(constituencies) != 222:
        raise RuntimeError(f'expected 222 constituencies, found {len(constituencies)}')
    codes = [row['code'] for row in constituencies]
    if len(set(codes)) != 222 or codes != [f'P.{i:03d}' for i in range(1, 223)]:
        raise RuntimeError('constituency codes must be unique and ordered P.001-P.222')
    if len({row['name'] for row in constituencies}) != 222:
        raise RuntimeError('constituency names must be unique')
    state_by_name = {state['name']: state for state in states}
    seat_counts = {name: 0 for name in STATE_ORDER}
    state_votes = {name: {group: 0 for group in VOTE_GROUPS} for name in STATE_ORDER}
    state_electorate = {name: 0 for name in STATE_ORDER}
    state_valid = {name: 0 for name in STATE_ORDER}
    state_won = {name: {group: 0 for group in VOTE_GROUPS} for name in STATE_ORDER}
    for row in constituencies:
        state_name = row['state']
        if state_name not in state_by_name:
            raise RuntimeError(f'{row["code"]}: unknown state {state_name}')
        if set(row['votes']) != set(VOTE_GROUPS):
            raise RuntimeError(f'{row["code"]}: unexpected vote groups {sorted(row["votes"])}')
        if any(not isinstance(value, int) or value < 0 for value in row['votes'].values()):
            raise RuntimeError(f'{row["code"]}: invalid vote count')
        if sum(row['votes'].values()) != row['validVotes']:
            raise RuntimeError(f'{row["code"]}: party votes do not sum to valid votes')
        winner = row.get('winningParty', '')
        if not isinstance(winner, str) or not winner:
            raise RuntimeError(f'{row["code"]}: missing winningParty')
        if winner.startswith('PH') or winner == 'MUDA':
            winner_group = 'ph'
        elif winner.startswith('PN'):
            winner_group = 'pn'
        elif winner.startswith('BN'):
            winner_group = 'bn'
        elif winner.startswith('GPS'):
            winner_group = 'gps'
        elif winner.startswith('GRS'):
            winner_group = 'grs'
        elif winner == 'WARISAN':
            winner_group = 'warisan'
        else:
            winner_group = 'other'
        seat_counts[state_name] += 1
        state_electorate[state_name] += row['electorate']
        state_valid[state_name] += row['validVotes']
        state_won[state_name][winner_group] += 1
        for group in VOTE_GROUPS:
            state_votes[state_name][group] += row['votes'][group]
    for state_name in STATE_ORDER:
        state = state_by_name[state_name]
        if seat_counts[state_name] != state['seats']:
            raise RuntimeError(f'{state_name}: constituency count does not match seats')
        if state_electorate[state_name] != state['electorate']:
            raise RuntimeError(f'{state_name}: constituency electorates do not sum to state total')
        if state_valid[state_name] != state['validVotes']:
            raise RuntimeError(f'{state_name}: constituency valid votes do not sum to state total')
        if state_votes[state_name] != state['votes']:
            raise RuntimeError(f'{state_name}: constituency votes do not sum to state summary')
        if state_won[state_name] != state['seatsWon']:
            raise RuntimeError(f'{state_name}: constituency winners do not match state seatsWon')
    return reference


def raw_bloc_profile(votes: dict[str, int], state: str) -> list[float]:
    values = {bloc: 0.0 for bloc in BLOC_IDS}
    for group, count in votes.items():
        if count <= 0:
            continue
        row = BLOC_MATRIX[group]
        for bloc in BLOC_IDS:
            values[bloc] += count * row[bloc]
    total = sum(values.values())
    if total <= 0:
        raise RuntimeError('constituency has no mapped votes')
    if state not in BORNEO_REGIONS:
        cap = PENINSULAR_BORNEO_CAP * total
        if values['borneo_indigenous'] > cap:
            excess = values['borneo_indigenous'] - cap
            values['borneo_indigenous'] = cap
            other_total = total - cap
            for bloc in BLOC_IDS:
                if bloc != 'borneo_indigenous':
                    values[bloc] += excess * values[bloc] / other_total
    total = sum(values.values())
    return [values[bloc] / total for bloc in BLOC_IDS]


def anchored_profiles(
    constituencies: list[dict[str, Any]],
    country_blocs: list[dict[str, Any]],
) -> dict[str, OrderedDict[str, float]]:
    target_by_id = {str(bloc['id']): float(bloc['weight']) for bloc in country_blocs}
    if set(target_by_id) != set(BLOC_IDS):
        raise RuntimeError(f'MALAYSIA country blocs mismatch: {sorted(target_by_id)}')
    target = [target_by_id[bloc] for bloc in BLOC_IDS]
    if abs(sum(target) - 1.0) > 1e-9:
        raise RuntimeError('MALAYSIA country bloc weights do not sum to 1')

    weights = {row['code']: int(row['electorate']) for row in constituencies}
    total_weight = sum(weights.values())
    if total_weight != EXPECTED_ELECTORATE:
        raise RuntimeError('constituency electorates do not total 21,173,638')
    raw = {
        row['code']: raw_bloc_profile(row['votes'], row['state'])
        for row in constituencies
    }
    profiles = {code: list(values) for code, values in raw.items()}
    for _ in range(IPF_ITERATIONS):
        for index in range(len(BLOC_IDS)):
            average = sum(weights[code] * profiles[code][index] for code in profiles) / total_weight
            if average <= 0:
                raise RuntimeError(f'degenerate bloc profile for {BLOC_IDS[index]}')
            factor = target[index] / average
            for code in profiles:
                profiles[code][index] *= factor
        for code in profiles:
            row_total = sum(profiles[code])
            if row_total <= 0:
                raise RuntimeError(f'degenerate row total for {code}')
            profiles[code] = [value / row_total for value in profiles[code]]

    anchored: dict[str, OrderedDict[str, float]] = {}
    for row in constituencies:
        code = row['code']
        vector = profiles[code]
        shares = {
            BLOC_IDS[index]: round(max(vector[index], 10 ** -PROFILE_DECIMALS), PROFILE_DECIMALS)
            for index in range(len(BLOC_IDS))
        }
        residual = round(1.0 - sum(shares.values()), PROFILE_DECIMALS)
        largest = max(BLOC_IDS, key=lambda bloc: shares[bloc])
        shares[largest] = round(shares[largest] + residual, PROFILE_DECIMALS)
        if any(value <= 0 for value in shares.values()):
            raise RuntimeError(f'non-positive bloc share for {code}: {shares}')
        if abs(sum(shares.values()) - 1.0) > 2 * 10 ** -PROFILE_DECIMALS:
            raise RuntimeError(f'bloc shares do not sum to 1 for {code}: {shares}')
        anchored[code] = OrderedDict((bloc, shares[bloc]) for bloc in BLOC_IDS)
    unique = len({tuple(values.values()) for values in anchored.values()})
    if unique != len(anchored):
        raise RuntimeError(f'duplicate bloc profiles after rounding: {unique}/{len(anchored)}')
    return anchored


def sig(value: float) -> str:
    text = f'{value:.1f}'
    return text[:-2] if text.endswith('.0') else text


def ring_area(points: list[tuple[float, float]]) -> float:
    total = 0.0
    for index, (x1, y1) in enumerate(points):
        x2, y2 = points[(index + 1) % len(points)]
        total += x1 * y2 - x2 * y1
    return total / 2


def ring_path(coords: list[tuple[float, float]], positive: bool) -> str:
    points = [(round(x, 1), round(y, 1)) for x, y in coords]
    if len(points) > 1 and points[0] == points[-1]:
        points = points[:-1]
    deduped: list[tuple[float, float]] = []
    for point in points:
        if not deduped or point != deduped[-1]:
            deduped.append(point)
    if len(deduped) > 1 and deduped[0] == deduped[-1]:
        deduped = deduped[:-1]
    if len(deduped) < 3:
        return ''
    area = ring_area(deduped)
    if (area > 0) != positive:
        deduped = deduped[::-1]
    return 'M' + 'L'.join(f'{sig(x)} {sig(y)}' for x, y in deduped) + 'Z'


def build_geometry(
    reference: dict[str, Any],
) -> tuple[dict[str, tuple[str, list[float]]], int]:
    raw = json.loads(GEOJSON_PATH.read_text(encoding='utf-8'))
    features = raw.get('features')
    if not isinstance(features, list) or len(features) != 222:
        raise RuntimeError(
            f'expected 222 DOSM electoral features, found {len(features) if isinstance(features, list) else "none"}'
        )
    geoms_by_code: dict[str, Any] = {}
    state_by_code: dict[str, str] = {}
    name_by_code: dict[str, str] = {}
    repaired = 0
    for feature in features:
        props = feature.get('properties', {})
        code = str(props.get('code_parlimen', '')).strip()
        if not code:
            raise RuntimeError('DOSM feature is missing code_parlimen')
        if code in geoms_by_code:
            raise RuntimeError(f'duplicate DOSM feature {code}')
        state_raw = str(props.get('state', '')).strip()
        if state_raw not in DOSM_STATE_TO_CANONICAL:
            raise RuntimeError(f'{code}: unexpected DOSM state {state_raw!r}')
        parlimen = str(props.get('parlimen', '')).strip()
        if parlimen.startswith(code):
            parlimen = parlimen[len(code):].strip()
        if not parlimen:
            raise RuntimeError(f'{code}: DOSM feature is missing parlimen name')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            repaired += 1
            geom = geom.buffer(0)
        if geom.is_empty or not geom.is_valid:
            raise RuntimeError(f'{code}: geometry is empty or invalid after repair')
        geoms_by_code[code] = geom
        state_by_code[code] = DOSM_STATE_TO_CANONICAL[state_raw]
        name_by_code[code] = parlimen

    expected_codes = {row['code'] for row in reference['constituencies']}
    if set(geoms_by_code) != expected_codes:
        missing = sorted(expected_codes - set(geoms_by_code))
        extra = sorted(set(geoms_by_code) - expected_codes)
        raise RuntimeError(f'DOSM geometry coverage mismatch: missing={missing[:5]}, extra={extra[:5]}')

    min_lon = min(geom.bounds[0] for geom in geoms_by_code.values())
    max_lon = max(geom.bounds[2] for geom in geoms_by_code.values())
    min_lat = min(geom.bounds[1] for geom in geoms_by_code.values())
    max_lat = max(geom.bounds[3] for geom in geoms_by_code.values())
    lon_scale = math.cos(math.radians((min_lat + max_lat) / 2))
    projected_width = (max_lon - min_lon) * lon_scale
    projected_height = max_lat - min_lat
    scale = min(
        (WIDTH - 2 * PAD) / projected_width,
        (HEIGHT - 2 * PAD) / projected_height,
    )
    offset_x = (WIDTH - projected_width * scale) / 2 - min_lon * lon_scale * scale
    offset_y = (HEIGHT - projected_height * scale) / 2 + max_lat * scale

    transform_matrix = [lon_scale * scale, 0.0, 0.0, -scale, offset_x, offset_y]

    result: dict[str, tuple[str, list[float]]] = {}
    for row in reference['constituencies']:
        code = row['code']
        if state_by_code[code] != row['state']:
            raise RuntimeError(
                f'{code}: DOSM state {state_by_code[code]!r} != reference state {row["state"]!r}'
            )
        if name_by_code[code].lower() != row['name'].lower():
            raise RuntimeError(
                f'{code}: DOSM name {name_by_code[code]!r} != reference name {row["name"]!r}'
            )
        projected = affine_transform(geoms_by_code[code], transform_matrix)
        if projected.is_empty:
            raise RuntimeError(f'{code}: projected geometry is empty')
        area = projected.area
        tolerance = min(
            SIMPLIFY_MAX,
            max(SIMPLIFY_MIN, SIMPLIFY_AREA_COEFF * math.sqrt(area)),
        )
        simplified = projected.simplify(tolerance, preserve_topology=True)
        if simplified.is_empty or simplified.geom_type not in {'Polygon', 'MultiPolygon'}:
            simplified = projected
        parts = list(simplified.geoms) if isinstance(simplified, MultiPolygon) else [simplified]
        kept = [
            part for part in parts
            if isinstance(part, Polygon) and not part.is_empty and part.area >= MIN_PART_AREA_SVG
        ]
        if not kept:
            raw_parts = list(projected.geoms) if isinstance(projected, MultiPolygon) else [projected]
            kept = [max(raw_parts, key=lambda part: part.area)]
        pieces: list[str] = []
        for part in kept:
            exterior = ring_path(list(part.exterior.coords), True)
            if not exterior:
                continue
            pieces.append(exterior)
            for interior in part.interiors:
                hole = ring_path(list(interior.coords), False)
                if hole:
                    pieces.append(hole)
        if not pieces:
            raise RuntimeError(f'{code}: geometry disappeared during path generation')
        path = ''.join(pieces)
        largest = max(kept, key=lambda part: part.area)
        anchor = largest.representative_point()
        if not (0 <= anchor.x <= WIDTH and 0 <= anchor.y <= HEIGHT):
            raise RuntimeError(f'{code}: label anchor outside canvas: {anchor.x}, {anchor.y}')
        if not (path.startswith('M') and path.endswith('Z')):
            raise RuntimeError(f'{code}: generated path is malformed')
        result[code] = (path, [round(anchor.x, 1), round(anchor.y, 1)])
    return result, repaired


def splice_country(text: str, country: str, value: dict[str, Any]) -> str:
    """Replace countries.<country> in raw JSON text, preserving all else."""
    value_text = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
    marker = '"countries":{'
    start = text.find(marker)
    if start < 0:
        raise RuntimeError('districts.json has no "countries" object')
    object_start = start + len(marker) - 1
    key_token = json.dumps(country) + ':'
    pos = text.find(key_token, object_start + 1)
    if pos >= 0:
        value_start = pos + len(key_token)
        decoder = json.JSONDecoder()
        try:
            existing, end = decoder.raw_decode(text, value_start)
        except json.JSONDecodeError as error:
            raise RuntimeError(f'could not decode existing {country} value: {error}') from error
        if not isinstance(existing, dict) or 'districts' not in existing:
            raise RuntimeError(f'matched {country} key that is not a district config')
        return text[:value_start] + value_text + text[end:]
    insertion = f'{key_token}{value_text}'
    if text[object_start + 1:object_start + 2] == '}':
        return text[:object_start + 1] + insertion + text[object_start + 1:]
    return text[:object_start + 1] + insertion + ',' + text[object_start + 1:]


def build_entry(reference: dict[str, Any]) -> tuple[dict[str, Any], int]:
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    country = countries.get('MALAYSIA')
    if not isinstance(country, dict):
        raise RuntimeError('public/data/countries.json has no MALAYSIA entry')
    country_blocs = country.get('blocs')
    if not isinstance(country_blocs, list) or len(country_blocs) != len(BLOC_IDS):
        raise RuntimeError('MALAYSIA must define six voter blocs')
    profiles = anchored_profiles(reference['constituencies'], country_blocs)
    geometry, repaired = build_geometry(reference)

    districts = []
    for row in reference['constituencies']:
        code = row['code']
        district_id = f'{code.lower().replace(".", "")}-{slug(row["name"])}'
        path, label = geometry[code]
        districts.append({
            'id': district_id,
            'name': row['name'],
            'weight': int(row['electorate']),
            'nation': 'Malaysia',
            'region': row['state'],
            'blocs': dict(profiles[code]),
            'path': path,
            'label': label,
        })

    groups = []
    for state_name in STATE_ORDER:
        members = [district['id'] for district in districts if district['region'] == state_name]
        if len(members) != EXPECTED_STATE_SEATS[state_name]:
            raise RuntimeError(
                f'{state_name}: expected {EXPECTED_STATE_SEATS[state_name]} districts, found {len(members)}'
            )
        groups.append({
            'id': STATE_SLUG[state_name],
            'name': state_name,
            'districtIds': members,
            'seats': len(members),
        })

    source_note = (
        '222 single-member federal constituencies (13 states and 3 federal territories) elected by '
        'first past the post; 112 seats form a majority. Geometry is the Department of Statistics '
        'Malaysia (DOSM) open data electoral_0_parlimen.geojson layer (222 parliamentary '
        'constituencies, mapKind official), projected north-up into 1000x700 and simplified for '
        'display'
        + (f'; {repaired} invalid Sabah multipolygons in the source were repaired with buffer(0)' if repaired else '')
        + '. Weights are official GE15 registered electorates by constituency (21,173,638 total). '
        'Local six-bloc profiles are derived from GE15 constituency party votes (valid votes '
        '15,613,980: PH incl. 74,392 MUDA votes in six seats 5,931,856; PN 4,719,665; BN 3,459,988; '
        'GPS 662,601; GRS 194,652; Warisan 281,611; other 363,607) through a documented heuristic '
        'matrix, with peninsular borneo_indigenous capped at 1%, then IPF-anchored to the country '
        'bloc mix; they are curated game constants, not census data or a forecast. Source snapshot: '
        'scripts/data/malaysia-2022-election.json (Tindak Malaysia HISTORICAL-ELECTION-RESULTS '
        '2022 federal parliament results CSV compiled from SPR / data.gov.my; BERNAMA and '
        'ElectionData.MY corroboration). No 16th general election had been held as of 27 December 2026.'
    )
    if len(source_note) > 1800:
        raise RuntimeError('source note is unexpectedly long')

    entry = {
        'mapKind': 'official',
        'modes': ['district-fptp', 'national-pr'],
        'unitWords': {
            'district': {
                'one': 'federal constituency',
                'many': 'federal constituencies',
                'label': 'Federal constituencies',
            },
            'region': {
                'one': 'state or federal territory',
                'many': 'states and federal territories',
                'label': 'States and federal territories',
            },
        },
        'modeInfo': {
            'district-fptp': {
                'label': 'Dewan Rakyat first past the post',
                'description': (
                    'Malaysia elects all 222 members of the Dewan Rakyat by first past the post in '
                    'single-member federal constituencies: the candidate with the most votes in each '
                    'constituency wins its seat, and 112 seats form a majority. There is no second '
                    'round, no party-list tier and no legal party threshold. GPS contests Sarawak '
                    'only, GRS contests Sabah only, and Warisan contests Sabah and Labuan. The Yang '
                    'di-Pertuan Agong is elected by the Conference of Rulers and the Prime Minister '
                    'is drawn from the Dewan Rakyat, so there is no standalone presidential election.'
                ),
                'summary': '222 federal constituencies · 222 seats · 112 for a majority',
            },
        },
        'source': {
            'source': (
                'Department of Statistics Malaysia (DOSM) open data electoral parliamentary '
                'constituency boundaries (electoral_0_parlimen.geojson, 222 constituencies); '
                'Election Commission of Malaysia GE15 (19 Nov 2022, Padang Serai 7 Dec 2022) '
                'results compiled by Tindak Malaysia (HISTORICAL-ELECTION-RESULTS) and '
                'BERNAMA/ElectionData.MY'
            ),
            'url': SOURCE_URL,
            'license': (
                'Department of Statistics Malaysia Open Data License (DOSM electoral_0_parlimen '
                'geometry); Tindak Malaysia HISTORICAL-ELECTION-RESULTS and official Malaysian '
                'election tables used as reference data'
            ),
            'note': source_note,
        },
        'districts': districts,
        'groups': groups,
    }
    return entry, repaired


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true', help='re-download the cached DOSM geometry')
    args = parser.parse_args()

    reference = load_reference()
    fetch_cached(args.refresh)
    entry, repaired = build_entry(reference)

    original = DISTRICTS_PATH.read_text(encoding='utf-8')
    updated = splice_country(original, 'MALAYSIA', entry)
    parsed = json.loads(updated)
    if len(parsed['countries']['MALAYSIA']['districts']) != 222:
        raise RuntimeError('merged districts.json failed sanity check')
    original_parsed = json.loads(original)
    if set(parsed['countries']) != set(original_parsed['countries']):
        raise RuntimeError('merge touched unexpected country keys')
    for key in original_parsed['countries']:
        if key != 'MALAYSIA' and parsed['countries'][key] != original_parsed['countries'][key]:
            raise RuntimeError(f'merge altered {key}')
    for key in original_parsed:
        if key != 'countries' and parsed[key] != original_parsed[key]:
            raise RuntimeError(f'merge altered top-level field {key}')

    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(updated, encoding='utf-8')
    tmp_path.replace(DISTRICTS_PATH)

    districts = entry['districts']
    total_chars = sum(len(district['path']) for district in districts)
    total_seats = sum(group['seats'] for group in entry['groups'])
    total_weight = sum(district['weight'] for district in districts)
    print(
        f'Updated MALAYSIA: {len(districts)} federal constituencies, '
        f'{len(entry["groups"])} state/territory groups, {total_seats} seats, '
        f'{total_chars:,} path chars, {total_weight:,} electors'
        + (f', {repaired} source polygons repaired' if repaired else '')
    )
    assert len(districts) == 222
    assert len(entry['groups']) == 16
    assert total_seats == 222
    assert entry['modes'] == ['district-fptp', 'national-pr']
    assert entry['mapKind'] == 'official'
    assert all('allocation' not in group for group in entry['groups'])
    assert all(abs(sum(d['blocs'].values()) - 1) < 1e-9 for d in districts)
    assert all(all(value > 0 for value in d['blocs'].values()) for d in districts)
    assert len({tuple(d['blocs'].values()) for d in districts}) == 222
    assert total_weight == EXPECTED_ELECTORATE
    weighted_mix = {
        bloc: sum(d['weight'] * d['blocs'][bloc] for d in districts) / total_weight
        for bloc in BLOC_IDS
    }
    target_mix = {
        bloc['id']: float(bloc['weight'])
        for bloc in json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))['MALAYSIA']['blocs']
    }
    for bloc in BLOC_IDS:
        assert abs(weighted_mix[bloc] - target_mix[bloc]) < 1e-4, (bloc, weighted_mix[bloc], target_mix[bloc])
    peninsular_max = max(
        d['blocs']['borneo_indigenous'] for d in districts if d['region'] not in BORNEO_REGIONS
    )
    assert peninsular_max <= 0.0105, f'peninsular borneo share too high: {peninsular_max}'


if __name__ == '__main__':
    main()
