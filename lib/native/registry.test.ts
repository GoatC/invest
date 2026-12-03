import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findScreen, matchPattern, ROUTE_CASES, type NativeScreenDef } from './registry';

describe('matchPattern: a site path against a screen\'s pattern', () => {
  it('matches the root only by itself', () => {
    assert.deepEqual(matchPattern('/', '/'), {});
    assert.equal(matchPattern('/', '/holdings'), null);
  });

  it('takes a [param] from its segment, decoded, and ignores the query, the hash and a trailing slash', () => {
    assert.deepEqual(matchPattern('/holdings/[id]', '/holdings/42?x=1#top'), { id: '42' });
    assert.deepEqual(matchPattern('/holdings/chart/[ticker]', '/holdings/chart/2330.TW/'), { ticker: '2330.TW' });
    assert.deepEqual(matchPattern('/securities/[ticker]', '/securities/%E5%8F%B0%E7%A9%8D'), { ticker: '台積' });
  });

  it('refuses a different length, a different word and an empty param', () => {
    assert.equal(matchPattern('/holdings/[id]', '/holdings'), null);
    assert.equal(matchPattern('/holdings/[id]', '/assets/42'), null);
    assert.equal(matchPattern('/holdings/[id]', '/holdings//'), null);
  });

  it('agrees with every case the Swift router is tested on', () => {
    for (const { pattern, path, params } of ROUTE_CASES) assert.deepEqual(matchPattern(pattern, path), params, `${pattern} ${path}`);
  });
});

describe('findScreen', () => {
  const build = async () => ({ top: { title: null, statusBar: 'light' as const, back: false, actions: [], segments: null }, body: {} });
  const screens: NativeScreenDef[] = [
    { id: 'dashboard', pattern: '/', build },
    { id: 'holding', pattern: '/holdings/[id]', build },
  ];

  it('finds the first screen whose pattern matches, with its params', () => {
    assert.equal(findScreen('/?from=push', screens)?.def.id, 'dashboard');
    assert.deepEqual(findScreen('/holdings/7', screens)?.params, { id: '7' });
  });

  it('finds none for a page not native', () => {
    assert.equal(findScreen('/performance', screens), null);
  });
});
