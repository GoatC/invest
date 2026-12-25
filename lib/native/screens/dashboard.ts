/**
 * The dashboard's screen model (docs/prd/12-native-app.md, "Part 1"): the figures and words of
 * app/page.tsx as JSON, worked out by the page's own view loader (lib/views/dashboard.ts) and its own
 * wording (lib/dashboard-text.ts, lib/risk-text.ts, lib/donut-text.ts, lib/format.ts, lib/i18n.ts), so the native
 * screen says what the web page says. Mirrored field for field by ios/LongViewKit's DashboardBody.
 *
 * Every string a person reads is Chinese; `a11y` is the accessible name (English and Chinese, as the
 * page's aria-labels). Colours are named (`tone`, `line`), never written as hex. A section the page shows
 * as "could not read" is `{ unavailable }`. The in-page banners are not here: the bell carries them.
 */
import { MAIN, matches } from '@/components/nav-pages';
import { ALERT_ICON, link, type LinkModel } from '@/lib/alerts';
import { DataError, orDataError } from '@/lib/data/core';
import { loadSectorSettings } from '@/lib/data/sectors';
import { colourDirection } from '@/lib/models/sectors';
import {
  attributionLine,
  dataProblemText,
  eventWhen,
  longDate,
  monteCarloLine,
  PLAN_CHART_LABEL,
  planFacts,
  planStatus,
  posterChartLabel,
  posterValue,
  ruleHead,
  TEXT,
  unavailableText,
  watchLight,
  watchLine,
  weekMove,
  windfallFacts,
  windfallMeter,
  windfallSplit,
} from '@/lib/dashboard-text';
import { CLOSE_GLYPH, CLOSE_NAME, donutChartName, sliceColourName, DONUT_COLUMNS, holdingShare, LENS_GROUP_NAME, NOTHING_HELD, RING_NOTE, sliceCardName, sliceHead, sliceLabel, sliceTarget, TAP_HINT } from '@/lib/donut-text';
import { bi, HOW_LABEL, INFO_MARK, LABELS, LENS, PLAN_SERIES, zh, type Bilingual } from '@/lib/i18n';
import { percent, twd } from '@/lib/format';
import { LENSES, type Lens } from '@/lib/models/allocation';
import type { Glow } from '@/lib/models/glow';
import type { RiskReport, VarPoint } from '@/lib/models/risk';
import { LIGHT_ICON } from '@/lib/red-flag-text';
import {
  BEYOND,
  DETAILS_JOIN,
  binRange,
  binTip,
  blocker,
  cutoffText,
  DETAILS_SUMMARY,
  detailsBeyond,
  distribution,
  HORIZON_GROUP_NAME,
  isBeyond,
  OTHER,
  RETURNS_TABLE,
  RISK_CONFIG_MISSING,
  RISK_TITLE,
  riskFormula,
  riskHorizons,
  riskInfo,
  riskInputs,
  riskMethod,
  riskReady,
  SPARKLINE_FILLS,
  sparklineCaption,
  sparklineSummary,
  varFigure,
  weekLabel,
  weeklyTable,
} from '@/lib/risk-text';
import type { ShellAction, ShellTop } from '@/lib/shell';
import { loadDashboardView, type DashboardView } from '@/lib/views/dashboard';

import type { NativeScreenDef } from '../registry';
import { histogramTicks, type AxisTick } from './histogram-ticks';
import {
  alertTiles,
  cell,
  columns,
  fact,
  fold,
  infoFold,
  named,
  say,
  table,
  unavailable,
  type AlertTilesModel,
  type FactModel,
  type Fold,
  type InfoModel,
  type Named,
  type Section,
  type TableColumn,
  type TableModel,
} from './parts';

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
  /** The line along the poster's foot, which the page hands over (two closes at least), else null. */
  chart: ChartRef | null;
}

export interface RulesCard {
  title: string;
  a11y: string;
  tone: 'alert' | 'watch' | 'ok';
  /** The status icon of the worst state, beside the title. */
  icon: string;
  count: string;
  which: string | null;
  tiles: AlertTilesModel;
  link: LinkModel;
}

export interface VarHorizon {
  key: string;
  tab: Named;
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

/** The VaR histogram, drawn natively from these (the page's own chart is not handed over): bars by bin, the cutoff, the legend and the axes. */
export interface Histogram {
  a11y: string;
  /** The cutoff as a positive share of the value: the bars beyond it are accent. */
  cutoff: number;
  /** Where the page's cutoff line and its label stand: `-cutoff` as ECharts places a markLine's value, rounded to its default `precision` of 2 (a whole percent). */
  cutoffMark: number;
  /** The cutoff line's label. */
  cutoffLabel: string;
  /** The legend: bars beyond the VaR (accent), other weeks (context), the cutoff line (text); `kind` is its key's mark. */
  legend: Array<Named & { kind: 'rect' | 'line'; line: 'accent' | 'context' | 'text' }>;
  bins: Array<{ from: number; to: number; count: number; beyond: boolean; tip: { title: string; value: string; label: string; a11y: string } }>;
  /** The x axis's labels as ECharts places them on the web chart (both ends left out), and the y axis's counts. */
  xTicks: AxisTick[];
  yTicks: AxisTick[];
}

export interface RiskDetails {
  summary: string;
  a11y: string;
  /** The share beyond the VaR as the summary's second part, with the page's join before it (" · 156 週中 4 週超過風險值"); null until a VaR is worked out. */
  beyond: string | null;
  /** Where the VaR sits among the past weeks; null until a VaR is worked out. */
  distribution: {
    title: string;
    facts: FactModel[];
    info: Fold<InfoModel>;
    histogram: Histogram;
    returns: Fold<TableModel>;
  } | null;
  /** What the VaR is made of; null until a VaR is worked out. */
  inputs: {
    title: string;
    info: Fold<InfoModel>;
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
  /** The row of horizon buttons' VoiceOver name. */
  toggle: { a11y: string };
  horizons: VarHorizon[];
  /** The card's ⓘ: its text, the mark on its button (the page's markup) and the button's accessible name (`How it works 說明`). */
  info: (InfoModel & { mark: string }) | null;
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

export interface DonutSlice extends Named {
  key: string;
  /** Its colour: the chart palette's slot for its key, by the name Tokens.swift gives it (`chart4`; the page's SLICE_SLOT). */
  color: string;
  share: string;
  /** The share as the ring's label says it on a phone: no decimals. */
  ring: string;
  weight: number;
  value: string;
  /** The target as the table prints it: a dash where the lens has none. */
  target: string;
  targetWeight: number | null;
  /** The card a tap on the slice opens: its holdings. */
  card: { a11y: string; /** The line after the name: "46.7% · NT$467,000". */ head: string; holdings: Array<{ key: string; ticker: string | null; label: string; share: string; fraction: number; value: string }> };
}

export interface DonutLens {
  key: Lens;
  /** The lens's button. */
  tab: Named;
  /** The chart's VoiceOver name: the page's label, then the lens. */
  a11y: string;
  /** The line saying the inner ring is the target; null for a lens without targets. */
  note: { text: string; a11y: string } | null;
  /** The table under the chart: the lens, actual, target (with one), value; more than three columns show as cards. */
  columns: TableColumn[];
  cards: boolean;
  slices: DonutSlice[];
}

export interface DonutCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  /** The donut the web draws itself, with its three lenses; null while the pool holds nothing priced. */
  figure: {
    lenses: { a11y: string; items: DonutLens[] };
    hint: { text: string; a11y: string };
    nothingHeld: { text: string; a11y: string };
    close: { label: string; a11y: string };
  } | null;
}

export interface WindfallCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  meter: { fraction: number; a11y: string } | null;
  facts: FactModel[];
  /** The plan in one line; `muted` where there is none (the page's `p.muted.small` against its plain `p.small`). */
  plan: Section<{ text: string; a11y: string; muted: boolean }>;
}

export interface PlanCard {
  title: string;
  a11y: string;
  link: LinkModel;
  empty: string | null;
  facts: FactModel[];
  chart: ChartRef | null;
  legend: Array<Named & { line: 'actual' | 'planned' }>;
}

export interface UpdateCard {
  title: string;
  text: string;
  a11y: string;
  link: LinkModel;
}

export interface DashboardBody {
  /** The colour convention for price moves (config sectors, as the layout marks the page): the poster's capsule and glow follow it. */
  direction: 'redUp' | 'greenUp';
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
  problem: { text: string; a11y: string; hint: { text: string; a11y: string } };
}

/** ECharts' default `markLine.precision` (node_modules/echarts/lib/component/marker/MarkLineModel.js): the page's cutoff line is not set, so its value is rounded to this many decimals. */
const MARK_LINE_PRECISION = 2;

const TITLE = (text: Bilingual) => ({ title: zh(text), a11y: bi(text, true) });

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
  const { currency, whole, decimals } = posterValue(totalTwd);
  const value = { currency, whole, decimals: decimals.join('') };
  const move = line?.week ? weekMove(line.week, tone) : null;
  const week = move && { mark: move.mark, change: move.change && move.change.join(''), text: move.text.join('') };
  return {
    date: longDate(view.today),
    label: zh(TEXT.portfolioValue),
    a11y: zh(TEXT.portfolioValue),
    value: { ...value, a11y: `${value.currency}${value.whole}${value.decimals}` },
    week: week && { ...week, tone, a11y: `${week.mark} ${week.change ?? ''} ${week.text}`.replace(/\s+/g, ' ') },
    glow: { tone, k: glow?.k ?? 0 },
    ring: milestone?.celebrate ? { step: milestone.step } : null,
    chart: line && line.points.length >= 2 ? { chart: 'poster', a11y: posterChartLabel(line) } : null,
  };
}

function rules(view: DashboardView): RulesCard | null {
  const { items, tone } = view.rules;
  if (items.length === 0) return null;
  const head = ruleHead(view.rules);
  return {
    ...TITLE(TEXT.rules),
    // The page's summary name: the title's, then the count and the line under it with nothing between (app/page.tsx).
    a11y: `${bi(TEXT.rules, true)}${head.count}${head.which}`,
    tone,
    icon: ALERT_ICON[tone],
    count: head.count,
    which: head.which || null,
    tiles: alertTiles(items, tone),
    link: { label: TEXT.rulesMore, a11y: TEXT.rulesMore, href: '/proposals' },
  };
}

function riskDetails(report: RiskReport | undefined, line: readonly VarPoint[]): RiskDetails {
  const ready = riskReady(report);
  const figures = ready ? distribution(report) : null;
  const inputs = ready ? riskInputs(report) : null;
  const formula = ready ? riskFormula(report) : null;
  const weekly = ready && line.length > 1 ? weeklyTable(line) : null;
  const method = riskMethod(report);
  const beyond = ready ? detailsBeyond(report) : null;
  const ticks = figures ? histogramTicks(figures.bins) : null;
  return {
    summary: zh(DETAILS_SUMMARY),
    // The page's summary name: the title's, then the join and the share beyond it (components/risk-details.tsx).
    a11y: bi(DETAILS_SUMMARY) + (beyond ? DETAILS_JOIN + bi(beyond) : ''),
    beyond: beyond && DETAILS_JOIN + zh(beyond),
    distribution:
      ready && figures && ticks
        ? {
            title: zh(figures.title),
            facts: figures.facts.map(fact),
            info: infoFold(figures.info),
            histogram: {
              a11y: bi(figures.chartLabel),
              cutoff: figures.cutoff,
              cutoffMark: +(-figures.cutoff).toFixed(MARK_LINE_PRECISION),
              cutoffLabel: cutoffText(figures.cutoff),
              legend: [
                { ...named(BEYOND), kind: 'rect', line: 'accent' },
                { ...named(OTHER), kind: 'rect', line: 'context' },
                { ...named(weekLabel(report)), kind: 'line', line: 'text' },
              ],
              bins: figures.bins.map((bin) => {
                const tip = binTip(bin, figures.cutoff);
                return { from: bin.from, to: bin.to, count: bin.count, beyond: isBeyond(bin, figures.cutoff), tip: { title: tip.title, value: tip.value, label: zh(tip.label), a11y: bi(tip.label) } };
              }),
              xTicks: ticks.x,
              yTicks: ticks.y,
            },
            returns: fold(
              RETURNS_TABLE.summary,
              table(
                [{ label: RETURNS_TABLE.columns[0]! }, { label: RETURNS_TABLE.columns[1]!, end: true }],
                figures.bins.map((bin) => ({
                  key: String(bin.from),
                  cells: [cell(binRange(bin).join(''), { nowrap: true, note: isBeyond(bin, figures.cutoff) ? zh(RETURNS_TABLE.beyond) : null }), cell(String(bin.count), { end: true })],
                })),
              ),
            ),
          }
        : null,
    inputs:
      ready && inputs
        ? {
            title: zh(inputs.title),
            info: infoFold(inputs.info),
            table: table(
              inputs.columns.map((label, index) => ({ label, end: index > 1 })),
              [
                ...inputs.rows.map((row) => ({
                  key: row.proxy,
                  cells: [cell(row.proxy, { strong: true }), cell(row.names, { small: true }), cell(row.weight, { end: true }), cell(row.sigma, { end: true }), cell(row.share, { end: true })],
                })),
                ...(inputs.cash
                  ? [{ key: 'cash', cells: [cell(zh(inputs.cash.label)), cell(inputs.cash.names, { small: true }), cell(inputs.cash.weight, { end: true }), cell(inputs.cash.sigma, { end: true }), cell(inputs.cash.share, { end: true })] }]
                  : []),
              ],
              [
                {
                  key: 'total',
                  cells: [cell(zh(inputs.total.label), { strong: true }), cell(inputs.total.value, { small: true }), cell(inputs.total.weight, { end: true }), cell(inputs.total.sigma, { end: true, strong: true }), cell(inputs.total.share, { end: true })],
                },
              ],
            ),
            standIns: inputs.standIns ? say(inputs.standIns) : null,
            correlations: fold(
              inputs.correlations.summary,
              table(
                [{ label: null }, ...inputs.correlations.proxies.map((proxy) => ({ label: { en: proxy, zh: proxy }, end: true }))],
                inputs.correlations.proxies.map((proxy, i) => ({ key: proxy, cells: [cell(proxy, { header: true }), ...(inputs.correlations.rows[i] ?? []).map((value) => cell(value, { end: true }))] })),
              ),
            ),
          }
        : null,
    formula: formula ? { label: `${INFO_MARK} ${zh(formula.label)}`, a11y: bi(formula.label), lines: formula.lines.map((text) => say(text)) } : null,
    weekly: weekly
      ? fold(
          weekly.summary,
          table(
            weekly.columns.map((label, index) => ({ label, end: index > 0 })),
            weekly.rows.map((row) => ({ key: row.date, cells: [cell(row.date, { nowrap: true }), cell(row.value, { end: true }), cell(row.share, { end: true })] })),
          ),
        )
      : null,
    method: { summary: zh(method.summary), a11y: bi(method.summary), notes: method.notes.map((note) => say(note)), link: link(method.link.label, method.link.href) },
  };
}

function risk(view: DashboardView): Section<RiskCard> {
  if (view.risk instanceof DataError) return unavailable(unavailableText(TEXT.what.risk, view.risk));
  const { report, line, recent } = view.risk;
  const why = report ? blocker(report) : undefined;
  const notice = !report ? { ...say(RISK_CONFIG_MISSING), tone: 'watch' as const } : why ? { ...say(why), tone: 'info' as const } : null;
  const horizons =
    report && !why
      ? riskHorizons(report.settings).map((horizon, index): VarHorizon => {
          const { value, share } = varFigure(horizon, report.weekVar ?? 0, report.measured.valueTwd);
          const points = index === 0 ? recent : line;
          const summary = sparklineSummary(points, Math.sqrt(horizon.weeks), horizon.label, index === 0);
          const first = points[0];
          return {
            key: horizon.tab.en,
            tab: named(horizon.tab),
            label: zh(horizon.label),
            value,
            share: zh(share),
            note: zh(horizon.note),
            // The figure's name: label, figure and share; the note under it is read as its own sentence.
            a11y: `${bi(horizon.label, true)} ${value} ${bi(share)}`,
            chart: summary ? { chart: 'var', a11y: bi(summary) } : null,
            caption: summary && first ? zh(sparklineCaption(first, index === 0)) : zh(SPARKLINE_FILLS),
          };
        })
      : [];
  const notes = report && report.measured.valueTwd > 0 ? riskInfo(report) : null;
  return {
    ...TITLE(RISK_TITLE),
    notice,
    toggle: { a11y: HORIZON_GROUP_NAME },
    horizons,
    info: notes && {
      mark: INFO_MARK,
      text: [zh(notes.window), notes.unpriced && zh(notes.unpriced)].filter(Boolean).join(' '),
      // The button's name, as the page's (components/info.tsx: its hidden label "How it works 說明"); the text is read in the sheet.
      a11y: bi(HOW_LABEL),
    },
    details: riskDetails(report, line),
  };
}

function watchlist(view: DashboardView): Section<WatchlistCard> {
  const data = view.workbench;
  if (data instanceof DataError) return unavailable(unavailableText(TEXT.what.watchlist, data));
  const lightOf = new Map((view.flags instanceof DataError ? [] : view.flags.companies).map((company) => [company.security.ticker, company.assessment]));
  const watched = data.stocks.filter((stock) => stock.watch?.active);
  return {
    ...TITLE(TEXT.watchlist),
    link: link(TEXT.valuation, '/holdings#valuation'),
    empty: watched.length === 0 ? zh(TEXT.noneWatched) : null,
    rows: watched.map((bench): WatchRow => {
      const ticker = bench.security.ticker;
      const { linked, text } = watchLine(bench, data.rules);
      const assessment = lightOf.get(ticker);
      const icon = LIGHT_ICON[assessment?.light ?? 'none'];
      const lightWords = assessment ? watchLight(assessment) : null;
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
  return {
    ...TITLE(TEXT.comingWeek),
    empty: events.length === 0 ? zh(TEXT.nothingScheduled) : null,
    events: events.map((event) => ({ key: `${event.date}${event.what.en}`, when: eventWhen(event).join(''), ...say(event.what) })),
    dca: dcaDaySet ? null : { ...say(TEXT.dcaNotSet), link: link(LABELS.rules, '/rules#settings') },
  };
}

function donut(view: DashboardView): DonutCard {
  const { split } = view;
  return {
    ...TITLE(TEXT.allocation),
    link: link(TEXT.otherPools, '/allocation'),
    empty: split.totalTwd <= 0 ? zh(TEXT.nothingPriced) : null,
    figure:
      split.totalTwd <= 0
        ? null
        : {
            lenses: {
              a11y: LENS_GROUP_NAME,
              items: LENSES.map((lens): DonutLens => {
                const slices = split.slices[lens];
                const ringTarget = slices.some((slice) => slice.target !== null);
                const specs = [{ label: LENS[lens] }, { label: DONUT_COLUMNS.actual, end: true }, ...(ringTarget ? [{ label: DONUT_COLUMNS.target, end: true }] : []), { label: DONUT_COLUMNS.value, end: true }];
                return {
                  key: lens,
                  tab: named(LENS[lens]),
                  a11y: donutChartName(TEXT.donutLabel, lens),
                  note: ringTarget ? say(RING_NOTE) : null,
                  columns: columns(specs),
                  cards: specs.length > 3,
                  slices: slices.map((slice): DonutSlice => ({
                    ...named(sliceLabel(slice.key)),
                    key: slice.key,
                    color: sliceColourName(slice.key),
                    share: percent(slice.weight),
                    ring: percent(slice.weight, 0),
                    weight: slice.weight,
                    value: twd(slice.valueTwd),
                    target: sliceTarget(slice),
                    targetWeight: slice.target,
                    card: {
                      a11y: sliceCardName(slice.key),
                      head: sliceHead(slice),
                      holdings: slice.holdings.map((holding) => {
                        const fraction = holdingShare(slice, holding);
                        return { key: holding.key, ticker: holding.ticker, label: holding.label, share: percent(fraction), fraction, value: twd(holding.valueTwd) };
                      }),
                    },
                  })),
                };
              }),
            },
            hint: say(TAP_HINT),
            nothingHeld: say(NOTHING_HELD),
            close: { label: CLOSE_GLYPH, a11y: CLOSE_NAME },
          },
  };
}

function windfall(view: DashboardView): WindfallCard {
  const split = windfallSplit(view.portfolio.holdings);
  const plan = view.windfall;
  return {
    ...TITLE(TEXT.windfall),
    link: link(LABELS.windfall, '/windfall'),
    empty: split.total <= 0 ? zh(TEXT.windfallNone) : null,
    meter: split.total > 0 ? windfallMeter(split) : null,
    facts: split.total > 0 ? windfallFacts(split).map(fact) : [],
    plan: plan instanceof DataError ? unavailable(unavailableText(TEXT.what.windfallPlan, plan)) : { ...say(plan ? planStatus(plan, view.today) : TEXT.noTranchePlan), muted: !plan },
  };
}

function plan(view: DashboardView): Section<PlanCard> {
  if (view.plan instanceof DataError) return unavailable(unavailableText(TEXT.what.plan, view.plan));
  const { saved, rows } = view.planRows;
  const latest = rows[rows.length - 1];
  const shown = saved && latest && latest.index !== 0 ? latest : null;
  return {
    ...TITLE(TEXT.actualVsPlan),
    link: link(LABELS.calculator, '/plan#actual-vs-plan'),
    empty: !saved ? zh(TEXT.noPlanSaved) : shown ? null : zh(TEXT.planLater),
    facts: shown ? planFacts(shown).map(fact) : [],
    chart: shown ? { chart: 'against-plan', a11y: bi(PLAN_CHART_LABEL) } : null,
    legend: shown
      ? [
          { ...named(PLAN_SERIES.actual), line: 'actual' },
          { ...named(PLAN_SERIES.planned), line: 'planned' },
        ]
      : [],
  };
}

function update(line: { title: Bilingual; text: Bilingual; link: Bilingual } | null, href: string): UpdateCard | null {
  return line && { title: zh(line.title), text: zh(line.text), a11y: `${bi(line.title, true)} ${bi(line.text)}`, link: link(line.link, href) };
}

export function buildDashboard(view: DashboardView, direction: DashboardBody['direction']): DashboardBody {
  const { simulation, attribution, today } = view;
  return {
    direction,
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
    const [view, sectors] = await Promise.all([loadDashboardView(ctx.supabase, ctx.today), orDataError(loadSectorSettings(ctx.supabase))]);
    if (view instanceof DataError) {
      const { text, hint } = dataProblemText(view.table, view.detail);
      const body: DashboardProblemBody = { problem: { ...say(text), hint: say(hint) } };
      // The page draws no poster then, so no glass buttons either (the sub-tabs stay).
      return { top: { ...dashboardTop(), actions: [] }, body };
    }
    return { top: dashboardTop(), body: buildDashboard(view, colourDirection(sectors instanceof DataError ? undefined : sectors)) };
  },
};
