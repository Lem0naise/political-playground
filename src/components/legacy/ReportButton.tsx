import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { useGame } from '@/contexts/GameContext';

const PoliticalHistory = lazy(() => import('./PoliticalHistory'));

function ReportDialog({ close }: { close: () => void }) {
  const { state } = useGame();
  const dialog = useDialogBehavior(close);
  return createPortal(
    <div className="paper-modal-backdrop" onClick={close}>
      <div ref={dialog} className="paper-modal paper-modal-graph" role="dialog" aria-modal="true"
        aria-labelledby="report-title" onClick={event => event.stopPropagation()}>
        <header className="paper-modal-head">
          <h2 id="report-title" className="paper-modal-title">Election report</h2>
          <button type="button" className="paper-btn-secondary" onClick={close}>Close</button>
        </header>
        <Suspense fallback={<p role="status">Loading report…</p>}>
          <PoliticalHistory state={state} initial="Elections" />
        </Suspense>
      </div>
    </div>, document.body);
}

export default function ReportButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="paper-btn-secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>Election report</button>
    {open && <ReportDialog close={() => setOpen(false)} />}
  </>;
}
