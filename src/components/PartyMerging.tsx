import { useMemo, useState } from 'react';
import { findMergeCandidates, generateMergedPartyNames, type MergeCandidate } from '@/lib/partyMerger';
import type { SetupParty } from '@/lib/setupParties';
import MergerNameSuggestions from './MergerNameSuggestions';

type Suggestion = MergeCandidate<SetupParty>;

interface Props {
  parties: SetupParty[];
  onMerge: (pair: Suggestion, name: string, leader: SetupParty) => void;
  onClose: () => void;
}

function pairKey({ party1, party2 }: Suggestion) {
  return JSON.stringify([party1.draftId, party2.draftId].sort());
}

export default function PartyMerging({ parties, onMerge, onClose }: Props) {
  const [skipped, setSkipped] = useState(() => new Set<string>());
  const suggestions = useMemo(() => findMergeCandidates(parties), [parties]);
  const next = suggestions.find(pair => !skipped.has(pairKey(pair)));

  return (
    <section aria-labelledby="mergers-heading" className="setup-merging">
      <div className="setup-panel-head">
        <div className="min-w-0">
          <h3 id="mergers-heading" className="setup-panel-title">Suggested mergers</h3>
        </div>
        <button type="button" autoFocus className="site-btn-secondary" onClick={onClose}>Done</button>
      </div>
      {next ? (
        <MergeSuggestion
          key={pairKey(next)}
          pair={next}
          onMerge={(name, leader) => onMerge(next, name, leader)}
          onSkip={() => setSkipped(previous => new Set(previous).add(pairKey(next)))}
        />
      ) : (
        <p role="status" className="setup-panel-copy mt-4">
          {suggestions.length ? 'No more merger suggestions for this roster.' : 'No similar pairs to merge.'}
        </p>
      )}
    </section>
  );
}

function MergeSuggestion({ pair, onMerge, onSkip }: {
  pair: Suggestion;
  onMerge: (name: string, leader: SetupParty) => void;
  onSkip: () => void;
}) {
  const { party1, party2, similarityScore } = pair;
  const [suggestions, setSuggestions] = useState(() => generateMergedPartyNames(party1, party2));
  const [name, setName] = useState(suggestions[2] ?? party1.party);
  const [leaderId, setLeaderId] = useState(party1.draftId);
  const similarity = Math.round(similarityScore * 100);

  return (
    <form className="setup-merge-form" onSubmit={event => {
      event.preventDefault();
      if (name.trim()) onMerge(name.trim(), leaderId === party1.draftId ? party1 : party2);
    }}>
      <p className="setup-merge-pair">
        <span className="setup-merge-party">
          <span aria-hidden="true" className="setup-merge-dot" style={{ backgroundColor: party1.colour }} />
          {party1.party}
        </span>
        <span className="setup-merge-plus" aria-hidden="true">+</span>
        <span className="setup-merge-party">
          <span aria-hidden="true" className="setup-merge-dot" style={{ backgroundColor: party2.colour }} />
          {party2.party}
        </span>
      </p>
      <div className="setup-similarity">
        <span className="setup-similarity-label">{similarity}% match</span>
        <span className="setup-similarity-track" aria-hidden="true">
          <span className="setup-similarity-fill" style={{ width: `${Math.max(0, Math.min(100, similarity))}%` }} />
        </span>
      </div>
      <div className="setup-form-grid">
        <label className="setup-field">
          <span className="setup-field-label">Merged party name</span>
          <input value={name} onChange={event => setName(event.target.value)} className="site-input" required autoComplete="off" />
        </label>
        <label className="setup-field">
          <span className="setup-field-label">Leader</span>
          <select value={leaderId} onChange={event => setLeaderId(event.target.value)} className="site-input">
            {[party1, party2].map(party => <option key={party.draftId} value={party.draftId}>{party.name} ({party.party})</option>)}
          </select>
        </label>
      </div>
      <MergerNameSuggestions suggestions={suggestions} onSelect={setName}
        onRefresh={() => setSuggestions(generateMergedPartyNames(party1, party2))} />
      <div className="setup-form-actions">
        <button type="button" className="site-btn-secondary" onClick={onSkip}>Skip</button>
        <button type="submit" className="site-btn-primary" disabled={!name.trim()}>Merge parties</button>
      </div>
    </form>
  );
}
