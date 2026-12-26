#!/usr/bin/env python3
"""Build the SWEDEN Riksdag map entry in src/data/districts.json.

Real-world system (checked 26 December 2026):
  - 349-seat Riksdag: 310 fixed constituency seats (fasta valkretsmandat) in
    29 valkretsar + 39 national adjustment seats (utjämningsmandat).
  - Valmyndigheten decides the fixed-seat apportionment by 30 April of the
    election year from eligible voters; for 2026 the decision of 5 May 2026
    uses the 2 March 2026 electorate (1 March was a Sunday) and gives 310
    fixed seats (Stockholms län +1 to 41, Göteborgs kommun +1 to 18, Kalmar
    län -1 to 7; all other valkretsar unchanged from 2022).
  - Modified Sainte-Laguë with first divisor 1.2 (Vallagen 2005:837 ch. 14
    ss. 3-5): a party needs 4% nationally to share in the allocation, or 12%
    in a single valkrets to contest that valkrets's fixed seats only (no
    adjustment seats). Fixed seats are allocated per valkrets; all 349 seats
    are distributed nationally as one constituency among 4% parties (excluding
    fixed seats held by below-threshold parties); fixed seats above a party's
    national entitlement are returned to under-represented parties in the same
    valkrets (not valkretsar with fewer than 3 fixed seats); remaining
    adjustment seats are placed where each party's next odd-number comparison
    number is highest (raw votes where it has no fixed seat there).
  - Verification against the official 2026 final result reproduces all 349
    seats (232 valkrets-party seat counts) exactly.

Map and reference data:
  - 29 valkretsar dissolved from the 290 municipalities of geoBoundaries SWE
    ADM2 (2017 municipality outlines, CC0 1.0, Wikimedia Commons/geoBoundaries)
    using Valmyndigheten's 2026 municipality-to-valkrets table. Geometry is
    administrative, not an official electoral boundary file: mapKind "admin".
    North-up equirectangular projection fitted into 1000 x 700 SVG space.
  - Weights are the official 2 March 2026 eligible-voter counts used for the
    fixed-seat apportionment (total 7,996,396). Local bloc profiles are a
    documented heuristic from the official 13 September 2026 valkrets party
    votes in scripts/data/sweden-constituencies-2026.json (minor parties
    omitted and mapped shares renormalised to the game's five Sweden blocs),
    not official demographics.
  - Only countries.SWEDEN is replaced; every other country and top-level field
    in districts.json is preserved and written atomically.

Usage: python3 scripts/build-sweden-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/sweden-constituencies-2026.json'
CACHE = Path('/tmp/opencode/geo/sweden')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'swe-adm2.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/SWE/ADM2/geoBoundaries-SWE-ADM2_simplified.geojson'
)
SOURCE_PAGE = 'https://www.val.se/valresultat-och-statistik/statistik-och-data/radata-val-2026'

# geoBoundaries ADM2 feature name -> official Swedish municipality name.
FEATURE_ALIASES = {
    'Gothenburg': 'Göteborg',
}

BLOC_IDS = [
    'social_democrats',
    'liberal_conservatives',
    'nationalist_populists',
    'green_left_progressives',
    'rural_centrists',
]

# Official 2026 valkrets party votes -> the game's five Sweden blocs.
# Minor parties ("Övriga anmälda partier") are omitted and the mapped shares
# are renormalised per valkrets.
BLOC_MATRIX = {
    'Arbetarepartiet-Socialdemokraterna': {'social_democrats': 1.0},
    'Moderaterna': {'liberal_conservatives': 1.0},
    'Liberalerna (tidigare Folkpartiet)': {'liberal_conservatives': 1.0},
    'Kristdemokraterna': {'liberal_conservatives': 0.6, 'rural_centrists': 0.4},
    'Sverigedemokraterna': {'nationalist_populists': 1.0},
    'Vänsterpartiet': {'green_left_progressives': 1.0},
    'Miljöpartiet de gröna': {'green_left_progressives': 1.0},
    'Centerpartiet': {'rural_centrists': 1.0},
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 16.0
SIMPLIFY_TOLERANCE = 0.38
MIN_RING_AREA = 0.5


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL,
        headers={'User-Agent': 'political-playground-sweden-district-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(party_votes: dict[str, float]) -> dict[str, float]:
    mapped = {bloc: 0.0 for bloc in BLOC_IDS}
    for party, votes in party_votes.items():
        weights = BLOC_MATRIX.get(party)
        if not weights:
            continue
        for bloc, weight in weights.items():
            mapped[bloc] += votes * weight
    total = sum(mapped.values())
    if total <= 0:
        raise RuntimeError('valkrets has no mapped party votes')
    rounded = {bloc: round(mapped[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'zero bloc share in profile: {rounded}')
    return rounded


def path_and_label(geom, min_area: float = MIN_RING_AREA) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    parts = [part for part in parts if not part.is_empty]
    kept = [part for part in parts if part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = list(part.exterior.coords)
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    largest = max(kept, key=lambda part: part.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def build_entry(reference: dict) -> dict:
    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))

    valkrets = reference['valkrets']
    if len(valkrets) != 29:
        raise RuntimeError(f'expected 29 valkretsar, found {len(valkrets)}')
    if sum(entry['fixedSeats'] for entry in valkrets) != 310:
        raise RuntimeError('fixed seats should sum to 310')
    if sum(entry['eligibleVoters'] for entry in valkrets) != 7996396:
        raise RuntimeError('eligible-voter weights should sum to 7,996,396')

    municipality_to_valkrets: dict[str, str] = {}
    for entry in valkrets:
        for municipality in entry['municipalities']:
            name = municipality['name']
            if name in municipality_to_valkrets:
                raise RuntimeError(f'duplicate municipality {name}')
            municipality_to_valkrets[name] = entry['id']
    if len(municipality_to_valkrets) != 290:
        raise RuntimeError(f'expected 290 municipalities, found {len(municipality_to_valkrets)}')

    geometries: dict[str, list] = {entry['id']: [] for entry in valkrets}
    seen_municipalities: set[str] = set()
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        name = FEATURE_ALIASES.get(feature_name, feature_name)
        district_id = municipality_to_valkrets.get(name)
        if district_id is None:
            raise RuntimeError(f'unmapped municipality feature: {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        geometries[district_id].append(geom)
        seen_municipalities.add(name)
    missing = sorted(set(municipality_to_valkrets) - seen_municipalities)
    if missing:
        raise RuntimeError(f'municipalities missing from geoBoundaries: {missing}')

    merged: dict[str, object] = {}
    for entry in valkrets:
        if not geometries[entry['id']]:
            raise RuntimeError(f'no geometry for {entry["id"]}')
        geom = unary_union(geometries[entry['id']])
        if not geom.is_valid:
            geom = geom.buffer(0)
        merged[entry['id']] = geom

    all_bounds = [geom.bounds for geom in merged.values()]
    mid_lat = (min(bound[1] for bound in all_bounds) + max(bound[1] for bound in all_bounds)) / 2
    cos_lat = math.cos(math.radians(mid_lat))

    def equirectangular(lon: float, lat: float, z=None) -> tuple[float, float]:
        # SVG y grows downward, so negate latitude to keep north at the top.
        return math.radians(lon) * cos_lat, -math.radians(lat)

    projected = {
        district_id: shapely_transform(equirectangular, geom)
        for district_id, geom in merged.items()
    }
    xs: list[float] = []
    ys: list[float] = []
    for geom in projected.values():
        for part in (geom.geoms if geom.geom_type == 'MultiPolygon' else [geom]):
            for x, y in part.exterior.coords:
                xs.append(x)
                ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    inner_w = MAP_WIDTH - 2 * MAP_PADDING
    inner_h = MAP_HEIGHT - 2 * MAP_PADDING
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    offset_x = (MAP_WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (MAP_HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    def fit(x: float, y: float, z=None) -> tuple[float, float]:
        return x * scale + offset_x, y * scale + offset_y

    districts = []
    groups = []
    for entry in valkrets:
        geom = shapely_transform(fit, projected[entry['id']]).simplify(
            SIMPLIFY_TOLERANCE, preserve_topology=True,
        )
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'weight': entry['eligibleVoters'],
            'nation': 'Sweden',
            'blocs': normalize_blocs(entry['partyVotes']),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': entry['fixedSeats'],
            'allocation': 'sainte-lague',
            'firstDivisor': 1.2,
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'source': {
            'source': (
                'geoBoundaries SWE ADM2 (2017 municipalities, Wikimedia Commons) dissolved into the 29 '
                'Riksdag valkretsar using Valmyndigheten’s 2026 municipality-to-valkrets table; '
                'Valmyndigheten final 2026 Riksdag result and 5 May 2026 fixed-seat decision'
            ),
            'url': SOURCE_PAGE,
            'license': (
                'CC0 1.0 Universal (geoBoundaries SWE ADM2, Wikimedia Commons municipality map); '
                'Valmyndigheten election data and Swedish statutes public domain; game derivation original'
            ),
            'note': (
                'Current law (checked 26 December 2026): Riksdagen has 349 seats — 310 fixed valkretsmandat '
                'in 29 valkretsar plus 39 utjämningsmandat. Fixed seats are apportioned by Valmyndigheten from '
                'eligible voters (5 May 2026 decision using 2 March 2026 electorate: 310 fixed seats; '
                'Stockholms län 41 and Göteborgs kommun 18 gained one, Kalmar län lost one to 7). Modified '
                'Sainte-Laguë uses first divisor 1.2: parties need 4% nationally, or 12% in a valkrets for that '
                'valkrets’s fixed seats only (no adjustment seats). Fixed seats are allocated per valkrets; all '
                '349 seats are distributed nationally as one constituency among 4% parties excluding fixed seats '
                'of below-threshold parties; fixed seats above a party’s national entitlement are returned and '
                'reassigned within the same valkrets (never in a valkrets with fewer than 3 fixed seats); '
                'remaining adjustment seats are placed where each party’s next odd comparison number is highest '
                '(raw votes where it holds no fixed seat there). The official 2026 result is reproduced exactly. '
                'Weights are the official 2 March 2026 eligible-voter counts (7,996,396 total). Local bloc shares '
                'are a documented heuristic from the 13 September 2026 valkrets party votes mapped to the five '
                'game blocs (minor parties omitted, renormalised per valkrets), not official demographics. The '
                '29 polygons are dissolved administrative municipalities, not an official electoral boundary '
                'file, so mapKind is "admin".'
            ),
            'mapNote': (
                'Valkretsar are dissolved administrative municipality polygons (geoBoundaries SWE ADM2) matched '
                'to Valmyndigheten’s 2026 municipality-to-valkrets table, simplified for the game map; boundaries '
                'are approximate, not official electoral boundary geometry.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Riksdag proportional (leveling seats)',
                'description': (
                    'Sweden elects 349 MPs: 310 fixed constituency seats across 29 valkretsar and 39 national '
                    'adjustment seats. Parties need 4% nationally — or 12% in a valkrets for that valkrets’s fixed '
                    'seats only — to share in the allocation. Fixed seats and national totals use modified '
                    'Sainte-Laguë (first divisor 1.2); fixed seats above a party’s national entitlement are '
                    'returned and reassigned within the same valkrets, and adjustment seats are placed where each '
                    'party’s next odd comparison number is highest. 175 seats form a majority.'
                ),
                'summary': '349 seats · 29 valkretsar · 310 fixed + 39 adjustment · 4% threshold (12% in a valkrets) · modified Sainte-Laguë 1.2',
            },
        },
        'leveling': {
            'totalSeats': 349,
            'levelingSeats': 39,
            'thresholdPercent': 4,
            'firstDivisor': 1.2,
            'districtThresholdPercent': 12,
            'overhang': 'return-surplus',
            'placement': 'comparison-number',
            'tierLabels': {'first': 'Constituency', 'second': 'Adjustment'},
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry(reference)
    data['countries']['SWEDEN'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload, encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = entry['leveling']['totalSeats']
    print(
        f'Updated SWEDEN: {len(entry["districts"])} valkretsar, '
        f'{sum(group["seats"] for group in entry["groups"])} fixed + '
        f'{entry["leveling"]["levelingSeats"]} adjustment = {total_seats} seats, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 29 and len(entry['groups']) == 29 and total_seats == 349
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in entry['districts'])


if __name__ == '__main__':
    main()
