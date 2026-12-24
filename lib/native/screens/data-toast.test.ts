import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dataHealthItem } from '@/components/data-status';
import type { DataHealth } from '@/lib/models/data-health';

import { alertTile } from '@/lib/alerts';

const run = (status: string) => ({ id: 1, startedAt: '2026-12-03T00:50:00.000Z', finishedAt: '2026-12-03T01:00:00.000Z', status, detail: {} }) as never;
const health = (rest: Partial<DataHealth>): DataHealth => ({ latest: run('ok'), misses: 0, alert: false, ...rest });

describe('the data toast tile', () => {
  it('is the banner\'s own item, in the screen model\'s tile shape, linking to /data', () => {
    const tile = alertTile(dataHealthItem(health({ latest: undefined }), 3, true)!);
    assert.equal(tile.key, 'nightly');
    assert.equal(tile.tone, 'info');
    assert.equal(tile.icon, 'i');
    assert.equal(tile.title, '每夜價格');
    assert.equal(tile.value, '…');
    assert.deepEqual(tile.chips, [{ label: '尚未執行', a11y: 'Not run yet 尚未執行', value: '＊＝交易價格' }]);
    assert.equal(tile.link?.href, '/data');
    assert.equal(tile.a11y, 'Nightly prices 每夜價格 … 尚未執行 ＊＝交易價格');
  });

  it('says watch with the misses and the threshold when the job missed its nights', () => {
    const tile = alertTile(dataHealthItem(health({ misses: 3, alert: true }), 3, true)!);
    assert.equal(tile.tone, 'watch');
    assert.equal(tile.value, '3 晚未成功');
    assert.equal(tile.chips[0]?.value, '3 晚');
  });

  it('is none for a healthy run when quiet, and ok when not', () => {
    assert.equal(dataHealthItem(health({}), 3, true), null);
    assert.equal(dataHealthItem(health({}), 3)?.tone, 'ok');
  });
});
