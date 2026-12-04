/**
 * The allocation donut's words (components/allocation-charts.tsx), shared with the dashboard's screen
 * model (lib/native/screens/dashboard.ts) so the page and the native screen print the same.
 */
import { percent } from './format';
import { bi, LENS, SLICE, type Bilingual } from './i18n';
import type { Lens, Slice } from './models/allocation';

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
