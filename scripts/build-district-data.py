#!/usr/bin/env python3
"""One-time builder for the Belgium and Israel entries in src/data/districts.json.

Boundaries are fetched from geoBoundaries (licensed CC BY 4.0 / ODbL / PD as
noted in the output) and simplified into compact SVG paths. Bloc profiles are
curated local distributions used by the simulation; district population
weights approximate real resident populations. Singapore is built separately
from official GE2025 electoral boundaries by build-singapore-district-data.py.
"""
import hashlib
import json
import math
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path("/tmp/opencode/geo")
CACHE.mkdir(parents=True, exist_ok=True)

SOURCES = {
    "BELGIUM": ("BEL", "ADM2", "https://www.geoboundaries.org/api/current/gbOpen/BEL/ADM2/"),
    "ISRAEL": ("ISR", "ADM2", "https://www.geoboundaries.org/api/current/gbOpen/ISR/ADM2/"),
    "SINGAPORE": ("SGP", "ADM2", "https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM2/"),
    "SINGAPORE_REGIONS": ("SGP", "ADM1", "https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM1/"),
}

BELGIUM_BLOCS = {
    "Brussels": (14, 16, {"urban_eco_progressives": .42, "socialist_solidarity_bloc": .28, "walloon_liberal_reformists": .18, "flemish_conservative_autonomists": .08, "radical_flemish_separatists": .04}),
    "Antwerpen": (22, None, {"flemish_conservative_autonomists": .45, "radical_flemish_separatists": .32, "urban_eco_progressives": .13, "socialist_solidarity_bloc": .08, "walloon_liberal_reformists": .02}),
    "Oost-Vlaanderen": (18, None, {"flemish_conservative_autonomists": .42, "radical_flemish_separatists": .25, "urban_eco_progressives": .15, "socialist_solidarity_bloc": .14, "walloon_liberal_reformists": .04}),
    "West-Vlaanderen": (14, None, {"flemish_conservative_autonomists": .48, "radical_flemish_separatists": .27, "urban_eco_progressives": .11, "socialist_solidarity_bloc": .12, "walloon_liberal_reformists": .02}),
    "Vlaams-Brabant": (14, None, {"flemish_conservative_autonomists": .42, "radical_flemish_separatists": .22, "urban_eco_progressives": .20, "socialist_solidarity_bloc": .12, "walloon_liberal_reformists": .04}),
    "Limburg": (10, None, {"flemish_conservative_autonomists": .42, "radical_flemish_separatists": .36, "urban_eco_progressives": .08, "socialist_solidarity_bloc": .12, "walloon_liberal_reformists": .02}),
    "Henegouwen": (16, None, {"socialist_solidarity_bloc": .45, "walloon_liberal_reformists": .30, "urban_eco_progressives": .18, "flemish_conservative_autonomists": .04, "radical_flemish_separatists": .03}),
    "Luik": (13, None, {"socialist_solidarity_bloc": .40, "walloon_liberal_reformists": .28, "urban_eco_progressives": .22, "flemish_conservative_autonomists": .05, "radical_flemish_separatists": .05}),
    "Namen": (6, None, {"socialist_solidarity_bloc": .36, "walloon_liberal_reformists": .35, "urban_eco_progressives": .19, "flemish_conservative_autonomists": .05, "radical_flemish_separatists": .05}),
    "Luxemburg": (4, None, {"walloon_liberal_reformists": .48, "socialist_solidarity_bloc": .27, "urban_eco_progressives": .12, "flemish_conservative_autonomists": .08, "radical_flemish_separatists": .05}),
    "Waals-Brabant": (5, None, {"walloon_liberal_reformists": .42, "urban_eco_progressives": .24, "socialist_solidarity_bloc": .24, "flemish_conservative_autonomists": .05, "radical_flemish_separatists": .05}),
}
BELGIUM_NAMES = {
    "Brussels": "Brussels", "Antwerpen": "Antwerp", "Henegouwen": "Hainaut", "Limburg": "Limburg",
    "Luik": "Liège", "Luxemburg": "Luxembourg", "Namen": "Namur", "Oost-Vlaanderen": "East Flanders",
    "Vlaams-Brabant": "Flemish Brabant", "Waals-Brabant": "Walloon Brabant", "West-Vlaanderen": "West Flanders",
}
BELGIUM_SEATS = {"Brussels": 16, "Antwerp": 24, "East Flanders": 20, "West Flanders": 16, "Flemish Brabant": 15,
                 "Limburg": 12, "Hainaut": 17, "Liège": 14, "Namur": 7, "Luxembourg": 4, "Walloon Brabant": 5}
BELGIUM_MODES = ["district-pr", "national-pr"]
BELGIUM_ALLOCATION = "d-hondt"
BELGIUM_THRESHOLD_PERCENT = 5
BELGIUM_MODE_INFO = {
    "district-pr": {
        "label": "Belgian Chamber proportional (district PR, D’Hondt)",
        "description": (
            "Belgium’s 150-seat Chamber of Representatives is modelled across 11 multi-member districts "
            "(the 10 provinces and Brussels-Capital). Votes are projected locally and seats are allocated "
            "within each district by D’Hondt highest averages, with lists below 5% of valid votes in a "
            "district excluded; 76 seats form a majority. This is a documented game approximation: the "
            "map uses administrative province boundaries and curated seat apportionments rather than the "
            "official electoral constituencies."
        ),
        "summary": "150 seats · 11 districts · D’Hondt · 5% threshold · 76 for a majority",
    },
}

ISRAEL_BLOCS = {
    "Jerusalem": (12, {"haredi_loyalists": .28, "nationalist_security_hawks": .25, "secular_liberal_center": .19, "arab_israeli_civic_bloc": .20, "russian_national_secularists": .08}),
    "Tel Aviv": (14, {"secular_liberal_center": .46, "nationalist_security_hawks": .22, "russian_national_secularists": .15, "arab_israeli_civic_bloc": .12, "haredi_loyalists": .05}),
    "Haifa": (11, {"secular_liberal_center": .30, "russian_national_secularists": .24, "arab_israeli_civic_bloc": .20, "nationalist_security_hawks": .20, "haredi_loyalists": .06}),
    "Akko": (6, {"arab_israeli_civic_bloc": .34, "nationalist_security_hawks": .24, "secular_liberal_center": .20, "russian_national_secularists": .16, "haredi_loyalists": .06}),
    "Yizre'el": (5, {"arab_israeli_civic_bloc": .22, "nationalist_security_hawks": .28, "secular_liberal_center": .22, "russian_national_secularists": .16, "haredi_loyalists": .12}),
    "Kinneret": (5, {"nationalist_security_hawks": .32, "arab_israeli_civic_bloc": .16, "secular_liberal_center": .24, "russian_national_secularists": .14, "haredi_loyalists": .14}),
    "Zefat": (4, {"nationalist_security_hawks": .34, "haredi_loyalists": .22, "arab_israeli_civic_bloc": .16, "secular_liberal_center": .18, "russian_national_secularists": .10}),
    "Golan": (5, {"nationalist_security_hawks": .40, "secular_liberal_center": .22, "russian_national_secularists": .18, "haredi_loyalists": .12, "arab_israeli_civic_bloc": .08}),
    "Hadera": (5, {"nationalist_security_hawks": .30, "arab_israeli_civic_bloc": .22, "secular_liberal_center": .24, "russian_national_secularists": .14, "haredi_loyalists": .10}),
    "HaSharon": (6, {"nationalist_security_hawks": .32, "secular_liberal_center": .30, "russian_national_secularists": .18, "haredi_loyalists": .12, "arab_israeli_civic_bloc": .08}),
    "Petah Tiqwa": (9, {"haredi_loyalists": .20, "nationalist_security_hawks": .28, "secular_liberal_center": .26, "russian_national_secularists": .18, "arab_israeli_civic_bloc": .08}),
    "Ramla": (8, {"nationalist_security_hawks": .28, "secular_liberal_center": .24, "arab_israeli_civic_bloc": .22, "russian_national_secularists": .16, "haredi_loyalists": .10}),
    "Rehovot": (7, {"nationalist_security_hawks": .28, "secular_liberal_center": .28, "russian_national_secularists": .18, "arab_israeli_civic_bloc": .16, "haredi_loyalists": .10}),
    "Ashqelon": (6, {"nationalist_security_hawks": .32, "russian_national_secularists": .20, "secular_liberal_center": .22, "arab_israeli_civic_bloc": .16, "haredi_loyalists": .10}),
    "Be'er Sheva": (11, {"nationalist_security_hawks": .34, "arab_israeli_civic_bloc": .18, "secular_liberal_center": .20, "russian_national_secularists": .18, "haredi_loyalists": .10}),
}
ISRAEL_SEATS_TOTAL = 120
ISRAEL_THRESHOLD_PERCENT = 3.25
ISRAEL_MODE_INFO = {
    "district-pr": {
        "label": "Knesset national list PR",
        "description": "One nationwide 120-seat Knesset election. Parties win seats in proportion to their national vote using the Bader–Ofer/D’Hondt highest-averages method, with a 3.25% threshold and closed party lists; 61 seats form a majority. The 15 districts on the map are a regional vote breakdown, not separate constituencies.",
        "summary": "120 seats · national list across 15 districts · 3.25% threshold",
    },
}

SGP_REGIONS = ["Central", "East", "North", "North-East", "West"]
SGP_REGION_BLOCS = {
    "Central": {"pap_establishment": .36, "pragmatic_opposition": .26, "heartland_conservatives": .10, "liberal_intelligentsia": .20, "nationalist_populists": .08},
    "East": {"pap_establishment": .44, "pragmatic_opposition": .29, "heartland_conservatives": .16, "liberal_intelligentsia": .08, "nationalist_populists": .03},
    "North": {"pap_establishment": .45, "pragmatic_opposition": .27, "heartland_conservatives": .17, "liberal_intelligentsia": .07, "nationalist_populists": .04},
    "North-East": {"pap_establishment": .40, "pragmatic_opposition": .35, "heartland_conservatives": .12, "liberal_intelligentsia": .09, "nationalist_populists": .04},
    "West": {"pap_establishment": .44, "pragmatic_opposition": .26, "heartland_conservatives": .16, "liberal_intelligentsia": .09, "nationalist_populists": .05},
}
SGP_REGION_SEATS = {"Central": 14, "East": 20, "North": 18, "North-East": 17, "West": 24}
SGP_POP = {
    "ANG MO KIO": 160, "BEDOK": 220, "BISHAN": 90, "BOON LAY": 40, "BUKIT BATOK": 160, "BUKIT MERAH": 150,
    "BUKIT PANJANG": 140, "BUKIT TIMAH": 70, "CENTRAL WATER CATCHMENT": 2, "CHANGI": 40, "CHANGI BAY": 2,
    "CHOA CHU KANG": 190, "CLEMENTI": 90, "DOWNTOWN CORE": 30, "GEYLANG": 130, "HOUGANG": 220, "JURONG EAST": 100,
    "JURONG WEST": 250, "KALLANG": 100, "LIM CHU KANG": 2, "MANDAI": 20, "MARINA EAST": 2, "MARINA SOUTH": 2,
    "MARINE PARADE": 60, "MUSEUM": 10, "NEWTON": 30, "NORTH-EASTERN ISLANDS": 2, "NOVENA": 60, "ORCHARD": 20,
    "OUTRAM": 40, "PASIR RIS": 130, "PAYA LEBAR": 50, "PIONEER": 100, "PUNGGOL": 190, "QUEENSTOWN": 100,
    "RIVER VALLEY": 20, "ROCHOR": 40, "SELETAR": 30, "SEMBAWANG": 120, "SENGKANG": 240, "SERANGOON": 130,
    "SIMPANG": 50, "SINGAPORE RIVER": 10, "SOUTHERN ISLANDS": 2, "STRAITS VIEW": 2, "SUNGEI KADUT": 10,
    "TAMPINES": 230, "TANGLIN": 30, "TENGAH": 70, "TOA PAYOH": 120, "TUAS": 30, "WESTERN ISLANDS": 2,
    "WESTERN WATER CATCHMENT": 2, "WOODLANDS": 250, "YISHUN": 220,
}
SGP_OVERRIDES = {
    "HOUGANG": {"pragmatic_opposition": .45, "pap_establishment": .32, "heartland_conservatives": .13, "liberal_intelligentsia": .07, "nationalist_populists": .03},
    "SENGKANG": {"pragmatic_opposition": .42, "pap_establishment": .35, "heartland_conservatives": .11, "liberal_intelligentsia": .09, "nationalist_populists": .03},
    "ALJUNIEDA": {"pragmatic_opposition": .40},
    "GEYLANG": {"pragmatic_opposition": .36, "pap_establishment": .38, "heartland_conservatives": .16, "liberal_intelligentsia": .07, "nationalist_populists": .03},
    "JURONG WEST": {"pragmatic_opposition": .33, "pap_establishment": .38, "heartland_conservatives": .17, "liberal_intelligentsia": .08, "nationalist_populists": .04},
    "BUKIT BATOK": {"pragmatic_opposition": .33, "pap_establishment": .39, "heartland_conservatives": .15, "liberal_intelligentsia": .09, "nationalist_populists": .04},
    "TANGLIN": {"liberal_intelligentsia": .34, "pap_establishment": .30, "pragmatic_opposition": .22, "heartland_conservatives": .06, "nationalist_populists": .08},
    "ORCHARD": {"liberal_intelligentsia": .32, "pap_establishment": .32, "pragmatic_opposition": .22, "heartland_conservatives": .06, "nationalist_populists": .08},
    "BUKIT TIMAH": {"liberal_intelligentsia": .28, "pap_establishment": .36, "pragmatic_opposition": .22, "heartland_conservatives": .08, "nationalist_populists": .06},
    "DOWNTOWN CORE": {"liberal_intelligentsia": .30, "pap_establishment": .34, "pragmatic_opposition": .24, "heartland_conservatives": .05, "nationalist_populists": .07},
}

# Every Singapore planning area needs its own local mix. Region bases alone
# made many estates share identical profiles (and therefore identical vote
# shares and winners), unlike the UK's individually fitted districts. Rather
# than pooling tiny per-district voter samples (too noisy for small planning
# areas), each area starts from its region and shifts towards a local
# housing/age/opposition-lean character, then receives a small deterministic
# per-area variation so no two planning areas share a profile.
SGP_BLOC_ORDER = [
    "pap_establishment", "pragmatic_opposition", "heartland_conservatives",
    "liberal_intelligentsia", "nationalist_populists",
]
SGP_LOCAL_TRAITS = {
    "affluent": {"pap_establishment": -.05, "pragmatic_opposition": -.06, "heartland_conservatives": -.04, "liberal_intelligentsia": .13, "nationalist_populists": .02},
    "mature": {"pap_establishment": -.03, "pragmatic_opposition": .06, "heartland_conservatives": .01, "liberal_intelligentsia": -.03, "nationalist_populists": -.01},
    "newtown": {"pap_establishment": .02, "pragmatic_opposition": -.01, "heartland_conservatives": .04, "liberal_intelligentsia": -.05, "nationalist_populists": 0},
    "industrial": {"pap_establishment": .03, "pragmatic_opposition": -.05, "heartland_conservatives": .03, "liberal_intelligentsia": -.05, "nationalist_populists": .04},
    "coastal": {"pap_establishment": .02, "pragmatic_opposition": -.02, "heartland_conservatives": .04, "liberal_intelligentsia": -.02, "nationalist_populists": -.02},
    "heartland": {"pap_establishment": .04, "pragmatic_opposition": -.06, "heartland_conservatives": .05, "liberal_intelligentsia": -.02, "nationalist_populists": -.01},
    "rural": {"pap_establishment": .04, "pragmatic_opposition": -.04, "heartland_conservatives": .05, "liberal_intelligentsia": -.03, "nationalist_populists": -.02},
}
SGP_LOCAL_CATEGORIES = {
    "ANG MO KIO": "heartland", "BEDOK": "heartland", "BISHAN": "heartland",
    "BOON LAY": "mature", "BUKIT MERAH": "mature", "BUKIT PANJANG": "heartland",
    "CENTRAL WATER CATCHMENT": "rural", "CHANGI": "industrial", "CHANGI BAY": "coastal",
    "CHOA CHU KANG": "heartland", "CLEMENTI": "mature", "JURONG EAST": "mature",
    "KALLANG": "mature", "LIM CHU KANG": "rural", "MANDAI": "rural",
    "MARINA EAST": "coastal", "MARINA SOUTH": "coastal", "MARINE PARADE": "mature",
    "MUSEUM": "affluent", "NEWTON": "affluent", "NORTH-EASTERN ISLANDS": "coastal",
    "NOVENA": "affluent", "OUTRAM": "mature", "PASIR RIS": "heartland",
    "PAYA LEBAR": "mature", "PIONEER": "industrial", "PUNGGOL": "newtown",
    "QUEENSTOWN": "mature", "RIVER VALLEY": "affluent", "ROCHOR": "mature",
    "SELETAR": "coastal", "SEMBAWANG": "heartland", "SERANGOON": "mature",
    "SIMPANG": "rural", "SINGAPORE RIVER": "coastal", "SOUTHERN ISLANDS": "coastal",
    "STRAITS VIEW": "coastal", "SUNGEI KADUT": "industrial", "TAMPINES": "heartland",
    "TENGAH": "newtown", "TOA PAYOH": "mature", "TUAS": "industrial",
    "WESTERN ISLANDS": "rural", "WESTERN WATER CATCHMENT": "rural",
    "WOODLANDS": "heartland", "YISHUN": "heartland",
}


def sgp_local_blocs(raw, region):
    base = SGP_OVERRIDES.get(raw, SGP_REGION_BLOCS[region])
    if raw in SGP_OVERRIDES:
        return normalize_blocs(base)
    trait = SGP_LOCAL_TRAITS[SGP_LOCAL_CATEGORIES.get(raw, "heartland")]
    digest = hashlib.sha256(f"{region}:{raw}".encode("utf-8")).digest()
    noise = [digest[i] / 127.5 - 1 for i in range(len(SGP_BLOC_ORDER))]
    mean = sum(noise) / len(noise)
    blocs = {}
    for i, key in enumerate(SGP_BLOC_ORDER):
        blocs[key] = max(0.01, base.get(key, 0.0) + trait[key] + (noise[i] - mean) * 0.03)
    return normalize_blocs(blocs)


def fetch(iso, level, api_url):
    path = CACHE / f"{iso}-{level}.geojson"
    if path.exists():
        return json.loads(path.read_text())
    meta = json.load(urllib.request.urlopen(api_url))
    url = meta["simplifiedGeometryGeoJSON"]
    print("Fetching", url)
    urllib.request.urlretrieve(url, path)
    return json.loads(path.read_text())


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def project_geometry(features):
    xs, ys = [], []
    for feature in features:
        for ring in iter_rings(feature["geometry"]["coordinates"], feature["geometry"]["type"]):
            for x, y in ring:
                xs.append(x)
                ys.append(y)
    mid_lat = (min(ys) + max(ys)) / 2
    cos = math.cos(math.radians(mid_lat))
    proj = lambda lon, lat: (lon * cos, -lat)
    px = [proj(x, y) for x, y in zip(xs, ys)]
    min_x = min(x for x, _ in px)
    max_x = max(x for x, _ in px)
    min_y = min(y for _, y in px)
    max_y = max(y for _, y in px)
    width, height = 1000, 700
    pad = 14
    scale = min((width - 2 * pad) / (max_x - min_x), (height - 2 * pad) / (max_y - min_y))
    off_x = (width - (max_x - min_x) * scale) / 2
    off_y = (height - (max_y - min_y) * scale) / 2
    transform = lambda lon, lat: (
        round((proj(lon, lat)[0] - min_x) * scale + off_x, 1),
        round((proj(lon, lat)[1] - min_y) * scale + off_y, 1),
    )
    return transform


def iter_rings(coords, kind):
    if kind == "Polygon":
        yield from coords
    elif kind == "MultiPolygon":
        for poly in coords:
            yield from poly


def ring_area(points):
    return abs(sum(points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1]
                   for i in range(len(points)))) / 2


def geometry_to_path_and_label(geometry, transform, min_area):
    rings = []
    for ring in iter_rings(geometry["coordinates"], geometry["type"]):
        pts = [transform(lon, lat) for lon, lat in ring]
        if len(pts) > 3 and ring_area(pts) >= min_area:
            rings.append(pts)
    if not rings:
        rings = [[transform(lon, lat) for lon, lat in next(iter_rings(geometry["coordinates"], geometry["type"]))]]
    largest = max(rings, key=ring_area)
    cx = sum(p[0] for p in largest) / len(largest)
    cy = sum(p[1] for p in largest) / len(largest)
    path = ""
    for pts in rings:
        path += "M" + "L".join(f"{x} {y}" for x, y in pts) + "Z"
    return path, [round(cx, 1), round(cy, 1)]


def point_in_ring(point, ring):
    x, y = point
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def normalize_blocs(blocs):
    total = sum(blocs.values())
    return {k: round(v / total, 4) for k, v in blocs.items()}


def largest_remainder(weights, total):
    raw = {k: weights[k] / sum(weights.values()) * total for k in weights}
    alloc = {k: max(1, int(math.floor(v))) for k, v in raw.items()}
    while sum(alloc.values()) > total:
        k = min((k for k in alloc if alloc[k] > 1), key=lambda k: raw[k] - alloc[k])
        alloc[k] -= 1
    while sum(alloc.values()) < total:
        k = max(raw, key=lambda k: raw[k] - alloc[k])
        alloc[k] += 1
    return alloc


def build_country(key, geojson, region_geojson=None):
    features = geojson["features"]
    transform = project_geometry(features)
    min_area = 2.0
    districts = []
    if key == "BELGIUM":
        for feature in features:
            raw = feature["properties"]["shapeName"]
            name = BELGIUM_NAMES[raw]
            weight, fixed_seats, blocs = BELGIUM_BLOCS[raw]
            path, label = geometry_to_path_and_label(feature["geometry"], transform, min_area)
            region = ("Brussels-Capital Region" if name == "Brussels"
                  else "Flanders" if name in {"Antwerp", "Limburg", "East Flanders", "Flemish Brabant", "West Flanders"}
                  else "Wallonia")
            districts.append({"id": slug(name), "name": name, "nation": "Belgium", "region": region, "weight": weight, "blocs": normalize_blocs(blocs), "path": path, "label": label, "rawName": raw})
        seats = BELGIUM_SEATS
        # Each province/Brussels is a single district-PR group using the
        # Chamber’s D’Hondt highest averages and 5% district threshold.
        groups = [{
            "id": d["id"],
            "name": d["name"],
            "districtIds": [d["id"]],
            "seats": seats[d["name"]],
            "allocation": BELGIUM_ALLOCATION,
            "threshold": BELGIUM_THRESHOLD_PERCENT,
        } for d in districts]
    elif key == "ISRAEL":
        for feature in features:
            raw = feature["properties"]["shapeName"]
            name = raw
            weight, blocs = ISRAEL_BLOCS[raw]
            path, label = geometry_to_path_and_label(feature["geometry"], transform, min_area)
            region = ("Brussels-Capital Region" if name == "Brussels"
                  else "Flanders" if name in {"Antwerp", "Limburg", "East Flanders", "Flemish Brabant", "West Flanders"}
                  else "Wallonia")
            districts.append({"id": slug(name), "name": name, "nation": "Belgium", "region": region, "weight": weight, "blocs": normalize_blocs(blocs), "path": path, "label": label, "rawName": raw})
        # The Knesset is elected from one nationwide 120-seat constituency by
        # closed party-list PR using Bader–Ofer/D'Hondt with a 3.25% threshold.
        # The 15 ADM2 districts are a visual/regional breakdown only and must
        # not be treated as separate seat groups.
        groups = [{
            "id": "israel",
            "name": "Israel",
            "districtIds": [d["id"] for d in districts],
            "seats": ISRAEL_SEATS_TOTAL,
            "allocation": "d-hondt",
            "threshold": ISRAEL_THRESHOLD_PERCENT,
        }]
    else:
        region_transform = transform
        region_features = region_geojson["features"]
        region_polys = {}
        for feature in region_features:
            raw = feature["properties"]["shapeName"].title().replace("Region", "").strip()
            key_name = "North-East" if raw == "North-East" else raw
            polys = []
            for ring in iter_rings(feature["geometry"]["coordinates"], feature["geometry"]["type"]):
                polys.append([region_transform(lon, lat) for lon, lat in ring])
            region_polys[key_name] = polys
        region_centres = {name: (sum(p[0] for p in polys[0]) / len(polys[0]), sum(p[1] for p in polys[0]) / len(polys[0])) for name, polys in region_polys.items()}
        for feature in features:
            raw = feature["properties"]["shapeName"]
            name = raw.title()
            if name.upper() not in SGP_POP and raw not in SGP_POP:
                continue
            weight = SGP_POP.get(raw, 10)
            path, label = geometry_to_path_and_label(feature["geometry"], transform, 0.6)
            region = None
            for rname, polys in region_polys.items():
                if any(point_in_ring(label, ring) for ring in polys):
                    region = rname
                    break
            if region is None:
                region = min(region_centres, key=lambda r: (region_centres[r][0] - label[0]) ** 2 + (region_centres[r][1] - label[1]) ** 2)
            blocs = sgp_local_blocs(raw, region)
            districts.append({"id": slug(name), "name": name, "weight": weight, "region": region, "blocs": normalize_blocs(blocs), "path": path, "label": label, "rawName": raw})
        weights = {r: sum(d["weight"] for d in districts if d["region"] == r) for r in SGP_REGIONS}
        seat_alloc = largest_remainder(weights, 93)
        groups = [{"id": slug(r), "name": r, "districtIds": [d["id"] for d in districts if d["region"] == r], "seats": seat_alloc[r]} for r in SGP_REGIONS]

    for d in districts:
        d.pop("rawName", None)
    config = {"mapKind": "admin", "districts": districts, "groups": groups}
    if key == "BELGIUM":
        config["modes"] = BELGIUM_MODES
        config["modeInfo"] = BELGIUM_MODE_INFO
    if key == "ISRAEL":
        config["modes"] = ["district-pr", "national-pr"]
        config["modeInfo"] = ISRAEL_MODE_INFO
    return config


def main():
    # Singapore is now built from official GE2025 electoral boundaries by
    # build-singapore-district-data.py. This legacy script only regenerates
    # Belgium and Israel and preserves every other country entry, including
    # Singapore, in src/data/districts.json.
    countries = {}
    for key in ["BELGIUM", "ISRAEL"]:
        iso, level, api = SOURCES[key]
        geo = fetch(iso, level, api)
        countries[key] = build_country(key, geo)
    meta_sources = {}
    for key in ["BELGIUM", "ISRAEL"]:
        iso, level = SOURCES[key][:2]
        url = f"https://www.geoboundaries.org/api/current/gbOpen/{iso}/{level}/"
        meta_sources[key] = {"source": "geoBoundaries", "url": url, "license": "See geoBoundaries metadata (CC BY 4.0 / ODbL / CC0 / Public Domain)"}
        if key == "ISRAEL":
            meta_sources[key]["note"] = "ISR ADM2 administrative subdistricts used as a regional breakdown only; the Knesset is elected from one nationwide 120-seat constituency."
        countries[key]["source"] = meta_sources[key]
    out = {"version": 1, "countries": countries}
    target = ROOT / "src/data/districts.json"
    if target.exists():
        # Preserve country maps built by other scripts (e.g. UK, France and Singapore).
        existing = json.loads(target.read_text())
        merged = dict(existing.get("countries", {}))
        merged.update(countries)
        out = {"version": existing.get("version", out["version"]), "countries": merged}
    target.write_text(json.dumps(out, separators=(",", ":")))
    print("Wrote", target, target.stat().st_size, "bytes")
    for key, data in out["countries"].items():
        print(key, len(data["districts"]), "districts", sum(g["seats"] for g in data["groups"]), "seats")


if __name__ == "__main__":
    main()
