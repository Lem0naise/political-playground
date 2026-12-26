# Electoral system overhaul — central notes

This is the shared working log for adding real-world district electoral systems and maps to *The Political Playground*. Each country branch adds its own implementation notes, sources, pitfalls and verification steps under its country heading below. Keep cross-country lessons in the relevant sections and move truly generic findings into **Shared lessons** when you notice them.

## Shared baseline (before these branches)

- Bundled district data lives in `src/data/districts.json`, typed by `src/types/districts.ts` (`CountryDistricts`, `DistrictDefinition`, `DistrictGroup`, `ElectionMode`). It is bundled at build time and validated by `scripts/validate-data.mjs`.
- Existing modes: `national-pr`, `district-fptp` (one FPTP seat per district, tactical squeeze) and `district-pr` (D’Hondt or Sainte-Laguë per `groups[]`, including single nationwide-list groups). See `src/lib/electoralSystems.ts`.
- `src/lib/districts.ts` currently holds mode labels/descriptions, mode summaries and district/scope helpers. New real-world systems that do not fit the three baseline modes need explicit, backwards-compatible type/engine/UI/save support — do not fake a system with misleading copy.
- Polling: `conductPoll` in `src/lib/gameEngine.ts` projects district votes from local bloc mixes and per-bloc support; `assignVoterDistricts` assigns each voter to a district conditioned on bloc. Seat results are attached to poll results and stored in `districtResults`.
- Results UI (`src/lib/resultsAtlas.ts`, `Atlas*`, `CampaignStage`, `BriefingResultsView`, coalition/government mandate helpers) must all understand any new allocation shape. Majority/coalition checks must go through `mandateShareForParties` / `mandateShareForCandidate` / `mandateScores`.
- Saves: `src/lib/saveManager.ts` normalises `electoralSystem`/`districtResults`; keep new persisted fields optional and defaulted for old saves.

## Shared lessons / pitfalls

Add generic gotchas discovered while building any of these countries here (or ask the lead to lift them from your section).

- **North must be up in SVG.** SVG y grows downward. Any latitude-based projection must negate y (the USA Albers builder does `y = -projectedY` before fitting) and verifiers should assert northern places have lower label y than southern places.
- **Geometry provenance matters.** Fetch GeoJSON via the GeoBoundaries API metadata (`simplifiedGeometryGeoJSON`) or another documented source; cache downloads under `/tmp/opencode/geo/`, not in the repo. Record exact source URL, licence and whether geometry is official electoral boundaries or administrative approximation. Never hand-edit generated geometry — put source/derivation in a builder script.
- **Merge only your country.** Builders should read existing `src/data/districts.json`, replace only the target country key, preserve every other country/top-level field, and write atomically. Keep `mapKind` honest (`official` only for real electoral boundaries, otherwise `admin`).
- **Blocs must match `public/data/countries.json`.** Every district `blocs` map must use only bloc IDs defined for that country, be positive where relevant, and sum to `1` within tolerance. Weights must be positive and plausible; groups' `districtIds` must cover districts and seat totals must match the real chamber size.
- **Scopes need exact place names.** Party `scope` entries only work when they equal a district `nation` or `region` string for that country. If regional parties should be restricted (e.g. Catalonia, Scotland), make district place names match the scope values exactly. Remember foreign scopes are meant to be ignored (the French/mixed-roster fix on the other branch; avoid relying on foreign scopes).
- **Don’t invent results, but do document approximations.** If a real system needs district-level results you cannot source, use curated/calibrated bloc profiles and say so clearly in the country map doc and central notes. Keep labels, unit words (`ATLAS_UNIT_LABELS` in `resultsAtlas.ts`), majority thresholds and seat totals aligned with the real system.
- **New modes/fields need full plumbing.** If you extend `ElectionMode` or `CountryDistricts`/`DistrictElectionResult`, check every switch/record/UI consumer (`districts.ts`, `electoralSystems.ts`, `gameEngine.ts`, `reducerLogic.ts`, `resultsAtlas.ts`, CampaignStage/Atlas/Briefing/CoalitionFormation, `saveManager.ts`, `scripts/validate-data.mjs`, `scripts/verify-electoral-logic.mjs`). Keep old saves and existing countries working.
- **Write a deterministic country verifier.** Use esbuild-bundled TypeScript like `scripts/verify-uk-districts.mjs` / `verify-usa-districts.mjs`; assert counts, seat totals, allocation edge cases (thresholds, ties, zero-vote districts), map orientation and save round-trip where relevant. Run it directly; the lead wires it into `package.json` when integrating separate PRs.
- **Avoid version/package churn in country branches.** Do not bump `package.json`/`package-lock.json` or edit `src/lib/version.ts`; the lead reconciles version/changelog/verify-script wiring across the separate PRs. Update `docs/maps/<country>.md`, `docs/maps/README.md` and `docs/district-elections.md` as needed.
- **Browser-verify the actual setup → campaign → results flow** in addition to `npm run validate:data`, `npm run verify`, `npm run typecheck`, `npm run build`; report any UI copy that still says “seats” incorrectly, missing unit words, or modes not appearing in setup.

---

## Germany

Target real-world system: Bundestag, 630 seats from 2025 reform — personalised proportional representation (MMP): 299 constituency first-vote FPTP winners plus party-list seats allocated proportionally by second-vote/Land lists; 5% threshold (or 3 constituency wins); no overhang/balance seats under the 630 cap. Research current rules and sources before coding.

### Implementation notes

_To be completed by the Germany branch._

### Problems / tips

_To be completed by the Germany branch._

---

## Spain

Target real-world system: Congress of Deputies, 350 seats, 52 multi-member constituencies (50 provinces + Ceuta/Melilla), D’Hondt highest averages per constituency with a 3% constituency threshold; seat apportionment by population. Lower chamber only unless clearly documented.

### Implementation notes

_To be completed by the Spain branch._

### Problems / tips

_To be completed by the Spain branch._

---

## Italy

Target real-world system: Chamber of Deputies, 400 seats. **Check the law in force as of December 2026** (the 2017 Rosatellum mixed system vs the newer 2026 reform reported as a proportional system with a majority bonus) and implement the current real-world Chamber system, or clearly document why a specific contained version is used. Research current official sources before coding.

### Implementation notes

_To be completed by the Italy branch._

### Problems / tips

_To be completed by the Italy branch._

---

## Japan

Target real-world system: House of Representatives, 465 seats — 289 single-member districts by FPTP plus 176 proportional-representation seats from 11 regional blocks (parallel mixed system, not compensatory). Voters cast a district vote and a party vote; research threshold/list rules current for the next general election.

### Implementation notes

_To be completed by the Japan branch._

### Problems / tips

_To be completed by the Japan branch._

---

## Poland

Target real-world system: Sejm, 460 seats from 41 multi-member constituencies allocated by D’Hondt, with 5% party / 8% coalition thresholds (lower chamber; Senate is separate unless documented otherwise). Seat allocation must reflect the real apportionment.

### Implementation notes

_To be completed by the Poland branch._

### Problems / tips

_To be completed by the Poland branch._

---

## Israel

Target real-world system: Knesset, 120 seats, one nationwide constituency, proportional representation by party list using the Bader–Ofer/D’Hondt highest-averages method with a 3.25% threshold. The existing 15-district map/PR split should be corrected to a national-list allocation (the map may remain as a visual/regional breakdown if clearly labelled).

### Implementation notes

_To be completed by the Israel branch._

### Problems / tips

_To be completed by the Israel branch._

---

## Singapore

Target real-world system: Parliament, 97 elected seats as of GE2025 — 15 Single Member Constituencies (FPTP) and 18 Group Representation Constituencies (GRCs: eight 4-member and ten 5-member), where the winning party team takes every seat in the GRC (block voting); voters elect a team/party in GRCs. Replace the current 55 planning-area pseudo-FPTP abstraction with a proper SMC/GRC model using real boundaries/divisions if feasible, or document the closest honest map approximation.

### Implementation notes

- **Real system modelled (GE2025):** 97 elected seats — 15 Single Member Constituencies (FPTP, 1 MP each) and 18 Group Representation Constituencies (8 four-member and 10 five-member GRCs; 15 + 32 + 50 = 97). Voters choose a party team in a GRC; the winning team/party takes every seat in that constituency (winner-take-all block voting). A majority is 49 of 97. The 33-division list, 4/5-member GRC split and Annex B elector counts come from the Electoral Boundaries Review Committee 2025 report (Cmd 34 of 2025, accepted 11 March 2025): <https://www.eld.gov.sg/pdf/White_Paper_on_the_Report_of_the_Electoral_Boundaries_Review_Committee_2025.pdf>. Official map: Elections Department *Electoral Boundary 2025 (GEOJSON)* via data.gov.sg dataset `d_7ddf956dfc1c59080bf95bba1c58a5d2` (<https://data.gov.sg/datasets/d_7ddf956dfc1c59080bf95bba1c58a5d2/view>, Singapore Open Data Licence; ELD index <https://www.eld.gov.sg/elections_map_electoral.html>). The map is now `mapKind: "official"`, 33 real divisions with north-up projected official boundaries, `kind` labels (`SMC`, `4-member GRC`, `5-member GRC`) and `weight` = official elector counts (sum 2,753,226).
- **Generic multi-member block mode:** added `ElectionMode` value `district-block` (**Block vote**; Singapore override **SMC & GRC block vote**) and optional `DistrictDefinition.seats` (winner-take-all seats, default 1) + optional `kind` display label. `district-block` selects the top party in each district after the shared tactical squeeze and awards that winner all of the district's `seats`; single-seat divisions therefore behave exactly like `district-fptp`. `district-fptp` remains single-member. `districtSeatCount`, `modeSummary`, `districtSeatsAtStake`, `isDistrictMode` and all mode labels/descriptions were extended generically. Singapore offers only `district-block` and `national-pr` — no `district-pr` (so no separate PR into GRCs) and no separate `district-fptp`.
- **Plumbing updated:** `electoralSystems.ts` allocation (`totalSeats` = sum of block seats, no group results for block); `reducerLogic.ts`/`GameContext.ts`/`electionHistory.ts` seat totals and majority/coalition mandate paths already flow through `allocateDistrictSeats` and `seatsByParty`; `resultsAtlas.ts` now carries `seatsAtStake`, `winnerSeats`, `kind`, `isBlockVote`, counts aggregate seats by winner seats, uses Singapore unit words **constituency/constituencies**, and keeps a single district level; `atlasReveal.ts` reveals whole multi-member divisions and awards all seats at once; `AtlasDetailPanel`, `AtlasMapStage`, `AtlasTabsContent`, `AtlasResultsView`, `MainMenu` show seat counts and GRC/SMC labels; `saveManager.ts` normalises `district-block` results (33 districts, 0 groups, totalSeats = 97), rejects old 33-seat totals and partial GRC awards, accepts `district-block` in previous-election/sitting-parliament shapes and falls back retired modes for Singapore to `national-pr`; `validate-data.mjs` accepts the new mode and validates `seats`/`kind`.
- **Map builder and data:** new `scripts/build-singapore-district-data.py` fetches/caches the ELD GeoJSON, simplifies with Shapely (`preserve_topology=True`, 0.00025° ≈ 28 m, dropping slivers < 1e-6 deg²), preserves holes with opposite winding, projects at mid-latitude with `y = -lat`, and emits ~47 KB of paths over 78 subpaths. Local bloc profiles are game-curated aggregates of the previous 55 planning-area profiles (snapshot in `scripts/data/singapore-planning-area-blocs.json`), distributed by `old weight × intersection area / old area` using geoBoundaries `SGP ADM2` geometry. `groups[]` holds one dormant single-division metadata entry per division because the shared schema requires groups; block mode ignores it and no PR groups are stored. `scripts/build-district-data.py` now regenerates only Belgium and Israel and preserves Singapore.
- **Verifier:** `scripts/verify-singapore-districts.mjs` asserts 15 SMCs + 8 four-member GRCs + 10 five-member GRCs = 33 divisions / 97 seats, official source metadata, GE2025 names/kinds/seat counts/elector weights, upright map paths and labels inside the 1000×700 viewBox, 5-seat and 4-seat GRC block awards, SMC block = FPTP (including tactical squeeze and zero-vote guard), no PR group results/mode/region levels, Atlas 33 units / 97 seats / 49-seat majority and 33 reveal steps summing to 97, plus block-save round-trip and rejection of the old 33-seat total and partial GRC awards. Run with `node scripts/verify-singapore-districts.mjs`.

### Problems / tips

- **Official boundaries beat administrative approximations.** The old 55 planning areas / 5 regions / 93-seat PR layer were not electoral constituencies at all (and geography did not nest). Replacing them with the official 33-division ELD GeoJSON removed the need to fake GRC groupings from planning areas; only the local voter-bloc profiles remain curated approximations because the game has no GE2025 result-calibration pipeline for Singapore.
- **Tactical squeeze in GRCs is an approximation.** The shared `applyTacticalSqueeze` treats each GRC as one plurality contest between party teams; it takes the top party and awards all 4/5 seats. Real GRCs are team contests with minority-candidate requirements, and the game does not model individual team rosters. Documented as a simplification in `docs/maps/singapore.md`.
- **Don't leak old mode/data assumptions.** Adding a mode means updating every place with literal mode checks (`saveManager.ts` normalisers, `validate-data.mjs`, `districts.ts`, `electoralSystems.ts`, `resultsAtlas.ts`, `atlasReveal.ts`, UI copy) and checking hard-coded `1 seat` copy in Atlas detail/list/reveal paths. The old `saveManager` fptp branch assumed `totalSeats === districts.length` and rejected non-empty groups, which would reject a 33-district / 97-seat block save; it now sums `district.seats`. `normalizeDistrictResults` also validates that a GRC Save entry awards all of its seats or none.
- **Keep old builders from clobbering new data.** `build-district-data.py` previously regenerated Singapore as 55 planning areas; its `main()` now builds only Belgium and Israel and preserves existing keys. If a future run of an old builder is needed, diff `countries.SINGAPORE` first.
- **Dormant groups vs PR artifact.** The validator requires every district to be covered by a group. Singapore uses one single-division metadata group per division with `seats` equal to the division's seats, and offers no `district-pr`; verifier and UI assert block mode produces `groups: []` results and no region-level Atlas aggregates, so the metadata cannot be mistaken for GRC proportional representation.
- **Elector weights are counts, not thousands.** `SGP_DIVISIONS` uses the exact EBRC Annex B counts (total 2,753,226). Don't reuse the old hand-entered `SGP_POP` thousands scale for the new districts.
- Check `resultsAtlas.ts` reveal/units: `AtlasResultsView` now counts distinct constituencies (33) in the reveal bar for winner-take-all modes while the seat bar counts 97 seats, and `atlasReveal.ts` entity `seatsCount` must use `winnerSeats`, not 1.
