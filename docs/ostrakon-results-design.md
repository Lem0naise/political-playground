# Ostrakon-style results atlas — design proposal

**Status:** implemented in 5.7.1 and refined through 2.0.0. This document records the design rationale; the running implementation lives in [`src/components/AtlasResultsView.tsx`](../../src/components/AtlasResultsView.tsx), [`src/components/atlas/`](../../src/components/atlas/) and [`src/app/atlas.css`](../../src/app/atlas.css).
**Scope:** the terminal results screen (`state.phase === 'results'`) for district election modes.
**Prototype:** `/tmp/opencode/ostrakon-results-prototype.html` — self-contained static mockup (no app wiring, not committed). It embeds the bundled UK geometry and the checked-in 2024 reference shares (`scripts/data/uk-2024-results.json`) as **mock game results**, applying the game's tactical-squeeze formula in the browser. All screenshots in this proposal were rendered from it with Chromium at 1600×1000, 1280×800, 820×1100 and 390×844.
**Basis:** inspected at commit `54969d6`; two parallel commits (`febfbc7` wedge-based `ParliamentChart`, `f0a7a68` dissolution gating) landed on the branch while this was being written. Nothing below depends on their internals, and `ParliamentChart` is still treated as a black-box component with the same props.

---

## 1. The idea in one paragraph

Ostrakon works because the map is the page: a narrow, quiet, paper-white rail on the left holds only the essentials (title, seat bar, tabs, colour controls, highlights); the rest of the viewport is the country; search, zoom controls, a legend card and attribution float on the canvas. Our game already has the raw ingredients Ostrakon needs — 650 official UK constituency polygons with a label point each, per-district raw and squeezed votes, winners, tactical-squeeze flags and local bloc profiles — but they are currently presented as a dark dashboard with a small 1000×700 `<svg>` buried inside a card. This proposal turns the district results screen into a **Results Atlas**: a light, editorial, map-first view that reuses the existing data and components, keeps every current capability behind a **Briefing** toggle, and avoids showing anything the simulation does not actually produce (no invented district turnout, no historical swing, no sub-district polygons).

The Ostrakon name is not used in user-facing copy. The user-facing view names are **Atlas** and **Briefing**.

---

## 2. What we take from Ostrakon, and what we deliberately drop

| Ostrakon element | Atlas adaptation | Notes |
| --- | --- | --- |
| Narrow fixed left sidebar on paper white | Desktop rail 340–384 px (`clamp(340px, 23.5vw, 384px)`), collapsible to a 56 px strip; mobile stacks header → map → tabs → panel | Map-first at every width |
| Country + year header with prev/next arrows | Country title + `{mode label} · {in-game date}`. No year arrows | We only have the current election; no historic results exist in state |
| Stacked seat bar with counts and “N of M seats for a majority” | Same, built from `districtResults.seatsByParty` / `totalSeats`; majority line above 50% (`floor(total/2)+1`, from `MAJORITY_THRESHOLD`) | National-PR mode keeps the Briefing sheet |
| Tabs: Map / Results / Places / What if / My area | **Map / Results / Coalition / Blocs / Places** | “What if” would need reallocation simulation; “My area” needs local geography. “Coalition” is our game's core loop |
| “Colour the map by” chips | **Winner / Party share / Lead / Squeeze** | Winner combines party hue with lead shading, like Ostrakon's swatches + gradient |
| Detail segmented control (Provinces / Municipalities) | **Constituencies / Regions / Nations** for the UK; coarser where the data is coarser | No sub-district units exist; we aggregate district results, we do not invent smaller ones |
| Thousands of municipalities/cantons | 650 UK constituency polygons | The UK is the showcase. Belgium (11), Israel (15) and Singapore (55, 5 regions) are much coarser |
| “Worth a look” computed highlights | Closest race, most one-sided, biggest squeeze, player's best result, player's closest win/miss | All computed from `districtResults` |
| Search “Town or region” | Search “Constituency or region” over districts, regions/nations | No town gazetteer with coordinates in the district data |
| Vertical map controls (zoom, 3D, compass, home, download, play, layers) | Zoom in, zoom out, reset view, place names toggle | 3D, compass, play, layers have no data or behaviour; download deferred |
| Bottom-left legend card with swatches, gradient and hash key | Same, with keys for “No result”, “Not on ballot” and “No squeeze” | Gradient ticks are always numeric |
| Pale blue canvas with neighbouring-country context | Pale blue paper canvas with a faint decorative graticule; no land or borders outside the country | Neighbour geometry would be a new licensed dataset; not justified |
| Selected-place details (hover on Ostrakon) | Our full result card: replaces the rail body on desktop, bottom sheet on mobile | Required by the game (raw vs squeezed votes, blocs, regional seats) |
| Clean sans typography, thin rules, strong map focus | Outfit already loaded; new light tokens scoped under `.atlas` | The rest of the game keeps its dark slate/gold theme |

Omitted on purpose: year navigation, language toggle, 3D, compass, play, layer switcher, download, “What if”, “My area”, town search, and a “Turnout” map mode (see §4).

---

## 3. Data reality check

### 3.1 What exists and where it is used

| Data | Location | Atlas use |
| --- | --- | --- |
| `electoralSystem.mode` | `GameState` | Decides Atlas (district modes) vs Briefing (national PR) |
| `districtResults.mode` | `DistrictElectionResult` | Authoritative inside Atlas; guard if it disagrees with state |
| `districtResults.districts[]` — `votes`, `rawVotes`, `winners`, `squeezed`, `race`, `seats` | `src/types/districts.ts` | Fills, highlights, tooltips, detail card |
| `districtResults.groups[]` — `votes`, `seats` | `DistrictElectionResult` | PR regional seat allocation only (empty in FPTP) |
| `districtResults.seatsByParty`, `totalSeats` | `DistrictElectionResult` | Seat bar, party ordering, majority line |
| `districts.json` per district: `id`, `name`, `weight`, `nation?`, `region?`, `blocs`, `path`, `label` | `src/data/districts.json` | Geometry, naming, grouping, label anchors, “Local electorate” context |
| `districts.json` per country: `groups`, `mapKind`, `source`, `modes` | same | Group definitions, provenance caption, unit labels |
| `pollResults[]` | `GameState` | Candidate party/colour/`is_player`, `seats`, national percentages for standings |
| `initialPollResults` | `GameState` | Opening **national** shares only. No per-district previous result exists → no “Change since…” map mode |
| `district.blocs` | `districts.json` | Local electorate composition shown as context in the detail card — not an election result |
| `blocStats`, `initialBlocStats`, `postElectionStats`, `pollingHistory` | `GameState` | Existing Blocs / Graphs panels only; they are national/bloc-level and have no geography |
| `countryData.pop`, `countryData.scale` | `GameState` | Briefing vote totals only. Atlas shows shares, not “votes cast” per district |

### 3.2 Derived values (all computed, never stored)

For a district `d` with vote map `V` (use `rawVotes` when present, otherwise `votes`):

```
total(d)            = Σ V[c]
share(c, d)         = V[c] / total(d) · 100
firstChoiceShare    = share computed from rawVotes          // FPTP only; equals share in PR
lead(d)             = (top1 − top2) / total(d) · 100        // computed from final `votes` (post-squeeze)
movedShare(d)       = (Σ raw[c] − Σ final[c] for c in squeezed) / Σ raw · 100   // FPTP only
```

For an aggregate `g` (region or nation) made of member districts `m`, weighted by `m.weight` (the electorate weight is proportional to votes in the projection):

```
votes[c](g)    = Σ m.weight · finalShare(c, m)
rawVotes[c](g) = Σ m.weight · firstChoiceShare(c, m)
seats[c](g)    = FPTP: count of members whose winners[0] is c
                 PR:   official groupResult.seats for the group (see §7)
seatLeader(g)  = argmax over c of (seats[c], votes[c], candidate id)
lead(g)        = (votes[top1] − votes[top2]) / Σ votes · 100
movedShare(g)  = Σ movedVotes(m) / Σ rawVotes(m) · 100
```

Hatch cases:

- **No result** — district result row missing, `total <= 0`, or no winner/seat leader.
- **Not on ballot** — Party-share mode only: the party is not standing in the unit (`districtAllowsParty` fails for every member district, or the party is absent from the district's tallies).
- **No squeeze** — Squeeze mode: `movedShare <= 0.02` (plain paper fill, shown as a key).

### 3.3 What we must not show (not in the data)

| Tempting Ostrakon feature | Why not | Alternative |
| --- | --- | --- |
| Small-unit (municipality/canton) colouring inside districts | No sub-district geometry, votes or IDs | Aggregate the other way: constituencies → regions → nations. Note in small print that boundaries are the game's simplified constituency outlines |
| “Turnout” map mode | No district turnout field. `Σ districtResult.votes / district.weight` is a modelled *participation* rate (share of bloc members who support a contesting party), not turnout, and is distorted by non-contesting parties | Omit from v1. Only later, either add an explicit turnout value to the district projection (`DistrictResult.turnout`) or ship a clearly named experimental “Participation (modelled)” mode with documentation |
| “Change since opening poll” | `initialPollResults` is national party → percentage; no prior district result is retained | Keep swing/opening comparisons in the Results tab (national) and the Briefing view |
| Town/city search | `src/data/places.json` feeds event naming, not coordinates | Search constituencies, regions and nations by name (`DistrictDefinition.label` supplies the map point) |
| Neighbouring-country context, basemap tiles | Would require a new geographic dataset, licence attribution and projection alignment | Pale canvas + decorative graticule. Attribution uses `config.source` |
| 3D / play / compass / layer stack | No data or behaviour behind them | Do not render dead controls |
| “Votes cast here” counts | District `votes` are projected support × electorate weight, not ballot counts | Percentages everywhere; keep `formatVotes` for national totals in Results/Briefing |

`groups[].seats` for the UK currently sums to 100 and is metadata for a possible PR mode, **not** FPTP seat counts. In FPTP, region seats are always counted from `winners` (or read from `seatsByParty`). Never render `groups[].seats` as seats in FPTP.

---

## 4. View model and scope

- **District modes (`district-fptp`, `district-pr`) with `districtResults` present:** Atlas is the default results view. A small `Atlas | Briefing` segmented toggle at the top of the rail switches to the current results sheet at any time.
- **National PR (`national-pr`), or a district-mode save missing `districtResults`:** Briefing only; the toggle is hidden. A national Atlas (shell with a chamber visual instead of a map) is deliberately out of scope: there is no geography to show, and the existing sheet already covers votes/blocs.
- **Briefing** is the existing `ResultsView` markup extracted into its own component. Nothing is removed from it in this work. Once Atlas reaches feature parity (Phase 3), the Briefing district panel can either stay as a compact fallback or be replaced by an “Open Atlas” button.
- **The toggle is component state, not `GameState`.** Do not persist it in saves (no `SAVE_VERSION` churn). An optional `sessionStorage` preference is fine but not required.

This additive approach means the first shipped Atlas can be incomplete without losing a single existing capability.

---

## 5. Layout

### 5.1 Desktop (≥ 1024 px)

```
┌─ rail: clamp(340px, 23.5vw, 384px) ──┬─ stage: minmax(0, 1fr), 100svh ─────────────────┐
│  ‹  ELECTION RESULTS   [Atlas|Briefing] │  [Constituency or region        ]                │
│  United Kingdom                        │                          ┌────┐                  │
│  First Past the Post · Y1 November W3 │                          │ +  │                  │
│  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░  │  ──────       │                  │                  │ −  │                  │
│  326 of 650 seats for a majority       │                          │ ⌂  │                  │
│  Map   Results   Coalition   Blocs   Places │                      │ Aa │                  │
│  ───────────────────────────────────── │                          └────┘                  │
│  (scrolls)                             │                                                  │
│   Colour the map by  [chips]           │                ...country...                      │
│   Detail  [Constituencies | Regions | Nations]  │                                           │
│   Display  [x] Place names             │                                                  │
│   Worth a look  · 5 highlight buttons  │  ┌──────────────┐                 attribution    │
│   small print / keyboard shortcuts     │  │ legend card  │                                │
│  ───────────────────────────────────── │  └──────────────┘                                │
│  Labour has a majority · 411 of 650    │                                                  │
│  [ Continue Playing → ]                │                                                  │
│  Share on Discord   Start a new campaign │                                                │
└────────────────────────────────────────┴──────────────────────────────────────────────────┘
```

- **Rail header (fixed):** top row with collapse chevron + eyebrow + `Atlas | Briefing` toggle; title; meta line; seat bar; majority caption.
- **Tabs (fixed under header):** `Map`, `Results`, `Coalition`, `Blocs`, `Places`.
- **Tab panel (scrolls in rail):** the Map panel carries colour modes, party picker, detail control, display toggle, “Worth a look”, fine print and shortcuts. Other tabs carry standings, government formation, blocs and the places list (§10).
- **Primary action footer (fixed):** status line + primary button + `Share on Discord` / `Start a new campaign` links. Always visible, on every tab and while a detail card is open.
- **Selected-place panel:** when a district/region/nation is selected, the panel replaces the rail body (between tabs and footer); header, seat bar, tabs and action footer remain. A `← Back to map controls` (or `← Back to results`, `← Back to places`, depending on the active tab) and an × close button sit at the top of the panel; `Esc` closes it. Selecting a different unit updates it in place. Clicking any tab closes it and shows that tab. Focus moves to the panel heading for selections made from search, highlights or Places (not for direct map clicks/keys); closing returns focus to the map.
  - This is a deliberate divergence from a floating bottom-right card: at 1024–1280 px a 340 px overlay card plus the legend would cover roughly half the canvas. In the rail, the map is never obscured and the interaction works identically at every desktop width.
- **Collapsible rail:** the chevron at the top-left collapses the rail to a 56 px strip showing an expand button and a vertical `RESULTS ATLAS` label. The stage resizes; labels and fit recalc via `ResizeObserver`; the current selection persists. Focus moves to the expand button and back. Hidden on mobile/tablet (the stacked layout already gives the map full width).
- **Floating canvas overlays**
  - Search, top-left at 16 px (322 px wide, 44 px tall), dropdown 50 px below.
  - Controls, right edge, vertically centred: a 38 px icon stack — Zoom in, Zoom out, separator, Reset view, separator, Place names (pressed = black). With `title` hints that include the shortcuts.
  - Legend, bottom-left at 16 px, 296 px wide. Always visible on desktop.
  - Attribution, bottom-right: source + licence from `config.source`, plus the “2024 reference results…” style line in the prototype only (in-game: map/seat abstraction note for `mapKind !== 'official'`).
  - Tooltip floats near the cursor; toast appears at the bottom centre of the stage for prototype stubs.
- **Selection reveal:** revealing a unit does not depend on card width because the card is in the rail. Zoom-to-unit centres the unit at (50%, 47%) of the canvas. Map clicks only pan when the unit's anchor would fall under the search box, the legend, or outside the viewport.

### 5.2 Mobile and tablet (< 1024 px)

- Single column, page scroll: compact header (title 25 px, 20 px seat bar, majority caption) → map stage (`52svh`, min 350 px, max 560 px) → tabs → tab panel (bottom padding 96 px for the footer) → fixed action bar (56 px + safe-area inset).
- The tab bar becomes sticky at `top: 0` with a translucent paper background/blur once scrolled past the map.
- Search and controls float over the map at the top (search shrinks to `calc(100% - 66px)`, controls are a 36 px stack at top-right).
- The legend collapses to a pill at bottom-left (`Legend · winners`, `Legend · party share`, …). Opening it shows the full legend as a fixed overlay above the action bar (`max-height: 62svh`, scrollable, sticky header inside the overlay). It no longer clips inside the map stage.
- Selecting a unit opens a **bottom sheet**: fixed, full width, `max-height: 84svh`, radius 18 px top corners, grab handle, scrollable, over a dimming backdrop (`rgba(14,22,30,.38)`). Page scroll beneath is locked. ×, backdrop and `Esc` close it; focus moves to the sheet heading and returns to the map on close. Controls and search are behind the backdrop while it is open.
- Attribution is hidden; the same provenance is in the Map tab small print.
- All interactive targets are at least 36 px (36–44 px typical); the CTA is 42 px.
- Prototype note: the mockup reorders the rail with CSS `order`/`display: contents`. Production markup should instead use DOM order `header → stage → tabs → panel → footer` and a CSS grid with named areas, so reading and tab order match the visual order on mobile and remain map-first on desktop (§12).

### 5.3 Stacking order (z-index)

canvas background (0) → map shapes (1) → overlay labels (5) → attribution (8) → hover outline (in SVG, above shapes) → controls (18) → legend (20, mobile open 48) → search (26, dropdown 30) → tooltip (42) → mobile backdrop (55) → mobile detail sheet (60) → toast (80).

---

## 6. Visual system

Scope every token and selector under `.atlas` so nothing leaks into the dark game chrome.

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#f7f6f2` | Rail, detail panel, footer |
| `--paper-2` / `--paper-3` | `#efede7` / `#e8e5de` | Segmented control track, stat tiles, hover fills |
| `--canvas` | `#d8e4e8` (radial highlight + vertical gradient to `#d5e2e7`) | Map stage |
| `--ink` | `#1c2025` | Primary text, active chips, segmented buttons, primary button |
| `--ink-2` | `#4c5762` (6.82:1 on paper) | Secondary text, notes |
| `--ink-3` | `#5e6772` (5.31:1 on paper, 5.74:1 on white) | Captions, fine print, ticks — **do not use the prototype's earlier `#6b7480` (4.38:1)** |
| `--hair` / `--hair-strong` | `rgba(28,32,37,.13)` / `.32` | Rules, chip and control borders |
| `--focus` | `#1f5fd6` | Focus rings on light surfaces; existing yellow ring stays for dark surfaces |
| `--amber` note | bg `#f9f0df`, text `#6a3d10` (8.11:1) | Tactical-squeeze notes |
| Opaque paper text | `rgba(244,242,236)` mixed in JS with party colours | Shaded fills |
| Attribution on canvas | `#3e4a55` (6.99:1) | Small print on the canvas |

Typography: Outfit everywhere (already loaded), `font-variant-numeric: tabular-nums` for counts and ticks. Title 25–31 px / 750 weight / −0.022em; section labels 12.5 px / 700; body 12–14 px; fine print 11 px; map region labels 10 px / 750 / uppercase / `.075em` tracking; nation labels 15 px; district labels 10 px / 600.

Map shapes:

- District fill colours are computed in JS as RGB mixes (no CSS `color-mix` dependency) and written as plain `fill` attributes.
- Default seam: `stroke: rgba(255,255,255,.62); stroke-width: .75px; vector-effect: non-scaling-stroke; stroke-linejoin: round`. A pure white seam vanishes on yellow SNP/Alliance polygons, so the hovered/highlighted state uses an ink seam instead. Aggregated views use a fainter ink seam (`rgba(28,32,37,.16)`, .45 px) and no district-level hover outline.
- Hover: CSS `.shape:hover { stroke: rgba(20,24,28,.72); stroke-width: 1.15px }` plus one `#hoverline` path drawn under the pointer (arrow keys do not trigger hover), tooltip after no delay.
- Selected district: white halo (`#fff`, 5.5 px) + ink outline (`#14181c`, 2.1 px) drawn as a separate `<g id="overlay">` above the shapes, plus an ink label pill with a small pointer at the label point. Selected aggregate: white 4.6 px halo around member districts plus a 20% ink wash (no per-district ink outlines — they read as scribbles).
- No-result / not-on-ballot hatch: an SVG `<pattern>` with period normalised to 6.5 screen px via `patternTransform`, colours `#f1efe9` ground and `#6d7680` line. The CSS legend swatch uses the same geometry.
- Canvas: pale blue gradient with a soft radial highlight and a 1 px graticule at 88 px in `rgba(28,32,37,.032)`. Decorative only (`aria-hidden`), no fake coastlines.
- iOS/mobile: use `svh` units and safe-area insets for the fixed footer and sheet.

Existing dark components mounted inside Atlas (Parliament chart, cabinet view, Sankey, bloc bars) keep their current styling and go inside an **ink plate**: a rounded `#0f172a`–`#1e293b` card with 12 px padding inside the light panel. This avoids rewriting every chart and preserves contrast of their `slate-100`/`slate-300`/`yellow-400` text.

---

## 7. Colour modes

Chips under **Colour the map by**: `Winner`, `Party share`, `Lead`, `Squeeze` (toggle buttons with `aria-pressed`). The descriptive note under the chips changes per mode; the legend title also names the current unit (`Winners, constituencies` / `Winners, regions`). Party-hue modes always show the player's party with a small `You` badge in legends, standings and cards.

| Mode | Availability | Unit fill | Legend |
| --- | --- | --- | --- |
| **Winner** (default) | All district modes | Party hue of the winner; depth by lead | Swatches of all seat-winning parties + gradient + note + hatch key |
| **Party share** | All district modes | Single-party ramp toward that party's colour | Gradient with numeric ticks + party chips + `Not on ballot` / `No result` keys |
| **Lead** | All district modes | Single ink ramp only | Gradient + hatch key |
| **Squeeze** | `district-fptp` with `rawVotes` | Single ochre ramp | “No squeeze” swatch + gradient on a data-driven scale + hatch key |

### 7.1 Winner

- **FPTP district:** party = `winners[0]`; lead from post-squeeze `votes`: `(top1 − top2) / total × 100`.
- **District PR:** party = seat leader of the district's group (`groupResult.seats`, tie-break seats → votes → candidate id). At district detail every district inherits its group's leader colour, matching today's `DistrictResultsPanel`; region detail shows the same leader where groups and regions coincide.
- **Fill:** `mix(paper, partyColour, 0.5 + 0.5 · clamp(lead / 30, 0, 1))`. A zero-lead seat is a 50% tint (clearly the party hue, pale); 30+ points is the full party colour. This is Ostrakon's “hue = party, depth = margin” encoding.
- **Legend:** swatch list (parties with seats, sorted seats desc then votes/name); gradient `linear-gradient(90deg, mix(paper, ink, .5), ink)` with ticks `0 · +10 · +20 · +30+` under **“Lead over second place, in points”**; note “Hue shows the winning party; shade shows the lead over second place across {units}.”; key “No result”.
- **Copy note (chips):** “Party colour shows who won the seat; deeper shade means a larger lead over second place.” For PR add: “Each region's colour is the party with the most seats there.”

### 7.2 Party share

- Choosing the chip reveals a wrapping row of party chips (player's party first, then seat order). The selected party persists while switching modes; initial choice = player's party if it stood, otherwise the largest party by seats.
- **Value:** `rawVotes` (first-choice, before tactical squeeze) when present, else `votes`. Copy: “Share of first-choice votes, before tactical squeeze.” In PR: “Share of votes. District proportional has no tactical squeeze.”
- **Not on ballot:** if the party is not standing in that unit → hatch. In the prototype this shows Labour as hatched across Northern Ireland, which is accurate for the 2024 reference shares and a useful honesty signal. A party that stood but polled 0% gets the palest tint, not a hatch.
- **Scale:** `max = max share of the selected party across units in the current detail level`, rounded up to a four-step scale, minimum 50 (e.g. UK Labour max 64.6% → 75; ticks `0 · 25 · 50 · 75`). Changing Detail recomputes the scale from units at that level.
- **Fill:** `mix(paper, colour, 0.07 + 0.93 · clamp(share / scale, 0, 1))`.
- **Legend:** title `Party vote share, constituencies`; gradient `${party.name}` ticks; keys “Not on ballot”, “No result”.

### 7.3 Lead

- **Value:** `lead` in percentage points from the same votes as Winner (post-squeeze at district level; summed votes at region/nation level), capped at 30 for the ramp.
- **Fill:** `mix(paper, inkRamp, 0.06 + 0.94 · clamp(lead / 30, 0, 1))`, `inkRamp = rgb(26,46,76)`.
- **Why it exists alongside Winner's shading:** it answers “where are the marginals?” without party hue doing the work; it is also the colour-vision-friendly single-hue view.
- **Legend:** “Lead over second place, in points” with `0 · +10 · +20 · +30+`; note “Single ink ramp: darker means a larger lead over second place.”; key “No result”.
- **Copy note:** “Lead over second place, in percentage points. Shown in a single ink ramp.”

### 7.4 Squeeze (game-specific)

- **Only for FPTP with `rawVotes`.** Hide the chip (or render it disabled with a title explaining why) in district PR and when no district carries `rawVotes`. If only some districts lack `rawVotes`, render those as “No result”.
- **Value:** `movedShare = moved votes / all first-choice votes × 100`, where moved votes = votes lost by `squeezed` candidates between `rawVotes` and `votes` (equal to the votes gained by the top two, since the tally is conserved).
- **Fill:** `mix(paper, ochre, 0.04 + 0.96 · clamp(movedShare / scale, 0, 1))` with ochre `rgb(160,72,18)`; `movedShare ≤ 0.02` → plain paper (`No squeeze`). **Scale is data-driven**, not fixed at 20%: in the prototype the maximum is 5.5% (East Londonderry), so a fixed 0–20 legend would wash the whole map out. Rule: four equal steps, round the top up to a tidy step (0.5 / 1 / 2 / 4 / 5 depending on the maximum) — UK example: ticks `0 · 2 · 4 · 6 · 8+`.
- **Legend:** key “No squeeze” (plain paper swatch); gradient **“First-choice votes moved to the top two, %”** with ticks; note “Third place and below lose up to 15% of their vote when they trail second by more than 5 points.”; key “No result”.
- **Copy note:** “Share of first-choice votes moved from third place and below to the top two by tactical squeeze.”
- **Card integration:** the detail card already shows moved share and the squeezed parties; `race.length > 0` adds “close race: A vs B”. In PR the third stat and squeeze note are omitted.

### 7.5 What replaces Ostrakon's Turnout

Nothing, in v1. The slot goes to **Lead** and **Squeeze**, which are real game quantities. If a participation-style view is wanted later, it must be built from a new explicit field, not inferred from projected votes (§3.3).

---

## 8. Detail levels and aggregation

| Country | Levels offered (segmented control) | Notes |
| --- | --- | --- |
| United Kingdom | **Constituencies 650 · Regions 12 · Nations 4** | Regions derived by `district.region`; nations by `district.nation`. Regional `groups` exist but their seat metadata is ignored in FPTP |
| Singapore | **Planning areas 55 · Regions 5** | Regions from `config.groups` (5 groups, 55 members) |
| Belgium | **Provinces 11** (single level; hide the control) | `groups` are 1:1 with districts; PR groups align with districts |
| Israel | **Districts 15** (single level; hide the control) | Same |

- **Unit labels** are country display names, not generic "Districts": `Constituencies` (UK), `Provinces` (Belgium), `Districts` (Israel), `Planning areas` (Singapore). Keep this in one small `ATLAS_UNIT_LABELS` record in `resultsAtlas.ts`; fall back to "Districts"/"Regions"/"Nations".
- Levels are built from the data, not hard-coded: include Regions if districts carry ≥ 2 distinct `region` values and (for PR) groups map to them; include Nations if districts carry ≥ 2 distinct `nation` values. Only show the segmented control when there is more than one level.
- **Aggregation rules** follow §3.2. Seats: FPTP counts member winners; PR uses `groupResult.seats` for the group. The seat leader determines the Winner fill; the vote lead across summed votes determines its shade. Vote share sums raw/first-choice votes (party-share mode) or final votes (lead/winner shade/squeeze). This means a region's colour in Winner mode is “most seats”, while its shade and Lead figures are “votes across the region” — state this in the note under Detail and in the card's “How this is counted” line.
- **Selection continuity:** switching District → Region/Nation keeps a selection by promoting the selected district to its containing region/nation; Region/Nation → District clears the selection (a region has no single obvious district to open). Changing level resets the view to fit.
- **Geometry caveat:** there is no dissolved union geometry for regions or nations. Aggregate fills are painted on the same district paths with a faint seam; selecting an aggregate highlights all member paths (white halo + ink wash). Region labels sell the aggregation. Dissolving outlines would need a new dataset or runtime polygon union; neither is justified now.
- **Labels**
  - Region and nation names are HTML overlays positioned from map coordinates, so they stay a constant pixel size at every zoom. Region anchors are hand-tuned per country (UK: 12 anchors; crowded ones moved into open sea/land, e.g. North West into the Irish Sea, North East and Yorkshire & Humber into the North Sea) and fall back to the centroid of member `label` points. Map-only short labels are allowed (prototype: “Yorkshire & Humber”); cards, Places and search always show the full `group.name`/`region` string.
  - Region labels are placed greedily in priority order (Scotland, Wales, Northern Ireland, South West, East of England, South East, West Midlands, East Midlands, Yorkshire & Humber, North West, North East, London) with a collision box; lower-priority labels drop out on narrow viewports instead of stacking. On tablet/mobile this yields 8–10 clean labels.
  - District names appear when zoomed in past **2.05×** the fitted view, placed in descending `weight` order with greedy collision skipping; only labels inside the viewport are created. They are decorative duplicates of the tooltip/card/Places text (`aria-hidden`).
  - The selected unit always gets an ink pill label; the “Place names” toggle hides region/nation/zoom labels but keeps the selected pill.

---

## 9. Interactions, navigation and controls

### 9.1 Pointer, touch and view

- **Click/tap** a shape selects its unit (district, or aggregate at region/nation detail). Clicking empty canvas does nothing. Dragging more than 4 px pans and does not select. A single pointer closure stores the pressed shape so touch/pointer capture still selects correctly.
- **Hover** (mouse only): CSS seam highlight plus one SVG hover outline path and a tooltip. Tooltip content depends on the mode (e.g. Winner: “Hendon — Labour 40.2% · +0.04 over Con”; Party share: “Labour 38.4% first-choice · Labour won (40.2%)”; Squeeze: “3.5% of first-choice votes moved to the top two · Labour won”; aggregate: “Yorkshire and the Humber — Labour most seats (43 of 54) · vote lead +18.9 pts”). Tooltip is `aria-hidden`; keyboard/screen-reader info comes from the live region and card.
- **Wheel** zooms around the pointer (`exp(−deltaY · 0.0015)`), clamped between fit width (min) and fit ÷ 14 (max). Prevents page scroll only over the map.
- **Double-click** zooms 1.8× around the pointer.
- **Zoom in / out buttons** zoom 1.45× around the view centre. **Reset view** and keyboard `0` animate back to fit.
- **Pan clamping:** centre stays within the country bounds expanded by 20% of the view. When zoomed fully out the view snaps to the aspect-correct fit.
- **Zoom to unit** (search result, highlight, Places row): districts → `w = max(3.4·bboxW, 3.4·bboxH·W/H, 0.17·fitW)`, clamped to `0.14–0.94 · fitW`; aggregates → bbox plus 110 map units × 1.22, min 30% of fit. Centred at (50%, 47%) of the canvas. Animated 230 ms cubic ease-out; instant under `prefers-reduced-motion`.
- **Pan to keep visible** (direct map selection): only pans if the unit's anchor falls under the legend box, the search box, or outside the canvas.
- **Resize:** `ResizeObserver` on the stage recomputes fit; if the view was at fit it refits, otherwise it clamps and redraws labels. Opening/collapsing the rail or rotating a device never loses the selection.
- **Pinch-zoom** on touch is not in the prototype (tap, drag-pan, +/− buttons work). Phase 2 can add two-pointer pinch using the same `zoomAt`.

### 9.2 Keyboard

- The `<svg id="map">` is a single tab stop (`tabindex="0"`, `role="img"`), not 650 stops. With focus on the map:
  - Arrow keys select the nearest unit in that direction (half-plane scan: score = forward distance + 2.4 × perpendicular distance; if nothing is selected yet, the nearest unit in that half-plane from the view centre, falling back to the nearest overall). Selection updates the card and live region; focus stays on the map.
  - `+`/`=` and `−`/`_` zoom around the view centre; `0` resets; `L` toggles place names; `Esc` closes the result.
  - Do not rely on arrow keys for panning; they move the selection, which is the more useful map-first behaviour. Document it in the shortcuts disclosure.
- Tab order: the prototype's DOM runs rail-first at every width (header controls → tabs → panel → footer actions → map search/map/controls/legend). On mobile its CSS `order` only changes the visual order, so Tab would jump from the header to the content below the map before reaching the map. Production must fix this by using DOM order header → map (search → map → controls → legend) → tabs → panel → footer with grid areas for the desktop rail (see §12 production note).
- Search is an ARIA combobox (§9.3). Tabs implement arrow-left/right + Home/End with automatic activation. Chips and segmented buttons are real buttons with `aria-pressed`; focus is restored to the equivalent control after the panel re-renders.
- Focus management: search/highlight/Places selection moves focus to the detail-panel heading (`tabindex="-1"`), so the next Tab lands in the result; closing via Back/×/Esc returns focus to the map (mobile: map scrolls back into view). Direct map clicks and arrow-key navigation leave focus on the map.
- Global shortcuts (`L`, `Esc`) are ignored while typing in an input. A second `Esc` closes a card after the first closes the search dropdown.

### 9.3 Search

- Placeholder and label: `Constituency or region` (non-UK countries can use `District or region` or a generic `Place or region`); aria-label “Search constituencies and regions”.
- Matches are normalised (diacritics stripped, case-insensitive, non-alphanumerics removed) substring matches on district names, region names and nation names. Groups in the listbox: Constituencies (max 8), Regions (max 4), Nations (max 3). Region/nation rows carry a disambiguating meta (`Region · 32 constituencies`, `Nation · 32 constituencies`) because both “Wales” entries exist; district rows show their region.
- Keyboard: type to filter; ↑/↓ move active option (`aria-activedescendant`, `aria-selected`); Enter selects the active option (or the first); Esc clears and closes without closing a detail card underneath; Tab closes the dropdown; clicking outside closes it. Selecting a district switches detail to Constituencies, selects it, zooms to it, opens the card and focuses its heading. Selecting a region/nation switches Detail accordingly (the control updates) before selecting.
- Empty state: `No constituencies, regions or nations match “{query}”.`

### 9.4 Map controls

| Control | Action | Notes |
| --- | --- | --- |
| Zoom in / Zoom out | 1.45× around view centre | 38 px buttons on desktop, 36 px on mobile |
| Reset view | Fit country | Same as keyboard `0` and double-click reset semantics |
| Place names | Toggle labels | `aria-pressed`; black pressed state; syncs with the Map tab checkbox |

Omitted from Ostrakon: 3D, compass, play, layers, download. A `Download map` action (serialise the SVG, draw onto a canvas, PNG) is a reasonable Phase 3 extra if wanted; it needs care with the HTML label overlay and fonts, so it is not in the first pass.

---

## 10. Rail content, tabs and copy deck

All copy below is implemented in the prototype. Strings in `{}` are data placeholders.

### 10.1 Header and seat bar

| Element | Copy / rule |
| --- | --- |
| Eyebrow | `Election results` |
| Collapse button | `aria-label="Collapse results panel"`, `title="Collapse panel"`; expand: “Show results panel” |
| View toggle | `Atlas` / `Briefing`, group label “Results view”; Briefing tooltip “Keep the existing results sheet” |
| Title | `{state.country}` (`United Kingdom` in the prototype) |
| Meta | `{ELECTION_MODE_LABELS[mode]} · {campaignDate(campaignWeekAt(completedCampaignWeeks, currentPoll))}` (in-game `campaignDate` yields strings like `Y1 November W3`), plus an optional `Snap election` badge when `state.snapElection` is set |
| Prototype-only badge | `Prototype` + “Static design prototype using 2024 reference results as mock game results” (omit in game) |
| Seat bar | One segment per party with ≥1 seat, sorted seats desc then votes/name; width = seats / totalSeats; in-segment count only when the segment is wide enough (`pct ≥ digits·1.7 + 2.6`) **and** the better of white/ink text reaches 4.5:1 on that party colour; a 2 px white tick with a dark hairline at 50% |
| Seat bar aria | `role="img"`, label: “Seats by party: Labour 411, Conservative 121, … 326 of 650 seats for a majority.” |
| Majority caption | **326** of 650 seats for a majority (majority number bold ink, rest `ink-3`) |
| Footer status | Majority: `{Party} has a majority · {seats} of {total} seats`. No majority and no completed coalition: `No party has a majority · coalition talks needed`. Coalition complete: e.g. `Coalition government formed · {coalitionSeats} of {totalSeats} seats ({pct}%)` |
| Footer action | Majority or coalition complete: `Continue Playing` (ink button, arrow). No majority and no coalition: `Form Coalition Government` (burnt-orange button `#983e16`, white text 6.92:1). Footer links: `Share on Discord`, `Start a new campaign` |

The seat bar is visual shorthand; the Results tab table, the legend and the aria-label carry the complete numbers.

### 10.2 Tabs

`Map` · `Results` · `Coalition` · `Blocs` · `Places`

| Tab | Contents | Copy notes |
| --- | --- | --- |
| **Map** | Colour chips, party chips (Party share only), mode note, Detail control + aggregate note, hint, Display checkbox, “Worth a look”, fine print, Keyboard shortcuts disclosure | See below |
| **Results** | “Final standings” table (#, Party with `You` badge, Seats, Share), note, “More views” chips → `Polling graph`, `Parliament`, `Government history` (existing `PollingGraphModal` entries) | Note: “Votes are the share of first-choice votes across all constituencies. The game's briefing table uses the same displayed vote totals and scale; this is where that table and its swing column mount.” |
| **Coalition** | Government-formation card + action + explanation; once a coalition exists, the incoming cabinet (`CabinetView`), coalition seats/share line and weighted ideology (dark plates where needed) | Majority: “Labour has a majority — Labour won 411 of 650 seats. No coalition talks are needed; continue when you are ready to start the next term.” No majority: “No party has a majority — No single party reached 326 seats. Use the button below to start coalition talks.” |
| **Blocs** | Existing “Voter blocs” panel (By bloc / By party toggle, support bars, turnout and biggest changes, analysed bloc graph link) and “Voter transfer flows” (Sankey) | Reuse existing markup/components; no copy change needed |
| **Places** | Heading `{Unit label} {count}`, filter input `Filter constituencies`, status line (`650 constituencies · A–Z` / `Showing 32 of 650`), filtered list of units at the current detail level | Each row: party dot, unit name, meta “{Party} {share}% · +{lead} pts · {region}” (district) or “{Party} most seats · {n} of {m}” (aggregate) |

**Map tab copy**

- `Colour the map by` — chips `Winner`, `Party share`, `Lead`, `Squeeze`.
- Mode notes:
  - Winner: “Party colour shows who won the seat; deeper shade means a larger lead over second place.”
  - Party share: “Share of first-choice votes, before tactical squeeze.”
  - Lead: “Lead over second place, in percentage points. Shown in a single ink ramp.”
  - Squeeze: “Share of first-choice votes moved from third place and below to the top two by tactical squeeze.”
- `Detail` — segmented buttons `Constituencies 650` / `Regions 12` / `Nations 4` (labels from `ATLAS_UNIT_LABELS`, counts from the model).
  - Aggregate note: Region: “Regions show the party with the most seats here; the shade is the vote lead across their constituencies.” Nation: “Nations show the party with the most seats here; the shade is the vote lead across their constituencies.”
- Hint: “Click a constituency for its full result. Use **arrow keys** on the map, or search for a place.” (unit word follows Detail).
- `Display` → checkbox `Place names`, subtext: district detail “Region names over the map. Constituency names appear as you zoom in.”; region/nation detail “Region names over the map.” / “Nation names over the map.”
- `Worth a look` (see §10.3).
- Fine print: provenance (`config.source.source`, licence, “simplified for the game map”) and for `mapKind !== 'official'`: “Illustrative administrative boundaries; seat boundaries are a game abstraction.” The prototype adds its mock-data note here.
- `Keyboard shortcuts` disclosure: “With the map focused: arrow keys move to the nearest constituency in that direction; + and − zoom; 0 resets the view; L toggles place names; Esc closes the result.”

### 10.3 “Worth a look” highlights

Computed once from all district results (always at district level, even when Detail is Regions/Nations; clicking a highlight switches Detail to Constituencies and zooms to that district). Deterministic tie-breaks (first in `districts` array order, which is stable). Valid = districts with a runner-up and a winner with positive votes. In the prototype: `require` names use `PARTY_DEFS[...].short`; in-game use `candidate.party`.

| # | Highlight | Rule | Title / meta copy |
| --- | --- | --- | --- |
| 1 | Closest race | min `lead` among valid | `Closest race: {name}` / `{lead} pts over {runnerUp} · {region}` (`<0.1` when lead < 0.1) |
| 2 | Most one-sided | max `lead` among valid | `Most one-sided: {name}` / `{winner} {share}% · +{lead} pts · {region}` |
| 3 | Biggest squeeze | max `movedShare` where > 0.05 (FPTP only; omit otherwise) | `Biggest squeeze: {name}` / `{moved}% of first-choice votes moved to the top two · {region}` |
| 4 | Your best result | max share of the player's party | `Your best result: {name}` / `{Party} {share}% · {region}` |
| 5 | Your closest win — or closest miss if the player won no seat | min `lead` among player-won districts; else min `lead` among districts where the player was runner-up | `Your closest win: {name}` / `{lead} pts over {runnerUp} · {region}`; or `Your closest miss: {name}` / `{lead} pts behind {winner} · {region}` |

- If the player's party did not stand or has no data, omit items 4–5. Keep 4–5 items total; do not pad with weak statistics.
- Each is a full-width button (title 13 px/650, meta 12 px `ink-2`, hairline top rule). Hover underlines the title. Activating it selects the district and moves focus to the card heading. It also works when the player is not in government.
- Values use the same final votes as the Winner colour: winner share = `final[winner]`, lead = top1 − top2 final. Tiny leads are shown as `<0.1` in highlights and with two decimals (`+0.04`) in the card stat tile.

### 10.4 Detail panel copy (desktop rail / mobile sheet)

**District, FPTP** (prototype example: Hendon)

```
← Back to map controls                                   (×)
Hendon
England · London
● Labour wins the seat.  [Your party]
[ 40.2%         ] [ +0.04          ] [ 3.5%        ]
[ winning share ] [ pts over Con.  ] [ moved by …  ]
FULL RESULT
● Labour · You                 40.2%  from 38.4%
● Conservative                 40.1%  from 38.4%
● Reform UK                     6.3%  from 7.4%
…
Tactical squeeze: Reform UK, Green Party, Liberal Democrats, Other → top two · close race: Labour vs Conservative.
Local electorate: Labour heartlands 29% · Traditionalist seniors 26% · Rural traditionalists 22% · Red wall working class 14%
```

- Back label adapts to the tab underneath: `← Back to map controls` / `← Back to results` / `← Back to coalition` / `← Back to voter blocs` / `← Back to places`.
- Heading is the district name (`22 px`, 750) with `nation · region` (region omitted when identical to nation). Close button: `aria-label="Close {name} result"`, title “Close (Esc)”.
- Result line: dot in winner colour + `{Party} wins the seat.` + `Your party` badge when `winner.is_player`.
- Stat tiles (3): winning share (`final[winner]` %), `+{lead}` with sub-label `pts over {runnerUp.short}` (two decimals below 0.1), moved share (`{x}%` or `None`) with “moved by squeeze”. For aggregate units: seats total, `+{lead}` vote lead over runner-up, moved share.
- Full result list: candidates with positive final share sorted descending; party dot, name + `· You` for the player, share, optional `from {firstChoice}%` when squeeze changed the share by ≥ 0.05 pts, thin share bar in party colour. (`from …` copy mirrors the existing panel's “from 82.3%” pattern.)
- Tactical squeeze note (amber): `{squeezed party names} → top two`, plus `· close race: A vs B` when `race.length > 0`. Plain `Tactical squeeze: None.` is unnecessary; omit the note when nothing was squeezed.
- Local electorate line from `district.blocs` (top 4, ids prettified: underscores → spaces, sentence case): retain the existing behaviour, mark it as context not result.
- No “Back to map controls” if the user is on mobile while the bottom sheet is open? The label still names the tab underneath; the sheet sits above it.

**Region / Nation** (prototype: Yorkshire and the Humber)

```
← Back to map controls                                   (×)
Yorkshire and the Humber
54 constituencies · England
● Labour wins the most seats here.  [Your party]
[ 54     ] [ +18.9              ] [ 2.4%       ]
[ seats  ] [ vote lead over Con.] [ moved by … ]
SEATS BY PARTY
● Labour · You                 43 seats  ▓▓▓▓▓▓▓▓░░
● Conservative                  9 seats  ▓▓░░░░░░░░
● Liberal Democrats             1 seat   ▓░░░░░░░░░
VOTES ADDED TOGETHER (top 6)
● Labour · You                  42.0%
● Conservative                  23.1%
…
How this is counted: seats are added up from the 54 constituency results and votes are summed across them. The winning party is the one with the most seats; the shade uses the vote lead across the region.
```

For a nation: sub-line `{n} constituencies`, copy says "across the nation". For groups that are the same as districts (Belgium/Israel PR), the aggregate level is hidden, so this card is only used for UK regions/nations and Singapore regions.

**District PR card (Belgium, Israel, Singapore)**

- Heading = district/planning-area name; sub = `nation/region` or `{group.name} region`.
- Result line: when the district is its own group (Belgium/Israel) or at group level: “{Party} wins the most seats in {group.name}.” with seat summary `'{Party} {n} seats · …'`; at Singapore planning-area level: “{seats} seats are shared across {group.name}. {Seat leader} won the most.” Keep the existing info hierarchy from `DistrictResultsPanel`: regional seat allocation block first, then the district's local vote order under a heading “Local votes in this planning area”.
- Vote list shows `votes` shares (no `from …` because there is no squeeze), local electorate line unchanged.
- No squeeze stat tile or note; the seat-allocation tiles replace them.
- PR rows in Winner mode at region level use `groupResult.seats`; at planning-area level the same group colour is repeated so the map reads as regional blocks, or optionally add a future “Local vote leader” chip (Phase 4 idea, not v1).

### 10.5 Empty, edge and error states

| Situation | Behaviour / copy |
| --- | --- |
| No `pollResults` | Existing fallback: “No results available” + “Start a new campaign” (unchanged) |
| National PR / no `districtResults` | Briefing only; Atlas toggle hidden; no partial atlas |
| District/group missing from results | Shape uses hatch fill; excluded from highlights and aggregates’ vote math only if no votes; tooltip “No result” |
| Party not on ballot | Party-share mode hatch + “Not on ballot” key; tooltip “{Party} not on ballot here” |
| Party stood, 0 votes | Palest tint (not hatch) |
| Exact/near tie | Highlight `<0.1 pts`; stat tile two decimals below 0.1; announcement reads the one-decimal values |
| Search no matches | `No constituencies, regions or nations match “{q}”.` |
| Places filter no matches | `No constituencies match “{q}”. Try a place name, region or party.` (districts; aggregates match name only) |
| No squeeze | `No squeeze` key; Squeeze chip hidden in PR / no `rawVotes` |
| `mapKind !== 'official'` | Fine print: “Illustrative administrative boundaries; seat boundaries are a game abstraction.” |
| Snap election | Eyebrow stays “Election results”; add a `Snap election` badge next to the mode/date; big title can stay “{country}” (prototype-style) or become “{country} — snap election” (prefer the badge to keep the title one line) |
| Coalition complete | Footer status + Coalition tab cabinet; CTA is `Continue Playing` |
| Old save without `rawVotes` in some districts | Squeeze mode renders those districts as “No result”; if no district has `rawVotes`, hide the chip |
| Breakpoint crossing while rail collapsed | JS removes the collapsed class when `matchMedia('(max-width: 1023px)')` matches; prevents an empty mobile layout |

---

## 11. Game actions and existing components

### 11.1 Shared results summary

Extract the non-JSX logic currently at the top of `ResultsView.tsx` (lines ~40–76) into `src/lib/resultsSummary.ts`, e.g. `summarizeResults(state): ResultsSummary` returning `ranked`, `mandateRanked`, `playerResult`, `districtMode`, `totalSeats`, `coalition`, `coalitionSeats`, `needsTalks`, `shares`, `standings` (with the deterministic vote-display jitter), `blocs`, `canViewGraphs`, `electionPolicy`, `turnoutPct`, `totalVotes`, `scale`. Both `BriefingResultsView` and `AtlasResultsView` consume it. This is the single most important refactor to avoid the two views drifting apart.

`needsTalks` must keep using `mandateShareForParties` and `MAJORITY_THRESHOLD` exactly as today; never compare seat or vote shares to 50 inline.

### 11.2 Where actions live

- The primary next action (`Form Coalition Government` → `actions.startCoalitionFormation`, or `Continue Playing` → `actions.continueCampaign`) lives in the **pinned footer** of the rail on desktop and the fixed bottom bar on mobile. It is reachable from every tab and while a detail panel/sheet is open. The prototype stubs these with toasts.
- When `needsTalks` is true: footer status “No party has a majority · coalition talks needed”, burnt-orange button “Form Coalition Government”. When false: status naming the majority party and seats, ink button “Continue Playing”. When a coalition is complete (the game returns to `phase: 'results'` with `coalitionState.negotiationPhase === 'complete'`): status line “Coalition government formed · X of Y seats (Z%)” and “Continue Playing”. The phase flow itself is untouched: `startCoalitionFormation` switches to `phase: 'coalition'` (CoalitionFormation screen), whose “View Final Results” brings the user back to the Atlas with the cabinet rendered in the Coalition tab.
- The `Briefing` view keeps the existing centered action buttons; the two views call the same action props.

### 11.3 Existing components in tabs

| Existing piece | Atlas home | Handling |
| --- | --- | --- |
| Final standings table & swing sort | Briefing unchanged; Atlas Results tab renders a compact, light table from `summary.standings` (rank, party, seats, share, optional swing/opening columns if `sort` control is kept) | Prefer a small shared `StandingsTable` component with a `tone="light" | "dark"` prop if duplication grows; do not force dark chart classes onto paper |
| `ParliamentChart` (wedge chamber) | Results tab in a dark ink plate; also reachable via the “Parliament” graph button | Props unchanged (`results`, `playerResult`, `incumbentGovernment`, `showLegend`) |
| `PollingGraphModal` (`Party polling`, `Parliament`, `Government`, `Voter blocs`, `Government history`, `Ideology map`) | “More views” chips in Results and the analysed-bloc link in Blocs | Existing modal stays dark; open/close state lives in `AtlasResultsView` |
| `CabinetView` + coalition ideology | Coalition tab when `coalition` exists | Render inside an ink plate/panel; the surrounding light card carries the status |
| Voter blocs accordions + “Biggest changes” | Blocs tab | Reuse the existing JSX/handlers; copy unchanged |
| `VoterFlowSankey` | Blocs tab below blocs | Existing component in an ink plate |
| Government history / ideology scatter | Via graph buttons | Unchanged |
| `DistrictResultsPanel` / `DistrictMap` | **Not used by Atlas** (Atlas has its own SVG map). `DistrictMap` stays for the setup preview; `DistrictResultsPanel` stays inside Briefing until parity | Remove from Briefing/retire in Phase 3+ only after the Atlas is default and stable |

---

## 12. Accessibility

Target: WCAG 2.2 AA for the results screen. The prototype is a design reference; the production implementation should satisfy the points below (several are already implemented in the prototype and verified with keyboard runs).

**Keyboard**

- Every action reachable without a pointer: tabs (arrow/Home/End), chips/segments (buttons + `aria-pressed`), search (combobox with ↑/↓/Enter/Esc), map navigation (arrow keys as a roving selection inside one SVG tab stop), zoom/reset/labels (buttons + `+ − 0 L`), close/back (Esc, buttons).
- No keyboard trap: mobile sheet and search allow Tab out; Esc always closes the topmost layer; modal-like bottom sheet returns focus to the map when closed.
- Visible focus: 2 px `#1f5fd6` outline with 2 px offset on light surfaces; `:focus-visible` only for pointer interactions. Map focus draws an inset focus ring around the canvas.
- Sticky mobile footer/tab bar do not cover the focused control: `scroll-padding-bottom` on `html`/mobile scroll container large enough for the 56 px bar; focused panel controls scroll above it.

**Screen readers and semantics**

- `<svg id="map" role="img" tabindex="0" aria-label="Interactive map of {country}: {n} {units} coloured by {mode}. {navigation hint}">`; shapes carry no `<title>` children and are not focusable, so the map is one object instead of 650. Update the label for mode/detail/count changes; announce selection through the `aria-live="polite"` region rather than re-labelling the focused SVG (the prototype also includes the selected name in the SVG label; production can drop that to avoid double announcements).
- `aria-describedby` points at a short sr-only help paragraph (arrow keys, +/−, 0, Esc).
- Live region announcements:
  - District: “Hendon selected. Labour 40.2 percent, less than 0.1 points ahead of Conservative.” (one decimal of the true value; if under 0.1 say “less than 0.1 points ahead of …” — the prototype rounds to “0.0” and should adopt this in production). Arrow-key moves append “Use arrow keys to move again.”
  - Aggregate: “Yorkshire and the Humber selected. Labour won the most seats, 43 of 54.”
  - Close: “Result closed.”
- Seat bar: `role="img"` with full comma-separated list and majority sentence. Tabs/panels use the standard tablist/tab/tabpanel pattern with `aria-controls`, `aria-labelledby`, `tabindex` roving. Panels have `tabindex="0"` when they contain no focusable start? Only if needed; the rail scroll container is not a tab stop itself.
- Legend: semantic list for swatches; gradient ticks are text (`aria-hidden` bar). Keys are text + patterned swatch (not colour alone).
- Search: `role="combobox"` on the input with `aria-expanded`, `aria-controls`, `aria-autocomplete="list"`, `aria-activedescendant`; listbox with grouped options and `aria-selected`; empty state is plain text. Result option meta text is not colour-coded.
- Tooltip is `aria-hidden` (duplicate of card/Places text); tooltips are dismissible by moving the pointer and never the only source of information.
- Tooltip/hover information always exists in: detail panel (on click), Places list (name + meta), search, legend, card stats. Hover is never required.

**Colour and contrast**

- Text contrast: verify with a contrast helper in CI-style checks; the tokens above were measured: ink/paper 15.1:1, ink-2/paper 6.8:1, ink-3/paper 5.31:1 (set to `#5e6772`; the first prototype's `#6b7480` was 4.38:1 and was replaced), white on ink 16.4:1, white on talks button 6.9:1, note text 8.1:1, attribution 7.0:1. Minimum text size 10.5 px is used only for non-essential captions with ≥4.5:1; consider bumping fine print to 11 px in production.
- Party colours are arbitrary candidate hex values. Seat-bar counts choose the higher-contrast of white/ink and are omitted from a segment when neither reaches 4.5:1; the numbers remain in the aria-label, legend/Results tab. Map shapes never carry text except labels with white halos and ink text; party names are always written next to swatches in the legend, card, Places and tooltips.
- Colour is never the only carrier of meaning: hatches for no result / not on ballot, numeric ticks on gradients, numbers on tiles, text result lines, winner/lead/amount stated in tooltip, card and announcement; the Places list and search give a complete non-visual enumeration. In the prototype, Labour not standing in Northern Ireland is shown both by the hatch and the “Not on ballot” legend key and tooltip text.
- Do not rely on party hues being distinguishable for colour-blind users (e.g. Green Party / Plaid Cymru / SDLP / Sinn Féin are all greens in the mock palette, and live rosters can produce near-identical colours). Because the text equivalents exist, this passes 1.4.1; for 1.4.11 non-text contrast, map polygon boundaries are 0.75 px white seams against a pale canvas and hover/selection use ink strokes ≥2 px, and the party fill may sit close to the canvas in lightness. If we want stronger colour-blind support later, add an optional “party patterns” toggle (hatch per party) — do not block v1 on it.
- Touch/pointer: targets ≥36 px (controls, buttons), 32 px minimum chips (bump to 36 px in production), spacing ≥6 px; hover-only states are duplicated by focus/click.

**Motion, zoom, reflow**

- `prefers-reduced-motion: reduce`: zoom/reset jumps instantly (no tween), no transitions; the prototype already does this and CSS sets transition durations to ~0.
- Map can be zoomed to 14× fit (mouse, buttons, keyboard); labels stay constant pixel size because they are HTML overlays, so users can zoom without text shrinking or giant labels.
- Text/zoom at 200%: the rail scrolls; the seat bar segments shrink (numbers drop out), tabs scroll horizontally; overlays (search, controls, legend) remain within the stage. Check at 320 CSS px width equivalent; the mobile layout is designed for 390 px and should be tested at 320 px.
- Screen orientation changes: ResizeObserver refits/keeps view; no fixed heights hard-coded in JS.

**Production DOM-order note**

The prototype nests everything inside `<aside class="rail">` and uses CSS `display: contents` + `order` on mobile; this makes visual order header → map → tabs → panel while DOM/tab order is header → tabs → panel → search/map. Production should instead render siblings in reading order — `header`, `stage (search, map, controls, legend)`, `tabs`, `panel`, `footer` — and place them into the rail/column grid with named grid areas (`grid-template-areas: "head stage" "tabs stage" "panel stage" "foot stage"` on desktop; single column in DOM order on mobile). `display: contents` is then unnecessary, tab order matches sighted reading order everywhere, and the same markup works at every breakpoint. This is a small change from the prototype and should be followed in implementation.

---

## 13. Performance for 650 SVG paths

Measured facts about the bundled data (Node, no browser timing claimed):

- UK: 650 districts, 171,234 characters of path data, 744 subpaths (`M` commands), ~1.1 subpaths per district, only `M`/`L`/`Z` commands, average ~23 commands per district. Bounding box x 319–682, y 13–687 in a 1000×700 user space.
- Belgium: 11 districts, ~79k chars (~600 commands per district). Israel: 15 districts, ~32k chars. Singapore: 55 districts, ~19k chars. `districts.json` is bundled, never fetched at runtime.
- All shapes participate in every view; there is no tiled loading. The dataset is trivially small for modern browsers if we avoid obvious traps.

Design/implementation rules:

1. **One React node per shape, memoised.** `AtlasShapes` is `React.memo` on `(paths, detail, metricVersion)`; it renders `<path data-id>` once per selector unit. Selection/hover do not change shape attributes in React. Colour-mode, party and Detail changes update only the `fill` attribute (or re-render the memoised shapes group) — no layout thrash, no state per path.
2. **Event delegation.** Attach `pointerdown/move/up`, `dblclick`, `wheel` and `focus` handlers once to the `<svg>` (and pointer events to the stage), read `event.target.closest('[data-id]')`, and keep hover/selection state in refs (hover) or a single state atom (selection). Do not attach 650 click/hover handlers and do not set React state on pointermove.
3. **Hover via CSS, outline via one overlay.** `.shape:hover` changes stroke only. Hover outline and selected outline are separate `<path>` elements (`#hoverline`, `#overlay`), each with the concatenated `d` of the affected unit (for aggregates join member path strings with a space). No per-path `<title>`, no SVG filters, no `drop-shadow`, no per-path CSS transitions on large fills while dragging.
4. **ViewBox/transform on the SVG.** Pan and zoom update the `viewBox` attribute through a ref (or a single lightweight state with rAF coalescing); during drags, do not run React renders. HTML labels are recomputed inside `requestAnimationFrame` at most once per frame. `vector-effect: non-scaling-stroke` keeps seams and overlays crisp at all zooms.
5. **Labels on demand.** Only region/nation labels (≤12) plus zoomed-in district labels are DOM nodes; placement is greedy (O(n × placed)) with bounding boxes estimated from name length, and only labels inside the viewport are created. Hover tooltips are a single element.
6. **Avoid `patternUnits` rescaling cost per shape.** One `<pattern>` with `patternUnits="userSpaceOnUse"` and a `patternTransform` scale that is updated only when the view changes; hatched shapes reference `url(#hatch)`.
7. **Cheap aggregates.** Region/nation sums iterate 650 districts once, memoised on `(state.districtResults, state.candidates)`; search runs on normalized names (precomputed once). Highlights are computed once per result.
8. **Places list.** 650 buttons are fine as plain DOM, but keep the input uncontrolled by the list (rebuild only the list on filter, preserving focus), and render rows as simple buttons. If the list grows or mobile INP suffers, wrap with `content-visibility: auto; contain-intrinsic-size` on rows; a phase-2 option is to cap the unfiltered list at 100 with “Show all 650”.
9. **Reduced motion & transitions.** One 230 ms rAF tween for programmatic zoom; no animations otherwise. Wheel zoom and drags are immediate. ResizeObserver callbacks rAF-coalesce the fit recompute.
10. **Bundle.** No new dependencies, no tile library, no d3/geo libs. Prototype-style logic can live in a ~350-line pure module + ~10 small components; the bulk of visual code is CSS under `.atlas`.

Budget to verify in the real app with React DevTools/performance panel: selecting a district triggers only the detail card, overlay, labels and aria updates (not a shapes re-render); switching colour modes does ≤650 attribute writes; wheel/drag keeps >50 fps on a mid-range laptop and does not re-render the rail panels.

---

## 14. Component and file plan

All paths under `playground/`. No new npm dependencies.

| Path | Type | Responsibility |
| --- | --- | --- |
| `src/lib/resultsSummary.ts` | new (extracted) | Pure `summarizeResults(state)` shared by Briefing and Atlas; move the inline logic from `ResultsView.tsx` unchanged |
| `src/lib/resultsAtlas.ts` | new | Pure model: build districts/aggregates from `CountryDistricts` + `DistrictElectionResult` + candidates; `rawShare`, `lead`, `movedShare`, `seatLeader`; fills per mode; share/squeeze scales and ticks; highlights; fit/bounds parsing; search index; label anchors with overrides and centroid fallback; unit labels; formatting helpers (`leadText`, pluralization). No React imports |
| `src/lib/resultsAtlas.data.ts` (optional) | new | Per-country display overrides: unit labels (`Constituencies`, `Provinces`, …), short region labels, hand-placed region label anchors. Kept separate from logic so contributors can tune without touching algorithms |
| `src/hooks/useAtlasView.ts` | new | View state for the map stage: view box `{cx, cy, w}`, fit bounds, ResizeObserver, pan/zoom animation (respecting reduced motion), pointer/wheel handlers, keyboard direction search hooks; accepts a ref to the stage and bounds |
| `src/components/atlas/AtlasResultsView.tsx` | new | Shell: reads `state`/`actions` (or receives `summary`), owns UI state (`tab`, `mode`, `party`, `detail`, `selected`, `labels`, `railCollapsed`, `graphView`), switches Atlas/Briefing via parent callback, composes rail + stage |
| `src/components/atlas/AtlasRail.tsx` | new | Header, seat bar, tabs, body/panel/detail slot, footer; desktop rail + mobile stack markup |
| `src/components/atlas/AtlasSeatBar.tsx` | new | Stacked seat bar, in-segment labels with contrast/fit rules, 50% tick, aria-label, majority caption |
| `src/components/atlas/AtlasMapTab.tsx` | new | Colour chips, party chips, detail control, display toggle, highlights, fine print, shortcuts |
| `src/components/atlas/AtlasMap.tsx` | new | `<svg>` stage: patterns, shapes, overlay, hover path, pointer/keyboard wiring, search/controls/legend/attribution slots; owns `useAtlasView` |
| `src/components/atlas/AtlasShapes.tsx` | new (memo) | `<g>` of paths; fill application; hatch references |
| `src/components/atlas/AtlasLabels.tsx` | new | HTML label overlay with collision placement (pure placement helper in `resultsAtlas.ts` or hook) |
| `src/components/atlas/AtlasSearch.tsx` | new | Combobox, grouped listbox, keyboard handling |
| `src/components/atlas/AtlasMapControls.tsx` | new | Zoom/reset/labels buttons + icons (inline SVG; no icon package) |
| `src/components/atlas/AtlasLegend.tsx` | new | Mode-specific legend (swatches, gradients, ticks, keys); mobile collapse overlay |
| `src/components/atlas/AtlasDetailPanel.tsx` | new | District FPTP/PR, region, nation card body + Back/Close; rendered in rail or bottom sheet |
| `src/components/atlas/AtlasResultsTab.tsx`, `AtlasCoalitionTab.tsx`, `AtlasBlocsTab.tsx`, `AtlasPlacesTab.tsx` | new | Tab contents; Results reuses the shared standings renderer; Coalition mounts `CabinetView` when complete; Blocs mounts existing bloc UI + `VoterFlowSankey`; Places owns filter/list |
| `src/components/atlas/AtlasNotePlate.tsx` (name TBD) | new | Small wrapper that puts dark existing visualisations (`ParliamentChart`, Sankey, block bars) on an ink plate inside light panels |
| `src/components/BriefingResultsView.tsx` | new (moved) | Current `ResultsView.tsx` JSX/logic, importing `summarizeResults`; keeps its dark look and existing buttons. Rename `ResultsView.tsx` contents into it |
| `src/components/ResultsView.tsx` | modified | Thin switcher: computes `summary`, holds `view: 'atlas' | 'briefing'`, default `'atlas'` when `summary.districtMode && state.districtResults`, renders `AtlasResultsView` or `BriefingResultsView`, passes `onViewChange` |
| `src/components/DistrictResultsPanel.tsx`, `DistrictMap.tsx` | kept | Unchanged; DistrictResultsPanel remains only in Briefing until retired. DistrictMap stays for MainMenu/CampaignSetup preview |
| `src/app/globals.css` | modified | Add a clearly scoped `.atlas { … }` section: tokens, light controls, rail, stage overlays, responsive rules, focus styles, reduced motion already global. Keep existing dark utilities untouched |
| `scripts/verify-atlas.mjs` (optional, recommended) | new | Node/esbuild harness (like `scripts/verify-uk-districts.mjs`) importing the pure module and asserting: every country builds; UK has 650 districts / 12 regions / 4 nations; FPTP seats sum to 650; PR group seats equal `totalSeats`; fills for all four modes are valid CSS/hatch; highs are valid districts; no-result units excluded; label anchors exist |
| `docs/district-elections.md` | modified later | Update the results sentence and verification checklist when Atlas ships (not in this design change) |

No changes to `src/types/districts.ts`, `src/types/game.ts`, the reducer, saves or `SAVE_VERSION` are required. If a helper is missing later (e.g. a per-district turnout field), that is a deliberate simulation change with its own docs and save handling, not part of this UI work.

---

## 15. Phased implementation

**Phase 0 — Extract, no visual change**
- Create `src/lib/resultsSummary.ts`; move standings/action logic out of `ResultsView.tsx`; extract `BriefingResultsView.tsx`; `ResultsView.tsx` renders Briefing only.
- Checks: `npm run typecheck`, `npm run build`, `npm run validate:data`; results screen visually identical in national and district modes; coalition CTA and graph modal behave the same.
- Exit: no duplicated summary logic remains in the results view.

**Phase 1 — Atlas shell for FPTP (UK first)**
- `resultsAtlas.ts` model + `useAtlasView`; Atlas results view with header/seat bar, Map tab (Winner + Lead modes; Detail Constituencies/Regions/Nations), legend, search, controls (zoom/reset/labels), highlights, Places tab, detail panel (district + aggregate).
- Default Atlas for `district-fptp` with results; Briefing toggle; national PR, PR modes and missing `districtResults` remain on Briefing.
- Mobile/tablet layout from the start (header → map → tabs → panel → footer, bottom sheet, collapsed legend).
- Checks: manual checklist §17 in UK FPTP; keyboard-only pass; `prefers-reduced-motion`; 320 px, 390 px, 820 px, 1024 px, 1280 px, 1600 px; old district saves load.
- Exit: a player can complete a UK FPTP campaign and see everything the old panel showed, plus the atlas.

**Phase 2 — Remaining map modes and polish**
- Party share (picker, scale, not-on-ballot hatch), Squeeze (availability rules, data-driven scale); highlight list complete (squeeze + player-specific cards); tooltips per mode; zoom-to-unit/pan reveal; label collision + district zoom labels; option to add pinch-zoom.
- Checks: visual pass with real rosters (party colours vary; some parties have no seats; leaders/near-ties), build & typecheck.
- Exit: all four modes validated against real game results, not only 2024 mock data.

**Phase 3 — Tab parity with existing results**
- Results tab (standings shared table + graphs buttons + Parliament plate), Coalition tab (`CabinetView`, coalition complete state, CTA states), Blocs tab (blocs + Sankey), graph modal triggers; `needsTalks`/coalition-complete paths exercised through real play.
- Optionally retire `DistrictResultsPanel` from Briefing in favour of an “Open Atlas” link; keep Briefing for national PR and as a fallback.
- Checks: full results checklist from `AGENTS.md` (majority/minority, coalition complete, failed mandate, continue campaign, snap election), no regressions in Briefing.
- Exit: feature parity; Atlas can be the only district results UI.

**Phase 4 — District PR countries (Belgium, Israel, Singapore) and refinements**
- PR groups/seat cards, regional seat allocation, three-seat-limit copy, hide Squeeze, hide Detail when single-level; Singapore 55/5 levels; optional “Local vote leader” chip; optional PNG download; optional national-PR shell (not planned).
- Checks: each PR country end-to-end; seat sums equal `totalSeats`; no group-seat metadata leaks into FPTP.
- Exit: Atlas works for all district modes or is explicitly scoped to UK FPTP with the toggle hidden elsewhere if quality is not there yet.

Suggested PR split: Phase 0+1 as one PR (or two small ones), Phase 2 as a follow-up; Phases 3–4 can be separate issues. Every phase ships behind the existing `ResultsView` route with no save changes.

---

## 16. Risks, trade-offs and open decisions

| Risk / trade-off | Mitigation / recommendation |
| --- | --- |
| Ostrakon's wow factor comes from thousands of coloured units and neighbour context; Belgium/Israel have 11/15 districts and our canvas has no surrounding geography | UK FPTP is the flagship. Keep the same design for all district modes, but expect the map to feel sparser for small countries; Singapore's planning areas (55) are an acceptable middle ground. Do not invent sub-district data |
| Aggregated “Regions” reuse district polygons, so internal seams remain and the selected region is a halo + wash rather than a clean outline | Accept as a stated limitation; labels carry the aggregation. If dissolved region geometry is ever needed, add simplified region paths as data with provenance |
| Region-level “winner” (most seats) and shade/lead (vote lead) can come from different parties in theory | Use vote top1−top2 for the shade/lead as documented; card and note state exactly that. At district detail there is no mismatch (seat = vote winner in FPTP) |
| Arbitrary party colours can fail contrast (seat counts, fills on pale canvas, similar hues) | In-segment counts require 4.5:1 with the better of white/ink; numbers exist in aria-label/table; ink hover seams; text equivalents everywhere. Avoid baking the prototype's party palette into the app |
| Light Atlas inside a dark game may feel like leaving the game | Results is already a terminal screen with its own register; the Ostrakon look is the point of the request. Keep the change scoped to `phase === 'results'`, preserve Briefing via toggle. If the transition feels abrupt, add a short paper-coloured fade-in (respect reduced motion) |
| Two results views drift while both exist | Shared `resultsSummary` and extracted subcomponents from Phase 0; Atlas reuses dark components via plates rather than forking them; retire the old district panel once parity is reached |
| Highlighting / squashing states at 650 units can hide bugs in label anchors for non-UK countries | Centroid fallback; labels are presentation only (never required for functionality); verify per-country in Phase 4 |
| Wheel-zoom hijacks scrolling on trackpads | Map is full-stage on desktop where the rail is the scroller; keep wheel zoom only over the stage, prevent default there only. On mobile/tablet use buttons (no wheel). Consider requiring Ctrl/Cmd for wheel zoom if trackpad testing shows friction |
| Focus/reading order on mobile if prototype markup is copied directly | Use the sibling DOM-order + grid-areas structure from §12 |
| 2024 reference results in the prototype could be mistaken for game results | Prototype banner says “Prototype”, meta says mock; all screenshots are explicitly design mockups; the prototype is not committed or wired in |
| `rawVotes` missing in older saves / PR | Availability gating for Squeeze; per-district hatch if partial; no mode crashing |
| Seat-bar numbers inside tiny party segments become noise | Only show counts when width and contrast allow; full numbers in legend/table/aria |

**Open decisions for the user**

1. Default view: Atlas by default for district modes, Briefing one click away — confirm this, or prefer Briefing as default with an explicit “Open Atlas” button.
2. Do we ship Atlas for Belgium/Israel/Singapore at the same time as UK, or UK FPTP first and PR countries in Phase 4?
3. Is the light editorial theme scoped to the results screen acceptable, or should we explore a dark-rail + pale-map hybrid next?
4. Region labels: okay to use map-only short labels (“Yorkshire & Humber”) and hand-tuned anchors, with full names everywhere else?
5. Confirmation that “Party share” means first-choice (pre-squeeze) votes and that “Squeeze” deserves Ostrakon's Turnout slot, with no Turnout map mode until a real field exists.
6. Is the rail detail panel (instead of a floating card over the map) acceptable? It protects the map at 1024–1280 px but is a deliberate departure from Ostrakon's overlay-only chrome.

---

## 17. Verification checklist for implementation

- `npm run validate:data`, `npm run typecheck`, `npm run build` from `playground/`.
- UK FPTP campaign: Atlas is default; all 650 shapes selectable by mouse and by keyboard arrows; regions (12) and nations (4) aggregate correctly; seat bar sums to 650 and matches `districtResults.seatsByParty`; majority line = 326.
- Colour modes: Winner/Party share/Lead/Squeeze each change fills, note and legend; Party share defaults to player party and persists across party switches; a party not standing in a region is hatched and described; Squeeze uses `movedShare` and hides in PR; `<0.1` and exact ties render sanely.
- Existing flows: majority → Continue Playing; no majority → CTA opens CoalitionFormation, completing a coalition returns to Atlas with Coalition tab cabinet and footer status; snap-election badge; Share/Reset links; graph buttons open the existing modal; Blocs and Sankey match Briefing.
- View toggle: Atlas ⇄ Briefing keeps results and actions identical; national PR never shows Atlas; older district saves without `rawVotes`/new fields load.
- Accessibility: keyboard-only pass for search, tabs, chips, detail, zoom, map arrows, close; VoiceOver/NVDA smoke for map label, live region, seat bar, combobox, tabs; 200% zoom at 320 px; reduced motion; focus always visible; no errors in console.
- Responsive: 320/390/768/820/1024/1280/1440/1920 widths; mobile bottom sheet, legend overlay, sticky tab bar and fixed CTA do not overlap the focused control; rotate while detail is open; collapse rail on desktop then resize below 1024 px.
- Performance: no React re-render of 650 paths on hover/selection; wheel/drag smooth; no memory growth after 50 mode switches and selections.
- Data honesty: no invented turnout/swing/sub-district units; attribution matches `config.source`; UK `groups[].seats` never displayed in FPTP.

---

## 18. Prototype notes

- File: `/tmp/opencode/ostrakon-results-prototype.html` (self-contained, ~606 KB including the embedded UK geometry and reference shares; no network requests, no external fonts).
- Implemented and exercised with headless Chromium: light Atlas shell, collapsible rail, seat bar + majority caption, all five tabs (Map, Results, Coalition placeholder, Blocs placeholder, Places), four colour modes incl. party picker, three UK detail levels, search combobox, zoom (wheel, buttons, double-click, keyboard), drag panning, hover tooltips, region labels with collision avoidance + zoomed district labels, legend variants, computed highlights, rail detail panel for districts and aggregates, mobile bottom sheet, mobile legend overlay, keyboard map navigation, live region, Esc/back focus returns, reduced-motion fallbacks. No console or page errors in the tested flows.
- Not implemented (intentionally): real game wiring, district-PR cards, Blocs/Coalition real components, Briefing view, national-PR shell, PNG download, pinch-zoom, 2024 turnout. The Bar/Results numbers come from the reference shares with tactical squeeze applied, not from a simulated campaign.
- Trade-offs visible in the screenshots: pale canvas can look emptier than Ostrakon's neighbour-filled canvas; the UK at fit has generous empty space left/right; region selection uses a halo + wash because no dissolved outlines exist; the simulated squeeze formula moves at most 5.5% of the first-choice vote in the reference data, so the Squeeze legend uses a data-driven 0–8+ scale instead of a fixed 0–20 scale; the prototype primary palette was tuned for contrast (Labour red `#cf3c34`, Plaid `#27795c`) and those values must not be hard-coded in the app.
