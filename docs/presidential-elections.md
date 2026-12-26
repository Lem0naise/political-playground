# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`, `district-block`, `parallel-mixed`, `mixed-member-pr`). France, the United States and Turkey offer it; the setup screen shows a **What are you electing?** choice with *Parliamentary election* and *Presidential election*, using country-specific explanations and summaries.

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

## Turkey: two-round national vote on 81 provinces

Turkey's presidential election shares the 87 parliamentary district paths already used by the **Grand National Assembly (D’Hondt)** map, but projects the national presidential vote onto **81 provinces** (`presidentialUnit: "nation"`, `presidentialUnitLabels: { one: "province", many: "provinces" }`). The ten split parliamentary districts still belong to four provinces: İstanbul 1–3, Ankara 1–3, Bursa 1–2 and İzmir 1–2 share their province unit, so 87 district geometries draw 81 presidential map units.

### Current rules checked 26 December 2026

- **Direct election and term.** The President is directly elected by universal, equal and secret ballot for a five-year term; the presidential and Grand National Assembly elections are held together every five years (Constitution Arts. 77 and 101; Law No. 6271 Art. 3). Candidates must be Turkish citizens over 40 who are eligible to be deputies and have completed higher education; parties with at least 5% of the vote at the last general election, parliamentary groups, or 100,000 voters may nominate a candidate (Art. 101). A person may be elected President at most twice; a third term is possible only if the Assembly calls an early election during the President's second term (Art. 116, requiring a three-fifths majority — 360 of 600 deputies).
- **Two-round majority.** A candidate who receives an **absolute majority of valid votes — strictly more than 50%** — in the first ballot is elected President. If no candidate clears that bar, the two candidates with the most first-round votes contest a second ballot on the **second Sunday after the first ballot** (14 days later); the finalist with the majority of valid votes wins (Constitution Art. 101; Law No. 6271 Art. 4).
- **Next election.** The last joint presidential and parliamentary election was held on 14 May 2023. Under Law No. 6271 Art. 3 and Law No. 2839 Art. 6, the regular polling day falls on the last Sunday before five years have elapsed, which computes to **Sunday 7 May 2028**, with a presidential runoff on **Sunday 21 May 2028** if required. Parliament (360 of 600 votes) or the President may call an early election, and no early-election decision had been made by 26 December 2026; officials and press reports in late 2026 discussed possibly moving the 2028 vote forward (for example to April 2028), but no official calendar change had been enacted or announced.
- **2025–2026 changes.** No enacted amendment to the presidential election rules (Constitution Art. 101 / Law No. 6271) was identified as of 26 December 2026. The 2022 amendment (Law No. 7393) changed the parliamentary 7% threshold and alliance allocation, not the presidential two-round vote, and YSK Decision No. 2026/109 of 27 February 2026 changed only the parliamentary apportionment. In December 2026 the governing AKP was reported to be drafting a new constitution, but no text had been adopted and the existing rules remain in force. The game uses the current rules above rather than proposals.
- **Sources.** Presidency of the Republic of Türkiye, *Duties and Powers* (Constitution Art. 101 English text): <https://tccb.gov.tr/en/presidency/power>; Constitution of the Republic of Türkiye (TBMM English edition): <https://cdn.tbmm.gov.tr/TbmmWeb/Yayinlar/Dosya/ea266075-d26a-4bad-8007-efa2b7b773a8.pdf>; Law No. 6271 on Presidential Elections as amended (Mevzuat): <https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6271&MevzuatTertip=5&MevzuatTur=1>; YSK English translation of Law No. 6271 (Art. 4): <https://www.ysk.gov.tr/doc/dosyalar/Ingilizce/6271_en_2018.pdf>; Reuters explainers on the next election and early-election rule (21 July, 15 October and 26 November 2026); OSCE/ODIHR 2023 needs assessment (direct election and two-week runoff).

### How the game models it

1. **Setup:** choose Turkey → **Presidential election** → choose a candidate. Setup shows the generic two-round copy (*Two-round national vote*; *Each party’s leader stands as a candidate in a two-round national vote*; the explainer states that more than 50% wins round one, otherwise the top two advance, and parliamentary seats are not used). The party leader is the presidential candidate.
2. **Campaign:** the Campaign Desk shows the national first-round race, the 50% threshold marker, the top-two runoff pairing, and a live **Province projection** map/list over all **81 provinces**. Map colours are the leading candidate in each province; selecting a province shows its top candidates' projected shares.
3. **First round:** at the final poll, a candidate with strictly more than 50% wins immediately. Otherwise the top two advance to a runoff simulated directly from the actual electorate's preferences between the two finalists (no separate second-round campaign weeks).
4. **Results:** the two-round results screen shows the winner, candidate tables for both rounds, turnout, and an 81-province map and province selector. Declaration Night reveals the first round province by province (81 steps) and stays settled; selecting **Second round** starts the runoff reveal before settling on the winner. The live runoff vote bars use population-weighted declared-province shares anchored to the national runoff result. Skip/Esc, Replay, round tabs and reduced-motion behaviour apply to both rounds.

### Provinces, not an electoral college

The President is elected by the **national popular vote**. Provinces are a **map/projection breakdown**, not electoral votes and not separate constituencies: each province's projected shares are derived from the local voter-bloc composition of its member parliamentary districts and the poll's per-bloc party support, normalised to 100% per province and anchored by population weight so the 81-province weighted average reproduces the national vote shares. Split provinces share one unit: İstanbul's three district paths, Ankara's three, Bursa's two and İzmir's two are all coloured and selected together as their province.

### Limitations

- Party leaders stand directly as presidential candidates; the game does not model candidate nomination rules (40+ age, higher education, 100,000 voter signatures, 5% prior-election party qualification or parliamentary groups), term limits, third-term exceptions, or early-election mechanics.
- Turkey has **no president/vice-president ticket** on the ballot — the President appoints Vice-Presidents after taking office — so no running mate or VP ticket is modelled, and there is no cabinet/cohabitation mechanic.
- No party alliances or parliamentary 7% threshold apply to the presidential race; all party leaders on the ballot contest the national vote, and the simulation does not model alliance endorsements or candidate withdrawals.
- No separate second-round campaign, polling weeks or events; the runoff is resolved at the first-round result. The province projection is a re-projection of district voter-bloc data (not separate province polling) and uses the administrative `ilçe`-derived map geometry documented in [docs/maps/turkey.md](maps/turkey.md); overseas and customs votes are not modelled separately. The map is `mapKind: "admin"`, not official YSK boundary geometry.
- Presidential campaigns are standalone and do not feed a subsequent parliamentary term or chain into another election; saves preserve the 81-province breakdown and normalise `system: "two-round"` (older Turkey presidential saves without a system default to `two-round`).

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialSystem`, `PresidentialElectionState`, round/result/region/state snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `PRESIDENTIAL_COUNTRIES` (`FRANCE`, `USA`, `TURKEY`), `supportsPresidentialCampaign`, setup copy helpers, `projectPresidentialRegions`, `presidentialRegionWeights`, `projectElectoralCollegeStates`, `presidentialMapUnitKey`/`presidentialMapUnits`, and `finalizePresidentialElection` (France/Turkey majority + runoff poll; US Electoral College + contingent election). |
| [`src/lib/presidentialReveal.ts`](../src/lib/presidentialReveal.ts) | Declaration Night reveal plan and session fingerprint; resolves either region or state units from the district map. |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and country-specific campaign summary/explanation. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx), [`UsPresidentialStage.tsx`](../src/components/desk/UsPresidentialStage.tsx), [`PresidentialRegionalProjection.tsx`](../src/components/desk/PresidentialRegionalProjection.tsx) | France and Turkey national first-round stage with live region/province projection, and the US Electoral College stage (state map, EV bar, standings). |
| [`src/components/PresidentialMap.tsx`](../src/components/PresidentialMap.tsx), [`PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css), [`src/app/campaign-stage.css`](../src/app/campaign-stage.css) | Shared SVG presidential map, results screen (France regions / Turkey provinces / US states and contingent election), styles. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves. Presidential saves force `national-pr`, clear `districtResults`/`previousElection`/`sittingParliament`, and preserve region/province/state breakdowns; older saves default to `parliamentary` (France/Turkey presidential snapshots without a system default to `two-round`). |
| [`scripts/verify-presidential.mjs`](../scripts/verify-presidential.mjs) | Deterministic fixture + seeded finalize checks for regional variation, 100% region sums, weighted national aggregation, and national-vote winner rule. Turkey's presidential checks live in [`scripts/verify-turkey-districts.mjs`](../scripts/verify-turkey-districts.mjs). |

## Presidential systems and map units

`PresidentialSystem` supports three systems configured per country in `PRESIDENTIAL_SYSTEMS` (`src/lib/presidentialElection.ts`):

- **`two-round`** — a candidate over 50% in round one wins; otherwise the top two advance to a simulated runoff (France, and candidates such as Poland, Brazil, Indonesia and Turkey).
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

- No separate second-round campaign, second-round events or second-round polling weeks; France's and Turkey's runoffs and the US contingent election are resolved at the final result.
- The US model uses statewide winner-take-all electoral votes and does not split Maine or Nebraska by congressional district, and DC's three electoral votes are excluded because DC is not on the 50-state map.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
- Save format `4.4` adds the optional presidential `system` and state breakdown fields while remaining compatible with older saves.
