import { memo, useMemo, useState } from 'react';
import type { GameState } from '@/types/game';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { calculateWeightedIdeology, getIdeologyProfile } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { quotientThresholdLabel, thresholdPercentLabel } from '@/lib/districts';
import { formatVotes } from '@/lib/gameEngine';
import {
  clamp,
  leadText,
  normalizeText,
  unitsForLevel,
  winnerModeNoun,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasDistrictUnit,
  type AtlasModel,
  type AtlasTab,
  type AtlasUnit,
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
  onSelectUnit: (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; focusCard?: boolean }) => void;
  onOpenGraph: (view: GraphView) => void;
}

const pp = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} pp`;

type SeatSort = 'az' | 'changed' | 'player' | 'lead' | 'population';
type ChangedSeatSort = Exclude<SeatSort, 'changed'>;

const SEAT_SORT_LABELS: Record<SeatSort, string> = {
  az: 'A–Z',
  changed: 'Changed hands first',
  player: 'Your party vote share',
  lead: 'Winning party lead',
  population: 'Population',
};

function districtHolder(model: AtlasModel, unit: AtlasDistrictUnit): string | undefined {
  return model.previousElection?.districtHolders?.[unit.id];
}

function seatChangedHands(model: AtlasModel, unit: AtlasDistrictUnit): boolean {
  if (!unit.hasResult || (unit.method !== 'fptp' && unit.method !== 'block')) return false;
  const winner = unit.winnerId ? model.partyMap.get(unit.winnerId) : undefined;
  const holder = districtHolder(model, unit);
  return !!winner && holder !== undefined && holder !== winner.party;
}

function districtPlayerShare(model: AtlasModel, unit: AtlasDistrictUnit): number {
  const key = model.playerParty?.key;
  return key ? unit.shares[key] ?? 0 : 0;
}

function compareDistrictSeats(
  model: AtlasModel,
  a: AtlasDistrictUnit,
  b: AtlasDistrictUnit,
  sort: SeatSort,
): number {
  if (sort === 'changed') {
    const changedA = seatChangedHands(model, a) ? 1 : 0;
    const changedB = seatChangedHands(model, b) ? 1 : 0;
    if (changedA !== changedB) return changedB - changedA;
  } else if (sort === 'player') {
    const diff = districtPlayerShare(model, b) - districtPlayerShare(model, a);
    if (Math.abs(diff) > 1e-9) return diff;
  } else if (sort === 'lead') {
    const diff = b.lead - a.lead;
    if (Math.abs(diff) > 1e-9) return diff;
  } else if (sort === 'population') {
    const diff = b.weight - a.weight;
    if (diff !== 0) return diff;
  }
  return a.name.localeCompare(b.name);
}

function matchesPlaceQuery(
  unit: AtlasUnit,
  q: string,
  model: AtlasModel,
): boolean {
  if (!q) return true;
  if (normalizeText(unit.name).includes(q)) return true;
  if (unit.level !== 'district') return false;
  if (unit.region && normalizeText(unit.region).includes(q)) return true;
  if (unit.nation && normalizeText(unit.nation).includes(q)) return true;
  if (unit.kind && normalizeText(unit.kind).includes(q)) return true;
  if (unit.winnerIds.some(id => {
    const party = model.partyMap.get(id);
    return !!party && normalizeText(party.party).includes(q);
  })) return true;
  const w = unit.winnerId ? model.partyMap.get(unit.winnerId) : undefined;
  if (w && normalizeText(w.party).includes(q)) return true;
  const holder = districtHolder(model, unit);
  if (holder && normalizeText(holder).includes(q)) return true;
  return false;
}

/** A details element with an initial open state that still lets the user toggle it. */
function InitiallyOpenDetails({
  initialOpen,
  className,
  children,
}: {
  initialOpen: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details
      className={className}
      open={open}
      onToggle={event => setOpen(event.currentTarget.open)}
    >
      {children}
    </details>
  );
}

function AtlasTabsContent({
  state,
  model,
  activeTab,
  mode,
  partyKey,
  detail,
  selectedId,
  highlightPartyKey,
  revealActive = false,
  canReplayReveal = false,
  onReplayReveal,
  onModeChange,
  onPartyChange,
  onToggleHighlightParty,
  onDetailChange,
  onSelectUnit,
  onOpenGraph,
}: AtlasTabsContentProps) {
  const [placesQuery, setPlacesQuery] = useState('');
  const [placesSort, setPlacesSort] = useState<SeatSort>('az');
  const [changedSort, setChangedSort] = useState<ChangedSeatSort>('az');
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
    const matches = q ? placesAll.filter(unit => matchesPlaceQuery(unit, q, model)) : [...placesAll];
    if (detail === 'district') {
      matches.sort((a, b) =>
        a.level === 'district' && b.level === 'district'
          ? compareDistrictSeats(model, a, b, placesSort)
          : a.name.localeCompare(b.name));
    }
    return matches;
  }, [placesAll, placesQuery, model, detail, placesSort]);

  const changedHandsAll = useMemo(() => {
    if (detail !== 'district') return [];
    return model.districts.filter(unit => seatChangedHands(model, unit));
  }, [model, detail]);

  const filteredChangedHands = useMemo(() => {
    if (detail !== 'district' || !changedHandsAll.length) return [];
    const q = normalizeText(placesQuery);
    const matches = q ? changedHandsAll.filter(unit => matchesPlaceQuery(unit, q, model)) : [...changedHandsAll];
    matches.sort((a, b) => compareDistrictSeats(model, a, b, changedSort));
    return matches;
  }, [changedHandsAll, changedSort, detail, placesQuery, model]);

  const unitWords = model.unitWords[detail];
  const semiLinked = model.isSemiLinked ? model.config.semiLinked : undefined;
  const topSeatParty = model.seatParties[0];
  const hasMajority = !!topSeatParty && topSeatParty.seats >= model.majoritySeats;
  const outgoingGovernment = state.incumbentGovernment ?? [];
  const electionPolicy = state.politicalNews.find(item => item.category === 'policy');
  const gallagher = model.totalSeats > 0
    ? Math.sqrt(model.parties.reduce((sum, party) => {
        const seatShare = (party.seats / model.totalSeats) * 100;
        return sum + (seatShare - party.voteShare) ** 2;
      }, 0) / 2)
    : 0;
  const unrepresentedVotes = model.parties.reduce((sum, party) => party.seats === 0 ? sum + party.voteShare : sum, 0);

  const standings = useMemo(() => {
    const list = [...model.parties];
    if (standingsSort === 'vote') {
      list.sort((a, b) => b.voteShare - a.voteShare || b.seats - a.seats || a.id - b.id);
    } else if (standingsSort === 'swing') {
      list.sort((a, b) => (b.swing ?? -Infinity) - (a.swing ?? -Infinity) || b.voteShare - a.voteShare || a.id - b.id);
    } else {
      list.sort((a, b) => b.seats - a.seats || b.voteShare - a.voteShare || a.id - b.id);
    }
    return list;
  }, [model.parties, standingsSort]);

  const renderDistrictPlace = (unit: AtlasDistrictUnit, changedHands = false) => {
    const isSelected = selectedId === unit.id;
    const winner = unit.winnerId ? model.partyMap.get(unit.winnerId) : undefined;
    const firstVoteWinner = unit.firstVoteWinnerId ? model.partyMap.get(unit.firstVoteWinnerId) : undefined;
    const localLeader = unit.leaderId ? model.partyMap.get(unit.leaderId) : undefined;
    const leaderShare = unit.leaderId ? unit.shares[unit.leaderId] ?? 0 : 0;
    let meta: string;
    if (!unit.hasResult) {
      meta = 'No result';
    } else if (model.mixedMember) {
      const region = unit.region ? ` · ${unit.region}` : '';
      const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
      meta = winner
        ? `${winner.short} won the ${model.unitWords.district.one} · ${leaderShare.toFixed(1)}% ${firstVote}${region}`
        : firstVoteWinner
          ? `${firstVoteWinner.short} won the ${firstVote} · no seat (entitlement exhausted)${region}`
          : `No ${firstVote} result`;
    } else if (model.nationalList) {
      // National-list PR: a district is a local vote snapshot,
      // not a separate seat. Say so explicitly.
      meta = `${localLeader?.short ?? '—'} ${leaderShare.toFixed(1)}% local vote · +${leadText(unit.lead)} pts${unit.region ? ` · ${unit.region}` : ''}`;
    } else if (unit.method === 'sntv') {
      const elected = unit.winnerIds
        .map(id => model.partyMap.get(id)?.short)
        .filter((name): name is string => !!name);
      meta = `${elected.length} elected (1 seat each): ${elected.join(', ') || '—'} · top vote ${localLeader?.short ?? '—'} ${leaderShare.toFixed(1)}%`;
    } else if (model.isBlockVote && unit.method === 'pr') {
      const seatParts = unit.winnerIds
        .map(id => {
          const party = model.partyMap.get(id)?.short;
          const seats = unit.winnerSeatCounts[id] ?? 0;
          return party && seats > 0 ? `${party} ${seats}` : '';
        })
        .filter(Boolean);
      const seatClause = seatParts.length ? `${seatParts.join(' · ')} · ` : '';
      meta = `${seatClause}${leaderShare.toFixed(1)}% · +${leadText(unit.lead)} pts`;
    } else if (!model.isFptp) {
      // District-PR: the polygon sits in a multi-member group.
      // Name the local vote leader and the group's seat leader
      // separately so a party's vote share is never attributed to
      // the wrong party.
      const seatLeader = winner && unit.groupSeats ? unit.groupSeats[winner.key] ?? 0 : 0;
      const sameArea = !unit.groupName || unit.groupName === unit.name;
      const localClause = localLeader
        ? `${localLeader.short} ${leaderShare.toFixed(1)}% local vote`
        : '';
      const seatClause = winner
        ? `${winner.short} ${seatLeader} ${seatLeader === 1 ? 'seat' : 'seats'}${sameArea ? '' : ` in ${unit.groupName}`}`
        : '';
      meta = [seatClause, localClause].filter(Boolean).join(' · ');
    } else {
      const seatClause = model.isBlockVote && winner && unit.winnerSeats > 0
        ? `${winner.short} ${unit.winnerSeats} ${unit.winnerSeats === 1 ? 'seat' : 'seats'} · `
        : `${winner?.short ?? '—'} `;
      const placeMeta = [unit.kind, unit.region].filter(Boolean).join(' · ');
      meta = `${seatClause}${leaderShare.toFixed(1)}% · +${leadText(unit.lead)} pts${placeMeta ? ` · ${placeMeta}` : ''}`;
    }
    if (changedHands) {
      const holder = districtHolder(model, unit);
      if (holder) meta = `${holder} → ${meta}`;
    }
    const extras: string[] = [];
    if (model.playerParty && (changedHands || placesSort === 'player')) {
      extras.push(`You ${districtPlayerShare(model, unit).toFixed(1)}%`);
    }
    if (changedHands || placesSort === 'population') {
      extras.push(`${formatVotes(unit.weight, 1)} pop.`);
    }
    if (extras.length) meta = `${meta} · ${extras.join(' · ')}`;
    return (
      <button
        key={unit.id}
        type="button"
        className={`atlas-place${isSelected ? ' is-selected' : ''}${changedHands ? ' is-changed-hands' : ''}`}
        aria-pressed={isSelected}
        onClick={() => onSelectUnit(unit.id, { detail: 'district', zoom: true, focusCard: true })}
      >
        <span className="atlas-place-dot" style={{ backgroundColor: winner?.colour ?? firstVoteWinner?.colour ?? '#64748b' }} aria-hidden="true" />
        <span className="atlas-place-text">
          <span className="atlas-place-name">{unit.name}</span>
          <span className="atlas-place-meta">{meta}</span>
        </span>
      </button>
    );
  };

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
            {winnerModeNoun(model).replace(/^./, letter => letter.toUpperCase())}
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
          {model.isSemiLinked && semiLinked
            ? ` · ${model.config.districts.length} constituencies + ${semiLinked.prSeats} national PR list seats`
            : ''}
          {model.totalSeats > 0 ? ` · Gallagher index ${gallagher.toFixed(1)} · votes for parties winning no seats: ${unrepresentedVotes.toFixed(1)}%` : ''}
          {model.nationalList && model.nationalListThreshold !== undefined
            ? ` · ${model.nationalListThreshold}% national list threshold`
            : ''}
        </p>
        {model.thresholdSummary && (
          <p className="atlas-fine atlas-threshold-note">
            {model.thresholdSummary} — lists below the threshold win no seats.
          </p>
        )}
        {model.isParallelMixed && model.config.parallelMixed?.nationalPr && (
          <p className="atlas-fine atlas-threshold-note">
            National PR pool: {model.config.parallelMixed.thresholdPercent !== undefined
              ? `${thresholdPercentLabel(model.config.parallelMixed.thresholdPercent)} threshold`
              : 'no threshold'}
            {model.config.parallelMixed.maxTotalSeats !== undefined
              ? ` · max ${model.config.parallelMixed.maxTotalSeats} seats per party`
              : ''}
            {model.config.parallelMixed.maxOverrepresentationPoints !== undefined
              ? ` · ${model.config.parallelMixed.maxOverrepresentationPoints}-point overrepresentation cap`
              : ''}
            . Below-threshold parties keep any district seats they win.
          </p>
        )}
        {model.isSemiLinked && semiLinked && (
          <p className="atlas-fine atlas-threshold-note">
            Semi-linked PR list: {semiLinked.prSeats} seats are allocated nationwide with {semiLinked.linkagePercent ?? 50}% linkage to each qualifying party&rsquo;s seat deficit
            (formula based on the {semiLinked.totalSeats}-seat chamber). No statutory PR vote threshold or constituency-win alternative is in force after the Constitutional Court&rsquo;s
            29 January 2026 ruling; parties with no PR votes win no list seats. Constituency winners keep their seats.
          </p>
        )}
        {model.compensatorySummary && (
          <p className="atlas-fine atlas-threshold-note">
            {model.compensatorySummary}. Regional seats use each province’s own quota; national list seats are the difference between each party’s overall entitlement and its regional seats.
          </p>
        )}
        {model.levelingSummary && (
          <p className="atlas-fine atlas-threshold-note">
            {model.levelingSummary} {model.result.mode === 'district-pr' && model.config.leveling
              ? model.config.leveling.overhang === 'return-surplus'
                ? 'Fixed seats above a party’s national entitlement are returned and reassigned within the same district; adjustment seats then fill each party’s remaining national entitlement.'
                : 'Parties keep district seats won below the national threshold or above their national share; the remaining national seats are recalculated among the other qualifying parties before leveling seats are placed, one per district.'
              : ''}
          </p>
        )}
        {model.estonianSummary && (
          <p className="atlas-fine atlas-threshold-note">{model.estonianSummary}</p>
        )}
        {electionPolicy && <p className="atlas-policy-note">{electionPolicy.text}</p>}

        <div className="atlas-table-scroll">
          <table className="atlas-res-table">
            <caption className="atlas-sr-only">
              {model.previousElection
                ? `Seats, seat swing vs ${model.seatSwingLabel}, national vote share and vote swing by party`
                : 'Seats and national vote share by party'}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="num">#</th>
                <th scope="col">Party</th>
                <th scope="col" className="num">Seats</th>
                {model.tierLabels && (
                  <>
                    <th scope="col" className="num">{model.tierLabels.first}</th>
                    <th scope="col" className="num">{model.tierLabels.second}</th>
                  </>
                )}
                {model.previousElection && (
                  <th
                    scope="col"
                    className="num atlas-th-swing"
                    title={`Seat change vs the ${model.seatSwingLabel}`}
                  >
                    Seat swing
                    <small>vs {model.seatSwingShortLabel}</small>
                  </th>
                )}
                <th scope="col" className="num">Share</th>
                <th scope="col" className="num" title="Seat share minus national vote share">Seat bonus</th>
                <th scope="col" className="num">Votes</th>
                {standingsSort === 'swing' && <th scope="col" className="num">Opening</th>}
                <th scope="col" className="num">Swing</th>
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
                    swingTitle = `New party, not in the ${model.seatSwingLabel} · ${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}`;
                  } else {
                    const change = party.seatChange ?? 0;
                    swingLabel = change > 0 ? `+${change}` : change < 0 ? `−${Math.abs(change)}` : '0';
                    swingClass = change > 0 ? 'is-gain' : change < 0 ? 'is-loss' : 'is-unchanged';
                    swingTitle = `${party.party}: ${party.previousSeats ?? 0} in the ${model.seatSwingLabel} → ${party.seats} now`;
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
                        title={model.isFptp || model.mixedMember
                          ? `Highlight ${party.party}'s ${model.mixedMember ? (model.config.mixedMember?.regionalLists === false ? 'electorate seats' : 'constituency seats') : model.isSemiLinked ? 'constituency seats' : 'won seats'} on the map`
                          : model.nationalList
                            ? `Highlight ${unitWords.many} where ${party.short} led the local vote`
                            : `Highlight ${unitWords.many} where ${party.short} leads the seat allocation`}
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
                    {model.tierLabels && (
                      <>
                        <td className="num">{party.tierSeats?.first ?? 0}</td>
                        <td className="num">{party.tierSeats?.second ?? 0}</td>
                      </>
                    )}
                    {model.previousElection && (
                      <td className={`num atlas-seat-swing ${swingClass}`} title={swingTitle}>{swingLabel}</td>
                    )}
                    <td className="num">{party.voteShare.toFixed(1)}%</td>
                    {(() => {
                      const seatBonus = model.totalSeats > 0 ? (party.seats / model.totalSeats) * 100 - party.voteShare : 0;
                      return (
                        <td
                          className={`num ${seatBonus > 0.05 ? 'is-gain' : seatBonus < -0.05 ? 'is-loss' : 'is-unchanged'}`}
                          title={`${party.seats} of ${model.totalSeats} seats (${((party.seats / Math.max(1, model.totalSeats)) * 100).toFixed(1)}%) vs ${party.voteShare.toFixed(1)}% vote share`}
                        >
                          {Math.abs(seatBonus) < 0.05 ? '—' : `${seatBonus > 0 ? '+' : '−'}${Math.abs(seatBonus).toFixed(1)} pp`}
                        </td>
                      );
                    })()}
                    <td className="num">{formatVotes(party.displayedVotes, 1)}</td>
                    {standingsSort === 'swing' && (
                      <td className="num">{party.opening === undefined ? 'New' : `${party.opening.toFixed(1)}%`}</td>
                    )}
                    <td className={`num ${party.swing === undefined ? 'is-unchanged' : party.swing > 0.05 ? 'is-gain' : party.swing < -0.05 ? 'is-loss' : 'is-unchanged'}`}>
                      {party.swing === undefined || Math.abs(party.swing) < 0.05 ? '—' : pp(party.swing)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">Parliament</h2>
        <div className="atlas-ink-plate">
          <ParliamentChart
            results={model.rankedResults}
            playerResult={model.rankedResults.find(r => r.candidate.is_player)}
            incumbentGovernment={coalition
              ? coalition.coalitionPartners.map(party => party.party)
              : state.incumbentGovernment ?? []}
          />
        </div>

        <hr className="atlas-rule" />
        <h2 className="atlas-section-label">Graphs &amp; flows</h2>
        <div className="atlas-chips">
          {canViewGraphs && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Party polling')}>
              Polling graph
            </button>
          )}
          <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Parliament')}>
            Parliament explorer
          </button>
          {blocs.length > 0 && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Voter blocs')}>
              Voter blocs graph
            </button>
          )}
          <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Ideology map')}>
            Ideology map
          </button>
          {!!stats?.voterTransfers?.length && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Voter transfers')}>
              Voter transfers
            </button>
          )}
          {(canViewGraphs || !!state.governmentTenures?.length) && (
            <button type="button" className="atlas-chip atlas-chip-quiet" onClick={() => onOpenGraph('Government history')}>
              {getHeadOfGovernmentTitle(state.countryData)} history
            </button>
          )}
        </div>

        {(!model.isFptp || model.isParallelMixed || model.isSemiLinked) && model.result.groups.length > 0 && (
          <InitiallyOpenDetails className="atlas-disclosure atlas-region-allocation" initialOpen>
            <summary>
              {model.mixedMember
                ? (model.config.mixedMember?.regionalLists === false
                  ? `${model.unitWords.district.label} and list seats`
                  : 'Direct and list seats by Land')
                : model.isCompensatoryPr
                  ? 'Regional and national list seat allocation'
                  : model.nationalList
                    ? 'National seat allocation'
                    : model.isParallelMixed
                      ? (model.prNationalList ? 'National party-list seat allocation' : `${model.prRegionNoun} seat allocation (party-list)`)
                      : model.isSemiLinked
                        ? 'National PR list seat allocation (semi-linked)'
                        : model.isLeveling
                          ? 'District and leveling seat allocation'
                          : model.isEstonian
                            ? 'District and compensation seat allocation'
                            : `Seat allocation by ${model.unitWords[model.seatAllocationLevel].one}`}
            </summary>
            <div className="atlas-table-scroll">
              {model.mixedMember ? (
                <table className="atlas-res-table atlas-res-table-detail">
                  <caption className="atlas-sr-only">
                    {model.config.mixedMember?.regionalLists === false
                      ? `${model.unitWords.district.label} and list seats`
                      : 'Direct and list seats by Land'}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{model.config.mixedMember?.regionalLists === false ? 'Nationwide' : 'Land'}</th>
                      <th scope="col" className="num">{model.config.mixedMember?.regionalLists === false ? model.unitWords.district.many.replace(/^./, c => c.toUpperCase()) : 'Direct'}</th>
                      <th scope="col" className="num">List</th>
                      <th scope="col" className="num">Total</th>
                      <th scope="col">Seats by party</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.result.groups.map(group => {
                      const definition = model.config.groups.find(entry => entry.id === group.groupId);
                      const nationalMixed = model.config.mixedMember?.regionalLists === false;
                      const direct = group.constituencySeats ?? {};
                      const list = group.listSeats ?? {};
                      const directTotal = Object.values(direct).reduce((sum, seats) => sum + seats, 0);
                      const listTotal = Object.values(list).reduce((sum, seats) => sum + seats, 0);
                      const total = Object.values(group.seats).reduce((sum, seats) => sum + seats, 0);
                      const breakdown = Object.entries(group.seats)
                        .filter(([, seats]) => seats > 0)
                        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                        .map(([id, seats]) => {
                          const partyDirect = direct[id] ?? 0;
                          const partyList = list[id] ?? 0;
                          const directWord = nationalMixed ? 'electorate' : 'direct';
                          const detail = seats === 1
                            ? partyDirect ? directWord : 'list'
                            : `${partyDirect} ${directWord}, ${partyList} list`;
                          return `${model.partyMap.get(id)?.short ?? id} ${seats} (${detail})`;
                        });
                      return (
                        <tr key={group.groupId}>
                          <th scope="row">{definition?.name ?? (group.groupId === 'national' ? 'National' : group.groupId)}</th>
                          <td className="num">{directTotal}</td>
                          <td className="num">{listTotal}</td>
                          <td className="num">{total}</td>
                          <td>{breakdown.join(', ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : model.isEstonian ? (
                <table className="atlas-res-table atlas-res-table-detail">
                  <caption className="atlas-sr-only">
                    District mandates and national compensation mandates by party
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{model.unitWords[model.seatAllocationLevel].label}</th>
                      <th scope="col" className="num">Apportioned</th>
                      <th scope="col" className="num">{model.tierLabels?.first ?? 'District'}</th>
                      <th scope="col">Seats by party</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.result.groups.map(group => {
                      const definition = model.config.groups.find(entry => entry.id === group.groupId);
                      const total = Object.values(group.seats).reduce((sum, seats) => sum + seats, 0);
                      const breakdown = Object.entries(group.seats)
                        .filter(([, seats]) => seats > 0)
                        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                        .map(([id, seats]) => `${model.partyMap.get(id)?.party ?? id} (${seats})`);
                      return (
                        <tr key={group.groupId}>
                          <th scope="row">{definition?.name ?? group.groupId}</th>
                          <td className="num">{definition?.seats ?? 0}</td>
                          <td className="num">{total}</td>
                          <td>{breakdown.join(', ') || '—'}</td>
                        </tr>
                      );
                    })}
                    {(() => {
                      const compensation = model.result.compensationSeatsByParty ?? {};
                      const total = Object.values(compensation).reduce((sum, seats) => sum + seats, 0);
                      const breakdown = Object.entries(compensation)
                        .filter(([, seats]) => seats > 0)
                        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                        .map(([id, seats]) => `${model.partyMap.get(id)?.party ?? id} (${seats})`);
                      return (
                        <tr>
                          <th scope="row">National {model.tierLabels?.second ?? 'compensation'}</th>
                          <td className="num">—</td>
                          <td className="num">{total}</td>
                          <td>{breakdown.join(', ') || '—'}</td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              ) : model.isLeveling ? (
                <table className="atlas-res-table atlas-res-table-detail">
                  <caption className="atlas-sr-only">
                    Fixed district seats and leveling seats by {model.unitWords[model.seatAllocationLevel].one}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{model.unitWords[model.seatAllocationLevel].label}</th>
                      <th scope="col" className="num">{model.tierLabels?.first ?? 'Fixed'}</th>
                      <th scope="col" className="num">{model.tierLabels?.second ?? 'Leveling'}</th>
                      <th scope="col" className="num">Total</th>
                      <th scope="col">Seats by party</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.result.groups.map(group => {
                      const definition = model.config.groups.find(entry => entry.id === group.groupId);
                      const total = Object.values(group.seats).reduce((sum, seats) => sum + seats, 0);
                      const fixed = definition?.seats ?? 0;
                      const leveling = Math.max(0, total - fixed);
                      const breakdown = Object.entries(group.seats)
                        .filter(([, seats]) => seats > 0)
                        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                        .map(([id, seats]) => `${model.partyMap.get(id)?.party ?? id} (${seats})`);
                      return (
                        <tr key={group.groupId}>
                          <th scope="row">{definition?.name ?? group.groupId}</th>
                          <td className="num">{fixed}</td>
                          <td className="num">{leveling}</td>
                          <td className="num">{total}</td>
                          <td>{breakdown.join(', ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="atlas-res-table atlas-res-table-detail">
                  <caption className="atlas-sr-only">
                    {model.isCompensatoryPr
                      ? 'Regional list seats by province'
                      : model.nationalList ? 'Seats won nationally' : model.isSemiLinked
                        ? 'Party-list seats won nationwide under the semi-linked formula'
                        : model.isParallelMixed
                          ? (model.prNationalList ? 'Party-list seats won nationally' : `Party-list seats won in each ${model.prRegionNoun}`)
                          : `Seats won in each ${model.unitWords[model.seatAllocationLevel].one}`}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{model.nationalList || model.isParallelMixed || model.isSemiLinked ? 'List' : model.unitWords[model.seatAllocationLevel].label}</th>
                      <th scope="col" className="num">{model.isCompensatoryPr ? 'Regional seats' : 'Seats'}</th>
                      {model.config.groups.some(entry => entry.threshold !== undefined
                        || entry.quotientThreshold !== undefined) && (
                        <th scope="col" className="num">Threshold</th>
                      )}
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
                          {model.config.groups.some(entry => entry.threshold !== undefined
                            || entry.quotientThreshold !== undefined) && (
                            <td className="num">
                              {definition?.threshold !== undefined
                                ? thresholdPercentLabel(definition.threshold)
                                : definition?.quotientThreshold !== undefined
                                  ? quotientThresholdLabel(definition.quotientThreshold.percent)
                                  : '—'}
                            </td>
                          )}
                          <td>{winners.join(', ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {model.isSemiLinked && semiLinked && (
                <p className="atlas-fine atlas-threshold-note">
                  Linked seats = round((({semiLinked.totalSeats} &minus; constituency winners from non-qualifying parties) &times; qualifying PR vote share &minus; party constituency seats) &times; {(semiLinked.linkagePercent ?? 50) / 100}).
                  If linked seats exceed {semiLinked.prSeats}, they are scaled down to {semiLinked.prSeats} in proportion to linked seats; if below, the balance is allocated by PR vote share.
                  The map and list show {model.config.districts.length} FPTP constituency seats plus {semiLinked.prSeats} national PR list seats = {semiLinked.totalSeats}.
                </p>
              )}
              {model.isLeveling && model.levelingSummary && (
                <p className="atlas-fine atlas-threshold-note">{model.levelingSummary}</p>
              )}
              {model.isEstonian && model.estonianSummary && (
                <p className="atlas-fine atlas-threshold-note">{model.estonianSummary}</p>
              )}
            </div>
            {model.isCompensatoryPr && (
              <div className="atlas-table-scroll">
                <table className="atlas-res-table atlas-res-table-detail">
                  <caption className="atlas-sr-only">National compensatory list seats</caption>
                  <thead>
                    <tr>
                      <th scope="col">National list</th>
                      <th scope="col" className="num">Seats</th>
                      <th scope="col">Seats by party</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const nationalSeats = model.result.nationalListSeatsByParty ?? {};
                      const total = Object.values(nationalSeats).reduce((sum, seats) => sum + seats, 0);
                      const breakdown = Object.entries(nationalSeats)
                        .filter(([, seats]) => seats > 0)
                        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
                        .map(([id, seats]) => `${model.partyMap.get(id)?.party ?? id} (${seats})`);
                      return (
                        <tr>
                          <th scope="row">National compensatory list</th>
                          <td className="num">{total}</td>
                          <td>{breakdown.join(', ')}</td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </InitiallyOpenDetails>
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
              ? `${coalitionSeats} of ${model.totalSeats} seats · ${coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD ? 'Majority government' : 'Minority government'}.`
              : hasMajority
                ? `${topSeatParty.party} won ${topSeatParty.seats} of ${model.totalSeats} seats. No coalition talks are needed; continue when you are ready to start the next term.`
                : `No single party reached ${model.majoritySeats} seats. Start coalition talks to form the next government.`}
          </p>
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
              <div className="atlas-ink-subhead">
                <p>Coalition ideology</p>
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
                    <InitiallyOpenDetails key={bloc.blocId} className="atlas-bloc-card" initialOpen>
                      <summary className="atlas-bloc-summary">
                        <span>{bloc.blocName}</span>
                        <span className="atlas-bloc-meta">
                          {(bloc.weight * 100).toFixed(0)}% · {(bloc.turnout * 100).toFixed(0)}% turnout
                          {delta !== undefined && Math.abs(delta) >= 0.1 ? ` (${delta > 0 ? '+' : ''}${delta.toFixed(1)})` : ''}
                        </span>
                      </summary>
                      <p className="atlas-bloc-electorate">
                        {formatVotes(bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight), state.countryData.scale)} eligible voters
                        {' '}· {formatVotes(bloc.actualVoters, state.countryData.scale)} voted (expected {formatVotes(bloc.expectedVoters, state.countryData.scale)})
                        {bloc.poorFitShare !== undefined && bloc.poorFitShare >= 0.005
                          ? ` · ${(bloc.poorFitShare * 100).toFixed(1)}% poor fit`
                          : ''}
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
                    </InitiallyOpenDetails>
                  );
                })
              : model.rankedResults.map(({ candidate, percentage }, i) => {
                  const sorted = blocs
                    .map(b => ({ bloc: b, support: b.percentages[candidate.party] ?? 0 }))
                    .sort((a, b) => b.support - a.support);
                  return (
                    <InitiallyOpenDetails key={candidate.id} className="atlas-bloc-card" initialOpen>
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
                    </InitiallyOpenDetails>
                  );
                })}

            {stats && (stats.blocSwings.length > 0 || stats.biggestTurnoutIncrease || stats.biggestTurnoutDecrease) && (
              <InitiallyOpenDetails className="atlas-disclosure atlas-biggest-changes" initialOpen>
                <summary>Biggest changes</summary>
                <ul className="atlas-change-list">
                  {stats.biggestTurnoutIncrease && (
                    <li>Biggest turnout rise · {stats.biggestTurnoutIncrease.blocName} {pp(stats.biggestTurnoutIncrease.increase * 100)}</li>
                  )}
                  {stats.biggestTurnoutDecrease && (
                    <li>Biggest turnout fall · {stats.biggestTurnoutDecrease.blocName} {pp(-stats.biggestTurnoutDecrease.decrease * 100)}</li>
                  )}
                  {stats.blocSwings.map(swing => (
                    <li key={swing.blocId}>{swing.blocName} · {swing.party} {pp(swing.swing)}</li>
                  ))}
                </ul>
              </InitiallyOpenDetails>
            )}
            {!!stats?.partyBlocSupport?.length && (
              <>
                <h3 className="atlas-section-label" style={{ marginTop: 14 }}>Party strongholds by bloc</h3>
                <p className="atlas-fine" style={{ marginTop: 0, marginBottom: 8 }}>
                  Each party’s strongest and weakest bloc support among all bloc members, including non-voters.
                </p>
                <ul className="atlas-change-list">
                  {stats.partyBlocSupport.map(item => (
                    <li key={item.party}>
                      <strong>{item.party}</strong> · strongest {item.strongestBlocName} {item.strongestBlocPercentage.toFixed(1)}%
                      {' '}· weakest {item.weakestBlocName} {item.weakestBlocPercentage.toFixed(1)}%
                    </li>
                  ))}
                </ul>
              </>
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

      {/* ---------- SEATS TAB ---------- */}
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

        <div className="atlas-places-controls">
          <div className="atlas-places-filter">
            <input
              type="text"
              value={placesQuery}
              onChange={event => setPlacesQuery(event.target.value)}
              placeholder={`Filter ${unitWords.many}`}
              aria-label={`Filter ${unitWords.many}`}
            />
          </div>
          {detail === 'district' && (
            <label className="atlas-sort atlas-places-sort">
              <span>Sort</span>
              <select
                value={placesSort}
                aria-label={`Sort ${unitWords.many}`}
                onChange={event => setPlacesSort(event.target.value as SeatSort)}
              >
                <option value="az">A–Z</option>
                <option value="changed">Changed hands first</option>
                <option value="player">Your party vote share</option>
                <option value="lead">Winning party lead</option>
                <option value="population">Population</option>
              </select>
            </label>
          )}
        </div>

        <p className="atlas-places-status">
          {placesQuery.trim()
            ? `Showing ${filteredPlaces.length} of ${placesAll.length}`
            : `${placesAll.length} ${unitWords.many}${detail === 'district' ? ` · ${SEAT_SORT_LABELS[placesSort]}` : ''}`}
        </p>

        {detail === 'district' && filteredChangedHands.length > 0 && (
          <section className="atlas-changed-seats" aria-labelledby="atlas-changed-seats-title">
            <div className="atlas-changed-head">
              <div>
                <h3 id="atlas-changed-seats-title" className="atlas-section-label">
                  <span>Seats which changed hands</span>
                  <span className="count">{filteredChangedHands.length}</span>
                </h3>
                <p className="atlas-fine atlas-changed-note">
                  Compared with the {model.seatSwingLabel}.
                </p>
              </div>
              <label className="atlas-sort">
                <span>Sort</span>
                <select
                  value={changedSort}
                  aria-label="Sort seats which changed hands"
                  onChange={event => setChangedSort(event.target.value as ChangedSeatSort)}
                >
                  <option value="az">A–Z</option>
                  <option value="lead">Winning party lead</option>
                  <option value="player">Your party vote share</option>
                  <option value="population">Population</option>
                </select>
              </label>
            </div>
            <div className="atlas-changed-list">
              {filteredChangedHands.map(unit => renderDistrictPlace(unit, true))}
            </div>
          </section>
        )}
        {detail === 'region' && model.hasSntv && (
          <p className="atlas-fine">
            Counties and cities cover the 73 regional constituencies; the 6 indigenous SNTV seats and 34 national party-list seats are elected nationwide.
          </p>
        )}

        {filteredPlaces.length === 0 ? (
          <p className="atlas-places-empty">
            No {unitWords.many} match &ldquo;{placesQuery.trim()}&rdquo;.
            {detail === 'district' ? ' Try a place name, region or party.' : ''}
          </p>
        ) : (
          <div>
            {filteredPlaces.map(unit => {
              if (unit.level === 'district') {
                return renderDistrictPlace(unit);
              }
              const isSelected = selectedId === unit.id;
              const leader = unit.seatLeaderId ? model.partyMap.get(unit.seatLeaderId) : undefined;
              const leaderSeats = leader ? unit.seats[leader.key] ?? 0 : 0;
              const voteLeader = unit.voteLeaderId ? model.partyMap.get(unit.voteLeaderId) : undefined;
              const voteLeaderShare = unit.voteLeaderId ? unit.shares[unit.voteLeaderId] ?? 0 : 0;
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
                      {leader?.short ?? '—'} most seats · {leaderSeats} of {unit.totalSeats} seats
                      {' '}· votes: {voteLeader?.short ?? '—'} {voteLeaderShare.toFixed(1)}%
                      {unit.lead > 0 ? ` (+${leadText(unit.lead)} pts)` : ''}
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
