import { useState, type ReactNode, type Ref } from 'react';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import type { RosterMode, SetupParty } from '@/lib/setupParties';
import type { Candidate, CampaignType } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { electionModeLabel, sanitizePartyScope } from '@/lib/districts';
import { countryDisplayName } from '@/lib/countryMetadata';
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
  busy?: boolean;
}

export default function PlayerSelection({
  country, totalPolls, electoralMode, campaignType = 'parliamentary', mode, hasCountryRoster, parties, candidates, selectedId, onChoose, onUseCountry, onMix, onCreate,
  onEdit, onRemove, onReviewMergers, onBack, onStart, headingRef, activeTool, message, busy = false,
}: Props) {
  const [search, setSearch] = useState('');
  const { theme } = useTheme();
  const tone = theme === 'dark' ? 'dark' : 'paper';
  const selected = parties.find(party => party.draftId === selectedId);
  const query = search.trim().toLowerCase();
  const showSearch = parties.length > 10;
  const presidential = campaignType === 'presidential';
  const displayCountry = countryDisplayName(country);
  const formatScopeList = (places: string[]) => (
    places.length <= 2
      ? places.join(' and ')
      : `${places.slice(0, -1).join(', ')} and ${places.at(-1)}`
  );

  const visibleParties = parties
    .map((party, index) => ({
      party,
      candidate: candidates[index],
      scope: sanitizePartyScope(party.scope, country, campaignType, electoralMode),
    }))
    .filter(({ party }) => !showSearch || `${party.party} ${party.name}`.toLowerCase().includes(query));

  return (
    <div className="site-home setup-home py-7 sm:py-11" aria-busy={busy ? 'true' : undefined}>
      <div className="setup-topbar">
        <button type="button" className="site-btn-secondary text-sm" disabled={busy} onClick={onBack}>← Election settings</button>
        <ol className="setup-steps" aria-label="Setup progress">
          <li className="is-done">Country</li>
          <li className="is-done">Election</li>
          <li className="is-current" aria-current="step">{presidential ? 'Candidate' : 'Party'}</li>
        </ol>
      </div>

      <section aria-labelledby="choose-party-heading" className="site-card p-5 sm:p-7">
        <div className="setup-stage-head">
          <div className="min-w-0">
            <div className="setup-meta-chips">
              <span className="setup-meta-chip">{displayCountry}</span>
              <span className="setup-meta-chip">{totalPolls} weeks</span>
              <span className="setup-meta-chip">
                {presidential ? 'Presidential' : electionModeLabel(country, electoralMode)}
              </span>
            </div>
            <h1 ref={headingRef} tabIndex={-1} id="choose-party-heading" className="site-display mt-2 text-3xl focus:outline-none sm:text-4xl">
              {presidential ? 'Choose your candidate' : 'Choose a party'}
            </h1>
          </div>

          <div role="group" aria-label="Which parties should run?" className="setup-segmented">
            <button
              type="button"
              disabled={busy || !hasCountryRoster} aria-pressed={mode === 'country'} onClick={onUseCountry}
            >
              Country parties
            </button>
            <button
              type="button"
              disabled={busy} aria-pressed={mode === 'mix'} onClick={onMix}
            >
              Parties from other countries
            </button>
          </div>
        </div>

        {!hasCountryRoster && (
          <p className="site-notice-amber mt-4 p-3 text-sm">
            No preset roster for {displayCountry}. Mix rosters or create a party.
          </p>
        )}

        <div className="setup-toolbar">
          <button type="button" className="site-btn-secondary" disabled={busy} onClick={onCreate}>Create your own party</button>
          {parties.length > 1 && (
            <button type="button" className="site-btn-secondary text-sm" disabled={busy} onClick={onReviewMergers}>Suggested mergers</button>
          )}
        </div>
        {activeTool && <div className="mt-4">{activeTool}</div>}
        <div role="status" className={message ? 'site-accent-text mt-3 text-sm font-medium' : 'sr-only'}>{message}</div>

        <section aria-labelledby="roster-heading" className="mt-5">
          <div className="setup-roster-head">
            <h2 id="roster-heading" className="setup-roster-title">Parties running</h2>
            <span className="setup-roster-count">{parties.length} {parties.length === 1 ? 'party' : 'parties'}</span>
          </div>
          {showSearch && (
            <input
              type="search" aria-label="Search parties running" value={search} onChange={event => setSearch(event.target.value)}
              placeholder="Search parties running" className="site-input setup-roster-search"
            />
          )}
          {parties.length === 0 ? (
            <p className="setup-empty">
              No parties yet. Choose <strong>Parties from other countries</strong> or create one.
            </p>
          ) : visibleParties.length === 0 ? (
            <p role="status" className="site-muted mt-3 text-sm">No parties match that search.</p>
          ) : (
            <fieldset className="mt-3 min-w-0">
              <legend className="sr-only">{presidential ? 'Candidate' : 'Party to lead'}</legend>
              <div className="setup-party-grid">
                {visibleParties.map(({ party, candidate, scope }) => (
                  <div
                    key={party.draftId}
                    className="site-choice-card setup-party-card"
                  >
                    <label className="setup-party-select">
                      <input
                        type="radio" name="player-party" checked={selectedId === party.draftId} disabled={busy} onChange={() => onChoose(party.draftId)}
                        className="sr-only"
                      />
                      <span className="setup-party-copy">
                        <span className="setup-party-name">
                          <span aria-hidden="true" className="setup-party-dot" style={{ backgroundColor: party.colour }} />
                          {presidential ? party.name : party.party}
                        </span>
                        <span className="setup-party-leader">
                          {presidential ? party.party : `Led by ${party.name}`}
                        </span>
                        {!!scope?.length && (
                          <span className="setup-party-note">
                            Contests {formatScopeList(scope)} only
                          </span>
                        )}
                        {candidate?.poll_percentage !== undefined && (
                          <span className="setup-party-estimate">Opening estimate {Math.round(candidate.poll_percentage * 0.8)}–{Math.min(100, Math.round(candidate.poll_percentage * 1.2))}%</span>
                        )}
                        {candidate && (
                          <span className="setup-party-ideology">
                            <span className="party-ideology-chip">
                              {getIdeologyProfile(candidate.vals, 'inline', tone)}
                            </span>
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" className="setup-party-radio" />
                    </label>
                    <div className="setup-party-actions">
                      <button type="button" aria-label={`Edit ${party.party}`} disabled={busy} onClick={() => onEdit(party)} className="setup-card-action">Edit</button>
                      <button type="button" aria-label={`Remove ${party.party}`} onClick={() => onRemove(party)} disabled={busy || parties.length <= 1} className="setup-card-action">Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>
          )}
        </section>

        {!activeTool && <div className="setup-action-bar">
          <button type="button" className="site-btn-primary" disabled={busy || !selected} onClick={onStart}>
            {busy ? 'Starting…' : selected ? `Start campaign as ${presidential ? selected.name : selected.party}` : presidential ? 'Select a candidate to start' : 'Select a party to start'}
          </button>
        </div>}
      </section>
    </div>
  );
}
