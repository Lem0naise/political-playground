# District map provenance

This folder documents where the bundled district maps in [`src/data/districts.json`](../../src/data/districts.json) come from and how source data was turned into the SVG maps the game draws at runtime. The maps are bundled by Vite and never fetched while playing.

Thirteen countries have entries in `src/data/districts.json`:

- [UK FPTP map](uk-fptp.md) — 650 Westminster constituencies from ONS Open Geography Portal boundaries (OGL v3.0), calibrated to 2024 general election results. 12 regions / 100 PR metadata seats.
- [France FPTP map](france.md) — 577 Assemblée nationale constituencies: 559 real data.gouv.fr (`p10`) contours + 18 schematic inset tiles for small overseas collectivities and Français établis hors de France (Licence Ouverte v2.0); calibrated to 2024 legislative results. 24 regions.
- [Netherlands national list](netherlands.md) — 20 kieskringen from Kiesraad/CBS 2022 municipality unions (CC BY 4.0) + province layer (CC0) with a schematic Bonaire inset; one 150-seat D’Hondt national list.
- [USA multiparty House and Senate](usa.md) — 50 states with Alaska/Hawaii insets from U.S. Census Bureau cartographic boundaries via geoBoundaries (Public Domain); 435 House seats by 2020 Census apportionment/Sainte-Laguë state delegations and 50 Senate seats by state FPTP. Also used for USA Presidential Electoral College (535 EVs, 268 to win).
- [Belgium district map](belgium.md) — 11 provinces/Brussels from geoBoundaries `BEL-ADM2` with curated weights, blocs and 150 PR seats.
- [Germany Bundestag map](germany.md) — 299 official 2025 Wahlkreise from Die Bundeswahlleiterin/Statistisches Bundesamt (Geobasis-DE/BKG, DL-DE-BY 2.0), 16 Länder groups, 630-seat mixed-member PR with 5% / 3-win threshold; local profiles folded from official 2025 preliminary second-vote shares.
- [Spain Congress map](spain.md) — 52 provinces/Ceuta/Melilla from geoBoundaries `ESP-ADM2` (INE) with Canary/Ceuta-Melilla real-geometry insets; 350 seats, 2026 official apportionment (RD 806/2026, Padrón RD 1089/2026), D’Hondt + 3% per constituency; Junts/ERC/PNV scopes.
- [Italy Chamber map](italy.md) — 20 ISTAT regions from geoBoundaries `ITA-ADM2` (CC BY 3.0) + two schematic overseas tiles; Law 180/2026 (in force 24 Oct 2026): 400 seats, Hare largest remainder, 3% threshold, 70-seat bonus at 42% capped at 220, separate Aosta Valley/Trentino-Alto Adige/overseas pools.
- [Japan House of Representatives map](japan.md) — 289 official 2022-revision single-member districts (Sankei News CC BY 4.0; MLIT/University of Tokyo CSIS) + 11 statutory PR blocks (176 seats, D’Hondt, no threshold), 47 prefectures, 2020 Census population weights; 465-seat parallel mixed-member system in force 26 Dec 2026 (enacted 434-seat reform documented).
- [Mexico Chamber of Deputies map](mexico.md) — official INE 300 federal single-member districts from the 2023 redistricting (INE/CG875/2022, retained for 2026–2027 by INE/CG526/2026; `disfed2024` shapefile via emagar/mxDistritos) + five 40-seat plurinominal circumscriptions (INE/CG130/2023), 32 states, 2024 federal nominal-list weights (98,214,289); 500-seat mixed Chamber in force 26 Dec 2026 (300 district FPTP + 200 national-pool PR, 3% threshold, 300-seat and 8-point per-party caps; failed 2024/2026 reform attempts documented). Local blocs from 2024 district votes.
- [Poland Sejm map](poland.md) — 41 legal okręgi (unions of 380 powiat-level ADM2 units from geoBoundaries `POL` OSM/Wambacher 2017, ODbL), 460 seats (7–20 each), 30 Sep 2022 PKW weights; D’Hondt + nationwide 5% party / 8% coalition thresholds; local profiles from 2023 committee shares.
- [Israel Knesset map](israel.md) — 15 geoBoundaries `ISR-ADM2` administrative subdistricts retained as a regional breakdown only; Knesset is one nationwide 120-seat D’Hondt group with 3.25% threshold (no district seats; FPTP retired).
- [Singapore district map](singapore.md) — official GE2025 Elections Department boundaries (data.gov.sg, Singapore Open Data Licence): 33 divisions — 15 SMCs and 18 GRCs (eight 4-member, ten 5-member) = 97 seats; winner-take-all block voting with `district-block`, unit words constituencies; curated bloc profiles.

## Shared format

Every country entry follows `CountryDistricts` from [`src/types/districts.ts`](../../src/types/districts.ts):

- `districts[]`: stable slug `id`, display `name`, numeric `weight`, `blocs` shares summing to 1, SVG `path` in a `1000 × 700` viewBox and `label: [x, y]`. Optional `nation`/`region` feed Atlas aggregates and party scope matching; optional `kind` and `seats` describe winner-take-all divisions (Singapore SMC/GRC).
- `groups[]`: `id`, `name`, `districtIds`, `seats`, optional `allocation` (`sainte-lague` default, `d-hondt`, `hare-largest-remainder`), `threshold` (percentage 0–100), `thresholdVoteGroupIds`, `majorityBonus`.
- Optional country fields: `modes`, `modeInfo`, `thresholds` (`{ party, coalition }` for Poland), `mixedMember` (Germany), `parallelMixed` (`nationalPr`, `thresholdPercent`, `maxTotalSeats`, `maxOverrepresentationPoints` for Mexico’s national-pool PR tier; omitted for Japan’s per-group PR), `nationalList` (Italy), `source` (`source`, `url`, `license`, optional `note`).
- Projection builders take GeoJSON rings, project longitude/latitude with `y = -lat` (north-up in SVG), scale/centre into `1000 × 700`, simplify, and emit compact `M…L…Z` paths with centroid labels. Every builder replaces only its target country and preserves all others.

## Regeneration and verification

- Builders: [`build-uk-district-data.py`](../../scripts/build-uk-district-data.py), [`build-france-district-data.py`](../../scripts/build-france-district-data.py), [`build-netherlands-district-data.py`](../../scripts/build-netherlands-district-data.py), [`build-usa-district-data.py`](../../scripts/build-usa-district-data.py), [`build-district-data.py`](../../scripts/build-district-data.py) (Belgium + Israel; preserves Singapore and other entries), [`build-singapore-district-data.py`](../../scripts/build-singapore-district-data.py), [`build-germany-district-data.py`](../../scripts/build-germany-district-data.py), [`build-spain-district-data.py`](../../scripts/build-spain-district-data.py), [`build-italy-district-data.py`](../../scripts/build-italy-district-data.py), [`build-japan-district-data.py`](../../scripts/build-japan-district-data.py), [`build-mexico-district-data.py`](../../scripts/build-mexico-district-data.py), [`build-poland-district-data.py`](../../scripts/build-poland-district-data.py).
- Caches/downloads live under `/tmp/opencode/geo/`, not in the repo. Do not hand-edit generated geometry; change the builder/constants and regenerate.
- Verifiers: `verify-uk-districts.mjs`, `verify-france-districts.mjs`, `verify-netherlands-districts.mjs`, `verify-usa-districts.mjs`, `verify-germany-districts.mjs`, `verify-spain-districts.mjs`, `verify-italy-districts.mjs`, `verify-japan-districts.mjs`, `verify-poland-districts.mjs`, `verify-israel-districts.mjs`, `verify-singapore-districts.mjs` (all wired into `npm run verify`), plus the standalone `verify-mexico-districts.mjs` (run directly with `node scripts/verify-mexico-districts.mjs`; not wired into `package.json` on this branch).
- Finish with `npm run validate:data`, `npm run verify`, `npm run typecheck` and `npm run build`; exercise the affected modes in the app. See each country page for sources, licences, exact assumptions and limitations.

## What was not used

The Ostrakon archive (`/data/Elections/Ostrakon`) is not an input to any bundled map. France uses data.gouv.fr contours and 2024 results; Belgium/Singapore/Israel/other countries use documented public geometry plus curated/calibrated game data as described in their country pages.
