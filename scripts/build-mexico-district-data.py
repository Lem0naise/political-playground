#!/usr/bin/env python3
"""Build the Mexico Chamber of Deputies map in src/data/districts.json.

Law in force for the 6 June 2027 federal midterm election (checked 26 Dec 2026):
the Chamber of Deputies keeps 500 seats under CPEUM arts. 52-54 - 300 members
elected by first past the post in single-member federal districts and 200 elected
from closed party lists in five 40-seat plurinominal circumscriptions. The 2024
attempt to cut the Chamber to 300 seats and the March 2026 electoral reform did
not pass; the April 2026 "Plan B" only amended CPEUM arts. 115, 116 and 134.
The 300-district map approved by INE/CG875/2022 (14 Dec 2022, 2020 Census) is
retained for the 2026-2027 electoral process by the Marco Geográfico Electoral
(INE/CG526/2026, DOF 5 Oct 2026). The five circumscriptions follow INE/CG130/2023.

Geometry: official INE 300-district shapefile (UTM 13N), as redistributed in
emagar/mxDistritos mapasComparados/fed/shp/disfed2024. The script reprojects to
WGS84, simplifies, projects north-up into the shared 1000 x 700 SVG space and
emits compact paths plus representative-point labels. Cached downloads live under
/tmp/opencode/geo/mexico/.

Attributes and local bloc profiles come from scripts/data/mexico-districts-2023.json:
official 2023 district heads, 2024 federal nominal-list weights, and 2024
Cómputos Distritales (DIP_FED_2024.csv) vote totals aggregated by district. The
five game blocs are a curated, documented mapping of 2024 party/coalition votes
to the game's Mexico blocs, not census bloc membership or a forecast.

The script replaces only countries.MEXICO in src/data/districts.json, preserves
all other countries and top-level fields, and writes atomically.

Usage: python3 scripts/build-mexico-district-data.py
Requires: geopandas, shapely, pyproj (Python 3.10+).
"""
from __future__ import annotations

import json
import math
import os
import urllib.request
from pathlib import Path

import geopandas as gpd

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src' / 'data' / 'districts.json'
REFERENCE_PATH = ROOT / 'scripts' / 'data' / 'mexico-districts-2023.json'
CACHE_DIR = Path('/tmp/opencode/geo/mexico')
SHP_BASE = CACHE_DIR / 'disfed2024'
RAW_BASE = 'https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/fed/shp/disfed2024'

WIDTH = 1000.0
HEIGHT = 700.0
PAD = 24.0
MID_LAT = 23.0
SIMPLIFY_DEG = 0.018  # ~2 km; keeps 300 districts legible in 1000x700.

COUNTRY_BLOCS = [
    'morena_populists',
    'catholic_conservatives',
    'institutional_pragmatists',
    'urban_progressives',
    'informal_working_poor',
]

# 2024 Mexican party/coalition votes -> game bloc shares. This is a curated
# political-geography proxy: Morena/PT/PVEM votes lean toward the morena_populists,
# informal_working_poor and urban_progressives blocs; PAN/PRD toward
# catholic_conservatives and institutional_pragmatists; PRI toward
# institutional_pragmatists; MC toward urban_progressives. Every district gets
# a small floor before renormalising so all five shares stay positive.
PARTY_TO_BLOCS = {
    'MORENA': {'morena_populists': 0.78, 'informal_working_poor': 0.14, 'urban_progressives': 0.08},
    'PT': {'morena_populists': 0.45, 'informal_working_poor': 0.40, 'urban_progressives': 0.15},
    'PVEM': {'morena_populists': 0.60, 'institutional_pragmatists': 0.20, 'catholic_conservatives': 0.10, 'urban_progressives': 0.10},
    'PAN': {'catholic_conservatives': 0.80, 'institutional_pragmatists': 0.15, 'urban_progressives': 0.05},
    'PRI': {'institutional_pragmatists': 0.75, 'catholic_conservatives': 0.25},
    'PRD': {'institutional_pragmatists': 0.45, 'morena_populists': 0.25, 'catholic_conservatives': 0.20, 'urban_progressives': 0.10},
    'MC': {'urban_progressives': 0.65, 'institutional_pragmatists': 0.25, 'catholic_conservatives': 0.10},
}

COALITION_MEMBERS = {
    'PAN_PRI_PRD': ['PAN', 'PRI', 'PRD'],
    'PAN_PRI': ['PAN', 'PRI'],
    'PAN_PRD': ['PAN', 'PRD'],
    'PRI_PRD': ['PRI', 'PRD'],
    'PVEM_PT_MORENA': ['PVEM', 'PT', 'MORENA'],
    'PVEM_PT': ['PVEM', 'PT'],
    'PVEM_MORENA': ['PVEM', 'MORENA'],
    'PT_MORENA': ['PT', 'MORENA'],
}

SOURCE = {
    'source': 'Instituto Nacional Electoral (INE): 300 federal single-member districts (Acuerdo INE/CG875/2022; retained for 2026-2027 by INE/CG526/2026) and Cómputos Distritales 2024; shapefile redistributed by emagar/mxDistritos',
    'url': 'https://github.com/emagar/mxDistritos/tree/master/mapasComparados/fed/shp/disfed2024',
    'license': 'INE public electoral cartography; emagar/mxDistritos repository MIT; 2024 district vote totals from INE Cómputos Distritales',
    'note': (
        'Official INE 300-district boundaries (2023 redistricting, 2020 Census), in force for the 2024 and 2027 federal elections; '
        'the 2026-2027 Marco Geográfico Electoral retains them. Current law as of 26 December 2026: 500-seat Chamber of Deputies - '
        '300 district FPTP seats (mayoría relativa) plus 200 party-list PR seats (representación proporcional) in five 40-seat '
        'circumscriptions. 3% national threshold; per-party caps of 300 seats and 8 percentage points overrepresentation, with the '
        'constitutional exception when district wins alone exceed that cap (INE/CG745/2026, upheld by TEPJF 16 Dec 2026). '
        'Weights are the 2024 federal nominal list by district. Local five-bloc profiles map official 2024 party/coalition district '
        'votes onto the game blocs; they are curated game constants, not census bloc membership or an election forecast.'
    ),
}

MODE_INFO = {
    'parallel-mixed': {
        'label': 'Chamber of Deputies',
        'description': (
            'Mexico’s 500-seat Chamber of Deputies combines 300 single-member districts (distritos uninominales) elected by first past '
            'the post with 200 proportional-representation seats (plurinominales) from closed party lists in five 40-seat '
            'circumscriptions. One ballot counts for both tiers. Parties need 3% of valid votes for PR seats; no party may win more '
            'than 300 seats or exceed its national vote share by more than 8 percentage points (unless district wins alone exceed that '
            'limit). A majority is 251 seats.'
        ),
        'summary': '500 seats · 300 district FPTP + 200 PR (5 circumscriptions) · 3% threshold · 8-pt cap',
    },
}


def ensure_shapefile() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    for ext in ('shp', 'shx', 'dbf', 'prj', 'cpg'):
        dest = CACHE_DIR / f'disfed2024.{ext}'
        if dest.exists():
            continue
        url = f'{RAW_BASE}/disfed2024.{ext}'
        print(f'Downloading {url} -> {dest}')
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=120) as response:
            tmp = dest.with_suffix(dest.suffix + '.tmp')
            tmp.write_bytes(response.read())
            tmp.replace(dest)


def normalize_blocs(shares: dict[str, float]) -> dict[str, float]:
    total = sum(shares[bloc] for bloc in COUNTRY_BLOCS)
    rounded = {bloc: round(shares[bloc] / total, 4) for bloc in COUNTRY_BLOCS}
    # Make the rounded values sum to exactly 1.
    rounded[COUNTRY_BLOCS[-1]] = round(1 - sum(rounded[b] for b in COUNTRY_BLOCS[:-1]), 4)
    if rounded[COUNTRY_BLOCS[-1]] <= 0:
        raise ValueError(f'non-positive bloc share after rounding: {rounded}')
    return rounded


def district_blocs(votes: dict[str, float]) -> dict[str, float]:
    party_votes = {party: float(votes.get(party, 0.0)) for party in PARTY_TO_BLOCS}
    for column, members in COALITION_MEMBERS.items():
        value = float(votes.get(column, 0.0))
        if value <= 0:
            continue
        for member in members:
            party_votes[member] += value / len(members)
    shares = {bloc: 0.01 for bloc in COUNTRY_BLOCS}  # floor keeps every bloc positive
    for party, weights in PARTY_TO_BLOCS.items():
        for bloc, weight in weights.items():
            shares[bloc] += party_votes[party] * weight
    return normalize_blocs(shares)


def project_geom(geom, scale: float, offset_x: float, offset_y: float):
    from shapely.ops import transform

    cos_lat = math.cos(math.radians(MID_LAT))
    return transform(
        lambda lon, lat, z=None: (lon * cos_lat * scale + offset_x, -lat * scale + offset_y),
        geom,
    )


def slug_id(state_code: int, district: int) -> str:
    return f'mx-{state_code:02d}-{district:02d}'


def path_and_label(geom, min_area: float = 0.08) -> tuple[str, list[float]]:
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    kept = [part for part in parts if not part.is_empty and part.area >= min_area]
    if not kept:
        kept = [max(parts, key=lambda part: part.area)]
    pieces = []
    for part in kept:
        coords = list(part.exterior.coords)
        pieces.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in coords[:-1]) + 'Z')
    largest = max(kept, key=lambda part: part.area)
    anchor = largest.representative_point()
    return ''.join(pieces), [round(anchor.x, 1), round(anchor.y, 1)]


def main() -> None:
    reference = json.loads(REFERENCE_PATH.read_text())
    ensure_shapefile()
    gdf = gpd.read_file(CACHE_DIR / 'disfed2024.shp').to_crs(4326)
    if len(gdf) != 300:
        raise ValueError(f'expected 300 INE districts, found {len(gdf)}')

    records = {}
    for _, row in gdf.iterrows():
        key = (int(row['ENTIDAD']), int(row['DISTRITO']))
        if key in records:
            raise ValueError(f'duplicate INE district {key}')
        records[key] = row.geometry
    if len(records) != 300:
        raise ValueError(f'expected 300 unique districts, found {len(records)}')

    reference_by_key = {(d['stateCode'], d['district']): d for d in reference['districts']}
    if set(reference_by_key) != set(records):
        raise ValueError('reference district list does not match INE shapefile districts')

    # Simplify in WGS84 before projecting, preserving topology.
    simplified = {key: geom.simplify(SIMPLIFY_DEG, preserve_topology=True) for key, geom in records.items()}
    cos_lat = math.cos(math.radians(MID_LAT))
    xs: list[float] = []
    ys: list[float] = []
    for geom in simplified.values():
        parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
        for part in parts:
            for lon, lat in part.exterior.coords:
                xs.append(lon * cos_lat)
                ys.append(-lat)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    scale = min((WIDTH - 2 * PAD) / (max_x - min_x), (HEIGHT - 2 * PAD) / (max_y - min_y))
    offset_x = (WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    districts = []
    for key in sorted(reference_by_key):
        info = reference_by_key[key]
        geom = project_geom(simplified[key], scale, offset_x, offset_y)
        path, label = path_and_label(geom)
        if not path.startswith('M') or not path.endswith('Z'):
            raise ValueError(f'invalid path for {info["id"]}')
        districts.append({
            'id': info['id'],
            'name': f"{info['state']} {info['district']} — {info['head']}",
            'weight': int(info['weight']),
            'nation': info['state'],
            'region': f"Circunscripción {info['circumscription']}",
            'blocs': district_blocs(info['votes']),
            'path': path,
            'label': label,
        })

    groups = []
    for circ in sorted(reference['circumscriptions'], key=lambda entry: entry['number']):
        member_ids = [d['id'] for d in districts if d['region'] == circ['name']]
        if not member_ids:
            raise ValueError(f"no districts for {circ['name']}")
        groups.append({
            'id': f"circunscripcion-{circ['number']}",
            'name': circ['name'],
            'districtIds': member_ids,
            'seats': 40,
            'allocation': 'hare-largest-remainder',
        })

    assert sum(len(g['districtIds']) for g in groups) == 300
    assert sum(g['seats'] for g in groups) == 200
    assert all(d['label'][0] > 0 and d['label'][1] > 0 and d['label'][0] < WIDTH and d['label'][1] < HEIGHT for d in districts)

    mexico = {
        'mapKind': 'official',
        'modes': ['national-pr', 'parallel-mixed'],
        'modeInfo': MODE_INFO,
        'parallelMixed': {
            'nationalPr': True,
            'thresholdPercent': 3,
            'maxTotalSeats': 300,
            'maxOverrepresentationPoints': 8,
        },
        'presidentialUnit': 'nation',
        'presidentialUnitLabels': {'one': 'state', 'many': 'states'},
        'source': SOURCE,
        'districts': districts,
        'groups': groups,
    }

    data = json.loads(DISTRICTS_PATH.read_text())
    data.setdefault('countries', {})['MEXICO'] = mexico
    tmp = DISTRICTS_PATH.with_suffix(DISTRICTS_PATH.suffix + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    os.replace(tmp, DISTRICTS_PATH)

    path_chars = sum(len(d['path']) for d in districts)
    print(f'Wrote {DISTRICTS_PATH}: MEXICO with {len(districts)} districts, {len(groups)} circumscriptions, {path_chars} path chars')


if __name__ == '__main__':
    main()
