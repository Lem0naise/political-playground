import {
  assessPackage, assessPartner, assignCabinetPackage, buildCabinetOffer, coalitionPolicyGap,
} from '@/lib/coalitionEngine';
import { MAJORITY_THRESHOLD, type Candidate, type CoalitionState, type PollResult } from '@/types/game';
import { mandateScores } from '@/lib/electoralSystems';

const SEARCH_WIDTH = 32;

type Proposal = {
  partner: Candidate;
  positions: string[];
};

type Route = { coalition: CoalitionState; first?: Proposal; priority: number };

function cohesion(coalition: CoalitionState): number {
  let count = 0;
  let total = 0;
  let weakest = 100;
  coalition.coalitionPartners.forEach((member, index, partners) => {
    for (let other = index + 1; other < partners.length; other++) {
      const fit = coalitionPolicyGap(member, partners[other]).compatibility;
      total += fit;
      weakest = Math.min(weakest, fit);
      count++;
    }
  });
  return 0.75 * total / Math.max(1, count) + 0.25 * weakest
    - 4 * Math.max(0, coalition.coalitionPartners.length - 2);
}

export function planAiCoalition(coalition: CoalitionState, results: PollResult[], approachesLeft: number): Proposal | undefined {
  const mandate = mandateScores(results);
  const voteShares = new Map(results.map(result => [result.candidate.id, mandate[result.candidate.party] ?? 0]));
  let frontier: Route[] = [{ coalition, priority: 0 }];
  let majority: { first: Proposal; score: number } | undefined;
  let minority: { first: Proposal; score: number } | undefined;

  for (let remaining = approachesLeft; remaining > 0 && frontier.length; remaining--) {
    const next: Route[] = [];
    for (const route of frontier) {
      const current = route.coalition;
      if (!current.minorityMandate) {
        // The largest remaining shares only bound the search. Every offer on a route is checked below.
        const ceiling = current.availablePartners.map(party => voteShares.get(party.id) ?? 0)
          .sort((a, b) => b - a).slice(0, remaining).reduce((sum, share) => sum + share, current.currentCoalitionPercentage);
        if (ceiling <= MAJORITY_THRESHOLD) continue;
      }
      for (const partner of current.availablePartners) {
        const fit = assessPartner(current, partner, results);
        if (!fit.canApproach || fit.redLine) continue;
        const positions = buildCabinetOffer(current, partner, results);
        if (!positions) continue;
        const terms = assessPackage(current, partner, results, positions);
        if (!terms.affordable || (!terms.acceptable && !partner.is_player)) continue;

        const joined = {
          ...current,
          currentCoalitionPercentage: terms.combinedShare,
          coalitionPartners: [...current.coalitionPartners, partner],
          availablePartners: current.availablePartners.filter(candidate => candidate.id !== partner.id),
          cabinetAllocations: assignCabinetPackage(current.cabinetAllocations, partner.party, positions),
        };
        const first = route.first ?? { partner, positions };
        const quality = cohesion(joined);
        if (terms.pivotal) {
          const score = quality - 0.1 * (terms.combinedShare - MAJORITY_THRESHOLD);
          if (!majority || score > majority.score) majority = { first, score };
        } else {
          // Seat share helps prioritise promising partial routes. Completed deals are ranked by cohesion.
          const score = quality + 0.2 * terms.combinedShare;
          if (!minority || score > minority.score) minority = { first, score };
          if (remaining > 1) next.push({ coalition: joined, first, priority: score });
        }
      }
    }
    frontier = next.sort((a, b) => b.priority - a.priority).slice(0, SEARCH_WIDTH);
  }
  return majority?.first ?? (coalition.minorityMandate ? minority?.first : undefined);
}
