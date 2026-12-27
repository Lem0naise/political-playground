#!/usr/bin/env python3
"""Build the Ukraine presidential projection map in src/data/districts.json.

Ukraine's President is elected in a single nationwide constituency
(загальнодержавний округ) for a five-year term by universal, equal and direct
suffrage in a secret ballot under the Electoral Code of Ukraine (Law No.
396-IX, Arts. 74, 75, 78 and 80). A candidate who receives more than half of
the votes of voters who took part in the first vote is elected; otherwise the
two candidates with the most votes contest a repeat vote on the third Sunday
after election day, won by the candidate with the greater number of votes
(Arts. 127(3), 128(1)-(2), 128(18)). The game models that two-round framework
as if the election were held, while noting that martial law has been in force
since 24 February 2022 and national elections are suspended under it (Law No.
389-VIII, Art. 19); the regular 2024 presidential election did not take place.

Ukraine has no bundled parliamentary district map. This entry provides the
27 first-level administrative regions (24 oblasts, the Autonomous Republic of
Crimea, and the cities with special status Kyiv and Sevastopol) from
geoBoundaries UKR ADM1 (OpenStreetMap / Wambacher, ODbL 1.0, boundary year
2017) solely as the standalone presidential projection, results and
Declaration Night map layer. The geometry keeps Ukraine's internationally
recognised territory, including Crimea and Sevastopol; it is an administrative
layer (mapKind: "admin"), not an official electoral-boundary file. Only the
national-pr parliamentary mode is offered (matching the pre-existing national
vote campaign), so the single metadata seat group is schema bookkeeping and
is never used for district seat allocation.

Weights are the latest official Ukrainian resident-population estimates:
1 January 2021 for the 25 mainland regions (24 oblasts + Kyiv city) and the
last Ukrainian official 2014 estimates for Crimea (1,967,259) and Sevastopol
(385,870), because Ukrainian statistics have not covered the occupied
peninsula since 2014. The total is 43,941,483 (pre-war population, not a
current electorate roll). Post-2022 occupation, displacement and emigration
make current regional population and voter totals unknown; no war
administration or occupied-territory electoral law is modelled.

Local five-bloc profiles for the blocs in public/data/countries.json are a
documented heuristic derived from the official Central Election Commission
(CEC) 31 March 2019 first-round regional results (shares of voters who took
part, including invalid ballots) in scripts/data/ukraine-2026-reference.json.
Each 2019 candidate/other share is distributed across the five modern game
blocs by the curated CANDIDATE_BLOC_BLEND matrix below and renormalised per
region. The 21 April 2019 repeat-vote regional results are included in the
reference as corroboration (Poroshenko's western base, Zelensky's eastern and
southern strength). Crimea and Sevastopol held no Ukrainian voting in 2019;
their profiles are documented curated placeholders reflecting the pre-2014
southern/Crimean electorate and occupation uncertainty, not a claim about
current preferences. These profiles are historical-vote approximations, not
survey data, official returns under the current party system, or a forecast.

Only countries.UKRAINE is replaced; every other country and top-level field
is preserved, writing atomically via a temporary file.

Usage: python3 scripts/build-ukraine-district-data.py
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
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
REFERENCE_PATH = ROOT / 'scripts/data/ukraine-2026-reference.json'
CACHE = Path('/tmp/opencode/geo/ukraine')
CACHE.mkdir(parents=True, exist_ok=True)
CACHE_PATH = CACHE / 'ukr-adm1.geojson'
SOURCE_URL = (
    'https://www.geoboundaries.org/data/snapshots/'
    '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/'
    'gbOpen/UKR/ADM1/geoBoundaries-UKR-ADM1_simplified.geojson'
)
METADATA_URL = 'https://www.geoboundaries.org/api/current/gbOpen/UKR/ADM1/'

BLOC_IDS = [
    'victory_at_all_costs',
    'exhausted_realists',
    'euro_atlantic_liberals',
    'military_technocrats',
    'rural_traditionalists',
]

# GeoBoundaries UKR ADM1 shapeName -> stable district id, display name.
FEATURES = {
    'Autonomous Republic of Crimea': ('crimea', 'Autonomous Republic of Crimea'),
    'Cherkasy Oblast': ('cherkasy', 'Cherkasy Oblast'),
    'Chernihiv Oblast': ('chernihiv', 'Chernihiv Oblast'),
    'Chernivtsi Oblast': ('chernivtsi', 'Chernivtsi Oblast'),
    'Dnipropetrovsk Oblast': ('dnipropetrovsk', 'Dnipropetrovsk Oblast'),
    'Donetsk Oblast': ('donetsk', 'Donetsk Oblast'),
    'Ivano-Frankivsk Oblast': ('ivano-frankivsk', 'Ivano-Frankivsk Oblast'),
    'Kharkiv Oblast': ('kharkiv', 'Kharkiv Oblast'),
    'Kherson Oblast': ('kherson', 'Kherson Oblast'),
    'Khmelnytskyi Oblast': ('khmelnytskyi', 'Khmelnytskyi Oblast'),
    'Kirovohrad Oblast': ('kirovohrad', 'Kirovohrad Oblast'),
    'Kyiv': ('kyiv-city', 'Kyiv'),
    'Kyiv Oblast': ('kyiv-oblast', 'Kyiv Oblast'),
    'Luhansk Oblast': ('luhansk', 'Luhansk Oblast'),
    'Lviv Oblast': ('lviv', 'Lviv Oblast'),
    'Mykolaiv Oblast': ('mykolaiv', 'Mykolaiv Oblast'),
    'Odessa Oblast': ('odesa', 'Odesa Oblast'),  # geoBoundaries spelling
    'Poltava Oblast': ('poltava', 'Poltava Oblast'),
    'Rivne Oblast': ('rivne', 'Rivne Oblast'),
    'Sevastopol': ('sevastopol', 'Sevastopol'),
    'Sumy Oblast': ('sumy', 'Sumy Oblast'),
    'Ternopil Oblast': ('ternopil', 'Ternopil Oblast'),
    'Vinnytsia Oblast': ('vinnytsia', 'Vinnytsia Oblast'),
    'Volyn Oblast': ('volyn', 'Volyn Oblast'),
    'Zakarpattia Oblast': ('zakarpattia', 'Zakarpattia Oblast'),
    'Zaporizhia Oblast': ('zaporizhzhia', 'Zaporizhzhia Oblast'),  # geoBoundaries spelling
    'Zhytomyr Oblast': ('zhytomyr', 'Zhytomyr Oblast'),
}

# Curated 2019 first-round candidate family -> modern five-bloc blend.
# Order matches BLOC_IDS: victory, exhausted, euro_atlantic, military, rural.
# Rows sum to 1 so renormalising a region's mapped shares yields a valid 1.0
# bloc profile. The blend is a documented political-family heuristic, not an
# official classification of 2019 voters into the game's war-era blocs.
CANDIDATE_BLOC_BLEND = {
    'Zelensky': (0.60, 0.15, 0.12, 0.10, 0.03),
    'Poroshenko': (0.35, 0.02, 0.48, 0.07, 0.08),
    'Tymoshenko': (0.20, 0.35, 0.10, 0.10, 0.25),
    'Boyko': (0.07, 0.80, 0.02, 0.03, 0.08),
    'Hrytsenko': (0.30, 0.02, 0.40, 0.28, 0.00),
    'Smeshko': (0.35, 0.03, 0.22, 0.40, 0.00),
    'Liashko': (0.15, 0.45, 0.05, 0.10, 0.25),
    'Vilkul': (0.04, 0.78, 0.02, 0.10, 0.06),
    'Koshulynskyi': (0.60, 0.05, 0.12, 0.08, 0.15),
    'others': (0.25, 0.40, 0.15, 0.10, 0.10),
}

# No Ukrainian election was held in Crimea or Sevastopol after 2014. These are
# curated placeholders, not 2019 results or current preferences: they start
# from the pre-2014 south/Crimean electorate's status-quo/realist lean and keep
# all five game blocs represented. Occupation, military presence and
# displacement make any genuine current profile unknowable.
OCCUPIED_PLACEHOLDER_BLOCS = {
    'crimea': (0.12, 0.62, 0.04, 0.12, 0.10),
    'sevastopol': (0.15, 0.62, 0.06, 0.12, 0.05),
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 24.0
SIMPLIFY_TOLERANCE_PX = 0.42
MIN_PART_AREA_PX = 0.15


def fetch_cached() -> None:
    if CACHE_PATH.exists():
        return
    print(f'Downloading {SOURCE_URL}')
    request = urllib.request.Request(
        SOURCE_URL,
        headers={'User-Agent': 'political-playground-ukraine-builder/1.0'},
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        CACHE_PATH.write_bytes(response.read())


def normalize_blocs(scores: tuple[float, ...]) -> dict[str, float]:
    if len(scores) != len(BLOC_IDS):
        raise RuntimeError(f'Bloc blend must have {len(BLOC_IDS)} entries')
    if any(value < 0 for value in scores):
        raise RuntimeError('Bloc blend has a negative value')
    total = sum(scores)
    if total <= 0:
        raise RuntimeError('District has no positive mapped 2019 vote share')
    rounded = {bloc: round(value / total, 4) for bloc, value in zip(BLOC_IDS, scores)}
    rounded[BLOC_IDS[-1]] = round(1.0 - sum(rounded[bloc] for bloc in BLOC_IDS[:-1]), 4)
    return rounded


def district_blocs(district_id: str, reference: dict) -> dict[str, float]:
    if district_id in OCCUPIED_PLACEHOLDER_BLOCS:
        return normalize_blocs(OCCUPIED_PLACEHOLDER_BLOCS[district_id])
    first = reference['firstRound2019'].get(district_id)
    if not first:
        raise RuntimeError(f'Reference first-round results missing for {district_id}')
    scores = [0.0] * len(BLOC_IDS)
    for candidate, blend in CANDIDATE_BLOC_BLEND.items():
        share = first.get(f'{candidate}_pct')
        if share is None:
            raise RuntimeError(f'Reference result missing {candidate} for {district_id}')
        for index, weight in enumerate(blend):
            scores[index] += float(share) * weight
    if abs(sum(float(first[f'{candidate}_pct']) for candidate in CANDIDATE_BLOC_BLEND) - 100) > 2.5:
        raise RuntimeError(f'2019 first-round shares out of range for {district_id}')
    return normalize_blocs(tuple(scores))


def fit_projector(geoms, width: float, height: float, padding: float):
    min_x = min(geom.bounds[0] for geom in geoms)
    min_y = min(geom.bounds[1] for geom in geoms)
    max_x = max(geom.bounds[2] for geom in geoms)
    max_y = max(geom.bounds[3] for geom in geoms)
    inner_w = width - 2 * padding
    inner_h = height - 2 * padding
    scale = min(inner_w / (max_x - min_x), inner_h / (max_y - min_y))
    off_x = (width - (max_x - min_x) * scale) / 2 - min_x * scale
    off_y = (height - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x, y, z=None):
        return x * scale + off_x, y * scale + off_y

    return project


def path_and_label(geom, min_area: float = MIN_PART_AREA_PX) -> tuple[str, list[float]]:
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
    known_blocs = [bloc['id'] for bloc in countries['UKRAINE']['blocs']]
    if known_blocs != BLOC_IDS:
        raise RuntimeError(f'Ukraine bloc mismatch: countries {known_blocs}, builder {BLOC_IDS}')

    populations = reference['populations']
    if len(populations) != 27 or set(populations) != {code for code, _ in FEATURES.values()}:
        raise RuntimeError('Ukraine reference must contain exactly the 27 ADM1 units')
    if sum(int(item['population']) for item in populations.values()) != 43941483:
        raise RuntimeError('Ukraine 2021/2014 population weights must total 43,941,483')
    for district_id, item in populations.items():
        if not isinstance(item['population'], int) or item['population'] <= 0:
            raise RuntimeError(f'Invalid population weight for {district_id}')

    raw = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    raw_geoms: dict[str, object] = {}
    for feature in raw.get('features', []):
        feature_name = feature['properties']['shapeName']
        if feature_name not in FEATURES:
            raise RuntimeError(f'Unexpected geoBoundaries UKR ADM1 feature {feature_name!r}')
        district_id, _ = FEATURES[feature_name]
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        raw_geoms[district_id] = geom
    if len(raw_geoms) != 27 or len(raw.get('features', [])) != 27:
        raise RuntimeError(f'geoBoundaries UKR ADM1 coverage mismatch: {len(raw_geoms)} features')

    # North-up equirectangular projection: x = lon * cos(mid-lat), y = -lat.
    bounds = [geom.bounds for geom in raw_geoms.values()]
    min_lat = min(bound[1] for bound in bounds)
    max_lat = max(bound[3] for bound in bounds)
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2))

    def equirect(x, y, z=None):
        return x * cos_lat, -y

    projected = {
        district_id: shapely_transform(equirect, geom)
        for district_id, geom in raw_geoms.items()
    }
    fit = fit_projector(list(projected.values()), MAP_WIDTH, MAP_HEIGHT, MAP_PADDING)
    layout = {
        district_id: shapely_transform(fit, geom).simplify(SIMPLIFY_TOLERANCE_PX, preserve_topology=True)
        for district_id, geom in projected.items()
    }

    ordered = sorted(
        ((district_id, name) for district_id, name in FEATURES.values()),
        key=lambda item: item[1],
    )
    districts = []
    for district_id, name in ordered:
        geom = layout[district_id]
        path, label = path_and_label(geom)
        districts.append({
            'id': district_id,
            'name': name,
            'nation': 'Ukraine',
            'weight': populations[district_id]['population'],
            'blocs': district_blocs(district_id, reference),
            'path': path,
            'label': label,
        })

    district_ids = [district['id'] for district in districts]
    return {
        'mapKind': 'admin',
        'modes': ['national-pr'],
        'presidentialUnit': 'district',
        'presidentialUnitLabels': {
            'one': 'region',
            'many': 'regions',
        },
        'source': {
            'source': (
                'geoBoundaries UKR ADM1 (OpenStreetMap / Wambacher, ODbL 1.0); '
                'State Statistics Service of Ukraine pre-war population estimates (2021 mainland, 2014 Crimea/Sevastopol); '
                'Central Election Commission of Ukraine 2019 presidential election regional results'
            ),
            'url': METADATA_URL,
            'license': 'GeoBoundaries UKR ADM1: Open Data Commons Open Database License (ODbL) 1.0',
            'mapNote': (
                '27 first-level administrative regions of Ukraine in the internationally recognised territory: '
                '24 oblasts, the Autonomous Republic of Crimea, Kyiv (city with special status) and Sevastopol. '
                'Administrative geometry, not official electoral boundaries: Ukraine has one nationwide presidential '
                'constituency. Crimea, Sevastopol, Donetsk and Luhansk are drawn as full regional polygons, not omitted.'
            ),
            'note': (
                'Presidential projection map only (Electoral Code of Ukraine Arts. 74, 78, 80: one nationwide '
                'constituency; >50% of votes cast wins round one, otherwise the top two contest a repeat vote on the '
                'third Sunday after election day). The 27 regions are an analytical local layer and do not elect the '
                'President. Weights are pre-war Ukrainian population estimates (total 43,941,483: 1 Jan 2021 mainland '
                'and last 2014 official Crimea/Sevastopol), not a current electorate roll; post-2022 occupation and '
                'displacement make current regional population and voting data unavailable. Five local bloc profiles '
                'are a curated heuristic from 2019 first-round regional results (CEC), with Crimea/Sevastopol '
                'placeholders because no Ukrainian voting occurred there in 2019; they are not polling or a forecast. '
                'Martial law has suspended national elections since 24 February 2022 and the regular 2024 election '
                'did not take place; the game models the two-round election as if held without modelling occupation or '
                'war administration. No parliamentary district mode is offered; the single group is schema metadata.'
            ),
        },
        'districts': districts,
        'groups': [{
            'id': 'ukraine-projection-units',
            'name': 'Presidential projection regions (metadata only; no parliamentary seat allocation)',
            'districtIds': district_ids,
            'seats': 1,
            'allocation': 'sainte-lague',
        }],
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    entry = build_entry()
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    before = {key: value for key, value in data['countries'].items() if key != 'UKRAINE'}
    data['countries']['UKRAINE'] = entry
    assert {key: value for key, value in data['countries'].items() if key != 'UKRAINE'} == before
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_weight = sum(district['weight'] for district in entry['districts'])
    print(f'Updated UKRAINE: {len(entry["districts"])} regions, {total_weight} weight, {total_chars} path chars')
    assert len(entry['districts']) == 27 and len(entry['groups']) == 1
    assert entry['modes'] == ['national-pr']
    assert entry['presidentialUnit'] == 'district'
    assert entry['presidentialUnitLabels'] == {'one': 'region', 'many': 'regions'}
    assert total_weight == 43941483
    assert all(0 < value < 1 for district in entry['districts'] for value in district['blocs'].values())
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])
    assert len({district['name'] for district in entry['districts']}) == 27
    assert len({district['label'][0] for district in entry['districts']}) > 1


if __name__ == '__main__':
    main()
