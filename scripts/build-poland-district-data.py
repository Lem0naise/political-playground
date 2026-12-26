#!/usr/bin/env python3
"""Build the Poland Sejm district map in src/data/districts.json.

The 41 multi-member Sejm okręgi are exact unions of whole powiat-level units
(land counties and cities with county rights) as specified in Annex 1 of the
Polish Election Code (Kodeks wyborczy). Geometry comes from geoBoundaries
POL ADM2 (OpenStreetMap / Wambacher, 2017 simplified boundaries, ODbL) and
is merged by powiat membership, projected into the shared 1000 x 700 SVG
space and simplified for the game map.

Reference data in scripts/data/poland-okregi-2023.json records each okręg's
official seat city, seat apportionment (460 total, 7-20 per okręg), the
30 September 2022 population used as a map weight, and the 15 October 2023
Sejm vote shares by constituency for the five main committees. Those five
shares are renormalised to form each okręg's local game bloc mix; the
mapping from committees to blocs is a documented game abstraction, not an
official demographic profile.

Usage: python3 scripts/build-poland-district-data.py
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import unicodedata
import urllib.request
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform as shapely_transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_PATH = ROOT / 'src/data/districts.json'
REFERENCE_PATH = ROOT / 'scripts/data/poland-okregi-2023.json'
CACHE = Path('/tmp/opencode/geo')
CACHE.mkdir(parents=True, exist_ok=True)

SOURCES = {
    'adm1': (
        CACHE / 'pol-adm1.geojson',
        'https://www.geoboundaries.org/api/current/gbOpen/POL/ADM1/',
    ),
    'adm2': (
        CACHE / 'pol-adm2.geojson',
        'https://www.geoboundaries.org/api/current/gbOpen/POL/ADM2/',
    ),
}

BLOC_IDS = [
    'catholic_conservative_ruralists',
    'liberal_urban_professionals',
    'sovereigntist_libertarians',
    'centrist_agrarians',
    'secular_progressive_youth',
]

# 2023 committee vote share -> game bloc. The game's five Poland blocs mirror
# the five main 2023 Sejm committees in rough social base; this is a documented
# calibration mapping, not an official demographic classification.
VOTE_TO_BLOC = {
    'law_and_justice': 'catholic_conservative_ruralists',
    'civic_coalition': 'liberal_urban_professionals',
    'confederation': 'sovereigntist_libertarians',
    'third_way': 'centrist_agrarians',
    'the_left': 'secular_progressive_youth',
}

# Whole-voivodeship okręgi (all powiat-level units in the ADM1 province).
WHOLE_VOIVODESHIPS = {
    8: 'Lubusz Voivodeship',
    21: 'Opole Voivodeship',
    24: 'Podlaskie Voivodeship',
    33: 'Świętokrzyskie Voivodeship',
}

# geoBoundaries/OSM uses a handful of English or historical powiat names.
# Map raw shapeName -> (official unit kind, official Annex 1 name).
GEO_ALIASES = {
    'Lipno County': ('powiat', 'lipnowski'),
    'Grodzisk Mazowiecki County': ('powiat', 'grodziski'),
    'Siedlce County': ('powiat', 'siedlecki'),
    'Żyrardów County': ('powiat', 'żyrardowski'),
    'Bielsko County': ('powiat', 'bielski'),
    'Gliwice County': ('powiat', 'gliwicki'),
    'Racibórz County': ('powiat', 'raciborski'),
    'Tarnowskie Góry County': ('powiat', 'tarnogórski'),
    'Wodzisław County': ('powiat', 'wodzisławski'),
    'Colberg County': ('powiat', 'kołobrzeski'),
    'Kutno County': ('powiat', 'kutnowski'),
    'Krakow': ('miasto', 'Kraków'),
    # jeleniogórski was renamed karkonoski; the 2017 OSM layer predates the rename.
    'powiat jeleniogórski': ('powiat', 'karkonoski'),
}

NON_GEOGRAPHIC_UNITS = {'zagranica', 'statki'}

BLOC_IDS_COUNTRIES_PATH = ROOT / 'public/data/countries.json'


def fetch_cached(path: Path, url: str) -> None:
    if path.exists():
        return
    print(f'Downloading {url}')
    meta_request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(meta_request, timeout=60) as response:
        meta = json.loads(response.read().decode('utf-8'))
    download = meta.get('simplifiedGeometryGeoJSON') or meta.get('gjDownloadURL')
    if not download:
        raise RuntimeError(f'No geoBoundaries geometry URL in metadata for {url}')
    subprocess.run(['curl', '-fsSL', '-A', 'Mozilla/5.0', '-o', str(path), download], check=True)


def slugify(text: str) -> str:
    normalized = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('ascii')
    normalized = normalized.replace('ł', 'l').replace('Ł', 'L')
    return re.sub(r'[^a-z0-9]+', '-', normalized.lower()).strip('-')


def normalize_blocs(values: dict[str, float]) -> dict[str, float]:
    total = sum(values.values())
    if total <= 0:
        raise RuntimeError('Bloc profile has no positive votes')
    rounded = {key: round(values[key] / total, 4) for key in BLOC_IDS}
    rounded[BLOC_IDS[-1]] = round(1 - sum(rounded[key] for key in BLOC_IDS[:-1]), 4)
    return rounded


def canonical_unit(raw: str) -> tuple[str, str]:
    if raw in GEO_ALIASES:
        return GEO_ALIASES[raw]
    if raw.startswith('powiat '):
        return 'powiat', raw[len('powiat '):]
    return 'miasto', raw


def project_point(lon: float, lat: float, lon_scale: float) -> tuple[float, float]:
    # Equirectangular projection at Poland's mid-latitude. SVG y grows down,
    # so negate latitude to keep north at the top.
    return lon * lon_scale, -lat


def build_projection(all_geometries: list) -> tuple:
    bounds = [geom.bounds for geom in all_geometries]
    min_lon = min(b[0] for b in bounds)
    max_lon = max(b[2] for b in bounds)
    min_lat = min(b[1] for b in bounds)
    max_lat = max(b[3] for b in bounds)
    lon_scale = math.cos(math.radians((min_lat + max_lat) / 2))
    projected = [shapely_transform(lambda x, y, z=None: project_point(x, y, lon_scale), geom)
                 for geom in all_geometries]
    xs = [geom.bounds[0] for geom in projected] + [geom.bounds[2] for geom in projected]
    ys = [geom.bounds[1] for geom in projected] + [geom.bounds[3] for geom in projected]
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    width = 1000.0
    height = 700.0
    padding = 18.0
    scale = min((width - 2 * padding) / (max_x - min_x), (height - 2 * padding) / (max_y - min_y))
    offset_x = (width - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (height - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x, y, z=None):
        px, py = project_point(x, y, lon_scale)
        return px * scale + offset_x, py * scale + offset_y

    return project


def path_and_label(geom, min_area: float = 1.2) -> tuple[str, list[float]]:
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
    for path, url in SOURCES.values():
        fetch_cached(path, url)

    reference = json.loads(REFERENCE_PATH.read_text())
    okregi = reference['okregi']
    if len(okregi) != 41 or sum(entry['seats'] for entry in okregi) != 460:
        raise RuntimeError('Poland reference must contain 41 okręgi totalling 460 seats')
    countries = json.loads(BLOC_IDS_COUNTRIES_PATH.read_text())
    known_blocs = {bloc['id'] for bloc in countries['POLAND']['blocs']}
    if set(BLOC_IDS) != known_blocs:
        raise RuntimeError(f'Poland bloc mismatch: expected {sorted(known_blocs)}, got {sorted(BLOC_IDS)}')

    adm1 = json.loads(SOURCES['adm1'][0].read_text())
    adm2 = json.loads(SOURCES['adm2'][0].read_text())
    provinces = {}
    for feature in adm1['features']:
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        provinces[feature['properties']['shapeName']] = geom

    raw_units = {}
    for feature in adm2['features']:
        raw_name = feature['properties']['shapeName']
        geom = shape(feature['geometry'])
        if not geom.is_valid:
            geom = geom.buffer(0)
        point = geom.representative_point()
        containing = [name for name, province in provinces.items() if province.contains(point)]
        if len(containing) != 1:
            containing = [name for _, name in sorted(
                ((province.intersection(geom).area, name) for name, province in provinces.items()),
                reverse=True,
            )]
        province = containing[0]
        key = canonical_unit(raw_name)
        if (province, key) in raw_units:
            raise RuntimeError(f'Duplicate ADM2 unit {key} in {province}')
        raw_units[(province, key)] = geom

    if len(raw_units) != 380:
        raise RuntimeError(f'Expected 380 Poland ADM2 units, found {len(raw_units)}')

    used: dict[tuple[str, tuple[str, str]], int] = {}
    buildings = []
    for entry in okregi:
        number = entry['number']
        keys = [('powiat', county) for county in entry['counties']]
        keys += [('miasto', city) for city in entry['cities'] if city not in NON_GEOGRAPHIC_UNITS]
        if entry['number'] in WHOLE_VOIVODESHIPS:
            province = WHOLE_VOIVODESHIPS[entry['number']]
            # Whole-voivodeship entries store an empty county/city list; take
            # all ADM2 units in the named province.
            keys = sorted(key for (prov, key) in raw_units if prov == province)
        else:
            candidate_provinces = {prov for (prov, key) in raw_units if key in keys}
            matches = [prov for prov in candidate_provinces
                       if all((prov, key) in raw_units for key in keys)]
            if len(matches) != 1:
                raise RuntimeError(f'Okręg {number} {entry["name"]}: ambiguous province {matches}')
            province = matches[0]
        geoms = []
        for key in keys:
            if (province, key) not in raw_units:
                raise RuntimeError(f'Okręg {number} {entry["name"]}: missing {province} {key}')
            if (province, key) in used:
                raise RuntimeError(f'Okręg {number}: {key} in {province} already assigned to okręg {used[(province, key)]}')
            used[(province, key)] = number
            geoms.append(raw_units[(province, key)])
        merged = unary_union(geoms)
        if not merged.is_valid:
            merged = merged.buffer(0)
        buildings.append((entry, province, merged))

    unused = sorted(set(raw_units) - set(used))
    if unused:
        raise RuntimeError(f'Unassigned Poland ADM2 units: {unused[:10]}')

    project = build_projection([geom for _, _, geom in buildings])
    districts = []
    groups = []
    for entry, province, geom in buildings:
        projected = shapely_transform(project, geom).simplify(1.1, preserve_topology=True)
        path, label = path_and_label(projected, 1.2)
        number = entry['number']
        name = entry['name']
        district_id = f'okreg-{number}-{slugify(name)}'
        votes = entry['votes2023']
        blocs = normalize_blocs({VOTE_TO_BLOC[key]: value for key, value in votes.items() if key in VOTE_TO_BLOC})
        districts.append({
            'id': district_id,
            'name': name,
            'weight': entry['population'],
            # Region = voivodeship so the Atlas can group okręgi by province.
            'region': province,
            'blocs': blocs,
            'path': path,
            'label': label,
        })
        groups.append({
            'id': district_id,
            'name': name,
            'districtIds': [district_id],
            'seats': entry['seats'],
            'allocation': 'd-hondt',
        })

    return {
        'mapKind': 'admin',
        'modes': ['district-pr', 'national-pr'],
        'thresholds': {'party': 5, 'coalition': 8},
        'presidentialUnit': 'region',
        'presidentialUnitLabels': {'one': 'voivodeship', 'many': 'voivodeships'},
        'source': {
            'source': 'geoBoundaries POL ADM2 (OpenStreetMap / Wambacher, 2017); 41 Sejm okręgi grouped by powiat per the Election Code; PKW 2023 apportionment and results reference',
            'url': 'https://www.geoboundaries.org/api/current/gbOpen/POL/ADM2/',
            'license': 'Open Data Commons Open Database License 1.0 (ODbL)',
            'note': (
                'Okręgi are exact legal unions of powiat-level units listed in Annex 1 of the Polish Election Code; '
                'seat counts and 30 Sep 2022 population weights come from the PKW constituency table, and local bloc '
                'mixes renormalise the five main 15 Oct 2023 Sejm committee vote shares by okręg (minor lists omitted). '
                'Geometry is 2017 OSM/geoBoundaries administrative boundaries, not an official PKW boundary file; '
                'overseas and ship votes assigned to okręg 19 (Warszawa I) are noted but have no separate polygon.'
            ),
        },
        'modeInfo': {
            'district-pr': {
                'label': 'Sejm proportional (D’Hondt)',
                'description': 'Poland’s 460 Sejm seats are elected in 41 multi-member okręgi by the D’Hondt highest-averages method. A nationwide threshold applies: parties need 5% of the vote and coalition lists 8% to win seats. 231 seats form a majority.',
                'summary': '460 seats · 41 okręgi · D’Hondt · 5% / 8% threshold',
            },
        },
        'districts': districts,
        'groups': groups,
    }


def main() -> None:
    data = json.loads(DISTRICTS_PATH.read_text())
    entry = build_entry()
    data['countries']['POLAND'] = entry
    DISTRICT_PATH_TMP = DISTRICTS_PATH.with_suffix('.json.tmp')
    DISTRICT_PATH_TMP.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    DISTRICT_PATH_TMP.replace(DISTRICTS_PATH)
    total_chars = sum(len(district['path']) for district in entry['districts'])
    total_seats = sum(group['seats'] for group in entry['groups'])
    print(f'Updated POLAND: {len(entry["districts"])} districts, {total_seats} seats, {total_chars} path chars')
    assert len(entry['districts']) == 41 and len(entry['groups']) == 41 and total_seats == 460
    assert all(group['districtIds'] == [district['id']] for group, district in zip(entry['groups'], entry['districts']))
    assert all(abs(sum(district['blocs'].values()) - 1) < 1e-9 for district in entry['districts'])


if __name__ == '__main__':
    main()
