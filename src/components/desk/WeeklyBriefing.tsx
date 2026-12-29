import type { GameState } from '@/types/game';
import { blocMovements, signedPoints } from '@/lib/campaignBriefing';

export default function WeeklyBriefing({ state }: { state: GameState }) {
  const player = state.pollResults.find(row => row.candidate.is_player);
  if (!player || state.currentPoll < 2) return null;
  const party = player.candidate.party;
  const movements = blocMovements(state, party);
  const history = state.pollingHistory.slice(-5);
  const latest = history[history.length - 1];
  const previous = history[history.length - 2];
  const change = latest?.playerPartyChange;
  const approval = history.filter(row => row.approval != null);
  const rival = state.pollResults
    .filter(row => !row.candidate.is_player && (row.change ?? 0) >= 0.05)
    .sort((a, b) => b.change! - a.change!)[0];

  return (
    <section className="desk-brief" aria-label="Weekly briefing">
      <div className="desk-brief-kicker">Campaign briefing · Week {state.currentPoll}</div>
      <h2>{change ? change.successors.join(' and ') + ' follow ' + change.predecessors.join(' and ')
        : previous?.percentages[party] == null ? `${party} polls at ${player.percentage.toFixed(1)}%`
        : Math.abs(player.change ?? 0) < 0.05 ? `${party} holds steady`
        : `${party} ${player.change! > 0 ? 'gains' : 'loses'} ${Math.abs(player.change!).toFixed(1)} pp`}</h2>
      {!!movements.length && <>
        <p>Largest shifts in your support among bloc members</p>
        <dl>{movements.map(row => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.share.toFixed(1)}%</dd>
            <dd className={row.delta > 0 ? 'desk-gain' : 'desk-loss'}>{signedPoints(row.delta)}</dd>
          </div>
        ))}</dl>
        <small>Includes non-voters. Membership can change from week to week.</small>
      </>}
      {rival && <p>Fastest rising rival · <strong>{rival.candidate.party}</strong> {signedPoints(rival.change!)}</p>}
      {approval.length > 1 && <details>
        <summary>Government approval · {approval[approval.length - 1].approval!.toFixed(1)}%</summary>
        <p>{approval.map(row => `W${row.week} ${row.approval!.toFixed(1)}%`).join(' · ')}</p>
      </details>}
    </section>
  );
}
