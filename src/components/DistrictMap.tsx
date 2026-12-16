import type { CountryDistricts } from '@/types/districts';

interface Props {
  districts: CountryDistricts;
  colours?: Record<string, string>;
  details?: Record<string, string>;
  title: string;
  compact?: boolean;
}

export default function DistrictMap({ districts, colours = {}, details = {}, title, compact = false }: Props) {
  return (
    <figure className="min-w-0">
      <svg
        viewBox="0 0 1000 700"
        role="img"
        aria-label={title}
        className={`w-full rounded-lg border border-slate-700 bg-slate-950/60 ${compact ? 'max-h-72' : 'max-h-[460px]'}`}
      >
        <title>{title}</title>
        {districts.districts.map(district => (
          <path
            key={district.id}
            d={district.path}
            fill={colours[district.id] ?? '#334155'}
            stroke="#cbd5e1"
            strokeWidth={1.2}
            strokeLinejoin="round"
            className="transition-colors hover:opacity-80"
          >
            <title>{`${district.name}${details[district.id] ? ` — ${details[district.id]}` : ''}`}</title>
          </path>
        ))}
      </svg>
      {districts.mapKind !== 'official' && (
        <figcaption className="mt-1 text-xs text-slate-400">
          Illustrative administrative boundaries; seat boundaries are a game abstraction.
        </figcaption>
      )}
    </figure>
  );
}
