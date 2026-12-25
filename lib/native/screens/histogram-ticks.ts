/**
 * The VaR histogram's axis ticks and labels, read from ECharts' own scale: the values and the labels the web
 * chart (components/risk-charts.tsx) works out for the same bins, so the native chart draws no tick of its own.
 * ECharts may then hide some of them where they crowd (`hideOverlap`, at a narrow width): that is layout, which the
 * native chart does the same way at its own width.
 * The scale is worked out from the axes the page sets (lib/risk-text.ts histogramAxes) and the bars' data,
 * with no renderer: the tick values depend on the data's range alone, not on the chart's size.
 */
import { BarChart } from 'echarts/charts';
import { GridComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

import { axisPercent } from '@/lib/format';
import type { Bin } from '@/lib/models/risk';
import { histogramAxes } from '@/lib/risk-text';

echarts.use([BarChart, GridComponent, SVGRenderer]);

export interface AxisTick {
  value: number;
  text: string;
}

interface Scale {
  getTicks(): Array<{ value: number }>;
  getExtent(): [number, number];
  getLabel(tick: { value: number }): string;
}

/** x: the percentages ECharts places on the axis, the two ends (where it hides its labels) left out; y: the counts. */
export function histogramTicks(bins: readonly Bin[]): { x: AxisTick[]; y: AxisTick[] } {
  if (bins.length === 0) return { x: [], y: [] };
  const axes = histogramAxes(bins);
  const chart = echarts.init(null as unknown as HTMLElement, null, { renderer: 'svg', ssr: true, width: 330, height: 200 });
  try {
    chart.setOption({
      animation: false,
      grid: { left: 4, right: 16, top: 28, bottom: 4 },
      xAxis: { type: 'value', ...axes.x },
      yAxis: { type: 'value', ...axes.y },
      series: [{ type: 'bar', data: bins.map((bin) => [(bin.from + bin.to) / 2, bin.count]) }],
    });
    const model = (chart as unknown as { getModel(): { getComponent(name: string, index: number): { axis: { scale: Scale } } } }).getModel();
    const x = model.getComponent('xAxis', 0).axis.scale;
    const y = model.getComponent('yAxis', 0).axis.scale;
    const [low, high] = x.getExtent();
    return {
      x: x
        .getTicks()
        .filter((tick) => tick.value !== low && tick.value !== high)
        .map((tick) => ({ value: tick.value, text: axisPercent(tick.value) })),
      y: y.getTicks().map((tick) => ({ value: tick.value, text: y.getLabel(tick) })),
    };
  } finally {
    chart.dispose();
  }
}
