import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { isDistrictMode } from '@/lib/districts';
import AtlasResultsView from './AtlasResultsView';
import BriefingResultsView from './BriefingResultsView';

export default function ResultsView() {
  const { state } = useGame();
  const atlasAvailable = isDistrictMode(state.electoralSystem?.mode) && !!state.districtResults;
  const [showBriefing, setShowBriefing] = useState(false);

  if (!atlasAvailable || showBriefing) {
    return <BriefingResultsView onOpenAtlas={atlasAvailable ? () => setShowBriefing(false) : undefined} />;
  }
  return <AtlasResultsView onSwitchToBriefing={() => setShowBriefing(true)} />;
}
