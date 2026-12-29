import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { AGENDA_DURATION_WEEKS, agendaAxisOptions, effectiveRemainingPolls } from '@/lib/campaignStrategy';
import type { GameState, PoliticalValueKey } from '@/types/game';
import '../app/paper-ui.css';

interface Props {
  state: GameState;
  onLaunch: (axis: PoliticalValueKey) => boolean;
  onClose: () => void;
}

export default function AgendaDialog({ state, onLaunch, onClose }: Props) {
  const options = agendaAxisOptions(state);
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
  const ownership = player?.issueOwnership;
  const effectiveWeeks = Math.max(1, Math.min(AGENDA_DURATION_WEEKS, effectiveRemainingPolls(state)));
  const bestOption = [...options].sort((a, b) => b.score - a.score)[0];
  const defaultAxis = bestOption?.axis ?? 'soc_cap';
  const [selectedAxis, setSelectedAxis] = useState<PoliticalValueKey>(defaultAxis);
  const dialog = useDialogBehavior(onClose);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (onLaunch(selectedAxis)) onClose();
  }

  return createPortal(
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agenda-dialog-title"
        className="paper-modal paper-modal-offer"
        onClick={event => event.stopPropagation()}
      >
        <h2 id="agenda-dialog-title" className="paper-modal-title">Push issue agenda</h2>
        <p className="paper-modal-text mt-1">
          Elevates voter focus on one issue for {effectiveWeeks} {effectiveWeeks === 1 ? 'week' : 'weeks'}.
        </p>
        <form className="mt-4 space-y-4" onSubmit={submit}>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Issue</legend>
            {options.map(option => (
              <label
                key={option.axis}
                className={`paper-option strategy-option${selectedAxis === option.axis ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="agenda-axis"
                  value={option.axis}
                  className="sr-only"
                  checked={selectedAxis === option.axis}
                  onChange={() => setSelectedAxis(option.axis)}
                />
                <span>{option.label}</span>
                <span className="strategy-option-tags">
                  {(ownership?.[option.axis] ?? 0) >= 24 && (
                    <span className="strategy-fit-tag is-owned">Owned</span>
                  )}
                  <span className={`strategy-fit-tag is-${option.fit}`}>{option.tag}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="paper-modal-actions">
            <button type="button" className="paper-btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="paper-btn-primary">
              Push for {effectiveWeeks} {effectiveWeeks === 1 ? 'week' : 'weeks'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
