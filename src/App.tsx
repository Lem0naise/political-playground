import { lazy, Suspense, useEffect } from 'react';
import { DISCORD_INVITE, track } from '@/lib/analytics';
import { Link, Routes, Route } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { exportSaveGame } from '@/lib/saveManager';
import { isCampaignPhase } from '@/lib/campaignSaves';
import { isDistrictMode } from '@/lib/districts';
import { VERSION } from '@/lib/version';
import { GameProvider, useGame } from '@/contexts/GameContext';
import SiteHeader from '@/components/SiteHeader';
import ThemeToggle from '@/components/ThemeToggle';
import Home from '@/pages/Home';
const Credits = lazy(() => import('@/pages/Credits'));
const Methodology = lazy(() => import('@/pages/Methodology'));

export default function App() {
  const siteTitle = "The Political Playground - Fictional Election Simulator";
  const siteDesc = "If the Political Compass is not enough, try The Political Playground. Master the 7-axis voter simulation - strategy, polling, and political maneuvers in a deep, logic-driven campaign simulator.";
  const siteUrl = "https://polplay.app";

  // Structured Data for Google Search Results
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "The Political Playground",
    "operatingSystem": "Web",
    "applicationCategory": "GameApplication",
    "genre": "Strategy, Simulation",
    "description": siteDesc,
    "codeRepository": "https://github.com/Lem0naise/political-playground/",
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "USD"
    }
  };

  return (
    <GameProvider>
      <Helmet>
        {/* Standard SEO */}
        <title>{siteTitle}</title>
        <meta name="description" content={siteDesc} />
        <meta name="keywords" content="election simulator, political strategy game, 7-axis political model, voter simulation, campaign manager game, grand strategy politics" />
        <link rel="canonical" href={siteUrl} />

        {/* Open Graph / Facebook / Discord */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content={siteUrl} />
        <meta property="og:title" content={siteTitle} />
        <meta property="og:description" content={siteDesc} />

        {/* Twitter */}
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={siteTitle} />
        <meta name="twitter:description" content={siteDesc} />

        {/* Structured Data Script */}
        <script type="application/ld+json">
          {JSON.stringify(jsonLd)}
        </script>
      </Helmet>

      <SiteShell />
    </GameProvider>
  );
}

function SiteShell() {
  const { state } = useGame();
  const isResults = state.phase === 'results';
  const isCoalition = state.phase === 'coalition';
  // The Results Atlas and presidential results own their in-header theme
  // toggle; the paper briefing uses the floating toggle.
  const atlasResults = isResults && state.campaignType !== 'presidential'
    && isDistrictMode(state.electoralSystem?.mode) && !!state.districtResults;
  const presidentialResults = isResults && state.campaignType === 'presidential' && !!state.presidential;

  // Phase changes (e.g. setup -> campaign) can happen while the page is
  // scrolled to a start button; start each new screen at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [state.phase]);

  return (
    <div className="site-page flex min-h-screen flex-col">
      {isResults ? (
        !atlasResults && !presidentialResults && (
          <div className="site-theme-floating">
            <ThemeToggle compact />
          </div>
        )
      ) : (
        <SiteHeader compact={isCoalition} />
      )}

      <div className="flex-1">
        <Suspense fallback={<p role="status" className="site-container py-8">Loading page…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/credits" element={<Credits />} />
            <Route path="/methodology" element={<Methodology />} />
          </Routes>
        </Suspense>
      </div>

      <SiteFooter />
    </div>
  );
}

function SiteFooter() {
  const { state, autosaveStatus } = useGame();
  const inCampaign = isCampaignPhase(state.phase);
  const saveStatus: Record<typeof autosaveStatus, string> = {
    idle: '',
    saving: 'Saving campaign…',
    saved: 'Saved on this device',
    failed: 'Autosave could not write to browser storage. Export a save file to keep this progress.',
    conflict: 'This campaign was saved in another tab. Export a save file to keep your progress in this tab.',
  };

  return (
    <footer className="site-footer">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
        {inCampaign && <>
          <span role="status" className="site-muted text-center text-sm empty:hidden">{saveStatus[autosaveStatus]}</span>
          <button type="button" className="site-btn-action" onClick={() => exportSaveGame(state)}>Export save file</button>
        </>}
        <a
          href={DISCORD_INVITE}
          onClick={() => track('discord_click_footer')}
          target="_blank"
          rel="noopener noreferrer"
          className="site-btn-discord"
        >
          Join Discord
        </a>
        <a
          href="https://ko-fi.com/indigonolan"
          target="_blank"
          rel="noopener noreferrer"
          className="site-footer-link"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5Z"></path><path d="M16 11h2a2.5 2.5 0 0 1 0 5h-2"></path><path d="M10 16.2s-2.3-1.35-2.3-2.75a1.3 1.3 0 0 1 2.3-.85 1.3 1.3 0 0 1 2.3.85c0 1.4-2.3 2.75-2.3 2.75Z"></path></svg>
          Support on Ko-fi
        </a>
        <a
          href="https://github.com/Lem0naise/political-playground/"
          target="_blank"
          rel="noopener noreferrer"
          className="site-footer-link"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path></svg>
          Contribute (add your own country or party!)
        </a>
        <Link to="/methodology" className="site-footer-link">
          Electoral systems &amp; methodology
        </Link>
        <Link to="/credits" className="site-footer-link">
          Credits &amp; map sources
        </Link>
      </div>
      <div className="site-footer-rule mx-auto mt-4 flex max-w-7xl flex-wrap justify-center gap-x-4 gap-y-1 pt-3 text-center text-xs">
        <span>Political Playground © 2025–2026</span>
        <span>Fictional election simulator</span>
        <span>Created by <a className="underline hover:opacity-80" href="https://indigo.spot">Indigo Nolan</a></span>
        <span className="site-tabular">Version {VERSION}</span>
      </div>
    </footer>
  );
}
