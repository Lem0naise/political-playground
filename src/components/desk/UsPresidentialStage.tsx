import { useMemo, useState } from 'react';
import { getCountryDistricts } from '@/lib/districts';
import { contrastWithPaperText } from '@/lib/resultsAtlas';
import {
  buildPresidentialResultRows,
  projectElectoralCollegeStates,
} from '@/lib/presidentialElection';
import type { GameState, RegionalFocusState } from '@/types/game';
import type { AtlasColorMode } from '@/lib/resultsAtlas';
import PresidentialAtlasStage from '@/components/desk/PresidentialAtlasStage';

function formatDelta(change: number | undefined): { text: string; tone: '' | 'is-gain' | 'is-loss' } | null {
  if (change === undefined || !Number.isFinite(change)) return null;
  if (Math.abs(change) < 0.05) return { text: '0.0 pp vs last poll', tone: '' };
  const sign = change > 0 ? '+' : '−';
  return {
    text: `${sign}${Math.abs(change).toFixed(1)} pp vs last poll`,
    tone: change > 0 ? 'is-gain' : 'is-loss',
  };
}

export default function UsPresidentialStage({
  state,
  className,
  campaignRegions = [],
  regionalFocus = null,
  onSetRegionalFocus,
  mapMode,
  onMapModeChange,
  mapPartyKey,
  onMapPartyKeyChange,
}: {
  state: GameState;
  className?: string;
  campaignRegions?: string[];
  regionalFocus?: RegionalFocusState | null;
  onSetRegionalFocus?: (region: string | null) => boolean;
  mapMode?: AtlasColorMode;
  onMapModeChange?: (mode: AtlasColorMode) => void;
  mapPartyKey?: string | null;
  onMapPartyKeyChange?: (partyKey: string | null) => void;
}) {
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const projection = useMemo(
    () => state.presidentialProjection?.states
      ?? projectElectoralCollegeStates(state.country, state.blocStats, state.pollResults),
    [state.country, state.blocStats, state.pollResults, state.presidentialProjection],
  );
  const rows = useMemo(() => {
    const base = buildPresidentialResultRows(state.pollResults);
    if (!projection) return base;
    const statesWon: Record<string, number> = {};
    for (const candidateId of Object.values(projection.leaders)) {
      statesWon[String(candidateId)] = (statesWon[String(candidateId)] ?? 0) + 1;
    }
    return base
      .map(row => ({
        ...row,
        electoralVotes: projection.totals[String(row.candidateId)] ?? 0,
        statesWon: statesWon[String(row.candidateId)] ?? 0,
      }))
      .sort((a, b) =>
        (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0)
        || b.votes - a.votes
        || a.candidateId - b.candidateId);
  }, [state.pollResults, projection]);
  const [internalMapMode, setInternalMapMode] = useState<AtlasColorMode>('winner');
  const [internalMapPartyKey, setInternalMapPartyKey] = useState<string | null>(null);

  if (!config || !projection) {
    return (
      <section
        className={`desk-stage${className ? ` ${className}` : ''}`}
        aria-label="Electoral College projection"
      >
        <div className="desk-stage-empty">
          <p className="desk-stage-empty-title">Electoral College projection unavailable</p>
          <p className="desk-stage-empty-text">The state map and electoral votes could not be projected for this campaign.</p>
        </div>
      </section>
    );
  }

  const leader = rows[0];
  const playerResult = rows.find(row => row.isPlayer);
  const playerPoll = state.pollResults.find(result => result.candidate.is_player);
  const totalVotes = rows.reduce((sum, row) => sum + row.votes, 0);
  const turnoutPct = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;
  const playerDelta = formatDelta(playerPoll?.change);
  const totalUnits = projection.totalUnits;
  const majorityUnits = projection.majorityUnits;
  const evRows = [...rows].sort((a, b) =>
    (b.electoralVotes ?? 0) - (a.electoralVotes ?? 0)
    || b.votes - a.votes
    || a.candidateId - b.candidateId);
  const barAria = evRows
    .map(row => `${row.leader} ${row.electoralVotes ?? 0} electoral votes`)
    .join(', ');
  const activeMapMode = mapMode ?? internalMapMode;
  const topPartyKey = rows[0] ? String(rows[0].candidateId) : null;
  const activeMapPartyKey = mapPartyKey ?? internalMapPartyKey ?? topPartyKey;
  const setMapMode = (next: AtlasColorMode) => {
    if (onMapModeChange) onMapModeChange(next);
    else setInternalMapMode(next);
  };
  const setMapPartyKey = (next: string) => {
    if (onMapPartyKeyChange) onMapPartyKeyChange(next);
    else setInternalMapPartyKey(next);
  };

  return (
    <section
      className={`desk-stage${className ? ` ${className}` : ''}`}
      aria-label="Electoral College projection"
    >
      <div className="desk-stage-pr-bar-wrap">
        <div
          className="atlas-seatbar"
          role="img"
          aria-label={`Projected electoral votes: ${barAria}. ${majorityUnits} of ${totalUnits} needed to win.`}
        >
          {evRows.map(row => {
            const ev = Math.max(0, Math.round(row.electoralVotes ?? 0));
            if (ev <= 0) return null;
            const width = (ev / totalUnits) * 100;
            const colour = row.colour || '#64748b';
            const contrast = contrastWithPaperText(colour);
            const label = String(ev);
            const showLabel = width >= label.length * 1.9 + 2.8 && contrast.ratio >= 4.5;
            return (
              <span
                key={row.candidateId}
                className="atlas-seat-seg"
                style={{ width: `${width}%`, backgroundColor: colour, color: contrast.color }}
                title={`${row.leader}: ${ev} electoral votes (${row.percentage.toFixed(1)}% national vote)`}
              >
                {showLabel ? label : null}
              </span>
            );
          })}
          <span
            className="atlas-seat-tick"
            style={{ left: `${(majorityUnits / totalUnits) * 100}%` }}
            aria-hidden="true"
          />
        </div>
        <p className="atlas-majority">
          <strong>{majorityUnits}</strong> of {totalUnits} electoral votes to win
        </p>
      </div>

      <div className="desk-stage-stats">
        {leader && (
          <div className="desk-stage-stat">
            <span className="desk-stage-stat-label">Electoral votes</span>
            <span className="desk-stage-stat-value">
              <i className="desk-stage-swatch" style={{ backgroundColor: leader.colour || '#64748b' }} aria-hidden="true" />
              <span>{leader.electoralVotes ?? 0}</span>
            </span>
            <span className="desk-stage-stat-sub" title={`${leader.leader} (${leader.party})`}>
              {leader.leader} · {leader.percentage.toFixed(1)}%
            </span>
          </div>
        )}
        {playerResult ? (
          <div className="desk-stage-stat">
            <span className="desk-stage-stat-label">Your candidate</span>
            <span className="desk-stage-stat-value">
              <i className="desk-stage-swatch" style={{ backgroundColor: playerResult.colour || '#64748b' }} aria-hidden="true" />
              <span>{playerResult.electoralVotes ?? 0}</span>
            </span>
            <span className={`desk-stage-stat-sub${playerDelta?.tone ? ` ${playerDelta.tone}` : ''}`}>
              {playerDelta ? playerDelta.text : `${playerResult.percentage.toFixed(1)}% national vote`}
            </span>
          </div>
        ) : (
          rows[1] && (
            <div className="desk-stage-stat">
              <span className="desk-stage-stat-label">Runner-up</span>
              <span className="desk-stage-stat-value">
                <i className="desk-stage-swatch" style={{ backgroundColor: rows[1].colour || '#64748b' }} aria-hidden="true" />
                <span>{rows[1].electoralVotes ?? 0}</span>
              </span>
              <span className="desk-stage-stat-sub" title={`${rows[1].leader} (${rows[1].party})`}>
                {rows[1].leader} · {rows[1].percentage.toFixed(1)}%
              </span>
            </div>
          )
        )}
        <div className="desk-stage-stat">
          <span className="desk-stage-stat-label">Est. turnout</span>
          <span className="desk-stage-stat-value">{turnoutPct !== null ? `${turnoutPct.toFixed(1)}%` : '—'}</span>
          <span className="desk-stage-stat-sub">{rows.length} candidates</span>
        </div>
      </div>

      <PresidentialAtlasStage
        country={state.country}
        breakdown={projection}
        rows={rows}
        candidates={state.candidates}
        countryData={state.countryData}
        pollResults={state.pollResults}
        mode={activeMapMode}
        onModeChange={setMapMode}
        partyKey={activeMapPartyKey}
        onPartyKeyChange={setMapPartyKey}
        tense="projected"
        campaignRegions={campaignRegions}
        regionalFocus={regionalFocus}
        onSetRegionalFocus={onSetRegionalFocus}
      />

      <ul className="desk-us-ev-list" aria-label="Projected electoral votes by candidate">
        {evRows.map(row => (
          <li key={row.candidateId} className={row.isPlayer ? 'is-player' : undefined}>
            <i style={{ backgroundColor: row.colour || '#64748b' }} aria-hidden="true" />
            <span title={row.party}>{row.leader}</span>
            <strong>{row.electoralVotes ?? 0} EV</strong>
            <small>{row.percentage.toFixed(1)}%</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
