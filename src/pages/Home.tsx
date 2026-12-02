import CampaignSetup from '@/components/CampaignSetup';
import CampaignView from '@/components/CampaignView';
import ResultsView from '@/components/ResultsView';
import CoalitionFormation from '@/components/CoalitionFormation';
import { useGame } from '@/contexts/GameContext';

export default function Home() {
  const { state } = useGame();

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
      {renderCurrentPhase()}
    </main>
  );
}
