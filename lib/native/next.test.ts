import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Banner } from '../models/banners';
import { shellNextOf } from './next';

const banner = (key: string, hideOn: string[], tone: Banner['tone'] = 'act'): Banner => ({
  key,
  kind: 'dividend' as Banner['kind'],
  tone,
  text: { en: `${key} text`, zh: `${key} 文字` },
  action: { label: { en: 'Go', zh: '去記錄' }, href: `/${key}` },
  hideOn,
});

describe('shellNextOf: what the shell shows above its tab bar, as the page tells it', () => {
  it('takes the first banner shown on the page, and counts the rest', () => {
    assert.deepEqual(shellNextOf([banner('dividends', ['/dividends']), banner('plan', ['/plan'], 'info')], '/'), {
      text: 'dividends 文字',
      href: '/dividends',
      label: '去記錄',
      more: 1,
      later: true,
      tone: 'act',
    });
  });

  it('skips a banner on the page it leads to', () => {
    const next = shellNextOf([banner('dividends', ['/dividends']), banner('plan', ['/plan'], 'info')], '/dividends');
    assert.equal(next?.href, '/plan');
    assert.equal(next?.more, 0);
    assert.equal(next?.tone, 'info');
  });

  it('is null when nothing waits', () => {
    assert.equal(shellNextOf([], '/'), null);
    assert.equal(shellNextOf([banner('plan', ['/plan'])], '/plan/x'), null);
  });
});
