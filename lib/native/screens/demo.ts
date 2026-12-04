/**
 * A dashboard with invented figures (never Hugo's): the screen model's tests and its Swift fixture
 * (screen-dashboard.json) are made from it. The values the model never reads (the raw reads, the
 * plan input, the day series) are left empty.
 */
import { DataError } from '@/lib/data/core';
import { allocation, classDrifts, sleeveTargets } from '@/lib/models/allocation';
import type { Holding } from '@/lib/models/valuation';
import { ASSET_CLASSES, CAPS, holding } from '@/lib/models/test-helpers';
import { classWeights, regularPool } from '@/lib/models/rules';
import type { RiskReport } from '@/lib/models/risk';
import { ruleBoard } from '@/lib/rule-text';
import type { DashboardView } from '@/lib/views/dashboard';

const holdings: Holding[] = [
  holding({ key: 'regular:VT', ticker: 'VT', assetClassId: 'us_global_equity', valueTwd: 331_000 }),
  holding({ key: 'regular:0050', ticker: '0050', label: '元大台灣50', assetClassId: 'tw_market_cap', market: 'TW', currency: 'TWD', valueTwd: 136_000 }),
  holding({ key: 'regular:BND', ticker: 'BND', label: 'Vanguard Total Bond Market ETF', assetClassId: 'global_bonds', productType: 'bond_etf', valueTwd: 210_000 }),
  holding({ key: 'regular:GLD', ticker: 'GLD', label: 'SPDR Gold Shares', assetClassId: 'real_assets', productType: 'gold', valueTwd: 74_000 }),
  holding({ key: 'regular:cash', ticker: null, label: '台幣活存', assetClassId: 'strategic_cash', productType: 'cash_mmf', market: null, currency: 'TWD', valueTwd: 49_000 }),
  holding({ key: 'regular:NVDA', ticker: 'NVDA', label: 'NVIDIA', assetClassId: 'us_stocks', sleeve: 'satellite', productType: 'stock', valueTwd: 200_000 }),
  holding({ key: 'windfall:VT', ticker: 'VT', pool: 'windfall', assetClassId: 'us_global_equity', valueTwd: 400_000 }),
  holding({ key: 'windfall:cash', ticker: null, label: '台幣定存', pool: 'windfall', assetClassId: 'strategic_cash', productType: 'cash_mmf', market: null, currency: 'TWD', valueTwd: 600_000 }),
];

const pool = regularPool(holdings);
const drifts = classDrifts(classWeights(pool, ASSET_CLASSES), { absDrift: 0.05, relDrift: 0.25, warnShare: 0.5 }, pool.totalTwd);
const rules = ruleBoard(holdings, CAPS, drifts);

const points = (dates: string[], base: number) => dates.map((date, index) => ({ date, valueAtRisk: base + index * 900 - (index % 3) * 1_400, totalTwd: 1_000_000 }));
const DAYS = ['2026-11-26', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];

/** Weekly returns of today's mix over a year: a repeatable wave, a few weeks past the 95% line. */
const MIX = Array.from({ length: 52 }, (_, index) => Math.round(Math.sin(index * 1.7) * 3 * 100 + (index % 17 === 0 ? -250 : 0)) / 10_000);

const report = {
  settings: { confidence: 0.95, horizonWeeks: 1, monthWeeks: 4.33, lookbackYears: 3 },
  z: 1.645,
  sigma: 0.0231,
  weekVar: 38_000,
  window: { from: '2025-12-05', to: '2026-12-04', weeks: 52 },
  measured: {
    valueTwd: 2_000_000,
    unmeasured: [],
    exposures: [
      { proxy: 'VT', holdings: [{ ticker: 'VT', label: 'Vanguard Total World Stock ETF', standIn: false }, { ticker: 'NVDA', label: 'NVIDIA', standIn: true }] },
      { proxy: '0050', holdings: [{ ticker: '0050', label: '元大台灣50', standIn: false }] },
      { proxy: 'BND', holdings: [{ ticker: 'BND', label: 'Vanguard Total Bond Market ETF', standIn: false }] },
    ],
    cash: { valueTwd: 49_000, holdings: [{ ticker: null, label: '台幣活存', standIn: false }] },
  },
  proxies: [
    { proxy: 'VT', weight: 0.62, weeklySigma: 0.0241, share: 0.78 },
    { proxy: '0050', weight: 0.2, weeklySigma: 0.0263, share: 0.19 },
    { proxy: 'BND', weight: 0.15, weeklySigma: 0.0052, share: 0.03 },
  ],
  correlations: [
    [1, 0.62, 0.11],
    [0.62, 1, null],
    [0.11, null, 1],
  ],
  unpriced: [],
  missing: [],
  mixReturns: MIX,
} as unknown as RiskReport;

const bench = (ticker: string, name: string, saved: boolean) => ({
  security: { ticker, name, currency: 'TWD' },
  watch: { ticker, active: true, buy: null, trim: null },
  assumed: { model: 'dcf' },
  series: { closes: [{ date: '2026-12-03', close: 850 }] },
  saved: saved ? [{ ticker, date: '2026-10-01', model: 'dcf', bear: 700, base: 900, bull: 1_100 }] : [],
});

/** Every section shown, one stock without a saved value, a milestone ring and both monthly runs. */
export const DEMO_DASHBOARD_VIEW = {
  at: '2026-12-03T08:00:00.000Z',
  today: '2026-12-03',
  data: {},
  portfolio: { holdings },
  totalTwd: 2_345_678.9,
  days: null,
  line: {
    points: [-0.02, -0.01, 0.0, 0.012, 0.008, 0.021, 0.034, 0.03, 0.041, 0.048].map((change, index) => ({ date: `2026-11-${String(20 + index).padStart(2, '0')}`, change })),
    to: '2026-12-03',
    total: { from: '2026-11-20', gain: 98_000, change: 0.048 },
    week: { from: '2026-11-26', gain: 12_345.6, change: 0.0123 },
  },
  glow: { tone: 'up', k: 0.6 },
  milestone: { step: 2_300_000, celebrate: true, record: true },
  rules: { items: rules, tone: rules.some((item) => item.tone === 'alert') ? 'alert' : rules.some((item) => item.tone === 'watch') ? 'watch' : 'ok' },
  risk: { report, line: points(DAYS, 36_000), recent: points(DAYS, 37_000) },
  workbench: { settings: undefined, rules: { buy: 0.8, trim: 1.2, sellShare: 0.3 }, stocks: [bench('2330', '台積電', true), bench('2454', '聯發科', false)], others: [] },
  flags: { settings: undefined, companies: [{ security: { ticker: '2330' }, assessment: { light: 'green', coverage: 88.4 } }] },
  coming: {
    events: [
      { date: '2026-12-08', time: '21:30', what: { en: 'US CPI', zh: '美國 CPI' } },
      { date: '2026-12-10', what: { en: 'DCA debit', zh: '定期定額扣款' } },
    ],
    dcaDaySet: true,
  },
  split: allocation(holdings, 'regular', sleeveTargets(ASSET_CLASSES)),
  windfall: {
    id: 1,
    totalTwd: 1_000_000,
    startDate: '2026-09-01',
    capePercentile: null,
    trancheCount: 4,
    tiersFired: [],
    peakClose: null,
    tranches: [
      { id: 1, dueDate: '2026-09-01', amountTwd: 250_000, status: 'done', proposalId: null },
      { id: 2, dueDate: '2026-12-01', amountTwd: 250_000, status: 'done', proposalId: null },
      { id: 3, dueDate: '2027-03-01', amountTwd: 250_000, status: 'scheduled', proposalId: null },
      { id: 4, dueDate: '2027-06-01', amountTwd: 250_000, status: 'scheduled', proposalId: null },
    ],
  },
  plan: {},
  planRows: {
    saved: true,
    rows: [
      { month: '2026-10', date: '2026-10-31', index: 1, actual: 2_100_000, planned: 2_050_000, actualContributed: 2_030_000, plannedContributed: 2_030_000 },
      { month: '2026-11', date: '2026-11-30', index: 2, actual: 2_246_000, planned: 2_120_000, actualContributed: 2_080_000, plannedContributed: 2_060_000 },
    ],
  },
  simulation: { runDate: '2026-12-01', marks: [{ year: 10, realMedian: 8_400_000, reaching: 0.62 }] },
  attribution: { periodEnd: '2026-11-30', savedAt: '2026-12-02T01:00:00.000Z', allocation: 0.0012, selection: -0.0008, interaction: 0.0001, fx: 0.0019 },
} as unknown as DashboardView;

/** The same with the risk read failed, as the page then shows its card. */
export const DEMO_RISK_FAILED_VIEW: DashboardView = { ...DEMO_DASHBOARD_VIEW, risk: new DataError('prices', 'permission denied') };
