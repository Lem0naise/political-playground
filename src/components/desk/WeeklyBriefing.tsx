import type { GameState } from '@/types/game';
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

interface ForceItem {
  key: string;
  label: string;
  fullLabel?: string;
  title?: string;
  tone: 'positive' | 'negative' | 'info' | 'action';
  primary: boolean;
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

  const items: ForceItem[] = [];

  const partyTrend = partyTrendSignal(player.candidate);
  if (partyTrend) {
    items.push({
      key: 'party-trend',
      label: `${partyTrend.label} · ${partyTrend.weeks}w`,
      tone: partyTrend.tone,
      primary: true,
    });
  }

  const standing = standingSignal({ ...player.candidate, poll_percentage: player.percentage });
  if (standing) {
    const pips = (standing.direction === 'up' ? '▲' : '▼').repeat(standing.strength);
    const label = standing.label.charAt(0).toUpperCase() + standing.label.slice(1);
    items.push({
      key: 'standing',
      label: `${label} ${pips}`,
      tone: standing.direction === 'up' ? 'positive' : 'negative',
      primary: true,
    });
  }

  if (state.regionalFocus?.region) {
    items.push({
      key: 'regional-focus',
      label: `Focus: ${state.regionalFocus.region}`,
      tone: 'info',
      primary: true,
    });
  }

  if (state.agendaCampaign && state.agendaCampaign.weeksRemaining > 0) {
    items.push({
      key: 'agenda-campaign',
      label: `Agenda: ${STRATEGY_AXIS_LABELS[state.agendaCampaign.axis]} · ${state.agendaCampaign.weeksRemaining}w`,
      tone: 'info',
      primary: true,
    });
  }

  if (state.contrastCampaign && state.contrastCampaign.weeksRemaining > 0) {
    items.push({
      key: 'contrast-campaign',
      label: `Contrast: ${state.contrastCampaign.targetParty} · ${state.contrastCampaign.weeksRemaining}w`,
      tone: 'info',
      primary: true,
    });
  }

  approvalEffectSignals(player.candidate).forEach((signal, index) => {
    items.push({
      key: `approval-${index}`,
      label: signal.label,
      tone: signal.tone === 'positive' ? 'positive' : 'negative',
      primary: false,
    });
  });

  valenceSignals(player.candidate).forEach((signal, index) => {
    items.push({
      key: `valence-${index}`,
      label: signal.label,
      tone: signal.tone === 'positive' ? 'positive' : 'negative',
      primary: false,
    });
  });

  ideologyShiftSignals(player.candidate, state.pendingPolicyId).forEach((shift, index) => {
    items.push({
      key: `ideology-${index}`,
      label: `${shift.label} · ${shift.weeks}w`,
      tone: 'info',
      primary: false,
    });
  });

  activeTrendSignals(state).forEach(trend => {
    items.push({
      key: `trend-${trend.id}`,
      label: `${trend.title} · ${trend.weeks}w`,
      title: trend.direction ? `${trend.title} · ${trend.direction}` : undefined,
      tone: 'info',
      primary: false,
    });
  });

  const pulse = battlegroundPulse(state);
  const battleground: ForceItem | null = pulse
    ? {
        key: 'battleground',
        label: `${pulse.total} close ${pulse.total === 1 ? 'seat' : 'seats'}`,
        fullLabel: `${pulse.total} close ${pulse.total === 1 ? 'seat' : 'seats'} (${pulse.ahead} ahead · ${pulse.behind} behind)`,
        title: `${pulse.total} close ${pulse.total === 1 ? 'seat' : 'seats'} (${pulse.ahead} ahead · ${pulse.behind} behind)`,
        tone: 'action',
        primary: true,
        onClick: onInspectBattlegrounds,
        ariaLabel: onInspectBattlegrounds
          ? `${pulse.total} close ${pulse.total === 1 ? 'seat' : 'seats'} (${pulse.ahead} ahead · ${pulse.behind} behind). Show close seats on the lead map`
          : undefined,
      }
    : null;

  if (!items.length && !battleground) return null;

  const primaryItems = items.filter(item => item.primary);
  const secondaryItems = items.filter(item => !item.primary);
  const maxInline = battleground ? 1 : 2;
  const highlights = primaryItems.slice(0, maxInline);
  const hiddenCount = items.length - highlights.length;
  const needsDisclosure = hiddenCount > 0;
  const expandedItems = battleground ? [...items, battleground] : items;

  const renderBattleground = (compact: boolean) => {
    if (!battleground) return null;
    const text = compact ? battleground.label : (battleground.fullLabel ?? battleground.label);
    return battleground.onClick ? (
      <button
        type="button"
        className={`desk-force-link is-action${compact ? ' desk-forces-battleground' : ''}`}
        aria-label={battleground.ariaLabel}
        title={battleground.title}
        onClick={battleground.onClick}
      >
        {text}
      </button>
    ) : (
      <span
        className={`desk-force-item is-action${compact ? ' desk-forces-battleground' : ''}`}
        title={battleground.title}
      >
        {text}
      </span>
    );
  };

  return (
    <div className="desk-forces desk-forces-bar" role="group" aria-label="Active campaign forces">
      {needsDisclosure ? (
        <details className="desk-forces-disclosure">
          <summary className="desk-forces-summary">
            {highlights.map((item, index) => (
              <span key={item.key} className="desk-forces-entry">
                {index > 0 && <span className="desk-force-sep" aria-hidden="true">·</span>}
                <span className={`desk-force-item is-${item.tone}`} title={item.title}>
                  {item.label}
                </span>
              </span>
            ))}
            <span className="desk-forces-trigger">
              {highlights.length > 0 && <span className="desk-force-sep" aria-hidden="true">·</span>}
              {highlights.length > 0
                ? `+${hiddenCount} ${hiddenCount === 1 ? 'force' : 'forces'}`
                : `${secondaryItems.length} active ${secondaryItems.length === 1 ? 'force' : 'forces'}`}
              <span className="desk-forces-caret" aria-hidden="true">▾</span>
            </span>
          </summary>
          <div className="desk-forces-list">
            {expandedItems.map((item, index) => (
              <span key={item.key} className="desk-forces-entry">
                {index > 0 && <span className="desk-force-sep" aria-hidden="true">·</span>}
                {item.key === 'battleground' ? (
                  renderBattleground(false)
                ) : (
                  <span className={`desk-force-item is-${item.tone}`} title={item.title}>
                    {item.fullLabel ?? item.label}
                  </span>
                )}
              </span>
            ))}
          </div>
        </details>
      ) : items.length > 0 ? (
        <div className="desk-forces-line">
          {items.map((item, index) => (
            <span key={item.key} className="desk-forces-entry">
              {index > 0 && <span className="desk-force-sep" aria-hidden="true">·</span>}
              <span className={`desk-force-item is-${item.tone}`} title={item.title}>
                {item.label}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {battleground && renderBattleground(true)}
    </div>
  );
}
