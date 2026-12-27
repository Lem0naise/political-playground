#!/usr/bin/env python3
"""Build the Kenya 47-county map in src/data/districts.json.

Kenya's President is elected under Constitution of Kenya art. 138 (checked
27 December 2026): a candidate is declared elected in the first round only with
more than half of all votes cast nationally AND at least 25% of the votes cast
in each of more than half of the 47 counties (at least 24 counties). Otherwise
the top two contest a fresh election within 30 days. The game configures this
as the generic `presidentialSpread: { thresholdPercent: 25, minRegions: 24 }`
over 47 county units; the strict >50% national test remains the generic
two-round rule.

The bundled map is a county presidential projection layer only. No Kenyan
parliamentary district mode is offered (`modes: ["national-pr"]`); the dormant
county group exists only to satisfy the shared map schema and is never used for
seat allocation.

Geometry is geoBoundaries KEN ADM1 (`mapKind: "admin"`), RCMRD GeoPortal /
Africa GeoPortal, boundary year 2020, simplified layer, projected north-up with
an equirectangular projection centred on Kenya's mean latitude, fitted to the
shared 1000 x 700 viewBox and simplified with Shapely.

Weights are the official IEBC 2022 registered-voter counts by county from the
15 August 2022 presidential declaration (47 counties total 22,110,015; the
separate Diaspora row of 10,443 electors has no county polygon and is excluded).

Local bloc profiles are a documented curated heuristic over the existing five
Kenya game blocs, combining official 2022 county presidential votes with
transparent regional coefficients for Mount Kenya, arid/rangeland (ASAL) and
urban character. They are not polling, census or official bloc data. The
formulas and coefficient lists are in `derive_blocs` below and in
docs/maps/kenya.md. The reference table lives in
scripts/data/kenya-counties-2022.json.

The builder replaces only countries.KENYA in src/data/districts.json and
preserves all other countries and top-level fields, writing atomically.

Usage: python3 scripts/build-kenya-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/kenya-counties-2022.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/kenya')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'ken-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/KEN/ADM1/geoBoundaries-KEN-ADM1_simplified.geojson'
)

BLOC_IDS = [
    'hustler_nation_loyalists',
    'gen_z_tribeless_activists',
    'mount_kenya_pragmatists',
    'broad_based_coalitionists',
    'marginalized_pastoralists',
]

# geoBoundaries KEN ADM1 shapeName -> official county display name. Every other
# feature name matches the IEBC county name directly.
FEATURE_NAMES = {
    'Tharaka': 'Tharaka-Nithi',
}

# Curated regional coefficients for the 2022-vote-to-bloc heuristic:
# - Mount Kenya core (Central and Eastern Mount Kenya counties): mt = 1.0.
# - Mount Kenya fringe (Rift Valley counties with large Mount Kenya electorates):
#   mt = 0.35.
# - Arid and semi-arid rangeland / pastoralist counties (North, North-Eastern,
#   Coast hinterland and southern Rift rangelands): asal = 1.0.
# - Urban character 0..1, used only to route part of the Odinga/Ruto/minor vote
#   towards the tribeless activists bloc. Default is 0.05.
MT_CORE = {
    'Kiambu', "Murang'a", 'Kirinyaga', 'Nyeri', 'Nyandarua', 'Embu',
    'Tharaka-Nithi', 'Meru',
}
MT_FRINGE = {'Nakuru', 'Laikipia'}
ASAL = {
    'Turkana', 'Marsabit', 'Mandera', 'Wajir', 'Garissa', 'Isiolo', 'Samburu',
    'West Pokot', 'Baringo', 'Laikipia', 'Narok', 'Kajiado', 'Tana River',
}
URBAN = {
    'Nairobi': 1.0,
    'Mombasa': 0.9,
    'Kisumu': 0.65,
    'Nakuru': 0.55,
    'Uasin Gishu': 0.5,
    'Kiambu': 0.5,
    'Machakos': 0.4,
    'Kajiado': 0.35,
    'Kilifi': 0.35,
    'Kakamega': 0.25,
    'Meru': 0.2,
    'Bungoma': 0.2,
    'Kisii': 0.2,
    'Laikipia': 0.2,
    'Nyeri': 0.2,
    'Trans Nzoia': 0.2,
    'Busia': 0.15,
    'Homa Bay': 0.15,
    'Migori': 0.15,
    'Kwale': 0.15,
    'Taita Taveta': 0.15,
    'Siaya': 0.1,
    'Lamu': 0.1,
    'Marsabit': 0.1,
    'Isiolo': 0.1,
    'Garissa': 0.15,
    'Wajir': 0.1,
    'Mandera': 0.1,
    'Turkana': 0.1,
}
URBAN_DEFAULT = 0.05


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def derive_blocs(county: dict) -> dict[str, float]:
    votes = county['votes']
    total = sum(float(votes[key]) for key in ('ruto', 'odinga', 'wajackoyah', 'waihiga'))
    if total <= 0:
        raise RuntimeError(f"{county['name']}: no positive 2022 candidate votes")
    ruto = float(votes['ruto']) / total
    odinga = float(votes['odinga']) / total
    minor = 1.0 - ruto - odinga
    name = county['name']
    mt = 1.0 if name in MT_CORE else (0.35 if name in MT_FRINGE else 0.0)
    asal = 1.0 if name in ASAL else 0.0
    urban = URBAN.get(name, URBAN_DEFAULT)

    values = {
        # Mount Kenya pragmatists: Ruto's dominant Mount Kenya coalition vote,
        # a small Odinga vote in Mount Kenya, and a small share of the minor vote.
        'mount_kenya_pragmatists': (
            ruto * (0.02 + 0.55 * mt)
            + odinga * (0.02 + 0.10 * mt)
            + minor * 0.03
        ),
        # Marginalized pastoralists: a larger share of both major candidates'
        # votes in arid/rangeland counties plus part of the minor vote.
        'marginalized_pastoralists': (
            ruto * (0.01 + 0.16 * asal)
            + odinga * (0.18 * asal)
            + minor * 0.10
        ),
        # Gen Z tribeless activists: urban share of both major candidates'
        # votes plus the largest share of Wajackoyah/Mwaure protest votes.
        'gen_z_tribeless_activists': (
            ruto * (0.05 + 0.12 * urban)
            + odinga * (0.10 + 0.45 * urban)
            + minor * 0.55
        ),
        # Broad-based coalitionists: the remainder of Raila Odinga's vote, a
        # small share of Ruto's vote and part of the minor vote.
        'broad_based_coalitionists': (
            ruto * 0.03
            + odinga * (1.0 - (0.02 + 0.10 * mt) - (0.18 * asal)
                        - (0.10 + 0.45 * urban) - 0.03)
            + minor * 0.20
        ),
        # Hustler nation loyalists: the remainder of Ruto's vote plus small
        # shares of Odinga's and the minor vote.
        'hustler_nation_loyalists': (
            ruto * (1.0 - (0.02 + 0.55 * mt) - (0.01 + 0.16 * asal)
                    - (0.05 + 0.12 * urban) - 0.03)
            + odinga * 0.03
            + minor * 0.12
        ),
    }
    if set(values) != set(BLOC_IDS):
        raise RuntimeError(f"{name}: bloc formula keys mismatch")
    if any(not math.isfinite(value) or value < -1e-12 for value in values.values()):
        raise RuntimeError(f'{name}: negative or invalid bloc weight: {values}')
    # 1% floor of the county total for any bloc that would otherwise be absent,
    # so every county profile carries all five game blocs.
    for bloc in BLOC_IDS:
        if values[bloc] < 0.01:
            values[bloc] = 0.01
    grand = sum(values.values())
    rounded = {bloc: round(values[bloc] / grand, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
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
    known_blocs = [bloc['id'] for bloc in countries['KENYA']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')

    ref_counties = reference['counties']
    if len(ref_counties) != 47:
        raise RuntimeError(f'Expected 47 reference counties, found {len(ref_counties)}')
    if len({county['id'] for county in ref_counties}) != 47:
        raise RuntimeError('Reference county IDs are not unique')
    if sum(county['registeredVoters'] for county in ref_counties) != 22110015:
        raise RuntimeError('47-county registered-voter total must be 22,110,015')
    for county in ref_counties:
        if not isinstance(county['registeredVoters'], int) or county['registeredVoters'] <= 0:
            raise RuntimeError(f"{county['id']}: invalid registered-voter weight")
        if set(county['votes']) != {'ruto', 'odinga', 'wajackoyah', 'waihiga'}:
            raise RuntimeError(f"{county['id']}: unexpected 2022 candidate keys")

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        display_name = FEATURE_NAMES.get(feature_name, feature_name)
        if display_name in raw_geoms:
            raise RuntimeError(f'Duplicate geoBoundaries KEN ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[display_name] = geom
    ref_names = {county['name'] for county in ref_counties}
    if set(raw_geoms) != ref_names or len(raw['features']) != 47:
        missing = sorted(ref_names - set(raw_geoms))
        extra = sorted(set(raw_geoms) - ref_names)
        raise RuntimeError(f'geoBoundaries coverage mismatch: missing={missing}, extra={extra}')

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
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        name: shapely_transform(fit, geom).simplify(0.35, preserve_topology=True)
        for name, geom in projected.items()
    }

    districts = []
    ids = []
    for county in sorted(ref_counties, key=lambda item: item['code']):
        name = county['name']
        geom = layout[name]
        path, label = path_and_label(geom)
        if not (0 <= label[0] <= 1000 and 0 <= label[1] <= 700):
            raise RuntimeError(f'{name}: label outside canvas: {label}')
        if not path.startswith('M') or not path.endswith('Z'):
            raise RuntimeError(f'{name}: invalid path')
        ids.append(county['id'])
        districts.append({
            'id': county['id'],
            'name': name,
            'nation': 'Kenya',
            'region': name,
            'weight': county['registeredVoters'],
            'blocs': derive_blocs(county),
            'path': path,
            'label': label,
        })

    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {
            'one': 'county',
            'many': 'counties',
        },
        'presidentialSpread': {
            'thresholdPercent': 25,
            'minRegions': 24,
        },
        'source': {
            'source': (
                'County boundaries from geoBoundaries KEN ADM1 (RCMRD GeoPortal / Africa GeoPortal); '
                'IEBC 15 August 2022 presidential declaration county results and registered voters; '
                'Constitution of Kenya art. 138'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM1/',
            'license': (
                'GeoBoundaries KEN ADM1: Public Domain (RCMRD GeoPortal / Africa GeoPortal; '
                'geoBoundaries project data CC BY 4.0); IEBC and Constitution of Kenya public data'
            ),
            'note': (
                '47 county administrative polygons used only for the standalone presidential campaign '
                'and its county projection; no Kenyan parliamentary district mode is offered (modes: '
                'national-pr only) and the county group is schema metadata, not a seat apportionment. '
                'Weights are official IEBC 2022 registered voters by county (47 counties 22,110,015; the '
                'separate Diaspora row of 10,443 registered voters and 5,988 valid votes has no county '
                'polygon and is excluded from the map). Local bloc profiles are a curated heuristic '
                'from 2022 county presidential votes plus documented Mount Kenya, arid/rangeland and '
                'urban coefficients, not official polling, census or bloc data. Presidential rule: more '
                'than 50% of all votes cast nationally and at least 25% of votes cast in at least 24 of '
                'the 47 counties (Constitution art. 138(4)); otherwise the top two contest a fresh '
                'election within 30 days (art. 138(5)-(7)). Geometry is administrative, not official '
                'IEBC electoral boundaries.'
            ),
        },
        'districts': districts,
        'groups': [{
            'id': 'kenya-counties',
            'name': 'Kenya counties (presidential projection metadata only)',
            'districtIds': ids,
            'seats': 47,
        }],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['KENYA'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_weight = sum(district['weight'] for district in entry['districts'])
    print(f'Updated KENYA: {len(entry["districts"])} counties, weight {total_weight}, {total_chars} path chars')
    assert len(entry['districts']) == 47 and len(entry['groups']) == 1
    assert entry['groups'][0]['districtIds'] == [district['id'] for district in entry['districts']]
    assert entry['presidentialUnit'] == 'region'
    assert entry['presidentialUnitLabels'] == {'one': 'county', 'many': 'counties'}
    assert entry['presidentialSpread'] == {'thresholdPercent': 25, 'minRegions': 24}
    assert total_weight == 22110015
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(district['blocs'] == derive_blocs(next(
        county for county in json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))['counties']
        if county['id'] == district['id']
    )) for district in entry['districts'])


if __name__ == '__main__':
    main()
