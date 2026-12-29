import { lazy } from 'react';
import { useGame } from '@/contexts/GameContext';
import { isDistrictMode } from '@/lib/districts';
const AtlasResultsView = lazy(() => import('./AtlasResultsView'));
const BriefingResultsView = lazy(() => import('./BriefingResultsView'));
const PresidentialResultsView = lazy(() => import('./PresidentialResultsView'));

export default function ResultsView() {
  const { state } = useGame();
  if (state.campaignType === 'presidential' && state.presidential) {
    return <PresidentialResultsView />;
  }
  const atlasAvailable = isDistrictMode(state.electoralSystem?.mode) && !!state.districtResults;

  if (!atlasAvailable) {
    return <BriefingResultsView />;
  }
  return <AtlasResultsView />;
}
