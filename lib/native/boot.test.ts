import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SHELL_TABS } from '../shell';
import { bootModel } from './boot';
import type { NativeScreenDef } from './registry';
import { readNativeSettings } from './settings';

const build = async () => ({ top: { title: null, statusBar: 'light' as const, back: false, actions: [], segments: null }, body: {} });
const screens: NativeScreenDef[] = [
  { id: 'dashboard', pattern: '/', build },
  { id: 'holdings', pattern: '/holdings', build },
];

describe('bootModel: what the app learns when it opens', () => {
  it('lists the screens switched on that this server builds, in its order', () => {
    assert.deepEqual(bootModel({ version: 'abc', enabled: ['holdings', 'nope', 'dashboard'], screens }), {
      v: 1,
      version: 'abc',
      tabs: SHELL_TABS,
      screens: [
        { id: 'dashboard', pattern: '/' },
        { id: 'holdings', pattern: '/holdings' },
      ],
      available: [
        { id: 'dashboard', pattern: '/' },
        { id: 'holdings', pattern: '/holdings' },
      ],
    });
  });

  it('lists none while config native_app is empty, which is today\'s app exactly', () => {
    assert.deepEqual(bootModel({ version: 'abc', enabled: [], screens }).screens, []);
  });
});

describe('readNativeSettings: config native_app, read defensively', () => {
  it('keeps the screen ids that are strings', () => {
    assert.deepEqual(readNativeSettings({ screens: ['dashboard', 3, 'holdings'] }), { screens: ['dashboard', 'holdings'] });
  });

  it('is empty, today\'s app, for a missing or malformed row', () => {
    assert.deepEqual(readNativeSettings(undefined), { screens: [] });
    assert.deepEqual(readNativeSettings({ screens: 'dashboard' }), { screens: [] });
    assert.deepEqual(readNativeSettings(null), { screens: [] });
  });
});
