import type { GameState } from '@/types/game';
import { blocMovements, signedPoints } from '@/lib/campaignBriefing';
import {
  activeTrendSignals,
  approvalEffectSignals,
  battlegroundPulse,
  ideologyShiftSignals,
  partyTrendSignal,
  standingSignal,
  valenceSignals,
} from '@/lib/campaignClarity';
import { STRATEGY_AXIS_LABELS } from '@/lib/campaignStrategy';

interface ForceChip {
  key: string;
  label: string;
  tone: 'positive' | 'negative' | 'info' | 'action';
  onClick?: () => void;
  ariaLabel?: string;
}

export default function WeeklyBriefing({
  state,
  onInspectBattlegrounds,
}: {
  state: GameState;
  onInspectBattlegrounds?: () => void;
}) {
  const player = state.pollResults.find(row => row.candidate.is_player);
  if (!player) return null;
  const movements = blocMovements(state, player.candidate.party);
  const chips: ForceChip[] = [];

  const standing = standingSignal(player.candidate);
  if (standing) {
    const pips = (standing.direction === 'up' ? '▲' : '▼').repeat(standing.strength);
    const label = standing.label.charAt(0).toUpperCase() + standing.label.slice(1);
    chips.push({
      key: 'standing',
      label: `${label} ${pips}`,
      tone: standing.direction === 'up' ? 'positive' : 'negative',
    });
  }

  approvalEffectSignals(player.candidate).forEach((signal, index) => {
    chips.push({
      key: `approval-${index}`,
      label: signal.label,
      tone: signal.tone === 'positive' ? 'positive' : 'negative',
    });
  });

  valenceSignals(player.candidate).forEach((signal, index) => {
    chips.push({
      key: `valence-${index}`,
      label: signal.label,
      tone: signal.tone === 'positive' ? 'positive' : 'negative',
    });
  });

  const partyTrend = partyTrendSignal(player.candidate);
  if (partyTrend) {
    chips.push({
      key: 'party-trend',
      label: `${partyTrend.label} · ${partyTrend.weeks}w`,
      tone: partyTrend.tone,
    });
  }

  ideologyShiftSignals(player.candidate, state.pendingPolicyId).forEach((shift, index) => {
    chips.push({
      key: `ideology-${index}`,
      label: `${shift.label} · ${shift.weeks}w`,
      tone: 'info',
    });
  });

  activeTrendSignals(state).forEach(trend => {
    const parts = [trend.title, trend.direction, `${trend.weeks}w`].filter(Boolean);
    chips.push({
      key: `trend-${trend.id}`,
      label: parts.join(' · '),
      tone: 'info',
    });
  });

  if (state.regionalFocus?.region) {
    chips.push({
      key: 'regional-focus',
      label: `Focus: ${state.regionalFocus.region}`,
      tone: 'info',
    });
  }

  if (state.agendaCampaign && state.agendaCampaign.weeksRemaining > 0) {
    chips.push({
      key: 'agenda-campaign',
      label: `Agenda: ${STRATEGY_AXIS_LABELS[state.agendaCampaign.axis]} · ${state.agendaCampaign.weeksRemaining}w`,
      tone: 'info',
    });
  }

  if (state.contrastCampaign && state.contrastCampaign.weeksRemaining > 0) {
    chips.push({
      key: 'contrast-campaign',
      label: `Contrast: ${state.contrastCampaign.targetParty} · ${state.contrastCampaign.weeksRemaining}w`,
      tone: 'info',
    });
  }

  const pulse = battlegroundPulse(state);
  if (pulse) {
    const label = `${pulse.total} close ${pulse.total === 1 ? 'seat' : 'seats'} (${pulse.ahead} ahead · ${pulse.behind} behind)`;
    chips.push({
      key: 'battleground',
      label,
      tone: 'action',
      onClick: onInspectBattlegrounds,
      ariaLabel: onInspectBattlegrounds ? `${label}. Show close seats on the lead map` : undefined,
    });
  }

  if (!movements.length && !chips.length) return null;

  return (
    <>
      {movements.length > 0 && (
        <dl className="desk-brief" aria-label="Weekly change in support by voter bloc">
          {movements.map(row => (
            <div key={row.name}>
              <dt>{row.name}</dt>
              <dd className={row.delta > 0 ? 'desk-gain' : 'desk-loss'}>{signedPoints(row.delta)}</dd>
            </div>
          ))}
        </dl>
      )}
      {chips.length > 0 && (
        <div className="desk-forces" role="group" aria-label="Active campaign forces">
          {chips.map(chip => {
            const className = `desk-force-chip is-${chip.tone}`;
            return chip.onClick ? (
              <button
                key={chip.key}
                type="button"
                className={`${className} is-actionable`}
                aria-label={chip.ariaLabel}
                onClick={chip.onClick}
              >
                {chip.label}
              </button>
            ) : (
              <span key={chip.key} className={className}>{chip.label}</span>
            );
          })}
        </div>
      )}
    </>
  );
}
