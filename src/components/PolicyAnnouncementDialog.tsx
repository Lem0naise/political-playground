import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { campaignPolicyOptions, CAMPAIGN_POLICY_ISSUES } from '@/lib/campaignPolicies';
import type { GameState, PoliticalValueKey } from '@/types/game';
import '../app/paper-ui.css';

interface Props {
  state: GameState;
  onQueue: (id: string) => boolean;
  onClose: () => void;
  initialAxis?: PoliticalValueKey;
}

export default function PolicyAnnouncementDialog({ state, onQueue, onClose, initialAxis }: Props) {
  const [issueIndex, setIssueIndex] = useState(() => {
    const index = initialAxis
      ? CAMPAIGN_POLICY_ISSUES.findIndex(issue => issue.axis === initialAxis)
      : -1;
    return index >= 0 ? index : 0;
  });
  const [selectedPolicy, setSelectedPolicy] = useState('');
  const dialog = useDialogBehavior(onClose);
  const issue = CAMPAIGN_POLICY_ISSUES[issueIndex];
  const publicationWeek = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  const options = campaignPolicyOptions(state, issue.axis);
  const canSubmit = options.some(policy => policy.id === selectedPolicy);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit && onQueue(selectedPolicy)) onClose();
  }

  return createPortal(
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="policy-announcement-title"
        className="paper-modal paper-modal-offer"
        onClick={event => event.stopPropagation()}
      >
        <h2 id="policy-announcement-title" className="paper-modal-title">Announce a policy</h2>
        <p className="paper-modal-text mt-1">
          Publication · {campaignDate(publicationWeek)}
        </p>
        <form className="mt-4 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-semibold">
            Issue
            <select
              value={issueIndex}
              className="site-input mt-1 block"
              onChange={event => { setIssueIndex(Number(event.target.value)); setSelectedPolicy(''); }}
            >
              {CAMPAIGN_POLICY_ISSUES.map(({ axis, label }, index) => <option key={axis} value={index}>{label}</option>)}
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Commitment</legend>
            {options.map(policy => (
              <label
                key={policy.id}
                className={`paper-option${selectedPolicy === policy.id ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="campaign-policy"
                  value={policy.id}
                  className="sr-only"
                  required
                  checked={selectedPolicy === policy.id}
                  onChange={() => setSelectedPolicy(policy.id)}
                />
                <span>{policy.title}</span>
              </label>
            ))}
          </fieldset>
          <div className="paper-modal-actions">
            <button type="button" className="paper-btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="paper-btn-primary" disabled={!canSubmit}>
              Schedule announcement
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
