import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { availableElectionModes, electionModeDescription, electionModeLabel, modeSummary } from '@/lib/districts';
import {
  presidentialCampaignCardDescription,
  presidentialCampaignExplainer,
  presidentialCampaignSummary,
  presidentialCandidateExplainer,
  supportsPresidentialCampaign,
} from '@/lib/presidentialElection';
import { displayCountryName } from '@/lib/resultsAtlas';
import type { Country } from '@/types/game';

export default function Methodology() {
  const [countries, setCountries] = useState<Record<string, Country> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/data/countries.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((value: unknown) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a data object');
        if (!controller.signal.aborted) setCountries(value as Record<string, Country>);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const entries = useMemo(() => Object.entries(countries ?? {})
    .filter(([, data]) => !!data.blocs?.length)
    .sort(([a], [b]) => displayCountryName(a).localeCompare(displayCountryName(b))), [countries]);

  return (
    <main className="site-container mx-auto max-w-5xl px-4 py-8">
      <p className="site-eyebrow">Electoral systems &amp; methodology</p>
      <h1 className="site-display mt-1 text-4xl">How elections work</h1>
      <p className="site-muted mt-3 max-w-3xl text-sm leading-relaxed">
        The Political Playground is a fictional election simulator. It models real-world electoral
        systems at party level using a synthetic electorate; results are gameplay, not forecasts
        or official records.
      </p>

      <section className="mt-8 grid gap-3 sm:grid-cols-3" aria-label="How the simulation works">
        <div className="site-card p-4 text-sm leading-relaxed">
          <h2 className="site-display text-lg">Voters &amp; polls</h2>
          <p className="site-muted mt-2">
            Voters are simulated across seven ideological axes and grouped into national blocs.
            Weekly polls turn their preferences, turnout, approval and campaign events into party
            vote shares. National vote shares exclude abstentions. Bloc support includes
            everyone in the bloc, even those who abstain. Membership can change, so weekly
            bloc movements do not add up to the national swing.
          </p>
        </div>
        <div className="site-card p-4 text-sm leading-relaxed">
          <h2 className="site-display text-lg">Districts &amp; seats</h2>
          <p className="site-muted mt-2">
            Where a country has a district map, local support is projected from each district&rsquo;s
            voter-bloc mix and the live poll, then reconciled with the national vote. Local-seat
            contests (FPTP, block and constituency first-vote tiers) apply tactical squeeze to
            third place and below, sending squeezed voters to whichever of the top two is their
            second choice, and give the previous district holder a small 2-point local
            incumbency advantage; seats are allocated using the configured thresholds, quotas,
            bonuses and multi-tier rules.
          </p>
        </div>
        <div className="site-card p-4 text-sm leading-relaxed">
          <h2 className="site-display text-lg">Presidential races</h2>
          <p className="site-muted mt-2">
            Presidential elections use two-round national votes, the US Electoral College,
            single-round plurality, or Nigeria&rsquo;s qualified plurality with a 25%
            state-spread requirement and special second and third elections. Some two-round
            systems also require a subnational vote spread: Indonesia needs at least 20% in 20
            of 38 provinces, and Kenya needs at least 25% in 24 of 47 counties, besides a
            national majority. In two-round systems, low-polling candidates are a quarter as
            likely to face withdrawal pressure or stand down before the first round.
          </p>
        </div>
      </section>

      <details className="site-card mt-3 p-4 text-sm leading-relaxed">
        <summary className="cursor-pointer font-semibold">Reading the results</summary>
        <p className="site-muted mt-2">
          Seat bonus is a party&rsquo;s seat share minus its vote share. The Gallagher index
          measures the overall gap between votes and seats. Higher values indicate a less
          proportional result. Unrepresented votes went to parties that won no seats.
        </p>
        <p className="site-muted mt-2">
          In semi-linked systems, the game subtracts constituency seats won by ineligible
          parties from the chamber total. Each qualifying party&rsquo;s share of the remaining
          seats is based on its share of qualifying votes. The game subtracts its constituency
          wins, applies the linkage rate to any shortfall and rounds to whole seats. If the
          linked awards exceed the list seats available, they are scaled down proportionally.
          Otherwise, remaining seats are allocated by list vote share.
        </p>
      </details>

      <section className="mt-8" aria-labelledby="systems-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="systems-heading" className="site-display text-2xl">Countries &amp; electoral systems</h2>
          <Link to="/credits" className="site-muted text-sm underline hover:text-[var(--site-ink)]">
            Map sources &amp; credits
          </Link>
        </div>
        <p className="site-muted mt-2 max-w-3xl text-sm leading-relaxed">
          Detailed rules, approximations and country-specific caveats. Full legal sources and
          boundary notes are linked from the credits page and the project documentation.
        </p>

        {failed && <p role="alert" className="site-notice-danger mt-4 p-3 text-sm">Could not load country systems.</p>}
        {!countries && !failed && <p role="status" className="site-muted mt-4 text-sm">Loading electoral systems…</p>}
        {entries.length > 0 && (
          <div className="mt-4 grid gap-2">
            {entries.map(([key, data]) => {
              const modes = availableElectionModes(key);
              const presidential = supportsPresidentialCampaign(key);
              return (
                <details key={key} id={`country-${key.toLowerCase()}`} className="site-card p-4 text-sm">
                  <summary className="site-display cursor-pointer text-lg">
                    {displayCountryName(key)}
                    <span className="site-muted ml-2 font-sans text-xs font-normal">
                      {modes.map(mode => electionModeLabel(key, mode)).concat(presidential ? ['Presidential election'] : []).join(' · ')}
                    </span>
                  </summary>
                  <div className="mt-3 space-y-4">
                    {modes.map(mode => (
                      <section key={mode}>
                        <h3 className="font-semibold">{electionModeLabel(key, mode)}</h3>
                        <p className="site-muted mt-0.5 text-xs">{modeSummary(key, mode)}</p>
                        <p className="site-ink-secondary mt-1 leading-relaxed">{electionModeDescription(key, mode)}</p>
                      </section>
                    ))}
                    {presidential && (
                      <section>
                        <h3 className="font-semibold">Presidential election</h3>
                        <p className="site-muted mt-0.5 text-xs">{presidentialCampaignSummary(key)}</p>
                        <p className="site-ink-secondary mt-1 leading-relaxed">{presidentialCampaignExplainer(key)}</p>
                        <p className="site-ink-secondary mt-1 leading-relaxed">{presidentialCampaignCardDescription(key)}</p>
                        <p className="site-ink-secondary mt-1 leading-relaxed">{presidentialCandidateExplainer(key)}</p>
                      </section>
                    )}
                    <p className="site-muted border-t border-[var(--site-border)] pt-3 text-xs">
                      {data.hos} · <Link to="/credits" className="underline hover:text-[var(--site-ink)]">Map data &amp; licences</Link>
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-8" aria-labelledby="withdrawals-heading">
        <h2 id="withdrawals-heading" className="site-display text-2xl">Candidate withdrawals</h2>
        <div className="site-card mt-3 p-4 text-sm leading-relaxed">
          <p className="site-ink-secondary">
            In presidential campaigns, AI candidates polling below 5% for 10 consecutive polls may
            face pressure to stand down and, after 15 polls, may withdraw. A withdrawing candidate
            sometimes endorses their closest remaining ideological ally. Two-round elections quarter
            these pressure and withdrawal chances, reflecting the continued leverage of staying in
            the race before a possible runoff and the lack of a separate second-round campaign. In
            single-round plurality elections, including Nigeria&rsquo;s qualified-plurality first
            election, the threshold widens to 10% and chances rise by half, so dropouts are more
            common. A presidential overtake is treated as major news, using
            candidate names in the headline and reporting the leading candidate names over party
            labels throughout presidential coverage. Players choose their own withdrawal from the
            Party tab; the player is protected from automatic withdrawal, and at least two
            candidates always remain. The weekly news feed is capped at five entries to keep the
            map, polls and bloc analysis readable alongside it.
          </p>
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-2">
        <Link to="/" className="site-btn-primary">Back to the game</Link>
        <Link to="/credits" className="site-btn-secondary">Credits &amp; map sources</Link>
      </div>
    </main>
  );
}
