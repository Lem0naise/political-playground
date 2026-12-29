#!/usr/bin/env python3
"""Build the Austria map entry in src/data/districts.json.

Two map layers are bundled for Austria:

1. Base Bundesländer layer (9 states)
   Austria's 9 Bundesländer are the country's subnational units and also the
   nine Landeswahlkreise used to administer the election of the Federal
   President (Bundespräsidentenwahlgesetz 1971 § 3(1)). This layer is used for
   the standalone presidential campaign's projection, results map and
   Declaration Night reveal units. It is also the base layer shown for
   national-pr. Geometry is the geoBoundaries AUT ADM1 state layer (Federal
   Office for Metrology and Survey, Austria; boundaryYear 2017, simplified
   snapshot), projected north-up with an equirectangular projection and fitted
   into the shared 1000 x 700 SVG viewBox. The map is mapKind: "admin". Each
   state path is one district and one presidential unit (presidentialUnit
   "district", labels state/states). The nine single-state groups store the
   BGBl. II Nr. 180/2023 Landtag/Landeswahlkreis seat contingents (sum 183) as
   schema metadata; they are not used for the presidential campaign.

2. Parliamentary mode layer (39 Regionalwahlkreise, mode "district-pr")
   Current Nationalrat law as of December 2026 (Nationalrats-Wahlordnung 1992
   / NRWO, consolidated 2026):
     - 183 members; 9 Landeswahlkreise (the Bundesländer), subdivided into 39
       Regionalwahlkreise; seat contingents under NRWO § 4 and BGBl. II
       Nr. 180/2023 from the 2021 census.
     - A Land Wahlzahl is the total valid votes in the Land divided by the
       Land's seat contingent, rounded up to the next whole number (§ 96(7)).
     - First scrutiny (§ 97): in each Regionalwahlkreis, a party receives as
       many basic mandates (Grundmandate) as the Land Wahlzahl is contained in
       its Regionalwahlkreis party votes (Hare full quotas, no remainder
       allocation). In 2024 this elected 80 basic mandates.
     - Qualification (§ 100): a party that won no basic mandate needs at least
       4% of valid votes nationwide to share in the second and third scrutiny.
       This basic-mandate alternative to the 4% threshold is current law.
     - Second scrutiny (§ 101): in each Landeswahlkreis, a qualifying party
       receives as many Land-level mandates as the Wahlzahl is contained in its
       Land party total, minus its basic mandates there. In 2024 this produced
       68 state-list mandates.
     - Third scrutiny (§ 107): all 183 seats (less mandates of parties without
       a federal list) are distributed nationwide by D'Hondt among the
       qualifying parties, and each party's federal-list seats are its D'Hondt
       entitlement minus its first- and second-scrutiny seats. In 2024 this
       produced 35 federal-list seats and final party totals of FPÖ 57,
       ÖVP 51, SPÖ 41, NEOS 18 and GRÜNE 16 - exactly the nationwide D'Hondt
       allocation over all 183 seats among parties at or above 4%.
     - Open preference votes: each voter may cast one preference vote on each
       of the regional, Land and federal lists (§ 79); reordering thresholds
       are 14% of the party's Regionalwahlkreis valid votes (§ 97(3)), the Land
       Wahlzahl or 10% of the party's Land valid votes (§ 102(3)), and 7% of
       the party's nationwide valid votes (§ 108(2)).

   The game engine supports district-PR with one national D'Hondt group and a
   nationwide threshold cleanly, but it does not model separate first/second
   Hare quota tiers, candidate-level list assignment, preference votes or a
   basic-mandate alternative to the threshold. The mode layer therefore maps
   all 39 real Regionalwahlkreise as local districts and uses one nationwide
   183-seat D'Hondt group with a 4% threshold. This reproduces the official
   2024 final party seats exactly, and is labelled in modeInfo as a federal
   D'Hondt approximation. It is not presented as the full three-scrutiny
   system; the first/second-tier basic and state mandates, the basic-mandate
   qualification exception, overhang edge cases and preference reordering are
   documented as unmodelled approximations. The engine's `leveling` config is
   not used because it is a two-tier fixed-district plus Sainte-Laguë/Hare
   national adjustment model, not Austria's three-tier Hare-floor + federal
   D'Hondt equalisation.

   Geometry for the 39 Regionalwahlkreise is the open Statistik Austria
   Regionalwahlkreise layer (GEODATA:STATISTIK_AUSTRIA_RWK_20260101, Gebietsstand
   1 January 2026, CC BY 4.0), fetched from the Statistik Austria WFS, projected
   north-up with an equirectangular projection and fitted into 1000 x 700.
   These are statistical/administrative electoral boundaries published by
   Statistik Austria, not a BEV survey boundary download.

Weights and local profiles:
   Base state weights are the official final registered-voter counts by Land
   from the 29 September 2024 National Council election (BMI /
   Bundeswahlbehörde final workbook), total 6,346,059. Mode-layer Regionalwahlkreis
   weights are the official final registered-voter counts by Regionalwahlkreis
   from the same workbook; the 39 weights sum to 6,346,059 and reconcile to each
   Land. Local bloc profiles on both layers are a documented heuristic mapping
   of the official 2024 party vote totals onto the five existing Austria blocs
   in public/data/countries.json. They are NOT official party-bloc membership,
   survey data or a historical replay; the 2022 presidential state results are
   committed in the reference snapshot as a geography sanity check only.

Usage: python3 scripts/build-austria-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.parse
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
STATE_CACHE_PATH = CACHE / 'aut-adm1.geojson'
STATE_SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/AUT/ADM1/geoBoundaries-AUT-ADM1_simplified.geojson'
)
RWK_CACHE_PATH = CACHE / 'aut-rwk-2026-01-01.json'
RWK_LAYER = 'GEODATA:STATISTIK_AUSTRIA_RWK_20260101'
RWK_SOURCE_URL = (
    'https://statistik.at/gs-open/GEODATA/ows?'
    + urllib.parse.urlencode({
        'service': 'WFS',
        'version': '2.0.0',
        'request': 'GetFeature',
        'typeName': RWK_LAYER,
        'outputFormat': 'application/json',
        'srsName': 'EPSG:4326',
    })
)
RWK_METADATA_URL = 'https://data.statistik.gv.at/web/meta.jsp?dataset=OGDEXT_REG_SRV_1'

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

# Official alphabetical Regionalwahlkreis codes (39), used for stable order.
EXPECTED_RWK_CODES = [
    '1A', '1B',
    '2A', '2B', '2C', '2D',
    '3A', '3B', '3C', '3D', '3E', '3F', '3G',
    '4A', '4B', '4C', '4D', '4E',
    '5A', '5B', '5C',
    '6A', '6B', '6C', '6D',
    '7A', '7B', '7C', '7D', '7E',
    '8A', '8B',
    '9A', '9B', '9C', '9D', '9E', '9F', '9G',
]

# Country bloc target weights (checked in build_entry).
COUNTRY_BLOC_TARGET = {
    'sovereigntist_blue_collar': 0.36,
    'urban_progressive_liberals': 0.22,
    'catholic_conservative_farmers': 0.18,
    'secular_socialist_workers': 0.16,
    'neutrality_loyalists': 0.08,
}

OFFICIAL_PARTY_ORDER = ['ÖVP', 'SPÖ', 'FPÖ', 'GRÜNE', 'NEOS']


def fetch_cached(url: str, path: Path) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(
        url, headers={'User-Agent': 'political-playground-austria-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        path.write_bytes(response.read())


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


def derive_blocs(record: dict) -> dict[str, float]:
    values = [0.0] * len(BLOC_IDS)
    for party, votes in record['partyVotes'].items():
        if party not in PARTY_TO_BLOCS:
            raise RuntimeError(f'{record["name"]}: unmapped 2024 party {party!r}')
        weights = PARTY_TO_BLOCS[party]
        if abs(sum(weights) - 1.0) > 1e-9:
            raise RuntimeError(f'Party {party} bloc weights must sum to 1')
        for index, weight in enumerate(weights):
            values[index] += votes * weight
    return normalize_blocs(values)


def d_hondt(votes: dict[str, int], seats: int, threshold_percent: float) -> dict[str, int]:
    total = sum(votes.values())
    eligible = {
        party: count for party, count in votes.items()
        if count > 0 and count * 100 >= threshold_percent * total - 1e-9
    }
    if not eligible:
        eligible = {party: count for party, count in votes.items() if count > 0}
    allocation = {party: 0 for party in eligible}
    for _ in range(seats):
        best = max(eligible, key=lambda party: eligible[party] / (allocation[party] + 1))
        allocation[best] += 1
    return allocation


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
        expected_wahlzahl = math.ceil(
            state['validVotes'] / state['nationalCouncilStateSeats'] - 1e-12,
        )
        if state.get('wahlzahl2024') != expected_wahlzahl:
            raise RuntimeError(
                f'{state["name"]}: Wahlzahl {state.get("wahlzahl2024")} != {expected_wahlzahl}',
            )
    if sum(state['nationalCouncilStateSeats'] for state in states) != 183:
        raise RuntimeError('National Council state seat contingents must total 183')

    # Regionalwahlkreise: 39 real districts, official 2024 votes and weights.
    rwk = election.get('regionalWahlkreise')
    if not isinstance(rwk, list) or len(rwk) != 39:
        raise RuntimeError('Reference must contain 39 Regionalwahlkreise')
    if [record['code'] for record in rwk] != EXPECTED_RWK_CODES:
        raise RuntimeError('Regionalwahlkreis codes/order mismatch')
    if len({record['id'] for record in rwk}) != 39:
        raise RuntimeError('Regionalwahlkreis IDs must be unique')
    state_by_id = {state['id']: state for state in states}
    if sum(record['registeredVoters'] for record in rwk) != 6346059:
        raise RuntimeError('2024 Regionalwahlkreis registered voters must total 6,346,059')
    if sum(record['validVotes'] for record in rwk) != 4882888:
        raise RuntimeError('2024 Regionalwahlkreis valid votes must total 4,882,888')
    if sum(record['seats'] for record in rwk) != 183:
        raise RuntimeError('2024 Regionalwahlkreis seat contingents must total 183')
    for record in rwk:
        state = state_by_id.get(record['stateId'])
        if not state or state['name'] != record['stateName']:
            raise RuntimeError(f'{record["code"]}: unknown state {record["stateId"]}')
        if record['validVotes'] != sum(record['partyVotes'].values()):
            raise RuntimeError(f'{record["code"]}: party votes do not sum to valid votes')
        if set(record['partyVotes']) != set(parties):
            raise RuntimeError(f'{record["code"]}: party keys mismatch')
        wahlzahl = state['wahlzahl2024']
        expected_basic = {}
        for party in OFFICIAL_PARTY_ORDER:
            count = record['partyVotes'][party] // wahlzahl
            if count > 0:
                expected_basic[party] = count
        if record.get('basicMandates2024', {}) != expected_basic:
            raise RuntimeError(
                f'{record["code"]}: basic mandates {record.get("basicMandates2024")} != {expected_basic}',
            )

    for state in states:
        records = [record for record in rwk if record['stateId'] == state['id']]
        if not records:
            raise RuntimeError(f'{state["id"]}: no Regionalwahlkreise')
        if sum(record['registeredVoters'] for record in records) != state['registeredVoters']:
            raise RuntimeError(f'{state["id"]}: Regionalwahlkreis voters do not sum to state voters')
        if sum(record['validVotes'] for record in records) != state['validVotes']:
            raise RuntimeError(f'{state["id"]}: Regionalwahlkreis votes do not sum to state votes')
        if sum(record['seats'] for record in records) != state['nationalCouncilStateSeats']:
            raise RuntimeError(f'{state["id"]}: Regionalwahlkreis seats do not sum to state seats')
        for party in parties:
            total = sum(record['partyVotes'][party] for record in records)
            if total != state['partyVotes'][party]:
                raise RuntimeError(f'{state["id"]}/{party}: Regionalwahlkreis votes do not sum to state')
        for party in OFFICIAL_PARTY_ORDER:
            expected_basic = sum(record.get('basicMandates2024', {}).get(party, 0) for record in records)
            if expected_basic != state.get('basicMandates2024', {}).get(party, 0):
                raise RuntimeError(f'{state["id"]}/{party}: basic mandates do not sum to official state tier')

    # Verify official 2024 tier figures and final nationwide D'Hondt allocation.
    tiers = election['national'].get('mandateTiers2024')
    if not isinstance(tiers, dict):
        raise RuntimeError('National 2024 mandate tiers are missing')
    for party in OFFICIAL_PARTY_ORDER:
        basic_total = sum(record.get('basicMandates2024', {}).get(party, 0) for record in rwk)
        state_total = sum(
            state.get('stateListMandates2024', {}).get(party, 0) for state in states
        )
        if basic_total != tiers['regionalBasic'][party]:
            raise RuntimeError(f'{party}: basic mandates do not match official 2024 tier')
        if state_total != tiers['stateList'][party]:
            raise RuntimeError(f'{party}: state-list mandates do not match official 2024 tier')
        for state in states:
            land_quota = state['partyVotes'][party] // state['wahlzahl2024']
            expected_state_list = land_quota - state['basicMandates2024'][party]
            if expected_state_list != state['stateListMandates2024'][party]:
                raise RuntimeError(f'{state["id"]}/{party}: state-list mandate mismatch')
        if (
            tiers['regionalBasic'][party] + tiers['stateList'][party] + tiers['federalList'][party]
            != tiers['finalSeats'][party]
        ):
            raise RuntimeError(f'{party}: mandate tiers do not sum to final seats')
    d_hondt_seats = d_hondt(election['national']['partyVotes'], 183, 4)
    for party in parties:
        if d_hondt_seats.get(party, 0) != tiers['finalSeats'].get(party, 0):
            raise RuntimeError(
                f'{party}: nationwide D’Hondt {d_hondt_seats.get(party, 0)} != '
                f'official final seats {tiers["finalSeats"].get(party, 0)}',
            )
    if sum(tiers['finalSeats'].values()) != 183:
        raise RuntimeError('Official 2024 final seats must total 183')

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


def load_state_layout() -> dict[str, object]:
    fetch_cached(STATE_SOURCE_URL, STATE_CACHE_PATH)
    raw = json.loads(STATE_CACHE_PATH.read_text(encoding='utf-8'))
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
    return {
        state_id: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for state_id, geom in projected.items()
    }


def load_rwk_layout(reference: dict) -> dict[str, object]:
    fetch_cached(RWK_SOURCE_URL, RWK_CACHE_PATH)
    raw = json.loads(RWK_CACHE_PATH.read_text(encoding='utf-8'))
    features = raw.get('features', [])
    if len(features) != 39:
        raise RuntimeError(f'Statistik Austria RWK WFS returned {len(features)} features, expected 39')
    geometry_by_code: dict[str, object] = {}
    for feature in features:
        props = feature.get('properties') or {}
        code = props.get('g_id')
        name = props.get('g_name')
        if not isinstance(code, str) or not isinstance(name, str):
            raise RuntimeError(f'Unexpected RWK WFS properties: {props!r}')
        if code in geometry_by_code:
            raise RuntimeError(f'Duplicate RWK feature {code}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geometry_by_code[code] = geom
    expected_by_code = {record['code']: record for record in reference['nationalCouncil2024']['regionalWahlkreise']}
    if set(geometry_by_code) != set(expected_by_code):
        raise RuntimeError(
            f'RWK WFS code coverage mismatch: {sorted(set(expected_by_code) - set(geometry_by_code))} missing, '
            f'{sorted(set(geometry_by_code) - set(expected_by_code))} extra',
        )
    for code, record in expected_by_code.items():
        feature_name = next(
            feature['properties']['g_name'] for feature in features
            if feature['properties'].get('g_id') == code
        )
        if feature_name != record['name']:
            raise RuntimeError(f'{code}: WFS name {feature_name!r} != reference name {record["name"]!r}')
    projector = equirect_projector(47.7)
    projected = {
        code: shapely_transform(projector, geom)
        for code, geom in geometry_by_code.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    return {
        code: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for code, geom in projected.items()
    }


def build_entry() -> dict:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    country_blocs = [bloc['id'] for bloc in countries['AUSTRIA']['blocs']]
    validate_reference(reference, country_blocs)

    state_layout = load_state_layout()
    rwk_layout = load_rwk_layout(reference)

    states = reference['nationalCouncil2024']['states']
    districts = []
    groups = []
    weighted_national = {bloc: 0.0 for bloc in BLOC_IDS}
    total_weight = 0
    for state in states:
        state_id = state['id']
        geom = state_layout[state_id]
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

    # Parliamentary mode layer: the 39 real Regionalwahlkreise from the
    # Statistik Austria open layer, grouped into one nationwide 183-seat
    # D'Hondt pool with a 4% threshold.
    rwk_records = reference['nationalCouncil2024']['regionalWahlkreise']
    rwk_districts = []
    rwk_weighted_national = {bloc: 0.0 for bloc in BLOC_IDS}
    total_rwk_weight = 0
    for record in rwk_records:
        geom = rwk_layout[record['code']]
        path, label = path_and_label(geom)
        blocs = derive_blocs(record)
        for bloc in BLOC_IDS:
            rwk_weighted_national[bloc] += blocs[bloc] * record['registeredVoters']
        total_rwk_weight += record['registeredVoters']
        rwk_districts.append({
            'id': record['id'],
            'name': record['name'],
            'nation': 'Austria',
            'region': record['stateName'],
            'weight': record['registeredVoters'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
    for bloc in BLOC_IDS:
        aggregate = rwk_weighted_national[bloc] / total_rwk_weight
        target = COUNTRY_BLOC_TARGET[bloc]
        if abs(aggregate - target) > 0.03:
            raise RuntimeError(
                f'{bloc}: Regionalwahlkreis national mix {aggregate:.4f} is far from country weight {target}',
            )
    rwk_by_id = {district['id']: district for district in rwk_districts}
    if not (rwk_by_id['vorarlberg-nord']['label'][0] < rwk_by_id['innsbruck']['label'][0]
            < rwk_by_id['wien-nord']['label'][0]):
        raise RuntimeError('RWK map orientation check failed: west-to-east Vorarlberg → Tirol → Wien')
    if not (rwk_by_id['wien-nord']['label'][1] < rwk_by_id['wien-sued']['label'][1]):
        raise RuntimeError('RWK map orientation check failed: Wien Nord should lie north of Wien Süd')
    # Tie the 39-district layer back to the 9-state base layer.
    for record in rwk_records:
        base = by_id.get(record['stateId'])
        if not base:
            raise RuntimeError(f'{record["code"]}: no base state {record["stateId"]}')

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        # Presidential campaigns use the 9 Bundesländer base layer, which are
        # also the 9 legal presidential Landeswahlkreise (BPräsWG 1971 § 3(1)).
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {'one': 'state', 'many': 'states'},
        'modeInfo': {
            'district-pr': {
                'label': 'Nationalrat — federal D’Hondt approximation',
                'description': (
                    'Austria elects 183 Nationalrat seats in 39 Regionalwahlkreise grouped into 9 Landeswahlkreise. '
                    'In law, first-tier Hare basic mandates and second-tier Land mandates are topped up by a nationwide '
                    'D’Hondt third scrutiny among parties at or above 4% nationwide or winning a basic mandate. This game '
                    'approximation allocates all 183 seats in one national D’Hondt pool with a 4% threshold and shows local '
                    'vote strengths across the 39 regional constituencies; the separate first/second Hare tiers, the '
                    'basic-mandate qualification exception, preference-vote reordering and candidate-level list allocation '
                    'are not modelled. A majority is 92 seats.'
                ),
                'summary': '183 seats · 39 regional constituencies · national D’Hondt · 4% threshold',
            },
        },
        'source': {
            'source': (
                'Statistik Austria open.data Regionale Gliederungen WFS — Regionalwahlkreise '
                '(GEODATA:STATISTIK_AUSTRIA_RWK_20260101, Gebietsstand 1 January 2026, CC BY 4.0); '
                'geoBoundaries AUT ADM1 (Federal Office for Metrology and Survey, Austria; boundaryYear 2017, CC BY-SA 2.0); '
                'BMI / Bundeswahlbehörde 29 September 2024 National Council final results, registered voters and '
                'endgültiger Mandatsspiegel; BMI 9 October 2022 presidential state results (geography sanity check); '
                'BGBl. II Nr. 180/2023 National Council seat contingents; Nationalrats-Wahlordnung 1992 (NRWO), consolidated 2026'
            ),
            'url': RWK_METADATA_URL,
            'license': (
                'Statistik Austria Regionalwahlkreise: Creative Commons Namensnennung 4.0 International (CC BY 4.0); '
                'geoBoundaries AUT ADM1: Creative Commons Attribution-ShareAlike 2.0; '
                'official BMI election data: public official results; game derivation original'
            ),
            'note': (
                'Current law (checked 29 December 2026, NRWO consolidated 2026): 183 Nationalrat seats; 9 Landeswahlkreise '
                'divided into 39 Regionalwahlkreise; Land seat contingents under NRWO § 4 and BGBl. II Nr. 180/2023 '
                '(Burgenland 7, Kärnten 12, Niederösterreich 37, Oberösterreich 32, Salzburg 11, Steiermark 27, Tirol 16, '
                'Vorarlberg 8, Wien 33). A Land Wahlzahl is the Land valid-vote total divided by its seat contingent, '
                'rounded up to the next whole number (§ 96(7)). First scrutiny (§ 97): in each Regionalwahlkreis a party '
                'wins one basic mandate for each full Land Wahlzahl in its regional party votes (Hare quota, no remainder '
                'allocation); 2024 produced 80 basic mandates (FPÖ 34, ÖVP 30, SPÖ 15, GRÜNE 1, NEOS 0). Qualification '
                '(§ 100): a party without a basic mandate needs at least 4% of valid votes nationwide to share in the '
                'second and third scrutiny - this basic-mandate alternative is current law. Second scrutiny (§ 101): in '
                'each Land a qualifying party receives floor(Land party votes / Wahlzahl) minus its basic mandates there; '
                '2024 produced 68 state-list mandates (FPÖ 14, ÖVP 13, SPÖ 19, NEOS 12, GRÜNE 10). Third scrutiny (§ 107): '
                'all 183 seats (less mandates of parties without a federal list) are distributed nationwide by D’Hondt '
                'among qualifying parties, and federal-list seats are each party’s entitlement minus first/second-tier '
                'seats; 2024 produced 35 federal-list seats (FPÖ 9, ÖVP 8, SPÖ 7, NEOS 6, GRÜNE 5) and final seats FPÖ 57, '
                'ÖVP 51, SPÖ 41, NEOS 18, GRÜNE 16. Open preference votes: one each on the regional, Land and federal lists '
                '(§ 79); reordering thresholds are 14% of the party’s Regionalwahlkreis valid votes (§ 97(3)), the Land '
                'Wahlzahl or 10% of its Land valid votes (§ 102(3)), and 7% of its nationwide valid votes (§ 108(2)). '
                'Game approximation: the district-pr mode layer shows the 39 real Regionalwahlkreise as local districts '
                'with official 2024 registered-voter weights and heuristic 5-bloc profiles, and allocates all 183 seats '
                'in one national D’Hondt group with a 4% threshold. That reproduces the official 2024 final party totals '
                'exactly but does not model the separate first/second Hare tiers, the basic-mandate qualification exception, '
                'overhang edge cases, preference-vote reordering or candidate-level list assignment; it is labelled as a '
                'federal D’Hondt approximation. The engine leveling config is not used because it models two-tier fixed '
                'district seats plus Sainte-Laguë/Hare leveling, not Austria’s three-scrutiny Hare-floor plus federal '
                'D’Hondt equalisation. The base 9-Bundesländer layer from geoBoundaries AUT ADM1 is retained for the '
                'standalone presidential campaign (presidentialUnit district, state/states) and national-pr; the nine '
                'single-state groups store BGBl. II Nr. 180/2023 state seat contingents (183 total) as schema metadata. '
                'Regionalwahlkreis weights are official final 2024 registered voters (sum 6,346,059); local bloc mixes '
                'on both layers are a documented heuristic mapping of official 2024 party votes onto the five Austria game '
                'blocs, not official bloc membership, polling or a replay; 2022 presidential state results are retained as '
                'a geography check only. Party leaders stand as candidates; open preference votes, nomination signatures, '
                'independent candidacies and candidate-level list rules are not modelled.'
            ),
            'mapNote': (
                'Base 9 states: geoBoundaries AUT ADM1 (BEV, 2017), simplified and projected north-up. '
                'district-pr layer: 39 Regionalwahlkreise from Statistik Austria open.data WFS '
                '(GEODATA:STATISTIK_AUSTRIA_RWK_20260101, Gebietsstand 1 January 2026, CC BY 4.0), simplified and '
                'projected north-up into 1000×700; published statistical/electoral boundaries, not a BEV survey download.'
            ),
        },
        'districts': districts,
        'groups': groups,
        'modeLayers': {
            'district-pr': {
                'unitWords': {
                    'district': {
                        'one': 'regional constituency',
                        'many': 'regional constituencies',
                        'label': 'Regional constituencies',
                    },
                    'region': {
                        'one': 'state',
                        'many': 'states',
                        'label': 'States',
                    },
                },
                'districts': rwk_districts,
                'groups': [{
                    'id': 'austria-nationalrat',
                    'name': 'Austria (federal list)',
                    'districtIds': [district['id'] for district in rwk_districts],
                    'seats': 183,
                    'allocation': 'd-hondt',
                    'threshold': 4,
                }],
            },
        },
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
    layer = entry['modeLayers']['district-pr']
    layer_chars = sum(len(district['path']) for district in layer['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(
        f'Updated AUSTRIA: {len(entry["districts"])} base states ({total_chars} path chars), '
        f'{len(layer["districts"])} Regionalwahlkreise ({layer_chars} path chars), '
        f'{total_seats} state metadata seats + {layer["groups"][0]["seats"]} national seats'
    )
    assert len(entry['districts']) == 9 and len(entry['groups']) == 9 and total_seats == 183
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'state', 'many': 'states'}
    assert [district['id'] for district in entry['districts']] == list(EXPECTED_STATE_SEATS)
    assert len(layer['districts']) == 39 and len(layer['groups']) == 1
    assert layer['groups'][0]['seats'] == 183 and layer['groups'][0]['threshold'] == 4
    assert [district['id'] for district in layer['districts']] == [record['id'] for record in
        json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))['nationalCouncil2024']['regionalWahlkreise']]
    for district in entry['districts'] + layer['districts']:
        assert abs(sum(district['blocs'].values()) - 1) < 1e-9
        assert all(value > 0 for value in district['blocs'].values())
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert 0 <= entry['districts'][0]['label'][0] <= 1000 and 0 <= entry['districts'][0]['label'][1] <= 700
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in layer['districts'])


if __name__ == '__main__':
    main()
