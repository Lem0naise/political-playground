# 8.x Improvement Roadmap

This document tracks what shipped during the v8.1 UI polish and Political Legacy work (`feature/ui-polish`, combined with the `new-countries` depth and map updates) and what remains planned for subsequent releases.

## Shipped in v8.1

### UI polish & performance (8.1)
- **Campaign desk & flow cleanup:** clearer campaign status hierarchy, compact weekly bloc changes, always-visible expandable polling graphs (with taller desktop charts), reduced instructional copy (electoral-system explanations kept on `/methodology`), and replaced native confirmation dialogs.
- **Surrounding screens:** polished country/party setup and roster tools, coalition negotiation controls and majority-gap readouts, parliamentary/presidential results views, and dark/light theme parity (including Parliament, ideology, and voter-transfer charts).
- **Mobile & keyboard usability:** responsive desk/results/coalition layouts, pinch-to-zoom map handling, keyboard shortcuts (`Space`, `C`, number keys for event choices, Escape/focus restoration in dialogs).
- **Loading & polling performance:** Vite virtual-module per-country lazy map chunking (`vite.config.ts`), lazy-loaded heavy views/archive/export modules, district sampling/polling caches, bundle size budget (`npm run verify:bundle`), browser smoke suite (`npm run smoke:desk`), simulation harness (`npm run simulate:all`), and large-country profiler (`scripts/profile-large-country.mjs`). Polling stays on the main thread after benchmarking showed worker round-trip overhead (63–137 ms) outweighed benefits.

### Political Legacy (8.4)
- **Political history archive:** lazy-loaded `Timeline · Elections · Governments · Records · Evolution` view across terms, with SVG party lineage, save compatibility for older saves, and compact multi-term poll retention beyond the 5-term detailed window.
- **Post-election report & historical maps:** newspaper-style election report with swings, gains/losses, majority/coalition possibilities, closest contests, regional strengths, voter transfers, broken records, and presidential round/EV comparisons.
- **Local PNG export:** 1600×900 landscape and 1200×1200 square graphics, map/results layouts, light/dark themes, download, clipboard copy, and native share where supported.
- **Government archive & records:** cabinet compositions, parliamentary strength, formation/departure approval, approval sparklines, departure reasons, majority/minority/caretaker tags, save-local campaign records, and player career statistics.
- **Declaration Night milestones:** spoiler-free live milestones and settled records across Atlas, Presidential, and Briefing results views.

### Shipped in v9.1.1 (`feat/pres-election-districts`)
- **Presidential simulated voter districts:** presidential campaigns now run on the same individual district/state voter model as parliamentary district elections — voters are assigned to their state/region on the base map, vote under local context (regional shocks, event effects and campaign focus), and national totals, state/region breakdowns, US Electoral College votes, spread-rule thresholds and election-night maps all derive from those district tallies.
- **Presidential ground game & interactive maps:** state/region campaign focus works in presidential elections (Party tab selector, map focus action, active outline and clear control with nationwide opportunity cost), and presidential campaign/results maps support Winner / Party share / Lead colour modes, party picker, richer tooltips and state/region selection.

### Shipped in v9.1.0 (`release/v9.0.1`)
- **Week 0 opening election:** new parliamentary campaigns hold a real opening election on the launched roster immediately at start rather than a Week 2 pseudo-election, seating outright majorities on Week 1 or opening real-seat Opening parliament coalition talks (with a one-click Finish AI talks shortcut for AI-led negotiations) and labelling first-term baselines as the opening election.
- **Fundamentals & governing realism:** governing event choices and policy announcements apply immediate + decaying multi-week nudges to Economy, Services, and Security with symmetric real-world trade-offs, nudge coalition partner tension when cutting across cabinet lines, and display active drift arrows on the Party tab bars; sustained Boom/Strain threshold crossings emit macro wire headlines; strained fundamentals open Issue Ownership credibility gains for contrasting opposition parties; exogenous trend impacts are rebalanced, PM Governing Priority headroom is wider, and approval tracks bounded polling-collapse feedback.
- **No-confidence motions:** enabled opposition no-confidence votes whenever government approval drops below 36%, keeping pass odds honest against sitting majorities and surfacing exact percentage odds in the confirmation dialog.
- **Campaign desk & Results Atlas polish:** compact editorial Decision Card redesign, deduplicated active-forces disclosure, cleaner status strip, 4-tab Results Atlas with compact deduplicated Key seats and election-night seat brevity, and hidden Voter transfers during campaigns.
- **Unified typography & colour system:** consolidated the entire UI onto `Outfit` (tabular numerals) + `Newsreader` (editorial headlines), removed unused `Special Elite` and redundant monospace/inline-newspaper font overrides, snapped 82 scattered font sizes onto a 6-step `--text-*` scale, replaced loud masthead pills and rainbow ideology tags with calm editorial swatches/ink hierarchy, and aliased Atlas/Stage tokens to `--site-*`.

### Shipped in v9.0.0 (`release/v9.0.0`)
- **Campaign desk declutter & role-aware Party tab:** removed top voter-bloc delta rows and the post-decision receipt card in favour of a slim single-line Government strip visible on News and a collapsed 1-line forces disclosure, hid the top party summary on mobile `Polls & party` (and the top overview on mobile `Map`) so the national poll and map start immediately above the fold, made `PartyTabPanel` strictly role-aware (no government approval/seats/fundamentals/coalition in opposition, quiet-by-default leadership, hairline dividers), and suppressed misleading tailwinds on ~0%/nascent parties.
- **Interactive map ground game & Results Atlas fixes:** select/clear regional ground game directly from the campaign map with active-region outlines; fixed the mobile touch-tap ghost-click flicker on Results Atlas district detail sheets; widened the desktop Results rail (`~42vw`) on non-Map tabs so full standings tables fit without horizontal scrolling.
- **Dedicated election configuration step & custom regional party scopes:** clicking a country opens a focused Configure election screen before party/candidate selection so Parliamentary vs. Presidential and electoral modes are unmistakable on mobile and desktop, and `PartyEditor` adds a Ballot scope picker so players can create or edit nation/region-only parties (e.g. Scotland-only).
- **Political History overhaul:** added Parliament over time (`ParliamentHistory`), redesigned the newest-first Campaign Chronicle timeline with category filters and collapsible lineage, removed the per-ministry cabinet dump from `GovernmentTimeline`, and standardised archive timelines to newest first.

### Campaign Clarity, Engine Overhaul & Strategy (bundled into v9.0.0 from `feature/overhaul-of-engine`)
- **Active forces strip:** compact visual chips on the campaign desk surfacing active national trends, qualitative party tailwind/headwind, approval/turnout drag, ongoing ideology drift, and clickable close battleground seat counts (no raw internal utility numbers).
- **Immediate decision & policy receipts:** dismissible 1-row receipt right after answering a decision, scheduling a policy, or launching a campaign strategy showing factual standing, trust/U-turn, approval, drift, coalition, and opposition-pressure deltas; pre-decision direction hints removed from event choices.
- **Inspectable Polls & Blocs:** expandable party rows in the Polls sidebar (8-week SVG sparkline, top moving voter blocs, leader traits, active status & issue-ownership chips), inline player bloc deltas, salience priority pills revealed only on analysed blocs, and a direct policy shortcut from the Analyst report.
- **Party Hub health meters:** qualitative leadership security and coalition cohesion meters, clickable inline approval sparkline, and three compact glanceable Fundamentals bars (`Economy · Services · Security`).

### Engine Overhaul & Realism (8.3 — `feature/overhaul-of-engine`)
- **Individual district voters & regional channels (8.3a):** stratified largest-remainder `(district, bloc)` voter assignment, candidate-specific Rao–Blackwellized per-district tallies with empirical-Bayes prior blending and per-`(scope × region)` exact reconciliation, local district personality, correlated regional shocks, and localized regional effects from mayoral wins, stories, and campaign focus.
- **Realism mechanics & turnout calibration (8.3b):** persistent `Economy / Services / Security` fundamentals with extensible `FundamentalsModifiers`, 3-channel valence (`Momentum`, `Trust` with cross-term-safe U-turn penalties, `Record`), dynamic salience (`wₐ`), hybrid directional + proximity utility, bounded negative partisanship, correlated within-bloc draws, Wlezien thermostatic mood pull, chronic coalition incompatibility/low-approval stress, realistic `Country.participation` turnout baselines across regimes, and Turkey/Israel data fixes.

### Strategy & Governing Depth (8.5 — `feature/overhaul-of-engine`)
- **Campaign actions (8.5a):** Regional Focus ground game (ramping regional utility/turnout boost with national bandwidth trade-off), Agenda Setter (4-week salience push with qualitative fit & ownership indicators), Contrast / Attack campaigns (3-week rival offensive with backlash risk and rival counter-fire), and deterministic Leader Traits (`Campaigner`, `Technocrat`, `Populist`, `Statesman`, `Communicator`).
- **Governing depth & opposition leverage (8.5b):** Governing Priority stance (`Balanced · Economy · Services · Security`) wired to fundamentals trade-offs and coalition partner friction, durable cross-term Issue Ownership amplified by Agenda salience, AI PM priority adaptation, parliamentary Motion of No Confidence for opposition players when the government is vulnerable, and a collapsible persistent Declaration Night milestone log.

---

## Remaining roadmap

### Future electoral-system depth (optional)
- `district-two-round` mode (primarily so France's Assemblée nationale uses genuine two-round constituency elections rather than single-round FPTP).
- Hungary constituency-vote compensation (replacing the current `mixed-member-pr` approximation).
- Colombia Hare-quota and Argentina threshold-denominator formula fixes.
- Australia House IRV and party-level sequential STV Senate model.
- Counterfactual electoral systems (e.g. UK regional PR) as clearly labelled what-if modes.

### Engineering follow-ups
- **Component decomposition:** break up large view components (`AtlasMapStage.tsx`, `PresidentialResultsView.tsx`, `AtlasTabsContent.tsx`, `AtlasDetailPanel.tsx`, `PollingGraphModal.tsx`).
- **Testing & reproducibility:** deterministic RNG seeds for reproducible campaigns and desktop/mobile screenshot regression baselines.

### Explicitly out of scope for now
- Wholesale visual redesign away from the newspaper/broadcast identity.
- Detailed economic management or campaign-finance/fundraising simulators.
- Individual constituency candidates for every district.
- External-API AI-generated news.
- Multiplayer or framework migrations.
