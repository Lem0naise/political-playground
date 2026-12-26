#!/usr/bin/env python3
"""Build the Japan House of Representatives map entry in src/data/districts.json.

Geometry source: Sankei News japan-constituency-map GeoJSON (2022 revision,
used in the 2024 general election), CC BY 4.0. Its constituency polygons derive
from University of Tokyo CSIS single-seat constituency polygons (CC0) and MLIT
administrative boundaries. Population weights come from the 2020 Census
single-member district aggregates published by gtfs-gis.jp (Nishizawa).

The builder replaces only countries.JAPAN, preserves every other entry and
writes atomically. Geometry is simplified for the bundled SVG map; local bloc
profiles are deterministic game constants derived from population density and
the 11 proportional blocks, not official election results.
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import sys
import urllib.request
import zipfile
from pathlib import Path

from shapely.geometry import shape, mapping, MultiPolygon, Polygon
from shapely.ops import transform as shp_transform

ROOT = Path(__file__).resolve().parent.parent
DISTRICTS_JSON = ROOT / "src" / "data" / "districts.json"
CACHE_DIR = Path("/tmp/opencode/geo/japan")
GEOJSON_CACHE = CACHE_DIR / "sankei-map.geojson"
TOUKEI_CACHE = CACHE_DIR / "senkyoku2022_toukei.zip"

GEOJSON_URL = "https://raw.githubusercontent.com/sankei-news/japan-constituency-map/main/japanese_constituency_map.geojson"
TOUKEI_URL = "https://gtfs-gis.jp/senkyoku2022/senkyoku2022_toukei.zip"

WIDTH = 1000.0
HEIGHT = 700.0
PAD = 42.0
SIMPLIFY_DEG = 0.012  # ~1.3 km; keeps coastal outlines and 289 polygons legible.
MAP_LAT = 35.0

PREFECTURES = {
    1: "Hokkaido", 2: "Aomori", 3: "Iwate", 4: "Miyagi", 5: "Akita",
    6: "Yamagata", 7: "Fukushima", 8: "Ibaraki", 9: "Tochigi", 10: "Gunma",
    11: "Saitama", 12: "Chiba", 13: "Tokyo", 14: "Kanagawa", 15: "Niigata",
    16: "Toyama", 17: "Ishikawa", 18: "Fukui", 19: "Yamanashi", 20: "Nagano",
    21: "Gifu", 22: "Shizuoka", 23: "Aichi", 24: "Mie", 25: "Shiga",
    26: "Kyoto", 27: "Osaka", 28: "Hyogo", 29: "Nara", 30: "Wakayama",
    31: "Tottori", 32: "Shimane", 33: "Okayama", 34: "Hiroshima", 35: "Yamaguchi",
    36: "Tokushima", 37: "Kagawa", 38: "Ehime", 39: "Kochi", 40: "Fukuoka",
    41: "Saga", 42: "Nagasaki", 43: "Kumamoto", 44: "Oita", 45: "Miyazaki",
    46: "Kagoshima", 47: "Okinawa",
}

# Official 11 proportional-representation blocks under the Public Offices
# Election Act (Schedule 2) after the 2022 redistricting, in force for the
# 2024 general election. Group seats sum to 176.
BLOCKS = [
    ("hokkaido", "Hokkaido", 8, [1]),
    ("tohoku", "Tohoku", 12, [2, 3, 4, 5, 6, 7]),
    ("north-kanto", "North Kanto", 19, [8, 9, 10, 11]),
    ("south-kanto", "South Kanto", 23, [12, 14, 19]),
    ("tokyo", "Tokyo", 19, [13]),
    ("hokuriku-shinetsu", "Hokuriku-Shinetsu", 10, [15, 16, 17, 18, 20]),
    ("tokai", "Tokai", 21, [21, 22, 23, 24]),
    ("kinki", "Kinki", 28, [25, 26, 27, 28, 29, 30]),
    ("chugoku", "Chugoku", 10, [31, 32, 33, 34, 35]),
    ("shikoku", "Shikoku", 6, [36, 37, 38, 39]),
    ("kyushu", "Kyushu", 20, [40, 41, 42, 43, 44, 45, 46, 47]),
]
PREF_TO_BLOCK = {code: block for slug, name, seats, codes in BLOCKS for code in codes for block in [(slug, name)]}

# Curated rural / urban bloc archetypes. Local profiles interpolate by the
# log population-density percentile and then normalise. Country blocs in
# public/data/countries.json: conservative_establishment, urban_pragmatists,
# pacifist_progressives, neoliberal_reformists, komeito_buddhists.
BLOC_IDS = [
    "conservative_establishment",
    "urban_pragmatists",
    "pacifist_progressives",
    "neoliberal_reformists",
    "komeito_buddhists",
]
RURAL = [0.52, 0.28, 0.07, 0.06, 0.07]
URBAN = [0.16, 0.36, 0.22, 0.15, 0.11]
REGION_TILT = {
    # Slight bloc-composition tilts for recognisable regional politics.
    "tohoku": [0.05, -0.02, -0.01, -0.01, -0.01],
    "hokuriku-shinetsu": [0.03, -0.01, -0.01, 0.00, -0.01],
    "chugoku": [0.05, -0.02, -0.01, -0.01, -0.01],
    "shikoku": [0.04, -0.02, -0.01, -0.01, 0.00],
    "kyushu": [0.03, -0.01, -0.01, 0.00, -0.01],
    "kinki": [-0.02, 0.01, 0.01, 0.02, 0.00],
    "tokyo": [-0.03, 0.02, 0.02, 0.02, -0.03],
}


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url} -> {dest}")
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    with urllib.request.urlopen(url, timeout=120) as response, open(tmp, "wb") as out:
        out.write(response.read())
    tmp.replace(dest)


def ensure_inputs() -> None:
    if not GEOJSON_CACHE.exists():
        download(GEOJSON_URL, GEOJSON_CACHE)
    if not TOUKEI_CACHE.exists():
        download(TOUKEI_URL, TOUKEI_CACHE)


def read_population() -> dict[int, int]:
    """Return 2020 Census population keyed by 4-digit district code (ken*100+kuno)."""
    with zipfile.ZipFile(TOUKEI_CACHE) as zf:
        names = [info.filename for info in zf.infolist() if info.filename.startswith("02_") and info.filename.endswith(".csv")]
        if not names:
            raise RuntimeError("02_*.csv not found in toukei archive")
        raw = zf.read(names[0])
    text = raw.decode("cp932")
    reader = csv.DictReader(io.StringIO(text))
    out: dict[int, int] = {}
    for row in reader:
        ken = int(row["ken"])
        kuno = int(row["kuno"])
        out[ken * 100 + kuno] = int(row["人口_総数"])
    if len(out) != 289:
        raise RuntimeError(f"Expected 289 census district rows, found {len(out)}")
    return out


def clean_geometry(geom):
    if not geom.is_valid:
        geom = geom.buffer(0)
    if geom.is_empty:
        raise ValueError("empty geometry")
    if isinstance(geom, Polygon):
        geom = MultiPolygon([geom])
    elif not isinstance(geom, MultiPolygon):
        # Geometry collections: keep polygonal parts only.
        polys = [g for g in getattr(geom, "geoms", []) if isinstance(g, (Polygon, MultiPolygon))]
        flat: list[Polygon] = []
        for p in polys:
            if isinstance(p, Polygon):
                flat.append(p)
            else:
                flat.extend(p.geoms)
        geom = MultiPolygon(flat)
    return geom


def largest_polygon(geom: MultiPolygon) -> Polygon:
    return max(geom.geoms, key=lambda p: p.area)


def main() -> None:
    ensure_inputs()
    population = read_population()
    data = json.loads(GEOJSON_CACHE.read_text(encoding="utf-8"))
    features = data.get("features", [])
    if len(features) != 289:
        raise RuntimeError(f"Expected 289 district features, found {len(features)}")

    cos_lat = math.cos(math.radians(MAP_LAT))
    prepared = []
    for feature in features:
        props = feature.get("properties") or {}
        pref = int(props["prefecture"])
        num = int(props["constituency"])
        code = int(props.get("constituency_code") or pref * 100 + num)
        name_ja = props.get("constituency_name")
        if pref not in PREFECTURES:
            raise RuntimeError(f"Unknown prefecture code {pref}")
        if code not in population:
            raise RuntimeError(f"No 2020 census population for {code} {name_ja}")
        geom = clean_geometry(shape(feature["geometry"]))
        # Area in approximate km^2 using the equirectangular local scale.
        area_km2 = geom.area * (111.32 ** 2) * cos_lat
        prepared.append({
            "pref": pref,
            "num": num,
            "code": code,
            "geom": geom,
            "population": population[code],
            "area_km2": area_km2,
            "density": population[code] / max(area_km2, 0.01),
        })

    # Global affine projection: x = lon * cos(mid-lat), y = -lat (north is up).
    bounds = [g["geom"].bounds for g in prepared]
    min_lon = min(b[0] for b in bounds)
    min_lat = min(b[1] for b in bounds)
    max_lon = max(b[2] for b in bounds)
    max_lat = max(b[3] for b in bounds)
    proj = lambda x, y, z=None: (x * cos_lat, -y)
    p_bounds = [shp_transform(proj, g["geom"]).bounds for g in prepared]
    min_x = min(b[0] for b in p_bounds)
    max_x = max(b[2] for b in p_bounds)
    min_y = min(b[1] for b in p_bounds)
    max_y = max(b[3] for b in p_bounds)
    scale = min((WIDTH - 2 * PAD) / (max_x - min_x), (HEIGHT - 2 * PAD) / (max_y - min_y))
    offset_x = (WIDTH - (max_x - min_x) * scale) / 2 - min_x * scale
    offset_y = (HEIGHT - (max_y - min_y) * scale) / 2 - min_y * scale

    def project_geometry(geom):
        return shp_transform(
            lambda x, y, z=None: (x * cos_lat * scale + offset_x, -y * scale + offset_y),
            geom,
        )

    # Density percentile for blender.
    log_densities = sorted(math.log10(max(g["density"], 0.01)) for g in prepared)
    dens_min, dens_max = min(log_densities), max(log_densities)
    dens_span = max(dens_max - dens_min, 1e-9)

    districts = []
    group_members: dict[str, list[str]] = {slug: [] for slug, _, _, _ in BLOCKS}
    for g in sorted(prepared, key=lambda item: (item["pref"], item["num"])):
        pref_name = PREFECTURES[g["pref"]]
        block_slug, block_name = PREF_TO_BLOCK[g["pref"]]
        district_id = f"jp-{g['pref']:02d}-{g['num']:02d}"
        name = f"{pref_name} {g['num']}"
        projected = project_geometry(g["geom"])
        simplified = projected.simplify(SIMPLIFY_DEG * scale, preserve_topology=True)
        if simplified.is_empty:
            simplified = projected
        if isinstance(simplified, Polygon):
            simplified = MultiPolygon([simplified])
        # Compact M/L/Z path per ring.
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
            raise RuntimeError(f"Empty path for {district_id}")
        # Anchor: representative point of the largest projected polygon (keeps
        # label inside the main land body rather than an offshore island).
        anchor_geom = largest_polygon(project_geometry(g["geom"]))
        anchor = anchor_geom.representative_point()

        u = (math.log10(max(g["density"], 0.01)) - dens_min) / dens_span
        # Compress extremes so dense Tokyo wards do not collapse outer blocs.
        u = max(0.0, min(1.0, 0.1 + 0.8 * u))
        raw_blocs = [RURAL[i] * (1 - u) + URBAN[i] * u for i in range(len(BLOC_IDS))]
        tilt = REGION_TILT.get(block_slug, [0.0] * len(BLOC_IDS))
        raw_blocs = [max(0.02, raw_blocs[i] + tilt[i]) for i in range(len(BLOC_IDS))]
        total = sum(raw_blocs)
        blocs = {BLOC_IDS[i]: round(raw_blocs[i] / total, 4) for i in range(len(BLOC_IDS))}
        # Fix rounding residual on the largest bloc.
        diff = round(1.0 - sum(blocs.values()), 4)
        largest = max(blocs, key=blocs.get)
        blocs[largest] = round(blocs[largest] + diff, 4)

        group_members[block_slug].append(district_id)
        districts.append({
            "id": district_id,
            "name": name,
            "weight": g["population"],
            "nation": pref_name,
            "region": block_name,
            "blocs": blocs,
            "path": path,
            "label": [round(anchor.x, 1), round(anchor.y, 1)],
        })

    if len(districts) != 289:
        raise RuntimeError(f"Expected 289 districts, built {len(districts)}")
    if sum(d["weight"] for d in districts) <= 0:
        raise RuntimeError("Weights must sum above zero")

    groups = []
    total_pr = 0
    for slug, name, seats, _codes in BLOCKS:
        ids = group_members[slug]
        if not ids:
            raise RuntimeError(f"Block {slug} has no districts")
        total_pr += seats
        groups.append({
            "id": slug,
            "name": name,
            "districtIds": ids,
            "seats": seats,
            "allocation": "d-hondt",
        })
    if total_pr != 176:
        raise RuntimeError(f"PR seats must total 176, got {total_pr}")

    entry = {
        "mapKind": "official",
        "modes": ["national-pr", "parallel-mixed"],
        "modeInfo": {
            "parallel-mixed": {
                "label": "Parallel mixed-member",
                "description": "Two ballots: 289 single-member districts elect MPs by first past the post, while 176 party-list seats are elected across 11 regional blocks by D’Hondt. The tiers are parallel, not compensatory — district seats do not reduce block seats; 233 seats form a majority.",
                "summary": "465 seats · 289 district FPTP + 176 PR (11 blocks)",
            },
        },
        "source": {
            "source": "Sankei News japan-constituency-map (2022 revision, used in the 2024 general election; MLIT N03 administrative boundaries + University of Tokyo CSIS single-seat district polygons); 2020 Census district population from gtfs-gis.jp (Akira Nishizawa)",
            "url": "https://github.com/sankei-news/japan-constituency-map",
            "license": "CC BY 4.0 (Sankei News); constituency polygons CC0 and census aggregates CC BY equivalent (gtfs-gis.jp)",
            "note": "289 official single-member districts and 11 statutory PR blocks as in force on 26 December 2026 (465 seats). A reform enacted 23 December 2026 reduces the chamber to 434 seats (289 district + 145 PR, 10 blocks, modified Sainte-Laguë, one-sixth revival threshold) once it takes effect with the next redistricting, expected from 2027. Local bloc profiles and weights are derived game constants, not election results.",
        },
        "districts": districts,
        "groups": groups,
    }

    existing = json.loads(DISTRICTS_JSON.read_text(encoding="utf-8"))
    existing.setdefault("countries", {})["JAPAN"] = entry
    tmp = DISTRICTS_JSON.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(tmp, DISTRICTS_JSON)
    print(f"Wrote JAPAN: {len(districts)} districts, {len(groups)} PR blocks, {total_pr} PR seats, {len(districts) + total_pr} total seats")
    print(f"SVG bounds: x {min_x * scale + offset_x:.1f}..{max_x * scale + offset_x:.1f}, y {min_y * scale + offset_y:.1f}..{max_y * scale + offset_y:.1f}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # pragma: no cover - CLI failure surface
        print(f"Japan district build failed: {exc}", file=sys.stderr)
        raise
