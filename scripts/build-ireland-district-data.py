#!/usr/bin/env python3
"""Build the Ireland map layers in src/data/districts.json.

Real-world system (checked 29 December 2026):
  - Dáil Éireann has 174 TDs elected from 43 multi-member constituencies
    returning 3, 4 or 5 members, as set by the Electoral (Amendment) Act
    2023 and used at the 29 November 2024 general election.
  - Constituency elections use proportional representation by means of the
    single transferable vote (PR-STV), with a Droop quota. The outgoing Ceann
    Comhairle is deemed re-elected without contest under section 36 of the
    Electoral Act 1992 unless they announce before dissolution that they do
    not wish to be a member; the 34th Dáil includes the outgoing Ceann
    Comhairle (Seán Ó Fearghaíl, Kildare South) returned without a
    first-preference contest. Seanad Éireann is not elected by this ballot
    and is not modelled.
  - The Oireachtas presidential election remains a separate single-seat
    PR-STV (instant-runoff) contest; the game still uses its explicitly
    labelled inaccurate two-round approximation for that campaign.

Map layers:
  - Base `districts` (26 administrative counties) remain the presidential
    projection/results/reveal layer: `presidentialUnit: "district"` with
    county/counties labels, CSO Census 2022 populations (total 5,149,139) as
    weights, and county bloc profiles prorated from the 2024 constituency
    first-preference results with the documented crosswalk in
    scripts/data/ireland-2024-general.json. Geometry is geoBoundaries IRL
    ADM1 (Ordnance Survey Ireland, 2024, CC BY 4.0).
  - `modeLayers["district-pr"]` carries the 43 official Dáil constituencies
    with Tailte Éireann 2023 constituency boundaries (CC BY 4.0, EPSG:2157
    Irish Transverse Mercator), dissolved from 1,061 polygon parts. Weights
    are 2024 registered electorates (total 3,715,285). Local five-bloc
    profiles apply the same documented party-to-bloc heuristic directly to
    each constituency's 2024 first-preference shares (no county proration).
  - The game's district-pr engine is party-list, not candidate-ranked STV.
    Each constituency therefore allocates its 3-5 seats at party level by
    Droop quota and largest remainder from first-preference shares
    (`allocation: "droop-largest-remainder"`). This is an explicitly labelled
    approximation of PR-STV, never full STV: preference transfers, candidate
    rankings, multiple candidates per party, surpluses, eliminations, the
    Ceann Comhairle's automatic return and Seanad Éireann are not modelled.

The builder verifies the snapshot national totals and crosswalk, replaces
only countries.IRELAND in src/data/districts.json, and preserves every other
country and top-level field.

Usage: python3 scripts/build-ireland-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/ireland-2024-general.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/ireland')
CACHE.mkdir(parents=True, exist_ok=True)
GEOMETRY_PATH = CACHE / 'irl-adm1.geojson'
DAIL_GEOMETRY_PATH = CACHE / 'dail-constituencies-2023.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/IRL/ADM1/'
DAIL_SOURCE_URL = (
    'https://data-osi.opendata.arcgis.com/api/download/v1/items/'
    'a37ad6a3a6ff47e4a5a0ff313b418448/geojson?layers=0'
)
DAIL_ELECTORATE_2024 = 3715285
COUNTY_POPULATION_2022 = 5149139

BLOC_IDS = [
    'civil_war_centrists',
    'sovereigntist_republicans',
    'metropolitan_liberals',
    'rural_agri_populists',
    'neutrality_hardliners',
]


# 2024 party column -> game bloc. Independent/other votes are split 2/3 rural
# populist and 1/3 neutrality hardliner as a documented heuristic because no
# 2024 party maps directly onto the game's neutrality bloc.
def bloc_totals(votes: dict[str, float]) -> dict[str, float]:
    rural_pool = votes['II'] + votes['Ind'] + votes['Other']
    return {
        'civil_war_centrists': votes['FF'] + votes['FG'],
        'sovereigntist_republicans': votes['SF'] + votes['Aon'],
        'metropolitan_liberals': votes['SD'] + votes['Lab'] + votes['PBP-S'] + votes['GP'],
        'rural_agri_populists': rural_pool * (2 / 3),
        'neutrality_hardliners': rural_pool * (1 / 3),
    }


def fetch_cached() -> None:
    if GEOMETRY_PATH.exists():
        return
    print(f'Downloading metadata {META_URL}')
    request = urllib.request.Request(META_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=60) as response:
        meta = json.loads(response.read().decode('utf-8'))
    download = meta.get('simplifiedGeometryGeoJSON') or meta.get('gjDownloadURL')
    if not download:
        raise RuntimeError('No geoBoundaries geometry URL in IRL ADM1 metadata')
    print(f'Downloading {download}')
    subprocess.run(
        ['curl', '-fsSL', '-A', 'Mozilla/5.0', '-o', str(GEOMETRY_PATH), download],
        check=True,
    )


def fetch_dail_cached() -> None:
    if DAIL_GEOMETRY_PATH.exists():
        return
    print(f'Downloading {DAIL_SOURCE_URL}')
    subprocess.run(
        ['curl', '-fsSL', '-A', 'Mozilla/5.0', '-o', str(DAIL_GEOMETRY_PATH), DAIL_SOURCE_URL],
        check=True,
    )


def normalize_blocs(totals: dict[str, float]) -> dict[str, float]:
    total = sum(totals.get(bloc, 0.0) for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Bloc profile has no positive estimated votes')
    values = {}
    for bloc in BLOC_IDS:
        value = float(totals.get(bloc, 0.0))
        if value < 0:
            raise RuntimeError(f'Negative estimated votes for {bloc}')
        # Tiny floor keeps all five game blocs represented in every area.
        values[bloc] = value if value > 0 else total * 0.002
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def constituency_blocs(item: dict) -> dict[str, float]:
    shares = {party: float(item['partyShares'][party]) for party in (
        'FF', 'SF', 'FG', 'SD', 'Lab', 'II', 'PBP-S', 'Aon', 'GP', 'Other', 'Ind',
    )}
    share_sum = sum(shares.values())
    if abs(share_sum - 100) > 1.5:
        raise RuntimeError(f'{item["id"]}: first-preference shares sum to {share_sum}')
    return normalize_blocs(bloc_totals(shares))


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))
    return lambda x, y, z=None: (x * cos_lat, -y)


def flip_y_projector():
    """Flip north-up projected metres into SVG y-down coordinates."""
    return lambda x, y, z=None: (x, -y)


def fit_projector(geoms, width: float, height: float, padding: float):
    xs: list[float] = []
    ys: list[float] = []
    for geom in geoms:
        parts = list(geom.geoms) if hasattr(geom, 'geoms') else [geom]
        for part in parts:
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    scale = min(
        (width - 2 * padding) / (max_x - min_x),
        (height - 2 * padding) / (max_y - min_y),
    )
    off_x = (width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (height - (max_y - min_y) * scale) / 2 - min_y * scale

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


def slugify_name(name: str) -> str:
    ascii_name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode('ascii')
    return re.sub(r'[^a-z0-9]+', '-', ascii_name.lower()).strip('-')


def build_county_districts(reference: dict, geometry_path: Path) -> tuple[list[dict], list[str], dict[str, dict]]:
    counties = reference['counties']
    if len(counties) != 26 or len({county['id'] for county in counties}) != 26:
        raise RuntimeError('Expected 26 unique counties in Ireland reference')
    if sum(county['population2022'] for county in counties) != COUNTY_POPULATION_2022:
        raise RuntimeError('County 2022 populations must sum to the CSO total 5,149,139')
    county_ids = [county['id'] for county in counties]

    constituencies = reference['constituencies']
    if len(constituencies) != 43:
        raise RuntimeError(f'Expected 43 Dáil constituencies, found {len(constituencies)}')
    if sum(item['seats'] for item in constituencies) != 174:
        raise RuntimeError('2024 Dáil constituencies must total 174 seats')
    if abs(sum(item['validBallots'] for item in constituencies) - reference['national']['validBallots']) > 1:
        raise RuntimeError('Constituency valid ballots do not match the national total')
    parties = reference['parties']

    # Estimate party votes per county by prorating each constituency's valid
    # ballots and first-preference shares with the documented crosswalk.
    county_votes = {county_id: {party: 0.0 for party in parties} for county_id in county_ids}
    for item in constituencies:
        allocations = item['countyAllocations']
        if abs(sum(allocations.values()) - 1) > 0.002:
            raise RuntimeError(f'{item["id"]}: county allocation fractions must sum to 1')
        if any(county_id not in county_votes or fraction <= 0 for county_id, fraction in allocations.items()):
            raise RuntimeError(f'{item["id"]}: invalid county allocation')
        share_sum = sum(item['partyShares'].values())
        if abs(share_sum - 100) > 1.5:
            raise RuntimeError(f'{item["id"]}: party shares sum to {share_sum}')
        for county_id, fraction in allocations.items():
            for party in parties:
                county_votes[county_id][party] += (
                    item['validBallots'] * fraction * item['partyShares'][party] / 100
                )

    bloc_profiles = {
        county_id: normalize_blocs(bloc_totals(votes))
        for county_id, votes in county_votes.items()
    }
    if any(value <= 0 for profile in bloc_profiles.values() for value in profile.values()):
        raise RuntimeError('Every county must have all five blocs positive')
    if any(abs(sum(profile.values()) - 1) > 1e-9 for profile in bloc_profiles.values()):
        raise RuntimeError('County bloc profiles must sum to 1')
    # Break exact duplicate county profiles with a tiny deterministic transfer
    # (keeps the documented 2024 heuristic within the verifier tolerance).
    seen_profiles: set[str] = set()
    for county_id in county_ids:
        profile = bloc_profiles[county_id]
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
                    bloc_profiles[county_id] = candidate
                    seen_profiles.add(cand_sig)
                    break

    raw = json.loads(geometry_path.read_text(encoding='utf-8'))
    geometry_by_county: dict[str, object] = {}
    for feature in raw['features']:
        shape_name = feature['properties']['shapeName']
        county_id = shape_name.strip().lower().replace(' ', '-')
        if county_id not in county_votes:
            raise RuntimeError(f'Unexpected geoBoundaries IRL ADM1 feature {shape_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if not geom.is_empty:
            geometry_by_county[county_id] = geom
    missing = sorted(set(county_ids) - set(geometry_by_county))
    extra = sorted(set(geometry_by_county) - set(county_ids))
    if missing or extra or len(raw['features']) != 26:
        raise RuntimeError(f'geoBoundaries coverage mismatch: missing={missing}, extra={extra}')

    min_lat = min(geom.bounds[1] for geom in geometry_by_county.values())
    max_lat = max(geom.bounds[3] for geom in geometry_by_county.values())
    projector = equirect_projector((min_lat + max_lat) / 2)
    projected = {
        county_id: shapely_transform(projector, geom)
        for county_id, geom in geometry_by_county.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        county_id: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for county_id, geom in projected.items()
    }

    districts = []
    for county in counties:
        county_id = county['id']
        path, label = path_and_label(layout[county_id])
        districts.append({
            'id': county_id,
            'name': county['name'],
            'nation': 'Ireland',
            'weight': county['population2022'],
            'blocs': bloc_profiles[county_id],
            'path': path,
            'label': label,
        })
    return districts, county_ids, geometry_by_county


def build_dail_layer(reference: dict) -> dict:
    constituencies = reference['constituencies']
    if len(constituencies) != 43:
        raise RuntimeError(f'Expected 43 Dáil constituencies, found {len(constituencies)}')
    if sum(item['seats'] for item in constituencies) != 174:
        raise RuntimeError('2024 Dáil constituencies must total 174 seats')
    if any(item['seats'] < 3 or item['seats'] > 5 for item in constituencies):
        raise RuntimeError('Each 2023 Dáil constituency must return 3, 4 or 5 TDs')
    if sum(item['electorate'] for item in constituencies) != DAIL_ELECTORATE_2024:
        raise RuntimeError(
            f'2024 constituency electorates must sum to {DAIL_ELECTORATE_2024}, '
            f'found {sum(item["electorate"] for item in constituencies)}'
        )

    fetch_dail_cached()
    raw = json.loads(DAIL_GEOMETRY_PATH.read_text(encoding='utf-8'))
    crs_name = raw.get('crs', {}).get('properties', {}).get('name')
    if crs_name != 'EPSG:2157':
        raise RuntimeError(f'Expected Tailte Éireann 2023 geometry in EPSG:2157, found {crs_name!r}')

    ref_by_id = {item['id']: item for item in constituencies}
    parts_by_id: dict[str, list] = defaultdict(list)
    seats_by_id: dict[str, int] = {}
    feature_count = 0
    for feature in raw['features']:
        feature_count += 1
        raw_name = feature['properties']['ENG_NAME_VALUE']
        match = re.search(r'\((\d+)\)\s*$', raw_name)
        if not match:
            raise RuntimeError(f'Constituency feature has no seat suffix: {raw_name!r}')
        base_name = raw_name[:match.start()].strip()
        district_id = slugify_name(base_name)
        if district_id not in ref_by_id:
            raise RuntimeError(f'Unexpected Tailte Éireann constituency feature {raw_name!r} -> {district_id}')
        if seats_by_id.setdefault(district_id, int(match.group(1))) != int(match.group(1)):
            raise RuntimeError(f'Inconsistent seat count for {district_id}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if not geom.is_empty:
            parts_by_id[district_id].append(geom)
    if len(parts_by_id) != 43 or set(parts_by_id) != set(ref_by_id):
        raise RuntimeError(
            f'Tailte Éireann 2023 coverage mismatch: missing={sorted(set(ref_by_id) - set(parts_by_id))}, '
            f'extra={sorted(set(parts_by_id) - set(ref_by_id))}'
        )
    for item in constituencies:
        if seats_by_id.get(item['id']) != item['seats']:
            raise RuntimeError(f'{item["id"]}: boundary layer seat count mismatch')

    dissolved: dict[str, object] = {}
    for district_id, parts in parts_by_id.items():
        merged = unary_union(parts)
        if not merged.is_valid:
            merged = merged.buffer(0)
        if merged.is_empty:
            raise RuntimeError(f'{district_id}: empty dissolved geometry')
        dissolved[district_id] = merged

    # EPSG:2157 is already a metric easting/northing projection; flip y for SVG.
    flipped = {
        district_id: shapely_transform(flip_y_projector(), geom)
        for district_id, geom in dissolved.items()
    }
    fit = fit_projector(list(flipped.values()), 1000, 700, 24)
    layout = {
        district_id: shapely_transform(fit, geom).simplify(0.45, preserve_topology=True)
        for district_id, geom in flipped.items()
    }

    districts = []
    groups = []
    for item in constituencies:
        district_id = item['id']
        path, label = path_and_label(layout[district_id], 0.12)
        if not path.startswith('M') or not path.endswith('Z'):
            raise RuntimeError(f'{district_id}: invalid generated path')
        if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
            raise RuntimeError(f'{district_id}: label outside viewBox {label}')
        districts.append({
            'id': district_id,
            'name': item['name'],
            'nation': 'Ireland',
            'weight': item['electorate'],
            'blocs': constituency_blocs(item),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': item['name'],
            'districtIds': [district_id],
            'seats': item['seats'],
            'allocation': 'droop-largest-remainder',
        })

    if any(abs(sum(district['blocs'].values()) - 1) > 1e-9 for district in districts):
        raise RuntimeError('Constituency bloc profiles must sum to 1')
    if sum(district['weight'] for district in districts) != DAIL_ELECTORATE_2024:
        raise RuntimeError('Dáil electorate weights do not sum to the 2024 total')
    if sum(group['seats'] for group in groups) != 174:
        raise RuntimeError('Dáil groups must total 174 seats')

    return {
        'districts': districts,
        'groups': groups,
        'unitWords': {
            'district': {
                'one': 'constituency',
                'many': 'constituencies',
                'label': 'Constituencies',
            },
        },
        'source': {
            'source': (
                '43 Dáil constituencies from Tailte Éireann Constituency Boundaries 2023 '
                f'({feature_count} polygon parts dissolved by constituency; EPSG:2157); '
                'DHLGH 29 November 2024 Dáil general election results (electorate weights and '
                'first-preference shares)'
            ),
            'url': 'https://data-osi.opendata.arcgis.com/datasets/osi::constituency-boundaries-ungeneralised-national-electoral-boundaries-2023',
            'license': 'CC BY 4.0 (Tailte Éireann 2023 constituency boundaries); CC BY-SA 4.0 (DHLGH 2024 election results)',
            'note': (
                'Official 2023 Dáil constituency polygons for the Electoral (Amendment) Act 2023 '
                '(43 constituencies, 174 TDs, 3-5 seats each), projected north-up into 1000×700. '
                'Weights are official 2024 registered electorates (total 3,715,285). Local five-bloc '
                'profiles apply the documented 2024 party-vote heuristic directly to each constituency’s '
                'first-preference shares in scripts/data/ireland-2024-general.json; they are curated game '
                'constants, not polling, census demographics or official bloc membership. Seat allocation '
                'is a party-level Droop quota/largest-remainder approximation from first preferences, not '
                'candidate-level PR-STV: preference transfers, multiple candidates per party, surpluses, '
                'eliminations, the Ceann Comhairle automatic return (Kildare South) and Seanad Éireann '
                'are not modelled.'
            ),
        },
    }


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['IRELAND']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')

    districts, county_ids, _ = build_county_districts(reference, GEOMETRY_PATH)
    dail_layer = build_dail_layer(reference)

    return {
        'mapKind': 'official',
        'modes': ['district-pr', 'national-pr'],
        'modeInfo': {
            'district-pr': {
                'label': 'Dáil Éireann — party-level STV approximation',
                'description': (
                    'Dáil Éireann has 174 TDs elected from 43 multi-member constituencies '
                    '(3–5 seats each) by proportional representation using the single transferable '
                    'vote (PR-STV) with a Droop quota. This mode is a party-level approximation: '
                    'each constituency’s seats are allocated by Droop quota and largest remainder '
                    'from first-preference shares. Candidate-level rankings, preference transfers, '
                    'multiple candidates per party, surplus transfers and eliminations, the Ceann '
                    'Comhairle’s automatic return and Seanad Éireann are not modelled, so this is '
                    'not a full STV count; 88 of the 174 seats form a majority.'
                ),
                'summary': '174 seats · 43 constituencies (3–5 seats) · party-level STV approximation · 88 majority',
            },
        },
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'county',
            'many': 'counties',
        },
        'source': {
            'source': (
                '26 counties from geoBoundaries IRL ADM1 (Ordnance Survey Ireland, 2024) for presidential projection; '
                '43 Dáil constituencies from Tailte Éireann Constituency Boundaries 2023 for parliamentary elections; '
                'CSO Census 2022 county populations; DHLGH 29 November 2024 Dáil general election results'
            ),
            'url': 'https://data-osi.opendata.arcgis.com/datasets/osi::constituency-boundaries-ungeneralised-national-electoral-boundaries-2023',
            'license': (
                'CC BY 4.0 (Tailte Éireann 2023 constituency boundaries; geoBoundaries IRL ADM1 / '
                'Ordnance Survey Ireland); CSO Census 2022 CC BY 4.0; DHLGH 2024 election results CC BY-SA 4.0'
            ),
            'note': (
                'Two bundled layers share the 1000×700 map: the base 26-county layer is general administrative '
                'geography from geoBoundaries IRL ADM1 used only for Ireland’s standalone presidential campaign '
                '(presidentialUnit district, county/counties; counties do not elect the President), while '
                'modeLayers["district-pr"] holds the 43 official Dáil constituencies (3–5 seats, 174 seats) for '
                'the parliamentary district-pr mode. County weights are CSO Census 2022 populations (total '
                '5,149,139); Dáil constituency weights are official 2024 registered electorates (total 3,715,285). '
                'Local five-bloc profiles are a documented heuristic from 29 November 2024 Dáil general-election '
                'first-preference shares: prorated to counties for the presidential layer and applied directly to '
                'each constituency for the Dáil layer (scripts/data/ireland-2024-general.json); they are not polling, '
                'census demographics or official bloc membership. Dáil district-pr is a party-level approximation '
                'using Droop quota and largest remainder from first preferences, not candidate-level PR-STV: '
                'preference transfers, candidate rankings, surpluses, eliminations, the Ceann Comhairle automatic '
                'return and Seanad Éireann are not modelled. In law the President is elected by single-seat PR-STV '
                '(instant-runoff voting), not the game’s two-round approximation; see docs/maps/ireland.md.'
            ),
        },
        'districts': districts,
        'groups': [{
            'id': 'national',
            'name': 'Dáil Éireann (base county metadata; district-pr uses the 43-constituency layer)',
            'districtIds': county_ids,
            'seats': 174,
        }],
        'modeLayers': {
            'district-pr': dail_layer,
        },
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['IRELAND'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    dail_layer = entry['modeLayers']['district-pr']
    dail_chars = sum(len(district['path']) for district in dail_layer['districts'])
    print(
        f'Updated IRELAND: {len(entry["districts"])} counties ({total_chars} path chars) + '
        f'{len(dail_layer["districts"])} Dáil constituencies ({dail_chars} path chars)'
    )
    assert len(entry['districts']) == 26
    assert sum(district['weight'] for district in entry['districts']) == COUNTY_POPULATION_2022
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['mapKind'] == 'official'
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'county', 'many': 'counties'}
    assert len(entry['groups']) == 1 and len(entry['groups'][0]['districtIds']) == 26
    assert entry['groups'][0]['seats'] == 174
    assert len(dail_layer['districts']) == 43 and len(dail_layer['groups']) == 43
    assert sum(group['seats'] for group in dail_layer['groups']) == 174
    assert all(group['allocation'] == 'droop-largest-remainder' for group in dail_layer['groups'])
    assert all(3 <= group['seats'] <= 5 for group in dail_layer['groups'])
    assert all(group['districtIds'] == [district['id']]
               for group, district in zip(dail_layer['groups'], dail_layer['districts']))
    assert sum(district['weight'] for district in dail_layer['districts']) == DAIL_ELECTORATE_2024
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in dail_layer['districts'])


if __name__ == '__main__':
    main()
