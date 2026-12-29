import type { GameState } from '@/types/game';
import { blocMovements, signedPoints } from '@/lib/campaignBriefing';

export default function WeeklyBriefing({ state }: { state: GameState }) {
  const player = state.pollResults.find(row => row.candidate.is_player);
  if (!player) return null;
  const movements = blocMovements(state, player.candidate.party);
  if (!movements.length) return null;
  return (
    <dl className="desk-brief" aria-label="Weekly change in support by voter bloc">
      {movements.map(row => (
        <div key={row.name}>
          <dt>{row.name}</dt>
          <dd className={row.delta > 0 ? 'desk-gain' : 'desk-loss'}>{signedPoints(row.delta)}</dd>
        </div>
      ))}
    </dl>
  );
}
