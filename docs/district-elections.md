# District elections

Thirteen countries have bundled district maps in [districts.json](../src/data/districts.json): Belgium, France, Germany, India, Israel, Italy, Japan, the Netherlands, Poland, Singapore, Spain, the United Kingdom and the United States. The setup screen offers whichever modes are listed in a country's `modes` array. Detailed sources, derivations and limitations live in [docs/maps/README.md](maps/README.md) and each country's map page.
Thirteen countries have bundled district maps in [districts.json](../src/data/districts.json): Belgium, Canada, France, Germany, Israel, Italy, Japan, the Netherlands, Poland, Singapore, Spain, the United Kingdom and the United States. The setup screen offers whichever modes are listed in a country's `modes` array. Detailed sources, derivations and limitations live in [docs/maps/README.md](maps/README.md) and each country's map page.

## Countries and real-world systems

- **United Kingdom:** national vote share and **First Past the Post** across 650 Westminster constituencies calibrated to 2024 results.
- **France:** national vote share and **First Past the Post** across 577 Assemblée nationale constituencies (including overseas and Français établis hors de France), plus a separate two-round **Presidential election** campaign type.
- **Netherlands:** national vote share and **National list PR** across 20 kieskringen feeding one 150-seat D’Hondt list.
- **United States:** national vote share, **State proportional** (50 states elect 435 House seats by Sainte-Laguë using 2020 Census apportionment), **Senate First Past the Post** (50 states, one Senator each, 26 for a majority), and a separate **Presidential election** using the 50-state Electoral College (535 EVs, 268 to win, state-delegation contingent election if needed).
- **Belgium:** 11 provinces/Brussels, FPTP and district PR (150 seats).
- **Germany:** **Bundestag personalised PR** (`mixed-member-pr`): 630 seats, 299 official 2025 Wahlkreise, 16 Länder lists, 5% or 3 constituency-win threshold, national Sainte-Laguë allocation with Land distribution and no overhang/balance seats.
- **Spain:** **Congress of Deputies** (`district-pr`): 52 constituencies (50 provinces + Ceuta/Melilla), 350 seats, D’Hondt per constituency with a 3% threshold and 2026 population apportionment.
- **Italy:** **Chamber proportional (Law 180/2026)** (`district-pr`): 400 seats — 384 ordinary seats by national Hare quota/largest remainder with 3% threshold and 70-seat bonus at 42% capped at 220 domestic seats, plus separate Aosta Valley (1), Trentino-Alto Adige (7), Overseas Europe (3) and Overseas Rest of World (5) groups; map uses 20 regions plus schematic overseas tiles.
- **Japan:** **Parallel mixed-member** (`parallel-mixed`): 465 seats — 289 real single-member districts by FPTP plus 176 party-list PR seats across 11 statutory blocks (D’Hondt, no threshold, non-compensatory).
- **Poland:** **Sejm proportional (D’Hondt)** (`district-pr`): 460 seats across 41 okręgi with nationwide 5% party / 8% coalition thresholds.
- **Israel:** **Knesset national list PR** (`district-pr`): 120 seats from one nationwide D’Hondt group with a 3.25% threshold; the 15-district map is retained only as a regional breakdown.
- **India:** **Lok Sabha First Past the Post** (`district-fptp`): 543 single-member parliamentary constituencies, 543 seats, 272 for a majority; 2024 ECI state/UT distribution (28 States 524 seats + 8 UTs 19 seats); 36 State/UT metadata groups for Atlas aggregates; map from the India Geodata community 2024 reference (DataMeet base, approximate display geometry) with 2024 ECI elector weights; the 2026 Delimitation Act 850-seat expansion is enacted but awaits a Commission's final orders, so 543 seats remain in force for the next election.
- **Singapore:** **SMC & GRC block vote** (`district-block`): official GE2025 map with 15 Single Member Constituencies + 18 Group Representation Constituencies (eight 4-member, ten 5-member) = 97 seats; each division's winning party takes all its seats.
- **Canada:** **House of Commons first past the post** (`district-fptp`): 343 single-member ridings across the 10 provinces and 3 territories (2023 Representation Order, current Bill C-25 names), 172 seats for a majority; official Statistics Canada generalized land geometry and official 2025 elector weights; Bloc Québécois scoped to Quebec; curated province/density bloc profiles.

## Data model

[districts.json](../src/data/districts.json) is bundled with the app and validated by [validate-data.mjs](../scripts/validate-data.mjs). It is never fetched at runtime. Each country entry contains:

- `mapKind` and `source`: provenance shown in setup previews, Atlas captions and docs. UK, France, Singapore, Germany and India use `official` boundaries; Belgium, Israel, Italy, Japan, the Netherlands, Poland, Spain and the USA use `admin` or `official`/`admin` as documented per country. `source` records URL, licence and notes.
- `mapKind` and `source`: provenance shown in setup previews, Atlas captions and docs. UK, France, Singapore, Germany and Canada use `official` boundaries; Belgium, Israel, Italy, Japan, the Netherlands, Poland, Spain and the USA use `admin` or `official`/`admin` as documented per country. `source` records URL, licence and notes.
- `districts`: stable district IDs, display names, population/elector weights, local `blocs` shares summing to 1, pre-projected SVG `path` and label point. Optional `kind` and `seats` support winner-take-all divisions (Singapore SMC/GRC labels and 4/5-seat GRCs). Optional `nation`/`region` define Atlas aggregates and party scope places.
- `groups`: seat groups used by district PR and mixed modes, with optional `allocation` (`"sainte-lague"` default, `"d-hondt"` or `"hare-largest-remainder"`), `threshold` (per-group percentage 0–100), `thresholdVoteGroupIds` (groups summed for the threshold; defaults to the group itself) and `majorityBonus` (`thresholdPct`, `seats`, `capSeats`, optional `voteGroupIds` and `capGroupIds`). Special cases:
  - Spain, Israel and Italy use per-group `threshold` percentages; Israel/Italy can also rely on a single nationwide group or `nationalList: true`.
  - Poland uses country-level `thresholds: { party, coalition }` pooled across all districts; party presets/candidates may carry `coalition: true`.
  - Japan uses 11 PR block groups (D’Hondt) alongside 289 FPTP districts in `parallel-mixed`.
  - Germany uses 16 Land groups whose `seats` are Wahlkreis-count metadata, with chamber rules in `mixedMember: { totalSeats, thresholdPercent, thresholdConstituencyWins, regionalLists }`.
  - Singapore's block-vote divisions carry one dormant metadata group per division because the schema requires group coverage; block mode produces no PR group results and offers no `district-pr`.
- Optional `modes`: when omitted, setup offers `national-pr`, `district-fptp` and `district-pr`; country entries override this (for example Germany/USA/France presidential options, Italy/Spain/Poland/Israel offer `district-pr`, Singapore offers `district-block`, Japan offers `parallel-mixed`, India offers `district-fptp`).
- Optional `modes`: when omitted, setup offers `national-pr`, `district-fptp` and `district-pr`; country entries override this (for example Germany/USA/France presidential options, Italy/Spain/Poland/Israel offer `district-pr` and Canada offers `district-fptp`, each alongside national vote share; Singapore offers `district-block`; Japan offers `parallel-mixed`).
- Optional `modeInfo`: per-mode labels, descriptions and summaries (`electionModeLabel`, `electionModeDescription`, `modeSummary`, `isNationalListMode`).

## Modes and allocation

`ElectionMode` supports `national-pr`, `district-fptp`, `district-pr`, `district-block`, `parallel-mixed` and `mixed-member-pr`. [electoralSystems.ts](../src/lib/electoralSystems.ts) is the pure allocation module:

- **Winner-take-all** (`district-fptp`, `district-block`): tactical squeeze (`TACTICAL_GAP_FLOOR = 5`, `TACTICAL_GAP_SCALE = 15`, `TACTICAL_LOSS_RATE = 0.15`), zero-vote districts award no seat, and `district-block` awards `district.seats` to the winner.
- **District PR** (`district-pr`): sums district votes per group; applies national/coalition thresholds and per-group thresholds/threshold groups; allocates by highest averages (Sainte-Laguë or D’Hondt) or Hare quota/largest remainder; supports majority bonuses and caps.
- **Parallel mixed** (`parallel-mixed`): FPTP district seats and group PR seats are allocated separately and added without compensation.
- **Mixed-member proportional** (`mixed-member-pr`): national second-vote highest-averages allocation among threshold/constituency-win eligible parties, distributed across Land groups before seating constituency winners up to each group's entitlement; excess winners are unseated and the chamber stays fixed with no overhang/balance seats.

`conductPoll` projects local district votes from each district's bloc composition and current per-bloc support. `assignVoterDistricts` assigns voters to districts conditioned on bloc; `VOTER_DISTRICTS` persists in saves. Mandate/coalition checks use `mandateShareForParties`, `mandateShareForCandidate` and `mandateScores` so seat-based modes work consistently. Existing saves default to national vote share; `SAVE_VERSION` is 4.4.

## Map pipeline and sources

Country pages live in [docs/maps/README.md](maps/README.md). Highlights:

- [UK FPTP](maps/uk-fptp.md), [France](maps/france.md), [Netherlands](maps/netherlands.md), [USA](maps/usa.md), [Belgium](maps/belgium.md), [Singapore](maps/singapore.md), [Israel](maps/israel.md), [Italy](maps/italy.md), [Germany](maps/germany.md), [Spain](maps/spain.md), [Japan](maps/japan.md), [Poland](maps/poland.md), [India](maps/india.md).
- Builders: `build-uk-district-data.py`, `build-france-district-data.py`, `build-netherlands-district-data.py`, `build-usa-district-data.py`, `build-district-data.py` (Belgium + Israel; preserves Singapore/others), `build-singapore-district-data.py`, `build-germany-district-data.py`, `build-spain-district-data.py`, `build-italy-district-data.py`, `build-japan-district-data.py`, `build-poland-district-data.py`, `build-india-district-data.py`.
- [UK FPTP](maps/uk-fptp.md), [France](maps/france.md), [Netherlands](maps/netherlands.md), [USA](maps/usa.md), [Belgium](maps/belgium.md), [Singapore](maps/singapore.md), [Israel](maps/israel.md), [Italy](maps/italy.md), [Germany](maps/germany.md), [Spain](maps/spain.md), [Japan](maps/japan.md), [Poland](maps/poland.md), [Canada](maps/canada.md).
- Builders: `build-uk-district-data.py`, `build-france-district-data.py`, `build-netherlands-district-data.py`, `build-usa-district-data.py`, `build-district-data.py` (Belgium + Israel; preserves Singapore/others), `build-singapore-district-data.py`, `build-germany-district-data.py`, `build-spain-district-data.py`, `build-italy-district-data.py`, `build-japan-district-data.py`, `build-poland-district-data.py`, `build-canada-district-data.py`.
- Regenerate one country at a time, preserving other entries; caches live under `/tmp/opencode/geo/`. Then run `npm run validate:data`, `npm run verify`, `npm run typecheck` and `npm run build`.

## Verification

`npm run verify` runs `verify:districts` (UK, France, Netherlands, USA, Germany, Spain, Italy, Japan, Poland, Israel, Singapore), `verify:logic` (`scripts/verify-electoral-logic.mjs`, including scope fixtures and USA Electoral College tests) and `verify:presidential` (`scripts/verify-presidential.mjs`, France regional projection). The Canada verifier `scripts/verify-canada-districts.mjs` is run directly in this branch; the lead wires it into `verify:districts` when integrating.

Manual browser checklist:

- Start each country's offered district modes and check setup preview, unit words, district counts and seat totals: Germany 299 Wahlkreise/630 seats; Spain 52/350; Italy 22 regions/400; Japan 289 districts + 11 blocks/465; Poland 41 okręgi/460; Israel 15 map districts/one 120-seat national list; Singapore 15 SMCs + 18 GRCs/97; India 543 constituencies/543 seats/272 majority (36 State/UT aggregates); USA 50 states (435 House / 50 Senate); Netherlands 20 kieskringen/150; UK 650; France 577; Belgium 11.
- Start each country's offered district modes and check setup preview, unit words, district counts and seat totals: Germany 299 Wahlkreise/630 seats; Spain 52/350; Italy 22 regions/400; Japan 289 districts + 11 blocks/465; Poland 41 okręgi/460; Israel 15 map districts/one 120-seat national list; Singapore 15 SMCs + 18 GRCs/97; Canada 343 ridings/172 majority across 10 provinces + 3 territories; USA 50 states (435 House / 50 Senate); Netherlands 20 kieskringen/150; UK 650; France 577; Belgium 11.
- Verify FPTP/block details show tactical squeeze, multi-seat awards (Singapore GRCs), and zero-vote guards; district-PR tables show thresholds/majority bonuses/national-list copy; Japan shows separate PR block allocations; Germany shows direct/list Land breakdown and orphaned Wahlkreis explanations.
- Run elections to results, exercise Declaration Night reveal (Skip/Esc, Replay, reduced motion), continue into a new term or snap election, save/export/import at results and mid-campaign, and check mobile layout.
