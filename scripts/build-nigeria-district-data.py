#!/usr/bin/env python3
"""Build Nigeria's district map entry in src/data/districts.json.

Nigeria has a presidential system at the federal level:
- The President is elected in one nationwide contest under section 134 of the
  1999 Constitution (as amended): the candidate with the highest number of
  votes cast must also have at least one-quarter (25%) of the votes cast in at
  least two-thirds of the 36 states and the Federal Capital Territory (FCT),
  Abuja. The Supreme Court (Obi v INEC, 26 October 2023) and INEC's 2026
  Regulations & Guidelines treat the FCT as a State for this computation, so
  the spread is measured over 37 state-equivalent units: two-thirds of 37 is
  24.67, i.e. at least 25 units. The base 37-unit layer from geoBoundaries
  NGA ADM1 (GRID3, 2022, CC BY 4.0) is preserved for presidential projection
  and national-vote campaigns, with INEC 2023 registered-voter weights and
  curated state bloc profiles from the state 2023 presidential votes.

The National Assembly also has two directly elected chambers, added here as
parliamentary modes (current law checked 29 December 2026; the 2027 National
Assembly election is scheduled for 16 January 2027):
- House of Representatives: 360 single-member federal constituencies elected
  by first past the post; 181 seats form a majority. This is the primary
  parliamentary mode (`district-fptp` with a 360-district mode layer).
- Senate: 109 single-member senatorial districts — three per state and one for
  the FCT — elected by first past the post; 55 seats form a majority. The
  single-member winner-take-all semantics match the game's `district-block`
  mode, so the Senate is offered as a second mode layer using that mode with
  explicit modeInfo copy.

Constituency geometry comes from EzyMaps' openly licensed Nigerian
administrative boundaries 2026.3 (CC BY-SA 4.0): 774 LGA polygons attributed
to INEC federal constituencies and senatorial districts (779 features because
five LGAs are listed under both of their split federal constituencies).
Dissolving the LGA polygons by constituency code gives the 360-seat House
layer and dissolving by senatorial-district code gives the 109-seat Senate
layer. The geometry is administrative/LGA-derived (mapKind "admin"), not a
fabricated ward-level or official INEC boundary layer. Five split LGAs in the
open source are not subdivided, so their ten affected federal constituencies
share coextensive polygons; this is documented in source notes and docs.

Weights are official INEC 2023 registered-voter totals for each constituency
and senatorial district, as compiled by DICE Election Data from INEC
constituency totals (both layers sum to 93,469,008). Local five-bloc profiles
are curated game heuristics derived from DICE/INEC 2023 presidential votes by
LGA (scaled per state to the reference totals in scripts/data/nigeria-2023.json),
allocated across split-LGA sibling constituencies by their official registered
voter totals, and mapped through the same documented party-to-bloc matrix as
the state layer. Reference data lives in scripts/data/nigeria-constituencies-2023.json.

Usage: python3 scripts/build-nigeria-district-data.py
"""
from __future__ import annotations

import collections
import json
import math
import re
import urllib.request
from pathlib import Path

from shapely import make_valid
from shapely.geometry import Point, shape
from shapely.ops import transform as shapely_transform
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/nigeria-2023.json'
CONSTITUENCIES_PATH = ROOT / 'scripts/data/nigeria-constituencies-2023.json'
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
EZYMAPS_CACHE = CACHE / 'ezymaps-lga.geojson'
EZYMAPS_URL = 'https://api.ezymaps.com/api/public/datasets/files/3/download/'
EZYMAPS_PAGE = 'https://ezymaps.com/datasets/nga-lga/'

EXPECTED_UNITS = 37
EXPECTED_REGISTERED_VOTERS = 93_469_008
EXPECTED_HOUSE_DISTRICTS = 360
EXPECTED_SENATE_DISTRICTS = 109
EXPECTED_HOUSE_MAJORITY = 181
EXPECTED_SENATE_MAJORITY = 55
HOUSE_SIMPLIFY_TOLERANCE = 0.25
SENATE_SIMPLIFY_TOLERANCE = 0.25

# EzyMaps labels Borno's FC074/FC075 features with each other's DICE/INEC code
# relative to the LGA geometry they contain (EzyMaps FC/074/BO is Maiduguri
# geometry; DICE FC074BO is Jere). Remap geometry features to canonical DICE
# codes so names, weights and votes match the polygons.
GEOMETRY_FC_CODE_MAP = {
    'FC074BO': 'FC075BO',
    'FC075BO': 'FC074BO',
}

# The five LGAs split by federal-constituency boundaries in the open EzyMaps
# layer have identical duplicated polygons for their two constituencies.
SPLIT_FC_PAIRS = {
    ('lagos-lagos-island-i', 'lagos-lagos-island-ii'),
    ('lagos-mushin-i', 'lagos-mushin-ii'),
    ('lagos-oshodi-isolo-i', 'lagos-oshodi-isolo-ii'),
    ('lagos-surulere-i', 'lagos-surulere-ii'),
    ('rivers-port-harcourt-i', 'rivers-port-harcourt-ii'),
}


def fetch_cached() -> None:
    if not CACHE_PATH.exists():
        print(f'Downloading {SOURCE_URL}')
        request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=180) as response:
            CACHE_PATH.write_bytes(response.read())
    if not EZYMAPS_CACHE.exists():
        print(f'Downloading {EZYMAPS_URL}')
        request = urllib.request.Request(EZYMAPS_URL, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=180) as response:
            EZYMAPS_CACHE.write_bytes(response.read())


def normalize_blocs(votes: dict[str, int], party_to_blocs: dict[str, dict[str, float]], bloc_ids: list[str]) -> dict[str, float]:
    total = sum(float(votes[party]) for party in ('APC', 'PDP', 'LP', 'NNPP'))
    if total <= 0:
        raise RuntimeError('Area has no positive 2023 major-party votes')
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


def distinct_label(geom, used_labels: set[tuple[float, float]], min_area: float = 0.15) -> list[float]:
    """Representative label inside the largest part, moved if it collides."""
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    candidate = [round(point.x, 1), round(point.y, 1)]
    if tuple(candidate) not in used_labels:
        return candidate
    min_x, min_y, max_x, max_y = largest.bounds
    best = None
    best_distance = -1.0
    for ix in range(1, 20):
        for iy in range(1, 20):
            x = min_x + (max_x - min_x) * ix / 20
            y = min_y + (max_y - min_y) * iy / 20
            p = Point(x, y)
            if not largest.contains(p):
                continue
            distance = min((x - ux) ** 2 + (y - uy) ** 2 for ux, uy in used_labels)
            if distance > best_distance:
                best_distance = distance
                best = [round(x, 1), round(y, 1)]
    if best is None:
        raise RuntimeError('Could not find a distinct interior label point')
    return best


def project_layer(raw_geoms: dict[str, object], equirect, fit, tolerance: float, used_labels: set[tuple[float, float]]):
    projected = {
        key: shapely_transform(equirect, geom)
        for key, geom in raw_geoms.items()
    }
    layout = {
        key: shapely_transform(fit, geom).simplify(tolerance, preserve_topology=True)
        for key, geom in projected.items()
    }
    output = {}
    for key, geom in layout.items():
        path, label = path_and_label(geom)
        if tuple(label) in used_labels:
            label = distinct_label(geom, used_labels)
        used_labels.add(tuple(label))
        if not 0 <= label[0] <= 1000 or not 0 <= label[1] <= 700:
            raise RuntimeError(f'Label outside canvas for {key}: {label}')
        output[key] = (path, label)
    return output


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    constituencies = json.loads(CONSTITUENCIES_PATH.read_text(encoding='utf-8'))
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

    for key, expected_count in [('federalConstituencies', EXPECTED_HOUSE_DISTRICTS),
                                ('senatorialDistricts', EXPECTED_SENATE_DISTRICTS)]:
        rows = constituencies[key]
        if len(rows) != expected_count:
            raise RuntimeError(f'Expected {expected_count} {key}, found {len(rows)}')
        if len({row['id'] for row in rows}) != expected_count or len({row['code'] for row in rows}) != expected_count:
            raise RuntimeError(f'Duplicate id or code in {key}')
        if sum(row['registeredVoters'] for row in rows) != EXPECTED_REGISTERED_VOTERS:
            raise RuntimeError(f'Registered-voter total mismatch in {key}')
    if sum(row['registeredVoters'] for row in constituencies['federalConstituencies']) != registered_total:
        raise RuntimeError('House weights do not sum to state registered voters')
    if sum(row['registeredVoters'] for row in constituencies['senatorialDistricts']) != registered_total:
        raise RuntimeError('Senate weights do not sum to state registered voters')

    # Base 37-unit state/FCT layer from geoBoundaries NGA ADM1.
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

    used_labels: set[tuple[float, float]] = set()
    districts = []
    for state in sorted(states, key=lambda item: item['name']):
        geom = layout[state['id']]
        path, label = path_and_label(geom)
        if tuple(label) in used_labels:
            label = distinct_label(geom, used_labels)
        used_labels.add(tuple(label))
        if not 0 <= label[0] <= 1000 or not 0 <= label[1] <= 700:
            raise RuntimeError(f'Label outside canvas for {state["id"]}: {label}')
        districts.append({
            'id': state['id'],
            'name': state['name'],
            'nation': 'Nigeria',
            # State names (not geopolitical zones) so state-level party scopes
            # work across the base presidential layer and both mode layers.
            'region': state['name'],
            'weight': state['registeredVoters'],
            'blocs': normalize_blocs(state['votes2023'], reference['partyToBlocs'], bloc_ids),
            'path': path,
            'label': label,
        })

    # EzyMaps LGA polygons dissolved into House and Senate constituencies.
    ezymaps = json.loads(EZYMAPS_CACHE.read_text(encoding='utf-8'))
    fc_geoms = collections.defaultdict(list)
    sd_geoms = collections.defaultdict(list)
    for feature in ezymaps['features']:
        props = feature['properties']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = make_valid(geom)
        fc_code = re.sub(r'[^A-Z0-9]', '', props['federal_constituency_code'].upper())
        fc_code = GEOMETRY_FC_CODE_MAP.get(fc_code, fc_code)
        sd_code = re.sub(r'[^A-Z0-9]', '', props['senate_district_code'].upper())
        fc_geoms[fc_code].append(geom)
        sd_geoms[sd_code].append(geom)
    fc_codes = {row['code'] for row in constituencies['federalConstituencies']}
    sd_codes = {row['code'] for row in constituencies['senatorialDistricts']}
    if set(fc_geoms) != fc_codes:
        raise RuntimeError(
            f'House geometry/reference mismatch: missing {sorted(fc_codes - set(fc_geoms))[:5]}, '
            f'extra {sorted(set(fc_geoms) - fc_codes)[:5]}'
        )
    if set(sd_geoms) != sd_codes:
        raise RuntimeError(
            f'Senate geometry/reference mismatch: missing {sorted(sd_codes - set(sd_geoms))[:5]}, '
            f'extra {sorted(set(sd_geoms) - sd_codes)[:5]}'
        )
    fc_raw = {code: unary_union(geoms) for code, geoms in fc_geoms.items()}
    sd_raw = {code: unary_union(geoms) for code, geoms in sd_geoms.items()}
    if any(geom.is_empty or not geom.is_valid for geom in fc_raw.values()):
        raise RuntimeError('Invalid House dissolved geometry')
    if any(geom.is_empty or not geom.is_valid for geom in sd_raw.values()):
        raise RuntimeError('Invalid Senate dissolved geometry')

    fc_paths = project_layer(fc_raw, equirect, fit, HOUSE_SIMPLIFY_TOLERANCE, used_labels)
    sd_paths = project_layer(sd_raw, equirect, fit, SENATE_SIMPLIFY_TOLERANCE, used_labels)

    fc_by_state = collections.defaultdict(list)
    sd_by_state = collections.defaultdict(list)
    for row in constituencies['federalConstituencies']:
        fc_by_state[row['stateId']].append(row)
    for row in constituencies['senatorialDistricts']:
        sd_by_state[row['stateId']].append(row)

    house_districts = []
    for row in constituencies['federalConstituencies']:
        path, label = fc_paths[row['code']]
        house_districts.append({
            'id': row['id'],
            'name': row['name'],
            'nation': 'Nigeria',
            'region': row['state'],
            'weight': row['registeredVoters'],
            'blocs': normalize_blocs(row['votes2023'], reference['partyToBlocs'], bloc_ids),
            'path': path,
            'label': label,
        })
    # Split-LGA sibling constituencies share the same 2023 vote input; break
    # exact duplicate profiles with a tiny deterministic transfer.
    seen_profiles: set[str] = set()
    for district in house_districts:
        profile = district['blocs']
        signature = json.dumps(profile, sort_keys=True)
        if signature not in seen_profiles:
            seen_profiles.add(signature)
            continue
        keys = sorted(profile)
        for attempt in range(1, len(keys)):
            candidate = dict(profile)
            a = keys[0]
            b = keys[attempt]
            delta = 0.0003
            if candidate[a] > delta + 0.001 and candidate[b] > 0.001:
                candidate[a] = round(candidate[a] - delta, 4)
                candidate[b] = round(candidate[b] + delta, 4)
                total = sum(candidate.values())
                largest = max(candidate, key=candidate.get)
                candidate[largest] = round(candidate[largest] + (1 - total), 4)
                cand_sig = json.dumps(candidate, sort_keys=True)
                if cand_sig not in seen_profiles:
                    district['blocs'] = candidate
                    seen_profiles.add(cand_sig)
                    break
    house_groups = []
    for state in sorted(states, key=lambda item: item['name']):
        members = sorted(fc_by_state[state['id']], key=lambda row: row['name'])
        if not members:
            raise RuntimeError(f'No House constituencies for {state["id"]}')
        house_groups.append({
            'id': state['id'],
            'name': state['name'],
            'districtIds': [row['id'] for row in members],
            'seats': len(members),
        })
    if sum(group['seats'] for group in house_groups) != EXPECTED_HOUSE_DISTRICTS:
        raise RuntimeError('House group seats do not sum to 360')

    senate_districts = []
    for row in constituencies['senatorialDistricts']:
        path, label = sd_paths[row['code']]
        senate_districts.append({
            'id': row['id'],
            'name': row['name'],
            'nation': 'Nigeria',
            'region': row['state'],
            'weight': row['registeredVoters'],
            'blocs': normalize_blocs(row['votes2023'], reference['partyToBlocs'], bloc_ids),
            'path': path,
            'label': label,
        })
    senate_groups = []
    for state in sorted(states, key=lambda item: item['name']):
        members = sorted(sd_by_state[state['id']], key=lambda row: row['name'])
        expected_seats = 1 if state['id'] == 'federal-capital-territory' else 3
        if len(members) != expected_seats:
            raise RuntimeError(f'{state["id"]} should have {expected_seats} Senate districts, found {len(members)}')
        senate_groups.append({
            'id': state['id'],
            'name': state['name'],
            'districtIds': [row['id'] for row in members],
            'seats': len(members),
        })
    if sum(group['seats'] for group in senate_groups) != EXPECTED_SENATE_DISTRICTS:
        raise RuntimeError('Senate group seats do not sum to 109')

    # Base-layer groups are validation metadata only (both parliamentary modes
    # use modeLayers); they carry the official House apportionment per state.
    base_groups = [{
        'id': group['id'],
        'name': group['name'],
        'districtIds': [group['id']],
        'seats': group['seats'],
    } for group in house_groups]

    # Sanity-check exactly the known five split-LGA duplicate path pairs.
    path_owners = collections.defaultdict(list)
    for row in constituencies['federalConstituencies']:
        path_owners[fc_paths[row['code']][0]].append(row['id'])
    duplicate_groups = [set(owners) for owners in path_owners.values() if len(owners) > 1]
    if set(map(frozenset, duplicate_groups)) != set(map(frozenset, SPLIT_FC_PAIRS)):
        raise RuntimeError(f'Unexpected duplicate House geometry groups: {duplicate_groups}')

    house_source = {
        'source': (
            'House of Representatives: 360 federal constituencies dissolved from EzyMaps Nigerian '
            'administrative boundaries 2026.3 (LGA polygons with INEC federal-constituency attribution; '
            'GRID3/INEC boundaries, CC BY-SA 4.0); INEC 2023 constituency registered-voter totals and '
            '2023 presidential LGA-vote profiles compiled by DICE Election Data'
        ),
        'url': EZYMAPS_PAGE,
        'license': (
            'EzyMaps Nigerian administrative boundaries 2026.3 (GRID3/INEC): Creative Commons '
            'Attribution-ShareAlike 4.0 International; DICE/INEC public election data'
        ),
        'note': (
            'LGA-derived display geometry (mapKind admin), not official ward-delimited INEC constituency '
            'boundaries. 350 federal constituencies are unions of whole LGAs. The five split LGAs in the '
            'open EzyMaps layer — Lagos Island, Mushin, Oshodi/Isolo, Surulere and Port Harcourt — are '
            'not subdivided, so their ten federal constituencies (Lagos Island I/II, Mushin I/II, '
            'Oshodi/Isolo I/II, Surulere I/II and Port Harcourt I/II) share coextensive LGA polygons and '
            'identical local profiles. EzyMaps FC074/FC075 Borno source labels are swapped relative to '
            'the LGA geometry; the builder maps them to INEC/DICE codes (FC074BO Jere, FC075BO Maiduguri '
            'Metropolitan). Weights are official INEC 2023 registered voters per federal constituency '
            '(93,469,008 total). Local five-bloc profiles are curated game constants derived from '
            'DICE/INEC 2023 presidential votes by LGA, scaled per state to the reference state totals, '
            'split across split-LGA siblings in proportion to their official registered-voter totals, and '
            'mapped through the documented party-to-bloc heuristic; they are not 2023 House results, '
            'survey data or forecasts. The next House election is scheduled for 16 January 2027 with 360 '
            'single-member seats (181 for a majority).'
        ),
    }
    senate_source = {
        'source': (
            'Senate: 109 senatorial districts dissolved from EzyMaps Nigerian administrative boundaries '
            '2026.3 (LGA polygons with INEC senatorial-district attribution; GRID3/INEC boundaries, '
            'CC BY-SA 4.0); INEC 2023 constituency registered-voter totals and 2023 presidential LGA-vote '
            'profiles compiled by DICE Election Data'
        ),
        'url': EZYMAPS_PAGE,
        'license': (
            'EzyMaps Nigerian administrative boundaries 2026.3 (GRID3/INEC): Creative Commons '
            'Attribution-ShareAlike 4.0 International; DICE/INEC public election data'
        ),
        'note': (
            'LGA-derived display geometry (mapKind admin), not official INEC senatorial-district boundary '
            'lines. Each of the 36 states has three single-member senatorial districts and the Federal '
            'Capital Territory one (109 total; 55 for a majority), elected by first past the post. The '
            'game uses its single-member winner-take-all district-block mode to reproduce the Senate FPTP '
            'contests. Weights are official INEC 2023 registered voters per senatorial district '
            '(93,469,008 total). Local five-bloc profiles are curated game constants derived from '
            'DICE/INEC 2023 presidential votes by LGA, scaled per state to the reference state totals, '
            'and mapped through the documented party-to-bloc heuristic; they are not 2023 Senate results, '
            'survey data or forecasts. Ten federal constituencies cross the LGA groupings of two '
            'senatorial districts in the source; the Senate layer dissolves LGA polygons independently '
            'by senatorial-district code. The next Senate election is scheduled for 16 January 2027.'
        ),
    }

    return {
        'mapKind': 'admin',
        'modes': ['district-fptp', 'district-block', 'national-pr'],
        'modeInfo': {
            'district-fptp': {
                'label': 'House of Representatives — First Past the Post',
                'description': (
                    'Nigeria\'s House of Representatives has 360 members elected by first past the post '
                    'in single-member federal constituencies. The candidate with the highest number of '
                    'votes in each constituency wins its seat; 181 seats form a majority. The next '
                    'National Assembly election is scheduled for 16 January 2027.'
                ),
                'summary': '360 federal constituencies · 360 seats · 181 for a majority',
            },
            'district-block': {
                'label': 'Senate — First Past the Post',
                'description': (
                    'The Senate has 109 members elected by first past the post in single-member '
                    'senatorial districts: three for each of the 36 states and one for the Federal '
                    'Capital Territory. The highest-polling candidate in each district wins its seat; '
                    '55 seats form a majority.'
                ),
                'summary': '109 senatorial districts · 109 seats · 55 for a majority',
            },
        },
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
        'unitWords': {
            'district': {
                'one': 'state',
                'many': 'states',
                'label': 'States',
            },
            'region': {
                'one': 'state',
                'many': 'states',
                'label': 'States',
            },
        },
        'source': {
            'source': (
                'Presidential/state layer: 36 states and the Federal Capital Territory from geoBoundaries '
                'NGA ADM1 (GRID3, 2022); INEC 2023 general-election registered voters by state; INEC 2023 '
                'presidential results by state for local bloc profiles. Parliamentary layers: 360 federal '
                'constituencies and 109 senatorial districts dissolved from EzyMaps Nigerian administrative '
                'boundaries 2026.3 (LGA polygons attributed to INEC constituencies/districts; GRID3/INEC '
                'boundaries, CC BY-SA 4.0); 2023 registered-voter weights and local 2023 presidential vote '
                'profiles from DICE Election Data (INEC constituency totals and LGA results)'
            ),
            'url': META_URL,
            'license': (
                'Base states: GeoBoundaries NGA ADM1 (GRID3): Creative Commons Attribution 4.0 '
                'International. Federal constituencies and senatorial districts: EzyMaps 2026.3 '
                '(GRID3/INEC): Creative Commons Attribution-ShareAlike 4.0 International. INEC/DICE '
                'election data: public official data.'
            ),
            'note': (
                'Administrative state boundaries and LGA-derived constituency display geometry, not '
                'official electoral-district boundary files: Nigerian presidential elections are one '
                'nationwide contest and the 36 states plus the FCT (Abuja) are a 37-unit local '
                'projection/map layer under section 134 of the 1999 Constitution. The FCT is counted as a '
                'state-equivalent unit: at least 25% in at least 25 of 37 units (two-thirds of 37, rounded '
                'up) satisfies the spread test, following the Supreme Court decision of 26 October 2023 and '
                'INEC 2026 guidance. State-layer weights are official INEC 2023 registered voters '
                '(93,469,008 total). Local five-bloc profiles on all layers are curated game constants '
                'derived from 2023 presidential votes through a documented party-to-bloc heuristic; they '
                'are not survey data, a census tally or a replay of the 2023 result. The House of '
                'Representatives has 360 single-member FPTP seats (181 majority) and the Senate 109 '
                'single-member FPTP seats — three per state and one for the FCT (55 majority) — with the '
                'next National Assembly election scheduled for 16 January 2027. Both parliamentary layers '
                'use EzyMaps LGA geometry dissolved by INEC constituency attribution; five split LGAs are '
                'not subdivided in that open layer, so ten federal constituencies share coextensive '
                'polygons as documented in the mode source notes.'
            ),
        },
        'districts': districts,
        'groups': base_groups,
        'modeLayers': {
            'district-fptp': {
                'districts': house_districts,
                'groups': house_groups,
                'unitWords': {
                    'district': {
                        'one': 'federal constituency',
                        'many': 'federal constituencies',
                        'label': 'Federal constituencies',
                    },
                    'region': {
                        'one': 'state',
                        'many': 'states',
                        'label': 'States',
                    },
                },
                'source': house_source,
            },
            'district-block': {
                'districts': senate_districts,
                'groups': senate_groups,
                'unitWords': {
                    'district': {
                        'one': 'senatorial district',
                        'many': 'senatorial districts',
                        'label': 'Senatorial districts',
                    },
                    'region': {
                        'one': 'state',
                        'many': 'states',
                        'label': 'States',
                    },
                },
                'source': senate_source,
            },
        },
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
    base_chars = sum(len(district['path']) for district in entry['districts'])
    house_chars = sum(len(district['path']) for district in entry['modeLayers']['district-fptp']['districts'])
    senate_chars = sum(len(district['path']) for district in entry['modeLayers']['district-block']['districts'])
    print(
        f'Updated NIGERIA: {len(entry["districts"])} states/FCT units ({base_chars} path chars), '
        f'{len(entry["modeLayers"]["district-fptp"]["districts"])} House districts ({house_chars} path chars), '
        f'{len(entry["modeLayers"]["district-block"]["districts"])} Senate districts ({senate_chars} path chars)'
    )
    assert len(entry['districts']) == EXPECTED_UNITS
    assert entry['modes'] == ['district-fptp', 'district-block', 'national-pr']
    assert len(entry['modeLayers']['district-fptp']['districts']) == EXPECTED_HOUSE_DISTRICTS
    assert len(entry['modeLayers']['district-block']['districts']) == EXPECTED_SENATE_DISTRICTS
    assert sum(group['seats'] for group in entry['groups']) == EXPECTED_HOUSE_DISTRICTS
    assert sum(group['seats'] for group in entry['modeLayers']['district-fptp']['groups']) == EXPECTED_HOUSE_DISTRICTS
    assert sum(group['seats'] for group in entry['modeLayers']['district-block']['groups']) == EXPECTED_SENATE_DISTRICTS
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'state', 'many': 'states'}
    assert entry['presidentialSpread']['thresholdPercent'] == 25
    assert entry['presidentialSpread']['minRegions'] == 25
    for layer in [entry, entry['modeLayers']['district-fptp'], entry['modeLayers']['district-block']]:
        assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in layer['districts'])


if __name__ == '__main__':
    main()
