import { Link } from 'react-router-dom';
import rawDistricts from '@/data/districts.json';

interface MapSource {
  source?: string;
  url?: string;
  license?: string;
  note?: string;
  mapNote?: string;
}

interface MapEntry {
  mapKind?: string;
  source?: MapSource;
}

const MAP_ENTRIES = Object.entries(
  rawDistricts.countries as Record<string, MapEntry>,
)
  .filter(([, entry]) => !!entry.source?.source)
  .sort(([a], [b]) => countryName(a).localeCompare(countryName(b)));

function countryName(key: string): string {
  if (key === 'UK') return 'United Kingdom';
  if (key === 'USA') return 'United States';
  return key
    .toLowerCase()
    .replace(/\b[a-z]/g, letter => letter.toUpperCase());
}

export default function Credits() {
  return (
    <main className="site-container mx-auto max-w-5xl px-4 py-8">
      <p className="site-eyebrow">Credits & attribution</p>
      <h1 className="site-display mt-1 text-4xl">Credits &amp; map sources</h1>
      <p className="site-muted mt-3 max-w-3xl text-sm leading-relaxed">
        The Political Playground is a fictional election simulator. Party rosters, leaders,
        polling and results are simulated for gameplay, not forecasts or official records.
        The district maps and real-world reference data used by the simulator are credited below.
        See <Link to="/methodology" className="underline hover:opacity-80">Electoral systems &amp; methodology</Link>{' '}
        for how each country&rsquo;s system is modelled.
      </p>

      <section className="mt-8">
        <h2 className="site-display text-2xl">Map geometry and electoral data</h2>
        <p className="site-muted mt-2 max-w-3xl text-sm leading-relaxed">
          Country maps are simplified and projected for the game. Where a map uses administrative
          geometry rather than official electoral boundaries, that is noted in the entry below.
          Full derivation notes and build scripts are in the project's{' '}
          <a
            className="underline hover:opacity-80"
            href="https://github.com/Lem0naise/political-playground/tree/master/docs/maps"
            target="_blank"
            rel="noopener noreferrer"
          >
            map documentation
          </a>
          .
        </p>
        <ul className="mt-4 grid gap-3">
          {MAP_ENTRIES.map(([key, entry]) => {
            const source = entry.source!;
            return (
              <li key={key} className="site-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 className="site-display text-lg">{countryName(key)}</h3>
                  <span className="site-muted text-xs uppercase tracking-wide">
                    {entry.mapKind === 'official'
                      ? 'Official electoral boundaries'
                      : /schematic/i.test(source.license ?? '')
                        ? 'Schematic lore geometry'
                        : /schematic/i.test(source.mapNote ?? '')
                          ? 'Schematic lore geometry'
                          : 'Administrative geometry'}
                  </span>
                </div>
                <p className="site-muted mt-1 text-sm leading-relaxed">
                  {source.url ? (
                    <a
                      className="underline hover:opacity-80"
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {source.source}
                    </a>
                  ) : source.source}
                </p>
                {source.license && (
                  <p className="site-muted mt-1 text-xs leading-relaxed">
                    Licence: {source.license}
                  </p>
                )}
                {(source.mapNote || source.note) && (
                  <details className="mt-2 text-xs">
                    <summary className="site-muted cursor-pointer">Boundary &amp; data notes</summary>
                    {source.mapNote && <p className="site-muted mt-1 leading-relaxed">{source.mapNote}</p>}
                    {source.note && <p className="site-muted mt-1 leading-relaxed">{source.note}</p>}
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="site-display text-2xl">Game &amp; code</h2>
        <div className="site-card mt-3 p-4 text-sm leading-relaxed">
          <p>
            <strong>The Political Playground</strong> — created by{' '}
            <a className="underline hover:opacity-80" href="https://indigo.spot">
              Indigo Nolan
            </a>
            .
          </p>
          <p className="site-muted mt-2">
            Built with React, Vite, Tailwind CSS and Chart.js. Open source on{' '}
            <a
              className="underline hover:opacity-80"
              href="https://github.com/Lem0naise/political-playground/"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
            . Typefaces: Outfit and Special Elite.
          </p>
        </div>
      </section>

      <div className="mt-8">
        <Link to="/" className="site-btn-primary">
          Back to the game
        </Link>
      </div>
    </main>
  );
}
