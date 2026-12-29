import ZoomableMapSvg from './ZoomableMapSvg';
import type { CountryDistricts } from '@/types/districts';

interface Props {
  districts: CountryDistricts;
  colours?: Record<string, string>;
  details?: Record<string, string>;
  title: string;
  compact?: boolean;
  /** Hide the boundary-provenance caption where map credits are linked elsewhere (e.g. setup preview). */
  showNote?: boolean;
  selectedId?: string;
  onSelect?: (districtId: string) => void;
}

export default function DistrictMap({ districts, colours = {}, details = {}, title, compact = false, showNote = true, selectedId, onSelect }: Props) {
  return (
    <figure className="min-w-0">
      <ZoomableMapSvg key={title} label={title} className={`w-full rounded-lg border border-[var(--site-border)] bg-[var(--site-canvas-tint)] ${compact ? 'max-h-72' : 'max-h-[460px]'}`}
      >
        <title>{title}</title>
        {districts.districts.map(district => {
          const selected = selectedId === district.id;
          const label = `${district.name}${details[district.id] ? ` — ${details[district.id]}` : ''}`;
          return (
            <path
              key={district.id}
              d={district.path}
              fill={colours[district.id] ?? '#334155'}
              stroke={selected ? '#fde047' : '#cbd5e1'}
              strokeWidth={selected ? 3.5 : 1.2}
              strokeLinejoin="round"
              className={`${onSelect ? 'cursor-pointer transition-opacity hover:opacity-80 focus-visible:outline-none' : 'transition-colors hover:opacity-80'}`}
              onClick={onSelect ? () => onSelect(district.id) : undefined}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </ZoomableMapSvg>
      {showNote && districts.mapKind !== 'official' && (
        <figcaption className="mt-1 text-xs site-muted">
          Approximate boundaries. <a href="/credits" className="underline">Map sources</a>
        </figcaption>
      )}
    </figure>
  );
}
