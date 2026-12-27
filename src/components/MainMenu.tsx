import { useEffect, useMemo, useRef, useState, type ChangeEvent, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { getActivity, analyticsBlockedByDnt, analyticsOptedOut, isAnalyticsConfigured, setAnalyticsOptedOut } from '@/lib/analytics';
import { matchesCountrySearch, normalizeCountrySearch } from '@/lib/countrySearch';
import { getCountryOrderSeed, orderCountryEntries } from '@/lib/countryOrder';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { importSaveGame, type LoadedSave } from '@/lib/saveManager';
import { CAMPAIGN_SAVED, deleteCampaign, listCampaigns, type CampaignSummary } from '@/lib/campaignSaves';
import { campaignSummaryLabel } from '@/lib/campaignSummary';
import { COUNTRY_CATEGORIES, matchesCountryCategory, type CountryCategoryFilter } from '@/lib/countryCategories';
import { countryCardTags, countryDisplayName } from '@/lib/countryMetadata';
import type { CampaignType, Country } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { availableElectionModes, electionModeLabel, getCountryDistricts, modeSummary } from '@/lib/districts';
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
  countries, countryEntries, countriesError, retryCountries, partyCatalogReady, partyCatalogError, retryPartyCatalog,
  selectedCountry, onSelectCountry, electoralMode, onSelectElectoralMode, campaignType, onSelectCampaignType, totalPolls, onChangeLength, onContinue, onLoad, onResume, headingRef, busy = false,
}: Props) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CountryCategoryFilter>('all');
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
  const categoryCounts = useMemo(() => {
    const counts: Record<CountryCategoryFilter, number> = { all: orderedCountries.length, modern: 0, historical: 0, fictional: 0 };
    for (const [key] of orderedCountries) {
      for (const category of COUNTRY_CATEGORIES) {
        if (category.id !== 'all' && matchesCountryCategory(key, category.id)) counts[category.id] += 1;
      }
    }
    return counts;
  }, [orderedCountries]);
  const filteredCountries = useMemo(() => {
    const query = normalizeCountrySearch(search);
    return orderedCountries.filter(([key, country]) =>
      matchesCountryCategory(key, categoryFilter)
      && (!query || matchesCountrySearch(key, country.hos, query))
    );
  }, [orderedCountries, search, categoryFilter]);
  const country = countries?.[selectedCountry];
  const availableModes = availableElectionModes(selectedCountry);
  const districts = getCountryDistricts(selectedCountry);
  const districtUnit = unitWordsForCountry(selectedCountry).district;
  const activeMode = availableModes.includes(electoralMode) ? electoralMode : availableModes[0] ?? 'national-pr';
  const presidentialAvailable = supportsPresidentialCampaign(selectedCountry);
  const presidential = presidentialAvailable && campaignType === 'presidential';
  const latest = campaigns[0];
  const activeCategory = COUNTRY_CATEGORIES.find(category => category.id === categoryFilter);
  const emptyMessage = search.trim()
    ? categoryFilter === 'all'
      ? 'No countries match that search.'
      : `No ${activeCategory?.label.toLowerCase()} countries match that search.`
    : 'No countries in this category yet.';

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
      if (saved) await onLoad(saved);
      else setLoadError('That file is not a valid Political Playground save.');
    } catch {
      setLoadError('Could not read that save file.');
    } finally {
      setReadingSave(false);
    }
  }

  return (
    <div className="site-home py-7 sm:py-11">
      <header className="site-masthead-rule site-home-hero mb-6 pb-6 sm:mb-7">
        <div className="site-home-hero-copy">
          <p className="site-eyebrow mb-2">7-Axis Election Simulator</p>
          <h1 className="site-display-editorial site-home-title">
            The Political Playground
          </h1>
          <p className="site-home-hero-lede">
            Pick your favourite country. Can you do a better job than the government?
          </p>
          {weeklyElections !== undefined && (
            <p className="site-muted site-tabular mt-2.5 text-sm">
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
            <p className="site-muted text-sm">No saved campaigns in this browser yet.</p>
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

      <section aria-labelledby="country-heading" className="site-card p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 ref={headingRef} tabIndex={-1} id="country-heading" className="site-display text-2xl focus:outline-none">
            {latest ? 'New campaign' : 'Choose a country'}
          </h2>
          <span className="site-badge site-tabular">Step 1 of 2</span>
        </div>

        <div className="site-filter-tabs" role="group" aria-label="Country categories">
          {COUNTRY_CATEGORIES.map(category => (
            <button
              key={category.id}
              type="button"
              className="site-filter-tab"
              aria-pressed={categoryFilter === category.id}
              title={category.description}
              onClick={() => setCategoryFilter(category.id)}
            >
              {category.label}
              {countries && <span className="site-filter-count site-tabular">{categoryCounts[category.id]}</span>}
            </button>
          ))}
        </div>

        <label htmlFor="country-search" className="sr-only">Search countries or leaders</label>
        <input
          id="country-search"
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search countries or leaders"
          className="site-input mt-3"
        />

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
          <fieldset className="mt-4 min-w-0">
            <legend className="sr-only">Countries</legend>
            <div className="country-grid">
              {filteredCountries.map(([key, data]) => {
                const tags = countryCardTags(key);
                return (
                  <label key={key} className="relative block cursor-pointer">
                    <input
                      type="radio" name="campaign-country" value={key} checked={selectedCountry === key}
                      onChange={() => onSelectCountry(key)} className="peer sr-only"
                    />
                    <span className="site-choice-card country-card">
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
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {country && (
          <div className="mt-5 border-t border-[var(--site-border)] pt-4">
            {presidentialAvailable && (
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">What are you electing?</h3>
                  <Link to="/methodology" className="site-muted text-xs underline hover:text-[var(--site-ink)]">
                    Electoral systems &amp; methodology
                  </Link>
                </div>
                <fieldset className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">Campaign type</legend>
                  <label className="relative block cursor-pointer">
                    <input type="radio" name="campaign-type" value="parliamentary" checked={!presidential}
                      onChange={() => onSelectCampaignType('parliamentary')} className="peer sr-only" />
                    <span className="site-choice-card min-h-12 justify-center px-3.5 py-2.5 text-sm">
                      <span className="block font-semibold">Parliamentary election</span>
                    </span>
                  </label>
                  <label className="relative block cursor-pointer">
                    <input type="radio" name="campaign-type" value="presidential" checked={presidential}
                      onChange={() => onSelectCampaignType('presidential')} className="peer sr-only" />
                    <span className="site-choice-card min-h-12 justify-center px-3.5 py-2.5 text-sm">
                      <span className="block font-semibold">Presidential election</span>
                      <span className="site-muted mt-0.5 block text-xs leading-snug">{presidentialCampaignSummary(selectedCountry)}</span>
                    </span>
                  </label>
                </fieldset>
              </div>
            )}

            {!presidential && (
              <div className={presidentialAvailable ? 'mt-4 border-t border-[var(--site-border)] pt-4' : undefined}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">How is the election decided?</h3>
                  {!presidentialAvailable && (
                    <Link to="/methodology" className="site-muted text-xs underline hover:text-[var(--site-ink)]">
                      Electoral systems &amp; methodology
                    </Link>
                  )}
                </div>
                <fieldset className={`mt-2.5 grid gap-2 ${availableModes.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                  <legend className="sr-only">Electoral system</legend>
                  {availableModes.map(mode => (
                    <label key={mode} className="relative block cursor-pointer">
                      <input type="radio" name="electoral-mode" value={mode} checked={activeMode === mode}
                        onChange={() => onSelectElectoralMode(mode)} className="peer sr-only" />
                      <span className="site-choice-card h-full px-3.5 py-2.5 text-sm">
                        <span className="block font-semibold">{electionModeLabel(selectedCountry, mode)}</span>
                        <span className="site-muted mt-0.5 block text-xs leading-snug">{modeSummary(selectedCountry, mode)}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                {districts && activeMode !== 'national-pr' && (
                  <div className="site-card-muted mt-3 p-3">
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
                      <Link to="/credits" className="site-muted underline hover:text-[var(--site-ink)]">Map sources &amp; notes</Link>
                      <Link to="/methodology" className="site-muted underline hover:text-[var(--site-ink)]">How this system works</Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mt-5 border-t border-[var(--site-border)] pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="site-ink-secondary text-sm">
              {country ? (
                <><strong className="site-accent-text font-semibold">{countryDisplayName(selectedCountry)}</strong>
                  {' · '}<span className="site-tabular">{(country.pop * country.scale).toLocaleString()} voters</span>
                  {' · '}{getHeadOfGovernmentTitle(country)}</>
              ) : 'Select a country to continue.'}
            </p>
            <button
              type="button" className="site-btn-primary shrink-0 sm:min-w-44"
              disabled={!country || !partyCatalogReady || loading} onClick={() => void onContinue()}
            >
              Choose a party
            </button>
          </div>
          <details className="site-ink-secondary mt-2 text-sm">
            <summary className="w-fit cursor-pointer rounded py-2 font-medium focus-visible:outline-2 focus-visible:outline-[var(--site-focus)]">
              Campaign options <span className="site-muted site-tabular ml-1 font-normal">· {totalPolls} weeks</span>
            </summary>
            <label htmlFor="campaign-length" className="mt-2 block text-sm">Campaign length in weeks</label>
            <input
              id="campaign-length" type="range" min={4} max={104} value={totalPolls}
              onChange={event => onChangeLength(Number(event.target.value))}
              className="mt-2 block w-full max-w-xs accent-[var(--site-accent)]"
            />
          </details>
          {country && !partyCatalogReady && !partyCatalogError && (
            <p role="status" className="site-muted mt-3 text-sm">Loading party rosters…</p>
          )}
          {partyCatalogError && (
            <div className="site-notice-danger mt-3 flex flex-wrap items-center gap-3 p-3">
              <p role="alert" className="text-sm font-medium">{partyCatalogError}</p>
              <button type="button" onClick={retryPartyCatalog} className="site-btn-secondary text-sm">Retry party rosters</button>
            </div>
          )}
        </div>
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
