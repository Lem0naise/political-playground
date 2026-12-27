#!/usr/bin/env python3
"""Build the Singapore SMC/GRC district map for src/data/districts.json.

Sources:
- Official GE2025 electoral division boundaries: Elections Department (ELD),
  "Electoral Boundary 2025 (GEOJSON)" via data.gov.sg
  (dataset d_7ddf956dfc1c59080bf95bba1c58a5d2, Singapore Open Data Licence).
- Seat counts and elector weights: Report of the Electoral Boundaries Review
  Committee 2025 (Cmd 34 of 2025) as accepted by the Government on 11 March
  2025. 33 electoral divisions: 15 SMCs and 18 GRCs (8 x 4-MP, 10 x 5-MP),
  97 elected seats in total. Elector counts are Annex B (as at 1 Feb 2025).
- Local voter-bloc profiles: the previous game-curated 55 planning-area
  profiles are aggregated onto the new divisions by land-area overlap using
  geoBoundaries SGP ADM2 geometry. They are game constants, not fitted to
  GE2025 election results.
- Presidential mode: the President is directly elected in a single nationwide
  plurality round for a six-year term (Constitution Arts 17A, 19, 20;
  Presidential Elections Act 1991). The 33 divisions are reused only as an
  analytical local projection/map layer via presidentialUnit "district" and
  presidentialUnitLabels constituency/constituencies; they are not an
  electoral college and do not elect the President.

The script replaces only countries.SINGAPORE in src/data/districts.json.
"""
import json
import math
import os
import re
import tempfile
import urllib.request
from pathlib import Path

from shapely.geometry import shape

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path("/tmp/opencode/geo")
CACHE.mkdir(parents=True, exist_ok=True)
TARGET = ROOT / "src/data/districts.json"
SNAPSHOT = ROOT / "scripts/data/singapore-planning-area-blocs.json"

ED_DATASET_ID = "d_7ddf956dfc1c59080bf95bba1c58a5d2"
ED_VIEW_URL = f"https://data.gov.sg/datasets/{ED_DATASET_ID}/view"
ED_CACHE = CACHE / "SGP-ED2025.geojson"
ADM2_API = "https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM2/"
ADM2_CACHE = CACHE / "SGP-ADM2.geojson"

# Official GE2025 divisions (EBRC 2025 White Paper, Cmd 34 of 2025).
# name: (seats, kind, electors as at 1 Feb 2025)
SGP_DIVISIONS = {
    # 5-member GRCs (10 x 5 = 50 seats)
    "Aljunied": (5, "5-member GRC", 144032),
    "Ang Mo Kio": (5, "5-member GRC", 161235),
    "East Coast": (5, "5-member GRC", 150691),
    "Jurong East-Bukit Batok": (5, "5-member GRC", 142510),
    "Marine Parade-Braddell Heights": (5, "5-member GRC", 131493),
    "Nee Soon": (5, "5-member GRC", 151634),
    "Sembawang": (5, "5-member GRC", 133919),
    "Tampines": (5, "5-member GRC", 147904),
    "Tanjong Pagar": (5, "5-member GRC", 139688),
    "West Coast-Jurong West": (5, "5-member GRC", 158581),
    # 4-member GRCs (8 x 4 = 32 seats)
    "Bishan-Toa Payoh": (4, "4-member GRC", 98505),
    "Chua Chu Kang": (4, "4-member GRC", 93368),
    "Holland-Bukit Timah": (4, "4-member GRC", 122891),
    "Jalan Besar": (4, "4-member GRC", 106102),
    "Marsiling-Yew Tee": (4, "4-member GRC", 119352),
    "Pasir Ris-Changi": (4, "4-member GRC", 100639),
    "Punggol": (4, "4-member GRC", 123557),
    "Sengkang": (4, "4-member GRC", 126641),
    # SMCs (15 x 1 = 15 seats)
    "Bukit Gombak": (1, "SMC", 26364),
    "Bukit Panjang": (1, "SMC", 33566),
    "Hougang": (1, "SMC", 29433),
    "Jalan Kayu": (1, "SMC", 29565),
    "Jurong Central": (1, "SMC", 29620),
    "Kebun Baru": (1, "SMC", 22223),
    "Marymount": (1, "SMC", 23219),
    "Mountbatten": (1, "SMC", 22754),
    "Pioneer": (1, "SMC", 25166),
    "Potong Pasir": (1, "SMC", 30897),
    "Queenstown": (1, "SMC", 28857),
    "Radin Mas": (1, "SMC", 25497),
    "Sembawang West": (1, "SMC", 24153),
    "Tampines Changkat": (1, "SMC", 23802),
    "Yio Chu Kang": (1, "SMC", 25368),
}

SGP_BLOC_ORDER = [
    "pap_establishment", "pragmatic_opposition", "heartland_conservatives",
    "liberal_intelligentsia", "nationalist_populists",
]

MODE_INFO = {
    "district-block": {
        "label": "SMC & GRC block vote",
        "description": (
            "Singapore's 33 electoral divisions: 15 Single Member Constituencies elect one MP by first past the post, "
            "while 18 Group Representation Constituencies elect 4 or 5 MPs as a team. The winning party in each "
            "division takes every seat there; 49 of 97 seats form a majority."
        ),
        "summary": "33 divisions (15 SMCs, 18 GRCs) · 97 seats",
    },
}

SOURCE = {
    "source": "Elections Department (ELD), Singapore — Electoral Boundary 2025 (GEOJSON) via data.gov.sg",
    "url": ED_VIEW_URL,
    "license": "Singapore Open Data Licence",
    "note": (
        "Official GE2025 electoral division boundaries (33 EDs: 15 SMCs and 18 GRCs). Seat counts and elector "
        "weights follow the Electoral Boundaries Review Committee 2025 report (Cmd 34 of 2025, Annex B, as at "
        "1 Feb 2025). Local bloc profiles are game-curated aggregates of the previous planning-area profiles, "
        "not fitted to election results. Presidential mode reuses the 33 divisions as an analytical local "
        "projection/map layer only: the President is directly elected in a single nationwide plurality round "
        "for a six-year term, and the divisions are not an electoral college."
    ),
}


def fetch_bytes(url, headers=None):
    request = urllib.request.Request(url, headers={"User-Agent": "political-playground-map-builder/1.0", **(headers or {})})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def fetch_ed_geojson():
    if ED_CACHE.exists():
        return json.loads(ED_CACHE.read_text())
    poll = json.loads(fetch_bytes(f"https://api-open.data.gov.sg/v1/public/api/datasets/{ED_DATASET_ID}/poll-download"))
    url = poll["data"]["url"]
    ED_CACHE.write_bytes(fetch_bytes(url))
    return json.loads(ED_CACHE.read_text())


def fetch_adm2_geojson():
    if ADM2_CACHE.exists():
        return json.loads(ADM2_CACHE.read_text())
    meta = json.loads(fetch_bytes(ADM2_API))
    url = meta["simplifiedGeometryGeoJSON"]
    ADM2_CACHE.write_bytes(fetch_bytes(url))
    return json.loads(ADM2_CACHE.read_text())


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def signed_ring_area(points):
    return sum(
        points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1]
        for i in range(len(points))
    ) / 2


def make_transform(features, width=1000, height=700, pad=14):
    xs, ys = [], []
    for feature in features:
        geom = shape(feature["geometry"])
        geoms = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
        for polygon in geoms:
            for x, y in polygon.exterior.coords:
                xs.append(x)
                ys.append(y)
    mid_lat = (min(ys) + max(ys)) / 2
    cos = math.cos(math.radians(mid_lat))

    def project(lon, lat):
        return lon * cos, -lat

    px = [project(x, y) for x, y in zip(xs, ys)]
    min_x, max_x = min(p[0] for p in px), max(p[0] for p in px)
    min_y, max_y = min(p[1] for p in px), max(p[1] for p in px)
    scale = min((width - 2 * pad) / (max_x - min_x), (height - 2 * pad) / (max_y - min_y))
    off_x = (width - (max_x - min_x) * scale) / 2
    off_y = (height - (max_y - min_y) * scale) / 2

    def transform(lon, lat):
        x, y = project(lon, lat)
        return round((x - min_x) * scale + off_x, 1), round((y - min_y) * scale + off_y, 1)

    return transform


def geometry_path_and_label(geometry, transform, min_polygon_area=1e-6):
    simplified = geometry.simplify(0.00025, preserve_topology=True)
    polygons = [simplified] if simplified.geom_type == "Polygon" else list(simplified.geoms)
    rings = []
    kept = []
    for polygon in polygons:
        if polygon.is_empty or polygon.area < min_polygon_area:
            continue
        if polygon.area <= 0:
            continue
        kept.append(polygon)
        outer = [transform(lon, lat) for lon, lat in polygon.exterior.coords]
        if len(outer) < 4:
            continue
        outer_sign = 1 if signed_ring_area(outer) >= 0 else -1
        rings.append(outer)
        for interior in polygon.interiors:
            hole = [transform(lon, lat) for lon, lat in interior.coords]
            if len(hole) < 4:
                continue
            hole_sign = 1 if signed_ring_area(hole) >= 0 else -1
            if hole_sign == outer_sign:
                hole = list(reversed(hole))
            rings.append(hole)
    if not kept:
        kept = [geometry] if geometry.geom_type == "Polygon" else list(geometry.geoms)
        kept = [p for p in kept if not p.is_empty]
        for polygon in kept:
            rings.append([transform(lon, lat) for lon, lat in polygon.exterior.coords])
    # Largest surviving polygon gives a label point that lies inside the division.
    largest = max(kept, key=lambda polygon: polygon.area)
    label_point = largest.representative_point()
    label = transform(label_point.x, label_point.y)
    path = ""
    for ring in rings:
        cleaned = []
        for point in ring:
            if not cleaned or cleaned[-1] != point:
                cleaned.append(point)
        if len(cleaned) > 1 and cleaned[0] == cleaned[-1]:
            cleaned = cleaned[:-1]
        if len(cleaned) < 3:
            continue
        path += "M" + "L".join(f"{x} {y}" for x, y in cleaned) + "Z"
    return path, [label[0], label[1]]


def normalize_blocs(raw):
    total = sum(raw.values())
    if total <= 0:
        raise ValueError("Empty bloc profile")
    ordered = {key: raw.get(key, 0.0) / total for key in SGP_BLOC_ORDER}
    rounded = {key: round(value, 4) for key, value in ordered.items()}
    diff = round(1.0 - sum(rounded.values()), 4)
    if abs(diff) >= 0.0001:
        largest = max(rounded, key=rounded.get)
        rounded[largest] = round(rounded[largest] + diff, 4)
    return rounded


def build_division_blocs(ed_geometries, planning_geometries, snapshot):
    """Aggregate old planning-area bloc profiles by land-area overlap."""
    national = {key: 0.0 for key in SGP_BLOC_ORDER}
    total_weight = sum(entry["weight"] for entry in snapshot.values())
    for entry in snapshot.values():
        for key in SGP_BLOC_ORDER:
            national[key] += entry["blocs"].get(key, 0.0) * entry["weight"] / max(1e-9, total_weight)
    profiles = {}
    for name, geometry in ed_geometries.items():
        acc = {key: 0.0 for key in SGP_BLOC_ORDER}
        total = 0.0
        for area_name, area_geometry in planning_geometries.items():
            if area_geometry.is_empty or area_geometry.area <= 0:
                continue
            overlap = geometry.intersection(area_geometry).area
            if overlap <= 1e-12:
                continue
            entry = snapshot[area_name]
            weight = entry["weight"] * overlap / area_geometry.area
            total += weight
            for key in SGP_BLOC_ORDER:
                acc[key] += entry["blocs"].get(key, 0.0) * weight
        if total <= 0:
            print(f"warning: {name} has no planning-area overlap; using national weighted profile")
            profiles[name] = normalize_blocs(national)
        else:
            profiles[name] = normalize_blocs(acc)
    return profiles


def build_singapore():
    ed_geo = fetch_ed_geojson()
    adm2_geo = fetch_adm2_geojson()
    snapshot = json.loads(SNAPSHOT.read_text())

    features = ed_geo["features"]
    feature_by_name = {feature["properties"]["Name"].title(): feature for feature in features}
    assert len(feature_by_name) == 33, f"expected 33 ED features, found {len(feature_by_name)}"
    missing = sorted(set(SGP_DIVISIONS) - set(feature_by_name))
    extra = sorted(set(feature_by_name) - set(SGP_DIVISIONS))
    assert not missing and not extra, f"ED feature mismatch missing={missing} extra={extra}"

    ed_geometries = {name: shape(feature_by_name[name]["geometry"]) for name in SGP_DIVISIONS}
    planning_geometries = {
        feature["properties"]["shapeName"].title(): shape(feature["geometry"])
        for feature in adm2_geo["features"]
    }
    unmatched = sorted(name for name in snapshot if name not in planning_geometries)
    assert not unmatched, f"planning-area geometry missing for {unmatched}"
    profiles = build_division_blocs(ed_geometries, planning_geometries, snapshot)

    transform = make_transform([{"geometry": feature["geometry"]} for feature in features])
    districts = []
    for name in sorted(SGP_DIVISIONS):
        seats, kind, electors = SGP_DIVISIONS[name]
        feature = feature_by_name[name]
        path, label = geometry_path_and_label(shape(feature["geometry"]), transform)
        assert path.startswith("M") and len(path) > 20, f"{name} produced an empty path"
        district_id = slug(name)
        districts.append({
            "id": district_id,
            "name": name,
            "kind": kind,
            "seats": seats,
            "weight": electors,
            "blocs": profiles[name],
            "path": path,
            "label": label,
        })

    groups = [{
        "id": district["id"],
        "name": district["name"],
        "districtIds": [district["id"]],
        "seats": district["seats"],
    } for district in districts]

    return {
        "mapKind": "official",
        "modes": ["district-block", "national-pr"],
        "presidentialUnit": "district",
        "presidentialUnitLabels": {"one": "constituency", "many": "constituencies"},
        "modeInfo": MODE_INFO,
        "source": SOURCE,
        "districts": districts,
        "groups": groups,
    }


def main():
    singapore = build_singapore()
    assert singapore["modes"] == ["district-block", "national-pr"]
    assert singapore["presidentialUnit"] == "district"
    assert singapore["presidentialUnitLabels"] == {"one": "constituency", "many": "constituencies"}
    assert len(singapore["districts"]) == 33 and len(singapore["groups"]) == 33
    assert all(abs(sum(d["blocs"].values()) - 1) < 1e-9 for d in singapore["districts"])
    existing = json.loads(TARGET.read_text()) if TARGET.exists() else {"version": 1, "countries": {}}
    merged = dict(existing.get("countries", {}))
    merged["SINGAPORE"] = singapore
    out = {"version": existing.get("version", 1), "countries": merged}
    payload = json.dumps(out, separators=(",", ":"), ensure_ascii=False)
    fd, temp_name = tempfile.mkstemp(prefix="districts-", suffix=".json", dir=TARGET.parent)
    try:
        with os.fdopen(fd, "w") as handle:
            handle.write(payload)
        os.replace(temp_name, TARGET)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)
    total_seats = sum(d["seats"] for d in singapore["districts"])
    smcs = sum(1 for d in singapore["districts"] if d["seats"] == 1)
    grcs = len(singapore["districts"]) - smcs
    print(f"Wrote {TARGET} ({TARGET.stat().st_size} bytes)")
    print(f"SINGAPORE: {len(singapore['districts'])} divisions ({smcs} SMCs, {grcs} GRCs), {total_seats} seats")
    print("  seats by size:", ", ".join(f"{s}-seat={sum(1 for d in singapore['districts'] if d['seats'] == s)}" for s in sorted({d['seats'] for d in singapore['districts']})))
    print("  path chars:", sum(len(d["path"]) for d in singapore["districts"]))
    print("  weight total:", sum(d["weight"] for d in singapore["districts"]))


if __name__ == "__main__":
    main()
