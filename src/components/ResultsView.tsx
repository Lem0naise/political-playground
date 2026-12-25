import { useGame } from '@/contexts/GameContext';
import { isDistrictMode } from '@/lib/districts';
import AtlasResultsView from './AtlasResultsView';
import BriefingResultsView from './BriefingResultsView';

export default function ResultsView() {
  const { state } = useGame();
  const atlasAvailable = isDistrictMode(state.electoralSystem?.mode) && !!state.districtResults;

  if (!atlasAvailable) {
    return <BriefingResultsView />;
  }
  return <AtlasResultsView />;
}
