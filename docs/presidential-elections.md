# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`, `district-block`, `parallel-mixed`, `mixed-member-pr`). France, Poland and the United States offer it; the setup screen shows a **What are you electing?** choice with *Parliamentary election* and *Presidential election*, using country-specific explanations and summaries.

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

## Poland

1. **Setup:** choose Poland → **Presidential election** → choose a party. The party leader is the presidential candidate. The setup card says *Two-round national vote*, and the explainer notes that Poland uses a single nationwide constituency, that more than 50% of valid votes wins in round one, and that the top two advance to a second round two weeks later.
2. **Campaign:** the existing Campaign Desk is used. The projection stage shows the national first-round race, the 50% threshold, the top-two runoff pairing, and a live **Voivodeship projection** (a 16-unit map and selector over the 41 parliamentary okręgi paths). The national popular vote decides the presidency; the voivodeship map is a local projection layer only.
3. **First round:** at the final poll, a candidate with strictly more than 50% of the national vote wins the presidency immediately. Otherwise the top two advance to a simulated runoff decided directly from the actual electorate's preferences using the same voting model and data. There is no separate second-round campaign, matching France's contained runoff flow.
4. **Results:** the two-round results screen shows the winner, first- and second-round candidate tables, turnout, advancement/elimination status, and a **Results by voivodeship** map and selector. Declaration Night reveals the 16 voivodeships from widest lead to closest and hides the winner, result totals and summary stats until it settles or is skipped. Selecting the **Second round** tab (when triggered) starts the runoff reveal. Unit copy uses *voivodeship* / *voivodeships*, not *region* or *state*.

### Current law and sources

Checked **26 December 2026**:

- **Constitution of the Republic of Poland, Article 127:** the President is elected by universal, equal, direct and secret suffrage for a five-year term, renewable once. A candidate must be a Polish citizen aged at least 35 on election day with full voting rights, and needs at least 100,000 citizens' signatures. A candidate with more than half of valid votes is elected in the first round; if nobody reaches that majority, a repeat vote (second round) is held on the fourteenth day after the first vote between the two candidates with the highest first-round vote totals. The candidate with more votes in the second round is elected. (Sources: [official Presidential Chancellery text of Chapter V](https://www.prezydent.pl/prawo/konstytucja-rp/rozdzial-v-prezydent-rzeczypospolitej-polskiej), Article 127; cross-checked against the current consolidated text reproduced at [kancelarium.pl](https://kancelarium.pl/konstytucja-rzeczypospolitej-polskiej/art-127-wybor-prezydenta).)
- **Election Code (Kodeks wyborczy), 5 January 2011, consolidated text Dz.U. 2026.1261 (in force 28 September 2026 – 17 February 2027), Division V (*Wybory Prezydenta Rzeczypospolitej* / *Wybory Prezydenta RP*):** governs candidate nomination, the national constituency and the repeat vote. The [PKW consolidated text of 29 September 2026](https://pkw.gov.pl/uploaded_files/1790729468_kodeks-wyborczy-29-wrzesnia-2026.pdf) and [Lex/OpenLEX Division V](https://sip.lex.pl/akty-prawne/dzu-dziennik-ustaw/kodeks-wyborczy-17679859/dz-5-roz-1) are the references used. There is no turnout threshold for a valid presidential election and no separate threshold in the second round: the second-round winner simply has more votes.
- **Practice in 2025:** the PKW ordered the first round for 18 May 2025 and, after no candidate exceeded 50%, the repeat vote for 1 June 2025 between the top two candidates (PKW resolutions and notices at [prezydent2025.pkw.gov.pl](https://prezydent2025.pkw.gov.pl/)). The OSCE/ODIHR 2025 final report also describes the single country-wide constituency, two-round system and two-term limit ([report PDF](https://odihr.osce.org/sites/default/files/f/documents/2/b/599685_0.pdf)).

### Map and projection units

`countries.POLAND` in [`src/data/districts.json`](../src/data/districts.json) explicitly sets `presidentialUnit: "region"` and `presidentialUnitLabels: { one: "voivodeship", many: "voivodeships" }`. Each of the 41 parliamentary okręgi already carries its 16-voivodeship `region`, so no new geometry is added: the presidential projection groups the 41 okręgi paths into the **16 voivodeships**. Each voivodeship's shares sum to 100%, and `presidentialRegionWeights('POLAND')` anchors their population-weighted average back to the national poll shares that actually decide the election. `buildPresidentialRevealPlan` therefore produces a 16-step Declaration Night reveal (one step per voivodeship) over those same paths. `scripts/build-poland-district-data.py` writes the `presidentialUnit` and `presidentialUnitLabels` fields so rebuilds preserve the presidential configuration.

### Party-leader-as-candidate abstraction and limitations

- **Party leaders stand as candidates.** The game rosters each party's leader as its presidential candidate (the bundled Poland roster has Civic Coalition, Law and Justice, Confederation, Third Way and The Left). Real presidential elections allow independents and require 100,000 signatures; those rules, the age-35 qualification, the two-term limit and candidate registration are not modelled.
- **No 2025 replay.** The game uses its existing five Poland blocs and parties, not the 13-candidate 2025 field or historical results. Voivodeship projections are derived only from existing okręgi bloc composition and observed bloc support, not new survey data.
- **Administrative geography, not presidential constituencies.** In real law, presidential elections are administered through 49 constituency electoral commissions (okręgi wyborcze for the presidential election), which differ from the 41 Sejm okręgi. This mode reuses the 16 voivodeships over the 41 parliamentary paths as a local analytical map and does not model the 49 presidential administrative districts, overseas voting arrangements or the two-week campaign gap.
- **No separate second-round campaign.** Like France, the runoff is resolved at the result from the actual electorate; there are no second-round polling weeks, events or announcements, and parliamentary seats are not used.

## United States: Electoral College

The USA uses the same 50-state map as **State proportional** and **Senate First Past the Post**, with no map data changes and no additional districts.

1. **Setup:** choose United States → **Presidential election** → choose a party. The party leader is the presidential candidate. The setup notes explain the Electoral College threshold before the campaign starts.
2. **Electoral votes:** each state has its 2020 House apportionment seats plus two Senate seats. The 50-state map excludes DC, Puerto Rico and the other territories (matching the House and Senate modes), so 435 House seats + 100 Senate seats give **535 electoral votes**; **268 electoral votes** are needed for a majority. For example California has 54 (52 + 2), Texas 40 (38 + 2), and Wyoming 3 (1 + 2).
3. **Campaign:** the Campaign Desk projection stage shows a live 50-state electoral-vote map, a 535-seat electoral-vote bar with the 268 majority marker, candidate electoral-vote standings, national vote shares and the selected state's projected shares. State projections use each state's local voter-bloc mixture and the current per-bloc party support, the same deterministic projection basis as the France regional map and the district modes, so multiparty and third-party dynamics survive at state level. Parliamentary seats and constituency projections are not used.
4. **General election:** at the final poll, each state is projected from its local bloc composition and the final per-bloc support; its top candidate wins all of that state's electoral votes (winner-take-all; Maine and Nebraska are not split by congressional district in this contained model). Shares are normalised to 100% within each state and ties break to the lower candidate ID. A candidate with at least 268 electoral votes becomes President. The national popular vote is still reported, so the Electoral College winner can differ from the national vote leader.
5. **Contingent election (runoff):** if no candidate reaches 268, the top two candidates by electoral votes (then states carried, national votes, and lower candidate ID) advance to a contained contingent election. There is no separate campaign week: each of the 50 state delegations casts one vote for the finalist with the higher projected share in that state (ties use national votes, then lower candidate ID). A candidate with at least 26 state delegations wins; a 25–25 state split falls back to the first-round electoral-vote leader, then national votes, then lower candidate ID. The runoff is shown on a second round tab with delegation totals and a state map coloured by delegation winners.
6. **Results:** the results screen shows the winner, general-election candidate table with votes, shares and electoral votes (and states carried), the 50-state results map with clickable/selectable states showing electoral votes and candidate shares, and—if triggered—the contingent-election table and map. Declaration Night reveals the General election state by state and stays settled; selecting **Contingent election** manually starts the runoff reveal. Skip/Esc, Replay, reduced-motion and session guards apply to both rounds.

The general-election table sorts candidates by electoral votes, then national votes, then candidate ID; the contingent round sorts finalists by state delegations. The state map uses the existing north-up Alaska/Hawaii-inset geometry from `src/data/districts.json` (`presidentialMapUnitKey` resolves France regions and US state IDs against the same district paths).

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialSystem`, `PresidentialElectionState`, round/result/region/state snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `PRESIDENTIAL_COUNTRIES` (`FRANCE`, `POLAND`, `USA`), `supportsPresidentialCampaign`, setup copy helpers, `projectPresidentialRegions`, `presidentialRegionWeights`, `projectElectoralCollegeStates`, `presidentialMapUnitKey`/`presidentialMapUnits`, and `finalizePresidentialElection` (France and Poland majority + runoff poll; US Electoral College + contingent election). |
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

- **`two-round`** — a candidate over 50% in round one wins; otherwise the top two advance to a simulated runoff (France, Poland, and candidates such as Brazil, Indonesia and Turkey).
- **`electoral-college`** — the US 50-state Electoral College with a contingent election (USA).
- **`plurality`** — a single nationwide round where the candidate with the most votes wins, with no runoff (for example Mexico, South Korea and Taiwan).

A country is only offered the campaign type while it is listed in `PRESIDENTIAL_COUNTRIES`. Add its system to `PRESIDENTIAL_SYSTEMS` (or rely on the two-round default), then add it to `PRESIDENTIAL_COUNTRIES` with country-specific setup/results copy and verification.

Presidential map and projection units default to each district's `region` (France regions, Poland voivodeships, Indonesian provinces, South Korean regions, Taiwan counties/cities). A country config can set `presidentialUnit` to:

- `"region"` — group districts by `district.region` (default).
- `"district"` — use each district itself as a unit (for example Brazil's 27 states).
- `"nation"` — group districts by `district.nation` (for example Mexico's states or Turkey's provinces).

Optional `presidentialUnitLabels: { one, many }` supplies display words (e.g. `state` / `states`, `province` / `provinces`) for the campaign projection, map, reveal bar and region selector. Weighted regional/state projection still anchors back to the national popular vote.

## Adding another country

Add the country key to `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) and choose its system in `presidentialSystemForCountry`. A region map appears only if the country also has district geometry with `region` fields and bloc data; the USA path requires one district per state group (`district-pr`-style groups with seats) and uses the district ID as the map key. The campaign uses the existing country blocs and party roster, so no new data file is required.

## Scopes and mixed rosters

Presidential campaigns are a single nationwide ballot and never use districts or party scopes. A party from another country (for example a UK party whose preset carries `scope: ["England","Scotland","Wales"]`) therefore contests the French presidential election nationwide rather than being excluded from every French district. Save loading, setup previews and polling all strip scopes that do not apply to the current country/campaign type; valid UK scopes still apply in UK parliamentary modes. See [uk-districts.md](uk-districts.md#scoped-parties).

## Limits of the contained version

- No separate second-round campaign, second-round events or second-round polling weeks; France's and Poland's runoff and the US contingent election are resolved at the final result.
- Poland's presidential mode reuses the 16 voivodeships over the 41 parliamentary okręgi as projection/map units; the real 49 presidential electoral administration districts, candidate registration (100,000 signatures), age and term-limit rules, and the 2025 candidate field are not modelled.
- The US model uses statewide winner-take-all electoral votes and does not split Maine or Nebraska by congressional district, and DC's three electoral votes are excluded because DC is not on the 50-state map.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
- Save format `4.4` adds the optional presidential `system` and state breakdown fields while remaining compatible with older saves.
