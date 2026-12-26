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

- **Mode/config (backwards-compatible):** added `'mixed-member-pr'` to `ElectionMode` and optional `CountryDistricts.mixedMember = { totalSeats, thresholdPercent, thresholdConstituencyWins, regionalLists }`. Germany uses `{ totalSeats: 630, thresholdPercent: 5, thresholdConstituencyWins: 3, regionalLists: true }` and offers `['mixed-member-pr', 'national-pr']`. `modeInfo` supplies **Bundestag personalised PR**, the description (299 Wahlkreise, 630 seats, 5%/3 wins, Sainte-Laguë, no overhang/balance, 316 majority) and summary `630 seats · 299 Wahlkreise · 16 Land lists · 5% / 3-seat threshold`.
- **Allocation engine (`src/lib/electoralSystems.ts`):** exported `allocateMixedMemberSeats` (also called by `allocateDistrictSeats` for the new mode, with optional fifth argument `secondTallies` for split-ticket fixtures). Pipeline: (1) first votes per Wahlkreis use `applyTacticalSqueeze` and record the FPTP winner in `firstVoteWinner`; (2) national second votes are summed and eligible parties pass inclusive `>= thresholdPercent * total` or `>= thresholdConstituencyWins` direct wins (zero-vote parties can never receive seats); (3) the fixed total is allocated to eligible parties by Sainte-Laguë highest averages; (4) each party's entitlement is distributed across the 16 Land groups by that party's Land second votes using the same highest-averages method; (5) in each Land direct winners are ranked by first-vote share (share of valid first votes in the Wahlkreis) and seated only up to the Land entitlement; excess direct winners are unseated, remaining Land seats become list seats, and no overhang/balance seats are added. `seatsByParty` equals direct + list and sums to 630. New optional result fields: `DistrictResult.firstVoteWinner`, `DistrictResult.secondVotes`, `DistrictGroupResult.listSeats`/`constituencySeats`, `DistrictElectionResult.listSeatsByParty`/`constituencySeatsByParty`.
- **Live game election:** `conductPoll` supplies the same projected district tallies for first and second votes (voters model one simulated party preference); tactical squeeze applies only to first votes. Separate second-vote tallies are supported by the engine API and exercised in the verifier. Poll results, coalition/government mandates, dissolution gates, confidence, `buildPreviousElection` and `buildSittingParliament` all use `seatsByParty` via the updated `isDistrictMode`; majority is 316 of 630.
- **UI/Atlas:** `src/lib/districts.ts` labels/descriptions/mode summary/district seat count and `isMixedMemberMode`; `resultsAtlas.ts` adds `mixedMember`, `AtlasDistrictUnit.firstVoteWinnerId` and `firstVoteWinner`-aware details; Germany unit words are **Wahlkreis/Wahlkreise** and **Land/Länder**; `winnerModeNoun` is **elected MP**. The map's Elected MP mode colours seated constituency winners and hatches unseated first-vote winners (orphaned Wahlkreise); the map chip, tooltips, screen-reader live region, place list, detail panel and Land breakdown table explain direct vs list seats and second-vote coverage. `AtlasResultsView` reveal works via the 16 Land groups. `MainMenu` copy lists Germany among map countries.
- **Saves:** `normalizeDistrictResults` accepts `mixed-member-pr` and validates fixed 630 total, 16 Land group ids, group seat totals summing to 630, `seatsByParty` summing to 630, optional direct/list breakdown consistency, optional `firstVoteWinner`/`secondVotes`, and rejects malformed/duplicate/missing-group saves. `normalizePreviousElection` and `normalizeSittingParliament` also accept the new mode. Older saves still default to `national-pr`; no version bump/package edit was made.
- **Data (`docs/maps/germany.md`):** builder `scripts/build-germany-district-data.py` merges only `countries.GERMANY`, caches the official 299-feature GeoJSON under `/tmp/opencode/geo/germany/wahlkreise-2025.geojson`. Geometry is real **official** 2025 Wahlkreis geometry from Die Bundeswahlleiterin / Statistisches Bundesamt (Geobasis-DE/BKG, Datenlizenz Deutschland – Namensnennung 2.0), generalised and projected north-up into 1000 × 700; weights are official eligible-voter counts; 16 Land groups carry Wahlkreis-count metadata (`seats` sums 299, not a fixed seat quota). Local six-bloc profiles are derived from the official 2025 preliminary final second-vote shares (CDU+CSU → `christian_democrats`, SPD → `social_democrats`, Greens → `green_urbanites`, AfD → `right_wing_populists`, FDP → `market_liberals`, Die Linke+BSW → `anti_establishment_left`, small parties omitted, normalised per Wahlkreis). Existing country model and seven-party Germany roster were left unchanged.
- **Verification/docs:** deterministic `scripts/verify-germany-districts.mjs` checks 299 Wahlkreise, 16 Länder counts/coverage, official provenance/licence, weights, bloc sums, north-up/west-left orientation, mode labels/summary/seat count, 630-seat uniform fixture against a reference Sainte-Laguë allocation, inclusive 5% boundary, 2-win exclusion and unseated winners, 3-win eligibility, Land overhang removal with first-vote-share ranking, split-ticket direct/list seats and Land distribution, empty/zero/malformed/config-missing cases, save round-trip/corruption rejection and the Atlas mixed-member model. Updated `docs/maps/germany.md`, `docs/maps/README.md`, `docs/district-elections.md`; lead still needs to wire the verifier into `verify:districts`/package scripts.
- **Rule sources:** Bundeswahlleiterin Electoral systems and Sainte-Laguë/Schepers glossary pages; BWahlG §§ 1, 4, 5, 6 at gesetze-im-internet.de; BVerfG press release 64/2024 (30 July 2024) on the 2023 reform and interim basic-mandate clause.

### Problems / tips

- **Overhang is handled per Land, not just nationally.** Under §4(3)/§6 BWahlG a party's national seats are first distributed across its Landeslisten, then each Land's constituency winners are ranked by first-vote share and covered only up to that Land's entitlement. A party can therefore keep list seats in one Land while an excess direct winner in another Land is not seated. Do not simply cap direct winners against the national total.
- **Thresholds and edge cases are asymmetric.** 5% is inclusive (`votes * 100 >= 5 * totalValidSecondVotes`); exactly three constituency wins qualifies even below 5%; a below-threshold party with only one or two wins gets no seat and its constituency winners are unseated. A party with zero second votes cannot receive seats even with three direct wins. The real SSW minority exemption is not modelled because the existing game roster has no national-minority party; do not add an invented party for it.
- **Law status caveat for December 2026:** the 2023 reform (fixed 630, second-vote coverage, no overhang/balance) was largely upheld by the Federal Constitutional Court on 30 July 2024, but the court kept the three-constituency basic-mandate clause in force as an interim measure for the 5% threshold. The implementation follows the official BWahlG text with that Maßgabe and the task's 5% / 3-win rule; cite the BVerfG decision in docs.
- **`group.seats` has two meanings.** Existing schema/validator requires positive group seats and `district-pr` treats them as a fixed PR quota, but German Land seat totals are dynamic. Germany's groups store real Wahlkreis counts as metadata (sum 299), and mixed-member save normalization must compare Land group totals against `mixedMember.totalSeats` (630) rather than `config.groups[].seats`. This is documented in the map docs and validator mode check; watch for future generic code assuming `group.seats` is always a chamber allocation.
- **Plumb the new mode through every mode gate.** Besides `ElectionMode` Records, `isDistrictMode`, `districtSeatCount` and `validate-data.mjs`'s `ELECTION_MODES`, `saveManager.ts` had separate mode allowlists in `normalizeDistrictResults`, `normalizePreviousElection` and `normalizeSittingParliament`. Missing any of these silently drops saves or term baselines. The verifier covers save round-trip and previous/sitting mode acceptance indirectly through the normalized state and Atlas.
- **Real geography, honest simulation caveat.** The 299 Wahlkreise are real official boundaries (~302k path chars after 0.45-unit simplification; full paths start `M` and end `Z`) with north up (Flensburg y < Oberallgäu y). The game's existing Germany ideology/party calibration produces different national vote shares from the real 2025 election (CDU/CSU is the single CDU roster party; Die Linke and BSW share a bloc), and the live model uses one simulated preference for both votes. The real 2025 results only drive local bloc geography; do not claim the game reproduces the 2025 result. Empty/missing `mixedMember` rules fail closed with zero seats; empty tallies return the configured chamber total with no seats, and normal save normalization rejects non-630 seat totals.
- **Map label density.** With 299 small Wahlkreise, place-name labels are withheld until zoom (Atlas logic already limits labels by zoom and uses weighted anchors); use the Places tab/search and zoomed map for detail. Orientation and group coverage are pinned in the verifier so future regeneration cannot silently flip or reorder the map.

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

_To be completed by the Singapore branch._

### Problems / tips

_To be completed by the Singapore branch._
