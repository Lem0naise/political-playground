export default function MergerNameSuggestions({ suggestions, onSelect, onRefresh, tone = 'ink' }: {
  suggestions: string[];
  onSelect: (name: string) => void;
  onRefresh: () => void;
  tone?: 'paper' | 'ink';
}) {
  const button = tone === 'paper' ? 'paper-btn-secondary' : 'site-btn-secondary';
  const ordered = Array.from(new Set([...suggestions.slice(2, 7), ...suggestions.slice(0, 2)]));
  return (
    <div className="setup-name-suggestions" role="group" aria-label="Suggested party names">
      {ordered.map(suggestion => (
        <button key={suggestion} type="button" className={`${button} text-sm`} onClick={() => onSelect(suggestion)}>{suggestion}</button>
      ))}
      <button type="button" className={`${button} text-sm`} onClick={onRefresh}>More names</button>
    </div>
  );
}
