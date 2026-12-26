# The Political Playground

**The Political Playground** is a fictional election simulator game. Players manage a political campaign, navigating weekly polls, dynamic events, and shifting public opinion trends to win the ultimate democratic prize.

Current game version: **6.1.0**.

[**Play Now at polplay.app**](https://polplay.app)

---

## Project Overview

Choose a country, pick the party you want to lead, then start your campaign. The game uses the country's preset parties where available. Select **Parties from other countries** to choose other rosters, or **Create your own party** to add a party and leader.

Campaigns autosave in this browser after each poll and during coalition negotiations. An event decision and the poll it triggers are saved together. Use **Continue campaign** or **More saved campaigns** on the main menu. To take a campaign to another device or keep a backup, use **Export save file** during play and **Import save file** on the main menu.

Governments can lose confidence and bring the next election forward. Low approval can move votes to rivals and lower turnout among government supporters. The effects of government approval fade gradually when a party leaves office. Voter blocs can gain or lose members as political views change. The polling graph can show the current term alongside up to five completed terms.

See the [story research notes](docs/story-inspiration.md) for the public inquiries and events that inspired some of the game’s fictional storylines.

The simulator models a complex political landscape using a 7-axis ideological model. 

### Electoral systems

Belgium, France, Israel, the Netherlands, Singapore, the United Kingdom and the United States offer district-based elections at setup. The UK offers First Past the Post across its 650 parliamentary constituencies, modelled with regional party scopes and local voter-bloc profiles calibrated to the 2024 general election. France offers First Past the Post across its 577 Assemblée nationale constituencies (including overseas constituencies and Français établis hors de France), calibrated to the 2024 legislative election, and a separate **Presidential election** campaign type using a two-round national vote. The United States also offers a separate **Presidential election** campaign type: a general election on the 50-state map for 535 electoral votes (each state’s 2020 House seats plus two Senate seats), with 268 needed to win and a state-delegation contingent election if no candidate reaches a majority; see [Presidential elections](docs/presidential-elections.md).

- **First Past the Post:** single-member districts, with Electland-style tactical squeeze moving support from squeezed third parties to the district's top two. A majority of seats governs.
- **District proportional:** multi-member regions or states allocate seats by highest averages using Sainte-Laguë by default, or D’Hondt where a country's data specifies it. A majority of seats governs.
- **National list PR (Netherlands):** 20 kieskringen share one nationwide 150-seat Tweede Kamer list using D’Hondt; map colours show each kieskring’s local vote leader while the national list allocates the seats, and 76 seats form a majority.
- **State proportional (United States):** a multiparty House simulation where 50 states elect 435 seats under the 2020 Census apportionment. Each state elects its delegation at large by Sainte-Laguë; Alaska and Hawaii sit in insets, DC and territories are excluded, and 218 seats form a majority.
- **US Presidential election:** each party’s leader stands in a general election on the 50-state map. Each state awards its electoral votes — its 2020 House apportionment seats plus two Senate seats — to its top candidate; 535 electoral votes are in play and 268 win the presidency. If no candidate reaches 268, the top two by electoral votes meet in a contingent election decided by the 50 state delegations (26 to win). DC and territories are excluded, consistent with the House and Senate modes.
- **Senate First Past the Post (United States):** the alternate US map mode where each state elects one Senator by FPTP across 50 single-member Senate seats (26 seats form a majority), separate from the 435-seat House.

Each district has a local mix of the country's voter blocs. District results open in an Ostrakon-inspired **Results Atlas** with a map-first layout, clickable kieskringen/constituencies/states, region/nation aggregation where defined, party-share and lead colour modes, and the former Briefing information merged inside Atlas. The game also uses a unified light/dark website shell; see [Design system](docs/design-system.md) and [Results Atlas design](docs/ostrakon-results-design.md). See [District elections](docs/district-elections.md), [UK districts](docs/uk-districts.md) and the [district map READMEs](docs/maps/README.md) (sources and build steps for the [UK](docs/maps/uk-fptp.md), [France](docs/maps/france.md), [Netherlands](docs/maps/netherlands.md), [USA](docs/maps/usa.md), [Belgium](docs/maps/belgium.md) and [Singapore](docs/maps/singapore.md) maps) for the data pipeline, sources and maintenance notes.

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

`npm run verify` runs standalone Node verifiers for the UK, France, Netherlands and USA district data plus deterministic electoral, USA Electoral College, save-normalization and party-continuity checks. Frontend CI runs the same checks on pull requests.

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

#### 5. Test Your Changes
Validate, typecheck, and build:
```bash
npm run validate:data
npm run typecheck
npm run build
```
Then run the development server:
```bash
npm run dev
```
Select your new country from the main menu. If it doesn't appear or the game crashes, check your JSON syntax and ensure all 7 axes are defined for every party and bloc.

#### 6. Submit a Pull Request
Commit your changes, push to your fork, and open a Pull Request on GitHub. Please include a brief description of the sources or logic used for the new country's data!
