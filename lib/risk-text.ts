/**
 * The N4 VaR card's wording, in English and Traditional Chinese, from config var: the confidence,
 * the card's horizon and the 1-month toggle (PRD: "95% 1-week VaR: NT$X (Y% of portfolio)" and
 * "In about 1 week in 20, losses could exceed this.").
 */
import { percent, signedPercent, twd } from './format';
import { LABELS, METHOD_LABEL, zh, type Bilingual } from './i18n';
import { histogram, oneIn, overWeeks, weeksBeyond, type Bin, type MeasuredHolding, type RiskReport, type RiskSettings, type VarPoint } from './models/risk';

/** One choice of the card's toggle. */
export interface Horizon {
  /** 1 for the card's week, 4.33 for the month (config var). */
  weeks: number;
  /** The toggle's label: "1 week". */
  tab: Bilingual;
  /** "95% 1-week VaR". */
  label: Bilingual;
  /** "In about 1 week in 20, losses could exceed this." */
  note: Bilingual;
}

/** 0.95 → "95%", 0.975 → "97.5%". */
export function confidenceText(confidence: number): string {
  return `${Number((confidence * 100).toFixed(1))}%`;
}

const NUMBER_ZH = ['', '一', '兩', '三', '四'];

/** The card's horizon in weeks, then the month: 1 week and 1 month as seeded. */
export function riskHorizons(settings: RiskSettings): Horizon[] {
  const level = confidenceText(settings.confidence);
  const n = oneIn(settings.confidence);
  const weeks = settings.horizonWeeks;
  const single = weeks === 1;
  const zhWeeks = NUMBER_ZH[weeks] ?? String(weeks);
  return [
    {
      weeks,
      tab: { en: single ? '1 week' : `${weeks} weeks`, zh: `${weeks} 週` },
      label: { en: `${level} ${weeks}-week VaR`, zh: `${level} ${zhWeeks}週風險值` },
      note: single
        ? { en: `In about 1 week in ${n}, losses could exceed this.`, zh: `每 ${n} 週約有 1 週，損失可能超過此金額。` }
        : { en: `In about 1 in ${n} such ${weeks}-week periods, losses could exceed this.`, zh: `每 ${n} 個 ${weeks} 週期間約有 1 個，損失可能超過此金額。` },
    },
    {
      weeks: settings.monthWeeks,
      tab: { en: '1 month', zh: '1 個月' },
      label: { en: `${level} 1-month VaR`, zh: `${level} 一個月風險值` },
      note: { en: `In about 1 month in ${n}, losses could exceed this.`, zh: `每 ${n} 個月約有 1 個月，損失可能超過此金額。` },
    },
  ];
}

/** Why there is no VaR to show, in the order they are checked. */
export function blocker(report: RiskReport): Bilingual | undefined {
  if (report.measured.valueTwd <= 0) return { en: 'Nothing priced is held yet, so nothing is at risk.', zh: '目前沒有已計價的持有，因此沒有風險值。' };
  if (report.missing.length > 0) {
    const names = report.missing.join(', ');
    return {
      en: `The VaR needs ${report.window.weeks} weeks of closes for each proxy, and the closes of ${names} do not reach back that far yet. The nightly job loads them; see Data status.`,
      zh: `風險值需要每檔代理 ETF ${report.window.weeks} 週的收盤價，${report.missing.join('、')} 的資料還不夠久。每夜排程會載入，請見資料狀態。`,
    };
  }
  const orphans = report.measured.unmeasured.filter((holding) => holding.proxy === null);
  if (orphans.length > 0) {
    const names = orphans.map((holding) => holding.ticker ?? holding.label);
    return {
      en: `No proxy measures ${names.join(', ')}: its asset class has no benchmark ETF. Set one on Allocation → Edit targets.`,
      zh: `${names.join('、')} 沒有代理 ETF：所屬資產類別未設定基準 ETF，請到「資產配置 → 修改目標權重」設定。`,
    };
  }
  return undefined;
}

/** What the VaR sparkline says to a screen reader: its first, last and highest points; null while it has fewer than two. */
export function sparklineSummary(points: readonly VarPoint[], scale: number, label: Bilingual, daily: boolean): Bilingual | null {
  const first = points[0];
  const last = points[points.length - 1];
  const high = points.reduce<VarPoint | undefined>((top, point) => (!top || point.valueAtRisk > top.valueAtRisk ? point : top), undefined);
  if (!first || !last || points.length < 2) return null;
  return {
    en: `${label.en} each ${daily ? 'day' : 'week'} since ${first.date}: from ${twd(first.valueAtRisk * scale)} to ${twd(last.valueAtRisk * scale)}, highest ${twd((high?.valueAtRisk ?? 0) * scale)} on ${high?.date}.`,
    zh: `${first.date} 起每${daily ? '日' : '週'}的${label.zh}：從 ${twd(first.valueAtRisk * scale)} 到 ${twd(last.valueAtRisk * scale)}，最高 ${twd((high?.valueAtRisk ?? 0) * scale)}（${high?.date}）。`,
  };
}

/** The line under the sparkline: how far back it reaches. */
export function sparklineCaption(first: VarPoint, daily: boolean): Bilingual {
  return daily ? { en: `The last 4 weeks, day by day, since ${first.date}`, zh: `近 4 週每日（${first.date} 起）` } : { en: `The last 52 weeks, since ${first.date}`, zh: `近 52 週（${first.date} 起）` };
}

/** "95% 1-week VaR", whatever the card's own horizon: the histogram is of weekly returns. */
export function weekLabel(report: RiskReport): Bilingual {
  const level = confidenceText(report.settings.confidence);
  return { en: `${level} 1-week VaR`, zh: `${level} 一週風險值` };
}

/** Where the VaR sits among the past weeks: the cutoff, the weeks beyond it against the expected, and the two facts with their note. */
export function distribution(report: RiskReport) {
  const cutoff = report.z * (report.sigma ?? 0);
  const returns = report.mixReturns;
  const beyond = weeksBeyond(returns, cutoff);
  const expected = Math.round(returns.length * (1 - report.settings.confidence) * 10) / 10;
  return {
    cutoff,
    beyond,
    expected,
    weeks: returns.length,
    bins: histogram(returns, 24, -cutoff).bins,
    chartLabel: {
      en: `Histogram of today's mix's weekly returns over the last ${returns.length} weeks, with the 1-week VaR at ${signedPercent(-cutoff)}; ${beyond} weeks lost more. The table below lists every bar.`,
      zh: `今天持股組合過去 ${returns.length} 週週報酬的分布圖，一週風險值位於 ${signedPercent(-cutoff)}；有 ${beyond} 週損失超過。下方表格列出每根長條。`,
    } satisfies Bilingual,
    title: { en: `Where the VaR sits among the last ${returns.length} weeks`, zh: `風險值在過去 ${returns.length} 週報酬中的位置` } satisfies Bilingual,
    facts: [
      { label: { en: 'Weeks beyond the VaR', zh: '損失超過風險值的週數' }, value: `${beyond} / ${returns.length}`, note: { en: `≈ ${expected} expected`, zh: `預期約 ${expected}` }, tone: beyond > expected * 1.5 ? ('watch' as const) : ('ok' as const) },
      { label: weekLabel(report), value: signedPercent(-cutoff) },
    ],
    info: {
      en: `Each bar counts the weeks in which today's mix, held through the last ${returns.length} weeks, gained or lost that much in TWD. In ${beyond} of them (${percent(beyond / returns.length)}) it lost more than the 1-week VaR of ${percent(cutoff)}; at ${confidenceText(report.settings.confidence)}, about ${expected} would. The VaR assumes weekly returns follow a normal curve; real ones have fatter tails, so more weeks beyond the line than that is the usual way it errs.`,
      zh: `每根長條是今天的持股組合若在過去 ${returns.length} 週一直持有，各週台幣報酬落在該區間的週數。其中有 ${beyond} 週（${percent(beyond / returns.length)}）損失超過 ${percent(cutoff)} 的一週風險值；在 ${confidenceText(report.settings.confidence)} 信賴水準下，預期約 ${expected} 週。風險值假設週報酬呈常態分布，實際報酬的尾部較厚，因此超過門檻的週數比預期多，是它最常見的誤差。`,
    } satisfies Bilingual,
  };
}

// ---------------------------------------------------------------------------
// The histogram's words and the folds under it (components/risk-details.tsx, risk-charts.tsx)
// ---------------------------------------------------------------------------

export const BEYOND: Bilingual = { en: 'Lost more than the VaR', zh: '損失超過風險值' };
export const OTHER: Bilingual = { en: 'Other weeks', zh: '其他週' };

/** A bin of the histogram that holds only weeks beyond the VaR. */
export const isBeyond = (bin: Bin, cutoff: number): boolean => bin.to <= -cutoff + 1e-12;

/** A bin as the table and the tooltip title write it, "−1.5% → −1.0%", in the pieces the page prints (`Pieces`, lib/dashboard-text.ts). */
export const binRange = (bin: Bin): readonly string[] => [signedPercent(bin.from, 2), ' → ', signedPercent(bin.to, 2)];

/** The cutoff line's label on the chart, short beside the line (the legend names it in full). */
export const cutoffText = (cutoff: number): string => `${zh({ en: 'VaR', zh: '風險值' })} ${signedPercent(-cutoff)}`;

/** What the chart's tooltip says over a bin: its range, the weeks and what they are. */
export function binTip(bin: Bin, cutoff: number): { title: string; value: string; label: Bilingual } {
  const weeks = { en: bin.count === 1 ? 'week' : 'weeks', zh: '週' };
  return { title: binRange(bin).join(''), value: String(bin.count), label: isBeyond(bin, cutoff) ? { en: `${weeks.en}, ${BEYOND.en.toLowerCase()}`, zh: `${weeks.zh}，${BEYOND.zh}` } : weeks };
}

/** The returns as a table, under the histogram. */
export const RETURNS_TABLE = {
  summary: { en: 'Show as a table', zh: '以表格顯示' } satisfies Bilingual,
  columns: [
    { en: 'Weekly return', zh: '週報酬' },
    { en: 'Weeks', zh: '週數' },
  ] satisfies Bilingual[],
  beyond: { en: 'beyond the VaR', zh: '超過風險值' } satisfies Bilingual,
};

export const holdingNames = (holdings: readonly MeasuredHolding[]): string => holdings.map((holding) => holding.ticker ?? holding.label).join(', ');

/** What the VaR is made of: the proxies' figures, the TWD balances, the portfolio, the stand-ins and the correlations. */
export function riskInputs(report: RiskReport) {
  const { measured } = report;
  const cashWeight = measured.valueTwd > 0 ? measured.cash.valueTwd / measured.valueTwd : 0;
  const standIns = measured.exposures.flatMap((exposure) => exposure.holdings.filter((holding) => holding.standIn).map((holding) => ({ holding, proxy: exposure.proxy })));
  return {
    title: { en: 'What the VaR is made of', zh: '風險值的組成' } satisfies Bilingual,
    info: {
      en: 'Weight = what each proxy measures ÷ the portfolio. Share of the VaR = its part of the portfolio\'s variance, w_i (Σw)_i ÷ wᵀΣw; the shares add up to 100%, and a proxy that moves against the rest can take a negative one.',
      zh: '權重＝各代理 ETF 衡量的市值 ÷ 投資組合。占風險值比例＝它對組合變異數的貢獻 w_i (Σw)_i ÷ wᵀΣw；各比例合計 100%，與其他資產反向變動的代理 ETF 可能為負值。',
    } satisfies Bilingual,
    columns: [
      { en: 'Proxy', zh: '代理 ETF' },
      { en: 'Measures', zh: '衡量的持有' },
      LABELS.weight,
      { en: 'Weekly σ (TWD)', zh: '週波動度（台幣）' },
      { en: 'Share of the VaR', zh: '占風險值比例' },
    ] satisfies Bilingual[],
    rows: measured.exposures.map((exposure, index) => {
      const figures = report.proxies[index];
      return { proxy: exposure.proxy, names: holdingNames(exposure.holdings), weight: percent(figures?.weight), sigma: percent(figures?.weeklySigma, 2), share: percent(figures?.share) };
    }),
    cash: measured.cash.valueTwd > 0 ? { label: { en: 'TWD balances', zh: '台幣餘額' } satisfies Bilingual, names: holdingNames(measured.cash.holdings), weight: percent(cashWeight), sigma: percent(0, 2), share: percent(0) } : null,
    total: { label: { en: 'Portfolio', zh: '投資組合' } satisfies Bilingual, value: twd(measured.valueTwd), weight: percent(1), sigma: percent(report.sigma, 2), share: percent(1) },
    standIns:
      standIns.length > 0
        ? ({
            en: `Standing in until a theme ETF has ${report.window.weeks} weeks of its own closes: ${standIns.map(({ holding, proxy }) => `${proxy} for ${holding.ticker ?? holding.label}`).join(', ')}.`,
            zh: `主題 ETF 自身的收盤價未滿 ${report.window.weeks} 週前，暫以代理 ETF 衡量：${standIns.map(({ holding, proxy }) => `${holding.ticker ?? holding.label} 以 ${proxy} 代替`).join('、')}。`,
          } satisfies Bilingual)
        : null,
    correlations: {
      summary: { en: "Correlations of the proxies' weekly returns", zh: '代理 ETF 週報酬的相關係數' } satisfies Bilingual,
      proxies: report.proxies.map((proxy) => proxy.proxy),
      rows: report.proxies.map((_, i) => (report.correlations[i] ?? []).map((value) => (value === null ? '—' : value.toFixed(2)))),
    },
  };
}

/** The formula with today's numbers, one line each. */
export function riskFormula(report: RiskReport): { label: Bilingual; lines: Bilingual[] } {
  const [week, month] = riskHorizons(report.settings);
  const sigma = percent(report.sigma, 2);
  const value = twd(report.measured.valueTwd);
  const weekVar = report.weekVar ?? 0;
  return {
    label: { en: "The formula with today's numbers", zh: '公式與今天的數值' },
    lines: [
      {
        en: `σ_p = √(wᵀΣw) = ${sigma} a week: the weights above against the covariance Σ of the proxies' ${report.window.weeks} weekly returns.`,
        zh: `σ_p = √(wᵀΣw) = 每週 ${sigma}：上表權重搭配代理 ETF ${report.window.weeks} 週週報酬的共變異數矩陣 Σ。`,
      },
      ...(week
        ? [
            {
              en: `${week.label.en} = z × σ_p × √h × V = ${report.z} × ${sigma} × √${week.weeks} × ${value} = ${twd(overWeeks(weekVar, week.weeks))}.`,
              zh: `${week.label.zh} = z × σ_p × √h × V = ${report.z} × ${sigma} × √${week.weeks} × ${value} = ${twd(overWeeks(weekVar, week.weeks))}。`,
            },
          ]
        : []),
      ...(month
        ? [
            {
              en: `${month.label.en}: the 1-week figure × √${month.weeks} (weeks in a month) = ${twd(overWeeks(weekVar, month.weeks))}.`,
              zh: `${month.label.zh}：一週風險值 × √${month.weeks}（一個月的週數）= ${twd(overWeeks(weekVar, month.weeks))}。`,
            },
          ]
        : []),
      {
        en: `z = ${report.z}: the standard normal quantile for ${confidenceText(report.settings.confidence)}, to three decimals as a z-table quotes it.`,
        zh: `z = ${report.z}：${confidenceText(report.settings.confidence)} 單尾的標準常態分位數，依 z 表取到小數第三位。`,
      },
    ],
  };
}

/** The 52-week line as a table, newest first. */
export function weeklyTable(line: readonly VarPoint[]) {
  return {
    summary: { en: 'The 52-week line as a table', zh: '以表格顯示近 52 週' } satisfies Bilingual,
    columns: [LABELS.flowDate, { en: '1-week VaR', zh: '一週風險值' }, { en: 'Share of the portfolio', zh: '占投資組合' }] satisfies Bilingual[],
    rows: [...line].reverse().map((point) => ({ date: point.date, value: twd(point.valueAtRisk), share: percent(point.totalTwd > 0 ? point.valueAtRisk / point.totalTwd : null) })),
  };
}

/** The method's notes, one paragraph each. */
function METHOD_NOTES(weeks: number): Bilingual[] {
  return [
    {
      en: 'Parametric (variance–covariance) VaR: weekly returns are taken to follow a normal curve, so the loss exceeded in 1 week in 20 is 1.645 standard deviations. The confidence, horizon, weeks in a month and years of history live in config var, not in code.',
      zh: '參數法（變異數–共變異數法）風險值：假設週報酬呈常態分布，因此每 20 週約有 1 週會超過的損失為 1.645 個標準差。信賴水準、期間、一個月的週數與歷史年數存在 config 表的 var，不寫在程式中。',
    },
    {
      en: `Σ is the sample covariance of the last ${weeks} weekly returns of each proxy: Friday close to Friday close (a holiday Friday takes the close before it), dividends reinvested, in TWD at each Friday's Bank of Taiwan rate, so currency moves count.`,
      zh: `Σ 為各代理 ETF 最近 ${weeks} 週週報酬的樣本共變異數：以週五收盤價計算（週五休市則取前一個收盤價），股利再投入，並以每個週五的臺灣銀行匯率換算台幣，因此匯率變動也計入。`,
    },
    {
      en: 'Each holding is measured by its asset class’s proxy, the benchmark ETF on Allocation → Edit targets: VT, 0050, BNDW, GLDM (the gold price), BIL, VOO. A theme ETF uses its own prices once it has the whole window of them, VT until then. A single stock’s own risk is left out by design, so a concentrated satellite reads lower than it is.',
      zh: '每檔持股以所屬資產類別的代理 ETF 衡量，即「資產配置 → 修改目標權重」中的基準 ETF：VT、0050、BNDW、GLDM（金價）、BIL、VOO。主題 ETF 有完整期間的自身價格後改用自身價格，在此之前用 VT。刻意不計個別股票自身的風險，因此集中的衛星部位看起來會比實際低。',
    },
    {
      en: 'A TWD balance (savings, or a money-market fund entered as a balance) has no price to move in TWD: it counts in the portfolio’s value but adds no risk. Strategic cash held as a listed ETF, such as BIL, is measured by its prices in TWD, the dollar’s moves included.',
      zh: '台幣餘額（活存，或以餘額登錄的貨幣基金）以台幣計價不會波動：計入投資組合市值，但不增加風險。以上市 ETF 持有的戰略現金（例如 BIL）則以其台幣價格衡量，包含美元匯率的變動。',
    },
    {
      en: 'The portfolio is both pools, valued as on the holdings page; holdings still waiting for a price are left out. A month is 4.33 weeks, and risk grows with the square root of time.',
      zh: '投資組合包含兩個資金池，估值方式與持倉頁相同；尚未計價的持有暫不列入。一個月以 4.33 週計，風險隨時間的平方根增加。',
    },
    {
      en: 'Today’s figure is worked out when the page opens, so a new trade shows at once. The nightly job saves each day’s 1-week VaR with its NAV snapshot; the 52-week line is drawn from those, one point a week.',
      zh: '今天的數值在開啟頁面時直接計算，新增交易後立即反映。每夜排程會把每一天的一週風險值與淨值快照一起存下；近 52 週的線取自這些紀錄，每週一點。',
    },
    {
      en: 'It is a display, not a promise: a bad week can lose more than the VaR, and about 1 week in 20 will. The histogram counts how often today’s mix would have.',
      zh: '這只是參考指標，不是保證：不利的一週損失可能超過風險值，平均每 20 週約有 1 週如此。分布圖顯示今天的持股組合過去發生的次數。',
    },
  ];
}

/** How it is all worked out: the fold's name, its notes and the link to the proxies. */
export function riskMethod(report: RiskReport | undefined) {
  const weeks = report?.window.weeks ?? 156;
  return {
    summary: METHOD_LABEL,
    notes: METHOD_NOTES(weeks),
    link: { label: { en: 'Proxies: benchmark ETFs', zh: '代理 ETF：基準 ETF' } satisfies Bilingual, href: '/allocation/targets' },
  };
}

// ---------------------------------------------------------------------------
// The card's own words and figures (components/risk-card.tsx, risk-charts.tsx, risk-details.tsx)
// ---------------------------------------------------------------------------

/** What the card says while config var is missing or not valid. */
export const RISK_CONFIG_MISSING: Bilingual = {
  en: 'The var setting is missing from the config table or not valid: run npx supabase db push, or check its numbers in the Table Editor.',
  zh: 'config 表中的 var 設定不存在或數值無效：請執行 npx supabase db push，或在 Table Editor 檢查其數值。',
};

/** The card's ⓘ: the window of weekly returns and the portfolio's value, then what is left out until priced. */
export function riskInfo(report: RiskReport): { window: Bilingual; unpriced: Bilingual | null } {
  const names = (separator: string) => report.unpriced.map((holding) => holding.ticker ?? holding.label).join(separator);
  return {
    window: {
      en: `Weekly returns from ${report.window.from} to ${report.window.to}; the portfolio, both pools, at its newest closes: ${twd(report.measured.valueTwd)}.`,
      zh: `週報酬期間 ${report.window.from} 至 ${report.window.to}；投資組合（兩個資金池）以最新收盤價計：${twd(report.measured.valueTwd)}。`,
    },
    unpriced: report.unpriced.length > 0 ? { en: `Left out until priced: ${names(', ')}.`, zh: `尚未計價，暫不列入：${names('、')}。` } : null,
  };
}

/** A horizon's VaR in TWD and its share of the portfolio, as the figure prints them. */
export function varFigure(horizon: Pick<Horizon, 'weeks'>, weekVar: number, valueTwd: number): { value: string; share: Bilingual } {
  const value = weekVar * Math.sqrt(horizon.weeks);
  const share = percent(valueTwd > 0 ? value / valueTwd : null);
  return { value: twd(value), share: { en: `(${share} of portfolio)`, zh: `（投資組合的 ${share}）` } };
}

/** The sparkline's place while the line has fewer than two points. */
export const SPARKLINE_FILLS: Bilingual = { en: 'The 52-week line fills in nightly.', zh: '近 52 週走勢將每夜累積。' };

/** What stands between the details' summary and the share beyond the VaR after it (components/risk-details.tsx). */
export const DETAILS_JOIN = ' · ';
/** The fold under the card: its summary, and whether a VaR is worked out for what is inside. */
export const DETAILS_SUMMARY: Bilingual = { en: 'Distribution and make-up', zh: '分布圖與組成' };

export function riskReady(report: RiskReport | undefined): report is RiskReport {
  return report !== undefined && report.weekVar !== null && report.sigma !== null && report.measured.exposures.length > 0;
}

/** The summary's second part: how many of the past weeks lost more than the VaR. */
export function detailsBeyond(report: RiskReport): Bilingual {
  const beyond = weeksBeyond(report.mixReturns, report.z * (report.sigma ?? 0));
  return { en: `${beyond} of ${report.mixReturns.length} weeks beyond the VaR`, zh: `${report.mixReturns.length} 週中 ${beyond} 週超過風險值` };
}

/** The cutoff mark of the histogram: its line's width and its label's size (components/risk-charts.tsx; Tokens.swift reads them). */
export const CUTOFF_LINE_WIDTH = 2;
export const CUTOFF_LABEL_PT = 12;

/** The histogram's axes as the page sets them: the x range is the bins', the y axis counts whole weeks. */
export function histogramAxes(bins: readonly Bin[]) {
  return { x: { min: bins[0]?.from, max: bins[bins.length - 1]?.to }, y: { minInterval: 1 } };
}

/** The card's title. */
export const RISK_TITLE: Bilingual = { en: 'Value at Risk, whole portfolio', zh: '風險值（整個投資組合）' };

/** The row of horizon buttons' accessible name. */
export const HORIZON_GROUP_NAME = 'Horizon 期間';
