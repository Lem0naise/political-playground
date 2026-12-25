import { useGame } from '@/contexts/GameContext';
import { isDistrictMode } from '@/lib/districts';
import AtlasResultsView from './AtlasResultsView';
import BriefingResultsView from './BriefingResultsView';
import PresidentialResultsView from './PresidentialResultsView';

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
