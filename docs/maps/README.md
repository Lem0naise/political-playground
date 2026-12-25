# District map provenance

This folder documents where the bundled district maps in [`src/data/districts.json`](../../src/data/districts.json) come from and how source data was turned into the SVG maps the game draws at runtime. The maps are bundled by Vite and never fetched while playing.

Three district countries have dedicated write-ups:

- [UK FPTP map](uk-fptp.md) — 650 Westminster constituencies built from ONS boundaries and calibrated to 2024 results.
- [Belgium district map](belgium.md) — 11 provinces/Brussels built from geoBoundaries `ADM2` with curated weights, blocs and 150 PR seats.
- [Singapore district map](singapore.md) — 55 planning areas from geoBoundaries `ADM2`, grouped into five `ADM1` regions with a 93-seat PR allocation and distinct per-area local profiles.

Israel also has an entry in `src/data/districts.json` built by the same script as Belgium and Singapore (geoBoundaries `ISR/ADM2`, 15 districts, curated profiles, 120 PR seats); it does not yet have a separate write-up here.

## At a glance

| | UK | Belgium | Singapore |
| --- | --- | --- | --- |
| Bundled districts | 650 constituencies | 11 provinces + Brussels | 55 planning areas |
| Group / PR layer | 12 regions, 100 PR metadata seats (not used in FPTP) | 11 one-district groups, 150 seats | 5 region groups, 93 seats |
| Boundary source | ONS Open Geography Portal, July 2024 Westminster constituencies (BUC) | geoBoundaries `BEL/ADM2` | geoBoundaries `SGP/ADM2` + `SGP/ADM1` |
| Result / calibration source | 2024 constituency results (Wikipedia + House of Commons Library) fitted to the game's engine matrix | None — hand-curated profiles, weights and seats | None — hand-curated profiles and weights, with distinct per-area local profiles and algorithmically allocated seats |
| Builder | `scripts/build-uk-district-data.py` (+ `scripts/calibrate-uk-districts.py`) | `scripts/build-district-data.py` | `scripts/build-district-data.py` |
| `mapKind` / licence recorded in data | `official` / Open Government Licence v3.0 | `admin` / geoBoundaries metadata terms | `admin` / geoBoundaries metadata terms |
| Specific verify script | `scripts/verify-uk-districts.mjs` | none | none |

## Shared format

Every country entry has the shape `CountryDistricts` from [`src/types/districts.ts`](../../src/types/districts.ts):

- `districts[]`: stable slug `id`, display `name`, numeric `weight`, `blocs` shares summing to 1, an SVG `path` in a `1000 × 700` coordinate space, and `label: [x, y]` for HTML map labels. UK districts additionally carry `nation` and `region`; Singapore districts carry `region`.
- `groups[]`: `id`, `name`, `districtIds` and `seats`, used by district-PR mode. FPTP instead gives one seat per district.
- Optional `modes`: when omitted, the setup screen offers all three modes (`national-pr`, `district-fptp`, `district-pr`); the UK entry explicitly lists only `national-pr` and `district-fptp`.
- `mapKind` and `source`: provenance shown in documentation and atlas fine print. UK is `official`; Belgium, Israel and Singapore are `admin`.

Both Python builders use the same basic projection idea: take polygon rings from GeoJSON, flatten `Polygon`/`MultiPolygon` coordinates, apply an equirectangular-style projection at the mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), scale and centre the result into `1000 × 700`, and emit rings as compact `M…L…Z` paths. Labels are approximated by the centroid of the largest surviving ring. The UK builder additionally runs iterative Douglas–Peucker simplification; the older three-country builder relies on geoBoundaries' simplified geometry. Both builders now merge their own country entries into the existing file, preserving the others.

## What was *not* used

The Ostrakon archive downloaded separately to `/data/Elections/Ostrakon` (report at `/tmp/opencode/ostrakon_report.md`) is not an input to any district map in the repository. It contains useful historical elections and geometry, but it is an unlabelled research compilation with mixed per-source licences and no party ideologies or voter-bloc model. The UK FPTP map instead uses the public ONS boundary service and the 2024 results/calibration data described in [uk-fptp.md](uk-fptp.md); Belgium and Singapore use geoBoundaries geometry plus hand-curated game constants.

## Regenerating safely

- `scripts/build-uk-district-data.py` (default) reads existing `src/data/districts.json`, replaces only `countries.UK`, and writes atomically. It needs the ONS GeoJSON (cached under `/tmp/opencode/` or downloaded), `scripts/data/uk-2024-results.json`, `scripts/data/uk-2024-matrix.json`, the model in `public/data/countries.json`, plus Python 3.10+, numpy and scipy for calibration.
- `scripts/build-district-data.py` downloads geoBoundaries data to `/tmp/opencode/geo/` if the cache is missing, then updates `BELGIUM`, `ISRAEL` and `SINGAPORE` inside `src/data/districts.json` and preserves other country entries (such as `UK`). Back up the file first anyway and diff the result; the script regenerates all three of its entries, including deterministic Singapore local profiles.
- Always finish with `npm run validate:data`, `npm run typecheck` and `npm run build`, and exercise the affected modes in the app. Do not hand-edit generated geometry; change the scripts/constants and regenerate.

See each country page for the source URLs, licences, exact constants, algorithm details and limitations.
