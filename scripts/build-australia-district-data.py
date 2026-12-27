#!/usr/bin/env python3
"""Build the AUSTRALIA CountryDistricts entry for src/data/districts.json.

Sources
-------
* Official 2025 federal election boundaries: AEC "AUS-March-2025-esri.zip"
  (AUS_ELB_region.shp, 150 divisions; boundaries applied at the 3 May 2025
  federal election). Cached under /tmp/opencode/geo/australia/ and downloaded
  from the AEC if missing. The AEC Spatial Data Licence applies to the
  boundary geometry; AEC website material, including the 2025 results, is
  published under CC BY 4.0 (with AEC maps/boundaries noted separately).
* Reference results snapshot: scripts/data/australia-2025-results.json.
  Names, state/territory, certified-list elector counts (AEC enrolment
  statistics, total 18,098,797), first-preference votes, winners and seat
  totals from the 2025 AEC Tally Room (event 31496, final results). The
  snapshot is committed so rebuilding only needs the boundary download.
* Local voter-bloc profiles are deterministic curated approximations derived
  from official 2025 division first-preference votes. They are not survey
  data and the game does not replay the 2025 result. Mapping is documented
  in BLOC_VECTORS / descriptor_vectors() below.

Layout
------
The House map has 150 single-member divisions (not 151: the 2023 entitlement
determination reduced the House from 151 to 150 for the 2025 election and the
2026 determination kept 150; North Sydney and Higgins were abolished and
Bullwinkel created). The mainland/Tasmania main panel occupies x 8..712,
y 8..692. Eight enlarged real-geometry inset panels occupy the right column
(2 x 4 cells, x 720..992, y 8..692): Sydney, Melbourne, Brisbane, Perth,
Adelaide, Canberra, Hobart (Clark) and Darwin (Solomon). Divisions assigned
to an inset are rendered only in their inset panel (so Atlas zoom targets the
inset rather than a whole-map bbox). Remote external island polygons attached
to Sydney (Lord Howe), Bean (Norfolk) and Lingiari (Christmas/Cocos) are
omitted from the display and documented in districts.json source notes.

Senate layer
------------
The same 150 divisions are partitioned into eight state/territory groups:
12 seats per state and 2 per territory (76 total). The game configures the
existing district-pr mode with `droop-largest-remainder` per group as a
documented party-level STV approximation over the state/territory House vote.
The mode and limitations are described in modeInfo and docs/maps/australia.md.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.ops import transform as shapely_transform

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SNAPSHOT = REPO_ROOT / "scripts/data/australia-2025-results.json"
DEFAULT_DISTRICTS = REPO_ROOT / "src/data/districts.json"
DEFAULT_CACHE = Path("/tmp/opencode/geo/australia")
ZIP_URL = "https://www.aec.gov.au/Electorates/files/2025/AUS-March-2025-esri.zip"
ZIP_NAME = "AUS-March-2025-esri.zip"
EXTRACT_DIR = "AUS-March-2025-esri"
SHP_NAME = "AUS_ELB_region.shp"

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAIN_BOX = (8.0, 8.0, 704.0, 684.0)
MAIN_PAD = 7.0
MAIN_TOLERANCE = 0.45
MAIN_MIN_AREA = 0.05

# (cell x, cell y, cell width, cell height)
INSET_BOXES = {
    "Sydney": (720.0, 8.0, 134.0, 168.0),
    "Melbourne": (858.0, 8.0, 134.0, 168.0),
    "Brisbane": (720.0, 180.0, 134.0, 168.0),
    "Perth": (858.0, 180.0, 134.0, 168.0),
    "Adelaide": (720.0, 352.0, 134.0, 168.0),
    "Canberra": (858.0, 352.0, 134.0, 168.0),
    "Hobart": (720.0, 524.0, 134.0, 168.0),
    "Darwin": (858.0, 524.0, 134.0, 168.0),
}
INSET_PAD = 7.0
INSET_TOLERANCE = 0.25
INSET_MIN_AREA = 0.03

INSET_DIVISIONS = {
    "Sydney": [
        "banks", "barton", "bennelong", "berowra", "blaxland", "bradfield", "chifley",
        "cook", "cunningham", "dobell", "fowler", "grayndler", "greenway", "hughes",
        "kingsford-smith", "lindsay", "macarthur", "mackellar", "mcmahon", "mitchell",
        "parramatta", "reid", "robertson", "sydney", "warringah", "watson", "wentworth",
        "werriwa",
    ],
    "Melbourne": [
        "aston", "bruce", "calwell", "chisholm", "cooper", "corangamite", "deakin",
        "dunkley", "flinders", "gellibrand", "goldstein", "gorton", "holt", "hotham",
        "isaacs", "jagajaga", "kooyong", "lalor", "macnamara", "maribyrnong",
        "melbourne", "menzies", "scullin", "wills",
    ],
    "Brisbane": [
        "bonner", "bowman", "brisbane", "dickson", "fadden", "fairfax", "fisher",
        "forde", "griffith", "lilley", "longman", "mcpherson", "moncrieff", "moreton",
        "oxley", "petrie", "rankin", "ryan",
    ],
    "Perth": [
        "brand", "burt", "cowan", "curtin", "fremantle", "hasluck", "moore", "pearce",
        "perth", "swan", "tangney",
    ],
    "Adelaide": [
        "adelaide", "boothby", "hindmarsh", "kingston", "makin", "spence", "sturt",
    ],
    "Canberra": ["bean", "canberra", "fenner"],
    "Hobart": ["clark"],
    "Darwin": ["solomon"],
}

STATES = [
    ("NSW", "New South Wales", "new-south-wales", 12),
    ("VIC", "Victoria", "victoria", 12),
    ("QLD", "Queensland", "queensland", 12),
    ("WA", "Western Australia", "western-australia", 12),
    ("SA", "South Australia", "south-australia", 12),
    ("TAS", "Tasmania", "tasmania", 12),
    ("ACT", "Australian Capital Territory", "australian-capital-territory", 2),
    ("NT", "Northern Territory", "northern-territory", 2),
]
STATE_NAME_BY_AB = {ab: name for ab, name, _, _ in STATES}
STATE_ORDER = {ab: index for index, (ab, _, _, _) in enumerate(STATES)}

BLOC_ORDER = [
    "suburban_pragmatists",
    "inner_city_progressives",
    "regional_conservatives",
    "working_class_traditionalists",
    "climate_activists",
]

# Party-category -> bloc mix. Each row sums to 1.0; see docs/maps/australia.md.
BLOC_VECTORS = {
    "ALP": {
        "working_class_traditionalists": 0.45,
        "suburban_pragmatists": 0.35,
        "inner_city_progressives": 0.20,
    },
    "COA": {
        "regional_conservatives": 0.55,
        "suburban_pragmatists": 0.45,
    },
    "GRN": {
        "climate_activists": 0.55,
        "inner_city_progressives": 0.45,
    },
    "ON": {
        "regional_conservatives": 0.50,
        "working_class_traditionalists": 0.50,
    },
    "XEN": {
        "regional_conservatives": 0.35,
        "working_class_traditionalists": 0.35,
        "suburban_pragmatists": 0.30,
    },
    "KAP": {
        "regional_conservatives": 0.35,
        "working_class_traditionalists": 0.35,
        "suburban_pragmatists": 0.30,
    },
    "MINOR_PROG": {
        "inner_city_progressives": 0.40,
        "climate_activists": 0.30,
        "suburban_pragmatists": 0.30,
    },
    "MINOR_OTHER": {
        "regional_conservatives": 0.35,
        "working_class_traditionalists": 0.30,
        "suburban_pragmatists": 0.25,
        "inner_city_progressives": 0.05,
        "climate_activists": 0.05,
    },
}
COALITION_PARTIES = {"LP", "LNP", "NP", "CLP"}
PROGRESSIVE_MINOR_PARTIES = {"AJP", "HMP"}
# Independent seats identified from the 2025 election geography:
# community/teal independents (Bradfield, Clark, Curtin, Indi, Kooyong,
# Mackellar, Warringah, Wentworth), plus Calare and Fowler.
TEAL_INDEPENDENT_SEATS = {
    "Bradfield", "Clark", "Curtin", "Indi", "Kooyong", "Mackellar", "Warringah", "Wentworth",
}
TEAL_INDEPENDENT_BLOCS = {
    "inner_city_progressives": 0.35,
    "climate_activists": 0.25,
    "suburban_pragmatists": 0.30,
    "regional_conservatives": 0.05,
    "working_class_traditionalists": 0.05,
}
CALARE_BLOCS = {
    "regional_conservatives": 0.50,
    "working_class_traditionalists": 0.25,
    "suburban_pragmatists": 0.25,
}
FOWLER_BLOCS = {
    "working_class_traditionalists": 0.40,
    "suburban_pragmatists": 0.35,
    "regional_conservatives": 0.15,
    "inner_city_progressives": 0.05,
    "climate_activists": 0.05,
}
OTHER_INDEPENDENT_BLOCS = {
    "suburban_pragmatists": 0.30,
    "inner_city_progressives": 0.15,
    "climate_activists": 0.10,
    "regional_conservatives": 0.20,
    "working_class_traditionalists": 0.25,
}

MODE_INFO = {
    "district-fptp": {
        "label": "House of Representatives — preferential (FPTP approximation)",
        "description": (
            "Australia's House of Representatives has 150 single-member divisions and 76 seats "
            "form a majority. Members are really elected by full preferential instant-runoff "
            "voting; this game uses the shared district-fptp engine, where tactical squeeze and "
            "the local incumbency edge approximate IRV preference flows (a candidate's raw "
            "first-preference total is not the vote counted here). The map uses the official "
            "2025 AEC boundaries with enlarged inset panels for the capital cities and territories."
        ),
        "summary": "150 divisions · 150 seats · 76 for a majority",
    },
    "district-pr": {
        "label": "Senate — proportional (STV approximation)",
        "description": (
            "The Senate has 76 senators: 12 from each of the six states and 2 from each of the "
            "two territories. This mode groups the 150 House divisions into eight "
            "state/territory groups and allocates their seats from the same division votes with "
            "a party-level Droop quota and largest-remainder rule (39 of 76 for a majority). It "
            "approximates the Senate's proportional single transferable vote: candidate-level "
            "transfers, ticket voting, half-Senate rotation and territory term rules are not modelled."
        ),
        "summary": "76 Senate seats · 12 per state, 2 per territory",
    },
}

SOURCE = {
    "source": (
        "Australian Electoral Commission (AEC) — 2025 federal election House of Representatives "
        "boundaries (AUS-March-2025) and Tally Room event 31496 final results"
    ),
    "url": "https://www.aec.gov.au/Electorates/gis/gis_datadownload.htm",
    "license": (
        "AEC Spatial Data Licence (Commonwealth Electoral Boundaries, March 2025); "
        "AEC results/website material CC BY 4.0"
    ),
    "note": (
        "Official 2025 AEC boundaries (150 divisions: New South Wales 46, Victoria 38, "
        "Queensland 30, Western Australia 16, South Australia 10, Tasmania 5, ACT 3, "
        "Northern Territory 2; North Sydney and Higgins abolished and Bullwinkel created at the "
        "2025 redistribution). The House was 151 seats at the 2022 election; it has been 150 "
        "since the 2025 election and the 2026 entitlement determination kept 150. 2026 "
        "redistributions in South Australia, Tasmania and the ACT take effect at the next "
        "election and do not change seat numbers; Queensland's redistribution was still underway "
        "on 27 Dec 2026. Geometry is projected north-up, simplified for display, and splits dense "
        "city divisions into eight enlarged real-geometry insets (Sydney, Melbourne, Brisbane, "
        "Perth, Adelaide, Canberra, Hobart/Clark, Darwin/Solomon). Remote external islands attached "
        "to Sydney (Lord Howe), Bean (Norfolk) and Lingiari (Christmas/Cocos) are omitted. Elector "
        "weights are the AEC 2025 certified-list counts (18,098,797). Local bloc profiles are "
        "curated approximations mapped from official 2025 division first-preference votes (not "
        "survey data or a replay). Senate district-pr groups use a party-level Droop/largest-"
        "remainder approximation of state/territory STV."
    ),
    "mapNote": (
        "Main panel: north-up equirectangular projection of mainland Australia and Tasmania; "
        "eight right-column inset cells enlarge Sydney, Melbourne, Brisbane, Perth, Adelaide, "
        "Canberra, Hobart (Clark) and Darwin (Solomon). Insets are real AEC geometry fitted to "
        "their cells; external island territories are not drawn."
    ),
}


def slug(name: str) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    name = name.lower().replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", name).strip("-")


def normalize_name(name: str) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]", "", name.lower().replace("'", "").replace("’", ""))


def ensure_boundaries(cache_dir: Path, refresh: bool = False) -> Path:
    shp = cache_dir / EXTRACT_DIR / SHP_NAME
    if shp.exists() and not refresh:
        return shp
    cache_dir.mkdir(parents=True, exist_ok=True)
    zip_path = cache_dir / ZIP_NAME
    if refresh or not zip_path.exists():
        print(f"Downloading AEC boundaries from {ZIP_URL} -> {zip_path}", file=sys.stderr)
        request = urllib.request.Request(
            ZIP_URL,
            headers={"User-Agent": "political-playground-australia-builder/1.0"},
        )
        temp = zip_path.with_name(zip_path.name + ".tmp")
        try:
            with urllib.request.urlopen(request, timeout=180) as response, temp.open("wb") as output:
                while True:
                    chunk = response.read(1 << 20)
                    if not chunk:
                        break
                    output.write(chunk)
            temp.replace(zip_path)
        except (urllib.error.URLError, OSError) as error:
            temp.unlink(missing_ok=True)
            raise RuntimeError(f"could not download AEC boundary zip: {error}") from error
    extract_dir = cache_dir / EXTRACT_DIR
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as archive:
        names = archive.namelist()
        for name in names:
            if name.lower().endswith((".shp", ".shx", ".dbf", ".prj")):
                archive.extract(name, extract_dir)
    if not shp.exists():
        raise RuntimeError(f"boundary shapefile missing after extraction: {shp}")
    return shp


def read_boundaries(shp_path: Path) -> dict[str, dict[str, Any]]:
    try:
        import fiona
    except ImportError as error:
        raise RuntimeError("fiona is required to read the AEC ESRI shapefile (pip install fiona)") from error
    entries: dict[str, dict[str, Any]] = {}
    with fiona.open(shp_path) as collection:
        for feature in collection:
            raw_name = feature["properties"].get("Elect_div")
            if not raw_name:
                continue
            geometry = shape(feature["geometry"])
            geometry = drop_z(geometry)
            if not geometry.is_valid:
                geometry = geometry.buffer(0)
            entries[normalize_name(raw_name)] = {
                "raw_name": raw_name,
                "area_sq_km": feature["properties"].get("Area_SqKm"),
                "geometry": geometry,
            }
    if len(entries) != 150:
        raise RuntimeError(f"expected 150 divisions in AEC shapefile, found {len(entries)}")
    return entries


def drop_z(geometry: Any) -> Any:
    return shapely_transform(lambda x, y, z=None: (x, y), geometry)


def polygon_parts(geometry: Any) -> list[Polygon]:
    if geometry.is_empty:
        return []
    if geometry.geom_type == "Polygon":
        return [geometry]
    if geometry.geom_type == "MultiPolygon":
        return [part for part in geometry.geoms if not part.is_empty]
    return [part for part in getattr(geometry, "geoms", []) if part.geom_type == "Polygon" and not part.is_empty]


# Australia mainland + Tasmania display window; excludes external island territories
# (Cocos 96.8E, Christmas 105.6E, Lord Howe 159E, Norfolk 168E, Macquarie 159E).
MAIN_LON_MIN, MAIN_LON_MAX = 112.0, 155.0
MAIN_LAT_MIN, MAIN_LAT_MAX = -44.5, -9.0


def main_geometry(geometry: Any) -> Any:
    parts = []
    for polygon in polygon_parts(geometry):
        point = polygon.representative_point()
        if MAIN_LON_MIN <= point.x <= MAIN_LON_MAX and MAIN_LAT_MIN <= point.y <= MAIN_LAT_MAX:
            parts.append(polygon)
    if not parts:
        parts = polygon_parts(geometry)
    return MultiPolygon(parts) if len(parts) != 1 else parts[0]


def find_inset_for_id(district_id: str) -> str | None:
    for inset_name, ids in INSET_DIVISIONS.items():
        if district_id in ids:
            return inset_name
    return None


def signed_ring_area(points: list[tuple[float, float]]) -> float:
    return sum(
        points[index][0] * points[(index + 1) % len(points)][1]
        - points[(index + 1) % len(points)][0] * points[index][1]
        for index in range(len(points))
    ) / 2


def fit_projection(geometries: list[Any], box: tuple[float, float, float, float], pad: float,
                   mid_lat: float = -27.0):
    """Fit lon/lat geometries north-up into a box; returns a projection function."""
    cos = math.cos(math.radians(mid_lat))
    xs: list[float] = []
    ys: list[float] = []
    for geometry in geometries:
        for polygon in polygon_parts(geometry):
            minx, miny, maxx, maxy = polygon.bounds
            xs.extend([minx, maxx])
            ys.extend([miny, maxy])
    if not xs:
        raise RuntimeError("no geometry to fit")
    px = [x * cos for x in xs]
    py = [-y for y in ys]
    min_px, max_px = min(px), max(px)
    min_py, max_py = min(py), max(py)
    x0, y0, width, height = box
    inner_w = width - 2 * pad
    inner_h = height - 2 * pad
    span_x = max(max_px - min_px, 1e-9)
    span_y = max(max_py - min_py, 1e-9)
    scale = min(inner_w / span_x, inner_h / span_y)
    offset_x = x0 + pad + (inner_w - span_x * scale) / 2
    offset_y = y0 + pad + (inner_h - span_y * scale) / 2

    def project(x: float, y: float, z: float | None = None) -> tuple[float, float]:
        return (
            (x * cos - min_px) * scale + offset_x,
            (-y - min_py) * scale + offset_y,
        )

    return project


def geometry_to_path(geometry: Any, project, tolerance: float, min_area: float) -> tuple[str, list[float]]:
    projected_parts = []
    for polygon in polygon_parts(geometry):
        projected = shapely_transform(project, polygon)
        if projected.is_empty:
            continue
        projected_parts.append(projected)
    if not projected_parts:
        raise RuntimeError("geometry produced no polygons")
    # Drop tiny specks before simplification, always keeping the largest part.
    largest = max(projected_parts, key=lambda part: part.area)
    kept = [part for part in projected_parts if part is largest or part.area >= min_area]
    merged = MultiPolygon(kept) if len(kept) != 1 else kept[0]
    simplified = merged.simplify(tolerance, preserve_topology=True)
    simplified_parts = polygon_parts(simplified)
    if not simplified_parts:
        simplified_parts = polygon_parts(merged)
    rings_path: list[str] = []
    surviving: list[Polygon] = []
    for polygon in simplified_parts:
        coords = [(round(x, 1), round(y, 1)) for x, y in polygon.exterior.coords]
        cleaned = []
        for point in coords:
            if not cleaned or cleaned[-1] != point:
                cleaned.append(point)
        if len(cleaned) > 1 and cleaned[0] == cleaned[-1]:
            cleaned = cleaned[:-1]
        if len(cleaned) < 3:
            continue
        surviving.append(polygon)
        outer_sign = 1 if signed_ring_area(cleaned) >= 0 else -1
        rings_path.append("M" + "L".join(f"{x} {y}" for x, y in cleaned) + "Z")
        for interior in polygon.interiors:
            hole = [(round(x, 1), round(y, 1)) for x, y in interior.coords]
            hole_clean = []
            for point in hole:
                if not hole_clean or hole_clean[-1] != point:
                    hole_clean.append(point)
            if len(hole_clean) > 1 and hole_clean[0] == hole_clean[-1]:
                hole_clean = hole_clean[:-1]
            if len(hole_clean) < 3:
                continue
            hole_sign = 1 if signed_ring_area(hole_clean) >= 0 else -1
            if hole_sign == outer_sign:
                hole_clean = list(reversed(hole_clean))
            rings_path.append("M" + "L".join(f"{x} {y}" for x, y in hole_clean) + "Z")
    if not rings_path:
        raise RuntimeError("geometry simplified away completely")
    largest_final = max(surviving, key=lambda part: part.area)
    point = largest_final.representative_point()
    label = [round(point.x, 1), round(point.y, 1)]
    return "".join(rings_path), label


def party_category(party_ab: str) -> str:
    if party_ab == "ALP":
        return "ALP"
    if party_ab in COALITION_PARTIES:
        return "COA"
    if party_ab == "GRN":
        return "GRN"
    if party_ab == "ON":
        return "ON"
    if party_ab == "XEN":
        return "XEN"
    if party_ab == "KAP":
        return "KAP"
    if party_ab in PROGRESSIVE_MINOR_PARTIES:
        return "MINOR_PROG"
    return "MINOR_OTHER"


def division_blocs(division: dict[str, Any], area_sq_km: float | None = None) -> dict[str, float]:
    first = {key: int(value) for key, value in (division.get("firstPrefs") or {}).items() if value > 0}
    total = sum(first.values())
    if total <= 0:
        raise RuntimeError(f"{division['name']}: no first-preference votes")
    raw = {bloc: 0.0 for bloc in BLOC_ORDER}
    for party_ab, votes in first.items():
        share = votes / total
        if party_ab == "IND":
            if division["name"] in TEAL_INDEPENDENT_SEATS:
                vector = TEAL_INDEPENDENT_BLOCS
            elif division["name"] == "Calare":
                vector = CALARE_BLOCS
            elif division["name"] == "Fowler":
                vector = FOWLER_BLOCS
            else:
                vector = OTHER_INDEPENDENT_BLOCS
        else:
            vector = BLOC_VECTORS[party_category(party_ab)]
        for bloc, weight in vector.items():
            raw[bloc] += share * weight
    # Curated density adjustment: in sparsely settled rural divisions the
    # vote-share mapping otherwise leaves a large "suburban" share from
    # Coalition/Labor votes, which understates the regional conservative
    # character of the seat. Conversely, very dense inner-city seats shift
    # some regional share into the inner-city progressive bloc. Both are
    # capped, documented game heuristics (not survey or census microdata).
    electors = max(1, int(division.get("electors") or 1))
    area = float(area_sq_km) if isinstance(area_sq_km, (int, float)) and area_sq_km > 0 else 0.0
    if area > 0:
        density = electors / area  # electors per km2
        if density < 50:
            strength = max(0.0, min(1.0,
                (math.log10(50) - math.log10(max(density, 0.2))) / (math.log10(50) - math.log10(0.2))))
            shift = raw["suburban_pragmatists"] * 0.70 * strength
            raw["suburban_pragmatists"] -= shift
            raw["regional_conservatives"] += shift
        elif density > 1200:
            strength = max(0.0, min(1.0,
                (math.log10(density) - math.log10(1200)) / (math.log10(4000) - math.log10(1200))))
            shift = raw["regional_conservatives"] * 0.25 * strength
            raw["regional_conservatives"] -= shift
            raw["inner_city_progressives"] += shift
    rounded = {bloc: round(raw[bloc], 4) for bloc in BLOC_ORDER}
    diff = round(1.0 - sum(rounded.values()), 4)
    largest = max(rounded, key=rounded.get)
    rounded[largest] = round(rounded[largest] + diff, 4)
    if any(value <= 0 for value in rounded.values()):
        raise RuntimeError(f"{division['name']}: zero bloc share in {rounded}")
    return rounded


def build_entry(snapshot: dict[str, Any], shp_path: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    if snapshot.get("totals", {}).get("divisions") != 150:
        raise RuntimeError("snapshot must contain 150 divisions")
    divisions = snapshot["divisions"]
    boundaries = read_boundaries(shp_path)
    if len(divisions) != 150:
        raise RuntimeError(f"snapshot has {len(divisions)} divisions, expected 150")
    all_ids = [slug(division["name"]) for division in divisions]
    if len(set(all_ids)) != 150:
        raise RuntimeError("duplicate division slug in snapshot")
    inset_ids = [district_id for ids in INSET_DIVISIONS.values() for district_id in ids]
    if len(inset_ids) != len(set(inset_ids)):
        raise RuntimeError("inset lists overlap")
    missing_inset_ids = sorted(set(inset_ids) - set(all_ids))
    if missing_inset_ids:
        raise RuntimeError(f"inset references unknown divisions: {missing_inset_ids}")
    if sum(len(ids) for ids in INSET_DIVISIONS.values()) != len(inset_ids):
        raise RuntimeError("inset lists contain duplicates")

    geometries: dict[str, Any] = {}
    area_by_name: dict[str, float | None] = {}
    for division in divisions:
        key = normalize_name(division["name"])
        if key not in boundaries:
            raise RuntimeError(f"boundary missing for {division['name']} ({key})")
        geometries[division["name"]] = main_geometry(boundaries[key]["geometry"])
        area_by_name[division["name"]] = boundaries[key].get("area_sq_km")

    # Main panel transform uses all divisions that are not rendered in an inset.
    main_names = [division["name"] for division in divisions if find_inset_for_id(slug(division["name"])) is None]
    main_project = fit_projection(
        [geometries[name] for name in main_names],
        MAIN_BOX,
        MAIN_PAD,
        mid_lat=-27.0,
    )

    # Inset panel transforms.
    inset_projects: dict[str, Any] = {}
    for inset_name, ids in INSET_DIVISIONS.items():
        names = [division["name"] for division in divisions if slug(division["name"]) in ids]
        box = INSET_BOXES[inset_name]
        inset_projects[inset_name] = fit_projection(
            [geometries[name] for name in names],
            box,
            INSET_PAD,
            mid_lat=-27.0,
        )

    districts = []
    for division in sorted(divisions, key=lambda entry: slug(entry["name"])):
        district_id = slug(division["name"])
        inset = find_inset_for_id(district_id)
        if inset is None:
            path, label = geometry_to_path(
                geometries[division["name"]], main_project, MAIN_TOLERANCE, MAIN_MIN_AREA,
            )
        else:
            path, label = geometry_to_path(
                geometries[division["name"]], inset_projects[inset], INSET_TOLERANCE, INSET_MIN_AREA,
            )
        if not path.startswith("M") or len(path) < 20:
            raise RuntimeError(f"{division['name']}: invalid path")
        district = {
            "id": district_id,
            "name": division["name"],
            "weight": int(division["electors"]),
            "nation": "Australia",
            "region": division["state"],
            "blocs": division_blocs(division, area_by_name.get(division["name"])),
            "path": path,
            "label": label,
        }
        if inset is not None:
            district["kind"] = f"{inset} inset"
        districts.append(district)

    if len(districts) != 150:
        raise RuntimeError(f"expected 150 districts, found {len(districts)}")
    if sum(district["weight"] for district in districts) != 18098797:
        raise RuntimeError("district elector weights do not sum to 18,098,797")

    groups = []
    for state_ab, state_name, state_slug, seats in STATES:
        members = [
            district["id"] for district in districts
            if district["region"] == state_name
        ]
        if not members:
            raise RuntimeError(f"state group {state_name} has no districts")
        groups.append({
            "id": state_slug,
            "name": state_name,
            "districtIds": members,
            "seats": seats,
            "allocation": "droop-largest-remainder",
        })
    if sum(group["seats"] for group in groups) != 76:
        raise RuntimeError("Senate group seats must sum to 76")

    entry = {
        "mapKind": "official",
        "modes": ["district-fptp", "district-pr", "national-pr"],
        "modeInfo": MODE_INFO,
        "source": SOURCE,
        "districts": districts,
        "groups": groups,
    }
    stats = {
        "state_counts": {
            group["name"]: len(group["districtIds"]) for group in groups
        },
        "path_chars": sum(len(district["path"]) for district in districts),
        "inset_counts": {
            inset: sum(1 for district in districts if district.get("kind") == f"{inset} inset")
            for inset in INSET_DIVISIONS
        },
    }
    return entry, stats


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, default=DEFAULT_SNAPSHOT)
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--districts", type=Path, default=DEFAULT_DISTRICTS)
    parser.add_argument("--output", type=Path, default=None, help="write to a different file (default replaces countries.AUSTRALIA)")
    parser.add_argument("--refresh", action="store_true", help="re-download the AEC boundary zip")
    args = parser.parse_args()

    snapshot = json.loads(args.snapshot.read_text(encoding="utf-8"))
    shp_path = ensure_boundaries(args.cache_dir, refresh=args.refresh)
    entry, stats = build_entry(snapshot, shp_path)

    target = args.output or args.districts
    if target.exists():
        original = json.loads(target.read_text(encoding="utf-8"))
        if args.output is None:
            other_countries = {
                key: value for key, value in original.get("countries", {}).items() if key != "AUSTRALIA"
            }
            updated = {
                **original,
                "countries": {**original.get("countries", {}), "AUSTRALIA": entry},
            }
            for key, value in other_countries.items():
                if updated["countries"][key] != value:
                    raise RuntimeError(f"builder mutated unrelated country {key}")
            for key, value in original.items():
                if key != "countries" and updated[key] != value:
                    raise RuntimeError(f"builder mutated unrelated top-level field {key}")
        else:
            updated = original
    else:
        updated = {"version": 1, "countries": {"AUSTRALIA": entry}}

    payload = {"version": 1, "countries": {"AUSTRALIA": entry}} if args.output else updated
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    target.parent.mkdir(parents=True, exist_ok=True)
    existing_mode = target.stat().st_mode & 0o777 if target.exists() else 0o644
    fd, temp_name = tempfile.mkstemp(prefix="districts-", suffix=".json", dir=target.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        os.chmod(temp_name, existing_mode)
        os.replace(temp_name, target)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)

    print(f"Wrote {target} ({target.stat().st_size:,} bytes)")
    print(
        f"AUSTRALIA: {len(entry['districts'])} House divisions, "
        f"{len(entry['groups'])} Senate groups, {sum(g['seats'] for g in entry['groups'])} Senate seats, "
        f"{stats['path_chars']:,} path chars"
    )
    print("  state divisions:", ", ".join(f"{name} {count}" for name, count in stats["state_counts"].items()))
    print("  insets:", ", ".join(f"{name} {count}" for name, count in stats["inset_counts"].items()))


if __name__ == "__main__":
    main()
