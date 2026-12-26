export default function MergerNameSuggestions({ suggestions, onSelect, onRefresh, tone = 'ink' }: {
  suggestions: string[];
  onSelect: (name: string) => void;
  onRefresh: () => void;
  tone?: 'paper' | 'ink';
}) {
  const button = tone === 'paper' ? 'paper-btn-secondary' : 'setup-secondary';
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {[...suggestions.slice(2, 7), ...suggestions.slice(0, 2)].map(suggestion => (
        <button key={suggestion} type="button" className={`${button} text-sm`} onClick={() => onSelect(suggestion)}>{suggestion}</button>
      ))}
      <button type="button" className={`${button} text-sm`} onClick={onRefresh}>More names</button>
    </div>
  );
}
