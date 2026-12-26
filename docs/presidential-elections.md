# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`, `district-block`, `parallel-mixed`, `mixed-member-pr`). France, the United States and Indonesia offer it; the setup screen shows a **What are you electing?** choice with *Parliamentary election* and *Presidential election*, using country-specific explanations and summaries.

## France: two-round national vote

1. **Setup:** choose France → **Presidential election** → choose a party. The party leader is the presidential candidate; the campaign length controls apply to the first-round campaign.
2. **Campaign:** the existing Campaign Desk is used — polls, voter blocs, party actions, policy announcements, weekly events, news and graphs. The projection stage shows the national first-round race instead of district seats: candidate vote-share bar, the 50% outright-win threshold, first place, your candidate, estimated turnout, the top-two runoff pairing on the poll, and a live **Regional projection** map/leader list.
3. **First round:** at the final poll, a candidate with strictly more than 50% wins the presidency immediately. Otherwise the top two advance.
4. **Runoff:** within this contained version there is no separate second-round campaign. At the first-round result the runoff is simulated directly from the actual electorate's preferences between the two finalists using the same voting model and data; the winner becomes President.
5. **Results:** a dedicated two-round results screen shows the winner, first- and second-round candidate tables with votes and shares, turnout, advancement/elimination status, and a region map for France. Regional winners and shares are projected from each region's local voter-bloc composition and the round's per-bloc support. Declaration Night reveals the First round region by region and stays on the settled first round; selecting the **Second round** tab manually starts the runoff reveal before settling on the winner. Declaration Night hides the winner announcement, result totals and summary stats until the reveal settles or is skipped. In a two-candidate French runoff, the declaring hero shows live vote bars for both finalists that grow from 0% as each region reports (with a 50% threshold marker) beside the revealing map; the bars converge on the national result when every region is in. Presidential screens are person-first: setup, stage stats, runoff pairings, state/region breakdowns and pill labels show candidate names (with party as secondary context) rather than party-only labels. Skip/Esc, Replay, round tabs and reduced-motion behaviour work on either round.

### Role of regions

The President is elected by the **national popular vote**: a candidate with more than 50% in round one wins outright, otherwise the top two contest a national runoff. Regions are **not** an electoral college and do not choose the President.

Regions give the election a local political layer:

- **Campaign projection:** the Campaign Desk projects the current poll onto France's 24 regions (including overseas and Français établis hors de France) from each region's district voter-bloc mix and the poll's per-bloc party support. Regional shares show where each candidate runs ahead, while their population-weighted average is anchored to the national poll shares that actually decide the presidency.
- **Results breakdown:** each round stores the same regional breakdown, shown as a map and region inspector. On Declaration Night regions are declared from widest lead to closest, giving the reveal its geographic rhythm.

Each region's shares sum to 100%. The model uses only existing district bloc composition and observed bloc support; it does not invent region-only polling data.

## United States: Electoral College

The USA uses the same 50-state map as **State proportional** and **Senate First Past the Post**, with no map data changes and no additional districts.

1. **Setup:** choose United States → **Presidential election** → choose a party. The party leader is the presidential candidate. The setup notes explain the Electoral College threshold before the campaign starts.
2. **Electoral votes:** each state has its 2020 House apportionment seats plus two Senate seats. The 50-state map excludes DC, Puerto Rico and the other territories (matching the House and Senate modes), so 435 House seats + 100 Senate seats give **535 electoral votes**; **268 electoral votes** are needed for a majority. For example California has 54 (52 + 2), Texas 40 (38 + 2), and Wyoming 3 (1 + 2).
3. **Campaign:** the Campaign Desk projection stage shows a live 50-state electoral-vote map, a 535-seat electoral-vote bar with the 268 majority marker, candidate electoral-vote standings, national vote shares and the selected state's projected shares. State projections use each state's local voter-bloc mixture and the current per-bloc party support, the same deterministic projection basis as the France regional map and the district modes, so multiparty and third-party dynamics survive at state level. Parliamentary seats and constituency projections are not used.
4. **General election:** at the final poll, each state is projected from its local bloc composition and the final per-bloc support; its top candidate wins all of that state's electoral votes (winner-take-all; Maine and Nebraska are not split by congressional district in this contained model). Shares are normalised to 100% within each state and ties break to the lower candidate ID. A candidate with at least 268 electoral votes becomes President. The national popular vote is still reported, so the Electoral College winner can differ from the national vote leader.
5. **Contingent election (runoff):** if no candidate reaches 268, the top two candidates by electoral votes (then states carried, national votes, and lower candidate ID) advance to a contained contingent election. There is no separate campaign week: each of the 50 state delegations casts one vote for the finalist with the higher projected share in that state (ties use national votes, then lower candidate ID). A candidate with at least 26 state delegations wins; a 25–25 state split falls back to the first-round electoral-vote leader, then national votes, then lower candidate ID. The runoff is shown on a second round tab with delegation totals and a state map coloured by delegation winners.
6. **Results:** the results screen shows the winner, general-election candidate table with votes, shares and electoral votes (and states carried), the 50-state results map with clickable/selectable states showing electoral votes and candidate shares, and—if triggered—the contingent-election table and map. Declaration Night reveals the General election state by state and stays settled; selecting **Contingent election** manually starts the runoff reveal. Skip/Esc, Replay, reduced-motion and session guards apply to both rounds.

The general-election table sorts candidates by electoral votes, then national votes, then candidate ID; the contingent round sorts finalists by state delegations. The state map uses the existing north-up Alaska/Hawaii-inset geometry from `src/data/districts.json` (`presidentialMapUnitKey` resolves France regions and US state IDs against the same district paths).

## Indonesia: two-round national vote with provincial spread

1. **Setup:** choose Indonesia → **Presidential election** → choose a party. The party leader is the presidential candidate; the campaign length controls apply to the first-round campaign. Setup copy states the two first-round conditions: more than 50% of the national vote **and** at least 20% in more than half of the 38 provinces (at least 20 provinces).
2. **Campaign:** the Campaign Desk shows the national first-round race (vote-share bar, 50% marker, first place, your candidate, estimated turnout, top-two runoff pairing on the poll) plus a live **Province projection** map/list covering all **38 provinces** over the existing **84 dapil polygons**. Province shares are projected from each province's local dapil voter-bloc mix and anchored to the national poll shares; the map groups all dapil paths belonging to each province under one province leader.
3. **First round:** at the final poll, a ticket wins outright only if it has **more than 50% of the national vote** (strictly >50%; exactly 50% is not enough) **and at least 20% of the vote in more than half of the 38 provinces**. The provincial share test is inclusive (`>= 20%`, matching KPU Decision 503/2024's "lebih dari atau sama dengan 20%"); "more than half" of 38 provinces means more than 19, i.e. **at least 20 provinces**. If no ticket meets both conditions, the top two advance to a runoff.
4. **Runoff:** as with France, contained second-round resolution uses the actual electorate's preferences between the two finalists via the same voting model; no separate second-round campaign week is played.
5. **Results:** the results screen uses the shared two-round layout with **province** unit words (38 map units over 84 dapil paths, a 38-step Declaration Night reveal, and 38-selector/summary breakdown). First-round and runoff tabs behave like France: the first round reveals automatically; selecting **Second round** manually starts the runoff reveal. When a runoff occurs the first-round note states that no ticket met both the >50% national and 20%-province spread conditions. Save normalization preserves the 38-province breakdowns and runoff/no-runoff status.

### Law and sources checked (26 December 2026)

- **1945 Constitution art. 6A(3)–(4)** (Third/Fourth Amendment): the President/Vice-President pair is elected if it obtains more than 50% of the votes in the presidential election and at least 20% of the votes in each province spread over more than half the number of provinces in Indonesia; if no pair qualifies, the two pairs with the most votes contest a second round, won by the pair with the most votes.
- **UU No. 7 of 2017 on General Elections (UU Pemilu) art. 416(1)–(2)** repeats the two-condition first-round rule and top-two runoff; art. 416(3)–(5) provides regional-spread tie-breaks for equal vote totals. **KPU Decision No. 503 of 2024** (*Tata Cara Penetapan Pasangan Calon Terpilih...*) sets out the counting table: national >50%, provincial status "ya" when a ticket's share is **≥20%**, and the required count of provinces with ≥20% is "more than 1/2" (its example computes `(4:2)+1 = 3` for four provinces; with 38 provinces, more than 19 = at least 20). <https://jdih.kpu.go.id/data/data_kepkpu/2024kpt503.pdf>; UU 7/2017 text <https://peraturan.bpk.go.id/Details/37644/uu-no-7-tahun-2017>.
- **38 provinces:** the four new Papua provinces (Papua Selatan, Papua Tengah, Papua Pegunungan, Papua Barat Daya) were created in 2022 and appear in the 2024 election and the current 2026/2029 map; the same 38 provinces are used by the bundled DPR map (PKPU 6/2023) and the presidential projection. No successor election law was enacted as of 26 December 2026: the RUU Pemilu was still being drafted in December 2026 with article deliberation targeted for 2027, so the UU 7/2017 art. 416 rule and current 38-province count are implemented and documented as current law.
- **Two-pair caveat:** MK Decision No. 39/PUU-XVII/2019 (30 September 2019, following MK 50/PUU-XII/2014) held art. 416(1) not applicable when only two candidate pairs contest the election. The game does not model that exception (see limitations).
- **Nomination threshold:** the old art. 222 requirement of 20% of DPR seats or 25% of national valid votes to nominate a ticket was struck down by MK Decision No. 62/PUU-XXII/2024 (2 January 2025) with effect for 2029. The game does not model a presidential nomination threshold.

### Spread rule configuration

Indonesia sets `presidentialUnit: "region"`, `presidentialUnitLabels: { one: "province", many: "provinces" }` and `presidentialSpread: { thresholdPercent: 20, minRegions: 20 }` in `src/data/districts.json`. `presidentialSpread` is a generic optional `CountryDistricts` field validated by `scripts/validate-data.mjs`; `finalizePresidentialElection` enforces it for configured two-round countries after projecting first-round regions. Exact boundary tests in `scripts/verify-indonesia-districts.mjs` cover 50% national (strictly not enough), 20% provincial share (inclusive), 20 versus 19 qualifying provinces, and runoff fallback when either the national-majority or spread condition fails. When the field is absent (France, United States, other two-round countries) behaviour is unchanged.

### Constraints and approximations

- **Party leader as ticket:** the game has candidates/parties, not separate President/Vice-President tickets. Each party leader stands as the presidential candidate with no modelled running mate, pair nomination, or coalition-ticket mechanic; the 2024 roster is the existing three-party Indonesia roster. The old 20%/25% nomination threshold is not modelled (and was struck down for 2029).
- **Dapil map vs province projection:** the 84 dapil polygons are the only bundled Indonesian map geometry; each dapil carries `region` = one of 38 provinces, so presidential mode groups the 84 paths into 38 province units rather than inventing province-only polygons. Province weights are sums of the 2024 dapil valid-vote weights; local province profiles derive from the documented partisan 2024 vote-to-bloc heuristic, not province polling.
- **Overseas votes:** KPU Decision 503/2024 notes that valid votes from abroad are not counted in the art. 416 determination. The bundled map folds DKI Jakarta II's 129 overseas polling posts into that dapil's votes and thus into the national/province totals; this is not separately modelled.
- **Two-pair exception and tie-breaks:** MK 39/PUU-XVII/2019's rule that art. 416(1) does not apply to a two-pair election is not modelled; every race with a spread config applies both conditions before a runoff. Art. 416(3)–(5)'s regional-spread ranking for exact vote ties is not modelled; existing deterministic sorting uses votes then candidate ID.
- **No separate second-round campaign or parliamentary linkage:** like France, the runoff is simulated at the final result; presidential campaigns do not feed a parliamentary term and parliamentary government mechanics remain disabled.

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialSystem`, `PresidentialElectionState`, round/result/region/state snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `PRESIDENTIAL_COUNTRIES` (`FRANCE`, `USA`, `INDONESIA`), `supportsPresidentialCampaign`, setup copy helpers, `projectPresidentialRegions`, `presidentialRegionWeights`, `presidentialSpreadInfo`/`presidentialSpreadStatus`, `projectElectoralCollegeStates`, `presidentialMapUnitKey`/`presidentialMapUnits`, and `finalizePresidentialElection` (France/Indonesia two-round majority + optional spread rule + runoff poll; US Electoral College + contingent election). |
| [`src/lib/presidentialReveal.ts`](../src/lib/presidentialReveal.ts) | Declaration Night reveal plan and session fingerprint; resolves either region or state units from the district map. |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and country-specific campaign summary/explanation. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx), [`UsPresidentialStage.tsx`](../src/components/desk/UsPresidentialStage.tsx), [`PresidentialRegionalProjection.tsx`](../src/components/desk/PresidentialRegionalProjection.tsx) | France national first-round stage with live regional projection, and the US Electoral College stage (state map, EV bar, standings). |
| [`src/components/PresidentialMap.tsx`](../src/components/PresidentialMap.tsx), [`PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css), [`src/app/campaign-stage.css`](../src/app/campaign-stage.css) | Shared SVG presidential map, results screen (France regions / US states and contingent election), styles. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves. Presidential saves force `national-pr`, clear `districtResults`/`previousElection`/`sittingParliament`, and preserve state electoral-vote breakdowns; older saves default to `parliamentary` (France presidential snapshots without a system default to `two-round`). |
| [`scripts/verify-presidential.mjs`](../scripts/verify-presidential.mjs) | Deterministic fixture + seeded finalize checks for regional variation, 100% region sums, weighted national aggregation, and national-vote winner rule. |

## Presidential systems and map units

`PresidentialSystem` supports three systems configured per country in `PRESIDENTIAL_SYSTEMS` (`src/lib/presidentialElection.ts`):

- **`two-round`** — a candidate over 50% in round one wins; otherwise the top two advance to a simulated runoff (France and Indonesia; candidates such as Poland, Brazil and Turkey use this default). A country can add `presidentialSpread: { thresholdPercent, minRegions }` to also require the winning candidate to meet the threshold in at least `minRegions` presidential units (inclusive share threshold; Indonesia uses 20% in 20 of 38 provinces).
- **`electoral-college`** — the US 50-state Electoral College with a contingent election (USA).
- **`plurality`** — a single nationwide round where the candidate with the most votes wins, with no runoff (for example Mexico, South Korea and Taiwan).

A country is only offered the campaign type while it is listed in `PRESIDENTIAL_COUNTRIES`. Add its system to `PRESIDENTIAL_SYSTEMS` (or rely on the two-round default), then add it to `PRESIDENTIAL_COUNTRIES` with country-specific setup/results copy and verification.

Presidential map and projection units default to each district's `region` (France regions, Poland voivodeships, Indonesian provinces, South Korean regions, Taiwan counties/cities). A country config can set `presidentialUnit` to:

- `"region"` — group districts by `district.region` (default).
- `"district"` — use each district itself as a unit (for example Brazil's 27 states).
- `"nation"` — group districts by `district.nation` (for example Mexico's states or Turkey's provinces).

Optional `presidentialUnitLabels: { one, many }` supplies display words (e.g. `state` / `states`, `province` / `provinces`) for the campaign projection, map, reveal bar and region selector. Weighted regional/state projection still anchors back to the national popular vote.

## Adding another country

Add the country key to `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) and choose its system in `presidentialSystemForCountry`. A region map appears only if the country also has district geometry with `region` fields and bloc data; the USA path requires one district per state group (`district-pr`-style groups with seats) and uses the district ID as the map key. A two-round country can add `presidentialSpread: { thresholdPercent, minRegions }` to require a first-round regional vote spread (inclusive threshold; validated by `validate-data.mjs`) without changing France/USA defaults. The campaign uses the existing country blocs and party roster, so no new data file is required.

## Scopes and mixed rosters

Presidential campaigns are a single nationwide ballot and never use districts or party scopes. A party from another country (for example a UK party whose preset carries `scope: ["England","Scotland","Wales"]`) therefore contests the French presidential election nationwide rather than being excluded from every French district. Save loading, setup previews and polling all strip scopes that do not apply to the current country/campaign type; valid UK scopes still apply in UK parliamentary modes. See [uk-districts.md](uk-districts.md#scoped-parties).

## Limits of the contained version

- No separate second-round campaign, second-round events or second-round polling weeks; France's runoff and the US contingent election are resolved at the final result.
- The US model uses statewide winner-take-all electoral votes and does not split Maine or Nebraska by congressional district, and DC's three electoral votes are excluded because DC is not on the 50-state map.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament. Indonesia's party leader is treated as the presidential ticket without a separately modelled running mate, pair nomination or presidential nomination threshold.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
- Indonesia's provincial spread check applies the UU 7/2017 art. 416(1) two-condition rule to every race; the MK 39/PUU-XVII/2019 exception for elections with only two pairs, the art. 416(3)–(5) regional-spread tie-breaks, and exclusion of overseas votes from the art. 416 tally are not modelled. Overseas voters remain folded into DKI Jakarta II's dapil.
- Save format `4.4` adds the optional presidential `system` and state breakdown fields while remaining compatible with older saves.
