import type { GameState } from '@/types/game';
import type { AtlasAggregateUnit, AtlasDistrictUnit, AtlasModel } from '@/lib/resultsAtlas';

export interface AtlasRevealProgress {
  /** Seats declared so far, keyed by party key (candidate id string). */
  seats: Record<string, number>;
  /** Total seats declared so far. */
  declaredSeatTotal: number;
  /** Number of district polygons declared so far (for PR waves this counts members). */
  declaredCount: number;
}

export interface AtlasRevealStep {
  id: string;
  /** District IDs whose map paths flip at this declaration. */
  districtIds: string[];
  /** Seats won in this declaration, keyed by party key. */
  seats: Record<string, number>;
  seatsCount: number;
  /** ms after the reveal starts (includes the opening suspense beat). */
  atMs: number;
  /** False when clicking a district should not award its seats before the scheduled wave. */
  awardOnDemand?: boolean;
}

export interface AtlasRevealPlan {
  steps: AtlasRevealStep[];
  /** Timestamp of the last declaration (ms from start). */
  totalMs: number;
  totalSeats: number;
  /** Every district path ID initially rendered as undeclared, in reveal order. */
  districtOrder: string[];
}

export const EMPTY_REVEAL_PROGRESS: AtlasRevealProgress = Object.freeze({
  seats: {},
  declaredSeatTotal: 0,
  declaredCount: 0,
});

const REVEAL_STORAGE_KEY = 'atlas-revealed-elections';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function electionRevealKey(state: GameState, model: AtlasModel): string {
  return [
    state.country,
    state.campaignType ?? 'parliamentary',
    state.campaignTerm ?? 1,
    state.completedCampaignWeeks ?? 0,
    state.currentPoll,
    model.mode,
    model.totalSeats,
    model.seatParties.map(party => `${party.key}:${party.seats}`).join(','),
  ].join('|');
}

function readSeenKeys(): string[] {
  try {
    const raw = window.sessionStorage.getItem(REVEAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export function hasSeenReveal(key: string): boolean {
  if (typeof window === 'undefined') return false;
  return readSeenKeys().includes(key);
}

export function markRevealSeen(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const keys = readSeenKeys().filter(entry => entry !== key);
    keys.push(key);
    window.sessionStorage.setItem(REVEAL_STORAGE_KEY, JSON.stringify(keys.slice(-20)));
  } catch {
    // Restricted storage simply means the reveal can play again next visit.
  }
}

export const ATLAS_REVEAL_MIN_MS = 10000;
export const ATLAS_REVEAL_SETTLE_MS = 650;

function revealTimes(count: number): number[] {
  if (count <= 0) return [];
  const targetMs = Math.max(ATLAS_REVEAL_MIN_MS + 500, 8000 + 200 * Math.sqrt(count));
  if (count >= 150) {
    // Large chambers: short suspense beat, accelerating safe-seat avalanche,
    // then a decelerating close-margin finale. Every chamber lasts >10s.
    const scale = count / 650;
    const openCount = Math.max(1, Math.round(count * 0.12));
    const closeCount = Math.max(1, Math.round(count * 0.09));
    const midCount = Math.max(0, count - openCount - closeCount);
    const beat = 450;
    const openMs = 1400;
    const midMs = 4400 * scale;
    const closeMs = 2900 * Math.sqrt(scale);
    const rawTotal = beat + openMs + midMs + closeMs;
    const factor = targetMs / Math.max(1, rawTotal);
    const times: number[] = [];
    for (let i = 0; i < openCount; i++) {
      times.push((beat + openMs * ((i + 1) / openCount)) * factor);
    }
    for (let i = 0; i < midCount; i++) {
      times.push((beat + openMs + midMs * ((i + 1) / midCount)) * factor);
    }
    for (let i = 0; i < closeCount; i++) {
      const u = (i + 1) / closeCount;
      times.push((beat + openMs + midMs + closeMs * u * u) * factor);
    }
    return times;
  }
  // Small chambers and PR region waves: legible drops stretched to >10s.
  const step = count <= 8 ? 550
    : count <= 12 ? 250
      : count <= 15 ? 200
        : count <= 24 ? 125
          : Math.max(60, Math.min(250, 4200 / count));
  const rawLast = 350 + step * count;
  const factor = targetMs / Math.max(1, rawLast);
  return Array.from({ length: count }, (_, index) => (350 + step * (index + 1)) * factor);
}

interface RevealEntity {
  id: string;
  districtIds: string[];
  seats: Record<string, number>;
  seatsCount: number;
  lead: number;
  weight: number;
  name: string;
}

function cleanSeats(raw: Record<string, number>): { seats: Record<string, number>; total: number } {
  const seats: Record<string, number> = {};
  let total = 0;
  for (const [key, value] of Object.entries(raw)) {
    const count = Math.max(0, Math.round(value));
    if (count > 0) {
      seats[key] = count;
      total += count;
    }
  }
  return { seats, total };
}

function fpEntity(district: AtlasDistrictUnit): RevealEntity | null {
  if (!district.hasResult || !district.winnerId) return null;
  let seats: Record<string, number> = {};
  let total = 0;
  for (const [key, count] of Object.entries(district.winnerSeatCounts)) {
    const clean = Math.max(0, Math.round(count));
    if (clean > 0) {
      seats[key] = clean;
      total += clean;
    }
  }
  if (total <= 0) {
    const seatsCount = district.winnerSeats > 0 ? district.winnerSeats : 1;
    seats = { [district.winnerId]: seatsCount };
    total = seatsCount;
  }
  return {
    id: district.id,
    districtIds: [district.id],
    seats,
    seatsCount: total,
    lead: district.lead,
    weight: district.weight,
    name: district.name,
  };
}

function prRegionEntity(region: AtlasAggregateUnit): RevealEntity | null {
  if (!region.hasResult || region.totalSeats <= 0) return null;
  const memberIds = region.members.filter(member => member.hasResult).map(member => member.id);
  if (!memberIds.length) return null;
  const { seats, total } = cleanSeats(region.seats);
  if (total <= 0) return null;
  return {
    id: region.id,
    districtIds: memberIds,
    seats,
    seatsCount: total,
    lead: region.lead,
    weight: region.totalSeats,
    name: region.name,
  };
}

function prDistrictEntity(district: AtlasDistrictUnit): RevealEntity | null {
  if (!district.hasResult) return null;
  const rawSeats = district.groupSeats ?? (district.winnerId ? { [district.winnerId]: 1 } : {});
  const { seats, total } = cleanSeats(rawSeats);
  if (total <= 0) return null;
  return {
    id: district.id,
    districtIds: [district.id],
    seats,
    seatsCount: total,
    lead: district.lead,
    weight: total,
    name: district.name,
  };
}

/**
 * Build the Declaration Night reveal order from final results.
 *
 * FPTP and winner-take-all block divisions declare individual districts,
 * widest margin first; a multi-member division awards all its seats together.
 * District-PR declares whole groups/regions as one wave so seats are never
 * attributed to districts as if they were separate FPTP constituencies.
 */
export function buildAtlasRevealPlan(model: AtlasModel): AtlasRevealPlan | null {
  const result = model.result;
  if (!result) return null;
  if (model.nationalList) {
    // One nationwide allocation: fill kieskringen by local vote lead, then
    // award the national seat totals when the final kieskring is counted.
    const national = cleanSeats(result.groups[0]?.seats ?? {});
    const local = model.districts
      .filter(district => district.hasResult && district.leaderId)
      .map(district => ({
        id: district.id,
        districtIds: [district.id],
        seats: {} as Record<string, number>,
        seatsCount: 0,
        lead: district.lead,
        weight: district.weight,
        name: district.name,
      }));
    if (!local.length) return null;
    local.sort((a, b) =>
      b.lead - a.lead
      || b.weight - a.weight
      || a.name.localeCompare(b.name)
      || a.id.localeCompare(b.id));
    const times = revealTimes(local.length);
    const steps: AtlasRevealStep[] = local.map((entity, index) => {
      const last = index === local.length - 1;
      return {
        id: entity.id,
        districtIds: entity.districtIds,
        seats: last ? national.seats : {},
        seatsCount: last ? national.total : 0,
        atMs: times[index],
        awardOnDemand: false,
      };
    });
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || national.total,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  if (model.isCompensatoryPr) {
    // Two-tier compensatory PR: declare each province's regional list seats,
    // then award the national compensatory list seats as a final national wave.
    const groupById = new Map(result.groups.map(group => [group.groupId, group]));
    const provincial: RevealEntity[] = [];
    for (const district of model.districts) {
      const groupResult = district.groupId ? groupById.get(district.groupId) : undefined;
      const { seats, total } = cleanSeats(groupResult?.seats ?? {});
      if (total <= 0) continue;
      provincial.push({
        id: district.id,
        districtIds: [district.id],
        seats,
        seatsCount: total,
        lead: district.lead,
        weight: district.weight,
        name: district.name,
      });
    }
    provincial.sort((a, b) =>
      b.weight - a.weight
      || a.name.localeCompare(b.name)
      || a.id.localeCompare(b.id));
    const entities: RevealEntity[] = [...provincial];
    const national = cleanSeats(result.nationalListSeatsByParty ?? {});
    if (national.total > 0) {
      entities.push({
        id: 'national-list',
        districtIds: [],
        seats: national.seats,
        seatsCount: national.total,
        lead: 0,
        weight: national.total,
        name: 'National list',
      });
    }
    if (!entities.length) return null;
    const times = revealTimes(entities.length);
    const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
      id: entity.id,
      districtIds: entity.districtIds,
      seats: entity.seats,
      seatsCount: entity.seatsCount,
      atMs: times[index],
    }));
    const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || fallbackTotal,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  if (model.isEstonian) {
    // Estonian quota districts: declare each district's district mandates,
    // then award the nationwide compensation mandates as a final national wave.
    const groupById = new Map(result.groups.map(group => [group.groupId, group]));
    const districtEntities: RevealEntity[] = [];
    for (const district of model.districts) {
      const groupResult = district.groupId ? groupById.get(district.groupId) : undefined;
      const { seats, total } = cleanSeats(groupResult?.seats ?? {});
      if (total <= 0) continue;
      districtEntities.push({
        id: district.id,
        districtIds: [district.id],
        seats,
        seatsCount: total,
        lead: district.lead,
        weight: district.weight,
        name: district.name,
      });
    }
    districtEntities.sort((a, b) =>
      b.weight - a.weight
      || a.name.localeCompare(b.name)
      || a.id.localeCompare(b.id));
    const entities: RevealEntity[] = [...districtEntities];
    const compensation = cleanSeats(result.compensationSeatsByParty ?? {});
    if (compensation.total > 0) {
      entities.push({
        id: 'national-compensation',
        districtIds: [],
        seats: compensation.seats,
        seatsCount: compensation.total,
        lead: 0,
        weight: compensation.total,
        name: 'Compensation mandates',
      });
    }
    if (!entities.length) return null;
    const times = revealTimes(entities.length);
    const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
      id: entity.id,
      districtIds: entity.districtIds,
      seats: entity.seats,
      seatsCount: entity.seatsCount,
      atMs: times[index],
    }));
    const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || fallbackTotal,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  if (model.isParallelMixed) {
    // Parallel mixed: declare the 289 single-member winners first, then add
    // the 11 proportional-block waves as separate party-list seat awards.
    // Block steps carry no district IDs so districts are not re-declared.
    const districtEntities = model.districts
      .map(fpEntity)
      .filter((entity): entity is RevealEntity => !!entity)
      .sort((a, b) =>
        b.lead - a.lead
        || b.weight - a.weight
        || a.name.localeCompare(b.name)
        || a.id.localeCompare(b.id));
    const groupDefinitions = new Map(model.config.groups.map(group => [group.id, group]));
    const prEntities: RevealEntity[] = [];
    for (const groupResult of result.groups) {
      const definition = groupDefinitions.get(groupResult.groupId);
      if (!definition) continue;
      const { seats, total } = cleanSeats(groupResult.seats);
      if (total <= 0) continue;
      prEntities.push({
        id: `pr:${groupResult.groupId}`,
        districtIds: [],
        seats,
        seatsCount: total,
        lead: 0,
        weight: total,
        name: definition.name,
      });
    }
    prEntities.sort((a, b) => b.seatsCount - a.seatsCount || a.name.localeCompare(b.name));
    const entities = [...districtEntities, ...prEntities];
    if (!entities.length) return null;
    const times = revealTimes(entities.length);
    const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
      id: entity.id,
      districtIds: entity.districtIds,
      seats: entity.seats,
      seatsCount: entity.seatsCount,
      atMs: times[index],
    }));
    const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || fallbackTotal,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  if (model.isSemiLinked) {
    // Semi-linked mixed-member: declare the 254 FPTP constituency winners,
    // then award the nationwide 46-seat PR list as a single final wave.
    const districtEntities = model.districts
      .map(fpEntity)
      .filter((entity): entity is RevealEntity => !!entity)
      .sort((a, b) =>
        b.lead - a.lead
        || b.weight - a.weight
        || a.name.localeCompare(b.name)
        || a.id.localeCompare(b.id));
    const prEntities: RevealEntity[] = [];
    const prGroup = result.groups[0];
    if (prGroup) {
      const { seats, total } = cleanSeats(prGroup.seats);
      if (total > 0) {
        const definition = model.config.groups.find(group => group.id === prGroup.groupId);
        prEntities.push({
          id: `pr:${prGroup.groupId}`,
          districtIds: [],
          seats,
          seatsCount: total,
          lead: 0,
          weight: total,
          name: definition?.name ?? 'National PR list',
        });
      }
    }
    const entities = [...districtEntities, ...prEntities];
    if (!entities.length) return null;
    const times = revealTimes(entities.length);
    const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
      id: entity.id,
      districtIds: entity.districtIds,
      seats: entity.seats,
      seatsCount: entity.seatsCount,
      atMs: times[index],
    }));
    const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || fallbackTotal,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  if (model.mixedMember && model.config.mixedMember?.regionalLists === false) {
    // New Zealand MMP: declare the single-member electorate winners first,
    // then award the nationwide list seats as one final wave.
    const districtEntities = model.districts
      .map(fpEntity)
      .filter((entity): entity is RevealEntity => !!entity)
      .sort((a, b) =>
        b.lead - a.lead
        || b.weight - a.weight
        || a.name.localeCompare(b.name)
        || a.id.localeCompare(b.id));
    const listEntities: RevealEntity[] = [];
    const nationalGroup = result.groups.find(group => group.groupId === 'national');
    if (nationalGroup) {
      const { seats, total } = cleanSeats(nationalGroup.listSeats ?? {});
      if (total > 0) {
        listEntities.push({
          id: 'national-list',
          districtIds: [],
          seats,
          seatsCount: total,
          lead: 0,
          weight: total,
          name: 'List seats',
        });
      }
    }
    const entities = [...districtEntities, ...listEntities];
    if (!entities.length) return null;
    const times = revealTimes(entities.length);
    const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
      id: entity.id,
      districtIds: entity.districtIds,
      seats: entity.seats,
      seatsCount: entity.seatsCount,
      atMs: times[index],
    }));
    const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
    return {
      steps,
      totalMs: times[times.length - 1] ?? 0,
      totalSeats: model.totalSeats || fallbackTotal,
      districtOrder: steps.flatMap(step => step.districtIds),
    };
  }

  let entities: RevealEntity[];
  if (model.isFptp) {
    entities = model.districts.map(fpEntity).filter((entity): entity is RevealEntity => !!entity);
  } else if (model.config.groups.length === model.districts.length
    && model.config.groups.every(group => group.districtIds.length === 1)) {
    // Each district is its own seat group (e.g. Spanish provinces): declare
    // every constituency's allocation directly instead of pairing them into
    // broader regional waves.
    entities = model.districts
      .map(prDistrictEntity)
      .filter((entity): entity is RevealEntity => !!entity);
  } else {
    const regionEntities = model.regions
      .map(prRegionEntity)
      .filter((entity): entity is RevealEntity => !!entity);
    if (regionEntities.length >= 2) {
      entities = regionEntities;
    } else {
      entities = model.districts
        .map(prDistrictEntity)
        .filter((entity): entity is RevealEntity => !!entity);
    }
  }
  if (!entities.length) return null;
  entities.sort((a, b) =>
    b.lead - a.lead
    || b.weight - a.weight
    || a.name.localeCompare(b.name)
    || a.id.localeCompare(b.id));

  const times = revealTimes(entities.length);
  const steps: AtlasRevealStep[] = entities.map((entity, index) => ({
    id: entity.id,
    districtIds: entity.districtIds,
    seats: entity.seats,
    seatsCount: entity.seatsCount,
    atMs: times[index],
  }));
  const fallbackTotal = steps.reduce((sum, step) => sum + step.seatsCount, 0);
  return {
    steps,
    totalMs: times[times.length - 1] ?? 0,
    totalSeats: model.totalSeats || fallbackTotal,
    districtOrder: steps.flatMap(step => step.districtIds),
  };
}
