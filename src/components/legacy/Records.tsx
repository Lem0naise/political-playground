import { useId, useMemo } from 'react';
import {
  buildLegacyRecordData,
  type LegacyElectionLink,
  type LegacyRecord,
  type LegacyRecordSection,
  type PlayerCareer,
} from '@/lib/legacyRecords';
import type { GameState } from '@/types/game';
import './records.css';

export interface RecordsProps {
  state: GameState;
  onElection: (term: number) => void;
}

function Swatch({ colour }: { colour?: string }) {
  if (!colour) return null;
  return <span className="records-swatch" style={{ backgroundColor: colour }} aria-hidden="true" />;
}

function statusLabel(record: LegacyRecord, totalElections: number): string | undefined {
  if (record.status === 'new') return 'New this election';
  if (record.status === 'first') return totalElections <= 1 ? 'First election' : 'First record';
  return undefined;
}

function RecordCard({
  record,
  totalElections,
  archivedTerms,
  onElection,
}: {
  record: LegacyRecord;
  totalElections: number;
  archivedTerms: ReadonlySet<number>;
  onElection: (term: number) => void;
}) {
  const badge = statusLabel(record, totalElections);
  const linkTerm = record.electionTerm !== undefined && archivedTerms.has(record.electionTerm)
    ? record.electionTerm
    : undefined;
  return (
    <li className="records-card" data-status={record.status}>
      <div className="records-card-top">
        <span className="records-label">{record.label}</span>
        {badge && <span className="records-tag">{badge}</span>}
      </div>
      <p className={`records-value${record.tone ? ` is-${record.tone}` : ''}`}>{record.value}</p>
      <p className="records-holder">
        <Swatch colour={record.colour} />
        <span>{record.holder}</span>
      </p>
      {record.detail && <p className="records-detail">{record.detail}</p>}
      {record.previous && record.status === 'new' && (
        <p className="records-previous">Previous mark: {record.previous}</p>
      )}
      {linkTerm !== undefined && (
        <button
          type="button"
          className="records-link"
          onClick={() => onElection(linkTerm)}
          aria-label={`View Term ${linkTerm} election results`}
        >
          View Term {linkTerm} election
        </button>
      )}
    </li>
  );
}

function RecordSection({
  section,
  totalElections,
  archivedTerms,
  onElection,
  headingId,
}: {
  section: LegacyRecordSection;
  totalElections: number;
  archivedTerms: ReadonlySet<number>;
  onElection: (term: number) => void;
  headingId: string;
}) {
  if (!section.records.length) return null;
  return (
    <section className="records-section" aria-labelledby={headingId}>
      <div className="records-section-head">
        <h3 id={headingId} className="records-section-title">{section.title}</h3>
        {section.note && <p className="records-note">{section.note}</p>}
      </div>
      <ul className="records-grid">
        {section.records.map(record => (
          <RecordCard
            key={record.id}
            record={record}
            totalElections={totalElections}
            archivedTerms={archivedTerms}
            onElection={onElection}
          />
        ))}
      </ul>
    </section>
  );
}

function CareerCard({
  career,
  archivedTerms,
  onElection,
  headingId,
}: {
  career: PlayerCareer;
  archivedTerms: ReadonlySet<number>;
  onElection: (term: number) => void;
  headingId: string;
}) {
  const bestVoteTerm = career.bestVote && archivedTerms.has(career.bestVote.electionTerm)
    ? career.bestVote.electionTerm
    : undefined;
  const bestSeatsTerm = career.bestSeats && archivedTerms.has(career.bestSeats.electionTerm)
    ? career.bestSeats.electionTerm
    : undefined;
  return (
    <section className="records-section records-career" aria-labelledby={headingId}>
      <div className="records-section-head">
        <h3 id={headingId} className="records-section-title">Player career</h3>
        <p className="records-note">Campaign record for your party and leadership.</p>
      </div>
      <div className="records-career-head">
        <Swatch colour={career.colour} />
        <strong>{career.name}</strong>
        <span className="records-muted">{career.party}</span>
      </div>
      <dl className="records-career-grid">
        <div>
          <dt>Elections contested</dt>
          <dd>{career.contested}</dd>
        </div>
        <div>
          <dt>Election wins</dt>
          <dd>{career.wins}</dd>
        </div>
        <div>
          <dt>Time in government</dt>
          <dd>
            {career.hasTenureRecords ? career.governmentTime : 'Not recorded yet'}
            {career.hasTenureRecords && !career.timeComplete ? ' (recorded)' : ''}
          </dd>
        </div>
        <div>
          <dt>Time in opposition</dt>
          <dd>
            {career.hasTenureRecords ? career.oppositionTime : 'Not recorded yet'}
            {career.hasTenureRecords && !career.timeComplete ? ' (recorded)' : ''}
          </dd>
        </div>
        {career.caretakerWeeks > 0 && (
          <div>
            <dt>Time in caretaker administration</dt>
            <dd>{career.caretakerTime}</dd>
          </div>
        )}
        {career.bestVote && (
          <div>
            <dt>Best election vote</dt>
            <dd>
              {career.bestVote.value}
              <span className="records-career-detail">{career.bestVote.detail}</span>
              {bestVoteTerm !== undefined && (
                <button
                  type="button"
                  className="records-link"
                  onClick={() => onElection(bestVoteTerm)}
                  aria-label={`View Term ${bestVoteTerm} election results`}
                >
                  View Term {bestVoteTerm} election
                </button>
              )}
            </dd>
          </div>
        )}
        {career.bestSeats && (
          <div>
            <dt>Best seat result</dt>
            <dd>
              {career.bestSeats.value}
              <span className="records-career-detail">{career.bestSeats.detail}</span>
              {bestSeatsTerm !== undefined && (
                <button
                  type="button"
                  className="records-link"
                  onClick={() => onElection(bestSeatsTerm)}
                  aria-label={`View Term ${bestSeatsTerm} election results`}
                >
                  View Term {bestSeatsTerm} election
                </button>
              )}
            </dd>
          </div>
        )}
      </dl>
      <p className="records-career-terms">
        Terms in government: {career.termsInGovernment} · Terms in opposition: {career.termsInOpposition}
        {career.hasTenureRecords && !career.timeComplete
          ? ' · Some earlier government records did not store the player’s party, so time totals are partial.'
          : ''}
      </p>
      {career.contested === 0 && (
        <p className="records-note">No archived elections for the player yet.</p>
      )}
      {career.parties.length > 1 && (
        <div className="records-party-history">
          <span className="records-party-history-label">Parties led:</span>
          <ul>
            {career.parties.map(party => (
              <li key={party.party}>
                <Swatch colour={party.colour} />
                <span>{party.party}</span>
                {party.firstTerm !== undefined && (
                  <span className="records-muted">
                    {party.firstTerm === party.lastTerm
                      ? `Term ${party.firstTerm}`
                      : `Terms ${party.firstTerm}–${party.lastTerm ?? party.firstTerm}`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ElectionArchive({
  elections,
  onElection,
  headingId,
}: {
  elections: LegacyElectionLink[];
  onElection: (term: number) => void;
  headingId: string;
}) {
  if (!elections.length) return null;
  return (
    <section className="records-section" aria-labelledby={headingId}>
      <div className="records-section-head">
        <h3 id={headingId} className="records-section-title">Election archive</h3>
        <p className="records-note">Open an archived election in the report.</p>
      </div>
      <ol className="records-elections">
        {elections.map(election => (
          <li key={election.term}>
            <button
              type="button"
              className="records-election"
              onClick={() => onElection(election.term)}
            >
              <span className="records-election-top">
                <span className="records-election-title">{election.title}</span>
                <span className="records-tags">
                  {election.latest && <span className="records-tag">Latest</span>}
                  {election.early && <span className="records-tag">Early</span>}
                  {election.presidential && <span className="records-tag">Presidential</span>}
                </span>
              </span>
              <span className="records-election-system">{election.system}</span>
              <span className="records-election-winner">
                <Swatch colour={election.colour} />
                <span>{election.winner}</span>
                {election.winnerDetail && (
                  <span className="records-muted"> · {election.winnerDetail}</span>
                )}
                {election.playerWon && <span className="records-tag records-player-win">Your win</span>}
              </span>
              {election.detail && <span className="records-election-detail">{election.detail}</span>}
              <span className="records-election-cta" aria-hidden="true">Open results →</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Records({ state, onElection }: RecordsProps) {
  const data = useMemo(() => buildLegacyRecordData(state), [state]);
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const archivedTerms = useMemo(
    () => new Set(data.elections.map(election => election.term)),
    [data.elections],
  );
  const headingId = `records-title-${rawId}`;
  const totalElections = data.elections.length;

  return (
    <section className="legacy-records site-tabular" aria-labelledby={headingId}>
      <header className="records-header">
        <div>
          <p className="records-eyebrow">Campaign archive</p>
          <h2 id={headingId} className="records-title">Records</h2>
        </div>
        {data.summary && <p className="records-summary">{data.summary}</p>}
      </header>

      {data.empty && (
        <p className="records-empty">
          No campaign records yet. Election marks, polling extremes and government records appear as the campaign unfolds.
        </p>
      )}

      {data.career && (
        <CareerCard
          career={data.career}
          archivedTerms={archivedTerms}
          onElection={onElection}
          headingId={`records-career-${rawId}`}
        />
      )}

      {data.sections.map(section => (
        <RecordSection
          key={section.id}
          section={section}
          totalElections={totalElections}
          archivedTerms={archivedTerms}
          onElection={onElection}
          headingId={`records-${section.id}-${rawId}`}
        />
      ))}

      <ElectionArchive
        elections={data.elections}
        onElection={onElection}
        headingId={`records-elections-${rawId}`}
      />

      {data.events.length > 0 && (
        <details className="records-events">
          <summary>
            <span>Political events</span>
            <span className="records-count">{data.events.length}</span>
          </summary>
          <ol className="records-event-list">
            {data.events.map(event => (
              <li key={event.id} className={`records-event is-${event.kind}`}>
                <div className="records-event-meta">
                  <span className="records-event-kind">{event.kindLabel}</span>
                  <span>{event.date} · Term {event.term}</span>
                </div>
                <p className="records-event-title">{event.title}</p>
                {(event.before.length > 0 || event.after.length > 0) && (
                  <p className="records-event-change">
                    {event.before.join(', ')}
                    {event.before.length > 0 && event.after.length > 0 ? ' → ' : ''}
                    {event.after.join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
