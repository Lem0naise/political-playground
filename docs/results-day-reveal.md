# Results Day Reveal — "Declaration Night" Design Proposal

**Status:** Implemented in 5.10.0 for the Results Atlas, extended in 5.11.0 for the presidential regional map, and updated in 6.0.0 for national-list PR (Netherlands) and state proportional (USA) results.
**Scope:** Arrival reveal on the Results Atlas (`src/components/AtlasResultsView.tsx`) and presidential results (`src/components/PresidentialResultsView.tsx`). Embedded `CampaignStage` (`variant="desk"`) stays untouched and static.

### Implemented decisions (5.10.0–6.0.0)

- **Pacing (Results Atlas):** 0.35s undeclared-paper beat, accelerating safe-seat avalanche, decelerating close-race finale, then a 380ms settle. UK 650 seats lands at ~6.75s and settles at ~7.14s; France 577 at ~6.26s; small chambers and PR region waves finish in ~3.1–3.5s including settle.
- **Presidential regional map (5.11.0):** France’s 24 regions over 577 paths reveal from widest vote lead to closest in ~3.0s plus a 380ms settle (about 3.4s total). The arrival reveal uses the default/active round (Second round when there is a runoff); First/Second round tabs never auto-replay, and Replay sits on the map card for the round currently being viewed. Undeclared regions leave the regional panel behind a quiet `Declaring regions…` placeholder and say `Awaiting declaration` on hover; clicking a region or choosing it in the region selector reveals just that region and opens its panel. On phones/tablets the map card moves above the long results table so the reveal is visible on arrival.
- **Worth a look:** held until settled with a quiet `Revealing notable races…` placeholder so the closest race is never spoiled.
- **Inspecting an undeclared seat:** clicking, searching or arrow-selecting it reveals just that seat and opens its card; the rest of the declaration continues. Tooltips say `Awaiting declaration` and reveal no result. In district-PR countries a region’s seats are still counted when that region’s wave lands.
- **Replay:** quiet `Replay declaration` control in the Map tab only, never in the header or other tabs. Hidden under reduced motion.
- **Skip:** header `Skip` button and `Esc` (after closing any open search, legend or detail card). Switching tab, changing detail level, highlighting a party or using the primary action also settles cleanly; hiding the tab settles immediately.
- **Session guard:** the settled election fingerprint is stored in `sessionStorage`; reloads, returning from coalition talks and remounts after settlement land on the final map.
- **Accessibility (Results Atlas):** reduced motion skips the reveal and hides Replay; three `aria-live` milestones (start, majority reached, final result); the live seat bar exposes declared-seat totals; focus moves to the map if Skip disappears while focused.
- **Accessibility (Presidential):** the same reduced-motion, Skip/Esc, hidden-tab auto-settle, session guard and focus-return rules apply; `aria-live` announces start and settlement only, and keyboard focus on the region selector or Skip is preserved. Replay focuses Skip; when Skip disappears under focus, focus returns to Replay.
- **National-list PR (6.0.0):** the Netherlands reveals its 20 kieskringen by local margin while the footer counts kieskringen rather than seats; the nationwide 150-seat D’Hondt allocation lands in the final wave. USA state delegations reveal state by state, with each state’s full delegation declared in its wave.
- **Implementation:** Atlas reveal plan and timing in `src/lib/atlasReveal.ts`; rAF CSS-class scheduler, on-demand reveal and finale pulse in `src/components/atlas/AtlasMapStage.tsx`; live seat bar in `src/components/atlas/AtlasSeatBar.tsx`; ephemeral state, live counter/footer, replay, skip and session guard in `src/components/AtlasResultsView.tsx`; undeclared/declare/pulse tokens and motion in `src/app/atlas.css`. Presidential region plan/fingerprint in `src/lib/presidentialReveal.ts`; state, scheduler, controls, panel placeholder and accessible announcements in `src/components/PresidentialResultsView.tsx`; regional undeclared/declare/pulse styling and mobile ordering in `src/app/presidential.css`. No `GameState` or save-schema changes.

---

## 1. Concept & Creative Rationale: *Declaration Night*

Results Atlas uses an editorial, paper-first language (`--paper` `#f7f6f2` / `#12171e`, Outfit tabular numerals, quiet hairlines, pale cartographic canvas — see `docs/ostrakon-results-design.md`). Dropping 650 fully painted seats onto the screen on frame 1 flattens the climax of an entire campaign.

**Honesty about the simulation:** `state.districtResults` is computed atomically at the final poll (`src/types/districts.ts`). There is no live ballot-counting feed or staggered counting clock. The sequence is strictly a **presentation layer over final results**, so copy uses **"declared"** / **"Declaration Night"** — never fake timestamps ("03:14 BST") or pretend real-time projections. Ordering safe-to-close is immediately legible because real election nights declare uncontested strongholds first and nail-biters last.

**On arrival:** The frame itself is immediately solid — country title, election mode/date, tabs, legend, and map silhouette are already mounted at 100% opacity. Every unit starts as calm, blank **undeclared paper** (`--paper-2` with faint seams). After a brief 350 ms suspense beat, constituencies begin filling in from safest margin to closest, accelerating across the safe-seat avalanche and slowing into a dramatic final stretch where the decisive seat count ticks toward the majority line.

---

## 2. Concepts Considered

| Concept | How it works & what drives it | Pros | Trade-offs |
| --- | --- | --- | --- |
| **A. Safe-Seat Avalanche (margin desc)** | Sort by `unit.lead` descending (`AtlasDistrictUnit.lead`); unopposed and runaway seats land first, photo-finish marginals last. | Matches user's ask; builds genuine suspense to the closest race; data already exists on every district; works identically in FPTP and `lead` mode. | Single-colour blobs can dominate the opening second if one party holds all safest seats (mitigated by fast mid-section acceleration). |
| **B. Regional Wave Rollout** | Group by `region` (UK 12, France 24, Singapore 5); declare regions sequentially in centroid or size order, seats filling inside each wave. | Very readable geographically; feels like regional TV desks reporting in. | Fails to build margin tension; Belgium (11) and Israel (15) have 0 regions; France's 24 regions feel fragmented. |
| **C. Hybrid Safe-First + Close Finale** ⭐ | **Recommended.** Phase 1: fast accelerating margin-desc avalanche (top ~90% of seats). Phase 2: brief deceleration into the closest ~10% of seats so photo-finishes land individually. PR countries declare by **group** (region) instead of individual planning area. | Best dramatic arc *and* matches user intent; guarantees no monotone slog in UK 650; naturally shows "who won the decisive marginals" at the end; unifies FPTP and district-PR cleanly. | Slightly more scheduler logic (3-segment easing curve vs linear interval) — ~25 lines of code. |
| **D. Broadcast Call-Card Spotlight** | One floating card pops per seat ("HENDON — LAB GAIN"), flashing and highlighting the polygon as it declares. | Theatrical TV-studio vibe. | Clashes with Atlas's quiet editorial tone; obscures the map on mobile (`52svh`); 650 cards in 7 s is unreadable strobe noise; risks motion discomfort. |

**Recommendation: Concept C (Hybrid Safe-First + Close Finale).** It honours the user's highest-margin order while fixing the two weaknesses of a naive linear margin sort: (1) safe seats shouldn't drag out, and (2) district-PR units (`groupSeats`) shouldn't trickle out falsely as independent FPTP seats.

---

## 3. Recommended Timeline & Pacing

Target: **dramatic, never tedious**. Nobody should wait 30 seconds to click *Form Coalition Government*. Every chamber finishes under **8 seconds** (and players can skip instantly at any moment).

### 3.1 Exact Pacing by Country (`src/data/districts.json`)

| Country | Units | Unit declared | Suspense beat | Main avalanche | Close finale | Total | Peak rate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **UK** | 650 | Constituency | 0.35 s | 4.3 s (590 seats, ease-in-out batches of 8–22) | 2.1 s (final 60 closest seats, 2–3/tick → 1/tick) | **~6.8 s** | ~180 seats/s |
| **France** | 577 | Constituency | 0.35 s | 3.9 s (522 seats, batches of 7–18) | 2.0 s (final 55 closest seats) | **~6.3 s** | ~165 seats/s |
| **Singapore** | 55 (5 regions, PR) | **Group/region** (5 waves) | 0.35 s | — | 5 × 0.55 s region drops (lead desc) | **~3.1 s** | 1 region / 550 ms |
| **Israel** | 15 (nationwide list, PR) | District local lead; national allocation last | 0.35 s | — | 15 × 0.20 s (lead desc), then nationwide 120-seat allocation | **~3.4 s** | 5 districts/s |
| **Belgium** | 11 (11 groups, PR) | Province/group | 0.35 s | — | 11 × 0.25 s (lead desc) | **~3.1 s** | 4 provinces/s |

*Why group Singapore's 55 planning areas into 5 drops?* In `resultsAtlas.ts`, every planning area inside a Singapore PR region shares its group's `winnerId` and `groupSeats`. Declaring them one by one implies 55 separate FPTP counts; declaring all member polygons of a region together with a 550 ms beat is both faster and honest about district-PR.

### 3.2 Sample Timeline — UK 650 Seats (~6.8 s)

```text
0.00s – 0.35s  Beat      All 650 paths sit on blank undeclared paper. Header shows
                         "0 of 650 declared". Majority tick at 50% is visible.
0.35s – 1.35s  Opening   Safest 80 seats (+35 to +55 pt landslides) land steadily
                         (~80/s, batches of 4–5). First seat gets a subtle ring flash.
1.35s – 4.65s  Avalanche Next 510 seats accelerate smoothly to ~180/s then ease back
                         (batches of 8–22 per 50 ms frame window). Seat bar grows live;
                         player sees the race cross 200, 300, approaching 326.
                         *Majority moment*: when a party crosses 326, one brief soft
                         pulse highlights the 50% tick and status copy updates once.
4.65s – 6.75s  Finale    Final 60 seats (<~5 pt marginals) decelerate to 30–140 ms per
                         seat. Very last seat (closest race) lands alone at 6.75s with
                         a crisp 400 ms ink ring pulse (no camera hijack).
6.75s – 7.10s  Settle    All transitions clear; status snaps to final copy, "Replay
                         declaration" link appears, "Skip" disappears.
```

**Small chambers (Belgium 11 / Israel 15 / Singapore 5 regions):** Uniform short deceleration curve (`delay = base + i * step`, slowing gently over the last 3 units) so every single province/region is legible. Total runtime stays **3.1–3.4 s**.

### 3.3 Ordering & Tie-Breakers

Precomputed once from `model`:
1. Filter to `unit.hasResult === true` (missing-result units immediately stay hatched; never queued).
2. Primary sort: `b.lead - a.lead` (widest margin first, closest last).
3. Tie-breaker 1: `b.weight - a.weight` (larger electorate declares first).
4. Tie-breaker 2: `a.name.localeCompare(b.name)` (deterministic across reloads and replays).
5. **District-PR (`!model.isFptp`):** sort **groups** (`model.regions` if `levels.includes('region')`, else `model.districts`) by summed vote lead descending, tie-break `totalSeats` desc then `name`. All member district paths of a group share one reveal timestamp.

### 3.4 Seat Bar, Header & Footer Copy

- **Seat bar:** Yes — count up live during reveal. Uncalled seats render as an undeclared muted remainder track (`--paper-2`), so the bar stays full-width and the **50% majority tick** never shifts. Segment widths reflect `declaredSeats[party] / totalSeats`. Only update the seat bar at **~10–12 Hz** (every 85–100 ms), not per SVG frame, to keep header text readable and React renders minimal.
- **Header meta / counter (during reveal):** `{modeLabel} · {date}` plus an inline tabular chip: **`{declared} of {total} declared`** and a compact **`Skip`** button right beside it.
- **Footer status (during reveal):**
  - Before any party hits majority: `Declaring results · {declared} of {total} seats in`
  - Once a party hits majority mid-reveal: `{Party} crosses {majoritySeats} seats · declaring remaining seats`
  - After completion (existing copy): `{Party} has a majority · {seats} of {total} seats` / `No party has a majority · coalition talks needed` / `Coalition formed · ...`
  - **Primary CTA stays enabled during reveal** so players who want to jump straight to coalition talks or next term are never blocked. Clicking it simply exits immediately.
- **First/last seat moments:** No forced auto-zoom (camera hijacking disorients users and fights panning). The first declared unit flashes briefly; the final unit (closest race) receives a 400 ms expanding ink stroke ring and a subtle status hint (`Final seat declared: {name} (+{lead} pts)` for 2.5 s, or until dismissed).
- **Ending:** When finished, `isRevealing` flips to `false`, the `Skip` button swaps cleanly to a quiet **`Replay`** text action in the Map tab (and small icon button beside the meta line, never competing with the primary CTA).

---

## 4. Visual & Motion Spec

### 4.1 Undeclared vs Declared States

| State | Light theme | Dark theme | Treatment |
| --- | --- | --- | --- |
| **Undeclared (awaiting)** | `#eae7e0` (`--paper-2` slightly cooler), seam `rgba(28,32,37,0.10)` | `#18202a`, seam `rgba(226,234,244,0.08)` | Quiet flat paper fill; no hatch (hatch stays reserved for *No result* / *Not on ballot*). |
| **Just declared (0–320 ms)** | Final computed `fill` | Final computed `fill` | `fill` cross-fades via existing `0.18s ease`; subtle bright seam flash (`0.9px`, `rgba(255,255,255,0.9)` light / `rgba(248,250,252,0.7)` dark) fades back to normal `--seam`. |
| **Declared (settled)** | Standard `fillForUnit(...)` | Standard `fillForUnit(...)` | Exact current styling — zero visual difference once done. |
| **Final seat accent** | `--sel-stroke` (`#14181c`) | `--sel-stroke` (`#f8fafc`) | One transient `<path class="atlas-reveal-pulse">` in overlay layer fading opacity `0.95 → 0` over 450 ms (no `transform` scale blur on complex polygons, no `filter: drop-shadow`). |
| **No result** | `url(#atlas-hatch)` | `url(#atlas-hatch)` | Always hatched from frame 0; never queued. |

**Contrast check:** Undeclared paper sits visibly distinct from the pale blue `--canvas` (`#d8e4e8` light / `#0e141b` dark) so the country silhouette reads cleanly from frame 0, while leaving unmistakable contrast against every party colour — including pale 50%-tint marginal seats.

### 4.2 Map Layers & Z-Index

Existing stacking in `AtlasMapStage.tsx` / `atlas.css` stays intact:
1. `.atlas-canvas-bg` (`z-index: 0`)
2. `.atlas-shapes` (`z-index: 1`) — base polygons toggled via `.is-undeclared` / `.is-just-declared`
3. `.atlas-highlight-layer` (`z-index: 1`, later in SVG) — party-seat highlight stays clipped to declared seats during reveal
4. `.atlas-overlay` — selection halo/outline + **new** transient `.atlas-reveal-pulse` path for the current finale / last seat
5. `.atlas-hoverline` — hover outline above shapes
6. `.atlas-labels` (`z-index: 5`), `.atlas-attribution` (`8`), `.atlas-controls` (`18`), `.atlas-legend` (`20`), `.atlas-highlight-bar` (`24`), `.atlas-search` (`26`, dropdown `30`), `.atlas-tooltip` (`42`), mobile backdrop (`55`), mobile sheet (`60`)

### 4.3 Live Call Ticker? — **No**

Skip a scrolling ticker / toast feed. On a 6.8 s UK count, seats land at up to 180/s — a ticker becomes unreadable noise, fights the floating Legend/Search cards on desktop, and crowds the `52svh` map on mobile. A single compact tabular counter (`341 / 650 declared`) + the growing seat bar + the map itself deliver broadcast drama without clutter.

### 4.4 Detail Levels, Tabs & Spoiler Policy

- **Detail levels (`region` / `nation`):** Safe to switch during reveal. In `region` or `nation` view, an aggregate unit appears **undeclared** until ≥1 member is declared, or fills as soon as its first member lands; simpler and cleaner: **switching detail mid-reveal immediately completes the reveal** (same as skipping) OR uses a derived tint proportional to declared members. **Opinionated recommendation:** keep it simple — **switching detail, opening Results/Blocs/Places, or selecting an unrevealed unit from search stays legal and does NOT crash or leak bugs:**
  - *Hover / click on an undeclared seat:* tooltip says `{name} · Awaiting declaration`; clicking it **either** skips to final and opens its card, or reveals that single seat on demand? **Recommendation:** keep it honest and spoiler-free — hovering shows `Awaiting declaration`, clicking opens the card (revealing its result cleanly so inspection always works) without forcing the whole map to finish.
  - *Switching to `Results`, `Coalition`, `Blocs`, or `Places` tab:* **auto-completes the reveal** silently. Trying to hide/mask `ParliamentChart`, `VoterFlowSankey`, `standings`, and `Places` filter across 4 tabs adds massive brittle state for minimal gain. A player clicking *Results* explicitly wants final numbers right now; completing the reveal prevents awkward mismatches where the table says 411 while the map says 203.
  - *Footer & seat bar:* Counting up live avoids spoiling the headline winner during the 6.8 s `Map` tab arrival. The `Worth a look` section in the Map tab shows a subtle `"Revealing notable races…"` placeholder line (preserving approximate height or fading in on settle) so `Closest race: Hendon` doesn't spoil the final seat before it drops.

---

## 5. Technical Approach (Zero Per-Tick React Churn)

### 5.1 State Ownership & Backwards Compatibility

- **No `GameState` or save-schema changes.** All reveal state is ephemeral UI state owned by `AtlasResultsView`.
- **Backwards-compatible optional props** (critical because `src/components/desk/CampaignStage.tsx` reuses both `AtlasSeatBar` and `AtlasMapStage` with `variant="desk"`):
  - `AtlasSeatBar`: optional `declaredCounts?: Record<string, number>` and `declaredTotal?: number` (when omitted, renders exact final `model.seatParties` as today).
  - `AtlasMapStage`: optional `revealQueue?: AtlasRevealStep[]` (or `revealState` object `{ active: boolean; token: number; onProgress; onComplete }`) plus `skipRevealToken?: number`. When omitted, zero reveal classes/listeners attach.

### 5.2 Fast DOM Scheduler for 650 SVG Paths

Do **not** store `Set<string>` of 650 revealed IDs in React state and re-render `<AtlasShapes />` every frame — React reconciling 650 SVG paths × 60 fps creates unnecessary jank on mobile Safari.

Instead:
1. **Precompute `revealQueue`** via `useMemo(() => buildRevealQueue(model), [model])`:
   - Array of `{ id: string; memberIds: string[]; delayMs: number; seatDelta: Record<string, number> }` with cumulative `atMs` timestamps computed from the 3-segment easing curve.
2. **Initial DOM mark before paint:** While `revealActive` is true, `AtlasMapStage` adds `.is-revealing` on `<svg>` and writes `data-undeclared="1"` (or CSS class `is-undeclared`) onto every queued `<path data-id="...">` using a cached `Map<string, SVGPathElement[]>` built once on mount/model change.
3. **Single `requestAnimationFrame` loop:**
   - Advances cursor `idx` through `revealQueue` where `elapsed >= step.atMs`.
   - For each newly declared path: removes `is-undeclared` and adds `is-just-declared` (with a tiny ring-buffer or `setTimeout` cleanup / CSS `@keyframes` so the flash runs natively on the compositor without a JS per-path timer).
   - Accumulates `declaredSeats` / `declaredCount` in refs.
   - Calls `onProgress(declaredSeatsSnapshot, declaredCount)` **throttled to ~90 ms** (so `AtlasSeatBar` + counter re-render ~70 times total across a 6.8 s count, never 400 times).
   - On the finale last step, updates `.atlas-reveal-pulse`'s `d` attribute directly on the DOM ref.
4. **Skip / Finish:** Clears the rAF, removes `.is-revealing` and all `.is-undeclared` attributes in one tight loop (< 1 ms for 650 nodes), calls `onComplete()` once.
5. **CSS override (zero JS fill recomputation):**
   ```css
   .atlas-map-svg.is-revealing .atlas-shape.is-undeclared {
     fill: var(--undeclared-fill);
     stroke: var(--undeclared-seam);
   }
   ```
   Because `AtlasShapes` already renders every path's final `fill={fillForUnit(...)}` attribute, **mode switches (`winner` ↔ `share` ↔ `lead`) and light/dark theme toggles work automatically** while undeclared shapes simply remain overridden by CSS!
   Note: use `--undeclared-fill` (`#eae7e0` light / `#18202a` dark) and `--undeclared-seam`. Avoid expensive SVG `<filter>` blurs, `drop-shadow`, or `scale()` transforms on 650 paths.

### 5.3 Detecting New Election vs Reload / Coalition Return

Compute a deterministic election fingerprint (no `GameState` change):
```ts
const electionKey = [
  state.country,
  state.campaignTerm ?? 1,
  state.completedCampaignWeeks ?? 0,
  state.currentPoll,
  model.mode,
  model.totalSeats,
  model.seatParties.map(p => `${p.key}:${p.seats}`).join(','),
].join('|');
```
Store seen keys in `sessionStorage` under `'atlas-revealed-elections'` (JSON array capped at 20, wrapped in `try/catch` for restricted storage):
- **Fresh election arrival** (key absent, `!prefersReducedMotion()`, `!coalitionComplete`): auto-play reveal once, then mark `electionKey` seen (mark *on start* or *on complete/skip* — mark **on complete/skip** so an accidental tab switch doesn't burn it, or **on start** so reload mid-reveal doesn't annoyingly restart; **recommendation:** mark seen on **complete/skip**, and if `document.visibilityState === 'hidden'` auto-complete).
- **Reload / returning from Coalition formation:** key is already seen *or* `state.coalitionState?.negotiationPhase === 'complete'` → render final state immediately.
- **Replay affordance:** Clicking **`Replay`** increments a `replayToken` ref/state, resets the reveal queue regardless of `sessionStorage`, ensures `tab === 'map'`, clears `selectedId`, and runs the sequence cleanly from blank paper.

---

## 6. Accessibility

- **`prefers-reduced-motion: reduce`:** Checked via `window.matchMedia` before starting the scheduler. Skips animation completely and mounts in the final settled state with `Replay` hidden (or available as an instant jump? Best: simply hide the reveal animation and show a subtle static final state; CSS `@media (prefers-reduced-motion: reduce)` already sets transitions to `0.01ms` in `atlas.css`).
- **Skip controls:**
  - Visible **`Skip`** button next to the `{declared} of {total} declared` counter (≥ 32 px tap target on desktop, ≥ 36 px mobile).
  - Pressing `Escape` while revealing (when search/legend/detail aren't open) skips the reveal; do **not** hijack `Enter` globally because focused buttons/links use `Enter`.
- **Focus management:** Never steal focus on arrival or mid-reveal. If the player presses `Skip`, keep focus on the map SVG or header button (never dump focus to `<body>`).
- **`aria-live="polite"` cadence:** **Never** announce 650 individual seats. Announce at most **3–4 milestones** through the existing live region in `AtlasMapStage`:
  1. Start: `"Declaring results for {countryTitle}, {totalSeats} {unitMany}."`
  2. Majority (once, if applicable): `"{Party} reaches {majoritySeats} seats, securing a majority."`
  3. Complete / Skipped: `"All {totalSeats} {unitMany} declared. {Final summary sentence}."`
- **Screen-reader seat bar:** During reveal, set `AtlasSeatBar`'s `aria-label` to `"Declaring results: {declared} of {totalSeats} seats declared."` (or keep it updating only at start/complete to avoid AT chatter), switching to the full party breakdown once complete.
- **Keyboard map use:** Arrow keys, `+`/`-`, `0`, `L` continue to work during and after reveal. Selecting a seat via arrow keys reveals that seat's card cleanly.

---

## 7. Edge Cases

| Case | Behaviour |
| --- | --- |
| **Snap election** (`state.snapElection`) | Plays identically; `Snap election` badge stays visible in the header from frame 0. |
| **Coalition formed / returning to Atlas** (`state.coalitionState?.negotiationPhase === 'complete'`) | Never auto-plays reveal; opens directly in settled final state showing the formed coalition. `Replay` remains available if desired. |
| **No results** (`!model \|\| !state.pollResults.length`) | Existing empty-state fallback renders; reveal never initializes. |
| **District-PR** (Singapore 55/5 regions, Belgium 11) and **National-list PR** (Netherlands 20 kieskringen, Israel 15 districts) | District-PR queues by **group** so all polygons in a PR region flip simultaneously; national-list countries flip districts by local vote lead and declare the nationwide seat allocation in the final wave. Neither pretends map polygons elect separate FPTP seats. |
| **Presidential regional map** (`PresidentialResultsView.tsx`) | Implemented in 5.11.0: 24 regions over 577 paths reveal by vote lead descending in ~3.0s (plus 0.38s settle) on the active round. Switching round tabs stays settled; Replay re-runs the viewed round. Clicking/selecting an undeclared region reveals just that region and its panel. On phones/tablets the map card sits above the results table. |
| **User switches tab mid-reveal** | Auto-completes reveal silently so `Results`, `Coalition`, `Blocs`, and `Places` always show consistent final data. |
| **Browser reload on results screen** | If `electionKey` is already in `sessionStorage`, lands immediately on settled map. No flicker. |
| **Browser tab hidden** (`visibilitychange`) | Immediately completes the reveal (avoids stalled timers resuming half-done minutes later). |
| **User switches colour mode (`share` / `lead`) mid-reveal** | Seamless — CSS `.is-undeclared` overrides `fill`, while underlying `<path fill>` updates normally via `AtlasShapes`. |
| **User switches detail level (`region` / `nation`) mid-reveal** | Auto-completes reveal cleanly before switching view. |
| **User clicks/hovers undeclared unit** | Tooltip shows `Awaiting declaration`. Clicking reveals that unit and opens its card without cancelling the rest of the sequence. |
| **Mobile (`< 1024 px`)** | Same rAF loop + CSS class toggle keeps 60 fps on phones. Counter + `Skip` fit inside the compact header without wrapping the title onto 3 lines. Header is sticky-free above the `52svh` map, so both seat bar and map are visible together on launch (at ~844 px viewport height). |

---

## 8. Phased Implementation Plan & Open Questions

### Phase 1 — Smallest Shippable Reveal (MVP)
- Add `buildRevealQueue(model)` and `electionFingerprint(state, model)` helpers in `src/lib/resultsAtlas.ts` (or a small `src/lib/atlasReveal.ts`).
- Add optional `reveal` props + DOM-ref rAF scheduler + `.is-undeclared` CSS override to `AtlasMapStage.tsx` / `atlas.css` (light + dark tokens).
- Wire ephemeral `revealPhase` + `Skip` + `declared` counter + `sessionStorage` guard in `AtlasResultsView.tsx`.
- Wire optional live `declaredCounts` / `declaredTotal` into `AtlasSeatBar.tsx`.
- Handle `prefers-reduced-motion`, `visibilitychange`, tab switch auto-complete, `Esc` skip, and 3-milestone `aria-live` announcements.

### Phase 2 — Polish & Drama
- Add **Replay** button (Map tab + compact header link once settled).
- Add transient `.atlas-reveal-pulse` SVG ring on the first seat, majority crossing tick pulse, and closest-race final seat.
- Soft fade-in for `Worth a look` highlights once declaration finishes (preventing early closest-race spoilers).
- Clicking an individual undeclared unit reveals just that unit immediately while opening its detail card.

### Phase 3 — Presidential Follow-On (Implemented in 5.11.0)
- `src/lib/presidentialReveal.ts` builds the 24-region vote-lead order and browser-session fingerprint, calibrated to ~3.0s plus a 380ms settle.
- `PresidentialResultsView.tsx` reveals the active/default round, holds back the region panel until a region is declared or selected, reveals one region on demand, keeps round tabs settled, offers Replay on the map card, and announces start/completion.
- `presidential.css` supplies undeclared/declare/finale styling in light and dark themes and orders the map card above the results table under 1080px so the reveal stays above the fold.

### Open Questions for the User
1. **Default pacing:** Does **~6.8 s for UK 650** (and ~3.1–3.4 s for small chambers) feel right, or would you prefer snappier (~4.5 s) or slower (~9 s)?
2. **Spoilers on `Worth a look`:** Should `Worth a look` hold back until the reveal finishes (recommended), or show immediately?
3. **Click-to-reveal-one vs Skip:** When clicking an undeclared constituency mid-reveal, would you rather it reveal *just that seat* and open its card, or finish the entire map at once?
4. **Replay placement:** Is a quiet `Replay` button in the Map tab enough, or do you want a persistent icon in the header next to the date?
