#!/usr/bin/env python3
"""Build the GREECE Hellenic Parliament map entry in src/data/districts.json.

Real-world system (checked 26 December 2026):
  - 300-member Hellenic Parliament (Vouli ton Ellinon): 285 MPs elected in
    59 electoral constituencies (eklogikes perifereies) under PD 26/2012
    Article 1 as amended by Law 4555/2018 (Attica split into 8 constituencies,
    Thessaloniki into 2; the other constituencies are the pre-1985 prefectures)
    plus 15 State-list (Epikrateias) MPs elected nationwide.
  - Seat apportionment across the 59 constituencies: Presidential Decree
    8/2023 (FEK A 16/25.01.2023), based on the 2021 census legal population
    (9,715,375): quota = total / 285, floor(population / quota) plus leftover
    seats by largest remainder. This reproduces all 285 seats exactly.
  - Seat allocation: Law 4654/2020 (FEK A 15/29.01.2020), amending Articles
    99-100 of PD 26/2012 and first applied on 25 June 2023 (the 2016 simple-PR
    law applied in May 2023). Reinforced proportional representation:
      * 3% national threshold on all valid ballots (including overseas);
      * the leading single party (or qualifying coalition list whose average
        member strength exceeds the largest single party) receives a sliding
        bonus: 20 seats at 25%, plus 1 seat for each full 0.5 percentage point
        above 25%, capped at 50 seats at 40% or more;
      * the remaining 250-280 seats are allocated nationally among qualifying
        parties by Hare quota and largest remainder (Article 99(3)), and the
        leading party also takes its proportional share before the bonus.
    Law 5285/2026 (FEK A 33/05.03.2026) adds a 3-seat overseas constituency and
    reduces the State list to 12, but it did not obtain the 200 votes needed
    under Constitution Article 54(1) and therefore applies only from the
    second following election, not the next (2027) election. December 2026
    reform discussions (5% threshold / fixed 50-seat bonus) are not law.

Game approximation and map:
  - The map uses 59 district polygons built by dissolving the 324 Kallikratis
    municipalities in geoBoundaries GRC ADM3 (2010) according to the statutory
    constituency membership (PD 26/2012 Art. 1, 2018/2026 amendments, verified
    against the Ministry of Interior's 2023 municipal election returns).
    Mount Athos is not part of any electoral constituency and is not drawn.
    Geometry is administrative (not an official electoral commission boundary
    file), so mapKind is "admin".
  - The game's `district-pr` mode has one national allocation group of 300
    seats over all 59 districts, using Hare largest remainder, a 3% threshold
    and the sliding majority bonus. This reproduces Article 99's national
    party seat totals exactly. A separate `listTier` of 15 seats then splits
    each party's national seats into State-list seats (Article 100(1)-(3):
    national integer electoral measure and largest unused remainders among
    qualifying parties) and the remaining constituency seats at party level.
    Article 100(4)-(8)'s geographic distribution of the 285 constituency seats
    and preference crosses is not modelled; map districts show local vote
    strengths and do not elect separate MPs.
  - Population weights are the official 2021 legal population (dhemotes) from
    PD 8/2023. Local bloc shares are derived from the 25 June 2023 constituency
    party percentages (Ministry of Interior data as compiled by VotAntonio,
    votantonio.eu/data/grecia/elezioni/vouli-2023.json) through the documented
    heuristic mapping in BLOC_MATRIX below; minor lists are omitted and the
    remaining shares renormalised. They are a documented heuristic for the
    game's five synthetic Greek blocs, not official demographic data.

Usage: python3 scripts/build-greece-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/greece-constituencies-2023.json'
CACHE = Path('/tmp/opencode/geo/greece')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'grc-adm3-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/GRC/ADM3/geoBoundaries-GRC-ADM3_simplified.geojson'
)
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/GRC/ADM3/'

BLOC_IDS = [
    'neoliberal_modernizers',
    'orthodox_traditionalists',
    'social_democratic_pragmatists',
    'patriotic_populists',
    'anti_establishment_radicals',
]

# June 2023 party -> five game-bloc heuristic, in BLOC_IDS order.
# The game blocs are synthetic voter groups, not a one-to-one copy of 2023
# parties; ND is split between modernising, traditionalist and patriotic
# wings, SYRIZA/PASOK/KKE share the centre-left/left and anti-establishment
# blocs, and the three right-wing lists supply the patriotic and orthodox
# blocs. Lists not listed here (altri, fl, ek) are omitted and the mapped
# shares are renormalised per constituency.
BLOC_MATRIX = {
    'nd': [0.60, 0.25, 0.00, 0.15, 0.00],
    'syriza': [0.00, 0.00, 0.70, 0.00, 0.30],
    'pasok': [0.15, 0.00, 0.85, 0.00, 0.00],
    'kke': [0.00, 0.00, 0.20, 0.00, 0.80],
    'sp': [0.00, 0.40, 0.00, 0.60, 0.00],
    'el': [0.00, 0.30, 0.00, 0.70, 0.00],
    'niki': [0.00, 1.00, 0.00, 0.00, 0.00],
    'pe': [0.00, 0.00, 0.20, 0.00, 0.80],
    'm25': [0.00, 0.00, 0.20, 0.00, 0.80],
}

CONSTITUENCY_SEATS = 285
STATE_LIST_SEATS = 15
TOTAL_SEATS = 300
THRESHOLD_PCT = 3
BONUS_THRESHOLD_PCT = 25
BONUS_BASE_SEATS = 20
BONUS_MAX_SEATS = 50
BONUS_STEP_PCT = 0.5
BONUS_SEATS_PER_STEP = 1


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'political-playground-greece-builder/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response, CACHE_PATH.open('wb') as output:
        output.write(response.read())


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def normalize_blocs(results: dict[str, float]) -> dict[str, float]:
    mapped = [0.0] * len(BLOC_IDS)
    for party, share in results.items():
        weights = BLOC_MATRIX.get(party)
        if weights is None:
            continue
        for index, weight in enumerate(weights):
            mapped[index] += share * weight
    total = sum(mapped)
    if total <= 0:
        raise RuntimeError('No mapped party votes for bloc profile')
    rounded = {bloc: round(value / total, 4) for bloc, value in zip(BLOC_IDS, mapped)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def albers_projector(lon0: float, lat0: float, lat1: float, lat2: float):
    """Albers equal-area conic projection; SVG y grows downward (north up)."""
    rad = math.radians
    n = (math.sin(rad(lat1)) + math.sin(rad(lat2))) / 2
    c = math.cos(rad(lat1)) ** 2 + 2 * n * math.sin(rad(lat1))
    rho0 = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat0)))) / n

    def project(lon: float, lat: float) -> tuple[float, float]:
        rho = math.sqrt(max(0.0, c - 2 * n * math.sin(rad(lat)))) / n
        theta = n * rad(lon - lon0)
        return rho * math.sin(theta), rho * math.cos(theta) - rho0

    return project


def project_geometry(geom, projector):
    return shapely_transform(lambda x, y, z=None: projector(x, y), geom)


def fit_projector(geoms, box_width: float, box_height: float, padding: float):
    xs: list[float] = []
    ys: list[float] = []
    for geom in geoms:
        parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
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

    def project(x: float, y: float) -> tuple[float, float]:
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


def verify_apportionment(districts: list[dict]) -> None:
    total_population = sum(entry['population'] for entry in districts)
    total_seats = sum(entry['seats'] for entry in districts)
    if total_population != 9_715_375:
        raise RuntimeError(f'Unexpected 2021 legal population total: {total_population}')
    if total_seats != CONSTITUENCY_SEATS or len(districts) != 59:
        raise RuntimeError(f'Expected 59 districts / 285 seats, got {len(districts)} / {total_seats}')
    quota = total_population / CONSTITUENCY_SEATS
    floors = {entry['id']: int(entry['population'] / quota) for entry in districts}
    remainders = {entry['id']: entry['population'] - floors[entry['id']] * quota for entry in districts}
    leftover = CONSTITUENCY_SEATS - sum(floors.values())
    for district_id in sorted(remainders, key=lambda key: -remainders[key])[:leftover]:
        floors[district_id] += 1
    for entry in districts:
        if floors[entry['id']] != entry['seats']:
            raise RuntimeError(
                f"Apportionment mismatch for {entry['name']}: formula {floors[entry['id']]}, reference {entry['seats']}"
            )


def build_entry(reference: dict) -> dict:
    fetch_cached()
    districts_ref = reference['districts']
    verify_apportionment(districts_ref)

    raw = json.loads(CACHE_PATH.read_text())
    features_by_name: dict[str, list] = {}
    for feature in raw['features']:
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        features_by_name.setdefault(name, []).append(geom)

    adm3_to_id: dict[str, str] = {}
    for entry in districts_ref:
        for name in entry['adm3']:
            if name in adm3_to_id and adm3_to_id[name] != entry['id']:
                raise RuntimeError(f'ADM3 unit {name} assigned to multiple districts')
            adm3_to_id[name] = entry['id']

    missing = sorted(set(adm3_to_id) - set(features_by_name))
    if missing:
        raise RuntimeError(f'ADM3 features missing from geoBoundaries file: {missing}')
    extra = sorted(set(features_by_name) - set(adm3_to_id) - {'Mount Anthos'})
    if extra:
        raise RuntimeError(f'Unmapped ADM3 units: {extra}')

    district_geoms: dict[str, list] = {entry['id']: [] for entry in districts_ref}
    for name, geoms in features_by_name.items():
        district_id = adm3_to_id.get(name)
        if district_id is None:
            # Mount Athos is an autonomous monastic state, not part of any
            # electoral constituency (shown grey/empty on official maps).
            continue
        district_geoms[district_id].extend(geoms)

    raw_districts: dict[str, object] = {}
    for entry in districts_ref:
        geoms = district_geoms[entry['id']]
        if not geoms:
            raise RuntimeError(f"No ADM3 geometry for district {entry['id']}")
        merged = unary_union(geoms)
        if not merged.is_valid:
            merged = merged.buffer(0)
        raw_districts[entry['id']] = merged

    # Greece spans roughly 19-30E and 34.5-42N; Albers equal-area with central
    # meridian 23.5E and standard parallels 35N/41N keeps north upward.
    projector = albers_projector(23.5, 38.5, 35.0, 41.0)
    projected = {
        district_id: project_geometry(geom, projector)
        for district_id, geom in raw_districts.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 18)
    layout = {
        district_id: shapely_transform(fit, geom)
        for district_id, geom in projected.items()
    }

    districts = []
    for entry in districts_ref:
        geom = layout[entry['id']].simplify(0.35, preserve_topology=True)
        path, label = path_and_label(geom, 0.15)
        districts.append({
            'id': entry['id'],
            'name': entry['name'],
            'weight': entry['population'],
            'nation': 'Greece',
            'region': entry['region'],
            'blocs': normalize_blocs(entry['results2023']),
            'path': path,
            'label': label,
        })

    district_ids = [entry['id'] for entry in districts_ref]
    groups = [{
        'id': 'greece',
        'name': 'Hellenic Parliament (national allocation)',
        'districtIds': district_ids,
        'seats': TOTAL_SEATS,
        'allocation': 'hare-largest-remainder',
        'threshold': THRESHOLD_PCT,
        'majorityBonus': {
            'thresholdPct': BONUS_THRESHOLD_PCT,
            'seats': BONUS_BASE_SEATS,
            'capSeats': TOTAL_SEATS,
            'sliding': {
                'stepPct': BONUS_STEP_PCT,
                'seatsPerStep': BONUS_SEATS_PER_STEP,
                'maxSeats': BONUS_MAX_SEATS,
            },
        },
    }]

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'nationalList': True,
        'listTier': {
            'seats': STATE_LIST_SEATS,
            'labels': {'first': 'Constituency', 'second': 'State list'},
        },
        'source': {
            'source': (
                'geoBoundaries GRC ADM3 (2010 Kallikratis municipalities, Wikimedia Commons/geoBoundaries) '
                'dissolved into the 59 electoral constituencies of PD 26/2012 Art. 1 (as amended by Law 4555/2018); '
                'PD 8/2023 apportionment; 25 June 2023 Ministry of Interior constituency results'
            ),
            'url': META_URL,
            'license': (
                'CC0 1.0 (geoBoundaries GRC ADM3 compilation; underlying Wikimedia Commons Kallikratis map '
                'CC BY 3.0); Law 4654/2020 and PD 8/2023 public domain; game derivation original'
            ),
            'note': (
                'Current law (checked 26 December 2026): Law 4654/2020 amending PD 26/2012 Arts. 99-100 gives a '
                '300-seat Hellenic Parliament — 285 MPs in 59 electoral constituencies plus 15 nationwide State-list '
                'MPs — with a 3% national threshold, Hare quota/largest-remainder allocation and a sliding bonus for '
                'the leading single party: 20 seats at 25%, +1 per full 0.5 point, capped at 50 at 40%. The simulation '
                'allocates all 300 seats in one national pool (Article 99 party totals), then splits each party total '
                'into 15 State-list seats (Article 100(1)-(3) national electoral measure and largest unused remainders) '
                'and the remaining constituency seats; the geographic distribution of the 285 constituency seats under '
                'Article 100(4)-(8) and preference crosses are not modelled. The 59 polygons '
                'are administrative municipality unions (not official electoral boundaries), mapKind "admin"; Mount '
                'Athos is not part of any constituency and is omitted. Weights are 2021 legal-population figures from '
                'PD 8/2023 (total 9,715,375); local bloc shares are a documented heuristic from 25 June 2023 '
                'constituency party shares (minor lists omitted), not official demographics. Law 5285/2026 adds a '
                '3-seat overseas constituency and a 12-seat State list only from the second following election (not 2027); '
                'December 2026 reform proposals were not law.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Hellenic Parliament proportional (Law 4654/2020)',
                'description': (
                    'Greece elects 300 MPs — 285 in 59 multi-member electoral constituencies and 15 on a nationwide '
                    'State list. Parties need 3% of the national valid vote. The leading single party wins a sliding '
                    'bonus of 20 seats at 25%, rising by one seat for each full 0.5 percentage point to 50 seats at 40%; '
                    'the remaining 250–280 seats are shared among qualifying parties nationally by Hare quota and largest '
                    'remainder. The 15 State-list seats are split out at party level by the Article 100(1)-(3) national '
                    'electoral measure and largest unused remainders; the remaining seats are constituency seats, '
                    'without electing separate constituency MPs on the map. 151 seats form a majority. Map '
                    'constituencies show local vote strengths.'
                ),
                'summary': '300 seats · 59 constituencies + 15 State list · 3% threshold · 20–50 seat sliding bonus (25–40%)',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text())
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry(reference)
    data['countries']['GREECE'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload)
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated GREECE: {len(entry["districts"])} districts, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 59 and len(entry['groups']) == 1 and total_seats == 300
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert entry['listTier'] == {
        'seats': STATE_LIST_SEATS,
        'labels': {'first': 'Constituency', 'second': 'State list'},
    }
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert all(0 <= district['label'][0] <= 1000 and 0 <= district['label'][1] <= 700
               for district in entry['districts'])


if __name__ == '__main__':
    main()
