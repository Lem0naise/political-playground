import ZoomableMapSvg from './ZoomableMapSvg';
import { useMemo } from 'react';
import type { CountryDistricts } from '@/types/districts';
import type { PresidentialResultRow } from '@/types/game';
import { presidentialMapUnitKey, presidentialMapUnitLabel } from '@/lib/presidentialElection';
import type { AtlasColorMode } from '@/lib/resultsAtlas';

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
  mode?: AtlasColorMode;
  partyKey?: string | null;
  focusedKey?: string | null;
  svgClassName: string;
  unitClassName: string;
  ariaLabel: string;
  caption?: string;
}

/**
 * Shared SVG renderer for presidential maps: French regions on the constituency
 * geometry and US states on the 50-state map. Paths come straight from
 * districts.json, so orientation, insets and detail stay consistent with the
 * Results Atlas and district modes. Supports winner, party-share and lead
 * colour modes plus a focused campaign region outline.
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
  mode = 'winner',
  partyKey = null,
  focusedKey = null,
  svgClassName,
  unitClassName,
  ariaLabel,
  caption,
}: PresidentialMapProps) {
  const rowById = useMemo(() => new Map(rows.map(row => [row.candidateId, row])), [rows]);
  const partyRow = partyKey ? rowById.get(Number(partyKey)) : undefined;

  const unitStats = useMemo(() => {
    const stats = new Map<string, { leaderShare: number; runnerUpShare: number; lead: number }>();
    let maxShare = 0;
    for (const [unit, shares] of Object.entries(breakdown.shares)) {
      const leaderId = breakdown.leaders[unit];
      const values = Object.entries(shares)
        .map(([id, value]) => ({ id: Number(id), value }))
        .filter(entry => Number.isFinite(entry.id) && Number.isFinite(entry.value) && entry.value > 0)
        .sort((a, b) => b.value - a.value || a.id - b.id);
      const leaderShare = leaderId !== undefined ? (shares[String(leaderId)] ?? 0) : 0;
      const runnerUpShare = values.find(entry => entry.id !== leaderId)?.value ?? 0;
      stats.set(unit, { leaderShare, runnerUpShare, lead: Math.max(0, leaderShare - runnerUpShare) });
      if (partyKey && shares[partyKey] !== undefined) {
        maxShare = Math.max(maxShare, shares[partyKey]);
      }
    }
    return { stats, maxShare };
  }, [breakdown, partyKey]);

  const maxLead = useMemo(() => {
    let max = 0;
    for (const item of unitStats.stats.values()) max = Math.max(max, item.lead);
    return Math.max(1, max);
  }, [unitStats]);

  return (
    <div className="presidential-map-stage">
      <ZoomableMapSvg label={ariaLabel}
        className={`${svgClassName}${revealing ? ' is-revealing' : ''}`}
      >
        {config.districts.map(district => {
          const key = presidentialMapUnitKey(district, breakdown, config);
          const planned = !!key && breakdown.leaders[key] !== undefined;
          const leaderId = key ? breakdown.leaders[key] : undefined;
          const leader = leaderId !== undefined ? rowById.get(leaderId) : undefined;
          const label = key ? presidentialMapUnitLabel(config, key) : district.name;
          const isSelected = !!key && selectedKey === key;
          const isFocused = !!key && focusedKey === key;
          const isDeclared = !!key && !!declaredKeys?.has(key);
          const isUndeclared = revealing && planned && !isDeclared;
          const isJustDeclared = revealing && planned && isDeclared && !!justDeclaredKeys?.has(key);
          const isFinalUnit = isJustDeclared && !!finalKey && finalKey === key;
          const stats = key ? unitStats.stats.get(key) : undefined;
          const share = key && leader ? breakdown.shares[key]?.[String(leader.candidateId)] ?? 0 : 0;
          const partyShare = key && partyKey ? breakdown.shares[key]?.[partyKey] ?? 0 : 0;
          const ev = key ? breakdown.electoralVotes?.[key] : undefined;

          let fillColor = leader?.colour ?? '#c9c5ba';
          let fillOpacity = 1;
          if (mode === 'share' && partyRow && key) {
            fillColor = partyRow.colour;
            fillOpacity = 0.12 + 0.88 * Math.min(1, partyShare / Math.max(1, unitStats.maxShare));
          } else if (mode === 'lead' && leader && stats) {
            fillColor = leader.colour;
            fillOpacity = 0.28 + 0.72 * Math.min(1, stats.lead / maxLead);
          }

          const title = !key
            ? undefined
            : isUndeclared
              ? `${label}: Awaiting declaration`
              : mode === 'share' && partyRow && planned
                ? `${label}: ${partyRow.leader} — ${partyShare.toFixed(1)}%${ev !== undefined ? ` · ${ev} electoral votes` : ''}`
                : mode === 'lead' && leader && stats
                  ? `${label}: ${leader.leader} leads by ${stats.lead.toFixed(1)} pts`
                  : leader
                    ? `${label}: ${leader.leader} — ${share.toFixed(1)}%${ev !== undefined ? ` · ${ev} electoral votes` : ''}`
                    : undefined;
          const classes = [unitClassName];
          if (isSelected) classes.push('is-selected');
          if (isFocused) classes.push('is-focused');
          if (isUndeclared) classes.push('is-undeclared');
          if (isJustDeclared) classes.push('is-just-declared');
          if (isFinalUnit) classes.push('is-final-region');
          return (
            <path
              key={district.id}
              d={district.path}
              fill={fillColor}
              fillOpacity={isUndeclared ? 1 : fillOpacity}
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
      </ZoomableMapSvg>
      {caption && <p className="presidential-map-caption">{caption}</p>}
    </div>
  );
}
