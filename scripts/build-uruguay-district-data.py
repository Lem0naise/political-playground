#!/usr/bin/env python3
"""Build the URUGUAY 19-department map in src/data/districts.json.

Uruguay's standalone Presidential election is a nationwide two-round vote
(Constitution Article 151, checked 27 December 2026): the President and
Vice-President are elected jointly and directly by the Cuerpo Electoral for a
five-year term by an absolute majority of voters; if no candidacy obtains that
majority on the last Sunday of October, a second election is held on the last
Sunday of November between the two most-voted candidacies. Corte Electoral
Circular N. 11906 (31 July 2024), Article 67, provides that blank and null
ballots are counted when determining whether a candidacy has that majority.
The game models a first-round win with more than 50% of valid candidate votes
and otherwise a top-two runoff; it does not model blank/null ballots, the
double simultaneous vote, party primaries or a joint Vice-President ticket.

No district parliamentary mode is offered for Uruguay. The 19 departments are
bundled only as the local projection, results-map and Declaration Night layer
for the presidential campaign (`presidentialUnit: "district"`,
`presidentialUnitLabels` department/departments). They are not an electoral
college: the national popular vote decides the presidency. A single dormant
99-seat metadata group covers all 19 districts because the shared district
schema requires at least one group covering every district; it is not used by
the presidential campaign and does not enable a district mode.

Geometry:
  geoBoundaries URY ADM1 (boundary ID URY-ADM1-27058087, boundary year 2017,
  source OpenStreetMap / Wambacher, licence ODbL 1.0, simplified GeoJSON),
  cached at /tmp/opencode/geo/uruguay/ury-adm1-simplified.geojson (not
  committed). Projected north-up with an equirectangular projection
  (x = lon * cos(mid_lat), y = -lat) into the shared 1000 x 700 viewBox,
  fitted with padding and simplified with Shapely. mapKind is "admin".

Weights:
  Registered voters (habilitados) for the 27 October 2024 national election
  from Corte Electoral data reproduced in INE, Anuario Estadístico Nacional
  2024, Volumen N° 101, table 3.8.1, total 2,727,120.

Local blocs:
  Each department's five game bloc shares are derived from the official 27
  October 2024 presidential first-round votes by lema (Corte Electoral via INE
  Anuario 2024 table 3.8.2) using the documented party-family heuristic in
  scripts/data/uruguay-2024-presidential.json and this script. They are
  curated approximations, not official bloc data or polling.

Usage: python3 scripts/build-uruguay-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/uruguay-2024-presidential.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/uruguay')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'ury-adm1-simplified.geojson'
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/URY/ADM1/'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/URY/ADM1/geoBoundaries-URY-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'broad_front_progressives',
    'national_party_traditionalists',
    'colorado_liberals',
    'cabildo_open_nationalists',
    'independent_social_liberals',
]

# 2024 presidential first-round lemas -> game bloc heuristic.
# FA + AP = left/progressive; PN + PCN = traditionalist centre-right/rural;
# PC = liberal centre-right; CA + IS = right-wing populist/nationalist;
# PI + PERI + PCA + AR = small centrist/social-liberal/green/reform lists.
BLOC_LEMAS = {
    'broad_front_progressives': ['fa', 'ap'],
    'national_party_traditionalists': ['pn', 'pcn'],
    'colorado_liberals': ['pc'],
    'cabildo_open_nationalists': ['ca', 'is'],
    'independent_social_liberals': ['pi', 'peri', 'pca', 'ar'],
}

EXPECTED_REGISTERED = 2_727_120
EXPECTED_VALID_VOTES = 2_324_147
EXPECTED_DEPARTMENTS = 19


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Fetching metadata from {META_URL}')
    request = urllib.request.Request(META_URL, headers={'User-Agent': 'political-playground-uruguay-builder/1.0'})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            meta = json.loads(response.read().decode('utf-8'))
        download = meta.get('simplifiedGeometryGeoJSON') or SOURCE_URL
    except Exception:
        download = SOURCE_URL
    print(f'Downloading {download}')
    request = urllib.request.Request(download, headers={'User-Agent': 'political-playground-uruguay-builder/1.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def derive_blocs(votes: dict[str, int]) -> dict[str, float]:
    values = {}
    for bloc in BLOC_IDS:
        total = sum(int(votes[lema]) for lema in BLOC_LEMAS[bloc])
        if total <= 0:
            raise RuntimeError(f'Bloc {bloc} has no mapped 2024 votes')
        values[bloc] = float(total)
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'Non-positive normalized bloc share: {rounded}')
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


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['URUGUAY']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: countries {known_blocs}')

    departments = reference['departments']
    if len(departments) != EXPECTED_DEPARTMENTS:
        raise RuntimeError(f'Expected {EXPECTED_DEPARTMENTS} departments, found {len(departments)}')
    ids = [entry['id'] for entry in departments]
    isos = [entry['iso'] for entry in departments]
    if len(set(ids)) != EXPECTED_DEPARTMENTS or len(set(isos)) != EXPECTED_DEPARTMENTS:
        raise RuntimeError('Duplicate department ids or ISO codes in reference')
    if sum(entry['registeredVoters'] for entry in departments) != EXPECTED_REGISTERED:
        raise RuntimeError('Registered-voter weights do not sum to 2,727,120')
    if sum(sum(entry['votes2024'].values()) for entry in departments) != EXPECTED_VALID_VOTES:
        raise RuntimeError('2024 first-round lema votes do not sum to 2,324,147')
    lemas = set(reference['lemaLabels'])
    for entry in departments:
        if set(entry['votes2024']) != lemas:
            raise RuntimeError(f"{entry['id']}: unexpected lema set")
        if sum(entry['votes2024'].values()) <= 0:
            raise RuntimeError(f"{entry['id']}: no 2024 votes")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms = {}
    for feature in raw['features']:
        props = feature['properties']
        iso = props.get('shapeISO')
        if iso not in isos:
            raise RuntimeError(f'Unexpected geoBoundaries URY ADM1 feature {props.get("shapeName")!r} ({iso})')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[iso] = geom
    if len(raw_geoms) != EXPECTED_DEPARTMENTS or len(raw['features']) != EXPECTED_DEPARTMENTS:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        iso: shapely_transform(equirect, geom)
        for iso, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        iso: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for iso, geom in projected.items()
    }

    districts = []
    for entry in departments:
        geom = layout[entry['iso']]
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'nation': 'Uruguay',
            'weight': entry['registeredVoters'],
            'blocs': derive_blocs(entry['votes2024']),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'department',
            'many': 'departments',
        },
        'source': {
            'source': (
                'Administrative departments from geoBoundaries URY ADM1 (OpenStreetMap / Wambacher, ODbL 1.0); '
                '19-department presidential projection layer; 27 October 2024 registered voters and '
                'presidential first-round returns from Corte Electoral data in INE Anuario Estadístico Nacional 2024 '
                '(tables 3.8.1 and 3.8.2)'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/URY/ADM1/',
            'license': 'GeoBoundaries URY ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'note': (
                'Administrative department boundaries, not a dedicated electoral-boundary file; mapKind is "admin". '
                'Uruguay is a single nationwide presidential constituency (Constitution Article 151): the 19 departments '
                'are only a local projection, results-map and Declaration Night layer and are not an electoral college. '
                'Weights are the 27 October 2024 registered voters (habilitados) from Corte Electoral via INE Anuario '
                'Estadístico Nacional 2024 table 3.8.1 (total 2,727,120). Local bloc profiles map the 2024 first-round '
                'presidential votes by lema (INE table 3.8.2, total 2,324,147) to the five Uruguay game blocs with the '
                'documented party-family heuristic in scripts/data/uruguay-2024-presidential.json; they are curated '
                'approximations, not official bloc data, polling or a prediction. No district parliamentary mode is '
                'offered; the single 99-seat group is dormant schema metadata covering all 19 departments and is not '
                'used by the presidential campaign. The game models a >50% valid-vote first-round win and top-two '
                'runoff; real law uses an absolute majority of voters (blank and null ballots counted), and the '
                'double simultaneous vote, party primaries and joint President-Vice-President ticket are not modelled.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'uruguay',
                'name': 'Uruguay',
                'districtIds': [entry['id'] for entry in departments],
                'seats': 99,
            },
        ],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['URUGUAY'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated URUGUAY: {len(entry["districts"])} departments, {total_chars} path chars')
    assert len(entry['districts']) == 19 and len(entry['groups']) == 1
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_REGISTERED
    assert len(entry['groups'][0]['districtIds']) == 19 and entry['groups'][0]['seats'] == 99
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'department', 'many': 'departments'}
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    by_id = {district['id']: district for district in entry['districts']}
    # North-up / west-left sanity checks.
    assert by_id['artigas']['label'][1] < by_id['montevideo']['label'][1]
    assert by_id['rocha']['label'][0] > by_id['colonia']['label'][0]
    assert by_id['montevideo']['label'][1] > by_id['rivera']['label'][1]


if __name__ == '__main__':
    main()
