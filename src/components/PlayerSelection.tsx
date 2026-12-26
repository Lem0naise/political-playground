import { useState, type ReactNode, type Ref } from 'react';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import type { RosterMode, SetupParty } from '@/lib/setupParties';
import type { Candidate, CampaignType } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { electionModeLabel, modeSummary, sanitizePartyScope } from '@/lib/districts';
import { presidentialCampaignSummary, presidentialCandidateExplainer } from '@/lib/presidentialElection';
import { useTheme } from '@/lib/theme';

interface Props {
  country: string;
  totalPolls: number;
  electoralMode: ElectionMode;
  campaignType?: CampaignType;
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
  country, totalPolls, electoralMode, campaignType = 'parliamentary', mode, hasCountryRoster, parties, candidates, selectedId, onChoose, onUseCountry, onMix, onCreate,
  onEdit, onRemove, onReviewMergers, onBack, onStart, headingRef, activeTool, message,
}: Props) {
  const [search, setSearch] = useState('');
  const { theme } = useTheme();
  const tone = theme === 'dark' ? 'dark' : 'paper';
  const selected = parties.find(party => party.draftId === selectedId);
  const query = search.trim().toLowerCase();
  const showSearch = parties.length > 10;
  const presidential = campaignType === 'presidential';
  const visibleParties = parties
    .map((party, index) => ({
      party,
      candidate: candidates[index],
      scope: sanitizePartyScope(party.scope, country, campaignType),
    }))
    .filter(({ party }) => !showSearch || `${party.party} ${party.name}`.toLowerCase().includes(query));

  return (
    <div className="site-container py-7 sm:py-11">
      <header className="mb-5 flex items-center justify-between gap-3">
        <button type="button" className="site-btn-secondary text-sm" onClick={onBack}>Back to countries</button>
        <span className="site-badge site-tabular">Step 2 of 2</span>
      </header>
      <section aria-labelledby="choose-party-heading" className="site-card p-5 sm:p-7">
        <p className="site-accent-text site-tabular text-sm font-semibold">
          {country} · {totalPolls} weeks · {campaignType === 'presidential'
            ? `Presidential election (${presidentialCampaignSummary(country)})`
            : `${electionModeLabel(country, electoralMode)} (${modeSummary(country, electoralMode)})`}
        </p>
        <h1 ref={headingRef} tabIndex={-1} id="choose-party-heading" className="site-display mt-1 text-3xl focus:outline-none sm:text-4xl">
          {campaignType === 'presidential' ? 'Choose your presidential candidate' : 'Choose a party'}
        </h1>
        {campaignType === 'presidential' && (
          <p className="site-ink-secondary mt-2 text-sm leading-relaxed">
            {presidentialCandidateExplainer(country)}
          </p>
        )}

        <div role="group" aria-label="Which parties should run?" className="mt-4 flex flex-wrap gap-2">
          <button
            type="button" className="site-btn-secondary"
            disabled={!hasCountryRoster} aria-pressed={mode === 'country'} onClick={onUseCountry}
          >
            Country parties
          </button>
          <button
            type="button" className="site-btn-secondary"
            aria-pressed={mode === 'mix'} onClick={onMix}
          >
            Parties from other countries
          </button>
        </div>
        {!hasCountryRoster && (
          <p className="site-muted mt-2.5 text-sm">
            There’s no preset roster for {country}. Choose parties to run in this election, or create your own.
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--site-border)] pt-4">
          <button type="button" className="site-btn-secondary" onClick={onCreate}>Create your own party</button>
          {parties.length > 1 && (
            <button type="button" className="site-btn-secondary text-sm" onClick={onReviewMergers}>Suggested mergers</button>
          )}
        </div>
        {activeTool && <div className="mt-4">{activeTool}</div>}
        <div role="status" className={message ? 'site-accent-text mt-3 text-sm font-medium' : 'sr-only'}>{message}</div>

        <section aria-labelledby="roster-heading" className="mt-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="roster-heading" className="site-display text-lg font-bold">Parties running</h2>
            <span className="site-muted site-tabular text-sm">{parties.length} {parties.length === 1 ? 'party' : 'parties'}</span>
          </div>
          {showSearch && (
            <input
              type="search" aria-label="Search parties running" value={search} onChange={event => setSearch(event.target.value)}
              placeholder="Search parties running" className="site-input mt-2.5"
            />
          )}
          {parties.length === 0 ? (
            <p className="site-muted mt-3 rounded-lg border border-dashed border-[var(--site-border-strong)] p-4 text-sm">
              Use <strong>Parties from other countries</strong> to choose a roster or add a party of your own.
            </p>
          ) : visibleParties.length === 0 ? (
            <p role="status" className="site-muted mt-3 text-sm">No parties match that search.</p>
          ) : (
            <fieldset className="mt-3 min-w-0">
              <legend className="sr-only">Party to lead</legend>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {visibleParties.map(({ party, candidate, scope }) => (
                  <div
                    key={party.draftId}
                    className="site-choice-card justify-between"
                  >
                    <label className="relative flex min-w-0 cursor-pointer items-start rounded-t-lg px-3.5 pb-2 pt-3 focus-within:outline-none">
                      <input
                        type="radio" name="player-party" checked={selectedId === party.draftId} onChange={() => onChoose(party.draftId)}
                        className="sr-only"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base font-bold">
                          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full border border-[var(--site-border-strong)]" style={{ backgroundColor: party.colour }} />
                          {presidential ? party.name : party.party}
                        </span>
                        <span className="site-ink-secondary mt-0.5 block break-words text-sm">
                          {presidential ? party.party : `Led by ${party.name}`}
                        </span>
                        {!!scope?.length && (
                          <span className="site-muted mt-0.5 block text-xs">
                            Contests {scope.join(' and ')} only
                          </span>
                        )}
                        {candidate?.poll_percentage !== undefined && (
                          <span className="site-muted site-tabular mt-1 block text-xs font-medium">Opening estimate {Math.round(candidate.poll_percentage * 0.8)}–{Math.min(100, Math.round(candidate.poll_percentage * 1.2))}%</span>
                        )}
                      </span>
                    </label>
                    {candidate && (
                      <div className="mb-1.5 px-3.5">
                        <div className="party-ideology-chip inline-flex max-w-full rounded-md px-2 py-0.5">
                          {getIdeologyProfile(candidate.vals, 'inline', tone)}
                        </div>
                      </div>
                    )}
                    <div className="flex gap-1 border-t border-[var(--site-border)] px-2.5 py-1.5">
                      <button type="button" aria-label={`Edit ${party.party}`} onClick={() => onEdit(party)} className="site-btn-ghost min-h-8 px-2.5 text-sm">Edit</button>
                      <button type="button" aria-label={`Remove ${party.party}`} onClick={() => onRemove(party)} disabled={parties.length <= 1} className="site-btn-ghost min-h-8 px-2.5 text-sm">Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>
          )}
        </section>

        <div className="sticky bottom-0 z-10 mt-6 flex flex-col gap-2.5 rounded-b-xl border-t border-[var(--site-border-strong)] bg-[var(--site-surface)] px-4 py-3 shadow-[0_-6px_20px_-14px_rgba(28,32,37,0.2)] sm:flex-row sm:items-center sm:justify-between">
          <p className="site-ink-secondary text-sm">
            {selected ? (
              presidential
                ? <>You’ll stand as <strong className="text-[var(--site-ink)]">{selected.name}</strong>.</>
                : <>You’ll lead <strong className="text-[var(--site-ink)]">{selected.party}</strong>.</>
            ) : (presidential ? 'Select a candidate to start.' : 'Select a party to start.')}
          </p>
          <button type="button" className="site-btn-primary" disabled={!selected || Boolean(activeTool)} onClick={onStart}>
            {selected ? `Start campaign as ${presidential ? selected.name : selected.party}` : 'Start campaign'}
          </button>
        </div>
      </section>
    </div>
  );
}
