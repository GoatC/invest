// Drives the app in Chromium against the local Supabase stand-in (run.sh), step by step, with a
// screenshot of each screen. The expected figures come from supabase/seed.sql (demo data). With a
// FINMIND_TOKEN in the environment, the last steps also run the real nightly job against the
// stand-in and check what it loaded (E2E_NIGHTLY=0 skips them).
import { execFile } from 'node:child_process';
import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { promisify } from 'node:util';

import { chromium } from 'playwright-core';

// DOCS_SHOTS, when set, also saves the README screenshots there (npm run test:e2e with DOCS_SHOTS=$PWD/docs/images).
const { APP_PORT, SHOTS, CSV, CHROMIUM, OWNER_EMAIL, OWNER_PASSWORD, DOCS_SHOTS, TEXT_REPORT, GATEWAY_PORT, SECRET_KEY, FINMIND_TOKEN, E2E_NIGHTLY, REPO, PUSH_PORT, PUSH_KEY, PUSH_CERT, VAPID_PUBLIC_KEY, SECTORS_AS_OF, VOLATILITY_AS_OF } =
  process.env;
const BASE = `http://127.0.0.1:${APP_PORT}`;

const browser = await chromium.launch(CHROMIUM && existsSync(CHROMIUM) ? { executablePath: CHROMIUM } : {});
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Taipei' });
// The walk-through goes page by page with the preloading off (components/preload.tsx), so each step
// meets a server that is not busy fetching twenty other pages; the opening-screen step turns it on.
await context.addInitScript(() => {
  try {
    localStorage.setItem('preload', 'off');
  } catch {
    // No storage on this page (about:blank): nothing to set.
  }
});
// Every page shows Chinese alone (CLAUDE.md, Chinese only); a name keeps its English beside it, out of sight, for a
// screen reader (components/bi.tsx). The walk-through reads pages as that reader does: on a wide screen a test-only
// style lays the English back in line, so the checks below find each name's English and Chinese as before and keep
// checking the figures. The step 'Chinese only' turns it off (localStorage e2e.bilingual = off) and checks what a person
// sees: no English name at any width. A phone keeps the page's own rule, so the phone checks see the real layout.
await context.addInitScript(() => {
  try {
    if (localStorage.getItem('e2e.bilingual') === 'off') return;
  } catch {
    return;
  }
  const add = () => {
    const style = document.createElement('style');
    style.dataset.e2e = 'bilingual';
    style.textContent = "@media (min-width: 760px) { .bi > [lang='en'] { position: static !important; width: auto !important; height: auto !important; overflow: visible !important; clip-path: none !important; white-space: normal !important; } }";
    document.head.append(style);
  };
  if (document.head) add();
  else document.addEventListener('DOMContentLoaded', add, { once: true });
});
const page = await context.newPage();
const problems = [];
// A resource that failed to load is named, so a stray 404 can be found.
page.on('console', (msg) => msg.type() === 'error' && problems.push(`console: ${msg.text()}${msg.location()?.url ? ` (${msg.location().url.replace(BASE, '')} on ${page.url().replace(BASE, '')})` : ''}`));
page.on('pageerror', (err) => problems.push(`pageerror: ${err.message} (on ${page.url().replace(BASE, '')})`));
page.on('dialog', (dialog) => dialog.accept());

const results = [];
let shot = 0;
// Not-found responses the scenario asks for on purpose (a deleted trade's page).
let expectedNotFound = 0;
/**
 * The appearance as 帳號 sets it (lib/theme.ts): kept in localStorage and marked on <html> at once, so
 * the page in front turns dark without a reload. The app no longer follows the phone's setting alone.
 */
async function chooseTheme(theme, target = page) {
  await target.evaluate((value) => {
    try {
      localStorage.setItem('theme', value);
    } catch {
      // A page without storage still turns now.
    }
    document.documentElement.dataset.theme = value;
  }, theme);
}

async function snap(name, target = page, fullPage = true) {
  shot += 1;
  await target.screenshot({ path: `${SHOTS}/${String(shot).padStart(2, '0')}-${name}.png`, fullPage });
}
/** A README image: the visible screen, or one element, never the full page. */
async function docShot(name, target) {
  if (!DOCS_SHOTS) return;
  // The status notice slides away three seconds after a load; the README images go without it.
  await page.locator('.data-toast').waitFor({ state: 'detached', timeout: 8000 });
  await target.screenshot({ path: `${DOCS_SHOTS}/${name}.png` });
}
async function step(name, fn) {
  try {
    await fn();
    results.push(`ok    ${name}`);
  } catch (err) {
    results.push(`FAIL  ${name}: ${String(err.message ?? err).split('\n')[0]}`);
    await snap(`FAIL-${name.replace(/\W+/g, '-')}`).catch(() => {});
  }
}
function check(condition, message) {
  if (!condition) throw new Error(message);
}
const body = (target = page) => target.locator('body').innerText();

// A row of choices folded into a menu (components/choice-menu.tsx): open it, then pick.
const pick = async (menu, choice) => {
  await page.locator('.choice-menu', { has: page.getByRole('group', { name: menu, includeHidden: true }) }).locator('summary').click();
  await page.getByRole('group', { name: menu }).getByRole('link', { name: choice }).click();
};/** A summary tile (components/facts.tsx) as one line: its icon, label, figure and note. */
const fact = async (label) => (await page.locator('.fact', { hasText: label }).first().innerText()).replace(/\s+/g, ' ');
/** A warning tile (components/alert-tiles.tsx) as one line: its code, name, figure and chips. */
const alertTile = async (label) => (await page.locator('.alert-tile', { hasText: label }).first().innerText()).replace(/\s+/g, ' ');
/** The new-trade form at the top of the holdings page, its folded fields opened so each can be typed in. */
async function tradeForm(query = '') {
  await page.goto(`${BASE}/holdings${query}#add-trade`);
  const more = page.locator('#add-trade details.more-fields');
  if (!(await more.evaluate((element) => element.open))) await more.locator('summary').click();
}
const saveTrade = () => page.click('#add-trade button[type=submit]');

await step('installable: manifest, icons and robots.txt load without a session; pages send the security headers', async () => {
  const manifest = await page.request.get(`${BASE}/manifest.webmanifest`, { maxRedirects: 0 });
  check(manifest.status() === 200, `manifest HTTP ${manifest.status()}`);
  const json = await manifest.json();
  check(json.display === 'standalone' && json.start_url === '/', 'standalone, opens on the dashboard');
  // The service worker loads without a session, fresh each time, as a phone fetches it.
  const worker = await page.request.get(`${BASE}/sw.js`, { maxRedirects: 0 });
  check(worker.status() === 200 && worker.headers()['content-type']?.includes('javascript') && worker.headers()['cache-control']?.includes('no-cache'), `sw.js HTTP ${worker.status()}`);
  check((await worker.text()).includes("addEventListener('push'"), 'the worker shows pushes');
  for (const icon of [...json.icons.map((i) => i.src), '/apple-icon.png']) {
    const res = await page.request.get(`${BASE}${icon}`, { maxRedirects: 0 });
    check(res.status() === 200 && res.headers()['content-type'] === 'image/png', `${icon} HTTP ${res.status()}`);
  }
  const robots = await page.request.get(`${BASE}/robots.txt`, { maxRedirects: 0 });
  check(robots.status() === 200 && (await robots.text()).includes('Disallow: /'), 'robots.txt disallows everything');
  const login = await page.request.get(`${BASE}/login`);
  const headers = login.headers();
  check(headers['x-frame-options'] === 'DENY' && headers['x-content-type-options'] === 'nosniff', 'framing and sniffing refused');
  const html = await login.text();
  check(/<link rel="manifest" href="\/manifest.webmanifest"/.test(html), 'manifest linked');
  check(html.includes('name="mobile-web-app-capable"') || html.includes('name="apple-mobile-web-app-capable"'), 'home-screen app meta');
  check(html.includes('rel="apple-touch-icon"') && /name="robots" content="noindex, nofollow"/.test(html), 'apple icon and noindex');
  // An iPhone's launch image with the mark, one per screen size, loads without a session; the page reaches every edge.
  const launch = /<link[^>]*rel="apple-touch-startup-image"[^>]*>/g.exec(html)?.[0] ?? '';
  const launchHref = /href="([^"]+)"/.exec(launch)?.[1];
  check(launchHref && /media="[^"]*device-width: \d+px[^"]*prefers-color-scheme/.test(launch), `a launch image per screen, got ${launch}`);
  const image = await page.request.get(`${BASE}${launchHref}`, { maxRedirects: 0 });
  check(image.status() === 200 && image.headers()['content-type'] === 'image/png', `${launchHref} HTTP ${image.status()}`);
  check(/name="viewport" content="[^"]*viewport-fit=cover/.test(html) && html.includes('content="black-translucent"'), 'the page runs edge to edge under the status bar');
  check(!html.includes('id="splash"'), 'no opening screen on the sign-in page');
});

await step('an unsigned visit goes to sign-in', async () => {
  await page.goto(`${BASE}/holdings`);
  await page.waitForURL('**/login');
  check((await body()).includes('Sign in') && (await body()).includes('登入'), 'bilingual sign-in page');
  await snap('login');
});

await step('a wrong password is refused with one generic message', async () => {
  await page.fill('input[name=email]', OWNER_EMAIL);
  await page.fill('input[name=password]', 'not-the-password');
  await page.click('main button[type=submit]');
  await page.getByText('登入失敗').waitFor();
  check((await body()).includes('登入失敗'), 'Chinese error');
  check((await page.inputValue('input[name=email]')) === OWNER_EMAIL, 'the email stays filled in');
});

await step('the owner signs in and lands on the weekly dashboard', async () => {
  await page.fill('input[name=password]', OWNER_PASSWORD);
  await page.click('main button[type=submit]');
  await page.waitForURL(`${BASE}/`);
  await page.getByRole('heading', { level: 1, name: '總市值' }).waitFor();
  await page.goto(`${BASE}/holdings`);
  await page.getByRole('heading', { name: /Listed holdings/ }).waitFor();
});

await step('the nightly job status slides in when the app loads, stays about three seconds, and not again on the next page', async () => {
  await page.mouse.move(5, 880);
  await page.goto(`${BASE}/holdings`);
  const toast = page.locator('.data-toast');
  await toast.waitFor();
  const shownAt = Date.now();
  check((await toast.innerText()).includes('每夜價格') && (await toast.innerText()).includes('尚未執行'), 'no nightly run yet, as a tile');
  check((await page.locator('main .alert-tile', { hasText: '每夜價格' }).count()) === 0, 'no banner left on the page itself');
  await snap('data-toast', page, false);
  await toast.waitFor({ state: 'detached', timeout: 8000 });
  const shown = Date.now() - shownAt;
  check(shown > 2500 && shown < 5000, `about three seconds, got ${shown} ms`);
  // Moving to another page in the app does not bring it back; the data status page shows the line in full instead.
  await page.getByRole('navigation', { name: /Main/ }).getByRole('link', { name: /Dashboard/ }).click();
  await page.waitForURL(`${BASE}/`);
  await page.getByRole('heading', { level: 1, name: '總市值' }).waitFor();
  await page.waitForTimeout(500);
  check((await toast.count()) === 0, 'not again on the next page');
  await page.goto(`${BASE}/data`);
  await page.getByRole('heading', { level: 1, name: '資料狀態' }).waitFor();
  await page.waitForTimeout(500);
  check((await toast.count()) === 0, 'not on the data status page');
  await page.goto(`${BASE}/holdings`);
  await page.getByRole('heading', { name: /Listed holdings/ }).waitFor();
});

await step('the poster’s motion: the opening sequence once per new data, the milestone ring once per NT$100,000 step, both cut by Reduce Motion', async () => {
  const rest = (path, init = {}) => fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/${path}`, { ...init, headers: { apikey: SECRET_KEY, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  const kept = async () => (await (await rest('app_state?key=eq.milestone&select=value')).json())[0]?.value?.step ?? null;
  const until = async (want) => {
    for (let tries = 0; tries < 40 && (await kept()) !== want; tries++) await page.waitForTimeout(250);
    return kept();
  };
  // Once React has hydrated the poster (its fibers on the node), the motion's layout effect has run.
  const open = async () => {
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => {
      const hero = document.querySelector('.hero');
      return hero !== null && Object.keys(hero).some((key) => key.startsWith('__reactFiber'));
    });
    await page.waitForTimeout(150);
  };
  const marks = () => page.locator('.hero').evaluate((hero) => ({ intro: hero.hasAttribute('data-intro'), milestone: hero.hasAttribute('data-milestone'), ring: hero.querySelector('.hero-ring') !== null }));
  const glow = (await (await rest('config?key=eq.glow&select=value')).json())[0].value;
  try {
    // The first open after signing in kept the step the poster's value stands at, celebrating nothing.
    await open();
    const total = Number((await page.locator('.hero-value').innerText()).replace(/[^0-9.]/g, ''));
    const step = Math.floor(total / 100000) * 100000;
    check((await until(step)) === step, `milestone kept: ${await kept()}, the value ${total}`);
    // New data on this device: the sequence plays once, and not on the next open.
    await page.evaluate(() => localStorage.removeItem('longview.intro.date'));
    await open();
    let seen = await marks();
    check(seen.intro && !seen.milestone && !seen.ring, `first open after new data: ${JSON.stringify(seen)}`);
    await open();
    check(!(await marks()).intro, 'the sequence played again on the next open');
    // A step not celebrated yet (config's step halved, so the demo value has passed one more): the ring plays once and
    // the step is kept, so neither this phone nor another plays it again.
    const half = glow.milestone_step_twd / 2;
    await rest('config?key=eq.glow', { method: 'PATCH', body: JSON.stringify({ value: { ...glow, milestone_step_twd: half } }) });
    const next = Math.floor(total / half) * half;
    check(next > step, `the halved step leaves nothing to cross: ${next}`);
    await open();
    seen = await marks();
    check(seen.milestone && seen.ring, `new step: ${JSON.stringify(seen)}`);
    check((await until(next)) === next, `milestone kept after the ring: ${await kept()}`);
    await page.evaluate(() => localStorage.removeItem('longview.milestone.played'));
    await open();
    seen = await marks();
    check(!seen.milestone && !seen.ring, `the ring played twice: ${JSON.stringify(seen)}`);
    // Reduce Motion: the sequence still marks the poster but runs in a blink.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => localStorage.removeItem('longview.intro.date'));
    await open();
    const blink = await page.locator('.hero-value').evaluate((value) => getComputedStyle(value).animationDuration);
    check(blink === '0.001s', `Reduce Motion: ${blink}`);
  } finally {
    await rest('config?key=eq.glow', { method: 'PATCH', body: JSON.stringify({ value: glow }) });
    await page.emulateMedia({ reducedMotion: null });
    // Back where the next step expects the browser.
    await page.goto(`${BASE}/holdings`);
    await page.getByRole('heading', { name: /Listed holdings/ }).waitFor();
  }
});

await step('holdings: demo pool total, R1 breaches with trims, satellite share, gold not valued yet', async () => {
  const text = await body();
  // Seed: seven ETFs and stocks at the demo closes and USD/TWD 32.40, plus NT$20,000 savings.
  check(text.includes('NT$79,203'), 'regular pool NT$79,203');
  check((await alertTile('AAPL · 個股上限')).includes('9.7%') && (await alertTile('AAPL · 個股上限')).includes('上限 5% 賣出 ≈NT$3,686'), `R1 AAPL with trim, got ${await alertTile('AAPL · 個股上限')}`);
  check((await alertTile('2330 · 個股上限')).includes('9.1%') && (await alertTile('2330 · 個股上限')).includes('上限 5% 賣出 ≈NT$3,255'), `R1 2330 with trim, got ${await alertTile('2330 · 個股上限')}`);
  check(text.includes('18.8%'), 'satellite share 18.8%');
  check((await alertTile('Gold bar (demo)')).includes('尚未估值'), 'gold bar listed as not valued');
  check(text.includes('持倉') && text.includes('上市持股'), 'Chinese labels');
  check(!text.includes('Value at Risk') && !text.includes('Actual vs target weight'), 'no VaR card or target table: the dashboard and Allocation have them');
  await snap('holdings');
});

await step('holdings: R1 and R2 are worked out on screen with the demo figures', async () => {
  await page.getByText('個股與衛星上限的計算方式', { exact: true }).click();
  const text = await body();
  // 5% of NT$79,203.12; the satellite is 2330 (NT$7,215) plus AAPL (NT$7,646.40).
    check(text.includes('NT$14,861 ÷ NT$79,203 = 18.8%'), 'R2 inputs');
  check(text.includes('單一個股最多可持有 NT$3,960'), 'Chinese R1 line');
});

await step('holdings at a glance: a card per holding with its moves and signals, four other views, sub-tabs and a + on a phone', async () => {
  await page.goto(`${BASE}/holdings`);
  const glance = page.locator('#glance');
  const card = async (ticker) => (await glance.locator('.hold-card', { hasText: ticker }).first().innerText()).replace(/\s+/g, ' ');
  const vt = await card('VT');
  check(/NT\$10,225 12\.9%/.test(vt) && /▲\d+\.\d% Day 今日 ▲6\.8% Total 累計/.test(vt), `VT's value, weight and moves, got ${vt}`);
  check(vt.includes('下次扣款優先') && vt.includes('類別低配 15.1 pp'), `the next contribution buys VT's class, got ${vt}`);
  const aapl = await card('AAPL');
  check(aapl.includes('超過個股上限 9.7%／5%') && aapl.includes('紅旗黃燈'), `AAPL's R1 breach and amber light, got ${aapl}`);
  check((await glance.locator('.hold-card .spark').count()) === 7, 'a line of closes on each of the seven cards');
  check((await glance.locator('.hold-card', { hasText: 'AAPL' }).locator('.spark path[d*=" l-4.2 7 "]').count()) === 1, "AAPL's one buy marked on its line");
  check(/NT\$\d/.test(await fact('Last session')), 'the last session in TWD');
  await glance.getByRole('link', { name: /Ranking/ }).click();
  await page.waitForURL(/view=rank/);
  const ranked = await glance.locator('.rank-row:not(.rank-head)').allInnerTexts();
  check(ranked.length === 7 && /^VT\s+▲6\.8%/.test(ranked[0].replace(/\n/g, ' ')), `seven holdings ranked, VT first, got ${ranked[0]}`);
  await page.goto(`${BASE}/holdings?view=cost`);
  check((await glance.locator('.cost-row svg circle').count()) === 7 && (await glance.locator('.cost-scale').innerText()).includes('成本'), 'each holding on the cost scale');
  await page.goto(`${BASE}/holdings?view=map`);
  check((await glance.locator('.hold-map .map-name').allTextContents()).includes('VT'), 'the map names VT');
  check((await glance.locator('.hold-map .map-flag').count()) >= 2, 'the map marks the holdings to act on');
  await page.goto(`${BASE}/holdings?view=signals`);
  const row = glance.locator('.sig-matrix tbody tr', { hasText: 'AAPL' });
  check((await glance.locator('.sig-matrix tbody tr').count()) === 7 && (await row.locator('.sig-dot.act').count()) === 1 && (await row.locator('.sig-dot.watch').count()) === 1, "the matrix: AAPL's rule to act on and its light to watch");
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await page.goto(`${BASE}/holdings`);
    const tabs = page.getByRole('tablist', { name: /Holdings/ });
    check((await tabs.getByRole('tab', { selected: true }).innerText()) === '總覽', 'the overview first');
    check(!(await page.locator('#add-trade').isVisible()) && !(await page.locator('#trades').isVisible()) && (await glance.isVisible()), 'only the overview shows');
    await page.locator('.add-menu > summary').click();
    await page.locator('.add-menu').getByRole('link', { name: /Add trade/ }).click();
    await page.locator('#add-trade').waitFor();
    check((await tabs.getByRole('tab', { selected: true }).innerText()) === '交易' && !(await glance.isVisible()), 'the + opens the trade form on its tab');
    await tabs.getByRole('tab', { name: /Cash flows/ }).click();
    check((await page.locator('#cash-flows').isVisible()) && !(await page.locator('#add-trade').isVisible()), 'the cash flows on their tab');
    await page.goto(`${BASE}/holdings#valuation`);
    await page.locator('#valuation').waitFor();
    check((await tabs.getByRole('tab', { selected: true }).innerText()) === '觀察清單', 'a link to the valuations opens the watchlist tab');
    await snap('phone-holdings', page, false);
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});

await step("holdings: a holding's name opens its price chart, with its trades marked and a range and step to pick", async () => {
  await page.goto(`${BASE}/holdings`);
  await page.locator('a.holding-chart-link', { hasText: 'Apple Inc.' }).first().click();
  await page.waitForURL('**/holdings/chart/AAPL');
  await page.getByRole('heading', { level: 1, name: 'AAPL' }).waitFor();
  await page.locator('.chart svg').first().waitFor();
  check((await fact('Last close')).includes('236.00 USD') && (await fact('Last close')).includes('2026-10-20'), `the newest demo close, got ${await fact('Last close')}`);
  check((await fact('Quantity held')).includes('持有數量'), 'figures as bilingual tiles');
  await page.getByRole('button', { name: '全部' }).click();
  check((await page.getByRole('button', { name: '全部' }).getAttribute('aria-pressed')) === 'true', 'the range picked');
  check((await page.getByRole('button', { name: '月', exact: true }).getAttribute('aria-pressed')) === 'true', 'everything reads by month');
  check(/▲[1-9]/.test(await fact('Trades in range')), `the demo buys marked, got ${await fact('Trades in range')}`);
  await page.getByRole('button', { name: '日', exact: true }).click();
  check((await page.getByRole('button', { name: '日', exact: true }).getAttribute('aria-pressed')) === 'true', 'the step picked');
  await snap('holding-chart');
  const missing = await page.goto(`${BASE}/holdings/chart/NOPE`);
  check(missing?.status() === 404, `an unknown ticker is not found, got ${missing?.status()}`);
  expectedNotFound += 1;
});

await step("trade form: picking VT fills USD and the trade date's rate; an existing breach is shown as such", async () => {
  await tradeForm();
  await page.fill('input[name=tradeDate]', '2026-10-20');
  await page.fill('input[name=ticker]', 'VT');
  check((await page.inputValue('input[name=currency]')) === 'USD', 'currency USD');
  check((await page.inputValue('input[name=fxRate]')) === '32.4', `fx 32.4, got ${await page.inputValue('input[name=fxRate]')}`);
  check((await body()).includes('2026-10-20 的匯率為 32.4'), "the hint names the rate's date");
  await page.fill('input[name=qty]', '1');
  await page.fill('input[name=price]', '158');
  await page.fill('input[name=fee]', '1');
  await page.getByText('交易前已超標').waitFor();
  await snap('trade-form');
  await saveTrade();
  await page.waitForURL('**/holdings?saved=added&t=VT');
  await page.getByText('已新增交易，現金流已計入。').waitFor();
  // The next step: VT's analyses, from the saved message.
  const next = await page.locator('.next-steps').innerText();
  check(next.includes('Look-through') && next.includes('Regression'), `next steps for a fund, got ${next}`);
});

await step('trade form: a new date brings its own rate, the newest within 10 days, until a rate is typed', async () => {
  await tradeForm();
  await page.fill('input[name=tradeDate]', '2026-10-20');
  await page.fill('input[name=ticker]', 'VT');
  const rate = () => page.inputValue('input[name=fxRate]');
  // The seed has rates for 2026-10-08 and 2026-10-20 only.
  await page.fill('input[name=tradeDate]', '2026-10-10');
  check((await rate()) === '32.3', `rate of 2026-10-08 for 2026-10-10, got ${await rate()}`);
  await page.fill('input[name=tradeDate]', '2026-09-01');
  check((await rate()) === '', `no rate within 10 days of 2026-09-01, got ${await rate()}`);
  check((await body()).includes('尚無這一天的匯率'), 'the hint says so');
  await page.fill('input[name=fxRate]', '32.55');
  await page.fill('input[name=tradeDate]', '2026-10-20');
  check((await rate()) === '32.55', 'a typed rate stays');
});

await step('a typo in the FX rate warns', async () => {
  await tradeForm();
  await page.fill('input[name=tradeDate]', '2026-10-20');
  await page.fill('input[name=ticker]', 'VT');
  await page.fill('input[name=fxRate]', '3.24');
  await page.locator('.alert-tile', { hasText: '匯率是否打錯' }).filter({ hasText: '2026-10-20 匯率 32.4' }).waitFor();
});

await step('a sell larger than the holding is refused, live and on the server', async () => {
  await tradeForm();
  await page.fill('input[name=ticker]', 'AAPL');
  await page.selectOption('select[name=side]', 'sell');
  await page.fill('input[name=qty]', '5');
  await page.fill('input[name=price]', '240');
  await page.getByText('超過持有數量').first().waitFor();
  await snap('shortfall');
  await saveTrade();
  await page.getByText('請檢查標示的欄位。').waitFor();
  check(page.url().endsWith('/holdings#add-trade'), 'stays on the form');
  check((await page.inputValue('input[name=qty]')) === '5' && (await page.inputValue('input[name=ticker]')) === 'AAPL', 'typed values survive the refusal');
});

let editedId;
await step('editing a trade records the change in its history', async () => {
  await page.goto(`${BASE}/holdings`);
  // The newest trade is listed first: the VT buy added above.
  await page.locator('#trades tbody tr').first().getByRole('link').click();
  await page.waitForURL(/\/holdings\/\d+$/);
  editedId = page.url().split('/').pop();
  await page.fill('input[name=qty]', '2');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=updated*');
  await page.goto(`${BASE}/holdings/${editedId}`);
  const text = await body();
  check(text.includes('Changed') && /Quantity\s*數量: 1 → 2/.test(text), 'history shows qty 1 → 2');
  await snap('edit-history');
});

await step('deleting a trade asks first, then removes it', async () => {
  await page.goto(`${BASE}/holdings/${editedId}`);
  await page.getByRole('button', { name: /Delete/ }).click();
  await page.waitForURL('**/holdings?saved=deleted');
  await page.getByText('已刪除交易').waitFor();
  expectedNotFound += 1;
  const missing = await page.goto(`${BASE}/holdings/${editedId}`);
  check(missing?.status() === 404, `deleted trade page is 404, got ${missing?.status()}`);
  check((await body()).includes('找不到這個頁面或資料'), 'bilingual not-found page');
});

await step('the edit history keeps the change and the deleted trade', async () => {
  await page.goto(`${BASE}/history`);
  const text = await body();
  check(/Deleted\s*刪除[\s\S]*買進 VT 2 單位，價格 158 USD/.test(text), 'deleted trade listed with what it held');
  check(text.includes('買進 VT 2 單位，價格 158 USD'), 'Chinese description');
  check(/Quantity\s*數量: 1 → 2/.test(text), 'the earlier quantity change');
  await snap('history');
});

await step('gold: grams × price per gram gives the value, and it joins the pool', async () => {
  await page.goto(`${BASE}/holdings`);
  await page.getByRole('link', { name: 'Enter a value' }).click();
  await page.waitForURL(/\/assets\/\d+$/);
  await page.getByLabel('Gold price per gram').fill('3000');
  check((await page.inputValue('input[name=lastValueTwd]')) === '15000', 'value 5 g × 3,000 = 15,000');
  await snap('gold');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=asset-updated');
  check((await body()).includes('NT$15,000'), 'gold valued at NT$15,000');
});

await step('a cash balance can be added in the windfall pool, outside R1 and R2', async () => {
  await page.goto(`${BASE}/assets/new`);
  await page.fill('input[name=name]', 'Money-market fund (demo)');
  await page.selectOption('select[name=productType]', 'cash_mmf');
  check((await page.inputValue('select[name=assetClassId]')) === 'strategic_cash', 'cash defaults to strategic cash');
  await page.fill('input[name=quantity]', '50000');
  await page.selectOption('select[name=pool]', 'windfall');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=asset-added');
  const text = await body();
  check(text.includes('Windfall pool') && text.includes('NT$50,000'), 'windfall NT$50,000');
});

/** A tile of the cash-flow book as one line. */
const bookFact = async (label) => (await page.locator('#cash-flows .fact', { hasText: label }).first().innerText()).replace(/\s+/g, ' ');
/** The stand-in's Data API with the secret key, as the nightly job writes. */
const asJob = (path, init = {}) => fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/${path}`, { ...init, headers: { apikey: SECRET_KEY, 'content-type': 'application/json', prefer: 'return=representation', ...(init.headers ?? {}) } });
/** A day in Taipei, so many days from today. */
const taipeiDay = (offset = 0) => new Date(Date.now() + 8 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

await step("cash flows: the book counts the seed's buys and sell by themselves, beside its dividend; a contribution is no longer typed in", async () => {
  await page.goto(`${BASE}/holdings`);
  const section = page.locator('#cash-flows');
  // Seven buys with their fees at their own rates add up to NT$59,079.50; the 00692 sale frees NT$1,818.16.
  const net = await bookFact('Net put in');
  check(net.includes('NT$57,261') && net.includes('買進 NT$59,080 − 賣出 NT$1,818'), `net put in from the trades, got ${net}`);
  // 0.62 USD of VT dividends at 32.20; its dividend is in dividend_events, so nothing is asked.
  const dividends = await bookFact('Dividends');
  check(dividends.includes('NT$20') && dividends.includes('1 筆') && !dividends.includes('待確認'), `the dividend, got ${dividends}`);
  check((await section.locator('#dividends-due').count()) === 0, 'no dividend to confirm');
  const rows = section.locator('table.book tbody tr');
  check((await rows.count()) === 9, `eight trades and one dividend, got ${await rows.count()}`);
  const first = (await rows.first().innerText()).replace(/\s+/g, ' ');
  check(first.includes('2026-10-15') && first.includes('Sell 賣出') && first.includes('00692') && first.includes('20 × 92 TWD') && first.includes('NT$1,818'), `the sale first, as the newest, got ${first}`);
  const last = (await rows.last().innerText()).replace(/\s+/g, ' ');
  check(last.includes('2026-05-07') && last.includes('Buy 買進') && last.includes('2 × 150 USD') && last.includes('NT$9,572'), `the first buy at its own rate with its fee, got ${last}`);
  await snap('cash-book');
  // One part at a time; a line opens what it was recorded as.
  await section.getByRole('link', { name: 'Dividends 股利' }).click();
  await page.waitForURL('**/holdings?flow=dividends**');
  check((await rows.count()) === 1 && (await rows.first().innerText()).includes('0.62 USD × 32.2'), 'the dividends alone');
  check((await section.getByRole('link', { name: 'Windfall 大額資金' }).count()) === 0, 'no windfall part before one arrives');
  await section.getByRole('link', { name: 'Trades 買賣' }).click();
  await page.waitForURL('**/holdings?flow=trades**');
  check((await rows.count()) === 8, 'the trades alone');
  await rows.first().getByRole('link').click();
  await page.waitForURL(/\/holdings\/\d+$/);
  check((await page.inputValue('input[name=ticker]')) === '00692', "a trade's line opens the trade");
  await page.goto(`${BASE}/cash-flows/new`);
  const types = await page.locator('select[name=type] option').evaluateAll((options) => options.map((option) => option.value));
  check(types.join() === 'windfall,dividend,withdrawal' && (await page.inputValue('select[name=type]')) === 'dividend', `what no trade tells, got ${types}`);
});

let flowId;
await step("cash flows: a USD dividend takes its security's currency and the date's rate; an edit is logged", async () => {
  await page.goto(`${BASE}/cash-flows/new`);
  await page.selectOption('select[name=type]', 'dividend');
  await page.fill('input[name=flowDate]', '2026-10-20');
  await page.fill('input[name=ticker]', 'VT');
  check((await page.inputValue('input[name=currency]')) === 'USD', 'currency from VT');
  check((await page.inputValue('input[name=fxRate]')) === '32.4', `rate of 2026-10-20, got ${await page.inputValue('input[name=fxRate]')}`);
  check((await page.inputValue('select[name=pool]')) === 'regular', 'the pool that holds VT');
  await page.fill('input[name=amount]', '0.55');
  await page.getByText('以 USD 計，約 NT$18').waitFor();
  await snap('cash-flow-form');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=flow-added**');
  await page.getByText('已新增現金流。').waitFor();
  const row = page.locator('#cash-flows tbody tr').first();
  check((await row.innerText()).includes('0.55 USD'), 'the dividend listed first, as the newest');
  await row.getByRole('link').click();
  await page.waitForURL(/\/cash-flows\/\d+$/);
  flowId = page.url().split('/').pop();
  await page.fill('input[name=amount]', '0.6');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=flow-updated**');
  await page.goto(`${BASE}/cash-flows/${flowId}`);
  check(/Amount\s*金額: 0\.55 → 0\.6/.test(await body()), 'history shows 0.55 → 0.6');
});

await step('cash flows: the windfall arriving always lands in the windfall pool, and an entry can be deleted', async () => {
  await page.goto(`${BASE}/cash-flows/new`);
  await page.selectOption('select[name=type]', 'windfall');
  check(await page.locator('select[name=pool]').isDisabled(), 'pool fixed');
  check((await page.inputValue('select[name=pool]')) === 'windfall', 'windfall pool');
  await page.fill('input[name=amount]', '1000000');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=flow-added**');
  const row = page.locator('#cash-flows tbody tr', { hasText: 'Windfall arrives' });
  check((await row.innerText()).includes('NT$1,000,000'), 'listed in TWD');
  // The windfall's own tiles and part of the book: nothing bought from it yet.
  check((await bookFact('Windfall arrived')).includes('NT$1,000,000'), 'the windfall arrived');
  const deployed = await bookFact('Windfall deployed');
  check(deployed.includes('NT$0') && deployed.includes('0%・等待 NT$1,000,000'), `none deployed yet, got ${deployed}`);
  check((await page.locator('#cash-flows').getByRole('link', { name: 'Windfall 大額資金' }).count()) === 1, 'the windfall part is offered');
  await row.getByRole('link').click();
  await page.waitForURL(/\/cash-flows\/\d+$/);
  await page.getByRole('button', { name: /Delete/ }).click();
  await page.waitForURL('**/holdings?saved=flow-deleted**');
  await page.getByText('已刪除現金流').waitFor();
  check((await page.locator('#cash-flows tbody tr', { hasText: 'Windfall arrives' }).count()) === 0, 'gone from the list');
});

await step('dividends: one paid is asked about with its amount worked out, recorded from its tile or skipped; one ahead waits; a reinvesting fund is not asked; the banner leads there and ✕ hides it', async () => {
  // As the nightly job saves them: 00692 paid today, BIL read off the closes (no payment date), BNDW paid weeks ago, 2330 still ahead.
  const saved = await asJob('dividend_events', {
    method: 'POST',
    body: JSON.stringify([
      { ticker: '00692', ex_date: taipeiDay(-20), pay_date: taipeiDay(0), amount: 1.92, currency: 'TWD', source: 'finmind' },
      { ticker: 'BIL', ex_date: taipeiDay(-9), pay_date: null, amount: 0.31, currency: 'USD', source: 'adjusted_close' },
      { ticker: 'BNDW', ex_date: taipeiDay(-30), pay_date: taipeiDay(-27), amount: 0.2, currency: 'USD', source: 'nasdaq' },
      { ticker: '2330', ex_date: taipeiDay(-3), pay_date: taipeiDay(18), amount: 7, currency: 'TWD', source: 'finmind' },
    ]),
  });
  check(saved.ok, `the dividends saved as the job would, got ${saved.status}`);
  const events = await saved.json();
  let recorded;
  try {
    await page.goto(`${BASE}/holdings`);
    const due = page.locator('#dividends-due .alert-tile');
    check((await due.count()) === 3, `three to confirm, got ${await due.count()}`);
    // 80 shares of 00692 were held before the ex-dividend date: 80 × 1.92 = NT$153.60.
    const tw = (await due.filter({ hasText: '00692' }).innerText()).replace(/\s+/g, ' ');
    check(tw.includes('≈ NT$154') && tw.includes(`發放 ${taipeiDay(0)}`) && tw.includes('股數 80') && tw.includes('每股 1.92 TWD') && !tw.includes('預扣'), `the Taiwan dividend, got ${tw}`);
    // 3 BIL × US$0.31, 30% withheld = US$0.65, NT$21 at 32.40; asked 7 days after the ex-dividend date.
    const us = (await due.filter({ hasText: 'BIL' }).innerText()).replace(/\s+/g, ' ');
    check(us.includes('≈ NT$21') && us.includes(`除息 ${taipeiDay(-9)}`) && us.includes('預扣 30%') && us.includes('每股 0.31 USD'), `the US dividend, got ${us}`);
    check((await bookFact('Dividends')).includes('待確認 3 筆'), 'the tile counts them');
    await page.locator('#dividends-upcoming summary').click();
    const ahead = (await page.locator('#dividends-upcoming').innerText()).replace(/\s+/g, ' ');
    check(ahead.includes('即將配息 1 筆') && ahead.includes('2330') && ahead.includes(taipeiDay(18)) && ahead.includes('NT$21'), `2330 is still ahead, got ${ahead}`);
    await snap('dividends-due');

    // On a phone the tiles and the banner fit the screen, and every answer is a fingertip tall.
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await page.goto(`${BASE}/holdings#dividends-due`);
      await due.first().waitFor();
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      const small = (selector) => page.evaluate((query) => [...document.querySelectorAll(query)].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 44).length, selector);
      check((await fits()) && (await small('#dividends-due .alert-actions a, #dividends-due .alert-actions button')) === 0, 'the tiles fit a phone');
      await snap('dividends-due-phone', page, false);
      await page.goto(`${BASE}/performance`);
      await page.locator('.guide-banner').first().waitFor();
      check((await fits()) && (await small('.guide-banner a, .guide-banner button')) === 0, 'the banner fits a phone');
      await snap('banner-phone', page, false);
      // On the dashboard the banner comes under the poster, not over it.
      await page.goto(`${BASE}/`);
      const under = page.locator('main .guide.in-page .guide-banner').first();
      await under.waitFor();
      const posterBox = await page.locator('#this-week').boundingBox();
      const underBox = await under.boundingBox();
      check(posterBox && underBox && underBox.y >= posterBox.y + posterBox.height && (await page.locator('.guide:not(.in-page)').count()) === 0, `the banner under the poster, got ${JSON.stringify(underBox)} under ${JSON.stringify(posterBox)}`);
      await snap('banner-dashboard-phone', page, false);
    } finally {
      await page.setViewportSize({ width: 1280, height: 900 });
    }

    // On another page the banner says so and leads here.
    await page.goto(`${BASE}/performance`);
    const banner = page.locator('.guide-banner').first();
    await banner.waitFor();
    check((await banner.innerText()).includes('3 筆配息待確認。'), `the banner counts them, got ${await banner.innerText()}`);
    await banner.getByRole('link', { name: /查看/ }).click();
    await page.waitForURL('**/holdings#dividends-due');
    check((await page.locator('.guide-banner', { hasText: '配息' }).count()) === 0, 'no dividend banner on the page that shows them');

    // A holding whose income is reinvested by itself is not asked about; set back, it is again.
    await page.locator('#dividend-settings summary').click();
    await page.getByRole('button', { name: /BNDW 不再詢問/ }).click();
    await page.waitForURL('**/holdings?saved=dividend-setting**');
    await page.getByText('已儲存配息詢問設定。').waitFor();
    check((await due.count()) === 2 && (await page.locator('#dividend-settings tr', { hasText: 'BNDW' }).innerText()).includes('自動再投入：不詢問'), 'BNDW no longer asked');
    await page.getByRole('button', { name: /BNDW 改為詢問/ }).click();
    await page.waitForURL('**/holdings?saved=dividend-setting**');
    await due.nth(2).waitFor();
    // Skipped: not asked again.
    await due.filter({ hasText: 'BNDW' }).getByRole('button', { name: /Skip/ }).click();
    await page.waitForURL('**/holdings?saved=dividend-skipped**');
    await page.getByText('已略過這筆配息，不再詢問。').waitFor();
    check((await due.count()) === 2 && (await due.filter({ hasText: 'BNDW' }).count()) === 0, 'BNDW skipped');

    // Recorded from its tile: the form comes filled in, and the amount is what the broker paid.
    await due.filter({ hasText: '00692' }).getByRole('link', { name: /Record/ }).click();
    await page.waitForURL('**/cash-flows/new?dividend=**');
    const field = (name) => page.inputValue(`[name=${name}]`);
    check((await field('type')) === 'dividend' && (await field('ticker')) === '00692' && (await field('amount')) === '153.6' && (await field('flowDate')) === taipeiDay(0) && (await field('pool')) === 'regular', `the form filled in, got ${await field('ticker')} ${await field('amount')} ${await field('flowDate')}`);
    check((await field('note')) === `${taipeiDay(-20)} 除息` && (await page.locator('#dividend-filled').innerText()).includes('80 股 × 1.92 TWD'), 'the note says what it was worked out from');
    await page.fill('input[name=amount]', '154');
    await page.click('main button[type=submit]');
    await page.waitForURL('**/holdings?saved=flow-added**');
    const row = page.locator('#cash-flows table.book tbody tr').first();
    check((await row.innerText()).replace(/\s+/g, ' ').includes('Dividend 股利 00692') && (await row.innerText()).includes('NT$154'), 'the dividend is in the book');
    check((await due.count()) === 1 && (await due.innerText()).includes('BIL'), 'answered: only BIL is left');
    await row.getByRole('link').click();
    await page.waitForURL(/\/cash-flows\/\d+$/);
    recorded = page.url().split('/').pop();

    // One left: the banner names it, with the form one tap away; ✕ puts it off on every device.
    await page.goto(`${BASE}/performance`);
    const one = page.locator('.guide-banner', { hasText: 'BIL' });
    await one.waitFor();
    check((await one.innerText()).includes('BIL 配息約 NT$21，要記一筆嗎？') && (await one.getByRole('link').getAttribute('href'))?.startsWith('/cash-flows/new?dividend='), `the banner asks, got ${await one.innerText()}`);
    check((await one.getByRole('button', { name: /略過/ }).count()) === 1, 'with a skip');
    await snap('banner', page, false);
    await one.getByRole('button', { name: /稍後再說/ }).click();
    await one.waitFor({ state: 'detached' });
    await page.reload();
    await page.getByRole('heading', { level: 1 }).waitFor();
    check((await page.locator('.guide-banner', { hasText: 'BIL' }).count()) === 0, 'still hidden after a reload');
    const bil = events.find((event) => event.ticker === 'BIL');
    const closed = await (await asJob(`banner_dismissals?select=key,until&key=eq.dividend:${bil.id}:regular`)).json();
    check(closed.length === 1 && closed[0].until === taipeiDay(7), `hidden for 7 days, got ${JSON.stringify(closed)}`);
    // The tile on the holdings page still asks: ✕ only puts the banner off.
    await page.goto(`${BASE}/holdings`);
    check((await due.count()) === 1, 'the tile stays');
  } finally {
    // The steps after this read the seed's dividends and returns: the demo is put back.
    if (recorded) check((await asJob(`cash_flows?id=eq.${recorded}`, { method: 'DELETE' })).ok, 'the recorded dividend removed');
    check((await asJob(`dividend_events?id=in.(${events.map((event) => event.id).join(',')})`, { method: 'DELETE' })).ok, 'the dividends removed');
    check((await asJob('banner_dismissals?key=like.dividend*', { method: 'DELETE' })).ok, 'the closed banner forgotten');
  }
});

await step('adding a security leads to a new trade in it', async () => {
  await page.goto(`${BASE}/securities/new?ticker=msft`);
  check((await page.inputValue('input[name=ticker]')) === 'MSFT', 'ticker prefilled upper-case');
  await page.fill('input[name=name]', 'Microsoft Corp.');
  check((await page.inputValue('select[name=assetClassId]')) === 'us_stocks', 'US stock → US stocks class, from AAPL');
  await snap('add-security');
  await page.click('main button[type=submit]');
  await page.waitForURL(/\/holdings\?ticker=MSFT/);
  check((await page.inputValue('input[name=ticker]')) === 'MSFT', 'the trade form opens in MSFT');
  check((await page.inputValue('input[name=currency]')) === 'USD', 'currency carried over');
  check((await page.inputValue('input[name=fxRate]')) === '32.4', 'rate carried over');
});

await step('securities: an edit is logged; one in use cannot be deleted, an unused one can', async () => {
  await page.goto(`${BASE}/securities`);
  await page.waitForURL(/\/holdings#securities$/);
  check(((await page.locator('#securities').textContent()) ?? '').includes('Microsoft Corp.'), 'MSFT listed in the folded securities on the holdings page');
  await page.goto(`${BASE}/securities/MSFT`);
  check(await page.locator('input[name=ticker]').getAttribute('readonly') !== null, 'ticker fixed');
  await page.selectOption('select[name=productType]', 'equity_etf');
  await page.getByText('這會改變這檔證券所有交易的歸類').waitFor();
  await page.selectOption('select[name=productType]', 'stock');
  await page.fill('input[name=name]', 'Microsoft Corporation');
  await page.click('main button[type=submit]');
  await page.waitForURL(/\/holdings\?securities=updated/);
  await page.locator('#securities').getByText('已更新證券。').waitFor();
  await page.goto(`${BASE}/securities/MSFT`);
  check(/Name\s*名稱: Microsoft Corp\. → Microsoft Corporation/.test(await body()), 'name change in its history');
  await snap('security-edit');
  await page.getByRole('button', { name: /Delete/ }).click();
  await page.waitForURL(/\/holdings\?securities=deleted/);
  await page.goto(`${BASE}/securities/VT`);
  await page.getByRole('button', { name: /Delete/ }).click();
  await page.getByText('仍在使用中').waitFor();
  check((await body()).includes('仍在使用中'), 'Chinese refusal');
});

await step('splits: a split restates the shares bought before it, so R1 sees twice the AAPL; deleting it puts R1 back and the edit history keeps it (N5)', async () => {
  const r1 = async () => {
    await page.goto(`${BASE}/holdings`);
    return alertTile('AAPL · 個股上限');
  };
  const share = (line) => Number(/AAPL\D*?([\d.]+)%/.exec(line)?.[1]);
  const before = await r1();
  check(share(before) > 5, `R1 AAPL over its cap first, got ${before}`);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  await page.goto(`${BASE}/securities/AAPL`);
  await page.fill('input[name=exDate]', today);
  await page.fill('input[name=newShares]', '2');
  await page.getByRole('button', { name: /Add split/ }).click();
  await page.waitForURL('**/securities/AAPL?saved=split#splits');
  check((await body()).includes('each share became 2'), 'split listed');
  await snap('split');
  // Every demo AAPL share was bought before today, so twice the shares at the same close.
  const doubled = share(await r1());
  // Twice the value v of a pool P: 2v ÷ (P + v), from the share before the split.
  const expected = (2 * share(before)) / (100 + share(before));
  check(Math.abs(doubled / 100 - expected) < 0.002, `R1 AAPL with twice the shares ≈ ${(expected * 100).toFixed(1)}%, got ${doubled}%`);
  await page.goto(`${BASE}/securities/AAPL`);
  await page.locator('#splits').getByRole('button', { name: /Delete/ }).click();
  await page.waitForURL('**/securities/AAPL?saved=split-deleted#splits');
  check((await r1()) === before, `R1 AAPL back where it was, got ${await alertTile('AAPL · 個股上限')}`);
  await page.goto(`${BASE}/history`);
  check((await body()).includes(`AAPL 自 ${today} 起分割 ×2`), 'the deleted split stays in the edit history');
});

await step('CSV import: Big5 statement, title lines, guessed columns, every row explained', async () => {
  await page.goto(`${BASE}/import`);
  await page.getByLabel('Broker name').fill('國泰複委託（示範）');
  await page.setInputFiles('input[type=file]', CSV);
  await page.getByText('Read as Big5').waitFor();
  check((await page.locator('input[type=number]').inputValue()) === '3', 'header row 3');
  // No rate column and none typed: each row takes the rate of its trade date, here the newest within 10 days.
  // The 股利 row becomes a dividend cash flow; the totals row is skipped.
  await page.getByText('新交易 2 筆 · 新股利 1 筆 · 已存在 0 筆 · 未知代號 1 筆 · 略過 1 列').waitFor();
  const text = await body();
  check(text.includes('不是交易列'), 'totals row explained');
  const dividend = await page.locator('tr', { hasText: 'Dividend' }).first().innerText();
  check(dividend.includes('1.24 USD') && dividend.includes('32.3'), `dividend row with its amount and rate, got ${dividend}`);
  check((await page.getByText('2026-10-08', { exact: true }).count()) === 3, "both trades and the dividend show their rate's date");
  await snap('import-preview');
  await docShot('import-preview', page.locator('[aria-live="polite"]').last());
});

await step('CSV import: an unknown ticker is added in a new tab, then "Check again"', async () => {
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Add NVDA' }).click()]);
  await tab.waitForLoadState();
  await tab.fill('input[name=name]', 'NVIDIA Corp.');
  await tab.click('main button[type=submit]');
  await tab.getByText('已新增 NVDA。').waitFor();
  await snap('security-added-tab', tab, false);
  await tab.close();
  await page.getByRole('button', { name: /Check again/ }).click();
  await page.getByText('新交易 3 筆 · 新股利 1 筆 · 已存在 0 筆 · 未知代號 0 筆 · 略過 1 列').waitFor();
  await page.getByRole('button', { name: /匯入 3 筆交易與 1 筆股利/ }).click();
  await page.waitForURL('**/holdings?saved=imported**');
  await page.getByText('已匯入 3 筆交易與 1 筆股利，略過檔案中的 1 列。').waitFor();
  check((await body()).includes('CSV import'), 'imported trades marked as CSV');
  check((await page.locator('#cash-flows tr', { hasText: '2026-10-18' }).innerText()).includes('1.24 USD'), 'the dividend is a cash flow');
  await snap('after-import');
});

await step('CSV import again: the broker mapping is remembered and nothing is imported twice', async () => {
  await page.goto(`${BASE}/import`);
  check((await page.locator('select').first().inputValue()) === '國泰複委託（示範）', 'saved broker selected');
  await page.setInputFiles('input[type=file]', CSV);
  await page.getByText('新交易 0 筆 · 新股利 0 筆 · 已存在 4 筆').waitFor();
  check(await page.getByRole('button', { name: /Import 0 trades/ }).isDisabled(), 'import disabled');
  // A saved row can still be imported again on purpose, at its trade date's rate.
  await page.getByLabel('Import anyway').first().check();
  await page.getByRole('button', { name: /Import 1 trade 匯入/ }).waitFor();
});

await step('performance: TWR against the SAA benchmark, XIRR, monthly FX split and per-holding split', async () => {
  await page.goto(`${BASE}/performance`);
  await page.getByRole('heading', { level: 1, name: '績效' }).waitFor();
  // ECharts draws both charts as SVG once the page is in the browser.
  await page.locator('.chart svg').nth(1).waitFor();
  const text = await body();
  // The seed's first trade is the VT buy of 2026-05-07; its demo closes run from that day.
  check(text.includes('2026-05-07（第一筆買進） →'), 'measured from the first demo purchase');
  // A tile reads: the label in English and Chinese on one line, then the figure.
  const tile = (label) => new RegExp(`${label}[^\\n]*\\n\\s*[+−]?\\d+\\.\\d%`).test(text);
  check(tile('Time-weighted return \\(TWR\\)'), 'TWR tile');
  check(tile('SAA benchmark') && text.includes('組合減基準'), 'benchmark tile with the difference');
  check(tile('Money-weighted return \\(XIRR\\)'), 'XIRR tile');
  check(text.includes('Since the start') && text.includes('Returns by period'), 'period table');
  check(text.includes('時間加權報酬') && text.includes('資金加權報酬') && text.includes('匯率與交叉項'), 'Chinese labels');
  await snap('performance');
  // The README image: the headline figures and the whole cumulative chart.
  await page.setViewportSize({ width: 1280, height: 1360 });
  await docShot('performance', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Hovering the line shows every series at that date; the table views hold the same values.
  const chart = page.locator('.chart').first();
  const box = await chart.boundingBox();
  check(box !== null, 'chart has a size');
  // hover scrolls the chart into view before moving the pointer over it.
  await chart.hover({ position: { x: Math.round(box.width * 0.6), y: Math.round(box.height * 0.5) } });
  const tip = page.locator('.chart-tip').first();
  await tip.waitFor();
  const tipText = await tip.innerText();
  check(tipText.includes('組合（時間加權）') && tipText.includes('SAA 基準'), `tooltip lists both lines, got ${tipText}`);
  await snap('performance-tooltip', page, false);
  for (const summary of await page.getByText('Show as a table').all()) await summary.click();
  const tables = await body();
  check(tables.includes('2026-05') && tables.includes('2026-09'), 'monthly table from May to September');
  await snap('performance-tables');
});

await step("performance by holding: each holding's part adds up to the TWR, and the FX split per foreign holding", async () => {
  await page.goto(`${BASE}/performance`);
  const twr = /Time-weighted return \(TWR\)[^+−]*([+−]\d+\.\d)%/.exec((await body()).replace(/\s+/g, ' '))?.[1];
  await page.getByRole('group', { name: /View/ }).getByRole('link', { name: /By holding/ }).click();
  await page.waitForURL(/view=each/);
  const rows = (await page.locator('#contributions .rank-row:not(.rank-head)').allInnerTexts()).map((row) => row.replace(/\s+/g, ' '));
  check(rows.length >= 8 && rows.some((row) => row.startsWith('VT ')) && rows.some((row) => /NT\$/.test(row)), `a bar per holding with its TWD gain, got ${rows.join(' | ')}`);
  const points = (row) => Number((/([+−]\d+\.\d\d)/.exec(row)?.[1] ?? 'x').replace('−', '-'));
  const total = points(rows[rows.length - 1]);
  const sum = rows.slice(0, -1).reduce((all, row) => all + points(row), 0);
  check(rows[rows.length - 1].startsWith('Total 合計') && Math.abs(sum - total) < 0.06, `the parts add up to the total: ${sum.toFixed(2)} against ${total}`);
  check(twr !== undefined && Math.abs(total - Number(twr.replace('−', '-'))) < 0.06, `the total is the TWR: ${total} against ${twr}`);
  const splits = await page.locator('section', { hasText: 'FX split per foreign holding' }).innerText();
  for (const ticker of ['VT', 'BNDW', 'GLDM', 'BIL']) check(splits.includes(ticker), `FX split lists ${ticker}`);
  // AAPL was sold by the CSV import; 2330 and 00692 trade in TWD.
  check(!/\b(AAPL|2330|00692)\b/.test(splits), 'sold-out and TWD holdings are not split');
  check((await body()).includes('匯率拆解') && (await body()).includes('各持股的貢獻'), 'Chinese labels');
  await snap('performance-by-holding');
});

await step('performance: the windfall pool alone, year to date, and dark mode', async () => {
  // The e2e added a windfall cash balance today: a value, but no return until the next close.
  await page.goto(`${BASE}/performance?scope=windfall`);
  check((await body()).includes('大額資金池的持有今天才加入'), 'windfall pool new today');
  await page.goto(`${BASE}/performance?range=ytd&scope=regular`);
  await page.locator('.chart svg').nth(1).waitFor();
  check((await page.locator('.choice-menu summary').allInnerTexts()).join(' ').includes('今年以來'), 'year to date selected, named on its menu');
  await chooseTheme('dark');
  await page.goto(`${BASE}/performance`);
  await page.locator('.chart svg').nth(1).waitFor();
  await snap('performance-dark');
  await chooseTheme('light');
});

await step('allocation: drift from the targets coloured by the 5/25 rule, satellite left to R2', async () => {
  await page.goto(`${BASE}/allocation`);
  await page.getByRole('heading', { level: 1, name: '資產配置' }).waitFor();
  // Each class as a bar against its target and band; the table is folded under them.
  const bar = async (name) => (await page.locator('.band-row', { hasText: name }).innerText()).replace(/\s+/g, ' ');
  check((await page.locator('.band-row').count()) === 8, 'a bar per asset class');
  check(/多 NT\$[\d,]+/.test(await bar('Strategic cash')) && (await page.locator('.band-row', { hasText: 'Strategic cash' }).locator('.fill.rebalance').count()) === 1, `strategic cash over its band, in TWD, got ${await bar('Strategic cash')}`);
  check(/Core 核心 \d+\.\d%/.test((await page.locator('.band-group').first().innerText()).replace(/\s+/g, ' ')) && (await page.locator('.band-group').nth(1).innerText()).includes('上限 25%'), 'the core and satellite totals, with R2\'s trigger');
  await page.locator('section', { hasText: '與目標權重的偏離' }).getByText('Show as a table').click();
  const rows = page.locator('table').first().locator('tbody tr');
  check((await rows.count()) === 8, `eight asset classes, got ${await rows.count()}`);
  const row = (name) => page.locator('table').first().locator('tbody tr', { hasText: name }).innerText();
  // Demo: savings and BIL, and the gold bar with GLDM, sit far above the 8% and 10% targets.
  check((await row('Strategic cash')).includes('Rebalance'), `strategic cash red, got ${await row('Strategic cash')}`);
  check((await row('Real assets')).includes('Rebalance'), 'real assets red');
  check((await row('US stocks')).includes('Left to R2'), 'satellite classes left to R2');
  check((await page.locator('tfoot').first().innerText()).includes('Satellite sleeve (R2)'), 'satellite sleeve row');
  check((await body()).includes('需再平衡') && (await body()).includes('與目標權重的偏離'), 'Chinese labels');
  await snap('allocation');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('allocation', page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

await step('allocation donuts: three lenses, the 80/20 target ring, a slice lists its holdings', async () => {
  await page.goto(`${BASE}/allocation`);
  const donut = page.locator('.chart-donut svg');
  await donut.waitFor();
  const slices = page.locator('table.slices');
  check((await slices.innerText()).includes('Gold (ETF and physical)'), 'product lens: gold slice');
  await page.getByRole('button', { name: /Gold \(ETF and physical\)/ }).click();
  const listed = await page.locator('.slice-holdings').innerText();
  check(listed.includes('GLDM') && listed.includes('Gold bar (demo)'), `gold slice lists GLDM and the gold bar, got ${listed}`);
  await page.getByRole('tab', { name: /Listing country/ }).click();
  check((await slices.innerText()).includes('Not listed'), 'country lens: not listed');
  await page.getByRole('tab', { name: /Active vs passive/ }).click();
  const sleeve = await slices.innerText();
  check(sleeve.includes('Passive core') && sleeve.includes('80.0%') && sleeve.includes('20.0%'), `sleeve lens with targets, got ${sleeve}`);
  check((await body()).includes('內圈為 SAA 目標'), 'target ring explained');
  await snap('allocation-donut');
  await page.goto(`${BASE}/allocation?scope=windfall`);
  await page.locator('.chart-donut svg').waitFor();
  check(!(await body()).includes('內圈'), 'no target ring for the windfall pool');
});

await step('targets: must add up to 100%, are saved together and logged', async () => {
  await page.goto(`${BASE}/allocation/targets`);
  await page.fill('input[name=target_us_global_equity]', '27');
  check((await body()).includes('目標合計為 99%'), 'live total check');
  await page.fill('input[name=target_tw_market_cap]', '13');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/allocation?saved=targets');
  check(/／ 13%/.test(await page.locator('.band-row', { hasText: 'Taiwan market-cap' }).innerText()), 'new Taiwan target shown');
  await page.goto(`${BASE}/allocation/targets`);
  const log = (await page.locator('section', { hasText: 'Edit history' }).textContent()) ?? '';
  check(/Changed[\s\S]*US \/ global equity[\s\S]*Target\s*目標: 0\.28 → 0\.27/.test(log), 'edit history shows 0.28 → 0.27');
  await snap('targets');
  // Back to the Investment Principles, for the steps that follow.
  await page.fill('input[name=target_us_global_equity]', '28');
  await page.fill('input[name=target_tw_market_cap]', '12');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/allocation?saved=targets');
});

await step('capital market assumptions: a source is required, then they show with the date reviewed', async () => {
  await page.goto(`${BASE}/allocation/assumptions`);
  await page.fill('input[name=return_us_global_equity]', '6.5');
  await page.fill('input[name=volatility_us_global_equity]', '16');
  await page.click('main button[type=submit]');
  await page.getByText('請註明假設的來源。').waitFor();
  const demo = { us_global_equity: ['6.5', '16'], tw_market_cap: ['6', '20'], global_bonds: ['3.5', '6'], real_assets: ['4', '15'], strategic_cash: ['1.5', '1'] };
  for (const [id, [expected, volatility]] of Object.entries(demo)) {
    await page.fill(`input[name=return_${id}]`, expected);
    await page.fill(`input[name=volatility_${id}]`, volatility);
    await page.fill(`input[name=source_${id}]`, 'Demo values, not advice 示範數值');
  }
  await page.click('main button[type=submit]');
  await page.waitForURL('**/allocation?saved=assumptions');
  // The table folds under one row (Ink design): open it first.
  await page.locator('details.assume-fold > summary').click();
  const card = await page.locator('section').filter({ has: page.getByRole('heading', { name: /^Capital market assumptions/ }) }).innerText();
  // What is folded behind ⓘ is read from the page's text rather than what is drawn.
  const folded = (await page.locator('section').filter({ has: page.getByRole('heading', { name: /^Capital market assumptions/ }) }).textContent()) ?? '';
  check(card.includes('6.5%') && card.includes('16.0%') && folded.includes('最後檢視日期'), `assumptions shown, got ${card}`);
  // The satellite classes have targets but no assumptions yet.
  check(folded.includes('預期報酬：每個類別都設定假設後顯示'), 'no target-mix return yet');
});

/** The auto-scored estimates (F6) the stand-in holds, by class id; a class held but not scorable yet has no figures. */
async function savedEstimates() {
  const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/cma_estimates?select=class_id,expected_return,volatility,months,detail`, { headers: { apikey: SECRET_KEY } });
  const figure = (value) => (value === null ? null : Number(value));
  return Object.fromEntries((await res.json()).map((row) => [row.class_id, { ...row, expected_return: figure(row.expected_return), volatility: figure(row.volatility) }]));
}

const pctText = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;
/** The capital market assumptions card on the allocation page. */
const assumptionsCard = async () => {
  // The table folds under one row (Ink design): open it if it is closed.
  const fold = page.locator('details.assume-fold');
  if ((await fold.count()) > 0 && !(await fold.evaluate((details) => details.open))) await fold.locator('summary').click();
  return page.locator('section').filter({ has: page.getByRole('heading', { name: /^Capital market assumptions/ }) }).innerText();
};
const autoCount = (text) => (text.match(/自動評分/g) ?? []).length;

await step('auto-scored assumptions: Taiwan stocks scored from 2330 by CAPM on your own core assumption, US stocks waiting on NVDA\'s history; yours wins once typed; the settings logged (F6)', async () => {
  // Saving the core assumptions above scored the satellite classes. 2330 holds over three years of
  // demo closes and a β against both indices; NVDA (US stocks, AAPL sold by the CSV import) has no
  // closes before tonight's job; nothing is held in tactical themes.
  const saved = await savedEstimates();
  check(saved.tw_stocks?.expected_return !== null && !saved.tactical_themes, `Taiwan stocks scored, tactical themes not held, got ${Object.keys(saved).join(', ')}`);
  check(saved.us_stocks?.expected_return === null && saved.us_stocks.detail.left.some((line) => line.ticker === 'NVDA' && line.reason === 'history'), `US stocks held, NVDA left out for its history, got ${JSON.stringify(saved.us_stocks)}`);
  const { detail } = saved.tw_stocks;
  const [line] = detail.lines;
  check(detail.lines.length === 1 && line.ticker === '2330' && line.weight === 1, 'Taiwan stocks scored from 2330 alone');
  // E = R_f + β × P on the market of the index that explains 2330 best, P from your own assumption
  // for that market's class (US / global equity 6.5%, Taiwan market-cap 6%) less its 10-year yield.
  const market = detail.markets.find((entry) => entry.market === line.market);
  const own = { US: 0.065, TW: 0.06 }[line.market];
  check(market?.source === 'cma' && Math.abs(market.premium - (own - market.risk_free)) < 1e-9, `the premium from your assumption, got ${JSON.stringify(market)}`);
  check(Math.abs(line.expected_return - (market.risk_free + line.beta * market.premium)) < 1e-9 && Math.abs(saved.tw_stocks.expected_return - line.expected_return) < 1e-9, '2330: CAPM');
  check(saved.tw_stocks.months >= 36 && line.volatility > 0 && Math.abs(saved.tw_stocks.volatility - line.volatility) < 1e-9, '2330: three years of monthly returns or more; alone, its volatility is the class’s');
  await page.goto(`${BASE}/allocation/assumptions`);
  const auto = page.locator('#auto');
  await auto.waitFor();
  const text = await auto.innerText();
  check(text.includes('依持股自動評分') && text.includes(pctText(saved.tw_stocks.expected_return)) && text.includes('持股尚無法評分') && text.includes('無可評分的持股'), `a tile per satellite class, got ${text}`);
  check(/NVDA[\s\S]*歷史不足/.test(text), 'NVDA left out, as a tile');
  check((await page.getAttribute('input[name=return_tw_stocks]', 'placeholder')) === `自動 ${Number((saved.tw_stocks.expected_return * 100).toFixed(2))}`, 'the score as the blank field’s placeholder');
  check((await page.getAttribute('input[name=return_us_stocks]', 'placeholder')) === null, 'no placeholder without a score');
  await auto.getByText('評分明細').click();
  check(/2330\s+(SPX|TAIEX)\s+[\d.−-]+\s+[\d.]+/.test(await auto.innerText()), 'the detail: 2330’s index, β and R²');
  await snap('assumptions-auto', auto);
  await page.goto(`${BASE}/allocation`);
  check(autoCount(await assumptionsCard()) === 1, `the card marks the scored class, got ${await assumptionsCard()}`);
  // Yours wins: typed, Taiwan stocks read 8%; cleared, the score is back.
  await page.goto(`${BASE}/allocation/assumptions`);
  await page.fill('input[name=return_tw_stocks]', '8');
  await page.fill('input[name=volatility_tw_stocks]', '30');
  await page.fill('input[name=source_tw_stocks]', 'Demo, typed 示範');
  await page.click('main form.form button[type=submit] >> nth=0');
  await page.waitForURL('**/allocation?saved=assumptions');
  const typed = await assumptionsCard();
  check(typed.includes('8.0%') && autoCount(typed) === 0, `your 8% replaces the score, got ${typed}`);
  await page.goto(`${BASE}/allocation/assumptions`);
  check((await page.locator('#auto').innerText()).includes('採用你的假設'), 'the tile says yours is used');
  for (const field of ['return', 'volatility', 'source']) await page.fill(`input[name=${field}_tw_stocks]`, '');
  await page.click('main form.form button[type=submit] >> nth=0');
  await page.waitForURL('**/allocation?saved=assumptions');
  check(autoCount(await assumptionsCard()) === 1, 'cleared, the score is back');
  // The settings: F11's ERP as the premium, saved and logged, then back to your own assumptions.
  await page.goto(`${BASE}/allocation/assumptions`);
  await page.locator('#auto details', { hasText: '設定' }).last().locator('summary').click();
  await page.check('input[name=premium][value=erp]');
  await page.click('#auto button:has-text("Save")');
  await page.waitForURL('**/allocation/assumptions?saved=auto**');
  check((await savedEstimates()).tw_stocks?.detail.markets.every((entry) => entry.source === 'erp'), 'scored again on F11’s ERP');
  check(/premium: cma → erp/.test((await page.locator('section', { hasText: 'Edit history' }).last().textContent()) ?? ''), 'the setting in the edit history');
  await page.locator('#auto details', { hasText: '設定' }).last().locator('summary').click();
  await page.check('input[name=premium][value=cma]');
  await page.click('#auto button:has-text("Save")');
  await page.waitForURL('**/allocation/assumptions?saved=auto**');
  await page.click('#auto button:has-text("Score now")');
  await page.waitForURL('**/allocation/assumptions?saved=scored**');
  check((await savedEstimates()).tw_stocks?.detail.markets.every((entry) => entry.source === 'cma'), 'back on your own assumptions');
});

/** The VaR figure the card shows, in NT$, and its share of the portfolio in %. */
async function varFigure(card) {
  const value = Number((await card.locator('.var-value').innerText()).replace(/[^\d]/g, ''));
  const share = Number(/（投資組合的 ([\d.]+)%）/.exec(await card.innerText())?.[1]);
  return { value, share };
}

await step('risk card on the dashboard: the 95% 1-week VaR in NT$ and % of the portfolio, the 1-in-20 line, the 1-month toggle', async () => {
  await page.goto(`${BASE}/`);
  const card = page.locator('#value-at-risk');
  await card.waitFor();
  const text = await card.innerText();
  check(text.includes('95% 1-week VaR') && text.includes('95% 一週風險值'), 'bilingual label');
  check(text.includes('每 20 週約有 1 週，損失可能超過此金額。'), 'the 1-in-20 line');
  // The seed's three years of weekly demo closes give the proxies their covariance.
  const week = await varFigure(card);
  check(week.value > 0 && week.share > 0.2 && week.share < 6, `a plausible weekly VaR, got NT$${week.value} (${week.share}%)`);
  const folded = (await card.textContent()) ?? '';
  check(folded.includes('週報酬期間') && folded.includes('兩個資金池'), 'the window and the value it is a share of, behind ⓘ');
  // No NAV snapshot carries a VaR until the nightly job runs.
  check(text.includes('近 52 週走勢將每夜累積'), 'no saved line yet');
  await card.getByRole('button', { name: /1 month/ }).click();
  // The figure's label; the formula folded under the card names the 1-month VaR too.
  await card.getByText('95% 1-month VaR').first().waitFor();
  const month = await varFigure(card);
  check(Math.abs(month.value - week.value * Math.sqrt(4.33)) <= 2, `1 month = 1 week × √4.33: ${month.value} vs ${week.value}`);
  check((await card.innerText()).includes('每 20 個月約有 1 個月'), 'the month line');
  await snap('dashboard-risk', card, false);
});

/** The old Value at Risk page lands on the dashboard's card; its details are folded under the figure. */
async function openRiskDetails() {
  await page.goto(`${BASE}/risk`);
  await page.waitForURL(`${BASE}/#value-at-risk`);
  await page.locator('#risk-details > summary').click();
  await page.locator('.chart-histogram svg').waitFor();
}

await step('risk details on the dashboard: the histogram with its cutoff, the weeks beyond it, what the VaR is made of, the formula', async () => {
  await openRiskDetails();
  const text = await body();
  check(text.includes('風險值在過去 156 週報酬中的位置'), 'three years of weekly returns');
  check(/Weeks beyond the VaR[\s\S]*?\d+ \/ 156[\s\S]*?預期約 [\d.]+/.test(text), `the weeks beyond the VaR are counted, got ${text.slice(0, 800)}`);
  const inputs = await page.locator('.risk-part', { hasText: '風險值的組成' }).innerText();
  // Each holding by its class proxy: 00692 and 2330 by 0050, NVDA by VOO; gold by GLDM; TWD balances add no risk.
  check(/0050\s+(00692, 2330|2330, 00692)/.test(inputs), `0050 measures 00692 and 2330, got ${inputs}`);
  check(/VOO\s+NVDA/.test(inputs) && /GLDM\s+(GLDM, Gold bar|Gold bar \(demo\)[^,\n]*, GLDM)/.test(inputs), 'NVDA by VOO, the gold bar with GLDM');
  check(/TWD balances[\s\S]*Money-market fund \(demo\)[\s\S]*High-yield savings/.test(inputs), 'both TWD balances, windfall included, without risk');
  const figure = await varFigure(page.locator('#value-at-risk'));
  const formula = (await page.locator('#formula').textContent()) ?? '';
  check(formula.includes(`× √1 × NT$`) && formula.includes(`= NT$${figure.value.toLocaleString('en-US')}。`), 'the formula, behind ⓘ, ends at the figure shown');
  check(text.includes('風險值的組成') && text.includes('公式與今天的數值'), 'Chinese labels');
  await snap('risk');
  // The README image, from the seed's invented history; a run with the nightly job replaces it with one that has the 52-week line.
  await docShot('risk', page.locator('#value-at-risk'));
  // Hovering a bar names its range and how many weeks fell in it.
  const chart = page.locator('.chart-histogram');
  const box = await chart.boundingBox();
  check(box !== null, 'histogram has a size');
  // Just above the axis in the middle, where the bins around 0% stand tallest.
  await chart.hover({ position: { x: Math.round(box.width * 0.55), y: Math.round(box.height * 0.85) } });
  await page.locator('.chart-tip').first().waitFor();
  check(/週/.test(await page.locator('.chart-tip').first().innerText()), 'bar tooltip');
  for (const summary of await page.getByText('Show as a table').all()) await summary.click();
  await page.getByText('代理 ETF 週報酬的相關係數').click();
  check(/beyond the VaR/.test(await body()), 'the table marks the bins beyond the VaR');
  await chooseTheme('dark');
  await openRiskDetails();
  await snap('risk-dark');
  await chooseTheme('light');
});

/** The figure a stat tile on the calculator shows, in NT$. */
async function statValue(label, scope = page) {
  const stat = scope.locator('.stat').filter({ hasText: label }).first();
  return Number((await stat.locator('.value').innerText()).replace(/[^\d−-]/g, '').replace('−', '-'));
}

await step('calculator: the target mix and the DCA amount to start from; the PRD case live; the start month fills in PV', async () => {
  await page.goto(`${BASE}/plan`);
  await page.getByRole('heading', { level: 1, name: '複利計算機' }).waitFor();
  await page.locator('.chart svg').first().waitFor();
  // The assumptions entered above cover the five core classes, and the score Taiwan stocks:
  // (0.28·6.5 + 0.12·6 + 0.22·3.5 + 0.10·4 + 0.08·1.5 + 0.05·E_TW) ÷ 0.85.
  const scores = await savedEstimates();
  const mix = (0.0383 + 0.05 * scores.tw_stocks.expected_return) / 0.85;
  check((await page.inputValue('input[name=expectedReturn]')) === String(Number((mix * 100).toFixed(2))), `the target mix return over the core and the scored satellite, ${pctText(mix, 2)}`);
  check((await body()).includes(`目標配置：${pctText(mix, 2)}（85% 的目標有假設）`), 'the mix says what it covers');
  check((await page.inputValue('input[name=pmt]')) === '10000', 'dca.amount_twd as the monthly contribution');
  check(/^\d{4}-\d{2}$/.test(await page.inputValue('input[name=start]')) && Number(await page.inputValue('input[name=pv]')) > 0, 'next month, from today’s regular pool');
  check((await body()).includes('在上方儲存計畫後'), 'no plan saved yet');
  // Before the first demo trade the pool held nothing; at the end of June it held May's and June's buys.
  await page.fill('input[name=start]', '2026-05');
  check((await page.inputValue('input[name=pv]')) === '0', 'PV at the end of April is 0');
  await page.fill('input[name=start]', '2026-07');
  const june = Number(await page.inputValue('input[name=pv]'));
  check(june > 15_000 && june < 25_000 && (await body()).includes('一般資金池 2026-06-30'), `PV at the end of June, got ${june}`);
  // PRD Section 11: PV 0, PMT NT$10,000, 6% a year compounded monthly, 30 years, no step-up ≈ NT$10,045,000.
  await page.fill('input[name=start]', '2026-05');
  await page.fill('input[name=pv]', '0');
  await page.fill('input[name=stepUp]', '0');
  await page.fill('input[name=expectedReturn]', '6');
  await page.fill('input[name=inflation]', '2');
  await page.fill('input[name=years]', '30');
  check((await statValue('Value after 30 years')) === 10_045_150, `the acceptance value, got ${await statValue('Value after 30 years')}`);
  check((await statValue('Put in')) === 3_600_000 && (await statValue('Growth')) === 6_445_150, 'put in and growth');
  // In today's money at 2%: 10,045,150 ÷ 1.02^30.
  check(Math.abs((await statValue("Value in today's money")) - 10_045_150.42 / 1.02 ** 30) <= 1, 'the real value');
  check((await body()).includes('3.92%') && (await body()).includes('實質年報酬'), 'real return (1.06 ÷ 1.02 − 1), bilingual');
  await page.fill('input[name=stepUp]', '3');
  check((await statValue('Value after 30 years')) > 10_045_150 && (await body()).includes('每年調升 3.00%'), 'a step-up raises the value');
  check(Math.abs((await statValue('Last monthly contribution')) - 10_000 * 1.03 ** (359 / 12)) <= 1, 'the last contribution after 29 years and 11 months of step-ups');
  await page.fill('input[name=years]', '0');
  await page.getByText('請輸入 1 到 60 之間的整數年數。').waitFor();
  check((await body()).includes('請修正標示的欄位，才能顯示預測。'), 'no projection from a bad field');
  await page.fill('input[name=years]', '30');
  await page.fill('input[name=stepUp]', '0');
  // Hovering a bar names its year and the four figures.
  const chart = page.locator('.chart').first();
  const box = await chart.boundingBox();
  check(box !== null, 'chart has a size');
  await chart.hover({ position: { x: Math.round(box.width * 0.97), y: Math.round(box.height * 0.5) } });
  await page.locator('.chart-tip').first().waitFor();
  const tip = await page.locator('.chart-tip').first().innerText();
  check(tip.includes('第 30 年') && tip.includes('NT$10,045,150') && tip.includes('換算今天的幣值'), `year tooltip, got ${tip}`);
  await page.getByText('Show as a table').first().click();
  check(/30\s+2056-04\s+NT\$10,045,150\s+NT\$3,600,000/.test(await body()), 'the year table');
  await snap('calculator');
});

await step('calculator: saving the plan compares the regular pool with it at each month end, the gap split', async () => {
  await page.click('main button[type=submit]');
  await page.waitForURL('**/plan?saved=plan');
  await page.getByText('已儲存計畫；').waitFor();
  const section = page.locator('#actual-vs-plan');
  await section.locator('.chart svg').waitFor();
  const text = await section.innerText();
  check(text.includes('2026-05 起的計畫：起始金額 NT$0，每月投入 NT$10,000、每年調升 0.00%，以年報酬 6.00% 計算 30 年。'), `the plan, got ${text}`);
  // NT$10,000 at each month end, growing 0.5% a month: 10,000, then 20,050.
  await section.getByText('Show as a table').click();
  const table = await section.locator('table').innerText();
  check(/2026-05-31\s+NT\$[\d,]+\s+NT\$10,000\s/.test(table) && /2026-06-30\s+NT\$[\d,]+\s+NT\$20,050\s/.test(table), `planned month ends, got ${table}`);
  check(/2026-04-30\s+NT\$0\s+NT\$0\s+NT\$0/.test(table), 'the start: nothing held, nothing planned');
  const total = await statValue(/Ahead of the plan|Behind the plan/, section);
  const money = await statValue('Of which money put in', section);
  const growth = await statValue('Of which growth', section);
  check(Math.abs(total - money - growth) <= 1, `gap = money + growth: ${total} vs ${money} + ${growth}`);
  check(text.includes('實際與計畫對照') && text.includes('其中：投入金額'), 'Chinese labels');
  const chart = section.locator('.chart');
  const box = await chart.boundingBox();
  check(box !== null, 'chart has a size');
  await chart.hover({ position: { x: Math.round(box.width * 0.6), y: Math.round(box.height * 0.5) } });
  await page.locator('.chart-tip').first().waitFor();
  check(/實際[\s\S]*計畫/.test(await page.locator('.chart-tip').first().innerText()), 'month-end tooltip');
  check((await page.inputValue('input[name=start]')) === '2026-05' && (await page.inputValue('input[name=expectedReturn]')) === '6', 'the form shows the saved plan');
  const history = (await page.locator('section', { hasText: 'Edit history of the plan' }).textContent()) ?? '';
  check(history.includes('Changed') && history.includes('2026-05'), 'the save is logged');
  await snap('calculator-saved');
  // The README image: the calculator from the top, its chart and the start of the comparison.
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto(`${BASE}/plan`);
  await page.locator('.chart svg').first().waitFor();
  await docShot('calculator', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await chooseTheme('dark');
  await page.goto(`${BASE}/plan`);
  await page.locator('#actual-vs-plan .chart svg').waitFor();
  await snap('calculator-dark');
  await chooseTheme('light');
});

/** Yesterday in Taipei, YYYY-MM-DD: a DCA debit then makes the monthly rule fire today. */
const taipeiYesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 86_400_000));
const taipeiToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

await step('rules: each rule says what it finds now; the monthly contribution waits for the DCA day, which is set here', async () => {
  await page.goto(`${BASE}/rules`);
  await page.getByRole('heading', { level: 1, name: '規則' }).waitFor();
  const monthly = await page.locator('#rule-MONTHLY_CONTRIBUTION').innerText();
  check(monthly.includes('尚未設定定期定額扣款日'), `monthly waits, got ${monthly}`);
  // The engine's finding sits in the rule's status line.
  const fires = async (id) => /^\S*\s*(Fires|觸發中)/.test(await page.locator(`#rule-${id} .rule-check`).innerText());
  check(await fires('R1'), 'R1 fires on the demo holdings');
  check((await page.locator('#rule-R2').innerText()).includes('Not firing'), 'R2 quiet at the demo satellite share');
  check((await page.locator('#rule-RED_FLAG_RED').innerText()).includes('Not firing'), "N3's rules read the seed's green scans");
  check((await page.locator('#rule-BUY_ZONE').innerText()).includes('Waiting for a saved valuation'), 'the F12 rules wait for a saved valuation');
  check((await page.locator('#rule-R1').textContent())?.includes('單一個股'), 'Chinese text');
  await page.fill('input[name=dcaDay]', '32');
  await page.getByText('請輸入 1 到 31 的日期').waitFor();
  await page.fill('input[name=dcaDay]', String(Number(taipeiYesterday.slice(8))));
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/rules?saved=settings*');
  check(await fires('MONTHLY_CONTRIBUTION'), 'the monthly rule fires the day after the debit');
  // A threshold edit is logged with its old and new value, then put back.
  await page.locator('#rule-R1 summary', { hasText: 'Thresholds' }).click();
  await page.fill('#rule-R1 input[name=threshold_max_weight]', '0.5');
  await page.locator('#rule-R1 input[name=threshold_max_weight]').blur();
  check((await page.locator('#rule-R1').innerText()).includes('＝ 50.00%'), 'the share shown as a percentage');
  await page.locator('#rule-R1 button[type=submit]').click();
  await page.waitForURL('**/rules?saved=R1*');
  check((await page.locator('#rule-R1').innerText()).includes('Not firing'), 'with a 50% cap R1 stops firing');
  const log = (await page.locator('section', { hasText: 'Edit history of the rules' }).textContent()) ?? '';
  // The log names the rule, not its code.
  check(/單一個股減碼[\s\S]*max_weight[\s\S]*0\.05[\s\S]*0\.5/.test(log), `the edit is logged, got ${log}`);
  // From a fresh address, so the redirect after saving is a new one to wait for.
  await page.goto(`${BASE}/rules`);
  await page.locator('#rule-R1 summary', { hasText: 'Thresholds' }).click();
  await page.fill('#rule-R1 input[name=threshold_max_weight]', '0.05');
  await page.locator('#rule-R1 button[type=submit]').click();
  await page.waitForURL('**/rules?saved=R1*');
  check(await fires('R1'), 'back to 5%');
  await snap('rules');
});

/** A rule warning's tile on the dashboard (components/warnings-panel.tsx), its figures and suggested orders unfolded. */
async function warning(name) {
  const article = page.locator('#proposals .alert-tile').filter({ hasText: name });
  const details = article.locator('details.warning-more');
  if (!(await details.evaluate((element) => element.open))) await details.locator('> summary').click();
  return article;
}

await step('warnings: checking the rules raises R1, F8 and the monthly contribution as standing warnings, each explained, with whole-share orders', async () => {
  await page.goto(`${BASE}/proposals`);
  await page.waitForURL(`${BASE}/proposals`);
  check((await page.locator('#proposals').innerText()).includes('沒有警示'), 'none before a check');
  await page.getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\?saved=checked/);
  check(/已檢查規則：新增 [3-9] 則，解除 0 則。/.test(await body()), `three or more raised, got ${await body()}`);
  const tiles = (await page.locator('#proposals .alert-tile').allInnerTexts()).map((text) => text.replace(/\s+/g, ' '));
  // Named, with no rule code on the tile.
  check(tiles.some((tile) => tile.includes('單一個股減碼') && !/\bR1\b/.test(tile)), `R1 raised, got ${tiles}`);
  check(tiles.some((tile) => tile.includes('Drift rebalance')), 'F8 raised');
  check(tiles.some((tile) => tile.includes('Monthly contribution')), 'monthly raised');
  // Nothing to approve, edit or mark filled: one button, to dismiss.
  check((await page.locator('#proposals').getByRole('button', { name: /Approve|Mark filled/ }).count()) === 0 && (await page.locator('#proposals').getByRole('link', { name: /Edit the orders/ }).count()) === 0, 'no approval steps');
  check((await page.locator('#proposals .alert-tile').first().getByRole('button', { name: /忽略/ }).count()) === 1, 'a dismiss button');
  const r1 = await warning('Single-stock trim');
  const r1Text = await r1.innerText();
  check(/減碼回 5% 上限。/.test(r1Text), `R1's line, got ${r1Text}`);
  check(/：占一般投入資金池 [\d.]+%（NT\$[\d,]+ 中的 NT\$[\d,]+）> 5% 上限 · 賣出約 NT\$[\d,]+/.test(r1Text) && !r1Text.includes('減碼金額 ='), `R1 explained, the method folded, got ${r1Text}`);
  check(/Sell 賣出\s+\S+\s+\d+/.test(r1Text) && r1Text.includes('單一個股減碼'), 'a sell order with its shares, bilingual');
  // The demo savings (NT$20,000) put strategic cash far over its 8%: money out of the balance funds the buys.
  const f8Text = await (await warning('Drift rebalance')).innerText();
  check(/戰略現金：[\d.]+% \/ 目標 8%/.test(f8Text) && f8Text.includes('Take out'), `F8 explained with a balance order, got ${f8Text}`);
  const monthlyText = await (await warning('Monthly contribution')).innerText();
  check(monthlyText.includes(`${taipeiYesterday} 扣款 NT$10,000 → 最低於目標的核心類別`) && /Buy 買進\s+\S+\s+[\d.]+/.test(monthlyText), `monthly explained, got ${monthlyText.replace(/\s+/g, ' ')}`);
  await snap('proposals');
  await docShot('proposals', page.locator('#proposals'));
  // Checking again raises nothing twice (from a fresh page, so the redirect is a new address).
  await page.goto(`${BASE}/proposals`);
  await page.getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\?saved=checked/);
  check((await body()).includes('已檢查規則：新增 0 則，解除 0 則。'), 'no duplicates');
});

await step('warnings: a trade taken on R1 is recorded as any trade; dismissed, a warning goes to the folded record and its state waits out the cooldown', async () => {
  await page.goto(`${BASE}/proposals`);
  const r1 = await warning('Single-stock trim');
  const id = (await r1.getAttribute('id'))?.replace('proposal-', '');
  // R1's first sale is 2330: recorded on the holdings page like any trade, at the latest close, with the Taiwan minimum fee and the 0.3% tax.
  const [, ticker, qty, price] = await r1.locator('tbody tr').first().locator('td').allInnerTexts();
  check(ticker === '2330' && Number(qty) > 0, `the sale suggested, got ${ticker} ${qty}`);
  await tradeForm(`?ticker=${ticker}&side=sell&qty=${qty}`);
  check((await page.inputValue('select[name=side]')) === 'sell', 'a sell');
  await page.fill('input[name=price]', price.replace(/[^\d.]/g, ''));
  await page.fill('input[name=fee]', '20');
  await page.fill('input[name=tax]', '7');
  await saveTrade();
  await page.waitForURL(/\/holdings\?saved=added/);
  // Still firing or not, the warning is set aside with its button.
  await page.goto(`${BASE}/proposals`);
  const live = page.locator(`#proposal-${id}`);
  if (await live.count()) {
    await live.getByRole('button', { name: /忽略/ }).click();
    await page.waitForURL(/\?saved=dismissed/);
  }
  // From a fresh address, so the next redirect is a new one to wait for.
  await page.goto(`${BASE}/proposals`);
  await page.locator('#proposals .alert-tile').filter({ hasText: 'Drift rebalance' }).getByRole('button', { name: /忽略/ }).click();
  await page.waitForURL(/\?saved=dismissed/);
  check((await body()).includes('已忽略。'), 'dismissed');
  const panel = page.locator('#proposals');
  check((await panel.locator('.alert-tile').filter({ hasText: 'Drift rebalance' }).count()) === 0, 'gone from the warnings');
  await panel.locator('details > summary', { hasText: '已忽略與已解除' }).click();
  const decided = await panel.innerText();
  check(/Drift rebalance[\s\S]*已忽略/.test(decided), `the record lists it, got ${decided}`);
  // A dismissed state is held back for its cooldown.
  await page.goto(`${BASE}/rules`);
  check(/冷卻至 \d{4}-\d{2}-\d{2}/.test(await page.locator('#rule-F8_DRIFT').innerText()), 'F8 in its cooldown');
  await page.goto(`${BASE}/history`);
  check((await body()).includes('Rule warning'), 'warning changes in the edit history');
});

await step('holdings: the standing warnings come first; dark mode and the warnings', async () => {
  await page.goto(`${BASE}/holdings`);
  const banner = await page.locator('#open-proposals').innerText();
  check(banner.includes('規則警示') && banner.includes('每月投入'), `warning tiles, got ${banner}`);
  await chooseTheme('dark');
  await page.goto(`${BASE}/proposals`);
  await snap('proposals-dark');
  await chooseTheme('light');
});

await step('costs: the yearly drag, each fund and broker over the plan, the Taiwan tax checks; choosing a broker prices the orders', async () => {
  await page.goto(`${BASE}/costs`);
  await page.locator('#fund-choices .chart svg').waitFor();
  const text = await body();
  // The summary tiles: each a label, its figure and, where it is a check, ✓ or !.
  const tile = fact;
  check(/Holding costs a year [^\n]*[\d.]+% · NT\$[\d,]+/.test(await tile('Holding costs a year')), `the yearly drag, got ${await tile('Holding costs a year')}`);
  check(/✓ ?US estate tax [^\n]*[\d,]+ USD \/ 60,000 USD/.test(await tile('US estate tax')), `the estate-tax tile, got ${await tile('US estate tax')}`);
  // The VT dividends recorded and the gain on the AAPL sale: far under the floor.
  check(/✓ ?Overseas income \(minimum tax\)[^\n]*NT\$[\d,]+ \/ NT\$1,000,000/.test(await tile('Overseas income (minimum tax)')), 'overseas income');
  check((await tile('Supplementary premium')).includes('NT$0'), 'no supplementary premium');
  // Orders are priced with SinoPac until another broker is chosen (config fees.broker).
  check((await tile('Order fees priced with')).includes('SinoPac'), `SinoPac by default, got ${await tile('Order fees priced with')}`);
  const row = (ticker) => page.locator('#fund-choices tbody tr').filter({ has: page.locator('strong', { hasText: new RegExp(`^${ticker}$`) }) });
  // VT: TER 0.06% + 1.8% × 30% withheld; VWRA: TER 0.19% + 1.8% × 9% inside the fund.
  check((await row('VT').innerText()).includes('0.6%') && (await row('VWRA').innerText()).includes('0.352%'), `the drags, got ${await row('VT').innerText()} / ${await row('VWRA').innerText()}`);
  await snap('costs');

  await page.selectOption('#fee-settings + form select[name=broker]', 'cathay');
  await page.locator('#fee-settings + form button[type=submit]').click();
  await page.waitForURL('**/costs?saved=fees*');
  check((await page.locator('.fact', { hasText: 'Order fees priced with' }).innerText()).includes('Cathay Securities'), 'the broker chosen');
  // A typical order is NT$5,000 (NT$10,000 over two classes), a monthly contribution, so at Cathay's DCA price (since PR #25), not its US$3 minimum.
  check((await row('VT').innerText()).includes('0.1648%'), `VT's order cost, got ${await row('VT').innerText()}`);
  const brokers = await page.locator('#brokers table').innerText();
  check(/Cathay Securities[\s\S]*yours/.test(brokers) && brokers.includes('35.00 USD · 22.78%'), `the minimum fee on a small order, got ${brokers}`);
  await page.setViewportSize({ width: 1280, height: 1400 });
  await docShot('costs', page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // A fund's costs are edited in place, and the box records today as the day checked.
  await page.locator('#fund-costs > summary').click();
  await page.locator('#fund-VT > summary').click();
  await page.fill('#fund-VT input[name=yield]', '2');
  await page.locator('#fund-VT input[name=checked]').check();
  await page.locator('#fund-VT button[type=submit]').first().click();
  await page.waitForURL('**/costs?saved=fund*');
  check((await row('VT').innerText()).includes('0.66%'), 'VT: 0.06% + 2% × 30%');
  // The reloaded page has the settings folded again, so read the text rather than what is drawn.
  check(((await page.locator('#fund-VT > summary').textContent()) ?? '').includes(`${taipeiToday} 已確認`), 'checked today');

  await page.goto(`${BASE}/proposals`);
  const monthly = await (await warning('Monthly contribution')).innerText();
  check(monthly.includes('3.00 USD') && /預估費用與稅 ≈ NT\$[\d,]+（國泰[^）]*）/.test(monthly), `fees on the orders, got ${monthly.replace(/\s+/g, ' ')}`);
});

await step('US estate tax: a windfall buy takes US-situs assets past US$60,000; the rule suggests Irish ETFs, with no orders', async () => {
  await tradeForm();
  await page.fill('input[name=ticker]', 'VT');
  await page.fill('input[name=qty]', '380');
  await page.fill('input[name=price]', '157.80');
  await page.selectOption('select[name=pool]', 'windfall');
  await saveTrade();
  await page.waitForURL('**/holdings?saved=added*');
  await page.goto(`${BASE}/proposals`);
  await page.getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\?saved=checked/);
  const text = await (await warning('US estate tax')).innerText();
  check(/美國資產：6\d,\d{3} USD > 免稅額 60,000 USD/.test(text) && text.includes('愛爾蘭註冊的同類 ETF') && text.includes('沒有建議下單'), `explained, got ${text.replace(/\s+/g, ' ')}`);
  await page.goto(`${BASE}/costs#estate-tax`);
  const section = await page.locator('#estate-tax').innerText();
  check(section.includes('VWRA') && section.includes('AGGU') && (await page.locator('#estate-tax .meter.over').count()) === 1, `over the exemption, alternatives named, got ${section}`);
  await snap('costs-estate');
  // Leave the later steps the demo as it was: dismiss the suggestion and delete the windfall buy.
  await page.goto(`${BASE}/proposals`);
  await page.locator('#proposals .alert-tile').filter({ hasText: 'US estate tax' }).getByRole('button', { name: /忽略/ }).click();
  await page.waitForURL(/\?saved=dismissed/);
  await page.goto(`${BASE}/holdings`);
  await page.locator('#trades tbody tr').first().getByRole('link').click();
  await page.waitForURL(/\/holdings\/\d+$/);
  check((await page.inputValue('input[name=qty]')) === '380', 'the windfall buy');
  await page.getByRole('button', { name: /Delete/ }).click();
  await page.waitForURL('**/holdings?saved=deleted');
});

/** The same day `months` later, or that month's last day: when F3's monthly tranches fall due. */
function monthsLater(date, months) {
  const [year, month, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  target.setUTCDate(Math.min(day, new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()));
  return target.toISOString().slice(0, 10);
}

await step("windfall: CAPE's percentile sets the pace, ACWI's fall from its high, and the backtest against a lump sum", async () => {
  await page.goto(`${BASE}/windfall`);
  await page.locator('.chart-backtest svg').waitFor();
  const text = await body();
  // Seed: CAPE 24.04 in 2026-09, the 74th percentile of its 1,749 months since 1881: above the 70th, so 24 tranches.
  check((await fact('CAPE 2026-09')).includes('24.0 · 第 74 百分位 → 24 tranches → 分 24 批'), `the gauge, got ${await fact('CAPE 2026-09')}`);
  // ACWI's demo closes peak at 137.95 on 2026-09-17 and end at 130.28 on 2026-10-20: 5.6% below, short of the 15% tier.
  check((await fact('ACWI below 52-week high')).includes('−5.6% 高點 137.95 · 2026-09-17 · 下一級距 15%'), `the drawdown gauge, got ${await fact('ACWI below 52-week high')}`);
  check((await fact('Plan')).includes('— start one below') && (await fact('Waiting as cash')).includes('NT$50,000 共 NT$50,000'), 'no plan; the money-market fund added above waits');
  check(!text.includes('大額資金只投入核心類別'), 'the explanation folded away');
  const backtest = await page.locator('#backtest').textContent();
  check(backtest.includes('從 1900-01 到 2021-09 的每個起始月（共 1,461 個') && backtest.includes('（示範資料）'), `the start months, got ${backtest.slice(0, 400)}`);
  // Of the 1,461 starts the rule beat a lump sum in 38%, by −2.2% at the median: it costs in rising markets and saves after falls.
  const cells = async (label) => (await page.locator('#backtest tbody tr', { hasText: label }).locator('td').allInnerTexts()).slice(1).join(' | ');
  check((await cells('This rule vs lump sum')) === '38% | −2.2% | −11.7% … +9.5% | −25.3% | +34.4%', `the rule against a lump sum, got ${await cells('This rule vs lump sum')}`);
  check((await cells('This rule vs the pace alone')).startsWith('28% | 0.0% |'), `acceleration against the pace alone, got ${await cells('This rule vs the pace alone')}`);
  await snap('windfall');
});

let windfallFlowId;
let depositId;
let trancheProposal;
await step('windfall: the money arrives as a cash flow and a TWD balance; the plan splits it into the tranches CAPE sets', async () => {
  await page.goto(`${BASE}/cash-flows/new`);
  await page.selectOption('select[name=type]', 'windfall');
  await page.fill('input[name=amount]', '1200000');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=flow-added**');
  await page.locator('#cash-flows tbody tr', { hasText: 'Windfall arrives' }).getByRole('link').click();
  await page.waitForURL(/\/cash-flows\/\d+$/);
  windfallFlowId = page.url().split('/').pop();
  // Kept in a TWD time deposit until it is deployed; with the money-market fund, NT$1,200,000 waits.
  await page.goto(`${BASE}/assets/new`);
  await page.fill('input[name=name]', 'Time deposit (demo) 定存（示範）');
  await page.selectOption('select[name=productType]', 'cash_mmf');
  await page.fill('input[name=quantity]', '1150000');
  await page.selectOption('select[name=pool]', 'windfall');
  await page.click('main button[type=submit]');
  await page.waitForURL('**/holdings?saved=asset-added');
  await page.locator('tr', { hasText: 'Time deposit (demo)' }).getByRole('link', { name: /Edit/ }).click();
  await page.waitForURL(/\/assets\/\d+$/);
  depositId = page.url().split('/').pop();

  await page.goto(`${BASE}/windfall`);
  const form = page.locator('#plan form').first();
  check((await form.locator('input[name=totalTwd]').inputValue()) === '1200000', 'the amount from the windfall recorded');
  check((await form.locator('input[name=startDate]').inputValue()) === taipeiToday, 'the first tranche on the day it arrived');
  const preview = await form.locator('[role=status]').innerText();
  check(preview.includes(`24 批 × 約 NT$50,000 · ${taipeiToday} → ${monthsLater(taipeiToday, 23)}（CAPE 24.0，第 74 百分位）`), `the pace as typed, got ${preview}`);
  await form.getByRole('button', { name: /Start the plan/ }).click();
  await page.waitForURL('**/windfall?saved=plan**');
  const text = await body();
  check(text.includes('已儲存計畫：每一批到期時會發出警示。'), 'saved');
  check((await fact('Plan')).includes(`0 / 24 NT$1,200,000 · 下一批 ${taipeiToday}`), `the plan in a tile, got ${await fact('Plan')}`);
  const rows = await page.locator('#plan tbody tr').allInnerTexts();
  check(rows.length === 24 && /^1\s+\S+\s+NT\$50,000\s+Scheduled/.test(rows[0]) && rows[23].includes(monthsLater(taipeiToday, 23)), `24 tranches of NT$50,000, got ${rows[0]} … ${rows[23]}`);

  // The dashboard has the tranche in its coming week, and the plan under the windfall's progress.
  await page.goto(`${BASE}/`);
  const home = await body();
  check(home.includes(`計畫 0/24 · 依排程進行 · 1 批到期 · 下一批 ${monthsLater(taipeiToday, 1)}`), `the plan on the dashboard, got ${home}`);
  check(/Coming week[\s\S]*Windfall tranche due/.test(home), 'the tranche in the coming week');
});

await step('windfall: the tranche due raises its warning in the windfall pool, core classes only; dismissed, the tranche is done', async () => {
  await page.goto(`${BASE}/proposals`);
  await page.getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\?saved=checked/);
  check(/已檢查規則：新增 1 則，解除 0 則。/.test(await body()), 'only the tranche: ACWI is 5.6% down, no tier');
  const proposal = await warning('Windfall tranche');
  trancheProposal = (await proposal.getAttribute('id'))?.replace('proposal-', '');
  const text = await proposal.innerText();
  check(text.includes('Windfall tranche') && text.includes('投入大額資金 NT$50,000'), `its title and line, got ${text.replace(/\s+/g, ' ')}`);
  check(text.includes(`${taipeiToday} 到期分批：NT$1,200,000 ÷ 24 批 = NT$50,000，依核心目標權重`), `explained, got ${text.replace(/\s+/g, ' ')}`);
  // Strategic cash's 8 of the core's 80 stays in the deposit, which is strategic cash already.
  check(text.includes('戰略現金的部分 NT$5,000 留在原帳戶'), 'strategic cash stays');
  const orders = await proposal.locator('tbody tr').allInnerTexts();
  const tickers = orders.map((row) => row.split('\t')[1]?.trim());
  check(/^Take out/.test(orders[0] ?? '') && (orders[0] ?? '').includes('Time deposit (demo)'), `paid from the largest windfall balance, got ${orders[0]}`);
  check(['VT', '0050', 'BNDW', 'GLDM'].every((ticker) => tickers.includes(ticker)) && !tickers.some((ticker) => ['AAPL', '2330', 'VOO', 'NVDA'].includes(ticker)), `the core benchmarks, no satellite, got ${tickers}`);
  // Dismissed, the tranche is dealt with: the cash not bought stays in the pool for the tranches left.
  await proposal.getByRole('button', { name: /忽略/ }).click();
  await page.waitForURL(/\?saved=dismissed/);

  await page.goto(`${BASE}/windfall`);
  await page.locator('.chart-backtest svg').waitFor();
  const first = await page.locator('#plan tbody tr').first().innerText();
  check(first.includes('Done') && first.includes(`#${trancheProposal}`), `the first tranche done, with its proposal, got ${first}`);
  check((await fact('Plan')).includes(`1 / 24 NT$1,200,000 · 下一批 ${monthsLater(taipeiToday, 1)}`), `the plan moves on, got ${await fact('Plan')}`);
  await snap('windfall-plan');
  await page.setViewportSize({ width: 1280, height: 1400 });
  await docShot('windfall', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/`);
  check((await body()).includes(`計畫 1/24 · 依排程進行 · 下一批 ${monthsLater(taipeiToday, 1)}`), 'the dashboard follows');
});

await step('windfall: the demo put back for the steps that follow; the edit history keeps the plan', async () => {
  // The plan, the deposit and the cash flow go: the push and dashboard steps expect one warning standing and NT$50,000 in the pool.
  await page.goto(`${BASE}/windfall`);
  await page.locator('#plan details > summary', { hasText: 'Replace or delete the plan' }).click();
  await page.locator('#plan').getByRole('button', { name: /^Delete/ }).click();
  await page.waitForURL('**/windfall?saved=deleted**');
  check((await fact('Plan')).includes('請於下方建立'), 'the plan is gone');
  await page.goto(`${BASE}/assets/${depositId}`);
  await page.getByRole('button', { name: /^Delete/ }).click();
  await page.waitForURL('**/holdings?saved=asset-deleted');
  await page.goto(`${BASE}/cash-flows/${windfallFlowId}`);
  await page.getByRole('button', { name: /^Delete/ }).click();
  await page.waitForURL('**/holdings?saved=flow-deleted**');
  await page.goto(`${BASE}/history`);
  const history = await body();
  check(history.includes('Windfall plan') && history.includes(`NT$1,200,000，自 ${taipeiToday} 起`) && history.includes('Windfall tranche'), 'the plan and its tranches in the edit history');
  await page.goto(`${BASE}/windfall`);
  check((await fact('Waiting as cash')).includes('NT$50,000 共 NT$50,000'), 'the pool as it was');
});

/** A Regression panel's figures, in order: β ± SE, the 95% interval, Blume's β, α a year, R², the periods and their dates. */
const figures = (panel) => page.locator(`${panel} table.figures td`).allInnerTexts();

await step('regression: VT against the S&P 500 and TAIEX side by side, β with its interval, Blume and R², the rolling line', async () => {
  await page.goto(`${BASE}/regression`);
  await page.locator('#vs-SPX .chart-scatter svg').waitFor();
  await page.locator('#vs-TAIEX .chart-scatter svg').waitFor();
  await page.locator('#rolling svg').waitFor();
  // Seed: VT's weekly demo closes against the demo S&P 500 (VOO's) and TAIEX (0050's), two years to 23 October 2026.
  const spx = await figures('#vs-SPX');
  check(spx.join(' | ') === '0.93 ± 0.05 | 0.84 … 1.02 | 0.95 | −6.8% | 81% | 105 | 2024-10-25 → 2026-10-23', `VT against the S&P 500, got ${spx.join(' | ')}`);
  const taiex = await figures('#vs-TAIEX');
  check(taiex[0] === '0.69 ± 0.05' && taiex[4] === '61%', `VT against TAIEX, got ${taiex.join(' | ')}`);
  check(/R\s*i\s*− R\s*f\s*= α \+ β \(R\s*m\s*− R\s*f\s*\) \+ ε/.test(await page.locator('.equation').innerText()), `the formula, got ${await page.locator('.equation').innerText()}`);
  await snap('regression');
  await page.setViewportSize({ width: 1280, height: 1350 });
  await docShot('regression', page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // In TWD the dollar's moves come in; monthly returns give 24 periods.
  await pick(/Currency/, /^TWD/);
  await page.waitForURL(/c=TWD/);
  await page.locator('#vs-SPX .chart-scatter svg').waitFor();
  check((await figures('#vs-SPX'))[0] === '0.90 ± 0.05', `in TWD, got ${(await figures('#vs-SPX'))[0]}`);
  await page.goto(`${BASE}/regression?t=VT&f=monthly&y=2&c=local`);
  await page.locator('#vs-SPX .chart-scatter svg').waitFor();
  check((await figures('#vs-SPX'))[5] === '24', `monthly periods, got ${(await figures('#vs-SPX'))[5]}`);
});

await step('regression: compare up to five against one index, each β with its 95% interval; the settings are logged', async () => {
  await page.goto(`${BASE}/regression?t=VT`);
  const form = page.locator('#compare form');
  for (const ticker of ['0050', 'BNDW', 'GLDM']) await form.getByLabel(ticker, { exact: true }).check();
  await form.locator('select[name=b]').selectOption('SPX');
  await form.getByRole('button', { name: /Compare/ }).click();
  await page.waitForURL(/vs=/);
  await page.locator('#compare .chart-range svg').waitFor();
  const rows = await page.locator('#compare tbody tr').allInnerTexts();
  const betas = Object.fromEntries(rows.map((row) => row.split('\t').map((cell) => cell.trim())).map(([ticker, beta]) => [ticker, beta]));
  check(betas['VT'] === '0.93' && betas['0050'] === '0.85' && betas['BNDW'] === '0.02' && betas['GLDM'] === '0.24', `the four β, got ${JSON.stringify(betas)}`);

  await page.locator('#settings summary').click();
  await page.fill('#settings input[name=rfTWD]', '1.8');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/regression?saved=settings**');
  await page.locator('#settings summary').click();
  const method = await page.locator('#settings').innerText();
  check(method.includes('已儲存設定。') && method.includes(`台幣 1.80%（設定值，${taipeiToday} 確認）`), `the rate saved and checked, got ${method.slice(0, 600)}`);
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*regression/.test(await body()), 'the settings change in the edit history');
});

/** A stock's row on the Cost of equity page: its cells' text. */
const costRow = async (ticker) => (await page.locator('#stocks tbody tr', { hasText: ticker }).first().locator('td').allInnerTexts()).map((cell) => cell.replace(/\s+/g, ' ').trim());
const pct = (text) => Number(String(text).replace(/[^\d.−-]/g, '').replace('−', '-'));

await step("cost of equity: each market's 10-year yield and Damodaran's ERP, every stock's β and E(R) worked out (F11)", async () => {
  await page.goto(`${BASE}/capm`);
  // Seed: US 10-year 5.00% (2026-10), Taiwan 1.96% (2026-08), ERP 3.70% (2026-10), Taiwan's premium 0.78%.
  check((await fact('R_f US')).includes('5.00%') && (await fact('R_f US')).includes('2026-10'), `US R_f, got ${await fact('R_f US')}`);
  check((await fact('R_f Taiwan')).includes('1.96%') && (await fact('R_f Taiwan')).includes('2026-08'), `Taiwan R_f, got ${await fact('R_f Taiwan')}`);
  check((await fact('ERP')).includes('3.70%') && (await fact('ERP')).includes('Damodaran'), `ERP, got ${await fact('ERP')}`);
  check((await fact('CRP Taiwan')).includes('0.78%'), `Taiwan's premium, got ${await fact('CRP Taiwan')}`);
  check(/E\(R\s*i\s*\) = R\s*f\s*\+ β\s*i\s*\(ERP \+ CRP\)/.test(await page.locator('.equation').innerText()), `the formula, got ${await page.locator('.equation').innerText()}`);
  // The demo stocks have no saved β, so it is worked out from their weekly demo closes; E(R) multiplies out.
  // 2330 is held (the CSV import sold AAPL), and comes first.
  const aapl = await costRow('AAPL');
  const tsmc = await costRow('2330');
  console.log(`  AAPL ${aapl.join(' | ')}\n  2330 ${tsmc.join(' | ')}`);
  check(aapl.join(' | ').startsWith('AAPL Apple Inc. | US 美國 | 1.20 vs SPX · live') && aapl.slice(3).join(' | ') === '5.00% | 3.70% | 9.43%', `AAPL against the S&P 500, live, not held; got ${aapl.join(' | ')}`);
  check(tsmc[0]?.includes('held') && tsmc[2]?.startsWith('0.85 vs TAIEX') && tsmc.slice(3).join(' | ') === '1.96% | 4.48% | 5.75%', `2330 against TAIEX, ERP + CRP 4.48%; got ${tsmc.join(' | ')}`);
  check((await page.locator('#stocks tbody tr').first().innerText()).includes('2330'), 'the held stock first');
  // The worked-out lines carry β to three decimals, so each multiplies out at the precision shown
  // (within the rounding of β and of the result: 0.0005 × the premium + 0.005 points).
  await page.getByText('Each figure worked out').click();
  const lines = await page.locator('#stocks .formula li').allInnerTexts();
  const aaplLine = lines.find((line) => line.startsWith('AAPL:')) ?? '';
  const tsmcLine = lines.find((line) => line.startsWith('2330:')) ?? '';
  const [, b1, r1] = /^AAPL: 5\.00% \+ (\d\.\d{3}) × 3\.70% = (\d+\.\d\d)%$/.exec(aaplLine) ?? [];
  const [, b2, r2] = /^2330: 1\.96% \+ (\d\.\d{3}) × \(3\.70% \+ 0\.78%\) = (\d+\.\d\d)%$/.exec(tsmcLine) ?? [];
  check(b1 && Math.abs(5 + Number(b1) * 3.7 - Number(r1)) < 0.0075 && r1 === '9.43', `AAPL worked out, got ${aaplLine}`);
  check(b2 && Math.abs(1.96 + Number(b2) * 4.48 - Number(r2)) < 0.0075 && r2 === '5.75', `2330 worked out, got ${tsmcLine}`);
  await snap('capm');
  await docShot('capm', page);

  // A typed ERP replaces Damodaran's, and the change is logged; then back to Damodaran's.
  await page.locator('#settings summary').click();
  await page.locator('#settings select[name=erpSource]').selectOption('manual');
  await page.fill('#settings input[name=erpManual]', '5');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/capm?saved=settings**');
  check((await fact('ERP')).includes('5.00%') && (await fact('ERP')).includes('typed'), `the typed ERP, got ${await fact('ERP')}`);
  // AAPL at 5.00% + β × 5.00%, with β as worked out above.
  const typed = await costRow('AAPL');
  check(Math.abs(5 + Number(b1) * 5 - pct(typed[5])) < 0.0075, `AAPL at the typed ERP, got ${typed[5]}`);
  check((await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`), 'checked today');
  // From the plain page, so the save's redirect is a navigation to wait for.
  await page.goto(`${BASE}/capm`);
  await page.locator('#settings summary').click();
  await page.locator('#settings select[name=erpSource]').selectOption('damodaran');
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/capm?saved=settings**');
  check((await fact('ERP')).includes('3.70%'), `Damodaran's ERP again, got ${await fact('ERP')}`);
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*capm/.test(await body()), 'the settings change in the edit history');
});

await step('valuation: the watchlist, a workbench valued by DCF, the dividend model and multiples from the demo filings; saved, the alerts read it (F12)', async () => {
  // The watchlist sits on the holdings page; the old address lands there.
  await page.goto(`${BASE}/valuation`);
  await page.waitForURL(`${BASE}/holdings#valuation`);
  const list = await page.locator('#valuation table').first().innerText();
  // AAPL is watched (the seed) and 2330 held; neither has a saved value yet.
  check(/AAPL[\s\S]*not saved/.test(list) && /2330[\s\S]*held/.test(list), `the watched and the held stock, got ${list}`);
  await page.locator('#valuation').getByRole('link', { name: 'AAPL', exact: true }).click();
  await page.waitForURL('**/valuation?t=AAPL');
  await page.locator('.chart-ranges svg').waitFor();
  // Demo filings to 2026-06-30, filed 33 days later; F11's live β gives the cost of equity.
  check((await fact('Newest quarter')).includes('2026-06-30') && (await fact('Newest quarter')).includes('2026-08-02 申報'), `the newest quarter, got ${await fact('Newest quarter')}`);
  check((await fact('Cost of equity')).includes('9.43%'), `R_e from F11, got ${await fact('Cost of equity')}`);
  const models = await page.locator('main table').first().innerText();
  check(/DCF \(FCFF\)[^\n]*alerts[\s\S]*USD[\s\S]*Gordon DDM[\s\S]*USD[\s\S]*Multiples[\s\S]*USD/.test(models), `all three models valued, got ${models}`);
  const dcf = page.locator('section', { has: page.getByRole('heading', { name: /^DCF \(FCFF\)/ }) });
  check(/Year \(base\)[\s\S]*Terminal value/.test(await dcf.innerText()), 'the DCF table with its terminal value');
  await dcf.getByText('Each figure worked out').click();
  const worked = await dcf.locator('.formula').innerText();
  check(/^FCFF = [\d,]+ M USD × \(1 − 15\.00%\) \+ [\d,]+ M USD − [\d,]+ M USD [−+] [\d,]+ M USD = /m.test(worked) && /^WACC = /m.test(worked), `FCFF and WACC worked out, got ${worked}`);
  check((await body()).includes('內在價值') && (await body()).includes('安全邊際'), 'Chinese labels');
  check((await fact('Alerts: saved value')).includes('save the assumptions'), 'no saved value yet');
  await snap('valuation');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewportSize({ width: 1280, height: 1400 });
  await docShot('valuation', page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // Scenarios out of order are refused as typed; saved, the valuation is saved with them and logged.
  await page.fill('#assumptions input[name=growth_base]', '12');
  await page.getByText('悲觀 ≤ 基本 ≤ 樂觀。').waitFor();
  await page.fill('#assumptions input[name=growth_base]', '6');
  await page.fill('#assumptions input[name=trim]', '1.3');
  await page.locator('#assumptions form.form button[type=submit]').click();
  await page.waitForURL('**/valuation?t=AAPL&saved=assumptions**');
  check((await body()).includes('已儲存假設與估值'), 'saved');
  const alerts = await fact('Alerts: saved value');
  check(/[\d,]+\.\d\d USD/.test(alerts) && alerts.includes(taipeiToday), `the saved value of today, got ${alerts}`);
  await page.getByText(/^Saved values \(\d\)/).click();
  check(/your edit/.test(await body()), 'saved by the edit');
  await page.goto(`${BASE}/history`);
  check(/Watchlist[\s\S]*AAPL/.test(await body()), 'the watchlist edit in the edit history');

  // The rules read the saved value now; the dashboard's watchlist shows how far the price is from each zone.
  await page.goto(`${BASE}/rules`);
  check(!(await page.locator('#rule-BUY_ZONE').innerText()).includes('Waiting for a saved valuation'), 'BUY_ZONE reads the saved value');
  await page.goto(`${BASE}/`);
  const watch = await page.locator('#dashboard-watchlist').innerText();
  check(/AAPL\s*[\d,.]+ USD 對 [\d,.]+ USD（[+−][\d.]+%）：/.test(watch), `the dashboard watchlist line, got ${watch}`);

  // The defaults are a logged setting too.
  await page.goto(`${BASE}/holdings#valuation`);
  await page.locator('#valuation-settings summary').click();
  await page.locator('#valuation-settings input[name=checked]').check();
  await page.locator('#valuation-settings button[type=submit]').click();
  await page.waitForURL(/\/holdings\?valuation=settings/);
  check((await page.locator('#valuation-settings').innerText()).includes(`上次 ${taipeiToday}`), 'the defaults checked today');
});

await step("forward P/E check: AAPL's demo consensus against its trailing and own-median P/E; 2330's typed in, refused out of order, saved, logged and removed (F12)", async () => {
  await page.goto(`${BASE}/valuation?t=AAPL`);
  const card = page.locator('#pe-check');
  await card.waitFor();
  const text = (await card.innerText()).replace(/\s+/g, ' ');
  check(/Forward P\/E 預估本益比 [\d.]+×/.test(text) && /Trailing P\/E 目前本益比 [\d.]+×/.test(text), `both P/Es, got ${text}`);
  check(/Leans cheap|Neutral|Leans expensive/.test(text) && /偏便宜|中性|偏貴/.test(text), `a verdict, got ${text}`);
  check(/Analysts 分析師 35/.test(text) && text.includes('買進 32・持有 9・賣出 1'), `the analysts and ratings, got ${text}`);
  check(/Mean target price 平均目標價 255\.00 USD/.test(text), `the target price, got ${text}`);
  check(/共識預估 30 天內變動 [+−][\d.]+%（上修 10、下修 5 位）/.test(text), `the revisions, got ${text}`);
  check(text.includes(`共識預估日期 ${taipeiToday}，來源：示範資料`), `the source and date, got ${text}`);
  await snap('pe-check');

  // Taiwan has no feed: the form opens, refuses a second year before the first, then saves.
  await page.goto(`${BASE}/valuation?t=2330`);
  check((await card.innerText()).includes('尚無共識預估'), 'no consensus for 2330');
  check(await card.locator('details.more-fields').evaluate((element) => element.open), 'the form open for a Taiwan stock');
  await card.locator('input[name=fy1_end]').fill('2026-12-31');
  await card.locator('input[name=fy1_eps]').fill('62.5');
  await card.locator('input[name=fy2_end]').fill('2026-06-30');
  await card.locator('input[name=fy2_eps]').fill('75');
  await card.getByText('第二個會計年度須在第一個之後結束。').waitFor();
  await card.locator('input[name=fy2_end]').fill('2027-12-31');
  await card.locator('input[name=analysts]').fill('30');
  await card.locator('input[name=target]').fill('2800');
  await card.locator('form.form button[type=submit]').click();
  await page.waitForURL('**/valuation?t=2330&saved=estimates**');
  const typed = (await card.innerText()).replace(/\s+/g, ' ');
  check(typed.includes('已儲存共識預估') && /Forward P\/E 預估本益比 [\d.]+×/.test(typed) && typed.includes('自行輸入'), `the typed consensus read, got ${typed}`);
  await card.locator('details.more-fields summary').click();
  await card.getByRole('button', { name: /Remove the consensus/ }).click();
  await page.waitForURL('**/valuation?t=2330&saved=estimates-cleared**');
  check((await card.innerText()).includes('尚無共識預估'), 'removed');
  await page.goto(`${BASE}/history`);
  check(/Analysts' consensus[\s\S]*2330/.test(await body()), 'the removed consensus in the edit history');
});

// A stand-in push service on local HTTPS (run.sh made its certificate, which the app and the push
// job trust): it keeps what it receives, and says a device ending in /gone has unsubscribed.
const pushes = [];
const pushService = createServer({ key: readFileSync(PUSH_KEY), cert: readFileSync(PUSH_CERT) }, (req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    pushes.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(req.url.endsWith('/gone') ? 410 : 201);
    res.end();
  });
});
await new Promise((resolve) => pushService.listen(Number(PUSH_PORT), '127.0.0.1', resolve));

/** A stand-in device: its keys, as a browser makes them when it subscribes. */
function pushDevice() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { ecdh, auth: randomBytes(16) };
}
const phone = pushDevice();
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
/** Decrypts an aes128gcm push (RFC 8188, RFC 8291) as the device would. */
function readPush(body, device) {
  const salt = body.subarray(0, 16);
  const idLength = body.readUInt8(20);
  const serverKey = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const ikm = hmac(hmac(device.auth, device.ecdh.computeSecret(serverKey)), Buffer.concat([Buffer.from('WebPush: info\0'), device.ecdh.getPublicKey(), serverKey, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const decipher = createDecipheriv('aes-128-gcm', hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16), hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12));
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  return JSON.parse(padded.subarray(0, padded.lastIndexOf(2)).toString('utf8'));
}
const phonePushes = () => pushes.filter((push) => push.path === '/push/phone').map((push) => readPush(push.body, phone));

/** Taipei time now plus `minutes`, as the schedule form's day and HH:MM. */
function taipeiClock(minutes) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(Date.now() + minutes * 60_000))
      .map((part) => [part.type, part.value]),
  );
  return { day: parts.weekday.toLowerCase(), time: `${parts.hour}:${parts.minute}` };
}

const notify = () =>
  promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/notify.ts'], {
    cwd: REPO,
    timeout: 5 * 60_000,
    env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY },
  });

await step('notifications: a test push reaches a device encrypted to its keys and signed with the app key; a device that left is removed', async () => {
  await page.goto(`${BASE}/notifications`);
  await page.getByRole('heading', { level: 1, name: '推播' }).waitFor();
  await page.locator('#push-status').filter({ hasNotText: 'Checking' }).waitFor();
  const status = await page.locator('#push-status').innerText();
  check(status.includes('這台裝置尚未開啟推播'), `this browser can turn push on, got ${status}`);
  check((await body()).includes('還沒有裝置開啟推播'), 'no devices yet');
  // Two devices as a browser would save them: this one, and one whose push service now says it is gone.
  const save = async (name, device) => {
    const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/push_subscriptions`, {
      method: 'POST',
      headers: { apikey: SECRET_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: `https://127.0.0.1:${PUSH_PORT}/push/${name}`, keys: { p256dh: device.ecdh.getPublicKey().toString('base64url'), auth: device.auth.toString('base64url') }, device_name: name }),
    });
    check(res.ok, `device ${name}: HTTP ${res.status}`);
  };
  await save('phone', phone);
  await save('gone', pushDevice());
  await page.reload();
  await page.getByRole('button', { name: /Send a test push/ }).click();
  await page.getByText('已送到 1 台裝置').waitFor();
  check(pushes.length === 2, `the push service got ${pushes.length} pushes`);
  const [test] = phonePushes();
  check(test?.title === '測試推播' && test.url === '/notifications', `the device reads the test, got ${JSON.stringify(test)}`);
  const headers = pushes.find((push) => push.path === '/push/phone')?.headers ?? {};
  check(headers['content-encoding'] === 'aes128gcm' && String(headers.authorization).endsWith(`k=${VAPID_PUBLIC_KEY}`) && headers.ttl === '86400', 'encrypted, signed with the VAPID key, kept a day');
  // The page refreshes after a test: the device that left is gone, and the test is in the log.
  await page.getByText('1 device(s) gone, removed').waitFor();
  check((await page.getByRole('button', { name: /^Remove/ }).count()) === 1 && (await body()).includes('phone since'), 'only this device left');
  check((await page.locator('section', { hasText: 'Recent pushes' }).innerText()).includes('測試推播'), 'the test in the log');
  await snap('notifications');
});

await step('push job: plans the weekly review and the standing warning, sends each once, and holds pushes in the quiet hours', async () => {
  await page.goto(`${BASE}/notifications`);
  // The review an hour ago today, and quiet hours that start later: both pushes go out now.
  const review = taipeiClock(-60);
  const quietStart = taipeiClock(120).time;
  const quietEnd = taipeiClock(180).time;
  await page.fill('input[name=quietStart]', quietStart);
  await page.fill('input[name=quietEnd]', quietEnd);
  await page.selectOption('select[name=weeklyDay]', review.day);
  await page.fill('input[name=weeklyTime]', review.time);
  await page.locator('section', { hasText: 'When pushes may arrive' }).locator('button[type=submit]').click();
  await page.waitForURL('**/notifications?saved=schedule');
  const before = phonePushes().length;
  const { stdout } = await notify();
  check(/::notice::Web Push: 2 planned, 2 sent \(2 deliveries\)/.test(stdout), `two pushes, got ${stdout}`);
  check(!/MONTHLY|Weekly review|NT\$/.test(stdout), 'the public log has counts only');
  const received = phonePushes().slice(before);
  const weekly = received.find((push) => push.title === '每週檢視');
  const monthly = received.find((push) => push.title === '每月投入');
  check(weekly && weekly.body.split('\n').length === 3 && weekly.body.startsWith('規則：1 則警示。') && weekly.url === '/', `the weekly review's three lines, got ${JSON.stringify(weekly)}`);
  check(monthly && /^把 \d{4}-\d{2}-\d{2} 扣款的 NT\$10,000 投入/.test(monthly.body) && /^\/proposals#proposal-\d+$/.test(monthly.url), `the warning names its action, got ${JSON.stringify(monthly)}`);
  const again = await notify();
  check(/Web Push: 0 planned, 0 sent/.test(again.stdout) && phonePushes().length === before + 2, 'nothing twice');
  await page.reload();
  const log = await page.locator('section', { hasText: 'Recent pushes' }).innerText();
  check(log.includes('每週檢視') && log.includes('每月投入') && log.includes('to 1 device'), `the log, got ${log}`);
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('notifications', page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

await step("home-screen widget: a key made once on the push page reads the figures without a session; a wrong, replaced or missing key reads nothing", async () => {
  await page.goto(`${BASE}/notifications`);
  const section = page.locator('section', { hasText: 'Home-screen widget' });
  await section.locator('summary', { hasText: 'Widget key' }).click();
  await section.getByRole('button', { name: /Make a key/ }).click();
  const field = section.getByRole('textbox', { name: /Widget key/ });
  await field.waitFor();
  const key = await field.inputValue();
  check(/^[A-Za-z0-9_-]{43}$/.test(key), `a 43-character key, got ${key}`);
  check((await section.innerText()).includes('只顯示這一次'), 'the key is shown once');
  // The widget's own request: no cookies, only the key.
  const ask = (headers) => fetch(`${BASE}/shell/widget`, { headers, redirect: 'manual' });
  const right = await ask({ authorization: `Bearer ${key}` });
  check(right.status === 200 && right.headers.get('cache-control') === 'no-store', `200, never cached, got ${right.status}`);
  const reply = await right.json();
  check('figures' in reply && (reply.figures === null || (typeof reply.figures.totalTwd === 'number' && typeof reply.figures.stale === 'boolean')), `the figures or none yet, got ${JSON.stringify(reply)}`);
  const missing = await ask({});
  check(missing.status === 401 && JSON.stringify(await missing.json()) === '{"error":"key"}', `no key is refused, not sent to sign in, got ${missing.status}`);
  const wrong = await ask({ authorization: `Bearer ${'x'.repeat(43)}` });
  check(wrong.status === 401, `a wrong key is refused, got ${wrong.status}`);
  // A new key ends the old one at once.
  await section.getByRole('button', { name: /Replace the key/ }).click();
  await page.waitForFunction((old) => document.querySelector('input[aria-label^="Widget key"]')?.value !== old, key);
  const fresh = await field.inputValue();
  check((await ask({ authorization: `Bearer ${key}` })).status === 401, 'the replaced key reads nothing');
  check((await ask({ authorization: `Bearer ${fresh}` })).status === 200, 'the new key reads the figures');
  await page.setViewportSize({ width: 390, height: 844 });
  await section.scrollIntoViewIfNeeded();
  await snap('notifications-widget-phone', page, false);
  await page.setViewportSize({ width: 1280, height: 900 });
});

await step('dashboard: the poster with the value of both pools, the 7-day move and the line of its rise and fall, the standing warning next, then VaR, watchlist, coming week, donut, windfall and actual vs plan, in that order', async () => {
  await page.goto(`${BASE}/`);
  await page.locator('.chart-donut svg').waitFor();
  const text = await body();
  const poster = page.locator('#this-week');
  const band = (await poster.innerText()).replace(/\s+/g, ' ');
  // The value of both pools, its cents faded; the pools themselves are on Holdings (Ink design, 2026-11-18).
  check(/總市值 NT\$[\d,]+\.\d{2}/.test(band) && !/一般 NT\$[\d,]+ · 大額/.test(band), `the poster with the value of both pools and no pools line, got ${band}`);
  check(new RegExp(`${taipeiToday.slice(0, 4)} 年 \\d+ 月 \\d+ 日 · 週`).test(band), `today's date, got ${band}`);
  // The 7-day move as one capsule: ▲, ▼ or 持平, its return and its amount net of the money put in; no 累計 chip.
  check(/(?:▲|▼|持平) ?\d+\.\d{2}% [+−]?NT\$[\d,]+ · 近 7 天/.test(band) && !band.includes('累計'), `the 7-day move as one capsule, got ${band}`);
  check(['up', 'down', 'flat'].includes((await poster.getAttribute('data-tone')) ?? ''), 'the poster glows in the colour of the 7-day move');
  // The poster carries no rule or drift line any more: the warnings sit right under it, the drift on Allocation.
  check(!/規則：|最大偏離|推播設定/.test(band) && (await poster.getByRole('link', { name: /warning/ }).count()) === 0, `no rules or drift line on the poster, got ${band}`);
  // It offers the refresh and draws the line of both pools' rise and fall; no closes' date, legend, ⓘ or expand button.
  check(!/收盤價至|兩個資金池的漲跌幅/.test(band) && (await poster.getByRole('button', { name: /Refresh the latest data/ }).count()) === 1, `the refresh button and no closes' date or legend on the poster, got ${band}`);
  check((await poster.locator('details.info, .hero-expand').count()) === 0, 'no ⓘ or expand button on the poster');
  check(!(await poster.locator('.refresh-data p').isVisible()), 'the refresh note waits until a run is asked for');
  const lineName = await poster.getByRole('img', { name: /Rise and fall of both pools since \d{4}-\d{2}-\d{2}, now [+−]?\d+\.\d{2}%/ }).getAttribute('aria-label');
  check(Boolean(lineName) && (await poster.locator('.hero-dot').count()) === 1, `the line names the return since the start and ends in today's dot, got ${lineName}`);
  check((await poster.locator('path.hero-line').getAttribute('d'))?.startsWith('M0 '), 'the line starts at the left edge');
  // The rules as one row, closed by default: the worst state's badge and count; a tap opens the tiles.
  const fold = page.locator('#rule-board details.rule-fold');
  if ((await fold.count()) > 0) {
    const summary = (await fold.locator('summary').innerText()).replace(/\s+/g, ' ');
    check(!(await fold.evaluate((details) => details.open)) && /規則 ?(?:\d+ 項需處理|\d+ 項注意|全部正常)/.test(summary), `the rules folded to one row, got ${summary}`);
    await fold.locator('summary').click();
    check(await fold.locator('.alert-tile').first().isVisible(), 'a tap opens the rule tiles');
    await fold.locator('summary').click();
  }
  const headings = await page.locator('main h2').allInnerTexts();
  const order = ['Value at Risk', 'Watchlist', 'Coming week', 'Allocation, regular pool', 'Windfall progress', 'Actual vs plan'];
  const at = order.map((heading) => headings.findIndex((text) => text.startsWith(heading)));
  check(at.every((index, i) => index >= 0 && (i === 0 || index > (at[i - 1] ?? -1))), `the PRD order, got ${headings.join(' | ')}`);
  check(!headings.some((heading) => heading.startsWith('與目標權重的偏離')), 'the drift bars are on Allocation only');
  check(/Deployed [^\n]*NT\$[\d,]+ [\d.]+%/.test(await fact('Deployed')) && /NT\$[\d,]+/.test(await fact('Waiting as cash')), `windfall deployed and waiting, got ${await fact('Deployed')} / ${await fact('Waiting as cash')}`);
  check(text.includes('尚無分批計畫。'), 'no windfall plan, since the demo was put back');
  check(text.includes('Weekly review push'), 'the coming week lists the review');
  // The rule warnings left the dashboard on 2026-11-19 (Hugo): only the rules row stays, linking to their page.
  check((await page.locator('#proposals').count()) === 0 && (await page.locator('#rule-board a[href="/proposals"]').count()) === 1, 'no warnings panel on the dashboard, a link to it from the rules row');
  await snap('dashboard');
  await page.setViewportSize({ width: 1280, height: 1500 });
  await docShot('dashboard', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // An old link to a warning on the dashboard goes on to the warnings' own page.
  await page.goto(`${BASE}/#proposals`);
  await page.waitForURL(`${BASE}/proposals`);
  check((await page.locator('#proposals').innerText()).includes('Monthly contribution'), 'the standing warning, with its dismiss button');
  // A standing warning stays: checking the rules again keeps it, with the same number.
  const id = await page.locator('#proposals .alert-tile').first().getAttribute('id');
  await page.locator('#proposals').getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\/proposals\?saved=checked/);
  check((await page.locator(`#${id}`).count()) === 1, 'the warning still stands');
  await page.goto(`${BASE}/`);
  await chooseTheme('dark');
  await page.reload();
  await page.locator('.chart-donut svg').waitFor();
  await snap('dashboard-dark');
  await chooseTheme('light');
});

await step('account and search: the poster\'s person and search buttons open 帳號 and 搜尋; the search finds a page, a holding and the VaR', async () => {
  await page.goto(`${BASE}/`);
  const tools = page.locator('#this-week .hero-tools');
  check((await tools.getByRole('link', { name: /帳號/ }).getAttribute('href')) === '/account' && (await tools.getByRole('link', { name: /搜尋/ }).getAttribute('href')) === '/search', 'the poster links 帳號 and 搜尋');
  // Lent to the shell as sheets that stay open: a page opened in the sheet without `sheet=` closes it (ios/Shell staysInSheet).
  for (const name of [/帳號/, /搜尋/]) check(/[?&]sheet=/.test((await tools.getByRole('link', { name }).getAttribute('data-shell-sheet')) ?? ''), `${name} opens a sheet that stays`);
  await page.goto(`${BASE}/account`);
  const account = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  check(/owner@example\.com/.test(account) && account.includes('家人共用') && account.includes('尚未開放') && account.includes('登出'), `the account page, got ${account}`);
  await page.goto(`${BASE}/search`);
  const field = page.getByRole('searchbox');
  check(await field.evaluate((input) => document.activeElement === input), 'the field has the keyboard at once');
  await field.fill('風險');
  await page.getByRole('link', { name: /風險值（整個投資組合）/ }).waitFor();
  check((await page.getByRole('link', { name: /壓力測試/ }).count()) > 0, 'risk also finds the stress test');
  await field.fill('2330');
  await page.getByRole('link', { name: /2330/ }).first().waitFor();
  await snap('search');
});

await step('appearance: 淺色 by default whatever the phone, 深色 and 自動 from 帳號, kept across a reload, the browser bar coloured', async () => {
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const barColour = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content'));
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.evaluate(() => localStorage.removeItem('theme'));
  // A dark phone no longer turns the app dark by itself.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${BASE}/account`);
  const group = page.getByRole('group', { name: /外觀/ });
  await group.waitFor();
  check((await theme()) === 'light' && (await group.getByRole('button', { name: /^淺色/ }).getAttribute('aria-pressed')) === 'true', `light by default on a dark phone, got ${await theme()}`);
  const light = await ground();
  await group.getByRole('button', { name: /^深色/ }).click();
  check((await theme()) === 'dark' && (await ground()) !== light && (await barColour()) === '#101613', `dark at once, got ${await theme()} ${await barColour()}`);
  // Marked before the first paint on the next load: the earliest look at <html> already says dark.
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement.dataset.theme !== undefined);
  check((await theme()) === 'dark', 'still dark after a reload, from the first paint');
  await group.waitFor();
  check((await group.getByRole('button', { name: /^深色/ }).getAttribute('aria-pressed')) === 'true', 'the switch shows the choice');
  await page.setViewportSize({ width: 390, height: 844 });
  await snap('account-dark-phone', page, false);
  await page.setViewportSize({ width: 1280, height: 900 });
  // 自動 follows the phone, both ways, without a reload.
  await group.getByRole('button', { name: /^自動/ }).click();
  check((await theme()) === 'dark', 'auto on a dark phone is dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await group.getByRole('button', { name: /^淺色/ }).click();
  check((await theme()) === 'light' && (await barColour()) === '#fafbfa', 'back to light');
  await page.emulateMedia({ colorScheme: 'light' });
});

await step('red flags: every indicator by company, coverage, an entry that scans again and a review prompt, the settings logged (N3)', async () => {
  await page.goto(`${BASE}/red-flags`);
  await page.getByRole('heading', { level: 1, name: '紅旗指標' }).waitFor();
  await page.locator('main .chart svg').waitFor();
  const table = page.locator('main table').first();
  const aapl = (await table.locator('tr', { hasText: 'AAPL' }).innerText()).replace(/\s+/g, ' ');
  const tsmc = (await table.locator('tr', { hasText: '2330' }).innerText()).replace(/\s+/g, ' ');
  // AAPL: its invented auditor change makes it amber now; governance does not apply, no feed covers its penalties.
  check(/Amber[\s\S]*88%[\s\S]*7 \/ 8[\s\S]*Auditor change[\s\S]*自 2026-10-11 起綠燈/.test(aapl), `AAPL amber, 7 of 8 covered, got ${aapl}`);
  // 2330: every indicator covered, its governance tier from the seed's entry.
  check(/Green[\s\S]*100%[\s\S]*9 \/ 9/.test(tsmc), `2330 green and fully covered, got ${tsmc}`);
  check((await body()).includes('紅旗指標') && (await body()).includes('覆蓋率'), 'Chinese labels');
  await snap('red-flags');
  await docShot('red-flags', page);

  // A company: each indicator with what it read; Beneish and Altman worked out from the demo filings.
  await page.getByRole('link', { name: 'AAPL', exact: true }).click();
  await page.waitForURL('**/red-flags?t=AAPL');
  check((await fact('Industry')).includes('Electronic Computers') && (await fact('Industry')).includes('Altman Z'), `a manufacturer, got ${await fact('Industry')}`);
  const rows = await page.locator('main table').first().innerText();
  check(/Beneish M-Score[\s\S]*Green[\s\S]*−?\d\.\d\d[\s\S]*截至 2026-06-30 的近四季，對照 2025-06-30/.test(rows), `Beneish from the demo filings, got ${rows}`);
  check(/Auditor change[\s\S]*Amber[\s\S]*2026-10-20 · 8-K Item 4\.01/.test(rows), 'the invented 8-K listed');
  check(/Governance rating[\s\S]*Does not apply/.test(rows) && /Environmental penalties[\s\S]*No data/.test(rows), 'governance n/a, penalties uncovered');
  await page.getByText('Beneish M, worked out').click();
  check(/M = -4\.84 \+ 0\.92 × DSRI [\d.]+ \+ /.test(await page.locator('.formula').first().innerText()), 'the M formula with its figures');
  await snap('red-flags-aapl');

  // An entry for 2330, still held (the CSV import sold AAPL): a penalty found. The company is
  // scanned again, so the rules read it now: amber after green scans prompts a review.
  await page.goto(`${BASE}/red-flags?t=2330`);
  await page.locator('#entries select[name=indicator]').selectOption('environmental_penalties');
  await page.fill('#entries input[name=value]', '1');
  await page.fill('#entries input[name=note]', 'demo: one penalty');
  await page.locator('#entries button[type=submit]', { hasText: 'Add entry' }).click();
  await page.waitForURL('**/red-flags?t=2330&saved=entry**');
  check((await fact('Light')).includes('Amber') && (await fact('Last scan')).includes(taipeiToday), `amber and scanned today, got ${await fact('Light')} / ${await fact('Last scan')}`);
  check((await page.locator('#entries').innerText()).includes('demo: one penalty'), 'the entry listed');
  await page.goto(`${BASE}/proposals`);
  await page.getByRole('button', { name: /Check the rules now/ }).click();
  await page.waitForURL(/\?saved=checked/);
  const flagged = await warning('Red flag worsens');
  const review = (await flagged.innerText()).replace(/\s+/g, ' ');
  check(review.includes('2330 的紅旗燈號轉差') && review.includes(`2330：綠燈 → 黃燈，自 ${taipeiToday}`) && review.includes('不產生下單清單'), `the review prompt, got ${review}`);
  await flagged.getByRole('button', { name: /忽略/ }).click();
  await page.waitForURL(/\?saved=dismissed/);

  // The entry deleted: the edit history keeps it, and 2330 is green again.
  await page.goto(`${BASE}/red-flags?t=2330`);
  await page.locator('#entries button', { hasText: 'Delete' }).first().click();
  await page.waitForURL('**/red-flags?t=2330&saved=deleted**');
  check((await fact('Light')).includes('Green'), `green again, got ${await fact('Light')}`);
  await page.goto(`${BASE}/history`);
  check(/Red flag entry[\s\S]*2330 環境裁罰/.test(await body()), 'the deleted entry in the edit history');

  // An excluded industry turns 2330 red at once; the setting is logged, then put back.
  await page.goto(`${BASE}/red-flags`);
  await page.fill('#settings textarea[name=industries]', '半導體');
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/red-flags?saved=settings**');
  check(/Red[\s\S]*Excluded business/.test(await page.locator('main table').first().locator('tr', { hasText: '2330' }).innerText()), '2330 red on the exclusion list');
  // From a fresh address, so the redirect after saving is a new one to wait for.
  await page.goto(`${BASE}/red-flags`);
  await page.fill('#settings textarea[name=industries]', '');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/red-flags?saved=settings**');
  check((await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`), 'checked today');

  // Beside F12's watchlist: the light on the Valuation page and the dashboard.
  await page.goto(`${BASE}/holdings#valuation`);
  check(/AAPL[\s\S]*Amber/.test(await page.locator('#valuation table').first().innerText()), 'the light on the watchlist');
  await page.goto(`${BASE}/`);
  check(/AAPL [^\n]*黃燈，覆蓋 88%/.test(await page.locator('#dashboard-watchlist').innerText()), 'the light on the dashboard');
});

await step('look-through: every fund opened up, TSMC through VT, 00692 and held directly, countries, sectors, the funds and their overlap (F14)', async () => {
  await page.goto(`${BASE}/look-through`);
  await page.getByRole('heading', { level: 1, name: '合併透視' }).waitFor();
  await page.locator('.chart-treemap svg').waitFor();
  const tsmc = (await page.locator('#companies tr', { hasText: 'Taiwan Semiconductor' }).innerText()).replace(/\s+/g, ' ');
  // The seed's invented files: 52.5% of 00692 and 1.6% of VT are TSMC; 2330 is also held directly.
  check(/台灣 · 資訊科技/.test(tsmc) && ['00692 NT$', '直接持有 NT$', 'VT NT$'].every((route) => tsmc.includes(route)), `TSMC by route, got ${tsmc}`);
  check((await fact('Looked through')).match(/\d+\.\d%/) !== null, `the share looked through, got ${await fact('Looked through')}`);
  check(/00692 × VT\s+1\.6%/.test(await page.locator('#overlaps').innerText()), 'the overlap of 00692 and VT');
  const countries = await page.locator('#countries').innerText();
  check(countries.includes('Taiwan') && countries.includes('台灣') && countries.includes('Funds not looked through'), `countries, got ${countries}`);
  check((await page.locator('#sectors').innerText()).includes('Information Technology'), 'sectors');
  const funds = await page.locator('#funds').innerText();
  check(/VT[\s\S]*2026-09-30 · 示範資料 · 8 檔[\s\S]*股利預扣 30%/.test(funds) && /BNDW[\s\S]*None: counted whole/.test(funds), `the funds, got ${funds}`);
  check((await body()).includes('合併透視') && (await body()).includes('公司曝險'), 'Chinese labels');
  await snap('look-through');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('look-through', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // The map from TWSE industries to GICS sectors is a logged setting.
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/look-through?saved=settings**');
  check((await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`), 'the map checked today');
});

await step('sectors: the heatmap of returns by period, one market at a time, the treemap of exposure with a sector\'s companies, the bubbles, the settings logged (N7)', async () => {
  await page.goto(`${BASE}/sectors`);
  await page.getByRole('heading', { level: 1, name: '產業熱圖' }).waitFor();
  await page.locator('.chart-heatmap svg').waitFor();
  // run.sh moves the seed's weekly closes to end on the last Friday on or before today.
  check((await body()).includes(`收盤價至 ${SECTORS_AS_OF} ·`), `the seed's newest weekly close, moved to ${SECTORS_AS_OF}`);
  const returns = await page.locator('#sector-returns').innerText();
  check(/Information Technology 資訊科技 美 · XLK(\s+[+−]\d+\.\d%){5}/.test(returns) && /Information Technology 資訊科技 台 · ELECTRONIC/.test(returns), `both markets' tech rows, every period, got ${returns}`);
  const materials = /Materials 原物料 台 · ([A-Z, ]+)/.exec(returns)?.[1].split(', ') ?? [];
  check(['CEMENT', 'PLASTICS', 'CHEMICAL'].every((id) => materials.includes(id)), `a sector of several Taiwan indices, got ${materials}`);
  await snap('sectors-heatmap');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('sectors', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await pick(/Market/, /Taiwan/);
  await page.waitForURL('**/sectors?*market=TW*');
  check(!(await page.locator('#sector-returns').innerText()).includes(' 美 · '), 'Taiwan alone');

  // The treemap: exposure from the look-through, coloured by the chosen period; a sector lists its companies.
  await pick(/Chart/, /Treemap/);
  await page.waitForURL('**/sectors?view=treemap*');
  await page.locator('.chart-treemap svg').waitFor();
  const exposure = await page.locator('#sector-exposure').innerText();
  check(/Information Technology 資訊科技\s+NT\$[\d,]+\s+[\d.]+%/.test(exposure), `tech exposure, got ${exposure}`);
  await page.locator('#sector-exposure').getByRole('link', { name: /Information Technology/ }).click();
  await page.waitForURL('**/sectors?*sector=Information*');
  check(/NT\$[\d,]+/.test(await page.locator('#sector-companies').innerText()), 'the companies behind the sector');
  await snap('sectors-treemap');

  // The bubbles: 1-year return against volatility, with the portfolio's point.
  await pick(/Chart/, /Bubbles/);
  await page.waitForURL('**/sectors?view=bubble*');
  await page.locator('.chart-bubbles svg').waitFor();
  check(/Portfolio, by exposure[^\n]*\s+[+−]\d+\.\d%\s+\d+\.\d%/.test(await page.locator('#sector-risk').innerText()), 'the portfolio\'s point');
  await snap('sectors-bubbles');
  check((await body()).includes('產業熱圖') && (await body()).includes('波動度'), 'Chinese labels');

  // The colour convention and the index map are a logged setting.
  await page.goto(`${BASE}/sectors`);
  await page.locator('#settings select[name=colour]').selectOption('green_up');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/sectors?saved=settings**');
  check((await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`) && (await page.locator('#settings select[name=colour]').inputValue()) === 'green_up', 'saved and checked today');
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*sectors/.test(await body()), 'the setting in the edit history');
});

await step('volatility: the score of the demo series over the year in few words, its components folded, no score from figures too old, the settings logged; the event calendar (N8)', async () => {
  await page.goto(`${BASE}/volatility`);
  await page.getByRole('heading', { level: 1, name: '波動警報' }).waitFor();
  await page.locator('.chart-figure svg').waitFor();
  // run.sh moves the seed's closes, 172 days of them, to end two to three weeks ago, more than 5 days: too old to score today.
  check((await body()).includes('Data too old'), 'figures too old leave no score');
  const firstClose = new Date(Date.parse(VOLATILITY_AS_OF) - 172 * 86_400_000).toISOString().slice(0, 10);
  const chart = (await page.locator('.chart-figure [role=img]').getAttribute('aria-label')) ?? '';
  check(chart.includes(`${firstClose} 至 ${VOLATILITY_AS_OF} 的波動分數`), `the history of the demo series, ${firstClose} to ${VOLATILITY_AS_OF}, got ${chart}`);
  await page.locator('summary', { hasText: '成分' }).click();
  const table = await page.locator('#volatility-components').innerText();
  check(/VIX\/VIX3M/.test(table) && /TW VIX 臺指VIX/.test(table) && /old 舊/.test(table), `the components, short, the old ones marked, got ${table}`);
  await snap('volatility');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('volatility', page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // The figures are a logged setting, folded; a fall is typed in percent.
  await page.locator('#settings > summary').click();
  await page.locator('#settings input[name=taiex_drawdown_panic]').fill('30');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/volatility?saved=settings**');
  check((await page.locator('#settings input[name=taiex_drawdown_panic]').inputValue()) === '30' && (await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`), 'saved, open, and checked today');
  await page.locator('#settings input[name=taiex_drawdown_panic]').fill('25');
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/volatility?saved=settings**');
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*volatility/.test(await body()), 'the setting in the edit history');

  // The event calendar (step 2): a central bank meeting of this run's own (the migration's are 2026's, and the page lists
  // only coming events), an election typed in and deleted, logged.
  const [meetingDay, electionDay] = [taipeiDay(7), taipeiDay(14)];
  const added = await asJob('market_events', { method: 'POST', body: JSON.stringify({ kind: 'cbc', event_date: meetingDay, event_time: '14:00', name_en: "Taiwan's central bank meeting (e2e)", name_zh: '央行理監事會議（e2e）', source: 'typed' }) });
  check(added.ok, `a coming central bank meeting saved, got ${added.status}`);
  const [meeting] = await added.json();
  try {
    await page.goto(`${BASE}/volatility#events`);
    const coming = await page.locator('#event-list').innerText();
    check(new RegExp(`${meetingDay.slice(5)} 14:00\\s+Taiwan's central bank meeting \\(e2e\\) 央行理監事會議`).test(coming), `the central bank meeting at its Taipei time, got ${coming}`);
    await page.locator('#events summary', { hasText: 'Add' }).click();
    await page.locator('#event-form input[name=date]').fill(electionDay);
    await page.locator('#event-form input[name=time]').fill('20:00');
    await page.locator('#event-form input[name=name]').fill('e2e election 選舉');
    await page.locator('#event-form button[type=submit]').click();
    await page.waitForURL('**/volatility?saved=event**');
    const listed = await page.locator('#event-list').innerText();
    check(new RegExp(`${electionDay.slice(5)} 20:00[\\s\\S]*e2e election 選舉`).test(listed), `the election listed at its Taipei time, got ${listed}`);
    await snap('volatility-events');
    const row = page.locator('#event-list tr', { hasText: 'e2e election' });
    await row.locator('summary').click();
    await row.getByRole('button', { name: /Delete/ }).click();
    await page.waitForURL('**/volatility?saved=event-deleted**');
    // The meeting is still coming, so the list is still drawn.
    check(!(await page.locator('#event-list').innerText()).includes('e2e election'), 'the election deleted');
    await page.goto(`${BASE}/history`);
    check(/Market event[\s\S]*e2e election/.test(await body()), 'the deleted event in the edit history');
  } finally {
    check((await asJob(`market_events?id=eq.${meeting.id}`, { method: 'DELETE' })).ok, 'the central bank meeting removed');
  }
});

await step('breaking news: an alert saved by the job is listed with its outlets and headline and pushed once; its settings are logged (N8 step 4)', async () => {
  const rest = (path, init = {}) => fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/${path}`, { ...init, headers: { apikey: SECRET_KEY, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  await page.goto(`${BASE}/volatility#news`);
  check((await page.locator('#news').innerText()).includes('None yet'), 'no breaking news yet');
  const alert = { topic: 'war', sources: 49, baseline: 8, window_hours: 3, headlines: [{ title: 'e2e: strikes on a capital', source: 'CNBC', url: 'https://example.com/a', at: new Date().toISOString() }] };
  check((await rest('news_alerts', { method: 'POST', body: JSON.stringify(alert) })).ok, 'the alert saved as the job would');
  try {
    await page.reload();
    const list = await page.locator('#news-list').innerText();
    check(/War or strikes 戰爭／空襲 · 49 e2e: strikes on a capital/.test(list), `the alert listed, got ${list}`);
    await snap('volatility-news');
    // The push job plans it once, at once (push_in_quiet_hours), as kind news.
    const notify = () => promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/notify.ts'], { cwd: REPO, timeout: 120_000, env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY } });
    await notify();
    await notify();
    const planned = await (await rest('notifications?select=title,body,url&kind=eq.news')).json();
    check(planned.length === 1 && planned[0].title === '前沿新聞：戰爭／空襲' && planned[0].body.startsWith('3 小時內 49 家媒體報導 · e2e: strikes on a capital (CNBC)') && planned[0].url === '/volatility#news', `pushed once, got ${JSON.stringify(planned)}`);
    // The thresholds and terms are a logged setting.
    await page.locator('#news > details > summary', { hasText: 'Settings' }).click();
    await page.locator('#news-settings input[name=minSources]').fill('12');
    await page.locator('#news-settings button[type=submit]').click();
    await page.waitForURL('**/volatility?saved=news**');
    check((await page.locator('#news-settings input[name=minSources]').inputValue()) === '12', 'the outlets needed saved');
    await page.locator('#news-settings input[name=minSources]').fill('10');
    await page.locator('#news-settings button[type=submit]').click();
    await page.waitForURL('**/volatility?saved=news**');
  } finally {
    // The push stays in the log: the job's key may not delete one.
    check((await rest('news_alerts?topic=eq.war', { method: 'DELETE' })).ok, 'the alert removed');
  }
});

await step('dividends: the push job asks once on the day a dividend is paid', async () => {
  const saved = await asJob('dividend_events', { method: 'POST', body: JSON.stringify([{ ticker: '2330', ex_date: taipeiDay(-20), pay_date: taipeiDay(0), amount: 7, currency: 'TWD', source: 'finmind' }]) });
  check(saved.ok, `a dividend saved as the job would, got ${saved.status}`);
  const [event] = await saved.json();
  try {
    const notify = () => promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/notify.ts'], { cwd: REPO, timeout: 120_000, env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY } });
    await notify();
    await notify();
    const planned = await (await asJob('notifications?select=key,title,body,url&kind=eq.dividend')).json();
    check(planned.length === 1 && planned[0].key === `${event.id}:regular` && planned[0].title === '2330 配息', `pushed once, got ${JSON.stringify(planned)}`);
    check(new RegExp(`^${taipeiDay(0)} 發放，約 NT\\$[\\d,]+：要記一筆股利嗎？$`).test(planned[0].body) && planned[0].url === `/cash-flows/new?dividend=${event.id}&pool=regular`, `a title and one line, opening the form, got ${JSON.stringify(planned)}`);
  } finally {
    check((await asJob(`dividend_events?id=eq.${event.id}`, { method: 'DELETE' })).ok, 'the dividend removed');
  }
});

await step('volatility alert: a score crossing 8 raises the panic warning, explained, with its push through the quiet hours and its row in the alert record (N8 step 3)', async () => {
  const rest = (path, init = {}) => fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/${path}`, { ...init, headers: { apikey: SECRET_KEY, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  const yesterday = new Date(Date.parse(`${taipeiToday}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const scores = [
    { score_date: yesterday, score: 5.0, mean: 4.44, coverage: 1, components: [] },
    { score_date: taipeiToday, score: 8.6, mean: 8.44, coverage: 1, components: [] },
  ];
  check((await rest('volatility_scores', { method: 'POST', body: JSON.stringify(scores), headers: { prefer: 'resolution=merge-duplicates' } })).ok, 'the two scores saved');
  try {
    await page.goto(`${BASE}/proposals`);
    await page.getByRole('button', { name: /Check the rules now/ }).click();
    await page.waitForURL(/\?saved=checked/);
    const proposal = await warning('Volatility alert');
    const text = (await proposal.innerText()).replace(/\s+/g, ' ');
    check(text.includes('Volatility alert') && text.includes('恐慌：賣出 VIX 避險') && text.includes(`波動分數 8.6（${taipeiToday}）≥ 8 · 自 ${taipeiToday} 起恐慌`), `the panic warning explained, got ${text}`);
    check(/預算為一般投入資金池的 5%，NT\$[\d,]+ · 由戰略現金支應 NT\$[\d,]+/.test(text) && text.includes('依目標權重買進核心股票類別'), `its budget and buys, got ${text}`);
    await snap('volatility-alert');
    // Rules page: both rules on, the switch for the quiet hours shown.
    await page.goto(`${BASE}/rules`);
    const rules = await body();
    // Each rule's form is folded under it: its switch is there, ticked, though not on screen.
    const quietSwitch = page.locator('input[name=threshold_push_in_quiet_hours]');
    check(rules.includes('波動警報') && rules.includes('波動避險') && (await quietSwitch.count()) === 1 && (await quietSwitch.isChecked()), 'the two rules and the quiet-hours switch on the Rules page');
    // The alert record follows it from today.
    await page.goto(`${BASE}/volatility#shadow`);
    await page.locator('#shadow summary', { hasText: 'Warnings' }).click();
    const record = await page.locator('#shadow-list').innerText();
    check(record.includes(taipeiToday) && /Panic[\s\S]*8\.6/.test(record), `the alert record lists it, got ${record}`);
  } finally {
    // Leave the steps after this one as they were: no alert, no scores.
    check((await rest('proposals?rule_id=eq.VOLATILITY_ALERT', { method: 'DELETE' })).ok, 'the warning removed');
    check((await rest(`volatility_scores?score_date=in.(${yesterday},${taipeiToday})`, { method: 'DELETE' })).ok, 'the scores removed');
  }
});

await step('monte carlo: the fan around the saved plan, the median and the range, the chance of a goal, today\'s money or nominal, the goal and an expected windfall as logged settings, the windfall paced and accelerated as F3 runs it (F5)', async () => {
  await page.goto(`${BASE}/monte-carlo`);
  await page.getByRole('heading', { level: 1, name: '蒙地卡羅' }).waitFor();
  await page.locator('.chart-figure svg').first().waitFor();
  const text = await body();
  check(/Median in year \d+/.test(text) && /10,000 條路徑/.test(text), `the median and the paths, got ${text.slice(0, 400)}`);
  check(/抽樣自 20\d\d-\d\d 至 20\d\d-\d\d（\d+ 個月），每次連續抽 3 個月/.test(text), 'the history the months are drawn from');
  await page.getByText('The marks, as a table').click();
  check(await page.locator('details table').first().isVisible(), 'the marks table');
  await snap('monte-carlo');
  await page.setViewportSize({ width: 1280, height: 1500 });
  await docShot('monte-carlo', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Nominal values are larger than today's money (inflation over the plan's years).
  const real = Number((/Median in year \d+[^N]*NT\$([\d,]+)/.exec(text) ?? [])[1]?.replace(/,/g, ''));
  await pick(/Values/, /Nominal/);
  await page.waitForURL('**/monte-carlo?basis=nominal');
  const nominal = Number((/Median in year \d+[^N]*NT\$([\d,]+)/.exec(await body()) ?? [])[1]?.replace(/,/g, ''));
  check(real > 0 && nominal > real, `nominal ${nominal} above today's money ${real}`);

  // A goal gives the chance of reaching it; a blank one takes it away.
  await page.goto(`${BASE}/monte-carlo`);
  await page.locator('#settings input[name=target]').fill('1');
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/monte-carlo?saved=settings**');
  check(/Chance of reaching the goal[^%]*100\.0%/.test(await body()), 'every path reaches NT$1');
  check(await page.locator('#settings input[name=target]').inputValue() === '1', 'the goal kept');
  await page.locator('#settings input[name=windfallAmount]').fill('1200000');
  await page.locator('#settings button[type=submit]').click();
  await page.locator('#settings [role=alert]').first().waitFor();
  check((await page.locator('#settings').innerText()).includes('YYYY-MM'), 'the month asked for with an amount');
  check((await body()).includes('蒙地卡羅') && (await body()).includes('達成目標的機率'), 'Chinese labels');

  // An expected windfall runs as F3 runs it: paced by CAPE when the tranches are blank, its own part of the median, the goal with and without it.
  // The refused form starts afresh, so the amount is typed again.
  await page.locator('#settings input[name=windfallAmount]').fill('1200000');
  await page.locator('#settings input[name=windfallMonth]').fill('2027-06');
  await page.locator('#settings input[name=windfallTranches]').fill('');
  await page.locator('#settings button[type=submit]').click();
  await page.locator('#windfall').getByText(/預期大額資金：NT\$/).waitFor();
  const windfall = await page.locator('#windfall').innerText();
  check(/預期大額資金：NT\$1,200,000/.test(windfall), `the expected windfall named, got ${windfall.slice(0, 300)}`);
  check(/分 \d+ 個月：(分批規則依今天 CAPE 百分位|尚未載入 CAPE)/.test(windfall), `paced by the windfall plan's rule, got ${windfall.slice(0, 400)}`);
  check(/Paths where the 15% tier fired/.test(windfall) || /未加速/.test(windfall), 'acceleration shown, or why it is off');
  check(windfall.includes('Without the windfall') && windfall.includes('不含大額資金'), 'the goal without the windfall');
  await snap('monte-carlo-windfall');
  // Put the demo back for the steps that follow: no expected windfall.
  await page.locator('#settings input[name=windfallAmount]').fill('');
  await page.locator('#settings input[name=windfallMonth]').fill('');
  await page.locator('#settings button[type=submit]').click();
  await page.locator('#windfall').getByText('模擬中尚未納入大額資金').waitFor();
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*monte_carlo/.test(await body()), 'the setting in the edit history');
});

await step('timeline: the plan, the Monte Carlo band and the actuals on one chart, the phases and a later goal with its chance, the goals logged (F1)', async () => {
  await page.goto(`${BASE}/timeline`);
  await page.getByRole('heading', { level: 1, name: '人生時間軸' }).waitFor();
  await page.locator('.chart-figure svg').first().waitFor();
  const text = await body();
  check(/Actual now[^]*Plan this month \(F2\)/.test(text), `the actual and the plan, got ${text.slice(0, 500)}`);
  check(/Accumulation 累積期/.test(text), 'the accumulation phase');
  await snap('timeline');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await docShot('timeline', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // A goal with an amount gets the plan's value and the chance of reaching it that month.
  await page.locator('#goals textarea[name=goals]').fill('2046-05 | 3000000 | House 購屋頭期款\n2040-01 |  | Milestone 里程碑');
  await page.locator('#goals button[type=submit]').click();
  await page.waitForURL('**/timeline?saved=goals**');
  const goals = await page.locator('section', { has: page.getByRole('heading', { name: /Goals against the plan/ }) }).first().innerText();
  check(/2040-01\s+Milestone/.test(goals) && /2046-05\s+House[^]*NT\$3,000,000/.test(goals), `both goals in date order, got ${goals}`);
  check(/\d+%/.test((await page.locator('table').filter({ hasText: 'Chance' }).first().innerText())), 'the chance of the goal');
  // A line that is not a goal is refused with the format shown.
  await page.locator('#goals textarea[name=goals]').fill('soon | x');
  await page.locator('#goals button[type=submit]').click();
  await page.locator('#goals [role=alert]').first().waitFor();
  check(/YYYY|month|月份/.test(await page.locator('#goals').innerText()), 'the format asked for');
  check((await body()).includes('人生時間軸') && (await body()).includes('目標與計畫對照'), 'Chinese labels');
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*timeline/.test(await body()), 'the setting in the edit history');
});

await step('stress test: three historical scenarios on today\'s holdings with the deepest fall in % and NT$, months to recover and the F3 tiers; a shock of your own (F10)', async () => {
  await page.goto(`${BASE}/stress`);
  await page.getByRole('heading', { level: 1, name: '壓力測試' }).waitFor();
  await page.locator('.chart-figure svg').first().waitFor();
  const summary = await page.locator('table').first().innerText();
  check(/2008 global financial crisis[^\n]*[−-]\d+\.\d%/.test(summary) && /2020 COVID crash/.test(summary) && /2022 rate shock/.test(summary), `three scenarios with their falls, got ${summary}`);
  const gfc = /2008 global financial crisis[^\n]*/.exec(summary)?.[0] ?? '';
  const fall = Number((/[−-](\d+\.\d)%/.exec(gfc) ?? [])[1]);
  check(fall > 5 && fall < 60, `2008's fall is plausible for a core-satellite mix, got ${gfc}`);
  check(/15%/.test(gfc), `the 2008 gauge fall fires F3's 15% tier, got ${gfc}`);
  await snap('stress');
  await page.setViewportSize({ width: 1280, height: 1500 });
  await docShot('stress', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await pick(/Scenario/, /2022 rate shock/);
  await page.waitForURL('**/stress?s=rates_2022');
  await page.locator('#stress-detail .chart-figure svg').waitFor();
  check((await page.locator('#stress-detail').innerText()).includes('F3 tier'), 'the tiers table');
  // A shock of your own: all stocks fall 30%, then the expected returns bring the portfolio back.
  await pick(/Scenario/, /Your own/);
  await page.waitForURL('**/stress?s=custom');
  await page.locator('#custom input[name=shock_us_global_equity]').fill('-60');
  await page.locator('#custom button[type=submit]').click();
  await page.waitForURL('**/stress?s=custom&shock_*');
  check(/Your own shock[^\n]*[−-]\d+\.\d%/.test(await page.locator('table').first().innerText()), 'the custom row');
  check((await body()).includes('壓力測試') && (await body()).includes('最大回撤'), 'Chinese labels');
});

await step('efficient frontier: the curve, the capital market line and the tangent portfolio, the current and target mixes, weights along the curve, correlations; the rate and bounds logged (F7)', async () => {
  await page.goto(`${BASE}/frontier`);
  await page.getByRole('heading', { level: 1, name: '效率前緣' }).waitFor();
  await page.locator('.chart-figure svg').first().waitFor();
  const text = await body();
  check(/Tangent \(best Sharpe\)/.test(text) && /Minimum variance/.test(text) && /Current mix/.test(text) && /Target mix/.test(text), `the four portfolios, got ${text.slice(0, 600)}`);
  const weights = await page.locator('#frontier-weights table').first().innerText();
  check(/US \/ global equity/.test(weights) && /\d+\.\d%/.test(weights), `the weights by class, got ${weights}`);
  await page.locator('#frontier-correlation svg').waitFor();
  check((await page.locator('#frontier-correlation').innerText()).includes('1.00'), 'the correlation of a class with itself');
  // Taiwan stocks, scored from 2330 (F6), is in the frontier on 2330's returns; US stocks, NVDA without history, is left out.
  const scores = await savedEstimates();
  const scored = await page.locator('.alert-group', { hasText: '依持股自動評分' }).innerText();
  check(scores.tw_stocks?.expected_return !== null && scored.includes('Taiwan stocks') && scored.includes(pctText(scores.tw_stocks.expected_return)), `the scored class as a tile, got ${scored}`);
  check(/Taiwan stocks/.test(weights) && (await page.locator('.alert-group', { hasText: '未納入' }).innerText()).includes('US stocks'), 'Taiwan stocks in the weights, US stocks left out');
  await snap('frontier');
  await page.setViewportSize({ width: 1280, height: 1900 });
  await docShot('frontier', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Bounds that cannot sum to 100% are refused; a valid change is saved, checked and logged.
  await page.locator('#settings textarea[name=bounds]').fill('us_global_equity = 0 - 30\ntw_market_cap = 0 - 30');
  await page.locator('#settings button[type=submit]').click();
  await page.locator('#settings [role=alert]').first().waitFor();
  await page.goto(`${BASE}/frontier`);
  await page.locator('#settings input[name=riskFree]').fill('2');
  await page.locator('#settings input[name=checked]').check();
  await page.locator('#settings button[type=submit]').click();
  await page.waitForURL('**/frontier?saved=settings**');
  check((await page.locator('#settings').innerText()).includes(`上次 ${taipeiToday}`) && (await page.locator('#settings input[name=riskFree]').inputValue()) === '2', 'saved and checked today');
  check((await body()).includes('效率前緣') && (await body()).includes('切線組合'), 'Chinese labels');
  await page.goto(`${BASE}/history`);
  check(/Setting[\s\S]*frontier/.test(await body()), 'the setting in the edit history');
});

await step('attribution: the portfolio against the SAA benchmark by asset class, the effects adding up, the waterfall, the quadrant and the months; level 2 by sector (N2)', async () => {
  await page.goto(`${BASE}/attribution`);
  await page.getByRole('heading', { level: 1, name: '績效歸因' }).waitFor();
  await page.locator('.chart-figure svg').first().waitFor();
  const text = await body();
  check(/Portfolio return[^]*Benchmark return[^]*(Ahead of|Behind) the benchmark/.test(text), `the return, the benchmark and the gap, got ${text.slice(0, 600)}`);
  const table = await page.locator('table').first().innerText();
  check(/Allocation 配置效果/.test(table) && /US \/ global equity/.test(table) && /All 全部/.test(table), `the effects by class, got ${table}`);
  // The four effects of the last row add up to the gap shown above.
  const row = (/All 全部\s+([^\n]*)/.exec(table) ?? [])[1] ?? '';
  const numbers = [...row.matchAll(/([+−-]?\d+\.\d+)%/g)].map((m) => Number(m[1].replace('−', '-')));
  check(numbers.length === 5 && Math.abs(numbers.slice(0, 4).reduce((a, b) => a + b, 0) - numbers[4]) < 0.03, `the effects add up, got ${row}`);
  await snap('attribution');
  await page.setViewportSize({ width: 1280, height: 1800 });
  await docShot('attribution', page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await pick(/Period/, /Last 3 months/);
  await page.waitForURL('**/attribution?range=3m');
  await pick(/Level/, /Satellite by sector/);
  await page.waitForURL('**/attribution?range=3m&level=2');
  check((await body()).includes('衛星') || (await body()).includes('第二層需要') || (await body()).includes('尚未持有衛星個股'), 'level 2 answers, with sectors or with what it needs');
  check((await body()).includes('績效歸因') && (await body()).includes('層級'), 'Chinese labels');
});

await step('five factors: the factors seeded by the job, none yet in the demo, the page says what it needs (N1)', async () => {
  await page.goto(`${BASE}/regression`);
  await page.getByRole('link', { name: /Five-factor mode/ }).click();
  await page.waitForURL('**/regression/factors');
  await page.getByRole('heading', { level: 1, name: /五因子/ }).waitFor();
  const text = await body();
  check(/尚無因子資料/.test(text), `no factors in the demo, got ${text.slice(0, 400)}`);
  check((await body()).includes('五因子') && (await body()).includes('尚無因子資料'), 'Chinese labels');
});

await step('data status: demo prices listed with their dates, the job not run yet', async () => {
  await page.goto(`${BASE}/data`);
  await page.getByRole('heading', { level: 1, name: '資料狀態' }).waitFor();
  const text = await body();
  check(text.includes('每夜價格') && text.includes('尚未執行'), 'not run yet');
  check(/VT[\s\S]*2026-10-20[\s\S]*157\.8 USD[\s\S]*Demo data/.test(text), 'VT demo close with its date');
  check(/AGGU[\s\S]*Not loaded yet/.test(text), 'AGGU not loaded yet');
  // The windfall planner's monthly series: the seed's invented history to 2026-09.
  const cape = await page.locator('#market-series tr', { hasText: 'us_cape' }).innerText();
  check(/2026-09\s+24\.04\s+Demo data/.test(cape), `the newest CAPE, got ${cape}`);
  check(/2026-09\s+2\.03%/.test(await page.locator('#market-series tr', { hasText: 'sp500_yield' }).innerText()), 'the dividend yield as a percentage');
  check(text.includes('資料狀態') && text.includes('匯率與金價'), 'Chinese labels');
  await snap('data-status-before');
});

// TEXT_REPORT, when set, is a file to write each page's visible text length to: what a person reads
// on arriving, the text folded inside <details> left out (innerText skips what is not rendered).
if (TEXT_REPORT) {
  await step('text report: the visible text on each page', async () => {
    const report = {};
    for (const path of ['/', '/holdings', '/performance', '/allocation', '/allocation/targets', '/allocation/assumptions', '/plan', '/costs', '/windfall', '/monte-carlo', '/timeline', '/stress', '/frontier', '/attribution', '/regression', '/regression/factors', '/capm', '/valuation?t=AAPL', '/red-flags', '/red-flags?t=AAPL', '/look-through', '/sectors', '/sectors?view=treemap', '/sectors?view=bubble', '/volatility', '/rules', '/notifications', '/data', '/history', '/import', '/assets/new', '/cash-flows/new', '/securities/new']) {
      await page.goto(`${BASE}${path}`);
      await page.waitForLoadState('networkidle');
      report[path] = await page.evaluate(() => {
        const main = document.querySelector('main');
        const count = (text) => text.replace(/\s+/g, '').length;
        // Prose: visible paragraphs, list items, hints and banners outside tables, legends and summary tiles, each counted once.
        const prose = [...(main?.querySelectorAll('p, li, .hint, .banner') ?? [])].filter(
          (el) => el.checkVisibility() && !el.closest('table, .chart-legend, .facts, .alert-group') && !el.parentElement?.closest('p, li, .hint, .banner'),
        );
        const tiles = [...(main?.querySelectorAll('.fact, .alert-tile') ?? [])].filter((el) => el.checkVisibility());
        return {
          total: count(main?.innerText ?? ''),
          prose: prose.reduce((sum, el) => sum + count(el.innerText), 0),
          tiles: tiles.reduce((sum, el) => sum + count(el.innerText), 0),
          lines: prose.map((el) => el.innerText.replace(/\s+/g, ' ')),
        };
      });
    }
    writeFileSync(TEXT_REPORT, JSON.stringify(report, null, 2));
  });
}

await step('Chinese only: at every width a name shows in Chinese alone, its English kept for a screen reader; no choice or chart label in both', async () => {
  // A choice or a chart label written in both languages reads an English word, a space, then Chinese ("Sunday 星期日").
  // A person's or a model's name before Chinese ("Gordon 股利折現", "Blume 調整後") is a name, not a translation.
  const NAMES = ['Gordon', 'Blume', 'Damodaran', 'Carino', 'CAPE', 'FinMind', 'SEC', 'TWSE'];
  const shown = [];
  await page.evaluate(() => localStorage.setItem('e2e.bilingual', 'off'));
  try {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/', '/holdings', '/performance', '/allocation', '/costs', '/stress', '/frontier', '/attribution', '/sectors', '/notifications', '/plan', '/regression']) {
        await page.goto(`${BASE}${path}`);
        await page.waitForLoadState('networkidle');
        const found = await page.evaluate((names) => {
          const out = [];
          for (const el of document.querySelectorAll('.bi > [lang="en"]')) {
            const box = el.getBoundingClientRect();
            if (box.width > 1 || box.height > 1) out.push(el.textContent);
          }
          // A ticker in capitals before Chinese ("VOO · 美股／全球大盤") is a code, not English: a word needs a small letter.
          const both = /(?:^|\s)((?=[A-Za-z’'-]*[a-z])[A-Za-z][A-Za-z’'-]{2,})[^一-鿿]* [一-鿿]/;
          // A legend's names are <Bi>, checked above; an option and a chart's own text are plain strings.
          for (const el of document.querySelectorAll('option, .chart svg text')) {
            const hit = both.exec(el.textContent ?? '');
            if (hit && !names.includes(hit[1])) out.push(`${el.tagName.toLowerCase()}: ${el.textContent}`);
          }
          return out.slice(0, 4);
        }, NAMES);
        if (found.length > 0) shown.push(`${width} ${path}: ${found.join(' | ')}`);
      }
    }
  } finally {
    await page.evaluate(() => localStorage.removeItem('e2e.bilingual'));
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  check(shown.length === 0, `English shown: ${shown.join('; ')}`);
});

await step('phone width: no page scrolls sideways (wide tables scroll inside their box)', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const wide = [];
  for (const path of ['/', '/notifications', '/holdings', '/performance', '/allocation', '/allocation/targets', '/allocation/assumptions', '/plan', '/costs', '/windfall', '/monte-carlo', '/timeline', '/stress', '/frontier', '/attribution', '/regression', '/regression/factors', '/capm', '/valuation?t=AAPL', '/red-flags', '/red-flags?t=AAPL', '/look-through', '/sectors', '/sectors?view=treemap', '/sectors?view=bubble', '/volatility', '/rules', '/assets/new', '/cash-flows/new', '/securities/new', '/history', '/import', '/data', '/holdings/chart/AAPL']) {
    await page.goto(`${BASE}${path}`);
    if (path === '/import') {
      await page.setInputFiles('input[type=file]', CSV);
      await page.getByText('已存在').first().waitFor();
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) {
      // Name the innermost elements that reach past the screen, so the fix is easy to find.
      const culprits = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        return [...document.querySelectorAll('main *')]
          .filter((el) => el.getBoundingClientRect().right > width + 1 && ![...el.children].some((child) => child.getBoundingClientRect().right > width + 1))
          .slice(0, 3)
          .map((el) => {
            const name = (node) => `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${node.className && typeof node.className === 'string' ? `.${node.className.split(' ').join('.')}` : ''}`;
            const chain = [];
            for (let node = el; node && node.tagName !== 'MAIN'; node = node.parentElement) chain.push(`${name(node)}:${Math.round(node.getBoundingClientRect().width)}`);
            return chain.join(' < ');
          });
      });
      wide.push(`${path} by ${overflow}px (${culprits.join(', ')})`);
    }
    if (path === '/performance') await page.locator('.chart svg').nth(1).waitFor();
    // The tab headline washes (Ink design): Holdings' summary toned by its last session, Performance's headline by the
    // difference against the benchmark, each at its strength from config glow; Allocation has none.
    if (path === '/holdings' || path === '/performance') {
      const wash = await page.locator('.has-glow > .glow.page').evaluateAll((nodes) => nodes.map((node) => `${node.dataset.tone}:${getComputedStyle(node).opacity}`));
      check(wash.length === 1 && /^(up|down|flat):0\.(45|5)$/.test(wash[0] ?? ''), `${path} wash: ${wash.join(', ') || 'none'}`);
    }
    if (path === '/allocation') check((await page.locator('.glow.page').count()) === 0, 'allocation has a wash');
    if (path === '/allocation') await page.locator('.chart-donut svg').waitFor();
    if (path === '/plan') await page.locator('#actual-vs-plan .chart svg').waitFor();
    if (path === '/') await page.locator('.chart-donut svg').waitFor();
    if (path === '/costs') await page.locator('#fund-choices .chart svg').waitFor();
    if (path === '/windfall') await page.locator('.chart-backtest svg').waitFor();
    if (path === '/regression') await page.locator('.chart-scatter svg').first().waitFor();
    if (path === '/valuation?t=AAPL') await page.locator('.chart-ranges svg').waitFor();
    if (path === '/sectors') await page.locator('.chart-heatmap svg').waitFor();
    if (['/', '/holdings', '/performance', '/allocation', '/plan', '/costs', '/windfall', '/monte-carlo', '/timeline', '/stress', '/frontier', '/attribution', '/regression', '/regression/factors', '/capm', '/valuation?t=AAPL', '/import', '/sectors'].includes(path)) await snap(`phone${path.replace('/', '-').replace('?t=', '-')}`);
  }
  check(wide.length === 0, `overflows: ${wide.join(', ')}`);
  await page.setViewportSize({ width: 1280, height: 900 });
});

await step('phone turned upright: charts drawn sideways shrink back to the screen', async () => {
  const wide = [];
  try {
    for (const path of ['/', '/performance', '/allocation', '/risk', '/windfall', '/attribution', '/stress', '/sectors', '/volatility', '/look-through', '/valuation?t=AAPL', '/regression']) {
      await page.setViewportSize({ width: 852, height: 393 });
      await page.goto(`${BASE}${path}`);
      // Some charts sit folded inside <details> (the dashboard's VaR histogram); wait for a shown one.
      await page.locator('.chart svg:visible').first().waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      // The charts redraw on their ResizeObserver, a frame or two after the resize.
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) wide.push(`${path} by ${overflow}px`);
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  check(wide.length === 0, `overflows after turning upright: ${wide.join(', ')}`);
});

await step('navigation: four pages as pills with their sub-tabs, three groups that list their pages below, a tab bar and a "More" sheet on a phone', async () => {
  await page.goto(`${BASE}/holdings`);
  const nav = page.getByRole('navigation', { name: /Main/ });
  // The labels are Chinese only; each name keeps the English, and the page you are on is marked.
  check((await nav.getByRole('link', { name: /Holdings/ }).getAttribute('aria-current')) === 'page', 'Holdings is the current page');
  check((await nav.getByRole('link', { name: /Holdings/ }).innerText()) === '持倉', 'a Chinese label');
  check((await page.locator('.sub-nav:not(.ticker-tabs)').count()) === 0, 'no sub-tabs on a tab of one page');
  // A tab that takes in analysis pages shows them as sub-tabs under the header; the tab stays marked on each.
  await nav.getByRole('link', { name: /Performance/ }).click();
  await page.waitForURL('**/performance');
  const sub = page.getByRole('navigation', { name: /Performance/ });
  check((await sub.getByRole('link').allInnerTexts()).join(' ') === '報酬 歸因 費用與稅', `the Performance sub-tabs, got ${await sub.innerText()}`);
  await sub.getByRole('link', { name: /Attribution/ }).click();
  await page.waitForURL('**/attribution');
  check((await nav.getByRole('link', { name: /Performance/ }).getAttribute('aria-current')) === 'page' && (await sub.getByRole('link', { name: /Attribution/ }).getAttribute('aria-current')) === 'page', 'Attribution sits under Performance');
  await page.goto(`${BASE}/sectors`);
  check((await page.getByRole('navigation', { name: /Allocation/ }).getByRole('link').allInnerTexts()).join(' ') === '目標 合併透視 產業熱圖 壓力測試 效率前緣', 'the Allocation sub-tabs');
  await page.goto(`${BASE}/volatility`);
  check((await page.getByRole('navigation', { name: /Dashboard/ }).getByRole('link').allInnerTexts()).join(' ') === '本週 波動警報', 'the Dashboard sub-tabs');
  // A security's analyses are one row of tabs: a stock's chart, valuation, red flags and β.
  await page.goto(`${BASE}/holdings/chart/AAPL`);
  const ticker = page.getByRole('navigation', { name: /AAPL/ });
  check((await ticker.getByRole('link').allInnerTexts()).join(' ') === '‹ 持倉 走勢 估值 紅旗 β', `AAPL's tabs, got ${await ticker.innerText()}`);
  await ticker.getByRole('link', { name: /Red flags/ }).click();
  await page.waitForURL(/red-flags\?t=AAPL/);
  check((await page.getByRole('navigation', { name: /AAPL/ }).getByRole('link', { name: /Red flags/ }).getAttribute('aria-current')) === 'page', "AAPL's red flags, its tab marked");
  await page.goto(`${BASE}/holdings/chart/VT`);
  check((await page.getByRole('navigation', { name: /VT/ }).getByRole('link').allInnerTexts()).join(' ') === '‹ 持倉 走勢 β', 'a fund has no valuation or red flags');
  await nav.getByRole('button', { name: /Research/ }).click();
  const menu = nav.locator('#nav-research');
  check((await menu.getByRole('link').allInnerTexts()).join(' ') === '回歸分析 權益成本', `the Research list, got ${await menu.innerText()}`);
  await page.keyboard.press('Escape');
  check((await menu.count()) === 0, 'Escape closes the list');
  await nav.getByRole('button', { name: /Life planning/ }).click();
  await nav.locator('#nav-life').getByRole('link', { name: /Windfall/ }).click();
  await page.waitForURL('**/windfall');
  check((await nav.getByRole('button', { name: /Life planning/ }).getAttribute('class'))?.includes('current'), 'the group of the page you are on is marked');
  await snap('nav-menu', page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await phoneTabs();
  } finally {
    // Back to the desktop width whatever happened, so the steps after this one are not on a phone.
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});

async function phoneTabs() {
  await page.goto(`${BASE}/`);
  const tabs = page.getByRole('navigation', { name: /Tabs/ });
  check((await tabs.getByRole('link').allInnerTexts()).join(' ') === '持倉 績效 儀表板 配置', `four tabs, the dashboard in the middle, got ${await tabs.innerText()}`);
  // The dashboard is the raised round button: wider than tall no more, standing up out of the bar, and no smaller than 44px.
  const home = await tabs.getByRole('link', { name: /Dashboard/ }).locator('.tab-icon').boundingBox();
  const bar = await tabs.boundingBox();
  check(home && bar && Math.round(home.width) === Math.round(home.height) && home.width >= 44 && home.y < bar.y && Math.abs(home.x + home.width / 2 - 195) <= 1, `the dashboard button, round, raised and centred, got ${JSON.stringify(home)} in ${JSON.stringify(bar)}`);
  // The bar floats: clear of the screen's edges, the page showing through its glass.
  check(bar.x >= 8 && bar.x + bar.width <= 382 && bar.y + bar.height < 844, `the bar floats clear of the edges, got ${JSON.stringify(bar)}`);
  const glass = await tabs.locator('.tab-glass').evaluate((el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter);
  check(/blur\(/.test(glass), `the glass blurs the page behind it, got ${glass}`);
  // Every name sits on one line, in one size and weight: the current tab differs by colour alone.
  const names = await tabs.locator('.tab-name').evaluateAll((els) => els.map((el) => ({ foot: Math.round(el.getBoundingClientRect().bottom * 2) / 2, font: `${getComputedStyle(el).fontSize} ${getComputedStyle(el).fontWeight}` })));
  check(names.length === 5 && new Set(names.map((name) => name.foot)).size === 1 && new Set(names.map((name) => name.font)).size === 1, `the names on one line in one face, got ${JSON.stringify(names)}`);
  // The lens rests on the current tab, which wears the accent.
  await page.waitForFunction(() => document.querySelector('.tab-bar')?.hasAttribute('data-ready'));
  const lit = () => tabs.locator('[data-lit]').innerText();
  check((await lit()) === '儀表板' && (await tabs.getAttribute('data-lens')) === 'home', `the lens rings the dashboard button, got ${await lit()}`);
  // On the dashboard a phone has no header: the poster is the top of the screen, edge to edge, its sub-tabs on it.
  const poster = await page.locator('#this-week').boundingBox();
  check(poster && poster.x === 0 && poster.y === 0 && poster.width === 390 && !(await page.locator('.brand').isVisible()), `the poster fills the top of the screen, got ${JSON.stringify(poster)}`);
  const sub = await page.getByRole('navigation', { name: /Dashboard/ }).boundingBox();
  check(sub && sub.y >= 0 && sub.y + sub.height <= poster.y + poster.height, `the sub-tabs ride on the poster, got ${JSON.stringify(sub)}`);
  await snap('phone-dashboard-top', page, false);
  // A finger laid on a tab lifts the lens; dragged along the bar it follows, and let go it opens the tab under it.
  const place = async (name) => {
    const box = await tabs.getByRole('link', { name }).boundingBox();
    return { x: box.x + box.width / 2, y: bar.y + bar.height / 2 };
  };
  const from = await place(/Holdings/);
  const to = await place(/Allocation/);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForFunction(() => document.querySelector('.tab-bar')?.hasAttribute('data-lifted'));
  for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y);
  await page.waitForFunction(() => document.querySelector('.tab-bar [data-lit]')?.textContent === '配置');
  await snap('phone-tab-lens', page, false);
  await page.mouse.up();
  await page.waitForURL('**/allocation');
  check((await tabs.getByRole('link', { name: /Allocation/ }).getAttribute('aria-current')) === 'page' && !(await tabs.evaluate((el) => el.hasAttribute('data-lifted'))), 'let go over Allocation, it opens and the lens settles');
  // Another page keeps its header.
  check(await page.locator('.brand').isVisible(), 'the header stays on the other tabs');
  // Scrolling down draws the bar in to its icons; scrolling up brings the names back. Nothing to tap falls under 44px.
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => document.querySelector('.tab-bar')?.hasAttribute('data-mini'));
  await page.waitForTimeout(600);
  const drawnIn = await tabs.boundingBox();
  const slots = await tabs.locator('a, button').evaluateAll((els) => els.map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height)));
  check(drawnIn.height < bar.height && drawnIn.width < bar.width && slots.every((size) => size >= 44), `the bar drawn in, got ${JSON.stringify(drawnIn)} with ${slots.join(', ')}`);
  await snap('phone-tab-mini', page, false);
  await page.mouse.wheel(0, -300);
  await page.waitForFunction(() => !document.querySelector('.tab-bar')?.hasAttribute('data-mini'));
  await page.goto(`${BASE}/`);
  await tabs.getByRole('button', { name: /More/ }).click();
  const sheet = page.getByRole('dialog', { name: /More/ });
  await sheet.getByRole('link', { name: /Data status/ }).waitFor();
  await snap('phone-more', page, false);
  // The refresh button: without GITHUB_DISPATCH_TOKEN (as here) it reloads the page's data and says how to set it up.
  await sheet.getByRole('button', { name: /Refresh the latest data/ }).click();
  await sheet.getByText('GITHUB_DISPATCH_TOKEN').first().waitFor();
  check((await sheet.innerText()).includes('已重新整理畫面'), 'the refresh note in Chinese too');
  await sheet.getByRole('link', { name: /Regression/ }).click();
  await page.waitForURL('**/regression');
  // The sheet closes once the new page renders.
  await page.getByRole('dialog').waitFor({ state: 'detached' });
}

await step('opening the app: the mark while every tab is fetched, then each tab opens without asking the server', async () => {
  // A phone that is signed in opens the app afresh: a new browser context with the session's cookies alone, so the preloading is on.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Taipei', storageState: { cookies: await context.cookies(), origins: [] } });
  try {
    const app = await phone.newPage();
    app.on('pageerror', (err) => problems.push(`pageerror: ${err.message} (opening the app, on ${app.url().replace(BASE, '')})`));
    // The requests for a page itself: the router's first request for a page's outline is marked as a prefetch, and
    // a page's own choices (a view, a pool), fetched once it shows, carry a query of their own.
    const asked = [];
    app.on('request', (request) => {
      const url = new URL(request.url());
      if (!url.searchParams.has('_rsc') || request.headers()['next-router-prefetch']) return;
      url.searchParams.delete('_rsc');
      asked.push(`${url.pathname}${url.search}`);
    });
    await app.goto(`${BASE}/`, { waitUntil: 'commit' });
    // The opening screen comes with the first bytes: the mark on the poster's colour, over everything.
    const splash = app.locator('#splash');
    await splash.waitFor();
    check((await splash.locator('svg').count()) === 1 && (await splash.innerText()).includes('長期投資'), 'the mark and the name');
    const cover = await splash.boundingBox();
    check(cover && cover.width === 390 && cover.height === 844, `it covers the screen, got ${JSON.stringify(cover)}`);
    // Opening screen B: ink black in light and dark alike, and nothing under it scrolls.
    const ground = () => splash.evaluate((node) => getComputedStyle(node).backgroundColor);
    check((await ground()) === 'rgb(7, 11, 9)', `the ink ground, got ${await ground()}`);
    await app.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    check((await ground()) === 'rgb(7, 11, 9)', 'the same ground in dark');
    await app.evaluate(() => (document.documentElement.dataset.theme = 'light'));
    check((await app.evaluate(() => getComputedStyle(document.documentElement).overflow)) === 'hidden', 'the page under it is held still');
    await app.mouse.wheel(0, 600);
    check((await app.evaluate(() => window.scrollY)) === 0, 'a scroll does not move the page under it');
    await app.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-opening.png` });
    // It lifts once the pages one tap away have arrived: the tab bar's and the dashboard's sub-tab.
    await app.waitForFunction(() => document.documentElement.hasAttribute('data-opened'), null, { timeout: 30_000 });
    check(!(await splash.isVisible()), 'the opening screen lifts');
    const near = ['/holdings', '/performance', '/allocation', '/volatility'].filter((path) => !asked.includes(path));
    check(near.length === 0, `the pages one tap away fetched before the opening screen lifts, missing ${near.join(', ')}`);
    // The rest follow behind the page: every other page of the navigation (the one on screen is already in hand).
    await app.waitForLoadState('networkidle');
    const pages = ['/holdings', '/performance', '/allocation', '/volatility', '/attribution', '/costs', '/look-through', '/sectors', '/stress', '/frontier', '/plan', '/timeline', '/monte-carlo', '/windfall', '/regression', '/capm', '/rules', '/notifications', '/data', '/import'];
    const missing = pages.filter((path) => !asked.includes(path));
    check(missing.length === 0, `every page fetched ahead, missing ${missing.join(', ')}`);
    // From here a tab, a sub-tab and a page of the More sheet open from memory: no request for a page leaves the phone.
    const tabs = app.getByRole('navigation', { name: /Tabs/ });
    const open = async (link, path, title) => {
      const before = asked.length;
      await link.tap();
      await app.waitForURL(`**${path}`);
      await app.getByRole('heading', { level: 1, name: title }).waitFor();
      // Once it shows, the page fetches its own choices (/holdings?view=rank): those are not the page.
      check(!asked.slice(before).includes(path), `${path} opens without asking the server, asked ${asked.slice(before).join(', ')}`);
    };
    await open(tabs.getByRole('link', { name: /Holdings/ }), '/holdings', '持倉');
    await open(tabs.getByRole('link', { name: /Performance/ }), '/performance', '績效');
    await open(app.getByRole('navigation', { name: /Performance/ }).getByRole('link', { name: /Attribution/ }), '/attribution', '績效歸因');
    await tabs.getByRole('button', { name: /More/ }).tap();
    await open(app.getByRole('dialog', { name: /More/ }).getByRole('link', { name: /Rules/ }), '/rules', '規則');
    await open(tabs.getByRole('link', { name: /Dashboard/ }), '/', '總市值');
    // A reload within the same visit goes straight to the page: the opening screen shows once per opening.
    await app.reload({ waitUntil: 'commit' });
    await app.getByRole('heading', { level: 1, name: '總市值' }).waitFor();
    check(!(await app.locator('#splash').isVisible()), 'no opening screen on a reload');
  } finally {
    await phone.close();
  }
});

// The iOS shell (ios/, lib/shell.ts), stood in for by what it adds to a page before the page is read: the mark on
// <html>, the room its tab bar takes, and the message handler the page reports to.
await step('inside the iOS shell: no web tab bar, the native one told where the page is, a native tab opening its page from memory', async () => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Taipei', storageState: { cookies: await context.cookies(), origins: [] } });
  try {
    await phone.addInitScript(() => {
      // The shell marks <html> as soon as there is one; here that is a moment after this script runs.
      const mark = () => {
        if (!document.documentElement) return false;
        document.documentElement.setAttribute('data-shell', 'ios');
        document.documentElement.style.setProperty('--shell-bottom', '83px');
        return true;
      };
      if (!mark()) new MutationObserver((_, watch) => mark() && watch.disconnect()).observe(document, { childList: true });
      window.shellSaid = [];
      window.remindersSaid = [];
      window.chartSaid = [];
      window.webkit = { messageHandlers: { shell: { postMessage: (message) => window.shellSaid.push(message) }, reminders: { postMessage: (message) => window.remindersSaid.push(message) }, chart: { postMessage: (message) => window.chartSaid.push(message) } } };
    });
    const app = await phone.newPage();
    app.on('pageerror', (err) => problems.push(`pageerror: ${err.message} (inside the shell, on ${app.url().replace(BASE, '')})`));
    const asked = [];
    app.on('request', (request) => {
      const url = new URL(request.url());
      if (!url.searchParams.has('_rsc') || request.headers()['next-router-prefetch']) return;
      url.searchParams.delete('_rsc');
      asked.push(`${url.pathname}${url.search}`);
    });
    const said = async () => (await app.evaluate(() => window.shellSaid)).at(-1);
    const says = (want) => app.waitForFunction(([path, tab]) => window.shellSaid.at(-1)?.path === path && window.shellSaid.at(-1)?.tab === tab, want);
    await app.goto(`${BASE}/`);
    await app.waitForFunction(() => document.documentElement.hasAttribute('data-opened'), null, { timeout: 30_000 });
    await app.waitForLoadState('networkidle');
    // The page keeps the shell's mark through hydration, draws no tab bar of its own and reports where it is.
    check((await app.locator('html').getAttribute('data-shell')) === 'ios', 'the mark stays on the page');
    check(!(await app.locator('.tab-bar').isVisible()), 'no web tab bar');
    // The poster's line handed to the shell to draw with Swift Charts (components/native-charts.ts), the page's own out of sight.
    await app.waitForFunction(() => window.chartSaid.some((message) => message.op === 'set' && message.spec?.spark), null, { timeout: 15_000 });
    const poster = await app.evaluate(() => window.chartSaid.find((message) => message.op === 'set' && message.spec?.spark));
    check(poster.spec.lineWidth === 3 && poster.spec.series[0]?.values.length > 1 && poster.box?.w > 300, `the poster's line handed over with its place, got ${JSON.stringify(poster.box)}`);
    // 深色 chosen (帳號, in the shell's sheet): the shell's cards stay plain grouped rows, and the poster's
    // line is handed over again in the dark poster's ink, not left in the light one.
    const lineInk = poster.spec.series[0]?.color;
    await app.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    check((await app.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--card-border').trim())) === 'none', 'no hairline on the shell\'s cards in dark');
    await app.waitForFunction((ink) => window.chartSaid.some((message) => message.op === 'set' && message.spec?.spark && message.spec.series[0]?.color !== ink), lineInk, { timeout: 15_000 });
    await app.evaluate(() => (document.documentElement.dataset.theme = 'light'));
    check((await app.locator('.hero-chart.native-drawn svg').evaluate((svg) => getComputedStyle(svg).visibility)) === 'hidden', 'the page draws no line of its own under it');
    await says(['/', '/']);
    const first = await said();
    check(first.v === 1 && first.signedIn === true, `signed in, version 1, got ${JSON.stringify(first)}`);
    check(first.tabs.map((tab) => `${tab.key} ${tab.title}`).join('|') === '/holdings 持倉|/performance 績效|/ 儀表板|/allocation 配置|more 更多', `the five tabs, got ${JSON.stringify(first.tabs)}`);
    const foot = await app.evaluate(() => getComputedStyle(document.body).paddingBottom);
    check(foot === '99px', `the page keeps clear of the native bar, got ${foot}`);
    // A tap on a native tab: the page opens from what was fetched ahead, and the shell hears of it.
    const select = async (key, path, title) => {
      const before = asked.length;
      await app.evaluate((tab) => window.longview.select(tab), key);
      await app.waitForURL(`**${path}`);
      await app.getByRole('heading', { level: 1, name: title }).waitFor();
      check(!asked.slice(before).includes(path), `${path} opens without asking the server, asked ${asked.slice(before).join(', ')}`);
    };
    await select('/holdings', '/holdings', '持倉');
    await says(['/holdings', '/holdings']);
    // The "+" floats over the native bar, not under it.
    const fab = await app.locator('.add-menu > summary').boundingBox();
    check(fab && fab.y + fab.height <= 844 - 83, `the + clears the native bar, got ${JSON.stringify(fab)}`);
    await app.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-shell-holdings.png` });
    // A sub-tab is the page's own: the native tab stays, the path follows.
    const before = await app.evaluate(() => window.chartSaid.length);
    await select('/performance', '/performance', '績效');
    // Performance's line and bar charts go to Swift Charts, each with its x values, its series, the axis labels and the tooltip's words; leaving the page takes them away.
    await app.waitForFunction((from) => window.chartSaid.slice(from).filter((message) => message.op === 'set' && !message.spec?.spark).length >= 2, before, { timeout: 15_000 });
    const charts = await app.evaluate((from) => window.chartSaid.slice(from).filter((message) => message.op === 'set' && !message.spec?.spark), before);
    const cumulative = charts.find((message) => message.spec.x.kind === 'date');
    const monthly = charts.find((message) => message.spec.series.some((series) => series.mark === 'bar'));
    check(cumulative && cumulative.spec.series.length >= 1 && cumulative.spec.y.ticks.length > 1 && cumulative.spec.readouts.length === cumulative.spec.x.values.length && cumulative.spec.readouts[0].includes('\n'), `the cumulative return handed over with its ticks and read-outs, got ${JSON.stringify(cumulative?.spec.y.ticks)}`);
    check(monthly && monthly.spec.series.filter((series) => series.stack === 'split').length === 3, 'the monthly split handed over as three stacked bars');
    check((await app.locator('.chart.native-drawn').count()) >= 2, 'the page keeps the charts’ places, drawing nothing in them');
    await app.getByRole('navigation', { name: /Performance/ }).getByRole('link', { name: /Attribution/ }).tap();
    await says(['/attribution', '/performance']);
    check(await app.evaluate((ids) => ids.every((id) => window.chartSaid.some((message) => message.op === 'remove' && message.id === id)), charts.map((message) => message.id)), 'leaving Performance takes its native charts away');
    // More: its list fills the screen as that tab's page; a page under it keeps More chosen.
    await app.evaluate(() => window.longview.select('more'));
    await says(['/attribution', 'more']);
    const sheet = app.getByRole('dialog', { name: /More/ });
    const box = await sheet.boundingBox();
    check(box && box.x === 0 && box.width === 390 && box.y + box.height === 844, `the list fills the screen, got ${JSON.stringify(box)}`);
    check(!(await sheet.getByRole('button', { name: /Close/ }).isVisible()), 'no close button: another tab leaves it');
    await app.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-shell-more.png` });
    await sheet.getByRole('link', { name: /Rules/ }).tap();
    await says(['/rules', 'more']);
    check(!(await sheet.isVisible()), 'the list closes on its page');
    // More again opens the list over that page; the tab under the list closes it and opens its own page.
    await app.evaluate(() => window.longview.select('more'));
    await sheet.waitFor();
    await select('/', '/', '總市值');
    await says(['/', '/']);
    check(!(await sheet.isVisible()), 'a tab closes the list');
    // A second tap on the tab of the page on screen goes back to its top.
    await app.evaluate(() => window.scrollTo(0, 600));
    await app.evaluate(() => window.longview.select('/'));
    await app.waitForFunction(() => window.scrollY === 0);
    // A tapped reminder or a longview:// address opens any page of the site, from memory.
    {
      const before = asked.length;
      await app.evaluate(() => window.longview.open('/rules'));
      await app.waitForURL('**/rules');
      await app.getByRole('heading', { level: 1, name: '規則' }).waitFor();
      check(!asked.slice(before).includes('/rules'), `/rules opens without asking the server, asked ${asked.slice(before).join(', ')}`);
      await app.evaluate(() => window.longview.open('https://example.com/'));
      check(new URL(app.url()).pathname === '/rules', 'an address off the site is refused');
    }
    // The reminders of the next 14 days, fetched once as the app opened and handed over as chosen on this phone.
    const served = await app.evaluate(async () => (await fetch('/shell/reminders', { cache: 'no-store' })).json());
    check(served.v === 1 && Array.isArray(served.reminders) && typeof served.pushDevices === 'number', `the reminders served, got ${JSON.stringify(served).slice(0, 200)}`);
    check(served.reminders.every((reminder) => ['weekly', 'event', 'dividend'].includes(reminder.kind) && Date.parse(reminder.at) > Date.now() && reminder.url.startsWith('/') && reminder.title), 'each reminder has a kind, a time ahead, a title and a page');
    check(served.reminders.some((reminder) => reminder.kind === 'weekly'), `the weekly review among them, got ${served.reminders.map((reminder) => reminder.id).join(', ')}`);
    const handed = await app.evaluate(() => window.remindersSaid);
    check(handed.length === 1, `handed over once as the app opened, got ${handed.length}`);
    const alone = served.pushDevices === 0;
    check(handed[0].v === 1 && handed[0].expiry === true, `the reinstall reminder on, got ${JSON.stringify(handed[0]).slice(0, 120)}`);
    check(handed[0].items.length === (alone ? served.reminders.length : 0), `the three kinds ${alone ? 'on with no push device' : 'off while a device gets pushes'}: ${handed[0].items.length} of ${served.reminders.length}`);
    // The push page says where pushes arrive instead of offering a switch that cannot work here.
    await app.goto(`${BASE}/notifications`);
    await app.locator('#push-status').filter({ hasText: '主畫面的網頁版' }).waitFor();
    check((await app.locator('#push-handoff').count()) === 0, 'no "open pushes in the app" choice inside the app');
    // Its reminders: what the shell answers, and a choice handed over at once.
    const reminders = app.locator('#shell-reminders');
    await reminders.waitFor();
    // A full load of the page: the reminders are fetched and handed over again.
    await app.waitForFunction(() => window.remindersSaid.length >= 1);
    await app.evaluate(() => window.longview.remindersStatus({ allowed: true, scheduled: 3, expires: '2026-11-21T02:00:00.000Z' }));
    await app.locator('#shell-reminders-status').filter({ hasText: '已排 3 則' }).waitFor();
    check((await app.locator('#shell-reminders-status').innerText()).includes('到期'), 'the day this build runs out');
    const weekly = reminders.getByRole('checkbox', { name: /每週檢視/ });
    check((await weekly.isChecked()) === alone, 'the weekly review starts as the default says');
    const row = await reminders.locator('.check-row').first().boundingBox();
    check(row && row.height >= 44, `each choice a finger's height, got ${JSON.stringify(row)}`);
    const count = await app.evaluate(() => window.remindersSaid.length);
    await weekly.tap();
    await app.waitForFunction((n) => window.remindersSaid.length > n, count);
    const last = await app.evaluate(() => window.remindersSaid.at(-1));
    const weeklies = served.reminders.filter((reminder) => reminder.kind === 'weekly').length;
    check(last.items.filter((reminder) => reminder.kind === 'weekly').length === (alone ? 0 : weeklies), `the weekly reviews ${alone ? 'taken out' : 'put in'} at once`);
    const kept = await app.evaluate(() => JSON.parse(localStorage.getItem('shell.reminders')));
    check(kept.weekly === !alone, `the choice kept on the phone, got ${JSON.stringify(kept)}`);
    await app.evaluate(() => window.longview.remindersStatus({ allowed: false, scheduled: 0, expires: null }));
    await app.locator('#shell-reminders-status').filter({ hasText: '通知未允許' }).waitFor();
    await app.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-shell-reminders.png`, fullPage: true });
  } finally {
    await phone.close();
  }
  // Signed out, the shell is told so (it hides its tab bar on the login page).
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await visitor.addInitScript(() => {
      new MutationObserver((_, watch) => document.documentElement && (document.documentElement.setAttribute('data-shell', 'ios'), watch.disconnect())).observe(document, { childList: true });
      window.shellSaid = [];
      window.webkit = { messageHandlers: { shell: { postMessage: (message) => window.shellSaid.push(message) } } };
    });
    const login = await visitor.newPage();
    await login.goto(`${BASE}/`);
    await login.waitForURL('**/login');
    await login.waitForFunction(() => window.shellSaid.at(-1)?.signedIn === false && window.shellSaid.at(-1)?.tab === null);
  } finally {
    await visitor.close();
  }
});

await step('a push of the web app into the iOS app: the choice on the push page, the mark of a tapped push taken out of the address', async () => {
  await page.goto(`${BASE}/notifications`);
  const choice = page.locator('#push-handoff').getByRole('checkbox', { name: /iOS App/ });
  await choice.waitFor();
  check(!(await choice.isChecked()), 'off until chosen');
  check((await page.locator('#shell-reminders').count()) === 0, "no shell reminders outside the shell");
  // Off: a page opened by a push stays here, without the mark.
  await page.goto(`${BASE}/holdings?via=push`);
  await page.waitForFunction(() => window.location.search === '');
  check(new URL(page.url()).pathname === '/holdings', `stays on its page, got ${page.url()}`);
  await page.goto(`${BASE}/notifications`);
  await choice.check();
  check((await page.evaluate(() => localStorage.getItem('push.openApp'))) === '1', 'the choice kept on this device');
  await choice.uncheck();
  check((await page.evaluate(() => localStorage.getItem('push.openApp'))) === null, 'and cleared');
  // The service worker marks the page a tapped push opens.
  const sw = await (await fetch(`${BASE}/sw.js`)).text();
  check(sw.includes("searchParams.set('via', 'push')"), 'the service worker marks a tapped push');
});

// The real nightly job, against the stand-in, with live feeds: what GitHub Actions runs each night.
const nightly = (extra = {}) =>
  promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/nightly.ts'], {
    cwd: REPO,
    timeout: 15 * 60_000,
    // SEC asks for a contact in the User-Agent (F12's US filings); a test address stands in for Hugo's.
    env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY, SEC_USER_AGENT: process.env.SEC_USER_AGENT ?? 'LongViewInvest-e2e e2e@example.com', NODE_USE_ENV_PROXY: '1', ...extra },
  });
// The real volatility job, against the stand-in, with live feeds: what GitHub Actions runs twice a day.
if (E2E_NIGHTLY !== '0') {
  await step('volatility job: live VIX, VIX3M, Taiwan VIX and policy index into index_prices, today scored and shown (N8)', async () => {
    const { stdout } = await promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/volatility.ts'], {
      cwd: REPO,
      timeout: 5 * 60_000,
      env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY, FINMIND_TOKEN: FINMIND_TOKEN || 'none', NODE_USE_ENV_PROXY: '1' },
    }).catch((err) => ({ stdout: `${err.stdout ?? ''}${err.stderr ?? ''}` }));
    check(/VIX: \d+ rows from (cboe|fred)/.test(stdout) && /TWVIX: \d+ rows from taifex/.test(stdout), `the series loaded, got ${stdout}`);
    check(/Score 波動分數 \d{4}-\d\d-\d\d: \d+\.\d \/ 10/.test(stdout), `today scored, got ${stdout}`);
    const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/volatility_scores?select=score_date,score,coverage`, { headers: { apikey: SECRET_KEY } });
    const rows = await res.json();
    check(Array.isArray(rows) && rows.length === 1 && rows[0].score >= 1 && rows[0].score <= 10, `one score saved, got ${JSON.stringify(rows)}`);
    await page.goto(`${BASE}/volatility`);
    await page.getByRole('heading', { level: 1, name: '波動警報' }).waitFor();
    check(new RegExp(`${Number(rows[0].score).toFixed(1)}/10`).test(await body()), 'the page shows the score the job saved');
    // Step 2: the Fed's and FRED's calendars, at Taipei times.
    check(/Events 事件: [^\n]*fomc \d+[^\n]*cpi \d+/.test(stdout), `the calendars loaded, got ${stdout}`);
    const events = (await page.locator('#events').textContent()) ?? '';
    check(/FOMC rate decision/.test(events) && /US CPI/.test(events), `the live events listed, got ${events}`);
    // Step 4: the real news job against live Google News, its counts saved (no alert expected: no usual counts yet, 30 outlets needed).
    const news = await promisify(execFile)(`${REPO}/node_modules/.bin/tsx`, ['scripts/news.ts'], {
      cwd: REPO,
      timeout: 5 * 60_000,
      env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, SUPABASE_SECRET_KEY: SECRET_KEY, NODE_USE_ENV_PROXY: '1' },
    }).catch((err) => ({ stdout: `${err.stdout ?? ''}${err.stderr ?? ''}` }));
    check(/News job 新聞排程: (ok|partial)/.test(news.stdout) && /war: \d+ outlets, \d+ needed/.test(news.stdout), `the news job counted, got ${news.stdout}`);
    const counts = await (await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/news_counts?select=topic`, { headers: { apikey: SECRET_KEY } })).json();
    check(Array.isArray(counts) && counts.length === 7, `seven counts saved, got ${JSON.stringify(counts)}`);
    await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/news_alerts?id=gt.0`, { method: 'DELETE', headers: { apikey: SECRET_KEY } });
    await snap('volatility-live');
  });
}

if (FINMIND_TOKEN && E2E_NIGHTLY !== '0') {
  await step('before the job: the invented weekly history and filings go, as a real project has none', async () => {
    // Its Fridays include market holidays the live feeds have no close for, and its quarter ends
    // are calendar ones where Apple's are not; left in, they would sit among the real figures.
    // Today's red-flag scan (the entry's) goes too, so the job scans both stocks against live feeds.
    for (const path of ['prices?source=eq.demo&price_date=lt.2026-05-07', 'fx_rates?source=eq.demo&rate_date=lt.2026-05-07', 'index_prices?source=eq.demo', 'fundamentals?source=eq.demo', 'fund_holdings?source=eq.demo', `red_flags?flag_date=eq.${taipeiToday}`]) {
      const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/${path}`, { method: 'DELETE', headers: { apikey: SECRET_KEY } });
      check(res.ok, `DELETE ${path}: HTTP ${res.status}`);
    }
  });

  await step('nightly job: loads live prices, rates and gold through the secret key, and records the run', async () => {
    const { stdout } = await nightly();
    console.log(stdout.trim());
    check(/^Nightly prices: (ok|partial)/m.test(stdout), 'run ok or partial');
    check(/VT\s+finmind\s+\d+ rows/.test(stdout) && /0050\s+finmind\s+\d+ rows/.test(stdout), 'VT and 0050 from FinMind');
    check(/USD\/TWD\s+finmind/.test(stdout) && /XAU\/TWD\s+finmind/.test(stdout), 'Bank of Taiwan USD rate and gold in TWD');
    // The Regression Lab's indices, and the holdings' β on the month's first run (the second run skips them).
    check(/SPX\s+finmind/.test(stdout) && /TAIEX\s+finmind/.test(stdout) && /Betas β: \d+ saved for the month/.test(stdout), 'the indices and the monthly β');
  });

  await step('nightly job on GitHub Actions: the public log names no ticker, and a second run only updates', async () => {
    const { stdout } = await nightly({ GITHUB_ACTIONS: 'true' });
    console.log(stdout.trim());
    check(/^::(notice|warning)::Nightly prices: (ok|partial)\. Loaded \d+ securities/m.test(stdout), 'one annotated summary line');
    for (const ticker of ['VT', '0050', 'AGGU', '2330', 'AAPL']) check(!new RegExp(`\\b${ticker}\\b`).test(stdout), `${ticker} kept out of the log`);
  });

  await step('data status after the job: its runs, the feeds per security, gold priced per gram, the NAV snapshots', async () => {
    await page.goto(`${BASE}/data`);
    const text = await body();
    check(text.includes('Last run') && text.includes('Recent runs'), 'runs listed');
    check(/已存入 2026-05-07 至 \d{4}-\d{2}-\d{2} 每一天的淨值快照/.test(text), 'NAV snapshots saved from the first trade');
    check(!text.includes('has not run yet'), 'the job has run');
    const vt = await page.locator('tr', { hasText: 'Vanguard Total World Stock ETF' }).innerText();
    check(vt.includes('FinMind') && !vt.includes('Demo data'), `VT from FinMind, got ${vt}`);
    check(text.includes('XAU/TWD') && text.includes('每克金價'), 'gold in TWD per gram');
    // The Regression Lab's indices (N1) from FinMind, and the holdings' β saved for the month.
    const indices = await page.locator('#indices').innerText();
    check(/SPX[\s\S]*FinMind[\s\S]*TAIEX[\s\S]*FinMind/.test(indices), `the indices loaded live, got ${indices.replace(/\s+/g, ' ')}`);
    // The monthly market series from Shiller's workbook, or multpl.com when it cannot be reached.
    const cape = await page.locator('#market-series tr', { hasText: 'us_cape' }).innerText();
    check(/\d{4}-\d{2}\s+[\d.]+\s+(Shiller's data|multpl\.com)/.test(cape) && !cape.includes('Demo data'), `CAPE loaded live, got ${cape.replace(/\s+/g, ' ')}`);
    // After the refresh the job checks the rules, with the secret key, as the owner's Check now does.
    check(/已檢查規則：新增 \d+ 則警示，解除 \d+ 則。/.test(text), 'the rules checked after the refresh');
    await snap('data-status-after');
    await docShot('data-status', page);
  });

  await step("after the job: the VaR proxies' weekly closes hold no jump a split or a bad price would leave", async () => {
    const jumps = [];
    for (const ticker of ['VT', '0050', 'BNDW', 'GLDM', 'BIL', 'VOO']) {
      const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/weekly_prices?select=price_date,close,adj_close&ticker=eq.${ticker}&order=price_date`, {
        headers: { apikey: SECRET_KEY },
      });
      check(res.ok, `weekly_prices ${ticker}: HTTP ${res.status}`);
      const rows = await res.json();
      check(rows.length > 150, `${ticker}: three years of weeks, got ${rows.length}`);
      for (let i = 1; i < rows.length; i++) {
        const [was, now] = [rows[i - 1], rows[i]];
        const ratio = (now.adj_close ?? now.close) / (was.adj_close ?? was.close);
        if (ratio < 0.6 || ratio > 1.4) jumps.push(`${ticker} ${was.price_date} → ${now.price_date}: ×${ratio.toFixed(3)}`);
      }
    }
    check(jumps.length === 0, `weekly moves beyond ±40%: ${jumps.join('; ')}`);
  });

  await step('risk after the job: each day saved with its VaR, the 52-week line drawn from them', async () => {
    await page.goto(`${BASE}/data`);
    check(/(每一天都附有一週風險值|天附有一週風險值)/.test(await body()), 'the snapshots carry their VaR');
    await openRiskDetails();
    await page.locator('.sparkline svg').waitFor();
    const text = await body();
    check(text.includes('近 52 週（2026-05-'), 'the line starts with the first demo trade');
    const figure = await varFigure(page.locator('#value-at-risk'));
    check(figure.value > 0 && figure.share > 0.2 && figure.share < 6, `a plausible weekly VaR on live closes, got NT$${figure.value} (${figure.share}%)`);
    // The README image: the card with its line and, opened under it, the histogram.
    await docShot('risk', page.locator('#value-at-risk'));
    await page.getByText('以表格顯示近 52 週').click();
    check(/2026-05-\d\d\s+NT\$[\d,]+\s+[\d.]+%/.test(await body()), 'the line as a table, from May');
    await snap('risk-after-job');
  });

  await step('regression after the job: the holdings\' β saved for the month, against both indices, on live closes', async () => {
    await page.goto(`${BASE}/regression`);
    await page.locator('#vs-SPX .chart-scatter svg').waitFor();
    const saved = await page.locator('#saved').innerText();
    check(/VT\s+\d\.\d\d\s+\d\.\d\d\s+\d{4}-\d{2}-\d{2}/.test(saved), `VT's β saved, got ${saved.replace(/\s+/g, ' ')}`);
    const spx = await figures('#vs-SPX');
    const value = Number((spx[0] ?? '').split(' ')[0]);
    check(value > 0.6 && value < 1.3, `a plausible β for VT against the S&P 500 on live closes, got ${spx[0]}`);
  });

  await step('five factors after the job: the factors loaded live from the library, VT and the whole portfolio regressed on them (N1)', async () => {
    await page.goto(`${BASE}/data`);
    check(/ff5_us/.test(await page.locator('#market-series').innerText()), 'the factor series on the data status page');
    await page.goto(`${BASE}/regression/factors`);
    await page.locator('#factor-detail').waitFor();
    const text = await body();
    check(/因子資料至：美國因子 20\d\d-\d\d/.test(text), `the factors' newest months, got ${text.slice(0, 500)}`);
    const vt = (await page.locator('table').first().innerText()).split('\n').find((line) => line.startsWith('VT')) ?? '';
    const loadings = [...vt.matchAll(/(-?\d\.\d\d)\s*\(/g)].map((m) => Number(m[1]));
    check(loadings.length === 5 && loadings[0] > 0.7 && loadings[0] < 1.3, `VT's market loading is near 1 on live closes, got ${vt}`);
    check(/Whole portfolio/.test(await page.locator('table').first().innerText()), 'the whole portfolio row');
    await snap('five-factors');
    await page.setViewportSize({ width: 1280, height: 1500 });
    await docShot('five-factors', page);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("cost of equity after the job: the 10-year yields and Damodaran's ERP loaded live, 2330's β saved for the month (F11)", async () => {
    await page.goto(`${BASE}/data`);
    const series = (await page.locator('#market-series').innerText()).replace(/\s+/g, ' ');
    check(/us_treasury_10y .*? \d{4}-\d{2} [\d.]+% (FRED|US Treasury)/.test(series), `the US 10-year loaded live, got ${series}`);
    check(/tw_govt_10y .*? \d{4}-\d{2} [\d.]+% Central Bank of the ROC/.test(series), `Taiwan's 10-year loaded live, got ${series}`);
    check(/us_implied_erp .*? \d{4}-\d{2} [\d.]+% Damodaran Online/.test(series), `Damodaran's ERP loaded live, got ${series}`);
    await page.goto(`${BASE}/capm`);
    // 2330 is held, so this month's refresh saved its β on live closes.
    const tsmc = await costRow('2330');
    console.log(`  2330 ${tsmc.join(' | ')}`);
    check(tsmc[2]?.includes(`${taipeiToday} 存入`), `2330's β from this month's refresh, got ${tsmc[2]}`);
    const rate = pct(tsmc[5]);
    check(rate > 2 && rate < 15, `a plausible cost of equity for 2330, got ${tsmc[5]}`);
    await snap('capm-after-job');
  });

  await step("valuation after the job: live filings for AAPL (SEC) and 2330 (FinMind), each watched stock valued again on its new quarter (F12)", async () => {
    await page.goto(`${BASE}/data`);
    const filings = (await page.locator('#filings').innerText()).replace(/\s+/g, ' ');
    console.log(`  ${filings}`);
    check(/AAPL \d{4}-\d{2}-\d{2} \d{4}-\d{2}-\d{2} SEC EDGAR \d+/.test(filings), `AAPL's quarters from SEC, got ${filings}`);
    check(/2330 \d{4}-\d{2}-\d{2} — FinMind \d+/.test(filings), `2330's quarters from FinMind, got ${filings}`);
    await page.goto(`${BASE}/valuation?t=AAPL`);
    const quarter = await fact('Newest quarter');
    check(/SEC EDGAR · \d{4}-\d{2}-\d{2} 申報/.test(quarter) && !quarter.includes('2026-06-30 demo'), `AAPL's live newest quarter, got ${quarter}`);
    await page.getByText(/^Saved values \(\d+\)/).click();
    check(/財報 \d{4}-\d{2}-\d{2}/.test(await body()), 'valued again after the live filing');
    await snap('valuation-after-job');
  });

  await step("red flags after the job: 2330's industry and audit firm from TWSE, AAPL's SIC from SEC, both scanned today (N3)", async () => {
    // The first run scanned them; the second, as on GitHub Actions, found none due.
    const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/job_runs?select=detail&job=eq.nightly_prices&order=id`, { headers: { apikey: SECRET_KEY } });
    const runs = (await res.json()).map((row) => row.detail?.redFlags?.scanned ?? null);
    check(runs.length >= 2 && runs[0]?.includes('AAPL') && runs[0]?.includes('2330') && runs[1]?.length === 0, `scanned by the first run, none due on the second, got ${JSON.stringify(runs)}`);
    await page.goto(`${BASE}/data`);
    check((await body()).includes('紅旗指標：已掃描 （無到期）'), 'the latest run says none was due');
    await page.goto(`${BASE}/red-flags?t=2330`);
    check((await fact('Industry')).includes('半導體業') && (await fact('Last scan')).includes(taipeiToday), `2330's live profile and today's scan, got ${await fact('Industry')}`);
    const tsmc = await page.locator('main table').first().innerText();
    check(new RegExp(`Restatement[\\s\\S]*檢查於 ${taipeiToday}，自 2026-10-11 起讀取`).test(tsmc), "TWSE's announcements read, since the seed's first night");
    if (process.env.MOENV_API_KEY) check(new RegExp(`Environmental penalties[\\s\\S]*檢查於 ${taipeiToday}`).test(tsmc), 'the penalties checked by business ID');
    await page.goto(`${BASE}/red-flags?t=AAPL`);
    const apple = await page.locator('main table').first().innerText();
    check(new RegExp(`Going-concern opinion[\\s\\S]*檢查於 ${taipeiToday}`).test(apple), 'the going-concern search ran');
    await snap('red-flags-after-job');
  });

  await step("dividends after the job: each holding's live dividends looked up at its source and saved (the dividend prompt)", async () => {
    const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/job_runs?select=detail&job=eq.nightly_prices&order=id`, { headers: { apikey: SECRET_KEY } });
    const [first] = (await res.json()).map((row) => row.detail?.dividends ?? null);
    // Taiwan from FinMind, a Nasdaq-listed stock from Nasdaq, an NYSE Arca fund from Alpha Vantage or its adjusted closes.
    check(first?.checked?.['2330'] === 'finmind' && first?.checked?.AAPL === 'nasdaq' && ['alphavantage', 'adjusted_close'].includes(first?.checked?.VT) && first.saved >= 2, `looked up at each source, got ${JSON.stringify(first)}`);
    check(!('AGGU' in first.checked), 'a reinvesting fund is not looked up');
    const saved = await (await fetch(`http://127.0.0.1:${GATEWAY_PORT}/rest/v1/dividend_events?select=ticker,ex_date,pay_date,amount,source&source=neq.demo&order=ticker,ex_date`, { headers: { apikey: SECRET_KEY } })).json();
    // Both pay every quarter, so the last three months hold one of each, with its payment date.
    for (const [ticker, source] of [['2330', 'finmind'], ['AAPL', 'nasdaq']]) {
      const rows = saved.filter((row) => row.ticker === ticker);
      check(rows.length >= 1 && rows.every((row) => row.source === source && row.pay_date >= row.ex_date && row.amount > 0), `${ticker} from ${source} with its payment date, got ${JSON.stringify(rows)}`);
    }
    await page.goto(`${BASE}/data`);
    check(/配息：已查詢 [^\n]*2330（FinMind）/.test(await page.locator('#dividends').innerText()), 'the data status page lists the lookups');
  });

  await step("look-through after the job: VT's live file from Vanguard and 00692's from Fubon, with sectors (F14)", async () => {
    await page.goto(`${BASE}/data`);
    const files = (await page.locator('#holdings-files').innerText().catch(() => '')).replace(/\s+/g, ' ');
    // The first run read them; its line may be under an older run, so the page is the check.
    await page.goto(`${BASE}/look-through`);
    const funds = (await page.locator('#funds').innerText()).replace(/\s+/g, ' ');
    console.log(`  ${files || '(holdings line from an earlier run)'}\n  ${funds}`);
    const vt = /VT NT\$[\d,]+ (\d{4}-\d{2}-\d{2}) · Vanguard · (\d+) 檔，列名 (\d+)%/.exec(funds);
    check(vt !== null && Number(vt[2]) > 5000 && Number(vt[3]) > 90, `VT's live file, got ${funds}`);
    const tw = /00692 NT\$[\d,]+ (\d{4}-\d{2}-\d{2}) · 富邦投信 · (\d+) 檔/.exec(funds);
    check(tw !== null && Number(tw[2]) > 50, `00692's live file, got ${funds}`);
    const sectors = await page.locator('#sectors').innerText();
    check(/Information Technology 資訊科技\s+\d+\.\d%/.test(sectors), `sectors from the live files, got ${sectors}`);
    await snap('look-through-after-job');
  });

  await step('sectors after the job: every SPDR fund\'s and TWSE industry index\'s live closes, a year of returns (N7)', async () => {
    await page.goto(`${BASE}/sectors`);
    await page.locator('.chart-heatmap svg').waitFor();
    check(new RegExp(`收盤價至 (${taipeiToday}|\\d{4}-\\d{2}-\\d{2})`).test(await body()) && !(await body()).includes('收盤價至 2026-10-23 '), 'newer than the seed');
    const returns = await page.locator('#sector-returns').innerText();
    console.log(`  ${returns.split('\n').slice(0, 4).join(' | ')}`);
    check(/Information Technology 資訊科技 US · XLK(\s+[+−]\d+\.\d%){5}/.test(returns), `XLK's live returns for every period, got ${returns}`);
    check(/Financials 金融 TW · FINANCIALINSURANCE(\s+[+−]\d+\.\d%){5}/.test(returns), `the TWSE financials index live, got ${returns}`);
    await snap('sectors-after-job');
  });

  await step('holdings after the job: gold valued at the gold price, closes dated', async () => {
    await page.goto(`${BASE}/holdings`);
    const row = page.locator('tr', { hasText: 'Gold bar (demo)' });
    const cells = await row.locator('td').allInnerTexts();
    // 5 g at about NT$4,000+ a gram, no longer the NT$15,000 typed by hand, and not marked estimated.
    const value = Number((cells[3] ?? '').replace(/[^\d]/g, ''));
    check(value > 15000 && !(cells[3] ?? '').includes('*'), `gold at the gold price, got ${cells[3]}`);
    check(/^\d{4}-\d{2}-\d{2}$/.test((cells[4] ?? '').trim()), `gold dated by its price, got ${cells[4]}`);
    await snap('holdings-after-job');
    await page.evaluate(() => window.scrollTo(0, 0));
    await docShot('holdings', page);
  });
} else {
  results.push('skip  nightly job steps: no FINMIND_TOKEN, or E2E_NIGHTLY=0');
}

await step('signing out ends the session', async () => {
  await page.getByRole('button', { name: /Sign out/ }).click();
  await page.waitForURL('**/login');
  await page.goto(`${BASE}/holdings`);
  await page.waitForURL('**/login');
});

await browser.close();
pushService.close();
for (; expectedNotFound > 0; expectedNotFound--) {
  const index = problems.findIndex((line) => line.includes('status of 404'));
  if (index !== -1) problems.splice(index, 1);
}
console.log(results.join('\n'));
console.log(problems.length ? `\nbrowser errors:\n${problems.join('\n')}` : '\nno browser errors');
process.exit(results.some((line) => line.startsWith('FAIL')) ? 1 : 0);
