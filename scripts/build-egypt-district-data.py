#!/usr/bin/env python3
"""Build Egypt's 27-governorate presidential layer and House of Representatives mode layer.

The base layer is Egypt's existing 27-governorate presidential projection/map
(geoBoundaries EGY ADM1, ODbL 1.0) and remains the layer for national-pr and
presidential campaigns.

The House of Representatives mode layer models the 2025 statutory system
(Law No. 46 of 2014 as amended by Laws 92/2015, 140/2020 and 85/2025):
568 elected seats in a parallel mixed-member-majoritarian system:
  * 284 individual seats in 143 multi-member constituencies (1-4 seats each);
  * 284 closed-list seats in four list constituencies (102, 102, 40, 40 seats),
    where the winning list takes every seat in its constituency.
The President appoints up to 5% (28 members), which is not modelled; the game
simulates the 568 elected seats only (majority 285, not 298 of the full 596).

Individual-district compositions come from the Law 85/2025 tables in
scripts/data/egypt-2025.json. Geometry for the House layer is built by
dissolving geoBoundaries EGY ADM2 marakiz/aqsam features (CC BY 3.0 IGO) as an
explicitly approximate administrative map: no openly licensed NEA electoral
boundary geometry was available. The four list constituencies are represented
as seat groups aggregating their member individual districts; their votes are
the summed district votes and each group allocates all its seats to the leading
party (`allocation: "block"`).

The reference tables live in scripts/data/egypt-2023.json and
scripts/data/egypt-2025.json. This builder replaces only countries.EGYPT in
src/data/districts.json and preserves all other countries and top-level fields,
writing atomically.

Usage: python3 scripts/build-egypt-district-data.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from collections import defaultdict
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/egypt-2023.json'
REFERENCE_2025_PATH = ROOT / 'scripts/data/egypt-2025.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
CACHE = Path('/tmp/opencode/geo/egypt')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'egy-adm1.geojson'
ADM2_CACHE_PATH = CACHE / 'egy-adm2.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/EGY/ADM1/geoBoundaries-EGY-ADM1_simplified.geojson'
)
ADM2_SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/EGY/ADM2/geoBoundaries-EGY-ADM2_simplified.geojson'
)

BLOC_IDS = [
    'state_security_loyalists',
    'urban_secular_modernists',
    'squeezed_working_class',
    'underground_traditionalists',
    'nile_basin_farmers',
]

# geoBoundaries EGY ADM1 shapeName -> governorate id. The source has two
# "Governate" typos (Minya, Luxor) and older spellings (Gharbiyya, Monufia).
FEATURE_IDS = {
    'Cairo Governorate': 'cairo',
    'Alexandria Governorate': 'alexandria',
    'Port Said Governorate': 'port-said',
    'Suez Governorate': 'suez',
    'Damietta Governorate': 'damietta',
    'Dakahlia Governorate': 'dakahlia',
    'Al Sharqia Governorate': 'sharqia',
    'Qalyubia Governorate': 'qalyubia',
    'Kafr el-Sheikh Governorate': 'kafr-el-sheikh',
    'Gharbiyya Governorate': 'gharbia',
    'Monufia Governorate': 'menoufia',
    'Beheira Governorate': 'beheira',
    'Ismailia Governorate': 'ismailia',
    'Giza Governorate': 'giza',
    'Beni Suef Governorate': 'beni-suef',
    'Faiyum Governorate': 'faiyum',
    'Minya Governate': 'minya',
    'Asyut Governorate': 'asyut',
    'Sohag Governorate': 'sohag',
    'Qena Governorate': 'qena',
    'Aswan Governorate': 'aswan',
    'Luxor Governate': 'luxor',
    'Red Sea Governorate': 'red-sea',
    'New Valley Governorate': 'new-valley',
    'Matrouh Governorate': 'matrouh',
    'North Sinai Governorate': 'north-sinai',
    'South Sinai Governorate': 'south-sinai',
}

# Regional allocation of the loyal (Sisi) 2023 vote across the five game
# blocs, in BLOC_IDS order. Informed by national-election geography and the
# 2020 parliamentary PR regions: Greater Cairo, urban coastal, Suez Canal,
# rural Nile Delta, Upper Egypt and the frontier/desert governorates.
LOYAL_BY_REGION = {
    'Greater Cairo': [0.58, 0.10, 0.18, 0.12, 0.02],
    'Urban coastal': [0.54, 0.14, 0.20, 0.10, 0.02],
    'Suez Canal': [0.58, 0.08, 0.19, 0.12, 0.03],
    'Nile Delta': [0.56, 0.02, 0.20, 0.12, 0.10],
    'Upper Egypt': [0.56, 0.02, 0.19, 0.16, 0.07],
    'Frontier': [0.60, 0.08, 0.15, 0.13, 0.04],
}

# Allocation of each opposition candidate's 2023 governorate vote across the
# five game blocs (rows sum to 1). Curated heuristic: Zahran (social
# democrats) skews urban/secular, Omar (Republican People's Party) skews
# urban/working-class, Yamama (Wafd) skews traditionalist.
OPPOSITION_BY_CANDIDATE = {
    'zahran': [0.00, 0.55, 0.15, 0.25, 0.05],
    'omar': [0.05, 0.30, 0.35, 0.20, 0.10],
    'yamama': [0.05, 0.15, 0.25, 0.45, 0.10],
}

# Urban/rural reweighting used only to derive local House-district profiles
# from each governorate's 2023-based profile. Qism-heavy districts lean urban;
# markaz-heavy districts lean rural. The density term is a small smooth
# determinant from seats per unit of mapped area (never random jitter).
URBAN_MULTIPLIERS = [0.85, 1.75, 1.35, 0.55, 0.35]
RURAL_MULTIPLIERS = [1.10, 0.55, 0.85, 1.35, 1.75]


def fetch_cached(url: str, path: Path) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        path.write_bytes(response.read())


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


def house_path_and_label(geom, label_geom) -> tuple[str, list[float]]:
    simplified = geom.simplify(0.4, preserve_topology=True)
    if simplified.is_empty or simplified.area < 0.03:
        simplified = geom.simplify(0.15, preserve_topology=True)
    if simplified.is_empty or simplified.area < 0.01:
        simplified = geom
    path, _ = path_and_label(simplified)
    label_parts = list(label_geom.geoms) if label_geom.geom_type == 'MultiPolygon' else [label_geom]
    label_parts = [part for part in label_parts if not part.is_empty]
    largest_label = max(label_parts or [label_geom], key=lambda part: part.area)
    point = largest_label.representative_point()
    return path, [round(point.x, 1), round(point.y, 1)]


def bloc_profile(entry: dict) -> dict[str, float]:
    votes = entry['votes']
    valid = entry['valid']
    if valid <= 0:
        raise RuntimeError(f"{entry['id']}: invalid vote total")
    s = votes['el_sisi'] / valid
    opposition_shares = {
        'omar': votes['omar'] / valid,
        'zahran': votes['zahran'] / valid,
        'yamama': votes['yamama'] / valid,
    }
    loyal = LOYAL_BY_REGION[entry['region']]
    values = [s * loyal[index] for index in range(len(BLOC_IDS))]
    for candidate, shares in opposition_shares.items():
        mapping = OPPOSITION_BY_CANDIDATE[candidate]
        for index in range(len(BLOC_IDS)):
            values[index] += shares * mapping[index]
    total = sum(values)
    if total <= 0 or any(value <= 0 for value in values):
        raise RuntimeError(f"{entry['id']}: invalid bloc profile")
    rounded = {bloc: round(values[index] / total, 4) for index, bloc in enumerate(BLOC_IDS)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def house_profile(
    governorate_profile: dict[str, float],
    urban_ratio: float,
    density_ratio: float,
    component_count: int = 1,
) -> dict[str, float]:
    log_density = math.log(max(density_ratio, 1e-6)) + 0.08 * math.log(max(component_count, 1))
    density_shift = 0.09 * (log_density / (1 + abs(log_density)))
    alpha = max(0.02, min(0.98, 0.10 + 0.80 * urban_ratio + density_shift))
    base = [governorate_profile[bloc] for bloc in BLOC_IDS]
    values = [
        base[index] * ((1 - alpha) * RURAL_MULTIPLIERS[index] + alpha * URBAN_MULTIPLIERS[index])
        for index in range(len(BLOC_IDS))
    ]
    total = sum(values)
    rounded = {bloc: round(values[index] / total, 6) for index, bloc in enumerate(BLOC_IDS)}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 6)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError('House district profile has non-positive bloc share')
    return rounded


def split_weight(total: int, shares: list[tuple[str, int]]) -> dict[str, int]:
    total_seats = sum(seats for _, seats in shares)
    if total_seats <= 0:
        raise RuntimeError('Cannot split population without seats')
    exact = {district_id: total * seats / total_seats for district_id, seats in shares}
    assigned = {district_id: int(math.floor(value)) for district_id, value in exact.items()}
    remaining = total - sum(assigned.values())
    order = sorted(exact, key=lambda district_id: (-(exact[district_id] - assigned[district_id]), district_id))
    for index in range(remaining):
        assigned[order[index % len(order)]] += 1
    return assigned


def build_base_entry(reference: dict, countries: dict) -> tuple[dict, dict[str, dict[str, float]]]:
    fetch_cached(SOURCE_URL, CACHE_PATH)
    governorates = reference['governorates']
    if len(governorates) != 27:
        raise RuntimeError(f'Expected 27 governorates, found {len(governorates)}')
    ids = [entry['id'] for entry in governorates]
    if len(set(ids)) != 27 or set(ids) != set(FEATURE_IDS.values()):
        raise RuntimeError('Reference governorate IDs do not match the 27 geoBoundaries features')
    if sum(entry['valid'] for entry in governorates) != 44288361:
        raise RuntimeError('Reference valid votes do not match the official national total')
    if sum(entry['votes']['el_sisi'] for entry in governorates) != 39702451:
        raise RuntimeError('Reference Sisi votes do not match the official national total')

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw['features']:
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURE_IDS:
            raise RuntimeError(f'Unexpected geoBoundaries EGY ADM1 feature {feature_name!r}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[FEATURE_IDS[feature_name]] = geom
    if set(raw_geoms) != set(ids) or len(raw['features']) != 27:
        raise RuntimeError(f'geoBoundaries coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection (SVG y grows downward): x = lon*cos(mid), y = -lat.
    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        governorate_id: shapely_transform(equirect, geom)
        for governorate_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        governorate_id: shapely_transform(fit, geom).simplify(0.4, preserve_topology=True)
        for governorate_id, geom in projected.items()
    }

    districts = []
    profiles: dict[str, dict[str, float]] = {}
    for entry in sorted(governorates, key=lambda item: item['name']):
        district_id = entry['id']
        geom = layout[district_id]
        path, label = path_and_label(geom)
        profile = bloc_profile(entry)
        profiles[district_id] = profile
        districts.append({
            'id': district_id,
            'name': entry['name'],
            'nation': 'Egypt',
            'weight': entry['population'],
            'blocs': profile,
            'path': path,
            'label': label,
        })

    entry = {
        'mapKind': 'admin',
        'modes': ['national-pr', 'parallel-mixed'],
        'modeInfo': {
            'parallel-mixed': {
                'label': 'House of Representatives (parallel mixed-member majoritarian)',
                'description': (
                    'Egypt’s House of Representatives has 596 members: 568 are elected under a parallel '
                    'mixed-member-majoritarian system and 28 are appointed by the President. Of the elected '
                    'seats, 284 are individual seats in 143 multi-member constituencies (1–4 seats each) and '
                    '284 are closed-list seats in four constituencies (102, 102, 40 and 40 seats). Individual '
                    'constituencies use an absolute-majority/runoff rule with voters choosing as many '
                    'candidates as seats; closed lists are winner-take-all (the winning list takes every seat '
                    'in its constituency), not proportional representation. This simulation gives each '
                    'individual district’s seats to its top-polling party and each list constituency’s seats '
                    'to its leading party. Only the 568 elected seats are modelled (285 for a majority; the '
                    'full 596-seat House needs 298): the 28 presidential appointees, independents, joint-list '
                    'internal allocation, majority/runoff thresholds, the 5% uncontested-vote condition and '
                    'list composition quotas are not simulated.'
                ),
                'summary': (
                    '568 elected seats (28 appointees not modelled) · 143 individual districts '
                    '+ 4 block-vote list constituencies'
                ),
            },
        },
        'parallelMixed': {
            'tierLabels': {'first': 'Individual', 'second': 'Party list'},
            'prRegionNoun': 'list constituency',
        },
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'governorate',
            'many': 'governorates',
        },
        'source': {
            'source': (
                'Administrative governorates from geoBoundaries EGY ADM1 (OpenStreetMap / Wambacher); '
                'CAPMAS September 2026 governorate population estimates; NEA 10-12 December 2023 '
                'presidential election results by governorate'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/EGY/ADM1/',
            'license': 'GeoBoundaries EGY ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'note': (
                'Egypt’s 27 governorates are administrative units and serve as an analytical presidential '
                'projection/map layer only: the presidency is decided by the national popular vote in a '
                'direct two-round election (Constitution art. 143; Law No. 22 of 2014 arts. 1, 39). '
                'Governorates are not an electoral college or separate presidential constituencies. '
                'mapKind is admin. Weights are rounded CAPMAS September 2026 population estimates. '
                'Local bloc profiles split official NEA 2023 governorate vote totals for el-Sisi, Omar, '
                'Zahran and Yamama over a documented regional/candidate heuristic; they are curated '
                'approximations, not official polling or bloc membership. This base layer serves '
                'national-pr and the presidential campaign; the House of Representatives is a separate '
                'parallel-mixed mode layer with 143 individual districts and four list constituencies.'
            ),
        },
        'districts': districts,
        'groups': [
            {
                'id': 'egypt',
                'name': 'Egypt (governorates metadata)',
                'districtIds': [district['id'] for district in districts],
                'seats': 1,
            },
        ],
    }
    return entry, profiles


def build_house_layer(
    reference_2025: dict,
    reference_2023: dict,
    base_profiles: dict[str, dict[str, float]],
    countries: dict,
) -> dict:
    fetch_cached(ADM2_SOURCE_URL, ADM2_CACHE_PATH)
    individual = reference_2025['individualDistricts']
    list_constituencies = reference_2025['listConstituencies']
    if len(individual) != 143 or sum(entry['seats'] for entry in individual) != 284:
        raise RuntimeError('2025 reference must have 143 individual districts totalling 284 seats')
    if len(list_constituencies) != 4:
        raise RuntimeError('2025 reference must have four list constituencies')
    if [entry['seats'] for entry in list_constituencies] != [102, 102, 40, 40]:
        raise RuntimeError('2025 list constituencies must be 102, 102, 40 and 40 seats')
    if sum(entry['seats'] for entry in list_constituencies) != 284:
        raise RuntimeError('2025 list constituencies must total 284 seats')
    if reference_2025['results2025']['electedSeats'] != 568:
        raise RuntimeError('2025 reference elected seats must be 568')
    if sum(entry['seats'] for entry in reference_2025['results2025']['partySeatsElected']) != 568:
        raise RuntimeError('2025 reference party seats must total 568 elected seats')

    raw = json.loads(ADM2_CACHE_PATH.read_text(encoding='utf-8'))
    features: dict[str, tuple[str, object]] = {}
    for feature in raw['features']:
        shape_id = feature['properties']['shapeID']
        if shape_id in features:
            raise RuntimeError(f'Duplicate ADM2 shapeID {shape_id}')
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = make_valid(geom)
        features[shape_id] = (feature['properties']['shapeName'], geom)
    referenced_ids = [sid for entry in individual for sid in entry['adm2ShapeIds']]
    if len(referenced_ids) != len(set(referenced_ids)):
        raise RuntimeError('An ADM2 feature is assigned to more than one House district')
    if set(referenced_ids) != set(features):
        missing = sorted(set(features) - set(referenced_ids))
        extra = sorted(set(referenced_ids) - set(features))
        raise RuntimeError(f'ADM2 feature coverage mismatch: missing={missing[:5]} extra={extra[:5]}')

    raw_geoms: dict[str, object] = {}
    label_geoms: dict[str, object] = {}
    for entry in individual:
        parts = []
        label_parts = []
        for shape_id in entry['adm2ShapeIds']:
            name, geom = features[shape_id]
            parts.append(geom)
            if name != 'Zemam Out':
                label_parts.append(geom)
        geom = unary_union(parts)
        if not geom.is_valid:
            geom = make_valid(geom)
        raw_geoms[entry['id']] = geom
        label_geom = unary_union(label_parts) if label_parts else geom
        if not label_geom.is_valid:
            label_geom = make_valid(label_geom)
        label_geoms[entry['id']] = label_geom

    min_lat = min(geom.bounds[1] for geom in raw_geoms.values())
    max_lat = max(geom.bounds[3] for geom in raw_geoms.values())
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        district_id: shapely_transform(equirect, geom)
        for district_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), 1000, 700, 24)
    layout = {
        district_id: shapely_transform(fit, geom)
        for district_id, geom in projected.items()
    }
    label_layout = {
        district_id: shapely_transform(fit, shapely_transform(equirect, geom))
        for district_id, geom in label_geoms.items()
    }

    governorate_ids = {
        district['id']: district['governorateId']
        for district in individual
    }
    population_by_gov = {
        entry['id']: entry['population']
        for entry in reference_2023['governorates']
    }
    if set(population_by_gov) != set(base_profiles):
        raise RuntimeError('Governorate population and profile IDs disagree')
    gov_district_seats: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for entry in individual:
        gov_district_seats[entry['governorateId']].append((entry['id'], entry['seats']))
    weights: dict[str, int] = {}
    for gov_id, shares in gov_district_seats.items():
        weights.update(split_weight(population_by_gov[gov_id], shares))
    if sum(weights.values()) != 109533500:
        raise RuntimeError('House district weights do not sum to national population')

    gov_area: dict[str, float] = defaultdict(float)
    gov_seats: dict[str, int] = defaultdict(int)
    for entry in individual:
        gov_id = entry['governorateId']
        gov_area[gov_id] += layout[entry['id']].area
        gov_seats[gov_id] += entry['seats']

    districts = []
    for entry in individual:
        district_id = entry['id']
        gov_id = entry['governorateId']
        geom = layout[district_id]
        path, label = house_path_and_label(geom, label_layout[district_id])
        density = (entry['seats'] / geom.area) if geom.area > 0 else 0
        benchmark = gov_seats[gov_id] / gov_area[gov_id] if gov_area[gov_id] > 0 else density
        density_ratio = density / benchmark if benchmark > 0 else 1
        profile = house_profile(
            base_profiles[gov_id],
            float(entry['urbanComponentRatio']),
            density_ratio,
            len(entry['components']),
        )
        districts.append({
            'id': district_id,
            'name': entry['name'],
            'nation': 'Egypt',
            'weight': weights[district_id],
            'seats': entry['seats'],
            'blocs': profile,
            'path': path,
            'label': label,
        })

    groups = []
    for group in list_constituencies:
        groups.append({
            'id': group['id'],
            'name': group['name'],
            'districtIds': group['districtIds'],
            'seats': group['seats'],
            'allocation': 'block',
        })

    layer = {
        'unitWords': {
            'district': {
                'one': 'individual district',
                'many': 'individual districts',
                'label': 'Individual districts',
            },
            'region': {
                'one': 'list constituency',
                'many': 'list constituencies',
                'label': 'List constituencies',
            },
            'nation': {
                'one': 'country',
                'many': 'countries',
                'label': 'Country',
            },
        },
        'source': {
            'source': (
                'Legal composition from Egypt’s House of Representatives Law No. 46 of 2014 as amended '
                'by Law No. 140 of 2020 and Law No. 85 of 2025 (constituency tables replacing Law No. 174 '
                'of 2020); geometry derived from geoBoundaries EGY ADM2 marakiz/aqsam (OCHA ROMENA/HDX, '
                'CAPMAS); CAPMAS September 2026 governorate population estimates; 2025 election figures '
                'from NEA/Ahram Online'
            ),
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/EGY/ADM2/',
            'license': 'GeoBoundaries EGY ADM2: Creative Commons Attribution 3.0 Intergovernmental Organisations (CC BY 3.0 IGO)',
            'note': (
                'House of Representatives layer (parallel mixed-member majoritarian): 568 elected seats '
                '— 284 individual seats in 143 multi-member constituencies (1–4 seats each) and 284 '
                'closed-list seats in four list constituencies (102, 102, 40 and 40 seats) — plus 28 '
                'presidential appointees who are not modelled. The full House has 596 members and a real '
                'majority of 298; the simulation covers the 568 elected seats only, so its majority is 285. '
                'Individual districts use the shared block-vote engine: each district’s seat count goes to '
                'its top-polling party, an approximation of Egypt’s multi-candidate absolute-majority/runoff '
                'system (candidates can split seats between parties in reality). Each list constituency is '
                'a winner-take-all block group (the leading party takes all 102 or 40 seats), reflecting '
                'the closed absolute-list rule — this is not proportional representation. Independents '
                '(103 elected in 2025), joint-list internal allocation, coalition lists, presidential '
                'appointees, majority/runoff thresholds, the 5% registered-voter condition for unopposed '
                'candidates/lists, and list composition quotas (women, Christians, workers/farmers, youth, '
                'people with disabilities, expatriates) are not modelled. Boundaries are administrative '
                'approximations: no openly licensed NEA district geometry was located, so the 143 '
                'constituencies dissolve geoBoundaries ADM2 marakiz/aqsam according to the Law 85/2025 '
                'composition tables (mapKind admin); 14 remote “Zemam Out” desert ADM2 polygons are attached '
                'to a district in their governorate. District weights split each CAPMAS 2026 governorate '
                'population by the constituency’s statutory seat count (not separate census counts). Local '
                'five-bloc profiles are curated heuristics derived from the 2023 governorate profiles '
                'reweighted by the statutory qism/markaz mix and mapped density; they are not polling or '
                'official bloc membership. The 27-governorate base layer remains unchanged for the '
                'presidential campaign and national-pr.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }
    return layer


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    reference_2025 = json.loads(REFERENCE_2025_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    known_blocs = [bloc['id'] for bloc in countries['EGYPT']['blocs']]
    if reference['blocs'] != BLOC_IDS or known_blocs != BLOC_IDS:
        raise RuntimeError(f'Bloc mismatch: reference {reference["blocs"]}, countries {known_blocs}')
    if reference_2025['blocs'] != BLOC_IDS:
        raise RuntimeError('2025 reference bloc list does not match countries.json')

    entry, base_profiles = build_base_entry(reference, countries)
    entry['modeLayers'] = {
        'parallel-mixed': build_house_layer(reference_2025, reference, base_profiles, countries),
    }

    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    data['countries']['EGYPT'] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)

    layer = entry['modeLayers']['parallel-mixed']
    base_total_chars = sum(len(district['path']) for district in entry['districts'])
    house_total_chars = sum(len(district['path']) for district in layer['districts'])
    total_population = sum(district['weight'] for district in entry['districts'])
    house_weight = sum(district['weight'] for district in layer['districts'])
    print(
        f'Updated EGYPT: base {len(entry["districts"])} governorates ({base_total_chars} path chars, '
        f'population {total_population}); House {len(layer["districts"])} individual districts + '
        f'{len(layer["groups"])} list groups ({house_total_chars} path chars, weight {house_weight})'
    )
    assert len(entry['districts']) == 27 and len(entry['groups']) == 1
    assert entry['groups'][0]['districtIds'] == [district['id'] for district in entry['districts']]
    assert entry['modes'] == ['national-pr', 'parallel-mixed']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'governorate', 'many': 'governorates'}
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert total_population == 109533500
    assert len(layer['districts']) == 143 and len(layer['groups']) == 4
    assert sum(district['seats'] for district in layer['districts']) == 284
    assert sum(group['seats'] for group in layer['groups']) == 284
    assert all(group['allocation'] == 'block' for group in layer['groups'])
    assert all(district['seats'] in (1, 2, 3, 4) for district in layer['districts'])
    assert house_weight == 109533500
    assert all(0 < value < 1 for district in layer['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in layer['districts'])
    covered = [district_id for group in layer['groups'] for district_id in group['districtIds']]
    assert len(covered) == len(set(covered)) == 143
    assert set(covered) == {district['id'] for district in layer['districts']}
    distinct_profiles = {
        tuple(district['blocs'][bloc] for bloc in BLOC_IDS): district['id']
        for district in layer['districts']
    }
    if len(distinct_profiles) != len(layer['districts']):
        seen = {}
        duplicates = []
        for district in layer['districts']:
            key = tuple(district['blocs'][bloc] for bloc in BLOC_IDS)
            if key in seen:
                duplicates.append((seen[key], district['id']))
            seen[key] = district['id']
        raise RuntimeError(f'Duplicate House district bloc profiles: {duplicates[:10]}')


if __name__ == '__main__':
    main()
