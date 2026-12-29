#!/usr/bin/env python3
"""Build the Republic of Kresimiria district map in src/data/districts.json.

Kresimiria is a fictional country. The ten federal districts and their map
outlines come from the author-supplied overlay_voting.svg (converted to the
simplified vector rings in scripts/data/kresimiria-map.json). This builder
fits those rings into the standard 1000 x 700 viewBox, derives local six-bloc
profiles from the 2022 Assembly election reference (with a light national
prior so the profiles are not exact copies of party shares), and writes the
assembly configuration: ten equal-weight districts electing two members each
by a party-level two-seat D'Hondt allocation (an approximation of the
two-member SNTV system). It replaces only countries["KRESIMIRIA, REPUBLIC OF"]
and preserves all other countries and top-level fields.

Usage: python3 scripts/build-kresimiria-district-data.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
COUNTRIES_PATH = ROOT / 'public/data/countries.json'
MAP_SOURCE_PATH = ROOT / 'scripts/data/kresimiria-map.json'
ELECTION_SOURCE_PATH = ROOT / 'scripts/data/kresimiria-2022-election.json'

COUNTRY_KEY = 'KRESIMIRIA, REPUBLIC OF'
VIEW_WIDTH = 1000.0
VIEW_HEIGHT = 700.0
PADDING = 24.0

BLOC_ORDER = [
    'statist_establishment',
    'urban_liberals',
    'northern_eco_socialists',
    'religious_nationalists',
    'military_conservatives',
    'bosken_separatists',
]

# Party-family affinity for the 2022 district results. Independent candidates
# are excluded (the game roster has no independents), and each district row is
# blended slightly toward the national bloc weights so that no district is an
# exact copy of its 2022 party vote shares.
PARTY_CODE_TO_BLOC = {
    'BD': 'statist_establishment',
    'CRF': 'urban_liberals',
    'NP': 'northern_eco_socialists',
    'SoK': 'religious_nationalists',
    'VJ': 'military_conservatives',
    'BLF': 'bosken_separatists',
}
LOCAL_PRIOR_WEIGHT = 0.12


def transform_points(points: list[list[float]], scale: float, offset_x: float, offset_y: float) -> list[tuple[float, float]]:
    return [
        (round(offset_x + point[0] * scale, 1), round(offset_y + point[1] * scale, 1))
        for point in points
    ]


def path_from_rings(rings: list[list[list[float]]], scale: float, offset_x: float, offset_y: float) -> str:
    parts: list[str] = []
    for ring in rings:
        coords = transform_points(ring, scale, offset_x, offset_y)
        if not coords:
            continue
        parts.append('M' + f'{coords[0][0]} {coords[0][1]}' + ''.join(
            f'L{x} {y}' for x, y in coords[1:]
        ) + 'Z')
    return ''.join(parts)


def rounded_shares(raw: dict[str, float], national: dict[str, float]) -> dict[str, float]:
    total = sum(raw.values())
    if total <= 0:
        raise RuntimeError('district has no party vote shares')
    shares: dict[str, float] = {}
    for bloc_id in BLOC_ORDER:
        local = raw.get(bloc_id, 0.0) / total
        shares[bloc_id] = round((1.0 - LOCAL_PRIOR_WEIGHT) * local + LOCAL_PRIOR_WEIGHT * national[bloc_id], 4)
    # Put any 0.0001 rounding drift on the final bloc (same pattern as other builders).
    shares[BLOC_ORDER[-1]] = round(shares[BLOC_ORDER[-1]] + (1.0 - sum(shares.values())), 4)
    if abs(sum(shares.values()) - 1.0) > 1e-9:
        raise RuntimeError(f'bloc shares do not sum to 1: {shares}')
    if any(value <= 0 for value in shares.values()):
        raise RuntimeError(f'bloc shares must all be positive: {shares}')
    return shares


def build_entry() -> dict:
    map_source = json.loads(MAP_SOURCE_PATH.read_text(encoding='utf-8'))
    election = json.loads(ELECTION_SOURCE_PATH.read_text(encoding='utf-8'))
    countries = json.loads(COUNTRIES_PATH.read_text(encoding='utf-8'))
    country_blocs = countries[COUNTRY_KEY]['blocs']
    national_weights = {bloc['id']: bloc['weight'] for bloc in country_blocs}
    if list(national_weights) != BLOC_ORDER:
        raise RuntimeError(f'unexpected Kresimiria bloc order: {list(national_weights)}')

    image_w, image_h = map_source['source']['imageSize']
    scale = min((VIEW_WIDTH - 2 * PADDING) / image_w, (VIEW_HEIGHT - 2 * PADDING) / image_h)
    offset_x = (VIEW_WIDTH - image_w * scale) / 2
    offset_y = (VIEW_HEIGHT - image_h * scale) / 2

    election_by_id = {district['id']: district for district in election['districts']}
    districts = []
    groups = []
    for source_district in map_source['districts']:
        district_id = source_district['id']
        election_district = election_by_id.get(district_id)
        if election_district is None:
            raise RuntimeError(f'missing 2022 reference for {district_id}')

        raw: dict[str, float] = {bloc_id: 0.0 for bloc_id in BLOC_ORDER}
        for candidate in election_district['candidates']:
            if candidate['code'].startswith('IND'):
                continue
            bloc_id = PARTY_CODE_TO_BLOC.get(candidate['code'])
            if bloc_id is None:
                raise RuntimeError(f'unknown party code {candidate["code"]}')
            raw[bloc_id] += candidate['share']

        label_x = round(offset_x + source_district['label'][0] * scale, 1)
        label_y = round(offset_y + source_district['label'][1] * scale, 1)
        if not (0 <= label_x <= VIEW_WIDTH and 0 <= label_y <= VIEW_HEIGHT):
            raise RuntimeError(f'label out of viewBox for {district_id}')
        path = path_from_rings(source_district['rings'], scale, offset_x, offset_y)
        if not path.startswith('M') or not path.endswith('Z'):
            raise RuntimeError(f'invalid path for {district_id}')

        districts.append({
            'id': district_id,
            'name': source_district['name'],
            'weight': 1,
            'blocs': rounded_shares(raw, national_weights),
            'path': path,
            'label': [label_x, label_y],
        })
        groups.append({
            'id': district_id,
            'name': source_district['name'],
            'districtIds': [district_id],
            'seats': 2,
            'allocation': 'd-hondt',
        })

    if len(districts) != 10 or len(groups) != 10:
        raise RuntimeError(f'expected 10 districts and 10 groups, got {len(districts)}/{len(groups)}')

    return {
        'mapKind': 'synthetic',
        'modes': ['district-pr', 'national-pr'],
        'modeInfo': {
            'district-pr': {
                'label': 'Assembly of the Republic — two-seat districts',
                'description': (
                    'The 20-seat Assembly of the Republic is elected in ten federal districts, each '
                    'returning two Senators; 11 seats form a majority. The game models each district '
                    'at party level as a two-seat D’Hondt contest among the parties on the ballot: '
                    'a party with more than twice its nearest rival’s vote takes both seats, otherwise '
                    'the top two parties each take one. This reproduces the 2022 district seats from '
                    'aggregated party votes and is an approximation of Kresimiria’s two-member single '
                    'non-transferable vote: individual candidates, multiple nominees from one party, '
                    'independents and candidate-level rankings are not modelled.'
                ),
                'summary': '20 seats · 10 districts × 2 · D’Hondt · 11 majority',
            },
        },
        'source': {
            'source': (
                'Fictional Republic of Kresimiria map and 2022 Assembly election reference supplied '
                'for The Political Playground (overlay_voting.svg, 29 December 2026)'
            ),
            'url': '',
            'license': (
                'Original fictional game data and map supplied by the author; not official '
                'geography and not based on real-world administrative or electoral boundaries'
            ),
            'mapNote': (
                'Fictional map reconstructed from overlay_voting.svg: ten federal districts with '
                'Roman-numeral labels, redrawn as simplified vector polygons in the standard '
                '1000 × 700 viewBox.'
            ),
            'note': (
                'Fictional country. The Assembly of the Republic has 20 seats; each of the ten '
                'federal districts elects two Senators and carries equal weight (10% each), '
                'following the lore that district borders are reviewed before each election to '
                'keep roughly one-tenth of the population per district. Local six-bloc profiles '
                'are curated game constants derived from the supplied 2022 district party shares '
                'through a party-family mapping, blended 12% toward the national bloc weights; '
                'independent candidates from 2022 (Bran Maj, Boj Volansky, Bogumil Hrdlicka) are '
                'not in the default roster and are excluded from the profiles. The district-pr '
                'mode is a documented party-level approximation of the two-member SNTV system; '
                'the live game has one candidate per party. Source snapshots: '
                'scripts/data/kresimiria-map.json and scripts/data/kresimiria-2022-election.json.'
            ),
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text(encoding='utf-8'))
    if 'countries' not in data or not isinstance(data['countries'], dict):
        raise RuntimeError('src/data/districts.json has no countries object')
    entry = build_entry()
    data['countries'][COUNTRY_KEY] = entry
    temp_path = DISTRICTS_PATH.with_suffix('.json.tmp')
    temp_path.write_text(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8',
    )
    temp_path.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    print(f'Updated {COUNTRY_KEY}: {len(entry["districts"])} districts, {len(entry["groups"])} groups, {total_chars} path chars')


if __name__ == '__main__':
    main()
