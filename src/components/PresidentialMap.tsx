import type { CountryDistricts } from '@/types/districts';
import type { PresidentialResultRow } from '@/types/game';
import { presidentialMapUnitKey, presidentialMapUnitLabel } from '@/lib/presidentialElection';

export interface PresidentialMapBreakdownInput {
  leaders: Record<string, number>;
  shares: Record<string, Record<string, number>>;
  electoralVotes?: Record<string, number>;
}

interface PresidentialMapProps {
  config: CountryDistricts;
  breakdown: PresidentialMapBreakdownInput;
  rows: PresidentialResultRow[];
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  revealing?: boolean;
  declaredKeys?: ReadonlySet<string>;
  justDeclaredKeys?: ReadonlySet<string>;
  finalKey?: string | null;
  svgClassName: string;
  unitClassName: string;
  ariaLabel: string;
  caption?: string;
}

/**
 * Shared SVG renderer for presidential maps: French regions on the constituency
 * geometry and US states on the 50-state map. Paths come straight from
 * districts.json, so orientation, insets and detail stay consistent with the
 * Results Atlas and district modes.
 */
export default function PresidentialMap({
  config,
  breakdown,
  rows,
  selectedKey,
  onSelectKey,
  revealing = false,
  declaredKeys,
  justDeclaredKeys,
  finalKey = null,
  svgClassName,
  unitClassName,
  ariaLabel,
  caption,
}: PresidentialMapProps) {
  const rowById = new Map(rows.map(row => [row.candidateId, row]));

  return (
    <div className="presidential-map-stage">
      <svg
        viewBox="0 0 1000 700"
        role="img"
        aria-label={ariaLabel}
        className={`${svgClassName}${revealing ? ' is-revealing' : ''}`}
      >
        {config.districts.map(district => {
          const key = presidentialMapUnitKey(district, breakdown);
          const planned = !!key && breakdown.leaders[key] !== undefined;
          const leaderId = key ? breakdown.leaders[key] : undefined;
          const leader = leaderId !== undefined ? rowById.get(leaderId) : undefined;
          const label = key ? presidentialMapUnitLabel(config, key) : district.name;
          const isSelected = !!key && selectedKey === key;
          const isDeclared = !!key && !!declaredKeys?.has(key);
          const isUndeclared = revealing && planned && !isDeclared;
          const isJustDeclared = revealing && planned && isDeclared && !!justDeclaredKeys?.has(key);
          const isFinalUnit = isJustDeclared && !!finalKey && finalKey === key;
          const share = key && leader ? breakdown.shares[key]?.[String(leader.candidateId)] ?? 0 : 0;
          const ev = key ? breakdown.electoralVotes?.[key] : undefined;
          const title = !key
            ? undefined
            : isUndeclared
              ? `${label}: Awaiting declaration`
              : leader
                ? `${label}: ${leader.leader} (${leader.party}) — ${share.toFixed(1)}%${ev !== undefined ? ` · ${ev} electoral votes` : ''}`
                : undefined;
          const classes = [unitClassName];
          if (isSelected) classes.push('is-selected');
          if (isUndeclared) classes.push('is-undeclared');
          if (isJustDeclared) classes.push('is-just-declared');
          if (isFinalUnit) classes.push('is-final-region');
          return (
            <path
              key={district.id}
              d={district.path}
              fill={leader?.colour ?? '#c9c5ba'}
              stroke="rgba(255,255,255,0.7)"
              strokeWidth={0.5}
              vectorEffect="non-scaling-stroke"
              className={key ? classes.join(' ') : undefined}
              aria-label={isSelected && key ? `${label} selected` : undefined}
              onClick={key ? () => onSelectKey(key) : undefined}
            >
              {title ? <title>{title}</title> : null}
            </path>
          );
        })}
      </svg>
      {caption && <p className="presidential-map-caption">{caption}</p>}
    </div>
  );
}
