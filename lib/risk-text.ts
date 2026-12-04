/**
 * The N4 VaR card's wording, in English and Traditional Chinese, from config var: the confidence,
 * the card's horizon and the 1-month toggle (PRD: "95% 1-week VaR: NT$X (Y% of portfolio)" and
 * "In about 1 week in 20, losses could exceed this.").
 */
import { percent, signedPercent, twd } from './format';
import type { Bilingual } from './i18n';
import { oneIn, weeksBeyond, type RiskReport, type RiskSettings, type VarPoint } from './models/risk';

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
