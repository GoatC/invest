import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { DataError } from '@/lib/data/core';
import { nativeOutputs } from '../outputs';
import { displayStrings } from '../parity';
import { findScreen } from '../registry';
import { buildDashboard, dashboardTop, DASHBOARD_ACTIONS, type DashboardBody } from './dashboard';
import { DEMO_DASHBOARD_VIEW, DEMO_RISK_FAILED_VIEW } from './demo';
import { alertTile, type Section, type Unavailable } from './parts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const body = buildDashboard(DEMO_DASHBOARD_VIEW);

function shown<T>(section: Section<T>): T {
  assert.ok(!('unavailable' in (section as object)), 'the section is shown');
  return section as T;
}

describe('the dashboard screen model (R3)', () => {
  it('has the poster of the page: its label, the total split as PosterValue prints it, the week capsule, the glow and the ring', () => {
    assert.equal(body.poster.label, '總市值');
    assert.deepEqual(body.poster.value, { currency: 'NT$', whole: '2,345,678', decimals: '.90', a11y: 'NT$2,345,678.90' });
    assert.deepEqual(body.poster.week, { mark: '▲', change: '1.23%', text: '+NT$12,346 · 近 7 天', tone: 'up', a11y: '▲ 1.23% +NT$12,346 · 近 7 天' });
    assert.deepEqual(body.poster.glow, { tone: 'up', k: 0.6 });
    assert.deepEqual(body.poster.ring, { step: 2_300_000 });
    assert.equal(body.poster.chart, 'poster');
    assert.equal(body.poster.date, '2026 年 12 月 3 日 · 週四');
  });

  it('puts the cents of a negative total after its minus sign', () => {
    const negative = buildDashboard({ ...DEMO_DASHBOARD_VIEW, totalTwd: -1234.5, line: null, milestone: null });
    assert.deepEqual(negative.poster.value, { currency: '−NT$', whole: '1,234', decimals: '.50', a11y: '−NT$1,234.50' });
    assert.deepEqual([negative.poster.week, negative.poster.ring, negative.poster.chart, negative.poster.chartA11y], [null, null, null, null]);
  });

  it('sends the top the bridge sends on /: the poster is the top, the glass buttons are the hero\'s, the 本週 tab\'s pages are the segments', () => {
    assert.deepEqual(dashboardTop(), {
      title: null,
      statusBar: 'dark',
      back: false,
      actions: [
        { key: 'account', symbol: 'person.crop.circle', label: '帳號 Account', sheet: '/account?sheet=account', placement: 'leading' },
        { key: 'search', symbol: 'magnifyingglass', label: '搜尋 Search', sheet: '/search?sheet=search' },
        { key: 'notifications', symbol: 'bell', label: '推播 Notifications' },
        { key: 'refresh', symbol: 'arrow.clockwise', label: '更新最新資料 Refresh the latest data' },
      ],
      segments: { labels: ['本週', '波動警報'], current: 0 },
    });
  });

  it('keeps the actions equal to the attributes of the controls the page draws', () => {
    const page = readFileSync(join(ROOT, 'app', 'page.tsx'), 'utf8') + readFileSync(join(ROOT, 'components', 'refresh-data.tsx'), 'utf8');
    for (const action of DASHBOARD_ACTIONS) {
      assert.ok(page.includes(`data-shell-action="${action.key}"`) || page.includes(`'data-shell-action': '${action.key}'`), `${action.key}: data-shell-action`);
      assert.ok(page.includes(`data-shell-symbol="${action.symbol}"`) || page.includes(`'data-shell-symbol': '${action.symbol}'`), `${action.key}: data-shell-symbol`);
      assert.ok(page.includes(`aria-label="${action.label}"`) || page.includes(`'aria-label': '${action.label}'`), `${action.key}: aria-label`);
      if (action.sheet) assert.ok(page.includes(`data-shell-sheet="${action.sheet}"`), `${action.key}: data-shell-sheet`);
      assert.equal(page.includes(`data-shell-placement="leading"`), true);
    }
  });

  it('shows Chinese only: no English word on screen, only tickers and units', () => {
    const strings = displayStrings(body);
    assert.ok(strings.length > 60);
    // The units the page shows beside figures (pp, in rule chips) stay; tickers are upper case.
    for (const text of strings) assert.ok(!/[a-z]/.test(text.replace(/\bpp\b/g, '')), `English on screen: ${text}`);
    for (const text of ['總市值', '規則', '風險值（整個投資組合）', '觀察清單', '下週事件', '資產配置（一般資金池）', '大額資金進度', '實際與計畫對照', '蒙地卡羅，本月重跑', '績效歸因，本月更新']) assert.ok(strings.includes(text), text);
  });

  it('gives the rule board its tiles and its closed line', () => {
    const rules = body.rules;
    assert.ok(rules);
    assert.deepEqual([rules.title, rules.link.href], ['規則', '/proposals']);
    assert.equal(rules.tiles.items.length, DEMO_DASHBOARD_VIEW.rules.items.length);
    assert.equal(rules.tone, DEMO_DASHBOARD_VIEW.rules.tone);
    assert.equal(buildDashboard({ ...DEMO_DASHBOARD_VIEW, rules: { items: [], tone: 'ok' } }).rules, null);
  });

  it('shows the VaR as the card does: a tab per horizon, its figure and share, and the page\'s chart by key', () => {
    const risk = shown(body.risk);
    assert.equal(risk.title, '風險值（整個投資組合）');
    assert.equal(risk.notice, null);
    assert.deepEqual(
      risk.horizons.map((horizon) => [horizon.tab, horizon.value, horizon.share, horizon.chart?.chart]),
      [
        ['1 週', 'NT$38,000', '（投資組合的 1.9%）', 'var'],
        ['1 個月', 'NT$79,073', '（投資組合的 4.0%）', 'var'],
      ],
    );
    assert.equal(risk.horizons[0]?.caption, '近 4 週每日（2026-11-26 起）');
    assert.equal(risk.horizons[1]?.caption, '近 52 週（2026-11-26 起）');
    assert.match(risk.horizons[0]?.a11y ?? '', /^95% 1-week VaR 95% 一週風險值 NT\$38,000/);
    assert.ok(risk.details && /^\d+ \/ 52$/.test(risk.details.facts[0]?.value ?? ''));
    assert.equal(risk.details?.summary, '分布圖與組成');
  });

  it('says why a VaR has no figure, as the card does', () => {
    const nothing = shown(buildDashboard({ ...DEMO_DASHBOARD_VIEW, risk: { ...(DEMO_DASHBOARD_VIEW.risk as { report: never; line: never; recent: never }), report: undefined as never } }).risk);
    assert.equal(nothing.notice?.tone, 'watch');
    assert.deepEqual(nothing.horizons, []);
    assert.equal(nothing.details, null);
  });

  it('gives a section the page shows as Unavailable the page\'s wording', () => {
    const failed = buildDashboard(DEMO_RISK_FAILED_VIEW).risk as Unavailable;
    assert.equal(failed.unavailable.text, '無法讀取風險值（prices：permission denied）；如果剛更新過程式，請執行 npx supabase db push。');
    assert.equal(failed.unavailable.a11y, failed.unavailable.text);
    const rest = buildDashboard({ ...DEMO_DASHBOARD_VIEW, workbench: new DataError('valuations', 'x'), plan: new DataError('plan_settings', 'y') });
    assert.match((rest.watchlist as Unavailable).unavailable.text, /^無法讀取觀察清單（valuations：x）/);
    assert.match((rest.plan as Unavailable).unavailable.text, /^無法讀取計畫（plan_settings：y）/);
  });

  it('lists the watched stocks as the page does, a stock without a saved value as a plain line', () => {
    const watchlist = shown(body.watchlist);
    assert.deepEqual(watchlist.link, { label: '估值', a11y: 'Valuation 估值', href: '/holdings#valuation' });
    assert.equal(watchlist.rows[0]?.ticker, '2330');
    assert.equal(watchlist.rows[0]?.href, '/valuation?t=2330');
    assert.equal(watchlist.rows[0]?.text, '850.00 TWD 對 900.00 TWD（+5.6%）：距買入區 15.3%、距減碼區 27.1%');
    assert.deepEqual(watchlist.rows[0]?.light && [watchlist.rows[0].light.text, watchlist.rows[0].light.tone, watchlist.rows[0].light.icon], ['綠燈，覆蓋 88%', 'ok', '✓']);
    assert.deepEqual([watchlist.rows[1]?.ticker, watchlist.rows[1]?.text, watchlist.rows[1]?.light], [null, '2454：尚無已儲存的估值', null]);
  });

  it('lists the coming week and the donut\'s three lenses, each slice with its colour by key', () => {
    assert.deepEqual(body.week.events.map((event) => [event.when, event.text]), [['2026-12-08 21:30', '美國 CPI'], ['2026-12-10', '定期定額扣款']]);
    assert.equal(body.week.dca, null);
    const chart = body.donut.chart;
    assert.deepEqual(chart?.lenses.map((lens) => lens.key), ['product', 'country', 'sleeve']);
    const product = chart?.lenses[0]?.slices[0];
    assert.deepEqual([product?.key, product?.label, product?.line], ['equity_etf', '股票 ETF', 'equity_etf']);
  });

  it('shows the windfall, the plan and the monthly runs', () => {
    assert.deepEqual(body.windfall.meter && { ...body.windfall.meter, fraction: Number(body.windfall.meter.fraction.toFixed(2)) }, { fraction: 0.4, a11y: 'Deployed 40.0% 已投入 40.0%' });
    assert.deepEqual(body.windfall.facts.map((fact) => [fact.label, fact.value, fact.note]), [['已投入', 'NT$400,000', '40.0%'], ['等待中的現金', 'NT$600,000', null]]);
    assert.equal(shown(body.windfall.plan as Section<{ text: string; a11y: string }>).text, '計畫 2/4 · 依排程進行 · 下一批 2027-03-01');
    const plan = shown(body.plan);
    assert.deepEqual(plan.facts.map((fact) => [fact.label, fact.value, fact.tone]), [['實際 2026-11-30', 'NT$2,246,000', 'none'], ['計畫', 'NT$2,120,000', 'none'], ['差距', '+NT$126,000', 'ok']]);
    assert.deepEqual(plan.chart, { chart: 'against-plan', a11y: '每個月底的實際與計畫；複利計算機頁列出每個月。' });
    assert.match(body.updates.monteCarlo?.text ?? '', /^第 10 年中位數 NT\$8,400,000（今天幣值）；62% 的路徑達成目標。$/);
    assert.match(body.updates.attribution?.text ?? '', /^2026-11 相對基準：配置 \+0\.12%/);
    assert.equal(buildDashboard({ ...DEMO_DASHBOARD_VIEW, today: '2026-12-20' }).updates.monteCarlo, null);
  });

  it('turns a data toast\'s item into the same tile the page\'s AlertTiles draws', () => {
    assert.deepEqual(
      alertTile({ key: 'nightly', tone: 'watch', title: { en: 'Nightly prices', zh: '每夜價格' }, value: '2 晚未成功', chips: [{ label: { en: 'Last run (Taipei)', zh: '最後執行' }, value: '12/03 02:10' }], href: '/data' }),
      {
        key: 'nightly',
        tone: 'watch',
        code: null,
        title: '每夜價格',
        a11y: 'Nightly prices 每夜價格',
        value: '2 晚未成功',
        gauge: null,
        chips: [{ label: '最後執行', a11y: 'Last run (Taipei)', value: '12/03 02:10' }],
        link: { label: '每夜價格', a11y: 'Nightly prices 每夜價格', href: '/data' },
      },
    );
  });

  it('is the screen of /, and the fixture is its envelope', () => {
    assert.equal(findScreen('/')?.def.id, 'dashboard');
    const fixture = JSON.parse(nativeOutputs()['ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-dashboard.json'] ?? 'null') as { v: number; screen: string; path: string; at: string; shell: { tab: string; top: unknown; next: unknown }; body: DashboardBody };
    assert.deepEqual(fixture, JSON.parse(JSON.stringify({ v: 1, screen: 'dashboard', path: '/', at: '2026-01-01T00:00:00.000Z', shell: { tab: '/', top: dashboardTop(), next: null }, body })));
  });
});
