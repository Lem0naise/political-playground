import { signedPoints } from '@/lib/campaignBriefing';
import type { GameState } from '@/types/game';

export default function CampaignSummary({ state }: { state: GameState }) {
  const rows = state.pollResults;
  const player = rows.find(row => row.candidate.is_player);
  if (!player || !state.currentPoll) return null;

  const presidential = state.campaignType === 'presidential';
  const total = presidential ? 0 : rows.reduce((sum, row) => sum + (row.seats ?? 0), 0);
  const score = (row: typeof player) => total ? row.seats ?? 0 : row.percentage;
  const rivals = rows.filter(row => row !== player);
  const margin = score(player) - Math.max(...rivals.map(score));
  const gap = Math.floor(total / 2) + 1 - score(player);
  const magnitude = total ? Math.abs(margin) : Math.abs(margin).toFixed(1);
  const unit = total ? Math.abs(margin) === 1 ? 'seat' : 'seats' : 'pp';
  const standing = !rivals.length ? 'Unopposed' : margin === 0 ? 'Tied for first'
    : `${margin > 0 ? 'Ahead' : 'Behind'} by ${Number(magnitude) ? magnitude : '<0.1'} ${unit}`;
  const change = player.change;
  const opening = state.currentPoll === 1;
  const turnout = Math.min(100, 100 * rows.reduce((sum, row) => sum + row.votes, 0) / Math.max(1, state.countryData.pop));
  const movement = change == null ? '—' : signedPoints(change);
  const tone = change == null || Math.abs(change) < 0.05 ? '' : change > 0 ? 'desk-gain' : 'desk-loss';

  return (
    <section className="desk-summary site-tabular" aria-label="Your latest poll" aria-live="polite" aria-atomic="true">
      <div style={{ borderInlineStart: `5px solid ${player.candidate.colour}`, paddingInlineStart: '0.75rem' }}>
        <strong>{presidential ? player.candidate.name : player.candidate.party}</strong>
        {state.country} · {presidential ? 'Popular vote' : player.candidate.name} · {standing}
      </div>
      <div><strong>{player.percentage.toFixed(1)}%</strong>Vote intention</div>
      {opening
        ? <div><strong>{turnout.toFixed(1)}%</strong>Est. turnout</div>
        : <div><strong className={tone}>{movement}</strong>Since last poll</div>}
      {total > 0 && <div>
        <strong>{score(player)} / {total} seats</strong>
        {gap === 0 ? 'Exact majority' : `${Math.abs(gap)} ${gap > 0 ? 'short of' : 'above'} majority`}
      </div>}
    </section>
  );
}
