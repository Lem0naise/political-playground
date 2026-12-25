# Singapore district map: sources and build pipeline

The Singapore entry in [`src/data/districts.json`](../../src/data/districts.json) is a simplified, pre-projected SVG map of 55 Singapore planning areas grouped into five planning regions. Local weights, voter-bloc mixtures and regional seat totals were entered by hand in the build script; they do not come from an election-result or electoral-boundary dataset.

For the source-calibrated UK map, see [UK FPTP map](uk-fptp.md). For Belgium, see [Belgium district map](belgium.md).

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.SINGAPORE` in `src/data/districts.json` |
| Built by | [`scripts/build-district-data.py`](../../scripts/build-district-data.py) (with Belgium and Israel) |
| District count | 55 planning areas |
| Regions | 5 (Central, East, North, North-East, West) from `SGP/ADM1` |
| PR groups | 5 region groups, 93 seats total |
| Path data | ~18.9 KB, 78 `M` commands in total |
| Weight total | 4,610 |
| `mapKind` | `admin` |
| Election modes offered | All three by default (`national-pr`, `district-fptp`, `district-pr`): the data file omits `modes`, so [`availableElectionModes`](../../src/lib/districts.ts) falls back to all modes |

## Sources

| Layer | Where it came from | Licence / notes |
| --- | --- | --- |
| Planning-area geometry | geoBoundaries `SGP` `ADM2` via `https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM2/`. The script reads the API metadata and downloads its `simplifiedGeometryGeoJSON` file to `/tmp/opencode/geo/SGP-ADM2.geojson` (not committed). | Recorded in the data file's `source` block as `See geoBoundaries metadata (CC BY 4.0 / ODbL / CC0 / Public Domain)`. Existing project docs ([`docs/district-elections.md`](../district-elections.md)) attribute the source to the Urban Redevelopment Authority via geoBoundaries. Check upstream metadata at rebuild time. |
| Region geometry | geoBoundaries `SGP` `ADM1` via `https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM1/`, downloaded to `/tmp/opencode/geo/SGP-ADM1.geojson` (not committed). | Used only to assign each planning area to a region by point-in-polygon. The stored `source.url` field points to the `ADM2` API, not the `ADM1` endpoint. |
| Display names and filtering | `SGP_POP` in the build script both whitelists planning areas and supplies their display names: only `ADM2` features whose raw `shapeName` is in `SGP_POP` are kept, and each name is title-cased (`ANG MO KIO` → `Ang Mo Kio`). | The current map contains 55 planning areas. Anything not listed in `SGP_POP` is silently skipped. |
| District weights | `SGP_POP` values (for example Ang Mo Kio 160, Bedok 220, Punggol 190, Western Islands 2). | Hand-entered approximate population weights, apparently in thousands; no source URL, date or unit is recorded in the repository. The total is 4,610. |
| Local voter-bloc profiles | Every planning area gets a distinct profile from `sgp_local_blocs()` in the build script: a region base (`SGP_REGION_BLOCS`), a local character shift (`SGP_LOCAL_TRAITS`, assigned per area in `SGP_LOCAL_CATEGORIES`), and a small deterministic per-area hash variation. The 10 entries in `SGP_OVERRIDES` keep curated profiles. | Game-curated, not fitted to election data. The script divides each set of shares by its total and rounds to four decimals. All 55 current profiles are distinct. |
| Regional seat totals | `groups[].seats` are computed by `largest_remainder()` from the summed planning-area weights of each region, with a fixed total of 93 seats. Current result: Central 22, East 13, North 14, North-East 20, West 24. | An algorithmic allocation from the hand-entered weights, not official electoral-region seat counts. `SGP_REGION_SEATS` is also defined in the script but is **not used** by the current builder. |
| Ostrakon download | Not used for this map. | The `/data/Elections/Ostrakon` archive is a separate research dataset and does not feed Singapore's geometry, profiles, weights or seats. |

## Pipeline

The full map builder is a one-time contributor script; it is not part of `npm run build`.

1. **Fetch boundaries.** `SOURCES` lists both `SGP/ADM2` and `SGP/ADM1`. `fetch()` calls each geoBoundaries API, reads `simplifiedGeometryGeoJSON` from the metadata and caches the GeoJSON under `/tmp/opencode/geo/`. Existing cache files are reused without re-checking upstream.
2. **Project into SVG map space.** `project_geometry(features)` uses the `ADM2` planning-area features to compute one shared transform: flatten all polygon rings, take the mid-latitude, project `x = lon * cos(mid_lat)`, `y = -lat`, and scale/centre the extent into a `1000 × 700` viewBox with 14 units of padding. Coordinates are rounded to 0.1. The `ADM1` region polygons are transformed with the same function. No extra Douglas–Peucker simplification is run here; the script relies on geoBoundaries' simplified geometry.
3. **Collect region polygons.** Each `ADM1` feature's `shapeName` is title-cased and has `Region` stripped (with `North-East` normalised for the hyphen). Its rings are projected and stored in `region_polys`. A centroid is computed for each region as a fallback anchor.
4. **Build planning-area districts.** For each `ADM2` feature:
   - read `properties.shapeName`; skip the feature if neither the raw nor upper-cased name is in `SGP_POP`;
   - set `name = raw.title()`, `id = slug(name)`, and `weight = SGP_POP[...]`;
   - build the SVG path and label with `geometry_to_path_and_label(..., min_area = 0.6)`: drop rings smaller than 0.6 square map units, emit the rest as `M…L…Z`, and use the centroid of the largest surviving ring (or the first ring if all are too small) as the label point;
   - find the region by testing the label point against each region's rings with `point_in_ring`; if no region contains it, fall back to the region whose centroid is nearest;
   - choose blocs with `sgp_local_blocs(raw, region)`: curated `SGP_OVERRIDES` win; otherwise the region base is shifted by the area's `SGP_LOCAL_TRAITS` category and a small deterministic hash variation, then normalised to sum to 1 at four decimals. This avoids the old behaviour where every non-override area in a region shared an identical profile (and therefore identical results).
5. **Build regional groups.** For each name in `SGP_REGIONS` (`Central`, `East`, `North`, `North-East`, `West`), sum the weights of its member districts and allocate 93 seats across the five regions with `largest_remainder()`. Each group records `id`, `name`, `districtIds` (every district assigned to that region) and `seats`.
6. **Attach provenance and write.** `main()` strips the temporary `rawName`, adds the generic geoBoundaries `source` block with the `ADM2` endpoint, and writes compact JSON to `src/data/districts.json`.

> **Regeneration behaviour:** `scripts/build-district-data.py` now merges its updated `BELGIUM`, `ISRAEL` and `SINGAPORE` entries into the existing `src/data/districts.json`, preserving other country entries such as `UK`. It still regenerates all three of its own countries, so back up the file before running and compare the diff. Singapore profiles are deterministic, so the same inputs produce the same blocs.

## How the game uses the data

- **First Past the Post (`district-fptp`):** the 55 planning areas are treated as 55 single-member constituencies; the top candidate in each projected planning area wins one seat, with the shared tactical-squeeze step in [`electoralSystems.ts`](../../src/lib/electoralSystems.ts). Real Singapore elections use a mix of single-member constituencies and multi-member Group Representation Constituencies, so this is a game abstraction, not a real electoral map.
- **District proportional (`district-pr`):** the 55 planning areas are grouped into the five planning regions; votes are aggregated across each region's districts and its `seats` allocation is distributed by Sainte-Laguë highest averages with no threshold.
- **National vote share (`national-pr`):** uses the national polling model without districts.
- **Projection model:** district vote shares come from the stored local bloc mixtures and simulated bloc-conditioned party support; district `weight` scales projected votes for proportional tallies. `weight` does not affect FPTP winner order because FPTP uses vote shares. See [`docs/district-elections.md`](../district-elections.md) and [`src/lib/gameEngine.ts`](../../src/lib/gameEngine.ts).

## Regenerating and verifying

Run from `playground/`:

```bash
python3 scripts/build-district-data.py
npm run validate:data
npm run typecheck
npm run build
```

Optional, before overwriting: back up `src/data/districts.json` and diff the regenerated `countries.SINGAPORE` block against the old one. If the upstream geoBoundaries release has changed since the original build (the `/tmp/opencode/geo/` cache is not checked in), geometry bytes and feature names may differ even though the script is unchanged. In particular, `SGP_POP` and `SGP_LOCAL_CATEGORIES` must still match the upstream `shapeName` spelling or features will be silently dropped / fall back to the default trait.

There is no Singapore-specific simulation verifier comparable to `scripts/verify-uk-districts.mjs`; use `npm run validate:data` plus an in-game run under each offered mode.

## Limitations and maintenance notes

- The geometry is urban-planning `ADM2` geography (`55` selected planning areas), not official electoral divisions. `SGP/ADM1` regions are planning regions, not GRC/SMC constituencies.
- Weights, blocs and the 93-seat regional allocation are hand-curated/algorithmic game constants, not sourced from the Singapore Elections Department or an election-results dataset. The unused `SGP_REGION_SEATS` constant should not be mistaken for the live seat allocation.
- District results are projected from local bloc profiles times national bloc-level support, not from tiny individual-voter samples per planning area. Each area now has a distinct profile so results vary locally; some areas (for example Mandai vs Central Water Catchment) differ only modestly because they share a local character and region base.
- One override key in `SGP_OVERRIDES`, `ALJUNIEDA`, has no matching district in the current 55-area data, so it has no effect. Review override keys against `SGP_POP` and upstream feature names whenever the map is regenerated.
- All five `SGP_REGION_BLOCS` and every override must use only blocs that exist in `public/data/countries.json` for `SINGAPORE` (`pap_establishment`, `pragmatic_opposition`, `heartland_conservatives`, `liberal_intelligentsia`, `nationalist_populists`). The validator checks bloc keys and sums; adding or renaming a bloc requires updating both files.
- If source-calibrated Singapore districts (with real electoral divisions and results) are wanted later, that is a separate data build; the current script is not calibrated to any election.
- Do not hand-edit the generated JSON; change the constants or pipeline in `scripts/build-district-data.py`, regenerate, and revalidate.
