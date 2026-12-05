export default function MergerNameSuggestions({ suggestions, onSelect, onRefresh }: {
  suggestions: string[];
  onSelect: (name: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {[...suggestions.slice(2, 7), ...suggestions.slice(0, 2)].map(suggestion => (
        <button key={suggestion} type="button" className="setup-secondary text-sm" onClick={() => onSelect(suggestion)}>{suggestion}</button>
      ))}
      <button type="button" className="setup-secondary text-sm" onClick={onRefresh}>More names</button>
    </div>
  );
}
