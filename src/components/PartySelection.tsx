import { useMemo, useState } from 'react';
import type { PartyCatalog } from '@/lib/setupParties';

interface Props {
  catalog: PartyCatalog;
  country: string;
  checkedLists: string[];
  onToggle: (key: string) => void;
  onApply: () => void;
  onClose: () => void;
}

export default function PartySelection({ catalog, country, checkedLists, onToggle, onApply, onClose }: Props) {
  const [search, setSearch] = useState('');
  const lists = useMemo(() => {
    const query = search.trim().toLowerCase();
    return Object.entries(catalog)
      .filter(([key, parties]) => key !== country && parties.length > 0 && (
        key.toLowerCase().includes(query) ||
        parties.some(({ party, name }) => `${party} ${name}`.toLowerCase().includes(query))
      ))
      .sort(([a], [b]) => a.localeCompare(b));
  }, [catalog, country, search]);

  const count = checkedLists.reduce((total, key) => total + (catalog[key]?.length ?? 0), 0);

  const homeRoster = catalog[country];

  function rosterButton(key: string, parties: PartyCatalog[string], home = false) {
    const checked = checkedLists.includes(key);
    return (
      <button key={key} type="button" aria-pressed={checked} onClick={() => onToggle(key)}
        className="setup-roster-option">
        <span className="setup-roster-check" aria-hidden="true">✓</span>
        <span className="setup-roster-copy">
          <span className="setup-roster-name">
            {key}
            <span className="setup-roster-meta">· {parties.length}{home ? ' · Campaign country' : ''}</span>
          </span>
          <span className="setup-roster-parties">
            {parties.slice(0, 3).map(party => party.party).join(', ')}
            {parties.length > 3 && ` + ${parties.length - 3} more`}
          </span>
        </span>
      </button>
    );
  }

  return (
    <section aria-labelledby="mix-heading" className="setup-tool-panel">
      <div className="setup-tool-head">
        <div className="min-w-0">
          <h3 id="mix-heading" className="setup-tool-title">Parties from other countries</h3>
        </div>
        <span className="setup-roster-count" aria-live="polite">
          {lists.length} {lists.length === 1 ? 'roster' : 'rosters'}
        </span>
      </div>
      <div className="setup-search">
        <label htmlFor="roster-search" className="sr-only">Search rosters or parties</label>
        <input
          id="roster-search" autoFocus type="search" value={search} onChange={event => setSearch(event.target.value)}
          placeholder="Search rosters or parties" autoComplete="off" className="site-input"
        />
        {search && (
          <button type="button" className="setup-search-clear" aria-label="Clear search" onClick={() => setSearch('')}>×</button>
        )}
      </div>
      {!!homeRoster?.length && (
        <div className="setup-home-roster">{rosterButton(country, homeRoster, true)}</div>
      )}
      {lists.length === 0 ? (
        <p role="status" className="site-muted mt-3 text-sm">No other rosters match that search.</p>
      ) : (
        <fieldset className="min-w-0">
          <legend className="sr-only">Available rosters</legend>
          <div className="setup-roster-scroll">
            <div className="setup-roster-grid">
              {lists.map(([key, parties]) => rosterButton(key, parties))}
            </div>
          </div>
        </fieldset>
      )}
      <div className="setup-tool-footer">
        <div className="setup-selection-summary">
          <p role="status" className="setup-selection-count">
            {count} {count === 1 ? 'party' : 'parties'} selected
          </p>
          {checkedLists.length > 0 && <p className="setup-selection-list">{checkedLists.join(' · ')}</p>}
        </div>
        <div className="setup-tool-actions">
          <button type="button" className="site-btn-secondary" onClick={onClose}>Close picker</button>
          <button type="button" className="site-btn-primary" onClick={onApply} disabled={count === 0}>Apply rosters</button>
        </div>
      </div>
    </section>
  );
}
