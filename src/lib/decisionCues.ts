import { VALUES, type PoliticalValueKey, type PoliticalValues } from '@/types/game';

export interface DecisionCueAxis {
  axis: PoliticalValueKey;
  direction: -1 | 1;
  lean: string;
}

export interface DecisionAxisCue {
  /** One short qualitative phrase, e.g. "Leans progressive and libertarian". */
  label: string;
  /** The dominant axes behind the label, strongest first. */
  axes: DecisionCueAxis[];
}

const AXIS_LEANS: Record<PoliticalValueKey, { negative: string; positive: string }> = {
  prog_cons: { negative: 'progressive', positive: 'conservative' },
  nat_glob: { negative: 'nationalist', positive: 'globalist' },
  env_eco: { negative: 'environmentalist', positive: 'pro-growth' },
  soc_cap: { negative: 'economically left', positive: 'economically right' },
  pac_mil: { negative: 'pacifist', positive: 'security-minded' },
  auth_ana: { negative: 'authoritarian', positive: 'libertarian' },
  rel_sec: { negative: 'religious', positive: 'secular' },
};

/** Secondary axes within this ratio of the strongest effect are shown too. */
export const CUE_SECONDARY_RATIO = 0.5;
/** Cap the cue so a broad platform shift stays readable. */
export const CUE_MAX_AXES = 3;

function joinLeans(leans: string[]): string {
  if (leans.length === 0) return '';
  if (leans.length === 1) return `Leans ${leans[0]}`;
  if (leans.length === 2) return `Leans ${leans[0]} and ${leans[1]}`;
  return `Leans ${leans.slice(0, -1).join(', ')} and ${leans[leans.length - 1]}`;
}

/**
 * Derive a restrained, qualitative ideological lean from an event choice's
 * declared axis shifts only. It never exposes numeric values, standing,
 * approval, internal actions or other hidden consequences.
 *
 * Dominant axes are the largest nonzero effect and any other nonzero axis at
 * least half as large (ties follow `VALUES` order). Choices with no axis shift
 * return null so no cue is rendered for purely procedural choices.
 */
export function deriveDecisionCue(
  effect: Partial<PoliticalValues> | null | undefined,
): DecisionAxisCue | null {
  if (!effect) return null;
  const ranked = VALUES
    .map((axis, index) => ({ axis, index, value: effect[axis] ?? 0 }))
    .filter(entry => Number.isFinite(entry.value) && Math.abs(entry.value) > 0)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.index - b.index);
  if (ranked.length === 0) return null;

  const strongest = Math.abs(ranked[0].value);
  const dominant = ranked
    .filter((entry, index) => index === 0 || Math.abs(entry.value) >= strongest * CUE_SECONDARY_RATIO)
    .slice(0, CUE_MAX_AXES);
  const axes: DecisionCueAxis[] = dominant.map(entry => {
    const direction: -1 | 1 = entry.value < 0 ? -1 : 1;
    return {
      axis: entry.axis,
      direction,
      lean: AXIS_LEANS[entry.axis][direction < 0 ? 'negative' : 'positive'],
    };
  });
  return { label: joinLeans(axes.map(axis => axis.lean)), axes };
}
