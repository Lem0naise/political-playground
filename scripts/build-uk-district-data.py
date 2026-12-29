#!/usr/bin/env python3
"""Build the UK CountryDistricts entry for src/data/districts.json.

Pipeline
--------
1. Load (or download) the ONS "Westminster Parliamentary Constituencies July
   2024 Boundaries UK BGC" (Generalised Clipped) GeoJSON. The default cache path
   is /tmp/opencode/Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC.geojson;
   if it is absent the script fetches it from the ONS ArcGIS FeatureServer.
2. Read the committed 2024 results reference at scripts/data/uk-2024-results.json.
3. Obtain calibrated district bloc profiles either from --calibration or by
   running scripts/calibrate-uk-districts.py with a country bloc model and a
   per-nation bloc support matrix.
4. Project the constituency polygons into the app's 1000x700 SVG map space,
   simplify them into compact paths, derive approximate electorate weights
   (votes cast / turnout), assign nation and region, and group districts by
   region for district-PR metadata.
5. Read the existing districts JSON and replace ONLY its "UK" entry, preserving
   every other country and top-level field. Write the merged document to
   --output atomically.

Dependencies: Python 3.10+ standard library. Calibration additionally needs
numpy and scipy (see scripts/calibrate-uk-districts.py).

Run `python3 scripts/build-uk-district-data.py --help` for all options.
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
import unicodedata
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
CALIBRATE_SCRIPT = REPO_ROOT / "scripts/calibrate-uk-districts.py"
DEFAULT_RESULTS = REPO_ROOT / "scripts/data/uk-2024-results.json"
DEFAULT_GEOJSON = Path(
    "/tmp/opencode/Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC.geojson"
)
DEFAULT_MATRIX = REPO_ROOT / "scripts/data/uk-2024-matrix.json"
DEFAULT_MODEL = REPO_ROOT / "public/data/countries.json"
DEFAULT_LAMBDA = 0.001
DEFAULT_EXISTING = REPO_ROOT / "src/data/districts.json"
DEFAULT_OUTPUT = DEFAULT_EXISTING

SOURCE_URL = (
    "https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/"
    "Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC/FeatureServer/0"
)
DOWNLOAD_URL = (
    SOURCE_URL
    + "/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=650"
)
SOURCE_META = {
    "source": "ONS Open Geography Portal",
    "url": SOURCE_URL,
    "license": "Open Government Licence v3.0",
    "note": "2024 parliamentary constituencies from the ONS Generalised Clipped (BGC) boundaries, projected and simplified for display; results reference House of Commons Library/Wikipedia 2024 general election data.",
}

MAP_WIDTH = 1000
MAP_HEIGHT = 700
MAP_PADDING = 12.0
SIMPLIFY_TOLERANCE = 0.12
MIN_RING_AREA = 0.04
COORD_PRECISION = 2
PR_GROUP_SEATS_TOTAL = 100

ENGLAND_REGIONS = {
    "SE": "South East",
    "LND": "London",
    "NW": "North West",
    "E": "East of England",
    "SW": "South West",
    "WM": "West Midlands",
    "YTH": "Yorkshire and the Humber",
    "EM": "East Midlands",
    "NE": "North East",
}
REGION_NAMES = {
    **ENGLAND_REGIONS,
    "Scotland": "Scotland",
    "Wales": "Wales",
    "Northern Ireland": "Northern Ireland",
}
# Canonical region ordering used for deterministic groups and seats.
REGION_ORDER = (
    "South East",
    "West Midlands",
    "North West",
    "East Midlands",
    "London",
    "Yorkshire and the Humber",
    "East of England",
    "South West",
    "North East",
    "Northern Ireland",
    "Scotland",
    "Wales",
)
NATIONS = {"England", "Scotland", "Wales", "Northern Ireland"}


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def normalize_name(name: str) -> str:
    """Case/accent-insensitive constituency key (ONS writes Glyndwr, refs Glyndŵr)."""
    name = name.replace("Glyndŵr", "Glyndwr")
    name = unicodedata.normalize("NFKD", name)
    name = "".join(ch for ch in name if not unicodedata.combining(ch))
    name = name.lower().replace("&", " and ")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", name)).strip()


def load_geojson(path: Path, refresh: bool) -> dict[str, Any]:
    if refresh or not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"Fetching ONS constituencies -> {path}", file=sys.stderr)
        request = urllib.request.Request(
            DOWNLOAD_URL,
            headers={
                "User-Agent": "political-playground-uk-district-builder/1.0",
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
            raise RuntimeError(f"could not download ONS GeoJSON from {DOWNLOAD_URL}: {error}") from error
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"could not read GeoJSON cache {path}: {error}") from error
    features = document.get("features") if isinstance(document, dict) else None
    if not isinstance(features, list) or not features:
        raise RuntimeError(f"{path}: expected a GeoJSON FeatureCollection with features")
    return document


def load_results_index(path: Path) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    document = json.loads(path.read_text(encoding="utf-8"))
    results = document.get("results") if isinstance(document, dict) else document
    if not isinstance(results, list) or not results:
        raise ValueError(f"{path}: expected a non-empty results list or {{'results': [...]}} document")
    index: dict[str, dict[str, Any]] = {}
    for position, record in enumerate(results):
        for key in ("constituency", "nation", "region", "turnout", "total", "shares"):
            if key not in record:
                raise ValueError(f"{path}: result #{position} is missing {key!r}")
        key = normalize_name(str(record["constituency"]))
        if not key:
            raise ValueError(f"{path}: result #{position} has an empty constituency name")
        if key in index:
            raise ValueError(f"{path}: duplicate constituency {record['constituency']!r}")
        index[key] = record
    return index, results


def electorate_weight(record: dict[str, Any]) -> int:
    """Approximate electorate: votes cast divided by turnout fraction."""
    try:
        turnout = float(record["turnout"])
        total = float(record["total"])
    except (TypeError, ValueError) as error:
        raise ValueError(f"{record.get('constituency', '?')}: invalid turnout/total") from error
    if turnout <= 0 or total <= 0:
        raise ValueError(f"{record.get('constituency', '?')}: turnout and total must be positive")
    return max(1000, int(round(total / (turnout / 100.0))))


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
        name = str(entry.get("name", district_id))
        by_id[district_id] = blocs
        by_name[normalize_name(name)] = blocs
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
    with tempfile.TemporaryDirectory(prefix="uk-calibration-") as temporary_dir:
        calibration_path = Path(temporary_dir) / "uk-calibration.json"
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


def make_projection(
    features: list[dict[str, Any]], width: int, height: int, padding: float,
    coord_precision: int = COORD_PRECISION,
):
    xs: list[float] = []
    ys: list[float] = []
    for feature in features:
        geometry = feature["geometry"]
        for ring in iter_rings(geometry["coordinates"], geometry["type"]):
            for x, y in ring:
                xs.append(float(x))
                ys.append(float(y))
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
    scale = min((width - 2.0 * padding) / span_x, (height - 2.0 * padding) / span_y)
    offset_x = (width - span_x * scale) / 2.0
    offset_y = (height - span_y * scale) / 2.0

    def transform(lon: float, lat: float) -> tuple[float, float]:
        x = (float(lon) * cos_lat - min_x) * scale + offset_x
        y = (-float(lat) - min_y) * scale + offset_y
        return (round(x, coord_precision), round(y, coord_precision))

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


def largest_remainder(weights: dict[str, int | float], total: int) -> dict[str, int]:
    raw = {key: float(value) / sum(weights.values()) * total for key, value in weights.items()}
    allocation = {key: max(1, int(math.floor(value))) for key, value in raw.items()}
    while sum(allocation.values()) > total:
        key = min(
            (key for key in allocation if allocation[key] > 1),
            key=lambda key: raw[key] - allocation[key],
        )
        allocation[key] -= 1
    while sum(allocation.values()) < total:
        key = max(raw, key=lambda key: raw[key] - allocation[key])
        allocation[key] += 1
    return allocation


def build_uk_config(
    geojson: dict[str, Any],
    ref_index: dict[str, dict[str, Any]],
    calibration_by_id: dict[str, dict[str, float]],
    calibration_by_name: dict[str, dict[str, float]],
    args: argparse.Namespace,
) -> dict[str, Any]:
    features = list(geojson["features"])
    if len(features) != 650:
        print(f"Warning: expected 650 ONS features, found {len(features)}", file=sys.stderr)

    # Deterministic processing/order independent of source feature order.
    prepared: list[tuple[str, str, dict[str, Any]]] = []
    seen_feature_names: set[str] = set()
    for feature in features:
        properties = feature.get("properties") or {}
        raw_name = properties.get("PCON24NM")
        if not raw_name:
            raise ValueError("ONS feature is missing PCON24NM")
        name = str(raw_name).strip()
        key = normalize_name(name)
        if key in seen_feature_names:
            raise ValueError(f"duplicate ONS constituency name {name!r}")
        seen_feature_names.add(key)
        prepared.append((slug(name), name, feature))
    prepared.sort(key=lambda item: (item[0], item[1]))
    sorted_features = [feature for _, _, feature in prepared]

    transform = make_projection(
        sorted_features, args.width, args.height, args.padding, args.coord_precision
    )
    districts: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    matched_ref_keys: set[str] = set()

    for district_id, name, feature in prepared:
        if not re.fullmatch(r"[a-z0-9-]+", district_id):
            raise ValueError(f"invalid district id {district_id!r} for {name!r}")
        if district_id in seen_ids:
            raise ValueError(f"duplicate district id {district_id!r}")
        seen_ids.add(district_id)
        key = normalize_name(name)
        record = ref_index.get(key)
        if record is None:
            raise ValueError(f"no 2024 result record matched ONS constituency {name!r}")
        matched_ref_keys.add(key)

        nation = str(record["nation"])
        if nation not in NATIONS:
            raise ValueError(f"{name}: unknown nation {nation!r}")
        region_code = str(record["region"])
        region = REGION_NAMES.get(region_code)
        if region is None:
            raise ValueError(f"{name}: unknown region code {region_code!r}")
        if nation == "England" and region_code not in ENGLAND_REGIONS:
            raise ValueError(f"{name}: expected an English region code, got {region_code!r}")
        if nation != "England" and region != nation:
            raise ValueError(f"{name}: region {region!r} does not match nation {nation!r}")

        blocs = calibration_by_id.get(district_id) or calibration_by_name.get(key)
        if blocs is None:
            raise ValueError(f"calibration output has no profile for {name!r}")
        if abs(sum(blocs.values()) - 1.0) > 0.001:
            raise ValueError(f"{name}: calibration blocs do not sum to 1")

        weight = electorate_weight(record)
        path, label = geometry_to_path_and_label(
            feature["geometry"], transform, args.min_ring_area, args.simplify_tolerance
        )
        districts.append(
            {
                "id": district_id,
                "name": name,
                "weight": weight,
                "nation": nation,
                "region": region,
                "blocs": blocs,
                "path": path,
                "label": label,
            }
        )

    unmatched_results = [record["constituency"] for key, record in ref_index.items() if key not in matched_ref_keys]
    if unmatched_results:
        raise ValueError(
            f"reference results contain {len(unmatched_results)} constituencies not in the GeoJSON "
            f"(e.g. {', '.join(map(str, unmatched_results[:3]))})"
        )

    districts.sort(key=lambda district: district["id"])
    region_district_ids: dict[str, list[str]] = defaultdict(list)
    for district in districts:
        region_district_ids[district["region"]].append(district["id"])
    for identifiers in region_district_ids.values():
        identifiers.sort()

    ordered_regions = [region for region in REGION_ORDER if region in region_district_ids]
    ordered_regions += sorted(set(region_district_ids) - set(ordered_regions))
    region_weights = {
        region: sum(
            district["weight"] for district in districts if district["region"] == region
        )
        for region in ordered_regions
    }
    seat_allocation = largest_remainder(region_weights, PR_GROUP_SEATS_TOTAL)
    groups = [
        {
            "id": slug(region),
            "name": region,
            "districtIds": region_district_ids[region],
            "seats": seat_allocation[region],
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


def merge_countries(existing_path: Path, output_path: Path, uk_config: dict[str, Any], pretty: bool) -> dict[str, Any]:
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
    countries["UK"] = uk_config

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
            "Build the UK district map entry (650 Westminster constituencies) from ONS "
            "boundaries, 2024 reference results and calibrated bloc profiles, then merge "
            "it into districts.json without changing other countries."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  # test without touching the bundled data\n"
            "  python3 scripts/build-uk-district-data.py --output /tmp/opencode/districts-uk.json\n\n"
            "  # reuse an existing calibration report\n"
            "  python3 scripts/build-uk-district-data.py --calibration /tmp/opencode/uk-calibration.json\n\n"
            "  # overwrite the UK entry in the bundled data (other countries are preserved)\n"
            "  python3 scripts/build-uk-district-data.py\n\n"
            "The GeoJSON is downloaded automatically when --geojson does not exist.\n"
        ),
    )
    parser.add_argument("--geojson", type=Path, default=DEFAULT_GEOJSON, help="ONS GeoJSON cache path; downloaded if missing (default: %(default)s)")
    parser.add_argument("--refresh", action="store_true", help="download the ONS GeoJSON again even if the cache exists")
    parser.add_argument("--results", type=Path, default=DEFAULT_RESULTS, help="2024 reference results JSON (default: %(default)s)")
    parser.add_argument("--calibration", type=Path, default=None, help="precomputed calibration report JSON; skips running calibration")
    parser.add_argument("--calibration-out", type=Path, default=None, help="if calibration runs, save its full report here")
    parser.add_argument("--matrix", type=Path, default=DEFAULT_MATRIX, help="per-nation bloc support matrix JSON passed to calibration (default: %(default)s)")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="country bloc model JSON passed to calibration (default: %(default)s)")
    parser.add_argument("--lambda", dest="lam", type=float, default=DEFAULT_LAMBDA, help="calibration regularisation strength (default: %(default)s)")
    parser.add_argument("--existing", type=Path, default=DEFAULT_EXISTING, help="existing districts JSON to merge into (default: %(default)s)")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="output districts JSON path (default: %(default)s)")
    parser.add_argument("--width", type=int, default=MAP_WIDTH, help="SVG map viewBox width (default: %(default)s)")
    parser.add_argument("--height", type=int, default=MAP_HEIGHT, help="SVG map viewBox height (default: %(default)s)")
    parser.add_argument("--padding", type=float, default=MAP_PADDING, help="map padding in SVG units (default: %(default)s)")
    parser.add_argument("--simplify-tolerance", type=float, default=SIMPLIFY_TOLERANCE, help="Douglas-Peucker tolerance in SVG units (default: %(default)s)")
    parser.add_argument("--min-ring-area", type=float, default=MIN_RING_AREA, help="drop polygon rings smaller than this projected area (default: %(default)s)")
    parser.add_argument("--coord-precision", type=int, default=COORD_PRECISION, help="decimal places for projected SVG coordinates (default: %(default)s)")
    parser.add_argument("--pretty", action="store_true", help="indent output JSON (default: compact like the bundled file)")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if args.width <= 2 * args.padding or args.height <= 2 * args.padding:
        parser.error("--padding must leave positive map width and height")
    if args.simplify_tolerance < 0 or args.min_ring_area < 0:
        parser.error("--simplify-tolerance and --min-ring-area must be non-negative")
    if args.coord_precision < 0 or args.coord_precision > 4:
        parser.error("--coord-precision must be between 0 and 4")
    if args.lam < 0:
        parser.error("--lambda must be non-negative")
    try:
        geojson = load_geojson(args.geojson, args.refresh)
        ref_index, _ = load_results_index(args.results)
        calibration_by_id, calibration_by_name = obtain_calibration(args)
        uk_config = build_uk_config(
            geojson, ref_index, calibration_by_id, calibration_by_name, args
        )
        document = merge_countries(args.existing, args.output, uk_config, args.pretty)
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1

    districts = uk_config["districts"]
    groups = uk_config["groups"]
    path_bytes = sum(len(district["path"]) for district in districts)
    total_weight = sum(district["weight"] for district in districts)
    print(
        f"Wrote {args.output} ({args.output.stat().st_size} bytes): "
        f"UK {len(districts)} districts, {len(groups)} groups, "
        f"{sum(group['seats'] for group in groups)} PR seats, "
        f"{path_bytes} path bytes, total weight {total_weight}. "
        f"Countries in file: {', '.join(document['countries'])}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
