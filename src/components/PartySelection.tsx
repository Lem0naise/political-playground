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
    return (
      <button key={key} type="button" aria-pressed={checkedLists.includes(key)} onClick={() => onToggle(key)}
        className="party-roster-option">
        <span className="min-w-0">
          <span className="block font-semibold text-[var(--site-ink)]">{key} <span className="ml-1 text-xs font-normal text-[var(--site-muted)]">· {parties.length}{home && ' · Campaign country'}</span></span>
          <span className="mt-1 block text-sm text-[var(--site-ink-secondary)]">
            {parties.slice(0, 3).map(party => party.party).join(', ')}
            {parties.length > 3 && ` + ${parties.length - 3} more`}
          </span>
        </span>
      </button>
    );
  }

  return (
    <section aria-labelledby="mix-heading" className="rounded-xl border border-[var(--site-border)] bg-[var(--site-surface-muted)] p-4 sm:p-5">
      <h3 id="mix-heading" className="text-xl font-bold text-[var(--site-ink)]">Parties from other countries</h3>
      <p className="mt-1 text-sm text-[var(--site-ink-secondary)]">Add rosters from any country or themed set. The election still takes place in your chosen country.</p>
      <label htmlFor="roster-search" className="sr-only">Search rosters or parties</label>
      <input
        id="roster-search" type="search" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Search rosters or parties" className="site-input mt-4"
      />
      {!!homeRoster?.length && <div className="mt-3 px-1">{rosterButton(country, homeRoster, true)}</div>}
      {lists.length === 0 ? (
        <p role="status" className="mt-3 text-sm text-[var(--site-ink-secondary)]">No other rosters match that search.</p>
      ) : (
        <fieldset className="mt-3">
          <legend className="sr-only">Available rosters</legend>
          <div className="grid max-h-122 gap-2 overflow-y-auto p-1 sm:grid-cols-2">
            {lists.map(([key, parties]) => rosterButton(key, parties))}
          </div>
        </fieldset>
      )}
      <div className="mt-4 flex flex-col gap-3 border-t border-[var(--site-border)] pt-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 text-sm">
          <p role="status" className="font-semibold text-[var(--site-accent-ink)]">
            {count} {count === 1 ? 'party' : 'parties'} selected
          </p>
          {checkedLists.length > 0 && <p className="mt-1 break-words text-[var(--site-ink-secondary)]">{checkedLists.join(' · ')}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" className="site-btn-secondary" onClick={onClose}>Close picker</button>
          <button type="button" className="site-btn-primary" onClick={onApply} disabled={count === 0}>Apply rosters</button>
        </div>
      </div>
    </section>
  );
}
