# United States multiparty House, Senate and presidential map

The USA entry in [`src/data/districts.json`](../../src/data/districts.json) models two alternate federal elections on the same 50-state map, and the same map also hosts the standalone **Presidential election** campaign type:

- **State proportional** (`district-pr`, default): a fictional multiparty House of Representatives where each state elects its whole delegation at large by party-list proportional representation using Sainte-Laguë. The 435 seats follow the 2020 Census apportionment (218 for a majority).
- **Senate First Past the Post** (`district-fptp`): each state elects one Senator by first-past-the-post. Each state is a single-member district, the 50 Senate seats are separate from the 435-seat House, and 26 seats form a majority.

The map is drawn with north up: standard Albers equal-area coordinates are converted to SVG coordinates by negating y (so Maine/Washington sit above Florida/California).

## Data and sources

- **50 states:** state boundaries come from geoBoundaries USA ADM1, sourced from the U.S. Census Bureau cartographic boundary file (public domain). The lower 48 use an Albers equal-area conic projection fitted to the shared 1000 × 700 SVG space; Alaska and Hawaii are inset panels sized for legibility.
- **Excluded jurisdictions:** the District of Columbia, Puerto Rico, Guam, American Samoa, the U.S. Virgin Islands and the Northern Mariana Islands are not separate voting delegations and are not districts in the game map.
- **435 House seats:** `groups[]` has one delegation per state; seats match the 2020 Census apportionment (California 52, Texas 38, Florida 28, New York 26, … Wyoming 1) and sum to 435 (218 for a majority). No group overrides `allocation`, so Sainte-Laguë is used by default.
- **50 Senate seats:** the same 50 state districts are used in `district-fptp` mode, where each state awards one seat to its highest-polling party; `districtSeatCount('USA', 'district-fptp')` is 50 and 26 seats form a majority. `groups[]` remain House PR metadata and are not used for FPTP allocation.
- **Local profiles:** each state stores a five-bloc local mix (`maga_populists`, `progressive_urbanites`, `suburban_moderates`, `libertarian_disrupters`, `traditionalist_minorities`). The profiles are curated from broad regional and urban/suburban/rural patterns and are game constants, not official census or election data.
- **Roster:** `public/data/parties.json` under `USA` contains an eight-party multiparty roster: Republican Party, Democratic Party, America First Party, Forward Party, Libertarian Party, Green Party, Progressive Party and American Solidarity Party. The party platforms, leaders and colours are calibrated as a plausible, playable multiparty United States; several pairings remain incompatible across the coalition red-line model.
- **Presidential election** (standalone campaign type, not an `ElectionMode`): the same 50 state polygons and local bloc profiles are used for a US general election. Each state awards its electoral votes — its 2020 House apportionment seats plus two Senate seats — to its top candidate by projected vote share. Alaska/Hawaii remain insets and DC/territories remain excluded, so the map carries **535 electoral votes** and **268 are needed for a majority** (California 54, Texas 40, Wyoming 3, and so on). If no candidate reaches 268, a contingent election gives each of the 50 state delegations one vote between the top two electoral-vote finishers (26 to win). See [Presidential elections](../presidential-elections.md). This mode does not change `modes`, `groups[]` or any map geometry; the House and Senate modes below are unchanged.
- **Country entry:** offers `district-pr` (label **State proportional**, summary “435 House seats · 50 state delegations”), `district-fptp` (label **Senate First Past the Post**, summary “50 Senate seats · one per state”), and `national-pr`. `isNationalListMode` is false: each state is its own group and seat pool.

## Election mechanics

- Each state’s vote total is allocated by highest averages using divisors 1, 3, 5, 7, … (Sainte-Laguë). Parties below a positive vote still do not receive seats; exhausted ballots are not modelled.
- Map winner colouring shows each state’s seat-allocation leader (the party winning the most seats in that delegation), while local vote shares remain visible in the detail card and party-share/lead map modes. In Senate First Past the Post, winner colouring simply shows the Senator-elect in each state.
- If a state’s delegation has a tied seat total, the higher vote total breaks the tie, then lower candidate ID. In Senate FPTP, a tied state vote uses the same higher-votes/candidate-ID/state order tie rules as other FPTP districts.
- A state delegation never elects fewer or more than its apportioned seats. At results, the seat bar shows all 435 seats and the majority marker sits at 218.
- Coalition formation, government confidence and mandate tests use seats rather than vote shares.
- In the separate presidential campaign type, the map is repainted by each state's projected presidential winner and labels show electoral votes; the House (218 of 435) and Senate (26 of 50) majorities are untouched.

## Regenerating

```bash
python3 scripts/build-usa-district-data.py
node scripts/verify-usa-districts.mjs
npm run validate:data
npm run typecheck
```

The builder reads `usa-adm1.geojson` from `/tmp/opencode/geo/` (downloading it if missing), reassigns the 2020 apportionment and state population weights, and replaces only `countries.USA` in `src/data/districts.json`. Change curated weights, bloc profiles or state labels in the script rather than editing generated geometry.
