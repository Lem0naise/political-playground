#!/usr/bin/env python3
"""Build the Chile 16-region presidential map entry in src/data/districts.json.

Chile has no parliamentary district-election mode in the game: the national
Congress is represented by the existing national-vote (national-pr) campaign.
The standalone presidential campaign, however, is a two-round national popular
vote whose results SERVEL publishes with a breakdown for Chile's 16
administrative regions. This builder adds only that 16-region analytical
layer (`mapKind: "admin"`, `modes: ["national-pr"]`) so presidential
projection, the Campaign Desk map, results, Declaration Night and saves can
show regional projections anchored to the national vote. Regions are not
presidential constituencies or an electoral college.

Geometry:
  geoBoundaries CHL ADM1 (boundary ID CHL-ADM1-47653553, boundary year 2020,
  source Biblioteca del Congreso Nacional de Chile / OCHA ROLAC, licence
  CC BY 3.0 IGO), simplified GeoJSON cached under /tmp/opencode/geo/chile/.
  The source shapeNames use mojibake (UTF-8 read as Latin-1); the builder
  repairs them and matches all 16 features explicitly. Remote Pacific island
  polygons belonging to Valparaíso (Easter Island, Juan Fernández,
  Desventuradas, Sala y Gómez) are excluded for legibility because fitting
  them at true scale would shrink continental Chile to a thin strip; the
  source note and docs/maps/chile.md record that omission.

Weights:
  Official 2024 Census population by region (INE, Censo de Población y Vivienda
  2024, Cuadro 1, published 27 March 2025), total 18,480,432.

Local bloc profiles:
  Derived from the official SERVEL preliminary 2025 presidential first-round
  regional candidate votes (PRELIMINARES_PRESIDENTE_DE_LA_REPUBLICA_En_Chile.xlsx,
  20 November 2025, 99.99% of tables) through the fixed candidate-to-bloc
  heuristic below over Chile's five existing game blocs. These are curated
  approximations of real electoral geography, not polling or official bloc
  membership. The raw reference snapshot lives in
  scripts/data/chile-regions-2025.json.

The builder replaces only countries.CHILE in src/data/districts.json and
preserves every other country and top-level field, writing atomically.

Usage: python3 scripts/build-chile-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/chile-regions-2025.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE_DIR = Path('/tmp/opencode/geo/chile')
CACHE_DIR.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE_DIR / 'chl-adm1-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/CHL/ADM1/geoBoundaries-CHL-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'radical_student_left',
    'center_left_concertacion',
    'traditional_right_elite',
    'hardline_nationalist_right',
    'disenchanted_working_class',
]

# Fixed heuristic mapping from the eight 2025 presidential candidates to the
# five existing Chile game blocs. Every candidate row sums to 1; votes are
# normalised to a regional bloc profile. These weights are a documented
# modelling choice, not official party-bloc membership.
CANDIDATE_TO_BLOCS = {
    'JEANNETTE JARA ROMAN': {
        'radical_student_left': 0.45,
        'center_left_concertacion': 0.55,
    },
    'JOSE ANTONIO KAST RIST': {
        'hardline_nationalist_right': 0.90,
        'traditional_right_elite': 0.10,
    },
    'FRANCO PARISI FERNANDEZ': {
        'disenchanted_working_class': 0.75,
        'hardline_nationalist_right': 0.15,
        'traditional_right_elite': 0.10,
    },
    'JOHANNES KAISER BARENTS-VON HOHENHAGEN': {
        'hardline_nationalist_right': 0.75,
        'traditional_right_elite': 0.20,
        'disenchanted_working_class': 0.05,
    },
    'EVELYN MATTHEI FORNET': {
        'traditional_right_elite': 0.90,
        'hardline_nationalist_right': 0.10,
    },
    'HAROLD MAYNE-NICHOLLS SECUL': {
        'center_left_concertacion': 0.45,
        'traditional_right_elite': 0.35,
        'disenchanted_working_class': 0.20,
    },
    'MARCO ANTONIO ENRIQUEZ-OMINAMI GUMUCIO': {
        'radical_student_left': 0.55,
        'center_left_concertacion': 0.35,
        'disenchanted_working_class': 0.10,
    },
    'EDUARDO ANTONIO ARTES BRICHETTI': {
        'radical_student_left': 0.90,
        'disenchanted_working_class': 0.10,
    },
}

# Decoded geoBoundaries CHL ADM1 shapeName -> district id.
GEO_FEATURE_IDS = {
    'Región de Arica y Parinacota': 'arica-y-parinacota',
    'Región de Tarapacá': 'tarapaca',
    'Región de Antofagasta': 'antofagasta',
    'Región de Atacama': 'atacama',
    'Región de Coquimbo': 'coquimbo',
    'Región de Valparaíso': 'valparaiso',
    'Región Metropolitana de Santiago': 'metropolitana-de-santiago',
    "Región del Libertador Bernardo O'Higgins": 'ohiggins',
    'Región del Maule': 'maule',
    'Región de Ñuble': 'nuble',
    'Región del Bío-Bío': 'biobio',
    'Región de La Araucanía': 'la-araucania',
    'Región de Los Ríos': 'los-rios',
    'Región de Los Lagos': 'los-lagos',
    'Región de Aysén del Gral.Ibañez del Campo': 'aysen',
    'Región de Magallanes y Antártica Chilena': 'magallanes',
}

EXPECTED_POPULATION = 18_480_432
EXPECTED_REGIONS = 16
# Drop remote Pacific islands west of this longitude (Easter Island, Juan
# Fernández, Desventuradas, Sala y Gómez) so continental Chile fills the map.
MIN_KEPT_LONGITUDE = -76.0
MIN_PART_AREA = 0.01  # square degrees, before projection


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'political-playground-chile-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def decode_shape_name(name: str) -> str:
    try:
        repaired = name.encode('latin-1').decode('utf-8')
        return repaired
    except (UnicodeEncodeError, UnicodeDecodeError):
        return name


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values[bloc] for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Chile region has no mapped presidential votes')
    rounded = {bloc: round(values[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def derive_blocs(votes: dict[str, int]) -> dict[str, float]:
    values = {bloc: 0.0 for bloc in BLOC_IDS}
    for candidate, candidate_votes in votes.items():
        weights = CANDIDATE_TO_BLOCS.get(candidate)
        if weights is None:
            raise RuntimeError(f'No bloc mapping for candidate {candidate}')
        for bloc, weight in weights.items():
            values[bloc] += candidate_votes * weight
    return normalize_blocs(values)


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
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['CHILE']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Chile bloc mismatch: {known_blocs} != {BLOC_IDS}')

    for candidate, weights in CANDIDATE_TO_BLOCS.items():
        if abs(sum(weights.values()) - 1.0) > 1e-9:
            raise RuntimeError(f'Bloc weights for {candidate} do not sum to 1')
        if any(bloc not in BLOC_IDS for bloc in weights):
            raise RuntimeError(f'Bloc mapping for {candidate} uses unknown bloc')

    regions = reference['regions']
    if len(regions) != EXPECTED_REGIONS:
        raise RuntimeError(f'Expected {EXPECTED_REGIONS} regions, found {len(regions)}')
    if len({region['id'] for region in regions}) != EXPECTED_REGIONS:
        raise RuntimeError('Duplicate region id in Chile reference')
    if sum(region['population2024'] for region in regions) != EXPECTED_POPULATION:
        raise RuntimeError(f'2024 Census population weights must sum to {EXPECTED_POPULATION}')
    reference_candidates = [candidate['workbookName'] for candidate in reference['candidates']]
    if set(reference_candidates) != set(CANDIDATE_TO_BLOCS):
        raise RuntimeError('Reference candidate list does not match bloc heuristic')
    total_valid = 0
    for region in regions:
        votes = region['votes2025']
        if set(votes) != set(CANDIDATE_TO_BLOCS):
            raise RuntimeError(f"{region['id']}: candidate vote keys mismatch")
        if any(not isinstance(value, int) or value < 0 for value in votes.values()):
            raise RuntimeError(f"{region['id']}: invalid candidate vote value")
        if sum(votes.values()) != region['validVotes2025']:
            raise RuntimeError(f"{region['id']}: candidate votes do not sum to valid votes")
        total_valid += region['validVotes2025']
    if total_valid != 12_903_711:
        raise RuntimeError(f'Unexpected preliminary national valid vote total: {total_valid}')

    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = decode_shape_name(feature['properties']['shapeName'])
        if feature_name not in GEO_FEATURE_IDS:
            raise RuntimeError(f'Unexpected geoBoundaries CHL ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
        kept = [
            part for part in parts
            if part.bounds[2] > MIN_KEPT_LONGITUDE and part.area >= MIN_PART_AREA
        ]
        if not kept:
            kept = [max(
                (part for part in parts if part.bounds[2] > MIN_KEPT_LONGITUDE),
                key=lambda part: part.area,
            )]
        raw_geoms[GEO_FEATURE_IDS[feature_name]] = MultiPolygon(kept) if len(kept) > 1 else kept[0]
    if len(raw['features']) != EXPECTED_REGIONS or set(raw_geoms) != {region['id'] for region in regions}:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        district_id: shapely_transform(equirect, geom)
        for district_id, geom in raw_geoms.items()
    }
    min_x = min(geom.bounds[0] for geom in projected.values())
    max_x = max(geom.bounds[2] for geom in projected.values())
    min_y = min(geom.bounds[1] for geom in projected.values())
    max_y = max(geom.bounds[3] for geom in projected.values())
    box_width, box_height, padding = 1000.0, 700.0, 22.0
    scale = min(
        (box_width - 2 * padding) / (max_x - min_x),
        (box_height - 2 * padding) / (max_y - min_y),
    )
    off_x = (box_width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (box_height - (max_y - min_y) * scale) / 2 - min_y * scale

    def fit(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    layout = {
        district_id: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for district_id, geom in projected.items()
    }

    districts = []
    groups = []
    for region in regions:
        district_id = region['id']
        geom = layout[district_id]
        path, label = path_and_label(geom)
        blocs = derive_blocs(region['votes2025'])
        if any(value <= 0 for value in blocs.values()):
            raise RuntimeError(f'{district_id}: all five blocs must remain positive')
        districts.append({
            'id': district_id,
            'name': region['name'],
            'nation': 'Chile',
            'region': region['name'],
            'weight': region['population2024'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': region['name'],
            'districtIds': [district_id],
            'seats': 1,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {
            'one': 'region',
            'many': 'regions',
        },
        'source': {
            'source': (
                'Administrative regions from geoBoundaries CHL ADM1 (BCN / OCHA ROLAC, boundary year 2020); '
                '2024 INE Census regional population weights; 2025 SERVEL presidential first-round regional votes'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/',
            'license': (
                'GeoBoundaries CHL ADM1: Creative Commons Attribution 3.0 IGO (BCN / OCHA ROLAC); '
                'INE 2024 Census and SERVEL 2025 results: official Chilean public data'
            ),
            'note': (
                'Chile’s 16 real administrative regions form a presidential projection, map and Declaration Night '
                'layer only: the President is elected by the national popular vote, regions are not constituencies '
                'or an electoral college, and no parliamentary district election mode is offered. Geometry is the '
                'simplified geoBoundaries CHL ADM1 administrative layer, north-up equirectangular, omitting remote '
                'Pacific islands belonging to Valparaíso (Easter Island, Juan Fernández, Desventuradas, Sala y Gómez) '
                'for legibility. Weights are official 2024 Census population by region (total 18,480,432). Local bloc '
                'profiles are a documented heuristic mapping of official SERVEL preliminary 2025 presidential '
                'first-round votes (99.99% of tables, 20 November 2025) onto the five Chile game blocs, not polling '
                'or official bloc membership.'
            ),
        },
        'modeInfo': {
            'national-pr': {
                'description': (
                    'Chile’s parliamentary campaign uses the national vote share. The 16 regions bundled here are '
                    'a presidential projection layer only; no parliamentary district election mode is offered.'
                ),
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    before = {key: value for key, value in data['countries'].items() if key != 'CHILE'}
    entry = build_entry()
    data['countries']['CHILE'] = entry
    for key, value in before.items():
        if data['countries'].get(key) != value:
            raise RuntimeError(f'Refusing to overwrite unrelated country {key}')
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)

    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated CHILE: {len(entry["districts"])} regions, '
        f'{sum(district["weight"] for district in entry["districts"])} population weight, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 16 and len(entry['groups']) == 16
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'region'
    assert entry['presidentialUnitLabels'] == {'one': 'region', 'many': 'regions'}
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_POPULATION
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in entry['districts'])
    print('Builder assertions passed.')


if __name__ == '__main__':
    main()
