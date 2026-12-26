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

**Law-as-of-date decision (checked 26 December 2026):** implemented the **current** Chamber law, **Law no. 180 of 9 October 2026** (*Stabilicum*, in force 24 October 2026), which rewrote DPR 361/1957 and replaced the 2017 Rosatellum. Sources cross-checked: Gazzetta Ufficiale/Normattiva text (Articles 1, 2, 3, 83), Affinità politica's article-by-article explainer (reviewed 2 December 2026), Reuters and Guardian coverage of the 8 October 2026 approval, and Wikipedia's overview. Constitutional challenges were pending in December 2026 but did not suspend the law; this is flagged in the docs in case the Court changes the rules before the next election.

**Implemented rules:** 400 Chamber seats in five allocation groups: ordinary national 384 seats over 18 regions (Hare quota/largest remainder, 3% national list threshold, 70-seat bonus for a leading list at 42%, capped at 220 domestic seats including the special regions); Aosta Valley 1 (Hare/FPTP-equivalent); Trentino-Alto Adige 7; Overseas — Europe 3; Overseas — Rest of World 5. Special-region and overseas votes count toward the national threshold/ranking/42% test; special-region votes are excluded from the ordinary allocation pool; overseas seats are excluded from the 220 cap. Aosta Valley/Trentino-Alto Adige/overseas groups allocate separately.

**Map:** 20 administrative regions from geoBoundaries `ITA/ADM2` (ISTAT, CC BY 3.0) projected with Albers equal-area (north-up) plus two original schematic overseas tiles, `mapKind: "admin"`. Population weights are ISTAT resident population at 1 Jan 2026 for regions and the 2022 apportionment-based registered citizens for overseas. Regional bloc profiles are curated, not official results. Builder: `scripts/build-italy-district-data.py`; verifier: `scripts/verify-italy-districts.mjs`; docs: `docs/maps/italy.md`.

**Generic engine additions:** `SeatAllocationMethod` adds `hare-largest-remainder`; `DistrictGroup` accepts optional `thresholdPct`, `thresholdVoteGroupIds` and `majorityBonus { thresholdPct, seats, capSeats, voteGroupIds?, capGroupIds? }`; `CountryDistricts` accepts optional `nationalList: true` (for multi-group national allocations such as Italy's ordinary pool plus exception regions) so `isNationalListMode` and the Atlas still treat the map as a national allocation showing local vote leaders. `validate-data.mjs` validates the new fields; `resultsAtlas.ts` has Italy’s "region" unit words. All existing countries are unchanged.

**Approximations/caveats:** the game holds elections by party, not pre-election coalitions, so only the single-list case is modelled: the 10% coalition threshold, strongest sub-3% coalition-list rescue, 20% linguistic-minority exception and the linked Senate 42% condition are **not** simulated. Trentino-Alto Adige's real 4 FPTP + 3 PR seats are collapsed into one 7-seat regional Hare pool (its votes are still excluded from the ordinary pool and its seats count toward the 220 cap). The map uses 20 administrative regions, not the 49 multi-member constituencies; overseas seats are schematic tiles. Bonus-seat geographic *listone* allocation and preference votes are not modelled. When the cap binds, excess winner seats are reallocated by Hare among other qualifying lists (preserves cap and seat total without the full quota recomputation). Overseas votes are included in the national threshold/42% tally as part of the national electoral figure.

**Verification:** `node scripts/verify-italy-districts.mjs` passes (22 districts, 5 groups, 400 seats; map orientation/bounds; independent Hare fixtures for no-bonus threshold, cross-group threshold, 42% bonus, 41.9% no-bonus, 55% cap with domestic total 220 and overseas seats excluded, zero ballots; mandate helpers; sitting parliament 400 seats; `normalizeGameState` round-trip and corruption rejection). Browser smoke on port 5197 reached setup → 4-week campaign → week-2 coalition formation → final results Atlas: header/Results tab showed 400 seats, majority 201, 22 regions, no console errors.

### Problems / tips

- **`validate-data.mjs` is plain JS**, not TypeScript: do not use type predicates such as `(id): id is string =>` in its filters (it fails to parse).
- **Week-2 opening formation interrupts short campaign smoke tests.** With no incumbent government, advancing from week 1 to week 2 triggers the opening coalition formation; wait for the auto-formed AI government's *Return to Campaign* button (or handle the decision modal `.desk-choice` for week-3 events) before clicking `FINAL POLLING` to reach the Atlas. The Results Atlas tab controls are `role="tab"`, not plain buttons.
- **Cap releases seats to other lists while preserving 400 total**, and overseas seats are intentionally excluded from the 220 check; a verifier fixture with a 55% leader produces 220 domestic seats but more than 220 overall once overseas seats are added.
- **National-list UI with exception groups:** without `nationalList: true`, the Atlas colours ordinary regions by the group's national seat leader; setting it makes regions show local vote leaders while region detail still shows each group's allocation. Italy has no sub-district `nation`/`region` aggregates (like the Netherlands/USA).
- Law 180/2026 is under constitutional challenge; re-check the Gazzetta/Normattiva text and the outcome before the 2027 election. If it is struck down/amended, update the builder groups/rules and docs.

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

_To be completed by the Singapore branch._

### Problems / tips

_To be completed by the Singapore branch._
