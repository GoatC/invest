import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bi, SITE_FOOTER, zh } from '../i18n';
import { SHELL_TABS } from '../shell';
import { bootModel } from './boot';
import type { ScreenEnvelope } from './contract';
import { readCss } from './css';
import { motionSwift, readMotion } from './motion';
import { ROUTE_CASES, type NativeScreenDef } from './registry';
import { buildDashboard, dashboardTop } from './screens/dashboard';
import { DEMO_DASHBOARD_VIEW } from './screens/demo';
import { timingSwift } from './timing';
import { readTokens, tokensSwift } from './tokens';

/**
 * Every file `npm run native:gen` writes (lib/native/gen.ts), by its path from the repository's
 * root; lib/native/generated.test.ts fails while a committed one differs. The fixtures are what the
 * Swift tests decode, so a change to the contract shows on both sides.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const CORE = 'ios/LongViewKit/Sources/LongViewCore';
const FIXTURES = 'ios/LongViewKit/Tests/LongViewCoreTests/Fixtures';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const build = async () => ({ top: SAMPLE.shell.top, body: SAMPLE.body });
const SAMPLE_SCREENS: NativeScreenDef[] = [
  { id: 'dashboard', pattern: '/', build },
  { id: 'holding', pattern: '/holdings/[id]', build },
];

/** A screen model using every part of the contract, with demo words and figures. */
const SAMPLE: ScreenEnvelope<{ title: string; a11y: string; tiles: { id: string; label: string; value: string; tone: string }[]; note: string | null }> = {
  v: 1,
  screen: 'dashboard',
  path: '/?via=push',
  at: '2026-12-03T08:00:00.000Z',
  shell: {
    tab: SHELL_TABS[2]!.key,
    top: {
      title: null,
      statusBar: 'light',
      back: false,
      actions: [
        { key: 'account', symbol: 'person.crop.circle', label: '帳號 Account', sheet: '/account?sheet=account', placement: 'leading' },
        { key: 'add', symbol: 'plus', label: '新增 Add', menu: [{ key: 'trade', symbol: 'arrow.left.arrow.right', label: '交易 Trade' }] },
        { key: 'info', symbol: 'info.circle', label: '說明 About', info: '說明文字' },
      ],
      segments: { labels: ['本週', '波動'], current: 0 },
    },
    next: { text: '有 1 筆股利待記錄', href: '/dividends', label: '去記錄', more: 1, later: true, tone: 'act' },
  },
  body: {
    title: '總市值',
    a11y: 'Portfolio value 總市值',
    tiles: [{ id: 'week', label: '本週', value: '+NT$1,234', tone: 'up' }],
    note: null,
  },
};

/** The dashboard's model for the demo view, wrapped as the server sends it (app/api/native/v1/screen/route.ts), at a fixed instant. */
const DASHBOARD: ScreenEnvelope = {
  v: 1,
  screen: 'dashboard',
  path: '/',
  at: '2026-01-01T00:00:00.000Z',
  shell: { tab: SHELL_TABS[2]!.key, top: dashboardTop(), next: null },
  footer: { text: zh(SITE_FOOTER), a11y: bi(SITE_FOOTER) },
  body: buildDashboard(DEMO_DASHBOARD_VIEW, 'redUp'),
};

export function nativeOutputs(): Record<string, string> {
  const sheet = readCss(readFileSync(join(ROOT, 'app', 'globals.css'), 'utf8'));
  return {
    'ios/Native/Theme/Generated/Tokens.swift': tokensSwift(readTokens(sheet)),
    'ios/Native/Theme/Generated/Motion.swift': motionSwift(readMotion(sheet)),
    [`${CORE}/Generated/Timing.swift`]: timingSwift(),
    [`${FIXTURES}/routes.json`]: json(ROUTE_CASES),
    [`${FIXTURES}/boot.json`]: json(bootModel({ version: 'demo', enabled: ['holding', 'dashboard'], screens: SAMPLE_SCREENS })),
    [`${FIXTURES}/screen-sample.json`]: json(SAMPLE),
    [`${FIXTURES}/screen-dashboard.json`]: json(DASHBOARD),
  };
}
