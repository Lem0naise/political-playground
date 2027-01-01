import { useMapPinch } from '@/hooks/useMapPinch';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ATLAS_REVEAL_SETTLE_MS, type AtlasRevealPlan, type AtlasRevealProgress } from '@/lib/atlasReveal';
import {
  clamp,
  computeShareScale,
  fillForUnit,
  filterSearchItems,
  findNeighborUnit,
  firstChoiceShare,
  hexToRgb,
  LEAD_MAX,
  leadText,
  memberPaths,
  partyHighlightDistricts,
  mixRgb,
  INK_RAMP_DARK,
  INK_RAMP_LIGHT,
  PAPER_RGB_DARK,
  PAPER_RGB_LIGHT,
  rgbCss,
  ticksForShareScale,
  unitById,
  unitsForLevel,
  winnerModeNoun,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasModel,
  type AtlasSearchItem,
  type AtlasUnit,
} from '@/lib/resultsAtlas';

interface ViewState {
  cx: number;
  cy: number;
  w: number;
}

/** Maximum zoom-in relative to the fitted whole-map view. */
const MAX_ZOOM = 30;

interface AtlasShapesProps {
  model: AtlasModel;
  detail: AtlasDetailLevel;
  mode: AtlasColorMode;
  partyKey: string | null;
  shareScale: number;
  isDark: boolean;
  externalRevealing?: boolean;
  declaredIds?: ReadonlySet<string> | null;
  justDeclaredIds?: ReadonlySet<string> | null;
  finalDeclaredId?: string | null;
}

const AtlasShapes = React.memo(function AtlasShapes({
  model,
  detail,
  mode,
  partyKey,
  shareScale,
  isDark,
  externalRevealing = false,
  declaredIds = null,
  justDeclaredIds = null,
  finalDeclaredId = null,
}: AtlasShapesProps) {
  if (detail === 'district') {
    return (
      <>
        {model.districts.map(d => {
          const classes = ['atlas-shape'];
          if (externalRevealing) {
            if (!declaredIds?.has(d.id)) classes.push('is-undeclared');
            else if (justDeclaredIds?.has(d.id)) classes.push('is-just-declared');
            if (finalDeclaredId === d.id) classes.push('is-final-region');
          }
          return (
            <path
              key={d.id}
              data-id={d.id}
              d={d.path}
              className={classes.join(' ')}
              fill={fillForUnit(d, mode, partyKey, shareScale, model.partyMap, isDark)}
            />
          );
        })}
      </>
    );
  }
  const units = unitsForLevel(model, detail);
  return (
    <>
      {units.flatMap(g => {
        if (g.level === 'district') return [];
        const fill = fillForUnit(g, mode, partyKey, shareScale, model.partyMap, isDark);
        return g.members.map(m => (
          <path
            key={`${g.id}:${m.id}`}
            data-id={g.id}
            d={m.path}
            className="atlas-shape atlas-shape-agg"
            fill={fill}
          />
        ));
      })}
    </>
  );
});

interface AtlasMapStageProps {
  model: AtlasModel;
  detail: AtlasDetailLevel;
  mode: AtlasColorMode;
  partyKey: string | null;
  highlightPartyKey: string | null;
  selectedId: string | null;
  showLabels: boolean;
  isDark: boolean;
  focusMapToken: number;
  zoomRequest: { id: string; level: AtlasDetailLevel; kind: 'zoom' | 'pan'; token: number } | null;
  /** Optional district IDs belonging to an active regional ground-game focus. */
  focusedDistrictIds?: ReadonlySet<string> | null;
  onSelectUnit: (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; pan?: boolean; focusCard?: boolean }) => void;
  onClearSelection: (focusMap?: boolean) => void;
  onToggleLabels: () => void;
  onToggleHighlightParty: (partyKey: string) => void;
  /** Layout variant: full-screen 'atlas' (default) or compact embedded 'desk'. */
  variant?: 'atlas' | 'desk';
  /** Root landmark tag. Defaults to a section so the results shell owns the main landmark. */
  as?: 'main' | 'section';
  /** Copy tense for tooltips and live announcements. Defaults to 'final' for 'atlas' and 'projected' for 'desk'. */
  tense?: 'final' | 'projected';
  /** Declaration Night reveal plan. Omit for static maps, including the Campaign Desk stage. */
  revealPlan?: AtlasRevealPlan | null;
  /** Incrementing token identifying the current reveal run. */
  revealRun?: number;
  /** Whether the current reveal run should play. */
  revealActive?: boolean;
  /** Multiplier for reveal speed (increased by tapping/clicking the screen). */
  revealSpeed?: number;
  /** A district polygon to flip immediately when clicked or selected while awaiting declaration. */
  revealNow?: { districtId: string; token: number } | null;
  onRevealProgress?: (progress: AtlasRevealProgress) => void;
  onRevealComplete?: () => void;
  onSkipReveal?: () => void;
  /**
   * Externally driven declaration reveal (presidential state/region results):
   * the parent owns the timer and passes the current declared-id sets.
   */
  externalReveal?: {
    active: boolean;
    declaredIds: ReadonlySet<string>;
    justDeclaredIds: ReadonlySet<string>;
    finalId?: string | null;
  } | null;
  /** Optional metric words for non-seat maps (defaults to seat/seats). */
  metric?: { one: string; many: string };
  /** Optional share label for non-first-choice maps (defaults to first-choice share). */
  shareNoun?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] ?? c));
}

function buildTooltipContent(
  unit: AtlasUnit,
  mode: AtlasColorMode,
  partyKey: string | null,
  model: AtlasModel,
  tense: 'final' | 'projected',
  undeclared = false,
  shareNoun = 'first-choice share',
): { title: string; sub: string } {
  if (undeclared) return { title: unit.name, sub: 'Awaiting declaration' };
  const isProjected = tense === 'projected';
  if (!unit.hasResult) {
    return { title: unit.name, sub: isProjected ? 'No projection recorded' : 'No result recorded' };
  }
  const { partyMap, unitWords } = model;
  if (unit.level === 'district') {
    const winner = unit.winnerId ? partyMap.get(unit.winnerId) : undefined;
    const firstVoteWinner = unit.firstVoteWinnerId ? partyMap.get(unit.firstVoteWinnerId) : undefined;
    const leader = unit.leaderId ? partyMap.get(unit.leaderId) : undefined;
    const runnerUp = unit.runnerUpId ? partyMap.get(unit.runnerUpId) : undefined;
    const localLeader = leader ?? winner ?? firstVoteWinner;
    const localShare = localLeader ? unit.shares[localLeader.key] ?? 0 : 0;
    const sntvWinners = unit.method === 'sntv'
      ? unit.winnerIds.map(key => partyMap.get(key)?.short).filter((name): name is string => !!name)
      : [];
    const sntvText = unit.method === 'sntv'
      ? sntvWinners.length
        ? `${sntvWinners.length} elected (1 seat each): ${sntvWinners.join(', ')}`
        : 'no candidates elected'
      : '';
    const blockPr = model.isBlockVote && unit.method === 'pr';
    const blockPrText = blockPr
      ? unit.winnerIds
        .map(key => {
          const party = partyMap.get(key)?.short;
          const seats = unit.winnerSeatCounts[key] ?? 0;
          return party && seats > 0 ? `${party} ${seats}` : '';
        })
        .filter(Boolean)
        .join(', ')
      : '';
    const closeRace = winner && !model.presidential
      ? unit.method === 'sntv'
        ? sntvText
        : blockPr
          ? (blockPrText ? `seats: ${blockPrText}` : 'proportional seats')
        : model.isBlockVote && unit.winnerSeats > 1
        ? `${winner.short} ${isProjected ? 'leads for' : 'won'} ${unit.winnerSeats} seats`
        : model.mixedMember
          ? `${winner.short} ${isProjected ? 'leads' : 'elected'}`
          : model.isFptp
            ? `${winner.short} ${isProjected ? 'leads' : 'won'}`
            : model.nationalList
              ? `${winner.short} leads local vote`
              : model.isCompensatoryPr
                ? `${winner.short} leads regional list seats`
                : `${winner.short} leads ${unit.groupName ?? 'region'} seats`
      : '';
    const blockClause = model.isBlockVote && !blockPr && winner
      ? ` · ${winner.short} ${isProjected ? 'leads for' : 'wins'} ${unit.winnerSeats} ${unit.winnerSeats === 1 ? 'seat' : 'seats'}`
      : blockPr && blockPrText
        ? ` · seats: ${blockPrText}`
        : '';
    if (mode === 'share' && partyKey) {
      const p = partyMap.get(partyKey);
      const val = firstChoiceShare(unit, partyKey);
      if (val === null) {
        return { title: unit.name, sub: `${p?.party ?? 'Party'} not on ballot here` };
      }
      const shareLabel = model.presidential ? shareNoun : 'first-choice';
      return {
        title: unit.name,
        sub: `${p?.short ?? 'Party'} ${val.toFixed(1)}% ${shareLabel}${closeRace ? ` · ${closeRace}` : ''}`,
      };
    }
    if (mode === 'lead') {
      return {
        title: unit.name,
        sub: runnerUp
          ? `+${leadText(unit.lead)} pts (${localLeader?.short ?? ''} over ${runnerUp.short})`
          : `${localLeader?.short ?? (isProjected ? 'Leader' : 'Winner')} unopposed`,
      };
    }
    if (model.presidential) {
      const metric = model.presidential.metric;
      const metricText = unit.metricValue
        ? ` · ${unit.metricValue} ${unit.metricValue === 1 ? metric.one : metric.many}`
        : '';
      return {
        title: unit.name,
        sub: `${localLeader?.short ?? leader?.short ?? ''} ${localShare.toFixed(1)}%${metricText}${runnerUp ? ` · +${leadText(unit.lead)} over ${runnerUp.short}` : ''}`,
      };
    }
    if (model.mixedMember && !winner && firstVoteWinner) {
      const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
      const secondVote = model.config.mixedMember?.voteLabels?.second ?? 'second vote';
      const electorateWord = model.unitWords.district.one;
      return {
        title: unit.name,
        sub: isProjected
          ? `${firstVoteWinner.short} ${localShare.toFixed(1)}% ${firstVote} · seat not covered by ${secondVote}s`
          : `${firstVoteWinner.short} ${localShare.toFixed(1)}% ${firstVote} · won ${electorateWord}, no seat (${secondVote} entitlement exhausted)`,
      };
    }
    if (model.mixedMember && winner) {
      const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
      return {
        title: unit.name,
        sub: `${winner.short} ${localShare.toFixed(1)}% ${firstVote}${runnerUp ? ` · +${leadText(unit.lead)} over ${runnerUp.short}` : ''} · ${isProjected ? 'projected MP' : 'elected MP'}`,
      };
    }
    if (unit.method === 'sntv') {
      return {
        title: unit.name,
        sub: `${localLeader?.short ?? ''} ${localShare.toFixed(1)}% top vote · ${sntvText}${runnerUp ? ` · +${leadText(unit.lead)} over ${runnerUp.short}` : ''}`,
      };
    }
    return {
      title: unit.name,
      sub: model.isFptp
        ? `${localLeader?.short ?? ''} ${localShare.toFixed(1)}%${blockClause}${runnerUp ? ` · +${leadText(unit.lead)} over ${runnerUp.short}` : ''}`
        : model.nationalList
          ? `${localLeader?.short ?? ''} ${localShare.toFixed(1)}% local vote · nationwide seat allocation`
          : `${localLeader?.short ?? '—'} ${localShare.toFixed(1)}% local vote${winner ? ` · ${winner.short} leads ${unit.groupName ?? 'region'} seats` : ''}`,
    };
  }

  // Aggregate unit (region or nation).
  const seatLeader = unit.seatLeaderId ? partyMap.get(unit.seatLeaderId) : undefined;
  const memberWord = unit.members.length === 1 ? unitWords.district.one : unitWords.district.many;
  if (mode === 'share' && partyKey) {
    const p = partyMap.get(partyKey);
    const val = firstChoiceShare(unit, partyKey);
    if (val === null) {
      return { title: unit.name, sub: `${p?.party ?? 'Party'} not on ballot here` };
    }
    return {
      title: unit.name,
      sub: `${p?.short ?? 'Party'} ${val.toFixed(1)}% first-choice · ${unit.members.length} ${memberWord}`,
    };
  }
  if (mode === 'lead') {
    const ru = unit.runnerUpId ? partyMap.get(unit.runnerUpId) : undefined;
    return {
      title: unit.name,
      sub: ru ? `Vote lead +${leadText(unit.lead)} pts vs ${ru.short}` : `Vote lead +${leadText(unit.lead)} pts`,
    };
  }
  const leaderSeats = seatLeader ? unit.seats[seatLeader.key] ?? 0 : 0;
  return {
    title: unit.name,
    sub: `${seatLeader?.short ?? 'Leader'} ${isProjected ? 'leads seats' : 'most seats'} (${leaderSeats} of ${unit.totalSeats}) · vote lead +${leadText(unit.lead)} pts`,
  };
}

export default function AtlasMapStage({
  model,
  detail,
  mode,
  partyKey,
  highlightPartyKey,
  selectedId,
  showLabels,
  isDark,
  focusMapToken,
  zoomRequest,
  focusedDistrictIds = null,
  onSelectUnit,
  onClearSelection,
  onToggleLabels,
  onToggleHighlightParty,
  variant = 'atlas',
  as,
  tense,
  revealPlan = null,
  revealRun = 0,
  revealActive = false,
  revealSpeed = 1,
  revealNow = null,
  onRevealProgress,
  onRevealComplete,
  onSkipReveal,
  externalReveal = null,
  metric,
  shareNoun = 'first-choice share',
}: AtlasMapStageProps) {
  const metricOne = metric?.one ?? 'seat';
  const metricMany = metric?.many ?? 'seats';
  const isDesk = variant === 'desk';
  const externalRevealing = !!externalReveal?.active && detail === 'district';
  const isRevealing = !!revealActive && !!revealRun && !!revealPlan && detail === 'district';
  const revealingNow = isRevealing || externalRevealing;
  const RootTag = as ?? 'section';
  const effectiveTense: 'final' | 'projected' = tense ?? (isDesk ? 'projected' : 'final');

  const stageRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const patternRef = useRef<SVGPatternElement>(null);
  const hoverLineRef = useRef<SVGPathElement>(null);
  const pulseRef = useRef<SVGPathElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const revealControllerRef = useRef<{ revealDistrict: (districtId: string) => void } | null>(null);
  const revealCallbacksRef = useRef({ onRevealProgress, onRevealComplete });
  revealCallbacksRef.current = { onRevealProgress, onRevealComplete };
  const revealSpeedRef = useRef(revealSpeed);
  revealSpeedRef.current = revealSpeed;
  const lastRevealNowTokenRef = useRef(0);

  const viewRef = useRef<ViewState | null>(null);
  const fitRef = useRef<ViewState | null>(null);
  const animRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const hoverIdRef = useRef<string | null>(null);
  const lastPinchAtRef = useRef<number>(-Infinity);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startView: ViewState;
    moved: boolean;
    pressedId: string | null;
  } | null>(null);

  // Collapse the legend by default when it would cover too much of the map
  // (many parties on desktop, and always on mobile where it is a sheet).
  const [legendOpen, setLegendOpen] = useState(() =>
    typeof window !== 'undefined'
    && window.matchMedia('(min-width: 1024px)').matches
    && model.seatParties.length <= 6);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [deskSearchExpanded, setDeskSearchExpanded] = useState(false);
  const [activeOptionIdx, setActiveOptionIdx] = useState(0);
  const [liveMsg, setLiveMsg] = useState('');

  // Keep latest props in refs for imperative handlers/labels.
  const latestRef = useRef({ model, detail, mode, partyKey, selectedId, showLabels, effectiveTense, isDesk });
  latestRef.current = { model, detail, mode, partyKey, selectedId, showLabels, effectiveTense, isDesk };

  const shareScale = useMemo(
    () => (mode === 'share' ? computeShareScale(model, detail, partyKey) : 0),
    [model, detail, mode, partyKey],
  );

  const selectedPaths = useMemo(
    () => memberPaths(model, detail, selectedId),
    [model, detail, selectedId],
  );
  const selectedOverlayD = selectedPaths.join(' ');

  const focusedOverlayD = useMemo(() => {
    if (!focusedDistrictIds || focusedDistrictIds.size === 0) return '';
    return model.districts
      .filter(d => focusedDistrictIds.has(d.id))
      .map(d => d.path)
      .join(' ');
  }, [model.districts, focusedDistrictIds]);

  const highlightParty = highlightPartyKey ? model.partyMap.get(highlightPartyKey) : undefined;
  const highlightDistricts = useMemo(
    () => (highlightPartyKey
      ? partyHighlightDistricts(model, highlightPartyKey)
      : []),
    [model, highlightPartyKey],
  );
  const highlightSeats = model.presidential
    ? (highlightParty?.metricValue ?? highlightDistricts.length)
    : highlightDistricts.reduce((sum, district) =>
        sum + (highlightPartyKey ? district.winnerSeatCounts[highlightPartyKey] ?? 0 : 0), 0);
  const highlightOverlayD = useMemo(
    () => highlightDistricts.map(d => d.path).join(' '),
    [highlightDistricts],
  );
  const hasPartyHighlight = !!highlightParty && highlightDistricts.length > 0;

  const stageSize = useCallback(() => {
    const el = stageRef.current;
    if (!el) return { W: 800, H: 600 };
    const r = el.getBoundingClientRect();
    return { W: Math.max(120, r.width), H: Math.max(120, r.height) };
  }, []);

  const computeFit = useCallback((): ViewState => {
    const { W, H } = stageSize();
    const b = latestRef.current.model.bounds;
    const desk = latestRef.current.isDesk;
    const padX = desk ? 0.08 : W < 640 ? 0.08 : 0.14;
    const padY = desk ? 0.1 : W < 640 ? 0.1 : 0.1;
    const availW = Math.max(0.2, 1 - padX * 2);
    const availH = Math.max(0.2, 1 - padY * 2);
    const scaleX = b.w / availW;
    const scaleY = (b.h * (W / H)) / availH;
    const w = Math.max(1, scaleX, scaleY);
    return {
      cx: b.minX + b.w / 2,
      cy: b.minY + b.h / 2,
      w,
    };
  }, [stageSize]);

  const clampView = useCallback((v: ViewState): ViewState => {
    const fit = fitRef.current ?? computeFit();
    const b = latestRef.current.model.bounds;
    const { W, H } = stageSize();
    const minW = Math.max(12, fit.w / MAX_ZOOM);
    const maxW = fit.w;
    const w = clamp(v.w, minW, maxW);
    const h = w * (H / W);
    const padX = w * 0.22;
    const padY = h * 0.22;
    const cx = w >= fit.w - 0.5 ? fit.cx : clamp(v.cx, b.minX - padX, b.maxX + padX);
    const cy = w >= fit.w - 0.5 ? fit.cy : clamp(v.cy, b.minY - padY, b.maxY + padY);
    return { cx, cy, w };
  }, [computeFit, stageSize]);

  const drawLabels = useCallback(() => {
    const container = labelsRef.current;
    const v = viewRef.current;
    const fit = fitRef.current;
    if (!container || !v || !fit) return;
    const { model: m, detail: d, selectedId: selId, showLabels: labelsOn } = latestRef.current;
    const { W, H } = stageSize();
    const h = v.w * (H / W);
    const x0 = v.cx - v.w / 2;
    const y0 = v.cy - h / 2;
    const sx = (x: number) => ((x - x0) / v.w) * W;
    const sy = (y: number) => ((y - y0) / h) * H;
    const zoom = fit.w / v.w;

    const nodes: string[] = [];
    const placed: Array<{ x: number; y: number; w: number }> = [];

    const tryPlace = (x: number, y: number, text: string, cls: string, charW: number, minYGap: number) => {
      const X = sx(x);
      const Y = sy(y);
      if (X < -90 || X > W + 90 || Y < -20 || Y > H + 20) return false;
      const wpx = text.length * charW + 12;
      if (placed.some(p => Math.abs(p.x - X) < (p.w + wpx) / 2 && Math.abs(p.y - Y) < minYGap)) return false;
      placed.push({ x: X, y: Y, w: wpx });
      nodes.push(`<span class="atlas-lbl ${cls}" style="left:${X.toFixed(1)}px;top:${Y.toFixed(1)}px">${escapeHtml(text)}</span>`);
      return true;
    };

    if (labelsOn) {
      if (d === 'nation' && m.nationAnchors.length > 0) {
        for (const a of m.nationAnchors) {
          tryPlace(a.x, a.y, a.label, 'atlas-lbl-nation', 8.5, 22);
        }
      } else if (d === 'region' && m.regionAnchors.length > 0) {
        for (const a of m.regionAnchors) {
          tryPlace(a.x, a.y, a.label, 'atlas-lbl-region', 6.5, 17);
        }
      } else if (d === 'district') {
        const showDistrictLabels = zoom >= 2.05 || (m.regionAnchors.length === 0 && m.districts.length <= 60);
        if (zoom < 2.05 && m.regionAnchors.length > 0) {
          for (const a of m.regionAnchors) {
            tryPlace(a.x, a.y, a.label, 'atlas-lbl-region small', 6.1, 16);
          }
        } else if (showDistrictLabels) {
          let count = 0;
          const limit = zoom >= 2.05 ? 45 : 60;
          for (const dist of m.byWeight) {
            if (dist.id === selId || dist.method === 'sntv') continue;
            if (count >= limit) break;
            if (tryPlace(dist.anchor.x, dist.anchor.y, dist.name, 'atlas-lbl-district', 5.6, zoom >= 2.05 ? 14 : 16)) {
              count++;
            }
          }
        }
        // Nationwide SNTV constituencies are shown in labelled inset panels
        // and keep their names visible at every zoom level.
        for (const dist of m.districts) {
          if (dist.method !== 'sntv') continue;
          tryPlace(dist.anchor.x, dist.anchor.y, dist.name, 'atlas-lbl-district', 5.6, 14);
        }
      }
    }

    // Selected unit pill is always shown, even when place names toggle is off.
    if (selId) {
      const selUnit = unitById(m, d, selId);
      if (selUnit) {
        const X = sx(selUnit.anchor.x);
        const Y = sy(selUnit.anchor.y);
        if (X >= -120 && X <= W + 120 && Y >= -40 && Y <= H + 60) {
          nodes.push(`<span class="atlas-lbl atlas-lbl-selected" style="left:${X.toFixed(1)}px;top:${Y.toFixed(1)}px">${escapeHtml(selUnit.name)}</span>`);
        }
      }
    }

    container.innerHTML = nodes.join('');
  }, [stageSize]);

  const applyView = useCallback((v: ViewState) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { W, H } = stageSize();
    const h = v.w * (H / W);
    const x0 = v.cx - v.w / 2;
    const y0 = v.cy - h / 2;
    viewRef.current = v;
    svg.setAttribute('viewBox', `${x0.toFixed(2)} ${y0.toFixed(2)} ${v.w.toFixed(2)} ${h.toFixed(2)}`);

    // Keep hatch pattern at constant ~6.5 screen pixels across all zoom levels.
    if (patternRef.current) {
      const unitsPerPx = v.w / Math.max(1, W);
      const scale = Math.max(0.1, unitsPerPx * 6.5);
      patternRef.current.setAttribute('patternTransform', `rotate(45) scale(${scale.toFixed(4)})`);
    }

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      drawLabels();
    });
  }, [drawLabels, stageSize]);

  const cancelAnim = useCallback(() => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      animRef.current = 0;
    }
  }, []);

  const animateTo = useCallback((targetRaw: ViewState) => {
    cancelAnim();
    const target = clampView(targetRaw);
    const start = viewRef.current ?? target;
    if (prefersReducedMotion()) {
      applyView(target);
      return;
    }
    const t0 = performance.now();
    const dur = 230;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - k, 3);
      applyView({
        cx: start.cx + (target.cx - start.cx) * ease,
        cy: start.cy + (target.cy - start.cy) * ease,
        w: start.w + (target.w - start.w) * ease,
      });
      if (k < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        animRef.current = 0;
      }
    };
    animRef.current = requestAnimationFrame(step);
  }, [applyView, cancelAnim, clampView]);

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number, dx = 0, dy = 0) => {
    const v = viewRef.current;
    const svg = svgRef.current;
    if (!v || !svg) return;
    cancelAnim();
    const { W, H } = stageSize();
    const rect = svg.getBoundingClientRect();
    const px = clientX !== undefined ? (clientX - rect.left) / Math.max(1, rect.width) : 0.5;
    const py = clientY !== undefined ? (clientY - rect.top) / Math.max(1, rect.height) : 0.5;
    const h = v.w * (H / W);
    const wx = v.cx - v.w / 2 + px * v.w;
    const wy = v.cy - h / 2 + py * h;
    const fit = fitRef.current ?? computeFit();
    const nextW = clamp(v.w / factor, Math.max(12, fit.w / MAX_ZOOM), fit.w);
    const nextH = nextW * (H / W);
    const next = clampView({
      cx: wx - (px - 0.5 + dx / Math.max(1, rect.width)) * nextW,
      cy: wy - (py - 0.5 + dy / Math.max(1, rect.height)) * nextH,
      w: nextW,
    });
    applyView(next);
  }, [applyView, cancelAnim, clampView, computeFit, stageSize]);

  const resetView = useCallback(() => {
    const fit = computeFit();
    fitRef.current = fit;
    animateTo(fit);
  }, [animateTo, computeFit]);

  const revealUnit = useCallback((unit: AtlasUnit, kind: 'zoom' | 'pan') => {
    const fit = fitRef.current ?? computeFit();
    const v = viewRef.current ?? fit;
    const { W, H } = stageSize();

    if (kind === 'zoom') {
      const targetW = unit.level === 'district'
        ? clamp(
            Math.max(unit.bbox.w * 3.4, unit.bbox.h * 3.4 * (W / H), fit.w * 0.17),
            fit.w * 0.14,
            fit.w * 0.94,
          )
        : clamp(
            Math.max((unit.bbox.w + 110) * 1.22, (unit.bbox.h + 110) * 1.22 * (W / H), fit.w * 0.3),
            fit.w * 0.22,
            fit.w,
          );
      const targetH = targetW * (H / W);
      animateTo({
        cx: unit.anchor.x,
        cy: unit.anchor.y + targetH * 0.03,
        w: targetW,
      });
      return;
    }

    // Pan only when anchor would be hidden under search/legend or outside stage.
    const h = v.w * (H / W);
    const x0 = v.cx - v.w / 2;
    const y0 = v.cy - h / 2;
    const sx = ((unit.anchor.x - x0) / v.w) * W;
    const sy = ((unit.anchor.y - y0) / h) * H;
    const desk = latestRef.current.isDesk;
    const inSearch = desk ? sx < 64 && sy < 56 : sx < 350 && sy < 74;
    const inLegend = desk ? sy > H - 56 : W >= 1024 && sx < 326 && sy > H - 200;
    const outside = sx < 24 || sx > W - 56 || sy < 24 || sy > H - 24;
    if (inSearch || inLegend || outside) {
      animateTo({ cx: unit.anchor.x, cy: unit.anchor.y, w: v.w });
    }
  }, [animateTo, computeFit, stageSize]);

  const clearHover = useCallback(() => {
    hoverIdRef.current = null;
    if (hoverLineRef.current) hoverLineRef.current.setAttribute('d', '');
    if (tooltipRef.current) tooltipRef.current.hidden = true;
  }, []);

  // Declaration Night: one rAF loop toggles precomputed paths by class, so
  // 650 SVG districts never go through React reconciliation on each tick.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const clearRevealDom = () => {
      svg.classList.remove('is-revealing');
      svg
        .querySelectorAll<SVGPathElement>('.atlas-shapes .atlas-shape.is-undeclared, .atlas-shapes .atlas-shape.is-just-declared')
        .forEach(path => path.classList.remove('is-undeclared', 'is-just-declared'));
      const pulse = pulseRef.current;
      if (pulse) {
        pulse.classList.remove('is-pulsing');
        pulse.setAttribute('d', '');
      }
    };

    if (externalRevealing) {
      revealControllerRef.current = null;
      return;
    }
    if (!revealActive || !revealRun || !revealPlan || detail !== 'district') {
      revealControllerRef.current = null;
      clearRevealDom();
      return;
    }

    const plan = revealPlan;
    const pathsById = new Map<string, SVGPathElement[]>();
    svg.querySelectorAll<SVGPathElement>('.atlas-shapes .atlas-shape[data-id]').forEach(path => {
      const id = path.getAttribute('data-id');
      if (!id) return;
      const list = pathsById.get(id) ?? [];
      list.push(path);
      pathsById.set(id, list);
    });
    if (!pathsById.size) {
      revealControllerRef.current = null;
      return;
    }

    svg.classList.add('is-revealing');
    for (const paths of pathsById.values()) {
      for (const path of paths) path.classList.remove('is-just-declared');
    }
    const queuedIds = new Set(plan.districtOrder);
    for (const [id, paths] of pathsById) {
      const undeclared = queuedIds.has(id);
      for (const path of paths) {
        if (undeclared) path.classList.add('is-undeclared');
        else path.classList.remove('is-undeclared');
      }
    }

    const counts: Record<string, number> = {};
    let declaredSeats = 0;
    let declaredCount = 0;
    let lastProgressAt = -Infinity;
    const declaredDistricts = new Set<string>();
    const awardedSteps = new Set<number>();
    const stepIndexByDistrict = new Map<string, number>();
    plan.steps.forEach((step, index) => {
      for (const id of step.districtIds) stepIndexByDistrict.set(id, index);
    });
    const lastIndex = plan.steps.length - 1;
    let finalePulsed = false;

    const flushProgress = (force = false) => {
      const now = performance.now();
      if (!force && now - lastProgressAt < 90) return;
      lastProgressAt = now;
      revealCallbacksRef.current.onRevealProgress?.({
        seats: { ...counts },
        declaredSeatTotal: declaredSeats,
        declaredCount,
      });
    };

    const triggerFinalePulse = (stepIndex: number) => {
      if (finalePulsed) return;
      finalePulsed = true;
      const step = plan.steps[stepIndex];
      const pulse = pulseRef.current;
      if (!step || !pulse) return;
      const d = step.districtIds
        .flatMap(id => pathsById.get(id) ?? [])
        .map(path => path.getAttribute('d') ?? '')
        .filter(Boolean)
        .join(' ');
      if (!d) return;
      pulse.setAttribute('d', d);
      pulse.classList.remove('is-pulsing');
      void pulse.getBoundingClientRect();
      pulse.classList.add('is-pulsing');
    };

    const declareDistrictPath = (id: string): boolean => {
      if (declaredDistricts.has(id)) return false;
      declaredDistricts.add(id);
      declaredCount += 1;
      const paths = pathsById.get(id);
      if (paths) {
        for (const path of paths) {
          path.classList.remove('is-undeclared');
          path.classList.add('is-just-declared');
        }
      }
      return true;
    };

    const awardSeats = (step: typeof plan.steps[number], stepIndex: number): boolean => {
      if (awardedSteps.has(stepIndex)) return false;
      awardedSteps.add(stepIndex);
      let changed = false;
      for (const [key, rawSeats] of Object.entries(step.seats)) {
        const seats = Math.max(0, Math.round(rawSeats));
        if (!seats) continue;
        counts[key] = (counts[key] ?? 0) + seats;
        declaredSeats += seats;
        changed = true;
      }
      return changed;
    };

    // Clicking or searching an undeclared seat reveals just that polygon. A
    // single-district step can award its seats immediately; a district-PR
    // region waits for the region wave so seats are never counted piecemeal.
    revealControllerRef.current = {
      revealDistrict: (districtId: string) => {
        const stepIndex = stepIndexByDistrict.get(districtId);
        if (stepIndex === undefined || awardedSteps.has(stepIndex)) return;
        if (!declareDistrictPath(districtId)) return;
        const step = plan.steps[stepIndex];
        if (step.districtIds.length === 1 && step.awardOnDemand !== false) {
          awardSeats(step, stepIndex);
          if (stepIndex === lastIndex) triggerFinalePulse(stepIndex);
        }
        flushProgress(true);
      },
    };

    let elapsed = 0;
    let lastFrame = performance.now();
    let cursor = 0;
    let raf = 0;

    const tick = (now: number) => {
      elapsed += Math.max(0, now - lastFrame) * Math.max(1, revealSpeedRef.current);
      lastFrame = now;
      let changed = false;
      while (cursor < plan.steps.length && elapsed >= plan.steps[cursor].atMs) {
        const step = plan.steps[cursor];
        let stepChanged = false;
        for (const id of step.districtIds) {
          if (declareDistrictPath(id)) stepChanged = true;
        }
        if (awardSeats(step, cursor)) stepChanged = true;
        if (cursor === lastIndex) triggerFinalePulse(cursor);
        if (stepChanged) changed = true;
        cursor += 1;
      }
      if (changed) flushProgress();
      if (cursor >= plan.steps.length && elapsed >= plan.totalMs + ATLAS_REVEAL_SETTLE_MS) {
        flushProgress(true);
        revealControllerRef.current = null;
        revealCallbacksRef.current.onRevealComplete?.();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      revealControllerRef.current = null;
      clearRevealDom();
    };
  }, [revealActive, revealRun, revealPlan, detail, externalRevealing]);

  // On-demand single-seat request from a click, arrow key or search selection.
  useLayoutEffect(() => {
    if (!revealNow || !isRevealing) return;
    if (lastRevealNowTokenRef.current === revealNow.token) return;
    lastRevealNowTokenRef.current = revealNow.token;
    revealControllerRef.current?.revealDistrict(revealNow.districtId);
  }, [revealNow, isRevealing]);

  // Init fit & ResizeObserver.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = computeFit();
    fitRef.current = fit;
    applyView(fit);

    const ro = new ResizeObserver(() => {
      const prevFit = fitRef.current;
      const prevView = viewRef.current;
      const wasAtFit = !prevFit || !prevView || Math.abs(prevView.w - prevFit.w) < 1.5;
      const nextFit = computeFit();
      fitRef.current = nextFit;
      applyView(wasAtFit ? nextFit : clampView(prevView));
    });
    ro.observe(stage);
    return () => {
      ro.disconnect();
      cancelAnim();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [model, applyView, cancelAnim, clampView, computeFit]);

  // Reset fit on detail change.
  useEffect(() => {
    clearHover();
    const fit = computeFit();
    fitRef.current = fit;
    applyView(fit);
  }, [detail, applyView, clearHover, computeFit]);

  // Redraw labels whenever selection / label toggle changes.
  useEffect(() => {
    drawLabels();
  }, [selectedId, showLabels, drawLabels]);

  // Handle focus return to map when closing detail card.
  useEffect(() => {
    if (focusMapToken > 0) {
      svgRef.current?.focus({ preventScroll: false });
    }
  }, [focusMapToken]);

  // Handle zoom/pan requests from parent (search, highlights, Places, clicks).
  useEffect(() => {
    if (!zoomRequest) return;
    const unit = unitById(model, zoomRequest.level, zoomRequest.id);
    if (!unit) return;
    revealUnit(unit, zoomRequest.kind);
  }, [zoomRequest, model, revealUnit]);

  // Live region announcements on selection change.
  const prevSelRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId === prevSelRef.current) return;
    prevSelRef.current = selectedId;
    if (!selectedId) {
      setLiveMsg('Result closed.');
      return;
    }
    const unit = unitById(model, detail, selectedId);
    if (!unit) return;
    if (!unit.hasResult) {
      setLiveMsg(`${unit.name} selected. No result recorded.`);
      return;
    }
    if (unit.level === 'district') {
      const winner = unit.winnerId ? model.partyMap.get(unit.winnerId) : undefined;
      const localLeader = (unit.leaderId ? model.partyMap.get(unit.leaderId) : undefined) ?? winner;
      const ru = unit.runnerUpId ? model.partyMap.get(unit.runnerUpId) : undefined;
      const localShare = localLeader ? unit.shares[localLeader.key] ?? 0 : 0;
      const leadClause = ru
        ? unit.lead < 0.1
          ? `less than 0.1 points ahead of ${ru.party}`
          : `${unit.lead.toFixed(1)} points ahead of ${ru.party}`
        : 'unopposed';
      if (model.mixedMember) {
        const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
        const secondVote = model.config.mixedMember?.voteLabels?.second ?? 'second vote';
        const electorateWord = model.unitWords.district.one;
        const firstVoteWinner = unit.firstVoteWinnerId ? model.partyMap.get(unit.firstVoteWinnerId) : undefined;
        setLiveMsg(winner
          ? `${unit.name} selected. ${winner.party} ${effectiveTense === 'projected' ? 'leads' : 'won'} the ${electorateWord} with ${localShare.toFixed(1)} percent of ${firstVote}s${effectiveTense === 'projected' ? ' and would take the seat.' : ' and takes the seat.'}`
          : `${unit.name} selected. ${firstVoteWinner?.party ?? 'First-vote winner'} ${effectiveTense === 'projected' ? `leads the ${firstVote} with` : `won the ${firstVote} with`} ${localShare.toFixed(1)} percent, but no MP ${effectiveTense === 'projected' ? 'would be' : 'is'} seated here because the party's ${secondVote} entitlement is exhausted.`);
      } else if (model.presidential) {
        const metric = model.presidential.metric;
        const metricText = unit.metricValue
          ? ` ${unit.metricValue} ${unit.metricValue === 1 ? metric.one : metric.many} at stake.`
          : '';
        setLiveMsg(`${unit.name} selected. ${localLeader?.party ?? 'Leader'} ${effectiveTense === 'projected' ? 'leads' : 'won'} with ${localShare.toFixed(1)} percent, ${leadClause}.${metricText}`);
      } else if (!model.isFptp && !model.nationalList) {
        const seats = winner && unit.groupSeats ? unit.groupSeats[winner.key] ?? 0 : 0;
        if (model.isCompensatoryPr) {
          const regionalTotal = Object.values(unit.groupSeats ?? {}).reduce((sum, count) => sum + count, 0);
          setLiveMsg(`${unit.name} selected. ${localLeader?.party ?? 'Local leader'} ${localShare.toFixed(1)} percent of local votes, ${leadClause}. ${winner?.party ?? 'Seat leader'} leads regional list seats here with ${seats} of ${regionalTotal}.`);
        } else {
          setLiveMsg(`${unit.name} selected. ${localLeader?.party ?? 'Local leader'} ${localShare.toFixed(1)} percent of local votes, ${leadClause}. ${winner?.party ?? 'Seat leader'} leads ${unit.groupName ?? 'the region'} with ${seats} ${seats === 1 ? 'seat' : 'seats'}.`);
        }
      } else if (unit.method === 'sntv') {
        const elected = unit.winnerIds
          .map(id => model.partyMap.get(id)?.party)
          .filter((name): name is string => !!name);
        setLiveMsg(`${unit.name} selected. ${elected.length
          ? `${elected.length} ${effectiveTense === 'projected' ? 'projected elected (one seat each)' : 'elected (one seat each)'}: ${elected.join(', ')}.`
          : effectiveTense === 'projected' ? 'No candidates projected elected.' : 'No candidates were elected.'} Top vote: ${localLeader?.party ?? 'none'} ${localShare.toFixed(1)} percent, ${leadClause}.`);
      } else if (model.isBlockVote && unit.method === 'pr') {
        const seatParts = unit.winnerIds
          .map(id => {
            const party = model.partyMap.get(id)?.party;
            const seats = unit.winnerSeatCounts[id] ?? 0;
            return party && seats > 0 ? `${party} ${seats}` : '';
          })
          .filter(Boolean);
        setLiveMsg(`${unit.name} selected. ${seatParts.length
          ? `${effectiveTense === 'projected' ? 'Projected seats' : 'Seats'}: ${seatParts.join(', ')}.`
          : 'No seats awarded.'} Top vote: ${localLeader?.party ?? 'none'} ${localShare.toFixed(1)} percent, ${leadClause}.`);
      } else {
        const blockSeats = model.isBlockVote && winner && unit.winnerSeats > 0
          ? ` ${winner.party} ${effectiveTense === 'projected' ? 'leads for' : 'wins'} ${unit.winnerSeats} ${unit.winnerSeats === 1 ? 'seat' : 'seats'}.`
          : '';
        setLiveMsg(`${unit.name} selected. ${localLeader?.party ?? 'Local leader'} ${localShare.toFixed(1)} percent, ${leadClause}.${blockSeats}`);
      }
    } else {
      const leader = unit.seatLeaderId ? model.partyMap.get(unit.seatLeaderId) : undefined;
      const seats = leader ? unit.seats[leader.key] ?? 0 : 0;
      setLiveMsg(`${unit.name} selected. ${leader?.party ?? 'Leader'} ${effectiveTense === 'projected' ? 'currently leads in seats' : 'won the most seats'}, ${seats} of ${unit.totalSeats}.`);
    }
  }, [selectedId, model, detail, effectiveTense]);

  // Non-passive wheel zoom on the SVG so page scrolling works elsewhere.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      zoomAt(factor, event.clientX, event.clientY);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Close search dropdown on outside click.
  useEffect(() => {
    const onDocDown = (event: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
        if (isDesk && !searchQuery.trim()) {
          setDeskSearchExpanded(false);
        }
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [isDesk, searchQuery]);

  // Global keyboard shortcuts (L toggles labels, Esc closes layers).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"]')) return;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT' || target.isContentEditable);
      // Escape inside an unrelated form control belongs to that control, not
      // to the map layers (search's own input still closes the dropdown).
      if (event.key === 'Escape' && isInput && !searchWrapRef.current?.contains(target)) return;
      if (event.key === 'Escape') {
        if (searchOpen || (isDesk && deskSearchExpanded)) {
          setSearchOpen(false);
          setSearchQuery('');
          if (isDesk) setDeskSearchExpanded(false);
          event.stopPropagation();
          return;
        }
        if (legendOpen) {
          setLegendOpen(false);
          event.stopPropagation();
          return;
        }
        if (selectedId) {
          onClearSelection(true);
          event.stopPropagation();
          return;
        }
        if (isRevealing) {
          onSkipReveal?.();
          event.stopPropagation();
        }
        return;
      }
      if (isInput || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'l' || event.key === 'L') {
        // Keep the shortcut local to the map: only fire when focus is on the
        // map itself, on the page body, or on a map control.
        const active = document.activeElement as HTMLElement | null;
        const mapRoot = svgRef.current?.closest('.atlas-stage, .desk-stage');
        const focusedInMap = !!active && (active === document.body || !!mapRoot?.contains(active));
        if (!focusedInMap) return;
        event.preventDefault();
        onToggleLabels();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, deskSearchExpanded, isDesk, legendOpen, selectedId, onClearSelection, onToggleLabels, isRevealing, onSkipReveal]);

  const pinch = useMapPinch((_, scale, from, to) => {
    lastPinchAtRef.current = performance.now();
    zoomAt(scale, from.x, from.y, to.x - from.x, to.y - from.y);
  }, () => {
    lastPinchAtRef.current = performance.now();
    dragRef.current = null;
    svgRef.current?.classList.remove('dragging');
    clearHover();
  });

  // Pointer handlers (delegated on SVG — zero per-path React listeners).
  const handlePointerDown = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.pointerType === 'touch' && dragRef.current && dragRef.current.pointerId !== event.pointerId) {
      lastPinchAtRef.current = performance.now();
      dragRef.current = null;
      event.currentTarget.classList.remove('dragging');
      clearHover();
      return;
    }
    const v = viewRef.current;
    if (!v) return;
    cancelAnim();
    const target = (event.target as Element | null)?.closest('[data-id]') as Element | null;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startView: { ...v },
      moved: false,
      pressedId: target?.getAttribute('data-id') ?? null,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [cancelAnim, clearHover]);

  const handlePointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        clearHover();
        event.currentTarget.classList.add('dragging');
      }
      if (drag.moved) {
        const { W, H } = stageSize();
        const scale = drag.startView.w / Math.max(1, W);
        const next = clampView({
          cx: drag.startView.cx - dx * scale,
          cy: drag.startView.cy - dy * scale,
          w: drag.startView.w,
        });
        applyView(next);
        void H;
      }
      return;
    }

    if (event.pointerType !== 'mouse') return;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-id]') as Element | null;
    const id = el?.getAttribute('data-id') ?? null;
    const { model: m, detail: d, mode: cm, partyKey: pk, effectiveTense: t } = latestRef.current;
    if (!id) {
      clearHover();
      return;
    }
    if (id !== hoverIdRef.current) {
      hoverIdRef.current = id;
      const paths = memberPaths(m, d, id);
      if (hoverLineRef.current) {
        hoverLineRef.current.setAttribute('d', paths.join(' '));
      }
    }
    const unit = unitById(m, d, id);
    const tip = tooltipRef.current;
    const stage = stageRef.current;
    if (unit && tip && stage) {
      const undeclared = !!el && el.classList.contains('is-undeclared');
      const { title, sub } = buildTooltipContent(unit, cm, pk, m, t, undeclared, shareNoun);
      tip.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(sub)}</span>`;
      const sr = stage.getBoundingClientRect();
      const x = clamp(event.clientX - sr.left, 110, sr.width - 110);
      const y = clamp(event.clientY - sr.top - 12, 54, sr.height - 16);
      tip.style.left = `${x.toFixed(0)}px`;
      tip.style.top = `${y.toFixed(0)}px`;
      tip.hidden = false;
    }
  }, [applyView, clampView, clearHover, stageSize]);

  const handlePointerUp = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.classList.remove('dragging');
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if already released
    }
    const recentlyPinched = event.pointerType === 'touch' && performance.now() - lastPinchAtRef.current < 250;
    if (event.type === 'pointerup' && !drag.moved && drag.pressedId && !recentlyPinched) {
      clearHover();
      onSelectUnit(drag.pressedId, { pan: true });
    }
  }, [clearHover, onSelectUnit]);

  const handlePointerLeave = useCallback(() => {
    if (!dragRef.current) clearHover();
  }, [clearHover]);

  const handleDoubleClick = useCallback((event: React.MouseEvent<SVGSVGElement>) => {
    zoomAt(1.8, event.clientX, event.clientY);
  }, [zoomAt]);

  const handleMapKeyDown = useCallback((event: React.KeyboardEvent<SVGSVGElement>) => {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomAt(1.45);
      return;
    }
    if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomAt(1 / 1.45);
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      resetView();
      return;
    }
    if (
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      event.preventDefault();
      const units = unitsForLevel(model, detail);
      const center = viewRef.current
        ? { x: viewRef.current.cx, y: viewRef.current.cy }
        : { x: model.bounds.minX + model.bounds.w / 2, y: model.bounds.minY + model.bounds.h / 2 };
      const next = findNeighborUnit(units, selectedId, event.key, center);
      if (next) {
        onSelectUnit(next.id, { pan: true });
      }
    }
  }, [detail, model, onSelectUnit, resetView, selectedId, zoomAt]);

  // Search combobox data.
  const searchResults = useMemo(
    () => filterSearchItems(model, searchQuery),
    [model, searchQuery],
  );
  const selectSearchItem = useCallback((item: AtlasSearchItem) => {
    setSearchOpen(false);
    setSearchQuery('');
    if (isDesk) setDeskSearchExpanded(false);
    onSelectUnit(item.id, { detail: item.level, zoom: true, focusCard: true });
  }, [isDesk, onSelectUnit]);

  const handleSearchKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && searchResults.flat.length > 0) {
      setSearchOpen(true);
      setActiveOptionIdx(0);
      return;
    }
    if (!searchOpen) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveOptionIdx(prev => (prev + 1) % Math.max(1, searchResults.flat.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveOptionIdx(prev => (prev - 1 + Math.max(1, searchResults.flat.length)) % Math.max(1, searchResults.flat.length));
    } else if (event.key === 'Enter') {
      const picked = searchResults.flat[activeOptionIdx] ?? searchResults.flat[0];
      if (picked) {
        event.preventDefault();
        selectSearchItem(picked);
      }
    } else if (event.key === 'Tab') {
      setSearchOpen(false);
    }
  }, [activeOptionIdx, searchOpen, searchResults.flat, selectSearchItem]);

  // Legend copy & gradient.
  const unitMany = model.unitWords[detail].many;
  const winnerNoun = winnerModeNoun(model);
  const legendTitle = mode === 'winner'
    ? `${winnerNoun.replace(/^./, letter => letter.toUpperCase())}s, ${unitMany}`
    : mode === 'share'
      ? `Party vote share, ${unitMany}`
      : `Lead over second, ${unitMany}`;
  const legendShort = mode === 'winner' ? `Legend · ${winnerNoun}s` : mode === 'share' ? 'Legend · share' : 'Legend · lead';
  // A map-colour legend should only list parties that actually colour a unit
  // at the current detail level; seat-winning parties absent from the map stay
  // in the seat bar instead of appearing as unexplained swatches.
  const legendLeaderKeys = new Set<string>();
  if (mode === 'winner') {
    for (const unit of unitsForLevel(model, detail)) {
      if (!unit.hasResult) continue;
      const key = unit.level === 'district' ? unit.winnerId : unit.seatLeaderId;
      if (key) legendLeaderKeys.add(key);
    }
  }
  const legendSeatParties = mode === 'winner' && legendLeaderKeys.size > 0
    ? model.seatParties.filter(party => legendLeaderKeys.has(party.key))
    : model.seatParties;
  const paperRgb = isDark ? PAPER_RGB_DARK : PAPER_RGB_LIGHT;
  const inkRampRgb = isDark ? INK_RAMP_DARK : INK_RAMP_LIGHT;
  const activePartyInfo = partyKey ? model.partyMap.get(partyKey) : undefined;
  const hasMissingResult = model.districts.some(district => !district.hasResult);
  const winnerAria = model.hasSntv
    ? `district winners in single-member constituencies and the top elected members in multi-member SNTV constituencies`
    : model.presidential
    ? `each ${model.unitWords.district.one} winner`
    : model.isFptp
    ? `each ${model.unitWords.district.one} winner`
    : model.mixedMember
      ? `each elected MP${model.config.mixedMember?.overhang === 'expand' ? '' : ` (uncovered ${model.config.mixedMember?.voteLabels?.first ?? 'first vote'} winners are hatched)`}`
      : model.nationalList
        ? 'the local vote leader'
        : model.isCompensatoryPr
          ? 'the regional list seat leader'
          : 'the seat-allocation leader';
  const highlightAria = hasPartyHighlight && highlightParty
    ? model.presidential
      ? ` Highlighting ${highlightParty.party}'s ${metricMany}.`
      : model.isFptp
      ? ` Highlighting ${highlightParty.party}'s ${metricMany}.`
      : model.mixedMember
        ? ` Highlighting ${model.unitWords.district.many} where ${highlightParty.party} won a${/^[aeiou]/i.test(model.unitWords.district.one) ? 'n' : ''} ${model.unitWords.district.one} seat.`
        : model.nationalList
          ? ` Highlighting ${unitMany} where ${highlightParty.party} led the local vote.`
          : ` Highlighting ${unitMany} where ${highlightParty.party} leads the seat allocation.`
    : '';
  const mapAriaLabel = `Interactive map of ${model.countryTitle}: ${unitsForLevel(model, detail).length} ${unitMany} coloured by ${mode === 'winner' ? winnerAria : mode === 'share' ? `${activePartyInfo?.party ?? 'party'} ${shareNoun}` : 'lead over second place'}.${highlightAria} Use arrow keys to move between places, plus and minus to zoom, zero to reset.`;

  const searchPlaceholder = model.levels.length > 1
    ? `${model.unitWords.district.one.charAt(0).toUpperCase()}${model.unitWords.district.one.slice(1)} or ${model.unitWords.region.one}`
    : model.unitWords.district.label;

  const showSearchInput = !isDesk || deskSearchExpanded;
  const showSearchDropdown = searchOpen && searchQuery.trim().length > 0;
  let runningIdx = 0;

  return (
    <RootTag
      className={`atlas-stage${isDesk ? ' atlas-stage-desk' : ''}`}
      ref={stageRef}
      aria-label={isDesk ? 'Projected results map' : 'Results atlas map'}
    >
      <div className="atlas-canvas-bg" aria-hidden="true" />

      <svg
        ref={svgRef}
        className={`atlas-map-svg${hasPartyHighlight && !revealingNow ? ' has-party-highlight' : ''}${revealingNow ? ' is-revealing' : ''}`}
        tabIndex={0}
        role="application"
        aria-roledescription="interactive map"
        aria-label={mapAriaLabel}
        aria-describedby="atlas-map-help"
        {...pinch}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleMapKeyDown}
      >
        <defs>
          <pattern
            ref={patternRef}
            id="atlas-hatch"
            width="1"
            height="1"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45) scale(7)"
          >
            <rect width="1" height="1" fill={isDark ? '#1c2430' : '#f1efe9'} />
            <rect width="0.22" height="1" fill={isDark ? '#6b7b8f' : '#6d7680'} />
          </pattern>
        </defs>
        <g className="atlas-shapes">
          <AtlasShapes
            model={model}
            detail={detail}
            mode={mode}
            partyKey={partyKey}
            shareScale={shareScale}
            isDark={isDark}
            externalRevealing={externalRevealing}
            declaredIds={externalReveal?.declaredIds ?? null}
            justDeclaredIds={externalReveal?.justDeclaredIds ?? null}
            finalDeclaredId={externalReveal?.finalId ?? null}
          />
        </g>
        {hasPartyHighlight && highlightParty && !revealingNow && (
          <g className="atlas-highlight-layer" aria-hidden="true">
            <path
              className="atlas-highlight-seats"
              d={highlightOverlayD}
              fill={highlightParty.colour}
            />
          </g>
        )}
        <g className="atlas-overlay" aria-hidden="true">
          {focusedOverlayD && !revealingNow && (
            <>
              <path className="ov-focus-wash" d={focusedOverlayD} />
              <path className="ov-focus-halo" d={focusedOverlayD} />
              <path className="ov-focus-line" d={focusedOverlayD} />
            </>
          )}
          {selectedOverlayD && (
            detail === 'district' ? (
              <>
                <path className="ov-halo" d={selectedOverlayD} />
                <path className="ov-sel" d={selectedOverlayD} />
              </>
            ) : (
              <>
                <path className="ov-halo wide" d={selectedOverlayD} />
                <path className="ov-wash" d={selectedOverlayD} />
              </>
            )
          )}
          <path ref={pulseRef} className="atlas-reveal-pulse" d="" />
        </g>
        <path ref={hoverLineRef} className="atlas-hoverline" d="" aria-hidden="true" />
      </svg>

      <p className="atlas-sr-only" id="atlas-map-help">
        Interactive map. Use arrow keys to move between places, plus and minus to zoom, zero to reset the view, L to toggle place names, and Escape to close a result.
      </p>

      <div ref={labelsRef} className="atlas-labels" aria-hidden="true" />

      {highlightParty && (
        <div
          className={`atlas-highlight-bar${isDesk ? (deskSearchExpanded ? ' is-desk-shifted' : ' is-desk') : ''}`}
          role="status"
        >
          <i style={{ backgroundColor: highlightParty.colour }} aria-hidden="true" />
          <span>
            {highlightParty.short}
            {highlightParty.isPlayer ? ' · You' : ''}
            {model.presidential
              ? `: ${highlightSeats} ${highlightSeats === 1 ? metricOne : metricMany} highlighted`
              : model.isFptp
              ? `: ${highlightSeats} ${model.isSemiLinked ? 'constituency ' : ''}${highlightSeats === 1 ? metricOne : metricMany} highlighted`
              : model.mixedMember
                ? `: ${highlightDistricts.length} ${model.config.mixedMember?.regionalLists === false ? 'electorate' : 'constituency'} ${highlightDistricts.length === 1 ? 'seat' : 'seats'} highlighted`
                : model.nationalList
                  ? `: led the local vote in ${highlightDistricts.length} ${highlightDistricts.length === 1 ? model.unitWords.district.one : model.unitWords.district.many}`
                  : `: leads seats in ${highlightDistricts.length} ${highlightDistricts.length === 1 ? model.unitWords.district.one : model.unitWords.district.many}`}
          </span>
          <button
            type="button"
            onClick={() => onToggleHighlightParty(highlightParty.key)}
            aria-label={`Clear ${highlightParty.party} highlight`}
          >
            Clear
          </button>
        </div>
      )}

      {/* Floating search combobox (compact toggle button in desk variant) */}
      <div className={`atlas-search${isDesk ? ' is-desk' : ''}`} ref={searchWrapRef} role="search">
        {!showSearchInput ? (
          <button
            type="button"
            className="atlas-desk-search-toggle"
            aria-label={`Search ${model.unitWords.district.many} and regions`}
            title={`Search ${model.unitWords.district.many}`}
            onClick={() => {
              setDeskSearchExpanded(true);
              setSearchOpen(true);
              requestAnimationFrame(() => searchInputRef.current?.focus());
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.6-3.6" />
            </svg>
          </button>
        ) : (
        <div className="atlas-search-box">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.6-3.6" />
          </svg>
          <input
            ref={searchInputRef}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            value={searchQuery}
            aria-expanded={showSearchDropdown}
            aria-controls="atlas-search-list"
            aria-autocomplete="list"
            aria-activedescendant={showSearchDropdown && searchResults.flat[activeOptionIdx] ? `atlas-sr-${activeOptionIdx}` : undefined}
            aria-label={`Search ${model.unitWords.district.many} and regions`}
            placeholder={searchPlaceholder}
            onFocus={() => setSearchOpen(true)}
            onChange={event => {
              setSearchQuery(event.target.value);
              setSearchOpen(true);
              setActiveOptionIdx(0);
            }}
            onKeyDown={handleSearchKeyDown}
          />
          {(searchQuery || isDesk) && (
            <button
              type="button"
              className="atlas-search-clear"
              aria-label={searchQuery ? 'Clear search' : 'Close search'}
              onClick={() => {
                if (searchQuery) {
                  setSearchQuery('');
                  setActiveOptionIdx(0);
                  searchInputRef.current?.focus();
                } else if (isDesk) {
                  setSearchOpen(false);
                  setDeskSearchExpanded(false);
                }
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
        )}
        {showSearchInput && showSearchDropdown && (
          <div className="atlas-search-results" id="atlas-search-list" role="listbox" aria-label="Search results">
            {searchResults.flat.length === 0 ? (
              <p className="atlas-sr-empty">
                No {model.unitWords.district.many}, regions or nations match &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            ) : (
              <>
                {searchResults.districts.length > 0 && (
                  <>
                    <div className="atlas-sr-group">{model.unitWords.district.label}</div>
                    {searchResults.districts.map(item => {
                      const idx = runningIdx++;
                      return (
                        <button
                          key={`d:${item.id}`}
                          id={`atlas-sr-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={idx === activeOptionIdx}
                          className="atlas-sr-option"
                          onClick={() => selectSearchItem(item)}
                        >
                          <span>{item.name}</span>
                          <small>{item.meta}</small>
                        </button>
                      );
                    })}
                  </>
                )}
                {searchResults.regions.length > 0 && (
                  <>
                    <div className="atlas-sr-group">{model.unitWords.region.label}</div>
                    {searchResults.regions.map(item => {
                      const idx = runningIdx++;
                      return (
                        <button
                          key={`r:${item.id}`}
                          id={`atlas-sr-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={idx === activeOptionIdx}
                          className="atlas-sr-option"
                          onClick={() => selectSearchItem(item)}
                        >
                          <span>{item.name}</span>
                          <small>{item.meta}</small>
                        </button>
                      );
                    })}
                  </>
                )}
                {searchResults.nations.length > 0 && (
                  <>
                    <div className="atlas-sr-group">{model.unitWords.nation.label}</div>
                    {searchResults.nations.map(item => {
                      const idx = runningIdx++;
                      return (
                        <button
                          key={`n:${item.id}`}
                          id={`atlas-sr-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={idx === activeOptionIdx}
                          className="atlas-sr-option"
                          onClick={() => selectSearchItem(item)}
                        >
                          <span>{item.name}</span>
                          <small>{item.meta}</small>
                        </button>
                      );
                    })}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Floating zoom / reset / labels controls */}
      <div className="atlas-controls" role="group" aria-label="Map controls">
        <button type="button" onClick={() => zoomAt(1.45)} aria-label="Zoom in" title="Zoom in (+)">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button type="button" onClick={() => zoomAt(1 / 1.45)} aria-label="Zoom out" title="Zoom out (−)">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M5 12h14" />
          </svg>
        </button>
        <span className="sep" aria-hidden="true" />
        <button type="button" onClick={resetView} aria-label="Reset map view" title="Reset view (0)">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 11.5 12 4l9 7.5" />
            <path d="M5.5 10.5V19h13v-8.5" />
          </svg>
        </button>
        <span className="sep" aria-hidden="true" />
        <button
          type="button"
          onClick={onToggleLabels}
          aria-pressed={showLabels}
          aria-label="Place names on map"
          title="Place names (L)"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 6h16M4 12h10M4 18h13" />
          </svg>
        </button>
      </div>

      {/* Floating legend (compact inline strip in desk variant) */}
      {isDesk ? (
        <div className="atlas-legend-desk" aria-label={legendTitle}>
          {mode === 'winner' && (
            <>
              <ul className="atlas-legend-desk-sw">
                {legendSeatParties.map(party => {
                  const isActive = highlightPartyKey === party.key;
                  return (
                    <li key={party.key}>
                      <button
                        type="button"
                        className={`atlas-legend-party${isActive ? ' is-active' : ''}`}
                        aria-pressed={isActive}
                        onClick={() => onToggleHighlightParty(party.key)}
                        title={model.presidential
                          ? `Highlight ${model.unitWords.district.many} where ${party.short} ${effectiveTense === 'projected' ? 'leads' : 'won'}`
                          : model.isFptp || model.mixedMember
                          ? `Highlight ${party.party}'s ${model.mixedMember ? (model.config.mixedMember?.regionalLists === false ? 'electorate seats' : 'constituency seats') : model.isSemiLinked ? 'constituency seats' : `${party.seats} ${effectiveTense === 'projected' ? 'projected ' : ''}${party.seats === 1 ? metricOne : metricMany}`} on the map`
                          : model.nationalList
                            ? `Highlight ${model.unitWords.district.many} where ${party.short} led the local vote`
                            : `Highlight ${model.unitWords.district.many} where ${party.short} leads the seat allocation`}
                      >
                        <i style={{ backgroundColor: party.colour }} aria-hidden="true" />
                        <span>{party.short}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <span className="atlas-legend-desk-ramp" aria-hidden="true">
                <small>0</small>
                <span
                  className="atlas-legend-desk-grad"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, inkRampRgb, 0.5))}, ${rgbCss(inkRampRgb)})`,
                  }}
                />
                <small>+{LEAD_MAX}+</small>
              </span>
            </>
          )}
          {mode === 'share' && activePartyInfo && (
            <>
              <span className="atlas-legend-desk-label">
                <i style={{ backgroundColor: activePartyInfo.colour }} aria-hidden="true" />
                {activePartyInfo.short} share (%)
              </span>
              <span className="atlas-legend-desk-ramp" aria-hidden="true">
                <small>0</small>
                <span
                  className="atlas-legend-desk-grad wide"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, hexToRgb(activePartyInfo.colour), 0.08))}, ${activePartyInfo.colour})`,
                  }}
                />
                <small>{ticksForShareScale(shareScale)[3]}%</small>
              </span>
            </>
          )}
          {mode === 'lead' && (
            <>
              <span className="atlas-legend-desk-label">Lead over 2nd (pts)</span>
              <span className="atlas-legend-desk-ramp" aria-hidden="true">
                <small>0</small>
                <span
                  className="atlas-legend-desk-grad wide"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, inkRampRgb, 0.08))}, ${rgbCss(inkRampRgb)})`,
                  }}
                />
                <small>+{LEAD_MAX}+</small>
              </span>
            </>
          )}
        </div>
      ) : (
        <div className={`atlas-legend atlas-legend-${mode}${legendOpen ? ' open' : ''}`}>
          <h2 className="atlas-legend-title">{legendTitle}</h2>
          <button
            type="button"
            className="atlas-legend-head"
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen(prev => !prev)}
          >
            <span>{legendOpen ? legendTitle : legendShort}</span>
            <span className="atlas-legend-chev" aria-hidden="true">▾</span>
          </button>
          <div className="atlas-legend-body">
            {mode === 'winner' && (
              <>
                <ul className="atlas-legend-sw">
                  {legendSeatParties.map(party => {
                    const isActive = highlightPartyKey === party.key;
                    return (
                      <li key={party.key}>
                        <button
                          type="button"
                          className={`atlas-legend-party${isActive ? ' is-active' : ''}`}
                          aria-pressed={isActive}
                          onClick={() => onToggleHighlightParty(party.key)}
                          title={model.presidential
                            ? `Highlight ${model.unitWords.district.many} where ${party.short} ${effectiveTense === 'projected' ? 'leads' : 'won'}`
                            : model.isFptp || model.mixedMember
                            ? `Highlight ${party.party}'s ${model.mixedMember ? (model.config.mixedMember?.regionalLists === false ? 'electorate seats' : 'constituency seats') : model.isSemiLinked ? 'constituency seats' : `${party.seats} ${party.seats === 1 ? metricOne : metricMany}`} on the map`
                            : model.nationalList
                              ? `Highlight ${model.unitWords.district.many} where ${party.short} led the local vote`
                              : `Highlight ${model.unitWords.district.many} where ${party.short} leads the seat allocation`}
                        >
                          <i style={{ backgroundColor: party.colour }} aria-hidden="true" />
                          <span>
                            {party.short}
                            {party.isPlayer ? (
                              <>
                                {' '}
                                <span className="atlas-you">You</span>
                              </>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="atlas-grad-title">Lead over second place, in points</p>
                <div
                  className="atlas-grad"
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, inkRampRgb, 0.5))}, ${rgbCss(inkRampRgb)})`,
                  }}
                />
                <div className="atlas-grad-ticks" aria-hidden="true">
                  <span>0</span>
                  <span>+{Math.round(LEAD_MAX / 3)}</span>
                  <span>+{Math.round((LEAD_MAX / 3) * 2)}</span>
                  <span>+{LEAD_MAX}+</span>
                </div>
                {hasMissingResult && (
                  <div className="atlas-legend-keys">
                    <span className="atlas-key">
                      <i className="atlas-hatch-sw" aria-hidden="true" />
                      No result
                    </span>
                  </div>
                )}
              </>
            )}

            {mode === 'share' && activePartyInfo && (
              <>
                <p className="atlas-grad-title">
                  {activePartyInfo.party}
                  {activePartyInfo.isPlayer ? ' · You' : ''} {shareNoun}, %
                </p>
                <div
                  className="atlas-grad"
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, hexToRgb(activePartyInfo.colour), 0.08))}, ${activePartyInfo.colour})`,
                  }}
                />
                <div className="atlas-grad-ticks" aria-hidden="true">
                  {ticksForShareScale(shareScale).map(t => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                {hasMissingResult && (
                  <div className="atlas-legend-keys">
                    <span className="atlas-key">
                      <i className="atlas-hatch-sw" aria-hidden="true" />
                      Not on ballot
                    </span>
                  </div>
                )}
              </>
            )}

            {mode === 'lead' && (
              <>
                <p className="atlas-grad-title">Lead over second place, in points</p>
                <div
                  className="atlas-grad"
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(90deg, ${rgbCss(mixRgb(paperRgb, inkRampRgb, 0.08))}, ${rgbCss(inkRampRgb)})`,
                  }}
                />
                <div className="atlas-grad-ticks" aria-hidden="true">
                  <span>0</span>
                  <span>+{Math.round(LEAD_MAX / 3)}</span>
                  <span>+{Math.round((LEAD_MAX / 3) * 2)}</span>
                  <span>+{LEAD_MAX}+</span>
                </div>
                {hasMissingResult && (
                  <div className="atlas-legend-keys">
                    <span className="atlas-key">
                      <i className="atlas-hatch-sw" aria-hidden="true" />
                      No result
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div ref={tooltipRef} className="atlas-tooltip" aria-hidden="true" hidden />
      <div className="atlas-sr-only" aria-live="polite">{liveMsg}</div>
    </RootTag>
  );
}
