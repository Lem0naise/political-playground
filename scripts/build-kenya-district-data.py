#!/usr/bin/env python3
"""Build Kenya's 47-county base map and 290-constituency National Assembly layer.

The base countries.KENYA layer is the 47-county map used by the standalone
presidential campaign and its constitutional county-spread rule (Constitution
art. 138, checked 29 December 2026): a candidate wins in round one only with
more than half of all votes cast nationally AND at least 25% of the votes cast
in each of more than half of the 47 counties (at least 24 counties). Otherwise
the top two contest a fresh election within 30 days. The game configures this
as `presidentialSpread: { thresholdPercent: 25, minRegions: 24 }` over the 47
county units, with the generic strict >50% national rule.

The `parallel-mixed` mode layer models the National Assembly (Constitution
arts. 90, 97, checked 29 December 2026): 349 voting members = 290 constituency
FPTP seats + 47 county woman seats + 12 party-list nominated seats, plus the
Speaker ex officio. The generic engine models the 290 constituency FPTP
districts and the 47 county woman seats as 47 one-seat county groups computed
from the projected constituency votes (290 + 47 = 337 modelled seats; 169 for
a majority). The 12 nominated seats and their party-list/special-interest
rules are not modelled. The Senate (67 voting members: 47 elected county seats
+ 16 nominated women + 2 youth + 2 persons with disabilities) is not offered
as a mode.

The 2027 general election (polling day Tuesday 10 August 2027) uses the same
290 constituencies and 1,450 wards because IEBC deferred boundary review
before 2027 (press release PR019/270126); the 2012 constituency boundaries
remain in force. Weights on the National Assembly layer are official IEBC
registered-voter status counts by constituency as at 8 December 2026
(press release PR050/151226; 290 constituencies total 25,425,975; headline
total 25,442,749 including entries outside the constituency table). They are
interim, not the final certified 2027 register. The base county layer keeps
the IEBC 2022 presidential-declaration county weights (22,110,015).

Geometry: the base 47 counties are geoBoundaries KEN ADM1 (RCMRD GeoPortal /
Africa GeoPortal); the 290 constituency polygons are OCHA COD-AB Kenya Admin 2
/ geoBoundaries KEN ADM2 (source IEBC, OCHA ROSEA; boundary year 2020; last
edit 3 July 2018), mapped from older feature spellings to the official IEBC
names. Both are simplified open geometry, so mapKind is "admin", not a
certified IEBC GIS electoral-boundary shapefile. Both layers use a north-up
equirectangular projection at Kenya's mean latitude, fitted to the shared
1000 x 700 viewBox, with Shapely topology-preserving simplification.

Local bloc profiles are documented curated heuristics over the five existing
Kenya game blocs, not polling, census or official bloc data:
- the 47 county profiles combine official 2022 county presidential votes with
  regional Mount Kenya, arid/rangeland (ASAL) and urban coefficients
  (`derive_blocs`, docs/maps/kenya.md);
- each 290-constituency profile starts from its county profile, adds 0.75 x
  the constituency-minus-county 2022 National Assembly party-vote signal
  folded through the party-to-bloc matrix in
  scripts/data/kenya-constituencies-2027.json, adds 0.5 x the constituency-
  minus-county 18-35 youth share of the 8 December 2026 register to
  gen_z_tribeless_activists, floors each bloc at 1%, normalises and rounds to
  four decimals (residual on marginalized_pastoralists).

Reference snapshots:
- scripts/data/kenya-counties-2022.json (2022 presidential county results);
- scripts/data/kenya-constituencies-2027.json (IEBC 290 constituency names,
  counties, 2022 register, 2022 MP results, Gazette winners, 2026 register
  status and party-to-bloc heuristic weights).

The builder replaces only countries.KENYA in src/data/districts.json and
preserves all other countries and top-level fields, writing atomically.

Usage: python3 scripts/build-kenya-district-data.py
"""
from __future__ import annotations

import collections
import json
import math
import re
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/kenya-counties-2022.json'
CONSTITUENCY_REFERENCE_PATH = ROOT / 'scripts/data/kenya-constituencies-2027.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/kenya')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'ken-adm1.geojson'
ADM2_CACHE_PATH = CACHE / 'ken-adm2-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/KEN/ADM1/geoBoundaries-KEN-ADM1_simplified.geojson'
)
ADM2_SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/KEN/ADM2/geoBoundaries-KEN-ADM2_simplified.geojson'
)

BLOC_IDS = [
    'hustler_nation_loyalists',
    'gen_z_tribeless_activists',
    'mount_kenya_pragmatists',
    'broad_based_coalitionists',
    'marginalized_pastoralists',
]

# geoBoundaries KEN ADM1 shapeName -> official county display name. Every other
# feature name matches the IEBC county name directly.
FEATURE_NAMES = {
    'Tharaka': 'Tharaka-Nithi',
}

# Curated regional coefficients for the 2022-vote-to-bloc heuristic:
# - Mount Kenya core (Central and Eastern Mount Kenya counties): mt = 1.0.
# - Mount Kenya fringe (Rift Valley counties with large Mount Kenya electorates):
#   mt = 0.35.
# - Arid and semi-arid rangeland / pastoralist counties (North, North-Eastern,
#   Coast hinterland and southern Rift rangelands): asal = 1.0.
# - Urban character 0..1, used only to route part of the Odinga/Ruto/minor vote
#   towards the tribeless activists bloc. Default is 0.05.
MT_CORE = {
    'Kiambu', "Murang'a", 'Kirinyaga', 'Nyeri', 'Nyandarua', 'Embu',
    'Tharaka-Nithi', 'Meru',
}
MT_FRINGE = {'Nakuru', 'Laikipia'}
ASAL = {
    'Turkana', 'Marsabit', 'Mandera', 'Wajir', 'Garissa', 'Isiolo', 'Samburu',
    'West Pokot', 'Baringo', 'Laikipia', 'Narok', 'Kajiado', 'Tana River',
}
URBAN = {
    'Nairobi': 1.0,
    'Mombasa': 0.9,
    'Kisumu': 0.65,
    'Nakuru': 0.55,
    'Uasin Gishu': 0.5,
    'Kiambu': 0.5,
    'Machakos': 0.4,
    'Kajiado': 0.35,
    'Kilifi': 0.35,
    'Kakamega': 0.25,
    'Meru': 0.2,
    'Bungoma': 0.2,
    'Kisii': 0.2,
    'Laikipia': 0.2,
    'Nyeri': 0.2,
    'Trans Nzoia': 0.2,
    'Busia': 0.15,
    'Homa Bay': 0.15,
    'Migori': 0.15,
    'Kwale': 0.15,
    'Taita Taveta': 0.15,
    'Siaya': 0.1,
    'Lamu': 0.1,
    'Marsabit': 0.1,
    'Isiolo': 0.1,
    'Garissa': 0.15,
    'Wajir': 0.1,
    'Mandera': 0.1,
    'Turkana': 0.1,
}
URBAN_DEFAULT = 0.05

MODE_INFO = {
    'parallel-mixed': {
        'label': 'National Assembly',
        'description': (
            'Kenya’s National Assembly has 349 voting members: 290 elected by first past the post in '
            'single-member constituencies and 47 women elected one per county (each county a single-member '
            'constituency), plus 12 members nominated by parliamentary parties from party lists in proportion '
            'to seats won under Articles 90 and 97; the Speaker is ex officio. This game mode models the 290 '
            'constituency seats and the 47 county woman seats as 47 one-seat county groups computed from '
            'projected constituency votes — 337 modelled seats, with 169 for a majority. The 12 nominated seats '
            'and their closed-list/special-interest rules, the Senate (67 voting members), and separate '
            'candidate-level county ballots are not modelled. The 10 August 2027 election uses these same 290 '
            'constituencies because IEBC deferred boundary review.'
        ),
        'summary': (
            '337 modelled seats (349 constitutional) · 290 constituency FPTP + 47 county women · '
            '12 nominated not modelled · 169 majority'
        ),
    },
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def fetch_adm2_cached() -> None:
    if ADM2_CACHE_PATH.exists():
        return
    print(f'Downloading {ADM2_SOURCE_URL}')
    request = urllib.request.Request(ADM2_SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        ADM2_CACHE_PATH.write_bytes(response.read())


def derive_blocs(county: dict) -> dict[str, float]:
    votes = county['votes']
    total = sum(float(votes[key]) for key in ('ruto', 'odinga', 'wajackoyah', 'waihiga'))
    if total <= 0:
        raise RuntimeError(f"{county['name']}: no positive 2022 candidate votes")
    ruto = float(votes['ruto']) / total
    odinga = float(votes['odinga']) / total
    minor = 1.0 - ruto - odinga
    name = county['name']
    mt = 1.0 if name in MT_CORE else (0.35 if name in MT_FRINGE else 0.0)
    asal = 1.0 if name in ASAL else 0.0
    urban = URBAN.get(name, URBAN_DEFAULT)

    values = {
        # Mount Kenya pragmatists: Ruto's dominant Mount Kenya coalition vote,
        # a small Odinga vote in Mount Kenya, and a small share of the minor vote.
        'mount_kenya_pragmatists': (
            ruto * (0.02 + 0.55 * mt)
            + odinga * (0.02 + 0.10 * mt)
            + minor * 0.03
        ),
        # Marginalized pastoralists: a larger share of both major candidates'
        # votes in arid/rangeland counties plus part of the minor vote.
        'marginalized_pastoralists': (
            ruto * (0.01 + 0.16 * asal)
            + odinga * (0.18 * asal)
            + minor * 0.10
        ),
        # Gen Z tribeless activists: urban share of both major candidates'
        # votes plus the largest share of Wajackoyah/Mwaure protest votes.
        'gen_z_tribeless_activists': (
            ruto * (0.05 + 0.12 * urban)
            + odinga * (0.10 + 0.45 * urban)
            + minor * 0.55
        ),
        # Broad-based coalitionists: the remainder of Raila Odinga's vote, a
        # small share of Ruto's vote and part of the minor vote.
        'broad_based_coalitionists': (
            ruto * 0.03
            + odinga * (1.0 - (0.02 + 0.10 * mt) - (0.18 * asal)
                        - (0.10 + 0.45 * urban) - 0.03)
            + minor * 0.20
        ),
        # Hustler nation loyalists: the remainder of Ruto's vote plus small
        # shares of Odinga's and the minor vote.
        'hustler_nation_loyalists': (
            ruto * (1.0 - (0.02 + 0.55 * mt) - (0.01 + 0.16 * asal)
                    - (0.05 + 0.12 * urban) - 0.03)
            + odinga * 0.03
            + minor * 0.12
        ),
    }
    if set(values) != set(BLOC_IDS):
        raise RuntimeError(f"{name}: bloc formula keys mismatch")
    if any(not math.isfinite(value) or value < -1e-12 for value in values.values()):
        raise RuntimeError(f'{name}: negative or invalid bloc weight: {values}')
    # 1% floor of the county total for any bloc that would otherwise be absent,
    # so every county profile carries all five game blocs.
    for bloc in BLOC_IDS:
        if values[bloc] < 0.01:
            values[bloc] = 0.01
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def slugify(value: str) -> str:
    text = value.lower().replace("'", '').replace('’', '')
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def party_signal(parties: dict[str, int], heuristic: dict) -> tuple[float, ...]:
    weights = heuristic['partyBlocWeights']
    default = heuristic['defaultPartyBlocWeights']
    total = sum(parties.values())
    if total <= 0:
        raise RuntimeError('constituency has no 2022 MP votes')
    signal = [0.0] * len(BLOC_IDS)
    for party, votes in parties.items():
        vector = weights.get(party, default)
        if len(vector) != len(BLOC_IDS) or abs(sum(vector) - 1.0) > 1e-5:
            raise RuntimeError(f'{party}: invalid party-bloc vector')
        share = votes / total
        for index in range(len(BLOC_IDS)):
            signal[index] += share * vector[index]
    return tuple(signal)


def derive_constituency_blocs(
    constituency: dict,
    county_blocs: dict[str, float],
    county_signal: tuple[float, ...],
    county_youth_share: float,
    heuristic: dict,
) -> dict[str, float]:
    alpha = float(heuristic['partyAdjustment'])
    beta = float(heuristic['youthAdjustment'])
    floor = float(heuristic['floor'])
    signal = party_signal(constituency['mp2022']['parties'], heuristic)
    values = [
        float(county_blocs[bloc]) + alpha * (signal[index] - county_signal[index])
        for index, bloc in enumerate(BLOC_IDS)
    ]
    youth_share = constituency['youthRegistered2026'] / constituency['registeredVoters2026']
    delta = beta * (youth_share - county_youth_share)
    gen_z_index = BLOC_IDS.index('gen_z_tribeless_activists')
    values[gen_z_index] += delta
    others = sum(value for index, value in enumerate(values) if index != gen_z_index)
    if abs(delta) > 1e-12 and others > 0:
        for index in range(len(values)):
            if index != gen_z_index:
                values[index] -= delta * values[index] / others
    if any(not math.isfinite(value) for value in values):
        raise RuntimeError(f"{constituency['name']}: non-finite constituency bloc value")
    values = [max(floor, value) for value in values]
    grand = sum(values)
    rounded = {bloc: round(values[index] / grand, 4) for index, bloc in enumerate(BLOC_IDS[:-1])}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded.values()), 4)
    if any(value <= 0 or value >= 1 for value in rounded.values()):
        raise RuntimeError(f"{constituency['name']}: invalid rounded bloc shares: {rounded}")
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


def project_geometries(raw_geoms: dict[str, object], box_width: float, box_height: float,
                       padding: float, tolerance: float) -> dict[str, object]:
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        name: shapely_transform(equirect, geom)
        for name, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), box_width, box_height, padding)
    return {
        name: shapely_transform(fit, geom).simplify(tolerance, preserve_topology=True)
        for name, geom in projected.items()
    }


def build_constituency_layer(reference: dict, county_blocs: dict[str, dict[str, float]],
                             counties: list[dict]) -> tuple[list[dict], list[dict]]:
    fetch_adm2_cached()
    raw_adm2 = json.loads(ADM2_CACHE_PATH.read_text(encoding='utf-8'))
    if len(raw_adm2.get('features', [])) != 290:
        raise RuntimeError('geoBoundaries KEN ADM2 simplified must have 290 features')

    raw_geoms: dict[str, object] = {}
    for feature in raw_adm2['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name in raw_geoms:
            raise RuntimeError(f'Duplicate geoBoundaries KEN ADM2 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[feature_name] = geom

    constituencies = reference['constituencies']
    if len(constituencies) != 290:
        raise RuntimeError(f'Expected 290 reference constituencies, found {len(constituencies)}')
    if len({entry['code'] for entry in constituencies}) != 290:
        raise RuntimeError('Reference constituency codes are not unique')
    if len({entry['id'] for entry in constituencies}) != 290:
        raise RuntimeError('Reference constituency IDs are not unique')
    if len({entry['name'] for entry in constituencies}) != 290:
        raise RuntimeError('Reference constituency names are not unique')
    if sum(entry['registeredVoters2026'] for entry in constituencies) != 25425975:
        raise RuntimeError('290-constituency 2026 register status total must be 25,425,975')
    if sum(entry['registeredVoters2022'] for entry in constituencies) != 22102532:
        raise RuntimeError('290-constituency 2022 register total must be 22,102,532')
    used_geometry = {entry['geometryName'] for entry in constituencies}
    if used_geometry != set(raw_geoms):
        missing = sorted(used_geometry - set(raw_geoms))
        extra = sorted(set(raw_geoms) - used_geometry)
        raise RuntimeError(f'ADM2 geometry coverage mismatch: missing={missing}, extra={extra}')

    # Map geometry feature names to the projected layout.
    projection_inputs: dict[str, object] = {}
    for entry in constituencies:
        projection_inputs[entry['id']] = raw_geoms[entry['geometryName']]
    layout = project_geometries(projection_inputs, 1000, 700, 24, 0.25)

    heuristic = reference['profileHeuristic']
    county_members: dict[str, list[dict]] = collections.defaultdict(list)
    for entry in constituencies:
        county_members[entry['countyName']].append(entry)
    county_names = {entry['name'] for entry in counties}
    if set(county_members) != county_names:
        raise RuntimeError('Constituency county coverage does not match the 47 base counties')

    county_signals: dict[str, tuple[float, ...]] = {}
    county_youth: dict[str, float] = {}
    for county in counties:
        name = county['name']
        members = county_members[name]
        pooled: collections.Counter = collections.Counter()
        for entry in members:
            pooled.update(entry['mp2022']['parties'])
        county_signals[name] = party_signal(dict(pooled), heuristic)
        registered = sum(entry['registeredVoters2026'] for entry in members)
        youth = sum(entry['youthRegistered2026'] for entry in members)
        county_youth[name] = youth / registered

    districts: list[dict] = []
    groups: list[dict] = []
    for county_code in sorted(county_members, key=lambda name: min(
            entry['countyCode'] for entry in county_members[name])):
        members = sorted(county_members[county_code], key=lambda entry: entry['code'])
        county_name = county_code
        county_entry = next(entry for entry in counties if entry['name'] == county_code)
        district_ids: list[str] = []
        for entry in members:
            geom = layout[entry['id']]
            path, label = path_and_label(geom)
            if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
                raise RuntimeError(f"{entry['name']}: label outside canvas: {label}")
            if not path.startswith('M') or not path.endswith('Z'):
                raise RuntimeError(f"{entry['name']}: invalid path")
            district_id = f"ke-{entry['code']:03d}-{entry['id']}"
            district_ids.append(district_id)
            districts.append({
                'id': district_id,
                'name': entry['name'],
                'nation': 'Kenya',
                'region': county_name,
                'weight': entry['registeredVoters2026'],
                'blocs': derive_constituency_blocs(
                    entry,
                    county_blocs[county_name],
                    county_signals[county_name],
                    county_youth[county_name],
                    heuristic,
                ),
                'path': path,
                'label': label,
            })
        groups.append({
            'id': f"ke-county-{county_entry['code']:03d}-{slugify(county_name)}",
            'name': f"{county_name} County woman representative",
            'districtIds': district_ids,
            'seats': 1,
            'allocation': 'hare-largest-remainder',
        })
    return districts, groups


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    constituency_reference = json.loads(CONSTITUENCY_REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['KENYA']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')
    if constituency_reference['blocs'] != BLOC_IDS:
        raise RuntimeError('Constituency reference bloc order mismatch')

    ref_counties = reference['counties']
    if len(ref_counties) != 47:
        raise RuntimeError(f'Expected 47 reference counties, found {len(ref_counties)}')
    if len({county['id'] for county in ref_counties}) != 47:
        raise RuntimeError('Reference county IDs are not unique')
    if sum(county['registeredVoters'] for county in ref_counties) != 22110015:
        raise RuntimeError('47-county registered-voter total must be 22,110,015')
    for county in ref_counties:
        if not isinstance(county['registeredVoters'], int) or county['registeredVoters'] <= 0:
            raise RuntimeError(f"{county['id']}: invalid registered-voter weight")
        if set(county['votes']) != {'ruto', 'odinga', 'wajackoyah', 'waihiga'}:
            raise RuntimeError(f"{county['id']}: unexpected 2022 candidate keys")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        display_name = FEATURE_NAMES.get(feature_name, feature_name)
        if display_name in raw_geoms:
            raise RuntimeError(f'Duplicate geoBoundaries KEN ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[display_name] = geom
    ref_names = {county['name'] for county in ref_counties}
    if set(raw_geoms) != ref_names or len(raw['features']) != 47:
        missing = sorted(ref_names - set(raw_geoms))
        extra = sorted(set(raw_geoms) - ref_names)
        raise RuntimeError(f'geoBoundaries coverage mismatch: missing={missing}, extra={extra}')

    layout = project_geometries(raw_geoms, 1000, 700, 24, 0.35)

    counties_with_blocs: list[dict] = []
    districts = []
    ids = []
    county_blocs: dict[str, dict[str, float]] = {}
    for county in sorted(ref_counties, key=lambda item: item['code']):
        name = county['name']
        geom = layout[name]
        path, label = path_and_label(geom)
        if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
            raise RuntimeError(f'{name}: label outside canvas: {label}')
        if not path.startswith('M') or not path.endswith('Z'):
            raise RuntimeError(f'{name}: invalid path')
        blocs = derive_blocs(county)
        county_blocs[name] = blocs
        ids.append(county['id'])
        districts.append({
            'id': county['id'],
            'name': name,
            'nation': 'Kenya',
            'region': name,
            'weight': county['registeredVoters'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        counties_with_blocs.append({'code': county['code'], 'name': name})

    constituencies, county_groups = build_constituency_layer(
        constituency_reference, county_blocs, counties_with_blocs)

    base_source = {
        'source': (
            'County boundaries from geoBoundaries KEN ADM1 (RCMRD GeoPortal / Africa GeoPortal); '
            'IEBC 15 August 2022 presidential declaration county results and registered voters; '
            'Constitution of Kenya art. 138; National Assembly layer uses IEBC 290 constituencies '
            'via OCHA COD-AB Admin 2 / geoBoundaries KEN ADM2 and IEBC 8 December 2026 register status'
        ),
        'url': 'https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM1/',
        'license': (
            'GeoBoundaries KEN ADM1: Public Domain (RCMRD GeoPortal / Africa GeoPortal; '
            'geoBoundaries project data CC BY 4.0); IEBC and Constitution of Kenya public data'
        ),
        'note': (
            '47 county administrative polygons used for the standalone presidential campaign and its county '
            'projection, and as the county grouping metadata for the National Assembly layer; the 290-'
            'constituency National Assembly mode layer has its own source note. Weights on this base layer '
            'are official IEBC 2022 registered voters by county (47 counties 22,110,015; the separate Diaspora '
            'row of 10,443 registered voters and 5,988 valid votes has no county polygon and is excluded from '
            'the map). Local bloc profiles are a curated heuristic from 2022 county presidential votes plus '
            'documented Mount Kenya, arid/rangeland and urban coefficients, not official polling, census or '
            'bloc data. Presidential rule: more than 50% of all votes cast nationally and at least 25% of votes '
            'cast in at least 24 of the 47 counties (Constitution art. 138(4)); otherwise the top two contest a '
            'fresh election within 30 days (art. 138(5)-(7)). Geometry is administrative, not official IEBC '
            'electoral boundaries.'
        ),
    }

    layer_source = {
        'source': (
            '290 IEBC constituencies from OCHA COD-AB Kenya Admin 2 / geoBoundaries KEN ADM2 simplified '
            '(source IEBC, OCHA ROSEA, boundary year 2020); IEBC 2022 registered voters per constituency '
            '(Gazette Notice 7290) and 2022 National Assembly candidate results (Kura254 archive of the '
            'IEBC final 2022 results workbook, cross-checked against Gazette Notice 9950 winners); '
            'IEBC 8 December 2026 voter-registration status by constituency (PR050/151226); '
            'Constitution of Kenya arts. 90, 97, 98 and 101 and IEBC PR019/270126 boundary-review deferral'
        ),
        'url': 'https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM2/',
        'license': (
            'GeoBoundaries KEN ADM2 / OCHA COD-AB: Creative Commons Attribution 3.0 IGO '
            '(CC BY 3.0 IGO) for the IEBC/OCHA boundary data (geoBoundaries project data CC BY 4.0); '
            'IEBC, Kenya Gazette and Constitution of Kenya public data'
        ),
        'note': (
            'National Assembly layer: 290 single-member constituency polygons (mapKind remains admin because '
            'the simplified OCHA/geoBoundaries Admin 2 layer is not a certified IEBC GIS shapefile). The real '
            'National Assembly has 349 voting members: 290 constituency MPs by FPTP, 47 county woman members '
            '(one per county, each county a single-member constituency), and 12 members nominated by '
            'parliamentary parties from proportional party lists under Articles 90 and 97 (plus the Speaker '
            'ex officio). The game models the 290 constituency seats plus 47 one-seat county groups for the '
            'county woman seats (computed from projected constituency votes), 337 modelled seats with 169 for '
            'a majority. The 12 nominated seats, their proportional party-list and special-interest rules, '
            'candidate-level county-wide ballots and the Senate (67 voting members: 47 elected + 20 nominated) '
            'are not modelled. The 10 August 2027 general election uses the same 290 constituencies because '
            'IEBC deferred boundary review before 2027 (Article 89(1) caps constituencies at 290). Weights are '
            'interim IEBC registered-voter status counts at 8 December 2026 by constituency (290 constituencies '
            'sum 25,425,975; official headline total 25,442,749 includes entries outside the constituency '
            'table); they are not the final certified 2027 register. Local five-bloc profiles are a curated '
            'heuristic, not polling or census data: county 2022 presidential profiles adjusted by 2022 '
            'National Assembly party-vote signals and 2026 youth (18-35) shares, documented in '
            'scripts/data/kenya-constituencies-2027.json and docs/maps/kenya.md. The full 2022 MP candidate '
            'vote breakdown comes from the Kura254 archive of the final IEBC results workbook because Gazette '
            'Notice 9950 prints only declared winners; party winners agree in all 290 constituencies and '
            'winning-vote totals differ from the Gazette in 13 constituencies. The default game party roster '
            'and leader labels are the legacy v8.0.0 four-party roster and are stale for 2027; they are not '
            'treated as current officeholders, party leaders or the 2027 candidate field.'
        ),
    }

    entry = {
        'mapKind': 'admin',
        'modes': ['parallel-mixed', 'national-pr'],
        'modeInfo': MODE_INFO,
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {
            'one': 'county',
            'many': 'counties',
        },
        'presidentialSpread': {
            'thresholdPercent': 25,
            'minRegions': 24,
        },
        'source': base_source,
        'districts': districts,
        'groups': [{
            'id': 'kenya-counties',
            'name': 'Kenya counties (presidential projection metadata; National Assembly county groups are in the parallel-mixed layer)',
            'districtIds': ids,
            'seats': 47,
        }],
        'modeLayers': {
            'parallel-mixed': {
                'districts': constituencies,
                'groups': county_groups,
                'unitWords': {
                    'district': {'one': 'constituency', 'many': 'constituencies', 'label': 'Constituencies'},
                    'region': {'one': 'county', 'many': 'counties', 'label': 'Counties'},
                },
                'source': layer_source,
            },
        },
    }
    return entry


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['KENYA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    county_chars = sum(len(district['path']) for district in entry['districts'])
    county_weight = sum(district['weight'] for district in entry['districts'])
    layer = entry['modeLayers']['parallel-mixed']
    constituency_chars = sum(len(district['path']) for district in layer['districts'])
    constituency_weight = sum(district['weight'] for district in layer['districts'])
    print(
        f'Updated KENYA: base {len(entry["districts"])} counties ({county_weight} weight, {county_chars} path chars); '
        f'National Assembly {len(layer["districts"])} constituencies + {len(layer["groups"])} county groups '
        f'({constituency_weight} weight, {constituency_chars} path chars)'
    )
    assert len(entry['districts']) == 47 and len(entry['groups']) == 1
    assert entry['groups'][0]['districtIds'] == [district['id'] for district in entry['districts']]
    assert entry['presidentialUnit'] == 'region'
    assert entry['presidentialUnitLabels'] == {'one': 'county', 'many': 'counties'}
    assert entry['presidentialSpread'] == {'thresholdPercent': 25, 'minRegions': 24}
    assert county_weight == 22110015
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    reference_counties = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))['counties']
    assert all(district['blocs'] == derive_blocs(next(
        county for county in reference_counties if county['id'] == district['id']
    )) for district in entry['districts'])
    assert entry['modes'] == ['parallel-mixed', 'national-pr']
    assert len(layer['districts']) == 290 and len(layer['groups']) == 47
    assert constituency_weight == 25425975
    assert all(0 < value < 1 for district in layer['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in layer['districts'])
    district_ids = [district['id'] for district in layer['districts']]
    assert len(set(district_ids)) == 290
    grouped = [district_id for group in layer['groups'] for district_id in group['districtIds']]
    assert sorted(grouped) == sorted(district_ids)
    assert all(group['seats'] == 1 and group['allocation'] == 'hare-largest-remainder' for group in layer['groups'])
    assert sum(group['seats'] for group in layer['groups']) == 47
    assert all(entry['districts'][i]['weight'] == c['registeredVoters'] for i, c in enumerate(reference_counties))


if __name__ == '__main__':
    main()
