#!/usr/bin/env python3
"""Build the Russia federal-subject map in src/data/districts.json.

Russia has no bundled parliamentary district mode. This entry provides the
83 internationally recognised federal subjects as the map/projection layer
for the standalone two-round Presidential election campaign
(`presidentialUnit: "district"`, `presidentialUnitLabels` federal subject(s)).
The map is built from geoBoundaries RUS ADM1 (OpenStreetMap / Wambacher,
boundary year 2017, Open Database License 1.0). The source contains exactly
83 federal-subject features and does not include Crimea, Sevastopol or the
four Ukrainian regions claimed/occupied in 2022; the builder asserts that
coverage and explicitly rejects any source feature matching the excluded
occupied-territory names.

Weights are 2021 Russian Census population counts by federal subject from the
committed reference table `scripts/data/russia-federal-subjects.json`
(Rosstat, total 144,699,673; population rather than registered voters, and
excluding Russians abroad). The reference table also records the official
2024 presidential election shares for Putin (independent), Kharitonov (CPRF),
Davankov (New People) and Slutsky (LDPR) for the 83 recognised subjects;
the six occupied-territory rows in the public result table are excluded.

Local bloc profiles are curated approximations for the five existing Russia
game blocs. They use the country's bloc weights from public/data/countries.json
as a baseline and tilt them with each subject's official 2024 shares relative
to the population-weighted national means:

  state_dependent_loyalists = B_sdl * (putin / mean_putin)
  patriotic_hawks          = B_hawks * sqrt((putin / mean_putin) * (slutsky / mean_slutsky))
  urban_pragmatists        = B_urban * (davankov / mean_davankov)
  nostalgic_socialists     = B_socialists * (kharitonov / mean_kharitonov)
  ethnic_regionalists      = B_ethnic * type_factor * (0.5 + 0.5 * ((100 - putin) / (100 - mean_putin)))

where type_factor is 3.0 for republics, 2.0 for autonomous okrugs, 1.5 for
the Jewish Autonomous Oblast, 0.5 for the federal cities and 0.6 for krais and
oblasts. Raw scores are normalized to sum to 1 per subject, rounded to four
decimals and the last bloc adjusted. The official results reflect an unfree
environment under severe state control and are a regional signal only, not a
free vote or polling data; no ethnic-regionalist list appeared on the 2024
ballot so that component is an explicit subject-type prior.

Geometry is projected north-up with an equirectangular projection at the
mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), fitted into the shared
1000 x 700 SVG viewBox, simplified with Shapely and filtered for tiny islands.
Chukotka's negative-longitude polygons are shifted by +360 degrees so its
eastern islands stay adjacent to the main Russian landmass instead of
stretching the canvas across the antimeridian.

The builder replaces only countries.RUSSIA in src/data/districts.json and
preserves every other country and top-level field, writing atomically.

Usage: python3 scripts/build-russia-district-data.py
"""
from __future__ import annotations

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
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/russia')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'rus-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/RUS/ADM1/geoBoundaries-RUS-ADM1_simplified.geojson'
)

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


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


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


def build_entry() -> dict:
    fetch_cached()
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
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
    return {
        'mapKind': 'admin',
        # Russia's parliamentary district modes are not modelled; the bundled
        # geometry is the presidential projection map and national-pr remains
        # the only setup mode alongside the separate Presidential election.
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'federal subject',
            'many': 'federal subjects',
        },
        'source': {
            'source': (
                '83 internationally recognised federal subjects from geoBoundaries RUS ADM1 '
                '(OpenStreetMap / Wambacher, 2017); 2021 Rosstat Census population weights; '
                '2024 Russian presidential election official shares, CEC/CIK'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/RUS/ADM1/',
            'license': 'GeoBoundaries RUS ADM1: Open Data Commons Open Database License 1.0',
            'note': (
                'Administrative federal-subject boundaries, not electoral districts. Includes only the '
                '83 internationally recognised federal subjects present in the source; Crimea, Sevastopol '
                'and the four Ukrainian regions claimed or occupied in 2022 are excluded (the source '
                'contains no such features). Weights are 2021 Census population, not registered voters '
                '(2024 CEC registered voters nationally: 113,011,059) and exclude Russians abroad. Local '
                'five-bloc profiles are curated approximations anchored to the country bloc weights and '
                'tilted by official 2024 presidential shares relative to population-weighted national '
                'means, with a subject-type prior for ethnic_regionalists; they are not polling data, and '
                'the official results reflect a severely controlled, unfree electoral environment. '
                'Presidential election only: no parliamentary district mode is offered; the single '
                '450-seat metadata group exists only for the shared map schema.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'state-duma-metadata',
                'name': 'State Duma seat metadata (not offered as a mode)',
                'districtIds': all_ids,
                'seats': 450,
            },
        ],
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
    print(f'Updated RUSSIA: {len(entry["districts"])} federal subjects, {total_chars} path chars')
    assert len(entry['districts']) == EXPECTED_FEATURES
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'federal subject', 'many': 'federal subjects'}
    assert len(entry['groups']) == 1 and len(entry['groups'][0]['districtIds']) == EXPECTED_FEATURES
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_POPULATION
    assert all(set(district['blocs']) == set(BLOC_IDS) for district in entry['districts'])
    assert all(all(0 < value < 1 for value in district['blocs'].values()) for district in entry['districts'])
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700 for district in entry['districts'])


if __name__ == '__main__':
    main()
