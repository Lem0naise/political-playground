import { useMemo, useState } from 'react';
import type { GameState } from '@/types/game';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { calculateWeightedIdeology, getIdeologyProfile } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import {
  clamp,
  leadText,
  normalizeText,
  unitsForLevel,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasModel,
  type AtlasTab,
} from '@/lib/resultsAtlas';
import CabinetView from '@/components/CabinetView';
import ParliamentChart from '@/components/ParliamentChart';
import VoterFlowSankey from '@/components/VoterFlowSankey';
import type { GraphView } from '@/components/PollingGraphModal';

const MODE_NOTES: Record<AtlasColorMode, string> = {
  winner: 'Party colour shows who won the seat; deeper shade means a larger lead over second place.',
  share: 'Share of first-choice votes, before any tactical shifts.',
  lead: 'Lead over second place, in percentage points, on a single ramp.',
};

interface AtlasTabsContentProps {
  state: GameState;
  model: AtlasModel;
  activeTab: AtlasTab;
  mode: AtlasColorMode;
  partyKey: string | null;
  detail: AtlasDetailLevel;
  showLabels: boolean;
  selectedId: string | null;
  onModeChange: (mode: AtlasColorMode) => void;
  onPartyChange: (partyKey: string) => void;
  onDetailChange: (detail: AtlasDetailLevel) => void;
  onToggleLabels: () => void;
  onSelectUnit: (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; focusCard?: boolean }) => void;
  onOpenGraph: (view: GraphView) => void;
  onPrimaryAction: () => void;
}

export default function AtlasTabsContent({
  state,
  model,
  activeTab,
  mode,
  partyKey,
  detail,
  showLabels,
  selectedId,
  onModeChange,
  onPartyChange,
  onDetailChange,
  onToggleLabels,
  onSelectUnit,
  onOpenGraph,
  onPrimaryAction,
}: AtlasTabsContentProps) {
  const [placesQuery, setPlacesQuery] = useState('');
  const [blocView, setBlocView] = useState<'bloc' | 'party'>('bloc');

  const partyPickerOrder = useMemo(() => {
    return [...model.parties].sort((a, b) => {
      if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
      return b.seats - a.seats || b.voteShare - a.voteShare || a.id - b.id;
    });
  }, [model.parties]);

  const coalition = state.coalitionState?.negotiationPhase === 'complete' ? state.coalitionState : undefined;
  const incomingLead = coalition?.coalitionPartners[0];
  const coalitionSeats = coalition
    ? coalition.coalitionPartners.reduce(
        (sum, party) => sum + (state.pollResults.find(r => r.candidate.id === party.id)?.seats ?? 0),
        0,
      )
    : 0;
  const sharesByName = useMemo(
    () => Object.fromEntries(model.rankedResults.map(r => [r.candidate.party, r.percentage])),
    [model.rankedResults],
  );

  const canViewGraphs = state.pollingHistory.length > 0;
  const blocs = useMemo(() => [...(state.blocStats ?? [])].sort((a, b) => b.weight - a.weight), [state.blocStats]);
  const analysed = (state.targetingWeeksActive ?? 0) >= 4 && blocs.some(b => b.blocId === state.targetedBlocId);
  const stats = state.postElectionStats;

  const placesAll = useMemo(() => {
    const units = [...unitsForLevel(model, detail)];
    if (detail === 'district') {
      units.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      units.sort((a, b) => {
        const sa = a.level === 'district' ? 0 : a.totalSeats;
        const sb = b.level === 'district' ? 0 : b.totalSeats;
        return sb - sa || a.name.localeCompare(b.name);
      });
    }
    return units;
  }, [model, detail]);

  const filteredPlaces = useMemo(() => {
    const q = normalizeText(placesQuery);
    if (!q) return placesAll;
    return placesAll.filter(u => {
      if (normalizeText(u.name).includes(q)) return true;
      if (u.level === 'district') {
        if (u.region && normalizeText(u.region).includes(q)) return true;
        if (u.nation && normalizeText(u.nation).includes(q)) return true;
        const w = u.winnerId ? model.partyMap.get(u.winnerId) : undefined;
        if (w && normalizeText(w.party).includes(q)) return true;
      }
      return false;
    });
  }, [placesAll, placesQuery, model.partyMap]);

  const unitWords = model.unitWords[detail];
  const topSeatParty = model.seatParties[0];
  const hasMajority = !!topSeatParty && topSeatParty.seats >= model.majoritySeats;

  return (
    <>
      {/* ---------- MAP TAB ---------- */}
      <section
        className="atlas-panel"
        id="atlas-panel-map"
        role="tabpanel"
        aria-labelledby="atlas-tab-map"
        hidden={activeTab !== 'map'}
      >
        <h2 className="atlas-section-label">Colour the map by</h2>
        <div className="atlas-chips" role="group" aria-label="Map colour mode">
          <button type="button" className="atlas-chip" aria-pressed={mode === 'winner'} onClick={() => onModeChange('winner')}>
            Winner
          </button>
          <button type="button" className="atlas-chip" aria-pressed={mode === 'share'} onClick={() => onModeChange('share')}>
            Party share
          </button>
          <button type="button" className="atlas-chip" aria-pressed={mode === 'lead'} onClick={() => onModeChange('lead')}>
            Lead
          </button>
        </div>

        {mode === 'share' && (
          <div className="atlas-chips atlas-party-chips" role="group" aria-label="Party to show">
            {partyPickerOrder.map(party => (
              <button
                key={party.key}
                type="button"
                className="atlas-chip"
                aria-pressed={partyKey === party.key}
                onClick={() => onPartyChange(party.key)}
              >
                <span className="swatch" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                {party.short}
                {party.isPlayer ? ' (You)' : ''}
              </button>
            ))}
          </div>
        )}

        <p className="atlas-mode-note">
          {MODE_NOTES[mode]}
          {mode === 'winner' && !model.isFptp ? ' Each region shows the party with the most seats there.' : ''}
          {mode === 'share' && !model.isFptp ? ' District proportional has no tactical shifts.' : ''}
        </p>

        {model.levels.length > 1 && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Detail</h2>
            <div className="atlas-seg-control" role="group" aria-label="Map detail level">
              {model.levels.map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  className="atlas-seg-btn"
                  aria-pressed={detail === lvl}
                  onClick={() => onDetailChange(lvl)}
                >
                  <span>{model.unitWords[lvl].label}</span>
                  <small>{unitsForLevel(model, lvl).length}</small>
                </button>
              ))}
            </div>
            {detail !== 'district' && (
              <p className="atlas-mode-note">
                {detail === 'region' ? 'Regions' : 'Nations'} show the party with the most seats here; the shade is the vote lead across their {model.unitWords.district.many}.
              </p>
            )}
          </>
        )}

        <p className="atlas-hint">
          Click a {unitWords.one} for its full result. Use <kbd>arrow keys</kbd> on the map, or search for a place.
        </p>

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">Display</h2>
        <label className="atlas-check">
          <input type="checkbox" checked={showLabels} onChange={onToggleLabels} />
          <span>
            Place names
            <span className="sub">
              {detail === 'district'
                ? `Region names over the map. ${model.unitWords.district.label} appear as you zoom in.`
                : `${model.unitWords[detail].label} over the map.`}
            </span>
          </span>
        </label>

        {model.highlights.length > 0 && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Worth a look</h2>
            <div>
              {model.highlights.map(item => (
                <button
                  key={`${item.title}:${item.id}`}
                  type="button"
                  className="atlas-look"
                  onClick={() => onSelectUnit(item.id, { detail: 'district', zoom: true, focusCard: true })}
                >
                  <span className="atlas-look-title">{item.title}</span>
                  <span className="atlas-look-meta">{item.meta}</span>
                </button>
              ))}
            </div>
          </>
        )}

        <hr className="atlas-rule" />
        {model.config.source && (
          <p className="atlas-fine">
            Boundaries: {model.config.source.url ? (
              <a href={model.config.source.url} target="_blank" rel="noopener noreferrer">
                {model.config.source.source}
              </a>
            ) : (
              model.config.source.source
            )}
            {' '}({model.config.source.license}), simplified for the game map.
          </p>
        )}
        {model.config.mapKind !== 'official' && (
          <p className="atlas-fine">Illustrative administrative boundaries; seat boundaries are a game abstraction.</p>
        )}

        <details className="atlas-disclosure">
          <summary>Keyboard shortcuts</summary>
          <p className="atlas-fine">
            With the map focused: arrow keys move to the nearest {unitWords.one} in that direction; + and &minus; zoom; 0 resets the view; L toggles place names; Esc closes the result.
          </p>
        </details>
      </section>

      {/* ---------- RESULTS TAB ---------- */}
      <section
        className="atlas-panel"
        id="atlas-panel-results"
        role="tabpanel"
        aria-labelledby="atlas-tab-results"
        hidden={activeTab !== 'results'}
      >
        <h2 className="atlas-section-label">Final standings</h2>
        <table className="atlas-res-table">
          <caption className="atlas-sr-only">Seats and national vote share by party</caption>
          <thead>
            <tr>
              <th scope="col" className="num">#</th>
              <th scope="col">Party</th>
              <th scope="col" className="num">Seats</th>
              <th scope="col" className="num">Share</th>
            </tr>
          </thead>
          <tbody>
            {model.parties.map((party, idx) => (
              <tr key={party.key} className={party.isPlayer ? 'is-player' : undefined}>
                <td className="num">{idx + 1}</td>
                <th scope="row" title={party.party}>
                  <i className="sw" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                  {party.party}
                  {party.isPlayer && (
                    <>
                      {' '}
                      <span className="atlas-you">You</span>
                    </>
                  )}
                </th>
                <td className="num strong">{party.seats}</td>
                <td className="num">{party.voteShare.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">Parliament</h2>
        <div className="atlas-ink-plate">
          <ParliamentChart
            results={model.rankedResults}
            playerResult={model.rankedResults.find(r => r.candidate.is_player)}
            incumbentGovernment={state.incumbentGovernment ?? []}
          />
        </div>

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">More views</h2>
        <div className="atlas-chips">
          {canViewGraphs && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Party polling')}>
              Polling graph
            </button>
          )}
          <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Parliament')}>
            Parliament
          </button>
          {(canViewGraphs || !!state.governmentTenures?.length) && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Government history')}>
              {getHeadOfGovernmentTitle(state.countryData)} history
            </button>
          )}
        </div>
      </section>

      {/* ---------- COALITION TAB ---------- */}
      <section
        className="atlas-panel"
        id="atlas-panel-coalition"
        role="tabpanel"
        aria-labelledby="atlas-tab-coalition"
        hidden={activeTab !== 'coalition'}
      >
        <h2 className="atlas-section-label">Government formation</h2>
        <div className="atlas-coal-card">
          <h3>
            <span
              className="atlas-dc-dot"
              style={{
                backgroundColor: coalition && incomingLead
                  ? incomingLead.colour
                  : topSeatParty?.colour ?? '#64748b',
                marginRight: 0,
              }}
              aria-hidden="true"
            />
            {coalition
              ? 'Coalition government formed'
              : hasMajority
                ? `${topSeatParty.party} has a majority`
                : 'No party has a majority'}
          </h3>
          <p>
            {coalition
              ? `${coalitionSeats} of ${model.totalSeats} seats (${coalition.currentCoalitionPercentage.toFixed(1)}% of seats) · ${coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD ? 'Majority government' : 'Minority government'}.`
              : hasMajority
                ? `${topSeatParty.party} won ${topSeatParty.seats} of ${model.totalSeats} seats. No coalition talks are needed; continue when you are ready to start the next term.`
                : `No single party reached ${model.majoritySeats} seats. Start coalition talks to form the next government.`}
          </p>
        </div>

        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            className={`atlas-btn-primary${model.needsTalks ? ' talks' : ''}`}
            onClick={onPrimaryAction}
          >
            {model.needsTalks ? 'Form Coalition Government' : 'Continue Playing'}
          </button>
        </div>

        {coalition && incomingLead && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Incoming cabinet</h2>
            <div className="atlas-ink-plate">
              <CabinetView
                cabinetAllocations={coalition.cabinetAllocations}
                winningParty={incomingLead}
                candidates={state.candidates}
                headOfGovernmentTitle={getHeadOfGovernmentTitle(state.countryData)}
              />
              <div style={{ marginTop: 12 }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0', margin: '0 0 6px' }}>Coalition ideology</p>
                {getIdeologyProfile(calculateWeightedIdeology(coalition.coalitionPartners, sharesByName), 'inline')}
              </div>
            </div>
          </>
        )}
      </section>

      {/* ---------- BLOCS TAB ---------- */}
      <section
        className="atlas-panel"
        id="atlas-panel-blocs"
        role="tabpanel"
        aria-labelledby="atlas-tab-blocs"
        hidden={activeTab !== 'blocs'}
      >
        <h2 className="atlas-section-label">Voter blocs</h2>
        {blocs.length === 0 ? (
          <p className="atlas-hint" style={{ marginTop: 0 }}>No voter bloc data recorded for this election.</p>
        ) : (
          <>
            <div className="atlas-chips" style={{ marginBottom: 10 }}>
              <button type="button" className="atlas-chip atlas-chip-quiet" aria-pressed={blocView === 'bloc'} onClick={() => setBlocView('bloc')}>
                By bloc
              </button>
              <button type="button" className="atlas-chip atlas-chip-quiet" aria-pressed={blocView === 'party'} onClick={() => setBlocView('party')}>
                By party
              </button>
              {canViewGraphs && (
                <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Voter blocs')}>
                  {analysed ? 'Analysed bloc graph' : 'Bloc graph'}
                </button>
              )}
            </div>
            <p className="atlas-fine" style={{ marginTop: 0, marginBottom: 10 }}>
              Party support is measured among all bloc members, including non-voters.
            </p>

            {blocView === 'bloc'
              ? blocs.map((bloc, i) => {
                  const startTurnout = state.initialBlocStats?.find(b => b.blocId === bloc.blocId)?.turnout;
                  const delta = startTurnout === undefined ? undefined : (bloc.turnout - startTurnout) * 100;
                  const sorted = model.rankedResults
                    .map(r => ({ candidate: r.candidate, support: bloc.percentages[r.candidate.party] ?? 0 }))
                    .sort((a, b) => b.support - a.support);
                  return (
                    <details key={bloc.blocId} className="atlas-bloc-card" open={i < 2}>
                      <summary className="atlas-bloc-summary">
                        <span>{bloc.blocName}</span>
                        <span className="atlas-bloc-meta">
                          {(bloc.weight * 100).toFixed(0)}% · {(bloc.turnout * 100).toFixed(0)}% turnout
                          {delta !== undefined && Math.abs(delta) >= 0.1 ? ` (${delta > 0 ? '+' : ''}${delta.toFixed(1)})` : ''}
                        </span>
                      </summary>
                      <ul className="atlas-bloc-list">
                        {sorted.map(({ candidate, support }) => (
                          <li key={candidate.id} className="atlas-bloc-row">
                            <span className="atlas-bloc-row-name">{candidate.party}</span>
                            <span className="atlas-bloc-track" aria-hidden="true">
                              <span
                                className="atlas-bloc-fill"
                                style={{ width: `${clamp(support, 0, 100)}%`, backgroundColor: candidate.colour }}
                              />
                            </span>
                            <span className="atlas-bloc-pct">{support.toFixed(1)}%</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  );
                })
              : model.rankedResults.map(({ candidate, percentage }, i) => {
                  const sorted = blocs
                    .map(b => ({ bloc: b, support: b.percentages[candidate.party] ?? 0 }))
                    .sort((a, b) => b.support - a.support);
                  return (
                    <details key={candidate.id} className="atlas-bloc-card" open={i === 0}>
                      <summary className="atlas-bloc-summary">
                        <span>
                          <i
                            style={{
                              display: 'inline-block',
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: candidate.colour,
                              marginRight: 6,
                            }}
                            aria-hidden="true"
                          />
                          {candidate.party}
                        </span>
                        <span className="atlas-bloc-meta">{percentage.toFixed(1)}% nationally</span>
                      </summary>
                      <ul className="atlas-bloc-list">
                        {sorted.map(({ bloc, support }) => (
                          <li key={bloc.blocId} className="atlas-bloc-row">
                            <span className="atlas-bloc-row-name">{bloc.blocName}</span>
                            <span className="atlas-bloc-track" aria-hidden="true">
                              <span
                                className="atlas-bloc-fill"
                                style={{ width: `${clamp(support, 0, 100)}%`, backgroundColor: candidate.colour }}
                              />
                            </span>
                            <span className="atlas-bloc-pct">{support.toFixed(1)}%</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  );
                })}
          </>
        )}

        {!!stats?.voterTransfers?.length && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Voter transfer flows</h2>
            <div className="atlas-ink-plate">
              <VoterFlowSankey
                transfers={stats.voterTransfers}
                candidates={state.candidates}
                pollResults={state.pollResults}
                initialPollResults={state.initialPollResults}
                initialParty={state.playerCandidate?.party}
              />
            </div>
          </>
        )}
      </section>

      {/* ---------- PLACES TAB ---------- */}
      <section
        className="atlas-panel"
        id="atlas-panel-places"
        role="tabpanel"
        aria-labelledby="atlas-tab-places"
        hidden={activeTab !== 'places'}
      >
        <h2 className="atlas-section-label">
          <span>{unitWords.label}</span>
          <span className="count">{placesAll.length}</span>
        </h2>

        <div className="atlas-places-filter">
          <input
            type="text"
            value={placesQuery}
            onChange={event => setPlacesQuery(event.target.value)}
            placeholder={`Filter ${unitWords.many}`}
            aria-label={`Filter ${unitWords.many}`}
          />
        </div>

        <p className="atlas-places-status">
          {placesQuery.trim()
            ? `Showing ${filteredPlaces.length} of ${placesAll.length}`
            : `${placesAll.length} ${unitWords.many}${detail === 'district' ? ' · A–Z' : ''}`}
        </p>

        {filteredPlaces.length === 0 ? (
          <p className="atlas-places-empty">
            No {unitWords.many} match &ldquo;{placesQuery.trim()}&rdquo;.
            {detail === 'district' ? ' Try a place name, region or party.' : ''}
          </p>
        ) : (
          <div>
            {filteredPlaces.map(unit => {
              const isSelected = selectedId === unit.id;
              if (unit.level === 'district') {
                const winner = unit.winnerId ? model.partyMap.get(unit.winnerId) : undefined;
                const leaderShare = unit.leaderId ? unit.shares[unit.leaderId] ?? 0 : 0;
                const meta = unit.hasResult
                  ? `${winner?.short ?? '—'} ${leaderShare.toFixed(1)}% · +${leadText(unit.lead)} pts${unit.region ? ` · ${unit.region}` : ''}`
                  : 'No result';
                return (
                  <button
                    key={unit.id}
                    type="button"
                    className={`atlas-place${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectUnit(unit.id, { detail: 'district', zoom: true, focusCard: true })}
                  >
                    <span className="atlas-place-dot" style={{ backgroundColor: winner?.colour ?? '#64748b' }} aria-hidden="true" />
                    <span className="atlas-place-text">
                      <span className="atlas-place-name">{unit.name}</span>
                      <span className="atlas-place-meta">{meta}</span>
                    </span>
                  </button>
                );
              }
              const leader = unit.seatLeaderId ? model.partyMap.get(unit.seatLeaderId) : undefined;
              const leaderSeats = leader ? unit.seats[leader.key] ?? 0 : 0;
              return (
                <button
                  key={unit.id}
                  type="button"
                  className={`atlas-place${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectUnit(unit.id, { detail, zoom: true, focusCard: true })}
                >
                  <span className="atlas-place-dot" style={{ backgroundColor: leader?.colour ?? '#64748b' }} aria-hidden="true" />
                  <span className="atlas-place-text">
                    <span className="atlas-place-name">{unit.name}</span>
                    <span className="atlas-place-meta">
                      {leader?.short ?? '—'} most seats · {leaderSeats} of {unit.totalSeats}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
