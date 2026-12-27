#!/usr/bin/env python3
"""Build the India Lok Sabha entry for src/data/districts.json.

Pipeline
--------
1. Load the cached community 2024 Lok Sabha constituency GeoJSON
   (543 constituency polygons plus 2 non-constituency "Rest of ..." display
   polygons that are ignored) from /tmp/opencode/geo/india/india-pc-2024.geojson,
   downloading it from the India Geodata release if missing.
2. Read scripts/data/india-pc-2024.json: the 543-seat ECI 2024 roster
   (name, reserved category, 2024 elector count) used for accurate display
   names, reserved-seat suffixes and weights.
3. Simplify each constituency polygon with Shapely (topology preserved), project
   longitude/latitude with an equirectangular cylinder at 22.5 N and y = -lat
   (north up, west left) into the shared 1000x700 SVG viewBox, and emit compact
   M...L...Z paths with centroid anchors.
4. Read scripts/data/india-pc-2024-results.json: 2024 ECI Report 33 party votes
   for 542 PCs (Surat was returned unopposed; its last contested 2019 result is
   the documented fallback). Aggregate party votes into documented party
   families, map each family into the five India game blocs with a fixed
   affinity profile, exclude NOTA, and IPF-anchor the electorate-weighted
   national mix to the INDIA bloc weights in public/data/countries.json. These
   are curated game constants derived from real election geography, not
   official bloc membership, census microdata or a polling forecast.
5. Build 36 state/UT metadata groups (28 states + 8 union territories, seats
   summing to 543) and replace ONLY countries.INDIA in src/data/districts.json
   by targeted text splicing, preserving every other country and top-level
   field byte-for-byte. Writes atomically.

Run: python3 scripts/build-india-district-data.py [--refresh]
Dependencies: Python 3.10+, shapely.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import sys
import urllib.request
from collections import OrderedDict
from pathlib import Path
from typing import Any

from shapely.geometry import MultiPolygon, Polygon, shape

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_JSON = ROOT / "src" / "data" / "districts.json"
SNAPSHOT_JSON = ROOT / "scripts" / "data" / "india-pc-2024.json"
RESULTS_JSON = ROOT / "scripts" / "data" / "india-pc-2024-results.json"
COUNTRIES_JSON = ROOT / "public" / "data" / "countries.json"
CACHE_DIR = Path("/tmp/opencode/geo/india")
GEOJSON_CACHE = CACHE_DIR / "india-pc-2024.geojson"
GEOJSON_URL = (
    "https://github.com/yashveeeeeeer/india-geodata/releases/download/"
    "electoral-boundaries-2026-11/india-pc-2024.geojson"
)

WIDTH = 1000.0
HEIGHT = 700.0
PAD = 30.0
MAP_LAT = 22.5
SIMPLIFY_DEG = 0.02
MIN_RING_AREA = 0.002
# Lakshadweep's real polygons are ~1 SVG unit wide at national scale, so its
# single constituency is drawn from the same real geometry in an enlarged
# bottom-left Arabian Sea inset (clear of the mainland west coast).
LAKSHADWEEP_INSET = (70.0, 540.0, 220.0, 650.0)

BLOCS = [
    "hindutva_nationalists",
    "secular_welfarists",
    "regional_identitarians",
    "urban_aspirational",
    "rural_agrarians",
]
BLOC_COUNT = len(BLOCS)

# Party families used only to derive local game-bloc profiles from official
# ECI 2024 constituency party votes. A real party is not a game bloc: each
# family distributes its vote share across the five blocs with the fixed
# profile below. Major parties are placed in the family matching their 2024
# national/regional role and alliance context; minor unrecognised parties and
# independent candidates fall back to the "other" / "independent" families.
PARTY_FAMILIES: dict[str, set[str]] = {
    "bjp": {"BJP"},
    "nda_regional": {
        "TDP", "JnP", "JD(U)", "SHS", "LJPRV", "ADMK", "ADAL", "RLD", "AGP",
        "UPPL", "NDPP", "NPEP", "AJSUP", "HAMS", "SKM", "SAD", "NCP", "JD(S)",
        "NPF", "BDJS", "RLTP", "TMC(M)", "DMDK", "PMK",
    },
    "secular_national": {"INC", "SP", "RJD", "BSP", "NCPSP", "VBA"},
    "left": {"CPI(M)", "CPI", "CPI(ML)(L)", "AIFB", "RSP", "RSPS", "SUCI", "AISF"},
    "india_regional": {
        "AITC", "DMK", "SHSUBT", "JMM", "IUML", "VCK", "MDMK", "AIUDF",
        "KEC", "KEC(M)",
    },
    "other_regional": {
        "YSRCP", "BJD", "BHRS", "NTK", "AIMIM", "JKN", "JKPDP", "ZPM", "MNF",
        "SDF", "UDP", "VOTPP", "SWP", "INLD", "GGP", "SBSP", "SAD(M)",
        "AMMKMNKZ", "BOPF", "ASPKR", "BVA", "CAPS", "RVLTGONP", "RPPRINAT",
    },
    "aap": {"AAAP"},
    "independent": {"IND"},
}
for _family, _parties in PARTY_FAMILIES.items():
    if len(_parties) != len(set(_parties)):
        raise RuntimeError(f"duplicate party code in family {_family}")
_assigned = set().union(*PARTY_FAMILIES.values())
if len(_assigned) != sum(len(_parties) for _parties in PARTY_FAMILIES.values()):
    raise RuntimeError("party code assigned to multiple families")
PARTY_FAMILY = {
    party: family for family, parties in PARTY_FAMILIES.items() for party in parties
}

# Columns: hindutva_nationalists, secular_welfarists, regional_identitarians,
# urban_aspirational, rural_agrarians. Every row sums to 1 so the party-family
# transform preserves total vote weight before IPF.
FAMILY_PROFILES: dict[str, list[float]] = {
    "bjp":               [0.72, 0.02, 0.04, 0.15, 0.07],
    "nda_regional":      [0.38, 0.03, 0.30, 0.12, 0.17],
    "secular_national":  [0.02, 0.58, 0.08, 0.13, 0.19],
    "left":              [0.01, 0.66, 0.07, 0.06, 0.20],
    "india_regional":    [0.03, 0.26, 0.46, 0.10, 0.15],
    "other_regional":    [0.02, 0.21, 0.52, 0.07, 0.18],
    "aap":               [0.02, 0.28, 0.06, 0.48, 0.16],
    "independent":       [0.12, 0.25, 0.38, 0.11, 0.14],
    "other":             [0.20, 0.23, 0.24, 0.13, 0.20],
}
for _family, _profile in FAMILY_PROFILES.items():
    if abs(sum(_profile) - 1.0) > 1e-9:
        raise RuntimeError(f"family profile {_family} does not sum to 1")

IPF_ITERATIONS = 60
PROFILE_DECIMALS = 5

STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
    "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
    "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal",
]
UNION_TERRITORIES = [
    "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
    "Ladakh", "Lakshadweep", "Puducherry",
]

STATE_DISPLAY = {
    "Andaman & Nicobar": "Andaman and Nicobar Islands",
    "Jammu & Kashmir": "Jammu and Kashmir",
}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url} -> {dest}", file=sys.stderr)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    request = urllib.request.Request(url, headers={"User-Agent": "political-playground-india-builder/1.0"})
    with urllib.request.urlopen(request, timeout=180) as response, tmp.open("wb") as out:
        shutil.copyfileobj(response, out)
    tmp.replace(dest)


def load_geojson(refresh: bool) -> dict[str, Any]:
    if refresh or not GEOJSON_CACHE.exists():
        download(GEOJSON_URL, GEOJSON_CACHE)
    document = json.loads(GEOJSON_CACHE.read_text(encoding="utf-8"))
    features = document.get("features")
    if not isinstance(features, list) or not features:
        raise RuntimeError("geometry cache has no features")
    return document


def clean_parts(geometry: Polygon | MultiPolygon) -> list[Polygon]:
    if not geometry.is_valid:
        geometry = geometry.buffer(0)
    if geometry.is_empty:
        return []
    parts = list(geometry.geoms) if isinstance(geometry, MultiPolygon) else [geometry]
    if len(parts) > 1:
        big = [p for p in parts if p.area >= MIN_RING_AREA]
        if big:
            parts = big
        else:
            parts = [max(parts, key=lambda p: p.area)]
    return [p for p in parts if not p.is_empty and p.area > 0]


def load_results() -> tuple[dict[str, Any], dict[tuple[str, int], dict[str, Any]]]:
    document = json.loads(RESULTS_JSON.read_text(encoding="utf-8"))
    rows = document.get("constituencies")
    if not isinstance(rows, list) or len(rows) != 543:
        raise RuntimeError(
            f"expected 543 result rows in {RESULTS_JSON.name}, found "
            f"{len(rows) if isinstance(rows, list) else 'none'}"
        )
    by_key: dict[tuple[str, int], dict[str, Any]] = {}
    for row in rows:
        key = (str(row.get("state", "")), int(row.get("pc", 0)))
        if key in by_key:
            raise RuntimeError(f"duplicate result row for {key}")
        votes = row.get("votes")
        if not isinstance(votes, dict) or not votes:
            raise RuntimeError(f"result row {key} has no party votes")
        cleaned: dict[str, int] = {}
        for party, count in votes.items():
            if not isinstance(party, str) or not party or not isinstance(count, int) or count <= 0:
                raise RuntimeError(f"invalid vote row in {key}: {party!r}={count!r}")
            cleaned[party] = count
        valid = int(row.get("validVotes", 0))
        if valid <= 0 or sum(cleaned.values()) != valid:
            raise RuntimeError(
                f"valid vote mismatch for {key}: sum={sum(cleaned.values())}, validVotes={valid}"
            )
        by_key[key] = {
            "state": key[0],
            "pc": key[1],
            "name": str(row.get("name", "")),
            "validVotes": valid,
            "nota": int(row.get("nota", 0)),
            "votes": cleaned,
            "source": str(row.get("source", "")),
        }
    return document, by_key


def raw_profile(votes: dict[str, int]) -> list[float]:
    """Map official PC party totals to a raw five-bloc profile."""
    family_votes = {family: 0 for family in FAMILY_PROFILES}
    for party, count in votes.items():
        family = PARTY_FAMILY.get(party, "other")
        family_votes[family] += count
    total = sum(family_votes.values())
    if total <= 0:
        raise RuntimeError("constituency has no party votes")
    profile = [0.0] * BLOC_COUNT
    for family, count in family_votes.items():
        if count <= 0:
            continue
        weights = FAMILY_PROFILES[family]
        for index in range(BLOC_COUNT):
            profile[index] += (count / total) * weights[index]
    return profile


def anchor_profiles(
    raw_profiles: dict[tuple[str, int], list[float]],
    roster: list[dict[str, Any]],
) -> dict[tuple[str, int], OrderedDict[str, float]]:
    """IPF-anchor relative local profiles to the country bloc weights."""
    countries = json.loads(COUNTRIES_JSON.read_text(encoding="utf-8"))
    country_blocs = countries.get("INDIA", {}).get("blocs")
    if not isinstance(country_blocs, list):
        raise RuntimeError("public/data/countries.json has no INDIA bloc model")
    target_by_id = {str(bloc["id"]): float(bloc["weight"]) for bloc in country_blocs}
    if set(target_by_id) != set(BLOCS):
        raise RuntimeError(f"unexpected INDIA bloc ids: {sorted(target_by_id)}")
    target = [target_by_id[bloc] for bloc in BLOCS]
    if abs(sum(target) - 1.0) > 1e-9:
        raise RuntimeError(f"INDIA country bloc weights do not sum to 1: {sum(target)}")

    weights = {(row["state"], int(row["pc"])): int(row["electors"]) for row in roster}
    if set(weights) != set(raw_profiles):
        raise RuntimeError("roster and result profile keys differ")
    total_weight = sum(weights.values())
    if total_weight <= 0:
        raise RuntimeError("non-positive total electorate weight")

    profiles = {key: list(vector) for key, vector in raw_profiles.items()}
    for _ in range(IPF_ITERATIONS):
        for index in range(BLOC_COUNT):
            average = sum(weights[key] * profiles[key][index] for key in profiles) / total_weight
            if average <= 0:
                raise RuntimeError(f"degenerate bloc profile for {BLOCS[index]}")
            factor = target[index] / average
            for key in profiles:
                profiles[key][index] *= factor
        for key in profiles:
            row_total = sum(profiles[key])
            if row_total <= 0:
                raise RuntimeError(f"degenerate row total for {key}")
            profiles[key] = [value / row_total for value in profiles[key]]

    anchored: dict[tuple[str, int], OrderedDict[str, float]] = {}
    for key, vector in profiles.items():
        shares = {
            BLOCS[index]: round(max(vector[index], 10 ** -PROFILE_DECIMALS), PROFILE_DECIMALS)
            for index in range(BLOC_COUNT)
        }
        residual = round(1.0 - sum(shares.values()), PROFILE_DECIMALS)
        largest = max(BLOCS, key=lambda bloc: shares[bloc])
        shares[largest] = round(shares[largest] + residual, PROFILE_DECIMALS)
        if any(value <= 0 for value in shares.values()):
            raise RuntimeError(f"non-positive bloc share for {key}: {shares}")
        if abs(sum(shares.values()) - 1.0) > 2 * 10 ** -PROFILE_DECIMALS:
            raise RuntimeError(f"bloc shares do not sum to 1 for {key}: {shares}")
        anchored[key] = OrderedDict((bloc, shares[bloc]) for bloc in BLOCS)

    unique = len({tuple(row.values()) for row in anchored.values()})
    if unique != len(anchored):
        raise RuntimeError(f"duplicate bloc profiles after rounding: {unique}/{len(anchored)} unique")
    return anchored


def transform_path(path: str, scale: float, tx: float, ty: float) -> str:
    """Scale/translate every coordinate in an M/L/Z path."""
    parts = path.split("M")
    out = []
    for part in parts:
        if not part:
            continue
        segments = []
        for segment in part.split("L"):
            tokens = segment.rstrip("Z").split()
            if len(tokens) == 2:
                x = float(tokens[0]) * scale + tx
                y = float(tokens[1]) * scale + ty
                segments.append(f"{x:.1f} {y:.1f}")
            else:
                segments.append(segment.rstrip("Z"))
        out.append("M" + "L".join(segments) + ("Z" if part.endswith("Z") else ""))
    return "".join(out).replace(".0 ", " ").replace(".0L", "L").replace(".0Z", "Z")


def path_bounds(path: str) -> tuple[float, float, float, float]:
    nums = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", path)]
    xs, ys = nums[0::2], nums[1::2]
    return min(xs), min(ys), max(xs), max(ys)


def splice_country(text: str, country: str, value: dict[str, Any]) -> str:
    """Replace or insert countries.<country> in raw JSON text, preserving all else."""
    value_text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    marker = '"countries":{'
    start = text.find(marker)
    if start < 0:
        raise RuntimeError('districts.json has no "countries" object')
    object_start = start + len(marker) - 1
    key_token = json.dumps(country) + ":"
    pos = text.find(key_token, object_start + 1)
    if pos >= 0:
        # Guard against accidental matches outside the countries object by
        # confirming the existing value decodes as a country config.
        value_start = pos + len(key_token)
        decoder = json.JSONDecoder()
        try:
            existing, end = decoder.raw_decode(text, value_start)
        except json.JSONDecodeError as error:
            raise RuntimeError(f"could not decode existing {country} value: {error}") from error
        if not isinstance(existing, dict) or "districts" not in existing:
            raise RuntimeError(f"matched {country} key that is not a district config")
        return text[:value_start] + value_text + text[end:]
    insertion = f"{key_token}{value_text}"
    if text[object_start + 1:object_start + 2] == "}":
        return text[:object_start + 1] + insertion + text[object_start + 1:]
    return text[:object_start + 1] + insertion + "," + text[object_start + 1:]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="re-download the cached geometry")
    args = parser.parse_args()

    geo = load_geojson(args.refresh)
    snapshot = json.loads(SNAPSHOT_JSON.read_text(encoding="utf-8"))
    roster = snapshot["constituencies"]
    if len(roster) != 543:
        raise RuntimeError(f"expected 543 roster rows, found {len(roster)}")
    roster_by_key = {(r["state"], r["pc"]): r for r in roster}
    if len(roster_by_key) != 543:
        raise RuntimeError("duplicate state/pc in roster snapshot")

    _, results_by_key = load_results()
    if set(results_by_key) != set(roster_by_key):
        missing = sorted(set(roster_by_key) - set(results_by_key))[:5]
        extra = sorted(set(results_by_key) - set(roster_by_key))[:5]
        raise RuntimeError(f"result/roster mismatch: missing={missing}, extra={extra}")
    for key, record in roster_by_key.items():
        if results_by_key[key]["name"] != record["name"]:
            raise RuntimeError(
                f"result name mismatch for {key}: {results_by_key[key]['name']!r} "
                f"!= {record['name']!r}"
            )
    raw_profiles = {key: raw_profile(row["votes"]) for key, row in results_by_key.items()}
    blocs_by_key = anchor_profiles(raw_profiles, roster)

    features = []
    seen_keys = set()
    for feature in geo["features"]:
        props = feature.get("properties", {})
        if not props.get("is_constituency"):
            continue
        state = STATE_DISPLAY.get(props["state_ut_name"], props["state_ut_name"])
        pc = int(props["ls_seat_code"])
        key = (state, pc)
        if key in seen_keys:
            raise RuntimeError(f"duplicate geometry for {key}")
        seen_keys.add(key)
        if key not in roster_by_key:
            raise RuntimeError(f"geometry feature {key} not in roster snapshot")
        features.append((state, pc, feature["geometry"]))
    if len(features) != 543 or seen_keys != set(roster_by_key):
        raise RuntimeError(f"geometry/roster mismatch: {len(features)} geometry seats")
    missing = set(roster_by_key) - seen_keys
    if missing:
        raise RuntimeError(f"roster seats missing geometry: {sorted(missing)[:5]}")

    # Simplify and collect raw projected rings first so we can fit once.
    simplified: dict[tuple[str, int], list[Polygon]] = {}
    for state, pc, geometry in features:
        geom = shape(geometry)
        if not geom.is_valid:
            geom = geom.buffer(0)
        geom = geom.simplify(SIMPLIFY_DEG, preserve_topology=True)
        parts = clean_parts(geom)
        if not parts:
            raise RuntimeError(f"empty geometry for {state}/{pc}")
        simplified[(state, pc)] = parts

    cos_lat = math.cos(math.radians(MAP_LAT))

    def project_raw(lon: float, lat: float) -> tuple[float, float]:
        return lon * cos_lat, -lat

    min_x = min_y = math.inf
    max_x = max_y = -math.inf
    for parts in simplified.values():
        for poly in parts:
            for ring in [poly.exterior, *poly.interiors]:
                for lon, lat in ring.coords:
                    x, y = project_raw(lon, lat)
                    min_x, min_y = min(min_x, x), min(min_y, y)
                    max_x, max_y = max(max_x, x), max(max_y, y)
    scale = min((WIDTH - 2 * PAD) / (max_x - min_x), (HEIGHT - 2 * PAD) / (max_y - min_y))
    offset_x = (WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    def project(x: float, y: float) -> tuple[float, float]:
        return x * scale + offset_x, y * scale + offset_y

    def fmt(value: float) -> str:
        text = f"{value:.1f}"
        return text[:-2] if text.endswith(".0") else text

    districts = []
    seen_ids = set()
    for state, pc in sorted(roster_by_key, key=lambda k: (STATES.index(k[0]) if k[0] in STATES else 100 + UNION_TERRITORIES.index(k[0]), k[1])):
        record = roster_by_key[(state, pc)]
        parts = simplified[(state, pc)]
        path_parts = []
        for poly in parts:
            oriented = poly if poly.exterior.is_ccw else Polygon(list(poly.exterior.coords)[::-1])
            # Ensure exterior is CCW and holes are CW for nonzero fill.
            def ring_path(coords, ccw: bool) -> str:
                pts = list(coords)
                if pts and pts[0] == pts[-1]:
                    pts = pts[:-1]
                if pts:
                    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
                               for i in range(len(pts)))
                    is_ccw = area > 0
                    if is_ccw != ccw:
                        pts = pts[::-1]
                projected = [project(*project_raw(lon, lat)) for lon, lat in pts]
                if len(projected) < 3:
                    return ""
                head = f"M{fmt(projected[0][0])} {fmt(projected[0][1])}"
                body = "".join(f"L{fmt(x)} {fmt(y)}" for x, y in projected[1:])
                return head + body + "Z"
            exterior = ring_path(oriented.exterior.coords, True)
            if not exterior:
                continue
            path_parts.append(exterior)
            for interior in poly.interiors:
                hole = ring_path(interior.coords, False)
                if hole and len(interior.coords) >= 4:
                    path_parts.append(hole)
        path = "".join(path_parts)
        if not path.startswith("M"):
            raise RuntimeError(f"no SVG path for {state} pc {pc}")
        anchor_poly = max(parts, key=lambda p: p.area)
        anchor_geom = anchor_poly.representative_point()
        ax, ay = project(*project_raw(anchor_geom.x, anchor_geom.y))
        ax, ay = round(ax, 1), round(ay, 1)
        if not (0 <= ax <= WIDTH and 0 <= ay <= HEIGHT):
            raise RuntimeError(f"anchor outside canvas for {state} pc {pc}: {ax},{ay}")
        plain_name = record["name"]
        display_name = f"{plain_name} ({record['category']})" if record["category"] != "GEN" else plain_name
        district_id = f"{slug(state)}-{slug(plain_name)}"
        if district_id in seen_ids:
            raise RuntimeError(f"duplicate district id {district_id}")
        seen_ids.add(district_id)
        districts.append({
            "id": district_id,
            "name": display_name,
            "weight": int(record["electors"]),
            "nation": "India",
            "region": state,
            "blocs": dict(blocs_by_key[(state, pc)]),
            "path": path,
            "label": [ax, ay],
        })
        if state == "Lakshadweep":
            # Enlarge the real geometry into the bottom-left inset, preserving aspect ratio.
            x0, y0, x1, y1 = LAKSHADWEEP_INSET
            px0, py0, px1, py1 = path_bounds(path)
            scale_in = min((x1 - x0) / (px1 - px0), (y1 - y0) / (py1 - py0))
            tx = x0 + (x1 - x0 - (px1 - px0) * scale_in) / 2 - px0 * scale_in
            ty = y0 + (y1 - y0 - (py1 - py0) * scale_in) / 2 - py0 * scale_in
            districts[-1]["path"] = transform_path(path, scale_in, tx, ty)
            districts[-1]["label"] = [
                round((x0 + x1) / 2, 1),
                round((y0 + y1) / 2, 1),
            ]

    # Build groups from the districts so names and coverage stay exact.
    region_order = STATES + UNION_TERRITORIES
    groups = []
    for region in region_order:
        members = [d["id"] for d in districts if d["region"] == region]
        if not members:
            raise RuntimeError(f"region {region} has no constituencies")
        groups.append({
            "id": slug(region),
            "name": region,
            "districtIds": members,
            "seats": len(members),
        })
    total_seats = sum(group["seats"] for group in groups)
    if total_seats != 543 or len(groups) != 36:
        raise RuntimeError(f"unexpected groups: {len(groups)} groups, {total_seats} seats")

    source = {
        "source": (
            "DataMeet / India Geodata community 2024 Lok Sabha reference; ECI General Election 2024 "
            "statistical reports (electors); ECI 2024 Constituency-wise Detailed Result (Report 33) and "
            "2019 Surat fallback (local bloc profiles)"
        ),
        "url": "https://github.com/yashveeeeeeer/india-geodata/releases/tag/electoral-boundaries-2026-11",
        "license": (
            "CC BY-SA 2.5 India / Unlicense (map); ECI public statistical reports (electors); "
            "Government Open Data License – India (GODL-India) (2024 PC results)"
        ),
        "note": (
            "543 single-member Lok Sabha constituencies under the Delimitation Order 2008 as updated for "
            "Assam (2023), Jammu & Kashmir (2022) and Ladakh (2024). Polygons are community-compiled display "
            "geometry derived from DataMeet's government-scraped simplified boundaries plus later updates; "
            "approximate and not certified for small-area allocation. Two non-constituency 'Rest of J&K' and "
            "'Rest of Ladakh' display-only polygons are excluded. Weights are 2024 ECI elector counts "
            "(total 979,751,847; Surat derived from ECI report 36 minus the report 33 total). Local five-bloc "
            "profiles are derived from official ECI 2024 candidate votes per PC (Report 33; 542 PCs reported; "
            "Surat returned unopposed and uses its last contested 2019 result) aggregated by party code into "
            "documented party families and fixed five-bloc affinity weights, then IPF-anchored to the "
            "countries.json INDIA bloc mix (0.38/0.22/0.20/0.12/0.08). They are curated game constants, not "
            "official bloc membership, census microdata, polling or a forecast. Source snapshot: "
            "scripts/data/india-pc-2024-results.json (GODL-India; "
            "https://www.data.gov.in/resource/constituency-wise-detailed-result-during-2024). "
            "Delimitation Act 2026 (in force 12 December 2026) raises the ceiling to 850 seats only once a "
            "new Delimitation Commission publishes final orders; the 543-seat 2008-order map remains in force "
            "for the next election until then."
        ),
    }
    country = {
        "mapKind": "official",
        "modes": ["district-fptp", "national-pr"],
        "modeInfo": {
            "district-fptp": {
                "label": "Lok Sabha First Past the Post",
                "description": (
                    "543 single-member parliamentary constituencies elect one MP each by first past the post. "
                    "The party or coalition with 272 or more seats can form a government. The 2026 Delimitation "
                    "Act's 850-seat expansion applies only after the new Commission's final orders."
                ),
                "summary": "543 constituencies · 543 seats · 272 for a majority",
            },
        },
        "source": source,
        "districts": districts,
        "groups": groups,
    }

    original = DISTRICTS_JSON.read_text(encoding="utf-8")
    updated = splice_country(original, "INDIA", country)
    parsed = json.loads(updated)
    if "INDIA" not in parsed["countries"] or len(parsed["countries"]["INDIA"]["districts"]) != 543:
        raise RuntimeError("merged districts.json failed sanity check")
    if set(parsed["countries"]) != set(json.loads(original)["countries"]) | {"INDIA"}:
        raise RuntimeError("merge touched unexpected country keys")
    for key in json.loads(original)["countries"]:
        if key != "INDIA" and parsed["countries"][key] != json.loads(original)["countries"][key]:
            raise RuntimeError(f"merge altered {key}")
    tmp = DISTRICTS_JSON.with_suffix(".json.tmp")
    tmp.write_text(updated, encoding="utf-8")
    tmp.replace(DISTRICTS_JSON)

    path_kb = sum(len(d["path"]) for d in districts) / 1024
    elec_total = sum(d["weight"] for d in districts)
    print(f"Wrote INDIA: {len(districts)} constituencies, {len(groups)} state/UT groups, {total_seats} seats")
    print(f"Paths: {path_kb:.1f} KB; weights total {elec_total:,}; regions {len(region_order)}")
    # Print weighted national bloc mix and profile diversity for documentation.
    mix = [0.0] * BLOC_COUNT
    for d in districts:
        for i, bloc in enumerate(BLOCS):
            mix[i] += d["weight"] * d["blocs"][bloc]
    print("Electorate-weighted bloc mix:", ", ".join(f"{BLOCS[i]} {mix[i] / elec_total:.4f}" for i in range(5)))
    unique_profiles = len({tuple(d["blocs"][bloc] for bloc in BLOCS) for d in districts})
    print(f"Unique bloc profiles: {unique_profiles}/{len(districts)}")


if __name__ == "__main__":
    main()
