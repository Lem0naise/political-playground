import { campaignWeekAt } from './campaignCalendar';
import type { GameState } from '@/types/game';
import type { PoliticalEvent } from '@/types/legacy';

// AI roster events are captured directly in the weekly pipeline. These changes
// can also happen between polls, e.g. a resignation after an election.
export function politicalEventsBetween(previous: GameState, next: GameState): PoliticalEvent[] {
  const events: PoliticalEvent[] = [];
  const term = next.campaignTerm ?? 1;
  const week = campaignWeekAt(next.completedCampaignWeeks, Math.max(1, next.currentPoll));
  const change = next.pollingHistory.at(-1)?.playerPartyChange;
  if (change && next.currentPoll > previous.currentPoll) {
    const { kind, predecessors: before, successors: after } = change;
    const title = kind === 'merger' ? `${before.join(' and ')} merge as ${after[0]}`
      : kind === 'split' ? `${before[0]} splits into ${after.join(' and ')}`
      : `${after[1]} breaks away from ${before[0]}`;
    events.push({ week, term, kind, title, before, after });
  }
  if (previous.candidates !== next.candidates) {
    for (const party of next.candidates) {
      const old = previous.candidates.find(c => c.id === party.id && c.party === party.party);
      if (old && old.name !== party.name) {
        events.push({ week, term, kind: 'leadership', title: `${party.name} succeeds ${old.name} as leader of ${party.party}` });
      }
    }
  }
  if (next.governmentCollapse && !previous.governmentCollapse) {
    events.push({ week, term, kind: 'collapse', title: next.governmentCollapse.reason === 'confidence-lost'
      ? 'Government loses confidence' : 'Government collapses' });
  }
  if (next.snapElection && !previous.snapElection) {
    events.push({ week, term, kind: 'snap', title: 'Early election called' });
  }
  return events;
}
