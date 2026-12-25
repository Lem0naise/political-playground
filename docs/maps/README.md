# District map provenance

This folder documents where the bundled district maps in [`src/data/districts.json`](../../src/data/districts.json) come from and how source data was turned into the SVG maps the game draws at runtime. The maps are bundled by Vite and never fetched while playing.

Four district countries have dedicated write-ups:

- [UK FPTP map](uk-fptp.md) — 650 Westminster constituencies built from ONS boundaries and calibrated to 2024 results.
- [France FPTP map](france.md) — 577 Assemblée nationale constituencies built from data.gouv.fr contours and 2024 legislative results, covering metropolitan France, overseas constituencies and Français établis hors de France.
- [Belgium district map](belgium.md) — 11 provinces/Brussels built from geoBoundaries `ADM2` with curated weights, blocs and 150 PR seats.
- [Singapore district map](singapore.md) — 55 planning areas from geoBoundaries `ADM2`, grouped into five `ADM1` regions with a 93-seat PR allocation and distinct per-area local profiles.

Israel also has an entry in `src/data/districts.json` built by the same script as Belgium and Singapore (geoBoundaries `ISR/ADM2`, 15 districts, curated profiles, 120 PR seats); it does not yet have a separate write-up here.

## At a glance

| | UK | France | Belgium | Singapore |
| --- | --- | --- | --- | --- |
| Bundled districts | 650 constituencies | 577 constituencies (539 metropolitan, 27 overseas, 11 French abroad) | 11 provinces + Brussels | 55 planning areas |
| Group / PR layer | 12 regions, 100 PR metadata seats (not used in FPTP) | 24 regions, group seats equal district counts (577 metadata; district-pr not offered) | 11 one-district groups, 150 seats | 5 region groups, 93 seats |
| Boundary source | ONS Open Geography Portal, July 2024 Westminster constituencies (BUC) | data.gouv.fr `Contours géographiques des circonscriptions législatives` (`p10`, June 2024): 559 real polygons + 18 schematic inset tiles | geoBoundaries `BEL/ADM2` | geoBoundaries `SGP/ADM2` + `SGP/ADM1` |
| Result / calibration source | 2024 constituency results (Wikipedia + House of Commons Library) fitted to the game's engine matrix | 2024 legislative results (Ministry of the Interior via data.gouv.fr, both rounds + candidate affiliations) fitted to the game's engine matrix | None — hand-curated profiles, weights and seats | None — hand-curated profiles and weights, with distinct per-area local profiles and algorithmically allocated seats |
| Builder | `scripts/build-uk-district-data.py` (+ `scripts/calibrate-uk-districts.py`) | `scripts/build-france-district-data.py` (+ `scripts/calibrate-france-districts.py`, `scripts/generate-france-matrix.mjs`) | `scripts/build-district-data.py` | `scripts/build-district-data.py` |
| `mapKind` / licence recorded in data | `official` / Open Government Licence v3.0 | `official` / Licence Ouverte v2.0 (Etalab) | `admin` / geoBoundaries metadata terms | `admin` / geoBoundaries metadata terms |
| Specific verify script | `scripts/verify-uk-districts.mjs` | `scripts/verify-france-districts.mjs` | none | none |

## Shared format

Every country entry has the shape `CountryDistricts` from [`src/types/districts.ts`](../../src/types/districts.ts):

- `districts[]`: stable slug `id`, display `name`, numeric `weight`, `blocs` shares summing to 1, an SVG `path` in a `1000 × 700` coordinate space, and `label: [x, y]` for HTML map labels. UK districts carry `nation` and `region`; France districts carry `nation` (`Metropolitan France`, `Overseas France`, `French abroad`) and `region` (24 regions/collectivities); Singapore districts carry `region`.
- `groups[]`: `id`, `name`, `districtIds` and `seats`, used by district-PR mode. FPTP instead gives one seat per district. For France, `group.seats` is metadata equal to the region's district count; UK group seats total 100.
- Optional `modes`: when omitted, the setup screen offers all three modes (`national-pr`, `district-fptp`, `district-pr`); the UK and France entries explicitly list only `national-pr` and `district-fptp`.
- `mapKind` and `source`: provenance shown in documentation and atlas fine print. UK and France are `official`; Belgium, Israel and Singapore are `admin`.

Both Python builders use the same basic projection idea: take polygon rings from GeoJSON, flatten `Polygon`/`MultiPolygon` coordinates, apply an equirectangular-style projection at the mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), scale and centre the result into `1000 × 700`, and emit rings as compact `M…L…Z` paths. Labels are approximated by the centroid of the largest surviving ring. The UK and France builders run their own iterative Douglas–Peucker simplification; the older three-country builder relies on geoBoundaries' already simplified geometry. All builders merge their own country entries into the existing file, preserving the others.

France is the only map with a mixed coverage layout: 539 metropolitan constituencies share the main panel, six overseas territories with real polygons are fitted into inset cells, and 18 constituencies without real polygons (the 7 seats in four small overseas collectivities absent from the contour file and the 11 Français établis hors de France seats) are drawn as schematic inset tiles. See [france.md](france.md) for the exact coverage and layout.

## What was *not* used

The Ostrakon archive downloaded separately to `/data/Elections/Ostrakon` (report at `/tmp/opencode/ostrakon_report.md`) is not an input to any district map in the repository. For France, the Ostrakon country folder contains older elections and broad administrative maps but no 2024 legislative results or constituency boundaries; the France map instead uses the public data.gouv.fr contour file, Ministry of the Interior 2024 results and candidate affiliation file described in [france.md](france.md). Belgium and Singapore use geoBoundaries geometry plus hand-curated game constants.

## Regenerating safely

- `scripts/build-uk-district-data.py` (default) reads existing `src/data/districts.json`, replaces only `countries.UK`, and writes atomically. It needs the ONS GeoJSON (cached under `/tmp/opencode/` or downloaded), `scripts/data/uk-2024-results.json`, `scripts/data/uk-2024-matrix.json`, the model in `public/data/countries.json`, plus Python 3.10+, numpy and scipy for calibration.
- `scripts/build-france-district-data.py` replaces only `countries.FRANCE`. It needs the data.gouv.fr `p10` GeoJSON (cached at `/tmp/opencode/france/circonscriptions-legislatives-p10.geojson` or downloaded), `scripts/data/france-2024-results.json`, `scripts/data/france-2024-matrix.json`, the model in `public/data/countries.json`, plus Python 3.10+, numpy and scipy for calibration. Regenerate the support matrix with `node scripts/generate-france-matrix.mjs --runs=30` if the France party roster or blocs change.
- `scripts/build-district-data.py` downloads geoBoundaries data to `/tmp/opencode/geo/` if the cache is missing, then updates `BELGIUM`, `ISRAEL` and `SINGAPORE` inside `src/data/districts.json` and preserves other country entries (such as `UK` and `FRANCE`). Back up the file first anyway and diff the result; the script regenerates all three of its entries, including deterministic Singapore local profiles.
- Always finish with `npm run validate:data`, `npm run typecheck` and `npm run build`, and exercise the affected modes in the app. Do not hand-edit generated geometry; change the scripts/constants and regenerate.

See each country page for the source URLs, licences, exact constants, algorithm details and limitations.
