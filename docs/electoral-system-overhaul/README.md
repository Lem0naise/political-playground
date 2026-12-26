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

- **Law in force on 26 Dec 2026:** 465 seats = 289 single-member districts (2022 revision, used in the 2024 election) + 176 PR seats across 11 blocks allocated by **D’Hondt** with **no vote threshold**. Voters cast a district candidate ballot and a party-list ballot. District winners are plurality; lists are closed/ordered, dual candidates who lose their district can be revived via PR (2024 rule: at least one-tenth of valid district votes), and same-rank dual candidates are ordered by runner-up ratio (惜敗率). List nomination eligibility: five or more Diet members, or 2% of valid votes at the last national election, or two-tenths of a block's seats in candidates.
- **2026 reform verified via web research:** on **23 Dec 2026** the Diet enacted a law cutting PR seats 176 → **145** (total **434**), keeping 289 SMD; merging Chugoku+Shikoku into one 13-seat block (11 → 10 blocks: Hokkaido 6, Tohoku 10, North Kanto 16, South Kanto 19, Tokyo 16, Hokuriku-Shinetsu 8, Tokai 17, Kinki 23, Chugoku-Shikoku 13, Kyushu 17); switching PR from D’Hondt to **modified Sainte-Laguë** (1.4, 3, 5, …); raising the dual-candidate revival floor from **one-tenth to one-sixth**; making unfilled list seats vacancies instead of transfers; and adjusting deposits/unified lists. Commencement is tied to the next redistricting law (boundaries commission recommendation due May 2027; expected to take effect from 2027–28), so elections before commencement still use 465 seats. **Implemented system: the current 465-seat, 289+176, 11-block, D’Hondt system**, with the enacted-but-not-yet-in-force 434-seat reform clearly documented in `docs/maps/japan.md`, `source.note` and this section.
- **Map data (official, exact boundaries):** 289 real 2022-revision single-member district polygons from [sankei-news/japan-constituency-map](https://github.com/sankei-news/japan-constituency-map) (CC BY 4.0; derived from MLIT N03 administrative boundaries and University of Tokyo CSIS / Akira Nishizawa constituency polygons, CC0-equivalent). Population weights are 2020 Census district totals from [gtfs-gis.jp](https://gtfs-gis.jp/senkyoku2022/senkyoku2022_toukei.zip). All 47 prefectures are derived from district metadata (`nation`); the 11 statutory blocks are assigned by prefecture (`region`) and match `groups[]` names/seat counts exactly. Map is projected with north up and simplified at 0.012°.
- **New generic engine mode `parallel-mixed`:** added to `ElectionMode` and fully plumbed through types, `districts.ts`, `electoralSystems.ts`, `saveManager.ts`, `validate-data.mjs`, `resultsAtlas.ts`, `atlasReveal.ts`, Atlas detail/tabs/map stage, and `docs/district-elections.md`. Allocation runs FPTP in every district (289 seats, tactical squeeze, zero-vote guard) and highest-averages PR in every group (176 seats, group `allocation`, default Sainte-Laguë; Japan uses `d-hondt`) on **separate tiers**, then adds `seatsByParty`; `totalSeats = districts.length + Σ group.seats` = 465. Save normalization accepts `parallel-mixed` with 289 district entries, 11 group entries, group seat totals matching config, `totalSeats` 465 and party seat totals summing to 465; rejects wrong totals (e.g. 434), missing blocks or mismatched party totals. `PreviousElection`/`SittingParliament` normalization also accepts the mode. `AtlasModel` gains `isParallelMixed`; block aggregates add SMD winners + block PR seats, prefecture aggregates show SMD winners only, and district detail cards show the FPTP winner plus the separate PR block allocation. Reveal plan declares 289 districts then 11 empty-district PR block waves whose seats sum to 176.
- **Bloc profiles:** curated deterministic game constants derived from 2020 population density percentile and block tilt between rural/urban archetypes using Japan's five existing country blocs (population-weighted national mix ≈ 32% conservative, 32% urban, 16% pacifist, 12% neoliberal, 9% Komeito). Not real constituency polling or 2024 results; documented in `docs/maps/japan.md`.
- **Builder & verifier:** `scripts/build-japan-district-data.py` replaces only `countries.JAPAN` atomically, preserving every other country. `scripts/verify-japan-districts.mjs` (esbuild-bundled TS) asserts 289 districts / 11 blocks / 47 prefectures / 176 PR + 289 SMD = 465; statutory per-block seats; map north-up orientation; D’Hondt per block against a reference; small 2-district parallel fixture 3–1 (not compensatory 2–2); zero-vote guards; save round-trip and rejection cases; Atlas totals (11 regions sum 465, 47 nations, Hokkaido 20 = 12+8, Tokyo PR 19).

### Problems / tips

- **2026 reform timing trap:** the 434-seat law was enacted in December 2026 but is not yet in force; don’t silently change the map to 434 unless you also update the task/target and the commencement assumption. If updating later: change builder `BLOCKS` (merge Chugoku+Shikoku, 10 blocks, 145 PR), add **modified Sainte-Laguë** (`divisors 1.4, 3, 5, 7…`) to `SeatAllocationMethod`/`allocateHighestAverages`, set group allocation, update `modeInfo`/summary and all tests (`totalSeats 434`, 145 PR), and check the district-vote revival threshold (one-sixth) is not currently modelled anyway.
- **Two-ballot approximation:** the engine projects one local bloc-derived vote per district. The district tier applies tactical squeeze to it; the party-list tier aggregates the **raw unsqueezed** projected vote per PR block. This keeps the tiers independent and non-compensatory and lets tactical voting affect district seats without touching list seats, but it is not a separate split-ticket party ballot and does not model dual candidacy/惜敗率, list eligibility, deposits or the one-tenth/one-sixth revival floor. Say so in docs. If adding a true separate list projection later, extend `DistrictTally`/poll projection with a second list tally and persist it carefully (backwards-compatible optional field).
- **`isFptp` in Atlas:** for parallel-mixed, district polygons must show the FPTP winner (so `isFptp` is true for district-level UI, tactical-squeeze note, reveal etc.), but region aggregates must **add** group PR seats rather than replace district seats. Use `isParallelMixed` wherever code previously assumed `isFptp` means "no PR groups": region seat aggregation, PR block allocation table in Results, district detail card PR block section, and reveal plan (FPTP districts + PR-only block waves with empty `districtIds`). `winnerModeNoun` returns "district winner".
- **PR method copy:** Japan blocks use D’Hondt; the district detail note should derive the method label from the group config rather than hardcoding D’Hondt if another parallel country uses Sainte-Laguë.
- **Labels/levels:** `nation` = prefecture (47) and `region` = PR block (11) produce three Atlas detail levels; set `ATLAS_UNIT_LABELS.JAPAN` to districts / PR blocks / prefectures. Block group names must equal district `region` strings exactly (`Hokkaido`, `Tohoku`, `North Kanto`, `South Kanto`, `Tokyo`, `Hokuriku-Shinetsu`, `Tokai`, `Kinki`, `Chugoku`, `Shikoku`, `Kyushu`) so Atlas can match `groupResultByName`. At default zoom only 11 region anchors show, avoiding 289 tiny urban labels.
- **Verification:** run `node scripts/verify-japan-districts.mjs`, `npm run validate:data`, `npm run verify`, `npm run typecheck -- --pretty false`, `npm run build`, and browser-smoke Japan setup → campaign → results. Do not wire the Japan verifier into `package.json` here (lead integrates).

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

_To be completed by the Singapore branch._

### Problems / tips

_To be completed by the Singapore branch._
