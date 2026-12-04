import { campaignDate } from '@/lib/campaignCalendar';
import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { CAMPAIGN_POLICY_ISSUES } from '@/lib/campaignPolicies';

interface Props {
  publicationWeek: number;
  onQueue: (id: string) => boolean;
  onClose: () => void;
}

export default function PolicyAnnouncementDialog({ publicationWeek, onQueue, onClose }: Props) {
  const [issueIndex, setIssueIndex] = useState(0);
  const [selectedPolicy, setSelectedPolicy] = useState('');
  const dialog = useDialogBehavior(onClose);
  const issue = CAMPAIGN_POLICY_ISSUES[issueIndex];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (onQueue(selectedPolicy)) onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-3"
      onClick={onClose}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="policy-announcement-title"
        className="max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl border border-slate-600 bg-slate-900 p-4 text-white sm:p-6"
        onClick={event => event.stopPropagation()}>
        <h2 id="policy-announcement-title" className="text-xl font-bold">Announce a policy</h2>
        <p className="mt-1 text-sm text-slate-300">
          Make a public commitment on {campaignDate(publicationWeek)}. Your party’s position shifts over the following polls.
        </p>
        <form className="mt-4 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-semibold">
            Issue
            <select value={issueIndex} className="mt-1 block w-full rounded-md border border-slate-600 bg-slate-800 p-2"
              onChange={event => { setIssueIndex(Number(event.target.value)); setSelectedPolicy(''); }}>
              {CAMPAIGN_POLICY_ISSUES.map(({ axis, label }, index) => <option key={axis} value={index}>{label}</option>)}
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Choose a commitment</legend>
            {issue.policies.map(policy => (
              <label key={policy.id}
                className="flex cursor-pointer items-center rounded-md border border-slate-600 bg-slate-800 px-3 py-2.5 text-sm has-checked:border-yellow-400 has-checked:bg-yellow-400/10 has-focus-visible:outline-2 has-focus-visible:outline-yellow-300">
                <input type="radio" name="campaign-policy" value={policy.id} className="sr-only" required
                  checked={selectedPolicy === policy.id} onChange={() => setSelectedPolicy(policy.id)} />
                <span>{policy.title}</span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="setup-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="setup-primary disabled:opacity-50" disabled={!selectedPolicy}>
              Schedule announcement
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
