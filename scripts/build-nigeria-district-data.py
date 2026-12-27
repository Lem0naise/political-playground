#!/usr/bin/env python3
"""Build the Nigeria state map layer in src/data/districts.json.

Nigeria elects its President in a single nationwide constituency using the
qualified-plurality rule in section 134 of the 1999 Constitution (as amended):
the candidate with the highest number of votes cast must also have at least
one-quarter (25%) of the votes cast in at least two-thirds of the 36 states
and the Federal Capital Territory (FCT), Abuja. The Supreme Court (Obi v INEC,
26 October 2023) and INEC's 2026 Regulations & Guidelines treat the FCT as a
State for this computation, so the spread is measured over 37 state-equivalent
units: two-thirds of 37 is 24.67, i.e. at least 25 units.

This script adds a map-only presidential projection layer for the 36 states and
the FCT. The geometry is the geoBoundaries NGA ADM1 simplified layer (GRID3,
2022, CC BY 4.0), projected north-up with an equirectangular projection and
fitted to the shared 1000 x 700 SVG canvas. Weights are official INEC 2023
general-election registered voters by state (total 93,469,008). Local bloc
profiles are curated game constants derived from each state's 2023
presidential votes for the four major parties (APC, PDP, LP, NNPP), mapped to
the five Nigeria blocs in public/data/countries.json by the documented
party-to-bloc heuristic in scripts/data/nigeria-2023.json. They are not survey
data or a demographic census.

No parliamentary district mode is offered for Nigeria, so `modes` is
['national-pr'] and `groups` is empty: the state polygons serve presidential
projection, map, reveal and results only.

Usage: python3 scripts/build-nigeria-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/nigeria-2023.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/nigeria')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'nga-adm1-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/NGA/ADM1/geoBoundaries-NGA-ADM1_simplified.geojson'
)
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/NGA/ADM1/'

EXPECTED_UNITS = 37
EXPECTED_REGISTERED_VOTERS = 93_469_008


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(votes: dict[str, int], party_to_blocs: dict[str, dict[str, float]], bloc_ids: list[str]) -> dict[str, float]:
    total = sum(float(votes[party]) for party in ('APC', 'PDP', 'LP', 'NNPP'))
    if total <= 0:
        raise RuntimeError('State has no positive 2023 major-party votes')
    raw = {bloc: 0.0 for bloc in bloc_ids}
    for party in ('APC', 'PDP', 'LP', 'NNPP'):
        share = float(votes[party]) / total
        mapping = party_to_blocs[party]
        if set(mapping) != set(bloc_ids):
            raise RuntimeError(f'Unexpected bloc keys for {party}: {sorted(mapping)}')
        if abs(sum(mapping.values()) - 1.0) > 1e-9:
            raise RuntimeError(f'{party} party-to-bloc weights must sum to 1')
        for bloc in bloc_ids:
            raw[bloc] += share * mapping[bloc]
    grand = sum(raw.values())
    rounded = {bloc: round(raw[bloc] / grand, 4) for bloc in bloc_ids}
    rounded[bloc_ids[-1]] = round(1 - sum(rounded[bloc] for bloc in bloc_ids[:-1]), 4)
    if any(value <= 0 or value >= 1 for value in rounded.values()):
        raise RuntimeError(f'Invalid normalized bloc profile: {rounded}')
    return rounded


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
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    bloc_ids = reference['blocs']
    known_blocs = [bloc['id'] for bloc in countries['NIGERIA']['blocs']]
    if known_blocs != bloc_ids:
        raise RuntimeError(f'Bloc mismatch: reference {bloc_ids}, countries {known_blocs}')

    states = reference['states']
    if len(states) != EXPECTED_UNITS:
        raise RuntimeError(f'Expected {EXPECTED_UNITS} state units, found {len(states)}')
    ids = [state['id'] for state in states]
    if len(set(ids)) != EXPECTED_UNITS:
        raise RuntimeError('Duplicate state ids in reference')
    registered_total = sum(state['registeredVoters'] for state in states)
    if registered_total != EXPECTED_REGISTERED_VOTERS or registered_total != reference['national']['registeredVoters']:
        raise RuntimeError(f'Registered voter total mismatch: {registered_total}')
    major_votes = {party: sum(state['votes2023'][party] for state in states)
                   for party in ('APC', 'PDP', 'LP', 'NNPP')}
    if major_votes != reference['national']['majorPartyVotes2023']:
        raise RuntimeError(f'Major-party vote totals mismatch: {major_votes}')

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms = {}
    for feature in raw['features']:
        geo_name = feature['properties']['shapeName']
        match = next((state for state in states if state['geoName'] == geo_name), None)
        if match is None:
            raise RuntimeError(f'Unexpected geoBoundaries NGA ADM1 feature {geo_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[match['id']] = geom
    if set(raw_geoms) != set(ids) or len(raw['features']) != EXPECTED_UNITS:
        missing = sorted(set(ids) - set(raw_geoms))
        raise RuntimeError(f'geoBoundaries coverage mismatch: missing {missing}')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        state_id: shapely_transform(equirect, geom)
        for state_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 22)
    layout = {
        state_id: shapely_transform(fit, geom).simplify(0.18, preserve_topology=True)
        for state_id, geom in projected.items()
    }

    districts = []
    for state in sorted(states, key=lambda item: item['name']):
        geom = layout[state['id']]
        path, label = path_and_label(geom)
        if not 0 <= label[0] <= 1000 or not 0 <= label[1] <= 700:
            raise RuntimeError(f'Label outside canvas for {state["id"]}: {label}')
        districts.append({
            'id': state['id'],
            'name': state['name'],
            'nation': 'Nigeria',
            'region': state['zone'],
            'weight': state['registeredVoters'],
            'blocs': normalize_blocs(state['votes2023'], reference['partyToBlocs'], bloc_ids),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'state',
            'many': 'states',
        },
        'presidentialSpread': {
            'thresholdPercent': 25,
            'minRegions': 25,
            'nationalRule': 'highest',
            'scopeLabel': 'state and FCT units',
        },
        'source': {
            'source': (
                '36 states and the Federal Capital Territory from geoBoundaries NGA ADM1 '
                '(GRID3, 2022); INEC 2023 general-election registered voters by state; '
                'INEC 2023 presidential results by state for local bloc profiles'
            ),
            'url': META_URL,
            'license': 'GeoBoundaries NGA ADM1 (GRID3): Creative Commons Attribution 4.0 International',
            'note': (
                'Administrative state boundaries, not official electoral-district geometry: Nigerian '
                'presidential elections are one nationwide contest and the 36 states plus the FCT (Abuja) '
                'are a 37-unit local projection/map layer under section 134 of the 1999 Constitution. '
                'The FCT is counted as a state-equivalent unit: at least 25% in at least 25 of 37 units '
                '(two-thirds of 37, rounded up) satisfies the spread test, following the Supreme Court '
                'decision of 26 October 2023 and INEC 2026 guidance. Weights are official INEC 2023 '
                'registered voters (93,469,008 total). Local bloc profiles are curated game constants '
                'derived from each state’s 2023 presidential votes for APC, PDP, LP and NNPP through a '
                'documented party-to-bloc heuristic; minor-party votes are not itemised by state and are '
                'excluded before normalisation. They are not survey data, a census tally or a replay of '
                'the 2023 result. No parliamentary district mode is offered for Nigeria.'
            ),
        },
        'districts': districts,
        'groups': [],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['NIGERIA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated NIGERIA: {len(entry["districts"])} states/FCT units, {total_chars} path chars')
    assert len(entry['districts']) == EXPECTED_UNITS
    assert entry['modes'] == ['national-pr'] and entry['groups'] == []
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'state', 'many': 'states'}
    assert entry['presidentialSpread']['thresholdPercent'] == 25
    assert entry['presidentialSpread']['minRegions'] == 25
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
