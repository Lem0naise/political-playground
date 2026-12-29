#!/usr/bin/env python3
"""Build the ESTONIA Riigikogu map entry in src/data/districts.json.

Real-world system (checked 29 December 2026):
  - 101-seat Riigikogu elected in 12 multi-member electoral districts
    (valimisringkonnad). The next election is on 7 March 2027.
  - District apportionment: the National Electoral Committee (VVK) divides the
    total number of voters by 101, divides each district's 1 November 2026
    voter count by that quota, gives each district the integer part and
    distributes the remaining mandates by largest remainder (Riigikogu
    Election Act § 7). VVK decision nr 109 of 3 December 2026 sets the 2027
    distribution: 10, 13, 8, 16, 6, 5, 6, 6, 8, 8, 8, 7 = 101 seats. The
    builder reproduces it from the official 1 November 2026 voter counts
    (982,878 total: 890,887 domestic + 91,991 abroad).
  - District seats: a simple quota (valid votes in the district / district
    seats) is calculated. Parties with at least 5% of the valid votes
    nationwide receive one seat for each full quota in the district and one
    more when the remaining votes are at least 75% of the simple quota
    (§ 62(3)). Personal mandates won by candidates reaching the quota count
    inside their party's district total. The game simulates parties rather
    than individual candidates, so personal mandates are included in the
    party's district-seat entitlement rather than allocated separately; this
    reproduces the official 2023 party-by-party and district-by-district
    result exactly (75 district/personal seats + 26 compensation seats).
  - Compensation seats: seats left over after districts are shared nationally
    only among parties with at least 5% of the valid votes nationwide, using
    the modified D'Hondt series 1, 2^0.9, 3^0.9, 4^0.9, ... and skipping as
    many leading divisors for each party as the number of seats it already
    won in the electoral districts (§ 62(4)-(5)).
  - Open-list personal voting, candidate-level ordering, the 10%/5% candidate
    thresholds, national-list candidate placement, independents and parties
    below 5% winning a personal mandate are not modelled.

Geometry and reference data:
  - Official EHAK WFS (Maa- ja Ruumiamet / Kliimaministeerium, CC BY 4.0):
    current 78 municipalities (ehak:omavalitsuste_piirid) and Tallinn's eight
    official city districts (ehak:asustusyksuste_piirid filtered to Tallinn).
    The 77 non-Tallinn municipalities plus 8 Tallinn linnaosad (85 units) are
    dissolved into the 12 electoral districts of Riigikogu Election Act § 6.
    The linnaosa union is checked against the Tallinn municipality polygon.
    This is official administrative geometry combined by law, not an election
    authority boundary file, so mapKind is "admin".
  - Committed reference snapshot scripts/data/estonia-riigikogu-2027.json
    holds the official 1.11.2026 voter counts, the 2027 apportionment, the
    official 2023 district-level party votes and seats (Valimised.ee open data
    API, CC BY 4.0), and the bloc heuristic matrix.
  - District weight is the official 1.11.2026 voter count by district (the
    same counts used for the 2027 apportionment). Local bloc profiles are a
    documented heuristic from the official 5 March 2023 district party votes
    of the six parties that crossed the 5% threshold (minor parties and
    independents omitted and renormalised), not official demographics.
  - Only countries.ESTONIA is replaced; every other country and top-level
    field in districts.json is preserved and written atomically.

Usage: python3 scripts/build-estonia-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
import warnings
from fractions import Fraction
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/estonia-riigikogu-2027.json'
CACHE = Path('/tmp/opencode/geo/estonia')
CACHE.mkdir(parents=True, exist_ok=True)

WFS_BASE = 'https://gsavalik.envir.ee/geoserver/ehak/ows'
MUNICIPALITIES_PATH = CACHE / 'omavalitsused.json'
TALLINN_PATH = CACHE / 'tallinn-linnaosad.json'
MUNICIPALITIES_URL = (
    f'{WFS_BASE}?service=WFS&version=2.0.0&request=GetFeature'
    '&typeNames=ehak:omavalitsuste_piirid&outputFormat=application/json&srsName=EPSG:4326'
)
TALLINN_FILTER = urllib.parse.quote("omavalitsus='Tallinn'")
TALLINN_URL = (
    f'{WFS_BASE}?service=WFS&version=2.0.0&request=GetFeature'
    '&typeNames=ehak:asustusyksuste_piirid&outputFormat=application/json&srsName=EPSG:4326'
    f'&CQL_FILTER={TALLINN_FILTER}'
)

BLOC_IDS = [
    'urban_liberals',
    'national_conservatives',
    'minority_integrationists',
    'nordic_social_democrats',
    'rural_traditionalists',
]

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 20.0
SIMPLIFY_TOLERANCE = 0.45
MIN_RING_AREA = 0.35
AREA_TOLERANCE = 1e-6

# Riigikogu Election Act § 6 composition. County codes come from EHAK.
COUNTY_TO_DISTRICT = {
    '0037': 4,  # Harju (except Tallinn)
    '0071': 4,  # Rapla
    '0039': 5,  # Hiiu
    '0056': 5,  # Lääne
    '0074': 5,  # Saare
    '0060': 6,  # Lääne-Viru
    '0045': 7,  # Ida-Viru
    '0052': 8,  # Järva
    '0084': 8,  # Viljandi
    '0050': 9,  # Jõgeva
    '0079': 9,  # Tartu county (Tartu city split out below)
    '0081': 11,  # Valga
    '0064': 11,  # Põlva
    '0087': 11,  # Võru
    '0068': 12,  # Pärnu
}
TALLINN_MUNICIPALITY_CODE = '0784'
TARTU_CITY_CODE = '0793'
TALLINN_LINNAOSA_DISTRICTS = {
    '0176': 1,  # Haabersti
    '0614': 1,  # Põhja-Tallinna
    '0339': 1,  # Kristiine
    '0298': 2,  # Kesklinna
    '0387': 2,  # Lasnamäe
    '0596': 2,  # Pirita
    '0482': 3,  # Mustamäe
    '0524': 3,  # Nõmme
}


def fetch_cached(path: Path, url: str) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(
        url,
        headers={'User-Agent': 'political-playground-estonia-district-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        path.write_bytes(response.read())


def largest_remainder(voters: dict[int, int], seats: int) -> dict[int, int]:
    total = sum(voters.values())
    if total <= 0:
        raise RuntimeError('apportionment voters must be positive')
    exact = {key: Fraction(count * seats, total) for key, count in voters.items()}
    allocation = {key: int(value) for key, value in exact.items()}
    left = seats - sum(allocation.values())
    order = sorted(
        voters,
        key=lambda key: (
            -(exact[key] - int(exact[key])),
            -voters[key],
            key,
        ),
    )
    for key in order[:left]:
        allocation[key] += 1
    return allocation


def verify_apportionment(reference: dict) -> None:
    districts = reference['districts']
    if len(districts) != 12:
        raise RuntimeError(f'expected 12 electoral districts, found {len(districts)}')
    if sum(entry['seats2027'] for entry in districts) != 101:
        raise RuntimeError('2027 seat apportionment must sum to 101')
    apportionment = reference['apportionment2027']
    if sum(entry['voters2027'] for entry in districts) != apportionment['totalVoters']:
        raise RuntimeError('district 2027 voter counts do not match apportionment total')
    if apportionment['domesticVoters'] + apportionment['abroadVoters'] != apportionment['totalVoters']:
        raise RuntimeError('domestic + abroad voters do not match total')
    if apportionment['totalVoters'] != 982878:
        raise RuntimeError('unexpected 1 November 2026 voter total')
    computed = largest_remainder({entry['number']: entry['voters2027'] for entry in districts}, 101)
    expected = {entry['number']: entry['seats2027'] for entry in districts}
    if computed != expected:
        raise RuntimeError(f'2027 apportionment mismatch: computed {computed}, expected {expected}')
    for entry in districts:
        if entry['seats2023'] != entry['seats2027']:
            if entry['number'] not in (8, 9):
                raise RuntimeError(f'only districts 8 and 9 changed seats for 2027: {entry["number"]}')
    if sum(entry['seats2023'] for entry in districts) != 101:
        raise RuntimeError('2023 seat allocation must sum to 101')


def normalize_blocs(party_votes: dict[str, int], matrix: dict[str, dict[str, float]]) -> dict[str, float]:
    mapped = {bloc: 0.0 for bloc in BLOC_IDS}
    used_votes = 0
    for party, votes in party_votes.items():
        weights = matrix.get(party)
        if not weights:
            continue
        used_votes += votes
        for bloc, weight in weights.items():
            if bloc not in mapped:
                raise RuntimeError(f'unknown bloc {bloc} in reference matrix')
            mapped[bloc] += votes * weight
    if used_votes <= 0:
        raise RuntimeError('district has no mapped party votes')
    total = sum(mapped.values())
    rounded = {bloc: round(mapped[bloc] / total, 4) for bloc in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f'zero bloc share in profile: {rounded}')
    if abs(sum(rounded.values()) - 1.0) > 1e-9:
        raise RuntimeError(f'bloc profile does not sum to 1: {rounded}')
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
    fetch_cached(MUNICIPALITIES_PATH, MUNICIPALITIES_URL)
    fetch_cached(TALLINN_PATH, TALLINN_URL)
    municipalities = json.loads(MUNICIPALITIES_PATH.read_text(encoding='utf-8'))
    tallinn = json.loads(TALLINN_PATH.read_text(encoding='utf-8'))

    verify_apportionment(reference)
    districts_ref = reference['districts']
    by_number = {entry['number']: entry for entry in districts_ref}

    geometries: dict[int, list] = {entry['number']: [] for entry in districts_ref}
    seen_municipalities: set[str] = set()
    tallinn_geom = None
    for feature in municipalities['features']:
        props = feature['properties']
        code = props['ehak_kood']
        name = props['omavalitsus']
        county = props['maakond_kood']
        if code in seen_municipalities:
            raise RuntimeError(f'duplicate municipality code {code}')
        seen_municipalities.add(code)
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if code == TALLINN_MUNICIPALITY_CODE:
            tallinn_geom = geom
            continue
        if code == TARTU_CITY_CODE:
            district_number = 10
        else:
            district_number = COUNTY_TO_DISTRICT.get(county)
            if district_number is None:
                raise RuntimeError(f'unmapped county {county} for {name} ({code})')
        geometries[district_number].append(geom)
    if len(seen_municipalities) != 78:
        raise RuntimeError(f'expected 78 municipalities, found {len(seen_municipalities)}')
    if tallinn_geom is None:
        raise RuntimeError('Tallinn municipality polygon missing')

    linnaosa_geoms = []
    seen_linnaosad: set[str] = set()
    for feature in tallinn['features']:
        props = feature['properties']
        code = props['ehak_kood']
        if props.get('tyyp') != 'linnaosa' or props.get('omavalitsus') != 'Tallinn':
            raise RuntimeError(f'unexpected Tallinn asustusyksus feature: {props}')
        district_number = TALLINN_LINNAOSA_DISTRICTS.get(code)
        if district_number is None:
            raise RuntimeError(f'unmapped Tallinn linnaosa {props.get("asustusyksus")} ({code})')
        if code in seen_linnaosad:
            raise RuntimeError(f'duplicate Tallinn linnaosa code {code}')
        seen_linnaosad.add(code)
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        linnaosa_geoms.append(geom)
        geometries[district_number].append(geom)
    if seen_linnaosad != set(TALLINN_LINNAOSA_DISTRICTS):
        raise RuntimeError('Tallinn linnaosad do not match the expected eight city districts')
    linnaosa_union = unary_union(linnaosa_geoms)
    if tallinn_geom.symmetric_difference(linnaosa_union).area > tallinn_geom.area * 1e-5:
        raise RuntimeError('Tallinn linnaosad do not cover the Tallinn municipality polygon')

    merged: dict[int, object] = {}
    for entry in districts_ref:
        number = entry['number']
        if not geometries[number]:
            raise RuntimeError(f'no geometry for district {number}')
        geom = unary_union(geometries[number])
        if not geom.is_valid:
            geom = geom.buffer(0)
        merged[number] = geom

    # Every administrative unit must be used exactly once and the twelve
    # districts must partition the country's municipal geometry.
    everything = unary_union([geom for geoms in geometries.values() for geom in geoms])
    country = unary_union([shape(feature['geometry']) for feature in municipalities['features']])
    if everything.symmetric_difference(country).area > country.area * AREA_TOLERANCE:
        raise RuntimeError('district unions do not partition the country municipal geometry')

    all_bounds = [geom.bounds for geom in merged.values()]
    mid_lat = (min(bound[1] for bound in all_bounds) + max(bound[3] for bound in all_bounds)) / 2
    cos_lat = math.cos(math.radians(mid_lat))

    def equirectangular(lon: float, lat: float, z=None) -> tuple[float, float]:
        return math.radians(lon) * cos_lat, -math.radians(lat)

    projected = {
        number: shapely_transform(equirectangular, geom)
        for number, geom in merged.items()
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

    bloc_matrix = reference['blocMatrix']
    districts = []
    groups = []
    for entry in districts_ref:
        number = entry['number']
        geom = shapely_transform(fit, projected[number]).simplify(
            SIMPLIFY_TOLERANCE, preserve_topology=True,
        )
        path, label = path_and_label(geom)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'weight': entry['voters2027'],
            'blocs': normalize_blocs(entry['partyVotes2023'], bloc_matrix),
            'path': path,
            'label': label,
        })
        groups.append({
            'id': entry['id'],
            'name': entry['name'],
            'districtIds': [entry['id']],
            'seats': entry['seats2027'],
        })

    source_url = 'https://www.riigiteataja.ee/akt/304122026003'
    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'unitWords': {
            'district': {
                'one': 'valimisringkond',
                'many': 'valimisringkonnad',
                'label': 'Valimisringkonnad',
            },
        },
        'source': {
            'source': (
                'Estonian Land and Space Board (Maa- ja Ruumiamet) EHAK WFS '
                '(ehak:omavalitsuste_piirid and ehak:asustusyksuste_piirid); '
                'Riigikogu Election Act §§ 6, 7 and 62 (consolidated text in force 1 October 2024); '
                'VVK decision nr 109 of 3 December 2026 (2027 apportionment); '
                'Valimised.ee open data API (official 5 March 2023 Riigikogu results and '
                'district voters/valid votes)'
            ),
            'url': source_url,
            'license': (
                'Creative Commons Attribution 4.0 International (Estonian Land and Space Board / '
                'Ministry of Climate EHAK WFS; Valimised.ee open election data); Estonian statutes '
                'and VVK decisions public domain; game derivation original'
            ),
            'note': (
                'Current law (checked 29 December 2026): the Riigikogu has 101 members elected in '
                '12 multi-member electoral districts (Riigikogu Election Act § 6), next elected on '
                '7 March 2027. The 2027 apportionment (VVK decision nr 109, 3 December 2026, § 7) '
                'divides the 1 November 2026 voter register (982,878 voters including 91,991 abroad) '
                'by 101 and distributes seats by largest remainder: 10, 13, 8, 16, 6, 5, 6, 6, 8, 8, '
                '8 and 7. Within each district a simple quota (valid district votes / district seats) '
                'allocates district mandates: parties at or above 5% of valid votes nationwide get one '
                'mandate per full quota plus one when the remainder is at least 75% of the quota; '
                'personal mandates won by candidates reaching the quota are included in the party total. '
                'The remaining seats are compensation mandates distributed nationally among parties above '
                '5% by modified D’Hondt (divisors 1, 2^0.9, 3^0.9, 4^0.9…), skipping one divisor per '
                'district seat already won. The party-level formula reproduces the official 2023 result '
                'exactly: district/personal seats 75 (including 9 personal mandates) plus 26 compensation '
                'seats = 101, with Reform 37, EKRE 17, Centre 16, Eesti 200 14, SDE 9 and Isamaa 8. '
                'Weights are the official 1 November 2026 voter counts by district (982,878 total), the '
                'same counts used for the 2027 apportionment. Local bloc shares are a documented heuristic '
                'from the official 2023 district party votes of the six parties above 5%, mapped to the '
                'five game blocs (minor parties and independents omitted and renormalised), not official '
                'demographics or a forecast. The 12 districts are dissolved from official current EHAK '
                'administrative geometry (77 municipalities plus Tallinn’s 8 city districts); they are '
                'not an election-authority boundary file, so mapKind is "admin".'
            ),
            'mapNote': (
                'Valimisringkonnad are exact legal unions of municipalities and Tallinn city districts, '
                'assembled from the official EHAK municipal and linnaosa polygons (Maa- ja Ruumiamet, '
                'CC BY 4.0) and simplified for the game map; boundaries are administrative geometry, '
                'not an official VVK electoral boundary file.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Riigikogu — quota districts + modified D’Hondt compensation',
                'description': (
                    'Estonia elects 101 members of the Riigikogu in 12 multi-member valimisringkonnad '
                    'with a 5% national threshold. District seats use a simple quota — valid district '
                    'votes divided by the district’s seats — plus one extra seat when a qualifying '
                    'party’s remainder reaches 75% of the quota. Remaining compensation seats are '
                    'distributed nationally by modified D’Hondt (divisors 1, 2^0.9, 3^0.9, 4^0.9…), '
                    'skipping district seats already won. The 2027 apportionment gives each district '
                    '5–16 seats; 51 seats form a majority.'
                ),
                'summary': (
                    '101 seats · 12 valimisringkonnad · 5% threshold · simple quota + 75% rule · '
                    'modified D’Hondt compensation'
                ),
            },
        },
        'estonian': {
            'totalSeats': 101,
            'thresholdPercent': 5,
            'districtQuotaRemainderPercent': 75,
            'divisorExponent': 0.9,
            'tierLabels': {'first': 'District', 'second': 'Compensation'},
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry(reference)
    data['countries']['ESTONIA'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload, encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated ESTONIA: {len(entry["districts"])} valimisringkonnad, '
        f'{sum(group["seats"] for group in entry["groups"])} 2027 seats, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 12 and len(entry['groups']) == 12
    assert sum(group['seats'] for group in entry['groups']) == 101
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in entry['districts'])


if __name__ == '__main__':
    main()
