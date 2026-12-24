/**
 * The dashboard's wording and figures that need more than a lookup, in one place so the page
 * (app/page.tsx) and its native screen model (lib/native/screens/dashboard.ts) print the same
 * words: nothing here is shown by one and rewritten by the other.
 */
import type { DashboardView } from '@/lib/views/dashboard';

import type { loadLastAttribution } from './data/attribution';
import type { loadLastRun } from './data/planning';
import type { StockBench } from './data/valuation';
import type { WindfallPlanRecord } from './data/windfall';
import { addDays } from './dates';
import { money, percent, signedPercent, signedTwd, twd } from './format';
import { LABELS, PLAN_SERIES, type Bilingual } from './i18n';
import { lightText } from './red-flag-text';
import { marginOfSafety, zoneOf } from './models/intrinsic';
import type { Glow } from './models/glow';
import { gap, type PlanRow } from './models/projection';
import type { Gain, ValueLine } from './models/value-line';
import { savedFor } from './models/workbench';

/** The dashboard's fixed words, by where they stand: the page and its screen model both print these. */
export const TEXT = {
  portfolioValue: { en: 'Portfolio value', zh: '總市值' },
  rules: { en: 'Rules', zh: '規則' },
  rulesMore: '規則警示與建議',
  watchlist: { en: 'Watchlist', zh: '觀察清單' },
  valuation: { en: 'Valuation', zh: '估值' },
  noneWatched: { en: 'No stock watched: add one under Holdings → Valuation.', zh: '尚無觀察中的個股：請在「持倉 → 估值」加入。' },
  comingWeek: { en: 'Coming week', zh: '下週事件' },
  nothingScheduled: { en: 'Nothing scheduled in the next seven days.', zh: '未來七天沒有排定的事件。' },
  dcaNotSet: { en: 'DCA day not set.', zh: '未設定扣款日。' },
  allocation: { en: 'Allocation, regular pool', zh: '資產配置（一般資金池）' },
  otherPools: { en: 'Other pools and the table', zh: '其他資金池與表格' },
  nothingPriced: { en: 'This pool holds nothing priced yet.', zh: '這個資金池目前沒有已計價的持有。' },
  donutLabel: { en: 'Donut chart of the regular pool’s allocation; the Allocation page lists every slice.', zh: '一般資金池的資產配置圓餅圖；資產配置頁列出每個區塊。' },
  windfall: { en: 'Windfall progress', zh: '大額資金進度' },
  windfallNone: { en: 'None yet.', zh: '尚無。' },
  noTranchePlan: { en: 'No tranche plan yet.', zh: '尚無分批計畫。' },
  actualVsPlan: { en: 'Actual vs plan', zh: '實際與計畫對照' },
  noPlanSaved: { en: 'No plan saved yet.', zh: '尚未儲存計畫。' },
  planLater: { en: "Starts after the plan's first month.", zh: '計畫第一個月結束後開始。' },
  /** What a section is called when it could not be read. */
  what: {
    risk: { en: 'Value at Risk', zh: '風險值' },
    watchlist: { en: 'the watchlist', zh: '觀察清單' },
    plan: { en: 'the plan', zh: '計畫' },
    windfallPlan: { en: 'the windfall plan', zh: '大額資金計畫' },
  },
} satisfies Record<string, Bilingual | string | Record<string, Bilingual>>;

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** "2026 年 10 月 29 日 · 週四" for a Taipei date. */
export function longDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
  return `${year} 年 ${month} 月 ${day} 日 · 週${WEEKDAYS[weekday]}`;
}

/**
 * A figure in the pieces the page writes it in. The page prints each as its own text node, which the browser places on a
 * 1/64 px step: joined into one, what follows moves and is drawn differently. The native screen model joins them.
 */
export type Pieces = readonly string[];

/** The total as the poster shows it: a small currency sign, the whole dollars, the cents faded (with their point). */
export function posterValue(twdValue: number): { currency: string; whole: string; decimals: Pieces } {
  const cents = Math.round(Math.abs(twdValue) * 100);
  return { currency: twdValue < 0 ? '−NT$' : 'NT$', whole: Math.floor(cents / 100).toLocaleString('en-US'), decimals: ['.', String(cents % 100).padStart(2, '0')] };
}

/** The 7-day capsule's three parts: ▲ or ▼ (持平 when flat), the return, and the TWD with its period. */
export function weekMove(gain: Gain, tone: Glow['tone']): { mark: string; change: Pieces | null; text: Pieces } {
  return {
    mark: tone === 'flat' ? '持平' : tone === 'up' ? '▲' : '▼',
    change: gain.change === null ? null : [Math.abs(gain.change * 100).toFixed(2), '%'],
    text: [signedTwd(Math.round(gain.gain)), ' · 近 7 天'],
  };
}

/** The poster line's accessible name: both languages in one string, as the page's aria-label. */
export function posterChartLabel(line: ValueLine): string {
  const since = line.points[0]?.date;
  const now = signedPercent(line.total.change, 2);
  return `Rise and fall of both pools since ${since}, now ${now} 兩個資金池自 ${since} 起的漲跌幅，目前 ${now}`;
}

/** The rules fold's closed line: how many need him, and which. */
export function ruleHead({ items, tone }: DashboardView['rules']): { count: string; which: string } {
  const firing = items.filter((item) => item.tone === tone && tone !== 'ok');
  return {
    count: tone === 'alert' ? `${firing.length} 項需處理` : tone === 'watch' ? `${firing.length} 項注意` : '全部正常',
    which: firing.map((item) => `${item.code ? `${item.code} ` : ''}${item.title.zh}`).join(' · '),
  };
}

/** What a section shows in place of itself when its read failed. */
export function unavailableText(what: Bilingual, error: { table: string; detail: string }): Bilingual {
  return {
    en: `Could not read ${what.en} (${error.table}: ${error.detail}); if the app was just updated, run npx supabase db push.`,
    zh: `無法讀取${what.zh}（${error.table}：${error.detail}）；如果剛更新過程式，請執行 npx supabase db push。`,
  };
}

/** What the page shows instead of itself when its read failed (components/data-problem.tsx). */
export function dataProblemText(table: string, detail: string): { text: Bilingual; hint: Bilingual } {
  return {
    text: { en: `Could not read ${table} from the database: ${detail}`, zh: `無法從資料庫讀取 ${table}：${detail}` },
    hint: {
      en: 'If the app was just updated, apply its database changes with npx supabase db push (docs/supabase-setup.md, step 3).',
      zh: '如果剛更新過程式，請執行 npx supabase db push 套用資料庫變更（見 docs/supabase-setup.md 第 3 步）。',
    },
  };
}

/** One watched stock's line: its ticker (a link once it has a saved value) and what follows it. */
export function watchLine(bench: StockBench, rules: { buy: number | null; trim: number | null }): { linked: boolean; text: Bilingual } {
  const ticker = bench.security.ticker;
  const saved = savedFor(bench.saved, ticker, bench.assumed.model)[0];
  const price = bench.series.closes[bench.series.closes.length - 1];
  const buy = bench.watch?.buy ?? rules.buy;
  const trim = bench.watch?.trim ?? rules.trim;
  if (!saved || !price || buy === null || trim === null) return { linked: false, text: { en: `${ticker}: no saved value yet`, zh: `${ticker}：尚無已儲存的估值` } };
  const zone = zoneOf(price.close, saved.base, { buy, trim });
  const where =
    zone.zone === 'buy'
      ? { en: 'in the buy zone', zh: '在買入區' }
      : zone.zone === 'trim'
        ? { en: 'in the trim zone', zh: '在減碼區' }
        : { en: `${percent(zone.toBuy)} above the buy zone, ${percent(zone.toTrim)} below the trim zone`, zh: `距買入區 ${percent(zone.toBuy)}、距減碼區 ${percent(zone.toTrim)}` };
  const margin = signedPercent(marginOfSafety(saved.base, price.close));
  const currency = bench.security.currency;
  return {
    linked: true,
    text: { en: `${money(price.close, currency)} vs ${money(saved.base, currency)} (${margin}): ${where.en}`, zh: `${money(price.close, currency)} 對 ${money(saved.base, currency)}（${margin}）：${where.zh}` },
  };
}

/** What the windfall pool holds: all of it, the part waiting as cash, and the part invested. */
export function windfallSplit(holdings: DashboardView['portfolio']['holdings']): { total: number; waiting: number; deployed: number } {
  const windfall = holdings.filter((holding) => holding.pool === 'windfall' && holding.valueTwd !== null);
  const waiting = windfall.filter((holding) => holding.ticker === null && holding.productType === 'cash_mmf').reduce((sum, holding) => sum + (holding.valueTwd ?? 0), 0);
  const total = windfall.reduce((sum, holding) => sum + (holding.valueTwd ?? 0), 0);
  return { total, waiting, deployed: total - waiting };
}

/** The windfall card's two facts, once the pool holds something. */
export function windfallFacts({ total, waiting, deployed }: { total: number; waiting: number; deployed: number }) {
  return [
    { label: { en: 'Deployed', zh: '已投入' }, value: twd(deployed), note: { en: percent(deployed / total), zh: percent(deployed / total) } },
    { label: { en: 'Waiting as cash', zh: '等待中的現金' }, value: twd(waiting) },
  ];
}

/** The windfall meter: how much of the pool is invested, a share kept between 0 and 1 (its bar's width), and its accessible name. */
export function windfallMeter({ total, deployed }: { total: number; deployed: number }): { fraction: number; a11y: string } {
  const share = percent(deployed / total);
  return { fraction: Math.max(0, Math.min(1, deployed / total)), a11y: `Deployed ${share} 已投入 ${share}` };
}

/** A watched stock's red-flag light in words: its colour and how much of the checks it covers. */
export function watchLight(assessment: { light: Parameters<typeof lightText>[0]; coverage: number }): Bilingual {
  return { en: `${lightText(assessment.light).en}, ${Math.round(assessment.coverage)}% covered`, zh: `${lightText(assessment.light).zh}，覆蓋 ${Math.round(assessment.coverage)}%` };
}

/** A coming-week event's date, with its time after a space when it has one. */
export function eventWhen(event: { date: string; time?: string }): Pieces {
  return event.time ? [event.date, ` ${event.time}`] : [event.date];
}

/** The tranche plan in one line: how far along, on schedule or accelerated, and the next date. */
export function planStatus(plan: WindfallPlanRecord, today: string): Bilingual {
  const left = plan.tranches.filter((tranche) => tranche.status === 'scheduled');
  const pulled = plan.tranches.filter((tranche) => tranche.status === 'accelerated').length;
  const overdue = left.filter((tranche) => tranche.dueDate <= today).length;
  const next = left.find((tranche) => tranche.dueDate > today);
  const pace: Bilingual =
    left.length === 0
      ? { en: 'every tranche is in', zh: '所有批次都已投入' }
      : pulled > 0 || plan.tiersFired.length > 0
        ? { en: `accelerated${pulled > 0 ? ` (${pulled} pulled forward)` : ''}`, zh: `已加速${pulled > 0 ? `（${pulled} 批提前投入）` : ''}` }
        : { en: 'on schedule', zh: '依排程進行' };
  return {
    en: `Plan ${plan.tranches.length - left.length}/${plan.tranches.length} · ${pace.en}${overdue > 0 ? ` · ${overdue} due now` : ''}${next ? ` · next ${next.dueDate}` : ''}`,
    zh: `計畫 ${plan.tranches.length - left.length}/${plan.tranches.length} · ${pace.zh}${overdue > 0 ? ` · ${overdue} 批到期` : ''}${next ? ` · 下一批 ${next.dueDate}` : ''}`,
  };
}

/** The plan's newest month against what was planned: the two figures and the gap with its parts. */
export function planFacts(latest: PlanRow) {
  const diff = gap(latest);
  return [
    { label: { en: `Actual ${latest.date}`, zh: `實際 ${latest.date}` }, value: twd(latest.actual) },
    { label: { en: 'Plan', zh: '計畫' }, value: twd(latest.planned) },
    {
      label: { en: 'Gap', zh: '差距' },
      value: signedTwd(diff.total),
      note: { en: `put in ${signedTwd(diff.contributed)} · growth ${signedTwd(diff.growth)}`, zh: `投入 ${signedTwd(diff.contributed)} · 成長 ${signedTwd(diff.growth)}` },
      tone: diff.total >= 0 ? ('ok' as const) : ('watch' as const),
    },
  ];
}

/** The chart's accessible summary under the plan facts. */
export const PLAN_CHART_LABEL: Bilingual = {
  en: `${PLAN_SERIES.actual.en} and ${PLAN_SERIES.planned.en.toLowerCase()} at each month end; the calculator page lists every month.`,
  zh: `每個月底的${PLAN_SERIES.actual.zh}與${PLAN_SERIES.planned.zh}；複利計算機頁列出每個月。`,
};

type Run = NonNullable<Awaited<ReturnType<typeof loadLastRun>>>;

/** F5's monthly re-run, in the week it updates only: its heading and the median at the last mark with the chance of the goal; null otherwise. */
export function monteCarloLine(run: Run, today: string): { title: Bilingual; text: Bilingual; link: Bilingual } | null {
  if (run.runDate <= addDays(today, -7)) return null;
  const mark = run.marks[run.marks.length - 1];
  if (!mark) return null;
  return {
    title: { en: 'Monte Carlo, re-run this month', zh: '蒙地卡羅，本月重跑' },
    text: {
      en: `Year ${mark.year} median ${twd(mark.realMedian)} in today's money${mark.reaching === null ? '' : `; ${percent(mark.reaching, 0)} of paths reach the goal`}.`,
      zh: `第 ${mark.year} 年中位數 ${twd(mark.realMedian)}（今天幣值）${mark.reaching === null ? '' : `；${percent(mark.reaching, 0)} 的路徑達成目標`}。`,
    },
    link: LABELS.monteCarlo,
  };
}

type Attribution = NonNullable<Awaited<ReturnType<typeof loadLastAttribution>>>;

/** N2's monthly run, in the week it updates only: the month's effects, level 1; null otherwise. */
export function attributionLine(last: Attribution, today: string): { title: Bilingual; text: Bilingual; link: Bilingual } | null {
  if (last.savedAt.slice(0, 10) <= addDays(today, -7)) return null;
  return {
    title: { en: 'Attribution, updated this month', zh: '績效歸因，本月更新' },
    text: {
      en: `${last.periodEnd.slice(0, 7)} against the benchmark: allocation ${signedPercent(last.allocation, 2)}, selection ${signedPercent(last.selection, 2)}, interaction ${signedPercent(last.interaction, 2)}, currency ${signedPercent(last.fx, 2)}.`,
      zh: `${last.periodEnd.slice(0, 7)} 相對基準：配置 ${signedPercent(last.allocation, 2)}、選擇 ${signedPercent(last.selection, 2)}、交互 ${signedPercent(last.interaction, 2)}、匯率 ${signedPercent(last.fx, 2)}。`,
    },
    link: LABELS.attribution,
  };
}
