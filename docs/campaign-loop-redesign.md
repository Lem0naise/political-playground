# Campaign Desk — redesign plan for the in-game campaign & news loop

**Status:** implemented in 5.8.0–5.9.1 and retained as the design rationale. `PollResults.tsx` was removed in 6.0.0; the campaign sidebar now uses `CampaignSidebarPolls.tsx`/`CampaignSidebarBlocs.tsx`.
**Scope:** `state.phase === 'campaign'` (`CampaignView.tsx`, `NewsFeed.tsx`, `EventModal.tsx`, `LocalElectionsPanel.tsx`, `CampaignDebugMenu.tsx`), aligning with `ResultsAtlas` (`src/app/atlas.css`) and the unified website shell (`src/app/site.css`, `docs/design-system.md`).

---

## 1. Concept: The Weekly Campaign Desk

Today the campaign screen splits into two mismatched halves: a dark `bg-slate-800` box with a tilted red `NEWS FEED` sticker holding a 3-column masonry wall of clashing full-bleed news cards (`src/components/NewsFeed.tsx`), and a sticky right sidebar wrapping dark-only `PollResults` inside a `.site-ink-plate` (`src/components/CampaignView.tsx`). The week's decision (`EventModal.tsx`) renders *below* the news wall, and the live district seat projection already computed every poll is completely hidden until election night.

**Recommended direction:** turn `phase === 'campaign'` into a calm, editorial **Campaign Desk** modeled directly on the **Results Atlas**:

- **Same paper-and-ink shell:** warm paper canvas (`--site-bg`), flat crisp surfaces (`--site-surface`), hairline rules (`--site-border`), `Outfit` with `tabular-nums`, and restrained crimson/ink accents. No tilted stickers, no dark dashboard box walls, and no `.site-ink-plate` except around legacy chart components that genuinely need dark backgrounds (`IdeologyScatterPlot`, `GovernmentTimeline`, etc.).
- **Three clear jobs, one quiet page:**
  1. **Context strip (top):** slim masthead bar combining campaign progress, current date, weeks to election, government/caretaker notice, and primary next-week CTA (`CONTINUE >` / `LAUNCH CAMPAIGN` / `FINAL POLLING`).
  2. **Editorial news desk (left rail / primary column):** the weekly edition as a **Lead Story** plus a scannable **Wire List** of compact rows. Playful newspaper personality survives through subtle masthead identity strips, serif/sans/mono typography hints, outlet colour ticks, and `BREAKING` badges — not neon box backgrounds.
  3. **Live projection stage (right stage, sticky on desktop):** the **Map & Standings** canvas — showing the projected district seat bar + interactive `AtlasMapStage` in district modes (or a clean **Parliament / National Polls** editorial stage in `national-pr` mode), with compact segmented tabs below (`Polls` | `Blocs` | `Party` | `Local`) so nothing is buried in a 1,500 px scrolling sidebar.

This mirrors Results Atlas's spatial grammar (paper rail + pale-blue map canvas + calm tabs) while keeping the global `SiteHeader`, `SiteFooter`, and weekly news loop distinct from election night's full-screen `100svh` Atlas.

---

## 2. Data reality check (do not invent state)

Verified directly against `src/contexts/GameContext.tsx`, `src/lib/reducerLogic.ts`, `src/lib/resultsAtlas.ts`, `src/types/game.ts`, and `src/data/districts.json`:

| Data available during `phase === 'campaign'` | Source | Desk use |
| --- | --- | --- |
| `districtResults` (`districts[]`, `groups[]`, `seatsByParty`, `totalSeats`) | `GameContext.tsx:362`, `reducerLogic.ts:583,1369` | **Already recomputed every poll.** Powers live `AtlasSeatBar`, `AtlasMapStage`, and projected winner/share/lead tooltips during the campaign. |
| `pollResults[]` with `change` (pp) & optional `seats` | `GameState` | Live standings bars, week-over-week national Δ pp, `ParliamentChart`. |
| `pollingHistory[]`, `governmentTenures[]`, `pastPollingTerms[]` | `GameState` | Existing `PollingGraphModal` entries (`Party polling`, `Parliament`, `Government history`). |
| `politicalNews[]` (max `MAX_FEED_ITEMS = 8`) with `id`, `text`, `priority`, `category`, `detail`, `dateline`, `paperName`, `paperKey`, `storyTitle`, `storyWeek`, `storyTotalWeeks`, `role` | `src/lib/newsroom.ts` | Lead story + ordered wire rows. Paper assignment is already stable per `id`. |
| `pendingPlayerEvent` & `pendingEventContext` (`storyTitle`, `paperName`, `headlines[]`) | `GameState` | Weekly decision card (promoted to top of the Edition rail or opened as a focused decision sheet — see §5). |
| `governmentApproval`, `previousApproval`, `governmentShockThisWeek`, `coalitionTension`, `confidenceSupport`, `incumbentGovernment` | `GameState` | Compact Government status strip + approval Δ. |
| `blocStats[]`, `unaffiliatedVoters`, `previousBlocStats`, `targetedBlocId`, `targetingWeeksActive` | `GameState` | `Blocs` tab + inline analyst intel bar. |
| `pendingPolicyId`, `policyCooldown`, `playerPartyPolitics.merger`, `snapElection`, `governmentCollapse` | `GameState` | `Party` tab actions + inline status notices + merger `Review offer` action. |
| `localElections` (`race`, `mayors`, `history`) | `GameState` | `Local` tab with active-race badge (or compact banner when a race needs input). |
| District geometry & modes: `UK` (650, `national-pr`/`district-fptp`, official), `SINGAPORE` (55, 5 groups, admin), `ISRAEL` (15, admin), `BELGIUM` (11, admin) | `src/data/districts.json` | Determines district projection map vs national-PR fallback. |

**Explicitly NOT in current state (do not fake):**

- **No `previousDistrictResults`:** cannot draw week-over-week seat-flip/swing maps or "gained/lost since last week" per constituency. Map colours show *current projected* Winner / Party share / Lead only.
- **No `squeeze` colour mode in shipped `resultsAtlas.ts`:** `docs/ostrakon-results-design.md` describes a prototype-only `squeeze` mode, but the actual shipped `AtlasColorMode` is `'winner' | 'share' | 'lead'`. Reuse those three exact modes.
- **No district-level polling history or news-to-district coordinates:** `NewsItem.dateline` is a text string (e.g. from `places.json`), not a `districtId`. So headlines must **not** pretend to pan to fake coordinates on the map (see §4.2 for honest interactions).
- **No invented turnout per district:** estimated turnout stays national (from `pollResults` / `countryData.pop`) and per-bloc (`blocStats`).

---

## 3. Headlines redesign: Lead Story + Wire List

Replace `.news-masonry` (`src/app/globals.css:114-136`) with a calm **Edition List** inside a single `.site-card` paper sheet, preserving `newsroom.buildWeeklyFeed` ordering and the `MAX_FEED_ITEMS = 8` cap.

### 3.1 Hierarchy & item anatomy

1. **Edition header (1 line):** `WEEKLY EDITION` eyebrow (or `PRE-CAMPAIGN` at week 0) · `{campaignDate}` · item count (`{n} stories`), subtle `2px` bottom `--site-masthead-rule`.
2. **Lead story (`politicalNews[0]`):** gets room to breathe like a front-page column — full-width accent rule on top (`3px`, outlet accent), outlet masthead in its `headerFont` (+ `uppercase` if applicable), `BREAKING` / category pill, larger serif/display headline (`1.12–1.25rem`, tight leading), optional `dateline` eyebrow, full `detail` deck line visible by default (no truncation), and if it is a developing story (`storyTitle`), a tiny quiet metadata line (`{storyTitle} · Pt {storyWeek}/{storyTotalWeeks}`).
3. **Wire rows (`politicalNews.slice(1)`):** vertical hairline-divided list (`border-t` using `--site-border`), dense and scannable:

```
▌ REUTERS · POLLING                                        [BREAKING]
  PM defends fiscal rules as polls tighten
  Y1 NOV W3 · National 34.2% (−0.8 pp) · Urban voters 41.0%      ▾
```

- **Left spine:** `3px` vertical colour bar using `style.accent` (desaturated slightly via CSS opacity `0.85` in light mode so neon tabloid reds/yellows feel like printed ink ticks, not highlighter strips).
- **Top meta line (`11px`):** outlet name in `style.headerFont` (honouring `style.uppercase`, tinted to a contrast-safe ink/accent tone) · middot · short category label (`Poll`, `Story`, `Local`, `Party`, `Government`, `Outcome`, `Wire`) · optional `BREAKING` pill (`priority === 'critical'`) or tiny `Dateline` tag.
- **Headline (`14–15px`):** `style.headlineFont` (keeping broadsheet Georgia serif vs tabloid condensed/sans vs wire Helvetica personality!), `font-weight: 650–700`, never all-caps shouting on wire rows (reserve uppercase for masthead name + `BREAKING` pill; optionally keep tabloid `style === 'tabloid'` in subtle small-caps/bold). Clamped to 2 lines by default unless expanded.
- **Secondary line (`12px`, `--site-ink-secondary`):** single-line truncated `detail` (when present) + `dateline` prefix.
- **Truncation & expansion:** rows with a `detail` longer than ~90 chars, a `storyTitle` arc, or `category === 'outcome'` render a lightweight chevron/toggle (`<button aria-expanded>`) that expands the row in place to reveal the full `detail` (and `storyWeek`/`storyTotalWeeks` tag). Default state: Lead expanded, wire rows collapsed to 1 headline + 1 compact detail line (maximum ~68 px height), so **all 8 items fit above or near the fold** on desktop.

### 3.2 How newspaper character survives without chaos

| Former card trait (`newsPaperStyles.ts`) | Restrained Campaign Desk translation |
| --- | --- |
| Full-bleed dark/blue/red card fills (`#052962`, `#0C0C0C`) | Replaced by unified paper ground (`--site-surface`); outlet brand moves to the **3 px spine** + small **masthead wordmark chip** (inverted `headerBg`/`headerFg` micro-tag for `fullHeader`/`topBar` papers like Guardian/CNN/BBC, plain serif/rule for broadsheets like NYT/Le Monde/WSJ, italic accent for wire like Reuters). |
| Varying `headlineFont` (Georgia, Arial Black, Helvetica) | Kept on Lead Story and wire headline text — immediately conveys broadsheet vs tabloid vs wire tone on uniform paper. |
| Varying `headerLayout` (`topBar`, `fullHeader`, `bottomBar`, `inline`) | Simplified into two restrained masthead treatments: **ink-chip** (`fullHeader`/`topBar`) vs **ruled text** (`inline`/`bottomBar`). Zero jumping heights or mismatched borders. |
| All-caps headlines | Applied only to masthead names and `BREAKING` badges (plus optional subtle `letter-spacing` on tabloid headlines); body headlines stay sentence case for fast scanning. |
| `isOutcome` left accent bar | Retained as a solid left rule + crisp `Outcome` category tag so player decision consequences stand out immediately. |

*Contrast safeguard:* check `style.accent` / `headerBg` when used as text on `--site-surface` (e.g. Reuters `#FF8000` or Guardian `#FFE500` fail WCAG AA on white). Render yellow/orange outlets inside their dark `headerBg`/`headerFg` micro-badge (e.g. Guardian `#052962` bg with `#FFE500` text) or fall back to `--site-ink-secondary` for plain text labels.

### 3.3 Merger `Review offer` handling

Today `NewsFeed.tsx:115-116` injects a plain `Review offer` button into whichever card matches `mergerOfferNewsId(offer)`. In the Campaign Desk:

- Give the matching wire row (or lead story) a crisp inline action footer: `[ Review merger offer → ]` styled as `.site-btn-action` (accent border), visually separated beneath the `detail` line.
- Keep the offer reachable even if the news item ages out: mirror the button in the **Party** tab (`CampaignView.tsx:246`) with a subtle dot badge on the tab when `merger?.stage === 'offered'`.

---

## 4. Persistent live map, seat bar & poll context

### 4.1 Two-mode Stage (district vs national-PR)

Because `districtResults` is already calculated every poll, the right column becomes a persistent **Projection Stage** styled with `.atlas` canvas tokens (`--canvas`, pale blue gradient + faint graticule in light mode; deep slate `#0e141b` in dark mode).

1. **District modes (`district-fptp` / `district-pr` with `districtResults`):**
   - **Header line inside stage:** `PROJECTED SEATS · {ELECTION_MODE_LABELS[mode]}` + subtle `Based on current poll` pill (so players never mistake a mid-campaign projection for final election results).
   - **`AtlasSeatBar` (reused directly)** showing projected seats per party + majority tick (`N of M seats for a majority`).
   - **Compact `AtlasMapStage` (`variant="preview"`):** reuses the existing pan/zoom/hover/tooltip/label engine and `buildAtlasModel(state)` with **Winner | Party share | Lead** chips (tucked neatly at top-left or in a thin control bar beneath the seat bar) and `Constituencies | Regions | Nations` detail toggle when `model.levels.length > 1`.
   - **Compact legend:** wrapped swatch/gradient strip docked below the map canvas (not the tall 296 px Atlas card) so every party label stays visible without covering the map or clipping in a horizontal scroller.
   - **Selected unit popover / compact drawer:** clicking a constituency/region opens a lightweight inline card directly inside the stage's bottom area (dismissible via `Esc` or `×`) reusing `DistrictDetailBody` / `AggregateDetailBody` copy ("Projected leader" instead of "wins the seat"). Search stays optional/compact behind a magnifying-glass toggle button to keep the stage calm.
   - **Expand action:** optional `Full map ↗` button opens the existing `AtlasResultsView`-style overlay sheet? *Defer to Phase 3* so we do not duplicate Atlas routes or build a second full-screen shell prematurely.
2. **National-PR mode (`national-pr`) or countries/saves missing `districtResults`:**
   - No fake map. Instead the stage hosts a **Chamber & Polling Overview** on the same paper/canvas surface:
     - `ParliamentChart` (hemicycle of current vote-share dots, 1 dot ≈ 1%, wrapped in a clean light-compatible container or minimal `.site-ink-plate`).
     - A crisp horizontal **Vote-share bar** (reusing `AtlasSeatBar`'s segmented style at 100% scale with a `50%` majority tick) labeled `Majority threshold: >50% of national vote`.
     - Compact summary stat row: Leader + share, Your party + Δ pp, Estimated turnout.
     - One-click `Polling graph` / `Ideology map` buttons.

### 4.2 Interaction between headlines, poll changes & map

Keep every interaction strictly honest to available data:

- **Live poll tick:** when `actions.nextPoll()` updates `pollResults` and `districtResults`, the map fills and `AtlasSeatBar` update smoothly (`transition: fill 220ms ease` unless `prefers-reduced-motion`). No distracting map flashing.
- **Polling headline click → Party share highlight:** when a headline is `category === 'polling'` and its `id` matches `polling-week:{week}:{candidateId}` or `polling-trend:{week}:{candidateId}` (`newsroom.ts:350,382`), a subtle `Show on map` micro-link switches the stage colour mode to **`Party share`** for that candidate. Zero new state required (an optional `subjectPartyId?: number` field can replace ID parsing later).
- **Hover / click a party in `Polls` tab → highlight party:** hovering or pressing a party row's small map-pin button switches the map to `Party share` for that party (or clears back to `Winner`), linking standings to geography.
- **No fake headline-to-city pins:** do not attempt fuzzy string matching on `dateline` to zoom the map.

### 4.3 Relationship to Results Atlas (avoiding duplication)

| Aspect | Campaign Desk (during campaign) | Results Atlas (terminal `results` phase) |
| --- | --- | --- |
| Frame | Inside `SiteHeader` + `SiteFooter` website shell | Full-screen `100svh` takeover (no global header) |
| Primary job | Read weekly news, make decisions, check live poll trajectory | Deep post-election exploration & coalition transition |
| Map role | Glanceable **Projection Stage** (`min-h-[340px]`, compact legend, optional search) | Full-viewport showcase with permanent search, highlights ("Worth a look"), `Places` directory |
| Headline copy | "Projected" / "If held today" | "Final" / "wins the seat" |
| Code reuse | Shared `buildAtlasModel`, `AtlasSeatBar`, `AtlasMapStage`, `AtlasDetailPanel` body helpers — **no forked SVG renderer** | Same components with `variant="atlas"` |

---

## 5. Integrating all campaign controls without clutter

Every control from current `CampaignView.tsx` has an exact, quiet home:

| Control / panel | New home in Campaign Desk | Notes |
| --- | --- | --- |
| Campaign progress bar, date pill, countdown | **Top Desk Strip** (sticky below `SiteHeader` on desktop, static on mobile? Keep single slim sticky bar ≤56 px height on desktop) | Single-row flexbox: `[Date pill] [Progress track] [Election in N weeks] [Primary CTA]`. |
| Primary next-week CTA (`LAUNCH CAMPAIGN`, `CONTINUE >`, `FINAL POLLING`) | **Right side of Top Desk Strip** (desktop) + pinned bottom action bar (mobile `<1024px`) | Always visible without scrolling past 8 headlines! Disabled/replaced with `Decision required ↓` jump button when `currentEvent` is pending. |
| Government collapse / Snap election notice | **Full-width slim banner** immediately beneath Top Desk Strip | Keeps `.site-notice-amber` styling; concise 1–2 lines. |
| Event deck error (`eventsError`) | **Inline `.site-notice-danger`** at top of News rail | Only rendered on error. |
| Weekly Event Decision (`EventModal.tsx`) | **Promoted to top of News rail** (above Lead Story) in a crisp framed **Decision Card** — paper surface, `2px` `--site-accent` top rule, masthead pill, compact `"The story so far"` collapsible block, clean choice rows (matching `.site-choice-card`), plus subtle dimmed opacity on stale wire rows underneath. | On mobile, automatically scrolled into view on new event. Fixes the buried-at-bottom UX without hiding the week's news behind an opaque backdrop. |
| Leader / Role / Approval / Gov seat or vote share / Shock / Coalition strain / Outside support | **Compact Status Strip** directly above the tabs in the Right Stage | One crisp row: role badge (`GOVERNMENT`/`OPPOSITION`/`CARETAKER`), `{leaderTitle}: {name} ({party})`, `Approval {n}% ▲▼`, `Gov seats/vote {x}%`. Secondary warnings (turmoil, strained partner, outside support) appear as a quiet 1-line note underneath only when active. |
| Poll numbers + Turnout + Graph links (`Polling graph`, `Parliament`, `History`) | **`Polls` tab** (default) under the map stage | Migrated to light paper tokens (tabular numerals, thin rounded bars, soft player row highlight + `You` badge, `GOV` pill). Graph links sit as quiet pill buttons at the bottom of the tab. |
| Voter Bloc Analysis + `ANALYSE` toggle + `YOUR ANALYSTS SAY` report | **`Blocs` tab** | Same light editorial card list style as `AtlasTabsContent`'s Blocs tab (adds the `+ Analyse` toggle and analyst progress/findings card). Keeps `View analysed bloc graph` link. |
| Player ideology (`OVERALL VIEW OF {PARTY}`) + `Announce a policy` + `Call snap election` + `Explore/Review merger` + cooldown/status notes | **`Party` tab** | Groups all player-party identity and strategic actions in one clear place. Shows a dot indicator if a merger offer is waiting or a policy is queued; `Call snap election` stays right next to `mandateWait` explanation. |
| `LocalElectionsPanel` | **`Local` tab** (hidden when `!state.localElections`) | Restyled from dark `campaign-board` into light paper card. Shows a small accent dot on the `Local` tab whenever `race` requires entry/tactic or `newResult` landed this week. |
| `CampaignDebugMenu` (`import.meta.env.DEV`) | **Footer utility disclosure** at the bottom of the News rail (`<details>` collapsed by default, `.site-ink-plate` kept for zero-churn or light border pill) | Keeps dev tools accessible without polluting player layout. |

*Note:* If the player wants to see policy/snap actions at a glance without switching tabs, optionally mirror a **1-line status cue** in the Status Strip (e.g. `Policy queued · Y1 NOV W4` or `Merger offer` clickable chip that switches to the `Party` tab or opens `MergerDialog`).

---

## 6. Responsive layouts & wireframes

### 6.1 Desktop (`≥ 1024px`) — News rail (`minmax(360px, 44%)`) + Projection Stage (`minmax(0, 56%)`) inside `.site-container-wide` (`max-width: 100rem`), with the Desk Strip sticky under `SiteHeader` (`top: 3.35rem`).

```
┌─ SiteHeader (sticky top:0, h:3.35rem) ─────────────────────────────────────────────────┐
│ [M] The Political Playground  |  UK · Y1 NOV W3 · Labour         [New campaign] [Light] │
├─ Desk Strip (sticky top:3.35rem) ───────────────────────────────────────────────────────┤
│ [Y1 NOV W3]  ████████████████░░░░░░░░░░░░  ELECTION IN 14 WKS        [  CONTINUE  ▸  ]  │
├─────────────────────────────────────────────────────────────────────────────────────────┤
│ (Optional amber notice: Snap election / Caretaker government)                           │
├─ News Rail (44%) ────────────────────┬─ Projection Stage (56%, sticky below strip) ────┤
│ [Pending Decision Card, if active]   │  PROJECTED SEATS · FPTP          (Current poll)  │
│  ┌─ 2px crimson rule ──────────────┐ │  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░  |  ────────     │
│  │ GUARDIAN · EXCLUSIVE            │ │  326 of 650 seats for a majority                 │
│  │ Headline of decision + choices  │ │ ┌──────────────────────────────────────────────┐ │
│  └─────────────────────────────────┘ │ │ [Winner] [Share] [Lead]  [Const|Reg|Nat] [+] │ │
│                                      │ │                                              │ │
│ WEEKLY EDITION      Y1 NOV W3 · 8    │ │              (pale-blue canvas)              │ │
│ ════════════════════════════════════ │ │                  ...map...                   │ │
│ ▌ THE TIMES              [BREAKING]  │ │                                              │ │
│   Lead story headline in crisp       │ │  Lab ■ Con ■ LD ■ SNP ■  0  +10  +20  +30+   │ │
│   editorial serif across two lines   │ └──────────────────────────────────────────────┘ │
│   Full factual deck line visible     │  GOV · PM Jane Doe (Lab) · Appr 48% ▼1.2 · 54%   │
│   Border Crisis · Pt 2/4             │  [Polls]   Blocs   Party (•)   Local             │
│ ──────────────────────────────────── │  ──────────────────────────────────────────────  │
│ ▌ REUTERS · POLL             [Map]   │  1  ● Labour  (GOV) (You)   38.2%  +0.6   291   │
│   PM's lead narrows after budget     │  2  ● Conservative          26.4%  −0.9   182   │
│   National 38.2% (+0.6 pp) · ...  ▾  │  3  ● Liberal Democrats     13.1%  +0.3    68   │
│ ──────────────────────────────────── │  ... (Est. turnout 64.1%)                        │
│ ▌ BBC NEWS · LOCAL                   │  [Polling graph] [Parliament] [PM history]       │
│   Manchester mayoral race opens      │                                                  │
│   Y1 NOV W3 · Vote: Y1 DEC W2     ▾  │                                                  │
│ ──────────────────────────────────── │                                                  │
│ (5 more compact wire rows...)        │                                                  │
│ [▸ Campaign debug] (DEV only)        │                                                  │
└──────────────────────────────────────┴──────────────────────────────────────────────────┘
```

*Tablet (`768–1023px`):* single column; Map Stage caps at `440px` above Tabs + Panel and News Rail follows in exact DOM order.

### 6.2 Mobile (`< 1024px`) — exact DOM order (no CSS `order` hacks)

Order: `SiteHeader` → compact Progress/Date strip → notice banner → **Decision Card** (when `currentEvent` exists) → **Projection Stage** (`320–380px` map or PR chart) → sticky **Status Strip + Tabs** (`top: 0`) → active Tab Panel → **Weekly Edition** → fixed bottom action bar (`56px + env(safe-area-inset-bottom)`). Desktop uses CSS Grid `grid-template-areas` (`'strip strip' 'notice notice' 'news stage'`) so Tab order stays natural everywhere.

```
┌─ SiteHeader ─────────────────────────┐
│ [M] Political Playground   [New] [☀] │
├─ Progress Strip ─────────────────────┤
│ ██████████░░░░░░  Y1 NOV W3 · 14 WKS │
├─ [Decision Card if pending] ─────────┤
├─ Projection Stage ───────────────────┤
│ ▓▓▓▓▓▓▓▓▓░░░░░░░░░░░  326/650 maj.   │
│ ┌──────────────────────────────────┐ │
│ │  ...map...  [Legend ▾]     [+−]  │ │
│ └──────────────────────────────────┘ │
│ GOV · Appr 48% ▼1.2 · Gov 54.0%      │
│ [Polls]  Blocs  Party(•)  Local      │
│ 1 ● Labour (You)      38.2%  291 st  │
│ 2 ● Conservative      26.4%  182 st  │
├─ Weekly Edition ─────────────────────┤
│ ▌ THE TIMES               [BREAKING] │
│   Lead headline + full deck line     │
│ ──────────────────────────────────── │
│ ▌ REUTERS · POLL                  ▾  │
│   Wire headline (clamped 2 lines)    │
├─ Fixed Bottom Bar ───────────────────┤
│ Y1 NOV W3 · 14 wks    [ CONTINUE ▸ ] │
└──────────────────────────────────────┘
```

---

## 7. Accessibility, motion & theming

- **Landmarks:** keep exactly one `<main>` (already in `src/pages/Home.tsx`). Update `AtlasMapStage.tsx` so its root element uses `<section>` (or an `as="section"` prop) to avoid nested `<main>` tags when mounted inside `CampaignView`.
- **Keyboard:**
  - Map keeps its single `tabIndex={0}` stop (arrow keys move selection, `+`/`−` zoom, `0` reset, `L` toggle labels, `Esc` close preview card).
  - Stage tabs use roving `tabIndex` + `ArrowLeft`/`ArrowRight`/`Home`/`End` matching `AtlasResultsView`.
  - Wire row expand buttons are real `<button aria-expanded>` controls; `Enter`/`Space` toggles detail.
  - Decision card choices are native `<button>` elements with clear `--site-focus` outlines and zero custom `div onClick` handlers.
- **Screen readers:** `role="status"` on snap/collapse notices, queued policy status, and merger status; `aria-live="polite"` on map selection announcements (already built into `AtlasMapStage`).
- **Dialogs & sheets:** `PolicyAnnouncementDialog`, `MergerDialog`, and `PollingGraphModal` remain existing modal overlays (`z-50`+); mobile unit detail card uses the existing bottom-sheet pattern (`max-height: 82svh`, backdrop, scroll lock, `Esc` to close, focus returns to map).
- **Reduced motion:** honour `@media (prefers-reduced-motion: reduce)` (`src/app/globals.css:138`) — disables bar width transitions, map zoom easing (`prefersReducedMotion()` in `AtlasMapStage.tsx`), and row expand animations.
- **Light & dark tokens:** define `.desk` styles in `src/app/campaign-desk.css` consuming `--site-*` tokens from `src/app/site.css` plus the map canvas variables shared with `src/app/atlas.css` (`--canvas`, `--canvas-grid`, `--paper-mix`, `--ink-ramp-end`). Never hardcode `bg-slate-800`, `text-white`, or `#121212` on Desk surfaces so both `data-theme="light"` and `data-theme="dark"` stay ≥ 4.5:1 AA.

---

## 8. State matrix

| State | Top Desk Strip | Decision Card | News Rail | Projection Stage | Tabs / Actions |
| --- | --- | --- | --- | --- | --- |
| **Week 0 (pre-launch)** (`currentPoll === 0`) | `PRE-CAMPAIGN` pill, progress 0%, **`LAUNCH CAMPAIGN`** CTA | Hidden | Opening/formation news if present, else quiet 1-line intro (`Ready to open the campaign`) | If `pollResults.length > 0`, show opening projection; else clean empty state placeholder (`Launch to see polling & map`) | Party actions hidden (`currentPoll === 0`); graph link enabled only if history exists |
| **Normal week** | Date pill, progress fill, `Election in N wks`, **`CONTINUE ▸`** | Hidden | Lead Story + up to 7 Wire Rows | Live `districtResults` map + seat bar (or `ParliamentChart` in PR) | `Polls` default; `Party`/`Local` show dot badge when actionable |
| **Pending event** (`pendingPlayerEvent`) | CTA becomes **`DECISION PENDING`** (scrolls to Decision Card) | **Shown at top** (paper-framed, outlet masthead, `The story so far`, choices) | Rendered below Decision Card at slightly softened contrast (`opacity: 0.78`) so player focuses on decision | Live map remains visible & interactive for checking polling impact | `Call snap election` and `Explore merger` disabled while deciding |
| **Final poll** (`currentPoll === electionWeek - 1`) | Progress near 100%, **`FINAL POLLING`** CTA (crimson `--site-accent`) | Hidden unless event queued | Normal edition | Live map/seat bar | All normal actions available |
| **Snap election** (`snapElection` set) | Countdown updates to `snapElection.electionWeek`; optional amber `SNAP` micro-pill | Same as above | Snap announcement surfaces as Lead Story (`critical`) | Same | `Local` race shows `Paused for the national election`; `Call snap election` disabled |
| **Government collapse** (`governmentCollapse` set) | Amber caretaker notice directly under strip | Same | Collapse announcement as Lead Story (`critical`) | Role badge reads `CARETAKER` (or `OPPOSITION` if non-gov); approval/gov share still shown if recorded | `isHead` is false → `Call snap election` hidden |
| **Coalition / formation** (`phase === 'coalition'` or `coalitionTension` during campaign) | Out of scope for full `CoalitionFormation.tsx` phase; **during campaign**, strained partners & outside support show in Status Strip | Coalition crisis events use the Decision Card with `The story so far` | Crisis headlines marked `Government` / `BREAKING` | Map seat bar shows total projected seats vs majority line | `Government history` link in `Polls` tab |

---

## 9. Concrete implementation plan

### 9.1 Files to reuse, modify, and add

| Action | File | Responsibility |
| --- | --- | --- |
| **Add** | `src/app/campaign-desk.css` | Scoped `.desk` layout grid, Desk Strip, Edition Lead + Wire rows, masthead micro-badges, compact stage legend, mobile bottom bar, light/dark token bindings. |
| **Add** | `src/components/desk/CampaignDeskBar.tsx` | Slim date/progress/countdown/CTA strip + mobile fixed footer bar variant. |
| **Add** | `src/components/desk/CampaignStage.tsx` | Right column container: District mode (`AtlasSeatBar` + compact `AtlasMapStage` + inline unit preview) vs National-PR fallback (`ParliamentChart` + vote-share bar + turnout stats). |
| **Add** | `src/components/desk/CampaignSidebarTabs.tsx` | Segmented `Polls` \| `Blocs` \| `Party` \| `Local` tabs with roving focus, tab badges, and light-themed panels. |
| **Add** | `src/components/desk/PartyTabPanel.tsx` | Moves `OVERALL VIEW OF {PARTY}` ideology descriptors, `Announce a policy`, `Call snap election`, `Explore/Review merger`, and cooldown/queued status out of `PollResults`. |
| **Modify** | `src/components/CampaignView.tsx` | Orchestrates `.desk` grid areas, Desk Bar, notices, Decision Card slot, `NewsFeed`, `CampaignStage`, `CampaignSidebarTabs`, modals (`PolicyAnnouncementDialog`, `MergerDialog`, `PollingGraphModal`), and DEV `CampaignDebugMenu` disclosure. |
| **Modify** | `src/components/NewsFeed.tsx` | Replaces `.news-masonry` cards with `LeadStory` + `WireRow` list using `newsPaperStyles.ts` typography/accent tokens, expandable `detail`, `Show on map` polling link, and clean `Review offer` button. Keeps same `onReviewMerger` prop plus optional `onHighlightParty?: (candidateId: number) => void`. |
| **Modify** | `src/components/EventModal.tsx` | Restyles as a paper-native **Decision Card** (2px accent rule, restrained outlet badge, collapsible `"The story so far"`, `.site-choice-card` buttons, optional qualitative axis-lean cue via `decisionCues.ts`) instead of loud full-bleed colored box. Keeps existing props. |
| **Modify** | `src/components/PollResults.tsx` | Supports a light-theme `variant="desk"` (or migrates bars/blocs directly to `--site-*` tokens) and extracts `Blocs` view / accepts `section?: 'polls' | 'blocs' | 'all'` so `BriefingResultsView` / callers aren't broken. |
| **Modify** | `src/components/LocalElectionsPanel.tsx` | Migrates off dark `campaign-board` / `slate-*` classes to `--site-*` tokens (removes need for `.site-ink-plate`). |
| **Modify** | `src/components/atlas/AtlasMapStage.tsx` | Adds optional `variant?: 'atlas' | 'desk'` (compact legend strip, optional search button, `<section>` instead of `<main>`, `projected` tooltip phrasing via prop/flag). Zero duplicated SVG logic. |
| **Modify** | `src/components/atlas/AtlasDetailPanel.tsx` | Extracts `DistrictDetailBody` / `AggregateDetailBody` (or accepts `tense?: 'final' | 'projected'`) for concise mid-campaign phrasing ("currently leads" vs "wins the seat"). |
| **Modify** | `src/app/globals.css` | Remove `.news-masonry` once `NewsFeed` migration completes (Phase 3 cleanup). |

*Prop / state changes:* **No `GameState` or `SAVE_VERSION` changes.** All desk UI state stays local to `CampaignView` (`activeTab`, `mapMode`, `mapDetail`, `mapPartyKey`, `selectedUnitId`, `expandedNewsIds`, `showLabels`).

### 9.2 Rollout phases

1. **Phase 1 — Editorial Desk Shell & Headlines List (highest impact, lowest risk):**
   - Add `campaign-desk.css` + `CampaignDeskBar.tsx`.
   - Rewrite `NewsFeed.tsx` to Lead Story + Wire List and restyle `EventModal.tsx` as paper Decision Card.
   - Move `CampaignDebugMenu` to collapsed bottom `<details>`.
   - Keep existing `PollResults` temporarily in a clean right-column tab before adding the map.
2. **Phase 2 — Live Projection Stage & Tabbed Sidebar:**
   - Add `variant="desk"` + `as="section"` to `AtlasMapStage.tsx`, build `CampaignStage.tsx` (with `national-pr` `ParliamentChart` fallback) and `CampaignSidebarTabs.tsx` / `PartyTabPanel.tsx`.
   - Migrate `PollResults.tsx` (`polls` & `blocs` sections) and `LocalElectionsPanel.tsx` to `--site-*` tokens, dropping `.site-ink-plate` wrappers inside `CampaignView`.
   - Wire `Show on map` links on polling headlines and party rows → `Party share` highlight.
3. **Phase 3 — Polish & Cleanup:**
   - Verify keyboard navigation, mobile bottom-sheet feel, dark mode contrast on every `newsPaperStyles.ts` outlet badge.
   - Remove unused `.news-masonry` CSS and update `docs/design-system.md` legacy list.
   - Optional follow-up: add `previousDistrictResults` only if players ask for week-over-week swing maps; consider a `Full map ↗` modal trigger.

### 9.3 Verification checklist

**Commands** (in `/home/indigo/Code/elections/playground`): `npm run typecheck` (`npm run lint`), `npm run validate:data`, `npm run build`.

**Manual test flows:**
- **UK (`district-fptp`):** week 0 pre-launch → Launch → check 650-seat map & `AtlasSeatBar` update each poll → switch `Winner` / `Party share` / `Lead` and `Constituencies` / `Regions` / `Nations` → click a constituency, close with `Esc` → click `Show on map` on a polling headline.
- **Singapore (`district-pr` / 55 areas, 5 regions) & Belgium (11 provinces):** verify `Detail` toggle hides when only 1 level exists (`Belgium`), PR seat allocations show accurately.
- **National-PR mode** (e.g. USA or UK set to `national-pr`): verify `ParliamentChart` + 50% vote-share bar fallback renders cleanly with zero empty map gap.
- **News & events:** verify Lead + up to 7 Wire rows render without horizontal overflow; expand/collapse detail; verify Guardian/Reuters/BBC/NYT/tabloid badges are readable in **both** light and dark modes; trigger a pending event (confirm Decision Card sits at top, CTA jumps to it, choice resolves smoothly); trigger a merger offer (confirm `Review offer` works from both wire row and `Party` tab).
- **Special states:** DEV debug menu → force snap election, drop approval `< 20%` (pressure news + caretaker/collapse banner), verify `LocalElectionsPanel` race entry & tactic flow inside `Local` tab.
- **Responsive & a11y:** test `1440×900`, `1024×768`, `768×1024`, `390×844` (mobile fixed bottom bar + safe-area padding + sticky tabs + map pan/zoom without page scroll hijack); verify Tab order, arrow keys on map/tabs, single `<main>` landmark, and `prefers-reduced-motion`.

---

## 10. Risks & trade-offs

| Risk | Trade-off / mitigation |
| --- | --- |
| **Losing playful newspaper charm** | Flattening the masonry cards could feel sterile if overdone. Mitigate by preserving distinct `headlineFont` voices, restrained colour spines, inverted micro-mastheads, and generous Lead Story typography. |
| **650 UK SVG paths mounted every poll** | Re-rendering 650 `<path>` elements on every tab switch or news expand could jank. Mitigate by keeping `AtlasShapes` `React.memo`'d (`AtlasMapStage.tsx:44`) and memoizing `buildAtlasModel(state)` strictly on `[state.country, state.districtResults, state.candidates, state.pollResults]` — not on `politicalNews` or UI tab state. |
| **Compact map feels cramped on 1024–1180 px laptops** | Give the stage `minmax(0, 1.15fr)` and cap news rail width at `~440–480 px`, keep legend as a slim 1-row bar on the canvas, and collapse map search into an icon button at desk widths. |
| **Decision Card shifting layout on arrival** | Inserting `EventModal` above the News rail pushes stories down — acceptable because the decision is the week's primary interruption, and we smoothly scroll to top when triggered. |
| **`newsPaperStyles.ts` low-contrast outlet colors** | Bright yellows/oranges (`#FFE500`, `#FF8000`) fail WCAG AA on `#fbfaf6`. Guard outlet labels with `contrastWithPaperText` (`src/lib/resultsAtlas.ts:321`) so text always stays ≥ 4.5:1. |
| **No district-level week-over-week delta yet** | Label the stage explicitly as *Projected standings (current poll)* and keep district swing maps out of scope until `previousDistrictResults` is deliberately added to `GameState`. |
