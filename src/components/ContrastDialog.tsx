import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import {
  CONTRAST_DURATION_WEEKS,
  recommendedContrastAxis,
  STRATEGY_AXIS_LABELS,
} from '@/lib/campaignStrategy';
import { comparePollResults } from '@/lib/electoralSystems';
import { VALUES, type GameState, type PoliticalValueKey } from '@/types/game';
import '../app/paper-ui.css';

interface Props {
  state: GameState;
  onLaunch: (targetId: number, axis: PoliticalValueKey) => boolean;
  onClose: () => void;
}

export default function ContrastDialog({ state, onLaunch, onClose }: Props) {
  const player = state.playerCandidate ?? state.candidates.find(c => c.is_player);
  const rivals = [...state.pollResults]
    .sort(comparePollResults)
    .map(r => r.candidate)
    .filter(c => !c.is_player && !c.withdrawn);
  const fallbackRivals = rivals.length > 0
    ? rivals
    : state.candidates.filter(c => !c.is_player && !c.withdrawn);

  const firstRival = fallbackRivals[0];
  const [targetId, setTargetId] = useState<number>(firstRival?.id ?? -1);
  const selectedRival = fallbackRivals.find(r => r.id === targetId) ?? firstRival;
  const [axis, setAxis] = useState<PoliticalValueKey>(() =>
    player && selectedRival
      ? recommendedContrastAxis(player, selectedRival, state.countryData?.vals)
      : 'soc_cap',
  );
  const dialog = useDialogBehavior(onClose);

  const handleRivalChange = (nextId: number) => {
    setTargetId(nextId);
    const nextRival = fallbackRivals.find(r => r.id === nextId);
    if (player && nextRival) {
      setAxis(recommendedContrastAxis(player, nextRival, state.countryData?.vals));
    }
  };

  const axisIdx = VALUES.indexOf(axis);
  const gap = player && selectedRival && axisIdx >= 0
    ? Math.abs((player.vals[axisIdx] ?? 0) - (selectedRival.vals[axisIdx] ?? 0))
    : 25;
  const riskLabel = selectedRival && (selectedRival.trust ?? 0) >= 80
    ? 'High-trust rival · Backlash risk'
    : gap < 15
      ? 'Narrow policy gap · Backlash risk'
      : (player?.trust ?? 0) <= -80
        ? 'Low party trust · Backlash risk'
        : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedRival && onLaunch(selectedRival.id, axis)) onClose();
  }

  return createPortal(
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="contrast-dialog-title"
        className="paper-modal paper-modal-offer"
        onClick={event => event.stopPropagation()}
      >
        <h2 id="contrast-dialog-title" className="paper-modal-title">Contrast campaign</h2>
        <p className="paper-modal-text mt-1">
          Targets one rival over {CONTRAST_DURATION_WEEKS} weeks.
        </p>
        <form className="mt-4 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-semibold">
            Target
            <select
              value={selectedRival?.id ?? ''}
              className="site-input mt-1 block"
              onChange={event => handleRivalChange(Number(event.target.value))}
            >
              {fallbackRivals.map(rival => {
                const share = state.pollResults.find(r => r.candidate.id === rival.id)?.percentage ?? rival.poll_percentage ?? 0;
                return (
                  <option key={rival.id} value={rival.id}>
                    {state.campaignType === 'presidential' ? rival.name : rival.party} ({share.toFixed(1)}%)
                  </option>
                );
              })}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Wedge issue
            <select
              value={axis}
              className="site-input mt-1 block"
              onChange={event => setAxis(event.target.value as PoliticalValueKey)}
            >
              {VALUES.map(key => (
                <option key={key} value={key}>{STRATEGY_AXIS_LABELS[key]}</option>
              ))}
            </select>
          </label>
          {riskLabel && (
            <p className="strategy-risk-note" role="status">{riskLabel}</p>
          )}
          <div className="paper-modal-actions">
            <button type="button" className="paper-btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="paper-btn-primary" disabled={!selectedRival}>
              Launch for {CONTRAST_DURATION_WEEKS} weeks
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
