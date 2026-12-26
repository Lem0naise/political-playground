#!/usr/bin/env python3
"""Build the Czechia Chamber of Deputies district map in src/data/districts.json.

Czechia elects 200 deputies in 14 multi-member electoral regions (13 kraje and
Prague). The bundled map uses the 14 regional boundaries from geoBoundaries
CZE ADM1 (Czech Office for Surveying / ČÚZK, CC BY 4.0), projected north-up
into the shared 1000 x 700 SVG space.

Reference data in scripts/data/czechia-2025-chamber.json is a committed snapshot
of official Czech Statistical Office (ČSÚ) / volby.gov.cz results from the
3-4 October 2025 Chamber election: regional registered voters (map weights),
valid votes, party votes, and the official 2025 §48 regional seat apportionment
(200 seats total). The script verifies the §48 apportionment formula against
the official table.

Local game bloc profiles are derived from the 2025 regional party votes with a
documented party-to-bloc heuristic over Czechia's five game blocs (see docs/maps/czechia.md).
They are a historical-vote abstraction, not survey data or a prediction.

Approximation note: since Act No. 189/2021 Sb. (following Constitutional Court
judgment Pl. ÚS 44/17), Czech Chamber elections use a two-scrutiny Imperiali
quota system, not D'Hondt. The game engine only supports highest-averages/quota
methods via district-pr, so this config uses allocation "d-hondt" per region as
the closest existing-engine approximation and models the 5% party / 8% coalition
thresholds; the legal 11% threshold for three-or-more-party coalitions and the
two-scrutiny national leftovers are not modelled.

Usage: python3 scripts/build-czechia-district-data.py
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
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
REFERENCE_PATH = ROOT / 'scripts/data/czechia-2025-chamber.json'
CACHE = Path('/tmp/opencode/geo/czechia')
CACHE.mkdir(parents=True, exist_ok=True)
GEOMETRY_PATH = CACHE / 'cze-adm1.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/CZE/ADM1/'

BLOC_IDS = [
    'industrial_loyalists',
    'liberal_modernizers',
    'market_conservatives',
    'nationalist_sovereigntists',
    'pragmatic_motorists',
]

# 2025 Chamber party list (official KSTRANA code) -> game bloc heuristic.
# The five game bloc weights in public/data/countries.json (34/22/23/14/7)
# mirror the 2025 national result: ANO ~34%, SPOLU ~23%, STAN+Pirates ~20%,
# SPD+Stačilo!+PŘÍSAHA+small lists ~15%, Motoristé ~7%. This is a documented
# calibration heuristic, not an official demographic classification.
PARTY_TO_BLOC = {
    '22': 'industrial_loyalists',       # ANO 2011
    '11': 'market_conservatives',       # SPOLU (ODS, KDU-ČSL, TOP 09)
    '23': 'liberal_modernizers',        # STAN
    '16': 'liberal_modernizers',        # Piráti
    '20': 'pragmatic_motorists',        # Motoristé sobě
    '6': 'nationalist_sovereigntists',  # SPD
    '25': 'nationalist_sovereigntists', # Stačilo!
    '8': 'nationalist_sovereigntists',  # PŘÍSAHA
    # All other small lists fall into the residual nationalist/protest bucket.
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
        raise RuntimeError('No geoBoundaries geometry URL in CZE ADM1 metadata')
    print(f'Downloading {download}')
    subprocess.run(
        ['curl', '-fsSL', '-A', 'Mozilla/5.0', '-o', str(GEOMETRY_PATH), download],
        check=True,
    )


def normalize_blocs(totals: dict[str, float]) -> dict[str, float]:
    total = sum(totals.get(bloc, 0.0) for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Bloc profile has no positive votes')
    rounded = {bloc: round(totals.get(bloc, 0.0) / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def verify_apportionment(reference: dict) -> None:
    regions = reference['regions']
    if len(regions) != 14 or sum(region['seats'] for region in regions) != 200:
        raise RuntimeError('Czechia reference must contain 14 regions totalling 200 seats')
    total_valid = sum(region['validVotes'] for region in regions)
    if total_valid != reference['national']['validVotes']:
        raise RuntimeError('Regional valid votes do not sum to the national total')
    if sum(region['registeredVoters'] for region in regions) != reference['national']['registeredVoters']:
        raise RuntimeError('Regional registered voters do not sum to the national total')
    mandate_number = math.floor(total_valid / 200 + 0.5)
    if mandate_number != reference['national']['mandateNumber']:
        raise RuntimeError(f'Mandate number mismatch: computed {mandate_number}, reference {reference["national"]["mandateNumber"]}')
    base = {region['number']: region['validVotes'] // mandate_number for region in regions}
    remainders = {region['number']: region['validVotes'] % mandate_number for region in regions}
    leftover = 200 - sum(base.values())
    for region in sorted(regions, key=lambda item: (-remainders[item['number']], item['number']))[:leftover]:
        base[region['number']] += 1
    mismatches = [
        (region['number'], base[region['number']], region['seats'])
        for region in regions if base[region['number']] != region['seats']
    ]
    if mismatches:
        raise RuntimeError(f'§48 regional apportionment mismatch: {mismatches}')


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
    verify_apportionment(reference)
    regions = reference['regions']

    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = {bloc['id'] for bloc in countries['CZECHIA']['blocs']}
    if set(BLOC_IDS) != known_blocs:
        raise RuntimeError(f'Czechia bloc mismatch: expected {sorted(known_blocs)}, got {sorted(BLOC_IDS)}')

    raw = json.loads(GEOMETRY_PATH.read_text(encoding='utf-8'))
    geometry_by_feature = {}
    for feature in raw['features']:
        iso = feature['properties']['shapeISO']
        # geoBoundaries uses ISO 3166-2 codes such as CZ-10; snapshot uses CZ010.
        digits = ''.join(ch for ch in iso if ch.isdigit())
        code = f'CZ{int(digits):03d}'
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if not geom.is_empty:
            geometry_by_feature[code] = geom

    expected_codes = {region['code'] for region in regions}
    missing = sorted(expected_codes - set(geometry_by_feature))
    extra = sorted(set(geometry_by_feature) - expected_codes)
    if missing or extra:
        raise RuntimeError(f'Czechia geoBoundaries coverage mismatch: missing={missing}, extra={extra}')

    projector = equirect_projector(49.8)
    projected = {
        region['code']: shapely_transform(projector, geometry_by_feature[region['code']])
        for region in regions
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        code: shapely_transform(fit, geom) for code, geom in projected.items()
    }

    districts = []
    groups = []
    for region in regions:
        geom = layout[region['code']].simplify(0.35, preserve_topology=True)
        path, label = path_and_label(geom)
        party_votes = region['partyVotes']
        if abs(sum(party_votes.values()) - region['validVotes']) > 0:
            raise RuntimeError(f'{region["id"]}: party votes do not sum to valid votes')
        bloc_totals = {bloc: 0.0 for bloc in BLOC_IDS}
        for code, votes in party_votes.items():
            bloc = PARTY_TO_BLOC.get(code, 'nationalist_sovereigntists')
            bloc_totals[bloc] += votes
        bloc_shares = normalize_blocs(bloc_totals)
        districts.append({
            'id': region['id'],
            'name': region['name'],
            'weight': region['registeredVoters'],
            'blocs': bloc_shares,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': region['id'],
            'name': region['name'],
            'districtIds': [region['id']],
            'seats': region['seats'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'thresholds': {'party': 5, 'coalition': 8},
        # Presidential campaigns use the same 14 region polygons as local
        # projection/map/reveal units; the legal election is one nationwide
        # electoral district and regions are a reporting layer only.
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {'one': 'region', 'many': 'regions'},
        'source': {
            'source': 'geoBoundaries CZE ADM1 (Czech Office for Surveying, ČÚZK); 2025 Chamber of Deputies results and §48 regional apportionment from the Czech Statistical Office (volby.gov.cz)',
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/CZE/ADM1/',
            'license': 'CC BY 4.0 (geoBoundaries CZE ADM1 / Czech Office for Surveying); ČSÚ / volby.gov.cz open data with attribution',
            'note': (
                '14 real administrative region (kraj) polygons projected north-up into 1000×700; mapKind is admin because '
                'the geometry is the ČÚZK administrative region layer, although Czech law uses the 14 regions as the electoral '
                'constituencies. Weights are official 2025 registered voters per region (total 8,253,316). District seat counts '
                'are the official 2025 §48 apportionment (total 200); real seats are recalculated from valid votes at each election. '
                'Local blocs are a documented heuristic from 2025 regional party votes. Electoral approximation: the game uses '
                'D’Hondt per region and 5% / 8% thresholds, while current law (Act 247/1995 Sb. as amended from 2021) uses a '
                'two-scrutiny Imperiali quota, an 11% three-or-more-party coalition threshold, and a threshold fallback that are not modelled. '
                'For presidential campaigns the 14 regions also serve as regional projection/map/reveal units (presidentialUnit district), '
                'a reporting layer only: Czech presidential elections use one nationwide electoral district.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Deputies (regional PR)',
                'description': 'Czechia’s 200 Chamber of Deputies seats are elected in 14 multi-member regional constituencies (13 kraje plus Prague). This game approximation allocates each region’s seats by D’Hondt highest averages with a nationwide 5% party / 8% coalition threshold; 101 seats form a majority. Current Czech law uses a two-scrutiny Imperiali quota rather than D’Hondt and an 11% threshold for three-or-more-party coalitions, which are not modelled. Regional seat counts use the official 2025 apportionment.',
                'summary': '200 seats · 14 regions · D’Hondt approximation · 5% / 8% threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['CZECHIA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated CZECHIA: {len(entry["districts"])} regions, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 14 and len(entry['groups']) == 14 and total_seats == 200
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'region', 'many': 'regions'}


if __name__ == '__main__':
    main()
