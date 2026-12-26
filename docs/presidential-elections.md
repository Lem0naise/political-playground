# Presidential elections

A **Presidential election** is a standalone campaign type, separate from the parliamentary electoral systems (`national-pr`, `district-fptp`, `district-pr`). France is the first country to offer it; the setup screen shows a **What are you electing?** choice for France with *Parliamentary election* and *Presidential election*.

## Flow

1. **Setup:** choose France → **Presidential election** → choose a party. The party leader is the presidential candidate; no separate nominee or running-mate system exists yet. The pair of campaign length controls applies to the first-round campaign.
2. **Campaign:** the existing Campaign Desk is used — polls, voter blocs, party actions, policy announcements, weekly events, news and graphs. The projection stage shows the national first-round race instead of district seats: candidate vote-share bar, the 50% outright-win threshold, first place, your candidate, estimated turnout, the top-two runoff pairing, and a compact **Regional projection** map/list using the same regional model as results night (see below). No parliamentary constituencies or seat projections are used.
3. **First round:** at the final poll, a candidate with strictly more than 50% wins the presidency immediately. Otherwise the top two advance.
4. **Runoff:** within this contained version there is no separate second-round campaign. At the first-round result the runoff is simulated directly from the actual electorate's preferences between the two finalists using the same voting model and data; the winner becomes President.
5. **Results:** a dedicated two-round results screen shows the winner, first- and second-round candidate tables with votes and shares, turnout, advancement/elimination status, and a region map for France. Regional winners and shares are projected from each region's local voter-bloc composition and the round's per-bloc support. Declaration Night reveals the first round region by region and settles on the First round; selecting the Second round tab manually starts the runoff reveal, with Skip, Replay and reduced-motion support on either round.

## Role of regions

The President is elected by the **national popular vote**: a candidate with more than 50% in round one wins outright, otherwise the top two contest a national runoff. Regions are **not** an electoral college and do not choose the President.

Regions give the election a local political layer:

- **Campaign projection:** the Campaign Desk projects the current poll onto France's 24 regions (including overseas and Français établis hors de France) from each region's district voter-bloc mix and the poll's per-bloc party support. Regional shares show where each candidate runs ahead, while their population-weighted average is anchored to the national poll shares that actually decide the presidency.
- **Results breakdown:** each round stores the same regional breakdown, shown as a map and region inspector. On Declaration Night regions are declared from widest lead to closest, giving the reveal its geographic rhythm.

Each region's shares sum to 100%. The model uses only existing district bloc composition and observed bloc support; it does not invent region-only polling data.

## Key files

| File | Responsibility |
| --- | --- |
| [`src/types/game.ts`](../src/types/game.ts) | `CampaignType`, `PresidentialElectionState`, round/result/region snapshot types; optional `GameState.campaignType` and `GameState.presidential`. |
| [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts) | `supportsPresidentialCampaign`, shared row/projection helpers (`toPresidentialResultRows`, `projectPresidentialRegions`, `presidentialRegionWeights`), and `finalizePresidentialElection` (first-round majority check + runoff poll). |
| [`src/contexts/GameContext.tsx`](../src/contexts/GameContext.tsx) | `SET_CAMPAIGN_TYPE` setup action; presidential campaigns skip districts and parliamentary government formation/lifecycle mechanics. |
| [`src/lib/reducerLogic.ts`](../src/lib/reducerLogic.ts) | Final-poll branch that stores `GameState.presidential` instead of a parliamentary result. |
| [`src/components/MainMenu.tsx`](../src/components/MainMenu.tsx), [`CampaignSetup.tsx`](../src/components/CampaignSetup.tsx), [`PlayerSelection.tsx`](../src/components/PlayerSelection.tsx) | Campaign-type setup choice and campaign summary. |
| [`src/components/desk/CampaignStage.tsx`](../src/components/desk/CampaignStage.tsx), [`desk/PresidentialRegionalProjection.tsx`](../src/components/desk/PresidentialRegionalProjection.tsx) | Presidential first-round stage with the live regional projection map/list for the current poll. |
| [`src/components/PresidentialResultsView.tsx`](../src/components/PresidentialResultsView.tsx), [`src/app/presidential.css`](../src/app/presidential.css) | Two-round results screen and regional map. |
| [`src/lib/saveManager.ts`](../src/lib/saveManager.ts) | Normalises `campaignType` and the presidential result snapshot in saves; older saves default to `parliamentary`. |
| [`scripts/verify-presidential.mjs`](../scripts/verify-presidential.mjs) | Deterministic fixture + seeded finalize checks for regional variation, 100% region sums, weighted national aggregation, and national-vote winner rule. |

## Adding another country

Add the country key to `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../src/lib/presidentialElection.ts). A region map appears only if the country also has district geometry with `region` fields and bloc data; otherwise the results screen shows the national tables only. The campaign uses the existing country blocs and party roster, so no new data file is required.

## Scopes and mixed rosters

Presidential campaigns are a single nationwide ballot and never use districts or party scopes. A party from another country (for example a UK party whose preset carries `scope: ["England","Scotland","Wales"]`) therefore contests the French presidential election nationwide rather than being excluded from every French district. Save loading, setup previews and polling all strip scopes that do not apply to the current country/campaign type; valid UK scopes still apply in UK parliamentary modes. See [uk-districts.md](uk-districts.md#scoped-parties).

## Limits of the contained version

- No separate second-round campaign, second-round events or second-round polling weeks; the runoff is resolved at the first-round result.
- No vice-president/running mate, primary selection, endorsements UI, or coalition/cohabitation handling with the parliament.
- Presidential campaigns are standalone: they do not feed a subsequent parliamentary term and do not chain into a second election.
- Parliamentary government mechanics are disabled during a presidential campaign (no snap elections, party mergers/splits, or formation news); the weekly news/event deck and policy announcements still run.
