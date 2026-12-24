import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MORE, SHELL_TABS, reminderPrefs, remindersMessage, sameNext, sameTop, shellBack, shellMove, shellOpenUrl, shellState, shellTab, sitePath, type ShellTop } from './shell';

describe('the iOS shell: what the page tells it and does for it', () => {
  it('lists the tabs as the web tab bar does, the dashboard in the middle and More last', () => {
    assert.deepEqual(
      SHELL_TABS.map((tab) => tab.key),
      ['/holdings', '/performance', '/', '/allocation', MORE],
    );
    assert.deepEqual(
      SHELL_TABS.map((tab) => tab.title),
      ['持倉', '績效', '儀表板', '配置', '更多'],
    );
  });

  it('names the tab a page belongs to: its own, a sub-tab, a page folded into it', () => {
    assert.equal(shellTab('/', false), '/');
    assert.equal(shellTab('/volatility', false), '/');
    assert.equal(shellTab('/holdings', false), '/holdings');
    assert.equal(shellTab('/valuation/AAPL', false), '/holdings');
    assert.equal(shellTab('/costs', false), '/performance');
    assert.equal(shellTab('/frontier', false), '/allocation');
  });

  it('names More on a page of a group, and while the list is open over any page', () => {
    assert.equal(shellTab('/plan', false), MORE);
    assert.equal(shellTab('/notifications', false), MORE);
    assert.equal(shellTab('/holdings', true), MORE);
  });

  it('names no tab on a page of neither a tab nor a group, and none signed out', () => {
    assert.equal(shellTab('/dividends', false), null);
    assert.equal(shellState('/login', false, false).tab, null);
    assert.equal(shellState('/login', false, false).signedIn, false);
  });

  it('sends the path, the tab and the tabs in one message', () => {
    assert.deepEqual(shellState('/attribution', false, true), { v: 1, signedIn: true, path: '/attribution', tab: '/performance', tabs: SHELL_TABS });
  });

  it('tells the shell the appearance chosen, and nothing of it when not given', () => {
    assert.equal(shellState('/', false, true, undefined, undefined, true, 'auto').theme, 'auto');
    assert.equal(shellState('/', false, true, undefined, undefined, true, 'dark').theme, 'dark');
    assert.equal('theme' in shellState('/', false, true), false);
  });

  it('tells the shell when the page was read, its toast and its one-time motions, and nothing of them when not given', () => {
    const top = { title: null, statusBar: 'dark', back: false, actions: [], segments: null } as const;
    const given = { at: '2026-12-03T01:00:00.000Z', toast: { tile: { key: 'nightly', tone: 'ok' as const, icon: '✓', code: null, title: '每夜價格', a11y: 'Nightly prices 每夜價格', value: '成功', gauge: null, chips: [{ label: '最後執行', a11y: 'Last run (Taipei)', value: '2026-12-03 09:00' }], link: { label: '每夜價格', a11y: 'Nightly prices 每夜價格', href: '/data' } }, leaving: false, close: { label: '✕', a11y: '關閉 Close' } }, play: ['intro'], playing: true, leavingAt: 1796509973416 };
    const state = shellState('/', false, true, top, null, true, 'light', undefined, given);
    assert.equal(state.at, given.at);
    assert.deepEqual(state.toast, given.toast);
    assert.deepEqual(state.play, ['intro']);
    assert.equal(state.playing, true);
    assert.equal(state.leavingAt, 1796509973416);
    const bare = shellState('/', false, true);
    for (const key of ['at', 'toast', 'play', 'playing', 'leavingAt']) assert.equal(key in bare, false);
    assert.equal(shellState('/', false, true, undefined, undefined, undefined, undefined, undefined, { toast: null }).toast, null);
  });

  it('tells the shell a tapped link\'s bar is showing, and nothing of it when not given', () => {
    assert.equal(shellState('/', false, true, undefined, undefined, undefined, undefined, undefined, { pending: true }).pending, true);
    assert.equal(shellState('/', false, true, undefined, undefined, undefined, undefined, undefined, { pending: false }).pending, false);
    assert.equal('pending' in shellState('/', false, true), false);
  });

  it('opens a tab from another page, from its own sub-page and from under the list', () => {
    assert.deepEqual(shellMove('/holdings', '/', false), { do: 'open', href: '/holdings' });
    assert.deepEqual(shellMove('/', '/volatility', false), { do: 'open', href: '/' });
    assert.deepEqual(shellMove('/performance', '/plan', true), { do: 'open', href: '/performance' });
  });

  it('goes to the top on a second tap, toggles the list on More, and ignores a tab it does not know', () => {
    assert.deepEqual(shellMove('/holdings', '/holdings', false), { do: 'top' });
    assert.deepEqual(shellMove('/holdings', '/holdings', true), { do: 'none' });
    assert.deepEqual(shellMove(MORE, '/holdings', false), { do: 'more' });
    assert.deepEqual(shellMove('/nowhere', '/', false), { do: 'none' });
  });
});

describe('the iOS shell: reminders on the phone and the way in from a push', () => {
  const reminders = [
    { id: 'weekly:2026-11-15', kind: 'weekly' as const, at: '2026-11-15T12:00:00.000Z', title: '每週檢視', body: '…', url: '/' },
    { id: 'event:cpi', kind: 'event' as const, at: '2026-11-18T00:00:00.000Z', title: '2 天後：美國 CPI', body: '…', url: '/volatility#events' },
    { id: 'dividend:7:regular', kind: 'dividend' as const, at: '2026-11-20T00:00:00.000Z', title: 'VT 配息', body: '…', url: '/cash-flows' },
  ];

  it('leaves the three the web app pushes off while a device gets its pushes, and the expiry reminder on', () => {
    assert.deepEqual(reminderPrefs(null, 1), { weekly: false, event: false, dividend: false, expiry: true });
    assert.deepEqual(reminderPrefs(undefined, 0), { weekly: true, event: true, dividend: true, expiry: true });
  });

  it('keeps what was chosen, and fills only what is missing or malformed', () => {
    assert.deepEqual(reminderPrefs({ weekly: true, expiry: false, event: 'yes' }, 2), { weekly: true, event: false, dividend: false, expiry: false });
  });

  it('hands the shell only the kinds chosen', () => {
    const message = remindersMessage(reminders, { weekly: true, event: false, dividend: true, expiry: false });
    assert.deepEqual(message.items.map((reminder) => reminder.id), ['weekly:2026-11-15', 'dividend:7:regular']);
    assert.equal(message.v, 1);
    assert.equal(message.expiry, false);
  });

  it('opens a page of the site in the shell, and refuses anything that is not one', () => {
    assert.equal(shellOpenUrl('/volatility#events'), 'longview://open?path=%2Fvolatility%23events');
    assert.equal(shellOpenUrl('/cash-flows?new=dividend&event=7'), 'longview://open?path=%2Fcash-flows%3Fnew%3Ddividend%26event%3D7');
    for (const bad of ['https://evil.example/', '//evil.example', 'volatility', '/\\evil', '']) assert.equal(shellOpenUrl(bad), null, bad);
    assert.equal(sitePath(null), null);
  });
});

describe('the top of the page, drawn by the shell (proposal G02)', () => {
  const TOP: ShellTop = { title: '持倉', statusBar: 'dark', back: false, actions: [{ key: 'add', symbol: 'plus', label: '新增交易 Add trade' }], segments: { labels: ['總覽', '交易', '現金流', '觀察清單'], current: 0 } };

  it('adds the top to the message only when the page gives one', () => {
    assert.equal('top' in shellState('/holdings', false, true), false);
    assert.deepEqual(shellState('/holdings', false, true, TOP).top, TOP);
  });

  it('shows a back button on a page reached from inside another, not on a page of the navigation', () => {
    for (const path of ['/', '/holdings', '/volatility', '/attribution', '/plan', '/rules']) assert.equal(shellBack(path), false, path);
    for (const path of ['/holdings/chart/NVDA', '/valuation/AAPL', '/securities/new', '/assets/new']) assert.equal(shellBack(path), true, path);
  });

  it('tells a change of title, status bar, back button or controls apart from the same top', () => {
    assert.equal(sameTop(TOP, { ...TOP, actions: [{ ...TOP.actions[0]! }] }), true);
    assert.equal(sameTop(TOP, { ...TOP, title: '績效' }), false);
    assert.equal(sameTop(TOP, { ...TOP, statusBar: 'light' }), false);
    assert.equal(sameTop(TOP, { ...TOP, actions: [] }), false);
    assert.equal(sameTop(TOP, { ...TOP, segments: { labels: TOP.segments!.labels, current: 1 } }), false);
    assert.equal(sameTop(TOP, { ...TOP, segments: null }), false);
    assert.equal(sameTop(null, null), true);
    assert.equal(sameTop(TOP, null), false);
  });
});

describe('what waits on Hugo, above the shell’s tab bar (proposal G04)', () => {
  const NEXT = { text: '大額資金 NT$50,000 尚未排分批計畫。', href: '/windfall', label: '去規劃', more: 1, later: true, tone: 'info' as const };

  it('says nothing waits with null, and leaves the field out for a page that does not read it', () => {
    assert.equal(shellState('/', false, true, undefined, null).next, null);
    assert.equal(shellState('/', false, true, undefined, null, false).opened, false, 'still opening: the shell keeps its cover');
    assert.equal('opened' in shellState('/', false, true), false);
    assert.equal(shellState('/', false, true, undefined, null, false, undefined, 0.5).progress, 0.5, 'still opening: how far, for the line on the cover');
    assert.equal(shellState('/', false, true, undefined, null, false, undefined, 1.2).progress, 1, 'never past the end');
    assert.equal('progress' in shellState('/', false, true, undefined, null, true, undefined, 1), false, 'opened: no progress');
    assert.equal('progress' in shellState('/', false, true, undefined, null, false), false);
    assert.equal('next' in shellState('/', false, true), false);
    assert.deepEqual(shellState('/', false, true, undefined, NEXT).next, NEXT);
  });

  it('tells a new thing waiting apart from the same one', () => {
    assert.equal(sameNext(NEXT, { ...NEXT }), true);
    assert.equal(sameNext(NEXT, { ...NEXT, more: 0 }), false);
    assert.equal(sameNext(NEXT, null), false);
    assert.equal(sameNext(null, null), true);
  });
});
