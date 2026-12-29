import { VALUES, type EventChoice, type GameState, type PoliticalValueKey } from '@/types/game';

const directions: Record<PoliticalValueKey, [string, string]> = {
  prog_cons: ['progressive', 'conservative'],
  nat_glob: ['nationalist', 'internationalist'],
  env_eco: ['environmentalist', 'growth-oriented'],
  soc_cap: ['economically left-wing', 'market-oriented'],
  pac_mil: ['pacifist', 'hawkish'],
  auth_ana: ['authoritarian', 'libertarian'],
  rel_sec: ['religious', 'secular'],
};

export function policyDirection(choice: EventChoice) {
  if (choice.internalAction) return;
  const axis = VALUES.filter(key => choice.effect[key])
    .sort((a, b) => Math.abs(choice.effect[b]!) - Math.abs(choice.effect[a]!))[0];
  return axis && directions[axis][choice.effect[axis]! > 0 ? 1 : 0];
}

export function signedPoints(delta: number) {
  return Math.abs(delta) < 0.05 ? '0.0 pp' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)} pp`;
}

/** These are changes among all members of each bloc, including abstainers.
 * Membership can change, so the figures cannot be added to obtain national swing. */
export function blocMovements(state: GameState, party: string) {
  const history = state.blocStatsHistory ?? [];
  const before = history[history.length - 2];
  if (!before || state.currentPoll < 2) return [];
  const changes = (state.blocStats ?? []).flatMap(bloc => {
    const prior = before.find(row => row.blocId === bloc.blocId);
    if (!prior || prior.week !== state.currentPoll - 1 || bloc.week !== state.currentPoll
      || prior.electorate === 0 || bloc.electorate === 0) return [];
    const delta = bloc.percentages[party] - prior.percentages[party];
    return Number.isFinite(delta) && Math.abs(delta) >= 0.05
      ? [{ name: bloc.blocName, delta, share: bloc.percentages[party] }] : [];
  });
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return changes.slice(0, 3);
}
