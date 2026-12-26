import { useMemo, useState } from 'react';
import { getCountryDistricts } from '@/lib/districts';
import {
  presidentialMapUnitKey,
  presidentialMapUnitLabel,
  presidentialSpreadInfo,
} from '@/lib/presidentialElection';
import type { PresidentialRegionBreakdown, PresidentialResultRow } from '@/types/game';

interface PresidentialRegionalProjectionProps {
  country: string;
  breakdown: PresidentialRegionBreakdown;
  rows: PresidentialResultRow[];
}

/**
 * Compact, accessible campaign-stage regional projection for a presidential
 * poll. Reuses the country's district geometry and the same regional
 * projection stored on election night; the map is a visual summary while the
 * region selector and list provide the keyboard/screen-reader path.
 */
export default function PresidentialRegionalProjection({
  country,
  breakdown,
  rows,
}: PresidentialRegionalProjectionProps) {
  const config = useMemo(() => getCountryDistricts(country), [country]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const rowById = useMemo(() => new Map(rows.map(row => [row.candidateId, row])), [rows]);
  const regions = useMemo(
    () => Object.keys(breakdown.leaders).sort((a, b) => a.localeCompare(b)),
    [breakdown],
  );

  if (!config || !regions.length) return null;

  const unitWord = config.presidentialUnitLabels ?? { one: 'region', many: 'regions' };
  const unitLabel = unitWord.one[0].toUpperCase() + unitWord.one.slice(1);
  const spreadInfo = presidentialSpreadInfo(config);
  const selectedRows = selectedRegion
    ? rows
        .map(row => ({
          row,
          share: breakdown.shares[selectedRegion]?.[String(row.candidateId)] ?? 0,
        }))
        .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId)
        .slice(0, 5)
    : [];

  const leaderNames = new Set(
    regions
      .map(region => rowById.get(breakdown.leaders[region])?.leader)
      .filter((name): name is string => !!name),
  );
  const mapAria = `${unitLabel} presidential projection map for ${regions.length} ${unitWord.many}. `
    + `${leaderNames.size} ${leaderNames.size === 1 ? 'candidate leads' : 'candidates lead'} across the ${unitWord.many}. `
    + `Use the ${unitWord.one} selector or list to inspect projected shares.`;

  return (
    <section className="desk-stage-regions" aria-labelledby="desk-stage-regions-title">
      <div className="desk-stage-regions-head">
        <h3 id="desk-stage-regions-title" className="desk-stage-regions-title">
          {unitLabel === 'Region' ? 'Regional projection' : `${unitLabel} projection`}
        </h3>
        <p className="desk-stage-regions-sub">
          Projected from each {unitWord.one}&rsquo;s local voter-bloc mix on this poll.
          {spreadInfo
            ? ` A ticket needs ${spreadInfo.conditionText} to win in round one; otherwise the top two advance to a runoff.`
            : ' The national popular vote still elects the President.'}
        </p>
      </div>

      <div className="desk-stage-regions-layout">
        <div className="desk-stage-regions-map">
          <svg
            viewBox="0 0 1000 700"
            role="img"
            aria-label={mapAria}
            className="desk-stage-regions-svg"
          >
            {config.districts.map(district => {
              const region = presidentialMapUnitKey(district, breakdown, config);
              const regionLabel = region ? presidentialMapUnitLabel(config, region) : district.name;
              const leaderId = region ? breakdown.leaders[region] : undefined;
              const leader = leaderId !== undefined ? rowById.get(leaderId) : undefined;
              const share = region && leader
                ? breakdown.shares[region]?.[String(leader.candidateId)] ?? 0
                : 0;
              const isSelected = !!region && selectedRegion === region;
              const title = region && leader
                ? `${regionLabel}: ${leader.leader} — ${share.toFixed(1)}%`
                : region
                  ? `${regionLabel}: no projection`
                  : undefined;
              return (
                <path
                  key={district.id}
                  d={district.path}
                  fill={leader?.colour ?? 'var(--paper-3)'}
                  stroke={isSelected ? 'var(--sel-stroke)' : 'var(--seam)'}
                  strokeWidth={isSelected ? 1.2 : 0.5}
                  vectorEffect="non-scaling-stroke"
                  className={`desk-stage-region-path${isSelected ? ' is-selected' : ''}`}
                  onClick={region ? () => setSelectedRegion(region) : undefined}
                >
                  {title ? <title>{title}</title> : null}
                </path>
              );
            })}
          </svg>
          <p className="desk-stage-regions-caption">
            Click a {unitWord.one} on the map or pick one below to inspect its top candidates.
          </p>
        </div>

        <div className="desk-stage-regions-panel">
          <label className="desk-stage-regions-select">
            <span>Inspect {unitWord.one}</span>
            <select
              value={selectedRegion ?? ''}
              onChange={event => setSelectedRegion(event.target.value || null)}
            >
              <option value="">All {unitWord.many}</option>
              {regions.map(region => (
                <option key={region} value={region}>{presidentialMapUnitLabel(config, region)}</option>
              ))}
            </select>
          </label>

          {selectedRegion && selectedRows.length > 0 && (
            <div className="desk-stage-region-detail">
              <h4 className="desk-stage-region-detail-title">{presidentialMapUnitLabel(config, selectedRegion)}</h4>
              <ul className="desk-stage-region-detail-list">
                {selectedRows.map(({ row, share }) => (
                  <li key={row.candidateId} className="desk-stage-region-detail-row">
                    <span className="desk-stage-region-detail-candidate">
                      <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                      <span>{row.leader}</span>
                    </span>
                    <span className="desk-stage-region-detail-track" aria-hidden="true">
                      <i style={{ width: `${share}%`, backgroundColor: row.colour }} />
                    </span>
                    <span className="desk-stage-region-detail-pct">{share.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul className="desk-stage-regions-list" aria-label={`Leading candidate in each ${unitWord.one} on this poll`}>
            {regions.map(region => {
              const leaderId = breakdown.leaders[region];
              const leader = rowById.get(leaderId);
              const share = breakdown.shares[region]?.[String(leaderId)] ?? 0;
              const isSelected = selectedRegion === region;
              const regionLabel = presidentialMapUnitLabel(config, region);
              return (
                <li key={region}>
                  <button
                    type="button"
                    className="desk-stage-region-item"
                    aria-pressed={isSelected}
                    title={leader ? `${regionLabel}: ${leader.leader} — ${share.toFixed(1)}%` : regionLabel}
                    onClick={() => setSelectedRegion(isSelected ? null : region)}
                  >
                    <i
                      className="desk-stage-region-swatch"
                      style={{ backgroundColor: leader?.colour || '#64748b' }}
                      aria-hidden="true"
                    />
                    <span className="desk-stage-region-text">
                      <span className="desk-stage-region-name">{regionLabel}</span>
                      <span className="desk-stage-region-leader">
                        {leader ? leader.leader : 'No projection'}
                      </span>
                    </span>
                    <span className="desk-stage-region-pct">{share.toFixed(1)}%</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
