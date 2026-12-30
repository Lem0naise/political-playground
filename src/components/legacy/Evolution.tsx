import { useState } from 'react';
import { AXIS_LABELS } from '@/lib/axisLabels';
import { campaignDate } from '@/lib/campaignCalendar';
import { VALUES } from '@/types/game';
import type { ArchivedElection } from '@/types/legacy';

export default function Evolution({ elections }: { elections: ArchivedElection[] }) {
  const [selected, setSelected] = useState('');
  const [axis, setAxis] = useState(0);
  const [bloc, setBloc] = useState('');
  if (!elections.length) return <p className="site-muted">Trends begin after the first election.</p>;
  const newestFirst = [...elections].sort((left, right) => right.term - left.term || right.week - left.week);
  const names = [...new Set(elections.flatMap(e => e.parties.map(p => p.party)))];
  const party = selected || newestFirst[0]?.parties.find(p => p.isPlayer)?.party || names[0];
  const blocs = [...new Set(elections.flatMap(e => e.blocs?.map(b => b.name) ?? []))];
  const group = bloc || blocs[0];
  const rows = newestFirst.map(e => {
    const result = e.parties.find(p => p.party === party);
    return {
      term: e.term, date: campaignDate(e.week), colour: result?.colour,
      vote: result?.percentage, national: e.mood?.[axis], position: result?.ideology?.[axis],
      support: result ? e.blocs?.find(b => b.name === group)?.percentages[party] : undefined,
    };
  });
  const columns = [
    { label: elections[0].presidential ? 'First round' : 'Vote', key: 'vote', percent: true },
    { label: 'National mood', key: 'national', percent: false },
    { label: 'Party position', key: 'position', percent: false },
    { label: 'Bloc support', key: 'support', percent: true },
  ] as const;
  return <>
    <div className="flex flex-wrap gap-x-4">
      <label className="history-field">Party<select value={party} onChange={e => setSelected(e.target.value)}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label className="history-field">Axis<select value={axis} onChange={e => setAxis(Number(e.target.value))}>
        {VALUES.map((key, i) => <option key={key} value={i}>{AXIS_LABELS[key]}</option>)}
      </select></label>
      {!!blocs.length && <label className="history-field">Bloc<select value={group} onChange={e => setBloc(e.target.value)}>
        {blocs.map(name => <option key={name}>{name}</option>)}
      </select></label>}
    </div>
    <div className="evolution-grid">
      {columns.map(({ label, key, percent }) => rows.some(row => typeof row[key] === 'number') &&
        <section key={key}>
          <h3>{label}</h3>
          {rows.map(row => {
            const value = row[key];
            const offset = value === undefined ? 0 : percent ? value : value / 2;
            return <div key={row.term} className="evolution-row">
              <span>{row.date}</span>
              <span aria-hidden="true" className="evolution-track">
                {!percent && <i />}
                <b style={{ left: percent ? 0 : (50 + Math.min(0, offset)) + '%',
                  width: Math.abs(offset) + '%', background: key === 'national' ? 'var(--site-muted)' : row.colour }} />
              </span>
              <strong>{typeof value === 'number' ? value.toFixed(1) + (percent ? '%' : '') : '—'}</strong>
            </div>;
          })}
        </section>)}
    </div>
  </>;
}
