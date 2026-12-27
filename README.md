# The Political Playground

**The Political Playground** is a fictional election simulator game. Players manage a political campaign, navigating weekly polls, dynamic events, and shifting public opinion trends to win the ultimate democratic prize.

Current game version: **7.4.0**.

[**Play Now at polplay.app**](https://polplay.app)

---

## Project Overview

Choose a country, pick the party you want to lead, then start your campaign. The game uses the country's preset parties where available. Select **Parties from other countries** to choose other rosters, or **Create your own party** to add a party and leader.

Campaigns autosave in this browser after each poll and during coalition negotiations. An event decision and the poll it triggers are saved together. Use **Continue campaign** or **More saved campaigns** on the main menu. To take a campaign to another device or keep a backup, use **Export save file** during play and **Import save file** on the main menu.

Governments can lose confidence and bring the next election forward. Low approval can move votes to rivals and lower turnout among government supporters. The effects of government approval fade gradually when a party leaves office. Voter blocs can gain or lose members as political views change. The polling graph can show the current term alongside up to five completed terms.

See the [story research notes](docs/story-inspiration.md) for the public inquiries and events that inspired some of the game’s fictional storylines.

The simulator models a complex political landscape using a 7-axis ideological model. 

### Electoral systems

Twenty-nine countries offer district-based elections at setup in addition to national vote share: the UK (650 FPTP constituencies calibrated to 2024), France (577 constituencies plus a separate two-round **Presidential election**), the Netherlands (150-seat national list across 20 kieskringen), Belgium (11 provinces), Germany (630-seat mixed-member Bundestag across 299 Wahlkreise + 16 Länder lists), Spain (350-seat Congress, 52 D’Hondt constituencies, 3% threshold), Italy (400-seat Chamber under Law 180/2026), Japan (465-seat parallel mixed: 289 districts + 176 PR seats), Poland (460-seat Sejm, 41 okręgi, 5%/8% thresholds), Israel (120-seat nationwide Knesset list, 3.25% threshold), Singapore (official GE2025 97-seat SMC/GRC block vote), India (543-seat Lok Sabha FPTP under the 2008 Delimitation Order as updated to 2024), Brazil (513-seat Chamber across 27 states), Canada (343 House of Commons ridings FPTP), Indonesia (580-seat DPR across 84 dapil, 4% national threshold), Mexico (500-seat Chamber: 300 districts + 200 national-pool PR seats), South Korea (300-seat National Assembly: 254 FPTP constituencies + 46 semi-linked PR seats), South Africa (400-seat National Assembly: 200 regional + 200 compensatory seats), Taiwan (113-seat Legislative Yuan: 73 FPTP + 6 indigenous SNTV + 34 PR seats), Turkey (600-seat Grand National Assembly across 87 districts, 7% threshold), Finland (200-seat Eduskunta across 13 vaalipiirit, D’Hondt), Portugal (230-seat Assembly across 22 constituencies, D’Hondt), Czechia (200-seat Chamber across 14 kraje, 5%/8% thresholds, D’Hondt approximation of two-scrutiny Imperiali), Argentina (257-seat Chamber across 24 districts, D’Hondt, 3% threshold), Greece (300-seat Hellenic Parliament across 59 constituencies, Hare largest remainder, 3% threshold, sliding majority bonus), Sweden (349-seat Riksdag across 29 valkretsar: 310 fixed + 39 adjustment seats, modified Sainte-Laguë, 4% threshold), Norway (169-seat Storting across 19 valgdistrikter: 150 district + 19 leveling seats, modified Sainte-Laguë, 4% threshold), Malta (65-seat House of Representatives across 13 divisions, Droop-quota party-level STV approximation), and the United States (435-seat House across 435 single-member congressional districts, 50-seat Senate and a separate 50-state **Presidential election** using the Electoral College). Presidential elections are also available for France, the USA, Poland, Brazil, Indonesia, Turkey, Mexico, South Korea, Taiwan, Argentina, Chile, Czechia, Finland and Portugal — with person-first labels, spoiler-free Declaration Night, live vote bars, swing columns and a second-round voter-flow Sankey. See [Presidential elections](docs/presidential-elections.md), [District elections](docs/district-elections.md) and the [central electoral-system overhaul notes](docs/electoral-system-overhaul/README.md).

- **First Past the Post / Block vote:** single-member districts (or multi-member GRCs/divisions in block vote) with Electland-style tactical squeeze. In block vote the winning party takes all seats in the division. A majority of seats governs.
- **District proportional:** multi-member regions, provinces or states allocate seats by highest averages using Sainte-Laguë or D’Hondt, Hare largest remainder where configured, and with optional thresholds and majority bonuses (including Greece’s sliding bonus). A majority of seats governs.
- **Mixed-member systems:** **Parallel mixed-member** adds separate district and party-list PR tiers without compensation (Japan; Taiwan also has SNTV indigenous districts; Mexico pools PR nationally). **Mixed-member proportional** allocates a fixed chamber by second-vote Sainte-Laguë with constituency winners seated only within their party/Land entitlement (Germany). **Semi-linked mixed-member** links a nationwide PR list to constituency deficits (South Korea), and **compensatory list PR** adds a national compensatory tier over regional lists (South Africa).
- **National list PR:** 20 Dutch kieskringen share one 150-seat D’Hondt list (76 majority); Israel uses one nationwide 120-seat D’Hondt list with a 3.25% threshold (61 majority).
- **House districts (United States):** 435 single-member congressional districts from the U.S. Census Bureau 2025 Cartographic Boundary File (119th Congress) elect one Representative each by highest poll (Sainte-Laguë in one-seat groups); Alaska and Hawaii sit in insets, the six at-large states are single districts, DC and territories are outside the 435 voting seats, and 218 seats form a majority. The USA also uses 12 voter blocs and an eight-party real-party roster (Democratic, Republican, Working Families, Green, Libertarian, Forward, American Solidarity, Constitution) with current leaders checked 27 December 2026.
- **Presidential elections:** France (two-round), USA (Electoral College), Poland, Brazil, Indonesia, Turkey, Argentina, Chile, Czechia, Finland and Portugal (two-round; Argentina also allows a win with at least 40% and a lead of more than 10 points, and Indonesia requires ≥20% in at least 20 provinces), and Mexico, South Korea and Taiwan (single-round plurality). Each party’s leader stands as candidate; low-polling candidates can drop out (sometimes endorsing an ideological ally), players can withdraw from the Party tab, Declaration Night reveals results without spoiling the winner, second-round runoffs include a voter-flow Sankey, and results show per-candidate state/region highlights (best state/region, units won, closest win or miss and the closest/most one-sided unit).
- **Senate First Past the Post (United States):** the 50-state layer elects one Senator per state by FPTP (26 majority), separate from the 435-seat House; the same 50-state layer drives the presidential Electoral College.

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

`npm run verify` runs standalone Node verifiers for all bundled district maps (28 country verifiers covering all 29 maps, including the USA 435-district House and 50-state Senate layers), deterministic electoral/save/scope/USA Electoral College logic, French presidential regional projection checks, the shared presidential verifier (including USA House/state layer separation) and Chile's national-only presidential verifier. Frontend CI runs the same checks on pull requests.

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
