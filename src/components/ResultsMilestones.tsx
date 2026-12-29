import type { ResultMilestone } from '@/lib/resultsMilestones';
import '@/app/results-milestones.css';

interface ResultsMilestonesProps {
  items: ResultMilestone[];
  live?: boolean;
  title?: string;
  /** Optional preserved Declaration Night milestones shown in a compact collapsible log once settled. */
  logItems?: ResultMilestone[];
}

export default function ResultsMilestones({ items, live = false, title, logItems }: ResultsMilestonesProps) {
  const shownTexts = new Set(items.map(item => `${item.label}:${item.text}`));
  const persistedLog = !live && logItems?.length
    ? logItems.filter(item => !shownTexts.has(`${item.label}:${item.text}`))
    : [];
  if (!items.length && !persistedLog.length) return null;
  const heading = title ?? (live ? 'Confirmed milestones' : undefined);
  return (
    <section
      className={`result-milestones${live ? ' is-live' : ''}`}
      aria-label={heading ?? (live ? 'Confirmed election milestones' : 'Final election records')}
    >
      {heading && items.length > 0 && <p className="result-milestones-title">{heading}</p>}
      {items.length > 0 && (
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
      )}
      {persistedLog.length > 0 && (
        <details className="result-milestones-log">
          <summary>Declaration Night log ({persistedLog.length})</summary>
          <ul className="result-milestones-list">
            {persistedLog.map(item => (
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
        </details>
      )}
    </section>
  );
}
