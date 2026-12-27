# Design System — The Political Playground

This document describes the shared visual system implemented in `src/app/site.css`, `src/lib/theme.ts`, `src/components/SiteHeader.tsx`, and `src/components/ThemeToggle.tsx`.

## Direction

The UI aims for a calm, editorial **website** feel rather than a dark game dashboard, blending:

- **Ostrakon**: warm paper surfaces, crisp charcoal ink, hairline rules, subtle cool canvas wash, and high-legibility typography (`Outfit`, `tabular-nums` for figures).
- **The New Campaign Trail**: structured masthead/eyebrow hierarchy, clear briefing headers, compact campaign timeline strip, and civic crimson/navy accents.
- **Original Political Playground**: preserves the deep slate and gold palette when switched to **Dark** theme, plus newspaper-style newsroom cards and dark inset panels for legacy charts.

## Theme Switching & Persistence

- Implemented in `src/lib/theme.ts`.
- **Default theme**: `light` (editorial paper/ink).
- **Attribute**: sets `data-theme="light" | "dark"` and `style.colorScheme` on `document.documentElement`.
- **Persistence**: stored safely in `localStorage` under `polplay-theme` (guarded with `try/catch` for restricted storage or private browsing).
- **Sync**: broadcasts `polplay:theme-change` within the tab and listens to `storage` events across tabs so multiple `ThemeToggle` instances stay aligned.
- **Early initialization**: `initTheme()` runs in `src/main.tsx` before React renders to prevent theme flashing.

## Editorial Typography

- `--site-font-editorial` is the single shared editorial serif token: `Georgia, 'Times New Roman', serif`. It is applied through `.site-display-editorial` / `.site-home-hero-lede` only on the front page’s hero tagline (the page `h1`), reusing the same system stack as the newspaper styles; no external font is loaded. `Outfit` remains the UI/body face everywhere else.
- The home shell uses `.site-home` (`max-width: 82rem`), shared by `SiteHeader` on setup steps so the header and front page align. Campaign pages keep `.site-container-wide`.

## Core Tokens (`src/app/site.css`)

| Token | Light | Dark | Purpose |
| --- | --- | --- | --- |
| `--site-bg` | `#f3f1eb` | `#0f172a` | Page canvas |
| `--site-surface` | `#fbfaf6` | `#1e293b` | Primary cards, sticky chrome, header |
| `--site-surface-muted` | `#efede7` | `#162032` | Nested cards, timeline tracks, hover rows |
| `--site-surface-strong` | `#e5e1d7` | `#29364a` | Stronger hover / disabled fills |
| `--site-ink` | `#1c2025` | `#f8fafc` | Primary headings and body text |
| `--site-ink-secondary` | `#3e4852` | `#e2e8f0` | Descriptions and secondary prose |
| `--site-muted` | `#555f6a` | `#94a3b8` | Eyebrows, captions, metadata |
| `--site-border` | `rgba(28, 32, 37, 0.14)` | `#334155` | Hairline rules and card borders |
| `--site-border-strong` | `rgba(28, 32, 37, 0.28)` | `#4b5c74` | Inputs, secondary buttons, radio cards |
| `--site-accent` | `#a61b29` | `#b91c1c` | Primary CTA fill |
| `--site-accent-ink` | `#881521` | `#fde047` | Highlighted contextual text |
| `--site-focus` | `#1f5fd6` | `#fde047` | Keyboard focus ring |
| `--site-selected-bg` | `#ece7dc` | `rgba(250, 204, 21, 0.1)` | Selected card / pressed toggle fill |
| `--site-amber-bg` / `--site-amber-ink` | `#f9f0df` / `#6a3d10` | dark amber / `#fef3c7` | Snap election & collapse notices |
| `--site-danger-bg` / `--site-danger-ink` | `#fdf2f2` / `#861822` | dark red / `#fecaca` | Error banners and destructive hover |

## Shell & Conditional Framing

- `src/App.tsx` wraps the app in `.site-page` with:
  - `SiteHeader` on setup, party selection, campaign, and (compact) coalition screens.
  - No global header above the full-screen `results` phase (so Results Atlas keeps its own rail header); instead, a compact floating `ThemeToggle` sits at the top-right corner (`z-45`).
  - Shared `SiteFooter` themed via `.site-footer` tokens across screens.

## Shared Classes

- Layout: `.site-page`, `.site-home`, `.site-container`, `.site-container-wide`, `.site-header`, `.site-footer`
- Front page: `.site-home-hero`, `.site-display-editorial`, `.site-home-hero-lede`, `.site-hero-map`, `.site-recent-strip`, `.country-grid`, `.country-card`, `.country-emblem`, `.country-tag`
- Overlays: `.paper-modal-backdrop` / `.paper-modal` (also used by the All saves dialog) and `.site-busy-overlay` / `.site-busy-card` for heavy synchronous setup work (`aria-busy`, live `role="status"`, indeterminate progress, reduced-motion fallbacks)
- Surfaces: `.site-card`, `.site-card-flat`, `.site-card-muted`, `.site-community-card`
- Typography: `.site-display`, `.site-eyebrow`, `.site-ink-secondary`, `.site-muted`, `.site-accent-text`, `.site-tabular`, `.site-masthead-rule`
- Controls: `.site-btn-primary`, `.site-btn-secondary`, `.site-btn-action`, `.site-btn-danger`, `.site-btn-ghost`, `.site-btn-discord`, `.site-input`, `.site-choice-card`, `.site-theme-toggle`
- Notices & progress: `.site-notice-amber`, `.site-notice-danger`, `.site-progress-track`, `.site-progress-fill`, `.site-pill-date`, `.site-pill-countdown`
- Country metadata helpers: `src/lib/countryCategories.ts` (explicit Modern/Historical/Fictional classification used for Historical/Fictional card tags; every other shipped country including the EU is Modern) and `src/lib/countryMetadata.ts` (display names, local SVG emblem palettes/monograms, factual card tags). Emblems are deliberately not flag reproductions and never use flag emoji or external assets.
- Decision choice cues: `src/lib/decisionCues.ts` maps an `EventChoice.effect` to a qualitative lean using dominant axes only; the Decision Card exposes it through a low-emphasis info control (hover, focus, touch popover) without numbers or hidden consequences.
- Legacy inset surface: `.site-ink-plate` — intentional dark plate (`#141d2e` in light mode) wrapping unmigrated dark-only subcomponents so their hardcoded `slate-*`/`yellow-*` text retains strong contrast in light mode.

## Legacy Dark-Only Subcomponents (Follow-up Candidates)

These components were kept untouched to respect scope and preserve contrast via `.site-ink-plate` or their own dark page shells. They remain candidates for future token migration:

- `src/components/PartyEditor.tsx`
- `src/components/PartySelection.tsx`
- `src/components/PartyMerging.tsx`
- `src/components/DistrictMap.tsx`
- `src/components/CoalitionFormation.tsx`
- `src/components/BriefingResultsView.tsx` (now only used for non-district national vote-share results)
- `src/components/CabinetView.tsx`
- `src/components/PolicyAnnouncementDialog.tsx`
- `src/components/MergerDialog.tsx`
- `src/components/PollingGraphModal.tsx`
- `src/components/ParliamentChart.tsx`
- `src/components/IdeologyScatterPlot.tsx`
- `src/components/GovernmentTimeline.tsx`
- `src/components/VoterFlowSankey.tsx`
- `src/lib/ideologyProfiler.tsx` (inline badges use pastel text classes tuned for dark surfaces; currently wrapped in `.site-ink-plate` in `PlayerSelection.tsx`)

Migrated in the Campaign Desk pass: `LocalElectionsPanel.tsx` and `CampaignDebugMenu.tsx` use `--site-*` paper tokens. `PollResults.tsx` was removed in 6.0.0 and replaced by `CampaignSidebarPolls.tsx` and `CampaignSidebarBlocs.tsx`. `NewsFeed.tsx`, `EventModal.tsx`, `CampaignDeskBar.tsx`, `CampaignStage.tsx` and `CampaignSidebarTabs.tsx` use the editorial Campaign Desk styles in `src/app/campaign-desk.css`, `campaign-stage.css` and `campaign-sidebar.css`; see [Campaign Desk redesign](campaign-loop-redesign.md). In 6.0.0 the national-vote results briefing, coalition formation, policy/merger dialogs and campaign graphs also moved to the paper-and-ink theme via `src/app/paper-ui.css`, while Cabinet, Parliament, Sankey and ideology components remain on intentional dark ink plates.

Legacy CSS classes in `src/app/globals.css` (`.setup-primary`, `.setup-secondary`, `.setup-input`, `.campaign-board`, `.campaign-secondary`, `.campaign-graph-link`) are intentionally kept dark-compatible until those subcomponents are migrated. `.news-masonry` has been removed with the Campaign Desk news list.
