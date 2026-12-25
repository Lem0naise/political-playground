import { useId, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { NewsItem, NewsItemCategory } from '@/types/game';
import { getPaperStyle, getPriorityBadge, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { mergerOfferNewsId } from '@/lib/playerPartyPolitics';
import { contrastWithPaperText, relativeLuminance } from '@/lib/resultsAtlas';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import '../app/campaign-desk.css';

/**
 * The weekly edition.
 *
 * Renders the week's news as a calm newspaper front page: one generous Lead
 * Story followed by compact, expandable Wire rows. Paper assignment, ordering
 * and caps happen in `newsroom.buildWeeklyFeed`, so this component only paints
 * what the reducer decided — mastheads never reshuffle between weeks.
 */

const DETAIL_TOGGLE_LIMIT = 56;
const HEADLINE_TOGGLE_LIMIT = 84;
const POLLING_ITEM_ID = /^polling-(?:week|trend):\d+:(\d+)$/;

const CATEGORY_LABELS: Record<NewsItemCategory, string> = {
  policy: 'Policy',
  'local-election': 'Local',
  dissolution: 'Dissolution',
  leadership: 'Leadership',
  split: 'Split',
  merger: 'Merger',
  formation: 'Formation',
  coalition: 'Coalition',
  polling: 'Poll',
  trend: 'Trend',
  event: 'Event',
  gaffe: 'Gaffe',
  boost: 'Boost',
  government: 'Government',
  drift: 'Drift',
  flavor: 'Color',
  story: 'Story',
  outcome: 'Outcome',
  ambient: 'Wire',
};

function categoryLabel(category: NewsItemCategory | undefined): string {
  return category ? CATEGORY_LABELS[category] ?? 'Wire' : 'Wire';
}

/** Pick the preferred masthead ink when it is readable on its own chip, else a safe fallback. */
function readableOn(background: string, preferred: string): string {
  const bgLum = relativeLuminance(background);
  const fgLum = relativeLuminance(preferred);
  const ratio = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
  return ratio >= 4.5 ? preferred : contrastWithPaperText(background).color;
}

function storyMetaFor(item: NewsItem): string | null {
  if (!item.storyTitle) return null;
  const progress = item.storyWeek !== undefined && item.storyTotalWeeks !== undefined
    ? `Pt ${item.storyWeek}/${item.storyTotalWeeks}`
    : '';
  return [item.storyTitle, progress].filter(Boolean).join(' · ');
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
      <span className="desk-masthead-dot" style={{ backgroundColor: style.accent }} aria-hidden="true" />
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
  const meta = storyMetaFor(item);
  const mapCandidateId = onShowOnMap ? pollingCandidateId(item) : null;

  return (
    <article className="desk-lead" aria-label={`${paperName}: ${item.text}`}>
      <span className="desk-lead-rule" style={{ backgroundColor: style.accent }} aria-hidden="true" />
      <div className="desk-lead-meta">
        <OutletMasthead paperName={paperName} style={style} />
        <span className="desk-dot" aria-hidden="true">·</span>
        <span className={`desk-category${item.category === 'outcome' ? ' is-outcome' : ''}`}>
          {categoryLabel(item.category)}
        </span>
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
      {meta && <p className="desk-story-meta">{meta}</p>}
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
  const bodyId = useId();
  const badge = getPriorityBadge(item.priority);
  const meta = storyMetaFor(item);
  const category = categoryLabel(item.category);
  const mapCandidateId = onShowOnMap ? pollingCandidateId(item) : null;
  const canExpand = Boolean(meta)
    || (item.detail?.length ?? 0) > DETAIL_TOGGLE_LIMIT
    || item.text.length > HEADLINE_TOGGLE_LIMIT;

  return (
    <article
      className={`desk-wire${expanded ? ' is-expanded' : ''}${item.category === 'outcome' ? ' is-outcome' : ''}`}
      aria-label={`${paperName}: ${item.text}`}
    >
      <span className="desk-wire-spine" style={{ backgroundColor: style.accent }} aria-hidden="true" />
      <div className="desk-wire-body" id={bodyId}>
        <div className="desk-wire-meta">
          <OutletMasthead paperName={paperName} style={style} />
          <span className="desk-dot" aria-hidden="true">·</span>
          <span className={`desk-category${item.category === 'outcome' ? ' is-outcome' : ''}`}>{category}</span>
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
          className={`desk-wire-headline${style.style === 'tabloid' ? ' is-tabloid' : ''}`}
          style={{ fontFamily: style.headlineFont }}
        >
          {item.text}
        </h3>
        {item.detail && (
          <p className="desk-wire-detail" style={{ fontFamily: style.bodyFont }} title={item.detail}>
            {item.detail}
          </p>
        )}
        {expanded && meta && <p className="desk-story-meta">{meta}</p>}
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
  const editionTitleId = useId();
  const offer = state.playerPartyPolitics?.merger;
  const offerId = offer?.stage === 'offered' ? mergerOfferNewsId(offer) : undefined;
  const items = state.politicalNews;
  if (items.length === 0) return null;

  const [lead, ...wires] = items;
  const preCampaign = state.currentPoll === 0;
  const editionDate = campaignDate(
    campaignWeekAt(state.completedCampaignWeeks, Math.max(1, state.currentPoll))
  );

  return (
    <section className="desk-edition site-card" aria-labelledby={editionTitleId}>
      <header className="desk-edition-header">
        <h2 id={editionTitleId} className="desk-edition-title">
          {preCampaign ? 'PRE-CAMPAIGN' : 'WEEKLY EDITION'}
        </h2>
        <span className="desk-edition-dot" aria-hidden="true">·</span>
        <span className="desk-edition-meta site-tabular">{editionDate}</span>
        <span className="desk-edition-dot" aria-hidden="true">·</span>
        <span className="desk-edition-count site-tabular">
          {items.length} {items.length === 1 ? 'story' : 'stories'}
        </span>
      </header>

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
