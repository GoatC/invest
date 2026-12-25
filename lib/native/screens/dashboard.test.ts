import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { DataError } from '@/lib/data/core';
import { alertTile } from '@/lib/alerts';
import { nativeOutputs } from '../outputs';
import { displayStrings } from '../parity';
import { findScreen } from '../registry';
import { buildDashboard, dashboardScreen, dashboardTop, DASHBOARD_ACTIONS, type DashboardBody, type DashboardProblemBody } from './dashboard';
import { DEMO_DASHBOARD_VIEW, DEMO_RISK_FAILED_VIEW } from './demo';
import { histogram } from '@/lib/models/risk';
import { histogramTicks } from './histogram-ticks';
import type { Section, Unavailable } from './parts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const body = buildDashboard(DEMO_DASHBOARD_VIEW, 'redUp');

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
    assert.equal(body.poster.chart?.chart, 'poster');
    assert.match(body.poster.chart?.a11y ?? '', /^Rise and fall of both pools since 2026-11-20, now \+4.80% 兩個資金池自 2026-11-20 起的漲跌幅，目前 \+4.80%$/);
    assert.equal(body.poster.date, '2026 年 12 月 3 日 · 週四');
  });

  it('puts the cents of a negative total after its minus sign', () => {
    const negative = buildDashboard({ ...DEMO_DASHBOARD_VIEW, totalTwd: -1234.5, line: null, milestone: null }, 'redUp');
    assert.deepEqual(negative.poster.value, { currency: '−NT$', whole: '1,234', decimals: '.50', a11y: '−NT$1,234.50' });
    assert.deepEqual([negative.poster.week, negative.poster.ring, negative.poster.chart], [null, null, null]);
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

  it('shows Chinese only, by the e2e step\'s own rule and a strict one: no English word before Chinese, no Latin word but a holding\'s name or a ticker', () => {
    const drive = readFileSync(join(ROOT, 'tests', 'e2e', 'drive.mjs'), 'utf8');
    const namesList = /const NAMES = (\[[^\]]*\])/.exec(drive)?.[1];
    const bothSource = /const both = \/(.*)\/;/.exec(drive)?.[1];
    assert.ok(namesList && bothSource, 'the e2e step\'s NAMES and `both` are found in tests/e2e/drive.mjs');
    const names = JSON.parse(namesList.replace(/'/g, '"')) as string[];
    const strings = displayStrings(body);
    assert.ok(strings.length > 200);
    // The donut, the histogram and every table are among them (a key named `chart` once hid the donut).
    for (const text of ['產品類別', '股票 ETF', '點選區塊或列 → 持股。', '外圈為實際比例，內圈為 SAA 目標。', '−4%', '以表格顯示', '計算方式', 'ⓘ 說明']) assert.ok(strings.includes(text), text);
    // The e2e step's rule, on every match in a string: an English word, a space, then Chinese is a translation pair.
    for (const text of strings)
      for (const hit of text.matchAll(new RegExp(bothSource, 'g'))) assert.ok(names.includes(hit[1] ?? '') || hit[1] === 'config', `English before Chinese on screen: ${text}`);
    // The strict rule: a Latin word of two letters or more is only a holding's name or ticker (the demo's), an all-capital
    // code (ETF, TWD, SAA, CPI, NT), the unit pp, the formula's symbols, or the settings table the method's note names.
    const held = DEMO_DASHBOARD_VIEW.portfolio.holdings.flatMap((holding) => [holding.label, holding.ticker ?? '']).filter(Boolean);
    const stock = (DEMO_DASHBOARD_VIEW.workbench as { stocks: Array<{ security: { ticker: string; name: string } }> }).stocks.flatMap((entry) => [entry.security.ticker, entry.security.name]);
    const allowed = [...held, ...stock, 'config 表的 var', '(Σw)_i', 'wᵀΣw', 'σ_p', 'w_i', '√h'].sort((a, b) => b.length - a.length);
    for (const text of strings) {
      let rest = text;
      for (const word of allowed) rest = rest.split(word).join(' ');
      for (const word of rest.match(/[A-Za-z]{2,}/g) ?? []) assert.ok(/^[A-Z]+$/.test(word) || word === 'pp' || word === 'config', `Latin word on screen: ${word} in ${text}`);
    }
    for (const text of ['總市值', '規則', '風險值（整個投資組合）', '觀察清單', '下週事件', '資產配置（一般資金池）', '大額資金進度', '實際與計畫對照', '蒙地卡羅，本月重跑', '績效歸因，本月更新']) assert.ok(strings.includes(text), text);
  });

  it('gives the rule board its tiles and its closed line', () => {
    const rules = body.rules;
    assert.ok(rules);
    assert.deepEqual([rules.title, rules.link.href], ['規則', '/proposals']);
    // The fold's name is the page's summary name: the title, the count and the line under it, run together.
    assert.equal(rules.a11y, `Rules 規則${rules.count}${rules.which ?? ''}`);
    assert.equal(rules.tiles.items.length, DEMO_DASHBOARD_VIEW.rules.items.length);
    assert.equal(rules.tone, DEMO_DASHBOARD_VIEW.rules.tone);
    assert.equal(buildDashboard({ ...DEMO_DASHBOARD_VIEW, rules: { items: [], tone: 'ok' } }, 'redUp').rules, null);
  });

  it('shows the VaR as the card does: a tab per horizon, its figure and share, and the page\'s chart by key', () => {
    const risk = shown(body.risk);
    assert.equal(risk.title, '風險值（整個投資組合）');
    assert.equal(risk.notice, null);
    assert.deepEqual([risk.toggle.a11y, risk.horizons[0]?.tab], ['Horizon 期間', { label: '1 週', a11y: '1 week 1 週' }]);
    assert.deepEqual(
      risk.horizons.map((horizon) => [horizon.tab.label, horizon.value, horizon.share, horizon.chart?.chart]),
      [
        ['1 週', 'NT$38,000', '（投資組合的 1.9%）', 'var'],
        ['1 個月', 'NT$79,073', '（投資組合的 4.0%）', 'var'],
      ],
    );
    assert.equal(risk.horizons[0]?.caption, '近 4 週每日（2026-11-26 起）');
    assert.equal(risk.horizons[1]?.caption, '近 52 週（2026-11-26 起）');
    assert.match(risk.horizons[0]?.a11y ?? '', /^95% 1-week VaR 95% 一週風險值 NT\$38,000/);
    // The note is the sentence under the figure, an element of its own: the figure group's name does not read it a second time.
    assert.equal(risk.horizons[0]?.a11y.includes(risk.horizons[0]?.note ?? ''), false);
    assert.ok(/^\d+ \/ 52$/.test(risk.details.distribution?.facts[0]?.value ?? ''));
    assert.equal(risk.details?.summary, '分布圖與組成');
  });

  it('carries the whole details fold: the histogram as data, every nested fold and the method', () => {
    const details = shown(body.risk).details;
    assert.equal(details.beyond, ' · 52 週中 2 週超過風險值');
    // The page's summary name: both names, then the share beyond after its join (components/risk-details.tsx).
    assert.equal(details.a11y, 'Distribution and make-up 分布圖與組成 · 52 週中 2 週超過風險值');
    const histogram = details.distribution?.histogram;
    assert.ok(histogram);
    assert.equal(histogram.cutoffLabel, '風險值 −3.8%');
    // ECharts rounds a markLine's value to its `precision` (2, the default: node_modules/echarts/lib/component/marker/MarkLineView.js), so the page's line and its label stand at -4 %, not at the -3.8 % of the text.
    assert.equal(histogram.cutoff, 0.0379995);
    assert.equal(histogram.cutoffMark, -0.04);
    assert.deepEqual(histogram.legend.map((entry) => [entry.label, entry.kind, entry.line]), [['損失超過風險值', 'rect', 'accent'], ['其他週', 'rect', 'context'], ['95% 一週風險值', 'line', 'text']]);
    assert.equal(histogram.bins.reduce((sum, bin) => sum + bin.count, 0), 52);
    assert.deepEqual(histogram.bins[0]?.tip, { title: '−5.80% → −5.30%', value: '1', label: '週，損失超過風險值', a11y: '週，損失超過風險值' });
    // The axis labels are the web chart's own (ECharts' ticks, the ends hidden, whole-week counts on y).
    assert.deepEqual(histogram.xTicks.map((tick) => tick.text), ['−4%', '−2%', '0%', '2%']);
    assert.deepEqual(histogram.yTicks.map((tick) => tick.text), ['0', '1', '2', '3', '4', '5', '6']);
    // The returns table: two columns, no cards; the beyond bins carry the page's note.
    const returns = details.distribution?.returns;
    assert.deepEqual([returns?.summary, returns?.content.cards, returns?.content.columns.map((column) => [column.label, column.end])], ['以表格顯示', false, [['週報酬', false], ['週數', true]]]);
    assert.equal(returns?.content.rows.filter((row) => row.cells[0]?.note === '超過風險值').length, histogram.bins.filter((bin) => bin.beyond).length);
    // The make-up table: five columns, so a card per row; its footer is the portfolio.
    const inputs = details.inputs;
    assert.deepEqual([inputs?.table.cards, inputs?.table.columns.map((column) => column.label)], [true, ['代理 ETF', '衡量的持有', '權重', '週波動度（台幣）', '占風險值比例']]);
    assert.deepEqual(inputs?.table.rows[0]?.cells.map((c) => [c.text, c.end, c.strong, c.small]), [['VT', false, true, false], ['VT, NVDA', false, false, true], ['62.0%', true, false, false], ['2.41%', true, false, false], ['78.0%', true, false, false]]);
    assert.deepEqual(inputs?.table.rows[3]?.cells.map((c) => c.text), ['台幣餘額', '台幣活存', '2.5%', '0.00%', '0.0%']);
    assert.deepEqual(inputs?.table.foot[0]?.cells.map((c) => c.text), ['投資組合', 'NT$2,000,000', '100.0%', '2.31%', '100.0%']);
    assert.equal(inputs?.standIns?.text, '主題 ETF 自身的收盤價未滿 52 週前，暫以代理 ETF 衡量：NVDA 以 VT 代替。');
    // Correlations: a null reads as a dash; the corner header is unnamed.
    const correlations = inputs?.correlations;
    assert.deepEqual([correlations?.summary, correlations?.content.columns.map((column) => column.label)], ['代理 ETF 週報酬的相關係數', ['', 'VT', '0050', 'BND']]);
    assert.deepEqual(correlations?.content.rows[1]?.cells.map((c) => c.text), ['0050', '0.62', '1.00', '—']);
    assert.equal(correlations?.content.cards, true);
    // The row titles are the page's <th>: `header`, not a <strong> in a <td>.
    assert.deepEqual(correlations?.content.rows.map((row) => [row.cells[0]?.header, row.cells[0]?.strong, row.cells[1]?.header]), [[true, false, false], [true, false, false], [true, false, false]]);
    assert.equal(inputs?.table.rows[0]?.cells[0]?.header, false);
    // The two ⓘ folds of the details show their line "ⓘ 說明", as the page does under an h3.
    assert.deepEqual([details.distribution?.info.summary, details.distribution?.info.a11y, details.inputs?.info.summary], ['ⓘ 說明', 'How it works 說明', 'ⓘ 說明']);
    assert.equal(details.formula?.label, 'ⓘ 公式與今天的數值');
    assert.equal(details.formula?.lines.length, 4);
    // The weekly table lists the line newest first.
    assert.deepEqual([details.weekly?.summary, details.weekly?.content.rows[0]?.key, details.weekly?.content.rows[0]?.cells.map((c) => c.text)], ['以表格顯示近 52 週', '2026-12-03', ['2026-12-03', 'NT$37,700', '3.8%']]);
    assert.equal(details.method.summary, '計算方式');
    assert.equal(details.method.notes.length, 7);
    assert.deepEqual(details.method.link, { label: '代理 ETF：基準 ETF', a11y: 'Proxies: benchmark ETFs 代理 ETF：基準 ETF', href: '/allocation/targets' });
  });

  it('says why a VaR has no figure, as the card does', () => {
    const nothing = shown(buildDashboard({ ...DEMO_DASHBOARD_VIEW, risk: { ...(DEMO_DASHBOARD_VIEW.risk as { report: never; line: never; recent: never }), report: undefined as never } }, 'redUp').risk);
    assert.equal(nothing.notice?.tone, 'watch');
    assert.deepEqual(nothing.horizons, []);
    assert.deepEqual([nothing.details.beyond, nothing.details.distribution, nothing.details.inputs, nothing.details.formula, nothing.details.weekly], [null, null, null, null, null]);
    assert.equal(nothing.details.method.summary, '計算方式');
  });

  it('gives a section the page shows as Unavailable the page\'s wording', () => {
    const failed = buildDashboard(DEMO_RISK_FAILED_VIEW, 'redUp').risk as Unavailable;
    assert.equal(failed.unavailable.text, '無法讀取風險值（prices：permission denied）；如果剛更新過程式，請執行 npx supabase db push。');
    assert.equal(failed.unavailable.a11y, failed.unavailable.text);
    const rest = buildDashboard({ ...DEMO_DASHBOARD_VIEW, workbench: new DataError('valuations', 'x'), plan: new DataError('plan_settings', 'y') }, 'redUp');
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
    // The deduction line, when no day is set, links to the rules page and is named as the page's link is.
    assert.equal(buildDashboard({ ...DEMO_DASHBOARD_VIEW, coming: { ...DEMO_DASHBOARD_VIEW.coming, dcaDaySet: false } }, 'redUp').week.dca?.link.a11y, 'Rules 規則');
    const lenses = body.donut.figure?.lenses;
    assert.equal(lenses?.a11y, 'Lens 分法');
    assert.deepEqual(lenses?.items.map((lens) => lens.key), ['product', 'country', 'sleeve']);
    const product = lenses?.items[0];
    assert.deepEqual([product?.tab, product?.note, product?.cards, product?.columns.map((column) => column.label)], [{ label: '產品類別', a11y: 'Product type 產品類別' }, null, false, ['產品類別', '實際', '市值（台幣）']]);
    // The sleeve lens has the SAA target: a fourth column, so a card per row, and the ring's note.
    const sleeve = lenses?.items[2];
    assert.deepEqual([sleeve?.note?.text, sleeve?.cards, sleeve?.columns.map((column) => column.label)], ['外圈為實際比例，內圈為 SAA 目標。', true, ['主動與被動', '實際', '目標', '市值（台幣）']]);
    assert.deepEqual(sleeve?.slices.map((entry) => [entry.label, entry.target]), [['被動核心', '80.0%'], ['主動衛星', '20.0%']]);
    assert.match(product?.a11y ?? '', /^一般資金池的資產配置圓餅圖；資產配置頁列出每個區塊。 · Product type 產品類別$/);
    const slice = product?.slices[0];
    assert.deepEqual([slice?.key, slice?.label, slice?.color, slice?.share, slice?.value], ['equity_etf', '股票 ETF', 'chart4', '46.7%', 'NT$467,000']);
    assert.equal(slice?.ring, '47%');
    assert.deepEqual([slice?.card.a11y, slice?.card.head], ['Equity ETF 股票 ETF 成分', '46.7% · NT$467,000']);
    assert.deepEqual(body.donut.figure?.close, { label: '✕', a11y: 'Close 關閉' });
    assert.equal(slice?.target, '—');
  });

  it('names the colour convention, the windfall plan line\'s muting and the card\'s ⓘ mark', () => {
    assert.equal(body.direction, 'redUp');
    assert.equal(buildDashboard(DEMO_DASHBOARD_VIEW, 'greenUp').direction, 'greenUp');
    assert.equal((body.windfall.plan as { muted: boolean }).muted, false);
    const none = buildDashboard({ ...DEMO_DASHBOARD_VIEW, windfall: undefined }, 'redUp').windfall.plan as { text: string; muted: boolean };
    assert.deepEqual([none.text, none.muted], ['尚無分批計畫。', true]);
    assert.equal(shown(body.risk).info?.mark, 'ⓘ');
    // The ⓘ button is named as the page's (components/info.tsx), not by the sheet's text.
    assert.equal(shown(body.risk).info?.a11y, 'How it works 說明');
    assert.equal(shown(body.risk).details.formula?.label.startsWith('ⓘ '), true);
  });

  it('shows the windfall, the plan and the monthly runs', () => {
    assert.deepEqual(body.windfall.meter && { ...body.windfall.meter, fraction: Number(body.windfall.meter.fraction.toFixed(2)) }, { fraction: 0.4, a11y: 'Deployed 40.0% 已投入 40.0%' });
    assert.deepEqual(body.windfall.facts.map((fact) => [fact.label, fact.value, fact.note]), [['已投入', 'NT$400,000', '40.0%'], ['等待中的現金', 'NT$600,000', null]]);
    assert.equal(shown(body.windfall.plan as Section<{ text: string; a11y: string; muted: boolean }>).text, '計畫 2/4 · 依排程進行 · 下一批 2027-03-01');
    const plan = shown(body.plan);
    assert.deepEqual(plan.facts.map((fact) => [fact.label, fact.value, fact.tone]), [['實際 2026-11-30', 'NT$2,246,000', 'none'], ['計畫', 'NT$2,120,000', 'none'], ['差距', '+NT$126,000', 'ok']]);
    assert.deepEqual(plan.chart, { chart: 'against-plan', a11y: '每個月底的實際與計畫；複利計算機頁列出每個月。' });
    assert.match(body.updates.monteCarlo?.text ?? '', /^第 10 年中位數 NT\$8,400,000（今天幣值）；62% 的路徑達成目標。$/);
    assert.match(body.updates.attribution?.text ?? '', /^2026-11 相對基準：配置 \+0\.12%/);
    assert.equal(buildDashboard({ ...DEMO_DASHBOARD_VIEW, today: '2026-12-20' }, 'redUp').updates.monteCarlo, null);
  });

  it('turns a data toast\'s item into the same tile the page\'s AlertTiles draws', () => {
    assert.deepEqual(
      alertTile({ key: 'nightly', tone: 'watch', title: { en: 'Nightly prices', zh: '每夜價格' }, value: '2 晚未成功', chips: [{ label: { en: 'Last run (Taipei)', zh: '最後執行' }, value: '12/03 02:10' }], href: '/data' }),
      {
        key: 'nightly',
        tone: 'watch',
        icon: '!',
        code: null,
        title: '每夜價格',
        a11y: 'Nightly prices 每夜價格 2 晚未成功 最後執行 12/03 02:10',
        value: '2 晚未成功',
        gauge: null,
        chips: [{ label: '最後執行', a11y: 'Last run (Taipei) 最後執行', value: '12/03 02:10' }],
        link: { label: '每夜價格', a11y: 'Nightly prices 每夜價格', href: '/data' },
      },
    );
  });

  it('names a tile with a code by its code, then its title, figure and chips', () => {
    const tile = alertTile({ key: 'r2', tone: 'alert', code: 'SPCX', title: { en: 'single-stock cap SPCX', zh: '個股上限' }, value: '4.4%', chips: [{ label: { en: 'Limit', zh: '上限' }, value: '5%' }] });
    assert.equal(tile.code, 'SPCX');
    assert.equal(tile.a11y, 'SPCX single-stock cap SPCX 個股上限 4.4% 上限 5%');
  });

  it('is the screen of /, and the fixture is its envelope', () => {
    assert.equal(findScreen('/')?.def.id, 'dashboard');
    const fixture = JSON.parse(nativeOutputs()['ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-dashboard.json'] ?? 'null') as { v: number; screen: string; path: string; at: string; shell: { tab: string; top: unknown; next: unknown }; body: DashboardBody };
    assert.deepEqual(fixture, JSON.parse(JSON.stringify({ v: 1, screen: 'dashboard', path: '/', at: '2026-01-01T00:00:00.000Z', shell: { tab: '/', top: dashboardTop(), next: null }, footer: { text: '本 App 用於輔助 Hugo 自己的決策，不構成投資建議。', a11y: '本 App 用於輔助 Hugo 自己的決策，不構成投資建議。' }, body })));
  });

  it('builds the data-problem body, without the glass buttons, when the first read fails', async () => {
    // A client whose every query answers with an error.
    const failing = (): unknown => new Proxy(function () {}, { get: (_target, key) => (key === 'then' ? (done: (value: unknown) => void) => done({ data: null, error: { message: 'permission denied', code: '42501' } }) : failing()), apply: () => failing() });
    const parts = await dashboardScreen.build({ supabase: failing() as never, path: '/', params: {}, query: new URLSearchParams(), today: '2026-12-03' });
    assert.deepEqual(parts.top, { ...dashboardTop(), actions: [] });
    const { problem } = parts.body as DashboardProblemBody;
    assert.match(problem.text, /^無法從資料庫讀取 \S+：permission denied$/);
    assert.equal(problem.hint.text, '如果剛更新過程式，請執行 npx supabase db push 套用資料庫變更（見 docs/supabase-setup.md 第 3 步）。');
    assert.equal(problem.a11y, problem.text);
  });

  it('reads the histogram\'s axis labels from ECharts, as the web chart prints them, for a narrow and a wide range too', () => {
    const ticks = (returns: number[], cutoff: number) => {
      const { x, y } = histogramTicks(histogram(returns, 24, -cutoff).bins);
      return [x.map((tick) => tick.text), y.map((tick) => tick.text)];
    };
    const narrow = Array.from({ length: 40 }, (_, i) => Math.round(Math.sin(i) * 35) / 10000);
    const wide = Array.from({ length: 60 }, (_, i) => Math.round(Math.sin(i * 0.9) * 2800 + (i === 7 ? -2200 : 0)) / 10000);
    // Also the guard on histogram-ticks.ts, which reads ECharts' private `getModel().getComponent(...).axis.scale`: an ECharts upgrade that moves it fails here.
    // The labels an ECharts SVG render of the page's own option prints for the same bins (checked when this was written).
    assert.deepEqual(ticks(narrow, 0.0015), [['−0.2%', '0%', '0.2%', '0.4%'], ['0', '2', '4', '6', '8', '10']]);
    assert.deepEqual(ticks(wide, 0.12), [['−30%', '−20%', '−10%', '0%', '10%', '20%'], ['0', '3', '6', '9', '12', '15']]);
  });
});
