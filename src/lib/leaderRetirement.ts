import type { Candidate, GameState } from '@/types/game';

const RETIREMENT_CHANCE = 0.06;

export function planLeaderRetirement(state: GameState, head: Candidate | undefined, week: number, random = Math.random) {
  if (!head || head.is_player || week !== state.totalPolls - 2) return undefined;

  const term = state.campaignTerm ?? 1;
  const history = state.governmentTenures ?? [];
  for (const completedTerm of [term - 2, term - 1]) {
    const record = state.pastPollingTerms?.find(entry => entry.term === completedTerm);
    if (!record || record.polls.at(-1)?.week !== state.totalPolls) return undefined;

    const tenures = history.filter(entry => entry.term === completedTerm);
    const start = record.startWeek ?? tenures[0]?.termStartWeek;
    if (start === undefined || !tenures.length || tenures[0].week > start + 1
      || tenures.some(entry => entry.caretaker || entry.head?.name !== head.name)) return undefined;
  }

  return random() < RETIREMENT_CHANCE ? { partyId: head.id, leader: head.name } : undefined;
}
