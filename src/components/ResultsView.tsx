import { lazy, Suspense } from 'react';
import { useGame } from '@/contexts/GameContext';
import { isDistrictMode } from '@/lib/districts';
const AtlasResultsView = lazy(() => import('./AtlasResultsView'));
const BriefingResultsView = lazy(() => import('./BriefingResultsView'));
const PresidentialResultsView = lazy(() => import('./PresidentialResultsView'));

function ResultsLoading() {
  return (
    <div className="site-container py-10" role="status" aria-live="polite">
      <p className="site-muted text-sm">Loading election results…</p>
    </div>
  );
}

export default function ResultsView() {
  const { state } = useGame();
  if (state.campaignType === 'presidential' && state.presidential) {
    return (
      <Suspense fallback={<ResultsLoading />}>
        <PresidentialResultsView />
      </Suspense>
    );
  }
  const atlasAvailable = isDistrictMode(state.electoralSystem?.mode) && !!state.districtResults;

  return (
    <Suspense fallback={<ResultsLoading />}>
      {atlasAvailable ? <AtlasResultsView /> : <BriefingResultsView />}
    </Suspense>
  );
}
