#!/usr/bin/env python3
"""Build the PORTUGAL Assembly of the Republic map in src/data/districts.json.

Current law (checked 26 December 2026):
  Lei n.º 14/79, de 16 de maio (Lei Eleitoral da Assembleia da República),
  arts. 12-16, as amended. The Assembly has 230 deputies elected in 22
  constituencies: the 18 mainland administrative districts, the Azores and
  Madeira autonomous regions, and the two emigration constituencies (Europe
  and Rest of World / Fora da Europa), each electing 2 deputies.
  - 226 domestic seats are distributed among the 20 domestic constituencies
    in proportion to registered electors using the D'Hondt highest-average
    method (art. 13).
  - Each constituency allocates its seats by D'Hondt on the constituency vote,
    with no legal threshold (art. 16).
  The latest official apportionment is CNE Mapa Oficial n.º 1/2025 (DR 1.ª
  série n.º 58, 24 March 2025), based on the 20 March 2025 electoral roll.
  Mapa Oficial n.º 2-A/2025 (DR 1.ª série n.º 104-A, 31 May 2025) supplies the
  official 18 May 2025 constituency results. The script asserts that D'Hondt
  on the 20 domestic elector weights reproduces the official 226 domestic
  seat table exactly.

Geometry:
  geoBoundaries PRT ADM1 (DG Territory, ODbL 1.0; boundary year 2016,
  simplified GeoJSON), cached at
  /tmp/opencode/geo/portugal/prt-adm1-simplified.geojson (not committed).
  The 18 mainland districts are projected equirectangularly at 39.5°N with
  y = -lat (north up) into the main 1000 x 700 panel. Azores and Madeira use
  their real polygons in enlarged north-up insets (the raw archipelagos lie
  far southwest of the mainland and would shrink it dramatically). Europe and
  Rest of World are clearly labelled schematic, non-geographic inset tiles.
  mapKind is "admin" because the source is the administrative district layer.

Presidential mode:
  The presidential election is a single nationwide constituency with a
  two-round absolute majority (CRP art. 126; LEPR arts. 7-11). The 22
  constituencies are reused as an analytical local projection/map layer via
  presidentialUnit "district" and presidentialUnitLabels
  constituency/constituencies, including the two schematic overseas tiles.

Local blocs:
  Each constituency's five game bloc shares come from the official 18 May 2025
  valid votes (VVE): PS -> urban_socialists, AD -> conservative_traditionalists
  (including the PSD/CDS/PPM list in Azores), Chega -> anti_establishment_
  nationalists, IL -> liberal_reformists, and all remaining lists folded into
  radical_progressives as the residual. This is a documented party-vote-to-bloc
  heuristic, not census data or a forecast.

Usage: python3 scripts/build-portugal-district-data.py
"""
from __future__ import annotations

import json
import math
import os
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/portugal-2025-results.json'
CACHE_DIR = Path('/tmp/opencode/geo/portugal')
CACHE_DIR.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE_DIR / 'prt-adm1-simplified.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/PRT/ADM1/'

BLOC_IDS = [
    'urban_socialists',
    'conservative_traditionalists',
    'anti_establishment_nationalists',
    'liberal_reformists',
    'radical_progressives',
]

MAIN_BOX = (30.0, 20.0, 480.0, 660.0)
AZORES_BOX = (540.0, 32.0, 430.0, 190.0)
MADEIRA_BOX = (540.0, 238.0, 260.0, 250.0)
# Schematic non-geographic tiles: (x0, y0, x1, y1)
EUROPE_TILE = (540.0, 528.0, 965.0, 598.0)
REST_OF_WORLD_TILE = (540.0, 612.0, 965.0, 682.0)


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Fetching metadata from {META_URL}')
    request = urllib.request.Request(META_URL, headers={'User-Agent': 'political-playground-portugal-builder/1.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        meta = json.loads(response.read().decode('utf-8'))
    download = meta.get('simplifiedGeometryGeoJSON') or meta.get('gjDownloadURL')
    if not download:
        raise RuntimeError('No geometry URL in geoBoundaries PRT ADM1 metadata')
    print(f'Downloading {download}')
    request = urllib.request.Request(download, headers={'User-Agent': 'political-playground-portugal-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def derive_blocs(constituency: dict) -> dict[str, float]:
    votes = constituency['votes']
    valid = constituency['validVotes']
    other = valid - votes['ad'] - votes['ps'] - votes['ch'] - votes['il']
    if other < 0:
        raise RuntimeError(f"{constituency['id']}: party votes exceed valid votes")
    return normalize_blocs([
        votes['ps'],
        votes['ad'],
        votes['ch'],
        votes['il'],
        other,
    ])


def allocate_dhondt(entries: list[tuple[str, float]], seats: int) -> dict[str, int]:
    allocation = {name: 0 for name, _ in entries}
    for _ in range(seats):
        best: str | None = None
        best_quotient = -1.0
        best_weight = -1.0
        for name, weight in entries:
            quotient = weight / (allocation[name] + 1)
            if quotient > best_quotient + 1e-12 or (
                abs(quotient - best_quotient) <= 1e-12 and weight > best_weight
            ):
                best = name
                best_quotient = quotient
                best_weight = weight
        if best is None:
            break
        allocation[best] += 1
    return allocation


def validate_reference(constituencies: list[dict], meta: dict) -> None:
    if len(constituencies) != 22:
        raise RuntimeError(f'Expected 22 constituencies, found {len(constituencies)}')
    if sum(c['seats'] for c in constituencies) != 230:
        raise RuntimeError('Constituency seat counts do not sum to 230')
    if sum(c['electors'] for c in constituencies) != 10_850_615:
        raise RuntimeError('Elector weights do not sum to the official 10,850,615')
    if sum(c['validVotes'] for c in constituencies) != 6_059_321:
        raise RuntimeError('Valid votes do not sum to the official 6,059,321')
    for key in ('ad', 'ps', 'ch', 'il'):
        actual = sum(c['votes'][key] for c in constituencies)
        if actual != meta['totalsByList'][key]:
            raise RuntimeError(f'{key}: reference vote total {actual} != {meta["totalsByList"][key]}')
    domestic = [c for c in constituencies if c['geoIso'] is not None]
    emigration = [c for c in constituencies if c['geoIso'] is None]
    if len(domestic) != 20 or len(emigration) != 2:
        raise RuntimeError('Expected 20 domestic and 2 emigration constituencies')
    if [c['seats'] for c in emigration] != [2, 2]:
        raise RuntimeError('Europe and Rest of World must elect 2 deputies each')
    computed = allocate_dhondt([(c['id'], c['electors']) for c in domestic], 226)
    mismatches = {
        c['id']: (computed[c['id']], c['seats'])
        for c in domestic
        if computed[c['id']] != c['seats']
    }
    if mismatches:
        raise RuntimeError(f'Statutory D\'Hondt apportionment mismatch: {mismatches}')


def equirect_projector(mid_lat_deg: float):
    """North-up equirectangular projection (SVG y grows downward)."""
    cos_lat = math.cos(math.radians(mid_lat_deg))

    def project(x, y, z=None):
        return x * cos_lat, -y

    return project


def keep_parts(geom, min_area: float):
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    return MultiPolygon(kept) if len(kept) > 1 else kept[0]


def fit_projector(geoms, box: tuple[float, float, float, float], padding: float):
    x0, y0, width, height = box
    xs: list[float] = []
    ys: list[float] = []
    for geom in geoms:
        parts = list(geom.geoms) if hasattr(geom, 'geoms') else [geom]
        for part in parts:
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    inner_w = width - 2 * padding
    inner_h = height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = x0 + (width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = y0 + (height - (max_y - min_y) * scale) / 2 - min_y * scale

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


def rect_path(box: tuple[float, float, float, float]) -> str:
    x0, y0, x1, y1 = box
    return (
        f'M{x0:.1f} {y0:.1f}L{x1:.1f} {y0:.1f}'
        f'L{x1:.1f} {y1:.1f}L{x0:.1f} {y1:.1f}Z'
    )


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text())
    constituencies = reference['constituencies']
    validate_reference(constituencies, reference['meta'])

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    island_isos = {'PT-20', 'PT-30'}
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        iso = feature['properties'].get('shapeISO')
        if not iso:
            continue
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        # Drop tiny rocks/islets. Mainland districts: parts < 0.0005 deg²;
        # archipelagos: keep major islands and larger islets above 0.00025 deg²
        # (this drops Madeira's far-south Selvagens rocks, which would otherwise
        # shrink the main island in the inset).
        raw_geoms[iso] = keep_parts(geom, 0.00025 if iso in island_isos else 0.0005)

    expected_isos = {c['geoIso'] for c in constituencies if c['geoIso']}
    if set(raw_geoms) != expected_isos:
        missing = sorted(expected_isos - set(raw_geoms))
        extra = sorted(set(raw_geoms) - expected_isos)
        raise RuntimeError(f'PRT ADM1 coverage mismatch: missing={missing}, extra={extra}')

    project = equirect_projector(39.5)
    projected = {
        iso: shapely_transform(project, geom)
        for iso, geom in raw_geoms.items()
    }

    mainland_isos = [c['geoIso'] for c in constituencies if c['region'] == 'Mainland']
    azores_iso = next(c['geoIso'] for c in constituencies if c['id'] == 'azores')
    madeira_iso = next(c['geoIso'] for c in constituencies if c['id'] == 'madeira')

    main_fit = fit_projector([projected[iso] for iso in mainland_isos], MAIN_BOX, 24)
    layout = {
        iso: shapely_transform(main_fit, projected[iso])
        for iso in mainland_isos
    }
    azores_fit = fit_projector([projected[azores_iso]], AZORES_BOX, 10)
    layout[azores_iso] = shapely_transform(azores_fit, projected[azores_iso])
    madeira_fit = fit_projector([projected[madeira_iso]], MADEIRA_BOX, 12)
    layout[madeira_iso] = shapely_transform(madeira_fit, projected[madeira_iso])

    districts = []
    for constituency in constituencies:
        district = {
            'id': constituency['id'],
            'name': constituency['name'],
            'nation': 'Portugal',
            'region': constituency['region'],
            'weight': constituency['electors'],
            'blocs': derive_blocs(constituency),
        }
        iso = constituency['geoIso']
        if iso is not None:
            is_inset = constituency['id'] in ('azores', 'madeira')
            tolerance = 0.16 if is_inset else 0.38
            min_area = 0.05 if is_inset else 0.15
            geom = layout[iso].simplify(tolerance, preserve_topology=True)
            path, label = path_and_label(geom, min_area)
            district['path'] = path
            district['label'] = label
        elif constituency['id'] == 'europe':
            district['path'] = rect_path(EUROPE_TILE)
            district['label'] = [round((EUROPE_TILE[0] + EUROPE_TILE[2]) / 2, 1),
                                 round((EUROPE_TILE[1] + EUROPE_TILE[3]) / 2, 1)]
        elif constituency['id'] == 'rest-of-world':
            district['path'] = rect_path(REST_OF_WORLD_TILE)
            district['label'] = [round((REST_OF_WORLD_TILE[0] + REST_OF_WORLD_TILE[2]) / 2, 1),
                                 round((REST_OF_WORLD_TILE[1] + REST_OF_WORLD_TILE[3]) / 2, 1)]
        else:
            raise RuntimeError(f'No geometry strategy for {constituency["id"]}')
        districts.append(district)

    groups = [
        {
            'id': constituency['id'],
            'name': constituency['name'],
            'districtIds': [constituency['id']],
            'seats': constituency['seats'],
            'allocation': 'd-hondt',
        }
        for constituency in constituencies
    ]

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': { 'one': 'constituency', 'many': 'constituencies' },
        'source': {
            'source': 'Constituency geometry from geoBoundaries PRT ADM1 (DG Territory, ODbL 1.0); seat apportionment and elector weights from CNE Mapa Oficial n.º 1/2025 under Lei n.º 14/79 arts. 12-16; 18 May 2025 constituency votes from CNE Mapa Oficial n.º 2-A/2025',
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/PRT/ADM1/',
            'license': 'Open Data Commons Open Database License (ODbL) 1.0 (geometry); official Portuguese electoral data (CNE / Diário da República)',
            'note': 'Real 18 mainland district and Azores/Madeira administrative polygons in a north-up equirectangular projection; Azores and Madeira are enlarged real-geometry insets. Europe and Rest of World are clearly labelled schematic non-geographic inset tiles. mapKind is admin because the geometry is the administrative district layer. Local bloc profiles are derived from official 2025 constituency votes mapped to the five game blocs (documented approximation).',
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Assembly of the Republic (D’Hondt)',
                'description': 'Portugal elects 230 deputies in 22 constituencies: the 18 mainland districts, Azores, Madeira, Europe and Rest of World (226 domestic seats plus 2 seats each for the two emigration constituencies). Each constituency allocates its apportioned seats by D’Hondt highest averages with no legal threshold; 116 seats form a majority.',
                'summary': '230 seats · 22 constituencies · D’Hondt · no legal threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    before = {key: value for key, value in data['countries'].items() if key != 'PORTUGAL'}
    entry = build_entry()
    data['countries']['PORTUGAL'] = entry
    for key, value in before.items():
        if data['countries'].get(key) != value:
            raise RuntimeError(f'Refusing to overwrite unrelated country {key}')
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    os.replace(temp_path, DISTRICTS_PATH)

    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated PORTUGAL: {len(entry["districts"])} constituencies, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 22 and len(entry['groups']) == 22 and total_seats == 230
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'constituency', 'many': 'constituencies'}
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(group['allocation'] == 'd-hondt' and group.get('threshold') is None for group in entry['groups'])
    assert sorted(len(group['districtIds']) for group in entry['groups']) == [1] * 22


if __name__ == '__main__':
    main()
