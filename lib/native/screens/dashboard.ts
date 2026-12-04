/**
 * The dashboard's screen model (docs/prd/12-native-app.md, "Part 1"): the figures and words of
 * app/page.tsx as JSON, worked out by the page's own view loader (lib/views/dashboard.ts) and its own
 * wording (lib/dashboard-text.ts, lib/risk-text.ts, lib/format.ts, lib/i18n.ts), so the native screen says
 * what the web page says. Mirrored field for field by ios/LongViewKit's DashboardBody.
 *
 * Every string a person reads is Chinese; `a11y` is the accessible name (English and Chinese, as the
 * page's aria-labels). Colours are named (`tone`, `line`), never written as hex. A section the page shows
 * as "could not read" is `{ unavailable }`. The in-page banners are not here: the bell carries them.
 */
import { MAIN, matches } from '@/components/nav-pages';
import { DataError } from '@/lib/data/core';
import {
  attributionLine,
  dataProblemText,
  longDate,
  monteCarloLine,
  PLAN_CHART_LABEL,
  planFacts,
  planStatus,
  posterChartLabel,
  posterValue,
  ruleHead,
  unavailableText,
  watchLine,
  weekMove,
  windfallFacts,
  windfallSplit,
} from '@/lib/dashboard-text';
import { percent, twd } from '@/lib/format';
import { bi, LABELS, LENS, PLAN_SERIES, SLICE, zh, type Bilingual } from '@/lib/i18n';
import type { Glow } from '@/lib/models/glow';
import type { RiskReport, VarPoint } from '@/lib/models/risk';
import { LENSES, type Lens } from '@/lib/models/allocation';
import { LIGHT_ICON, lightText } from '@/lib/red-flag-text';
import {
  BEYOND,
  binRange,
  binTicks,
  binTip,
  blocker,
  distribution,
  isBeyond,
  OTHER,
  RETURNS_TABLE,
  riskFormula,
  riskHorizons,
  riskInputs,
  riskMethod,
  sparklineCaption,
  sparklineSummary,
  cutoffText,
  weekLabel,
  weeklyTable,
} from '@/lib/risk-text';
import type { ShellAction, ShellTop } from '@/lib/shell';
import { loadDashboardView, type DashboardView } from '@/lib/views/dashboard';

import type { NativeScreenDef } from '../registry';
import { alertTiles, cell, fact, info, link, say, table, unavailable, type AlertTilesModel, type FactModel, type InfoModel, type LinkModel, type Section, type TableModel } from './parts';

/** A chart the page hands to the shell, by its `data-native-chart` key (components/native-charts.ts). */
export interface ChartRef {
  chart: string;
  a11y: string;
}

export interface Poster {
  /** "2026 年 10 月 29 日 · 週四". */
  date: string;
  label: string;
  a11y: string;
  /** The total as PosterValue prints it: a small sign, the whole dollars, the cents with their point. */
  value: { currency: string; whole: string; decimals: string; a11y: string };
  /** The 7-day capsule: its mark, the return (null when unknown) and the TWD with its period; null while the line is younger than a week. */
  week: { mark: string; change: string | null; text: string; tone: Glow['tone']; a11y: string } | null;
  glow: Glow;
  /** A new milestone step: the ring plays once around the value. */
  ring: { step: number } | null;
  /** 'poster' when the page draws the line (two closes at least), else null. */
  chart: 'poster' | null;
  chartA11y: string | null;
}

export interface RulesCard {
  title: string;
  a11y: string;
  tone: 'alert' | 'watch' | 'ok';
  count: string;
  which: string | null;
  tiles: AlertTilesModel;
  link: LinkModel;
}

export interface VarHorizon {
  key: string;
  tab: string;
  tabA11y: string;
  label: string;
  value: string;
  share: string;
  note: string;
  /** Label, figure, share and note in one sentence. */
  a11y: string;
  /** The page's `var` chart for this tab, or null with `caption` saying why. */
  chart: ChartRef | null;
  caption: string;
}

/** The VaR histogram, drawn natively from these (the page's own chart is not handed over): bars by bin, the cutoff, the legend and the axis. */
export interface Histogram {
  a11y: string;
  /** The cutoff as a positive share of the value: the line stands at its negative. */
  cutoff: number;
  /** The cutoff line's label. */
  cutoffLabel: string;
  /** The legend: bars beyond the VaR (accent), other weeks (context), the cutoff line (text). */
  legend: Array<{ label: string; a11y: string; shape: 'rect' | 'line'; line: 'accent' | 'context' | 'text' }>;
  bins: Array<{ from: number; to: number; count: number; beyond: boolean; tip: { title: string; value: string; label: string; a11y: string } }>;
  /** The x axis's labels, at the bins' edges; a chart thins them where they crowd. */
  ticks: Array<{ value: number; text: string }>;
}

/** A fold inside the details: its summary line and what opens. */
export interface Fold<T> {
  summary: string;
  a11y: string;
  content: T;
}

export interface RiskDetails {
  summary: string;
  a11y: string;
  /** The summary's second part ("52 週中 3 週超過風險值"); null until a VaR is worked out. */
  beyond: string | null;
  /** Where the VaR sits among the past weeks; null until a VaR is worked out. */
  distribution: {
    title: string;
    facts: FactModel[];
    info: InfoModel;
    histogram: Histogram;
    returns: Fold<TableModel>;
  } | null;
  /** What the VaR is made of; null until a VaR is worked out. */
  inputs: {
    title: string;
    info: InfoModel;
    table: TableModel;
    standIns: { text: string; a11y: string } | null;
    correlations: Fold<TableModel>;
  } | null;
  /** The formula with today's numbers, an ⓘ fold with its own name. */
  formula: { label: string; a11y: string; lines: Array<{ text: string; a11y: string }> } | null;
  /** The 52-week line as a table; null while it has a single point. */
  weekly: Fold<TableModel> | null;
  method: { summary: string; a11y: string; notes: Array<{ text: string; a11y: string }>; link: LinkModel };
}

export interface RiskCard {
  title: string;
  a11y: string;
  /** Why there is no figure: the config is missing (watch), or nothing can be measured yet (info). */
  notice: { text: string; a11y: string; tone: 'watch' | 'info' } | null;
  horizons: VarHorizon[];
  info: InfoModel | null;
  /** The fold under the card, as the page's RiskDetails draws it. */
  details: RiskDetails;
}

export interface WatchRow {
  key: string;
  /** The ticker as a link to its valuation; null while the stock has no saved value (its text names it). */
  ticker: string | null;
  href: string | null;
  text: string;
  a11y: string;
  light: { text: string; a11y: string; href: string; icon: string; tone: string } | null;
}

export interface WatchlistCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  rows: WatchRow[];
}

export interface WeekCard {
  title: string;
  a11y: string;
  empty: string | null;
  events: Array<{ key: string; when: string; text: string; a11y: string }>;
  /** Shown while no DCA day is set, with a link to set it. */
  dca: { text: string; a11y: string; link: LinkModel } | null;
}

export interface DonutSlice {
  key: string;
  label: string;
  a11y: string;
  /** Its colour is the class's chart line, by key. */
  line: string;
  share: string;
  weight: number;
  value: string;
  target: string | null;
  targetWeight: number | null;
  holdings: Array<{ key: string; ticker: string | null; label: string; share: string; fraction: number; value: string }>;
}

export interface DonutCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  chart: {
    a11y: string;
    lenses: Array<{ key: Lens; label: string; a11y: string; chartA11y: string; ringNote: string | null; slices: DonutSlice[] }>;
    columns: { actual: string; target: string; value: string };
    hint: string;
    holdingsEmpty: string;
  } | null;
}

export interface WindfallCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  meter: { fraction: number; a11y: string } | null;
  facts: FactModel[];
  plan: Section<{ text: string; a11y: string }>;
}

export interface PlanCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  facts: FactModel[];
  chart: ChartRef | null;
  legend: Array<{ label: string; a11y: string; line: 'actual' | 'planned' }>;
}

export interface UpdateCard {
  title: string;
  text: string;
  a11y: string;
  link: LinkModel;
}

export interface DashboardBody {
  poster: Poster;
  /** Null while no rule is on the board. */
  rules: RulesCard | null;
  risk: Section<RiskCard>;
  watchlist: Section<WatchlistCard>;
  week: WeekCard;
  donut: DonutCard;
  windfall: WindfallCard;
  plan: Section<PlanCard>;
  /** The monthly runs, in the week each updates only. */
  updates: { monteCarlo: UpdateCard | null; attribution: UpdateCard | null };
}

/** What the page shows in place of itself when its first read failed (components/data-problem.tsx). */
export interface DashboardProblemBody {
  problem: { text: string; a11y: string; hint: string; hintA11y: string };
}

const TITLE = (text: Bilingual) => ({ title: zh(text), a11y: bi(text, true) });

const POSTER_LABEL = '總市值';

/** The poster's glass buttons as the bridge reads them off the hero (components/shell-bridge.tsx lentActions); app/page.tsx and components/refresh-data.tsx hold the same attributes (dashboard.test.ts checks). */
export const DASHBOARD_ACTIONS: readonly ShellAction[] = [
  { key: 'account', symbol: 'person.crop.circle', label: '帳號 Account', sheet: '/account?sheet=account', placement: 'leading' },
  { key: 'search', symbol: 'magnifyingglass', label: '搜尋 Search', sheet: '/search?sheet=search' },
  { key: 'notifications', symbol: 'bell', label: '推播 Notifications' },
  { key: 'refresh', symbol: 'arrow.clockwise', label: '更新最新資料 Refresh the latest data' },
];

/** The dashboard's top as the bridge sends it on `/` (readTop): the poster is the top, and the 本週 tab's row of pages is the segments. */
export function dashboardTop(): ShellTop {
  const tab = MAIN.find((page) => page.href === '/');
  const pages = tab?.sub ?? [];
  return {
    title: null,
    statusBar: 'dark',
    back: false,
    actions: DASHBOARD_ACTIONS,
    segments: pages.length < 2 ? null : { labels: pages.map((page) => page.label.zh), current: Math.max(0, pages.findIndex((page) => matches(page, '/'))) },
  };
}

function poster(view: DashboardView): Poster {
  const { line, glow, milestone, totalTwd } = view;
  const tone = glow?.tone ?? 'flat';
  const value = posterValue(totalTwd);
  const week = line?.week ? weekMove(line.week, tone) : null;
  return {
    date: longDate(view.today),
    label: POSTER_LABEL,
    a11y: POSTER_LABEL,
    value: { ...value, a11y: `${value.currency}${value.whole}${value.decimals}` },
    week: week && { ...week, tone, a11y: `${week.mark} ${week.change ?? ''} ${week.text}`.replace(/\s+/g, ' ') },
    glow: { tone, k: glow?.k ?? 0 },
    ring: milestone?.celebrate ? { step: milestone.step } : null,
    chart: line && line.points.length >= 2 ? 'poster' : null,
    chartA11y: line && line.points.length >= 2 ? posterChartLabel(line) : null,
  };
}

function rules(view: DashboardView): RulesCard | null {
  const { items, tone } = view.rules;
  if (items.length === 0) return null;
  const head = ruleHead(view.rules);
  return {
    ...TITLE({ en: 'Rules', zh: '規則' }),
    tone,
    count: head.count,
    which: head.which || null,
    tiles: alertTiles(items, tone),
    link: { label: '規則警示與建議', a11y: '規則警示與建議', href: '/proposals' },
  };
}

const named = (text: Bilingual) => ({ label: zh(text), a11y: bi(text, true) });

function riskDetails(report: RiskReport | undefined, line: readonly VarPoint[]): RiskDetails {
  const ready = report && report.weekVar !== null && report.sigma !== null && report.measured.exposures.length > 0;
  const figures = ready ? distribution(report) : null;
  const inputs = ready ? riskInputs(report) : null;
  const formula = ready ? riskFormula(report) : null;
  const weekly = ready && line.length > 1 ? weeklyTable(line) : null;
  const method = riskMethod(report);
  const fold = <T>(summary: Bilingual, content: T): Fold<T> => ({ summary: zh(summary), a11y: bi(summary), content });
  return {
    summary: '分布圖與組成',
    a11y: 'Distribution and make-up 分布圖與組成',
    beyond: figures ? `${figures.weeks} 週中 ${figures.beyond} 週超過風險值` : null,
    distribution:
      ready && figures
        ? {
            title: zh(figures.title),
            facts: figures.facts.map(fact),
            info: info(figures.info),
            histogram: {
              a11y: bi(figures.chartLabel),
              cutoff: figures.cutoff,
              cutoffLabel: cutoffText(figures.cutoff),
              legend: [
                { ...named(BEYOND), shape: 'rect', line: 'accent' },
                { ...named(OTHER), shape: 'rect', line: 'context' },
                { ...named(weekLabel(report)), shape: 'line', line: 'text' },
              ],
              bins: figures.bins.map((bin) => {
                const tip = binTip(bin, figures.cutoff);
                return { from: bin.from, to: bin.to, count: bin.count, beyond: isBeyond(bin, figures.cutoff), tip: { title: tip.title, value: tip.value, label: zh(tip.label), a11y: bi(tip.label) } };
              }),
              ticks: binTicks(figures.bins),
            },
            returns: fold(
              RETURNS_TABLE.summary,
              table(
                [{ label: RETURNS_TABLE.columns[0]! }, { label: RETURNS_TABLE.columns[1]!, end: true }],
                figures.bins.map((bin) => ({
                  key: String(bin.from),
                  cells: [cell(binRange(bin), { nowrap: true, note: isBeyond(bin, figures.cutoff) ? zh(RETURNS_TABLE.beyond) : null }), cell(String(bin.count), { align: 'end' })],
                })),
              ),
            ),
          }
        : null,
    inputs:
      ready && inputs
        ? {
            title: zh(inputs.title),
            info: info(inputs.info),
            table: table(
              inputs.columns.map((label, index) => ({ label, end: index > 1 })),
              [
                ...inputs.rows.map((row) => ({
                  key: row.proxy,
                  cells: [cell(row.proxy, { strong: true }), cell(row.names, { small: true }), cell(row.weight, { align: 'end' }), cell(row.sigma, { align: 'end' }), cell(row.share, { align: 'end' })],
                })),
                ...(inputs.cash
                  ? [{ key: 'cash', cells: [cell(zh(inputs.cash.label)), cell(inputs.cash.names, { small: true }), cell(inputs.cash.weight, { align: 'end' }), cell(inputs.cash.sigma, { align: 'end' }), cell(inputs.cash.share, { align: 'end' })] }]
                  : []),
              ],
              [
                {
                  key: 'total',
                  cells: [cell(zh(inputs.total.label), { strong: true }), cell(inputs.total.value, { small: true }), cell(inputs.total.weight, { align: 'end' }), cell(inputs.total.sigma, { align: 'end', strong: true }), cell(inputs.total.share, { align: 'end' })],
                },
              ],
            ),
            standIns: inputs.standIns ? say(inputs.standIns) : null,
            correlations: fold(
              inputs.correlations.summary,
              table(
                [{ label: null }, ...inputs.correlations.proxies.map((proxy) => ({ label: { en: proxy, zh: proxy }, end: true }))],
                inputs.correlations.proxies.map((proxy, i) => ({ key: proxy, cells: [cell(proxy, { strong: true }), ...(inputs.correlations.rows[i] ?? []).map((value) => cell(value, { align: 'end' }))] })),
              ),
            ),
          }
        : null,
    formula: formula ? { label: zh(formula.label), a11y: bi(formula.label), lines: formula.lines.map((text) => say(text)) } : null,
    weekly: weekly
      ? fold(
          weekly.summary,
          table(
            weekly.columns.map((label, index) => ({ label, end: index > 0 })),
            weekly.rows.map((row) => ({ key: row.date, cells: [cell(row.date, { nowrap: true }), cell(row.value, { align: 'end' }), cell(row.share, { align: 'end' })] })),
          ),
        )
      : null,
    method: { summary: zh(method.summary), a11y: bi(method.summary), notes: method.notes.map((note) => say(note)), link: link(method.link.label, method.link.href) },
  };
}

function risk(view: DashboardView): Section<RiskCard> {
  if (view.risk instanceof DataError) return unavailable(unavailableText({ en: 'Value at Risk', zh: '風險值' }, view.risk));
  const { report, line, recent } = view.risk;
  const why = report ? blocker(report) : undefined;
  const notice = !report
    ? {
        ...say({
          en: 'The var setting is missing from the config table or not valid: run npx supabase db push, or check its numbers in the Table Editor.',
          zh: 'config 表中的 var 設定不存在或數值無效：請執行 npx supabase db push，或在 Table Editor 檢查其數值。',
        }),
        tone: 'watch' as const,
      }
    : why
      ? { ...say(why), tone: 'info' as const }
      : null;
  const horizons = report && !why ? riskHorizons(report.settings).map((horizon, index): VarHorizon => {
        const scale = Math.sqrt(horizon.weeks);
        const value = twd(report.weekVar === null ? 0 : report.weekVar * scale);
        const shareText = percent(report.measured.valueTwd > 0 ? (report.weekVar ?? 0) * scale / report.measured.valueTwd : null);
        const share: Bilingual = { en: `(${shareText} of portfolio)`, zh: `（投資組合的 ${shareText}）` };
        const points = index === 0 ? recent : line;
        const summary = sparklineSummary(points, scale, horizon.label, index === 0);
        const first = points[0];
        return {
          key: horizon.tab.en,
          tab: zh(horizon.tab),
          tabA11y: bi(horizon.tab),
          label: zh(horizon.label),
          value,
          share: zh(share),
          note: zh(horizon.note),
          a11y: `${bi(horizon.label, true)} ${value} ${bi(share)} ${bi(horizon.note)}`,
          chart: summary ? { chart: 'var', a11y: bi(summary) } : null,
          caption: summary && first ? zh(sparklineCaption(first, index === 0)) : '近 52 週走勢將每夜累積。',
        };
      })
    : [];
  const unpriced = report?.unpriced ?? [];
  return {
    ...TITLE({ en: 'Value at Risk, whole portfolio', zh: '風險值（整個投資組合）' }),
    notice,
    horizons,
    info:
      report && report.measured.valueTwd > 0
        ? info({
            en: `Weekly returns from ${report.window.from} to ${report.window.to}; the portfolio, both pools, at its newest closes: ${twd(report.measured.valueTwd)}.${unpriced.length > 0 ? ` Left out until priced: ${unpriced.map((holding) => holding.ticker ?? holding.label).join(', ')}.` : ''}`,
            zh: `週報酬期間 ${report.window.from} 至 ${report.window.to}；投資組合（兩個資金池）以最新收盤價計：${twd(report.measured.valueTwd)}。${unpriced.length > 0 ? ` 尚未計價，暫不列入：${unpriced.map((holding) => holding.ticker ?? holding.label).join('、')}。` : ''}`,
          })
        : null,
    details: riskDetails(report, line),
  };
}

function watchlist(view: DashboardView): Section<WatchlistCard> {
  const data = view.workbench;
  if (data instanceof DataError) return unavailable(unavailableText({ en: 'the watchlist', zh: '觀察清單' }, data));
  const lightOf = new Map((view.flags instanceof DataError ? [] : view.flags.companies).map((company) => [company.security.ticker, company.assessment]));
  const watched = data.stocks.filter((stock) => stock.watch?.active);
  return {
    ...TITLE({ en: 'Watchlist', zh: '觀察清單' }),
    link: link({ en: 'Valuation', zh: '估值' }, '/holdings#valuation'),
    empty: watched.length === 0 ? zh({ en: 'No stock watched: add one under Holdings → Valuation.', zh: '尚無觀察中的個股：請在「持倉 → 估值」加入。' }) : null,
    rows: watched.map((bench): WatchRow => {
      const ticker = bench.security.ticker;
      const { linked, text } = watchLine(bench, data.rules);
      const assessment = lightOf.get(ticker);
      const icon = LIGHT_ICON[assessment?.light ?? 'none'];
      const lightWords: Bilingual | null = assessment
        ? { en: `${lightText(assessment.light).en}, ${Math.round(assessment.coverage)}% covered`, zh: `${lightText(assessment.light).zh}，覆蓋 ${Math.round(assessment.coverage)}%` }
        : null;
      return {
        key: ticker,
        ticker: linked ? ticker : null,
        href: linked ? `/valuation?t=${encodeURIComponent(ticker)}` : null,
        ...say(text),
        light: lightWords ? { ...say(lightWords), href: `/red-flags?t=${encodeURIComponent(ticker)}`, icon: icon.icon, tone: icon.className } : null,
      };
    }),
  };
}

function week(view: DashboardView): WeekCard {
  const { events, dcaDaySet } = view.coming;
  const dca: Bilingual = { en: 'DCA day not set.', zh: '未設定扣款日。' };
  return {
    ...TITLE({ en: 'Coming week', zh: '下週事件' }),
    empty: events.length === 0 ? zh({ en: 'Nothing scheduled in the next seven days.', zh: '未來七天沒有排定的事件。' }) : null,
    events: events.map((event) => ({ key: `${event.date}${event.what.en}`, when: `${event.date}${event.time ? ` ${event.time}` : ''}`, ...say(event.what) })),
    dca: dcaDaySet ? null : { ...say(dca), link: link(LABELS.rules, '/rules#settings') },
  };
}

function donut(view: DashboardView): DonutCard {
  const { split } = view;
  const label: Bilingual = { en: 'Donut chart of the regular pool’s allocation; the Allocation page lists every slice.', zh: '一般資金池的資產配置圓餅圖；資產配置頁列出每個區塊。' };
  const name = (key: string): Bilingual => SLICE[key] ?? { en: key, zh: key };
  return {
    ...TITLE({ en: 'Allocation, regular pool', zh: '資產配置（一般資金池）' }),
    link: link({ en: 'Other pools and the table', zh: '其他資金池與表格' }, '/allocation'),
    empty: split.totalTwd <= 0 ? zh({ en: 'This pool holds nothing priced yet.', zh: '這個資金池目前沒有已計價的持有。' }) : null,
    chart:
      split.totalTwd <= 0
        ? null
        : {
            a11y: bi(label),
            lenses: LENSES.map((lens) => {
              const slices = split.slices[lens];
              const ringTarget = slices.some((slice) => slice.target !== null);
              return {
                key: lens,
                label: zh(LENS[lens]),
                a11y: bi(LENS[lens]),
                chartA11y: `${bi(label)} · ${bi(LENS[lens])}`,
                ringNote: ringTarget ? zh({ en: 'Outer ring: actual. Inner ring: the SAA target.', zh: '外圈為實際比例，內圈為 SAA 目標。' }) : null,
                slices: slices.map((slice): DonutSlice => ({
                  key: slice.key,
                  label: zh(name(slice.key)),
                  a11y: bi(name(slice.key)),
                  line: slice.key,
                  share: percent(slice.weight),
                  weight: slice.weight,
                  value: twd(slice.valueTwd),
                  target: slice.target === null ? null : percent(slice.target),
                  targetWeight: slice.target,
                  holdings: slice.holdings.map((holding) => {
                    const fraction = slice.valueTwd > 0 ? holding.valueTwd / slice.valueTwd : 0;
                    return { key: holding.key, ticker: holding.ticker, label: holding.label, share: percent(fraction), fraction, value: twd(holding.valueTwd) };
                  }),
                })),
              };
            }),
            columns: { actual: zh({ en: 'Actual', zh: '實際' }), target: zh({ en: 'Target', zh: '目標' }), value: zh({ en: 'Value (TWD)', zh: '市值（台幣）' }) },
            hint: zh({ en: 'Tap a slice or row for its holdings.', zh: '點選區塊或列 → 持股。' }),
            holdingsEmpty: zh({ en: 'Nothing held here yet.', zh: '目前沒有持有。' }),
          },
  };
}

function windfall(view: DashboardView): WindfallCard {
  const split = windfallSplit(view.portfolio.holdings);
  const plan = view.windfall;
  const fraction = split.total > 0 ? Math.max(0, Math.min(1, split.deployed / split.total)) : 0;
  return {
    ...TITLE({ en: 'Windfall progress', zh: '大額資金進度' }),
    link: link(LABELS.windfall, '/windfall'),
    empty: split.total <= 0 ? zh({ en: 'None yet.', zh: '尚無。' }) : null,
    meter: split.total > 0 ? { fraction, a11y: `Deployed ${percent(split.deployed / split.total)} 已投入 ${percent(split.deployed / split.total)}` } : null,
    facts: split.total > 0 ? windfallFacts(split).map(fact) : [],
    plan:
      plan instanceof DataError
        ? unavailable(unavailableText({ en: 'the windfall plan', zh: '大額資金計畫' }, plan))
        : say(plan ? planStatus(plan, view.today) : { en: 'No tranche plan yet.', zh: '尚無分批計畫。' }),
  };
}

function plan(view: DashboardView): Section<PlanCard> {
  if (view.plan instanceof DataError) return unavailable(unavailableText({ en: 'the plan', zh: '計畫' }, view.plan));
  const { saved, rows } = view.planRows;
  const latest = rows[rows.length - 1];
  const shown = saved && latest && latest.index !== 0 ? latest : null;
  return {
    ...TITLE({ en: 'Actual vs plan', zh: '實際與計畫對照' }),
    link: link(LABELS.calculator, '/plan#actual-vs-plan'),
    empty: !saved ? zh({ en: 'No plan saved yet.', zh: '尚未儲存計畫。' }) : shown ? null : zh({ en: "Starts after the plan's first month.", zh: '計畫第一個月結束後開始。' }),
    facts: shown ? planFacts(shown).map(fact) : [],
    chart: shown ? { chart: 'against-plan', a11y: bi(PLAN_CHART_LABEL) } : null,
    legend: shown
      ? [
          { label: zh(PLAN_SERIES.actual), a11y: bi(PLAN_SERIES.actual), line: 'actual' },
          { label: zh(PLAN_SERIES.planned), a11y: bi(PLAN_SERIES.planned), line: 'planned' },
        ]
      : [],
  };
}

function update(line: { title: Bilingual; text: Bilingual; link: Bilingual } | null, href: string): UpdateCard | null {
  return line && { title: zh(line.title), text: zh(line.text), a11y: `${bi(line.title, true)} ${bi(line.text)}`, link: link(line.link, href) };
}

export function buildDashboard(view: DashboardView): DashboardBody {
  const { simulation, attribution, today } = view;
  return {
    poster: poster(view),
    rules: rules(view),
    risk: risk(view),
    watchlist: watchlist(view),
    week: week(view),
    donut: donut(view),
    windfall: windfall(view),
    plan: plan(view),
    updates: {
      monteCarlo: update(simulation instanceof DataError || !simulation ? null : monteCarloLine(simulation, today), '/monte-carlo'),
      attribution: update(attribution instanceof DataError || !attribution ? null : attributionLine(attribution, today), '/attribution'),
    },
  };
}

export const dashboardScreen: NativeScreenDef = {
  id: 'dashboard',
  pattern: '/',
  async build(ctx) {
    const view = await loadDashboardView(ctx.supabase, ctx.today);
    if (view instanceof DataError) {
      const { text, hint } = dataProblemText(view.table, view.detail);
      const body: DashboardProblemBody = { problem: { ...say(text), hint: zh(hint), hintA11y: bi(hint) } };
      // The page draws no poster then, so no glass buttons either (the sub-tabs stay).
      return { top: { ...dashboardTop(), actions: [] }, body };
    }
    return { top: dashboardTop(), body: buildDashboard(view) };
  },
};
