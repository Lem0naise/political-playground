import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, type ChartDataset, type ChartOptions } from 'chart.js';
import type { BlocStatistics, Candidate, GameState, PollingSnapshot } from '@/types/game';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { VALUES } from '@/types/game';
import IdeologyScatterPlot from './IdeologyScatterPlot';
import ParliamentChart from './ParliamentChart';
import GovernmentTimeline from './GovernmentTimeline';
import VoterFlowSankey from './VoterFlowSankey';
import { getElectionWeek } from '@/lib/snapElection';
import { isDistrictMode } from '@/lib/districts';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/lib/theme';
import '../app/paper-ui.css';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip);

export type GraphView = 'Party polling' | 'Parliament' | 'Government' | 'Voter blocs' | 'Voter transfers' | 'Government history' | 'Ideology map';
const VIEWS: GraphView[] = ['Party polling', 'Parliament', 'Government', 'Voter blocs', 'Voter transfers', 'Government history', 'Ideology map'];
const control = 'paper-control';
const format = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;

function GraphDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const dialog = useDialogBehavior(onClose);
  return createPortal(
    <div className="paper-modal-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="polling-graph-title"
        className="paper-modal paper-modal-graph"
        onClick={event => event.stopPropagation()}
      >
        <header className="paper-modal-head">
          <h2 id="polling-graph-title" className="paper-modal-title">Campaign graphs and history</h2>
          <button type="button" className="paper-btn-secondary" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </div>, document.body,
  );
}

type ParliamentRow = { candidate: Candidate; percentage: number; seats?: number };

/**
 * Build ParliamentChart rows for a sitting-parliament snapshot. Parties that
 * no longer field a candidate are skipped; new parties have no baseline seats
 * and are omitted. Missing colours fall back inside ParliamentChart.
 */
function parliamentRowsFromSeats(
  seatsByParty: Record<string, number>,
  sharesByParty: Record<string, number> | undefined,
  candidates: Candidate[],
): ParliamentRow[] {
  const totalSeats = Object.values(seatsByParty).reduce((sum, seats) =>
    Number.isFinite(seats) && seats > 0 ? sum + Math.round(seats) : sum, 0);
  if (totalSeats <= 0) return [];
  const rows: ParliamentRow[] = [];
  const seenParties = new Set<string>();
  for (const candidate of candidates) {
    if (seenParties.has(candidate.party)) continue;
    const seats = Math.round(seatsByParty[candidate.party] ?? 0);
    if (!Number.isFinite(seats) || seats <= 0) continue;
    const share = sharesByParty?.[candidate.party];
    seenParties.add(candidate.party);
    rows.push({
      candidate,
      seats,
      percentage: typeof share === 'number' && Number.isFinite(share) ? share : seats / totalSeats * 100,
    });
  }
  return rows;
}

type GraphProps = { onClose: () => void; state: GameState; initialView?: GraphView };

export default function PollingGraphModal({ open, ...props }: GraphProps & { open: boolean }) {
  return open ? <PollingGraphs {...props} /> : null;
}

function PollingGraphs({ onClose, state, initialView = 'Party polling' }: GraphProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [view, setView] = useState(initialView);
  const [range, setRange] = useState('1');
  const [partySelection, setPartySelection] = useState<string[] | null>(null);
  const [parliamentView, setParliamentView] = useState<'existing' | 'today'>(initialView === 'Parliament' ? 'today' : 'existing');
  const analysedBloc = (state.targetingWeeksActive ?? 0) >= 4
    ? state.blocStats?.find(bloc => bloc.blocId === state.targetedBlocId) : undefined;
  const analysedValues = analysedBloc?.memberValues;
  const [blocSelection, setBlocSelection] = useState(analysedBloc?.blocId ?? '');
  const [blocMetric, setBlocMetric] = useState<'electorate' | 'turnout' | 'support'>('support');
  const reducedMotion = useReducedMotion();

  const { pollingHistory, candidates, blocStatsHistory, pastPollingTerms } = state;
  const availableTerms = (pastPollingTerms?.length ?? 0) + 1;
  const termsShown = range === 'recent' ? availableTerms : Math.min(Number(range) || 1, availableTerms);
  const { history, historyBlocs, calendar, electionWeeks, governmentMilestones, governingParties } = useMemo(() => {
    const currentTerm = state.campaignTerm ?? 1;
    const terms: NonNullable<GameState['pastPollingTerms']> = [{ polls: pollingHistory, blocs: blocStatsHistory,
      term: currentTerm, startWeek: campaignWeekAt(state.completedCampaignWeeks, 1) }];
    if (termsShown > 1) terms.unshift(...(pastPollingTerms ?? []).slice(1 - termsShown));
    const history: PollingSnapshot[] = [];
    const historyBlocs = new Map<number, BlocStatistics[]>();
    const calendar = new Map<number, number>();
    const electionWeeks = new Set<number>();
    const governmentMilestones = new Map<number, string>();
    const governingParties = new Map<number, string[]>();
    const tenures = state.governmentTenures ?? [];
    let campaignWeek = (state.completedCampaignWeeks ?? 0)
      - terms.slice(0, -1).reduce((weeks, term) => weeks + (term.polls.at(-1)?.week ?? 0), 0);
    let offset = 0;
    terms.forEach(({ polls, blocs, term: savedTerm, startWeek }, index) => {
      const term = savedTerm ?? currentTerm - (terms.length - 1 - index);
      const termOrigin = startWeek === undefined ? campaignWeek : startWeek - 1;
      const aligned = polls.length === blocs?.length && polls.every((poll, i) => poll.week === i + 1);
      blocs?.forEach((entries, i) => {
        const week = entries[0]?.week ?? (aligned ? polls[i].week : undefined);
        if (week !== undefined) historyBlocs.set(offset + week, entries);
      });
      const election = index < terms.length - 1 ? polls.at(-1)?.week : getElectionWeek(state);
      if (election !== undefined) electionWeeks.add(offset + election);
      const firstPoll = polls[0]?.week;
      const latestFirst = tenures.filter(entry => entry.term === term).reverse();
      tenures.forEach((entry, tenureIndex) => {
        if (entry.term !== term || firstPoll === undefined) return;
        const termWeek = Math.max(firstPoll, entry.week - termOrigin);
        const poll = polls.find(poll => poll.week === termWeek);
        if (!poll) return;
        const previous = tenures[tenureIndex - 1];
        if (!previous && !poll.governmentChanged && !poll.governmentEvents?.some(event =>
          event.startsWith('Government formed') || event.startsWith('Caretaker administration begins'))) return;
        const lead = entry.parties[0];
        const sameGovernment = previous?.parties[0] === lead && previous?.parties.length === entry.parties.length
          && entry.parties.every(party => previous.parties.includes(party));
        if (entry.caretaker) {
          governmentMilestones.set(offset + termWeek, 'Caretaker administration began');
        } else if (lead) {
          const event = sameGovernment && previous?.term === entry.term && entry.head?.name !== previous.head?.name
            && entry.head ? `${entry.head.name} took office for ${lead}`
            : `${lead} ${sameGovernment && previous?.term !== entry.term ? 'government re-elected' : sameGovernment ? 'continued governing' : 'formed a new government'}`;
          governmentMilestones.set(offset + termWeek, event);
        }
      });
      let lastReportedParties: string[] | undefined;
      for (const poll of polls) {
        const week = offset + poll.week;
        const absoluteWeek = campaignWeekAt(termOrigin, poll.week);
        const tenure = latestFirst.find(entry => entry.week <= absoluteWeek);
        const formation = poll.governmentEvents?.find(event => event.startsWith('Government formed · '));
        if (formation) lastReportedParties = formation.slice('Government formed · '.length).split(', ');
        if (poll.governmentEvents?.includes('Caretaker administration begins')) lastReportedParties = [];
        const parties = tenure?.parties ?? lastReportedParties;
        if (parties) governingParties.set(week, parties);
        const governmentEvents = poll.governmentEvents?.map(event => event.replace(/^Snap election called for week (\d+)$/,
          (_, electionWeek) => `Snap election called for ${campaignDate(campaignWeekAt(termOrigin, Number(electionWeek)))}`));
        history.push({ ...poll, week, governmentEvents });
        calendar.set(week, absoluteWeek);
      }
      campaignWeek = campaignWeekAt(termOrigin, polls.at(-1)?.week ?? 0);
      offset += (polls.at(-1)?.week ?? 0) + 1;
    });
    return { history, historyBlocs, calendar, electionWeeks, governmentMilestones, governingParties };
  }, [pollingHistory, blocStatsHistory, pastPollingTerms, termsShown, state.totalPolls, state.snapElection, state.campaignTerm, state.completedCampaignWeeks, state.governmentTenures]);
  const latest = history.at(-1);
  const weeks = range === 'recent' && latest
    ? history.filter(poll => calendar.get(poll.week)! >= calendar.get(latest.week)! - 11) : history;
  const partyPeaks = new Map<string, number>();
  for (const snapshot of weeks) {
    for (const [party, value] of Object.entries(snapshot.percentages)) {
      partyPeaks.set(party, Math.max(partyPeaks.get(party) ?? 0, value));
    }
  }
  const parties = [...partyPeaks.keys()].sort((a, b) => (latest?.percentages[b] ?? -1) - (latest?.percentages[a] ?? -1)
    || partyPeaks.get(b)! - partyPeaks.get(a)! || a.localeCompare(b));
  const playerParty = state.playerCandidate?.party;
  const orderedParties = playerParty && parties.includes(playerParty) ? [playerParty, ...parties.filter(party => party !== playerParty)] : parties;
  const visibleParties = (partySelection ?? parties).filter(party => partyPeaks.has(party));
  const allSelected = parties.length > 0 && visibleParties.length === parties.length;
  const palette = ['#7dd3fc', '#fca5a5', '#c4b5fd', '#fcd34d', '#86efac', '#f9a8d4'];
  const historicalColours = Object.assign({}, ...(state.governmentTenures ?? []).map(tenure => tenure.partyColours), ...history.map(poll => poll.partyColours));
  const partyColor = (party: string) => candidates.find(candidate => candidate.party === party)?.colour
    ?? historicalColours[party] ?? palette[parties.indexOf(party) % palette.length];
  const blocs = new Map([...historyBlocs.values()].flat().map(bloc => [bloc.blocId, bloc.blocName]));
  const blocId = blocs.has(blocSelection) ? blocSelection : blocs.keys().next().value;
  const blocAt = (week: number) => historyBlocs.get(week)?.find(bloc => bloc.blocId === blocId);
  const government = view === 'Government';
  const historyLabel = `${state.campaignType === 'presidential' ? 'President' : getHeadOfGovernmentTitle(state.countryData)} history`;
  const labelAt = (week: number) => {
    const absoluteWeek = calendar.get(week);
    return absoluteWeek === undefined ? '' : campaignDate(absoluteWeek);
  };
  const partyControls = view === 'Party polling' || (view === 'Voter blocs' && blocMetric === 'support');
  const showTimeline = termsShown > 1;
  const isGovernmentChange = (poll: PollingSnapshot) => governmentMilestones.has(poll.week) || poll.governmentChanged || poll.governmentEvents?.some(event =>
    event.startsWith('Government formed') || event.startsWith('Caretaker administration begins'));
  const markers = weeks.flatMap(poll => {
    const milestone = governmentMilestones.get(poll.week);
    const events = government ? (poll.governmentEvents ?? []).filter(event =>
      !milestone || !(event.startsWith('Government formed') || event.startsWith('Caretaker administration begins'))) : [];
    if (showTimeline && electionWeeks.has(poll.week)) events.unshift('Election');
    const partyChange = poll.playerPartyChange;
    if (partyChange && Array.isArray(partyChange.predecessors) && Array.isArray(partyChange.successors)) {
      const [first, second] = partyChange.successors;
      if (partyChange.kind === 'merger') events.push(`${partyChange.predecessors.join(' and ')} merged as ${first}`);
      if (partyChange.kind === 'split') events.push(`${partyChange.predecessors[0]} split into ${first} and ${second}`);
      if (partyChange.kind === 'breakaway') events.push(`${second} broke away from ${first}`);
    }
    for (const withdrawal of poll.withdrawals ?? []) {
      events.push(withdrawal.endorsement
        ? `${withdrawal.leader} (${withdrawal.party}) withdrew and endorsed ${withdrawal.endorsement.leader} (${withdrawal.endorsement.party})`
        : `${withdrawal.leader} (${withdrawal.party}) withdrew`);
    }
    if ((showTimeline || government) && milestone) events.push(milestone);
    else if (showTimeline && !government && isGovernmentChange(poll)) {
      const formation = poll.governmentEvents?.find(event => event.startsWith('Government formed · '));
      const lead = formation?.slice('Government formed · '.length).split(', ')[0];
      events.push(lead ? `${lead} formed a new government`
        : poll.governmentEvents?.includes('Caretaker administration begins') ? 'Caretaker administration began'
        : 'Government or leadership change');
    }
    return events.map(event => ({ week: poll.week, event }));
  });

  function series(label: string, color: string, read: (poll: PollingSnapshot) => number | null, dashed = false) {
    return { label, data: weeks.map(read), borderColor: color, backgroundColor: color, pointRadius: 2,
      pointHoverRadius: 5, borderDash: dashed ? [5, 4] : [], spanGaps: false };
  }

  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const electionSettled = state.phase === 'results'
    || (state.phase === 'coalition' && state.currentPoll >= getElectionWeek(state));
  const projectedParliament: ParliamentRow[] = state.pollResults;
  const sittingBaseline = state.sittingParliament;
  const previousParliament = districtMode && state.previousElection
    ? parliamentRowsFromSeats(state.previousElection.seatsByParty, sittingBaseline?.sharesByParty, state.candidates)
    : [];
  const openingParliament = sittingBaseline
    ? parliamentRowsFromSeats(sittingBaseline.seatsByParty, sittingBaseline.sharesByParty, state.candidates)
    : [];
  // At results/coalition the freshly elected chamber is the current
  // parliament. During a campaign the default is the previous election
  // (district modes), or term 1's opening-poll baseline when no prior
  // election exists. Saves predating the baseline fall back to the projection.
  const existingSource: 'results' | 'previous' | 'opening' | 'projection' = electionSettled ? 'results'
    : previousParliament.length ? 'previous'
      : openingParliament.length ? 'opening' : 'projection';
  const existingParliamentLabel = existingSource === 'opening'
    ? 'Opening-poll baseline'
    : existingSource === 'projection' ? 'Latest poll projection' : 'Existing parliament';
  const existingParliament = existingSource === 'results' ? projectedParliament
    : existingSource === 'previous' ? previousParliament
      : existingSource === 'opening' ? openingParliament : projectedParliament;
  const displayedParliament = view === 'Parliament' && parliamentView === 'today' && !electionSettled
    ? projectedParliament : existingParliament;
  const displayedPlayerResult = displayedParliament.find(result => result.candidate.is_player);
  const parliamentHasSeats = displayedParliament.some(result => result.seats !== undefined);
  const parliamentDescription = electionSettled
    ? ''
    : view !== 'Parliament' ? ''
      : parliamentView === 'today'
        ? parliamentHasSeats
          ? 'Each dot represents one seat in the chamber. This projection shows the parliament if an election were held today, based on the latest poll.'
          : 'Each dot represents roughly 1% of the vote in the latest poll. This projection shows the parliament if an election were held today. Dots are grouped left to right by party ideology.'
        : existingSource === 'opening'
          ? parliamentHasSeats
            ? districtMode
              ? "Each dot represents one seat in the chamber. Term 1 has no earlier election, so the opening-poll baseline uses the opening poll's district seat allocation."
              : "Each dot represents roughly 1% of the vote in a 100-dot vote-share diagram. Term 1 has no earlier election, so the opening-poll baseline allocates the opening poll's vote shares across 100 dots."
            : 'Each dot represents roughly 1% of the vote in the opening poll. Dots are grouped left to right by party ideology.'
          : existingSource === 'previous'
            ? 'Each dot represents one seat in the chamber. This is the parliament elected at the previous election.'
            : 'Showing the latest poll projection; no earlier parliament baseline is recorded for this save.';
  const governmentDescription = districtMode
    ? 'Public approval and government seats if an election were held today. Seat projections break when the governing parties change; approval breaks when a new government takes office.'
    : 'Public approval and the governing parties’ polling vote share. Vote share breaks when the governing parties change; approval breaks when a new government takes office.';
  const governmentVoteLabel = districtMode
    ? 'Government seats if an election were held today'
    : 'Governing-party polling vote share';
  const governmentSeatTotal = districtMode
    ? state.districtResults?.totalSeats
      ?? state.sittingParliament?.totalSeats
      ?? (state.pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0) || undefined)
    : undefined;
  const governmentSeatsAt = (poll: PollingSnapshot) => {
    if (poll.governmentSeats !== undefined && poll.governmentSeats !== null) return poll.governmentSeats;
    if (poll.governmentVoteShare !== undefined && poll.governmentVoteShare !== null && governmentSeatTotal) {
      return Math.round(poll.governmentVoteShare / 100 * governmentSeatTotal);
    }
    return null;
  };
  const governmentPollingShareAt = (poll: PollingSnapshot) => poll.governmentPollingShare ?? poll.governmentVoteShare ?? null;
  const governmentSeatsView = government && districtMode;
  const governmentVoteColour = isDark ? '#7dd3fc' : '#1d4ed8';
  const approvalColour = isDark ? '#fcd34d' : '#b45309';
  const blocColour = isDark ? '#86efac' : '#15803d';
  const axisColour = isDark ? '#cbd5e1' : '#3e4852';
  const gridColour = isDark ? '#334155' : 'rgba(28, 32, 37, 0.13)';
  const electionRuleColour = isDark ? '#fbbf24' : '#b45309';
  const changeRuleColour = isDark ? '#94a3b8' : '#64748b';
  function governmentSegment(colour: string, trackLead = false): NonNullable<ChartDataset<'line'>['segment']> {
    return { borderColor: ({ p0DataIndex, p1DataIndex }) => {
      const from = weeks[p0DataIndex].week;
      const to = weeks[p1DataIndex].week;
      const before = governingParties.get(from);
      const after = governingParties.get(to);
      const formation = weeks[p1DataIndex].governmentEvents?.some(event => event.startsWith('Government formed'));
      const changed = before && after
        ? before.length !== after.length || before.some(party => !after.includes(party))
          || (trackLead && before[0] !== after[0])
        : formation || (trackLead ? governmentMilestones.get(to)?.endsWith('formed a new government') : electionWeeks.has(from));
      return changed ? 'transparent' : colour;
    } };
  }

  const datasets = government ? [
    {
      ...series('Public approval', approvalColour, poll => poll.approval ?? null),
      yAxisID: 'y',
      segment: governmentSegment(approvalColour, true),
    },
    {
      ...series(
        governmentVoteLabel,
        governmentVoteColour,
        districtMode ? governmentSeatsAt : governmentPollingShareAt,
        true,
      ),
      yAxisID: districtMode ? 'y1' : 'y',
      segment: governmentSegment(governmentVoteColour),
    },
  ] satisfies ChartDataset<'line', (number | null)[]>[] : partyControls ? visibleParties.map(party => series(party, partyColor(party), poll =>
    view === 'Party polling' ? poll.percentages[party] ?? null : blocAt(poll.week)?.percentages[party] ?? null))
    : [series(blocMetric === 'electorate' ? 'Share of electorate' : 'Bloc turnout', blocColour, poll => {
      const bloc = blocAt(poll.week);
      return bloc ? (blocMetric === 'electorate' ? bloc.weight : bloc.turnout) * 100 : null;
    })];

  const values = datasets.flatMap(dataset => dataset.data.filter((value): value is number => value !== null));
  const seatAxisMax = governmentSeatsView
    ? Math.max(governmentSeatTotal ?? 0, ...weeks.map(poll => governmentSeatsAt(poll) ?? 0), 1)
    : 0;
  const options: ChartOptions<'line'> = {
    responsive: true, maintainAspectRatio: false, animation: reducedMotion ? false : undefined,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { title: { display: true, text: 'Campaign date', color: axisColour }, ticks: { color: axisColour }, grid: { color: gridColour } },
      y: {
        min: 0,
        max: view === 'Party polling' ? Math.min(100, Math.max(10, Math.ceil(Math.max(0, ...values) / 10) * 10)) : 100,
        ticks: { color: axisColour, callback: value => `${value}%` },
        grid: { color: gridColour },
        ...(governmentSeatsView ? { title: { display: true, text: 'Approval (%)', color: axisColour } } : {}),
      },
      ...(governmentSeatsView ? {
        y1: {
          position: 'right' as const,
          min: 0,
          max: seatAxisMax,
          ticks: {
            color: governmentVoteColour,
            precision: 0,
            stepSize: Math.max(1, Math.ceil(seatAxisMax / 5)),
          },
          grid: { drawOnChartArea: false },
          title: { display: true, text: 'Government seats', color: governmentVoteColour },
        },
      } : {}),
    },
    plugins: { legend: { display: false }, tooltip: { callbacks: {
      title: items => labelAt(weeks[items[0]?.dataIndex]?.week) ?? '',
      label: item => {
        const parties = government && item.dataset.label === governmentVoteLabel
          ? governingParties.get(weeks[item.dataIndex].week) : undefined;
        const partySuffix = parties?.length ? ` (${parties.join(' + ')})` : '';
        if (governmentSeatsView && item.dataset.yAxisID === 'y1') {
          const seats = item.parsed.y === null ? '—' : String(Math.round(item.parsed.y));
          return `${item.dataset.label}${partySuffix} · ${seats}${governmentSeatTotal ? ` of ${governmentSeatTotal}` : ''} seats`;
        }
        return `${item.dataset.label}${partySuffix} · ${format(item.parsed.y)}`;
      },
      afterBody: items => markers.filter(marker => marker.week === weeks[items[0]?.dataIndex]?.week).map(marker => marker.event),
    } } },
  };

  return (
    <GraphDialog onClose={onClose}>
      <div className="graph-toolbar">
        <div role="group" aria-label="Graph view" className="graph-tabs">
          {VIEWS.map(option => <button type="button" key={option} aria-pressed={view === option}
            className={control}
            onClick={() => setView(option)}>{option === 'Government history' ? historyLabel : option}</button>)}
        </div>
        {view !== 'Government history' && view !== 'Ideology map' && view !== 'Parliament' && view !== 'Voter transfers' && <label className="graph-label">Range <select className={control} value={range === 'recent' ? range : String(termsShown)} onChange={event => setRange(event.target.value)}>
          <option value="1">Current term</option><option value="recent">Last 12 weeks</option>
          {Array.from({ length: availableTerms - 1 }, (_, index) => index + 2).map(count =>
            <option key={count} value={count}>Last {count} terms</option>)}
        </select></label>}
      </div>
      {view === 'Voter transfers' ? (
        state.postElectionStats?.voterTransfers?.length ? (
          <div className="site-ink-plate paper-plate">
            <VoterFlowSankey
              transfers={state.postElectionStats.voterTransfers}
              candidates={state.candidates}
              pollResults={state.pollResults}
              initialPollResults={state.initialPollResults}
              initialParty={state.playerCandidate?.party}
            />
          </div>
        ) : (
          <p className="graph-empty" role="status">Voter transfer flows are recorded after election day.</p>
        )
      ) : view === 'Government history' ? <GovernmentTimeline state={state} />
        : view === 'Ideology map' ? <div className="site-ink-plate paper-graph-plate"><IdeologyScatterPlot candidates={candidates} reference={analysedBloc && analysedValues ? {
          label: analysedBloc.blocName,
          values: VALUES.map(key => analysedValues[key]),
        } : undefined} /></div>
        : view === 'Parliament' ? <>
          {(parliamentDescription || !electionSettled) && (
            <div className="graph-toolbar graph-toolbar-top">
              {parliamentDescription && <p className="graph-text">{parliamentDescription}</p>}
              {!electionSettled && (
                <div role="group" aria-label="Parliament shown" className="graph-tabs">
                  <button type="button" aria-pressed={parliamentView === 'existing'}
                    className={control}
                    onClick={() => setParliamentView('existing')}>{existingParliamentLabel}</button>
                  <button type="button" aria-pressed={parliamentView === 'today'}
                    className={control}
                    onClick={() => setParliamentView('today')}>Parliament if election held today</button>
                </div>
              )}
            </div>
          )}
          {displayedParliament.length
            ? <div className="site-ink-plate paper-plate"><ParliamentChart results={displayedParliament} playerResult={displayedPlayerResult}
              incumbentGovernment={state.phase === 'results' && state.coalitionState?.negotiationPhase === 'complete'
                ? state.coalitionState.coalitionPartners.map(party => party.party)
                : state.incumbentGovernment} showLegend /></div>
            : <p className="graph-empty" role="status">No polling results yet.</p>}
        </> : <>
      {view === 'Voter blocs' && blocs.size > 0 && (
        <div className="graph-filter-row">
          <label className="graph-label">Bloc <select className={control} value={blocId} onChange={event => setBlocSelection(event.target.value)}>
            {[...blocs].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label className="graph-label">Measure <select className={control} value={blocMetric} onChange={event => setBlocMetric(event.target.value as typeof blocMetric)}>
            <option value="electorate">Share of electorate</option><option value="turnout">Bloc turnout</option><option value="support">Party support</option>
          </select></label>
        </div>
      )}
      <p className="graph-text graph-intro">
        {government ? governmentDescription
          : view === 'Party polling' ? 'Share of votes cast'
            : blocMetric === 'electorate' ? 'Share of all eligible voters who belong to this bloc'
              : blocMetric === 'turnout' ? 'Share of bloc members who voted' : 'Share of all bloc members, including people who stayed home'}
      </p>
      {values.length ? (
        <div className="graph-canvas">
          <Line key={`${view}:${range}`} data={{ labels: weeks.map(poll => labelAt(poll.week)), datasets }} options={options} aria-label={`${view} by week`}
            plugins={[{ id: 'governmentMilestones', beforeDatasetsDraw(chart) {
              const { ctx, chartArea, scales } = chart;
              ctx.save();
              weeks.forEach((poll, index) => {
                const election = showTimeline && electionWeeks.has(poll.week);
                const change = (showTimeline || government) && isGovernmentChange(poll);
                if (!election && !change && !poll.playerPartyChange && !(government && poll.governmentEvents?.length)) return;
                const x = scales.x.getPixelForValue(index);
                ctx.strokeStyle = election ? electionRuleColour : changeRuleColour;
                ctx.setLineDash(election ? [] : [3, 5]);
                ctx.beginPath();
                ctx.moveTo(x, chartArea.top);
                ctx.lineTo(x, chartArea.bottom);
                ctx.stroke();
              });
              ctx.restore();
            } }]} />
        </div>
      ) : <p className="graph-empty" role="status">
        {partyControls && !visibleParties.length ? 'Select a party to show its polling.' : 'No data recorded for this view in the selected weeks.'}
      </p>}
      {partyControls ? (
        <div className="graph-party-list" role="group" aria-label="Visible parties">
          <button type="button" className={control} aria-pressed={allSelected}
            onClick={() => setPartySelection(allSelected ? [] : null)}>All parties</button>
          {orderedParties.map(party => <button type="button" key={party} className={control}
            aria-pressed={visibleParties.includes(party)} onClick={() => setPartySelection(
              visibleParties.includes(party) ? visibleParties.filter(name => name !== party) : [...visibleParties, party],
            )}><span className="graph-swatch" style={{ backgroundColor: partyColor(party) }} aria-hidden="true" />{party}</button>)}
        </div>
      ) : <ul className="graph-key-list">
        {datasets.map(dataset => <li key={dataset.label}><span className="graph-swatch" style={{ backgroundColor: dataset.borderColor }} aria-hidden="true" />{dataset.label}</li>)}
      </ul>}
      {showTimeline && <p className="graph-footnote"><span className="graph-rule-election">Solid gold</span> · Election
        <span className="graph-rule-change">Dashed grey · Government, leadership or party change</span></p>}
      {markers.length > 0 && <details className="paper-disclosure graph-milestones">
        <summary>Campaign milestones</summary>
        <ul className="graph-milestone-list">
          {markers.map(({ week, event }) => <li key={`${week}:${event}`}>{labelAt(week)} · {event}</li>)}
        </ul>
      </details>}
      </>}
    </GraphDialog>
  );
}
