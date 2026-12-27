#!/usr/bin/env python3
"""Build the Ireland county map in src/data/districts.json.

The map has 26 real county polygons from geoBoundaries IRL ADM1 (Ordnance
Survey Ireland, 2024, CC BY 4.0), projected north-up into the shared
1000 x 700 SVG space. It exists to give Ireland's standalone presidential
campaign a local projection/results/reveal layer; no district-FPTP or
district-PR parliamentary mode is offered, so the map carries only
`national-pr` in `modes`, `presidentialUnit: "district"` and county labels.
In law Ireland's President is elected by single-seat proportional
representation by means of the single transferable vote (instant-runoff
voting); the game uses the generic two-round system only as an inaccurate,
explicitly documented approximation.

Weights are CSO Census 2022 county populations (total 5,149,139). Local
five-bloc profiles are a documented heuristic from the 29 November 2024 Dáil
general election first-preference shares by 43 constituencies, prorated to
counties with the crosswalk in scripts/data/ireland-2024-general.json. They
are not official presidential returns, polling or census demographics.

The builder reads scripts/data/ireland-2024-general.json, verifies its
national totals and county crosswalk, and replaces only countries.IRELAND in
src/data/districts.json, preserving every other country and top-level field.

Usage: python3 scripts/build-ireland-district-data.py
"""
from __future__ import annotations

import json
import math
import subprocess
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/ireland-2024-general.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/ireland')
CACHE.mkdir(parents=True, exist_ok=True)
GEOMETRY_PATH = CACHE / 'irl-adm1.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/IRL/ADM1/'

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


def normalize_blocs(totals: dict[str, float]) -> dict[str, float]:
    total = sum(totals.get(bloc, 0.0) for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('County bloc profile has no positive estimated votes')
    values = {}
    for bloc in BLOC_IDS:
        value = float(totals.get(bloc, 0.0))
        if value < 0:
            raise RuntimeError(f'Negative estimated votes for {bloc}')
        # Tiny floor keeps all five game blocs represented in every county.
        values[bloc] = value if value > 0 else total * 0.002
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))
    return lambda x, y, z=None: (x * cos_lat, -y)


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


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['IRELAND']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')

    counties = reference['counties']
    if len(counties) != 26 or len({county['id'] for county in counties}) != 26:
        raise RuntimeError('Expected 26 unique counties in Ireland reference')
    if sum(county['population2022'] for county in counties) != 5149139:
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

    raw = json.loads(GEOMETRY_PATH.read_text(encoding='utf-8'))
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

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'county',
            'many': 'counties',
        },
        'source': {
            'source': (
                '26 counties from geoBoundaries IRL ADM1 (Ordnance Survey Ireland, 2024); '
                'CSO Census 2022 county populations; DHLGH 29 November 2024 Dáil general election results'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/IRL/ADM1/',
            'license': (
                'CC BY 4.0 (geoBoundaries IRL ADM1 / Ordnance Survey Ireland); '
                'CSO Census 2022 CC BY 4.0; DHLGH election results CC BY-SA 4.0'
            ),
            'note': (
                '26 administrative county polygons projected north-up into 1000×700; mapKind is admin because '
                'county boundaries are general administrative geography, not official presidential electoral '
                'boundaries (the Irish presidency is a single nationwide contest). Weights are CSO Census 2022 '
                'county populations (total 5,149,139). Local blocs are a documented heuristic from 29 November 2024 '
                'Dáil general-election first-preference shares by 43 constituencies, prorated to counties using the '
                'crosswalk in scripts/data/ireland-2024-general.json; they are not polling, census demographics or '
                'official presidential returns. The map is used only as a local projection/results/reveal layer for '
                'Ireland’s standalone presidential campaign (presidentialUnit district, county/counties); no district '
                'parliamentary mode is offered and the single 174-seat group is dormant schema metadata. In law '
                'Ireland’s President is elected by single-seat PR-STV (instant-runoff voting), not the game’s '
                'two-round approximation; see docs/presidential-elections.md and docs/maps/ireland.md.'
            ),
        },
        'districts': districts,
        'groups': [{
            'id': 'national',
            'name': 'Dáil Éireann (not modelled; map is for presidential projection)',
            'districtIds': county_ids,
            'seats': 174,
        }],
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
    print(f'Updated IRELAND: {len(entry["districts"])} counties, {total_chars} path chars')
    assert len(entry['districts']) == 26
    assert sum(district['weight'] for district in entry['districts']) == 5149139
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'county', 'many': 'counties'}
    assert len(entry['groups']) == 1 and len(entry['groups'][0]['districtIds']) == 26
    assert entry['groups'][0]['seats'] == 174


if __name__ == '__main__':
    main()
