import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { campaignSummaryLabel } from '@/lib/campaignSummary';
import type { CampaignSummary } from '@/lib/campaignSaves';
import '../app/paper-ui.css';
import '../app/site.css';

interface Props {
  campaigns: CampaignSummary[];
  busy: boolean;
  resumingId: string | null;
  deletingId: string | null;
  error: string | null;
  onResume: (id: string) => Promise<void>;
  onDelete: (campaign: CampaignSummary) => Promise<void>;
  onClose: () => void;
}

/** Accessible dialog listing every saved campaign, including the latest. */
export default function AllSavesDialog({
  campaigns,
  busy,
  resumingId,
  deletingId,
  error,
  onResume,
  onDelete,
  onClose,
}: Props) {
  const headingId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteRefs = useRef(new Map<string, HTMLButtonElement>());
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const handleClose = () => {
    if (!busy) onClose();
  };
  const dialog = useDialogBehavior(handleClose);

  useEffect(() => {
    if (confirmId) requestAnimationFrame(() => cancelRef.current?.focus({ preventScroll: true }));
  }, [confirmId]);

  useEffect(() => {
    if (confirmId && !campaigns.some(campaign => campaign.id === confirmId)) setConfirmId(null);
  }, [campaigns, confirmId]);

  const cancelConfirm = (id: string) => {
    setConfirmId(null);
    requestAnimationFrame(() => deleteRefs.current.get(id)?.focus({ preventScroll: true }));
  };

  return createPortal(
    <div
      className="paper-modal-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <section
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="paper-modal site-saves-dialog"
      >
        <div className="site-saves-dialog-head">
          <div className="min-w-0">
            <p className="site-eyebrow">Saved in this browser</p>
            <h2 id={headingId} className="paper-modal-title">
              All saves <span className="site-tabular site-muted text-base font-semibold">({campaigns.length})</span>
            </h2>
          </div>
          <button type="button" className="site-btn-secondary text-sm" disabled={busy} onClick={handleClose}>
            Close
          </button>
        </div>

        {error && <p role="alert" className="site-notice-danger mt-3 p-3 text-sm font-medium">{error}</p>}

        {campaigns.length === 0 ? (
          <p className="site-muted mt-4 text-sm">No saved campaigns in this browser yet.</p>
        ) : (
          <ul className="site-saves-list">
            {campaigns.map((campaign, index) => {
              const label = campaignSummaryLabel(campaign);
              const confirming = confirmId === campaign.id;
              return (
                <li key={campaign.id} className="site-saves-row">
                  <div className="site-saves-row-copy">
                    <p className="site-ink-secondary text-sm font-semibold">{label}</p>
                    {index === 0 && <span className="site-badge mt-1 text-[0.68rem]">Latest</span>}
                  </div>
                  {confirming ? (
                    <div
                      className="site-saves-confirm"
                      role="group"
                      aria-label={`Confirm deleting ${label}`}
                    >
                      <span className="site-muted text-xs">Delete permanently?</span>
                      <button
                        ref={cancelRef}
                        type="button"
                        className="site-btn-secondary text-sm"
                        disabled={busy}
                        onClick={() => cancelConfirm(campaign.id)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="site-btn-secondary site-btn-danger text-sm"
                        disabled={busy}
                        onClick={() => void onDelete(campaign)}
                      >
                        {deletingId === campaign.id ? 'Deleting…' : 'Delete permanently'}
                      </button>
                    </div>
                  ) : (
                    <div className="site-saves-actions">
                      <button
                        type="button"
                        className="site-btn-secondary text-sm"
                        disabled={busy}
                        onClick={() => void onResume(campaign.id)}
                      >
                        {resumingId === campaign.id ? 'Resuming…' : 'Resume'}
                        <span className="sr-only"> {label}</span>
                      </button>
                      <button
                        ref={node => {
                          if (node) deleteRefs.current.set(campaign.id, node);
                          else deleteRefs.current.delete(campaign.id);
                        }}
                        type="button"
                        className="site-btn-secondary site-btn-danger text-sm"
                        disabled={busy}
                        onClick={() => setConfirmId(campaign.id)}
                      >
                        Delete
                        <span className="sr-only"> {label}</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>,
    document.body,
  );
}
