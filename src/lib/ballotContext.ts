import {
  UNAFFILIATED_ANALYSIS_ID,
  VALUES,
  type Candidate,
  type Country,
  type PoliticalValueKey,
  type RegionalEffect,
} from '@/types/game';
import type { CountryDistricts, ElectionMode } from '@/types/districts';
import { normalizedSalienceWeights } from '@/lib/partyPlatform';
import { resolveLeaderTrait } from '@/lib/campaignStrategy';
import { issueOwnershipUtility } from '@/lib/governingStrategy';

export interface AgendaFocus {
  axis: PoliticalValueKey;
  /** Multiplier boost above 1.0, e.g. 0.35 -> 1.35x salience weight on `axis`. */
  strength: number;
}

export interface PollOptions {
  recordChoices?: boolean;
  applyLoyalty?: boolean;
  runoff?: boolean;
  government?: readonly string[];
  /** Axes temporarily primed by active national trends and developing stories. */
  agenda?: readonly PoliticalValueKey[];
  /** Optional explicit campaign agenda push (8.5a hook). */
  agendaFocus?: AgendaFocus | null;
  outreach?: string | null;
  outreachWeeks?: number;
  /** Active regional effects keyed by region/nation name -> party name -> effect. */
  regionalEffects?: Record<string, Record<string, RegionalEffect>>;
  /** Temporary ballot-only national opportunity cost while player focuses a region (no durable standing injury). */
  regionalFocusPenalty?: number;
  /** Coalition association wear and contagion, keyed by candidate id (utility units). */
  coalitionUtility?: ReadonlyMap<number, number>;
  /** Active electoral mode, used to pace regime-dependent lifecycle dynamics (e.g. nascent penalty decay). */
  electoralMode?: ElectionMode;
}

export function bounded(value: number | undefined, limit: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(-limit, Math.min(limit, value))
    : 0;
}

/**
 * Stable per-voter participation barrier across polls (0..1), independent of
 * party and bloc. Eliminates artificial week-to-week turnout coin-flipping
 * without adding per-voter save storage.
 */
export function participationRank(index: number): number {
  let x = Math.imul(index + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Small deterministic local district personality offset (in [-110, +110] utility)
 * so demographically identical neighboring constituencies behave as distinct
 * communities without requiring extra save state.
 */
export function districtPersonality(districtId: string, partyName: string): number {
  const h = hashString(`${districtId}\0${partyName}`);
  // Triangular distribution centered at 0 for realistic modest local leans
  const u1 = (h & 0xffff) / 65535;
  const u2 = ((h >>> 16) & 0xffff) / 65535;
  return (u1 + u2 - 1) * 110;
}

export interface BallotPartyContext {
  /** Pre-ballot shared opinion/survey noise + junior-partner coalition wear. */
  utility: number;
  /** Slow-moving valence channels: Trust + Governing Record. */
  credibility: number;
  /** Salience-weighted durable issue-ownership utility bonus. */
  ownership: number;
  /** Mobilization / enthusiasm bonus applied to voter turnout probability. */
  mobilization: number;
}

export interface BallotContext {
  runoff: boolean;
  weights: number[];
  parties: BallotPartyContext[];
}

export function ballotContexts(
  country: Country | undefined,
  candidates: Candidate[],
  options: PollOptions,
  mock: boolean,
): BallotContext[] {
  const agenda = new Set(options.agenda ?? []);
  const focus = options.agendaFocus;
  // Shared pre-ballot survey/opinion shifts (replaces canceling post-hoc scalar noise).
  const national = candidates.map(() => (mock ? 0 : (Math.random() + Math.random() - 1) * 75));
  const contexts = [undefined, ...(country?.blocs ?? [])].map(bloc => {
    const weights = normalizedSalienceWeights(bloc?.salience);
    let sum = 0;
    for (let i = 0; i < VALUES.length; i++) {
      const axis = VALUES[i];
      if (agenda.has(axis)) weights[i] *= 1.3;
      if (focus && focus.axis === axis && focus.strength > 0) {
        weights[i] *= 1 + Math.min(0.6, focus.strength);
      }
      sum += weights[i];
    }
    const norm = sum > 0 ? VALUES.length / sum : 1;
    const normalizedWeights = weights.map(w => w * norm);
    const targeted = options.outreach === (bloc?.id ?? UNAFFILIATED_ANALYSIS_ID);
    const parties: BallotPartyContext[] = candidates.map((candidate, i) => {
      const trait = resolveLeaderTrait(candidate);
      const outreach = targeted && candidate.is_player
        ? (0.025 * trait.outreachBoost) / (1 + (options.outreachWeeks ?? 0) / 8)
        : 0;
      const local = mock ? 0 : (Math.random() + Math.random() - 1) * 65;
      const credibility = bounded(candidate.trust, 450) + bounded(candidate.record, 500);
      const ownership = issueOwnershipUtility(candidate, normalizedWeights);
      const focusCost = candidate.is_player && options.regionalFocusPenalty
        ? bounded(options.regionalFocusPenalty, 120)
        : 0;
      const coalitionCost = bounded(options.coalitionUtility?.get(candidate.id), 1400);
      return {
        utility: national[i] + local + focusCost + coalitionCost,
        credibility,
        ownership,
        mobilization: outreach + bounded(candidate.momentum, 2) * 0.004,
      };
    });
    return {
      runoff: !!options.runoff,
      weights: normalizedWeights,
      parties,
    };
  });
  return contexts;
}

export interface DistrictLocalTables {
  /** Indexed as [districtIndex * candidateCount + candidateIndex]. */
  utility: Float64Array;
  turnout: Float64Array;
}

function normalizePlaceKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resolve a narrative region or city name (from places.json / stories / local
 * elections) to one or more canonical district region/nation keys present in
 * `config.districts`. Handles exact matches, accent/case-insensitive matches,
 * substring matches (e.g. "Northern England" -> "North East" / "North West"),
 * and falls back cleanly when a map uses different region labels.
 */
/**
 * Canonical geographic key for a district, supporting all 49 bundled maps:
 * 1) `district.region` (when the map has >=2 distinct regions/nations)
 * 2) `district.nation`
 * 3) Seat-group name (`config.groups`) when the map groups by provinces/cantons/states
 * 4) `district.name` when the map is a flat 2–35 unit regional map (e.g. Netherlands, Ireland)
 */
export function districtGeographicKeys(config: CountryDistricts | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!config?.districts?.length) return map;
  const regNation = new Set<string>();
  for (const d of config.districts) {
    const label = d.region?.trim() || d.nation?.trim();
    if (label) regNation.add(label);
  }
  if (regNation.size >= 2) {
    for (const d of config.districts) {
      const label = d.region?.trim() || d.nation?.trim();
      if (label) map.set(d.id, label);
    }
    return map;
  }
  const groups = config.groups ?? [];
  if (groups.length >= 2) {
    for (const g of groups) {
      const label = g.name?.trim() || g.id;
      if (!label) continue;
      for (const id of g.districtIds) {
        map.set(id, label);
      }
    }
    if (new Set(map.values()).size >= 2) return map;
    map.clear();
  }
  if (config.districts.length >= 2 && config.districts.length <= 35) {
    for (const d of config.districts) {
      const label = d.name?.trim();
      if (label) map.set(d.id, label);
    }
  }
  return map;
}

export function resolveDistrictRegionKey(
  rawRegion: string | undefined,
  config: CountryDistricts | undefined,
): string | undefined {
  if (!rawRegion?.trim() || !config?.districts?.length) return undefined;
  const trimmed = rawRegion.trim();
  const keys = new Set<string>();
  for (const d of config.districts) {
    if (d.region) keys.add(d.region);
    if (d.nation) keys.add(d.nation);
  }
  for (const label of districtGeographicKeys(config).values()) {
    keys.add(label);
  }
  if (keys.has(trimmed)) return trimmed;
  const norm = normalizePlaceKey(trimmed);
  for (const key of keys) {
    if (normalizePlaceKey(key) === norm) return key;
  }
  for (const key of keys) {
    const kn = normalizePlaceKey(key);
    if (kn && norm && (kn.includes(norm) || norm.includes(kn))) return key;
  }
  // Token-overlap match (e.g. "West Midlands" vs "Midlands", "Flemish Brabant" vs "Flanders")
  const tokens = norm.split(' ').filter(t => t.length >= 4);
  if (tokens.length > 0) {
    for (const key of keys) {
      const kn = normalizePlaceKey(key);
      if (tokens.some(t => kn.includes(t))) return key;
    }
  }
  return undefined;
}

/**
 * Precomputes per-district utility and turnout offsets (persistent local
 * personality + active regional effects + correlated regional polling shock)
 * into flat typed arrays for fast inner-loop lookup in `conductPoll`.
 */
export function buildDistrictLocalTables(
  config: CountryDistricts,
  candidates: Candidate[],
  regionalEffects: Record<string, Record<string, RegionalEffect>> | undefined,
  mock: boolean,
): DistrictLocalTables {
  const dCount = config.districts.length;
  const cCount = candidates.length;
  const utility = new Float64Array(dCount * cCount);
  const turnout = new Float64Array(dCount * cCount);

  // Normalize regionalEffects keys once against the active district map so
  // narrative region labels (e.g. from mayoral cities or stories) reach their
  // districts even when spelling/diacritics differ from the map layer.
  const resolvedEffects = new Map<string, Record<string, RegionalEffect>>();
  if (regionalEffects) {
    for (const [rawKey, byParty] of Object.entries(regionalEffects)) {
      const targetKey = resolveDistrictRegionKey(rawKey, config) ?? rawKey;
      const existing = resolvedEffects.get(targetKey);
      if (!existing) {
        resolvedEffects.set(targetKey, { ...byParty });
      } else {
        for (const [party, eff] of Object.entries(byParty)) {
          const prev = existing[party];
          existing[party] = prev
            ? {
                utility: bounded(prev.utility + eff.utility, 600),
                turnout: bounded((prev.turnout ?? 0) + (eff.turnout ?? 0), 0.12),
                weeks: Math.max(prev.weeks, eff.weeks),
              }
            : eff;
        }
      }
    }
  }

  // Correlated regional shock per region & party (only on live polls)
  const regionShock = new Map<string, Float64Array>();
  const getRegionShock = (regionKey: string): Float64Array => {
    let arr = regionShock.get(regionKey);
    if (!arr) {
      arr = new Float64Array(cCount);
      if (!mock) {
        for (let c = 0; c < cCount; c++) {
          arr[c] = (Math.random() + Math.random() - 1) * 55;
        }
      }
      regionShock.set(regionKey, arr);
    }
    return arr;
  };

  const geoKeys = districtGeographicKeys(config);

  for (let d = 0; d < dCount; d++) {
    const district = config.districts[d];
    const geoKey = geoKeys.get(district.id);
    const regionKey = district.region || geoKey || district.nation || '__all__';
    const shock = getRegionShock(regionKey);
    const regionByParty = (district.region ? resolvedEffects.get(district.region) : undefined)
      ?? (geoKey && geoKey !== district.region ? resolvedEffects.get(geoKey) : undefined);
    const nationByParty = district.nation && district.nation !== district.region && district.nation !== geoKey
      ? resolvedEffects.get(district.nation)
      : undefined;
    const base = d * cCount;

    for (let c = 0; c < cCount; c++) {
      const partyName = candidates[c].party;
      const personality = districtPersonality(district.id, partyName);
      // Resolve region and nation effects per party independently (never let party A's
      // region effect suppress party B's nation effect!)
      const regEff = regionByParty?.[partyName];
      const natEff = nationByParty?.[partyName];
      const regU = regEff && regEff.weeks > 0 ? bounded(regEff.utility, 600) : 0;
      const natU = natEff && natEff.weeks > 0 ? bounded(natEff.utility, 600) : 0;
      const regT = regEff && regEff.weeks > 0 ? bounded(regEff.turnout, 0.12) : 0;
      const natT = natEff && natEff.weeks > 0 ? bounded(natEff.turnout, 0.12) : 0;
      utility[base + c] = personality + shock[c] + bounded(regU + natU, 600);
      turnout[base + c] = bounded(regT + natT, 0.12);
    }
  }

  return { utility, turnout };
}
