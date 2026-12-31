#!/usr/bin/env python3
"""Build the United States congressional-district and state layers.

The USA uses two geography layers in src/data/districts.json:

- State layer (base ``districts``/``groups``): 50 states used by the Senate
  First Past the Post mode (stored under the single-seat ``district-block``
  mode key: 50 seats, one per state, 26 for a majority) and by the standalone
  Presidential election Electoral College (435 House seats + 100 Senate seats
  = 535 electoral votes, 268 to win).
- House layer (``modeLayers['district-fptp']``): 435 single-member congressional
  districts from the U.S. Census Bureau 2025 Cartographic Boundary File for
  the 119th Congress (1:500,000, public domain). The House uses real
  ``district-fptp`` semantics with tactical squeeze and local incumbency
  (218 for a majority).

Boundary sources:
- 435 congressional districts: U.S. Census Bureau, 2025 Cartographic Boundary
  Files - Congressional Districts, 119th Congress, 1:500,000
  (cb_2025_us_cd119_500k.shp, released 10 Apr 2026; checked 27 Dec 2026).
  Washington DC, Puerto Rico, Guam, American Samoa, the U.S. Virgin Islands
  and the Northern Mariana Islands are non-voting delegate/territory areas
  outside the 435 voting House districts and are excluded from this layer.
- 50 states: U.S. Census Bureau cartographic boundaries via geoBoundaries USA
  ADM1 (public domain), with Alaska/Hawaii inset panels.

Curated reference data in scripts/data/usa-congressional-data-2026.json:
- population and demographics: ACS 2020-2024 5-year estimates tabulated for
  the 119th Congress (B01003 total population; B03002 race/ethnicity; B15003
  education; B19013 income; B25003 tenure; B25044 vehicles; B17020 poverty;
  B25070 rent burden; B05002 nativity); used as district weights and profile
  inputs, not as official election results.
- 2024 presidential result by congressional district: The Downballot / Drew
  Savicki calculations (via jaytimm/PresElectionResults), a widely used
  public precinct-aggregation dataset. NY-21 is patched from PollCheck /
  The Downballot values because the upstream CSV row is blank.
- 2026 U.S. House result by district: Polling Desk's compiled results table
  (433 races called as checked 27 Dec 2026) plus the 12 Dec 2026 Louisiana
  runoffs for LA-05 and LA-06 from the Louisiana Secretary of State / AP.
  2026 district lines differ from the 119th-Congress Census geometry in
  states that redistricted mid-decade; 2026 results are used only as a
  directional electoral adjustment and no 2026-only boundary geometry is
  fabricated.

Local voter-bloc profiles are curated deterministic game constants computed
from the ACS demographics, population density, and the combined 2024
presidential / 2026 House partisan lean. They are NOT official election
results or polling. Profiles are calibrated by iterative proportional fitting
(raking) to the USA bloc weights in public/data/countries.json. State-layer
profiles are the population-weighted averages of their congressional
districts.

The builder replaces only countries.USA in src/data/districts.json and
preserves all other countries and top-level fields.

Usage: python3 scripts/build-usa-district-data.py
"""
from __future__ import annotations

import io
import json
import math
import re
import urllib.request
import warnings
import zipfile
from pathlib import Path

import geopandas as gpd
from shapely.geometry import MultiPolygon, box, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
REFERENCE_PATH = ROOT / 'scripts/data/usa-congressional-data-2026.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)

STATE_GEOJSON_PATH = CACHE / 'usa-adm1.geojson'
STATE_SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/USA/ADM1/geoBoundaries-USA-ADM1.geojson'
)

CD_CACHE = CACHE / 'usa-cd2025'
CD_ZIP_PATH = CD_CACHE / 'cb_2025_us_cd119_500k.zip'
CD_SHP_PATH = CD_CACHE / 'cb_2025_us_cd119_500k.shp'
CD_SOURCE_URL = 'https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_cd119_500k.zip'

BLOC_IDS = [
    'progressive_urbanites',
    'young_renters',
    'college_suburbanites',
    'suburban_centrists',
    'organised_labour',
    'black_working_class',
    'hispanic_working_class',
    'rural_traditionalists',
    'evangelical_conservatives',
    'maga_populists',
    'mainline_business_republicans',
    'libertarian_tech',
]

# 2020 Census apportionment (435 voting House seats; DC and territories excluded).
HOUSE_SEATS = {
    'Alabama': 7, 'Alaska': 1, 'Arizona': 9, 'Arkansas': 4, 'California': 52,
    'Colorado': 8, 'Connecticut': 5, 'Delaware': 1, 'Florida': 28, 'Georgia': 14,
    'Hawaii': 2, 'Idaho': 2, 'Illinois': 17, 'Indiana': 9, 'Iowa': 4,
    'Kansas': 4, 'Kentucky': 6, 'Louisiana': 6, 'Maine': 2, 'Maryland': 8,
    'Massachusetts': 9, 'Michigan': 13, 'Minnesota': 8, 'Mississippi': 4, 'Missouri': 8,
    'Montana': 2, 'Nebraska': 3, 'Nevada': 4, 'New Hampshire': 2, 'New Jersey': 12,
    'New Mexico': 3, 'New York': 26, 'North Carolina': 14, 'North Dakota': 1, 'Ohio': 15,
    'Oklahoma': 5, 'Oregon': 6, 'Pennsylvania': 17, 'Rhode Island': 2, 'South Carolina': 7,
    'South Dakota': 1, 'Tennessee': 9, 'Texas': 38, 'Utah': 4, 'Vermont': 1,
    'Virginia': 11, 'Washington': 10, 'West Virginia': 2, 'Wisconsin': 8, 'Wyoming': 1,
}

# 2020 Census resident population, retained as the 50-state layer weights.
STATE_POPULATION = {
    'Alabama': 5_024_279, 'Alaska': 733_391, 'Arizona': 7_151_502, 'Arkansas': 3_011_524,
    'California': 39_538_223, 'Colorado': 5_773_714, 'Connecticut': 3_605_944, 'Delaware': 989_948,
    'Florida': 21_538_187, 'Georgia': 10_711_908, 'Hawaii': 1_455_271, 'Idaho': 1_839_106,
    'Illinois': 12_812_508, 'Indiana': 6_785_528, 'Iowa': 3_190_369, 'Kansas': 2_937_880,
    'Kentucky': 4_505_836, 'Louisiana': 4_657_757, 'Maine': 1_362_359, 'Maryland': 6_177_224,
    'Massachusetts': 7_029_917, 'Michigan': 10_077_331, 'Minnesota': 5_706_494, 'Mississippi': 2_961_279,
    'Missouri': 6_154_913, 'Montana': 1_084_225, 'Nebraska': 1_961_504, 'Nevada': 3_104_614,
    'New Hampshire': 1_377_529, 'New Jersey': 9_288_994, 'New Mexico': 2_117_522, 'New York': 20_201_249,
    'North Carolina': 10_439_388, 'North Dakota': 779_094, 'Ohio': 11_799_448, 'Oklahoma': 3_959_353,
    'Oregon': 4_237_256, 'Pennsylvania': 13_002_700, 'Rhode Island': 1_097_379, 'South Carolina': 5_118_425,
    'South Dakota': 886_667, 'Tennessee': 6_910_840, 'Texas': 29_145_505, 'Utah': 3_271_616,
    'Vermont': 643_077, 'Virginia': 8_631_393, 'Washington': 7_705_281, 'West Virginia': 1_793_716,
    'Wisconsin': 5_893_718, 'Wyoming': 576_851,
}

EXCLUDED_STATE_NAMES = {
    'District of Columbia',
    'Puerto Rico',
    'American Samoa',
    'United States Virgin Islands',
    'Guam',
    'Commonwealth of the Northern Mariana Islands',
}

STATE_FIPS = {
    '01': 'Alabama', '02': 'Alaska', '04': 'Arizona', '05': 'Arkansas', '06': 'California',
    '08': 'Colorado', '09': 'Connecticut', '10': 'Delaware', '12': 'Florida', '13': 'Georgia',
    '15': 'Hawaii', '16': 'Idaho', '17': 'Illinois', '18': 'Indiana', '19': 'Iowa', '20': 'Kansas',
    '21': 'Kentucky', '22': 'Louisiana', '23': 'Maine', '24': 'Maryland', '25': 'Massachusetts',
    '26': 'Michigan', '27': 'Minnesota', '28': 'Mississippi', '29': 'Missouri', '30': 'Montana',
    '31': 'Nebraska', '32': 'Nevada', '33': 'New Hampshire', '34': 'New Jersey', '35': 'New Mexico',
    '36': 'New York', '37': 'North Carolina', '38': 'North Dakota', '39': 'Ohio', '40': 'Oklahoma',
    '41': 'Oregon', '42': 'Pennsylvania', '44': 'Rhode Island', '45': 'South Carolina',
    '46': 'South Dakota', '47': 'Tennessee', '48': 'Texas', '49': 'Utah', '50': 'Vermont',
    '51': 'Virginia', '53': 'Washington', '54': 'West Virginia', '55': 'Wisconsin', '56': 'Wyoming',
}


def fetch_cached() -> None:
    if not STATE_GEOJSON_PATH.exists():
        print(f'Downloading {STATE_SOURCE_URL}')
        urllib.request.urlretrieve(STATE_SOURCE_URL, STATE_GEOJSON_PATH)
    if not CD_SHP_PATH.exists():
        CD_CACHE.mkdir(parents=True, exist_ok=True)
        print(f'Downloading {CD_SOURCE_URL}')
        request = urllib.request.Request(CD_SOURCE_URL, headers={'User-Agent': 'political-playground-usa-builder/1.0'})
        with urllib.request.urlopen(request, timeout=180) as response:
            CD_ZIP_PATH.write_bytes(response.read())
        with zipfile.ZipFile(CD_ZIP_PATH) as archive:
            archive.extractall(CD_CACHE)


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def albers_projector(lon0: float, lat0: float, lat1: float, lat2: float):
    """Albers equal-area conic projection returning projected (x, y)."""
    rad = math.radians
    n = (math.sin(rad(lat1)) + math.sin(rad(lat2))) / 2
    c = math.cos(rad(lat1)) ** 2 + 2 * n * math.sin(rad(lat1))
    rho0 = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat0)))) / n

    def project(lon: float, lat: float) -> tuple[float, float]:
        rho = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat)))) / n
        theta = n * rad(lon - lon0)
        # Standard Albers has y increasing north; SVG coordinates increase
        # downward, so negate y here to keep north at the top in every inset.
        return rho * math.sin(theta), rho * math.cos(theta) - rho0

    return project


def project_geometry(geom, projector, normalize_lon: bool = False):
    def project(x, y, z=None):
        if normalize_lon:
            x = [(value - 360 if value > 0 else value) for value in x] if isinstance(x, (list, tuple)) else (x - 360 if x > 0 else x)
        return projector(x, y)

    return shapely_transform(project, geom)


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


def shift_geometry(geom, dx: float, dy: float):
    return shapely_transform(lambda x, y, z=None: (x + dx, y + dy), geom)


def path_and_label(geom, min_area: float = 0.02) -> tuple[str, list[float]]:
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


def load_reference() -> tuple[dict, dict[str, dict], dict[str, dict]]:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    rows = reference['districts']
    if len(rows) != 435:
        raise RuntimeError(f'Expected 435 voting congressional districts, found {len(rows)}')
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    usa_country = countries.get('USA') or {}
    country_blocs = usa_country.get('blocs') or []
    if [bloc.get('id') for bloc in country_blocs] != BLOC_IDS:
        raise RuntimeError('countries.USA blocs must match the 12 builder bloc IDs in order')
    weights = {bloc['id']: float(bloc['weight']) for bloc in country_blocs}
    if abs(sum(weights.values()) - 1) > 1e-9:
        raise RuntimeError(f'countries.USA bloc weights must sum to 1 (got {sum(weights.values())})')
    by_geoid: dict[str, dict] = {}
    by_state: dict[str, list[dict]] = {}
    for row in rows:
        geoid = row['geoid']
        if len(geoid) != 4 or geoid in by_geoid:
            raise RuntimeError(f'Invalid or duplicate district geoid {geoid}')
        by_geoid[geoid] = row
        by_state.setdefault(row['stateName'], []).append(row)
    if set(by_state) != set(HOUSE_SEATS):
        raise RuntimeError('Reference district state coverage does not match the 50 states')
    for state, rows_in_state in by_state.items():
        if len(rows_in_state) != HOUSE_SEATS[state]:
            raise RuntimeError(f'{state}: expected {HOUSE_SEATS[state]} districts, found {len(rows_in_state)}')
        numbered = sorted(row['districtNumber'] for row in rows_in_state if not row['atLarge'])
        at_large = [row for row in rows_in_state if row['atLarge']]
        if len(at_large) == 1:
            if numbered:
                raise RuntimeError(f'{state}: at-large state also has numbered districts')
        elif numbered != list(range(1, len(rows_in_state) + 1)):
            raise RuntimeError(f'{state}: district numbering is not contiguous')
    if sum(HOUSE_SEATS.values()) != 435:
        raise RuntimeError('House seat apportionment must total 435')
    return reference, by_geoid, by_state


def district_profile(row: dict) -> dict[str, float]:
    """Curated heuristic mapping ACS + 2024/2026 election geography to blocs.

    Every racial/ethnic population group is spread across the blocs using its
    class, density, education, age and partisan context; this keeps local
    profiles grounded in measured district composition while remaining an
    explicitly curated game approximation, not a survey or election result.
    """
    m = row['acs']
    p24 = row['pres2024']
    h26 = row['house2026']
    w = clamp(m['whiteNhPct'] / 100)
    b = clamp(m['blackPct'] / 100)
    h = clamp(m['hispanicPct'] / 100)
    a = clamp(m['asianPct'] / 100)
    native = clamp(m.get('nativePct', 0) / 100)
    other = clamp(1 - w - b - h - a - native)
    college = clamp(m['bachelorsPlusPct'] / 100)
    noncollege = 1 - college
    density = max(m['density'], 0.5)
    lr = math.log10(density)
    urban = clamp((lr - math.log10(120)) / 0.9)
    city = clamp((lr - math.log10(900)) / 0.9)
    rural = clamp((math.log10(180) - lr) / 0.9)
    suburb = math.exp(-0.5 * ((lr - math.log10(320)) / 0.55) ** 2)
    affluence = clamp((m['medianIncome'] - 45000) / 95000)
    poverty = clamp(m['povertyPct'] / 100)
    young = clamp((45 - m['medianAge']) / 20)
    owner = clamp(m['ownerOccupiedPct'] / 100)
    renter = 1 - owner
    rent_burden = clamp(m['rentBurdenedPct'] / 100)
    no_vehicle = clamp(m['noVehiclePct'] / 100)

    # 2024 presidential two-party Dem share and the 2026 House swing relative
    # to the national House two-party Dem share (56.3% D / 42.1% R in 2026).
    pres_two_party = p24['demPct'] / (p24['demPct'] + p24['repPct']) if p24['demPct'] + p24['repPct'] > 0 else 0.5
    house_total = h26['demPct'] + h26['repPct']
    house_two_party = h26['demPct'] / house_total if house_total > 0 else pres_two_party
    national_house_two_party = 56.33 / (56.33 + 42.13)
    lean = 0.65 * (pres_two_party - 0.5) + 0.35 * (house_two_party - national_house_two_party)
    left = clamp(0.5 + lean, 0.05, 0.95)
    right = 1 - left
    moderate = clamp(1 - abs(left - 0.5) * 2.8)

    base = {
        'progressive_urbanites': 0.06 + 1.05 * city + 0.75 * urban + 0.85 * college + 1.15 * left + 0.35 * young + 0.20 * rent_burden,
        'young_renters': 0.04 + 0.75 * city + 0.85 * renter + 0.75 * left + 0.65 * young + 0.35 * rent_burden + 0.25 * no_vehicle,
        'college_suburbanites': 0.05 + 1.05 * college + 0.45 * suburb + 0.25 * urban + 0.95 * left + 0.35 * affluence,
        'suburban_centrists': 0.08 + 0.9 * suburb + 0.3 * urban + 0.9 * moderate + 0.45 * college + 0.25 * affluence,
        'organised_labour': 0.05 + 0.6 * noncollege + 0.85 * left + 0.32 * urban + 0.26 * suburb + 0.32 * poverty + 0.35 * no_vehicle,
        'rural_traditionalists': 0.06 + 1.15 * rural + 0.95 * right + 0.45 * noncollege + 0.35 * owner,
        'evangelical_conservatives': 0.05 + 1.2 * right + 0.55 * rural + 0.35 * suburb + 0.4 * noncollege + 0.35 * owner + 0.2 * (1 - young),
        'maga_populists': 0.06 + 1.25 * right + 0.55 * noncollege + 0.5 * rural + 0.35 * suburb + 0.25 * (1 - affluence),
        'mainline_business_republicans': 0.013 + 0.48 * right + 0.48 * college + 0.63 * affluence + 0.22 * suburb + 0.11 * urban,
        'libertarian_tech': 0.012 + 0.23 * college + 0.31 * affluence + 0.18 * suburb + 0.20 * city + 0.18 * young + 0.10 * moderate,
    }

    white_vec = {key: base[key] * mult for key, mult in {
        'progressive_urbanites': 1.0, 'young_renters': 0.85, 'college_suburbanites': 1.25,
        'suburban_centrists': 1.25, 'organised_labour': 1.15, 'rural_traditionalists': 1.5,
        'evangelical_conservatives': 1.4, 'maga_populists': 1.5,
        'mainline_business_republicans': 1.0, 'libertarian_tech': 0.95}.items()}
    white_vec['black_working_class'] = 0.0
    white_vec['hispanic_working_class'] = 0.0

    black_vec = {key: base[key] * mult for key, mult in {
        'progressive_urbanites': 0.9, 'young_renters': 0.8, 'college_suburbanites': 1.15,
        'suburban_centrists': 0.75, 'organised_labour': 0.95, 'rural_traditionalists': 0.35,
        'evangelical_conservatives': 0.55, 'maga_populists': 0.35,
        'mainline_business_republicans': 0.75, 'libertarian_tech': 0.55}.items()}
    black_vec['black_working_class'] = 12.0 * (0.65 + 0.65 * noncollege + 0.55 * poverty) * (0.8 + 0.25 * left)
    black_vec['hispanic_working_class'] = 0.0

    hispanic_vec = {key: base[key] * mult for key, mult in {
        'progressive_urbanites': 0.75, 'young_renters': 0.75, 'college_suburbanites': 1.0,
        'suburban_centrists': 0.85, 'organised_labour': 1.0, 'rural_traditionalists': 0.55,
        'evangelical_conservatives': 0.7, 'maga_populists': 0.85,
        'mainline_business_republicans': 0.6, 'libertarian_tech': 0.55}.items()}
    hispanic_vec['black_working_class'] = 0.0
    hispanic_vec['hispanic_working_class'] = 9.5 * (0.65 + 0.65 * noncollege + 0.55 * poverty) * (0.75 + 0.35 * max(left, right))

    asian_vec = {key: base[key] * mult for key, mult in {
        'progressive_urbanites': 0.95, 'young_renters': 0.75, 'college_suburbanites': 1.45,
        'suburban_centrists': 0.85, 'organised_labour': 0.85, 'rural_traditionalists': 0.3,
        'evangelical_conservatives': 0.4, 'maga_populists': 0.35,
        'mainline_business_republicans': 1.0, 'libertarian_tech': 1.0}.items()}
    asian_vec['black_working_class'] = 0.0
    asian_vec['hispanic_working_class'] = 0.0

    other_vec = {key: base[key] * mult for key, mult in {
        'progressive_urbanites': 1.0, 'young_renters': 0.85, 'college_suburbanites': 1.0,
        'suburban_centrists': 1.0, 'organised_labour': 0.95, 'rural_traditionalists': 1.0,
        'evangelical_conservatives': 0.9, 'maga_populists': 0.9,
        'mainline_business_republicans': 0.75, 'libertarian_tech': 0.75}.items()}
    other_vec['black_working_class'] = 0.0
    other_vec['hispanic_working_class'] = 0.0

    groups = [
        (w, white_vec), (b, black_vec), (h, hispanic_vec),
        (a, asian_vec), (other + native, other_vec),
    ]
    profile = {bloc_id: 0.0 for bloc_id in BLOC_IDS}
    for share, vector in groups:
        if share <= 0:
            continue
        total = sum(vector.values())
        if total <= 0:
            continue
        for bloc_id, value in vector.items():
            profile[bloc_id] += share * value / total
    total = sum(profile.values())
    return {bloc_id: profile[bloc_id] / total for bloc_id in BLOC_IDS}


def rake_profiles(rows: list[dict], target_weights: dict[str, float]) -> dict[str, dict[str, float]]:
    """IPF-calibrate raw district profiles to the countries.json bloc weights."""
    raw = {row['geoid']: district_profile(row) for row in rows}
    matrix = [[raw[row['geoid']][bloc_id] for bloc_id in BLOC_IDS] for row in rows]
    weights = [max(1, int(row['population'])) for row in rows]
    total_weight = sum(weights)
    target = [target_weights[bloc_id] for bloc_id in BLOC_IDS]
    for iteration in range(300):
        margins = [sum(weights[d] / total_weight * matrix[d][b] for d in range(len(rows))) for b in range(len(BLOC_IDS))]
        max_error = max(abs(margins[b] - target[b]) for b in range(len(BLOC_IDS)))
        if max_error < 1e-11:
            break
        for b in range(len(BLOC_IDS)):
            factor = target[b] / margins[b] if margins[b] > 1e-15 else 1.0
            for d in range(len(rows)):
                matrix[d][b] *= factor
        for d in range(len(rows)):
            row_sum = sum(matrix[d])
            if row_sum > 1e-15:
                matrix[d] = [value / row_sum for value in matrix[d]]
    else:
        raise RuntimeError('Profile raking did not converge')
    margins = [sum(weights[d] / total_weight * matrix[d][b] for d in range(len(rows))) for b in range(len(BLOC_IDS))]
    if max(abs(margins[b] - target[b]) for b in range(len(BLOC_IDS))) > 1e-6:
        raise RuntimeError('Raked district profiles do not reproduce countries.USA bloc weights')
    return {row['geoid']: {bloc_id: matrix[d][b] for b, bloc_id in enumerate(BLOC_IDS)}
            for d, row in enumerate(rows)}


def round_profile(values: dict[str, float]) -> dict[str, float]:
    rounded = {bloc_id: round(max(0.0, values.get(bloc_id, 0.0)), 4) for bloc_id in BLOC_IDS}
    diff = round(1 - sum(rounded.values()), 4)
    largest = max(BLOC_IDS, key=lambda bloc_id: rounded[bloc_id])
    rounded[largest] = round(rounded[largest] + diff, 4)
    if any(value < 0 for value in rounded.values()):
        raise RuntimeError(f'Negative rounded bloc share: {rounded}')
    return rounded


def state_profiles(by_state: dict[str, list[dict]], profiles: dict[str, dict[str, float]]) -> dict[str, dict[str, float]]:
    result = {}
    for state, rows in by_state.items():
        totals = {bloc_id: 0.0 for bloc_id in BLOC_IDS}
        total_population = sum(row['population'] for row in rows)
        for row in rows:
            for bloc_id in BLOC_IDS:
                totals[bloc_id] += profiles[row['geoid']][bloc_id] * row['population']
        result[state] = round_profile({bloc_id: totals[bloc_id] / total_population for bloc_id in BLOC_IDS})
    return result


def build_state_layout(raw_states: dict[str, object]) -> dict[str, object]:
    main_projection = albers_projector(-96, 37.5, 29.5, 45.5)
    main_names = [name for name in HOUSE_SEATS if name not in ('Alaska', 'Hawaii')]
    main_geoms = {name: project_geometry(raw_states[name], main_projection) for name in main_names}
    main_transform = fit_projector(list(main_geoms.values()), 1000, 555, 18)
    main_layout = {name: shapely_transform(main_transform, geom) for name, geom in main_geoms.items()}

    alaska_projection = albers_projector(-154, 60, 55, 65)
    alaska_raw = raw_states['Alaska']
    alaska_parts = []
    for part in (alaska_raw.geoms if alaska_raw.geom_type == 'MultiPolygon' else [alaska_raw]):
        point = part.representative_point()
        lon = point.x - 360 if point.x > 0 else point.x
        if -180 <= lon <= -129 and 50 <= part.bounds[1] <= 72 and part.area >= 0.02:
            alaska_parts.append(part)
    alaska_geom = MultiPolygon(alaska_parts) if len(alaska_parts) > 1 else alaska_parts[0]
    alaska_projected = project_geometry(alaska_geom, alaska_projection, normalize_lon=True)
    alaska_fit = fit_projector([alaska_projected], 220, 150, 6)
    alaska_layout = shift_geometry(shapely_transform(alaska_fit, alaska_projected), 25, 548)

    hawaii_projection = albers_projector(-157, 20.5, 19, 22)
    hawaii_raw = raw_states['Hawaii'].intersection(box(-161.5, 18.5, -154.5, 22.5))
    hawaii_projected = project_geometry(hawaii_raw, hawaii_projection, normalize_lon=True)
    hawaii_fit = fit_projector([hawaii_projected], 140, 95, 5)
    hawaii_layout = shift_geometry(shapely_transform(hawaii_fit, hawaii_projected), 270, 590)
    return {**main_layout, 'Alaska': alaska_layout, 'Hawaii': hawaii_layout}


def build_district_layout(geoms: dict[str, object], rows_by_geoid: dict[str, dict]) -> dict[str, object]:
    main_projection = albers_projector(-96, 37.5, 29.5, 45.5)
    main_ids = [geoid for geoid, row in rows_by_geoid.items() if row['stateName'] not in ('Alaska', 'Hawaii')]
    main_geoms = {geoid: project_geometry(geoms[geoid], main_projection) for geoid in main_ids}
    main_transform = fit_projector(list(main_geoms.values()), 1000, 555, 18)
    layout = {geoid: shapely_transform(main_transform, geom) for geoid, geom in main_geoms.items()}

    # Alaska at-large (single district): same Aleutian dateline fold/inset as the state map.
    alaska_id = next(geoid for geoid, row in rows_by_geoid.items() if row['stateName'] == 'Alaska')
    alaska_projection = albers_projector(-154, 60, 55, 65)
    alaska_raw = geoms[alaska_id]
    alaska_parts = []
    for part in (alaska_raw.geoms if alaska_raw.geom_type == 'MultiPolygon' else [alaska_raw]):
        point = part.representative_point()
        lon = point.x - 360 if point.x > 0 else point.x
        if -180 <= lon <= -129 and 50 <= part.bounds[1] <= 72 and part.area >= 0.02:
            alaska_parts.append(part)
    alaska_geom = MultiPolygon(alaska_parts) if len(alaska_parts) > 1 else alaska_parts[0]
    alaska_projected = project_geometry(alaska_geom, alaska_projection, normalize_lon=True)
    alaska_fit = fit_projector([alaska_projected], 220, 150, 6)
    layout[alaska_id] = shift_geometry(shapely_transform(alaska_fit, alaska_projected), 25, 548)

    # Hawaii's two districts share the main-island inset panel.
    hawaii_ids = [geoid for geoid, row in rows_by_geoid.items() if row['stateName'] == 'Hawaii']
    hawaii_projection = albers_projector(-157, 20.5, 19, 22)
    hawaii_raw_geoms = {geoid: geoms[geoid].intersection(box(-161.5, 18.5, -154.5, 22.5)) for geoid in hawaii_ids}
    hawaii_projected = {geoid: project_geometry(geom, hawaii_projection, normalize_lon=True) for geoid, geom in hawaii_raw_geoms.items()}
    hawaii_fit = fit_projector(list(hawaii_projected.values()), 140, 95, 5)
    for geoid in hawaii_ids:
        layout[geoid] = shift_geometry(shapely_transform(hawaii_fit, hawaii_projected[geoid]), 270, 590)
    return layout


def build_entry() -> dict:
    fetch_cached()
    reference, rows_by_geoid, by_state = load_reference()
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    target_weights = {bloc['id']: float(bloc['weight']) for bloc in countries['USA']['blocs']}
    profiles = rake_profiles(reference['districts'], target_weights)
    state_bloc_profiles = state_profiles(by_state, profiles)

    # ---- State layer (Senate and presidential Electoral College) ----
    state_raw = json.loads(STATE_GEOJSON_PATH.read_text(encoding='utf-8'))
    raw_states = {}
    for feature in state_raw['features']:
        name = feature['properties']['shapeName']
        if name in EXCLUDED_STATE_NAMES:
            continue
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_states[name] = geom
    missing_states = sorted(set(HOUSE_SEATS) - set(raw_states))
    extra_states = sorted(set(raw_states) - set(HOUSE_SEATS))
    if missing_states or extra_states:
        raise RuntimeError(f'USA state coverage mismatch: missing={missing_states}, extra={extra_states}')
    state_layout = build_state_layout(raw_states)
    state_tolerance = {'Alaska': 0.35, 'Hawaii': 0.25}

    state_districts = []
    for state in sorted(HOUSE_SEATS, key=slugify):
        geom = state_layout[state].simplify(state_tolerance.get(state, 0.35), preserve_topology=True)
        path, label = path_and_label(geom, 0.15 if state not in ('Alaska', 'Hawaii') else 0.08)
        state_districts.append({
            'id': slugify(state),
            'name': state,
            'weight': STATE_POPULATION[state],
            'blocs': state_bloc_profiles[state],
            'path': path,
            'label': label,
        })
    state_groups = [
        {
            'id': slugify(state),
            'name': state,
            'districtIds': [slugify(state)],
            'seats': HOUSE_SEATS[state],
        }
        for state in sorted(HOUSE_SEATS, key=slugify)
    ]
    # Dedicated 100-seat Senate layer: 50 states x 2 block-vote seats.
    senate_districts = [{**district, 'seats': 2} for district in state_districts]
    senate_groups = [{**group, 'seats': 2} for group in state_groups]
    # 51st Electoral College unit (DC): 1 House EV + 2 Senate EVs = 3.
    state_districts.append({
        'id': 'district-of-columbia',
        'name': 'District of Columbia',
        'weight': 689545,
        'blocs': {
            'progressive_urbanites': 0.2805,
            'young_renters': 0.1499,
            'college_suburbanites': 0.0899,
            'suburban_centrists': 0.05,
            'organised_labour': 0.1199,
            'black_working_class': 0.2498,
            'hispanic_working_class': 0.03,
            'rural_traditionalists': 0.001,
            'evangelical_conservatives': 0.004,
            'maga_populists': 0.005,
            'mainline_business_republicans': 0.006,
            'libertarian_tech': 0.014,
        },
        'path': 'M948 548L976 548L976 572L948 572Z',
        'label': [962, 560],
    })
    state_groups.append({
        'id': 'district-of-columbia',
        'name': 'District of Columbia',
        'districtIds': ['district-of-columbia'],
        'seats': 1,
    })

    # ---- 435 congressional districts (House mode layer) ----
    gdf = gpd.read_file(CD_SHP_PATH)
    gdf = gdf[gdf['STATEFP'].isin(STATE_FIPS)].copy()
    geom_by_geoid = {}
    for feature in gdf.itertuples():
        geoid = str(feature.GEOID).zfill(4)
        if geoid not in rows_by_geoid:
            continue
        geom = feature.geometry
        if not geom.is_valid:
            geom = geom.buffer(0)
        geom_by_geoid[geoid] = geom
    missing_geoms = sorted(set(rows_by_geoid) - set(geom_by_geoid))
    extra_geoms = sorted(set(geom_by_geoid) - set(rows_by_geoid))
    if missing_geoms or extra_geoms:
        raise RuntimeError(f'USA congressional district geometry mismatch: missing={missing_geoms[:5]}, extra={extra_geoms[:5]}')

    district_layout = build_district_layout(geom_by_geoid, rows_by_geoid)
    house_districts = []
    for row in sorted(reference['districts'], key=lambda entry: (entry['stateAbbr'], entry['districtNumber'])):
        geoid = row['geoid']
        tolerance = 0.22 if row['stateName'] not in ('Alaska', 'Hawaii') else 0.25
        min_area = 0.02 if row['stateName'] not in ('Alaska', 'Hawaii') else 0.015
        geom = district_layout[geoid].simplify(tolerance, preserve_topology=True)
        path, label = path_and_label(geom, min_area)
        house_districts.append({
            'id': row['slug'],
            'name': row['name'],
            'region': row['stateName'],
            'weight': int(row['population']),
            'blocs': round_profile(profiles[geoid]),
            'path': path,
            'label': label,
        })
    house_groups = [
        {
            'id': district['id'],
            'name': district['name'],
            'districtIds': [district['id']],
            'seats': 1,
        }
        for district in house_districts
    ]

    return {
        'mapKind': 'official',
        'modes': ['district-fptp', 'district-block', 'national-pr'],
        'presidentialUnitLabels': {'one': 'state or federal district', 'many': 'states and federal district'},
        'unitWords': {
            'district': {'one': 'state', 'many': 'states', 'label': 'States'},
        },
        'source': {
            'source': 'U.S. Census Bureau 2025 Cartographic Boundary Files (119th Congressional Districts, 1:500,000) and 2020 Census/ACS 2020-2024 5-year estimates; state boundaries via geoBoundaries USA ADM1',
            'url': 'https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html',
            'license': 'Public Domain',
            'note': (
                '435 single-member congressional districts for the 119th Congress from cb_2025_us_cd119_500k '
                '(released 10 Apr 2026; checked 27 Dec 2026), plus the 50-state layer and District of Columbia '
                'used by the presidential Electoral College (538 EVs, 270 to win); the Senate layer uses the '
                '50 states with two seats each (100 seats, 51 for a majority). Alaska and Hawaii are inset '
                'panels; DC, Puerto Rico, Guam, American Samoa, the U.S. Virgin Islands and the Northern '
                'Mariana Islands are non-voting delegate/territory areas outside the 435 seats. Local bloc profiles are curated approximations '
                'from ACS 2020-2024 demographics, 2024 presidential results by district and 2026 House results, '
                'raked to the USA bloc weights; they are not official election data or polling. 2026 House '
                'results use 2026 district lines, which differ from Census 119th-Congress geometry in states '
                'that redistricted mid-decade.'
            ),
        },
        'modeInfo': {
            'district-fptp': {
                'label': 'House First Past the Post',
                'shortLabel': 'House FPTP',
                'description': 'Each of the 435 single-member congressional districts elects one Representative by first-past-the-post. The highest-polling candidate in each district wins its seat, with tactical squeeze of third-place and lower candidates and a small local incumbency advantage for the previous district winner. 218 seats form a majority.',
                'summary': '435 House seats · 435 congressional districts · FPTP',
            },
            'district-block': {
                'label': 'Senate Block Vote',
                'shortLabel': 'Senate Block',
                'description': 'Each state elects two Senators by block vote: the highest-polling party in the state takes both seats. The full 100-seat Senate is modelled (staggered classes are not); 51 seats form a majority. These Senate seats are separate from the 435-seat House.',
                'summary': '100 Senate seats · two per state · block vote',
            },
        },
        'districts': state_districts,
        'groups': state_groups,
        'modeLayers': {
            'district-block': {
                'districts': senate_districts,
                'groups': senate_groups,
                'unitWords': {'district': {'one': 'state', 'many': 'states', 'label': 'States'}},
            },
            'district-fptp': {
                'districts': house_districts,
                'groups': house_groups,
                'unitWords': {
                    'district': {'one': 'congressional district', 'many': 'congressional districts', 'label': 'Congressional districts'},
                    'region': {'one': 'state', 'many': 'states', 'label': 'States'},
                },
            },
        },
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    data['countries']['USA'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    tmp_path.replace(DISTRICTS_PATH)
    house = entry['modeLayers']['district-fptp']
    state_chars = sum(len(district['path']) for district in entry['districts'])
    house_chars = sum(len(district['path']) for district in house['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    senate = entry['modeLayers']['district-block']
    print(f'Updated USA: 50 states + DC ({total_seats} EV House seats) path chars {state_chars}; '
          f'435 congressional districts path chars {house_chars}')
    assert len(entry['districts']) == 51 and len(entry['groups']) == 51
    assert len(house['districts']) == 435 and len(house['groups']) == 435
    assert len(senate['districts']) == 50 and len(senate['groups']) == 50
    assert total_seats == 436 and sum(group['seats'] for group in house['groups']) == 435
    assert sum(district['seats'] for district in senate['districts']) == 100
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-6 for district in entry['districts'])
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-6 for district in house['districts'])
    assert len({district['id'] for district in house['districts']}) == 435


if __name__ == '__main__':
    main()
