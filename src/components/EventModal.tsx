import { useId } from 'react';
import { Event, EventChoice, PendingEventContext, PlayerRole } from '@/types/game';
import { getPaperAssignment, getPaperStyle, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { displayChoiceText } from '@/lib/roleEngine';
import { useGame } from '@/contexts/GameContext';
import '../app/campaign-desk.css';

interface EventModalProps {
  event: Event;
  onChoice: (choice: EventChoice) => void;
  context?: PendingEventContext | null;
  role: PlayerRole;
  /** Optional anchor id for the Decision Card slot (default: campaign-decision). */
  id?: string;
}

/**
 * The weekly decision, printed as a compact broadsheet dispatch.
 *
 * For a developing story it offers a collapsible "The story so far" recap and
 * the outlet running it, so the event reads as the next chapter rather than a
 * pop-up. It is written as a newspaper: no role narration, no action tags —
 * the words a governing party and an opposition party would use are already the
 * choice text itself.
 */
export default function EventModal({ event, onChoice, context, role, id = 'campaign-decision' }: EventModalProps) {
  const { state } = useGame();
  const headingId = useId();

  // Prefer the outlet that carried the story; fall back to a deterministic hash
  // of the event title so the masthead is stable across re-renders.
  const paperName = context?.paperName
    ?? getPaperAssignment(state.eventVariables, state.country, event.title).name;
  const style: NewsPaperStyle = getPaperStyle(undefined, paperName);
  const description = event.description;
  const storySoFar = context?.headlines?.slice(-3) ?? [];

  return (
    <section
      id={id}
      tabIndex={-1}
      className="desk-decision"
      aria-labelledby={headingId}
    >
      <div className="desk-decision-body">
        <div className="desk-decision-masthead">
          <span
            className="desk-decision-swatch"
            style={{ backgroundColor: style.accent }}
            aria-hidden="true"
          />
          <span className="desk-decision-paper" style={{ fontFamily: style.headerFont }}>
            {style.uppercase ? paperName.toUpperCase() : paperName}
          </span>
          <span className="desk-decision-sep" aria-hidden="true">·</span>
          <span className="desk-decision-exclusive">Exclusive</span>
        </div>

        <h2
          id={headingId}
          className={`desk-decision-headline${style.uppercase ? ' is-uppercase' : ''}`}
          style={{
            fontFamily: style.headlineFont,
            textTransform: style.uppercase ? 'uppercase' : 'none',
          }}
        >
          {event.title}
        </h2>

        <p className="desk-decision-description" style={{ fontFamily: style.bodyFont }}>
          {description}
        </p>
      </div>

      {storySoFar.length > 0 && (
        <details className="desk-decision-recap">
          <summary>
            The story so far
            <span className="desk-decision-recap-count">{storySoFar.length}</span>
          </summary>
          <ul className="desk-decision-recap-list">
            {storySoFar.map((headline, index) => (
              <li key={index}>{headline}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="desk-decision-choices">
        <div className="desk-decision-options">
          {event.choices.map((choice, index) => (
            <button
              key={index}
              type="button"
              className="desk-choice"
              aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
              onClick={() => onChoice(choice)}
            >
              <kbd className="desk-key" aria-hidden="true">{index + 1}</kbd>
              <span className="desk-choice-text" style={{ fontFamily: style.bodyFont }}>
                {displayChoiceText(choice, role)}
              </span>
              <span className="desk-choice-arrow" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 5l7 7-7 7" />
                </svg>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
