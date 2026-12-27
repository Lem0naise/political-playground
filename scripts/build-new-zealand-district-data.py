#!/usr/bin/env python3
"""Build the NEW ZEALAND entry in src/data/districts.json.

Real-world system (checked 27 December 2026):
  - New Zealand uses mixed-member proportional representation (MMP): a nominal
    120-seat House of Representatives = 71 single-member electorates (64 general
    + 7 Māori) + 49 party-list seats at the 2026 boundaries. The 2025
    Representation Commission review reduced North Island general electorates
    from 49 to 48, so 71 electorates leave 49 list seats at the 120-seat base.
  - Voters cast an electorate vote and a party vote. The party vote allocates
    the nominal 120 seats by Sainte-Laguë among parties winning at least 5% of
    party votes or at least one electorate. Every electorate winner is seated;
    if a party wins more electorates than its 120-seat entitlement, the extra
    seats are overhang seats and the House grows (Electoral Act 1993; 2026:
    130 seats, 66 for a majority, with National +6 and Te Pāti Māori +4
    overhang). The game implements overhang expansion via
    `mixedMember.overhang: "expand"`; Germany's fixed-size mode remains the
    default.
  - Official 7 November 2026 results (declared 27 November 2026): National
    819,012 (28.35%, 40 electorates, 40 seats), Labour 863,238 (29.88%, 22
    electorates +14 list = 36), Green 406,356 (14.06%, 3 +14 = 17), ACT
    304,521 (10.54%, 1 +12 = 13), New Zealand First 277,565 (9.60%, 0 +12 = 12),
    Opportunity Party 175,093 (6.06%, 0 +7 = 7), Te Pāti Māori 18,310 (0.63%, 5
    electorates, 0 list = 5). 2,888,890 valid party votes; 3,796,958 enrolled.

Geometry:
  - Official Stats NZ / Representation Commission 2025 electorates
    (`General_Electorates_2025`, 64 polygons; `Māori_Electorates_2025`, 7
    polygons; CC BY 4.0), the boundaries used for the 2026 election. Files are
    cached under /tmp/opencode/geo/new-zealand/ and downloaded in WGS84
    (EPSG:4326) from the Stats NZ ArcGIS feature services if absent.
  - The seven Māori electorates cover the whole country and overlap every
    general electorate. They are therefore drawn as seven labelled inset panels
    on the right of the 1000 x 700 canvas, each using that electorate's real
    official shape scaled to its inset box, while the 64 general electorates
    fill the main map on the left. The Chatham Islands part of Wellington Bays
    is drawn in an eighth inset panel at the lower right (same district path as
    Wellington Bays); the Chatham part of Te Tai Tonga is a small sub-inset in
    its own panel. All paths come from the official boundaries, not schematics;
    `mapKind` is `official`.

Local bloc profiles:
  - Curated blend (50% each) of each electorate's official 2026 party-vote
    shares and official 2026 electorate (candidate) votes for the seven
    parliamentary parties, folded into six game blocs:
      national_conservatives <- National
      labour_working_class <- Labour
      green_progressives <- Green
      liberal_reformers <- ACT + Opportunity Party
      provincial_populists <- New Zealand First
      maori_sovereigntists <- Te Pāti Māori
    Minor parties, independents and informal votes are omitted and each source
    is normalised before blending. The candidate-vote half preserves the 2026
    local seat geography (including Te Pāti Māori's Māori-seat candidate
    strength and ACT's Epsom win) while the party-vote half anchors party
    geography. This is a curated game approximation, not a replay of 2026.
  - Weights are approximate registered electors at the 2026 election derived
    from official votes cast and turnout (Election HQ / Electoral Commission),
    summing to 3,796,926 against the official 3,796,958 enrolled.

Usage: python3 scripts/build-new-zealand-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
import warnings
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform

warnings.filterwarnings('ignore')

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/new-zealand-2026-election.json'
CACHE = Path('/tmp/opencode/geo/new-zealand')
CACHE.mkdir(parents=True, exist_ok=True)
GENERAL_CACHE = CACHE / 'general-2025-wgs84.geojson'
MAORI_CACHE = CACHE / 'maori-2025-wgs84.geojson'

SERVICE_BASE = 'https://services2.arcgis.com/vKb0s8tBIA3bdocZ/arcgis/rest/services'
GENERAL_SERVICE = f'{SERVICE_BASE}/General_Electorates_2025/FeatureServer/0'
MAORI_SERVICE = f'{SERVICE_BASE}/M%C4%81ori_Electorates_2025/FeatureServer/0'
SOURCE_URL = 'https://datafinder.stats.govt.nz/layer/122741-general-electorates-2025/'
MAORI_SOURCE_URL = 'https://datafinder.stats.govt.nz/layer/122742-maori-electorates-2025/'

BLOC_IDS = [
    'national_conservatives',
    'labour_working_class',
    'green_progressives',
    'liberal_reformers',
    'provincial_populists',
    'maori_sovereigntists',
]

PARTY_TO_BLOC = {
    'national': 'national_conservatives',
    'labour': 'labour_working_class',
    'green': 'green_progressives',
    'act': 'liberal_reformers',
    'opportunity': 'liberal_reformers',
    'nz_first': 'provincial_populists',
    'maori': 'maori_sovereigntists',
}
PARTY_VOTE_WEIGHT = 0.5
CANDIDATE_VOTE_WEIGHT = 0.5

REGION_NAMES = {
    'Northland': 'northland',
    'Auckland': 'auckland',
    'Waikato': 'waikato',
    'Bay of Plenty': 'bay-of-plenty',
    "Hawke's Bay": 'hawkes-bay',
    'Taranaki': 'taranaki',
    'Manawatū-Whanganui': 'manawatu-whanganui',
    'Wellington': 'wellington',
    'Nelson–West Coast': 'nelson-west-coast',
    'Canterbury': 'canterbury',
    'Otago': 'otago',
    'Southland': 'southland',
    'Māori electorates': 'maori-electorates',
}

# 1000 x 700 layout: 64 general electorates on the left, seven Māori
# electorate insets plus a Chatham Islands inset on the right.
MAIN_BOX = (12.0, 18.0, 660.0, 682.0)
MAIN_PAD = 14.0
PANEL_X0 = 678.0
PANEL_Y0 = 20.0
PANEL_COLS = 2
PANEL_ROWS = 4
CELL_W = 151.0
CELL_H = 152.0
CELL_GAP_X = 8.0
CELL_GAP_Y = 10.0
CELL_PAD = 10.0
SIMPLIFY_MAIN = 0.32
SIMPLIFY_INSET = 0.30
MIN_RING_AREA = 0.22


def fetch(url: str, path: Path) -> None:
    if path.exists():
        return
    params = {
        'where': '1=1',
        'outFields': '*',
        'outSR': '4326',
        'f': 'geojson',
        'resultRecordCount': '1000',
    }
    download = f'{url}/query?{urllib.parse.urlencode(params)}'
    print(f'Downloading {download}')
    request = urllib.request.Request(
        download,
        headers={
            'User-Agent': 'political-playground-new-zealand-district-builder/1.0',
            'Accept': 'application/geo+json, application/json',
        },
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        path.write_bytes(response.read())


def feature_properties(feature: dict, kind: str) -> tuple[str, str]:
    props = feature['properties']
    if kind == 'general':
        return str(props['GED2025_V1_00']), props['GED2025_V1_00_NAME']
    return str(props['MED2025_V1_00']), props['MED2025_V1_00_NAME']


def split_parts(geom) -> tuple[list, list]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    main, chatham = [], []
    for part in parts:
        if part.is_empty:
            continue
        cx = part.representative_point().x
        # Chatham Islands sit near 176°W (-176 longitude); all other NZ parts
        # are east of 166°E.
        if cx < 0:
            chatham.append(part)
        else:
            main.append(part)
    return main, chatham


def equirectangular_projector(cos_lat: float):
    def equirectangular(lon: float, lat: float, z=None) -> tuple[float, float]:
        return math.radians(lon) * cos_lat, -math.radians(lat)
    return equirectangular


def fitted_transform(parts: list, box: tuple[float, float, float, float], pad: float, cos_lat: float):
    """Build one shared equirectangular fit for a set of geometry parts."""
    if not parts:
        return None
    projector = equirectangular_projector(cos_lat)
    projected = [shapely_transform(projector, part) for part in parts]
    xs, ys = [], []
    for poly in projected:
        for x, y in poly.exterior.coords:
            xs.append(x)
            ys.append(y)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    x0, y0, x1, y1 = box
    inner_w = (x1 - x0) - 2 * pad
    inner_h = (y1 - y0) - 2 * pad
    span_x = max(max_x - min_x, 1e-9)
    span_y = max(max_y - min_y, 1e-9)
    scale = min(inner_w / span_x, inner_h / span_y)
    offset_x = (x0 + x1) / 2 - ((min_x + max_x) / 2) * scale
    offset_y = (y0 + y1) / 2 - ((min_y + max_y) / 2) * scale
    def fit(lon: float, lat: float, z=None) -> tuple[float, float]:
        x, y = projector(lon, lat)
        return x * scale + offset_x, y * scale + offset_y
    return fit


def apply_fit(parts: list, fit, simplify: float) -> list:
    if not parts or fit is None:
        return []
    simplified = []
    for part in parts:
        fitted = shapely_transform(fit, part).simplify(simplify, preserve_topology=True)
        if fitted.is_empty:
            fitted = shapely_transform(fit, part)
        simplified.append(fitted)
    return simplified


def path_and_label(parts: list, min_area: float = MIN_RING_AREA) -> tuple[str, list[float] | None]:
    polys = []
    for part in parts:
        if part.geom_type == 'MultiPolygon':
            polys.extend(list(part.geoms))
        elif not part.is_empty:
            polys.append(part)
    kept = [poly for poly in polys if poly.area >= min_area]
    if not kept and polys:
        kept = [max(polys, key=lambda poly: poly.area)]
    pieces = []
    for poly in kept:
        coords = list(poly.exterior.coords)
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    if not kept:
        return ''.join(pieces), None
    largest = max(kept, key=lambda poly: poly.area)
    point = largest.representative_point()
    return ''.join(pieces), [round(point.x, 1), round(point.y, 1)]


def normalize_blocs(raw: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, raw.get(bloc, 0.0)) for bloc in BLOC_IDS)
    if total <= 0:
        raise ValueError('Electorate has no mapped party or candidate votes')
    rounded = {bloc: round(max(0.0, raw.get(bloc, 0.0)) / total, 4) for bloc in BLOC_IDS}
    # Keep every bloc positive after 4-decimal rounding; adjust the largest bloc.
    positive_floor = 0.0001
    for bloc in BLOC_IDS:
        if rounded[bloc] < positive_floor:
            rounded[bloc] = positive_floor
    largest = max(BLOC_IDS, key=lambda bloc: rounded[bloc])
    other_sum = sum(rounded[bloc] for bloc in BLOC_IDS if bloc != largest)
    rounded[largest] = round(1.0 - other_sum, 4)
    return {bloc: rounded[bloc] for bloc in BLOC_IDS}


def bloc_profile(district: dict) -> dict[str, float]:
    party_votes = district['partyVotes']
    candidate_votes = district['candidateVotes']
    party_total = sum(party_votes.get(party, 0) for party in PARTY_TO_BLOC)
    candidate_total = sum(candidate_votes.get(party, 0) for party in PARTY_TO_BLOC)
    if party_total <= 0:
        raise ValueError(f"{district['name']} has no party votes")
    raw = {bloc: 0.0 for bloc in BLOC_IDS}
    for party, bloc in PARTY_TO_BLOC.items():
        raw[bloc] += PARTY_VOTE_WEIGHT * party_votes.get(party, 0) / party_total
    if candidate_total > 0:
        for party, bloc in PARTY_TO_BLOC.items():
            raw[bloc] += CANDIDATE_VOTE_WEIGHT * candidate_votes.get(party, 0) / candidate_total
    else:
        for party, bloc in PARTY_TO_BLOC.items():
            raw[bloc] += CANDIDATE_VOTE_WEIGHT * party_votes.get(party, 0) / party_total
    return normalize_blocs(raw)


def cell_box(index: int) -> tuple[float, float, float, float]:
    col = index % PANEL_COLS
    row = index // PANEL_COLS
    x0 = PANEL_X0 + col * (CELL_W + CELL_GAP_X)
    y0 = PANEL_Y0 + row * (CELL_H + CELL_GAP_Y)
    return x0, y0, x0 + CELL_W, y0 + CELL_H


def build_entry() -> dict:
    fetch(GENERAL_SERVICE, GENERAL_CACHE)
    fetch(MAORI_SERVICE, MAORI_CACHE)
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    ref_by_code = {str(d['code']): d for d in reference['districts']}
    general = json.loads(GENERAL_CACHE.read_text(encoding='utf-8'))
    maori = json.loads(MAORI_CACHE.read_text(encoding='utf-8'))
    if len(general.get('features', [])) != 64:
        raise RuntimeError(f"expected 64 general electorates, found {len(general.get('features', []))}")
    if len(maori.get('features', [])) != 7:
        raise RuntimeError(f"expected 7 Māori electorates, found {len(maori.get('features', []))}")

    general_features = sorted(general['features'], key=lambda f: f['properties']['GED2025_V1_00'])
    maori_features = sorted(maori['features'], key=lambda f: int(f['properties']['MED2025_V1_00']))

    all_geoms = {}
    general_parts = {}
    for feature in general_features:
        code, _ = feature_properties(feature, 'general')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        all_geoms[code] = geom
        general_parts[code] = split_parts(geom)
    maori_parts = {}
    for feature in maori_features:
        code, _ = feature_properties(feature, 'maori')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        maori_parts[code] = split_parts(geom)

    main_parts = [part for code in general_parts for part in general_parts[code][0]]
    lon_bounds = [p.bounds for p in main_parts]
    min_lon = min(b[0] for b in lon_bounds)
    max_lon = max(b[2] for b in lon_bounds)
    min_lat = min(b[1] for b in lon_bounds)
    max_lat = max(b[3] for b in lon_bounds)
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))
    main_fit = fitted_transform(main_parts, MAIN_BOX, MAIN_PAD, cos_lat)
    chatham_cell_fit = fitted_transform(
        [part for parts in general_parts.values() for part in parts[1]],
        cell_box(7), CELL_PAD, cos_lat,
    )

    districts = []
    # 64 general electorates on the main map.
    for feature in general_features:
        code, name = feature_properties(feature, 'general')
        ref = ref_by_code.get(code)
        if not ref or ref['name'] != name:
            raise RuntimeError(f'reference mismatch for general electorate {code} {name}')
        main_geom = apply_fit(general_parts[code][0], main_fit, SIMPLIFY_MAIN)
        chatham_geom = apply_fit(general_parts[code][1], chatham_cell_fit, SIMPLIFY_INSET)
        path, label = path_and_label(main_geom)
        chatham_path, _ = path_and_label(chatham_geom)
        path += chatham_path
        if not path or label is None:
            raise RuntimeError(f'empty path for general electorate {name}')
        districts.append({
            'id': f'nz-{code}',
            'name': name,
            'weight': int(ref['enrolledEstimate']),
            'region': ref['region'],
            'blocs': bloc_profile(ref),
            'path': path,
            'label': label,
        })

    # Seven Māori electorates as real-shape inset panels (they overlap all
    # general electorates geographically).
    for index, feature in enumerate(maori_features):
        code, name = feature_properties(feature, 'maori')
        ref = ref_by_code.get(f'M{code}')
        if not ref or ref['name'] != name:
            raise RuntimeError(f'reference mismatch for Māori electorate {code} {name}')
        box = cell_box(index)
        main_geom = []
        chatham_geom = []
        if maori_parts[code][1]:
            # Te Tai Tonga includes the Chatham Islands. Reserve the lower right
            # of its panel for a small Chatham sub-inset.
            x0, y0, x1, y1 = box
            main_box = (x0, y0, x1, y1 - 40.0)
            chatham_box = (x1 - 56.0, y1 - 40.0, x1 - 4.0, y1 - 4.0)
            main_fit_maori = fitted_transform(maori_parts[code][0], main_box, CELL_PAD, cos_lat)
            chatham_fit = fitted_transform(maori_parts[code][1], chatham_box, 4.0, cos_lat)
            main_geom = apply_fit(maori_parts[code][0], main_fit_maori, SIMPLIFY_INSET)
            chatham_geom = apply_fit(maori_parts[code][1], chatham_fit, SIMPLIFY_INSET)
        else:
            main_fit_maori = fitted_transform(maori_parts[code][0], box, CELL_PAD, cos_lat)
            main_geom = apply_fit(maori_parts[code][0], main_fit_maori, SIMPLIFY_INSET)
        path, label = path_and_label(main_geom)
        chatham_path, _ = path_and_label(chatham_geom)
        path += chatham_path
        if not path or label is None:
            raise RuntimeError(f'empty path for Māori electorate {name}')
        districts.append({
            'id': f'nz-m{int(code):02d}',
            'name': name,
            'kind': 'Māori electorate',
            'weight': int(ref['enrolledEstimate']),
            'region': ref['region'],
            'blocs': bloc_profile(ref),
            'path': path,
            'label': label,
        })

    # Regional groups: metadata only for map/Atlas aggregation because
    # regionalLists is false (one nationwide list).
    group_members: dict[str, list[str]] = {}
    for district in districts:
        group_members.setdefault(district['region'], []).append(district['id'])

    groups = []
    for region in REGION_NAMES:
        ids = group_members.get(region, [])
        if not ids:
            raise RuntimeError(f'no districts assigned to region {region}')
        groups.append({
            'id': REGION_NAMES[region],
            'name': region,
            'districtIds': ids,
            'seats': len(ids),
        })

    entry = {
        'mapKind': 'official',
        'modes': ['mixed-member-pr', 'national-pr'],
        'mixedMember': {
            'totalSeats': 120,
            'thresholdPercent': 5,
            'thresholdConstituencyWins': 1,
            'regionalLists': False,
            'overhang': 'expand',
            'voteLabels': {'first': 'electorate vote', 'second': 'party vote'},
        },
        'source': {
            'source': 'Stats NZ / Representation Commission 2025 electorates; Electoral Commission 2026 general election',
            'url': SOURCE_URL,
            'license': 'Creative Commons Attribution 4.0 International (Stats NZ electorates); Crown copyright Electoral Commission results',
            'mapNote': (
                'Official Stats NZ / Representation Commission 2025 boundaries used for the 7 November 2026 '
                'general election: 64 general electorates (GED2025) and 7 Māori electorates (MED2025), '
                'projected equirectangularly into the 1000x700 SVG canvas. Because the Māori electorates '
                'cover the whole country and overlap every general electorate, they are drawn as seven '
                'labelled inset panels using their real official shapes; the 64 general electorates fill '
                'the main map. The Chatham Islands are a ninth inset cell belonging to Wellington Bays, and '
                'a small Chatham sub-inset appears in Te Tai Tonga. See the Māori electorates layer: ' + MAORI_SOURCE_URL
            ),
            'note': (
                'New Zealand MMP: 120 nominal seats = 71 electorates (64 general + 7 Māori at the 2025 '
                'boundaries) + 49 list seats, 5% party-vote threshold or one electorate win, Sainte-Laguë '
                'national party-list allocation, all electorate winners seated and overhang seats added. '
                'The 7 November 2026 official result (declared 27 November 2026; Gazette 2026-au6960) had '
                '130 seats and a 66-seat majority, with 10 overhang seats (National 40 seats from 40 '
                'electorates against a 34-seat entitlement, +6; Te Pāti Māori 5 electorates against a '
                '1-seat entitlement, +4). Local bloc profiles blend 50% official 2026 party votes and 50% '
                'official 2026 electorate-vote candidate results for the seven parliamentary parties '
                '(ACT and Opportunity folded into liberal_reformers; minor parties, independents and '
                'informals omitted), a curated approximation rather than a replay. Weights are approximate '
                '2026 registered electors derived from official votes cast and turnout (sum 3,796,926 vs '
                'official 3,796,958 enrolled). Party-vote/electorate-vote split-ticket voting, Māori roll '
                'choice, candidate-level list ranking and named list candidates are not modelled; no party '
                'scope is applied because this engine scopes the whole ballot and would wrongly suppress a '
                'party’s nationwide party vote.'
            ),
        },
        'modeInfo': {
            'mixed-member-pr': {
                'label': 'New Zealand MMP',
                'description': (
                    '120 nominal seats: 71 single-member electorates (64 general + 7 Māori) and 49 list seats. '
                    'The party vote allocates the 120 base seats by Sainte-Laguë; a party qualifies with 5% '
                    'of party votes or by winning one electorate. Every electorate winner is seated, and any '
                    'party with more electorate wins than its proportional entitlement keeps them as overhang '
                    'seats, enlarging the House (the official 2026 result was 130 seats, majority 66, with '
                    'National +6 and Te Pāti Māori +4 overhang). Māori electorates are shown as insets because '
                    'they overlap the general electorates. Electorate and party votes come from one local '
                    'bloc preference in the simulation; split-ticket voting and named list candidates are not '
                    'modelled.'
                ),
                'summary': '120 seats (+ overhang) · 71 electorates (64 general + 7 Māori) · 49 list seats · 5% / 1-electorate threshold',
            },
        },
        'groups': groups,
        'districts': districts,
    }
    return entry


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    data['countries']['NEW ZEALAND'] = entry
    DISTRICTS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(
        f'Updated NEW ZEALAND: {len(entry["districts"])} electorates, {len(entry["groups"])} regions, '
        f'{total_chars} path chars'
    )
    assert len(entry['districts']) == 71
    assert sum(1 for d in entry['districts'] if d.get('kind') == 'Māori electorate') == 7
    assert sum(1 for d in entry['districts'] if d.get('kind') != 'Māori electorate') == 64
    assert sum(d['weight'] for d in entry['districts']) > 3_790_000
    assert all(abs(sum(d['blocs'].values()) - 1) < 1e-9 for d in entry['districts'])
    assert all(all(v > 0 for v in d['blocs'].values()) for d in entry['districts'])
    assert all(d['path'].startswith('M') and d['path'].endswith('Z') for d in entry['districts'])
    assert sum(group['seats'] for group in entry['groups']) == 71


if __name__ == '__main__':
    main()
