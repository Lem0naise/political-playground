import type { KeyboardEvent } from 'react';
import type { CountryDistricts } from '@/types/districts';

interface Props {
  districts: CountryDistricts;
  colours?: Record<string, string>;
  details?: Record<string, string>;
  title: string;
  compact?: boolean;
  selectedId?: string;
  onSelect?: (districtId: string) => void;
}

export default function DistrictMap({ districts, colours = {}, details = {}, title, compact = false, selectedId, onSelect }: Props) {
  function selectFromKeyboard(event: KeyboardEvent<SVGPathElement>, districtId: string) {
    if (!onSelect) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(districtId);
    }
  }

  return (
    <figure className="min-w-0">
      <svg
        viewBox="0 0 1000 700"
        role="img"
        aria-label={title}
        className={`w-full rounded-lg border border-slate-700 bg-slate-950/60 ${compact ? 'max-h-72' : 'max-h-[460px]'}`}
      >
        <title>{title}</title>
        {districts.districts.map(district => {
          const selected = selectedId === district.id;
          const label = `${district.name}${details[district.id] ? ` — ${details[district.id]}` : ''}`;
          return (
            <path
              key={district.id}
              d={district.path}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? `Show ${district.name} breakdown` : undefined}
              aria-pressed={onSelect ? selected : undefined}
              fill={colours[district.id] ?? '#334155'}
              stroke={selected ? '#fde047' : '#cbd5e1'}
              strokeWidth={selected ? 3.5 : 1.2}
              strokeLinejoin="round"
              className={`${onSelect ? 'cursor-pointer transition-opacity hover:opacity-80 focus-visible:outline-none' : 'transition-colors hover:opacity-80'}`}
              onClick={onSelect ? () => onSelect(district.id) : undefined}
              onKeyDown={onSelect ? event => selectFromKeyboard(event, district.id) : undefined}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </svg>
      {districts.mapKind !== 'official' && (
        <figcaption className="mt-1 text-xs text-slate-400">
          Illustrative administrative boundaries; seat boundaries are a game abstraction.
        </figcaption>
      )}
    </figure>
  );
}
