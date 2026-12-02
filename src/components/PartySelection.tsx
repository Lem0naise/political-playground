import { useMemo, useState } from 'react';
import type { PartyCatalog } from '@/lib/setupParties';

interface Props {
  catalog: PartyCatalog;
  checkedLists: string[];
  onToggle: (key: string) => void;
  onApply: () => void;
  onClose: () => void;
}

export default function PartySelection({ catalog, checkedLists, onToggle, onApply, onClose }: Props) {
  const [search, setSearch] = useState('');
  const lists = useMemo(() => {
    const query = search.trim().toLowerCase();
    return Object.entries(catalog)
      .filter(([key, parties]) => parties.length > 0 && (
        key.toLowerCase().includes(query) ||
        parties.some(({ party, name }) => `${party} ${name}`.toLowerCase().includes(query))
      ))
      .sort(([a], [b]) => a.localeCompare(b));
  }, [catalog, search]);

  const count = checkedLists.reduce((total, key) => total + (catalog[key]?.length ?? 0), 0);

  return (
    <section aria-labelledby="mix-heading" className="rounded-xl border border-slate-600 bg-slate-950/45 p-4 sm:p-5">
      <h3 id="mix-heading" className="text-xl font-bold text-slate-50">Parties from other countries</h3>
      <p className="mt-1 text-sm text-slate-300">Add rosters from any country or themed set. The election still takes place in your chosen country.</p>
      <label htmlFor="roster-search" className="sr-only">Search rosters or parties</label>
      <input
        id="roster-search" type="search" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Search rosters or parties" className="setup-input mt-4"
      />
      {lists.length === 0 ? (
        <p role="status" className="mt-3 text-sm text-slate-300">No rosters match that search.</p>
      ) : (
        <fieldset className="mt-3">
          <legend className="sr-only">Available rosters</legend>
          <div className="grid max-h-72 gap-2 overflow-y-auto p-1 sm:grid-cols-2">
            {lists.map(([key, parties]) => (
              <label key={key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-600 bg-slate-900 p-3 has-checked:border-yellow-400/80">
                <input
                  type="checkbox" checked={checkedLists.includes(key)} onChange={() => onToggle(key)}
                  className="mt-1 size-4 shrink-0 accent-yellow-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-100">{key} <span className="ml-1 text-xs font-normal text-slate-400">· {parties.length}</span></span>
                  <span className="mt-1 block text-sm text-slate-300">
                    {parties.slice(0, 3).map(party => party.party).join(', ')}
                    {parties.length > 3 && ` + ${parties.length - 3} more`}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-4 flex flex-col gap-3 border-t border-slate-700 pt-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 text-sm">
          <p role="status" className="font-semibold text-yellow-200">
            {count} {count === 1 ? 'party' : 'parties'} selected
          </p>
          {checkedLists.length > 0 && <p className="mt-1 break-words text-slate-300">{checkedLists.join(' · ')}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" className="setup-secondary" onClick={onClose}>Close picker</button>
          <button type="button" className="setup-primary" onClick={onApply} disabled={count === 0}>Apply rosters</button>
        </div>
      </div>
    </section>
  );
}
