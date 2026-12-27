import { useEffect, useId, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { NewsItem, MAX_FEED_ITEMS } from '@/types/game';
import { getPaperStyle, getPriorityBadge, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { mergerOfferNewsId } from '@/lib/playerPartyPolitics';
import { filterDecisionHeadline } from '@/lib/feedDecisionFilter';
import { contrastWithPaperText, relativeLuminance } from '@/lib/resultsAtlas';
import '../app/campaign-desk.css';

/**
 * The weekly edition.
 *
 * Renders the week's news as a calm newspaper front page: one generous Lead
 * Story followed by compact, expandable Wire rows. Paper assignment, ordering
 * and caps happen in `newsroom.buildWeeklyFeed`, so this component only paints
 * what the reducer decided — mastheads never reshuffle between weeks.
 */

const POLLING_ITEM_ID = /^polling-(?:week|trend):\d+:(\d+)$/;

/** Pick the preferred masthead ink when it is readable on its own chip, else a safe fallback. */
function readableOn(background: string, preferred: string): string {
  const bgLum = relativeLuminance(background);
  const fgLum = relativeLuminance(preferred);
  const ratio = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
  return ratio >= 4.5 ? preferred : contrastWithPaperText(background).color;
}

function pollingCandidateId(item: NewsItem): number | null {
  if (item.category !== 'polling') return null;
  const match = POLLING_ITEM_ID.exec(item.id);
  if (!match) return null;
  const candidateId = Number(match[1]);
  return Number.isSafeInteger(candidateId) ? candidateId : null;
}

function OutletMasthead({ paperName, style }: { paperName: string; style: NewsPaperStyle }) {
  const name = style.uppercase ? paperName.toUpperCase() : paperName;
  const isChip = style.headerLayout === 'topBar' || style.headerLayout === 'fullHeader';
  if (isChip) {
    return (
      <span
        className="desk-masthead-chip"
        style={{
          backgroundColor: style.headerBg,
          color: readableOn(style.headerBg, style.headerFg),
          fontFamily: style.headerFont,
        }}
      >
        {name}
      </span>
    );
  }
  return (
    <span className="desk-masthead-ruled" style={{ fontFamily: style.headerFont }}>
      {name}
    </span>
  );
}

interface StoryProps {
  item: NewsItem;
  style: NewsPaperStyle;
  paperName: string;
  onReviewMerger?: () => void;
  onShowOnMap?: (candidateId: number) => void;
}

function LeadStory({ item, style, paperName, onReviewMerger, onShowOnMap }: StoryProps) {
  const badge = getPriorityBadge(item.priority);
  const mapCandidateId = onShowOnMap ? pollingCandidateId(item) : null;

  return (
    <article className="desk-lead" aria-label={`${paperName}: ${item.text}`}>
      <span className="desk-lead-rule" style={{ backgroundColor: style.accent }} aria-hidden="true" />
      <div className="desk-lead-meta">
        <OutletMasthead paperName={paperName} style={style} />
        {badge && (
          <span
            className="desk-badge desk-badge-breaking"
            style={{ backgroundColor: badge.bg, color: contrastWithPaperText(badge.bg).color }}
          >
            {badge.label}
          </span>
        )}
        {item.dateline && <span className="desk-dateline">{item.dateline}</span>}
        {mapCandidateId !== null && onShowOnMap && (
          <button type="button" className="desk-map-btn" onClick={() => onShowOnMap(mapCandidateId)}>
            Show on map
          </button>
        )}
      </div>
      <h3
        className={`desk-lead-headline${style.style === 'tabloid' ? ' is-tabloid' : ''}`}
        style={{ fontFamily: style.headlineFont }}
      >
        {item.text}
      </h3>
      {item.detail && (
        <p className="desk-lead-detail" style={{ fontFamily: style.bodyFont }}>
          {item.detail}
        </p>
      )}
      {onReviewMerger && (
        <div className="desk-merger-row">
          <button type="button" className="site-btn-action desk-merger-btn" onClick={onReviewMerger}>
            Review merger offer <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </article>
  );
}

function WireRow({ item, style, paperName, onReviewMerger, onShowOnMap }: StoryProps) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const detailRef = useRef<HTMLParagraphElement>(null);

  const bodyId = useId();
  const badge = getPriorityBadge(item.priority);
  const mapCandidateId = onShowOnMap ? pollingCandidateId(item) : null;
  useEffect(() => {
    if (expanded) return;
    const measure = () => {
      const headline = headlineRef.current;
      const detail = detailRef.current;
      const headlineClipped = !!headline && headline.scrollHeight > headline.clientHeight + 1;
      const detailClipped = !!detail && detail.scrollWidth > detail.clientWidth + 1;
      setOverflowing(headlineClipped || detailClipped);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [expanded, item.text, item.detail, style.style, style.bodyFont, style.headlineFont]);
  const canExpand = overflowing;

  return (
    <article
      className={`desk-wire${expanded ? ' is-expanded' : ''}${item.category === 'outcome' ? ' is-outcome' : ''}`}
      aria-label={`${paperName}: ${item.text}`}
    >
      <div className="desk-wire-body" id={bodyId}>
        <div className="desk-wire-meta">
          <OutletMasthead paperName={paperName} style={style} />
          {badge && (
            <span
              className="desk-badge desk-badge-breaking"
              style={{ backgroundColor: badge.bg, color: contrastWithPaperText(badge.bg).color }}
            >
              {badge.label}
            </span>
          )}
          {item.dateline && <span className="desk-dateline">{item.dateline}</span>}
          {mapCandidateId !== null && onShowOnMap && (
            <button type="button" className="desk-map-btn" onClick={() => onShowOnMap(mapCandidateId)}>
              Show on map
            </button>
          )}
        </div>
        <h3
          ref={headlineRef}
          className={`desk-wire-headline${style.style === 'tabloid' ? ' is-tabloid' : ''}`}
          style={{ fontFamily: style.headlineFont }}
        >
          {item.text}
        </h3>
        {item.detail && (
          <p ref={detailRef} className="desk-wire-detail" style={{ fontFamily: style.bodyFont }} title={item.detail}>
            {item.detail}
          </p>
        )}
        {onReviewMerger && (
          <div className="desk-merger-row">
            <button type="button" className="site-btn-action desk-merger-btn" onClick={onReviewMerger}>
              Review merger offer <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
        {canExpand && (
          <button
            type="button"
            className="desk-wire-toggle"
            aria-expanded={expanded}
            aria-controls={bodyId}
            aria-label={`${expanded ? 'Show less' : 'Read more'}: ${item.text}`}
            onClick={() => setExpanded(open => !open)}
          >
            {expanded ? 'Show less' : 'Read more'}
            <svg className="desk-wire-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </article>
  );
}

interface NewsFeedProps {
  onReviewMerger?: () => void;
  /** Optional: switch the projection stage to this polling story's party. */
  onShowOnMap?: (candidateId: number) => void;
}

export default function NewsFeed({ onReviewMerger, onShowOnMap }: NewsFeedProps) {
  const { state } = useGame();
  const offer = state.playerPartyPolitics?.merger;
  const offerId = offer?.stage === 'offered' ? mergerOfferNewsId(offer) : undefined;
  const items = filterDecisionHeadline(
    state.politicalNews, state.pendingPlayerEvent, state.pendingEventContext,
  ).slice(0, MAX_FEED_ITEMS);
  if (items.length === 0) return null;

  const [lead, ...wires] = items;

  return (
    <section className="desk-edition" aria-label="Weekly edition">
      {lead && (
        <LeadStory
          item={lead}
          style={getPaperStyle(lead.paperKey, lead.paperName)}
          paperName={lead.paperName ?? 'The Daily News'}
          onReviewMerger={lead.id === offerId ? onReviewMerger : undefined}
          onShowOnMap={onShowOnMap}
        />
      )}

      {wires.length > 0 && (
        <div className="desk-wire-list">
          {wires.map(item => (
            <WireRow
              key={item.id}
              item={item}
              style={getPaperStyle(item.paperKey, item.paperName)}
              paperName={item.paperName ?? 'The Daily News'}
              onReviewMerger={item.id === offerId ? onReviewMerger : undefined}
              onShowOnMap={onShowOnMap}
            />
          ))}
        </div>
      )}
    </section>
  );
}
