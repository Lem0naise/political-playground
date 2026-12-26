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

- **System and apportionment:** Sejm district-PR uses the legal 41 okręgi and 460 seats from Annex 1 of the Election Code (7–20 seats each; 231 for a majority), allocated by D’Hondt independently in each okręg (`allocation: "d-hondt"`). Seat counts and 30 September 2022 population weights are stored in `scripts/data/poland-okregi-2023.json` and match the PKW 2023 table; no seats are recalculated from current population. Poland offers `district-pr` as **Sejm proportional (D’Hondt)** and `national-pr`; FPTP is not offered for the Sejm. The Senate (100 single-member seats) is out of scope.
- **Thresholds:** added backwards-compatible country-level `thresholds: { party: 5, coalition: 8 }` in `src/types/districts.ts` / `CountryDistricts`, plus optional `coalition?: boolean` on `PartyPreset`, `Candidate` and `parties.json`. `allocateDistrictSeats` accepts candidate metadata (`{ id, coalition? }`) or legacy numeric IDs (defaulting to the party threshold), pools votes across all 41 districts to compute each list’s national share, excludes lists below their category threshold before every okręg’s D’Hondt allocation, and leaves all 460 seats allocated among qualifying lists. Exact 5% / 8% qualifies; 4.9% / 7.9% does not; the test is national, not per-okręg. The default Poland roster marks Civic Coalition and Third Way as `coalition: true` (2023 coalition committees); Law and Justice, Confederation and The Left (matching 2023 KW Nowa Lewica) use 5%. The minority exemption (e.g. German Minority in Opole) is not modelled.
- **Map:** new `countries.POLAND` in `src/data/districts.json` built by `scripts/build-poland-district-data.py`, replacing only Poland atomically. The 41 okręgi are exact Annex 1 unions of the 380 powiat-level ADM2 units (land counties + city counties) from geoBoundaries `POL` `ADM1`/`ADM2` (OpenStreetMap / Wambacher 2017, ODbL; cached under `/tmp/opencode/geo/pol-*.geojson`, not committed), projected equirectangularly at mid-latitude with north up into 1000 × 700 and simplified (tolerance 1.1). `mapKind` is `admin` because coordinates are administrative OSM geometry, not an official PKW boundary file, even though the okręg composition is legal. Districts carry `region` = voivodeship; `ATLAS_UNIT_LABELS` uses *okręg/okręgi* and *voivodeship(s)*.
- **Local blocs:** each okręg’s 5-bloc profile is a documented calibration: the five main 15 October 2023 Sejm committee vote shares by okręg (compiled from PKW via Wikipedia’s by-constituency table, stored in `scripts/data/poland-okregi-2023.json`) are mapped one-to-one to the existing five Poland blocs and renormalised (minor lists and German Minority omitted). This is a party-vote-to-bloc heuristic, not census/survey data or a historical replay; 2023 national reference is PiS 35.38% / 194 seats, KO 30.70% / 157, Third Way 14.40% / 65, Nowa Lewica 8.61% / 26, Konfederacja 7.16% / 18.
- **Atlas / mandate / coalition / saves:** seat totals flow through the existing mandate helpers (`mandateShareForParties`, `mandateShareForCandidate`, `mandateScores`, `sortResultsByMandate`). `AtlasModel` adds `thresholdSummary` (`National threshold: 5% for parties · 8% for coalitions`, rendered in Results), and the Atlas region aggregate now sums complete member seat groups so Poland’s 16 voivodeships show 460 seats instead of zero (generic fallback for district-PR region metadata). `saveManager` normalizes candidate `coalition` (keeps `true`, strips malformed values), `setupPartyFromCandidate` preserves it, and 41-group/460-seat district results round-trip; old saves without coalition flags load as party lists. `validate-data.mjs` validates `thresholds` and coalition flags.
- **Verification:** `scripts/verify-poland-districts.mjs` checks 41 okręgi/41 groups, official seat table, 460 seats, 7–20 bounds, blocs, D’Hondt against a reference per group, exact 5%/8% boundaries, 4.9%/7.9% exclusion, a 20% local result below the national threshold, numeric-ID backwards compatibility, zero-vote handling, mandate helpers, Atlas 16-voivodeship/460 aggregation and threshold copy, save round-trip with coalition flags, and upright map labels. Docs: `docs/maps/poland.md` (plus updates to `docs/maps/README.md` and `docs/district-elections.md`).

### Problems / tips

- **OSM/geoBoundaries name aliases in `POL ADM2`:** `powiat jeleniogórski` is the old name for official `karkonoski`; English `… County` names map to Polish adjectives (`Lipno` → lipnowski, `Grodzisk Mazowiecki` → grodziski, `Siedlce` → siedlecki, `Żyrardów` → żyrardowski, `Bielsko` → bielski, `Gliwice` → gliwicki, `Racibórz` → raciborski, `Tarnowskie Góry` → tarnogórski, `Wodzisław` → wodzisławski, `Colberg` → kołobrzeski, `Kutno` → kutnowski), and the city is spelled `Krakow`. Duplicate county names (grodziski, bielski, brzeski, świdnicki, tomaszowski, etc.) must be matched together with their ADM1 voivodeship, not by name alone. Okręgi 8, 21, 24 and 33 are whole voivodeships; okręg 19 lists non-geographic `zagranica`/`statki`, which have no polygon.
- **Do not apply the threshold per district:** a 5%/8% test inside each small okręg would wrongly eliminate parties that clear the nationwide threshold; pool the weighted district votes across all 41 okręgi first (as implemented). Likewise, do not transfer below-threshold votes.
- **Official seat names differ from English Wikipedia constituency page titles:** use the Annex 1 OKW seat names (12 = Chrzanów, 13 = Kraków; 29 = Gliwice, 30 = Rybnik, 31 = Katowice, 32 = Sosnowiec; etc.); both 19 and 20 have seat Warszawa, so the map names them Warszawa I (city) and Warszawa II (suburbs) to keep labels distinct. The 2023 Wikipedia by-constituency table also calls 19–20 Warsaw I/II and 12–13 Kraków I/II; match rows by number, not title. One row (Warszawa I) sums to 99% from rounding/omitted lists; renormalisation handles it.
- **Atlas region aggregation:** adding `region` metadata to 41 one-district PR groups creates 16 voivodeship aggregate units whose names do not match group names. Without the `derivedSeatsFor` fallback in `buildAtlasModel`, those regions would show 0 seats; keep it when refactoring resultsAtlas.
- **Geometry caveats:** the 2017 OSM layer predates the karkonoski rename and is simplified; `mapKind: admin` is intentional. Overseas/ship votes assigned to okręg 19 in real law are noted but have no separate polygon or weight. Do not mark the map `official` without replacing geometry with a PKW/official boundary source.
- **Threshold UI/config edge cases:** custom/mixed Polish rosters default to 5% party lists (no party editor toggle for coalition status), and `thresholds` only applies to `district-pr`; keep `coalition` flags boolean and only use them with a configured coalition threshold, as enforced by `validate-data.mjs`.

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

_To be completed by the Singapore branch._

### Problems / tips

_To be completed by the Singapore branch._
