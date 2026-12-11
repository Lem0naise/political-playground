import { getComparativeDescriptors } from '@/lib/ideologyProfiler';
import { issueLabel } from '@/lib/partyNames';
import { VALUES, type UnaffiliatedVoterStatistics, type VoterSample } from '@/types/game';

const MINIMUM_SAMPLE = 12;
const POLICY_GAP = 12;

function SampleReport({ title, sample, platform }: { title: string; sample: VoterSample; platform: number[] }) {
  const values = sample.values;
  const enoughVoters = values && sample.size >= MINIMUM_SAMPLE;
  const commonIssues = enoughVoters ? VALUES.map((axis, i) => ({ axis, gap: Math.abs(platform[i] - values[axis]) }))
    .filter(({ gap }) => gap < POLICY_GAP).sort((a, b) => a.gap - b.gap).slice(0, 3).map(({ axis }) => issueLabel(axis)) : [];
  const gaps = enoughVoters ? getComparativeDescriptors(platform, values, undefined, POLICY_GAP).slice(0, 3).map(gap => gap.desc) : [];

  return (
    <div className="space-y-0.5">
      <h4 className="font-semibold text-white">{title} <span className="font-normal text-slate-400">· {sample.size.toLocaleString()} sampled</span></h4>
      {!enoughVoters && <p>Too few voters for a policy comparison.</p>}
      {commonIssues.length > 0 && <p>Closest on {commonIssues.join(', ')}.</p>}
      {gaps.length > 0 && <p>Compared with this group’s average, your party is {gaps.join(', ')}.</p>}
    </div>
  );
}

export function UnaffiliatedAnalysis({ analysis, platform }: {
  analysis: NonNullable<UnaffiliatedVoterStatistics['analysis']>;
  platform: number[];
}) {
  return (
    <details className="mt-2 border-t border-slate-600 pt-2 text-xs text-slate-300">
      <summary className="cursor-pointer font-semibold text-blue-300">Analyse unaffiliated voters</summary>
      <div className="mt-2 space-y-2">
        <SampleReport title="Your supporters" sample={analysis.supporters} platform={platform} />
        <SampleReport title="Nearby non-supporters" sample={analysis.nearby} platform={platform} />
        <p className="text-slate-400">Nearby voters had broadly similar views and backed another party or sat out.</p>
      </div>
    </details>
  );
}
