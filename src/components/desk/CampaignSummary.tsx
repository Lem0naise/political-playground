import { signedPoints } from '@/lib/campaignBriefing';
import type { GameState } from '@/types/game';

export default function CampaignSummary({ state, onParliament }: { state: GameState; onParliament: () => void }) {
  const rows = state.pollResults;
  const player = rows.find(row => row.candidate.is_player);
  if (!player || !state.currentPoll) return null;

  const presidential = state.campaignType === 'presidential';
  const electoralProjection = presidential ? state.presidentialProjection?.states : undefined;
  const projectedEv = electoralProjection?.totals[String(player.candidate.id)] ?? 0;
  const majorityEv = electoralProjection?.majorityUnits ?? 0;
  const evGap = majorityEv - projectedEv;
  const total = presidential ? 0 : rows.reduce((sum, row) => sum + (row.seats ?? 0), 0);
  const seats = player.seats ?? 0;
  const gap = Math.floor(total / 2) + 1 - seats;
  const change = player.change;
  const opening = state.currentPoll === 1;
  const turnout = Math.min(100, 100 * rows.reduce((sum, row) => sum + row.votes, 0) / Math.max(1, state.countryData.pop));
  const movement = change == null ? '—' : signedPoints(change);
  const tone = change == null || Math.abs(change) < 0.05 ? '' : change > 0 ? 'desk-gain' : 'desk-loss';

  return (
    <section className="desk-summary site-tabular" aria-label="Your latest poll" aria-live="polite" aria-atomic="true">
      <div style={{ borderInlineStart: `5px solid ${player.candidate.colour}`, paddingInlineStart: '0.75rem' }}>
        <strong>{presidential ? player.candidate.name : player.candidate.party}</strong>
        {presidential ? player.candidate.party : player.candidate.name}
      </div>
      <div><strong>{player.percentage.toFixed(1)}%</strong>Vote intention</div>
      {opening
        ? <div><strong>{turnout.toFixed(1)}%</strong>Est. turnout</div>
        : <div><strong className={tone}>{movement}</strong>Since last poll</div>}
      {electoralProjection && (
        <div title={`Projected electoral votes if the election were held today · ${majorityEv} needed to win`}>
          <strong>{projectedEv} EV</strong>
          {evGap === 0
            ? `Projected · ${majorityEv} for majority`
            : evGap > 0
              ? `Projected · ${evGap} short of ${majorityEv}`
              : `Projected · ${Math.abs(evGap)} above ${majorityEv}`}
        </div>
      )}
      {total > 0 && <button type="button" className="desk-seats-link" title="View parliament"
        onClick={onParliament}>
        <strong>{seats} / {total} seats</strong>
        {gap === 0 ? 'Exact majority' : `${Math.abs(gap)} ${gap > 0 ? 'short of' : 'above'} majority`}
        <span className="sr-only"> · View parliament</span>
      </button>}
    </section>
  );
}
