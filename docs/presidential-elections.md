# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`). France and the United States offer it; the setup screen shows a **What are you electing?** choice with *Parliamentary election* and *Presidential election*.

## France: two-round national vote

1. **Setup:** choose France → **Presidential election** → choose a party. The party leader is the presidential candidate; no separate nominee or running-mate system exists yet. The campaign length controls apply to the first-round campaign.
2. **Campaign:** the existing Campaign Desk is used — polls, voter blocs, party actions, policy announcements, weekly events, news and graphs. The projection stage shows the national first-round race instead of a district map: candidate vote-share bar, the 50% outright-win threshold, first place, your candidate, estimated turnout, and the top-two runoff pairing on the current poll. No parliamentary constituencies or seat projections are used.
3. **First round:** at the final poll, a candidate with strictly more than 50% wins the presidency immediately. Otherwise the top two advance.
4. **Runoff:** within this contained version there is no separate second-round campaign. At the first-round result the runoff is simulated directly from the actual electorate's preferences between the two finalists using the same voting model and data; the winner becomes President.
5. **Results:** a dedicated two-round results screen shows the winner, first- and second-round candidate tables with votes and shares, turnout, advancement/elimination status, and a region map for France. Regional winners and shares are projected from each region's local voter-bloc composition and the round's per-bloc support.

## United States: Electoral College

The USA uses the same 50-state map as **State proportional** and **Senate First Past the Post**, with no map data changes and no additional districts.

1. **Setup:** choose United States → **Presidential election** → choose a party. The party leader is the presidential candidate. The setup notes explain the Electoral College threshold before the campaign starts.
2. **Electoral votes:** each state has its 2020 House apportionment seats plus two Senate seats. The 50-state map excludes DC, Puerto Rico and the other territories (matching the House and Senate modes), so 435 House seats + 100 Senate seats give **535 electoral votes**; **268 electoral votes** are needed for a majority. For example California has 54 (52 + 2), Texas 40 (38 + 2), and Wyoming 3 (1 + 2).
3. **Campaign:** the Campaign Desk projection stage shows a live 50-state electoral-vote map, a 535-seat electoral-vote bar with the 268 majority marker, candidate electoral-vote standings, national vote shares and the selected state's projected shares. State projections use each state's local voter-bloc mixture and the current per-bloc party support, the same deterministic projection basis as the France regional map and the district modes, so multiparty and third-party dynamics survive at state level. Parliamentary seats and constituency projections are not used.
4. **General election:** at the final poll, each state is projected from its local bloc composition and the final per-bloc support; its top candidate wins all of that state's electoral votes (winner-take-all; Maine and Nebraska are not split by congressional district in this contained model). Shares are normalised to 100% within each state and ties break to the lower candidate ID. A candidate with at least 268 electoral votes becomes President. The national popular vote is still reported, so the Electoral College winner can differ from the national vote leader.
5. **Contingent election (runoff):** if no candidate reaches 268, the top two candidates by electoral votes (then states carried, national votes, and lower candidate ID) advance to a contained contingent election. There is no separate campaign week: each of the 50 state delegations casts one vote for the finalist with the higher projected share in that state (ties use national votes, then lower candidate ID). A candidate with at least 26 state delegations wins; a 25–25 state split falls back to the first-round electoral-vote leader, then national votes, then lower candidate ID. The runoff is shown on a second round tab with delegation totals and a state map coloured by delegation winners.
6. **Results:** the results screen shows the winner, general-election candidate table with votes, shares and electoral votes (and states carried), the 50-state results map with clickable/selectable states showing electoral votes and candidate shares, and—if triggered—the contingent-election table and map. It opens with the same Declaration Night reveal over the 50 states (widest lead declared first, closest last, Skip/Esc, Replay, reduced-motion and session guards) as the France regional reveal.

The general-election table sorts candidates by electoral votes, then national votes, then candidate ID; the contingent round sorts finalists by state delegations. The state map uses the existing north-up Alaska/Hawaii-inset geometry from `src/data/districts.json` (`presidentialMapUnitKey` resolves France regions and US state IDs against the same district paths).

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialSystem`, `PresidentialElectionState`, round/result/region/state snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `PRESIDENTIAL_COUNTRIES` (`FRANCE`, `USA`), `supportsPresidentialCampaign`, setup copy helpers, `projectPresidentialRegions`, `projectElectoralCollegeStates`, `presidentialMapUnitKey`/`presidentialMapUnits`, and `finalizePresidentialElection` (France majority + runoff poll; US Electoral College + contingent election). |
| [`src/lib/presidentialReveal.ts`](../src/lib/presidentialReveal.ts) | Declaration Night reveal plan and session fingerprint; resolves either region or state units from the district map. |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and country-specific campaign summary/explanation. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx), [`UsPresidentialStage.tsx`](../src/components/desk/UsPresidentialStage.tsx) | France national first-round stage and the US Electoral College stage (state map, EV bar, standings). |
| [`src/components/PresidentialMap.tsx`](../src/components/PresidentialMap.tsx), [`PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css), [`src/app/campaign-stage.css`](../src/app/campaign-stage.css) | Shared SVG presidential map, results screen (France regions / US states and contingent election), styles. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves. Presidential saves force `national-pr`, clear `districtResults`/`previousElection`/`sittingParliament`, and preserve state electoral-vote breakdowns; older saves default to `parliamentary` (France presidential snapshots without a system default to `two-round`). |

## Adding another country

Add the country key to `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) and choose its system in `presidentialSystemForCountry`. A region map appears only if the country also has district geometry with `region` fields and bloc data; the USA path requires one district per state group (`district-pr`-style groups with seats) and uses the district ID as the map key. The campaign uses the existing country blocs and party roster, so no new data file is required.

## Limits of the contained version

- No separate second-round campaign, second-round events or second-round polling weeks; France's runoff and the US contingent election are resolved at the final result.
- The US model uses statewide winner-take-all electoral votes and does not split Maine or Nebraska by congressional district, and DC's three electoral votes are excluded because DC is not on the 50-state map.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
- Save format `4.4` adds the optional presidential `system` and state breakdown fields while remaining compatible with older saves.
