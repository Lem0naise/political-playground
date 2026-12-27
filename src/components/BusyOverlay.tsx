import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import '../app/site.css';

interface Props {
  country: string;
  message: string;
}

/**
 * Full-screen busy overlay for heavy synchronous setup work. Rendered through a
 * portal so it remains above the sticky header; focus moves to the card while
 * open and returns to the previously focused control when it clears.
 */
export default function BusyOverlay({ country, message }: Props) {
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
    panel.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        panel.focus({ preventScroll: true });
      } else if (event.key === 'Escape') {
        event.preventDefault();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocus.current;
      if (previous?.isConnected && !previous.hasAttribute('disabled')) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div
      className="site-busy-overlay"
      role="dialog"
      aria-modal="true"
      aria-busy="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
    >
      <div ref={panelRef} className="site-busy-card">
        <span className="site-busy-spinner" aria-hidden="true" />
        <div className="site-busy-copy">
          <p id={titleId} className="site-busy-country">{country}</p>
          <p id={messageId} role="status" aria-live="polite" className="site-busy-message">{message}</p>
        </div>
        <div
          className="site-busy-bar"
          role="progressbar"
          aria-label="Setup in progress"
          aria-valuetext="In progress"
        >
          <span className="site-busy-bar-fill" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
