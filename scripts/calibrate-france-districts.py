#!/usr/bin/env python3
"""Calibrate France district bloc profiles from 2024 legislative results.

Method
------
The engine probe in scripts/data/france-2024-matrix.json provides a bloc
support matrix M[bloc][party]: the vote share (as a percentage of the whole
bloc, including non-voters) that each game voter bloc gives each France
party. From that row we derive:

    C[b] = M[b] / sum_p M[b, p]       conditional vote distribution of bloc b
    T[b] = sum_p M[b, p] / 100        relative turnout propensity of bloc b

The country model supplies national prior bloc weights w_b. The vote-share
prior for a constituency is qW[b] proportional to w_b * T[b].

For a constituency with observed target shares t (restricted to the modelled
parties and renormalised), we fit the district's bloc vote mix q on the
simplex with SLSQP:

    minimise  || C^T q - t ||^2 + lambda * || q - qW ||^2
    subject to q >= 0, sum_b q_b = 1

The district's bloc share of the electorate is s[b] proportional to q[b] / T[b],
normalised to sum 1. The country bloc weights written to the report are the
electorate-weighted average of the fitted district profiles across all 577
constituencies (using the official registered-voter totals as weights).

Target shares
-------------
By default the calibrator uses each record's ``effectiveShares`` field: the
two-round effective result built in scripts/data/france-2024-results.json.
For runoff constituencies the finalists' own first-round share keeps its
size but is split according to the official second-round result, while
eliminated candidates keep their first-round share. For constituencies won
in round one it equals the first-round shares. Pass ``--target shares`` to
fit the raw first-round shares instead.

Dependencies: Python 3.10+, numpy and scipy (scipy.optimize.minimize, SLSQP).

Run `python3 scripts/calibrate-france-districts.py --help` for options.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize

REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_RESULTS = REPO_ROOT / "scripts/data/france-2024-results.json"
DEFAULT_MATRIX = REPO_ROOT / "scripts/data/france-2024-matrix.json"
DEFAULT_MODEL = REPO_ROOT / "public/data/countries.json"
DEFAULT_LAMBDA = 0.001
DEFAULT_TARGET = "effectiveShares"

# ---------------------------------------------------------------------------
# Country configuration (the only France-specific part of the calibration maths)
# ---------------------------------------------------------------------------

FRANCE_BLOCS = (
    "metropolitan_centrists",
    "sovereigntist_populists",
    "radical_left_youth",
    "provincial_conservatives",
    "ecological_secularists",
    "socialist_heartlands",
    "communist_workers",
    "far_right_identitarians",
    "peripheral_regionalists",
)

FRANCE_PARTIES = (
    "Renaissance",
    "National Rally",
    "La France Insoumise",
    "The Republicans",
    "Socialist Party",
    "Communist Party",
    "Reconquête",
    "The Ecologists",
    "Regionalists",
)

NATION_ORDER = ("Metropolitan France", "Overseas France", "French abroad")

CONFIG: dict[str, Any] = {
    "country": "FRANCE",
    "nations": list(NATION_ORDER),
    "matrix_key": "France",
    "allowed_blocs": {nation: list(FRANCE_BLOCS) for nation in NATION_ORDER},
    "allowed_parties": {nation: list(FRANCE_PARTIES) for nation in NATION_ORDER},
    "party_aliases": {},
    "model_bloc_aliases": {},
    "winner_labels": {party: party for party in FRANCE_PARTIES} | {"Other": "Other"},
    # Fixed model prior weights for the regulariser. These are explicitly
    # hardcoded (rather than read back from the fitted country weights) so
    # reruns are deterministic and reproducible.
    "prior_weights": {
        "metropolitan_centrists": 0.2387,
        "sovereigntist_populists": 0.3035,
        "radical_left_youth": 0.1274,
        "provincial_conservatives": 0.1094,
        "ecological_secularists": 0.0508,
        "socialist_heartlands": 0.0989,
        "communist_workers": 0.0296,
        "far_right_identitarians": 0.0033,
        "peripheral_regionalists": 0.0384,
    },
    # Results file records may carry a target field chosen at runtime
    # (default "effectiveShares"; alternative "shares" = first round).
    "target_field": DEFAULT_TARGET,
    # Results already carry the full region name; kept for format parity.
    "region_names": {},
}

CANONICAL_BLOCS = list(FRANCE_BLOCS)


def slug(name: str) -> str:
    name = unicodedata.normalize("NFKD", name)
    name = "".join(ch for ch in name if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def normalize_name(name: str) -> str:
    name = unicodedata.normalize("NFKD", str(name))
    name = "".join(ch for ch in name if not unicodedata.combining(ch))
    name = name.lower().replace("&", " and ")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", name)).strip()


def load_results(path: Path) -> list[dict[str, Any]]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    results = doc.get("results") if isinstance(doc, dict) else doc
    if not isinstance(results, list) or not results:
        raise ValueError(f"{path}: expected a non-empty list of results or a {{'results': [...]}} document")
    for index, record in enumerate(results):
        for key in ("constituency", "nation", "region", "winner", "turnout", "total", "shares"):
            if key not in record:
                raise ValueError(f"{path}: result #{index} is missing {key!r}")
        if not record.get("id"):
            raise ValueError(f"{path}: result #{index} is missing its stable 'id'")
    return results


def load_model_weights(path: Path) -> dict[str, float]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    country = (doc.get("country") or doc.get(CONFIG["country"]) or doc) if isinstance(doc, dict) else None
    blocs = None
    if isinstance(country, dict):
        blocs = country.get("blocs")
    if blocs is None and isinstance(doc, dict):
        blocs = doc.get("blocs")
    if isinstance(blocs, list):
        weights = {
            str(bloc["id"]): float(bloc["weight"])
            for bloc in blocs
            if isinstance(bloc, dict) and "id" in bloc and "weight" in bloc
        }
    elif isinstance(blocs, dict):
        weights = {}
        for bloc_id, value in blocs.items():
            if isinstance(value, dict):
                value = value.get("weight")
            if value is not None:
                weights[str(bloc_id)] = float(value)
    else:
        raise ValueError(f"{path}: could not find a country bloc list with id/weight fields")
    if not weights:
        raise ValueError(f"{path}: model contains no bloc weights")
    return weights


def load_support_matrix(path: Path) -> dict[str, dict[str, dict[str, float]]]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    matrices = doc.get("matrices") if isinstance(doc, dict) else None
    if matrices is None:
        matrices = doc
    if not isinstance(matrices, dict) or not matrices:
        raise ValueError(f"{path}: expected a support matrix document with a 'matrices' mapping")
    return matrices


def model_bloc_weight(
    bloc_id: str,
    model_weights: dict[str, float],
    aliases: dict[str, tuple[str, ...]],
) -> float:
    if model_weights.get(bloc_id, 0.0) > 0:
        return float(model_weights[bloc_id])
    values = [
        float(model_weights[alias])
        for alias in aliases.get(bloc_id, ())
        if model_weights.get(alias, 0.0) > 0
    ]
    if values:
        return sum(values)
    raise ValueError(
        f"model has no positive weight for bloc {bloc_id!r} "
        f"(aliases checked: {', '.join(aliases.get(bloc_id, ())) or 'none'})"
    )


def electorate_weight(record: dict[str, Any]) -> int:
    """Official registered electorate when present, else votes cast / turnout."""
    if record.get("registered") is not None:
        registered = float(record["registered"])
        if registered <= 0:
            raise ValueError(f"{record['constituency']}: non-positive registered electorate")
        return max(1000, int(round(registered)))
    turnout = float(record["turnout"])
    total = float(record["total"])
    if turnout <= 0 or total <= 0:
        raise ValueError(f"{record['constituency']}: non-positive turnout/total")
    return max(1000, int(round(total / (turnout / 100.0))))


def round_simplex(
    shares: dict[str, float], decimals: int = 4, min_value: float = 0.00005
) -> dict[str, float]:
    """Round non-negative shares to fixed decimals and preserve an exact sum of 1."""
    kept = {key: float(value) for key, value in shares.items() if float(value) >= min_value}
    if not kept:
        raise ValueError("cannot round an empty share distribution")
    total = sum(kept.values())
    if total <= 0:
        raise ValueError("share distribution has zero total")
    rounded = {key: round(value / total, decimals) for key, value in kept.items()}
    rounded = {key: value for key, value in rounded.items() if value > 0}
    if not rounded:
        largest = max(kept, key=kept.get)
        return {largest: 1.0}
    residual = round(1.0 - sum(rounded.values()), decimals)
    if residual:
        largest = max(rounded, key=lambda key: rounded[key])
        rounded[largest] = round(rounded[largest] + residual, decimals)
    return rounded


def build_nation_matrices(
    config: dict[str, Any],
    support_matrix: dict[str, dict[str, dict[str, float]]],
    model_weights: dict[str, float],
) -> dict[str, dict[str, Any]]:
    aliases = config["model_bloc_aliases"]
    prior_weights_cfg = config.get("prior_weights") or {}
    matrix_key = config.get("matrix_key", "France")
    if matrix_key not in support_matrix:
        raise ValueError(f"support matrix has no entry for {matrix_key!r}")
    matrix = support_matrix[matrix_key]

    nations: dict[str, dict[str, Any]] = {}
    for nation in config["nations"]:
        parties = list(config["allowed_parties"][nation])
        blocs = list(config["allowed_blocs"][nation])
        conditional_rows: list[np.ndarray] = []
        turnout_propensities: list[float] = []
        prior_weights: list[float] = []
        missing_blocs: list[str] = []
        for bloc in blocs:
            row = matrix.get(bloc)
            if isinstance(row, dict):
                values = np.array([float(row.get(party, 0.0) or 0.0) for party in parties], dtype=float)
            else:
                pieces: list[tuple[float, np.ndarray]] = []
                for alias in aliases.get(bloc, ()):
                    alias_row = matrix.get(alias)
                    alias_weight = float(model_weights.get(alias, 0.0) or 0.0)
                    if not isinstance(alias_row, dict) or alias_weight <= 0:
                        continue
                    alias_values = np.array(
                        [float(alias_row.get(party, 0.0) or 0.0) for party in parties], dtype=float
                    )
                    if float(alias_values.sum()) > 0:
                        pieces.append((alias_weight, alias_values))
                if not pieces:
                    missing_blocs.append(bloc)
                    continue
                weight_sum = sum(weight for weight, _ in pieces)
                values = sum(weight * piece for weight, piece in pieces) / weight_sum
            total = float(values.sum())
            if total <= 0:
                raise ValueError(f"support matrix row {matrix_key}/{bloc} has no support for allowed parties")
            conditional_rows.append(values / total)
            turnout_propensities.append(total / 100.0)
            prior_weights.append(float(prior_weights_cfg.get(bloc, model_bloc_weight(bloc, model_weights, aliases))))
        if missing_blocs:
            missing = ", ".join(missing_blocs)
            raise ValueError(f"support matrix {matrix_key} is missing blocs: {missing}")
        nations[nation] = {
            "parties": parties,
            "blocs": blocs,
            "conditional": np.array(conditional_rows, dtype=float),  # B x P
            "turnout": np.array(turnout_propensities, dtype=float),  # B
            "prior_weight": np.array(prior_weights, dtype=float),  # B
        }
    return nations


def fit_district(
    target_shares: np.ndarray,
    nation_model: dict[str, Any],
    lam: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Fit district bloc vote mix q and return (bloc shares of electorate, predicted shares)."""
    conditional = nation_model["conditional"]
    turnout = nation_model["turnout"]
    prior_weight = nation_model["prior_weight"]
    prior_weight = prior_weight / prior_weight.sum()
    vote_prior = prior_weight * turnout
    vote_prior = vote_prior / vote_prior.sum()

    def objective(q: np.ndarray) -> float:
        predicted = conditional.T @ q
        return float(np.sum((predicted - target_shares) ** 2) + lam * np.sum((q - vote_prior) ** 2))

    result = minimize(
        objective,
        vote_prior,
        method="SLSQP",
        bounds=[(0.0, 1.0)] * len(nation_model["blocs"]),
        constraints={"type": "eq", "fun": lambda q: float(np.sum(q) - 1.0)},
        options={"maxiter": 200, "ftol": 1e-10},
    )
    q = np.asarray(result.x, dtype=float)
    if q.shape != vote_prior.shape or not np.all(np.isfinite(q)):
        raise RuntimeError("SLSQP did not return a finite bloc mix")
    q = np.clip(q, 0.0, None)
    if q.sum() <= 0:
        raise RuntimeError("SLSQP returned an all-zero bloc mix")
    q = q / q.sum()
    predicted = conditional.T @ q
    shares = q / turnout
    shares = np.clip(shares, 0.0, None)
    shares = shares / shares.sum()
    return shares, predicted


def summarize_seats(counter: Counter[str]) -> dict[str, int]:
    return {party: int(count) for party, count in sorted(counter.items(), key=lambda item: (-item[1], item[0]))}


def calibrate(
    config: dict[str, Any],
    model_weights: dict[str, float],
    support_matrix: dict[str, dict[str, dict[str, float]]],
    results: list[dict[str, Any]],
    lam: float,
    target_field: str = DEFAULT_TARGET,
    input_paths: dict[str, str] | None = None,
) -> dict[str, Any]:
    if lam < 0:
        raise ValueError("lambda must be non-negative")
    nations = build_nation_matrices(config, support_matrix, model_weights)
    aliases = config["party_aliases"]
    winner_labels = config["winner_labels"]

    normalized_ids: dict[str, str] = {}
    ordered_results = sorted(results, key=lambda record: (str(record["id"]), str(record["constituency"])))
    for record in ordered_results:
        district_id = str(record["id"])
        if not district_id or not re.fullmatch(r"[a-z0-9-]+", district_id):
            raise ValueError(f"invalid district id {district_id!r} for {record['constituency']!r}")
        if district_id in normalized_ids:
            raise ValueError(
                f"duplicate district id {district_id!r}: {normalized_ids[district_id]!r} and {record['constituency']!r}"
            )
        normalized_ids[district_id] = str(record["constituency"])
        if record["nation"] not in nations:
            raise ValueError(f"{record['constituency']}: unknown nation {record['nation']!r}")
        if target_field not in record:
            raise ValueError(f"{record['constituency']}: missing target field {target_field!r}")

    districts: list[dict[str, Any]] = []
    all_errors: list[float] = []
    per_nation_errors: dict[str, list[float]] = defaultdict(list)
    per_nation_comparable = Counter()
    per_nation_matches = Counter()
    actual_seats: Counter[str] = Counter()
    predicted_seats: Counter[str] = Counter()
    country_weight_sums: dict[str, float] = {bloc: 0.0 for bloc in CANONICAL_BLOCS}
    total_electorate_weight = 0

    for record in ordered_results:
        district_id = str(record["id"])
        nation = str(record["nation"])
        nation_model = nations[nation]
        parties = nation_model["parties"]
        blocs = nation_model["blocs"]

        raw_shares = {str(key): float(value or 0.0) for key, value in record[target_field].items()}
        allowed: dict[str, float] = {}
        for source_label, value in raw_shares.items():
            party = aliases.get(source_label, source_label)
            if party in parties:
                allowed[party] = allowed.get(party, 0.0) + value
        target = np.array([allowed.get(party, 0.0) for party in parties], dtype=float)
        target_total = float(target.sum())
        if target_total <= 0:
            raise ValueError(f"{record['constituency']}: no shares for allowed parties")
        target = target / target_total

        shares, predicted = fit_district(target, nation_model, lam)
        rounded_blocs = round_simplex({bloc: float(shares[index]) for index, bloc in enumerate(blocs)}, 4)
        rounded_blocs = {bloc: rounded_blocs[bloc] for bloc in blocs if bloc in rounded_blocs}

        target_map = {party: round(float(target[index]), 5) for index, party in enumerate(parties)}
        predicted_map = {party: round(float(predicted[index]), 5) for index, party in enumerate(parties)}
        errors = np.abs(predicted - target)
        error = float(errors.mean())
        all_errors.append(error)
        per_nation_errors[nation].append(error)

        actual_winner = winner_labels.get(str(record["winner"]), str(record["winner"]))
        predicted_winner = parties[int(np.argmax(predicted))]
        comparable = actual_winner in parties
        matched = bool(comparable and actual_winner == predicted_winner)
        actual_seats[actual_winner] += 1
        predicted_seats[predicted_winner] += 1
        if comparable:
            per_nation_comparable[nation] += 1
            if matched:
                per_nation_matches[nation] += 1

        weight = electorate_weight(record)
        total_electorate_weight += weight
        for bloc, share in rounded_blocs.items():
            country_weight_sums[bloc] = country_weight_sums.get(bloc, 0.0) + share * weight

        region = str(record.get("region", nation))
        region = config.get("region_names", {}).get(region, region)
        districts.append(
            {
                "id": district_id,
                "name": str(record["constituency"]),
                "nation": nation,
                "region": region,
                "weight": weight,
                "blocs": rounded_blocs,
                "fit": {
                    "meanAbsError": round(error, 6),
                    "target": target_map,
                    "predicted": predicted_map,
                    "actualWinner": actual_winner,
                    "predictedWinner": predicted_winner,
                    "winnerMatched": matched if comparable else None,
                },
            }
        )

    if total_electorate_weight <= 0:
        raise RuntimeError("total electorate weight is zero")

    raw_country_weights = {
        bloc: country_weight_sums.get(bloc, 0.0) / total_electorate_weight
        for bloc in CANONICAL_BLOCS
    }
    country_bloc_weights = round_simplex(raw_country_weights, 4)
    country_bloc_weights = {
        bloc: country_bloc_weights[bloc] for bloc in CANONICAL_BLOCS if bloc in country_bloc_weights
    }

    for district in districts:
        total = sum(district["blocs"].values())
        if abs(total - 1.0) > 1e-6:
            raise RuntimeError(f"{district['id']}: rounded blocs sum to {total}")

    total_comparable = int(sum(per_nation_comparable.values()))
    total_matches = int(sum(per_nation_matches.values()))

    per_nation_summary: dict[str, Any] = {}
    for nation in config["nations"]:
        nation_districts = [district for district in districts if district["nation"] == nation]
        errors = per_nation_errors.get(nation, [])
        comparable = int(per_nation_comparable.get(nation, 0))
        matches = int(per_nation_matches.get(nation, 0))
        actual_for_nation = Counter(district["fit"]["actualWinner"] for district in nation_districts)
        predicted_for_nation = Counter(district["fit"]["predictedWinner"] for district in nation_districts)
        per_nation_summary[nation] = {
            "districts": len(nation_districts),
            "meanAbsError": round(float(np.mean(errors)), 6) if errors else None,
            "meanAbsErrorPct": round(float(np.mean(errors)) * 100.0, 3) if errors else None,
            "p95AbsError": round(float(np.quantile(errors, 0.95)), 6) if errors else None,
            "winnerComparable": comparable,
            "winnerMatches": matches,
            "winnerAgreement": round(matches / comparable, 4) if comparable else None,
            "actualSeats": summarize_seats(actual_for_nation),
            "predictedSeats": summarize_seats(predicted_for_nation),
        }

    summary = {
        "districtCount": len(districts),
        "totalElectorateWeight": total_electorate_weight,
        "meanAbsError": round(float(np.mean(all_errors)), 6),
        "meanAbsErrorPct": round(float(np.mean(all_errors)) * 100.0, 3),
        "medianAbsError": round(float(np.median(all_errors)), 6),
        "p95AbsError": round(float(np.quantile(all_errors, 0.95)), 6),
        "maxAbsError": round(float(np.max(all_errors)), 6),
        "winnerComparable": total_comparable,
        "winnerMatches": total_matches,
        "winnerAgreement": round(total_matches / total_comparable, 4) if total_comparable else None,
        "actualSeats": summarize_seats(actual_seats),
        "predictedSeats": summarize_seats(predicted_seats),
        "perNation": per_nation_summary,
    }

    report: dict[str, Any] = {
        "schemaVersion": 1,
        "country": config["country"],
        "method": {
            "objective": "||C^T q - t||^2 + lambda * ||q - qW||^2, q >= 0, sum(q) = 1 (SLSQP)",
            "blocShare": "s_b proportional to q_b / turnout_b, normalised to sum 1",
            "countryBlocWeights": "electorate-weighted mean of rounded district bloc profiles across all districts",
            "countryWeightBlocOrder": CANONICAL_BLOCS,
            "targetField": target_field,
            "targetNote": (
                "effectiveShares = two-round effective constituency shares (finalists split their combined "
                "first-round share by the official second-round result; eliminated candidates keep their "
                "first-round share; round-one winners use first-round shares)"
                if target_field == "effectiveShares"
                else "shares = first-round vote shares by game party"
            ),
        },
        "inputs": {
            **(input_paths or {}),
            "lambda": lam,
        },
        "countryBlocWeights": country_bloc_weights,
        "summary": summary,
        "districts": districts,
    }
    return report


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Fit France district bloc profiles to 2024 legislative constituency results using a "
            "bloc support matrix and model prior weights, then write a profile/fit report."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  python3 scripts/calibrate-france-districts.py --output /tmp/opencode/france-calibration.json\n"
            "  python3 scripts/calibrate-france-districts.py --target shares --pretty \\\n"
            "      --output /tmp/opencode/france-calibration-t1.json\n"
        ),
    )
    parser.add_argument("--results", type=Path, default=DEFAULT_RESULTS, help="reference results JSON (default: %(default)s)")
    parser.add_argument("--matrix", type=Path, default=DEFAULT_MATRIX, help="bloc support matrix JSON from engine probe (default: %(default)s)")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="country model JSON with bloc weights (default: %(default)s)")
    parser.add_argument("--target", choices=("effectiveShares", "shares"), default=DEFAULT_TARGET, help="results share field to fit (default: %(default)s)")
    parser.add_argument("--lambda", dest="lam", type=float, default=DEFAULT_LAMBDA, help="L2 prior regularisation strength >= 0 (default: %(default)s)")
    parser.add_argument("--output", type=Path, default=None, help="write profile/fit report JSON here (default: print JSON to stdout)")
    parser.add_argument("--pretty", action="store_true", help="indent output JSON (larger files; default is compact)")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if args.lam < 0:
        parser.error("--lambda must be >= 0")
    try:
        results = load_results(args.results)
        model_weights = load_model_weights(args.model)
        support_matrix = load_support_matrix(args.matrix)
        report = calibrate(
            CONFIG,
            model_weights,
            support_matrix,
            results,
            args.lam,
            target_field=args.target,
            input_paths={
                "results": str(args.results),
                "matrix": str(args.matrix),
                "model": str(args.model),
            },
        )
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1

    payload = json.dumps(report, ensure_ascii=False, indent=2 if args.pretty else None, separators=None if args.pretty else (",", ":"))
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload + ("" if not args.pretty else "\n"), encoding="utf-8")
    else:
        sys.stdout.write(payload + "\n")

    summary = report["summary"]
    weights = ", ".join(f"{bloc}={share:.4f}" for bloc, share in report["countryBlocWeights"].items())
    top_seats = ", ".join(f"{party} {count}" for party, count in list(summary["predictedSeats"].items())[:8])
    print(
        f"Calibrated {summary['districtCount']} FRANCE districts ({args.target}, lambda={args.lam}): "
        f"mean abs share error {summary['meanAbsError']:.4f} ({summary['meanAbsErrorPct']:.2f} pp), "
        f"p95 {summary['p95AbsError']:.4f}, winner agreement {summary['winnerMatches']}/{summary['winnerComparable']} "
        f"({(summary['winnerAgreement'] or 0) * 100:.1f}%)",
        file=sys.stderr,
    )
    print(f"Country bloc weights: {weights}", file=sys.stderr)
    print(f"Predicted seats: {top_seats}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
