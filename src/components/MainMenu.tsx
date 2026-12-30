import { useEffect, useMemo, useRef, useState, type ChangeEvent, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { getActivity, analyticsBlockedByDnt, analyticsOptedOut, isAnalyticsConfigured, setAnalyticsOptedOut } from '@/lib/analytics';
import { matchesCountrySearch, normalizeCountrySearch } from '@/lib/countrySearch';
import { getCountryOrderSeed, orderCountryEntries } from '@/lib/countryOrder';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { importSaveGame, type LoadedSave } from '@/lib/saveManager';
import { CAMPAIGN_SAVED, deleteCampaign, listCampaigns, type CampaignSummary } from '@/lib/campaignSaves';
import { campaignSummaryLabel } from '@/lib/campaignSummary';
import { countryCardTags, countryDisplayName } from '@/lib/countryMetadata';
import type { CampaignType, Country } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { useCountryMap } from '@/hooks/useCountryMap';
import { loadCountryMap, availableElectionModes, electionModeLabel, getCountryDistrictsForMode, modeSummary } from '@/lib/districts';
import {
  presidentialCampaignSummary,
  supportsPresidentialCampaign,
} from '@/lib/presidentialElection';
import { unitWordsForCountry } from '@/lib/resultsAtlas';
import DistrictMap from '@/components/DistrictMap';
import AllSavesDialog from '@/components/AllSavesDialog';
import CountryEmblem from '@/components/CountryEmblem';
import HeroFranceMap from '@/components/HeroFranceMap';

interface Props {
  setupStep: 'country' | 'configure';
  onBackToCountries: () => void;
  countries: Record<string, Country> | null;
  countryEntries: [string, Country][];
  countriesError: string | null;
  retryCountries: () => void;
  partyCatalogReady: boolean;
  partyCatalogError: string | null;
  retryPartyCatalog: () => void;
  selectedCountry: string;
  onSelectCountry: (country: string) => void;
  electoralMode: ElectionMode;
  onSelectElectoralMode: (mode: ElectionMode) => void;
  campaignType: CampaignType;
  onSelectCampaignType: (type: CampaignType) => void;
  totalPolls: number;
  onChangeLength: (length: number) => void;
  onContinue: () => void | Promise<void>;
  onLoad: (save: LoadedSave) => void | Promise<void>;
  onResume: (id: string) => Promise<boolean>;
  headingRef: Ref<HTMLHeadingElement>;
  busy?: boolean;
}

export default function MainMenu({
  setupStep, onBackToCountries,
  countries, countryEntries, countriesError, retryCountries, partyCatalogReady, partyCatalogError, retryPartyCatalog,
  selectedCountry, onSelectCountry, electoralMode, onSelectElectoralMode, campaignType, onSelectCampaignType, totalPolls, onChangeLength, onContinue, onLoad, onResume, headingRef, busy = false,
}: Props) {
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [readingSave, setReadingSave] = useState(false);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [allSavesOpen, setAllSavesOpen] = useState(false);
  const loading = busy || readingSave || resumingId !== null || deletingId !== null;
  const [weeklyElections, setWeeklyElections] = useState<number>();
  const [countryPopularity, setCountryPopularity] = useState<Record<string, number>>();
  const [orderSeed] = useState(() => getCountryOrderSeed());
  useEffect(() => {
    const controller = new AbortController();
    void getActivity(controller.signal).then(activity => {
      if (controller.signal.aborted || !activity) return;
      if (activity.elections !== undefined) setWeeklyElections(activity.elections);
      if (activity.countries) setCountryPopularity(activity.countries);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  const [analyticsOff, setAnalyticsOff] = useState(analyticsOptedOut);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    function refreshCampaigns() {
      void listCampaigns().then(saves => {
        if (active) setCampaigns(saves);
      }).catch(() => {
        // The file import remains available when this browser blocks storage.
      });
    }
    refreshCampaigns();
    window.addEventListener(CAMPAIGN_SAVED, refreshCampaigns);
    window.addEventListener('focus', refreshCampaigns);
    return () => {
      active = false;
      window.removeEventListener(CAMPAIGN_SAVED, refreshCampaigns);
      window.removeEventListener('focus', refreshCampaigns);
    };
  }, []);

  const orderedCountries = useMemo(
    () => orderCountryEntries(countryEntries, countryPopularity, orderSeed),
    [countryEntries, countryPopularity, orderSeed],
  );
  const filteredCountries = useMemo(() => {
    const query = normalizeCountrySearch(search);
    if (!query) return orderedCountries;
    return orderedCountries.filter(([key, country]) => matchesCountrySearch(key, country.hos, query));
  }, [orderedCountries, search]);
  const map = useCountryMap(selectedCountry);
  const country = countries?.[selectedCountry];
  const availableModes = availableElectionModes(selectedCountry);
  const activeMode = availableModes.includes(electoralMode) ? electoralMode : availableModes[0] ?? 'national-pr';
  const presidentialAvailable = supportsPresidentialCampaign(selectedCountry);
  const presidential = presidentialAvailable && campaignType === 'presidential';
  const mapMode = presidential ? undefined : (activeMode === 'national-pr' ? undefined : activeMode);
  const districts = getCountryDistrictsForMode(selectedCountry, mapMode);
  const districtUnit = unitWordsForCountry(selectedCountry, presidential ? 'national-pr' : activeMode).district;
  const showMapPreview = Boolean(
    districts && (
      presidential
      || activeMode !== 'national-pr'
      || (districts.modes?.length === 1 && districts.modes[0] === 'national-pr')
    ),
  );
  const showConfigure = setupStep === 'configure' && Boolean(country);
  const latest = campaigns[0];
  const emptyMessage = search.trim() ? 'No countries match that search.' : 'No countries available.';
  const searchStatus = `${filteredCountries.length} ${filteredCountries.length === 1 ? 'country' : 'countries'}`;

  async function resumeCampaign(id: string) {
    setResumingId(id);
    setLoadError(null);
    try {
      if (await onResume(id)) {
        setAllSavesOpen(false);
        return;
      }
      setLoadError('This campaign could not be resumed. Try another saved campaign or import a save file.');
    } catch {
      setLoadError('Could not read this campaign from browser storage. You can still import a save file.');
    } finally {
      setResumingId(null);
    }
  }

  async function removeCampaign(campaign: CampaignSummary) {
    setDeletingId(campaign.id);
    setLoadError(null);
    try {
      await deleteCampaign(campaign.id);
      setCampaigns(saves => saves.filter(save => save.id !== campaign.id));
    } catch {
      setLoadError('Could not delete this campaign. Try again.');
    } finally {
      setDeletingId(null);
    }
  }

  async function loadSave(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setReadingSave(true);
    setLoadError(null);
    try {
      const saved = importSaveGame(await file.text());
      if (saved) {
        await loadCountryMap(saved.gameState.country);
        await onLoad(saved);
      }
      else setLoadError('That file is not a valid Political Playground save.');
    } catch {
      setLoadError('Could not read that save file.');
    } finally {
      setReadingSave(false);
    }
  }

  if (showConfigure && country) {
    const displayName = countryDisplayName(selectedCountry);
    const hasMapColumn = showMapPreview || map.failed;
    return (
      <div className="site-home setup-home py-7 sm:py-11">
        <div className="setup-configure-shell">
          <div className="setup-topbar">
            <button
              type="button"
              className="site-btn-secondary text-sm"
              disabled={loading}
              onClick={onBackToCountries}
            >
              ← Change country
            </button>
            <ol className="setup-steps" aria-label="Setup progress">
              <li className="is-done">Country</li>
              <li className="is-current" aria-current="step">Election</li>
              <li>{presidential ? 'Candidate' : 'Party'}</li>
            </ol>
          </div>

          <section
            id="campaign-config"
            aria-labelledby="configure-election-heading"
            className="site-card setup-configure-card p-5 sm:p-7"
          >
            <header className="setup-configure-head">
              <div className="setup-configure-identity">
                <CountryEmblem country={selectedCountry} className="setup-configure-emblem" />
                <div className="min-w-0">
                  <p className="setup-eyebrow">Step 2 of 3 · Configure election</p>
                  <h1
                    ref={headingRef}
                    tabIndex={-1}
                    id="configure-election-heading"
                    className="site-display setup-configure-title focus:outline-none"
                  >
                    {displayName}
                  </h1>
                  <p className="setup-configure-facts">
                    <span>{country.hos}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getHeadOfGovernmentTitle(country)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="site-tabular">{(country.pop * country.scale).toLocaleString()} voters</span>
                  </p>
                </div>
              </div>
              <Link to="/methodology" className="setup-config-link shrink-0">
                Methodology
              </Link>
            </header>

            <div className={`setup-configure-body${hasMapColumn ? ' has-map' : ''}`}>
              <div className="setup-configure-main">
                {presidentialAvailable && (
                  <div className="setup-configure-group">
                    <div className="setup-config-label-row">
                      <h2 className="setup-config-label">Election type</h2>
                    </div>
                    <fieldset className="setup-type-grid">
                      <legend className="sr-only">Election type</legend>
                      <label className="relative block cursor-pointer">
                        <input
                          type="radio"
                          name="campaign-type"
                          value="parliamentary"
                          checked={!presidential}
                          onChange={() => onSelectCampaignType('parliamentary')}
                          className="peer sr-only"
                        />
                        <span className="site-choice-card setup-type-card">
                          <span className="setup-choice-head">
                            <span className="setup-type-card-title">Parliamentary election</span>
                            <span aria-hidden="true" className="setup-choice-radio" />
                          </span>
                          <span className="setup-type-card-desc">
                            {electionModeLabel(selectedCountry, activeMode)} · {modeSummary(selectedCountry, activeMode)}
                          </span>
                        </span>
                      </label>
                      <label className="relative block cursor-pointer">
                        <input
                          type="radio"
                          name="campaign-type"
                          value="presidential"
                          checked={presidential}
                          onChange={() => onSelectCampaignType('presidential')}
                          className="peer sr-only"
                        />
                        <span className="site-choice-card setup-type-card">
                          <span className="setup-choice-head">
                            <span className="setup-type-card-title">Presidential election</span>
                            <span aria-hidden="true" className="setup-choice-radio" />
                          </span>
                          <span className="setup-type-card-desc">{presidentialCampaignSummary(selectedCountry)}</span>
                        </span>
                      </label>
                    </fieldset>
                  </div>
                )}

                {!presidential && (
                  <div className="setup-configure-group">
                    <div className="setup-config-label-row">
                      <h2 className="setup-config-label">Electoral system</h2>
                    </div>
                    {availableModes.length > 1 ? (
                      <fieldset className="setup-mode-grid">
                        <legend className="sr-only">Electoral system</legend>
                        {availableModes.map(mode => (
                          <label key={mode} className="relative block cursor-pointer">
                            <input
                              type="radio"
                              name="electoral-mode"
                              value={mode}
                              checked={activeMode === mode}
                              onChange={() => onSelectElectoralMode(mode)}
                              className="peer sr-only"
                            />
                            <span className="site-choice-card setup-mode-card">
                              <span className="setup-choice-head">
                                <span className="setup-option-card-title">{electionModeLabel(selectedCountry, mode)}</span>
                                <span aria-hidden="true" className="setup-choice-radio" />
                              </span>
                              <span className="setup-option-card-desc">{modeSummary(selectedCountry, mode)}</span>
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    ) : (
                      <div className="setup-mode-single">
                        <p className="setup-option-card-title">{electionModeLabel(selectedCountry, activeMode)}</p>
                        <p className="setup-option-card-desc">{modeSummary(selectedCountry, activeMode)}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="setup-configure-group">
                  <details className="setup-disclosure">
                    <summary>
                      Campaign options <span className="site-muted site-tabular ml-1 font-normal">· {totalPolls} {totalPolls === 1 ? 'week' : 'weeks'}</span>
                    </summary>
                    <div className="setup-disclosure-body">
                      <label htmlFor="campaign-length" className="block text-sm">Campaign length in weeks</label>
                      <div className="setup-range-row mt-1">
                        <span className="site-muted">4</span>
                        <span className="setup-range-value">{totalPolls} {totalPolls === 1 ? 'week' : 'weeks'}</span>
                        <span className="site-muted">104</span>
                      </div>
                      <input
                        id="campaign-length"
                        type="range"
                        min={4}
                        max={104}
                        value={totalPolls}
                        onChange={event => onChangeLength(Number(event.target.value))}
                        className="setup-range"
                      />
                    </div>
                  </details>
                </div>

                {!partyCatalogReady && !partyCatalogError && (
                  <p role="status" className="site-muted text-sm">Loading party rosters…</p>
                )}
                {partyCatalogError && (
                  <div className="site-notice-danger flex flex-wrap items-center gap-3 p-3">
                    <p role="alert" className="text-sm font-medium">{partyCatalogError}</p>
                    <button type="button" onClick={retryPartyCatalog} className="site-btn-secondary text-sm">Retry party rosters</button>
                  </div>
                )}
              </div>

              {hasMapColumn && (
                <div className="setup-configure-map">
                  {map.failed && (
                    <p role="alert" className="site-notice-danger p-3 text-sm">
                      Could not load this map.{' '}
                      <button type="button" className="site-btn-secondary text-sm" onClick={map.retry}>Retry</button>
                    </p>
                  )}
                  {!map.ready && !map.failed && <p role="status" className="site-muted text-sm">Preparing map…</p>}
                  {map.ready && districts && showMapPreview && (
                    <div className="setup-map-frame">
                      <DistrictMap
                        districts={districts}
                        title={`${selectedCountry} ${districtUnit.label.toLowerCase()} preview`}
                        compact
                        showNote={false}
                        details={Object.fromEntries(districts.districts.map(district => [district.id,
                          `${district.kind ? `${district.kind} · ` : ''}top blocs: ${Object.entries(district.blocs).sort((a, b) => b[1] - a[1]).slice(0, 2)
                            .map(([id, share]) => `${id.replaceAll('_', ' ')} ${(share * 100).toFixed(0)}%`).join(', ')}`]))}
                      />
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        <Link to="/credits" className="setup-config-link">Map sources</Link>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="setup-configure-actions">
              <button
                type="button"
                className="site-btn-primary"
                disabled={!country || !map.ready || !partyCatalogReady || loading}
                onClick={() => void onContinue()}
              >
                <span>{presidential ? 'Choose a candidate' : 'Choose a party'}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="site-home setup-home py-7 sm:py-11">
      <header className="site-masthead-rule site-home-hero mb-5 pb-5 sm:mb-6 sm:pb-6">
        <div className="site-home-hero-copy">
          <h1 className="site-display-editorial site-home-hero-lede">
            Pick a country. Do better than its government.
          </h1>
          {weeklyElections !== undefined && (
            <p className="site-muted site-tabular mt-2 text-sm">
              {weeklyElections.toLocaleString()} {weeklyElections === 1 ? 'election' : 'elections'} played in the last 7 days
            </p>
          )}
        </div>
        <HeroFranceMap />
      </header>

      <section aria-label="Saved campaigns" className="site-recent-strip mb-5">
        <div className="site-recent-strip-main">
          {latest ? (
            <div className="min-w-0">
              <p className="site-eyebrow">Recent campaign</p>
              <p className="site-recent-strip-summary">{campaignSummaryLabel(latest)}</p>
            </div>
          ) : (
            <p className="site-muted text-sm">No saved campaigns in this browser.</p>
          )}
        </div>
        <div className="site-recent-strip-actions">
          <input ref={fileInput} type="file" accept=".json" hidden onChange={event => void loadSave(event)} />
          {latest && (
            <button
              type="button"
              className="site-btn-primary site-recent-continue"
              disabled={loading}
              onClick={() => void resumeCampaign(latest.id)}
            >
              {resumingId === latest.id ? 'Resuming…' : 'Continue'}
            </button>
          )}
          {campaigns.length > 0 && (
            <button
              type="button"
              className="site-btn-secondary site-recent-btn"
              disabled={loading}
              aria-haspopup="dialog"
              onClick={() => setAllSavesOpen(true)}
            >
              All saves <span className="site-tabular site-muted">({campaigns.length})</span>
            </button>
          )}
          <button
            type="button"
            className="site-btn-secondary site-recent-btn"
            disabled={loading}
            title="Import a save file"
            onClick={() => fileInput.current?.click()}
          >
            {readingSave ? 'Reading…' : 'Import'}
          </button>
        </div>
      </section>
      {loadError && <p role="alert" className="site-notice-danger mb-4 p-3 text-sm font-medium">{loadError}</p>}

      <section aria-labelledby="country-heading" className="site-card p-5 sm:p-6">
        <div className="setup-section-head">
          <div className="min-w-0">
            <p className="setup-eyebrow">Step 1 of 3</p>
            <h2 ref={headingRef} tabIndex={-1} id="country-heading" className="site-display setup-section-title text-2xl focus:outline-none">
              {latest ? 'New campaign' : 'Choose a country'}
            </h2>
          </div>
          <div className="setup-search">
            <label htmlFor="country-search" className="sr-only">Search countries or leaders</label>
            <input
              id="country-search"
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search countries or leaders"
              autoComplete="off"
              className="site-input"
            />
            {search && (
              <button type="button" className="setup-search-clear" aria-label="Clear search" onClick={() => setSearch('')}>
                ×
              </button>
            )}
            <p className="setup-search-status" aria-live="polite">{searchStatus}</p>
          </div>
        </div>

        {!countries && !countriesError && <p role="status" className="site-muted mt-4 text-sm">Loading countries…</p>}
        {countriesError && (
          <div className="site-notice-danger mt-4 flex flex-wrap items-center gap-3 p-3">
            <p role="alert" className="text-sm font-medium">{countriesError}</p>
            <button type="button" onClick={retryCountries} className="site-btn-secondary text-sm">Retry countries</button>
          </div>
        )}
        {countries && filteredCountries.length === 0 && (
          <p role="status" className="site-muted mt-4 text-sm">{emptyMessage}</p>
        )}

        {filteredCountries.length > 0 && (
          <div className="setup-country-grid" role="list" aria-label="Countries">
            {filteredCountries.map(([key, data]) => {
              const tags = countryCardTags(key);
              const isSelected = selectedCountry === key;
              return (
                <div key={key} role="listitem" className="min-w-0">
                  <button
                    type="button"
                    className={`site-choice-card country-card${isSelected ? ' site-choice-card-selected' : ''}`}
                    disabled={loading}
                    onClick={() => onSelectCountry(key)}
                  >
                    <span className="country-card-head">
                      <CountryEmblem country={key} className="country-card-emblem" />
                      <span className="country-card-copy">
                        <span className="country-card-name">{countryDisplayName(key)}</span>
                        <span className="country-card-leader">{data.hos}</span>
                      </span>
                    </span>
                    <span className="country-card-tags">
                      <span className="country-tag" title={tags.systemTitle}>{tags.system}</span>
                      {tags.presidential && (
                        <span className="country-tag is-presidential" title={tags.presidentialTitle}>Presidential</span>
                      )}
                      {tags.hasMap && (
                        <span className="country-tag is-map" title={`${tags.districtCount} mapped districts`}>Map</span>
                      )}
                      {tags.category !== 'modern' && (
                        <span className={`country-tag is-${tags.category}`}>
                          {tags.category === 'historical' ? 'Historical' : 'Fictional'}
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="site-muted mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
        <a href="https://indigo.spot/politicalplayground" target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--site-ink)]">About the game</a>
        {isAnalyticsConfigured() && (
          <span className="basis-full text-center">Gameplay analytics can include custom party names.</span>
        )}
        {isAnalyticsConfigured() && (analyticsBlockedByDnt() ? (
          <span>Anonymous analytics blocked by Do Not Track</span>
        ) : (
          <button type="button" className="underline hover:text-[var(--site-ink)]" onClick={() => {
            setAnalyticsOptedOut(!analyticsOff);
            setAnalyticsOff(!analyticsOff);
          }}>
            {analyticsOff ? 'Enable anonymous analytics' : 'Disable anonymous analytics'}
          </button>
        ))}
      </div>

      {allSavesOpen && (
        <AllSavesDialog
          campaigns={campaigns}
          busy={loading}
          resumingId={resumingId}
          deletingId={deletingId}
          error={loadError}
          onResume={resumeCampaign}
          onDelete={removeCampaign}
          onClose={() => setAllSavesOpen(false)}
        />
      )}
    </div>
  );
}
