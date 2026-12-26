# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`). France is the first country to offer it; the setup screen shows a **What are you electing?** choice for France with *Parliamentary election* and *Presidential election*.

## Flow

1. **Setup:** choose France → **Presidential election** → choose a party. The party leader is the presidential candidate; no separate nominee or running-mate system exists yet. The pair of campaign length controls applies to the first-round campaign.
2. **Campaign:** the existing Campaign Desk is used — polls, voter blocs, party actions, policy announcements, weekly events, news and graphs. The projection stage shows the national first-round race instead of a district map: candidate vote-share bar, the 50% outright-win threshold, first place, your candidate, estimated turnout, and the top-two runoff pairing on the current poll. No parliamentary constituencies or seat projections are used.
3. **First round:** at the final poll, a candidate with strictly more than 50% wins the presidency immediately. Otherwise the top two advance.
4. **Runoff:** within this contained version there is no separate second-round campaign. At the first-round result the runoff is simulated directly from the actual electorate's preferences between the two finalists using the same voting model and data; the winner becomes President.
5. **Results:** a dedicated two-round results screen shows the winner, first- and second-round candidate tables with votes and shares, turnout, advancement/elimination status, and a region map for France. Regional winners and shares are projected from each region's local voter-bloc composition and the round's per-bloc support.

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialElectionState`, round/result/region snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `supportsPresidentialCampaign`, `projectPresidentialRegions`, and `finalizePresidentialElection` (first-round majority check + runoff poll). |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and campaign summary. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx) | Presidential first-round stage (no district map). |
| [`src/components/PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css) | Two-round results screen and regional map. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves; older saves default to `parliamentary`. |

## Adding another country

Add the country key to `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts). A region map appears only if the country also has district geometry with `region` fields and bloc data; otherwise the results screen shows the national tables only. The campaign uses the existing country blocs and party roster, so no new data file is required.

## Scopes and mixed rosters

Presidential campaigns are a single nationwide ballot and never use districts or party scopes. A party from another country (for example a UK party whose preset carries `scope: ["England","Scotland","Wales"]`) therefore contests the French presidential election nationwide rather than being excluded from every French district. Save loading, setup previews and polling all strip scopes that do not apply to the current country/campaign type; valid UK scopes still apply in UK parliamentary modes. See [uk-districts.md](uk-districts.md#scoped-parties).

## Limits of the contained version

- No separate second-round campaign, second-round events or second-round polling weeks; the runoff is resolved at the first-round result.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
