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

### Campaign Clarity (8.2 — `feature/clarity-8.2`)
- **Active forces strip:** compact visual chips on the campaign desk surfacing active national trends, qualitative party tailwind/headwind, approval/turnout drag, ongoing ideology drift, and clickable close battleground seat counts (no raw internal utility numbers).
- **Immediate decision & policy receipts:** dismissible 1-row receipt right after answering a decision or scheduling a policy showing factual standing, approval, drift, coalition, and opposition-pressure deltas; pre-decision direction hints removed from event choices.
- **Inspectable Polls & Blocs:** expandable party rows in the Polls sidebar (8-week SVG sparkline, top moving voter blocs, active status chips), inline player bloc deltas, salience priority pills revealed only on analysed blocs, and a direct policy shortcut from the Analyst report.
- **Party Hub health meters:** qualitative leadership security and coalition cohesion meters plus a clickable inline approval sparkline.

---

## Remaining roadmap

### 8.3 — Realism & electoral-system depth
- **Selective integration of `simulation/electoral-realism`:** evaluate and port vetted simulation/calibration mechanics with automated regression guards (impossible turnout, seat totals, broken transfers, extreme polling volatility).
- **High-ROI country depth upgrades:**
  - `district-two-round` mode (primarily so France's Assemblée nationale uses genuine two-round constituency elections rather than single-round FPTP).
  - Hungary constituency-vote compensation (replacing the current `mixed-member-pr` approximation).
  - Colombia Hare-quota and Argentina threshold-denominator formula fixes.
  - Australia House IRV and party-level sequential STV Senate model.
- **Counterfactual electoral systems (optional):** allow running alternative modes on existing country maps (e.g. UK regional PR) as clearly labelled what-if modes.

### 8.5 — Strategy
- Campaign targeting (regional/bloc focus).
- Party reputation and issue ownership across terms.
- Deeper governing consequences and coalition friction.

### Polish & engineering follow-ups
- **Persistent Declaration Night milestone log:** keep live Declaration Night milestones readable after counting settles (e.g. collapsible log in the results view/Seats tab and optionally archived on `ArchivedElection`) without needing to replay the reveal.
- **Component decomposition:** break up large view components (`AtlasMapStage.tsx`, `PresidentialResultsView.tsx`, `AtlasTabsContent.tsx`, `AtlasDetailPanel.tsx`, `PollingGraphModal.tsx`).
- **Testing & reproducibility:** deterministic RNG seeds for reproducible campaigns, desktop/mobile screenshot regression baselines, and multi-country multi-term QA sweeps.

### Explicitly out of scope for now
- Wholesale visual redesign away from the newspaper/broadcast identity.
- Detailed economic management or campaign-finance/fundraising simulators.
- Individual constituency candidates for every district.
- External-API AI-generated news.
- Multiplayer or framework migrations.
