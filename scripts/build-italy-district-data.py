#!/usr/bin/env python3
"""Build the ITALY Chamber of Deputies map entry in src/data/districts.json.

Real-world system (law in force, verified December 2026):
Law no. 180 of 9 October 2026 ("Stabilicum"), in force 24 October 2026, which
rewrote the Chamber electoral law (DPR 361/1957) and replaced the 2017
Rosatellum. The Chamber has 400 seats:
  - 392 domestic seats: 384 in the ordinary areas, allocated nationally by
    party-list Hare quota / largest remainder with a 3% list threshold, plus a
    70-seat "governability bonus" (cap 220 domestic seats excluding overseas)
    when the leading list reaches 42% of the national vote; in that case the
    ordinary pool is 314 proportional seats plus the 70 bonus seats;
  - 8 domestic seats in the two special-statute regions: Valle d'Aosta elects
    1 member by FPTP; Trentino-Alto Adige elects 7 members (4 single-member
    FPTP + 3 proportional seats);
  - 8 overseas seats in two constituencies: Europe (3) and Rest of World (5).

Game approximation and map:
  - The map uses the 20 Italian regions (geoBoundaries ITA ADM2, ISTAT) plus
    two schematic inset tiles for the overseas constituencies. The real 49
    multi-member constituencies are not drawn; regional totals are used.
  - The simulation holds elections by party (no pre-election coalitions), so
    the list-level case of the law is modelled: a leading single list at 42%
    or more receives the 70-seat bonus. The real 10% coalition threshold,
    the rescue of the strongest sub-3% coalition partner and the linked
    Chamber/Senate 42% condition are documented in docs/maps/italy.md.
  - Trentino-Alto Adige's 7 seats are allocated proportionally within the
    region (the 4 FPTP + 3 PR structure is collapsed to one region-level pool);
    its votes are excluded from the ordinary national pool, as the law
    requires. The 3% national list threshold applies to the regional pool,
    with a 20% exception for a list presented only in the region (a proxy for
    a recognised linguistic-minority list). Aosta Valley's single seat is
    equivalent to FPTP.
  - Each Hare group uses the law's integer electoral quotient (fractional
    part ignored), including the cap reallocation minority quotient.
  - Overseas votes are included in the national threshold/42% tally but its
    seats are allocated separately (3 and 5 seats by Hare largest remainder),
    as the real law requires; overseas seats do not count toward the 220 cap.

Boundary source: geoBoundaries ITA ADM2 (ISTAT, CC BY 3.0).
Population weights: ISTAT resident population 1 Jan 2026 (via Wikipedia's
Regions of Italy table); overseas weights: 2022 overseas apportionment decree
(Europe 3,189,905; South America + North/Central America + Africa/Asia/Oceania
combined = 2,616,163 registered citizens). Bloc profiles are curated for the
game's five Italian blocs and are not official election results.

Usage: python3 scripts/build-italy-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
import warnings
from pathlib import Path

from shapely import affinity
from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'italy-adm2-simplified.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/ITA/ADM2/geoBoundaries-ITA-ADM2_simplified.geojson'
)
META_URL = 'https://www.geoboundaries.org/api/current/gbOpen/ITA/ADM2/'

BLOC_IDS = [
    'conservative_sovereigntists',
    'urban_progressivists',
    'southern_populists',
    'moderate_pro_business',
    'radical_greens_left',
]

# (geoBoundaries shapeName, display name, slug, resident population 1 Jan 2026)
REGIONS = [
    ('Piemonte', 'Piedmont', 'piedmont', 4_255_006),
    ("Valle d'Aosta", 'Aosta Valley', 'aosta-valley', 122_554),
    ('Lombardia', 'Lombardy', 'lombardy', 10_065_694),
    ('Trentino-Alto Adige', 'Trentino-Alto Adige', 'trentino-alto-adige', 1_090_818),
    ('Veneto', 'Veneto', 'veneto', 4_857_460),
    ('Friuli Venezia Giulia', 'Friuli-Venezia Giulia', 'friuli-venezia-giulia', 1_193_496),
    ('Liguria', 'Liguria', 'liguria', 1_511_988),
    ('Emilia-Romagna', 'Emilia-Romagna', 'emilia-romagna', 4_477_009),
    ('Toscana', 'Tuscany', 'tuscany', 3_659_222),
    ('Umbria', 'Umbria', 'umbria', 850_627),
    ('Marche', 'Marche', 'marche', 1_479_832),
    ('Lazio', 'Lazio', 'lazio', 5_709_444),
    ('Abruzzo', 'Abruzzo', 'abruzzo', 1_267_222),
    ('Molise', 'Molise', 'molise', 285_940),
    ('Campania', 'Campania', 'campania', 5_568_703),
    ('Puglia', 'Apulia', 'apulia', 3_865_277),
    ('Basilicata', 'Basilicata', 'basilicata', 525_281),
    ('Calabria', 'Calabria', 'calabria', 1_827_571),
    ('Sicilia', 'Sicily', 'sicily', 4_775_194),
    ('Sardegna', 'Sardinia', 'sardinia', 1_554_490),
]

OVERSEAS = [
    ('Overseas — Europe', 'overseas-europe', 3_189_905, 3),
    ('Overseas — Rest of World', 'overseas-rest-of-world', 2_616_163, 5),
]

SPECIAL_REGIONS = {'aosta-valley', 'trentino-alto-adige'}
ORDINARY_SEATS = 384
BONUS_SEATS = 70
BONUS_THRESHOLD = 42
BONUS_CAP = 220
THRESHOLD_PCT = 3
MINORITY_THRESHOLD_PCT = 20

# Local voter-bloc mix for the five blocs in public/data/countries.json:
# [conservative sovereigntists, urban progressivists, southern populists,
#  moderate pro-business, radical greens-left]. Curated, not official results.
BLOC_PROFILES = {
    'Piedmont': [.34, .25, .10, .21, .10],
    'Aosta Valley': [.26, .20, .12, .28, .14],
    'Lombardy': [.38, .25, .08, .22, .07],
    'Trentino-Alto Adige': [.27, .24, .07, .21, .21],
    'Veneto': [.46, .20, .08, .19, .07],
    'Friuli-Venezia Giulia': [.40, .20, .09, .22, .09],
    'Liguria': [.34, .26, .12, .17, .11],
    'Emilia-Romagna': [.29, .34, .08, .16, .13],
    'Tuscany': [.28, .35, .10, .14, .13],
    'Umbria': [.36, .29, .12, .14, .09],
    'Marche': [.36, .28, .13, .15, .08],
    'Lazio': [.34, .33, .15, .12, .06],
    'Abruzzo': [.36, .20, .30, .10, .04],
    'Molise': [.32, .18, .38, .08, .04],
    'Campania': [.26, .21, .43, .07, .03],
    'Apulia': [.30, .20, .40, .07, .03],
    'Basilicata': [.27, .17, .45, .07, .04],
    'Calabria': [.28, .15, .48, .05, .04],
    'Sicily': [.27, .17, .46, .06, .04],
    'Sardinia': [.24, .19, .44, .08, .05],
    'Overseas — Europe': [.30, .30, .12, .22, .06],
    'Overseas — Rest of World': [.28, .24, .14, .26, .08],
}

OVERSEAS_TILES = [
    ('overseas-europe', 40, 530, 210, 592),
    ('overseas-rest-of-world', 40, 604, 210, 666),
]


def fetch_cached() -> None:
    if not CACHE_PATH.exists():
        print(f'Downloading {SOURCE_URL}')
        request = urllib.request.Request(SOURCE_URL, headers={'User-Agent': 'political-playground-italy-builder/1.0'})
        with urllib.request.urlopen(request) as response, CACHE_PATH.open('wb') as output:
            output.write(response.read())


def slugify(text: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def normalize_blocs(values: list[float]) -> dict[str, float]:
    total = sum(values)
    rounded = {key: round(value / total, 4) for key, value in zip(BLOC_IDS, values)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def albers_projector(lon0: float, lat0: float, lat1: float, lat2: float):
    """Albers equal-area conic projection; SVG y is negated so north is up."""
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


def build_entry() -> dict:
    fetch_cached()
    raw = json.loads(CACHE_PATH.read_text())
    raw_regions = {}
    for feature in raw['features']:
        name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_regions[name] = geom

    expected = {row[0] for row in REGIONS}
    missing = sorted(expected - set(raw_regions))
    extra = sorted(set(raw_regions) - expected)
    if missing or extra:
        raise RuntimeError(f'Italy region coverage mismatch: missing={missing}, extra={extra}')

    projector = albers_projector(12.5, 42, 38, 46)
    projected = {source: project_geometry(raw_regions[source], projector) for source in expected}
    fit = fit_projector(list(projected.values()), 1000, 700, 18)
    layout = {
        source: shapely_transform(fit, geom)
        for source, geom in projected.items()
    }

    districts = []
    for source_name, display_name, identifier, population in REGIONS:
        geom = layout[source_name].simplify(0.35, preserve_topology=True)
        path, label = path_and_label(geom)
        districts.append({
            'id': identifier,
            'name': display_name,
            'weight': population,
            'blocs': normalize_blocs(BLOC_PROFILES[display_name]),
            'path': path,
            'label': label,
        })

    for display_name, identifier, weight, _seats in OVERSEAS:
        tile = next(row for row in OVERSEAS_TILES if row[0] == identifier)
        _, x1, y1, x2, y2 = tile
        districts.append({
            'id': identifier,
            'name': display_name,
            'weight': weight,
            'blocs': normalize_blocs(BLOC_PROFILES[display_name]),
            'path': f'M{x1} {y1}H{x2}V{y2}H{x1}Z',
            'label': [round((x1 + x2) / 2, 1), round((y1 + y2) / 2, 1)],
        })

    ordinary_ids = [row[2] for row in REGIONS if row[2] not in SPECIAL_REGIONS]
    all_group_ids = ['italia', 'valle-d-aosta', 'trentino-alto-adige', 'estero-europa', 'estero-resto']
    groups = [
        {
            'id': 'italia',
            'name': 'Italy (ordinary areas)',
            'districtIds': ordinary_ids,
            'seats': ORDINARY_SEATS,
            'allocation': 'hare-largest-remainder',
            'integerQuota': True,
            'threshold': THRESHOLD_PCT,
            'thresholdVoteGroupIds': all_group_ids,
            'majorityBonus': {
                'thresholdPct': BONUS_THRESHOLD,
                'seats': BONUS_SEATS,
                'capSeats': BONUS_CAP,
                'voteGroupIds': all_group_ids,
                # The 220 cap includes the two special-statute regions but excludes overseas seats.
                'capGroupIds': ['italia', 'valle-d-aosta', 'trentino-alto-adige'],
            },
        },
        {
            'id': 'valle-d-aosta',
            'name': 'Valle d’Aosta',
            'districtIds': ['aosta-valley'],
            'seats': 1,
            'allocation': 'hare-largest-remainder',
            'integerQuota': True,
        },
        {
            'id': 'trentino-alto-adige',
            'name': 'Trentino-Alto Adige',
            'districtIds': ['trentino-alto-adige'],
            'seats': 7,
            'allocation': 'hare-largest-remainder',
            'integerQuota': True,
            'threshold': THRESHOLD_PCT,
            'thresholdVoteGroupIds': all_group_ids,
            'thresholdException': {
                'regionalGroupId': 'trentino-alto-adige',
                'thresholdPercent': MINORITY_THRESHOLD_PCT,
            },
        },
        {
            'id': 'estero-europa',
            'name': 'Overseas — Europe',
            'districtIds': ['overseas-europe'],
            'seats': 3,
            'allocation': 'hare-largest-remainder',
            'integerQuota': True,
        },
        {
            'id': 'estero-resto',
            'name': 'Overseas — Rest of World',
            'districtIds': ['overseas-rest-of-world'],
            'seats': 5,
            'allocation': 'hare-largest-remainder',
            'integerQuota': True,
        },
    ]

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'nationalList': True,
        'source': {
            'source': 'geoBoundaries ITA ADM2 (ISTAT regions) + schematic overseas tiles; Law 180/2026',
            'url': META_URL,
            'license': 'CC BY 3.0 (ISTAT boundaries via geoBoundaries); schematic tiles original',
            'note': (
                'Administrative regions, not the 49 Chamber multi-member constituencies. '
                'Law no. 180 of 9 October 2026 (in force 24 October 2026): 400 seats, '
                '3% list threshold (20% regional exception for regional-only minority lists '
                'in Trentino-Alto Adige), Hare largest remainder with integer quota, '
                '70-seat bonus for a leading list at 42% capped at 220; Aosta Valley 1 '
                'and Trentino-Alto Adige 7 modelled separately; overseas Europe 3 and '
                'Rest of World 5.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Chamber proportional (Law 180/2026)',
                'description': (
                    'One nationwide 400-seat Chamber election under Law 180/2026: party-list '
                    'Hare quota (integer national quotient) with largest remainders, a 3% '
                    'threshold, and a 70-seat governability bonus for a leading list at 42% '
                    'or more, capped at 220 domestic seats. Aosta Valley elects one member, '
                    'Trentino-Alto Adige seven (3% threshold, with a 20% exception for a '
                    'regional-only minority list) and Italians abroad eight in two overseas '
                    'constituencies.'
                ),
                'summary': '400 Chamber seats · 3% threshold · 42% bonus (70 seats, cap 220)',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    data['countries']['ITALY'] = entry
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(payload)
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated ITALY: {len(entry["districts"])} districts, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 22 and len(entry['groups']) == 5 and total_seats == 400
    assert entry['modes'] == ['district-pr', 'national-pr']
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
