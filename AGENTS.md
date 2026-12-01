# The Political Playground contributor guide

The Political Playground is a fictional election simulator. The player leads a party through weekly polls, responds to political events, and can negotiate a government. The game runs in the browser using React 19, Vite, strict TypeScript, and Tailwind CSS v4. Gameplay uses static JSON under `public/data/`. The Cloudflare Worker in `worker/` is an optional analytics service.

This guide applies to `playground/`. Run frontend commands from that directory and Worker commands from `playground/worker/`. Inspect the relevant types, loaders, and validator before opening game data. When a data change is needed, use targeted searches or a script that selects the records you need. The event and story decks contain substantial amounts of prose.

## Local development

| Command | Purpose |
| --- | --- |
| `npm ci --legacy-peer-deps` | Install from the lockfile using the same peer dependency handling as CI. The flag accommodates React 19 and the existing dependency peer ranges. |
| `npm run dev` | Start Vite at `http://localhost:5173` by default. |
| `npm run validate:data` | Check the shipped game data using [scripts/validate-data.mjs](scripts/validate-data.mjs). Add `-- --names` to print the country naming lexicons. |
| `npm run typecheck` | Run `tsc --noEmit`. The `lint` script runs the same check. |
| `npm run build` | Bundle the site into generated `dist/`. Run the typecheck separately. |
| `npm run preview` | Serve the production bundle locally after building it. |

GitHub Actions uses Node LTS. In `worker/`, use `npm ci` with its own lockfile. Keep changes to source files and let Vite generate `dist/`.

### Verification before handing off changes

For frontend or game data changes, run `npm run validate:data`, `npm run typecheck`, and `npm run build`. The frontend has no automated test suite, so use `npm run dev` to exercise the part of the game you touched. Start at `/` and enter each phase through the game.

| Changed area | What to exercise |
| --- | --- |
| Setup and roster editing | Start with the country's roster, then try a mixed roster. Edit or merge a party, go back to country selection, and verify the selected party and preview still match when launching the campaign. |
| Polling, events, and stories | Start a short campaign, advance through week 2 and the final poll, and check the results. For event changes, check that one answer applies once and that a story's aftermath follows the choice. For scheduling changes, exercise both a standalone decision and a story climax. |
| Coalition and results | Check both sides of the strict majority threshold. Exercise a week-2 coalition decision if it shares the changed path, and verify the return to the campaign or the start of a new term. |
| Save or state changes | Export and reload a campaign, ideally with a pending decision or an active story. Advance another poll and check voter transfers at the end of the term. Exercise an older save if the persisted shape or its defaults changed. |
| Worker or analytics | In `worker/`, run `npm run typecheck` and `npx wrangler deploy --dry-run`. For ingest or schema changes, apply local migrations and exercise the frontend against the local Worker with analytics enabled and opted out. |

## Where to work

| Area | Entry points |
| --- | --- |
| App and phase routing | [main.tsx](src/main.tsx) mounts under React StrictMode. [App.tsx](src/App.tsx) mounts the game provider and serves `/`. [Home.tsx](src/pages/Home.tsx) renders the phase stored in `GameState`. |
| Country and party setup | [CampaignSetup.tsx](src/components/CampaignSetup.tsx) coordinates the country and party steps. [setupParties.ts](src/lib/setupParties.ts) handles preset collection, draft IDs, and conversion from saved candidates. `MainMenu`, `PlayerSelection`, and the roster tools render the setup UI. |
| State and weekly progression | [GameContext.tsx](src/contexts/GameContext.tsx) exposes `useGame()` with `{ state, actions }`. [reducerLogic.ts](src/lib/reducerLogic.ts) owns `calculateNextPollState`. [game.ts](src/types/game.ts) defines shared types and most tuning constants. |
| Polls, voters, and party lifecycle | [gameEngine.ts](src/lib/gameEngine.ts) owns electorate generation, `conductPoll`, national trends, and party lifecycle checks. [partyMerger.ts](src/lib/partyMerger.ts) handles ideology similarity, merging, and unique names. [partyNames.ts](src/lib/partyNames.ts) handles country lexicons, generated names, and distinct colours. |
| Early elections | [snapElection.ts](src/lib/snapElection.ts) decides whether a resignation calls an election and provides the current term’s final poll. |
| Decisions and news | [eventDeck.ts](src/lib/eventDeck.ts) loads standalone events. [eventTemplates.ts](src/lib/eventTemplates.ts) handles substitutions. [storyEngine.ts](src/lib/storyEngine.ts) advances developing stories. [roleEngine.ts](src/lib/roleEngine.ts) handles roles and approval. [newsroom.ts](src/lib/newsroom.ts) assembles the weekly feed using [newsTemplates.ts](src/lib/newsTemplates.ts) and [newsPaperStyles.ts](src/lib/newsPaperStyles.ts). |
| Results and government | [ResultsView.tsx](src/components/ResultsView.tsx) and [CoalitionFormation.tsx](src/components/CoalitionFormation.tsx) drive the UI. [coalitionEngine.ts](src/lib/coalitionEngine.ts) models compatibility, negotiations, and AI offers. [officeTitles.ts](src/lib/officeTitles.ts) maps country titles and stable cabinet keys to display labels. |
| Saves and analytics | [saveManager.ts](src/lib/saveManager.ts) owns import, export, and normalization. [campaignSaves.ts](src/lib/campaignSaves.ts) stores local checkpoints in IndexedDB. [analytics.ts](src/lib/analytics.ts) sends optional telemetry to the Worker. |

## State and simulation contracts

- **Dispatch and mutation.** Use the synchronous `apply()` wrapper in `GameContext`. It calls the reducer once against the latest state before React renders. Polling mutates engine memory, so keep that work outside React reducer functions and state updater callbacks that StrictMode can replay. Add a game action to the `GameAction` union, its reducer case, and the public action wrapper. Use `cloneCandidate` and copy the voter rows and any country or bloc values that the engine will mutate.
- **Setup and launch.** `Home` maps `setup`, `party-selection`, `partyMerging`, and `player-selection` to the same `CampaignSetup` component. Setup loads countries and party presets from `/data/`. A new country gets a copy of its national values with a small random offset. The campaign length is 4–104 polls and defaults to 52. Country rosters and mixed rosters feed `setPartyList`, which assigns candidate IDs, runs a week-0 mock poll, and populates the preview. Draft IDs preserve identity during edits, removals, and mergers while preview candidate IDs are rebuilt from roster order. `startCampaign(candidateId)` selects the player and runs the first real poll in one transition.
- **Axes and ballots.** Keep the `VALUES` order (`prog_cons`, `nat_glob`, `env_eco`, `soc_cap`, `pac_mil`, `auth_ana`, `rel_sec`) when converting named JSON fields to positional `Candidate.vals`. Axis values are modeled on a −100 to +100 scale. Voting utility combines salience-weighted squared ideological distance with standing, nascent-party penalties, swing, and loyalty to the previous candidate ID. Distance and apathy determine turnout. With probabilistic voting enabled, the engine uses a softmax to select among candidates. Government approval adds a bounded choice-utility adjustment to each live governing party when polling. Turmoil lowers approval and the next poll uses the new value.
- **Party identity.** Voter loyalty and transfers use candidate IDs. Poll history, bloc percentages, and incumbent membership use party names, so keep names unique when composing rosters or creating parties in the simulation. Lifecycle changes can dissolve a party, split it, merge it, or form a new one. Keep incumbent membership and live candidate references in sync when the roster changes. A governing party’s mantle wing takes its incumbent slot after a full split. Entrant platforms use the founding bloc’s defining positions and the ballot’s salience weights. Use the lifecycle helpers in `gameEngine.ts` and the naming and similarity helpers already listed above.
- **Engine memory and saves.** `LAST_CHOICES`, `INITIAL_CHOICES`, and `VOTER_BLOC_IDS` are module-level memory. Choices store candidate IDs with `-1` for abstention. Route resets and serialization through `resetEngineState`, `getEngineState`, and `setEngineState`. `snapshotInitialChoices()` records the first real poll of each term for voter transfers. File export and browser checkpoints include both `GameState` and engine memory. Capture both together after a completed transition. Keep `normalizeGameState` and `LOAD_STATE` compatible with older saves, including raw state and legacy string headlines. Add defaults for new persisted fields and check phase compatibility when changing `GameState`.
- **Week and term boundaries.** `calculateNextPollState` advances trends, conducts the poll, applies party lifecycle and other weekly changes, updates approval and stories, selects decisions, and assembles the feed. The final poll also computes post-election statistics and enters `results`. Use `getElectionWeek` for that boundary. A snap election records an earlier date for the current term and the configured length applies again next term. A majority means strictly more than `MAJORITY_THRESHOLD` (50%), so exactly 50% follows the coalition path. Coalition negotiations can also start mid-campaign. `RESUME_CAMPAIGN` returns from negotiations in the same term. `CONTINUE_CAMPAIGN` prepares a new term at poll 0 with the continuing parties and incumbent government.
- **Standing, public mood, and targeting.** Standing is `Candidate.base_utility_modifier`, a signed voting utility offset that decays weekly. Use the standing conversion and clamp constants when changing effect sizes. National trends shift the country, bloc centres, and voters together. `trendMomentum` makes trends more likely to continue in an established direction, and the campaign mood display measures movement from `initialMoodValues`. Axis targeting biases event and story selection. Bloc targeting separately drives the analyst report and has its own tracking.
- **Changing the model.** Start with `conductPoll` and the relevant constants in `game.ts`, `gameEngine.ts`, or `reducerLogic.ts`. Compare multiple actual polls or campaigns when tuning a stochastic mechanic. The legacy `simulate.ts` samples one bloc using simplified nearest-party distance and omits the live salience, loyalty, and softmax rules. On Node 22.18+ you can run `node simulate.ts UK left_behind_patriots` from `playground/` for a quick distance check. The script sits outside the frontend typecheck.

### Events, stories, and the feed

1. **Select in the weekly pipeline.** A queued crisis or government-formation decision takes precedence. When the slot is free, a due story climax can take it, followed by an eligible standalone event. Keep the standalone clock (`lastEventWeek`) independent of story scheduling. Only a selected standalone decision updates that clock. On quiet weeks, a deck event can appear as coverage without a decision or gameplay effect. Published ambient coverage and standalone decisions share the recent-title history.
2. **Resolve through the reducer.** `CampaignView` renders the reducer's `pendingPlayerEvent` and `pendingEventContext`. `HANDLE_EVENT` applies a choice's standing and ideology effects, role and approval consequences, and any associated story resolution. An ordinary answer consumes axis targeting and starts a three-week cooldown. Keep the special coalition and automatic government choices on their existing transition paths when wiring the next poll.
3. **Preserve the reporting context.** Story variables are fixed at spawn. The climax uses the same story context as the earlier beats, and `RunningStory.coverage` supplies the modal's recap. Role comes from the live incumbent parties. Choices can override `text` with `governmentText` or `oppositionText` and affect approval separately from standing.
4. **Assemble coverage in `buildWeeklyFeed`.** Give items stable IDs and a factual `detail` where available. The newsroom sorts by priority then source group, deduplicates headlines, tops up sparse weeks with standings, and caps the feed at `MAX_FEED_ITEMS`. Use the assigned paper in both headlines and decision modals so outlet identity stays consistent. `GameProvider` loads the event, story, and party-name decks into module caches. Saves carry the active game and story state and use the shipped decks for definitions.

## Editing game data

Use `npm run validate:data` after edits. The validator checks structural and cross-file constraints. Read the affected content in-game to check grammar, balance, and timing.

| File under `public/data/` | Editing rules |
| --- | --- |
| `countries.json` | Key by country display name. Set `pop` to the number of synthetic voters and `scale` to the display multiplier. Supply all seven `vals`, `hos`, and `headOfGovernmentTitle`. A bloc has an `id`, `weight`, and `center`, with optional scalar or per-axis `variance` and per-axis `salience`. Countries without blocs use a single national distribution. |
| `parties.json` | Key by roster name. Match the country key to provide its default roster. Presets require `name` (leader), `party`, a six-digit hex `colour`, and all seven axes as named fields. Use visually distinct colours. The setup reducer assigns live candidate IDs. |
| `events.json` | Each standalone event has a title, description, subject categories, and choices with `text`, `effect`, and numeric `boost`. Tag 1–3 distinct axes for the subject of the event, independent of the choice effects. The validator requires every axis on at least 10 events and limits each to 65% of the deck. |
| `event_variables.json` | Keep `countrySpecific` keys aligned exactly with `countries.json`. Use the `generic` and country banks for text and `nameStyles` for leader names. Stories resolve declared variables country-first with a generic fallback. Write `in {region}` or `in {city}` for local place names. Place `{organisation}` after a preposition so variants with different articles and grammatical number still read naturally. |
| `stories.json` | Use a unique ID, valid `kind` and `role`, and at least four beats. Each beat needs `headlines` and can include `leftHeadlines`, `rightHeadlines`, and `details`. Put the climax on the last beat and give its inline event at least two choices. Write non-empty aftermath beats for each of `strong`, `moderate`, and `soft`. Make each aftermath follow the selected stance. Declare the tokens used in text in the story's `variables` or use one of `storyEngine.RUNTIME_TOKENS`. Keep the validator's token list aligned if you add a runtime token. |
| `party_names.json` | Keep schema version 1, a generic lexicon, and one lexicon per country. Each lexicon has at least five modifiers, four nouns, and three themes. Entries in those three lists are 2–28 characters and unique case-insensitively within each list. The optional `legacy` array holds historical names. Use country-appropriate vocabulary that combines naturally. Local place names come from the event-variable banks. |

When adding a country, update its country definition, default party roster, event-variable bank, and party-name lexicon together. See the [README contribution guide](README.md#how-to-add-a-new-country--list-of-parties).

When adding a national trend, extend `TREND_DEFINITIONS` in `gameEngine.ts` with a unique ID, axis, direction, shift and duration ranges, titles, descriptions, and start and completion templates. Write starts as current news and reserve quantified retrospective changes for the completion headline. Check that the trend shifts the intended axis, stops at the expected boundary, and produces the correct completion coverage.

## UI and code conventions

- Use the existing phase components, Tailwind utilities, and shared styles in [globals.css](src/app/globals.css). Reuse the setup controls and newspaper treatments where they already apply. The app uses Outfit and Special Elite, and campaign news uses the existing newspaper masonry layout.
- For dialogs, reuse [useDialogBehavior.ts](src/hooks/useDialogBehavior.ts) for focus, Escape, and scroll handling. Return focus to the invoking control when closing. Preserve reduced-motion behavior in CSS and for Chart.js via [useReducedMotion.ts](src/hooks/useReducedMotion.ts).
- Keep simulation and content-selection logic React-free under `src/lib/`. Reuse existing helpers and split out focused logic before growing the reducer or engine. Use strict TypeScript, avoid new `any` in logic, and follow nearby formatting. The project generally uses the `@/` alias for `src/`, single quotes, two-space indentation, and statement semicolons.
- For user-visible changes, update `CHANGELOG` in [version.ts](src/lib/version.ts). `VERSION` is derived from its first entry. Keep the package version in sync when bumping the release version.

## Deployment and analytics

[The Pages workflow](.github/workflows/deploy.yml) runs on pushes to `master` or manual dispatch. It installs dependencies, validates data, typechecks, builds, and publishes `dist/` to the domain in [CNAME](CNAME). Frontend pull requests rely on local checks. [The Worker workflow](.github/workflows/worker.yml) typechecks Worker changes separately. Worker deployment and remote D1 migrations are separate operations documented in [worker/README.md](worker/README.md).

Frontend analytics is enabled at build time through `VITE_ANALYTICS_URL`. Set it in `.env.local` for local development or as a GitHub Actions repository variable for Pages builds. With the endpoint unset, analytics is disabled. Keep gameplay independent of analytics requests and preserve Do Not Track and the in-game opt-out. Send only the agreed telemetry fields and keep saves and leader names out of the payload.

For local Worker development, run `npm run db:migrate:local` and `npm run dev` from `worker/`. Check the allowed frontend origin when testing ingestion. For a fresh deployment, keep `TRUST_ACCESS_HEADER = "false"` until Cloudflare Access protects the admin routes on every reachable Worker hostname. Follow the [Worker setup and privacy guide](worker/README.md) for Access, secrets, migrations, and deployment.

Use [README.md](README.md) for onboarding and [version.ts](src/lib/version.ts) for release history. [guidance.md](guidance.md) and [docs/proposals/](docs/proposals/) record earlier designs. Verify behavior against the current source, validator, and workflows.
