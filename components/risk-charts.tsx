'use client';

/**
 * The N4 VaR figure and its charts (PRD Module E and the visual catalogue). The figure is a stat
 * tile: the VaR in NT$ and as a share of the portfolio, a 1-week / 1-month toggle, and a 52-week
 * sparkline in the de-emphasis gray with today's point in the accent. The histogram shows where
 * the VaR sits among the current mix's weekly returns: an emphasis chart, the weeks that lost more
 * than the VaR in the accent and the rest in gray, the cutoff as a labelled line. Every value is
 * also in a table on the risk page.
 */
import type { BarSeriesOption, LineSeriesOption, ScatterSeriesOption } from 'echarts/charts';
import { useEffect, useRef, useState } from 'react';

import { percent, twd } from '@/lib/format';
import { bi, type Bilingual } from '@/lib/i18n';
import type { Bin, VarPoint } from '@/lib/models/risk';
import { BAR_EDGE, BAR_RADIUS } from '@/lib/chart-shell';
import { BEYOND, binTip, CUTOFF_LABEL_PT, CUTOFF_LINE_WIDTH, cutoffText, histogramAxes, HORIZON_GROUP_NAME, isBeyond, OTHER, SPARKLINE_FILLS, sparklineCaption, sparklineSummary, varFigure, type Horizon } from '@/lib/risk-text';

import { Bi } from './bi';
import { axisPercent, dataIndex, Legend, mount, tooltip, tooltipStyle, type Colors, type Option } from './echarts';

// ---------------------------------------------------------------------------
// The figure: VaR, share of the portfolio, toggle, 52-week line
// ---------------------------------------------------------------------------

function sparklineOption(points: readonly VarPoint[], scale: number, label: Bilingual, colors: Colors): Option {
  const data: Array<[string, number]> = points.map((point) => [point.date, point.valueAtRisk * scale]);
  const line: LineSeriesOption = {
    type: 'line',
    data,
    showSymbol: false,
    symbol: 'circle',
    symbolSize: 8,
    lineStyle: { width: 2, color: colors.context, cap: 'round', join: 'round' },
    itemStyle: { color: colors.context, borderColor: colors.surface, borderWidth: 2 },
    emphasis: { disabled: true },
  };
  // Today's figure, the one the tile shows, in the accent with a ring in the surface colour.
  const today: ScatterSeriesOption = {
    type: 'scatter',
    data: data.slice(-1),
    symbolSize: 8,
    silent: true,
    z: 3,
    itemStyle: { color: colors.slots[0], borderColor: colors.surface, borderWidth: 2, opacity: 1 },
  };
  return {
    textStyle: { fontFamily: colors.font },
    grid: { left: 6, right: 6, top: 8, bottom: 8 },
    tooltip: {
      ...tooltipStyle(colors, 'axis-line'),
      formatter: (params) => {
        const point = points[dataIndex(params) ?? -1];
        if (!point) return '';
        return tooltip(point.date, [
          { value: twd(point.valueAtRisk * scale), label, key: { color: colors.context, shape: 'line' } },
          { value: percent(point.totalTwd > 0 ? (point.valueAtRisk * scale) / point.totalTwd : null), label: { en: 'of the portfolio', zh: '占投資組合' } },
        ]);
      },
    },
    xAxis: { type: 'time', show: false },
    // Hugs the line's own low and high (Hugo, 2026-11-24): a nice round range flattened the week's moves.
    yAxis: { type: 'value', show: false, min: (v) => v.min - (v.max - v.min || v.max) * 0.08, max: (v) => v.max + (v.max - v.min || v.max) * 0.08 },
    series: [line, today],
  };
}

function Sparkline({ points, scale, label, daily, tag }: { points: readonly VarPoint[]; scale: number; label: Bilingual; daily: boolean; tag: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mount(ref.current, (colors) => sparklineOption(points, scale, label, colors)), [points, scale, label]);
  const first = points[0];
  const summary = sparklineSummary(points, scale, label, daily);
  if (!first || !summary) {
    return (
      <p className="muted small">
        <Bi {...SPARKLINE_FILLS} />
      </p>
    );
  }
  return (
    <figure className="chart-figure">
      <div ref={ref} className="chart sparkline" data-native-chart="var" data-native-tag={tag} role="img" aria-label={bi(summary)} />
      <figcaption className="muted small">
        <Bi {...sparklineCaption(first, daily)} />
      </figcaption>
    </figure>
  );
}

export function VarFigure({ horizons, weekVar, valueTwd, line, recent }: { horizons: readonly Horizon[]; weekVar: number; valueTwd: number; line: readonly VarPoint[]; recent: readonly VarPoint[] }) {
  const [selected, setSelected] = useState(0);
  const horizon = horizons[selected] ?? horizons[0];
  if (!horizon) return null;
  const scale = Math.sqrt(horizon.weeks);
  const { value, share } = varFigure(horizon, weekVar, valueTwd);
  return (
    <div className="form">
      <div className="segmented" role="group" aria-label={HORIZON_GROUP_NAME}>
        {horizons.map((option, index) => (
          <button key={option.tab.en} type="button" className={index === selected ? 'tab selected' : 'tab'} aria-pressed={index === selected} data-shell-item={`var:${option.tab.en}`} onClick={() => setSelected(index)}>
            <Bi {...option.tab} />
          </button>
        ))}
      </div>
      <div className="stat" aria-live="polite">
        <span className="muted small">
          <Bi {...horizon.label} label />
        </span>
        <span className="var-value">{value}</span>
        <span>
          <Bi {...share} />
        </span>
      </div>
      <p>
        <Bi {...horizon.note} />
      </p>
      {/* The first horizon (1 week) shows the last 4 weeks day by day; the month keeps the 52-week line. */}
      <Sparkline points={selected === 0 ? recent : line} daily={selected === 0} scale={scale} label={horizon.label} tag={horizon.tab.en} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Where the VaR sits among the weekly returns
// ---------------------------------------------------------------------------

function histogramOption(bins: readonly Bin[], cutoff: number, colors: Colors): Option {
  const bars: BarSeriesOption = {
    type: 'bar',
    // A histogram's bins touch, as the returns run on; the 1px edge in the surface colour leaves
    // a 2px gap between neighbours.
    barCategoryGap: '0%',
    itemStyle: { borderColor: colors.surface, borderWidth: BAR_EDGE },
    emphasis: { itemStyle: { opacity: 0.8 } },
    data: bins.map((bin) => ({
      value: [(bin.from + bin.to) / 2, bin.count],
      itemStyle: { color: isBeyond(bin, cutoff) ? colors.slots[0] : colors.context, borderRadius: [BAR_RADIUS, BAR_RADIUS, 0, 0] },
    })),
    markLine: {
      silent: true,
      symbol: 'none',
      animation: false,
      lineStyle: { color: colors.ink, width: CUTOFF_LINE_WIDTH, type: 'solid' },
      // Short beside the line; the legend names it in full.
      label: { show: true, position: 'end', color: colors.ink, fontFamily: colors.font, fontSize: CUTOFF_LABEL_PT, formatter: cutoffText(cutoff) },
      data: [{ xAxis: -cutoff }],
    },
  };
  return {
    textStyle: { fontFamily: colors.font },
    grid: { left: 4, right: 16, top: 28, bottom: 4 },
    tooltip: {
      ...tooltipStyle(colors, 'item'),
      formatter: (params) => {
        const bin = bins[dataIndex(params) ?? -1];
        if (!bin) return '';
        const tip = binTip(bin, cutoff);
        return tooltip(tip.title, [{ value: tip.value, label: tip.label, key: { color: isBeyond(bin, cutoff) ? colors.slots[0] : colors.context, shape: 'rect' } }]);
      },
    },
    xAxis: {
      type: 'value',
      ...histogramAxes(bins).x,
      axisLine: { onZero: false, lineStyle: { color: colors.grid } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: colors.muted, formatter: axisPercent, hideOverlap: true, showMinLabel: false, showMaxLabel: false },
    },
    yAxis: {
      type: 'value',
      ...histogramAxes(bins).y,
      axisLabel: { color: colors.muted },
      splitLine: { lineStyle: { color: colors.grid, width: 1, type: 'solid' } },
    },
    series: [bars],
  };
}

export function ReturnHistogram({ bins, cutoff, cutoffLabel, label }: { bins: readonly Bin[]; cutoff: number; cutoffLabel: Bilingual; label: Bilingual }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mount(ref.current, (colors) => histogramOption(bins, cutoff, colors)), [bins, cutoff]);
  return (
    <figure className="chart-figure">
      <Legend
        items={[
          { label: BEYOND, color: 'var(--chart-1)', shape: 'rect' },
          { label: OTHER, color: 'var(--chart-context)', shape: 'rect' },
          { label: cutoffLabel, color: 'var(--text)', shape: 'line' },
        ]}
      />
      <div ref={ref} className="chart chart-histogram" role="img" aria-label={bi(label)} />
    </figure>
  );
}
