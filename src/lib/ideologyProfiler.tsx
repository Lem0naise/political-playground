import { VALUES, PoliticalValues, Candidate } from '@/types/game';

/**
 * Calculates the weighted average ideology of a group of parties (e.g. a coalition).
 * Uses the provided percentages (seat share or vote share) to weight the results.
 */
export function calculateWeightedIdeology(
  partners: Candidate[],
  percentages: Record<string, number>
): number[] {
  const coalitionValues: number[] = new Array(VALUES.length).fill(0);
  let totalWeight = 0;

  partners.forEach(partner => {
    const weight = percentages[partner.party] || 0;
    totalWeight += weight;

    VALUES.forEach((_, index) => {
      coalitionValues[index] += (partner.vals[index] ?? 0) * weight;
    });
  });

  if (totalWeight > 0) {
    VALUES.forEach((_, index) => {
      coalitionValues[index] = coalitionValues[index] / totalWeight;
    });
  } else {
    // If no weight (shouldn't happen), default to neutral center
    return new Array(VALUES.length).fill(0);
  }

  return coalitionValues;
}



export const DESCRIPTORS: Record<string, Record<string, string | null>> = {
  "prog_cons": { "-100": "radical progressive", "-30": "progressive", "0": null, "30": "conservative", "100": "ultra-conservative" },
  "nat_glob": { "-100": "ultranationalist", "-45": "nationalist", "0": null, "45": "globalist", "100": "internationalist" },
  "env_eco": { "-90": "environmentalist", "0": null, "50": null, "60": "pro-growth", "100": "anti-environmentalist" },
  "soc_cap": { "-100": "far-left", "-50": "left-wing", "-15": "centre-left", "0": null, "15": "centre-right", "40": "pro-market", "100": "laissez-faire capitalistic" },
  "pac_mil": { "-100": "pacifist", "10": null, "65": "hawkish", "100": "ultra-militarist" },
  "auth_ana": { "-100": "totalitarian", "-60": "authoritarian", "-10": null, "70": "libertarian", "100": "anarchist" },
  "rel_sec": { "-100": "theocratic", "-60": "religious", "0": null, "50": "secular", "100": "state atheism" },
};

// Comparative descriptors for when comparing player to a bloc
const COMPARATIVE_DESCRIPTORS: Record<string, { negative: string, positive: string }> = {
  "prog_cons": { negative: "progressive", positive: "conservative" },
  "nat_glob": { negative: "nationalist", positive: "globalist" },
  "env_eco": { negative: "environmentalist", positive: "pro-growth" },
  "soc_cap": { negative: "socialist", positive: "capitalist" },
  "pac_mil": { negative: "pacifist", positive: "militaristic" },
  "auth_ana": { negative: "authoritarian", positive: "libertarian" },
  "rel_sec": { negative: "religious", positive: "secular" },
};


// Color mapping for descriptors (customized for dark mode)
const COLOR_MAP: Record<string, string> = {
  'radical progressive': 'text-blue-300',
  progressive: 'text-blue-300',
  conservative: 'text-red-300',
  'ultra-conservative': 'text-red-300',

  ultranationalist: 'text-red-300',
  nationalist: 'text-red-300',
  globalist: 'text-blue-300',
  internationalist: 'text-blue-300',

  environmentalist: 'text-green-300',
  'pro-growth': 'text-yellow-300',
  'anti-environmentalist': 'text-amber-300',

  'far-left': 'text-red-300',
  'left-wing': 'text-red-300',
  'centre-left': 'text-orange-300',
  'centre-right': 'text-sky-300',
  'pro-market': 'text-blue-300',
  'laissez-faire capitalistic': 'text-purple-300',

  pacifist: 'text-teal-300',
  hawkish: 'text-red-300',
  'ultra-militarist': 'text-red-300',

  totalitarian: 'text-red-300',
  authoritarian: 'text-red-300',
  libertarian: 'text-yellow-300',
  anarchist: 'text-green-300',

  theocratic: 'text-yellow-300',
  religious: 'text-yellow-300',
  secular: 'text-blue-300',
  'state atheism': 'text-purple-300',
};

// Darker ink palette for light paper surfaces (party selection cards in light mode).
const PAPER_COLOR_MAP: Record<string, string> = {
  'radical progressive': 'text-blue-800',
  progressive: 'text-blue-800',
  conservative: 'text-red-800',
  'ultra-conservative': 'text-red-800',

  ultranationalist: 'text-red-800',
  nationalist: 'text-red-800',
  globalist: 'text-blue-800',
  internationalist: 'text-blue-800',

  environmentalist: 'text-green-800',
  'pro-growth': 'text-yellow-800',
  'anti-environmentalist': 'text-amber-800',

  'far-left': 'text-red-800',
  'left-wing': 'text-red-800',
  'centre-left': 'text-orange-800',
  'centre-right': 'text-sky-800',
  'pro-market': 'text-blue-800',
  'laissez-faire capitalistic': 'text-purple-800',

  pacifist: 'text-teal-800',
  hawkish: 'text-red-800',
  'ultra-militarist': 'text-red-800',

  totalitarian: 'text-red-800',
  authoritarian: 'text-red-800',
  libertarian: 'text-yellow-800',
  anarchist: 'text-green-800',

  theocratic: 'text-yellow-800',
  religious: 'text-yellow-800',
  secular: 'text-blue-800',
  'state atheism': 'text-purple-800',
};

// Theme-reactive CSS variable color mapping (adapts automatically via [data-theme="dark"]).
const THEMED_COLOR_MAP: Record<string, string> = {
  'radical progressive': 'text-[var(--ideo-blue)]',
  progressive: 'text-[var(--ideo-blue)]',
  conservative: 'text-[var(--ideo-red)]',
  'ultra-conservative': 'text-[var(--ideo-red)]',

  ultranationalist: 'text-[var(--ideo-red)]',
  nationalist: 'text-[var(--ideo-red)]',
  globalist: 'text-[var(--ideo-blue)]',
  internationalist: 'text-[var(--ideo-blue)]',

  environmentalist: 'text-[var(--ideo-green)]',
  'pro-growth': 'text-[var(--ideo-amber)]',
  'anti-environmentalist': 'text-[var(--ideo-amber)]',

  'far-left': 'text-[var(--ideo-red)]',
  'left-wing': 'text-[var(--ideo-red)]',
  'centre-left': 'text-[var(--ideo-orange)]',
  'centre-right': 'text-[var(--ideo-sky)]',
  'pro-market': 'text-[var(--ideo-blue)]',
  'laissez-faire capitalistic': 'text-[var(--ideo-purple)]',

  pacifist: 'text-[var(--ideo-teal)]',
  hawkish: 'text-[var(--ideo-red)]',
  'ultra-militarist': 'text-[var(--ideo-red)]',

  totalitarian: 'text-[var(--ideo-red)]',
  authoritarian: 'text-[var(--ideo-red)]',
  libertarian: 'text-[var(--ideo-amber)]',
  anarchist: 'text-[var(--ideo-green)]',

  theocratic: 'text-[var(--ideo-amber)]',
  religious: 'text-[var(--ideo-amber)]',
  secular: 'text-[var(--ideo-blue)]',
  'state atheism': 'text-[var(--ideo-purple)]',
};

export function getIdeologyDescriptors(vals: number[], tone: 'dark' | 'paper' | 'auto' = 'dark'): Array<{ key: string, desc: string, color: string }> {
  const descriptors: Array<{ key: string, desc: string, color: string }> = [];
  let orderTemplate: number[] = [];
  const palette = tone === 'auto' ? THEMED_COLOR_MAP : tone === 'paper' ? PAPER_COLOR_MAP : COLOR_MAP;
  const fallback = tone === 'auto' ? 'text-[var(--ideo-muted)]' : tone === 'paper' ? 'text-slate-600' : 'text-slate-300';
  VALUES.forEach((key, idx) => {
    const val = vals[idx];
    const descMap = DESCRIPTORS[key];
    // Find the closest key (numerically), regardless of value
    let closestKey: number | null = null;
    let minDiff = Infinity;
    for (const k in descMap) {
      const numK = Number(k);
      const diff = Math.abs(val - numK);
      if (diff < minDiff) {
        minDiff = diff;
        closestKey = numK;
      }
    }

    // If the closest descriptor is not null, add it
    if (closestKey !== null) {
      const desc = descMap[String(closestKey)];
      if (desc) {
        descriptors.push({
          key,
          desc,
          color: palette[desc] || fallback
        });
        orderTemplate.push(Math.abs(val));
      }
    }
  });
  const sortedDescriptors = [...descriptors];

  sortedDescriptors.sort((a, b) => {
    const indexA = descriptors.indexOf(a)
    const indexB = descriptors.indexOf(b)
    const comparison = orderTemplate[indexB] - orderTemplate[indexA];
    if (comparison === 0) {
      return indexA - indexB; // Preserve original order for ties
    }
    return comparison;
  })
  return sortedDescriptors;
}

export function getIdeologyProfile(vals: number[], variant: 'card' | 'inline' = 'card', tone?: 'dark' | 'paper') {
  return renderProfile(vals, variant, tone ?? 'auto');
}

function renderProfile(vals: number[], variant: 'card' | 'inline', tone: 'dark' | 'paper' | 'auto') {
  const descriptors = getIdeologyDescriptors(vals, tone);
  // Remove duplicates and nulls, keep order
  const seen = new Set<string>();
  const filtered = descriptors.filter(d => {
    if (!d.desc || seen.has(d.desc)) return false;
    seen.add(d.desc);
    return true;
  });
  const fallback = tone === 'auto' ? 'text-[var(--ideo-muted)]' : tone === 'paper' ? 'text-slate-600' : 'text-slate-300';
  const shown = filtered.length > 0
    ? filtered
    : [{ key: 'centrist', desc: 'centrist', color: fallback }];

  if (variant === 'inline') {
    return (
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {shown.map((d, i) => (
          <span key={d.key} className="inline-flex items-baseline gap-2">
            {i > 0 && <span className="text-[var(--site-muted)] opacity-50" aria-hidden="true">·</span>}
            <span
              className={`inline-block uppercase tracking-wider text-xs ${
                i < 2
                  ? 'font-semibold text-[var(--site-ink)]'
                  : 'font-medium text-[var(--site-ink-secondary)]'
              }`}
            >
              {d.desc}
            </span>
          </span>
        ))}
      </span>
    );
  }

  const fontSizes = [
    "text-lg sm:text-xl font-bold text-[var(--site-ink)]",
    "text-base sm:text-lg font-semibold text-[var(--site-ink)]",
    "text-sm sm:text-base font-medium text-[var(--site-ink-secondary)]",
    "text-xs sm:text-sm font-medium text-[var(--site-ink-secondary)]",
    "text-xs font-medium text-[var(--site-muted)]"
  ];

  return (
    <div className="bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg p-3 sm:p-4 mb-2 shadow-sm">
      <div className="flex items-center gap-2 border-b border-[var(--site-border)] pb-2 mb-3">
        <div className="w-1 h-3.5 bg-[var(--site-accent)] rounded-full"></div>
        <div className="font-semibold site-ink-secondary text-xs tracking-widest uppercase">
          Political Profile
        </div>
      </div>

      {/* Word Cloud Container */}
      <div className="flex flex-wrap items-baseline justify-center gap-x-3.5 gap-y-1.5 text-center py-1.5">
        {shown.map((d, i) => (
          <span
            key={d.key}
            className={`inline-block uppercase tracking-wider cursor-default ${fontSizes[i] || "text-xs font-medium text-[var(--site-muted)]"}`}
          >
            {d.desc}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Generate comparative ideology descriptors showing how a voter bloc perceives the player
 * relative to the bloc's center position on each political axis.
 *
 * When `blocSalience` is provided the results are ordered by salience-weighted distance
 * (most impactful gap first) and the severity label is boosted on high-salience axes —
 * matching the intuition that even a moderate mismatch on a core issue matters more than
 * a large gap on something the bloc barely cares about.
 */
export function getComparativeDescriptors(
  playerVals: number[],
  blocCenter: PoliticalValues,
  blocSalience?: Partial<PoliticalValues>,
): Array<{ key: string; desc: string; distance: number; weightedDistance: number }> {
  const comparisons: Array<{ key: string; desc: string; distance: number; weightedDistance: number }> = [];

  VALUES.forEach((key, idx) => {
    const playerValue = playerVals[idx];
    const blocValue = blocCenter[key];
    const distance = playerValue - blocValue;
    const absDistance = Math.abs(distance);

    // Salience for this axis (default 1.0 = normal importance)
    const salience = (blocSalience && typeof (blocSalience as any)[key] === 'number')
      ? Math.max(0, (blocSalience as any)[key] as number)
      : 1.0;

    // Lower the minimum gap threshold for high-salience axes so important
    // mismatches aren't silently filtered out.
    const threshold = 20 / Math.sqrt(salience);
    if (absDistance < threshold) return;

    const comparative = COMPARATIVE_DESCRIPTORS[key];
    if (!comparative) return;

    const direction = distance > 0 ? comparative.positive : comparative.negative;

    // Boost effective distance by salience when choosing severity label,
    // so a moderately-far gap on a core axis reads as serious.
    const effectiveDistance = absDistance * salience;

    let descriptor: string;
    if (effectiveDistance >= 70) {
      descriptor = `far too ${direction}`;
    } else if (effectiveDistance >= 45) {
      descriptor = `too ${direction}`;
    } else {
      descriptor = `slightly too ${direction}`;
    }

    comparisons.push({
      key,
      desc: descriptor,
      distance: absDistance,
      weightedDistance: effectiveDistance
    });
  });

  // Sort by salience-weighted distance (most impactful gap first)
  comparisons.sort((a, b) => b.weightedDistance - a.weightedDistance);

  return comparisons;
}
