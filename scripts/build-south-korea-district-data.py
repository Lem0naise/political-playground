#!/usr/bin/env python3
"""Build the SOUTH KOREA National Assembly entry in src/data/districts.json.

System in force on 26 December 2026 (next National Assembly election in 2028):
300 seats = 254 single-member constituencies (FPTP) + 46 nationwide PR list
seats allocated with the semi-linked formula (50% linkage, no threshold after
the Constitutional Court's 29 January 2026 ruling; no 30-seat cap or separate
parallel tier after the 21st-election addendum expired).

Geometry: OhmyNews 2024_22_elec_map, 254 constituencies dissolved from the
official KOSTAT/VWorld administrative-dong boundaries (MIT repository; cached
under /tmp/opencode/geo/south-korea). This is real constituency geography
derived from administrative-dong boundaries, not an official NEC polygon file,
so mapKind is "admin".

Weights and local bloc profiles: official NEC 22nd National Assembly election
counting CSV (data.go.kr dataset 15025527, KOGL Type 1) gives the 2024
registered electorate per constituency and local party votes. Bloc profiles are
game constants derived from those local vote shares with a documented
party-family-to-bloc heuristic and IPF-anchored so the electorate-weighted
national average matches the country's bloc weights in
public/data/countries.json. They are not survey data.

The builder replaces only countries.SOUTH KOREA and preserves every other
country and top-level field, writing atomically.
"""
from __future__ import annotations

import collections
import csv
import json
import math
import os
import sys
import urllib.request
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.ops import transform as shp_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_JSON = ROOT / "src" / "data" / "districts.json"
COUNTRIES_JSON = ROOT / "public" / "data" / "countries.json"
NAMES_JSON = ROOT / "scripts" / "data" / "south-korea-2024-names.json"
CACHE_DIR = Path("/tmp/opencode/geo/south-korea")
GEOMETRY_CACHE = CACHE_DIR / "south-korea-2024-constituencies-simplify.json"
NEC_CACHE = CACHE_DIR / "nec-2024-counting.csv"

GEOMETRY_URL = "https://raw.githubusercontent.com/OhmyNews/2024_22_elec_map/main/2024_22_Elec_simplify.json"
NEC_DOWNLOAD_URL = (
    "https://www.data.go.kr/cmm/cmm/fileDownload.do"
    "?atchFileId=FILE_000000003172714&fileDetailSn=1"
)

WIDTH = 1000.0
HEIGHT = 700.0
PAD = 38.0
MAP_LAT = 35.8
SIMPLIFY_UNITS = 0.5  # in the 1000x700 SVG space, after projection

WON = 100000000
POP = 5178
SCALE = 10000

COUNTRY = "SOUTH KOREA"

REGION_ORDER = [
    "Seoul", "Busan", "Daegu", "Incheon", "Gwangju", "Daejeon", "Ulsan",
    "Sejong", "Gyeonggi", "Gangwon", "North Chungcheong", "South Chungcheong",
    "North Jeolla", "South Jeolla", "North Gyeongsang", "South Gyeongsang",
    "Jeju",
]

SIDO_TO_REGION = {
    "서울특별시": "Seoul",
    "부산광역시": "Busan",
    "대구광역시": "Daegu",
    "인천광역시": "Incheon",
    "광주광역시": "Gwangju",
    "대전광역시": "Daejeon",
    "울산광역시": "Ulsan",
    "세종특별자치시": "Sejong",
    "경기도": "Gyeonggi",
    "강원특별자치도": "Gangwon",
    "충청북도": "North Chungcheong",
    "충청남도": "South Chungcheong",
    "전북특별자치도": "North Jeolla",
    "전라남도": "South Jeolla",
    "경상북도": "North Gyeongsang",
    "경상남도": "South Gyeongsang",
    "제주특별자치도": "Jeju",
}

BLOC_IDS = [
    "conservative_establishment",
    "liberal_democrats",
    "meritocratic_young_men",
    "progressive_young_women",
    "real_estate_pragmatists",
]

# Party families used only to tilt the curated game bloc profiles from the
# official 2024 constituency vote shares. This is a heuristic, not a claim
# that a real party maps cleanly onto one game bloc.
CONSERVATIVE_PARTIES = {
    "국민의힘", "자유통일당", "우리공화당", "자유민주당", "대한국민당",
    "기독당", "소나무당", "한국국민당",
}
LIBERAL_PARTIES = {"더불어민주당", "새로운미래"}
PROGRESSIVE_PARTIES = {
    "진보당", "녹색정의당", "노동당", "새진보연합", "민중민주당",
    "기후민생당", "가락특권폐지당",
}
# All remaining parties and independents are grouped as pragmatic/other.

# Rows: output game bloc; columns: conservative, liberal, progressive, other.
# Column sums are 1 so the family-to-bloc transform preserves vote totals.
FAMILY_TO_BLOC = [
    [0.80, 0.05, 0.00, 0.15],
    [0.05, 0.70, 0.18, 0.15],
    [0.14, 0.06, 0.02, 0.10],
    [0.00, 0.04, 0.78, 0.05],
    [0.01, 0.15, 0.02, 0.55],
]
IPF_ITERATIONS = 60


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url} -> {dest}")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    with urllib.request.urlopen(req, timeout=120) as response, open(tmp, "wb") as out:
        out.write(response.read())
    tmp.replace(dest)


def ensure_inputs() -> None:
    if not GEOMETRY_CACHE.exists():
        download(GEOMETRY_URL, GEOMETRY_CACHE)
    if not NEC_CACHE.exists():
        download(NEC_DOWNLOAD_URL, NEC_CACHE)


def clean_geometry(geom):
    if not geom.is_valid:
        geom = geom.buffer(0)
    if geom.is_empty:
        raise ValueError("empty geometry")
    if isinstance(geom, Polygon):
        geom = MultiPolygon([geom])
    elif not isinstance(geom, MultiPolygon):
        flat: list[Polygon] = []
        for part in getattr(geom, "geoms", []):
            if isinstance(part, Polygon):
                flat.append(part)
            elif isinstance(part, MultiPolygon):
                flat.extend(part.geoms)
        if not flat:
            raise ValueError("geometry has no polygon parts")
        geom = MultiPolygon(flat)
    return geom


def read_names() -> dict[str, dict]:
    raw = json.loads(NAMES_JSON.read_text(encoding="utf-8"))
    districts = raw.get("districts")
    if not isinstance(districts, list) or len(districts) != 254:
        raise RuntimeError("south-korea-2024-names.json must contain 254 district records")
    by_code = {entry["sgg_code"]: entry for entry in districts}
    if len(by_code) != 254:
        raise RuntimeError("duplicate sgg_code in names snapshot")
    return by_code


def read_nec() -> tuple[list[dict], dict[tuple[str, str], dict]]:
    raw_rows = list(csv.DictReader(NEC_CACHE.open(encoding="cp949")))
    if len(raw_rows) < 100000:
        raise RuntimeError(f"Unexpected NEC counting CSV row count: {len(raw_rows)}")
    order: list[tuple[str, str]] = []
    data: dict[tuple[str, str], dict] = {}
    for row in raw_rows:
        key = (row["시도명"], row["선거구명"])
        if key not in data:
            order.append(key)
            data[key] = {
                "sido": row["시도명"],
                "sgg": row["선거구명"],
                "electors": 0,
                "voters": 0,
                "invalid": 0,
                "valid": 0,
                "parties": collections.Counter(),
            }
        entry = data[key]
        candidate = row["후보자"].strip()
        value = int(row["득표수"].replace(",", "") or 0)
        if candidate == "선거인수":
            entry["electors"] += value
        elif candidate == "투표수":
            entry["voters"] += value
        elif candidate == "무효 투표수":
            entry["invalid"] += value
        elif candidate == "기권자수":
            continue
        else:
            entry["valid"] += value
            entry["parties"][candidate.split()[0]] += value
    if len(order) != 254:
        raise RuntimeError(f"Expected 254 constituencies in NEC CSV, found {len(order)}")
    for key, entry in data.items():
        if entry["electors"] <= 0 or entry["valid"] <= 0:
            raise RuntimeError(f"Missing electorate or votes for {key}")
        if entry["valid"] != entry["voters"] - entry["invalid"]:
            raise RuntimeError(f"Valid vote mismatch for {key}")
    return [data[key] for key in order], data


def build_bloc_profiles(
    districts: list[dict], target: list[float]
) -> dict[tuple[str, str], dict[str, float]]:
    raw: dict[tuple[str, str], list[float]] = {}
    for entry in districts:
        key = (entry["sido"], entry["sgg"])
        valid = entry["valid"]
        parties = entry["parties"]
        conservative = sum(v for p, v in parties.items() if p in CONSERVATIVE_PARTIES) / valid
        liberal = sum(v for p, v in parties.items() if p in LIBERAL_PARTIES) / valid
        progressive = sum(v for p, v in parties.items() if p in PROGRESSIVE_PARTIES) / valid
        other = max(0.0, 1.0 - conservative - liberal - progressive)
        families = [conservative, liberal, progressive, other]
        vec = [
            sum(FAMILY_TO_BLOC[b][f] * families[f] for f in range(4))
            for b in range(len(BLOC_IDS))
        ]
        total = sum(vec)
        raw[key] = [value / total for value in vec]

    # Iterative proportional fitting keeps each district's local tilt while
    # anchoring the electorate-weighted national average to the country bloc
    # weights defined in public/data/countries.json.
    weights = {(entry["sido"], entry["sgg"]): entry["electors"] for entry in districts}
    weight_total = sum(weights.values())
    profiles = {key: list(vec) for key, vec in raw.items()}
    for _ in range(IPF_ITERATIONS):
        for b in range(len(BLOC_IDS)):
            average = sum(weights[key] * profiles[key][b] for key in profiles) / weight_total
            if average <= 0:
                raise RuntimeError(f"Degenerate bloc profile for {BLOC_IDS[b]}")
            factor = target[b] / average
            for key in profiles:
                profiles[key][b] *= factor
        for key in profiles:
            total = sum(profiles[key])
            profiles[key] = [value / total for value in profiles[key]]

    rounded: dict[tuple[str, str], dict[str, float]] = {}
    for key, vec in profiles.items():
        shares = {BLOC_IDS[b]: round(vec[b], 4) for b in range(len(BLOC_IDS))}
        for bloc in BLOC_IDS:
            if shares[bloc] <= 0:
                shares[bloc] = 0.0001
        diff = round(1.0 - sum(shares.values()), 4)
        largest = max(shares, key=shares.get)
        shares[largest] = round(shares[largest] + diff, 4)
        if abs(sum(shares.values()) - 1.0) > 0.0002:
            raise RuntimeError(f"Rounded bloc shares do not sum to 1 for {key}: {shares}")
        rounded[key] = shares
    return rounded


def main() -> None:
    ensure_inputs()
    names = read_names()
    districts_nec, nec_by_key = read_nec()

    countries = json.loads(COUNTRIES_JSON.read_text(encoding="utf-8"))
    country_blocs = countries[COUNTRY]["blocs"]
    target_by_id = {bloc["id"]: float(bloc["weight"]) for bloc in country_blocs}
    if set(target_by_id) != set(BLOC_IDS):
        raise RuntimeError(f"Unexpected SOUTH KOREA bloc ids: {sorted(target_by_id)}")
    target = [target_by_id[bloc_id] for bloc_id in BLOC_IDS]

    geo = json.loads(GEOMETRY_CACHE.read_text(encoding="utf-8"))
    features = geo.get("features") or []
    if len(features) != 254:
        raise RuntimeError(f"Expected 254 constituency features, found {len(features)}")
    feature_by_code: dict[str, dict] = {}
    for feature in features:
        props = feature.get("properties") or {}
        code = str(props.get("SGG_Code") or "")
        if not code or code in feature_by_code:
            raise RuntimeError(f"Missing or duplicate SGG_Code {code!r}")
        if code not in names:
            raise RuntimeError(f"Geometry code {code} is not in the names snapshot")
        feature_by_code[code] = feature
    if set(feature_by_code) != set(names):
        raise RuntimeError("Geometry and names snapshot code sets differ")

    profiles = build_bloc_profiles(districts_nec, target)

    cos_lat = math.cos(math.radians(MAP_LAT))
    projected_geoms = []
    codes_in_order = []
    for entry in districts_nec:
        key = (entry["sido"], entry["sgg"])
        # Join NEC names to snapshot (exact Korean names) to recover SGG_Code.
        matches = [
            code
            for code, meta in names.items()
            if meta["sido_ko"] == entry["sido"] and meta["sgg_ko"] == entry["sgg"]
        ]
        if len(matches) != 1:
            raise RuntimeError(f"Could not match NEC district {key} to a unique code")
        code = matches[0]
        feature = feature_by_code[code]
        geom = clean_geometry(shape(feature["geometry"]))
        projected = shp_transform(lambda x, y, z=None: (x * cos_lat, -y), geom)
        projected_geoms.append(projected)
        codes_in_order.append(code)

    bounds = [g.bounds for g in projected_geoms]
    min_x = min(b[0] for b in bounds)
    max_x = max(b[2] for b in bounds)
    min_y = min(b[1] for b in bounds)
    max_y = max(b[3] for b in bounds)
    scale = min((WIDTH - 2 * PAD) / (max_x - min_x), (HEIGHT - 2 * PAD) / (max_y - min_y))
    offset_x = (WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    districts = []
    total_chars = 0
    total_weight = 0
    for entry, code, projected in zip(districts_nec, codes_in_order, projected_geoms):
        meta = names[code]
        region = SIDO_TO_REGION[entry["sido"]]
        if region != meta["region_en"]:
            raise RuntimeError(f"Region mismatch for {code}")
        mapped = shp_transform(
            lambda x, y, z=None: (x * scale + offset_x, y * scale + offset_y),
            projected,
        )
        simplified = mapped.simplify(SIMPLIFY_UNITS, preserve_topology=True)
        if simplified.is_empty:
            simplified = mapped
        simplified = clean_geometry(simplified)
        parts: list[str] = []
        for poly in simplified.geoms:
            rings = [poly.exterior, *poly.interiors]
            for ring in rings:
                coords = list(ring.coords)
                if len(coords) < 4:
                    continue
                points = [f"{x:.1f} {y:.1f}" for x, y in coords[:-1]]
                parts.append("M" + "L".join(points) + "Z")
        path = "".join(parts)
        if not path:
            raise RuntimeError(f"Empty path for {code} {meta['name']}")
        total_chars += len(path)
        anchor_geom = max(simplified.geoms, key=lambda p: p.area)
        anchor = anchor_geom.representative_point()
        if not (0 <= anchor.x <= WIDTH and 0 <= anchor.y <= HEIGHT):
            raise RuntimeError(f"Anchor outside canvas for {code}: {anchor}")
        blocs = profiles[(entry["sido"], entry["sgg"])]
        weight = int(entry["electors"])
        total_weight += weight
        districts.append({
            "id": f"kr-{code}",
            "name": meta["name"],
            "weight": weight,
            "nation": "South Korea",
            "region": region,
            "blocs": blocs,
            "path": path,
            "label": [round(anchor.x, 1), round(anchor.y, 1)],
        })

    if len(districts) != 254:
        raise RuntimeError(f"Expected 254 districts, built {len(districts)}")
    if total_weight != 44245552:
        raise RuntimeError(f"Unexpected 2024 electorate total: {total_weight}")
    if len({d["id"] for d in districts}) != 254 or len({d["name"] for d in districts}) != 254:
        raise RuntimeError("District ids and display names must be unique")
    region_counts = collections.Counter(d["region"] for d in districts)
    expected_counts = {
        "Seoul": 48, "Busan": 18, "Daegu": 12, "Incheon": 14, "Gwangju": 8,
        "Daejeon": 7, "Ulsan": 6, "Sejong": 2, "Gyeonggi": 60, "Gangwon": 8,
        "North Chungcheong": 8, "South Chungcheong": 11, "North Jeolla": 10,
        "South Jeolla": 10, "North Gyeongsang": 13, "South Gyeongsang": 16,
        "Jeju": 3,
    }
    if dict(region_counts) != expected_counts:
        raise RuntimeError(f"Unexpected region counts: {dict(region_counts)}")

    groups = [{
        "id": "national-pr",
        "name": "National PR list",
        "districtIds": [district["id"] for district in districts],
        "seats": 46,
    }]

    entry = {
        "mapKind": "admin",
        "modes": ["semi-linked-mixed", "national-pr"],
        "modeInfo": {
            "semi-linked-mixed": {
                "label": "National Assembly semi-linked PR",
                "description": "Single-member constituencies elect 254 MPs by first past the post, while a separate party-list ballot allocates 46 proportional seats nationwide with 50% linkage to constituency-seat deficits. The one-off 30-seat cap and separate 17-seat parallel tier used only in 2020 expired; no statutory 3% or 5-seat PR barrier is in force after the Constitutional Court struck it down on 29 January 2026, and 151 seats form a majority.",
                "summary": "300 seats · 254 constituency FPTP + 46 national PR list · 50% linkage",
            },
        },
        "semiLinked": {
            "totalSeats": 300,
            "prSeats": 46,
            "linkagePercent": 50,
        },
        # Presidential mode: single nationwide plurality round projected onto
        # the 17 province/metropolitan groupings for the map/reveal display.
        "presidentialUnit": "region",
        "presidentialUnitLabels": {"one": "region", "many": "regions"},
        "source": {
            "source": "OhmyNews 2024_22_elec_map (254 constituencies dissolved from KOSTAT/VWorld administrative-dong boundaries); NEC 22nd National Assembly election counting results (data.go.kr 15025527) for 2024 electorate and local vote shares; English names adapted from Wikipedia",
            "url": "https://github.com/OhmyNews/2024_22_elec_map",
            "license": "MIT (OhmyNews geometry, derived from KOSTAT/VWorld administrative-dong boundaries); NEC public data KOGL Type 1 (attribution); English names CC BY-SA 4.0 (Wikipedia)",
            "mapNote": "Real 254-constituency geography used in the 2024 election, dissolved from KOSTAT/VWorld administrative-dong boundaries (not an official NEC polygon file) and simplified for the game; see docs/maps/south-korea.md.",
            "note": "Current as of 26 Dec 2026: 300 seats = 254 constituency FPTP seats (2024 boundaries; the 2028 Constituency Boundary Commission launched 9 Nov 2026 and has not reported) + 46 nationwide PR seats under the semi-linked formula (50% linkage, no 30-seat cap or separate parallel tier since 2024; 3% / 5-constituency-win threshold clauses struck down 29 Jan 2026, no replacement law identified). Geometry is real 254-constituency boundaries dissolved from administrative-dong boundaries (mapKind admin, not an NEC official polygon file). Local bloc profiles are curated game constants derived from official 2024 NEC district vote shares via a party-family-to-bloc heuristic and IPF-anchored to countries.json weights, not survey data.",
        },
        "districts": districts,
        "groups": groups,
    }

    existing = json.loads(DISTRICTS_JSON.read_text(encoding="utf-8"))
    existing.setdefault("countries", {})[COUNTRY] = entry
    tmp = DISTRICTS_JSON.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(tmp, DISTRICTS_JSON)
    print(f"Wrote {COUNTRY}: {len(districts)} constituencies, {len(groups)} national PR group, 300 seats")
    print(f"Geometry path chars: {total_chars}; 2024 electorate total: {total_weight:,}")
    print("Regions:", ", ".join(f"{name} {region_counts[name]}" for name in REGION_ORDER))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # pragma: no cover - CLI failure surface
        print(f"South Korea district build failed: {exc}", file=sys.stderr)
        raise
