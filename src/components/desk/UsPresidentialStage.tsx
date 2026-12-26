import { useMemo, useState } from 'react';
import { getCountryDistricts } from '@/lib/districts';
import { contrastWithPaperText } from '@/lib/resultsAtlas';
import {
  buildPresidentialResultRows,
  presidentialMapUnits,
  projectElectoralCollegeStates,
} from '@/lib/presidentialElection';
import type { GameState } from '@/types/game';
import PresidentialMap from '@/components/PresidentialMap';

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
}: {
  state: GameState;
  className?: string;
}) {
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const projection = useMemo(
    () => projectElectoralCollegeStates(state.country, state.blocStats, state.pollResults),
    [state.country, state.blocStats, state.pollResults],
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
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const units = useMemo(
    () => presidentialMapUnits(config, projection ?? { leaders: {} }),
    [config, projection],
  );
  const rowById = useMemo(() => new Map(rows.map(row => [row.candidateId, row])), [rows]);
  const selectedUnit = selectedKey ? units.find(unit => unit.key === selectedKey) : undefined;
  const rowByIdForState = selectedKey ? rowById : undefined;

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
    .map(row => `${row.party} ${row.electoralVotes ?? 0} electoral votes`)
    .join(', ');
  const selectedShares = selectedKey
    ? rows
      .map(row => ({ row, share: projection.shares[selectedKey]?.[String(row.candidateId)] ?? 0 }))
      .filter(entry => entry.share > 0)
      .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId)
      .slice(0, 5)
    : [];
  const selectedLeader = selectedKey && selectedUnit
    ? rowByIdForState?.get(projection.leaders[selectedKey])
    : undefined;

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
                title={`${row.party} — ${row.leader}: ${ev} electoral votes (${row.percentage.toFixed(1)}% national vote)`}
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
            <span className="desk-stage-stat-sub" title={`${leader.leader} · ${leader.party}`}>
              {leader.party} · {leader.percentage.toFixed(1)}%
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
              <span className="desk-stage-stat-sub" title={`${rows[1].leader} · ${rows[1].party}`}>
                {rows[1].party} · {rows[1].percentage.toFixed(1)}%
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

      <div className="desk-us-stage-map">
        <PresidentialMap
          config={config}
          breakdown={projection}
          rows={rows}
          selectedKey={selectedKey}
          onSelectKey={setSelectedKey}
          svgClassName="desk-us-map-svg"
          unitClassName="desk-us-map-state"
          ariaLabel={`Projected state electoral-vote map for ${units.length} states. Use the state selector to inspect a state.`}
          caption="Click a state to inspect its projected shares."
        />
      </div>

      <ul className="desk-us-ev-list" aria-label="Projected electoral votes by candidate">
        {evRows.map(row => (
          <li key={row.candidateId} className={row.isPlayer ? 'is-player' : undefined}>
            <i style={{ backgroundColor: row.colour || '#64748b' }} aria-hidden="true" />
            <span>{row.party}</span>
            <strong>{row.electoralVotes ?? 0} EV</strong>
            <small>{row.percentage.toFixed(1)}%</small>
          </li>
        ))}
      </ul>

      <div className="desk-us-state-panel">
        <label className="desk-us-state-select">
          <span>State</span>
          <select
            value={selectedKey && selectedUnit ? selectedKey : ''}
            onChange={event => {
              if (event.target.value) setSelectedKey(event.target.value);
            }}
          >
            {!selectedUnit && <option value="" disabled>Choose a state</option>}
            {units.map(unit => (
              <option key={unit.key} value={unit.key}>
                {unit.name}{unit.electoralVotes !== undefined ? ` (${unit.electoralVotes} EV)` : ''}
              </option>
            ))}
          </select>
        </label>
        {selectedUnit && selectedKey ? (
          <>
            <h3 className="desk-us-state-title">{selectedUnit.name}</h3>
            <p className="desk-us-state-meta">
              {projection.electoralVotes[selectedKey] ?? 0} electoral votes
              {selectedLeader ? ` · ${selectedLeader.leader} (${selectedLeader.party}) leads on this poll` : ''}
            </p>
            <ul className="desk-us-state-list">
              {selectedShares.map(({ row, share }) => (
                <li key={row.candidateId} className="desk-us-state-row">
                  <span className="desk-us-state-party">
                    <i style={{ backgroundColor: row.colour || '#64748b' }} aria-hidden="true" />
                    <span>{row.party}</span>
                  </span>
                  <span className="desk-us-state-track" aria-hidden="true">
                    <i style={{ width: `${share}%`, backgroundColor: row.colour || '#64748b' }} />
                  </span>
                  <span className="desk-us-state-pct">{share.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="desk-us-state-pending">Choose a state on the map or in the list to see its projected vote shares.</p>
        )}
      </div>
    </section>
  );
}
