import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import ThemeToggle from '@/components/ThemeToggle';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { isCampaignPhase } from '@/lib/campaignSaves';
import { electionModeLabel } from '@/lib/districts';

interface SiteHeaderProps {
  compact?: boolean;
}

export default function SiteHeader({ compact = false }: SiteHeaderProps) {
  const { state, actions } = useGame();
  const inCampaign = isCampaignPhase(state.phase);
  const inActiveRun = state.phase === 'campaign' || state.phase === 'coalition';
  const showSetupStep = state.phase === 'party-selection' || state.phase === 'player-selection' || state.phase === 'partyMerging';
  const setupShell = state.phase === 'setup' || showSetupStep;

  const contextLabel = (() => {
    if (state.phase === 'campaign' && state.country) {
      const date = state.currentPoll > 0
        ? campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll))
        : null;
      return [state.country, date, state.playerCandidate?.party].filter(Boolean).join(' · ');
    }
    if (state.phase === 'coalition' && state.country) {
      return `${state.country} · Coalition talks`;
    }
    if (showSetupStep && state.country) {
      const mode = state.campaignType === 'presidential'
        ? 'Presidential election'
        : electionModeLabel(state.country, state.electoralSystem?.mode ?? 'national-pr');
      return `${state.country} · ${mode}`;
    }
    return 'Election Simulator';
  })();

  const [confirmReset, setConfirmReset] = useState(false);
  const handleNewCampaign = () => setConfirmReset(true);

  return (
    <header className={`site-header ${compact ? 'site-header-compact' : ''}`}>
      <div className={`${inCampaign ? 'site-container-wide' : setupShell ? 'site-home' : 'site-container'} site-header-inner`}>
        <div className="flex min-w-0 items-center gap-3">
          {inActiveRun || showSetupStep ? (
            <button type="button" onClick={handleNewCampaign} className="site-brand" aria-label="The Political Playground — return to home">
              <BrandMark />
              <span className="site-brand-name">The Political Playground</span>
            </button>
          ) : (
            <div className="site-brand">
              <BrandMark />
              <span className="site-brand-name">The Political Playground</span>
            </div>
          )}

          <span className="site-header-context" aria-hidden="true">
            <span className="site-header-divider" />
            <span className="truncate">{contextLabel}</span>
          </span>
        </div>

        <nav aria-label="Site navigation" className="site-nav">
          {inActiveRun && (
            <button type="button" onClick={handleNewCampaign} className="site-nav-btn">
              New campaign
            </button>
          )}
          <ThemeToggle compact={compact} />
        </nav>
      </div>
      {confirmReset && <ConfirmDialog
        title="Return to the main menu?"
        description={inActiveRun
          ? 'Your campaign is autosaved when browser storage is available.'
          : 'Your current party setup and edits will be discarded.'}
        action={inActiveRun ? 'Return to menu' : 'Discard setup'}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => { setConfirmReset(false); actions.resetGame(); }}
      />}
    </header>
  );
}

function BrandMark() {
  return (
    <span className="site-brand-mark" aria-hidden="true">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 17a8 8 0 0 1 16 0" />
        <path d="M8 17a4 4 0 0 1 8 0" />
        <line x1="3" y1="20" x2="21" y2="20" />
      </svg>
    </span>
  );
}
