#!/usr/bin/env python3
"""Build the Chile map entry in src/data/districts.json.

Two layers are written for countries.CHILE:

1. The base 16-region administrative map (geoBoundaries CHL ADM1, CC BY 3.0
   IGO), used by the presidential campaign as a 16-region projection / map /
   Declaration Night layer and by the national-pr mode. Each region carries
   the official 2024 Census population weight and the curated 2025 SERVEL
   presidential first-round bloc heuristic already used by the presidential
   verifier.

2. A `district-pr` mode layer with the 28 Chamber of Deputies districts
   (Biblioteca del Congreso Nacional de Chile, Mapa Electoral MIL1, layer 8
   "Distritos Electorales", province polygons dissolved by district), weights
   equal to official 2024 Census commune populations aggregated over each
   district's SERVEL 2025 commune composition, and five-bloc local profiles
   derived by a documented party-to-bloc heuristic from SERVEL preliminary
   2025 Chamber election district party votes. Seat counts use SERVEL
   Resolution O-129 (Diario Oficial 18 April 2026), the current apportionment
   of the 155 Chamber seats across 28 districts (first applicable in 2029);
   the reference snapshot also records the 2017 transitional seat totals used
   at the 2025 election.

The builder replaces only countries.CHILE in src/data/districts.json and
preserves every other country and top-level field, writing atomically.

Caches:
  /tmp/opencode/geo/chile/chl-adm1-simplified.geojson
  /tmp/opencode/geo/chile/bcn-distritos-electorales.geojson

Usage: python3 scripts/build-chile-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from collections import defaultdict
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REGION_REFERENCE_PATH = ROOT / 'scripts/data/chile-regions-2025.json'
DISTRICT_REFERENCE_PATH = ROOT / 'scripts/data/chile-2025-parliamentary.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE_DIR = Path('/tmp/opencode/geo/chile')
CACHE_DIR.mkdir(parents=True, exist_ok=True)
REGION_CACHE_PATH = CACHE_DIR / 'chl-adm1-simplified.geojson'
DISTRICT_CACHE_PATH = CACHE_DIR / 'bcn-distritos-electorales.geojson'

REGION_SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/CHL/ADM1/geoBoundaries-CHL-ADM1_simplified.geojson'
)
DISTRICT_SOURCE_URL = (
    'https://arcgiswebad.bcn.cl/arcgis/rest/services/Mapa_Electoral_MIL1/MapServer/8/query'
    '?where=dis_elec%20IS%20NOT%20NULL&outFields=*&returnGeometry=true&outSR=4326'
    '&maxAllowableOffset=0.0005&f=geojson'
)

BLOC_IDS = [
    'radical_student_left',
    'center_left_concertacion',
    'traditional_right_elite',
    'hardline_nationalist_right',
    'disenchanted_working_class',
]

# Fixed heuristic mapping from the eight 2025 presidential candidates to the
# five existing Chile game blocs (base 16-region layer).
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

# Decoded geoBoundaries CHL ADM1 shapeName -> region district id.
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
EXPECTED_REGION_POPULATION = 18_480_432
EXPECTED_REGIONS = 16
EXPECTED_DISTRICTS = 28
EXPECTED_CHAMBER_SEATS = 155
# Drop remote Pacific islands west of this longitude (Easter Island, Juan
# Fernández, Desventuradas, Sala y Gómez) so continental Chile fills the map.
MIN_KEPT_LONGITUDE = -76.0
MIN_REGION_PART_AREA = 0.01  # square degrees, before projection
MIN_DISTRICT_PART_AREA = 1e-6  # keep tiny urban districts and coastal islets
VIEW_WIDTH, VIEW_HEIGHT, PADDING = 1000.0, 700.0, 22.0
REGION_SIMPLIFY_TOLERANCE = 0.35
DISTRICT_SIMPLIFY_TOLERANCE = 0.15


def fetch_cached(url: str, cache_path: Path) -> None:
    if cache_path.exists():
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(
        url, headers={'User-Agent': 'political-playground-chile-builder/1.0'}
    )
    with urllib.request.urlopen(request, timeout=240) as response:
        cache_path.write_bytes(response.read())


def decode_shape_name(name: str) -> str:
    try:
        return name.encode('latin-1').decode('utf-8')
    except (UnicodeEncodeError, UnicodeDecodeError):
        return name


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values[bloc] for bloc in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Chile district has no mapped votes')
    rounded = {bloc: round(values[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def derive_region_blocs(votes: dict[str, int]) -> dict[str, float]:
    values = {bloc: 0.0 for bloc in BLOC_IDS}
    for candidate, candidate_votes in votes.items():
        weights = CANDIDATE_TO_BLOCS.get(candidate)
        if weights is None:
            raise RuntimeError(f'No bloc mapping for presidential candidate {candidate}')
        for bloc, weight in weights.items():
            values[bloc] += candidate_votes * weight
    return normalize_blocs(values)


def derive_district_blocs(
    party_votes: dict[str, int],
    party_to_blocs: dict[str, dict[str, float]],
) -> dict[str, float]:
    values = {bloc: 0.0 for bloc in BLOC_IDS}
    for party, votes in party_votes.items():
        weights = party_to_blocs.get(party)
        if weights is None:
            raise RuntimeError(f'No bloc mapping for 2025 party {party}')
        for bloc, weight in weights.items():
            values[bloc] += votes * weight
    return normalize_blocs(values)


def clean_parts(geom, min_part_area: float):
    """Drop remote Pacific island parts and tiny slivers, then keep valid polygons."""
    if not geom.is_valid:
        geom = geom.buffer(0)
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [
        part for part in parts
        if not part.is_empty and part.bounds[2] > MIN_KEPT_LONGITUDE and part.area >= min_part_area
    ]
    if not kept:
        western = [part for part in parts if not part.is_empty and part.bounds[2] > MIN_KEPT_LONGITUDE]
        if not western:
            raise RuntimeError('Geometry has no polygon east of the Pacific island cutoff')
        kept = [max(western, key=lambda part: part.area)]
    return MultiPolygon(kept) if len(kept) > 1 else kept[0]


def project_and_fit(raw_geoms: dict[str, object], tolerance: float) -> dict[str, object]:
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        key: shapely_transform(equirect, geom)
        for key, geom in raw_geoms.items()
    }
    min_x = min(geom.bounds[0] for geom in projected.values())
    max_x = max(geom.bounds[2] for geom in projected.values())
    min_y = min(geom.bounds[1] for geom in projected.values())
    max_y = max(geom.bounds[3] for geom in projected.values())
    scale = min(
        (VIEW_WIDTH - 2 * PADDING) / (max_x - min_x),
        (VIEW_HEIGHT - 2 * PADDING) / (max_y - min_y),
    )
    off_x = (VIEW_WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (VIEW_HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    def fit(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    return {
        key: shapely_transform(fit, geom).simplify(tolerance, preserve_topology=True)
        for key, geom in projected.items()
    }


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


def load_region_reference() -> dict:
    reference = json.loads(REGION_REFERENCE_PATH.read_text(encoding='utf-8'))
    for candidate, weights in CANDIDATE_TO_BLOCS.items():
        if abs(sum(weights.values()) - 1.0) > 1e-9:
            raise RuntimeError(f'Bloc weights for {candidate} do not sum to 1')
        if any(bloc not in BLOC_IDS for bloc in weights):
            raise RuntimeError(f'Bloc mapping for {candidate} uses unknown bloc')
    regions = reference['regions']
    if len(regions) != EXPECTED_REGIONS or len({region['id'] for region in regions}) != EXPECTED_REGIONS:
        raise RuntimeError('Chile regional reference must contain 16 unique regions')
    if sum(region['population2024'] for region in regions) != EXPECTED_REGION_POPULATION:
        raise RuntimeError(f'2024 Census regional population must sum to {EXPECTED_REGION_POPULATION}')
    reference_candidates = [candidate['workbookName'] for candidate in reference['candidates']]
    if set(reference_candidates) != set(CANDIDATE_TO_BLOCS):
        raise RuntimeError('Presidential reference candidate list does not match bloc heuristic')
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
    return reference


def load_district_reference() -> dict:
    reference = json.loads(DISTRICT_REFERENCE_PATH.read_text(encoding='utf-8'))
    districts = reference['districts']
    if len(districts) != EXPECTED_DISTRICTS:
        raise RuntimeError(f'Expected {EXPECTED_DISTRICTS} Chamber districts, found {len(districts)}')
    if [district['number'] for district in districts] != list(range(1, EXPECTED_DISTRICTS + 1)):
        raise RuntimeError('Chamber district numbers must run 1..28 in order')
    party_to_blocs = reference['partyToBlocs']
    if set(reference['blocs']) != set(BLOC_IDS):
        raise RuntimeError('District reference bloc list mismatch')
    if set(party_to_blocs) != set(reference['parties2025']):
        raise RuntimeError('partyToBlocs must cover every 2025 party')
    for party, weights in party_to_blocs.items():
        if abs(sum(weights.values()) - 1.0) > 1e-9 or set(weights) - set(BLOC_IDS):
            raise RuntimeError(f'Invalid party-to-bloc weights for {party}')
    if sum(district['population2024'] for district in districts) != EXPECTED_REGION_POPULATION:
        raise RuntimeError('District 2024 Census populations must total 18,480,432')
    if sum(district['seats2026'] for district in districts) != EXPECTED_CHAMBER_SEATS:
        raise RuntimeError('2026 Chamber apportionment must total 155 seats')
    if sum(district['seats2025'] for district in districts) != EXPECTED_CHAMBER_SEATS:
        raise RuntimeError('2025 Chamber election seat counts must total 155 seats')
    if sum(district['validVotes2025'] for district in districts) != reference['nationalTotals']['validVotes2025']:
        raise RuntimeError('District valid vote totals do not sum to national total')
    if any(not (3 <= district['seats2026'] <= 8) for district in districts):
        raise RuntimeError('Every district seat count must stay within the legal 3..8 bounds')
    region_totals: dict[str, int] = defaultdict(int)
    for district in districts:
        expected_id = f"distrito-{district['number']}"
        if district['id'] != expected_id or not district['name'].startswith(f"Distrito {district['number']} "):
            raise RuntimeError(f"District {district['number']} id/name mismatch")
        if set(district['partyVotes2025']) - set(party_to_blocs):
            raise RuntimeError(f"{expected_id}: party votes missing from map")
        if sum(district['partyVotes2025'].values()) != district['validVotes2025']:
            raise RuntimeError(f"{expected_id}: party votes do not sum to valid votes")
        if sum(district['pactVotes2025'].values()) != district['validVotes2025']:
            raise RuntimeError(f"{expected_id}: pact votes do not sum to valid votes")
        if len(district['elected2025']) != district['seats2025']:
            raise RuntimeError(f"{expected_id}: elected count must match seats2025")
        region_totals[district['region']] += district['population2024']
    return reference


def build_region_layer(reference: dict, layout: dict) -> tuple[list[dict], list[dict]]:
    districts, groups = [], []
    for region in reference['regions']:
        district_id = region['id']
        path, label = path_and_label(layout[district_id])
        blocs = derive_region_blocs(region['votes2025'])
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
    return districts, groups


def build_district_layer(reference: dict, layout: dict) -> tuple[list[dict], list[dict]]:
    districts, groups = [], []
    for district in reference['districts']:
        district_id = district['id']
        path, label = path_and_label(layout[district_id])
        blocs = derive_district_blocs(district['partyVotes2025'], reference['partyToBlocs'])
        if any(value <= 0 for value in blocs.values()):
            raise RuntimeError(f'{district_id}: all five blocs must remain positive')
        districts.append({
            'id': district_id,
            'name': district['name'],
            'nation': 'Chile',
            'region': district['region'],
            'weight': district['population2024'],
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': district['name'],
            'districtIds': [district_id],
            'seats': district['seats2026'],
            'allocation': 'd-hondt',
        })
    return districts, groups


def build_entry() -> dict:
    region_reference = load_region_reference()
    district_reference = load_district_reference()
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['CHILE']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Chile bloc mismatch: {known_blocs} != {BLOC_IDS}')

    # Base 16-region geometry from geoBoundaries CHL ADM1.
    fetch_cached(REGION_SOURCE_URL, REGION_CACHE_PATH)
    raw_regions = json.loads(REGION_CACHE_PATH.read_text(encoding='utf-8'))
    raw_region_geoms: dict[str, object] = {}
    for feature in raw_regions['features']:
        feature_name = decode_shape_name(feature['properties']['shapeName'])
        if feature_name not in GEO_FEATURE_IDS:
            raise RuntimeError(f'Unexpected geoBoundaries CHL ADM1 feature {feature_name!r}')
        raw_region_geoms[GEO_FEATURE_IDS[feature_name]] = clean_parts(shape(feature['geometry']), MIN_REGION_PART_AREA)
    expected_region_ids = {region['id'] for region in region_reference['regions']}
    if len(raw_regions['features']) != EXPECTED_REGIONS or set(raw_region_geoms) != expected_region_ids:
        raise RuntimeError(f'geoBoundaries regional coverage mismatch: {len(raw_region_geoms)} features')
    region_layout = project_and_fit(raw_region_geoms, REGION_SIMPLIFY_TOLERANCE)

    # 28-district geometry from BCN Mapa Electoral MIL1 layer 8 province parts.
    fetch_cached(DISTRICT_SOURCE_URL, DISTRICT_CACHE_PATH)
    raw_districts = json.loads(DISTRICT_CACHE_PATH.read_text(encoding='utf-8'))
    district_parts: dict[int, list[object]] = defaultdict(list)
    for feature in raw_districts['features']:
        properties = feature['properties']
        number = properties.get('dis_elec')
        if number is None:
            continue
        if not isinstance(number, int) or not 1 <= number <= EXPECTED_DISTRICTS:
            raise RuntimeError(f'Unexpected BCN dis_elec value {number!r}')
        geometry = shape(feature['geometry'])
        if not geometry.is_valid:
            geometry = geometry.buffer(0)
        parts = list(geometry.geoms) if geometry.geom_type == 'MultiPolygon' else [geometry]
        kept = [
            part for part in parts
            if not part.is_empty and part.bounds[2] > MIN_KEPT_LONGITUDE and part.area >= MIN_DISTRICT_PART_AREA
        ]
        if kept:
            district_parts[number].extend(kept)
    raw_district_geoms: dict[str, object] = {}
    for district in district_reference['districts']:
        number = district['number']
        parts = district_parts.get(number)
        if not parts:
            raise RuntimeError(f'BCN geometry missing Chamber district {number}')
        merged = unary_union(parts)
        if not merged.is_valid:
            merged = merged.buffer(0)
        raw_district_geoms[district['id']] = clean_parts(merged, MIN_DISTRICT_PART_AREA)
    if set(district_parts) != set(range(1, EXPECTED_DISTRICTS + 1)):
        raise RuntimeError(f'BCN district coverage mismatch: {sorted(district_parts)}')
    district_layout = project_and_fit(raw_district_geoms, DISTRICT_SIMPLIFY_TOLERANCE)

    region_districts, region_groups = build_region_layer(region_reference, region_layout)
    district_districts, district_groups = build_district_layer(district_reference, district_layout)
    region_population_by_name = {
        region['name']: region['population2024'] for region in region_reference['regions']
    }
    district_population_by_region: dict[str, int] = defaultdict(int)
    for district in district_reference['districts']:
        district_population_by_region[district['region']] += district['population2024']
    if dict(district_population_by_region) != region_population_by_name:
        raise RuntimeError('District populations must aggregate exactly to the 16 regional populations')

    chamber_seats = sum(group['seats'] for group in district_groups)
    if chamber_seats != EXPECTED_CHAMBER_SEATS:
        raise RuntimeError(f'Chamber district groups must total {EXPECTED_CHAMBER_SEATS} seats')
    majority = chamber_seats // 2 + 1

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {
            'one': 'region',
            'many': 'regions',
        },
        'source': {
            'source': (
                'Administrative regions from geoBoundaries CHL ADM1 (BCN / OCHA ROLAC, boundary year 2020); '
                '2024 INE Census regional population weights; 2025 SERVEL presidential first-round regional votes; '
                'SERVEL parliamentary results and BCN electoral-district geometry for the district-pr mode layer'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/',
            'license': (
                'GeoBoundaries CHL ADM1: Creative Commons Attribution 3.0 IGO (BCN / OCHA ROLAC); '
                'INE 2024 Census, SERVEL 2025 results and BCN district geometry: official Chilean public data '
                '(BCN map service states no separate open licence)'
            ),
            'note': (
                'Chile’s 16 real administrative regions form the base presidential projection, map and Declaration '
                'Night layer: the President is elected by the national popular vote, and regions are not constituencies '
                'or an electoral college. The parliamentary Chamber of Deputies uses the separate 28-district '
                'district-pr mode layer in modeLayers (155 seats, D’Hondt, no legal threshold; current 2026 SERVEL '
                'apportionment). Base geometry is the simplified geoBoundaries CHL ADM1 administrative layer, north-up '
                'equirectangular, omitting remote Pacific islands belonging to Valparaíso (Easter Island, Juan '
                'Fernández, Desventuradas, Sala y Gómez) for legibility. Weights are official 2024 Census population by '
                'region (total 18,480,432). Local regional bloc profiles are a documented heuristic mapping of official '
                'SERVEL preliminary 2025 presidential first-round votes (99.99% of tables, 20 November 2025) onto the '
                'five Chile game blocs, not polling or official bloc membership.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber of Deputies',
                'description': (
                    'Chile’s Chamber of Deputies has 155 seats elected in 28 multi-member electoral districts. Each '
                    'district elects between 3 and 8 deputies by open-list proportional representation using the '
                    'D’Hondt highest-averages method among electoral lists, with no legal vote threshold; 78 seats form '
                    'a majority. The game config uses SERVEL Resolution O-129 of 16 April 2026 (Diario Oficial 18 April '
                    '2026), the current apportionment based on the 2024 Census and first applied in 2029. The game models '
                    'party-level totals only: pact/list aggregation, open-list candidate preference ranking, the '
                    'temporary 40%–60% candidate gender quota and independent candidates are not simulated.'
                ),
                'summary': '155 seats · 28 districts · D’Hondt · no legal threshold · 78 majority',
            },
            'national-pr': {
                'description': (
                    'Chile’s shared national vote-share parliamentary mode. The 16 administrative regions in the base '
                    'layer are a presidential projection layer only; for the 28-district Chamber of Deputies election, '
                    'choose the district proportional mode.'
                ),
            },
        },
        'districts': region_districts,
        'groups': region_groups,
        'modeLayers': {
            'district-pr': {
                'districts': district_districts,
                'groups': district_groups,
                'unitWords': {
                    'district': {'one': 'district', 'many': 'districts', 'label': 'Districts'},
                    'region': {'one': 'region', 'many': 'regions', 'label': 'Regions'},
                },
                'source': {
                    'source': (
                        'Biblioteca del Congreso Nacional de Chile (BCN) Mapa Electoral MIL1 ArcGIS layer 8 '
                        '“Distritos Electorales” (province polygons dissolved into 28 districts; retrieved 29 December '
                        '2026); 2024 INE Census commune populations aggregated to SERVEL 2025 districts; SERVEL '
                        'preliminary 2025 Chamber of Deputies district results; SERVEL Resolution O-129 (Diario Oficial '
                        '18 April 2026) seat apportionment; Ley 18.700 / Ley 20.840'
                    ),
                    'url': 'https://arcgiswebad.bcn.cl/arcgis/rest/services/Mapa_Electoral_MIL1/MapServer/8',
                    'license': (
                        'BCN public map service (no explicit licence field published; attribution to Biblioteca del '
                        'Congreso Nacional de Chile); INE 2024 Census, SERVEL 2025 results and Diario Oficial '
                        'Resolution O-129 are official Chilean public data'
                    ),
                    'note': (
                        'Current law checked 29 December 2026: 155 Chamber seats in 28 districts, open-list proportional '
                        'representation with D’Hondt per district and no legal vote threshold; district magnitude is '
                        '3–8 seats and a majority is 78. Seats use the 2026 SERVEL Resolution O-129 apportionment '
                        '(Diario Oficial 18 April 2026, effective for the 2029 election); the 2025 election used the '
                        'transitional 2017 apportionment, which is preserved in the reference snapshot for verification. '
                        'The temporary Ley 20.840 candidate quota (no more than 60% of a party’s parliamentary candidacies '
                        'of one sex, in force through the 2029 election) is not modelled because the game has one '
                        'candidate per party; pact/list vote pooling and open-list preference ranking are approximated by '
                        'party-level D’Hondt. Weights are official 2024 Census commune populations summed by the SERVEL '
                        '2025 district commune composition (total 18,480,432, exactly matching the 16 regional totals). '
                        'Local five-bloc profiles are a documented heuristic mapping of SERVEL preliminary 2025 Chamber '
                        'party votes (78.6% of valid votes in-Chile; 10,721,354 valid votes; excludes overseas voting) '
                        'onto the five Chile game blocs, not polling, official bloc membership or an election replay. '
                        'Geometry is simplified BCN administrative/electoral-district reference polygons, not an '
                        'official SERVEL boundary download; remote Pacific islands of District 7 (Easter Island, Juan '
                        'Fernández, Desventuradas, Sala y Gómez) and the Chilean Antarctic claim are omitted for '
                        'legibility (the 60 residents of Antártica remain in the Census district weight).'
                    ),
                },
            },
        },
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

    layer = entry['modeLayers']['district-pr']
    base_chars = sum(len(district['path']) for district in entry['districts'])
    layer_chars = sum(len(district['path']) for district in layer['districts'])
    print(
        f'Updated CHILE: base {len(entry["districts"])} regions ({base_chars} path chars); '
        f'district-pr layer {len(layer["districts"])} districts / {sum(g["seats"] for g in layer["groups"])} seats '
        f'({layer_chars} path chars)'
    )
    assert len(entry['districts']) == 16 and len(entry['groups']) == 16
    assert len(layer['districts']) == 28 and len(layer['groups']) == 28
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['presidentialUnit'] == 'region'
    assert entry['presidentialUnitLabels'] == {'one': 'region', 'many': 'regions'}
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_REGION_POPULATION
    assert sum(district['weight'] for district in layer['districts']) == EXPECTED_REGION_POPULATION
    assert sum(group['seats'] for group in layer['groups']) == EXPECTED_CHAMBER_SEATS
    assert all(group['allocation'] == 'd-hondt' and group.get('threshold') is None for group in layer['groups'])
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(group['districtIds'] == [district['id']] for group, district in zip(layer['groups'], layer['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in layer['districts'])
    assert all(all(value > 0 for value in district['blocs'].values()) for district in layer['districts'])
    print('Builder assertions passed.')


if __name__ == '__main__':
    main()
