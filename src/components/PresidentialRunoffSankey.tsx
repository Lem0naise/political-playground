import { useEffect, useMemo, useRef } from 'react';
import { Chart, Tooltip } from 'chart.js';
import { SankeyController, Flow } from 'chartjs-chart-sankey';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/lib/theme';
import type { PresidentialResultRow, PresidentialTransferEntry } from '@/types/game';

Chart.register(SankeyController, Flow, Tooltip);

const LEFT = '::L';
const RIGHT = '::R';
const ABSTAIN_LABEL = 'Did not vote';

interface Props {
  transfers: PresidentialTransferEntry[];
  firstRows: PresidentialResultRow[];
  secondRows: PresidentialResultRow[];
}

function candidateKey(id: number | null, side: 'left' | 'right'): string {
  return `${id === null ? 'abstain' : `c${id}`}${side === 'left' ? LEFT : RIGHT}`;
}

/**
 * Paper-themed Sankey for a simulated presidential runoff: first-round
 * candidates on the left, the two finalists (plus abstention) on the right.
 */
export default function PresidentialRunoffSankey({ transfers, firstRows, secondRows }: Props) {
  const reducedMotion = useReducedMotion();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  const model = useMemo(() => {
    const firstById = new Map(firstRows.map(row => [row.candidateId, row]));
    const secondById = new Map(secondRows.map(row => [row.candidateId, row]));
    const fromTotals = new Map<number | null, number>();
    const toTotals = new Map<number | null, number>();
    for (const transfer of transfers) {
      if (!Number.isFinite(transfer.count) || transfer.count <= 0) continue;
      fromTotals.set(transfer.fromCandidateId, (fromTotals.get(transfer.fromCandidateId) ?? 0) + transfer.count);
      toTotals.set(transfer.toCandidateId, (toTotals.get(transfer.toCandidateId) ?? 0) + transfer.count);
    }

    const sourceIds = [...fromTotals.keys()]
      .filter(id => (fromTotals.get(id) ?? 0) > 0)
      .sort((a, b) => {
        if (a === null) return 1;
        if (b === null) return -1;
        return (firstById.get(b)?.percentage ?? 0) - (firstById.get(a)?.percentage ?? 0) || a - b;
      });
    const targetOrder = new Map(secondRows.map((row, index) => [row.candidateId, index]));
    const targetIds = [...toTotals.keys()]
      .filter(id => (toTotals.get(id) ?? 0) > 0)
      .sort((a, b) => {
        if (a === null) return 1;
        if (b === null) return -1;
        return (targetOrder.get(a) ?? 999) - (targetOrder.get(b) ?? 999) || a - b;
      });

    const nameFor = (id: number | null, rows: Map<number, PresidentialResultRow>) =>
      id === null ? ABSTAIN_LABEL : rows.get(id)?.leader ?? `Candidate #${id}`;
    const colourFor = (id: number | null, rows: Map<number, PresidentialResultRow>) =>
      id === null ? (isDark ? '#64748b' : '#94a3b8') : rows.get(id)?.colour ?? '#64748b';

    const labels: Record<string, string> = {};
    const priorities: Record<string, number> = {};
    const colours: Record<string, string> = {};
    sourceIds.forEach((id, index) => {
      const key = candidateKey(id, 'left');
      labels[key] = nameFor(id, firstById);
      priorities[key] = index;
      colours[key] = colourFor(id, firstById);
    });
    targetIds.forEach((id, index) => {
      const key = candidateKey(id, 'right');
      labels[key] = nameFor(id, secondById);
      priorities[key] = index;
      colours[key] = colourFor(id, secondById);
    });

    const data = transfers
      .filter(transfer => Number.isFinite(transfer.count) && transfer.count > 0)
      .map(transfer => {
        const fromTotal = fromTotals.get(transfer.fromCandidateId) ?? 0;
        return {
          from: candidateKey(transfer.fromCandidateId, 'left'),
          to: candidateKey(transfer.toCandidateId, 'right'),
          flow: transfer.count,
          fromTotal,
          percentage: fromTotal > 0 ? (transfer.count / fromTotal) * 100 : 0,
        };
      });

    return {
      data,
      labels,
      priorities,
      colours,
      sourceCount: sourceIds.length,
      targetCount: targetIds.length,
    };
  }, [transfers, firstRows, secondRows, isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !model.data.length) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const labelColour = isDark ? '#e2e8f0' : '#1c2025';
    const tooltipBg = isDark ? 'rgba(15,23,42,0.96)' : 'rgba(251,250,246,0.98)';
    const tooltipTitle = isDark ? '#f8fafc' : '#1c2025';
    const tooltipBody = isDark ? '#cbd5e1' : '#3e4852';
    const tooltipBorder = isDark ? '#475569' : 'rgba(28,32,37,0.24)';

    chartRef.current = new Chart(canvas, {
      type: 'sankey',
      data: {
        datasets: [{
          data: model.data,
          colorFrom: (ctx: any) => model.colours[ctx.dataset.data[ctx.dataIndex]?.from ?? ''] ?? '#64748b',
          colorTo: (ctx: any) => model.colours[ctx.dataset.data[ctx.dataIndex]?.to ?? ''] ?? '#64748b',
          colorMode: 'gradient',
          alpha: 0.72,
          nodeWidth: 24,
          nodePadding: 16,
          priority: model.priorities,
          labels: model.labels,
          color: labelColour,
          font: { family: "'Outfit', sans-serif", size: 12, weight: 600 },
          borderWidth: 0,
          borderRadius: 12,
        } as any],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reducedMotion ? (false as const) : undefined,
        plugins: {
          tooltip: {
            callbacks: {
              title: (items: any[]) => {
                const item = items[0]?.dataset.data[items[0].dataIndex];
                if (!item) return '';
                return `${model.labels[item.from] ?? item.from} → ${model.labels[item.to] ?? item.to}`;
              },
              label: (ctx: any) => {
                const item = ctx.dataset.data[ctx.dataIndex];
                if (!item) return '';
                const fromName = model.labels[item.from] ?? item.from;
                return `${Math.round(item.flow).toLocaleString('en-GB')} voters · ${item.percentage.toFixed(1)}% of ${fromName} voters`;
              },
            },
            backgroundColor: tooltipBg,
            titleColor: tooltipTitle,
            bodyColor: tooltipBody,
            borderColor: tooltipBorder,
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            titleFont: { family: "'Outfit', sans-serif", size: 13 },
            bodyFont: { family: "'Outfit', sans-serif", size: 13 },
          },
          legend: { display: false },
        },
      },
    } as any);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [model, isDark, reducedMotion]);

  if (!transfers.length || !model.data.length) return null;

  const canvasHeight = Math.max(340, Math.max(model.sourceCount, model.targetCount) * 46 + 30);

  return (
    <div className="presidential-sankey">
      <div className="presidential-sankey-heads" aria-hidden="true">
        <span>First round</span>
        <span>Second round</span>
      </div>
      <div className="presidential-sankey-canvas" style={{ height: `${canvasHeight}px` }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Sankey diagram showing how first-round voters split between the second-round finalists and abstention"
        />
      </div>
    </div>
  );
}
