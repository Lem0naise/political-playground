import { useEffect, useId, useState } from 'react';
import { Event, EventChoice, PendingEventContext, PlayerRole } from '@/types/game';
import { getPaperAssignment, getPaperStyle, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { displayChoiceText } from '@/lib/roleEngine';
import { useGame } from '@/contexts/GameContext';
import { contrastWithPaperText, relativeLuminance } from '@/lib/resultsAtlas';
import { deriveDecisionCue } from '@/lib/decisionCues';
import '../app/campaign-desk.css';

interface EventModalProps {
  event: Event;
  onChoice: (choice: EventChoice) => void;
  context?: PendingEventContext | null;
  role: PlayerRole;
  /** Optional anchor id for the Decision Card slot (default: campaign-decision). */
  id?: string;
}

/** Pick the preferred masthead ink when it is readable on its own chip, else a safe fallback. */
function readableOn(background: string, preferred: string): string {
  const bgLum = relativeLuminance(background);
  const fgLum = relativeLuminance(preferred);
  const ratio = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
  return ratio >= 4.5 ? preferred : contrastWithPaperText(background).color;
}

/**
 * The weekly decision, printed as a paper-native Decision Card.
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
  const cueIdPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [openCue, setOpenCue] = useState<number | null>(null);
  const cues = event.choices.map(choice => deriveDecisionCue(choice.effect));

  useEffect(() => {
    setOpenCue(null);
  }, [event]);

  useEffect(() => {
    if (openCue === null) return;
    const onKeyDown = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === 'Escape') setOpenCue(null);
    };
    const onPointerDown = (pointerEvent: PointerEvent) => {
      if (!(pointerEvent.target as Element | null)?.closest('.desk-choice-cue-wrap')) setOpenCue(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [openCue]);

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
      className="desk-decision site-card"
      aria-labelledby={headingId}
    >
      <div className="desk-decision-masthead">
        <span
          className="desk-masthead-chip"
          style={{
            backgroundColor: style.headerBg,
            color: readableOn(style.headerBg, style.headerFg),
            fontFamily: style.headerFont,
          }}
        >
          {style.uppercase ? paperName.toUpperCase() : paperName}
        </span>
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
          {event.choices.map((choice, index) => {
            const cue = cues[index];
            const cueId = `${cueIdPrefix}-cue-${index}`;
            return (
              <div key={index} className="desk-choice-item">
                <button
                  type="button"
                  className="desk-choice"
                  onClick={() => onChoice(choice)}
                >
                  <span className="desk-choice-text" style={{ fontFamily: style.bodyFont }}>
                    {displayChoiceText(choice, role)}
                  </span>
                  {cue && <span className="desk-choice-lean" aria-hidden="true">{cue.label}</span>}
                  <span className="desk-choice-arrow" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                </button>
                {cue && (
                  <div
                    className="desk-choice-cue-wrap"
                    onBlur={blurEvent => {
                      if (!blurEvent.currentTarget.contains(blurEvent.relatedTarget as Node | null)) {
                        if (openCue === index) setOpenCue(null);
                      }
                    }}
                  >
                    <button
                      type="button"
                      className="desk-choice-cue"
                      aria-label={`Ideological lean: ${cue.label}`}
                      aria-describedby={cueId}
                      aria-expanded={openCue === index}
                      aria-controls={cueId}
                      onClick={() => setOpenCue(open => open === index ? null : index)}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 11v5" />
                        <path d="M12 7.5h.01" />
                      </svg>
                    </button>
                    <span
                      id={cueId}
                      role="tooltip"
                      className={`desk-choice-cue-tip${openCue === index ? ' is-open' : ''}`}
                    >
                      <strong>{cue.label}</strong>
                      <span>Based on the choice’s stated ideological emphasis.</span>
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
