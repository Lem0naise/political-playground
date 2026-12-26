import { campaignDate } from '@/lib/campaignCalendar';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type Ref } from 'react';
import { getWeeklyElections, analyticsBlockedByDnt, analyticsOptedOut, isAnalyticsConfigured, setAnalyticsOptedOut } from '@/lib/analytics';
import { matchesCountrySearch, normalizeCountrySearch } from '@/lib/countrySearch';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { importSaveGame, type LoadedSave } from '@/lib/saveManager';
import { CAMPAIGN_SAVED, deleteCampaign, listCampaigns, type CampaignSummary } from '@/lib/campaignSaves';
import type { CampaignType, Country } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import { availableElectionModes, electionModeDescription, electionModeLabel, getCountryDistricts, isCompensatoryPrMode, isNationalListMode, modeSummary } from '@/lib/districts';
import {
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  supportsPresidentialCampaign,
} from '@/lib/presidentialElection';
import { unitWordsForCountry } from '@/lib/resultsAtlas';
import DistrictMap from '@/components/DistrictMap';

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
  onContinue: () => void;
  onLoad: (save: LoadedSave) => void;
  onResume: (id: string) => Promise<boolean>;
  headingRef: Ref<HTMLHeadingElement>;
}

export default function MainMenu({
  countries, countryEntries, countriesError, retryCountries, partyCatalogReady, partyCatalogError, retryPartyCatalog,
  selectedCountry, onSelectCountry, electoralMode, onSelectElectoralMode, campaignType, onSelectCampaignType, totalPolls, onChangeLength, onContinue, onLoad, onResume, headingRef,
}: Props) {
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [readingSave, setReadingSave] = useState(false);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [resuming, setResuming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const loading = readingSave || resuming || deleting;
  const [weeklyElections, setWeeklyElections] = useState<number>();
  useEffect(() => {
    const controller = new AbortController();
    void getWeeklyElections(controller.signal).then(count => {
      if (!controller.signal.aborted) setWeeklyElections(count);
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

  const filteredCountries = useMemo(() => {
    const query = normalizeCountrySearch(search);
    if (!query) return countryEntries;
    return countryEntries.filter(([key, country]) => matchesCountrySearch(key, country.hos, query));
  }, [countryEntries, search]);
  const country = countries?.[selectedCountry];
  const availableModes = availableElectionModes(selectedCountry);
  const districts = getCountryDistricts(selectedCountry);
  const districtUnit = unitWordsForCountry(selectedCountry).district;
  const activeMode = availableModes.includes(electoralMode) ? electoralMode : availableModes[0] ?? 'national-pr';
  const presidentialAvailable = supportsPresidentialCampaign(selectedCountry);
  const presidential = presidentialAvailable && campaignType === 'presidential';
  const [latest, ...olderCampaigns] = campaigns;

  async function resumeCampaign(id: string) {
    setResuming(true);
    setLoadError(null);
    try {
      if (await onResume(id)) return;
      setLoadError('This campaign could not be resumed. Try another saved campaign or import a save file.');
    } catch {
      setLoadError('Could not read this campaign from browser storage. You can still import a save file.');
    } finally {
      setResuming(false);
    }
  }

  function campaignLabel(campaign: CampaignSummary) {
    return [campaign.country, campaign.party, campaign.campaignWeek ? campaignDate(campaign.campaignWeek) : null,
      campaign.week === 0 ? 'New term' : null,
      campaign.phase === 'results' ? 'Election results' : campaign.phase === 'coalition' ? 'Coalition talks' : null]
      .filter(Boolean).join(' · ');
  }

  async function removeCampaign(campaign: CampaignSummary) {
    if (!window.confirm(`Permanently delete this saved campaign?\n\n${campaignLabel(campaign)}`)) return;
    setDeleting(true);
    setLoadError(null);
    try {
      await deleteCampaign(campaign.id);
      setCampaigns(saves => saves.filter(save => save.id !== campaign.id));
    } catch {
      setLoadError('Could not delete this campaign. Try again.');
    } finally {
      setDeleting(false);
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
      if (saved) onLoad(saved);
      else setLoadError('That file is not a valid Political Playground save.');
    } catch {
      setLoadError('Could not read that save file.');
    } finally {
      setReadingSave(false);
    }
  }

  return (
    <div className="site-container py-7 sm:py-11">
      <header className="site-masthead-rule mb-7 pb-6 sm:mb-8">
        <div className="max-w-2xl">
          <p className="site-eyebrow mb-2">7-Axis Election Simulator</p>
          <h1 className="site-display text-3xl leading-[1.08] sm:text-5xl">
            The Political Playground
          </h1>
          <p className="site-ink-secondary mt-3 text-base leading-relaxed sm:text-lg">
            Pick your favourite country. Can you do a better job than the government?
          </p>
          {weeklyElections !== undefined && (
            <p className="site-muted site-tabular mt-2.5 text-sm">
              {weeklyElections.toLocaleString()} {weeklyElections === 1 ? 'election' : 'elections'} played in the last 7 days
            </p>
          )}
        </div>
      </header>
      <section aria-label="Saved campaigns" className={latest ? 'site-card mb-5 p-4 sm:p-5' : 'mb-4'}>
        {latest && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="site-eyebrow mb-0.5">Recent campaign</p>
              <p className="site-ink-secondary text-sm font-medium">{campaignLabel(latest)}</p>
            </div>
            <button type="button" className="site-btn-primary" disabled={loading} onClick={() => void resumeCampaign(latest.id)}>
              {resuming ? 'Resuming…' : 'Continue campaign'}
            </button>
          </div>
        )}
        {olderCampaigns.length > 0 && (
          <details className={latest ? 'site-muted mt-3 border-t border-[var(--site-border)] pt-2 text-sm' : 'site-muted text-sm'}>
            <summary className="site-ink-secondary w-fit cursor-pointer rounded py-1.5 font-medium focus-visible:outline-2 focus-visible:outline-[var(--site-focus)]">
              More saved campaigns <span className="site-tabular">({olderCampaigns.length})</span>
            </summary>
            <ul className="mt-2 space-y-2">
              {olderCampaigns.map(campaign => (
                <li key={campaign.id} className="site-card-muted flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="site-ink-secondary font-medium">{campaignLabel(campaign)}</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="site-btn-secondary min-h-9 px-3 py-1.5 text-sm" disabled={loading} onClick={() => void resumeCampaign(campaign.id)}>
                      Resume <span className="sr-only">{campaignLabel(campaign)}</span>
                    </button>
                    <button type="button" className="site-btn-secondary site-btn-danger min-h-9 px-3 py-1.5 text-sm" disabled={loading} onClick={() => void removeCampaign(campaign)}>
                      Delete <span className="sr-only">{campaignLabel(campaign)}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className={latest || olderCampaigns.length > 0 ? 'mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--site-border)] pt-3' : 'flex flex-wrap items-center gap-3'}>
          <input ref={fileInput} type="file" accept=".json" hidden onChange={loadSave} />
          <button type="button" className="site-btn-secondary w-full text-sm sm:w-auto" disabled={loading} onClick={() => fileInput.current?.click()}>
            {readingSave ? 'Reading save…' : 'Import save file'}
          </button>
          {campaigns.length === 0 && (
            <span className="site-muted text-sm">Saved campaigns appear here in this browser.</span>
          )}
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
        <label htmlFor="country-search" className="sr-only">Search countries or leaders</label>
        <input
          id="country-search"
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search countries or leaders"
          className="site-input mt-4"
        />

        {!countries && !countriesError && <p role="status" className="site-muted mt-4 text-sm">Loading countries…</p>}
        {countriesError && (
          <div className="site-notice-danger mt-4 flex flex-wrap items-center gap-3 p-3">
            <p role="alert" className="text-sm font-medium">{countriesError}</p>
            <button type="button" onClick={retryCountries} className="site-btn-secondary text-sm">Retry countries</button>
          </div>
        )}
        {countries && filteredCountries.length === 0 && <p role="status" className="site-muted mt-4 text-sm">No countries match that search.</p>}
        {filteredCountries.length > 0 && (
          <fieldset className="mt-3 min-w-0">
            <legend className="sr-only">Countries</legend>
            <div className="grid max-h-82 gap-2 overflow-y-auto p-1 sm:max-h-95 sm:grid-cols-2">
              {filteredCountries.map(([key, data]) => (
                <label key={key} className="relative block cursor-pointer">
                  <input
                    type="radio" name="campaign-country" value={key} checked={selectedCountry === key}
                    onChange={() => onSelectCountry(key)} className="peer sr-only"
                  />
                  <span className="site-choice-card min-h-14 justify-center px-3.5 py-2">
                    <span className="font-semibold">{key}</span>
                    <span className="site-muted text-sm">{data.hos}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {country && (
          <div className="mt-5 border-t border-[var(--site-border)] pt-4">
            {presidentialAvailable && (
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">What are you electing?</h3>
                  <span className="site-muted site-tabular text-xs">
                    {presidential ? presidentialCampaignSummary(selectedCountry) : modeSummary(selectedCountry, activeMode)}
                  </span>
                </div>
                <fieldset className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">Campaign type</legend>
                  <label className="relative block cursor-pointer">
                    <input type="radio" name="campaign-type" value="parliamentary" checked={!presidential}
                      onChange={() => onSelectCampaignType('parliamentary')} className="peer sr-only" />
                    <span className="site-choice-card h-full p-3 text-sm">
                      <span className="block font-semibold">Parliamentary election</span>
                      <span className="site-muted mt-1 block text-xs leading-snug">Elect a parliament or chamber using the country’s chosen electoral system.</span>
                    </span>
                  </label>
                  <label className="relative block cursor-pointer">
                    <input type="radio" name="campaign-type" value="presidential" checked={presidential}
                      onChange={() => onSelectCampaignType('presidential')} className="peer sr-only" />
                    <span className="site-choice-card h-full p-3 text-sm">
                      <span className="block font-semibold">Presidential election</span>
                      <span className="site-muted mt-1 block text-xs leading-snug">{presidentialCampaignCardDescription(selectedCountry)}</span>
                    </span>
                  </label>
                </fieldset>
              </div>
            )}

            {presidential ? (
              <p className="site-muted mt-2.5 text-xs leading-relaxed">
                {presidentialCampaignExplainer(selectedCountry)}
              </p>
            ) : (
              <div className={presidentialAvailable ? 'mt-4 border-t border-[var(--site-border)] pt-4' : undefined}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">How is the election decided?</h3>
                  <span className="site-muted site-tabular text-xs">{modeSummary(selectedCountry, activeMode)}</span>
                </div>
                <fieldset className="mt-2.5 grid gap-2 sm:grid-cols-3">
                  <legend className="sr-only">Electoral system</legend>
                  {availableModes.map(mode => (
                    <label key={mode} className="relative block cursor-pointer">
                      <input type="radio" name="electoral-mode" value={mode} checked={activeMode === mode}
                        onChange={() => onSelectElectoralMode(mode)} className="peer sr-only" />
                      <span className="site-choice-card h-full p-3 text-sm">
                        <span className="block font-semibold">{electionModeLabel(selectedCountry, mode)}</span>
                        <span className="site-muted mt-1 block text-xs leading-snug">{electionModeDescription(selectedCountry, mode)}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                {!districts && (
                  <p className="site-muted mt-2.5 text-xs leading-relaxed">Map-based district elections are available for Argentina, Belgium, Brazil, Canada, Czechia, Finland, France, Germany, Greece, India, Indonesia, Israel, Italy, Japan, Mexico, the Netherlands, Norway, Poland, Portugal, Singapore, South Africa, South Korea, Spain, Sweden, Taiwan, Turkey, the United Kingdom and the United States; other countries use the national vote-share system.</p>
                )}
                {districts && activeMode !== 'national-pr' && (
                  <div className="site-card-muted mt-3 grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="site-ink-plate p-2">
                      <DistrictMap
                        districts={districts}
                        title={`${selectedCountry} ${districtUnit.label.toLowerCase()} preview`}
                        compact
                        details={Object.fromEntries(districts.districts.map(district => [district.id,
                          `${district.kind ? `${district.kind} · ` : ''}top blocs: ${Object.entries(district.blocs).sort((a, b) => b[1] - a[1]).slice(0, 2)
                            .map(([id, share]) => `${id.replaceAll('_', ' ')} ${(share * 100).toFixed(0)}%`).join(', ')}`]))}
                      />
                    </div>
                    <div className="site-ink-secondary flex flex-col justify-center text-xs leading-relaxed">
                      <p className="site-tabular text-sm font-semibold text-[var(--site-ink)]">{modeSummary(selectedCountry, activeMode)}</p>
                      {isNationalListMode(selectedCountry, activeMode) ? (
                        <p className="mt-1.5">Seats are allocated in one nationwide pool; the {districts.districts.length} {districtUnit.many} on the map show local vote strengths.</p>
                      ) : districts.semiLinked ? (
                        <p className="mt-1.5">The {districts.districts.length} {districtUnit.many} elect MPs by first past the post; a separate nationwide list allocates {districts.semiLinked.prSeats} PR seats with {districts.semiLinked.linkagePercent ?? 50}% linkage to constituency-seat deficits.</p>
                      ) : isCompensatoryPrMode(activeMode) ? (
                        <p className="mt-1.5">{districts.groups.reduce((sum, group) => sum + group.seats, 0)} regional list seats are elected in the {districts.districts.length} {districtUnit.many} on the map; the remaining {districts.compensatoryPr?.nationalListSeats ?? 0} national list seats compensate nationwide so the {districts.compensatoryPr?.totalSeats ?? 0}-seat chamber is proportional.</p>
                      ) : districts.districts.some(district => district.method === 'sntv') ? (
                        <p className="mt-1.5">Each {districtUnit.one} has its own local mix of voter blocs. The two indigenous 3-seat constituencies are nationwide SNTV districts, shown in labelled inset panels; the 34 party-list seats are allocated from the nationwide party vote.</p>
                      ) : (
                        <p className="mt-1.5">Each {districtUnit.one} has its own local mix of voter blocs, so parties start from different geographical strengths.</p>
                      )}
                      {activeMode === 'parallel-mixed' && districts.parallelMixed?.nationalPr && (
                        <p className="mt-1.5">
                          {districts.districts.length} single-member districts elect deputies by first past the post;
                          {' '}{districts.groups.reduce((sum, group) => sum + group.seats, 0)} PR seats are pooled nationally
                          and shared across {districts.groups.length} plurinominal circumscriptions
                          {districts.parallelMixed.thresholdPercent !== undefined
                            ? ` with a ${districts.parallelMixed.thresholdPercent}% threshold` : ''}
                          {districts.parallelMixed.maxOverrepresentationPoints !== undefined
                            ? ` and a ${districts.parallelMixed.maxOverrepresentationPoints}-point overrepresentation cap.` : '.'}
                        </p>
                      )}
                      <p className="site-muted mt-2">Map source: {districts.source?.source ?? 'bundled open geographic data'} · {districts.source?.license ?? 'see docs'}</p>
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
                <><strong className="site-accent-text font-semibold">{selectedCountry}</strong>
                  {' · '}<span className="site-tabular">{(country.pop * country.scale).toLocaleString()} voters</span>
                  {' · '}{getHeadOfGovernmentTitle(country)}</>
              ) : 'Select a country to continue.'}
            </p>
            <button
              type="button" className="site-btn-primary shrink-0 sm:min-w-44"
              disabled={!country || !partyCatalogReady || loading} onClick={onContinue}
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
    </div>
  );
}
