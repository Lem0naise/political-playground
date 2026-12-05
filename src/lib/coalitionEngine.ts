import { CABINET_POSITIONS, MAJORITY_THRESHOLD, VALUES, type Candidate, type CoalitionState, type PollResult } from '@/types/game';

const POLICY_AREAS = ['social policy', 'foreign policy', 'environment', 'economic policy', 'defence', 'state authority', 'religion in public life'];

export function coalitionPolicyGap(first: Candidate, second: Candidate) {
  const distances = VALUES.map((_, index) => Math.abs(first.vals[index] - second.vals[index]));
  const largest = Math.max(...distances);
  const compatibility = Math.max(0, 100 - distances.reduce((sum, distance) => sum + distance, 0) / VALUES.length / 1.1);
  return {
    compatibility,
    issue: POLICY_AREAS[distances.indexOf(largest)],
    redLine: compatibility < 35 || distances.filter(distance => distance >= 150).length >= 2,
  };
}

export const TOTAL_CABINET_WEIGHT = Object.values(CABINET_POSITIONS)
  .reduce((sum, position) => sum + position.importance * position.max_slots, 0);
const DEPUTY = 'Deputy Prime Minister';
const JUNIOR = 'Junior Ministers';
const TOTAL_CABINET_POSTS = Object.values(CABINET_POSITIONS)
  .reduce((sum, position) => sum + position.max_slots, 0);

export function cabinetWeight(positions: readonly string[]): number {
  return positions.reduce((sum, position) => sum + (CABINET_POSITIONS[position]?.importance ?? 0), 0);
}

export function availableCabinetPositions(allocations: CoalitionState['cabinetAllocations']) {
  return Object.entries(CABINET_POSITIONS).map(([name, office]) => ({
    name, ...office, slots: office.max_slots - (allocations[name]?.length ?? 0),
  })).filter(office => office.slots > 0);
}

export function isValidPackage(positions: string[], allocations: CoalitionState['cabinetAllocations']): boolean {
  if (positions.length === 0) return false;
  const slots = new Map(availableCabinetPositions(allocations).map(office => [office.name, office.slots]));
  return positions.every(position => {
    const remaining = slots.get(position) ?? 0;
    if (remaining < 1) return false;
    slots.set(position, remaining - 1);
    return true;
  });
}

export function fillCabinet(allocations: CoalitionState['cabinetAllocations'], leader: string) {
  return Object.fromEntries(Object.entries(CABINET_POSITIONS).map(([office, { max_slots }]) => {
    const holders = allocations[office] ?? [];
    return [office, [...holders, ...Array(Math.max(0, max_slots - holders.length)).fill(leader)]];
  }));
}

export function assignCabinetPackage(allocations: CoalitionState['cabinetAllocations'], party: string, positions: string[]) {
  const updated = { ...allocations };
  for (const office of positions) updated[office] = [...(updated[office] ?? []), party];
  return updated;
}

/** A party's priorities follow its strongest positions on the relevant policy axes. */
export function preferredMinistries(party: Candidate) {
  const priorities: [string, number][] = [
    ['Interior', 0], ['Foreign', 1], ['Environment', 2], ['Finance', 3],
    ['Defence', 4], ['Justice', 5], ['Education', 6],
  ];
  return priorities.sort((a, b) => Math.abs(party.vals[b[1]]) - Math.abs(party.vals[a[1]]))
    .slice(0, 3).map(([ministry]) => ministry);
}

const shareOf = (results: PollResult[], party: Candidate) =>
  results.find(result => result.candidate.id === party.id)?.percentage ?? 0;

export function allocateCoalitionCabinet(coalition: CoalitionState, results: PollResult[]) {
  const [leader, ...partners] = coalition.coalitionPartners;
  const allocations = coalition.cabinetAllocations;
  const largest = [...partners].sort((a, b) => shareOf(results, b) - shareOf(results, a))[0];
  const deputy = largest && shareOf(results, largest) >= 10 && !allocations[DEPUTY]?.length ? largest : undefined;
  return fillCabinet(deputy ? { ...allocations, [DEPUTY]: [deputy.party] } : allocations, leader.party);
}

const allocatedPositions = (coalition: CoalitionState) => Object.entries(coalition.cabinetAllocations)
  .flatMap(([office, holders]) => holders.map(() => office));

export function assessPartner(coalition: CoalitionState, partner: Candidate, results: PollResult[]) {
  const gaps = coalition.coalitionPartners.map(member => coalitionPolicyGap(member, partner));
  const leadGap = gaps[0];
  const combinedFit = gaps.reduce((sum, gap) => sum + gap.compatibility, 0) / gaps.length;
  const partnerShare = shareOf(results, partner);
  const combinedShare = coalition.currentCoalitionPercentage + partnerShare;
  const pivotal = combinedShare > MAJORITY_THRESHOLD;
  const majorityReference = Math.max(MAJORITY_THRESHOLD, combinedShare);
  const bargainingShare = coalition.minorityMandate ? combinedShare : majorityReference;
  const partnerBargainingShare = bargainingShare > 0 ? partnerShare / bargainingShare : 0;
  const leadShare = bargainingShare > 0 ? shareOf(results, coalition.coalitionPartners[0]) / bargainingShare : 0;
  const allocatedWeight = cabinetWeight(allocatedPositions(coalition));
  const targetWeight = TOTAL_CABINET_WEIGHT * partnerBargainingShare;
  const proportionalWeight = TOTAL_CABINET_WEIGHT * partnerShare / majorityReference;
  const minimumWeight = Math.ceil(proportionalWeight * 0.55);
  const minimumMinistries = partnerShare >= 18 ? 3 : partnerShare >= 10 ? 2 : 0;
  // Leave room for the lead party and for future partners when a deal is short of a majority.
  const leadReserve = TOTAL_CABINET_WEIGHT * Math.max(0.25, leadShare - 0.18);
  const futureReserve = pivotal ? 0 : TOTAL_CABINET_WEIGHT * 0.12;
  const budget = Math.max(0, Math.min(
    targetWeight + TOTAL_CABINET_WEIGHT * (pivotal ? 0.19 : 0.09),
    TOTAL_CABINET_WEIGHT - allocatedWeight - leadReserve - futureReserve,
  ));
  const objection = gaps.find(gap => gap.redLine);
  const redLine = !!objection;
  // A formateur can sound out a difficult partner, especially if it would deliver a majority.
  const canApproach = partnerShare > 0 && gaps.every(gap => gap.compatibility >= 25)
    && combinedFit >= (pivotal ? 32 : coalition.minorityMandate ? 37 : 40);

  return {
    ...leadGap, redLine, objectionIssue: objection?.issue, combinedFit, partnerShare, combinedShare, pivotal, partnerBargainingShare,
    targetWeight, proportionalWeight, minimumWeight, minimumMinistries, budget, canApproach,
    rank: combinedFit + (pivotal ? 14 : 0) + Math.min(partnerShare, 30) * 0.45 - targetWeight * 0.13,
  };
}

export function assessPackage(coalition: CoalitionState, partner: Candidate, results: PollResult[], positions: string[]) {
  const partnerFit = assessPartner(coalition, partner, results);
  const weight = cabinetWeight(positions);
  const preferred = preferredMinistries(partner).filter(office => positions.includes(office));
  const generosity = Math.min(35, weight / Math.max(20, partnerFit.targetWeight) * 24);
  const appeal = partnerFit.combinedFit + generosity + preferred.length * 4 + (partnerFit.pivotal ? 3 : 0);
  const ministryCount = new Set(positions.filter(office => office !== JUNIOR && CABINET_POSITIONS[office])).size;
  const fair = weight >= partnerFit.minimumWeight && ministryCount >= partnerFit.minimumMinistries;
  return { ...partnerFit, weight, appeal, affordable: weight <= partnerFit.budget,
    fair, acceptable: fair && !partnerFit.redLine && appeal >= 86 };
}

/** Build an opening offer within the lead party's bargaining budget. */
export function buildCabinetOffer(
  coalition: CoalitionState, partner: Candidate, results: PollResult[]
): string[] | undefined {
  const fit = assessPartner(coalition, partner, results);
  const priorities = preferredMinistries(partner);
  const offices = availableCabinetPositions(coalition.cabinetAllocations)
    .filter(office => office.name !== DEPUTY)
    .sort((a, b) => Number(priorities.includes(b.name)) - Number(priorities.includes(a.name)) || b.importance - a.importance);
  const positions: string[] = [];
  let weight = 0;
  for (const office of offices) {
    if (weight + office.importance > fit.budget) continue;
    positions.push(office.name);
    weight += office.importance;
    const terms = assessPackage(coalition, partner, results, positions);
    if (terms.acceptable && weight >= fit.proportionalWeight * 0.72) return positions;
  }
  return positions.length && assessPackage(coalition, partner, results, positions).fair ? positions : undefined;
}

/** Find a package the recipient would take, leaving the lead party to decide what it can concede. */
export function buildCabinetCounteroffer(
  coalition: CoalitionState, partner: Candidate, results: PollResult[], opening: string[]
): string[] | undefined {
  const priorities = preferredMinistries(partner);
  let positions = availableCabinetPositions(coalition.cabinetAllocations)
    .sort((a, b) => Number(opening.includes(a.name)) - Number(opening.includes(b.name))
      || Number(priorities.includes(a.name)) - Number(priorities.includes(b.name))
      || b.importance - a.importance)
    .flatMap(office => Array<string>(office.slots).fill(office.name));
  // Acceptance only improves as available posts are added, so this is the feasibility check.
  if (!assessPackage(coalition, partner, results, positions).acceptable) return undefined;
  for (const office of positions) {
    const index = positions.indexOf(office);
    const reduced = positions.filter((_, i) => i !== index);
    if (reduced.length && assessPackage(coalition, partner, results, reduced).acceptable) positions = reduced;
  }
  return positions;
}

export function formationApprovalImpact(coalition: CoalitionState) {
  const [leader, ...partners] = coalition.coalitionPartners;
  const leadPosts = Object.values(coalition.cabinetAllocations).flat()
    .filter(party => party === leader.party).length;
  const leadShare = leadPosts / TOTAL_CABINET_POSTS;
  if (!partners.length) return { leadShare, ideology: 0, cabinet: 0, total: 0 };
  const averageFit = partners.reduce((sum, partner) => sum + coalitionPolicyGap(leader, partner).compatibility, 0) / partners.length;
  const ideology = Math.min(4, Math.round(Math.max(0, 65 - averageFit) / 12));
  // Losing half the posts is tolerable. Giving away the whole cabinet costs 12 points.
  const cabinet = Math.round(12 * Math.max(0, 1 - 2 * leadShare));
  return { leadShare, ideology, cabinet, total: ideology + cabinet };
}
