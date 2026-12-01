import CampaignSetup from '@/components/CampaignSetup';
import CampaignView from '@/components/CampaignView';
import ResultsView from '@/components/ResultsView';
import CoalitionFormation from '@/components/CoalitionFormation';
import { useGame } from '@/contexts/GameContext';
import { isCampaignPhase } from '@/lib/campaignSaves';
import { exportSaveGame } from '@/lib/saveManager';

const SAVE_STATUS = {
  idle: '',
  saving: 'Saving campaign…',
  saved: 'Saved on this device',
  failed: 'Autosave could not write to browser storage. Export a save file to keep this progress.',
  conflict: 'This campaign was saved in another tab. Export a save file to keep your progress in this tab.',
};

export default function Home() {
  const { state, autosaveStatus } = useGame();

  const renderCurrentPhase = () => {
    switch (state.phase) {
      case 'setup':
      case 'party-selection':
      case 'partyMerging':
      case 'player-selection':
        return <CampaignSetup />;
      case 'campaign':
        return <CampaignView />;
      case 'coalition':
        return <CoalitionFormation />;
      case 'results':
        return <ResultsView />;
      default:
        return <CampaignSetup />;
    }
  };

  return (
    <main className="min-h-screen">
      {isCampaignPhase(state.phase) && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-300">
          <span role="status">{SAVE_STATUS[autosaveStatus]}</span>
          <button type="button" className="setup-secondary px-3 py-1 text-sm" onClick={() => exportSaveGame(state)}>
            Export save file
          </button>
        </div>
      )}
      {renderCurrentPhase()}
    </main>
  );
}
