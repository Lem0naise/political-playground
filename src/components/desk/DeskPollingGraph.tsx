import { useSyncExternalStore } from 'react';
import { Line } from 'react-chartjs-2';
import { useGame } from '@/contexts/GameContext';
import { useTheme } from '@/lib/theme';

const desktop = window.matchMedia('(min-width: 1024px)');
function subscribe(update: () => void) {
  desktop.addEventListener('change', update);
  return () => desktop.removeEventListener('change', update);
}

export default function DeskPollingGraph({ location, onExpand }: {
  location: 'news' | 'polls';
  onExpand: () => void;
}) {
  const wide = useSyncExternalStore(subscribe, () => desktop.matches);
  const { state } = useGame();
  const { theme } = useTheme();
  const history = state.pollingHistory;
  if (wide !== (location === 'news') || !history.length) return null;

  const colours = new Map(state.candidates.map(candidate => [candidate.party, candidate.colour]));
  const parties = new Set<string>();
  for (const poll of history) {
    for (const party of Object.keys(poll.percentages)) {
      parties.add(party);
      const colour = poll.partyColours?.[party];
      if (colour) colours.set(party, colour);
    }
  }
  const latest = history[history.length - 1].percentages;
  const datasets = [...parties]
    .sort((a, b) => (latest[b] ?? -1) - (latest[a] ?? -1))
    .map(party => ({
      label: party,
      data: history.map(poll => poll.percentages[party] ?? null),
      borderColor: colours.get(party) ?? '#808080',
      backgroundColor: colours.get(party) ?? '#808080',
      borderWidth: party === state.playerCandidate?.party ? 3 : 1.75,
      pointRadius: history.map((_, i) => i === history.length - 1 ? 2.5 : 0),
    }));
  const ink = theme === 'dark' ? '#cbd5e1' : '#526070';
  return (
    <section className="desk-trend">
      <header>
        <h3>Vote intention</h3>
        <button type="button" className="paper-btn-secondary" aria-label="Expand polling graph" onClick={onExpand}>Expand ↗</button>
      </header>
      <div className="desk-trend-chart">
        <Line aria-label="Vote intention by campaign week"
          data={{ labels: history.map(poll => `W${poll.week}`), datasets }}
          options={{
            maintainAspectRatio: false, animation: false,
            interaction: { intersect: false, mode: 'index' },
            scales: {
              x: { grid: { display: false }, ticks: { color: ink, maxTicksLimit: 6, maxRotation: 0 } },
              y: { min: 0, grid: { color: ink + '30' }, ticks: { color: ink, maxTicksLimit: 6, callback: value => value + '%' } },
            },
            plugins: {
              legend: { display: false },
              tooltip: { callbacks: { label: item => `${item.dataset.label} · ${item.parsed.y?.toFixed(1)}%` } },
            },
          }}
        />
      </div>
      <ul className="desk-trend-key">
        {datasets.map(line => <li key={line.label}>
          <span className="graph-swatch" style={{ backgroundColor: line.borderColor }} />
          {line.label}
        </li>)}
      </ul>
    </section>
  );
}
