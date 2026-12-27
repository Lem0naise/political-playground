#!/usr/bin/env python3
"""Build the Iran provincial map in src/data/districts.json.

The map supplies Iran's 31 provinces as the projection, campaign-map and
Declaration Night layer for the standalone two-round presidential campaign.
Iran's parliamentary elections (Islamic Consultative Assembly) are not
modelled: `modes` offers only `national-pr`, and the 31 one-province `groups`
are dormant schema placeholders required by `CountryDistricts` (each with a
placeholder seat count of 1); `district-pr` is not offered.

Geometry comes from geoBoundaries IRN ADM1 (OpenStreetMap/Wambacher, ODbL
1.0). The source contains 32 features because Mazandaran is split into two
disconnected polygons; the builder unions them into one province and asserts
exactly 31 provinces.

Weights are the official Statistical Centre of Iran 2016 census provincial
populations (total 79,926,270), the latest published census as of
27 December 2026 (the 1405/2026 census field operations had ended but its
preliminary results were not yet published).

Local five-bloc profiles are a documented curated heuristic derived from the
2024 presidential election's first-round provincial votes and turnout (28 June
2024; plus the 5 July runoff recorded in the reference for provenance), the
2016 census population (to impute three provinces whose reported turnout is
marked TBD) and a curated regional ethnic-minority weight. They are game
constants, not official statistics, polling or a historical replay.

The reference data lives in scripts/data/iran-2024-presidential.json. The
builder replaces only countries.IRAN in src/data/districts.json, preserves all
other countries and top-level fields, and writes atomically.

Usage: python3 scripts/build-iran-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/iran-2024-presidential.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/iran')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'irn-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/IRN/ADM1/geoBoundaries-IRN-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'revolutionary_loyalists',
    'z_generation_dissenters',
    'urban_middle_reformists',
    'traditional_bazaari_merchants',
    'marginalized_ethnic_minorities',
]

EXPECTED_PROVINCE_COUNT = 31
EXPECTED_CENSUS_2016 = 79_926_270
NATIONAL_TURNOUT_2024_PCT = 39.93
SIMPLIFY_TOLERANCE = 0.35
MIN_RING_AREA = 0.35

# geoBoundaries IRN ADM1 shapeName -> canonical province display name.
# Mazandaran appears twice in the source and is unioned into one province.
FEATURE_NAMES = {
    'Alborz': 'Alborz',
    'Ardabil': 'Ardabil',
    'Bushehr': 'Bushehr',
    'Chaharmahal and Bakhtiari': 'Chaharmahal and Bakhtiari',
    'East Azerbaijan': 'East Azerbaijan',
    'Isfahan': 'Isfahan',
    'Fars': 'Fars',
    'Gilan': 'Gilan',
    'Golestan': 'Golestan',
    'Hamadan': 'Hamadan',
    'Hormozgan': 'Hormozgan',
    'Ilam': 'Ilam',
    'Kerman': 'Kerman',
    'Kermanshah': 'Kermanshah',
    'Khuzestan': 'Khuzestan',
    'Kohgiluyeh and Boyer-Ahmad': 'Kohgiluyeh and Boyer-Ahmad',
    'Kurdistan': 'Kurdistan',
    'Lorestan': 'Lorestan',
    'Markazi': 'Markazi',
    'Mazandaran': 'Mazandaran',
    'North Khorasan': 'North Khorasan',
    'Qazvin': 'Qazvin',
    'Qom': 'Qom',
    'Razavi Khorasan': 'Razavi Khorasan',
    'Semnan': 'Semnan',
    'Sistan and Baluchestan': 'Sistan and Baluchestan',
    'South Khorasan': 'South Khorasan',
    'Tehran': 'Tehran',
    'West Azerbaijan': 'West Azerbaijan',
    'Yazd': 'Yazd',
    'Zanjan': 'Zanjan',
}

# Curated regional ethnic-minority weights (0..1), not census shares.
# Used only to orient the five-bloc profiles toward the country bloc model.
MINORITY_WEIGHTS = {
    'Alborz': 0.15,
    'Ardabil': 0.65,
    'Bushehr': 0.20,
    'Chaharmahal and Bakhtiari': 0.35,
    'East Azerbaijan': 0.75,
    'Isfahan': 0.12,
    'Fars': 0.15,
    'Gilan': 0.10,
    'Golestan': 0.35,
    'Hamadan': 0.10,
    'Hormozgan': 0.35,
    'Ilam': 0.50,
    'Kerman': 0.12,
    'Kermanshah': 0.45,
    'Khuzestan': 0.40,
    'Kohgiluyeh and Boyer-Ahmad': 0.50,
    'Kurdistan': 0.75,
    'Lorestan': 0.40,
    'Markazi': 0.12,
    'Mazandaran': 0.10,
    'North Khorasan': 0.35,
    'Qazvin': 0.15,
    'Qom': 0.10,
    'Razavi Khorasan': 0.10,
    'Semnan': 0.08,
    'Sistan and Baluchestan': 0.75,
    'South Khorasan': 0.18,
    'Tehran': 0.15,
    'West Azerbaijan': 0.75,
    'Yazd': 0.08,
    'Zanjan': 0.35,
}


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def imputed_turnout_pct(province: dict, turnout_scale: float) -> float:
    """Estimate a missing first-round turnout from total votes / census population."""
    first = province['firstRound2024']
    if first['turnoutPct'] is not None:
        return float(first['turnoutPct'])
    estimate = (first['totalVotes'] / province['census2016']) * turnout_scale * 100
    return min(75.0, estimate)


def derive_blocs(province: dict, turnout_scale: float) -> dict[str, float]:
    """Map 2024 first-round geography and minority weight onto the five game blocs.

    Documented heuristic, not official results or survey data:
    - reformist Pezeshkian vote base splits into urban-middle reformists,
      Z-generation dissenters (who also absorb non-voters) and marginalized
      ethnic minorities (oriented by the curated minority weight);
    - principlist Jalili/Ghalibaf/Pourmohammadi vote base splits into
      revolutionary loyalists and traditional bazaari merchants;
    - the runoff totals are kept in the reference for provenance/verification
      but the formula uses the four-way first-round vote and turnout.
    """
    first = province['firstRound2024']
    p = first['pezeshkian']
    j = first['jalili']
    g = first['ghalibaf']
    q = first['pourmohammadi']
    valid = p + j + g + q
    if valid <= 0:
        raise RuntimeError(f"{province['name']}: no valid first-round votes")
    pezeshkian = p / valid
    jalili = j / valid
    ghalibaf = g / valid
    pourmohammadi = q / valid
    turnout = imputed_turnout_pct(province, turnout_scale) / 100.0
    minority_weight = float(province['minorityWeight'])

    minority_share = min(0.60, 0.08 + 0.65 * minority_weight) * pezeshkian
    remaining_pezeshkian = pezeshkian - minority_share
    urban = 0.68 * remaining_pezeshkian + 0.12 * ghalibaf
    z_generation = 0.32 * remaining_pezeshkian + 0.31 * (1.0 - turnout)
    loyalists = 0.40 * jalili + 0.40 * ghalibaf + 0.55 * pourmohammadi
    bazaari = 0.15 * jalili + 0.42 * ghalibaf + 0.35 * pourmohammadi

    values = {
        'revolutionary_loyalists': loyalists,
        'z_generation_dissenters': z_generation,
        'urban_middle_reformists': urban,
        'traditional_bazaari_merchants': bazaari,
        'marginalized_ethnic_minorities': minority_share,
    }
    total = sum(values.values())
    if total <= 0:
        raise RuntimeError(f"{province['name']}: bloc profile is empty")
    rounded = {bloc: round(values[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f"{province['name']}: non-positive bloc profile {rounded}")
    if abs(sum(rounded.values()) - 1) > 1e-9:
        raise RuntimeError(f"{province['name']}: bloc profile does not sum to 1")
    return rounded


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


def path_and_label(geom, min_area: float = MIN_RING_AREA) -> tuple[str, list[float]]:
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
    known_blocs = [bloc['id'] for bloc in countries['IRAN']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')
    if set(MINORITY_WEIGHTS) != {province['name'] for province in reference['provinces']}:
        raise RuntimeError('Minority-weight table does not match the reference provinces')
    if any(not 0 < weight <= 1 for weight in MINORITY_WEIGHTS.values()):
        raise RuntimeError('Minority weights must stay in (0, 1]')

    provinces = reference['provinces']
    if len(provinces) != EXPECTED_PROVINCE_COUNT:
        raise RuntimeError(f'Expected {EXPECTED_PROVINCE_COUNT} provinces, found {len(provinces)}')
    names = [province['name'] for province in provinces]
    ids = [province['id'] for province in provinces]
    if len(set(names)) != EXPECTED_PROVINCE_COUNT or len(set(ids)) != EXPECTED_PROVINCE_COUNT:
        raise RuntimeError('Duplicate province name or id in reference')
    if set(names) != set(FEATURE_NAMES.values()):
        raise RuntimeError('Reference province names do not match the geoBoundaries mapping')
    census_total = sum(province['census2016'] for province in provinces)
    if census_total != EXPECTED_CENSUS_2016:
        raise RuntimeError(f'2016 census total {census_total} != {EXPECTED_CENSUS_2016}')
    for province in provinces:
        if province['minorityWeight'] != MINORITY_WEIGHTS[province['name']]:
            raise RuntimeError(f"{province['name']}: minority weight mismatch between reference and builder")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    grouped_geoms: dict[str, list] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_NAMES:
            raise RuntimeError(f'Unexpected geoBoundaries IRN ADM1 feature {feature_name!r}')
        name = FEATURE_NAMES[feature_name]
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        grouped_geoms.setdefault(name, []).append(geom)
    if set(grouped_geoms) != set(FEATURE_NAMES.values()):
        missing = sorted(set(FEATURE_NAMES.values()) - set(grouped_geoms))
        raise RuntimeError(f'geoBoundaries coverage mismatch; missing {missing}')
    raw_geoms = {
        name: parts[0] if len(parts) == 1 else unary_union(parts)
        for name, parts in grouped_geoms.items()
    }
    if sum(len(parts) for parts in grouped_geoms.values()) != 32:
        raise RuntimeError('Expected 32 source features (Mazandaran appears twice)')
    if len(grouped_geoms['Mazandaran']) != 2:
        raise RuntimeError('Expected Mazandaran to appear as two disconnected source features')
    if len(raw_geoms) != EXPECTED_PROVINCE_COUNT:
        raise RuntimeError(f'geoBoundaries produced {len(raw_geoms)} provinces, expected {EXPECTED_PROVINCE_COUNT}')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        name: shapely_transform(equirect, geom)
        for name, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 22)
    layout = {
        name: shapely_transform(fit, geom).simplify(SIMPLIFY_TOLERANCE, preserve_topology=True)
        for name, geom in projected.items()
    }

    total_first_round_votes = sum(province['firstRound2024']['totalVotes'] for province in provinces)
    national_votes_per_population = total_first_round_votes / census_total
    turnout_scale = (NATIONAL_TURNOUT_2024_PCT / 100.0) / national_votes_per_population

    districts = []
    groups = []
    for province in sorted(provinces, key=lambda item: item['name']):
        geom = layout[province['name']]
        path, label = path_and_label(geom)
        districts.append({
            'id': province['id'],
            'name': province['name'],
            'nation': 'Iran',
            'weight': province['census2016'],
            'blocs': derive_blocs(province, turnout_scale),
            'path': path,
            'label': label,
        })
        # Dormant one-province placeholder group: CountryDistricts requires every
        # district in a group, but district-pr is not an offered mode for Iran.
        groups.append({
            'id': province['id'],
            'name': province['name'],
            'districtIds': [province['id']],
            'seats': 1,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'province',
            'many': 'provinces',
        },
        'source': {
            'source': (
                'Administrative provinces from geoBoundaries IRN ADM1 (OpenStreetMap, Wambacher); '
                'Statistical Centre of Iran 2016 census provincial populations; '
                '2024 presidential election provincial results (first round and runoff)'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/IRN/ADM1/',
            'license': 'GeoBoundaries IRN ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'note': (
                'Administrative provincial boundaries, not electoral constituencies and not an '
                'electoral college: the 31 provinces are the local projection and Declaration Night '
                'layer for the standalone two-round presidential campaign. Weights are the official '
                '2016 Statistical Centre of Iran census provincial populations (total 79,926,270), the '
                'latest published census on 27 December 2026; the 1405/2026 census had completed field '
                'operations but preliminary results were not yet published. Local five-bloc profiles '
                'are curated game heuristics derived from the 28 June 2024 first-round provincial '
                'votes and turnout, a curated regional ethnic-minority weight, and the 2016 census '
                'population; they are not official statistics, polling or a historical replay. Only '
                'national-pr and the separate Presidential election campaign are offered: the dormant '
                'one-province groups are schema placeholders and district-pr is not offered. Iran’s '
                'Islamic Consultative Assembly elections, Guardian Council candidate vetting and '
                'disqualifications, and the theocratic structure are not modelled.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['IRAN'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated IRAN: {len(entry["districts"])} provinces, {total_chars} path chars')
    assert len(entry['districts']) == EXPECTED_PROVINCE_COUNT
    assert len(entry['groups']) == EXPECTED_PROVINCE_COUNT
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'province', 'many': 'provinces'}
    assert sum(district['weight'] for district in entry['districts']) == EXPECTED_CENSUS_2016
    assert all(group['districtIds'] == [district['id']] and group['seats'] == 1
               for group, district in zip(entry['groups'], entry['districts']))
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
