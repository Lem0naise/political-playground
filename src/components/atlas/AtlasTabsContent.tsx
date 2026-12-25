import { memo, useMemo, useState } from 'react';
import type { GameState } from '@/types/game';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { calculateWeightedIdeology, getIdeologyProfile } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { formatVotes } from '@/lib/gameEngine';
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

interface AtlasTabsContentProps {
  state: GameState;
  model: AtlasModel;
  activeTab: AtlasTab;
  mode: AtlasColorMode;
  partyKey: string | null;
  detail: AtlasDetailLevel;
  showLabels: boolean;
  selectedId: string | null;
  highlightPartyKey: string | null;
  /** True while Declaration Night is still revealing the map. */
  revealActive?: boolean;
  /** Whether the Map tab should offer Replay once settled. */
  canReplayReveal?: boolean;
  onReplayReveal?: () => void;
  onModeChange: (mode: AtlasColorMode) => void;
  onPartyChange: (partyKey: string) => void;
  onToggleHighlightParty: (partyKey: string) => void;
  onDetailChange: (detail: AtlasDetailLevel) => void;
  onToggleLabels: () => void;
  onSelectUnit: (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; focusCard?: boolean }) => void;
  onOpenGraph: (view: GraphView) => void;
  onPrimaryAction: () => void;
}

const pp = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} pp`;

function AtlasTabsContent({
  state,
  model,
  activeTab,
  mode,
  partyKey,
  detail,
  showLabels,
  selectedId,
  highlightPartyKey,
  revealActive = false,
  canReplayReveal = false,
  onReplayReveal,
  onModeChange,
  onPartyChange,
  onToggleHighlightParty,
  onDetailChange,
  onToggleLabels,
  onSelectUnit,
  onOpenGraph,
  onPrimaryAction,
}: AtlasTabsContentProps) {
  const [placesQuery, setPlacesQuery] = useState('');
  const [blocView, setBlocView] = useState<'bloc' | 'party'>('bloc');
  const [standingsSort, setStandingsSort] = useState<'seats' | 'vote' | 'swing'>('seats');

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
  const outgoingGovernment = state.incumbentGovernment ?? [];
  const electionPolicy = state.politicalNews.find(item => item.category === 'policy');

  const standings = useMemo(() => {
    const list = [...model.parties];
    if (standingsSort === 'vote') {
      list.sort((a, b) => b.voteShare - a.voteShare || b.seats - a.seats || a.id - b.id);
    } else if (standingsSort === 'swing') {
      list.sort((a, b) => b.swing - a.swing || b.voteShare - a.voteShare || a.id - b.id);
    } else {
      list.sort((a, b) => b.seats - a.seats || b.voteShare - a.voteShare || a.id - b.id);
    }
    return list;
  }, [model.parties, standingsSort]);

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
        <div className="atlas-map-head">
          <h2 className="atlas-section-label">Colour the map by</h2>
          {canReplayReveal && !revealActive && onReplayReveal && (
            <button type="button" className="atlas-replay-btn" onClick={onReplayReveal}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
                <path d="M4 4v4.5h4.5" />
              </svg>
              <span>Replay declaration</span>
            </button>
          )}
        </div>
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
          </>
        )}

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">Display</h2>
        <label className="atlas-check">
          <input type="checkbox" checked={showLabels} onChange={onToggleLabels} />
          <span>Place names</span>
        </label>

        {model.highlights.length > 0 && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Worth a look</h2>
            {revealActive ? (
              <p className="atlas-look-pending">Revealing notable races…</p>
            ) : (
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
            )}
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
        <div className="atlas-results-head">
          <h2 className="atlas-section-label">Final standings</h2>
          <label className="atlas-sort">
            <span>Sort</span>
            <select
              value={standingsSort}
              aria-label="Sort final standings"
              onChange={event => setStandingsSort(event.target.value as 'seats' | 'vote' | 'swing')}
            >
              <option value="seats">Seats</option>
              <option value="vote">Vote share</option>
              <option value="swing">Swing</option>
            </select>
          </label>
        </div>

        <p className="atlas-results-summary">
          {model.turnoutPct.toFixed(1)}% turnout · {formatVotes(model.totalVotes, state.countryData.scale)} votes cast
          {' · '}Majority {model.majoritySeats} of {model.totalSeats}
        </p>
        {electionPolicy && <p className="atlas-policy-note">{electionPolicy.text}</p>}

        <div className="atlas-table-scroll">
          <table className="atlas-res-table">
            <caption className="atlas-sr-only">
              Seats, seat swing from the last election, national vote share and vote swing by party
            </caption>
            <thead>
              <tr>
                <th scope="col" className="num">#</th>
                <th scope="col">Party</th>
                <th scope="col" className="num">Seats</th>
                <th scope="col" className="num atlas-th-swing">
                  Seat swing
                  <small>{model.previousElection ? 'vs last election' : 'first election'}</small>
                </th>
                <th scope="col" className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((party, idx) => {
                const isOutgoing = outgoingGovernment.includes(party.party);
                const highlighted = highlightPartyKey === party.key;
                let swingLabel = '—';
                let swingClass = 'is-unchanged';
                let swingTitle = 'No previous election to compare yet';
                if (model.previousElection) {
                  if (party.isNewParty) {
                    swingLabel = 'New';
                    swingClass = 'is-new';
                    swingTitle = `New party since the last election · ${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}`;
                  } else {
                    const change = party.seatChange ?? 0;
                    swingLabel = change > 0 ? `+${change}` : change < 0 ? `−${Math.abs(change)}` : '0';
                    swingClass = change > 0 ? 'is-gain' : change < 0 ? 'is-loss' : 'is-unchanged';
                    swingTitle = `${party.party}: ${party.previousSeats ?? 0} at the last election → ${party.seats} now`;
                  }
                }
                const rowClass = [
                  party.isPlayer ? 'is-player' : '',
                  isOutgoing ? 'is-outgoing' : '',
                  highlighted ? 'is-highlighted' : '',
                ].filter(Boolean).join(' ') || undefined;
                return (
                  <tr
                    key={party.key}
                    className={`atlas-row-clickable${rowClass ? ` ${rowClass}` : ''}`}
                    onClick={() => onToggleHighlightParty(party.key)}
                  >
                    <td className="num">{idx + 1}</td>
                    <th scope="row" title={party.party}>
                      <button
                        type="button"
                        className="atlas-party-btn"
                        aria-pressed={highlighted}
                        title={`Highlight ${party.party}'s won seats on the map`}
                        onClick={event => {
                          event.stopPropagation();
                          onToggleHighlightParty(party.key);
                        }}
                      >
                        <i className="sw" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                        <span className="atlas-party-name">{party.party}</span>
                        {party.isPlayer && <span className="atlas-you">You</span>}
                        {isOutgoing && <span className="atlas-gov-badge" title="Outgoing government">GOV</span>}
                      </button>
                    </th>
                    <td className="num strong">{party.seats}</td>
                    <td className={`num atlas-seat-swing ${swingClass}`} title={swingTitle}>{swingLabel}</td>
                    <td className="num">{party.voteShare.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <details className="atlas-disclosure atlas-vote-details">
          <summary>Votes &amp; poll swing</summary>
          <div className="atlas-table-scroll">
            <table className="atlas-res-table atlas-res-table-detail">
              <caption className="atlas-sr-only">Opening poll, final share, votes cast and vote swing by party</caption>
              <thead>
                <tr>
                  <th scope="col">Party</th>
                  <th scope="col" className="num">Opening</th>
                  <th scope="col" className="num">Final</th>
                  <th scope="col" className="num">Votes</th>
                  <th scope="col" className="num">Swing</th>
                </tr>
              </thead>
              <tbody>
                {standings.map(party => (
                  <tr key={party.key} className={party.isPlayer ? 'is-player' : undefined}>
                    <th scope="row">{party.party}</th>
                    <td className="num">{party.opening === undefined ? 'New' : `${party.opening.toFixed(1)}%`}</td>
                    <td className="num">{party.voteShare.toFixed(1)}%</td>
                    <td className="num">{formatVotes(party.displayedVotes, 1)}</td>
                    <td className={`num ${party.swing > 0.05 ? 'is-gain' : party.swing < -0.05 ? 'is-loss' : 'is-unchanged'}`}>
                      {Math.abs(party.swing) < 0.05 ? '—' : pp(party.swing)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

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

        {!model.isFptp && model.result.groups.length > 0 && (
          <details className="atlas-disclosure atlas-region-allocation">
            <summary>Regional seat allocation</summary>
            <div className="atlas-table-scroll">
              <table className="atlas-res-table atlas-res-table-detail">
                <caption className="atlas-sr-only">Seats won in each region</caption>
                <thead>
                  <tr>
                    <th scope="col">Region</th>
                    <th scope="col" className="num">Seats</th>
                    <th scope="col">Winners</th>
                  </tr>
                </thead>
                <tbody>
                  {model.result.groups.map(group => {
                    const definition = model.config.groups.find(entry => entry.id === group.groupId);
                    const winners = Object.entries(group.seats)
                      .filter(([, seats]) => seats > 0)
                      .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                      .map(([id, seats]) => `${model.partyMap.get(id)?.party ?? id} (${seats})`);
                    return (
                      <tr key={group.groupId}>
                        <th scope="row">{definition?.name ?? group.groupId}</th>
                        <td className="num">{definition?.seats ?? 0}</td>
                        <td>{winners.join(', ')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        )}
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
                      <p className="atlas-bloc-electorate">
                        {formatVotes(bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight), state.countryData.scale)} eligible voters
                      </p>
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

            {stats && (stats.blocSwings.length > 0 || stats.biggestTurnoutIncrease || stats.biggestTurnoutDecrease) && (
              <details className="atlas-disclosure atlas-biggest-changes">
                <summary>Biggest changes</summary>
                <ul className="atlas-change-list">
                  {stats.biggestTurnoutIncrease && (
                    <li>Biggest turnout rise · {stats.biggestTurnoutIncrease.blocName} {pp(stats.biggestTurnoutIncrease.increase * 100)}</li>
                  )}
                  {stats.biggestTurnoutDecrease && (
                    <li>Biggest turnout fall · {stats.biggestTurnoutDecrease.blocName} {pp(-stats.biggestTurnoutDecrease.decrease * 100)}</li>
                  )}
                  {stats.blocSwings.slice(0, 5).map(swing => (
                    <li key={swing.blocId}>{swing.blocName} · {swing.party} {pp(swing.swing)}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}

        {!!stats?.voterTransfers?.length && (
          <>
            <hr className="atlas-rule" />
            <h2 className="atlas-section-label">Voter transfer flows</h2>
            <p className="atlas-fine atlas-transfer-note">
              How people voted at the start and on election day. Flows below 1% of their original group are omitted.
            </p>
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

export default memo(AtlasTabsContent);
