# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`, `district-block`, `parallel-mixed`, `mixed-member-pr`). France, Mexico and the United States offer it; the setup screen shows a **What are you electing?** choice with *Parliamentary election* and *Presidential election*, using country-specific explanations and summaries.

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

## Mexico: single-round national plurality

**Current law checked 26 December 2026.** Mexico elects its President by **direct popular vote in a single nationwide round, with the most votes winning — including a plurality below 50% — and no runoff, minimum share or second ballot.** The Constitution provides for direct election (CPEUM art. 81), a six-year term beginning 1 October with no re-election (art. 83), and a final TEPJF count declaring President-elect the candidate who obtained the most votes (art. 99). The General Law on Electoral Institutions and Procedures (LGIPE) art. 12 defines the President as elected every six years by *mayoría relativa* and direct vote; art. 22 sets ordinary federal elections for the first Sunday of June of the relevant year, with the presidency every six years. The next presidential election is therefore **Sunday 2 June 2030**; the 6 June 2027 federal election renews the Chamber of Deputies and governorships, not the presidency.

For context, the last presidential election on 2 June 2024 was decided in one round: the TEPJF final count of 14 August 2024 recorded Claudia Sheinbaum Pardo 35,924,519 votes (59.76%), Bertha Xóchitl Gálvez Ruiz 16,502,697 (27.45%) and Jorge Álvarez Máynez 6,204,710 (10.32%), with 1,400,144 null votes and 83,114 for unregistered candidates out of 60,115,184 votes cast. Her term runs from 1 October 2024 to 30 September 2030.

Reforms checked on 26 December 2026 did not change the presidential election system: the 1 April 2025 constitutional reform on no re-election and nepotism applies from the 2030 electoral processes; the 2 June 2026 decree moved the second judicial election to 2028; the 7 October 2026 nationality-only reform to CPEUM art. 82 applies from the 2028 electoral process; and the March 2026 electoral reform was rejected by the Chamber of Deputies (259–234–1, short of 334) with Sheinbaum saying in November 2026 she would propose it again after the 2027 election. A separate PAN constitutional initiative to introduce a presidential second round (Gaceta Parlamentaria, 3 March 2026) remained pending and was not enacted; earlier second-round proposals were already archived. The game therefore models the current single-round plurality rule.

1. **Setup:** choose Mexico → **Presidential election** → choose a party. Each party's leader stands as its presidential candidate. Setup copy says **Single-round national vote · most votes wins**, explains that the candidate with the most votes nationwide becomes President with no runoff, and still offers only the presidential campaign for this type (the Chamber of Deputies mode remains a separate parliamentary campaign).
2. **Campaign:** the shared Campaign Desk is used. The projection stage shows the national presidential vote-share bar with **most votes wins**, not a 50% round-one threshold, no 50% tick and no runoff pairing copy, plus the top-two standings on the current poll and a live **State projection** map/leader list covering all **32 states**. No words or round tabs from the French two-round campaign appear.
3. **Result:** the final poll resolves immediately as a **plurality** contest. The candidate with the most votes is President even when below 50%; `system` is `'plurality'`, `runoff` is `false`, and no `secondRound` or `finalistIds` are created. The winner is never sent to a runoff.
4. **Results:** a dedicated single-round Presidential election results screen shows the winner, candidate table with votes and shares, turnout, and a **Results by state** map/selector for the 32 states. There are no First round / Second round tabs. Declaration Night reveals all 32 states one by one, and hides the winner hero, result totals and summary stats until the reveal settles or is skipped; Replay and Skip work as in the other presidential results screens.

### Mexico's 32-state breakdown

The President is elected by the **national popular vote**; states are **not** an electoral college, do not choose electors and do not decide the election winner-take-all. Mexico's 300 single-member federal districts (used by the Chamber of Deputies mode) already carry their official state as `nation`, so the Mexico district config sets `presidentialUnit: 'nation'` and `presidentialUnitLabels: { one: 'state', many: 'states' }`. The presidential projection groups the 300 district polygons into the **32 states** for:

- **Campaign projection:** each district's local bloc mix and the poll's per-bloc support are aggregated to its state and anchored to the national vote shares, so state shares vary geographically while the population-weighted average matches the national shares that decide the presidency. Every state's shares sum to 100%.
- **Results and selector:** the results screen exposes 32 state map units (state names matching the district `nation` values), with a state selector and per-state candidate shares/leaders.
- **Declaration Night:** `buildPresidentialRevealPlan` resolves the 32 state units from the same district paths and declares the states from widest lead to closest; selecting a state during the reveal declares it.

### Mexico: party-leader-as-candidate abstraction

The simulation has one candidate per party and no vice-presidential running mate, coalition ticket, common candidacy or independent-candidate model. Each party's leader is treated as its presidential candidate and all voters choose among party candidates on one nationwide ballot; the national vote is the only tally that elects the President. Coalitions, party emblems on a joint ballot, primaries/candidate selection, campaign finance, ballot access/nomination requirements, candidate eligibility (including the 2025–2026 nationality/residency/nepotism rules), null ballots, unregistered candidacies and revocation of mandate are not modelled.

### Limitations of the Mexico presidential version

- Only the presidency is modelled. The Chamber of Deputies uses its own separate 500-seat `parallel-mixed` campaign mode; the Senate (128 seats), 2027 governorships and local elections, and the judicial elections are out of scope.
- No second round, runoff week, vice-president, running mate, coalition bargaining, primary or candidate-list mechanics exist; the party leader is the candidate and the party is the ballot label.
- The 32-state breakdown is a reporting and comparative projection over the existing 300-district map, driven by curated 2024-derived local bloc profiles; it is not separate state polling, a state-by-state vote-count forecast, or an Electoral College.
- The game's synthetic voters and party roster do not reproduce the real 2024 result or predict 2030; the 2024 figures above are reference context and the deterministic fixture in the verifier.

**Sources:** [CPEUM arts. 81, 83, 99](https://www.diputados.gob.mx/LeyesBiblio/pdf/CPEUM.pdf) (Cámara de Diputados, updated 7 October 2026); [LGIPE arts. 12 and 22](https://www.diputados.gob.mx/LeyesBiblio/pdf/LGIPE.pdf) (updated 2 June 2026); [TEPJF final count and declaration, 14 August 2024](https://www.te.gob.mx/media/files/DICTAMEN-v2.pdf); [INE Cómputos 2024](https://computos2024.ine.mx/); [DOF 7 October 2026 nationality reform](https://dof.gob.mx/nota_detalle.php?codigo=5800617&fecha=07/10/2026); DOF 1 April 2025 no-reelection/nepotism decree; DOF 2 June 2026 judicial-election decree; Reuters (11 March 2026), Cámara de Diputados bulletin 3455 (11 March 2026) and La Jornada (9 November 2026) on the rejected/pending electoral reform and second-round proposals; [Gaceta Parlamentaria, 3 March 2026](https://gaceta.diputados.gob.mx/PDF/66/2026/mar/20260303-II-2-1.pdf) and UNoTV (5 October 2026) on the pending PAN second-round initiative.

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialSystem`, `PresidentialElectionState`, round/result/region/state snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `PRESIDENTIAL_COUNTRIES` (`FRANCE`, `USA`, `MEXICO`), `supportsPresidentialCampaign`, setup copy helpers, `projectPresidentialRegions`, `presidentialRegionWeights`, `projectElectoralCollegeStates`, `presidentialMapUnitKey`/`presidentialMapUnits`, and `finalizePresidentialElection` (France majority + runoff poll; US Electoral College + contingent election; Mexico single-round plurality). |
| [`src/lib/presidentialReveal.ts`](../src/lib/presidentialReveal.ts) | Declaration Night reveal plan and session fingerprint; resolves either region or state units from the district map. |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and country-specific campaign summary/explanation. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx), [`UsPresidentialStage.tsx`](../src/components/desk/UsPresidentialStage.tsx), [`PresidentialRegionalProjection.tsx`](../src/components/desk/PresidentialRegionalProjection.tsx) | France national first-round stage with live regional projection, and the US Electoral College stage (state map, EV bar, standings). |
| [`src/components/PresidentialMap.tsx`](../src/components/PresidentialMap.tsx), [`PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css), [`src/app/campaign-stage.css`](../src/app/campaign-stage.css) | Shared SVG presidential map, results screen (France regions / US states and contingent election / Mexico's 32 states), styles. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves. Presidential saves force `national-pr`, clear `districtResults`/`previousElection`/`sittingParliament`, and preserve state electoral-vote breakdowns; older saves default to `parliamentary` (France presidential snapshots without a system default to `two-round`). |
| [`scripts/verify-presidential.mjs`](../scripts/verify-presidential.mjs) | Deterministic fixture + seeded finalize checks for regional variation, 100% region sums, weighted national aggregation, and national-vote winner rule, plus the generic plurality/configurable-unit framework. |
| [`scripts/verify-mexico-districts.mjs`](../scripts/verify-mexico-districts.mjs) | Mexico Chamber of Deputies fixtures plus Mexico presidential coverage: plurality system/copy, deterministic below-50% winner with no runoff, 32-state projection/routing, 32-step reveal and presidential save round-trip. |

## Presidential systems and map units

`PresidentialSystem` supports three systems configured per country in `PRESIDENTIAL_SYSTEMS` (`src/lib/presidentialElection.ts`):

- **`two-round`** — a candidate over 50% in round one wins; otherwise the top two advance to a simulated runoff (France, and candidates such as Poland, Brazil, Indonesia and Turkey).
- **`electoral-college`** — the US 50-state Electoral College with a contingent election (USA).
- **`plurality`** — a single nationwide round where the candidate with the most votes wins, with no runoff (implemented for Mexico, and configured for South Korea and Taiwan).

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

- No separate second-round campaign, second-round events or second-round polling weeks; France's runoff and the US contingent election are resolved at the final result.
- The US model uses statewide winner-take-all electoral votes and does not split Maine or Nebraska by congressional district, and DC's three electoral votes are excluded because DC is not on the 50-state map.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
- Save format `4.4` adds the optional presidential `system` and state breakdown fields while remaining compatible with older saves.
