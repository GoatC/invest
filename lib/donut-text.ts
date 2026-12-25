/**
 * The allocation donut's words (components/allocation-charts.tsx), shared with the dashboard's screen
 * model (lib/native/screens/dashboard.ts) so the page and the native screen print the same.
 */
import { percent, twd } from './format';
import { bi, LENS, SLICE, type Bilingual } from './i18n';
import type { Lens, Slice, SliceHolding } from './models/allocation';

/**
 * Each slice's colour slot (0-based) of the chart palette, fixed whatever else is held, so switching pools never repaints a slice
 * (components/allocation-charts.tsx draws with it; the native screen's model names it as `chart<n>`).
 */
export const SLICE_SLOT: Record<string, number> = {
  equity_etf: 3,
  bond_etf: 0,
  gold: 4,
  cash_mmf: 5,
  stock: 6,
  theme_etf: 2,
  US: 0,
  UK: 3,
  TW: 4,
  unlisted: 5,
  core: 0,
  satellite: 1,
};

/** The Tokens.swift name of a slice's colour (`chart1` … `chart8`). */
export const sliceColourName = (key: string): string => `chart${(SLICE_SLOT[key] ?? 0) + 1}`;

/** The donut's marks (components/allocation-charts.tsx `donutOption`; the native screen's Tokens.swift reads them from here). */
export const DONUT_MARK = { cornerRadius: 4, targetOpacity: 0.45 } as const;

export const sliceLabel = (key: string): Bilingual => SLICE[key] ?? { en: key, zh: key };

/** The chart's accessible name: the page's label, then the lens. */
export const donutChartName = (label: Bilingual, lens: Lens): string => `${bi(label)} · ${bi(LENS[lens])}`;

/** The row of lens buttons' accessible name. */
export const LENS_GROUP_NAME = 'Lens 分法';

export const RING_NOTE: Bilingual = { en: 'Outer ring: actual. Inner ring: the SAA target.', zh: '外圈為實際比例，內圈為 SAA 目標。' };
export const TAP_HINT: Bilingual = { en: 'Tap a slice or row for its holdings.', zh: '點選區塊或列 → 持股。' };
export const NOTHING_HELD: Bilingual = { en: 'Nothing held here yet.', zh: '目前沒有持有。' };
export const DONUT_COLUMNS = { actual: { en: 'Actual', zh: '實際' }, target: { en: 'Target', zh: '目標' }, value: { en: 'Value (TWD)', zh: '市值（台幣）' } } satisfies Record<string, Bilingual>;

/** A slice card's accessible name, and the name of its close button. */
export const sliceCardName = (key: string): string => `${bi(sliceLabel(key))} 成分`;
export const CLOSE_NAME = 'Close 關閉';

/** A slice's target as the table prints it: a dash where its lens has none. */
export const sliceTarget = (slice: Pick<Slice, 'target'>): string => (slice.target === null ? '—' : percent(slice.target));

/** The mark on a slice card's close button, beside its name. */
export const CLOSE_GLYPH = '✕';

/** A holding's share of its slice (not of the whole pool): the figure and the width of its bar. */
export const holdingShare = (slice: Pick<Slice, 'valueTwd'>, holding: Pick<SliceHolding, 'valueTwd'>): number => (slice.valueTwd > 0 ? holding.valueTwd / slice.valueTwd : 0);

/** A slice card's head line after its name: the slice's share of the pool and its value. */
export const sliceHead = (slice: Pick<Slice, 'weight' | 'valueTwd'>): string => `${percent(slice.weight)} · ${twd(slice.valueTwd)}`;
