#!/usr/bin/env python3
"""Build the Austria Bundesländer map in src/data/districts.json.

Austria's 9 Bundesländer are the country's subnational units and also the
nine Landeswahlkreise used to administer the election of the Federal
President (Bundespräsidentenwahlgesetz 1971 § 3(1)). This map layer is used as
the local projection, results-map and Declaration Night reveal units for the
standalone presidential campaign. It is not offered as a parliamentary district
mode: the game keeps the generic `national-pr` mode for Austria and the 9
seat groups are schema metadata only (the National Council state contingents
under BGBl. II Nr. 180/2023).

Geometry is the geoBoundaries AUT ADM1 state layer (Federal Office for
Metrology and Survey, Austria; boundaryYear 2017, simplified snapshot),
projected north-up with an equirectangular projection and fitted into the
shared 1000 x 700 SVG viewBox. The map is `mapKind: "admin"`: the state
boundaries are administrative geometry, although the same nine areas are the
legal presidential Landeswahlkreise. Each state path is one district and one
presidential unit (presidentialUnit "district", labels state/states).

Weights are the official final registered-voter counts by Land from the
29 September 2024 National Council election (BMI / Bundeswahlbehörde final
workbook), total 6,346,059. Local bloc profiles are a documented heuristic
mapping of the official 2024 state party vote totals onto the five existing
Austria blocs in public/data/countries.json. They are NOT official party-bloc
membership, survey data or a historical replay; the 2022 presidential state
results are committed in the reference snapshot as a sanity check on the
geography but are not mixed into the profiles because those candidates ran
without uniform party labels.

Usage: python3 scripts/build-austria-district-data.py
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
REFERENCE_PATH = ROOT / 'scripts/data/austria-2024-nationalrat.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/austria')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'aut-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/AUT/ADM1/geoBoundaries-AUT-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'sovereigntist_blue_collar',
    'urban_progressive_liberals',
    'catholic_conservative_farmers',
    'secular_socialist_workers',
    'neutrality_loyalists',
]

# 2024 National Council party list -> five existing Austria game blocs.
# Rows sum to 1. This is a documented party-vote-to-bloc heuristic anchored to
# the country's five bloc weights in public/data/countries.json, not survey data
# or an official classification. Minor lists receive a broad residual mapping.
PARTY_TO_BLOCS = {
    #                 SOV   URB   CATH  SEC   NEUT
    'ÖVP':          (0.17, 0.12, 0.59, 0.04, 0.08),
    'SPÖ':          (0.12, 0.14, 0.04, 0.61, 0.09),
    'FPÖ':          (0.90, 0.00, 0.02, 0.02, 0.06),
    'GRÜNE':        (0.00, 0.86, 0.00, 0.10, 0.04),
    'NEOS':         (0.02, 0.80, 0.10, 0.03, 0.05),
    'BIER':         (0.18, 0.48, 0.05, 0.14, 0.15),
    'MFG':          (0.60, 0.05, 0.10, 0.05, 0.20),
    'BGE':          (0.20, 0.30, 0.10, 0.30, 0.10),
    'LMP':          (0.15, 0.35, 0.05, 0.35, 0.10),
    'GAZA':         (0.35, 0.25, 0.05, 0.25, 0.10),
    'KPÖ':          (0.04, 0.20, 0.00, 0.58, 0.18),
    'KEINE':        (0.20, 0.25, 0.10, 0.25, 0.20),
}

# geoBoundaries AUT ADM1 shapeName -> stable state id. The state order follows
# the official alphabetical Landeswahlkreis numbering (1-9).
FEATURE_NAMES = {
    'Burgenland': 'burgenland',
    'Kärnten': 'kaernten',
    'Niederösterreich': 'niederoesterreich',
    'Oberösterreich': 'oberoesterreich',
    'Salzburg': 'salzburg',
    'Steiermark': 'steiermark',
    'Tirol': 'tirol',
    'Vorarlberg': 'vorarlberg',
    'Wien': 'wien',
}

# BGBl. II Nr. 180/2023 Landtag/Landeswahlkreis seat contingents (sum 183).
# Stored only to satisfy the shared districts schema; Austria does not offer a
# parliamentary district mode in this game.
EXPECTED_STATE_SEATS = {
    'burgenland': 7,
    'kaernten': 12,
    'niederoesterreich': 37,
    'oberoesterreich': 32,
    'salzburg': 11,
    'steiermark': 27,
    'tirol': 16,
    'vorarlberg': 8,
    'wien': 33,
}

# Country bloc target weights (checked in build_entry).
COUNTRY_BLOC_TARGET = {
    'sovereigntist_blue_collar': 0.36,
    'urban_progressive_liberals': 0.22,
    'catholic_conservative_farmers': 0.18,
    'secular_socialist_workers': 0.16,
    'neutrality_loyalists': 0.08,
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'political-playground-austria-builder/1.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(values: list[float]) -> dict[str, float]:
    if len(values) != len(BLOC_IDS):
        raise RuntimeError('Expected five Austria bloc values')
    if any(value <= 0 for value in values):
        raise RuntimeError(f'Austria bloc values must all be positive: {values}')
    total = sum(values)
    rounded = {bloc: round(value / total, 4) for bloc, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'Rounded Austria bloc profile has a non-positive share: {rounded}')
    return rounded


def derive_blocs(state: dict) -> dict[str, float]:
    values = [0.0] * len(BLOC_IDS)
    for party, votes in state['partyVotes'].items():
        if party not in PARTY_TO_BLOCS:
            raise RuntimeError(f'{state["name"]}: unmapped 2024 party {party!r}')
        weights = PARTY_TO_BLOCS[party]
        if abs(sum(weights) - 1.0) > 1e-9:
            raise RuntimeError(f'Party {party} bloc weights must sum to 1')
        for index, weight in enumerate(weights):
            values[index] += votes * weight
    return normalize_blocs(values)


def validate_reference(reference: dict, country_blocs: list[str]) -> None:
    if reference.get('blocs') != BLOC_IDS:
        raise RuntimeError(f'Reference bloc IDs mismatch: {reference.get("blocs")}')
    if country_blocs != BLOC_IDS:
        raise RuntimeError(f'public/data/countries.json AUT bloc IDs mismatch: {country_blocs}')
    if list(PARTY_TO_BLOCS) != [party['id'] for party in reference['parties']]:
        raise RuntimeError('Party order in reference does not match PARTY_TO_BLOCS')

    election = reference['nationalCouncil2024']
    states = election['states']
    if len(states) != 9:
        raise RuntimeError(f'Expected 9 states, found {len(states)}')
    if {state['id'] for state in states} != set(EXPECTED_STATE_SEATS):
        raise RuntimeError('Reference state IDs do not match the 9 Bundesländer')
    if sum(state['registeredVoters'] for state in states) != 6346059:
        raise RuntimeError('2024 state registered voters must total 6,346,059')
    if sum(state['validVotes'] for state in states) != 4882888:
        raise RuntimeError('2024 state valid votes must total 4,882,888')
    if election['national']['registeredVoters'] != 6346059:
        raise RuntimeError('National 2024 registered voters mismatch')
    if election['national']['validVotes'] != 4882888:
        raise RuntimeError('National 2024 valid votes mismatch')

    parties = [party['id'] for party in reference['parties']]
    for party in parties:
        if sum(state['partyVotes'][party] for state in states) != election['national']['partyVotes'][party]:
            raise RuntimeError(f'2024 national {party} votes do not equal state sum')
    if sum(election['national']['partyVotes'].values()) != 4882888:
        raise RuntimeError('2024 national party votes do not sum to valid votes')
    for state in states:
        if state['validVotes'] != sum(state['partyVotes'].values()):
            raise RuntimeError(f'{state["name"]}: 2024 party votes do not sum to valid votes')
        if state['nationalCouncilStateSeats'] != EXPECTED_STATE_SEATS[state['id']]:
            raise RuntimeError(f'{state["name"]}: unexpected National Council state seat contingent')
    if sum(state['nationalCouncilStateSeats'] for state in states) != 183:
        raise RuntimeError('National Council state seat contingents must total 183')

    presidential = reference['presidential2022']
    candidate_ids = [candidate['id'] for candidate in presidential['candidates']]
    if len(candidate_ids) != 7 or len(presidential['states']) != 9:
        raise RuntimeError('2022 presidential reference must contain 7 candidates and 9 states')
    bp_valid = 0
    bp_totals = {candidate_id: 0 for candidate_id in candidate_ids}
    for state in presidential['states']:
        votes = state['candidateVotes']
        if list(votes) != candidate_ids:
            raise RuntimeError(f'{state["name"]}: 2022 candidate order mismatch')
        if sum(votes.values()) != state['validVotes']:
            raise RuntimeError(f'{state["name"]}: 2022 candidate votes do not sum to valid votes')
        bp_valid += state['validVotes']
        for candidate_id in candidate_ids:
            bp_totals[candidate_id] += votes[candidate_id]
    if bp_valid != 4056729 or bp_valid != sum(presidential['national']['candidateVotes'].values()):
        raise RuntimeError('2022 presidential valid votes mismatch')
    if bp_totals != presidential['national']['candidateVotes']:
        raise RuntimeError('2022 presidential state votes do not sum to national totals')
    # Geography sanity check from the real 2022 presidential result: Van der
    # Bellen's strongest state was Wien and weakest Kärnten; Rosenkranz's
    # strongest state was Kärnten.
    bp_by_name = {state['name']: state for state in presidential['states']}
    vdb = 'van_der_bellen'
    ros = 'rosenkranz'
    vdb_share = {name: state['candidateVotes'][vdb] / state['validVotes'] for name, state in bp_by_name.items()}
    ros_share = {name: state['candidateVotes'][ros] / state['validVotes'] for name, state in bp_by_name.items()}
    if max(vdb_share, key=vdb_share.get) != 'Wien' or min(vdb_share, key=vdb_share.get) != 'Kärnten':
        raise RuntimeError('2022 presidential geography sanity check failed for Van der Bellen')
    if max(ros_share, key=ros_share.get) != 'Kärnten':
        raise RuntimeError('2022 presidential geography sanity check failed for Rosenkranz')


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))
    return lambda x, y, z=None: (x * cos_lat, -y)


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
    country_blocs = [bloc['id'] for bloc in countries['AUSTRIA']['blocs']]
    validate_reference(reference, country_blocs)

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    geometry_by_id = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_NAMES:
            raise RuntimeError(f'Unexpected geoBoundaries AUT ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geometry_by_id[FEATURE_NAMES[feature_name]] = geom
    if len(raw['features']) != 9 or set(geometry_by_id) != set(EXPECTED_STATE_SEATS):
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw["features"])} features')

    projector = equirect_projector(47.7)
    projected = {
        state_id: shapely_transform(projector, geom)
        for state_id, geom in geometry_by_id.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        state_id: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for state_id, geom in projected.items()
    }

    states = reference['nationalCouncil2024']['states']
    districts = []
    groups = []
    weighted_national = {bloc: 0.0 for bloc in BLOC_IDS}
    total_weight = 0
    for state in states:
        state_id = state['id']
        geom = layout[state_id]
        path, label = path_and_label(geom)
        blocs = derive_blocs(state)
        for bloc in BLOC_IDS:
            weighted_national[bloc] += blocs[bloc] * state['registeredVoters']
        total_weight += state['registeredVoters']
        districts.append({
            'id': state_id,
            'name': state['name'],
            'nation': 'Austria',
            'weight': state['registeredVoters'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': state_id,
            'name': state['name'],
            'districtIds': [state_id],
            'seats': state['nationalCouncilStateSeats'],
            'allocation': 'hare-largest-remainder',
        })

    # The derived national mix should stay close to the country's five-bloc
    # calibration; the matrix is a heuristic, not an exact fit.
    for bloc in BLOC_IDS:
        aggregate = weighted_national[bloc] / total_weight
        target = COUNTRY_BLOC_TARGET[bloc]
        if abs(aggregate - target) > 0.03:
            raise RuntimeError(f'{bloc}: derived national mix {aggregate:.4f} is far from country weight {target}')

    by_id = {district['id']: district for district in districts}
    if not (by_id['vorarlberg']['label'][0] < by_id['burgenland']['label'][0]):
        raise RuntimeError('Map orientation check failed: Vorarlberg should lie west of Burgenland')
    if not (by_id['tirol']['label'][1] < by_id['kaernten']['label'][1]):
        raise RuntimeError('Map orientation check failed: Tirol should lie north of Kärnten')
    if not (by_id['kaernten']['blocs']['sovereigntist_blue_collar']
            > by_id['wien']['blocs']['sovereigntist_blue_collar']):
        raise RuntimeError('Bloc heuristic sanity check failed: Kärnten should lean more sovereigntist than Wien')
    if not (by_id['wien']['blocs']['urban_progressive_liberals']
            > by_id['kaernten']['blocs']['urban_progressive_liberals']):
        raise RuntimeError('Bloc heuristic sanity check failed: Wien should lean more urban liberal than Kärnten')

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        # Presidential campaigns use the 9 Bundesländer, which are also the 9
        # legal presidential Landeswahlkreise (BPräsWG 1971 § 3(1)).
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {'one': 'state', 'many': 'states'},
        'source': {
            'source': (
                'geoBoundaries AUT ADM1 (Federal Office for Metrology and Survey, Austria; boundaryYear 2017); '
                'BMI / Bundeswahlbehörde 29 September 2024 National Council state results and registered voters; '
                'BMI 9 October 2022 presidential state results (geography sanity check); '
                'BGBl. II Nr. 180/2023 state seat contingents'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM1/',
            'license': (
                'geoBoundaries AUT ADM1: Creative Commons Attribution-ShareAlike 2.0; '
                'official BMI election data: public official results'
            ),
            'note': (
                '9 real Bundesländer administrative polygons projected north-up into 1000×700; mapKind admin because '
                'the geometry is the administrative state layer, although the same nine areas are the legal presidential '
                'Landeswahlkreise (BPräsWG 1971 § 3(1)). Weights are official final registered voters by state from the '
                '2024 National Council election (total 6,346,059). The map layer is used for the standalone presidential '
                'campaign only (presidentialUnit district, state/states): Austria offers national-pr as its only '
                'parliamentary setup mode, and the nine single-state groups store BGBl. II Nr. 180/2023 National Council '
                'state seat contingents (183 total) as schema metadata rather than a playable district mode. Local bloc '
                'mixes are a documented heuristic mapping of official 2024 state party votes onto the five Austria game '
                'blocs, not official bloc membership, polling or a replay; 2022 presidential state results are retained '
                'as a geography check only. Party leaders stand as candidates; nomination signatures (6,000), independent '
                'candidacies, running mates and term-limit enforcement are not modelled.'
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
    data['countries']['AUSTRIA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated AUSTRIA: {len(entry["districts"])} states, {total_seats} metadata seats, {total_chars} path chars')
    assert len(entry['districts']) == 9 and len(entry['groups']) == 9 and total_seats == 183
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'state', 'many': 'states'}
    assert [district['id'] for district in entry['districts']] == list(EXPECTED_STATE_SEATS)
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(value > 0 for district in entry['districts'] for value in district['blocs'].values())
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))


if __name__ == '__main__':
    main()
