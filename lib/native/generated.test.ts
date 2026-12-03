import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { nativeOutputs } from './outputs';

const ROOT = join(import.meta.dirname, '..', '..');

describe('the generated Swift and fixtures match their sources (docs/prd/12-native-app.md, F1 and F3)', () => {
  for (const [path, content] of Object.entries(nativeOutputs())) {
    it(path, () => {
      const file = join(ROOT, path);
      assert.ok(existsSync(file), `${path} is missing: run npm run native:gen`);
      assert.ok(readFileSync(file, 'utf8') === content, `${path} is out of date (app/globals.css, lib/preload-timing.ts or lib/native changed, or the file was edited): run npm run native:gen`);
    });
  }
});
