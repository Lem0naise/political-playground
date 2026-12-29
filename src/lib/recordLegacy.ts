import type { GameState } from '@/types/game';
import { archiveElection } from './archiveElection';
import { politicalEventsBetween } from './politicalEvents';

// Runs after the simulation, including on the final poll before any coalition talks.
export function recordLegacy(previous: GameState, state: GameState, restoring = false): GameState {
  if (!['campaign', 'results', 'coalition'].includes(state.phase)) return state;
  let next = state;
  if (!restoring && ['campaign', 'results', 'coalition'].includes(previous.phase)) {
    const additions = politicalEventsBetween(previous, state);
    if (additions.length) next = { ...next, politicalEvents: [...(state.politicalEvents ?? []), ...additions] };

    // Full bloc history rolls off after five terms. Retain just the poll figures for records.
    if ((state.campaignTerm ?? 1) > (previous.campaignTerm ?? 1)) {
      const oldest = previous.pastPollingTerms?.[0];
      if (oldest?.startWeek && oldest !== state.pastPollingTerms?.[0]) {
        const offset = oldest.startWeek - 1;
        const polls = oldest.polls.map(({ week, percentages, approval }) =>
          ({ week: offset + week, percentages, approval }));
        next = { ...next, olderPolls: [...(state.olderPolls ?? []), ...polls] };
      }
    }
  }
  if (state.phase !== 'results' || !state.pollResults.length ||
      state.elections?.some(e => e.term === (state.campaignTerm ?? 1))) return next;
  const election = archiveElection(state);
  return { ...next, elections: [...(state.elections ?? []), election] };
}
