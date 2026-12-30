import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { GameState } from '@/types/game';
import { campaignDate } from '@/lib/campaignCalendar';
import { electionRecords } from '@/lib/legacyRecords';
import GovernmentTimeline from '../GovernmentTimeline';
import Timeline from './Timeline';
import ParliamentHistory from './ParliamentHistory';
import Records from './Records';
import Evolution from './Evolution';
import './history.css';

const ElectionGraphic = lazy(() => import('./ElectionGraphic'));
const ElectionReport = lazy(() => import('./ElectionReport'));
const sections = ['Timeline', 'Parliament', 'Elections', 'Governments', 'Records', 'Evolution'] as const;
type Section = typeof sections[number];

export default function PoliticalHistory({ state, initial = 'Timeline' }: { state: GameState; initial?: Section }) {
  const [view, setView] = useState<Section>(initial);
  const elections = state.elections ?? [];
  const newestFirstElections = [...elections].sort((left, right) => right.term - left.term || right.week - left.week);
  const latestTerm = newestFirstElections[0]?.term;
  const [term, setTerm] = useState(latestTerm);
  const activeTerm = elections.some(item => item.term === term) ? term : latestTerm;
  const election = elections.find(item => item.term === activeTerm);
  const earlier = elections.filter(item => item.term < (activeTerm ?? 0));
  const previous = earlier.find(item => item.term === (activeTerm ?? 0) - 1);
  const electionButton = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    active?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [view]);
  function onElection(selected: number) {
    setTerm(selected);
    setView('Elections');
    electionButton.current?.focus();
    electionButton.current?.scrollIntoView({ block: 'nearest' });
  }

  return <section className="political-history site-tabular" aria-label="Political history">
    <div ref={navRef} role="group" aria-label="Political history" className="history-nav">
      {sections.map(section => <button type="button" key={section} aria-pressed={section === view}
        ref={section === 'Elections' ? electionButton : undefined} onClick={() => setView(section)}>{section}</button>)}
    </div>
    {view === 'Timeline' && <Timeline state={state} onElection={onElection} />}
    {view === 'Parliament' && <ParliamentHistory state={state} onElection={onElection} />}
    {view === 'Governments' && <GovernmentTimeline state={state} />}
    {view === 'Records' && <Records state={state} onElection={onElection} />}
    {view === 'Evolution' && <Evolution elections={elections} />}
    {view === 'Elections' && (election ? <>
      <label className="history-field">Election
        <select value={activeTerm} onChange={event => setTerm(Number(event.target.value))}>
          {newestFirstElections.map(item => <option key={item.term} value={item.term}>
            Term {item.term} · {campaignDate(item.week)}{item.early ? ' · Early election' : ''}
          </option>)}
        </select>
      </label>
      <Suspense fallback={<p role="status">Loading results…</p>}>
        <ElectionGraphic key={activeTerm} election={election} />
        <ElectionReport key={'report-' + activeTerm} election={election} previous={previous}
          records={electionRecords([...earlier, election])} />
      </Suspense>
    </> : <p className="site-muted">No archived elections yet.</p>)}
  </section>;
}
