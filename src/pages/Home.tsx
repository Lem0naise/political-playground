import { lazy } from 'react';
import CampaignSetup from '@/components/CampaignSetup';
import { useGame } from '@/contexts/GameContext';

const CampaignView = lazy(() => import('@/components/CampaignView'));
const ResultsView = lazy(() => import('@/components/ResultsView'));
const CoalitionFormation = lazy(() => import('@/components/CoalitionFormation'));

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
