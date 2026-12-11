export type PartyLoyalty = ReadonlyMap<number, ReadonlyMap<number, number>>;

const ATTACHMENT_SCALE = 128;
const REINFORCEMENT = 28;
export const OPENING_WEEKS = 6;

// Store one party ID and an integer strength (0–100) per voter.
export function attachmentStrength(memory: number): number {
  return memory % ATTACHMENT_SCALE;
}

export function attachedParty(memory: number): number {
  return Math.floor(memory / ATTACHMENT_SCALE);
}

export function advanceAttachment(memory: number, vote: number): number {
  const party = attachedParty(memory);
  const strength = attachmentStrength(memory);
  if (vote >= 0 && vote === party) return party * ATTACHMENT_SCALE + Math.min(100, strength + REINFORCEMENT);
  const remaining = strength - (vote < 0 ? 13 : 40);
  if (remaining > 0) return party * ATTACHMENT_SCALE + remaining;
  return vote < 0 ? 0 : vote * ATTACHMENT_SCALE + REINFORCEMENT;
}

export function transferAttachments(memory: number[], loyalty: PartyLoyalty): number[] {
  const successors = new Map<number, { party: number; weight: number }>();
  for (const [predecessor, options] of loyalty) {
    let preferred = { party: 0, weight: 0 };
    for (const [party, weight] of options) {
      if (weight > preferred.weight) preferred = { party, weight };
    }
    successors.set(predecessor, preferred);
  }
  return memory.map(value => {
    const successor = successors.get(attachedParty(value));
    if (!value || !successor) return value;
    const strength = Math.floor(attachmentStrength(value) * successor.weight);
    return strength ? successor.party * ATTACHMENT_SCALE + strength : 0;
  });
}

export function advanceOpening(previous: number, issue: number): number {
  if (!issue) return 0;
  const start = issue * OPENING_WEEKS;
  return previous >= start && previous < start + OPENING_WEEKS
    ? Math.min(previous + 1, start + OPENING_WEEKS - 1) : start;
}

export function hasDurableOpening(streak: number): boolean {
  return streak % OPENING_WEEKS === OPENING_WEEKS - 1;
}
