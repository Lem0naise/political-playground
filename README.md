# The Political Playground

**The Political Playground** is a fictional election simulator game. Players manage a political campaign, navigating weekly polls, dynamic events, and shifting public opinion trends to win the ultimate democratic prize.

Current game version: **9.2.0**.

[**Play Now at polplay.app**](https://polplay.app)

---

## Project Overview

Choose a country, pick the party you want to lead, then start your campaign. The game uses the country's preset parties where available. Select **Parties from other countries** to choose other rosters, or **Create your own party** to add a party and leader.

Campaigns autosave in this browser after each poll and during coalition negotiations. An event decision and the poll it triggers are saved together. Use **Continue**, **All saves** or **Import** on the main menu. To take a campaign to another device or keep a backup, use **Export save file** during play and **Import save file** on the main menu.

Governments can lose confidence and bring the next election forward. Low approval can move votes to rivals and lower turnout among government supporters. The effects of government approval fade gradually when a party leaves office. Voter blocs can gain or lose members as political views change. The polling graph can show the current term alongside up to five completed terms.

See the [story research notes](docs/story-inspiration.md) for the public inquiries and events that inspired some of the game’s fictional storylines, and the [8.x improvement roadmap](docs/roadmap.md) for shipped milestones and planned work.

The simulator models a complex political landscape using a 7-axis ideological model. 

### Electoral systems

Forty-seven countries offer district-based elections at setup in addition to national vote share, and **49 bundled maps** cover 49 of the 59 countries; Iran and Sordland offer only the standalone presidential election on their presidential-only base maps. Highlights include the UK (650 high-resolution ONS BGC FPTP constituencies), France (577 constituencies plus a separate two-round **Presidential election**), the Netherlands (150-seat national list across 20 kieskringen), Belgium (11-province D’Hondt district PR with 5% threshold; no FPTP mode), Germany (630-seat mixed-member Bundestag), Spain (350-seat Congress, 52 D’Hondt constituencies), Italy (400-seat Chamber under Law 180/2026 with integer Hare quota and TAA minority exception), Japan (465-seat parallel mixed), Poland (460-seat Sejm), Israel (120-seat nationwide Knesset list), Singapore (official GE2025 97-seat SMC/GRC block vote), India (543-seat Lok Sabha FPTP with **543 distinct 2024 ECI-derived seat profiles**), Brazil (513-seat Chamber across 27 states with the statutory 80%-of-QE sobras gate), Canada (343 ridings), Indonesia (580-seat DPR across 84 dapil), Mexico (500-seat Chamber: 300 districts + 200 national-pool PR seats), South Korea (300-seat National Assembly: 254 FPTP + 46 semi-linked PR), South Africa (400-seat compensatory PR), Taiwan (113-seat parallel mixed), Turkey (600 seats across 87 districts), Finland (200-seat Eduskunta across 13 vaalipiirit), Portugal (230-seat Assembly across 22 constituencies), Czechia (200-seat Chamber across 14 kraje), Argentina (257-seat Chamber across 24 districts), Greece (300-seat Hellenic Parliament: 285 constituency seats + 15-seat State-list tier with sliding majority bonus), Sweden (349-seat Riksdag with leveling), Norway (169-seat Storting with leveling), Malta (65-seat House with Droop/STV approximation), Estonia (101-seat Riigikogu across 12 districts with national compensation mandates), Austria (183-seat Nationalrat across 39 Regionalwahlkreise), Chile (155-seat Chamber across 28 districts), Egypt (568-seat parallel-mixed House), Ireland (174-seat Dáil across 43 constituencies, party-level STV approximation), Kenya (337-seat parallel-mixed National Assembly across 290 constituencies + 47 counties), Nigeria (360-seat FPTP House + 109-seat Senate), Russia (450-seat parallel-mixed State Duma), Ukraine (450-seat 25-region Verkhovna Rada PR), Uruguay (99-seat Chamber across 19 departments), Kresimiria (20-seat Assembly across 10 equal two-seat districts), Denmark (175-seat Folketing across 10 storkredse with 40 leveling seats), Switzerland (200-seat National Council across 26 cantons plus 46-seat Council of States approximation), Australia (150 House divisions plus 76-seat Senate layer), Hungary (199-seat mixed-member approximation across 106 constituencies + 93 list seats), New Zealand (120 nominal-seat MMP across 71 electorates — 64 general + 7 Māori — plus 49 list seats, with expandable overhang; official 2026 replay expands to 130), Malaysia (222 single-member FPTP Dewan Rakyat constituencies), Colombia (182-seat Chamber across 33 departments with two-round **Presidential election**), and the United States (435 single-member FPTP congressional districts via `modeLayers`, 50-state Senate and 50-state **Presidential election** using the 535-EV Electoral College). Presidential elections are also available for France, the USA, Poland, Brazil, Argentina, Indonesia, Turkey, Mexico, South Korea, Taiwan, Chile, Finland, Portugal, Czechia, Egypt, Kenya, Austria, Ukraine, Ireland, Singapore, Russia, Uruguay, Iran, Nigeria, Colombia and Sordland — **26 countries** with person-first labels, spoiler-free Declaration Night, live vote bars, swing columns, runoff/qualification spreads (Kenya, Indonesia, Nigeria), and a second-round/third-stage voter-flow Sankey where applicable. Every presidential campaign uses the same simulated individual voter-district model as parliamentary district elections: voters are assigned to the country’s base state/region map (`getPresidentialDistrictConfig`), polled with local context, and state/region shares, US Electoral College votes, spread-rule checks and election-night maps all derive from those district tallies. Presidential campaigns also support state/region ground-game focus and Winner / Party share / Lead map modes. See [Presidential elections](docs/presidential-elections.md), [District elections](docs/district-elections.md) and the [central electoral-system overhaul notes](docs/electoral-system-overhaul/README.md). Current officeholder and party-leader labels (checked 27 December 2026), the explicit Belgium mode configuration and curated place-region fixes are documented in the [country data hygiene audit](docs/data-hygiene.md).

- **First Past the Post / Block vote:** single-member districts (or multi-member GRCs/divisions in block vote) with Electland-style tactical squeeze. In block vote the winning party takes all seats in the division. A majority of seats governs.
- **District proportional:** multi-member regions, provinces or states allocate seats by highest averages using Sainte-Laguë or D’Hondt, Hare largest remainder where configured, and with optional thresholds and majority bonuses (including Greece’s sliding bonus). A majority of seats governs.
- **Mixed-member systems:** **Parallel mixed-member** adds separate district and party-list PR tiers without compensation (Japan; Taiwan also has SNTV indigenous districts; Mexico pools PR nationally). **Mixed-member proportional** allocates a fixed chamber by second-vote Sainte-Laguë with constituency winners seated only within their party/Land entitlement (Germany). **Semi-linked mixed-member** links a nationwide PR list to constituency deficits (South Korea), and **compensatory list PR** adds a national compensatory tier over regional lists (South Africa).
- **National list PR:** 20 Dutch kieskringen share one 150-seat D’Hondt list (76 majority); Israel uses one nationwide 120-seat D’Hondt list with a 3.25% threshold (61 majority).
- **State proportional (United States):** 50 states elect 435 House seats under the 2020 Census apportionment by Sainte-Laguë; Alaska and Hawaii sit in insets, DC and territories are excluded, and 218 seats form a majority.
- **Presidential elections (26 countries):** France, Poland, Brazil, Argentina, Chile, Czechia, Finland, Portugal, Egypt, Austria, Ukraine, Russia, Uruguay, Iran and Colombia (two-round; Argentina also allows a win with at least 40% and a lead of more than 10 points; Kenya requires >50% plus ≥25% in 24 of 47 counties; Indonesia requires ≥20% in at least 20 provinces and is a de facto two-round contest), USA (Electoral College with contingent election), Mexico, South Korea, Taiwan, Singapore and Sordland (single-round plurality), and Nigeria (qualified plurality with a 25% spread across 25 of 37 state/FCT units plus second/third elections). Ireland is an explicitly labelled inaccurate two-round approximation of its real PR-STV/instant-runoff election. Each party’s leader stands as candidate; low-polling candidates can drop out (sometimes endorsing an ideological ally), players can withdraw from the Party tab, Declaration Night reveals results without spoiling the winner, runoff stages include a voter-flow Sankey, and results show per-candidate state/region highlights (best state/region, units won, closest win or miss and the closest/most one-sided unit). Presidential races use the base state/region map for simulated voter assignment and local ground-game focus; state/region breakdowns, US Electoral College votes, spread-rule regions and maps are derived from those simulated district voter tallies.
- **Senate First Past the Post (United States):** 50 states elect one Senator each by FPTP (26 majority), separate from the 435-seat House.

Each district has a local mix of the country's voter blocs. District results open in an Ostrakon-inspired **Results Atlas** with a map-first layout, clickable districts/constituencies/states/regions, region/nation aggregation where defined, party-share and lead colour modes, and the former Briefing information merged inside Atlas. The game also uses a unified light/dark website shell; see [Design system](docs/design-system.md) and [Results Atlas design](docs/ostrakon-results-design.md). See [District elections](docs/district-elections.md), [UK districts](docs/uk-districts.md) and the [district map READMEs](docs/maps/README.md) (sources and build steps for all bundled maps) for the data pipeline, sources and maintenance notes.

---

## Tech Stack

- **Framework**: React 19 + Vite
- **Language**: TypeScript
- **Styling**: TailwindCSS v4
- **State Management**: React `useContext` + a synchronous reducer wrapper (not `useReducer`)
- **Charts**: `chart.js` + `react-chartjs-2`
- **Routing**: `react-router-dom`

---

## Core Concepts

### The 7-Axis Model
The heart of the simulation is the `PoliticalValues` interface, with axes ranging from `-100` to `+100`:
1. **Progressive / Conservative** (`prog_cons`)
2. **Nationalist / Globalist** (`nat_glob`)
3. **Environmental / Economic** (`env_eco`)
4. **Socialist / Capitalist** (`soc_cap`)
5. **Pacifist / Militaristic** (`pac_mil`)
6. **Authoritarian / Anarchist** (`auth_ana`)
7. **Religious / Secular** (`rel_sec`)

### Simulation Engine
Voters are simulated via a normal distribution around **Voter Bloc** centers. They score each party by salience-weighted squared distance to their own values, plus candidate utility, loyalty to their previous choice, momentum, and trends. A softmax choice keeps some uncertainty. Party splits, mergers, dissolutions, and new-party formation can happen mid-campaign.

---

## Project Structure

- `src/lib/gameEngine.ts`: The central simulation engine, including polling logic, voting utility, party lifecycle, and trends.
- `src/lib/reducerLogic.ts`: The week-by-week poll pipeline (`calculateNextPollState`) and post-election statistics.
- `src/contexts/GameContext.tsx`: Central state management and game loop logic.
- `src/types/game.ts`: Source of truth for all data structures and interfaces.
- `src/lib/coalitionEngine.ts`: Logic for post-election government formation.
- `src/lib/analytics.ts`: Optional, anonymous gameplay analytics (disabled unless `VITE_ANALYTICS_URL` is set).
- `worker/`: Cloudflare Worker + D1 analytics API and Access-protected dashboard. See `worker/README.md`.
- `simulate.ts`: A standalone CLI tool for sampling a single bloc. It predates the current engine and duplicates a simplified vote model, so treat its numbers as indicative only.

---

## Development

### Getting Started

```bash
# Install dependencies exactly as CI does
npm ci --legacy-peer-deps

# Validate data, verify seat/logic fixtures and typecheck
npm run validate:data
npm run verify
npm run typecheck

# Run development server
npm run dev
```

`npm run verify` runs standalone Node verifiers for all bundled maps and systems (49 district/map verifiers, six presidential verifiers), deterministic electoral/save/scope/USA Electoral College logic, the country-data hygiene check (`verify:hygiene`) and UI/legacy helper checks (`verify:ui`, including `scripts/verify-presidential-districts.mjs` for simulated presidential voter districts). Frontend CI runs the same checks on pull requests.

### Campaign desk checks

- Run `npm run build && npm run verify:bundle` to check the 650 KiB gzip budget for the entry scripts and module preloads. The decorative French map loads separately. Vite splits detailed district profiles and geometry by country. Await `loadCountryMap(country)` before using those details in a new browser entry point.
- Install the test browser once with `npx playwright install chromium`. With `npm run dev` running, use `npm run smoke:desk` for a seeded four-week UK campaign, keyboard controls, desktop and mobile layouts, save import and election results. Set `SCREENSHOT_DIR` to capture images or `GAME_URL` to test a local production preview.
- Run `npm run simulate:all -- --runs=2 --weeks=4` for repeatable fixed-roster polling, turnout, transfer and seat checks. Add `--country=UK,FRANCE --seed=83` to narrow the run. The harness uses the first available district mode and a UK/France test roster where no domestic roster exists. It flags swings of 10 percentage points or more for inspection. It does not simulate negotiations, decisions or party lifecycle.


### CLI Simulation Tool
You can run a standalone simulation for a specific country and bloc to test parameter changes without the UI:

```bash
npx ts-node simulate.ts <CountryName> <BlocId>
```

### Anonymous Analytics (optional)

The game has no backend, but it can send a small allowlist of events — campaign launch, campaign start, save export/import, resume, new term, election result, session start and Discord clicks — to a Cloudflare Worker. The Worker stores aggregate gameplay data in D1 and serves a dashboard behind Cloudflare Access.

Analytics is **off by default**. To enable it for a build, set `VITE_ANALYTICS_URL`:

```bash
# .env.local for local development
VITE_ANALYTICS_URL=http://localhost:8787
```

For the GitHub Pages deploy, set a repository **variable** named `VITE_ANALYTICS_URL`; the deploy workflow passes it to `npm run build`. Vite inlines the value at build time, so a rebuild is required after changing it.

What is sent: an anonymous random visitor ID, a per-tab session ID, the event name, country, party, party list, week, campaign length, phase, term, election type, custom-party flag, campaign/setup IDs and game version. What is **not** sent: IP addresses, user agents, leader names, save files, or full game state. Players can opt out from the main-menu footer, and the browser's Do Not Track setting is honoured. Events older than 365 days are deleted.

Deploying the Worker, creating the D1 database, and configuring Access are covered in [`worker/README.md`](worker/README.md).

---

## Links
- [Play the Game](https://polplay.app)
- [Source Code (GitHub)](https://github.com/Lem0naise/political-playground/)
- [Indigo's Website](https://indigo.spot)

---

## Contributing

**The Political Playground** is open source and open to contributions! We welcome new countries, political parties, and game events.

### How to Add a New Country / List of Parties

If you want to add a country or update a party list, follow these steps:

#### 1. Fork and Clone
Fork the [repository](https://github.com/Lem0naise/political-playground/) and clone it to your local machine.

#### 2. Define the Country
Open `public/data/countries.json` and add a new entry. A country requires:
- `pop`: The number of synthetic voters to simulate (not population in thousands; large values are slow).
- `scale`: Display-only multiplier used by the main menu (`pop × scale` is shown as the electorate size).
- `vals`: National averages for the 7 political axes (Progressive/Conservative, Nationalist/Globalist, etc.).
- `hos`: Head of State name (display only).
- `headOfGovernmentTitle`: The office the winning party leader takes, e.g. `Prime Minister`, `President`, `Chancellor`, `Taoiseach`.
- Optional `blocs`: An array of voter blocs. Each bloc needs a `weight`, a `center` (ideology), and optional `variance` / `salience`. Countries without blocs use a single normal distribution around `vals`.
- `leaderNameWeights`: relative weights for reusable pools in [leaderNames.json](src/data/leaderNames.json). For example, `{"anglo": 0.8, "french_canadian": 0.2}`. The game picks one pool, then draws both parts of the name from it. A pool can also supply complete names or specify family-name-first order.

#### 3. Define the Parties
Open `public/data/parties.json` and add a new key (usually matching your country name).
- Add an array of candidates.
- Each candidate needs a `name` (leader), `party` (party name), `colour`, and values for all 7 axes. `colour` must be a 6-digit hex value that is visible on a dark navy background; the chart code only parses `#rrggbb`.
- The `id` field is informational — the game assigns candidate IDs from the array index — but keeping it unique avoids confusing tooling.
- Party lists are selectable independently of countries (`RANDOM`, `NI`, `PEOPLEPOLITICS` exist), so a list does not have to match a country name.

#### 4. Add places and optional mayoralties
Add the scenario’s city and region banks to `public/data/event_variables.json`, a curated city record in `src/data/places.json`, and a matching party-name lexicon in `public/data/party_names.json`. See the [campaign maintenance guide](docs/campaign-maintenance.md) for names, stories and campaign systems, and the [mayoral elections guide](docs/mayoral-elections.md) to add playable municipal contests.

#### 5. Add a district and/or presidential map (if applicable)
If the country should offer district elections or a **Presidential election**, add an entry keyed by the country code in `src/data/districts.json` (for example `USA`, `FRANCE`). Every presidential campaign needs a **base `districts` layer** because simulated voters are assigned to states/regions through `getPresidentialDistrictConfig(country)`; without an entry, a presidential campaign has no state/region voter map, election-night breakdown or ground-game focus.

Each entry needs:
- `mapKind` (`official`, `admin` or `synthetic`) and `source` provenance (`source`, `url`, `license`, optional notes).
- Explicit `modes` (every bundled map must declare its supported modes; presidential-only entries use `["national-pr"]`) plus `modeInfo` labels/descriptions.
- `districts[]` with stable `id`, display `name`, positive `weight`, `blocs` using the country’s bloc IDs and summing to 1, SVG `path` and `label` point. Optional `nation`/`region` fields define parliamentary Atlas aggregates and party scopes; optional `presidentialMapRegion` anchors a non-geographic district to a presidential unit.
- Optional presidential fields: `presidentialUnit` (`region`, `district` or `nation`), `presidentialUnitLabels: { one, many }`, `presidentialSpread` and `presidentialFirstRound` when the real system needs them. Presidential campaigns use the **base** layer, never `modeLayers` (those only swap geometry for parliamentary modes), and need at least two presidential units for ground-game focus.

Prefer a reproducible builder script under `scripts/` and cache downloaded sources outside the repo (`/tmp/opencode/geo/`); never hand-edit generated geometry. Builders must replace only the target country and preserve all other entries. See [docs/maps/README.md](docs/maps/README.md) for the full schema, provenance rules and verification checklist, [docs/district-elections.md](docs/district-elections.md) for modes/allocation, and [docs/presidential-elections.md](docs/presidential-elections.md) for presidential systems/map units. Add a country page under `docs/maps/` and update `docs/maps/README.md`, `docs/district-elections.md` and (if presidential) `docs/presidential-elections.md`; add or extend a deterministic verifier and wire it into `package.json` if you are adding a new map/mode.

#### 6. Test Your Changes
Validate, typecheck, verify, and build:
```bash
npm run validate:data
npm run verify
npm run typecheck
npm run build
```
Then run the development server:
```bash
npm run dev
```
Select your new country from the main menu. If it doesn't appear or the game crashes, check your JSON syntax and ensure all 7 axes are defined for every party and bloc. For district modes, exercise setup → campaign → results and Declaration Night; for presidential campaigns, also check the state/region map modes, ground-game focus, save/import and election-night results.

#### 7. Submit a Pull Request
Commit your changes, push to your fork, and open a Pull Request on GitHub. Please include a brief description of the sources or logic used for the new country's data!
