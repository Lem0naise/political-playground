#!/usr/bin/env python3
"""Build the HUNGARY National Assembly district map in src/data/districts.json.

Real-world system (checked 27 December 2026):
  - Act CCIII of 2011 on the Election of Members of the National Assembly,
    as amended (constituency boundaries revised with effect from 31 December
    2024: Budapest reduced from 18 to 16 constituencies, Pest increased from
    12 to 14): 199 members elected in a single round.
  - 106 single-member constituencies (one member each, plurality / first past
    the post) and 93 national-list seats. Parties need 5% of the valid party
    and national-minority list votes (10% for a joint list of two parties,
    15% for three or more; national-minority lists have a preferential quota).
  - List seats are allocated by the D'Hondt method from list votes plus
    "wasted"/surplus constituency votes: votes for losing party candidates
    and the winner's votes above the runner-up + 1 are added to that party's
    national-list total. The 12 April 2026 election returned Tisza 141 seats
    (96 constituency + 45 list), Fidesz-KDNP 52 (10 + 42) and Mi Hazánk 6
    (0 + 6).

Game implementation and approximation:
  - Geometry is the official 2026 OEVK polygon layer published by the
    National Election Office (NVI) in oevk.json (106 official single-member
    constituency polygons). It is projected equirectangularly at Hungary's
    mid-latitude, north-up, into the shared 1000 x 700 SVG space and
    simplified for display. mapKind is "official".
  - The 20 overview units are the 19 counties plus Budapest. County
    assignments follow the official MAZ county codes and are cross-checked
    against geoBoundaries HUN ADM1 (the layer has 19 county features and
    omits Budapest; the Budapest overview is the union of its 16 official
    NVI constituency polygons).
  - Weights are the official 10 April 2026 OEVK registered-voter totals
    (sum 7,618,472).
  - Local bloc profiles are a documented heuristic mapping of the official
    12 April 2026 domestic party-list votes by OEVK (Tisza 3,339,527;
    Fidesz-KDNP 2,175,671; Mi Hazánk 353,513; DK 69,767; MKKP 50,789; total
    5,989,267 at polling stations mapped to constituencies) onto six game
    blocs. Postal/diaspora, foreign/absentee and minority-list votes are not
    assigned to constituencies and are not in the local profiles.
  - The game uses the existing `mixed-member-pr` engine with a fixed 199-seat
    chamber and 5% threshold (no 3-win exception). Hungary's real system is
    mixed-member majoritarian: 106 constituency winners keep their seats,
    while the 93-seat national list is allocated separately by D'Hondt with
    surplus ("winner compensation") and losing-candidate votes added. That
    separate 93-seat tier, D'Hondt list formula, joint-list 10%/15%
    thresholds and surplus-vote compensation are not modelled; instead the
    game allocates all 199 seats proportionally by Sainte-Laguë and seats
    constituency winners within their party's entitlement. The mode copy
    discloses this approximation.

Usage: python3 scripts/build-hungary-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from shapely.geometry import Polygon, shape
from shapely.ops import transform as shapely_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/hungary-2026-election.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/hungary')
CACHE.mkdir(parents=True, exist_ok=True)
OEVK_CACHE = CACHE / 'oevk.json'
ADM1_CACHE = CACHE / 'hun-adm1.geojson'
OEVK_URL = 'https://portal-data.valasztas.hu/files/69e0e63136df18000235c26e/oevk.json'
ADM1_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/HUN/ADM1/geoBoundaries-HUN-ADM1_simplified.geojson'
)
SOURCE_PAGE = 'https://www.valasztas.hu/ogy2026-letoltheto-es-tovabbfeldolgozhato-adatok'
ADM1_API = 'https://www.geoboundaries.org/api/current/gbOpen/HUN/ADM1/'

BLOC_IDS = [
    'fidesz_heartland',
    'tisza_centrists',
    'urban_liberals',
    'left_social_democrats',
    'far_right_nationalists',
    'rural_working_class',
]

# Official 12 April 2026 domestic party-list vote by OEVK -> six game blocs.
# Documented heuristic mapping, not survey data or an official demographic
# breakdown. Every mapped value is renormalised per constituency.
BLOC_MATRIX = {
    'tisza': {
        'tisza_centrists': 0.72,
        'urban_liberals': 0.16,
        'rural_working_class': 0.08,
        'left_social_democrats': 0.04,
    },
    'fidesz_kdnp': {
        'fidesz_heartland': 0.84,
        'rural_working_class': 0.12,
        'far_right_nationalists': 0.04,
    },
    'mi_hazank': {
        'far_right_nationalists': 0.78,
        'fidesz_heartland': 0.12,
        'rural_working_class': 0.10,
    },
    'dk': {
        'left_social_democrats': 0.58,
        'urban_liberals': 0.42,
    },
    'mkkp': {
        'urban_liberals': 0.68,
        'tisza_centrists': 0.20,
        'left_social_democrats': 0.12,
    },
}

COUNTY_BY_CODE = {
    '01': 'Budapest',
    '02': 'Baranya',
    '03': 'Bács-Kiskun',
    '04': 'Békés',
    '05': 'Borsod-Abaúj-Zemplén',
    '06': 'Csongrád-Csanád',
    '07': 'Fejér',
    '08': 'Győr-Moson-Sopron',
    '09': 'Hajdú-Bihar',
    '10': 'Heves',
    '11': 'Jász-Nagykun-Szolnok',
    '12': 'Komárom-Esztergom',
    '13': 'Nógrád',
    '14': 'Pest',
    '15': 'Somogy',
    '16': 'Szabolcs-Szatmár-Bereg',
    '17': 'Tolna',
    '18': 'Vas',
    '19': 'Veszprém',
    '20': 'Zala',
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 24.0
SIMPLIFY_TOLERANCE = 0.45
MIN_RING_AREA = 0.05


def fetch_cached(path: Path, url: str, referer: str | None = None) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    headers = {'User-Agent': 'political-playground-hungary-builder/1.0'}
    if referer:
        headers['Referer'] = referer
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=120) as response:
        path.write_bytes(response.read())


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, values.get(key, 0.0)) for key in BLOC_IDS)
    if total <= 0:
        raise RuntimeError('Hungary constituency has no mapped list votes')
    rounded = {key: round(max(0.0, values.get(key, 0.0)) / total, 4) for key in BLOC_IDS}
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        rounded = {key: max(0.0001, rounded[key]) for key in BLOC_IDS}
        scale = sum(rounded.values())
        rounded = {key: round(rounded[key] / scale, 4) for key in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    if any(rounded[key] <= 0 for key in BLOC_IDS):
        raise RuntimeError(f'Hungary constituency bloc profile is not positive: {rounded}')
    return rounded


def bloc_profile(district: dict) -> dict[str, float]:
    votes = district['listVotes']
    values = {key: 0.0 for key in BLOC_IDS}
    for party, count in votes.items():
        if party not in BLOC_MATRIX:
            raise RuntimeError(f'Unknown reference party key {party}')
        for bloc, weight in BLOC_MATRIX[party].items():
            values[bloc] += count * weight
    return normalize_blocs(values)


def parse_oevk_polygon(raw: str) -> Polygon:
    coords = []
    for token in raw.split(','):
        lat, lon = (float(part) for part in token.strip().split())
        coords.append((lon, lat))
    if coords[0] != coords[-1]:
        coords.append(coords[0])
    geom = Polygon(coords)
    if not geom.is_valid:
        geom = geom.buffer(0)
    if geom.is_empty or geom.geom_type != 'Polygon':
        raise RuntimeError('NVI OEVK polygon did not produce a valid Polygon')
    return geom


def path_and_label(geom) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= MIN_RING_AREA]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = list(part.exterior.coords)
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def fit_projection(geoms: list):
    """Equirectangular projection at mid-latitude, north-up in 1000x700 SVG."""
    min_lon = min(geom.bounds[0] for geom in geoms)
    max_lon = max(geom.bounds[2] for geom in geoms)
    min_lat = min(geom.bounds[1] for geom in geoms)
    max_lat = max(geom.bounds[3] for geom in geoms)
    lon_scale = math.cos(math.radians((min_lat + max_lat) / 2))
    projected_width = (max_lon - min_lon) * lon_scale
    projected_height = max_lat - min_lat
    scale = min(
        (MAP_WIDTH - 2 * MAP_PADDING) / projected_width,
        (MAP_HEIGHT - 2 * MAP_PADDING) / projected_height,
    )
    offset_x = (MAP_WIDTH - projected_width * scale) / 2 - min_lon * lon_scale * scale
    offset_y = (MAP_HEIGHT - projected_height * scale) / 2 + max_lat * scale

    def project(lon, lat, z=None):
        return lon * lon_scale * scale + offset_x, -lat * scale + offset_y

    return project


def build_entry() -> dict:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['HUNGARY']['blocs']]
    if set(known_blocs) != set(BLOC_IDS):
        raise RuntimeError(f'Hungary bloc mismatch: country={known_blocs}, builder={BLOC_IDS}')

    districts_ref = reference['districts']
    if len(districts_ref) != 106:
        raise RuntimeError(f'Reference must contain 106 constituencies, found {len(districts_ref)}')
    if len({d['name'] for d in districts_ref}) != 106 or len({d['id'] for d in districts_ref}) != 106:
        raise RuntimeError('Reference constituency names/ids must be unique')
    electorate_total = sum(d['electorate'] for d in districts_ref)
    if electorate_total != 7618472:
        raise RuntimeError(f'Reference OEVK electorates must sum to 7,618,472, found {electorate_total}')
    expected_domestic = reference['domesticOevkListVotes']
    for key in ['tisza', 'fidesz_kdnp', 'mi_hazank', 'dk', 'mkkp']:
        actual = sum(d['listVotes'][key] for d in districts_ref)
        if actual != expected_domestic[key]:
            raise RuntimeError(f'Reference {key} list votes {actual} != {expected_domestic[key]}')
    if sum(expected_domestic[k] for k in ['tisza', 'fidesz_kdnp', 'mi_hazank', 'dk', 'mkkp']) != 5989267:
        raise RuntimeError('Reference domestic list votes must sum to 5,989,267')

    fetch_cached(OEVK_CACHE, OEVK_URL)
    fetch_cached(ADM1_CACHE, ADM1_URL)
    raw_oevk = json.loads(OEVK_CACHE.read_text(encoding='utf-8'))
    if len(raw_oevk) != 106:
        raise RuntimeError(f'NVI OEVK geometry must contain 106 features, found {len(raw_oevk)}')

    ref_by_key = {(d['countyCode'], d['evk']): d for d in districts_ref}
    geoms: dict[str, Polygon] = {}
    raw_by_id: dict[str, dict] = {}
    for feature in raw_oevk:
        maz = str(feature['maz'])
        evk = str(feature['evk'])
        key = (maz, evk)
        if key not in ref_by_key:
            raise RuntimeError(f'NVI geometry feature {key} not in reference')
        ref = ref_by_key[key]
        if COUNTY_BY_CODE[maz] != ref['county']:
            raise RuntimeError(f'County code mismatch for {key}')
        geom = parse_oevk_polygon(feature['poligon'])
        geoms[ref['id']] = geom
        raw_by_id[ref['id']] = ref
    if len(geoms) != 106:
        raise RuntimeError(f'Expected 106 unique NVI OEVK polygons, found {len(geoms)}')

    adm1 = json.loads(ADM1_CACHE.read_text(encoding='utf-8'))
    adm_by_name = {
        feature['properties']['shapeName']: shape(feature['geometry']).buffer(0)
        for feature in adm1['features']
    }
    if len(adm_by_name) != 19 or 'Budapest' in adm_by_name:
        raise RuntimeError(
            f'geoBoundaries HUN ADM1 expected 19 county features without Budapest, found {sorted(adm_by_name)}'
        )
    expected_counties = {name for name in COUNTY_BY_CODE.values() if name != 'Budapest'}
    if set(adm_by_name) != expected_counties:
        raise RuntimeError('geoBoundaries HUN ADM1 county names do not match reference county names')
    # Cross-check each constituency against its official county (Budapest is
    # not present in the ADM1 release and is validated only through the NVI
    # geometry and MAZ code).
    for district_id, geom in geoms.items():
        county = raw_by_id[district_id]['county']
        if county == 'Budapest':
            continue
        adm_geom = adm_by_name[county]
        if not adm_geom.buffer(0.002).covers(geom.representative_point()):
            raise RuntimeError(f'{district_id} representative point falls outside geoBoundaries {county}')
        overlap = geom.intersection(adm_geom).area
        best = max(adm_by_name, key=lambda name: geom.intersection(adm_by_name[name]).area)
        if best != county or overlap <= 0:
            raise RuntimeError(f'{district_id} does not sit in geoBoundaries county {county}')

    project = fit_projection(list(geoms.values()))
    projected = {
        district_id: shapely_transform(project, geom).simplify(
            SIMPLIFY_TOLERANCE, preserve_topology=True
        )
        for district_id, geom in geoms.items()
    }

    districts = []
    ordered_refs = sorted(districts_ref, key=lambda d: (int(d['countyCode']), int(d['evk'])))
    for ref in ordered_refs:
        district_id = ref['id']
        path, label = path_and_label(projected[district_id])
        districts.append({
            'id': district_id,
            'name': ref['name'],
            'weight': ref['electorate'],
            'region': ref['county'],
            'blocs': bloc_profile(ref),
            'path': path,
            'label': label,
        })

    group = {
        'id': 'national',
        'name': 'National list',
        'districtIds': [d['id'] for d in districts],
        'seats': 93,
    }

    return {
        'mixedMember': {
            'totalSeats': 199,
            'thresholdPercent': 5,
            'thresholdConstituencyWins': 0,
            'regionalLists': False,
        },
        'mapKind': 'official',
        'modes': ['mixed-member-pr', 'national-pr'],
        'source': {
            'source': (
                'Nemzeti Választási Iroda (NVI) 2026 parliamentary election OEVK '
                'geojson and official OEVK electorates/results; geoBoundaries HUN ADM1 '
                '(19 counties, Wikimedia Commons, CC0); Act CCIII of 2011 on the '
                'Election of Members of the National Assembly'
            ),
            'url': SOURCE_PAGE,
            'license': (
                'Public election data and official constituency spatial data published '
                'by the National Election Office (NVI, valasztas.hu); geoBoundaries '
                'HUN ADM1 CC0 1.0 Public Domain Dedication (Wikimedia Commons)'
            ),
            'note': (
                '106 official 2026 single-member parliamentary constituencies (OEVK) '
                'from NVI oevk.json (boundaries revised 31 Dec 2024: Budapest 16, Pest '
                '14; 19 counties and Budapest overview from county MAZ codes and '
                'geoBoundaries HUN ADM1, whose release contains 19 county features and '
                'omits Budapest, so the Budapest overview is the union of its 16 '
                'official NVI polygons). Weights are official 10 April 2026 OEVK '
                'registered voters (total 7,618,472). Local bloc profiles are a '
                'documented heuristic mapping of the official 12 April 2026 domestic '
                'party-list votes by OEVK (Tisza 3,339,527; Fidesz-KDNP 2,175,671; '
                'Mi Hazánk 353,513; DK 69,767; MKKP 50,789; total 5,989,267; postal, '
                'foreign/absentee and minority-list votes excluded from local profiles) '
                'onto six game blocs. The 12 April 2026 election returned 141 Tisza '
                '(96 constituency + 45 list), 52 Fidesz-KDNP (10 + 42) and 6 Mi Hazánk '
                '(0 + 6) seats. The game uses the existing mixed-member-pr engine with '
                '199 seats and a 5% threshold; Hungary\'s separate 93-seat national '
                'list, D\'Hondt list allocation, surplus/winner-compensation votes and '
                'joint-list 10%/15% thresholds are not modelled, and constituency '
                'winners are seated within a proportional entitlement instead of being '
                'guaranteed their seat.'
            ),
        },
        'modeInfo': {
            'mixed-member-pr': {
                'label': 'National Assembly — mixed-member approximation',
                'description': (
                    'Hungary’s National Assembly has 199 members: 106 elected by '
                    'first past the post in single-member constituencies and 93 from '
                    'national party lists with a 5% threshold (10% for two-party and '
                    '15% for larger joint lists). In real law the 106 constituency '
                    'winners keep their seats and the 93 list seats are allocated '
                    'separately by D’Hondt after adding surplus “winner compensation” '
                    'and losing-candidate votes to each qualifying party’s list total. '
                    'This game mode uses the fixed-chamber mixed-member engine as an '
                    'approximation: all 199 seats are allocated proportionally '
                    '(Sainte-Laguë) among parties reaching 5%, and constituency '
                    'winners are seated only within their party’s entitlement. The '
                    'separate 93-seat list tier, D’Hondt list formula, surplus-vote '
                    'winner compensation, joint-list 10%/15% thresholds, minority '
                    'lists and independent candidates are not modelled; 100 seats form '
                    'a majority.'
                ),
                'summary': (
                    '199 seats · 106 constituencies + 93 national list · 5% threshold '
                    '· mixed-member approximation'
                ),
            },
        },
        'districts': districts,
        'groups': [group],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries']['HUNGARY'] = entry
    tmp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    tmp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated HUNGARY: {len(entry["districts"])} constituencies, '
        f'{len(entry["groups"])} group, 199 seats, {total_chars} path chars'
    )
    assert len(entry['districts']) == 106
    assert entry['mixedMember'] == {
        'totalSeats': 199,
        'thresholdPercent': 5,
        'thresholdConstituencyWins': 0,
        'regionalLists': False,
    }
    assert all(abs(sum(d['blocs'].values()) - 1) < 0.001 for d in entry['districts'])
    assert all(all(v > 0 for v in d['blocs'].values()) for d in entry['districts'])


if __name__ == '__main__':
    main()
