# District map provenance

This folder documents where the bundled district maps in [`src/data/districts.json`](../../src/data/districts.json) come from and how source data was turned into the SVG maps the game draws at runtime. The maps are bundled by Vite and never fetched while playing.

Eight district countries have entries in `src/data/districts.json`: the United Kingdom, France, the Netherlands, the United States, Belgium, Singapore, Israel and Poland.

Detailed country write-ups:

- [UK FPTP map](uk-fptp.md) — 650 Westminster constituencies built from ONS boundaries and calibrated to 2024 results.
- [France FPTP map](france.md) — 577 Assemblée nationale constituencies built from data.gouv.fr contours and 2024 legislative results, covering metropolitan France, overseas constituencies and Français établis hors de France.
- [Netherlands national list](netherlands.md) — 20 kieskringen feeding one 150-seat D’Hondt national list, with a schematic Bonaire inset and calibrated blocs.
- [USA multiparty House and Senate](usa.md) — 50 states and Alaska/Hawaii insets with two modes: 435 House seats under 2020 Census apportionment by Sainte-Laguë state delegations, or 50 Senate seats by state first-past-the-post.
- [Belgium district map](belgium.md) — 11 provinces/Brussels built from geoBoundaries `ADM2` with curated weights, blocs and 150 PR seats.
- [Singapore district map](singapore.md) — 55 planning areas from geoBoundaries `ADM2`, grouped into five `ADM1` regions with a 93-seat PR allocation and distinct per-area local profiles.
- [Poland Sejm map](poland.md) — 41 multi-member okręgi built from geoBoundaries `POL` `ADM2` units grouped exactly per Annex 1 of the Election Code, with 460 D'Hondt seats, 5%/8% national thresholds and local bloc profiles derived from 2023 constituency vote shares.

Israel also has an entry in `src/data/districts.json` built by the same script as Belgium and Singapore (geoBoundaries `ISR/ADM2`, 15 districts, curated profiles, 120 PR seats); it does not yet have a separate write-up here.

## At a glance

| | UK | France | Netherlands | USA |
| --- | --- | --- | --- | --- |
| Bundled districts | 650 constituencies | 577 constituencies (539 metropolitan, 27 overseas, 11 French abroad) | 20 kieskringen | 50 states |
| Group / PR layer | 12 regions, 100 PR metadata seats (not used in FPTP) | 24 regions, group seats equal district counts (577 metadata; district-pr not offered) | 1 nationwide group, 150 seats, `allocation: "d-hondt"`, offered as **National list PR** | 50 one-state groups, 435 House seats by 2020 Census apportionment/default Sainte-Laguë; `district-fptp` mode elects 50 Senate seats (one per state) |
| Boundary source | ONS Open Geography Portal, July 2024 Westminster constituencies (BUC) | data.gouv.fr `Contours géographiques des circonscriptions législatives` (`p10`, June 2024): 559 real polygons + 18 schematic inset tiles | Kiesraad `electionmaps` CBS 2022 municipality unions + province layer; Bonaire schematic tile | geoBoundaries USA ADM1 from U.S. Census cartographic boundaries; Alaska/Hawaii insets; DC and territories excluded |
| Result / calibration source | 2024 constituency results (Wikipedia + House of Commons Library) fitted to the game's engine matrix | 2024 legislative results (Ministry of the Interior via data.gouv.fr, both rounds + candidate affiliations) fitted to the game's engine matrix | None — curated local bloc profiles and calibrated national blocs/rosters; 2023/2025-style playable Dutch politics | None — curated state bloc profiles; hypothetical multiparty House with 2020 Census apportionment |
| Builder | `scripts/build-uk-district-data.py` (+ `scripts/calibrate-uk-districts.py`) | `scripts/build-france-district-data.py` (+ `scripts/calibrate-france-districts.py`, `scripts/generate-france-matrix.mjs`) | `scripts/build-netherlands-district-data.py` | `scripts/build-usa-district-data.py` |
| `mapKind` / licence recorded in data | `official` / Open Government Licence v3.0 | `official` / Licence Ouverte v2.0 (Etalab) | `admin` / CC BY 4.0 (CBS, Kadaster); province geometry CC0 | `admin` / Public Domain (U.S. Census Bureau) |
| Specific verify script | `scripts/verify-uk-districts.mjs` | `scripts/verify-france-districts.mjs` | `scripts/verify-netherlands-districts.mjs` | `scripts/verify-usa-districts.mjs` |

Belgium, Israel and Singapore also use geoBoundaries `ADM2` with curated profiles; Singapore groups its 55 planning areas into five regions with 93 PR seats. Poland uses geoBoundaries `POL` `ADM1`/`ADM2` to build the legal 41 Sejm okręgi as unions of whole powiat-level units, with 460 D’Hondt seats and 5%/8% national thresholds described in `poland.md`. England/Wales/Scotland/Northern Ireland carry `nation` and `region` on UK districts; France carries `nation` and `region`; Poland carries `region` (the 16 voivodeships); the Netherlands and USA carry no sub-district aggregation levels in Atlas.

## Shared format

Every country entry has the shape `CountryDistricts` from [`src/types/districts.ts`](../../src/types/districts.ts):

- `districts[]`: stable slug `id`, display `name`, numeric `weight`, `blocs` shares summing to 1, an SVG `path` in a `1000 × 700` coordinate space, and `label: [x, y]` for HTML map labels. UK districts carry `nation` and `region`; France districts carry `nation` (`Metropolitan France`, `Overseas France`, `French abroad`) and `region` (24 regions/collectivities); Singapore districts carry `region`.
- `groups[]`: `id`, `name`, `districtIds`, `seats` and optional `allocation` (`"sainte-lague"` default or `"d-hondt"`), used by district-PR mode. FPTP instead gives one seat per district. For France, `group.seats` is metadata equal to the region's district count; UK group seats total 100. The Netherlands uses one nationwide group spanning all 20 kieskringen (`d-hondt`); the USA uses one group per state (default Sainte-Laguë) matching the 2020 House apportionment; Poland uses 41 one-okręg groups with D’Hondt and its 460 Sejm seats.
- Optional `thresholds`: a country-level `{ party, coalition? }` percentage pair applied to the **nationwide** vote pool before `district-pr` seat allocation; lists below their category threshold are excluded from every group. Poland sets `{ party: 5, coalition: 8 }`; parties/lists are marked with an optional `coalition: true` flag in `parties.json` and candidate state. Country-level thresholds apply only to `district-pr`, not to FPTP.
- Optional `modes`: when omitted, the setup screen offers all three modes (`national-pr`, `district-fptp`, `district-pr`); the UK and France entries explicitly list only `national-pr` and `district-fptp`; the Netherlands offers `district-pr` and `national-pr`; Poland offers `district-pr` and `national-pr` (no Sejm FPTP); the USA offers `district-pr`, `district-fptp` and `national-pr`.
- Optional `modeInfo`: country-specific labels, descriptions and summaries keyed by mode (for example **National list PR** for the Netherlands, **State proportional** and **Senate First Past the Post** for the USA, **Sejm proportional (D’Hondt)** for Poland). Generic fallbacks live in `src/lib/districts.ts`.
- `mapKind` and `source`: provenance shown in documentation and atlas fine print. UK and France are `official`; Belgium, Israel, Singapore, the Netherlands, Poland and the USA are `admin`.

Both Python builders use the same basic projection idea: take polygon rings from GeoJSON, flatten `Polygon`/`MultiPolygon` coordinates, apply an equirectangular-style projection at the mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), scale and centre the result into `1000 × 700`, and emit rings as compact `M…L…Z` paths. Labels are approximated by the centroid of the largest surviving ring. The UK and France builders run their own iterative Douglas–Peucker simplification; the older three-country builder relies on geoBoundaries' already simplified geometry. All builders merge their own country entries into the existing file, preserving the others.

France is the only map with a mixed coverage layout: 539 metropolitan constituencies share the main panel, six overseas territories with real polygons are fitted into inset cells, and 18 constituencies without real polygons (the 7 seats in four small overseas collectivities absent from the contour file and the 11 Français établis hors de France seats) are drawn as schematic inset tiles. See [france.md](france.md) for the exact coverage and layout.

## What was *not* used

The Ostrakon archive downloaded separately to `/data/Elections/Ostrakon` (report at `/tmp/opencode/ostrakon_report.md`) is not an input to any district map in the repository. For France, the Ostrakon country folder contains older elections and broad administrative maps but no 2024 legislative results or constituency boundaries; the France map instead uses the public data.gouv.fr contour file, Ministry of the Interior 2024 results and candidate affiliation file described in [france.md](france.md). Belgium and Singapore use geoBoundaries geometry plus hand-curated game constants.

## Regenerating safely

- `scripts/build-uk-district-data.py` (default) reads existing `src/data/districts.json`, replaces only `countries.UK`, and writes atomically. It needs the ONS GeoJSON (cached under `/tmp/opencode/` or downloaded), `scripts/data/uk-2024-results.json`, `scripts/data/uk-2024-matrix.json`, the model in `public/data/countries.json`, plus Python 3.10+, numpy and scipy for calibration.
- `scripts/build-france-district-data.py` replaces only `countries.FRANCE`. It needs the data.gouv.fr `p10` GeoJSON (cached at `/tmp/opencode/france/circonscriptions-legislatives-p10.geojson` or downloaded), `scripts/data/france-2024-results.json`, `scripts/data/france-2024-matrix.json`, the model in `public/data/countries.json`, plus Python 3.10+, numpy and scipy for calibration. Regenerate the support matrix with `node scripts/generate-france-matrix.mjs --runs=30` if the France party roster or blocs change.
- `scripts/build-netherlands-district-data.py` replaces only `countries.NETHERLANDS`. It unions cached Kiesraad/CBS 2022 municipality polygons into the 19 European kieskringen, adds the schematic Bonaire inset and keeps the curated bloc profiles. Needs Python 3.10+, shapely and numpy; cache lives under `/tmp/opencode/geo/`.
- `scripts/build-usa-district-data.py` replaces only `countries.USA`. It projects Census/geoBoundaries state polygons with Albers equal-area (negating y so north is up in SVG coordinates), adds Alaska/Hawaii insets, applies the 2020 Census apportionment and curated state bloc profiles, and declares both State proportional and Senate First Past the Post modes. Needs Python 3.10+, shapely and numpy; cache lives under `/tmp/opencode/geo/`.
- `scripts/build-poland-district-data.py` replaces only `countries.POLAND`. It reads `scripts/data/poland-okregi-2023.json`, downloads/caches geoBoundaries `POL/ADM1` and `POL/ADM2` under `/tmp/opencode/geo/`, unions the ADM2 powiat-level units into the 41 legal Sejm okręgi, projects with north up, derives local bloc mixes from 2023 constituency vote shares, and records the 5%/8% thresholds. Needs Python 3.10+ and shapely.
- `scripts/build-district-data.py` downloads geoBoundaries data to `/tmp/opencode/geo/` if the cache is missing, then updates `BELGIUM`, `ISRAEL` and `SINGAPORE` inside `src/data/districts.json` and preserves other country entries (such as `UK`, `FRANCE`, `NETHERLANDS` and `USA`). Back up the file first anyway and diff the result; the script regenerates all three of its own entries, including deterministic Singapore local profiles.
- Always finish with `npm run validate:data`, `npm run verify`, `npm run typecheck` and `npm run build`, and exercise the affected modes in the app. Do not hand-edit generated geometry; change the scripts/constants and regenerate.

See each country page for the source URLs, licences, exact constants, algorithm details and limitations.
