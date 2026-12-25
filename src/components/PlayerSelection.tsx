import { useState, type ReactNode, type Ref } from 'react';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import type { RosterMode, SetupParty } from '@/lib/setupParties';
import type { Candidate } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { ELECTION_MODE_LABELS, modeSummary } from '@/lib/districts';

interface Props {
  country: string;
  totalPolls: number;
  electoralMode: ElectionMode;
  mode: RosterMode;
  hasCountryRoster: boolean;
  parties: SetupParty[];
  candidates: Candidate[];
  selectedId: string | null;
  onChoose: (id: string) => void;
  onUseCountry: () => void;
  onMix: () => void;
  onCreate: () => void;
  onEdit: (party: SetupParty) => void;
  onRemove: (party: SetupParty) => void;
  onReviewMergers: () => void;
  onBack: () => void;
  onStart: () => void;
  headingRef: Ref<HTMLHeadingElement>;
  activeTool?: ReactNode;
  message: string;
}

export default function PlayerSelection({
  country, totalPolls, electoralMode, mode, hasCountryRoster, parties, candidates, selectedId, onChoose, onUseCountry, onMix, onCreate,
  onEdit, onRemove, onReviewMergers, onBack, onStart, headingRef, activeTool, message,
}: Props) {
  const [search, setSearch] = useState('');
  const selected = parties.find(party => party.draftId === selectedId);
  const query = search.trim().toLowerCase();
  const showSearch = parties.length > 10;
  const visibleParties = parties
    .map((party, index) => ({ party, candidate: candidates[index] }))
    .filter(({ party }) => !showSearch || `${party.party} ${party.name}`.toLowerCase().includes(query));

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-5 flex items-center justify-between gap-3">
        <button type="button" className="setup-secondary text-sm" onClick={onBack}>Back to countries</button>
        <span className="text-sm text-slate-400">Step 2 of 2</span>
      </header>
      <section aria-labelledby="choose-party-heading" className="campaign-board rounded-2xl p-4 sm:p-6">
        <p className="text-sm font-medium text-yellow-200">{country} · {totalPolls} weeks · {ELECTION_MODE_LABELS[electoralMode]} ({modeSummary(country, electoralMode)})</p>
        <h1 ref={headingRef} tabIndex={-1} id="choose-party-heading" className="newspaper-header mt-1 text-3xl text-slate-50 focus:outline-none sm:text-4xl">Choose a party</h1>

        <div role="group" aria-label="Which parties should run?" className="mt-4 flex flex-wrap gap-2">
          <button
            type="button" className="setup-secondary aria-pressed:border-yellow-400 aria-pressed:bg-yellow-400/10 aria-pressed:text-yellow-100"
            disabled={!hasCountryRoster} aria-pressed={mode === 'country'} onClick={onUseCountry}
          >
            Country parties
          </button>
          <button
            type="button" className="setup-secondary aria-pressed:border-yellow-400 aria-pressed:bg-yellow-400/10 aria-pressed:text-yellow-100"
            aria-pressed={mode === 'mix'} onClick={onMix}
          >
            Parties from other countries
          </button>
        </div>
        {!hasCountryRoster && (
          <p className="mt-2 text-sm text-slate-300">
            There’s no preset roster for {country}. Choose parties to run in this election, or create your own.
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-700 pt-4">
          <button type="button" className="setup-secondary border-yellow-400/60 text-yellow-100" onClick={onCreate}>Create your own party</button>
          {parties.length > 1 && (
            <button type="button" className="setup-secondary text-sm" onClick={onReviewMergers}>Suggested mergers</button>
          )}
        </div>
        {activeTool && <div className="mt-4">{activeTool}</div>}
        <div role="status" className={message ? 'mt-3 text-sm text-yellow-200' : 'sr-only'}>{message}</div>

        <section aria-labelledby="roster-heading" className="mt-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="roster-heading" className="text-lg font-bold text-slate-100">Parties running</h2>
            <span className="text-sm text-slate-400">{parties.length} {parties.length === 1 ? 'party' : 'parties'}</span>
          </div>
          {showSearch && (
            <input
              type="search" aria-label="Search parties running" value={search} onChange={event => setSearch(event.target.value)}
              placeholder="Search parties running" className="setup-input mt-2"
            />
          )}
          {parties.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-slate-600 p-4 text-sm text-slate-300">
              Use <strong>Parties from other countries</strong> to choose a roster or add a party of your own.
            </p>
          ) : visibleParties.length === 0 ? (
            <p role="status" className="mt-3 text-sm text-slate-300">No parties match that search.</p>
          ) : (
            <fieldset className="mt-3 min-w-0">
              <legend className="sr-only">Party to lead</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {visibleParties.map(({ party, candidate }) => (
                  <div
                    key={party.draftId}
                    className="flex flex-col justify-between rounded-xl border border-slate-600 bg-slate-900/65 has-checked:border-yellow-400 has-checked:bg-yellow-400/10"
                  >
                    <label className="relative flex min-w-0 cursor-pointer items-start rounded-t-xl px-3 pb-2 pt-3 has-focus-visible:outline-2 has-focus-visible:outline-yellow-300">
                      <input
                        type="radio" name="player-party" checked={selectedId === party.draftId} onChange={() => onChoose(party.draftId)}
                        className="sr-only"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base font-bold text-slate-100">
                          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full border border-white/60" style={{ backgroundColor: party.colour }} />
                          {party.party}
                        </span>
                        <span className="mt-0.5 block break-words text-sm text-slate-300">Led by {party.name}</span>
                        {!!party.scope?.length && (
                          <span className="mt-0.5 block text-xs text-slate-400">
                            Contests {party.scope.join(' and ')} only
                          </span>
                        )}
                        {candidate?.poll_percentage !== undefined && (
                          <span className="mt-1 block text-sm text-slate-400">Opening estimate {Math.round(candidate.poll_percentage * 0.8)}–{Math.min(100, Math.round(candidate.poll_percentage * 1.2))}%</span>
                        )}
                      </span>
                    </label>
                    {candidate && <div className="mb-1 ml-10 pr-3">{getIdeologyProfile(candidate.vals, 'inline')}</div>}
                    <div className="ml-8 flex gap-1 pb-1 pl-1">
                      <button type="button" aria-label={`Edit ${party.party}`} onClick={() => onEdit(party)} className="min-h-8 rounded px-2 text-sm text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-yellow-300">Edit</button>
                      <button type="button" aria-label={`Remove ${party.party}`} onClick={() => onRemove(party)} disabled={parties.length <= 1} className="min-h-8 rounded px-2 text-sm text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed disabled:text-slate-500">Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>
          )}
        </section>

        <div className="sticky bottom-0 z-10 mt-5 flex flex-col gap-2 rounded-t-xl border-t border-slate-600 bg-slate-900 p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-300">
            {selected ? <>You’ll lead <strong className="text-slate-100">{selected.party}</strong>.</> : 'Select a party to start.'}
          </p>
          <button type="button" className="setup-primary" disabled={!selected || Boolean(activeTool)} onClick={onStart}>
            {selected ? `Start campaign as ${selected.party}` : 'Start campaign'}
          </button>
        </div>
      </section>
    </div>
  );
}
