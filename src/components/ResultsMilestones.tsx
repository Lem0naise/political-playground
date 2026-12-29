import type { ResultMilestone } from '@/lib/resultsMilestones';
import '@/app/results-milestones.css';

interface ResultsMilestonesProps {
  items: ResultMilestone[];
  live?: boolean;
  title?: string;
}

export default function ResultsMilestones({ items, live = false, title }: ResultsMilestonesProps) {
  if (!items.length) return null;
  const heading = title ?? (live ? 'Confirmed milestones' : undefined);
  return (
    <section
      className={`result-milestones${live ? ' is-live' : ''}`}
      aria-label={heading ?? (live ? 'Confirmed election milestones' : 'Final election records')}
    >
      {heading && <p className="result-milestones-title">{heading}</p>}
      <ul className="result-milestones-list">
        {items.map(item => (
          <li key={item.id} className="result-milestones-item">
            <span
              className="result-milestones-dot"
              style={item.colour ? { backgroundColor: item.colour } : undefined}
              aria-hidden="true"
            />
            <span className="result-milestones-text">
              <strong className="result-milestones-label">{item.label}</strong>
              <span>{item.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
