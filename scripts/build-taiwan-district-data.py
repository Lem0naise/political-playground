#!/usr/bin/env python3
"""Build the TAIWAN entry in src/data/districts.json.

Sources:
- Geometry: dkaoster/taiwan-atlas `districts-10t.json` (MIT), a TopoJSON
  dissolve of the Ministry of the Interior village boundaries (data.gov.tw
  datasets 7438/7441/7442) using the CEC 2020 constituency composition.
  Cached under /tmp/opencode/geo/taiwan/ (not committed).
- 2024 constituency valid votes, candidate party shares and county party-list
  shares: scripts/data/taiwan-2024-legislative.json, aggregated from CEC
  open data via taiwanvotes.tw (OGDL v1 / CC BY 4.0).

Only `countries.TAIWAN` is replaced; every other country and top-level field
in src/data/districts.json is preserved byte-for-byte via json round-trip.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import sys
import urllib.request
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_JSON = ROOT / "src" / "data" / "districts.json"
COUNTRIES_JSON = ROOT / "public" / "data" / "countries.json"
STATS_JSON = ROOT / "scripts" / "data" / "taiwan-2024-legislative.json"
CACHE_DIR = Path("/tmp/opencode/geo/taiwan")
TOPO_CACHE = CACHE_DIR / "taiwan-atlas-districts-10t.json"
TOPO_URL = "https://cdn.jsdelivr.net/npm/taiwan-atlas@2021.9.20/districts-10t.json"

# Official 22 counties/cities (household registration codes used by the atlas).
COUNTIES = {
    "63000": ("臺北市", "Taipei City", "taipei"),
    "65000": ("新北市", "New Taipei City", "new-taipei"),
    "68000": ("桃園市", "Taoyuan City", "taoyuan"),
    "66000": ("臺中市", "Taichung City", "taichung"),
    "67000": ("臺南市", "Tainan City", "tainan"),
    "64000": ("高雄市", "Kaohsiung City", "kaohsiung"),
    "10017": ("基隆市", "Keelung City", "keelung"),
    "10018": ("新竹市", "Hsinchu City", "hsinchu-city"),
    "10020": ("嘉義市", "Chiayi City", "chiayi-city"),
    "10004": ("新竹縣", "Hsinchu County", "hsinchu-county"),
    "10005": ("苗栗縣", "Miaoli County", "miaoli"),
    "10007": ("彰化縣", "Changhua County", "changhua"),
    "10008": ("南投縣", "Nantou County", "nantou"),
    "10009": ("雲林縣", "Yunlin County", "yunlin"),
    "10010": ("嘉義縣", "Chiayi County", "chiayi-county"),
    "10013": ("屏東縣", "Pingtung County", "pingtung"),
    "10002": ("宜蘭縣", "Yilan County", "yilan"),
    "10015": ("花蓮縣", "Hualien County", "hualien"),
    "10014": ("臺東縣", "Taitung County", "taitung"),
    "10016": ("澎湖縣", "Penghu County", "penghu"),
    "09020": ("金門縣", "Kinmen County", "kinmen"),
    "09007": ("連江縣", "Lienchiang County", "lienchiang"),
}

INSET_COUNTIES = {"09020", "09007"}
INDIGENOUS = [
    {
        "key": "plains",
        "id": "tw-plains-indigenous",
        "name": "Plains indigenous",
        "kind": "3-seat SNTV · plains indigenous",
        "statsKey": "plains",
        # Non-geographic: anchored to a county/city only for the presidential
        # map/reveal (not a legal constituency location, and not used by the
        # Legislative Yuan Atlas region aggregates).
        "mapRegion": "Hualien County",
    },
    {
        "key": "mountain",
        "id": "tw-mountain-indigenous",
        "name": "Mountain indigenous",
        "kind": "3-seat SNTV · mountain indigenous",
        "statsKey": "mountain",
        "mapRegion": "Taitung County",
    },
]

BLOC_ORDER = [
    "pan_green_sovereigntists",
    "pan_blue_traditionalists",
    "pragmatic_youth",
    "deep_green_radicals",
    "local_patronage_factions",
]

# Layout in the 1000 x 700 viewBox.
MAIN_BOX = (10.0, 24.0, 690.0, 676.0)   # x0, y0, x1, y1
MAIN_PAD = 18.0
KINMEN_BOX = (650.0, 26.0, 986.0, 150.0)
LIENCHIANG_BOX = (650.0, 164.0, 986.0, 288.0)
PLAINS_BOX = (650.0, 306.0, 986.0, 478.0)
MOUNTAIN_BOX = (650.0, 496.0, 986.0, 668.0)
INSET_PAD = 10.0

MAIN_SIMPLIFY = 0.0012
INSET_SIMPLIFY = 0.0005
NATION_SIMPLIFY = 0.012
COS_LAT = math.cos(math.radians(24.0))


def fail(message: str) -> None:
    print(f"build-taiwan-district-data: {message}", file=sys.stderr)
    raise SystemExit(1)


def ensure_topology() -> dict:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not TOPO_CACHE.exists():
        print(f"Downloading {TOPO_URL}")
        req = urllib.request.Request(TOPO_URL, headers={"User-Agent": "Mozilla/5.0 political-playground"})
        data = urllib.request.urlopen(req, timeout=120).read()
        TOPO_CACHE.write_bytes(data)
    return json.loads(TOPO_CACHE.read_text(encoding="utf-8"))


def decode_topology(topo: dict) -> dict[str, object]:
    tr = topo["transform"]
    sx, sy = tr["scale"]
    tx, ty = tr["translate"]
    arcs: list[list[tuple[float, float]]] = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(indices: list[int]) -> list[tuple[float, float]]:
        pts: list[tuple[float, float]] = []
        for index in indices:
            pts_part = arcs[index] if index >= 0 else list(reversed(arcs[~index]))
            if pts and pts[-1] == pts_part[0]:
                pts.extend(pts_part[1:])
            else:
                pts.extend(pts_part)
        return pts

    def geom(feature: dict):
        if feature["type"] == "Polygon":
            rings = feature["arcs"]
            return Polygon(ring(rings[0]), [ring(r) for r in rings[1:]])
        if feature["type"] == "MultiPolygon":
            return MultiPolygon([
                Polygon(ring(poly[0]), [ring(r) for r in poly[1:]])
                for poly in feature["arcs"]
            ])
        raise ValueError(f"unsupported geometry {feature['type']}")

    districts: dict[str, tuple[dict, object]] = {}
    unmapped: list[tuple[dict, object]] = []
    for feature in topo["objects"]["districts"]["geometries"]:
        props = feature.get("properties", {})
        code = props.get("DISTRICTCODE")
        gm = geom(feature)
        if not gm.is_valid:
            gm = gm.buffer(0)
        if code:
            districts[code] = (props, gm)
        else:
            unmapped.append((props, gm))

    # One village (中壢區自強里, VILLCODE 68000020009) post-dates the atlas
    # mapping. CEC's official 2024 district ranges list it in Taoyuan City 6
    # (中壢區自強里), so merge that village polygon into 68000-6.
    for props, gm in unmapped:
        if props.get("TOWNCODE") == "68000020" and props.get("VILLCODE") == "68000020009":
            old_props, old_gm = districts["68000-6"]
            merged = unary_union([old_gm, gm])
            if not merged.is_valid:
                merged = merged.buffer(0)
            districts["68000-6"] = (old_props, merged)
        else:
            fail(f"unmapped district geometry {props.get('COUNTYNAME')} {props.get('TOWNNAME')} {props.get('VILLNAME')}")

    nation_feature = topo["objects"]["nation"]["geometries"][0]
    nation = geom(nation_feature)
    return {"districts": districts, "nation": nation}


def simplify(gm, tolerance: float):
    out = gm.simplify(tolerance, preserve_topology=True)
    if out.is_empty:
        return gm
    if not out.is_valid:
        out = out.buffer(0)
    return out


def iter_polygons(gm):
    if isinstance(gm, Polygon):
        if not gm.is_empty:
            yield gm
    elif isinstance(gm, MultiPolygon):
        for poly in gm.geoms:
            if not poly.is_empty:
                yield poly
    elif hasattr(gm, "geoms"):
        for sub in gm.geoms:
            yield from iter_polygons(sub)


def project_group(geoms, box, pad):
    """Fit geometries (lon/lat) into box with an equirectangular projection;
    north is up (lat increases upward, SVG y grows downward)."""
    x0, y0, x1, y1 = box
    proj = []
    for gm in geoms:
        polys = []
        for poly in iter_polygons(gm):
            ext = [(lon * COS_LAT, lat) for lon, lat in poly.exterior.coords]
            holes = [[(lon * COS_LAT, lat) for lon, lat in ring.coords] for ring in poly.interiors]
            polys.append((ext, holes))
        proj.append(polys)
    xs = [pt[0] for polys in proj for ext, _ in polys for pt in ext]
    ys = [pt[1] for polys in proj for ext, _ in polys for pt in ext]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    avail_w = max(1.0, (x1 - x0) - 2 * pad)
    avail_h = max(1.0, (y1 - y0) - 2 * pad)
    scale = min(avail_w / max(1e-9, max_x - min_x), avail_h / max(1e-9, max_y - min_y))
    draw_w = (max_x - min_x) * scale
    draw_h = (max_y - min_y) * scale
    off_x = x0 + pad + (avail_w - draw_w) / 2
    off_y = y0 + pad + (avail_h - draw_h) / 2

    def point(lon: float, lat: float):
        return (
            off_x + (lon * COS_LAT - min_x) * scale,
            off_y + (max_y - lat) * scale,
        )

    return point, scale


def ring_to_path(coords) -> str:
    pts = [f"{x:.1f} {y:.1f}" for x, y in coords]
    if len(pts) < 3:
        return ""
    return "M" + "L".join(pts) + "Z"


def geom_to_path(gm, point_fn, min_area: float = 0.0) -> str:
    parts: list[str] = []
    for poly in iter_polygons(gm):
        oriented = orient(poly, sign=1.0)
        ext = [point_fn(lon, lat) for lon, lat in oriented.exterior.coords]
        if len(ext) < 4:
            continue
        # Drop degenerate slivers in projected space.
        area = 0.0
        for i in range(len(ext) - 1):
            area += ext[i][0] * ext[i + 1][1] - ext[i + 1][0] * ext[i][1]
        if abs(area) / 2 < min_area:
            continue
        ring_path = ring_to_path(ext)
        hole_paths = []
        for interior in oriented.interiors:
            hole = [point_fn(lon, lat) for lon, lat in interior.coords]
            hole_path = ring_to_path(hole)
            if hole_path:
                hole_paths.append(hole_path)
        if ring_path:
            parts.append(ring_path + "".join(hole_paths))
    return "".join(parts)


def largest_polygon_label(gm, point_fn):
    polys = list(iter_polygons(gm))
    if not polys:
        return (0.0, 0.0)
    largest = max(polys, key=lambda p: p.area)
    rp = largest.representative_point()
    return point_fn(rp.x, rp.y)


def normalize(values: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, v) for v in values.values())
    if total <= 0:
        return {k: 1.0 / len(values) for k in values}
    return {k: max(0.0, v) / total for k, v in values.items()}


def raw_blocs(stats: dict, national: dict[str, float]) -> dict[str, float]:
    total = max(1, stats["total"])
    dpp = stats["dpp"] / total
    kmt = stats["kmt"] / total
    tpp = stats["tpp"] / total
    other = stats["other"] / total
    raw = {
        "pan_green_sovereigntists": dpp,
        "pan_blue_traditionalists": kmt,
        "pragmatic_youth": tpp + 0.15 * other,
        "deep_green_radicals": 0.12 * dpp + 0.22 * other,
        "local_patronage_factions": 0.63 * other + 0.10 * kmt,
    }
    norm = normalize(raw)
    # Blend with the country's national bloc profile so no district hits zero
    # and every profile stays anchored to the shipped TAIWAN country model.
    return normalize({k: 0.55 * norm[k] + 0.45 * national[k] for k in BLOC_ORDER})


def build_profiles(regional_stats, indigenous_stats, county_party_list, national_weights):
    raw_profiles: dict[str, dict[str, float]] = {}
    for key, stats in regional_stats.items():
        county_zh = stats["county"]
        pl = county_party_list[county_zh]
        raw = raw_blocs(pl, national_weights)
        loc = raw_blocs(stats, national_weights)
        # Local candidate result tilt: 55% county party-list geography + 45%
        # the district's own 2024 candidate vote mix (independents/third
        # parties show up as youth/local faction strength).
        profile = normalize({k: 0.55 * raw[k] + 0.45 * loc[k] for k in BLOC_ORDER})
        raw_profiles[key] = profile
    for key, stats in indigenous_stats.items():
        raw_profiles[f"indigenous|{key}"] = raw_blocs(stats, national_weights)

    # Iterative proportional fitting so that the vote-weighted national average
    # of the district profiles matches the country's shipped bloc weights.
    weights = {}
    for key, stats in regional_stats.items():
        weights[key] = float(stats["total"])
    for key, stats in indigenous_stats.items():
        weights[f"indigenous|{key}"] = float(stats["total"])
    total_w = sum(weights.values())
    profiles = {k: dict(v) for k, v in raw_profiles.items()}
    for _ in range(40):
        mean = {b: 0.0 for b in BLOC_ORDER}
        for key, profile in profiles.items():
            w = weights[key] / total_w
            for b in BLOC_ORDER:
                mean[b] += w * profile[b]
        for key, profile in profiles.items():
            scaled = normalize({
                b: profile[b] * (national_weights[b] / max(1e-9, mean[b])) ** 0.6
                for b in BLOC_ORDER
            })
            profiles[key] = scaled
    # Round to 4 decimals, keeping all values positive and summing to 1.
    rounded = {}
    for key, profile in profiles.items():
        vals = {b: max(0.0001, round(profile[b], 4)) for b in BLOC_ORDER}
        diff = round(1.0 - sum(vals.values()), 4)
        largest = max(BLOC_ORDER, key=lambda b: vals[b])
        vals[largest] = round(vals[largest] + diff, 4)
        rounded[key] = vals
    final_mean = {b: 0.0 for b in BLOC_ORDER}
    for key, profile in rounded.items():
        w = weights[key] / total_w
        for b in BLOC_ORDER:
            final_mean[b] += w * profile[b]
    print("Weighted national bloc mix:", {b: round(final_mean[b], 4) for b in BLOC_ORDER})
    return rounded


def build_modes():
    return ["national-pr", "parallel-mixed"]


def build_config(topo, stats):
    decoded = decode_topology(topo)
    district_geoms = decoded["districts"]
    nation = simplify(decoded["nation"], NATION_SIMPLIFY)

    # Count districts per county from geometry and cross-check the 2024 data.
    by_county: dict[str, list[tuple[int, str, object]]] = {}
    for code, (props, gm) in district_geoms.items():
        county_code, _, number = code.partition("-")
        if county_code not in COUNTIES:
            fail(f"unknown county code {county_code}")
        by_county.setdefault(county_code, []).append((int(number), code, gm))

    expected_counts = {}
    for entry in stats["regional"].values():
        expected_counts[entry["county"]] = expected_counts.get(entry["county"], 0) + 1
    for county_code, items in by_county.items():
        zh = COUNTIES[county_code][0]
        if len(items) != expected_counts.get(zh, 0):
            fail(f"{zh}: geometry has {len(items)} districts, 2024 data has {expected_counts.get(zh, 0)}")

    countries = json.loads(COUNTRIES_JSON.read_text(encoding="utf-8"))
    taiwan_country = countries.get("TAIWAN")
    if not taiwan_country:
        fail("TAIWAN missing from public/data/countries.json")
    bloc_weights = {b["id"]: float(b["weight"]) for b in taiwan_country["blocs"]}
    if set(bloc_weights) != set(BLOC_ORDER):
        fail(f"TAIWAN blocs changed: {sorted(bloc_weights)}")
    national_total = sum(bloc_weights.values())
    national_weights = {b: bloc_weights[b] / national_total for b in BLOC_ORDER}

    profiles = build_profiles(stats["regional"], stats["indigenous"], stats["partyListByCounty"], national_weights)

    # Geometry for the main panel (all counties except the Kinmen/Matsu insets).
    main_geoms = []
    main_members = []
    for county_code, items in sorted(by_county.items()):
        if county_code in INSET_COUNTIES:
            continue
        for number, code, gm in sorted(items):
            gm_s = simplify(gm, MAIN_SIMPLIFY)
            main_geoms.append(gm_s)
            main_members.append((county_code, number, code, gm_s))
    main_point, _ = project_group(main_geoms, MAIN_BOX, MAIN_PAD)

    inset_geoms = {}
    for county_code in INSET_COUNTIES:
        items = by_county[county_code]
        gm = unary_union([simplify(item[2], INSET_SIMPLIFY) for item in items])
        inset_geoms[county_code] = gm
    kinmen_point, _ = project_group([inset_geoms["09020"]], KINMEN_BOX, INSET_PAD)
    lienchiang_point, _ = project_group([inset_geoms["09007"]], LIENCHIANG_BOX, INSET_PAD)
    plains_point, _ = project_group([nation], PLAINS_BOX, 12.0)
    mountain_point, _ = project_group([nation], MOUNTAIN_BOX, 12.0)

    districts: list[dict] = []
    for county_code, items in sorted(by_county.items(), key=lambda pair: pair[0]):
        county_zh, county_en, slug = COUNTIES[county_code]
        count = len(items)
        point_fn = kinmen_point if county_code == "09020" else lienchiang_point if county_code == "09007" else main_point
        for number, code, gm in sorted(items):
            data_key = f"{county_zh}|{number}"
            if data_key not in stats["regional"]:
                fail(f"missing 2024 stats for {data_key}")
            region_stats = stats["regional"][data_key]
            gm_s = simplify(gm, INSET_SIMPLIFY if county_code in INSET_COUNTIES else MAIN_SIMPLIFY)
            path = geom_to_path(gm_s, point_fn, 0.12)
            if not path:
                fail(f"empty path for {code}")
            if county_code in INSET_COUNTIES:
                x0, y0, x1, y1 = KINMEN_BOX if county_code == "09020" else LIENCHIANG_BOX
                label = [round((x0 + x1) / 2, 1), round((y0 + y1) / 2, 1)]
            else:
                lx, ly = largest_polygon_label(gm_s, point_fn)
                label = [round(lx, 1), round(ly, 1)]
            district_id = f"tw-{slug}" if count == 1 else f"tw-{slug}-{number}"
            name = county_en if count == 1 else f"{county_en} {number}"
            districts.append({
                "id": district_id,
                "name": name,
                "weight": int(region_stats["total"]),
                "nation": "Taiwan",
                "region": county_en,
                "blocs": profiles[data_key],
                "path": path,
                "label": label,
            })

    # Two nationwide indigenous SNTV constituencies: shown as labelled inset
    # panels using the real national outline (the constituencies are not
    # geographic districts, so the outline is a locator, not a district map).
    for entry, box, point_fn in (
        (INDIGENOUS[0], PLAINS_BOX, plains_point),
        (INDIGENOUS[1], MOUNTAIN_BOX, mountain_point),
    ):
        key = entry["statsKey"]
        st = stats["indigenous"][key]
        path = geom_to_path(nation, point_fn, 0.05)
        if not path:
            fail(f"empty indigenous inset path for {key}")
        x0, y0, x1, y1 = box
        districts.append({
            "id": entry["id"],
            "name": entry["name"],
            "kind": entry["kind"],
            "weight": int(st["total"]),
            "nation": "Taiwan",
            "seats": 3,
            "method": "sntv",
            "presidentialMapRegion": entry["mapRegion"],
            "blocs": profiles[f"indigenous|{key}"],
            "path": path,
            "label": [round((x0 + x1) / 2, 1), round((y0 + y1) / 2 + 54, 1)],
        })

    if len(districts) != 75:
        fail(f"expected 75 districts, built {len(districts)}")

    national_group = {
        "id": "taiwan-national-list",
        "name": "National party-list",
        "districtIds": [d["id"] for d in districts],
        "seats": 34,
        "allocation": "hare-largest-remainder",
        "threshold": 5,
    }

    source_hash = hashlib.sha256(TOPO_CACHE.read_bytes()).hexdigest()[:16]
    config = {
        "mapKind": "official",
        "modes": build_modes(),
        "presidentialUnit": "region",
        "presidentialUnitLabels": {"one": "county or city", "many": "counties and cities"},
        "modeInfo": {
            "parallel-mixed": {
                "label": "Legislative Yuan parallel mixed",
                "description": (
                    "One vote for a constituency legislator and one for a party list: 73 regional "
                    "single-member constituencies elect one member each by first past the post; two "
                    "three-member indigenous constituencies (plains and mountain) elect three members "
                    "each by single non-transferable vote; and 34 national party-list seats are "
                    "allocated by Hare quota with largest remainders, excluding lists below 5% of "
                    "valid party votes (and their votes). The tiers are parallel, not compensatory; "
                    "57 seats form a majority."
                ),
                "summary": (
                    "113 seats · 73 regional FPTP + 6 indigenous SNTV (2 three-seat constituencies) "
                    "+ 34 national PR · 5% threshold"
                ),
            },
        },
        "source": {
            "source": (
                "dkaoster/taiwan-atlas legislative districts (MIT; Ministry of the Interior village "
                "boundaries via data.gov.tw 7438/7441/7442 dissolved to the CEC 2020 constituency "
                "composition); 2024 CEC legislative election data via taiwanvotes.tw"
            ),
            "url": "https://github.com/dkaoster/taiwan-atlas",
            "license": "MIT (taiwan-atlas geometry); OGDL v1 / CC BY 4.0 (CEC / taiwanvotes.tw data); national outline locator for indigenous insets",
            "note": (
                "73 regional constituencies as in force for the 2020 and 2024 elections (last "
                "redistricting: Tainan +1 and Hsinchu County +1, Kaohsiung -1 and Pingtung -1; the "
                "next ten-year review is due from 2027 for 2028). Village-level geometry derived from "
                f"taiwan-atlas districts-10t.json (sha256 {source_hash}…, simplified for 1000x700). "
                "Two indigenous 3-seat SNTV constituencies are nationwide non-geographic districts "
                "shown as labelled inset panels with the national outline. Weights are 2024 valid "
                "votes (13,363,780 regional + 263,277 indigenous). Local bloc profiles are curated "
                "from 2024 county party-list and district candidate shares, calibrated to the TAIWAN "
                "country bloc weights; they are not polling or official results. Presidential "
                "elections group the 73 regional districts into the 22 counties/cities for map "
                "projection; the two nationwide indigenous districts have no county/city boundary "
                "and are anchored to Hualien County and Taitung County respectively as their "
                "presidential map/reveal units only."
            ),
        },
        "districts": districts,
        "groups": [national_group],
    }
    return config


def main():
    topo = ensure_topology()
    stats = json.loads(STATS_JSON.read_text(encoding="utf-8"))
    config = build_config(topo, stats)
    existing = json.loads(DISTRICTS_JSON.read_text(encoding="utf-8"))
    if "countries" not in existing or "TAIWAN" not in existing["countries"]:
        fail("src/data/districts.json has no countries.TAIWAN entry yet")
    existing["countries"]["TAIWAN"] = config
    # Preserve top-level key order and all other countries as loaded.
    tmp = DISTRICTS_JSON.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, DISTRICTS_JSON)
    total_path = sum(len(d["path"]) for d in config["districts"])
    print(f"Wrote TAIWAN: {len(config['districts'])} districts, path chars {total_path:,}, "
          f"file {DISTRICTS_JSON.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
