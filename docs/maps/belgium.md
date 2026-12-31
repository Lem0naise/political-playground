# Belgium district map: sources and build pipeline

The Belgium entry in [`src/data/districts.json`](../../src/data/districts.json) is a simplified, pre-projected SVG map of Belgium's 11 administrative provinces/regions, paired with hand-curated population weights, local voter-bloc mixtures and district-PR seat counts. It is not a boundary file from an election authority, and it was not built from election results.

For the source-calibrated UK map, see [UK FPTP map](uk-fptp.md). For Singapore, see [Singapore district map](singapore.md).

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.BELGIUM` in `src/data/districts.json` |
| Built by | [`scripts/build-district-data.py`](../../scripts/build-district-data.py) (with Israel) |
| District count | 11 |
| District level | Provinces + Brussels-Capital Region (`ADM2`) |
| PR groups | 11 one-district groups, 150 seats total |
| Path data | ~79 KB, 20 `M` commands in total |
| Weight total | 136 |
| `mapKind` | `admin` |
| Election modes offered | Explicitly **`district-pr`** and **`national-pr`** (`modes: ["district-pr", "national-pr"]`); First Past the Post is **not** offered |
| Mode copy | `modeInfo["district-pr"]`: **Belgian Chamber proportional (district PR, D’Hondt)**, `150 seats · 11 districts · D’Hondt · 5% threshold · 76 for a majority` |
| Seat allocation | D’Hondt highest averages within each of the 11 single-district groups with a 5% district threshold; lists below 5% of valid votes in a district are excluded and 76 seats form a majority |
| Verifier | [`scripts/verify-belgium-districts.mjs`](../../scripts/verify-belgium-districts.mjs) |

## Sources

| Layer | Where it came from | Licence / notes |
| --- | --- | --- |
| District geometry | geoBoundaries `BEL` `ADM2` via `https://www.geoboundaries.org/api/current/gbOpen/BEL/ADM2/`. The script reads the API metadata and downloads its `simplifiedGeometryGeoJSON` file to `/tmp/opencode/geo/BEL-ADM2.geojson` (not committed). | Recorded in the data file as `See geoBoundaries metadata (CC BY 4.0 / ODbL / CC0 / Public Domain)`. Existing project docs ([`docs/district-elections.md`](../district-elections.md)) attribute the source to Statistics Belgium via geoBoundaries. Check the upstream metadata at rebuild time for the current terms. |
| Display names | Hand-mapped in `BELGIUM_NAMES` in the build script: local geoBoundaries names (for example `Antwerpen`, `Henegouwen`, `Luik`) to English names (`Antwerp`, `Hainaut`, `Liège`). | No source file; fixed in script. |
| District weights | Hand-entered first tuple value in `BELGIUM_BLOCS` (for example Brussels 14, Antwerp 22, Limburg 10). | Approximate relative population weights, normalised only by how the game uses them. No source URL or retrieval date is recorded for these numbers. |
| Local voter-bloc profiles | Hand-entered `BELGIUM_BLOCS` dictionary in the build script, using the five blocs defined for `BELGIUM` in `public/data/countries.json`. | Curated for the game, not fitted to election data. The script divides each set of shares by its total and rounds to four decimal places. |
| District-PR seats | Hand-entered `BELGIUM_SEATS` dictionary in the build script (Brussels 16, Antwerp 24, East Flanders 20, West Flanders 16, Flemish Brabant 15, Limburg 12, Hainaut 17, Liège 14, Namur 7, Luxembourg 4, Walloon Brabant 5). | Sums to 150, the size of the Belgian Chamber of Representatives; corrected to the official 2022 apportionment on 31 December 2026 (Hainaut 17 / Walloon Brabant 5). Each group uses `allocation: "d-hondt"` and `threshold: 5`. |
| Ostrakon download | Not used for this map. | The `/data/Elections/Ostrakon` archive is a separate research dataset and does not feed Belgium's geometry, profiles, weights or seats. |

## Pipeline

The full map builder is a one-time contributor script; it is not part of `npm run build`. The committed map uses the original geometry; the modes, modeInfo copy and per-group D’Hondt/threshold metadata added later match the builder constants and are checked by the verifier.

1. **Fetch boundaries.** `SOURCES["BELGIUM"]` points at the geoBoundaries `BEL/ADM2` API. `fetch()` reads the API metadata, takes `simplifiedGeometryGeoJSON`, downloads it with `urllib.request.urlretrieve` and caches it under `/tmp/opencode/geo/`. An existing cache file is reused without re-checking upstream.
2. **Project into SVG map space.** `project_geometry()` collects every coordinate from every `Polygon` / `MultiPolygon` ring, computes an equirectangular-style projection at the mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), and scales the whole set to fit a `1000 × 700` viewBox with 14 units of padding, centred. Coordinates are rounded to 0.1. Unlike the UK builder, this script does **not** run its own Douglas–Peucker simplification; it relies on geoBoundaries' already simplified geometry.
3. **Turn each feature into a district.** For each `ADM2` feature in source order:
   - read `properties.shapeName` as the raw key;
   - translate the name with `BELGIUM_NAMES` and look up the weight, seat count and bloc profile;
   - build an SVG path with `geometry_to_path_and_label()`: drop rings smaller than `min_area = 2.0` square map units, emit every remaining ring as `M…L…Z`, and use the centroid of the largest ring as the HTML label anchor (if all rings are dropped, fall back to the first ring);
   - normalise the bloc shares so they sum to 1, rounded to four decimals.
   - The stable id is a lower-case ASCII slug of the English name (for example `east-flanders`, `li-ge`), and the raw source name is discarded before writing.
4. **Build seat groups.** Belgium is represented as 11 district-PR groups, each containing exactly one district (`districtIds: [id]`) with the seat number from `BELGIUM_SEATS`, `allocation: "d-hondt"` from `BELGIUM_ALLOCATION`, and `threshold: 5` from `BELGIUM_THRESHOLD_PERCENT`. Those groups are the only district-PR metadata.
5. **Attach modes, provenance and write.** `build_country()` writes the explicit `BELGIUM_MODES` (`["district-pr", "national-pr"]`) and `BELGIUM_MODE_INFO` for `district-pr` (including the D’Hondt/5% rules), so setup never falls back to the generic FPTP district modes. `main()` adds the generic geoBoundaries `source` block (`url` set to the `ADM2` API endpoint), merges only `BELGIUM` and `ISRAEL` into the existing file so other countries are preserved, and writes compact JSON to `src/data/districts.json`.

> **Regeneration behaviour:** `scripts/build-district-data.py` updates `BELGIUM` and `ISRAEL` in `src/data/districts.json` and merges them into the existing file, preserving other country entries such as `UK`. It regenerates both of its own entries, so back up the file before running and diff the result. The separate UK builder likewise replaces only `countries.UK`.

## How the game uses the data

- **District proportional (`district-pr`):** its explicit label is **Belgian Chamber proportional (district PR, D’Hondt)**. Each of the 11 one-district groups is a multi-member region with its `BELGIUM_SEATS` allocation. Votes are projected locally in each district and the group’s seats are allocated by D’Hondt highest averages with a 5% district threshold: lists below 5% of valid votes in that district are excluded, while lists at exactly 5% remain eligible. 76 seats form a majority.
- **National vote share (`national-pr`):** uses the same national polling model without districts.
- **No First Past the Post mode:** because `modes` is now explicit, setup no longer offers `district-fptp` for Belgium (the old generic fallback wrongly did). Older saves carrying a Belgium `district-fptp` result normalise back to `national-pr` and drop that result.
- **Projection model:** each district's stored bloc mixture and the simulated voters' bloc-conditioned party support produce district vote shares; district `weight` scales projected votes for proportional tallies. See [`docs/district-elections.md`](../district-elections.md) and [`src/lib/gameEngine.ts`](../../src/lib/gameEngine.ts).

### Approximation note

The game applies the Belgian Chamber’s **D’Hondt highest averages with a 5% district threshold** across 150 seats in 11 multi-member districts. The map remains a documented approximation: it uses the 10 administrative provinces plus Brussels-Capital rather than the official electoral constituencies, the seat apportionment and population weights are hand-entered constants, and candidate preference votes, list flexibility and list alliances are not modelled.

## Regenerating and verifying

Run from `playground/`:

```bash
python3 scripts/build-district-data.py
node scripts/verify-belgium-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

Optional, before overwriting: copy `src/data/districts.json` somewhere safe and compare the regenerated `countries.BELGIUM` block with the previous one. If the upstream geoBoundaries release has changed since the original build (the cache in `/tmp/opencode/geo/` is not checked in), geometry bytes and possibly feature names may differ even though the script is unchanged. The builder writes the explicit `modes`, `modeInfo` and per-group `allocation`/`threshold` fields; the committed JSON was updated with those metadata fields without altering the existing geometry bytes.

`scripts/verify-belgium-districts.mjs` is the Belgium-specific deterministic verifier, wired into `npm run verify` (`verify:districts`). It checks 11 districts/groups/150 seats, the curated weight total 136, bloc profiles, map orientation, explicit `district-pr` + `national-pr` modes (and no FPTP), `allocation: "d-hondt"` + `threshold: 5` on every group, mode labels/summary/honest approximation copy, independent D’Hondt + threshold allocation fixtures (including a below-5%/exact-5% boundary and a D’Hondt-vs-Sainte-Laguë contrast), zero-vote and single-party cases, save round-trip/corruption rejection, retired FPTP fallback to national vote share and Atlas totals.

## Limitations and maintenance notes

- The geometry is administrative `ADM2` (10 provinces plus Brussels-Capital Region), not a dedicated electoral-boundary dataset. The names and seat totals were assigned manually in the script rather than joined to official election results.
- Weights, seat counts and all five local bloc profiles are curated constants. The repository records no external source URL, licence or date for those numbers, and they are not calibrated against a Belgian election.
- The game allocates district seats with D’Hondt and a 5% district threshold, matching the real Chamber’s highest-averages method and threshold. District `nation`/`region` metadata (`Belgium`; `Flanders`, `Wallonia`, `Brussels-Capital Region`) supports regional party scopes; the administrative province map and curated bloc profiles are approximations, and ballot-list flexibility/preference votes are not modelled.
- `BELGIUM_BLOCS` in the build script must reference only blocs that exist in `public/data/countries.json` for `BELGIUM` (`flemish_conservative_autonomists`, `walloon_liberal_reformists`, `radical_flemish_separatists`, `socialist_solidarity_bloc`, `urban_eco_progressives`). The validator checks bloc keys and sums; adding or renaming a Belgium bloc requires updating both files.
- If you need source-calibrated Belgian districts like the UK, that requires a results dataset (by electoral district), a calibrated support matrix, and a dedicated builder/calibrator; the current script does not do that.
- Do not hand-edit the generated JSON; change the constants or pipeline in `scripts/build-district-data.py`, regenerate, and revalidate.
