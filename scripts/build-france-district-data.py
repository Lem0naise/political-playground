#!/usr/bin/env python3
"""Build the FRANCE CountryDistricts entry for src/data/districts.json.

Pipeline
--------
1. Load (or download) the data.gouv.fr "Contours géographiques des
   circonscriptions législatives" GeoJSON (p10 generalisation, June 2024).
   The default cache path is
   /tmp/opencode/france/circonscriptions-legislatives-p10.geojson; if it is
   absent the script fetches it from the data.gouv.fr static resource URL.
2. Read the committed 2024 results reference at
   scripts/data/france-2024-results.json (577 constituencies).
3. Obtain calibrated district bloc profiles either from --calibration or by
   running scripts/calibrate-france-districts.py with the France bloc model
   and the committed per-bloc support matrix.
4. Project the 559 real constituency polygons into the app's 1000x700 SVG map
   space: metropolitan France occupies the main panel, six overseas
   territories are fitted into inset cells on the right, and the 18
   constituencies without real polygons in the contour file (seven in four
   small overseas collectivities and the eleven Français établis hors de
   France constituencies) are drawn as schematic inset tiles. Every feature
   is matched to a results record by official constituency code, simplified
   with Douglas-Peucker, and labelled with a point anchor.
5. Derive approximate weight from the official registered electorate, attach
   nation/region from the results reference, group districts by region for
   district-PR metadata, and merge ONLY countries.FRANCE into the existing
   districts JSON.

Dependencies: Python 3.10+ standard library. Calibration additionally needs
numpy and scipy (see scripts/calibrate-france-districts.py).

Run `python3 scripts/build-france-district-data.py --help` for all options.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
CALIBRATE_SCRIPT = REPO_ROOT / "scripts/calibrate-france-districts.py"
DEFAULT_RESULTS = REPO_ROOT / "scripts/data/france-2024-results.json"
DEFAULT_GEOJSON = Path("/tmp/opencode/france/circonscriptions-legislatives-p10.geojson")
DEFAULT_MATRIX = REPO_ROOT / "scripts/data/france-2024-matrix.json"
DEFAULT_MODEL = REPO_ROOT / "public/data/countries.json"
DEFAULT_LAMBDA = 0.001
DEFAULT_EXISTING = REPO_ROOT / "src/data/districts.json"
DEFAULT_OUTPUT = DEFAULT_EXISTING

SOURCE_URL = "https://www.data.gouv.fr/fr/datasets/contours-geographiques-des-circonscriptions-legislatives/"
DOWNLOAD_URL = (
    "https://static.data.gouv.fr/resources/contours-geographiques-des-circonscriptions-legislatives/"
    "20240613-191520/circonscriptions-legislatives-p10.geojson"
)
SOURCE_META = {
    "source": "data.gouv.fr — Contours géographiques des circonscriptions législatives (Ministère de l'Intérieur-derived contour file)",
    "url": SOURCE_URL,
    "license": "Licence Ouverte v2.0 (Etalab)",
    "note": (
        "577 Assemblée nationale constituencies from the 2024 French legislative election: "
        "559 real boundary polygons from the data.gouv.fr contour file plus 18 schematic inset "
        "tiles (7 constituencies in four small overseas collectivities absent from the contour "
        "file and the 11 Français établis hors de France constituencies). Results reference the "
        "2024 legislative election (Ministry of the Interior via data.gouv.fr)."
    ),
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 8.0
MAP_GAP = 6.0
SIMPLIFY_TOLERANCE = 0.45
INSET_SIMPLIFY_TOLERANCE = 0.22
MIN_RING_AREA = 0.4
INSET_MIN_RING_AREA = 0.12
BOTTOM_STRIP_HEIGHT = 56.0
RIGHT_PANEL_WIDTH = 340.0

# p10 contour file uses legacy overseas department codes; map to official codes.
GEO_DEPT_MAP = {
    "ZA": "971",  # Guadeloupe
    "ZB": "972",  # Martinique
    "ZC": "973",  # Guyane
    "ZD": "974",  # La Réunion
    "ZM": "976",  # Mayotte
    "ZS": "975",  # Saint-Pierre-et-Miquelon
}

REGION_ORDER = (
    "Auvergne-Rhône-Alpes",
    "Bourgogne-Franche-Comté",
    "Bretagne",
    "Centre-Val de Loire",
    "Corse",
    "Grand Est",
    "Hauts-de-France",
    "Île-de-France",
    "Normandie",
    "Nouvelle-Aquitaine",
    "Occitanie",
    "Pays de la Loire",
    "Provence-Alpes-Côte d'Azur",
    "Guadeloupe",
    "Martinique",
    "Guyane",
    "La Réunion",
    "Mayotte",
    "Saint-Pierre-et-Miquelon",
    "Saint-Barthélemy et Saint-Martin",
    "Wallis-et-Futuna",
    "Polynésie française",
    "Nouvelle-Calédonie",
    "Français établis hors de France",
)

# Right-panel inset order (2 columns x 5 rows). The first six have real
# polygons in the contour file; the last four are schematic tile groups.
INSET_ORDER = (
    "Guadeloupe",
    "Martinique",
    "Guyane",
    "La Réunion",
    "Mayotte",
    "Saint-Pierre-et-Miquelon",
    "Saint-Barthélemy et Saint-Martin",
    "Wallis-et-Futuna",
    "Polynésie française",
    "Nouvelle-Calédonie",
)
SCHEMATIC_REGIONS = {
    "Saint-Barthélemy et Saint-Martin",
    "Wallis-et-Futuna",
    "Polynésie française",
    "Nouvelle-Calédonie",
    "Français établis hors de France",
}
NATIONS = {"Metropolitan France", "Overseas France", "French abroad"}


def slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def load_geojson(path: Path, refresh: bool) -> dict[str, Any]:
    if refresh or not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"Fetching France constituency contours -> {path}", file=sys.stderr)
        request = urllib.request.Request(
            DOWNLOAD_URL,
            headers={
                "User-Agent": "political-playground-france-district-builder/1.0",
                "Accept": "application/geo+json, application/json",
            },
        )
        temporary = path.with_name(path.name + ".tmp")
        try:
            with urllib.request.urlopen(request, timeout=180) as response, temporary.open("wb") as output:
                shutil.copyfileobj(response, output)
            temporary.replace(path)
        except (urllib.error.URLError, OSError) as error:
            temporary.unlink(missing_ok=True)
            raise RuntimeError(f"could not download France GeoJSON from {DOWNLOAD_URL}: {error}") from error
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"could not read GeoJSON cache {path}: {error}") from error
    features = document.get("features") if isinstance(document, dict) else None
    if not isinstance(features, list) or not features:
        raise RuntimeError(f"{path}: expected a GeoJSON FeatureCollection with features")
    return document


def load_results(path: Path) -> list[dict[str, Any]]:
    document = json.loads(path.read_text(encoding="utf-8"))
    results = document.get("results") if isinstance(document, dict) else document
    if not isinstance(results, list) or not results:
        raise ValueError(f"{path}: expected a non-empty results list or {{'results': [...]}} document")
    seen: set[str] = set()
    for position, record in enumerate(results):
        for key in ("id", "constituency", "nation", "region", "registered", "turnout", "total", "shares"):
            if key not in record:
                raise ValueError(f"{path}: result #{position} is missing {key!r}")
        identifier = str(record["id"])
        if not re.fullmatch(r"[a-z0-9-]+", identifier):
            raise ValueError(f"{path}: invalid district id {identifier!r}")
        if identifier in seen:
            raise ValueError(f"{path}: duplicate district id {identifier!r}")
        seen.add(identifier)
    return results


def electorate_weight(record: dict[str, Any]) -> int:
    """Official registered electorate weight."""
    try:
        registered = float(record["registered"])
    except (TypeError, ValueError, KeyError) as error:
        raise ValueError(f"{record.get('constituency', '?')}: invalid registered electorate") from error
    if registered <= 0:
        raise ValueError(f"{record.get('constituency', '?')}: registered electorate must be positive")
    return max(1000, int(round(registered)))


def load_calibration(path: Path) -> tuple[dict[str, dict[str, float]], dict[str, dict[str, float]]]:
    document = json.loads(path.read_text(encoding="utf-8"))
    entries = document.get("districts") if isinstance(document, dict) else document
    if not isinstance(entries, list) or not entries:
        raise ValueError(f"{path}: calibration output has no district profiles")
    by_id: dict[str, dict[str, float]] = {}
    by_name: dict[str, dict[str, float]] = {}
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get("blocs"), dict):
            raise ValueError(f"{path}: calibration district entry is missing blocs")
        blocs = {str(key): float(value) for key, value in entry["blocs"].items()}
        total = sum(blocs.values())
        if not blocs or abs(total - 1.0) > 0.001:
            raise ValueError(f"{path}: calibration blocs for {entry.get('name', entry.get('id', '?'))} do not sum to 1")
        district_id = str(entry.get("id") or slug(str(entry["name"])))
        by_id[district_id] = blocs
        by_name[str(entry["name"])] = blocs
    return by_id, by_name


def run_calibration(args: argparse.Namespace, output_path: Path) -> None:
    command = [
        sys.executable,
        str(CALIBRATE_SCRIPT),
        "--results",
        str(args.results),
        "--matrix",
        str(args.matrix),
        "--model",
        str(args.model),
        "--lambda",
        str(args.lam),
        "--output",
        str(output_path),
    ]
    print("Running calibration: " + " ".join(command), file=sys.stderr)
    completed = subprocess.run(command, check=False)
    if completed.returncode != 0:
        raise RuntimeError(f"calibration failed with exit code {completed.returncode}")
    if not output_path.exists():
        raise RuntimeError(f"calibration did not write {output_path}")


def obtain_calibration(args: argparse.Namespace) -> tuple[dict[str, dict[str, float]], dict[str, dict[str, float]]]:
    if args.calibration is not None:
        return load_calibration(args.calibration)
    if args.calibration_out is not None:
        args.calibration_out.parent.mkdir(parents=True, exist_ok=True)
        run_calibration(args, args.calibration_out)
        return load_calibration(args.calibration_out)
    with tempfile.TemporaryDirectory(prefix="france-calibration-") as temporary_dir:
        calibration_path = Path(temporary_dir) / "france-calibration.json"
        run_calibration(args, calibration_path)
        return load_calibration(calibration_path)


def iter_rings(coordinates: Any, geometry_type: str):
    if geometry_type == "Polygon":
        yield from coordinates
    elif geometry_type == "MultiPolygon":
        for polygon in coordinates:
            yield from polygon
    else:
        raise ValueError(f"unsupported geometry type {geometry_type!r}")


def make_box_projection(
    features: list[dict[str, Any]],
    box: tuple[float, float, float, float],
    padding: float,
):
    """Equirectangular projection fitted uniformly into (x, y, width, height)."""
    x0, y0, width, height = box
    xs: list[float] = []
    ys: list[float] = []
    for feature in features:
        geometry = feature["geometry"]
        for ring in iter_rings(geometry["coordinates"], geometry["type"]):
            for point in ring:
                xs.append(float(point[0]))
                ys.append(float(point[1]))
    if not xs:
        raise ValueError("GeoJSON contains no polygon coordinates")
    mid_lat = (min(ys) + max(ys)) / 2.0
    cos_lat = math.cos(math.radians(mid_lat))
    projected = [(x * cos_lat, -y) for x, y in zip(xs, ys)]
    min_x = min(x for x, _ in projected)
    max_x = max(x for x, _ in projected)
    min_y = min(y for _, y in projected)
    max_y = max(y for _, y in projected)
    span_x = max_x - min_x
    span_y = max_y - min_y
    if span_x <= 0 or span_y <= 0:
        raise ValueError("GeoJSON bounds have zero extent")
    inner_w = max(1.0, width - 2.0 * padding)
    inner_h = max(1.0, height - 2.0 * padding)
    scale = min(inner_w / span_x, inner_h / span_y)
    offset_x = x0 + (width - span_x * scale) / 2.0
    offset_y = y0 + (height - span_y * scale) / 2.0

    def transform(lon: float, lat: float) -> tuple[float, float]:
        x = (float(lon) * cos_lat - min_x) * scale + offset_x
        y = (-float(lat) - min_y) * scale + offset_y
        return (round(x, 1), round(y, 1))

    return transform


def ring_area(points: list[tuple[float, float]]) -> float:
    return abs(
        sum(
            points[i][0] * points[(i + 1) % len(points)][1]
            - points[(i + 1) % len(points)][0] * points[i][1]
            for i in range(len(points))
        )
    ) / 2.0


def simplify_ring(points: list[tuple[float, float]], tolerance: float) -> list[tuple[float, float]]:
    """Iterative Douglas-Peucker simplification in projected map units."""
    if len(points) < 3:
        return points
    stack = [(0, len(points) - 1)]
    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True
    while stack:
        start, end = stack.pop()
        if end <= start + 1:
            continue
        x1, y1 = points[start]
        x2, y2 = points[end]
        dx = x2 - x1
        dy = y2 - y1
        denominator = math.hypot(dx, dy)
        if denominator == 0:
            def distance(point: tuple[float, float]) -> float:
                return math.hypot(point[0] - x1, point[1] - y1)
        else:
            def distance(point: tuple[float, float]) -> float:
                return abs(dy * (point[0] - x1) - dx * (point[1] - y1)) / denominator
        index, maximum = max(
            ((i, distance(points[i])) for i in range(start + 1, end)),
            key=lambda item: item[1],
        )
        if maximum > tolerance:
            keep[index] = True
            stack.append((start, index))
            stack.append((index, end))
    return [point for point, retained in zip(points, keep) if retained]


def geometry_to_path_and_label(
    geometry: dict[str, Any],
    transform,
    min_area: float,
    tolerance: float,
) -> tuple[str, list[float]]:
    rings: list[list[tuple[float, float]]] = []
    for ring in iter_rings(geometry["coordinates"], geometry["type"]):
        points = [transform(lon, lat) for lon, lat in ring]
        if len(points) > 3 and ring_area(points) >= min_area:
            points = simplify_ring(points, tolerance)
            if len(points) > 3:
                rings.append(points)
    if not rings:
        first_ring = next(iter_rings(geometry["coordinates"], geometry["type"]))
        rings = [simplify_ring([transform(lon, lat) for lon, lat in first_ring], tolerance)]
    largest = max(rings, key=ring_area)
    center_x = sum(point[0] for point in largest) / len(largest)
    center_y = sum(point[1] for point in largest) / len(largest)
    path = "".join(
        "M" + "L".join(f"{x} {y}" for x, y in points) + "Z"
        for points in rings
    )
    return path, [round(center_x, 1), round(center_y, 1)]


def rectangle_path(x0: float, y0: float, width: float, height: float) -> str:
    x1 = round(x0 + width, 1)
    y1 = round(y0 + height, 1)
    left = round(x0, 1)
    top = round(y0, 1)
    return f"M{left} {top}L{x1} {top}L{x1} {y1}L{left} {y1}Z"


def feature_id(feature: dict[str, Any]) -> str:
    properties = feature.get("properties") or {}
    department = str(properties.get("codeDepartement", "")).strip()
    code = str(properties.get("codeCirconscription", "")).strip()
    if not department or not code:
        raise ValueError("GeoJSON feature is missing codeDepartement/codeCirconscription")
    if department in GEO_DEPT_MAP:
        return (GEO_DEPT_MAP[department] + code[-2:]).lower()
    return code.lower()


def layout_boxes(width: int, height: int, padding: float):
    gap = MAP_GAP
    bottom_h = min(BOTTOM_STRIP_HEIGHT, height * 0.1)
    right_w = min(RIGHT_PANEL_WIDTH, width * 0.4)
    main_box = (
        padding,
        padding,
        width - right_w - 2.0 * padding - gap,
        height - bottom_h - 2.0 * padding - gap,
    )
    panel_box = (
        padding + main_box[2] + gap,
        padding,
        right_w,
        main_box[3],
    )
    strip_box = (
        padding,
        padding + main_box[3] + gap,
        width - 2.0 * padding,
        bottom_h,
    )
    return main_box, panel_box, strip_box


def grid_cells(
    box: tuple[float, float, float, float],
    cols: int,
    rows: int,
    gap: float,
    padding: float = 0.0,
) -> list[tuple[float, float, float, float]]:
    x0, y0, width, height = box
    inner_x = x0 + padding
    inner_y = y0 + padding
    inner_w = width - 2.0 * padding
    inner_h = height - 2.0 * padding
    cell_w = (inner_w - gap * (cols - 1)) / cols
    cell_h = (inner_h - gap * (rows - 1)) / rows
    cells: list[tuple[float, float, float, float]] = []
    for row in range(rows):
        for col in range(cols):
            cells.append((
                inner_x + col * (cell_w + gap),
                inner_y + row * (cell_h + gap),
                cell_w,
                cell_h,
            ))
    return cells


def build_france_config(
    geojson: dict[str, Any],
    results: list[dict[str, Any]],
    calibration_by_id: dict[str, dict[str, float]],
    calibration_by_name: dict[str, dict[str, float]],
    args: argparse.Namespace,
) -> dict[str, Any]:
    features = list(geojson["features"])
    if len(features) != 559:
        print(f"Warning: expected 559 data.gouv.fr contour features, found {len(features)}", file=sys.stderr)
    results_by_id = {str(record["id"]): record for record in results}

    # Match each real GeoJSON feature to a results record.
    real_features: dict[str, dict[str, Any]] = {}
    for feature in features:
        identifier = feature_id(feature)
        if identifier not in results_by_id:
            raise ValueError(f"GeoJSON feature code {identifier!r} has no matching 2024 result")
        if identifier in real_features:
            raise ValueError(f"duplicate GeoJSON feature code {identifier!r}")
        real_features[identifier] = feature

    missing_ids = [identifier for identifier in results_by_id if identifier not in real_features]
    unexpected_missing = [
        identifier for identifier in missing_ids
        if results_by_id[identifier]["region"] not in SCHEMATIC_REGIONS
    ]
    if unexpected_missing:
        raise ValueError(
            "results missing real boundary features outside the expected schematic regions: "
            + ", ".join(unexpected_missing[:5])
        )
    print(
        f"Matched {len(real_features)} real geometry features; "
        f"{len(missing_ids)} constituencies use schematic inset tiles",
        file=sys.stderr,
    )

    main_box, panel_box, strip_box = layout_boxes(args.width, args.height, args.padding)
    main_features = [
        feature for identifier, feature in real_features.items()
        if results_by_id[identifier]["nation"] == "Metropolitan France"
    ]
    if not main_features:
        raise ValueError("GeoJSON contains no metropolitan France features")
    transform_main = make_box_projection(main_features, main_box, args.padding)
    inset_tolerance = max(0.08, args.simplify_tolerance * (INSET_SIMPLIFY_TOLERANCE / SIMPLIFY_TOLERANCE))
    inset_min_area = max(0.02, args.min_ring_area * (INSET_MIN_RING_AREA / MIN_RING_AREA))

    districts_by_id: dict[str, dict[str, Any]] = {}

    def make_district(identifier: str, path: str, label: list[float]) -> dict[str, Any]:
        record = results_by_id[identifier]
        name = str(record["constituency"])
        nation = str(record["nation"])
        region = str(record["region"])
        if nation not in NATIONS:
            raise ValueError(f"{name}: unknown nation {nation!r}")
        blocs = calibration_by_id.get(identifier) or calibration_by_name.get(name)
        if blocs is None:
            raise ValueError(f"calibration output has no profile for {name!r}")
        if abs(sum(blocs.values()) - 1.0) > 0.001:
            raise ValueError(f"{name}: calibration blocs do not sum to 1")
        return {
            "id": identifier,
            "name": name,
            "weight": electorate_weight(record),
            "nation": nation,
            "region": region,
            "blocs": blocs,
            "path": path,
            "label": label,
        }

    # Metropolitan real polygons.
    for identifier, record in results_by_id.items():
        if record["nation"] != "Metropolitan France":
            continue
        feature = real_features.get(identifier)
        if feature is None:
            raise ValueError(f"Metropolitan constituency {identifier} has no geometry")
        path, label = geometry_to_path_and_label(
            feature["geometry"], transform_main, args.min_ring_area, args.simplify_tolerance
        )
        districts_by_id[identifier] = make_district(identifier, path, label)

    # Overseas inset cells for the ten territories (real shapes or schematic tiles).
    panel_cells = grid_cells(panel_box, 2, 5, MAP_GAP, padding=2.0)
    territory_cells = dict(zip(INSET_ORDER, panel_cells))
    for region in INSET_ORDER:
        region_records = [
            record for record in results if record["nation"] == "Overseas France" and record["region"] == region
        ]
        if not region_records:
            raise ValueError(f"no results for inset region {region!r}")
        region_ids = sorted(str(record["id"]) for record in region_records)
        cell = territory_cells[region]
        real_ids = [identifier for identifier in region_ids if identifier in real_features]
        missing_region_ids = [identifier for identifier in region_ids if identifier not in real_features]
        if real_ids and missing_region_ids:
            raise ValueError(f"region {region!r} mixes real and missing geometry")
        if real_ids:
            region_features = [real_features[identifier] for identifier in real_ids]
            transform = make_box_projection(region_features, cell, min(10.0, min(cell[2], cell[3]) * 0.12))
            for identifier, feature in zip(real_ids, region_features):
                path, label = geometry_to_path_and_label(
                    feature["geometry"], transform, inset_min_area, inset_tolerance
                )
                districts_by_id[identifier] = make_district(identifier, path, label)
        else:
            # Schematic tiles for small overseas collectivities absent from the contour file.
            cols = 2 if len(region_ids) > 1 else 1
            rows = math.ceil(len(region_ids) / cols)
            inner = (
                cell[0] + 12.0,
                cell[1] + 12.0,
                max(4.0, cell[2] - 24.0),
                max(4.0, cell[3] - 24.0),
            )
            cells = grid_cells(inner, cols, rows, 4.0)
            for index, identifier in enumerate(region_ids):
                if index == len(region_ids) - 1 and len(region_ids) % cols == 1 and cols == 2:
                    # Last odd tile spans both columns.
                    row_index = index // cols
                    row_cell = cells[row_index * cols]
                    tile_x = row_cell[0]
                    tile_y = row_cell[1]
                    tile_w = inner[2]
                    tile_h = row_cell[3]
                else:
                    tile_x, tile_y, tile_w, tile_h = cells[index]
                path = rectangle_path(tile_x, tile_y, tile_w, tile_h)
                label = [round(tile_x + tile_w / 2.0, 1), round(tile_y + tile_h / 2.0, 1)]
                districts_by_id[identifier] = make_district(identifier, path, label)

    # French abroad: 11 schematic tiles across the bottom strip.
    abroad_records = [record for record in results if record["nation"] == "French abroad"]
    abroad_ids = sorted(str(record["id"]) for record in abroad_records)
    if len(abroad_ids) != 11:
        raise ValueError(f"expected 11 Français établis hors de France constituencies, found {len(abroad_ids)}")
    strip_inner_padding = 4.0
    strip_tiles = grid_cells(strip_box, len(abroad_ids), 1, 4.0, padding=strip_inner_padding)
    for identifier, (tile_x, tile_y, tile_w, tile_h) in zip(abroad_ids, strip_tiles):
        path = rectangle_path(tile_x, tile_y, tile_w, tile_h)
        label = [round(tile_x + tile_w / 2.0, 1), round(tile_y + tile_h / 2.0, 1)]
        districts_by_id[identifier] = make_district(identifier, path, label)

    if len(districts_by_id) != len(results):
        missing = sorted(set(results_by_id) - set(districts_by_id))
        raise ValueError(f"built {len(districts_by_id)} districts for {len(results)} results (missing {missing[:5]})")

    districts = [districts_by_id[identifier] for identifier in sorted(districts_by_id)]
    region_district_ids: dict[str, list[str]] = defaultdict(list)
    for district in districts:
        region_district_ids[district["region"]].append(district["id"])
    for identifiers in region_district_ids.values():
        identifiers.sort()
    unknown_regions = set(region_district_ids) - set(REGION_ORDER)
    if unknown_regions:
        raise ValueError(f"results contain unknown regions: {', '.join(sorted(unknown_regions))}")
    ordered_regions = [region for region in REGION_ORDER if region in region_district_ids]
    if set(ordered_regions) != set(region_district_ids):
        raise ValueError("region order does not cover every district region")
    # Group seats are metadata equal to the number of constituencies in the
    # region (sum 577). FPTP ignores group.seats and uses districts.length;
    # district-pr is not offered for FRANCE.
    groups = [
        {
            "id": slug(region),
            "name": region,
            "districtIds": region_district_ids[region],
            "seats": len(region_district_ids[region]),
        }
        for region in ordered_regions
    ]

    return {
        "mapKind": "official",
        "modes": ["national-pr", "district-fptp"],
        "source": dict(SOURCE_META),
        "districts": districts,
        "groups": groups,
    }


def merge_countries(existing_path: Path, output_path: Path, france_config: dict[str, Any], pretty: bool) -> dict[str, Any]:
    if existing_path.exists():
        try:
            document = json.loads(existing_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise RuntimeError(f"could not read existing districts JSON {existing_path}: {error}") from error
        if not isinstance(document, dict):
            raise RuntimeError(f"{existing_path}: expected a JSON object")
    else:
        document = {"version": 1, "countries": {}}
    document.setdefault("version", 1)
    countries = document.setdefault("countries", {})
    if not isinstance(countries, dict):
        raise RuntimeError(f"{existing_path}: 'countries' is not an object")
    countries["FRANCE"] = france_config

    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(
        document,
        ensure_ascii=False,
        indent=2 if pretty else None,
        separators=None if pretty else (",", ":"),
    )
    temporary = output_path.with_name(output_path.name + ".tmp")
    temporary.write_text(payload + ("\n" if pretty else ""), encoding="utf-8")
    temporary.replace(output_path)
    return document


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Build the FRANCE district map entry (577 Assemblée nationale constituencies) from "
            "data.gouv.fr constituency contours, 2024 reference results and calibrated bloc profiles, "
            "then merge it into districts.json without changing other countries."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  # test without touching the bundled data\n"
            "  python3 scripts/build-france-district-data.py --output /tmp/opencode/districts-france.json\n\n"
            "  # reuse an existing calibration report\n"
            "  python3 scripts/build-france-district-data.py --calibration /tmp/opencode/france-calibration.json\n\n"
            "  # overwrite the FRANCE entry in the bundled data (other countries are preserved)\n"
            "  python3 scripts/build-france-district-data.py\n\n"
            "The GeoJSON is downloaded automatically when --geojson does not exist.\n"
        ),
    )
    parser.add_argument("--geojson", type=Path, default=DEFAULT_GEOJSON, help="France GeoJSON cache path; downloaded if missing (default: %(default)s)")
    parser.add_argument("--refresh", action="store_true", help="download the France GeoJSON again even if the cache exists")
    parser.add_argument("--results", type=Path, default=DEFAULT_RESULTS, help="2024 reference results JSON (default: %(default)s)")
    parser.add_argument("--calibration", type=Path, default=None, help="precomputed calibration report JSON; skips running calibration")
    parser.add_argument("--calibration-out", type=Path, default=None, help="if calibration runs, save its full report here")
    parser.add_argument("--matrix", type=Path, default=DEFAULT_MATRIX, help="bloc support matrix JSON passed to calibration (default: %(default)s)")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="country bloc model JSON passed to calibration (default: %(default)s)")
    parser.add_argument("--lambda", dest="lam", type=float, default=DEFAULT_LAMBDA, help="calibration regularisation strength (default: %(default)s)")
    parser.add_argument("--existing", type=Path, default=DEFAULT_EXISTING, help="existing districts JSON to merge into (default: %(default)s)")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="output districts JSON path (default: %(default)s)")
    parser.add_argument("--width", type=int, default=MAP_WIDTH, help="SVG map viewBox width (default: %(default)s)")
    parser.add_argument("--height", type=int, default=MAP_HEIGHT, help="SVG map viewBox height (default: %(default)s)")
    parser.add_argument("--padding", type=float, default=MAP_PADDING, help="outer map padding in SVG units (default: %(default)s)")
    parser.add_argument("--simplify-tolerance", type=float, default=SIMPLIFY_TOLERANCE, help="Douglas-Peucker tolerance in SVG units for metropolitan polygons (default: %(default)s)")
    parser.add_argument("--min-ring-area", type=float, default=MIN_RING_AREA, help="drop metropolitan polygon rings smaller than this projected area (default: %(default)s)")
    parser.add_argument("--pretty", action="store_true", help="indent output JSON (default: compact like the bundled file)")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if args.width <= 2 * args.padding or args.height <= 2 * args.padding:
        parser.error("--padding must leave positive map width and height")
    if args.simplify_tolerance < 0 or args.min_ring_area < 0:
        parser.error("--simplify-tolerance and --min-ring-area must be non-negative")
    if args.lam < 0:
        parser.error("--lambda must be non-negative")
    try:
        geojson = load_geojson(args.geojson, args.refresh)
        results = load_results(args.results)
        calibration_by_id, calibration_by_name = obtain_calibration(args)
        france_config = build_france_config(
            geojson, results, calibration_by_id, calibration_by_name, args
        )
        document = merge_countries(args.existing, args.output, france_config, args.pretty)
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1

    districts = france_config["districts"]
    groups = france_config["groups"]
    path_bytes = sum(len(district["path"]) for district in districts)
    total_weight = sum(district["weight"] for district in districts)
    full_paths = sum(1 for district in districts if district["path"])
    print(
        f"Wrote {args.output} ({args.output.stat().st_size} bytes): "
        f"FRANCE {len(districts)} districts, {len(groups)} groups, "
        f"{sum(group['seats'] for group in groups)} group metadata seats, "
        f"{path_bytes} path bytes across {full_paths} districts, total weight {total_weight}. "
        f"Countries in file: {', '.join(document['countries'])}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
