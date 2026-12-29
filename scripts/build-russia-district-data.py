#!/usr/bin/env python3
"""Build the Russia federal-subject and State Duma maps in src/data/districts.json.

Two geometry layers are maintained:

1. Base layer (83 federal subjects). The 83 internationally recognised federal
   subjects are the map/projection layer for the standalone two-round
   Presidential election campaign (`presidentialUnit: "district"`,
   `presidentialUnitLabels` federal subject(s)). The map is built from
   geoBoundaries RUS ADM1 (OpenStreetMap / Wambacher, boundary year 2017, Open
   Database License 1.0). The source contains exactly 83 federal-subject
   features and does not include Crimea, Sevastopol or the four Ukrainian
   regions claimed/occupied in 2022; the builder asserts that coverage and
   explicitly rejects any source feature matching the excluded
   occupied-territory names.

2. `parallel-mixed` mode layer (2026 State Duma single-member constituencies).
   Federal Law No. 107-FZ of 23 May 2025 approved 225 single-member electoral
   constituencies for the 18-20 September 2026 State Duma election: 225 elected
   by first past the post plus 225 national party-list deputies (450 seats, 5%
   list threshold, 226 for a majority). Of the 225 constituencies, 11 lie in
   Crimea (3), Sevastopol (1) and the Ukrainian regions claimed/occupied in 2022
   (Donetsk 3, Luhansk 2, Zaporizhzhia 1, Kherson 1). Those 11 are excluded from
   this 83-subject map and their statutory district seats are represented as
   `vacantDistrictSeats: 11` so the modelled chamber still has 450 seats and a
   226-seat majority while only the 214 constituencies inside the
   internationally recognised 83 subjects are mapped and contested.
   Geometry is the open Global Election Simulator reconstruction of the 107-FZ
   constituency boundaries from OpenStreetMap contributors and salnsg/Rus_MO
   2025 municipalities (ODbL 1.0). It is reconstructed display geometry, not an
   official CEC GIS file and not a map of territorial control.

Weights:
- Base layer: 2021 Russian Census population by federal subject from
  `scripts/data/russia-federal-subjects.json` (Rosstat, total 144,699,673;
  population rather than registered voters, and excluding Russians abroad).
- Duma layer: 2026 registered voters by constituency from
  `scripts/data/russia-duma-2026.json` (sum of unique 2026 party-list protocols
  in the Spiceman161 duma-election-2026 snapshot of CEC/CIK data; total
  106,241,998 across the 214 in-scope constituencies).

Local bloc profiles are curated approximations for the five existing Russia
game blocs:
- Base profiles use the 2024 presidential election subject shares (Putin, CPRF,
  LDPR, New People) relative to population-weighted national means, with a
  subject-type prior for ethnic_regionalists (documented in the existing
  reference table and docs/maps/russia.md).
- Duma constituency profiles use the same structural formula with the official
  2026 State Duma party-list shares by constituency (United Russia, CPRF, LDPR,
  New People) relative to registered-voter-weighted national means, and the
  same subject-type prior for ethnic_regionalists. The official results were
  produced in an unfree environment under severe state control and repression;
  they are used only as a documented relative regional signal, not as evidence
  of free voter preferences.

Geometry is projected north-up with an equirectangular projection at the
mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), fitted into the shared
1000 x 700 SVG viewBox, simplified with Shapely and filtered for tiny islands.
Chukotka's negative-longitude / >180-degree polygons stay contiguous across the
date line instead of stretching the canvas.

The builder replaces only countries.RUSSIA in src/data/districts.json and
preserves every other country and top-level field, writing atomically.

Usage: python3 scripts/build-russia-district-data.py
"""
from __future__ import annotations

import gzip
import json
import math
import urllib.request
from pathlib import Path

from shapely.affinity import translate
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/russia-federal-subjects.json'
DUMA_REFERENCE_PATH = ROOT / 'scripts/data/russia-duma-2026.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/russia')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'rus-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/RUS/ADM1/geoBoundaries-RUS-ADM1_simplified.geojson'
)
DUMA_CACHE_PATH = CACHE / 'districts2026.topo.json.gz'
DUMA_SOURCE_URL = 'https://globalelectionsimulator.com/russia-legislative-districts-2026.topo.json.gz'

BLOC_IDS = [
    'state_dependent_loyalists',
    'patriotic_hawks',
    'urban_pragmatists',
    'nostalgic_socialists',
    'ethnic_regionalists',
]

TYPE_FACTORS = {
    'republic': 3.0,
    'autonomous okrug': 2.0,
    'autonomous oblast': 1.5,
    'federal city': 0.5,
    'krai': 0.6,
    'oblast': 0.6,
}

EXPECTED_FEATURES = 83
EXPECTED_POPULATION = 144_699_673
EXCLUDED_OCCUPIED_NAMES = {
    "Donetsk People's Republic",
    "Luhansk People's Republic",
    'Russian occupation of Kherson Oblast',
    'Russian occupation of Zaporizhzhia Oblast',
    'Republic of Crimea (Russia)',
    'Sevastopol',
}

EXPECTED_DUMA_FEATURES = 225
EXPECTED_DUMA_IN_SCOPE = 214
EXPECTED_DUMA_EXCLUDED = 11
EXPECTED_DUMA_VOTERS = 106_241_998
EXCLUDED_DUMA_REGIONS = {
    'republic-of-crimea-russia',
    'sevastopol',
    'donetsk-peoples-republic',
    'luhansk-peoples-republic',
    'russian-occupation-of-zaporizhzhia-oblast',
    'russian-occupation-of-kherson-oblast',
}
DUMA_SIMPLIFY_TOLERANCE = 0.2


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def fetch_duma_cached() -> None:
    if DUMA_CACHE_PATH.exists():
        return
    print(f'Downloading {DUMA_SOURCE_URL}')
    request = urllib.request.Request(DUMA_SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        DUMA_CACHE_PATH.write_bytes(response.read())


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def compute_blocs(subjects: list[dict], base_weights: list[float]) -> dict[str, dict[str, float]]:
    total_pop = sum(subject['population2021'] for subject in subjects)
    means = {
        key: sum(subject['population2021'] * subject['results2024'][key] for subject in subjects) / total_pop
        for key in ('putin', 'kharitonov', 'davankov', 'slutsky')
    }
    if any(value <= 0 for value in means.values()):
        raise RuntimeError(f'Invalid national 2024 means: {means}')

    profiles: dict[str, dict[str, float]] = {}
    for subject in subjects:
        votes = subject['results2024']
        p_rel = votes['putin'] / means['putin']
        k_rel = votes['kharitonov'] / means['kharitonov']
        d_rel = votes['davankov'] / means['davankov']
        s_rel = votes['slutsky'] / means['slutsky']
        opposition_rel = (100 - votes['putin']) / (100 - means['putin'])
        type_factor = TYPE_FACTORS[subject['type']]
        raw = [
            base_weights[0] * p_rel,
            base_weights[1] * math.sqrt(p_rel * s_rel),
            base_weights[2] * d_rel,
            base_weights[3] * k_rel,
            base_weights[4] * type_factor * (0.5 + 0.5 * opposition_rel),
        ]
        profiles[subject['id']] = normalize_blocs(raw)

    # The population-weighted national average should stay close to the
    # country's baseline bloc weights; this guards accidental formula drift.
    for index, bloc_id in enumerate(BLOC_IDS):
        weighted = sum(
            subject['population2021'] * profiles[subject['id']][bloc_id]
            for subject in subjects
        ) / total_pop
        if abs(weighted - base_weights[index]) > 0.02:
            raise RuntimeError(
                f'Weighted profile for {bloc_id} drifted to {weighted:.4f} from baseline {base_weights[index]:.4f}'
            )
    return profiles


def compute_duma_blocs(
    districts: list[dict], subjects_by_id: dict[str, dict], base_weights: list[float]
) -> dict[int, dict[str, float]]:
    total_weight = sum(district['registeredVoters2026'] for district in districts)
    shares_by_nr: dict[int, dict[str, float]] = {}
    for district in districts:
        total = district['totalPartyListVotes']
        if total <= 0:
            raise RuntimeError(f'No 2026 party-list votes for district {district["nr"]}')
        votes = district['partyListVotes']
        shares = {
            key: votes[key] / total
            for key in ('unitedRussia', 'kprf', 'ldpr', 'aJustRussia', 'newPeople')
        }
        shares_by_nr[district['nr']] = shares

    means = {
        key: sum(
            district['registeredVoters2026'] * shares_by_nr[district['nr']][key]
            for district in districts
        ) / total_weight
        for key in ('unitedRussia', 'kprf', 'ldpr', 'newPeople')
    }
    if any(value <= 0 for value in means.values()):
        raise RuntimeError(f'Invalid national 2026 party-list means: {means}')

    profiles: dict[int, dict[str, float]] = {}
    for district in districts:
        shares = shares_by_nr[district['nr']]
        subject = subjects_by_id[district['regionId']]
        ur_rel = shares['unitedRussia'] / means['unitedRussia']
        ld_rel = shares['ldpr'] / means['ldpr']
        np_rel = shares['newPeople'] / means['newPeople']
        c_rel = shares['kprf'] / means['kprf']
        opposition_rel = (1 - shares['unitedRussia']) / (1 - means['unitedRussia'])
        type_factor = TYPE_FACTORS[subject['type']]
        raw = [
            base_weights[0] * ur_rel,
            base_weights[1] * math.sqrt(ur_rel * ld_rel),
            base_weights[2] * np_rel,
            base_weights[3] * c_rel,
            base_weights[4] * type_factor * (0.5 + 0.5 * opposition_rel),
        ]
        profiles[district['nr']] = normalize_blocs(raw)

    for index, bloc_id in enumerate(BLOC_IDS):
        weighted = sum(
            district['registeredVoters2026'] * profiles[district['nr']][bloc_id]
            for district in districts
        ) / total_weight
        if abs(weighted - base_weights[index]) > 0.02:
            raise RuntimeError(
                f'Duma weighted profile for {bloc_id} drifted to {weighted:.4f} '
                f'from baseline {base_weights[index]:.4f}'
            )
    return profiles


def shift_antimeridian(geom):
    """Move western-hemisphere parts of Chukotka into 180-191 degrees east."""
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    shifted = []
    for part in parts:
        if part.is_empty:
            continue
        if part.centroid.x < 0:
            shifted.append(translate(part, xoff=360.0))
        else:
            shifted.append(part)
    return MultiPolygon(shifted) if len(shifted) > 1 else shifted[0]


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


def path_and_label(geom, min_area: float = 0.35) -> tuple[str, list[float]]:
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


def decode_topojson(path: Path) -> dict:
    raw = json.loads(gzip.decompress(path.read_bytes()).decode('utf-8'))
    if raw.get('type') != 'Topology' or 'districts2026' not in raw.get('objects', {}):
        raise RuntimeError('Unexpected 2026 constituency TopoJSON structure')
    transform = raw['transform']
    scale_x, scale_y = transform['scale']
    translate_x, translate_y = transform['translate']
    arcs: list[list[tuple[float, float]]] = []
    for arc in raw['arcs']:
        x = y = 0
        points = []
        for dx, dy in arc:
            x += dx
            y += dy
            points.append((x * scale_x + translate_x, y * scale_y + translate_y))
        arcs.append(points)

    def ring(indices: list[int]) -> list[tuple[float, float]]:
        points: list[tuple[float, float]] = []
        for index in indices:
            segment = arcs[index] if index >= 0 else list(reversed(arcs[~index]))
            if points and points[-1] == segment[0]:
                points.extend(segment[1:])
            elif points and points[-1] == segment[-1]:
                points.extend(list(reversed(segment))[1:])
            else:
                points.extend(segment)
        return points

    geoms: dict[int, tuple[dict, object]] = {}
    geometries = raw['objects']['districts2026'].get('geometries', [])
    for item in geometries:
        properties = item.get('properties') or {}
        number = int(properties['nr'])
        if number in geoms:
            raise RuntimeError(f'Duplicate 2026 constituency number {number}')
        if item['type'] == 'Polygon':
            polygons = [item['arcs']]
        elif item['type'] == 'MultiPolygon':
            polygons = item['arcs']
        else:
            raise RuntimeError(f'Unsupported TopoJSON geometry type {item["type"]}')
        shapely_polygons = [
            Polygon(ring(polygon[0]), [ring(hole) for hole in polygon[1:]])
            for polygon in polygons
        ]
        geom = MultiPolygon(shapely_polygons) if len(shapely_polygons) > 1 else shapely_polygons[0]
        if not geom.is_valid:
            geom = geom.buffer(0)
        if geom.is_empty:
            raise RuntimeError(f'Empty 2026 constituency geometry {number}')
        geoms[number] = (properties, geom)
    if len(geoms) != EXPECTED_DUMA_FEATURES:
        raise RuntimeError(f'Expected {EXPECTED_DUMA_FEATURES} 2026 constituencies, found {len(geoms)}')
    return geoms


def build_duma_layer(
    reference: dict,
    subjects_by_id: dict[str, dict],
    base_weights: list[float],
    equirect,
    fit,
) -> dict:
    districts_ref = reference['districts']
    excluded_ref = reference['excludedDistricts']
    if len(districts_ref) != EXPECTED_DUMA_IN_SCOPE:
        raise RuntimeError(f'Expected {EXPECTED_DUMA_IN_SCOPE} in-scope Duma reference districts')
    if len(excluded_ref) != EXPECTED_DUMA_EXCLUDED:
        raise RuntimeError(f'Expected {EXPECTED_DUMA_EXCLUDED} excluded Duma reference districts')
    if sum(d['registeredVoters2026'] for d in districts_ref) != EXPECTED_DUMA_VOTERS:
        raise RuntimeError('Duma registered-voter total does not match the reference')
    ref_by_nr = {d['nr']: d for d in districts_ref}
    excluded_by_nr = {d['nr']: d for d in excluded_ref}
    if set(ref_by_nr) & set(excluded_by_nr):
        raise RuntimeError('Duma in-scope and excluded constituency lists overlap')
    if set(ref_by_nr) | set(excluded_by_nr) != set(range(1, EXPECTED_DUMA_FEATURES + 1)):
        raise RuntimeError('Duma reference must cover constituency numbers 1-225 exactly')

    profiles = compute_duma_blocs(districts_ref, subjects_by_id, base_weights)
    census = decode_topojson(DUMA_CACHE_PATH)
    observed_excluded = {
        nr for nr, (props, _) in census.items() if props.get('region') in EXCLUDED_DUMA_REGIONS
    }
    if observed_excluded != set(excluded_by_nr):
        raise RuntimeError(
            f'Excluded constituency numbers mismatch: source {sorted(observed_excluded)}, '
            f'reference {sorted(excluded_by_nr)}'
        )
    for nr in observed_excluded:
        props = census[nr][0]
        ref = excluded_by_nr[nr]
        if props.get('name_en') != ref['name'] or props.get('region') != ref['regionSlug']:
            raise RuntimeError(f'Excluded constituency metadata mismatch for {nr}')

    in_scope = sorted(nr for nr in census if nr not in observed_excluded)
    if len(in_scope) != EXPECTED_DUMA_IN_SCOPE:
        raise RuntimeError(f'Expected {EXPECTED_DUMA_IN_SCOPE} mapped Duma constituencies, found {len(in_scope)}')

    districts = []
    for nr in in_scope:
        props, geom = census[nr]
        ref = ref_by_nr[nr]
        if props.get('name_en') != ref['name'] or props.get('id') != str(nr):
            raise RuntimeError(f'Duma constituency metadata mismatch for {nr}')
        projected = shapely_transform(equirect, geom)
        fitted = shapely_transform(fit, projected).simplify(
            DUMA_SIMPLIFY_TOLERANCE, preserve_topology=True
        )
        path, label = path_and_label(fitted)
        if not path.startswith('M') or not path.endswith('Z') or len(path) < 20:
            raise RuntimeError(f'Invalid SVG path for Duma constituency {nr}')
        if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
            raise RuntimeError(f'Label outside canvas for Duma constituency {nr}: {label}')
        districts.append({
            'id': ref['id'],
            'name': f"No. {nr} — {ref['name']}",
            'nation': 'Russia',
            'region': ref['regionName'],
            'weight': int(ref['registeredVoters2026']),
            'blocs': profiles[nr],
            'path': path,
            'label': label,
        })

    if len({d['id'] for d in districts}) != EXPECTED_DUMA_IN_SCOPE:
        raise RuntimeError('Duplicate Duma district id')
    if sum(d['weight'] for d in districts) != EXPECTED_DUMA_VOTERS:
        raise RuntimeError('Duma district weights do not match the reference total')
    if not all(set(d['blocs']) == set(BLOC_IDS) for d in districts):
        raise RuntimeError('Duma district bloc keys mismatch')
    if not all(all(0 < value < 1 for value in d['blocs'].values()) for d in districts):
        raise RuntimeError('Duma district bloc shares must be strictly positive')
    if not all(abs(sum(d['blocs'].values()) - 1) < 1e-9 for d in districts):
        raise RuntimeError('Duma district bloc shares must sum to 1')

    duma_ids = [district['id'] for district in districts]
    return {
        'districts': districts,
        'groups': [
            {
                'id': 'state-duma-national-pr',
                'name': 'State Duma federal party-list constituency (225 seats)',
                'districtIds': duma_ids,
                'seats': 225,
                'allocation': 'hare-largest-remainder',
            },
        ],
        'unitWords': {
            'district': {'one': 'constituency', 'many': 'constituencies', 'label': 'Constituencies'},
            'region': {'one': 'federal subject', 'many': 'federal subjects', 'label': 'Federal subjects'},
            'nation': {'one': 'country', 'many': 'countries', 'label': 'Countries'},
        },
        'source': {
            'source': (
                'Federal Law 107-FZ (23 May 2025) 225 single-member constituencies reconstructed by '
                'Global Election Simulator (27 December 2026) from OpenStreetMap contributors and '
                'salnsg/Rus_MO 2025 municipalities; 2026 State Duma party-list results and registered '
                'voters by constituency from the Spiceman161 duma-election-2026 snapshot of CEC/CIK '
                'protocols'
            ),
            'url': DUMA_SOURCE_URL,
            'license': (
                'Open Database License 1.0 (ODbL) for the reconstructed constituency boundaries, '
                '© OpenStreetMap contributors and salnsg/Rus_MO; CC BY 4.0 for the Spiceman161 '
                'research compilation and public CEC/CIK election data'
            ),
            'mapNote': (
                'Reconstructed display geometry, not an official CEC GIS file and not a map of '
                'territorial control. The source flags estimated boundaries where the statutory '
                'schedule lists villages without surveyed lines (parts of Moscow Oblast, Kaliningrad '
                'Oblast, rural Arkhangelsk and some settlement boundaries). Longitudes above 180° '
                'in Chukotka are kept for date-line continuity.'
            ),
            'note': (
                'The 2026 scheme (107-FZ) has 225 constituencies across the 89 subjects listed in '
                'the amended Constitution. Eleven constituencies lie in Crimea (3), Sevastopol (1) '
                'and the Ukrainian regions claimed or occupied in 2022 (Donetsk 3, Luhansk 2, '
                'Zaporizhzhia 1, Kherson 1); they are excluded from this 83-subject map and their '
                'statutory seats are left vacant in the model (vacantDistrictSeats: 11). The 214 '
                'mapped constituencies therefore sit inside the internationally recognised 83 '
                'federal subjects. Weights are 2026 registered voters (total 106,241,998) summed '
                'from the 2026 party-list protocols, not population. Local five-bloc profiles are '
                'curated approximations anchored to the country bloc weights and tilted by official '
                '2026 party-list shares relative to registered-voter-weighted national means, with '
                'a subject-type prior for ethnic_regionalists; they are not polling data. The 2026 '
                'election was held under severe state control and repression without OSCE '
                'observation, with Yabloko barred from the federal list, voting staged in occupied '
                'Ukrainian territory, and results rejected by Ukraine and the EU there; official '
                'shares are used only as a relative regional signal, not as evidence of free voter '
                'preferences.'
            ),
        },
    }


def build_entry() -> dict:
    fetch_cached()
    fetch_duma_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    duma_reference = json.loads(DUMA_REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    country = countries['RUSSIA']
    known_blocs = [bloc['id'] for bloc in country['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: countries {known_blocs}, builder {BLOC_IDS}')
    base_weights = [float(bloc['weight']) for bloc in country['blocs']]
    if abs(sum(base_weights) - 1) > 1e-9:
        raise RuntimeError(f'RUSSIA bloc weights must sum to 1, found {sum(base_weights)}')

    subjects = reference['subjects']
    if len(subjects) != EXPECTED_FEATURES:
        raise RuntimeError(f'Expected {EXPECTED_FEATURES} reference subjects, found {len(subjects)}')
    if sum(subject['population2021'] for subject in subjects) != EXPECTED_POPULATION:
        raise RuntimeError('2021 Census population total does not match the 83-subject reference')
    ids = [subject['id'] for subject in subjects]
    if len(set(ids)) != len(ids):
        raise RuntimeError('Duplicate federal-subject id in reference table')
    if set(reference.get('excludedOccupiedTerritories', [])) != EXCLUDED_OCCUPIED_NAMES:
        raise RuntimeError('Excluded occupied-territory list mismatch')
    if any(not isinstance(subject['results2024'].get(key), (int, float))
           for subject in subjects
           for key in ('putin', 'kharitonov', 'davankov', 'slutsky')):
        raise RuntimeError('Reference subject is missing a 2024 candidate share')

    profiles = compute_blocs(subjects, base_weights)
    subjects_by_id = {subject['id']: subject for subject in subjects}

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    features = raw.get('features', [])
    if len(features) != EXPECTED_FEATURES:
        raise RuntimeError(
            f'geoBoundaries RUS ADM1 must contain {EXPECTED_FEATURES} features, found {len(features)}'
        )
    expected_shapes = {subject['shapeName'] for subject in subjects}
    raw_geoms = {}
    for feature in features:
        shape_name = feature['properties'].get('shapeName')
        if shape_name in EXCLUDED_OCCUPIED_NAMES:
            raise RuntimeError(f'Source contains excluded occupied-territory feature {shape_name!r}')
        if shape_name not in expected_shapes:
            raise RuntimeError(f'Unexpected geoBoundaries RUS ADM1 feature {shape_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if geom.is_empty:
            raise RuntimeError(f'Empty geometry for {shape_name!r}')
        raw_geoms[shape_name] = shift_antimeridian(geom)
    if set(raw_geoms) != expected_shapes:
        raise RuntimeError('geoBoundaries RUS ADM1 coverage does not match the 83 reference subjects')

    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_mid = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_mid, -y

    projected = {
        shape_name: shapely_transform(equirect, geom)
        for shape_name, geom in raw_geoms.items()
    }
    # Assert the shift kept every longitude in a single contiguous eastward span.
    min_x = min(geom.bounds[0] for geom in projected.values())
    max_x = max(geom.bounds[2] for geom in projected.values())
    if max_x - min_x > 95:
        raise RuntimeError(f'Antimeridian handling failed: projected width {max_x - min_x:.1f}')

    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        shape_name: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for shape_name, geom in projected.items()
    }

    districts = []
    for subject in sorted(subjects, key=lambda item: item['name'].lower()):
        geom = layout[subject['shapeName']]
        path, label = path_and_label(geom)
        districts.append({
            'id': subject['id'],
            'name': subject['name'],
            'nation': 'Russia',
            'weight': subject['population2021'],
            'blocs': profiles[subject['id']],
            'path': path,
            'label': label,
        })

    all_ids = [district['id'] for district in districts]
    duma_layer = build_duma_layer(duma_reference, subjects_by_id, base_weights, equirect, fit)
    modes = ['national-pr', 'parallel-mixed']
    return {
        'mapKind': 'admin',
        'modes': modes,
        'modeInfo': {
            'parallel-mixed': {
                'label': 'State Duma',
                'description': (
                    'The 450-seat State Duma is elected by parallel mixed-member majoritarian voting: '
                    '225 deputies from single-member constituencies by first past the post and 225 '
                    'from a single nationwide party-list constituency by proportional representation, '
                    'with a 5% list threshold. The tiers are parallel: district winners keep their '
                    'seats and there is no compensation, so a party can win a district with under 5% '
                    'of the national list vote. A majority is 226 seats. Within the internationally '
                    'recognised 83 federal subjects, Federal Law 107-FZ (2025) maps 214 constituencies; '
                    'the scheme’s other 11 constituencies are in Crimea, Sevastopol and the Ukrainian '
                    'territories claimed or occupied in 2022 and are excluded here as vacant statutory '
                    'seats, leaving 214 mapped district contests plus 225 list seats in the 450-seat '
                    'chamber. The game applies the 5% list threshold and Hare quota / largest remainder; '
                    'the statutory fallback admitting extra lists when qualified lists total 50% or '
                    'less (20-FZ art. 88(8)-(9)) and internal regional-group allocation are not '
                    'separately modelled. Official 2026 results were produced under severe state '
                    'control without independent OSCE observation and with occupied-territory voting '
                    'rejected by Ukraine and the EU; that environment is not simulated.'
                ),
                'summary': (
                    '450 seats · 225 district FPTP (214 mapped + 11 excluded) + 225 national PR · '
                    '5% threshold · 226 majority'
                ),
            },
        },
        'parallelMixed': {
            'nationalPr': True,
            'thresholdPercent': 5,
            'vacantDistrictSeats': 11,
        },
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'federal subject',
            'many': 'federal subjects',
        },
        'source': {
            'source': (
                '83 internationally recognised federal subjects from geoBoundaries RUS ADM1 '
                '(OpenStreetMap / Wambacher, 2017); 2026 State Duma single-member constituencies '
                'from the Global Election Simulator reconstruction of Federal Law 107-FZ '
                '(OpenStreetMap contributors / salnsg Rus_MO); 2021 Rosstat Census population '
                'weights; 2024 Russian presidential election official shares and 2026 State Duma '
                'party-list results, CEC/CIK'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/RUS/ADM1/',
            'license': (
                'GeoBoundaries RUS ADM1 and 2026 constituency reconstruction: Open Data Commons '
                'Open Database License 1.0 (ODbL); © OpenStreetMap contributors and salnsg/Rus_MO; '
                'official CEC/CIK election data'
            ),
            'note': (
                'Base layer: administrative federal-subject boundaries, not electoral districts. '
                'Includes only the 83 internationally recognised federal subjects present in the '
                'source; Crimea, Sevastopol and the four Ukrainian regions claimed or occupied in '
                '2022 are excluded (the source contains no such features). Base weights are 2021 '
                'Census population, not registered voters (2024 CEC registered voters nationally: '
                '113,011,059) and exclude Russians abroad. Base five-bloc profiles are curated '
                'approximations anchored to the country bloc weights and tilted by official 2024 '
                'presidential shares relative to population-weighted national means, with a '
                'subject-type prior for ethnic_regionalists; they are not polling data, and the '
                'official results reflect a severely controlled, unfree electoral environment. '
                'Parallel-mixed layer: Federal Law 107-FZ (23 May 2025) defines 225 single-member '
                'constituencies for the 18-20 September 2026 State Duma election; the 11 '
                'constituencies in Crimea, Sevastopol, Donetsk, Luhansk, Zaporizhzhia and Kherson '
                'are excluded from the 83-subject map and represented as vacant statutory seats '
                '(vacantDistrictSeats: 11), leaving 214 mapped constituencies plus 225 national '
                'party-list seats in the 450-seat chamber (226 majority). Constituency geometry is '
                'a reconstructed OpenStreetMap/Rus_MO display layer, not an official GIS file or a '
                'map of territorial control. Constituency weights are 2026 registered voters '
                '(106,241,998 total); profiles are curated approximations from official 2026 '
                'party-list shares, not polling data. The 2026 election took place under severe '
                'state control and repression without OSCE observation, with Yabloko barred from '
                'the federal list and voting staged in occupied Ukrainian territory rejected by '
                'Ukraine and the EU; official results are used only as a relative regional signal.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'state-duma-metadata',
                'name': 'State Duma 450-seat metadata (parallel-mixed uses the mode layer)',
                'districtIds': all_ids,
                'seats': 450,
            },
        ],
        'modeLayers': {
            'parallel-mixed': duma_layer,
        },
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['RUSSIA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    layer = entry['modeLayers']['parallel-mixed']
    duma_chars = sum(len(district['path']) for district in layer['districts'])
    print(
        f'Updated RUSSIA: {len(entry["districts"])} federal subjects, {total_chars} path chars; '
        f'{len(layer["districts"])} State Duma constituencies, {duma_chars} path chars'
    )
    assert len(entry['districts']) == EXPECTED_FEATURES
    assert entry['modes'] == ['national-pr', 'parallel-mixed']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'federal subject', 'many': 'federal subjects'}
    assert len(entry['groups']) == 1 and len(entry['groups'][0]['districtIds']) == EXPECTED_FEATURES
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_POPULATION
    assert all(set(district['blocs']) == set(BLOC_IDS) for district in entry['districts'])
    assert all(all(0 < value < 1 for value in district['blocs'].values()) for district in entry['districts'])
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700 for district in entry['districts'])
    assert len(layer['districts']) == EXPECTED_DUMA_IN_SCOPE
    assert len(layer['groups']) == 1 and layer['groups'][0]['seats'] == 225
    assert len(layer['groups'][0]['districtIds']) == EXPECTED_DUMA_IN_SCOPE
    assert entry['parallelMixed']['vacantDistrictSeats'] == EXPECTED_DUMA_EXCLUDED
    assert sum(district['weight'] for district in layer['districts']) == EXPECTED_DUMA_VOTERS
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700 for district in layer['districts'])


if __name__ == '__main__':
    main()
