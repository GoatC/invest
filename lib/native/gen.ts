/**
 * Writes the native app's generated Swift and test fixtures from their sources (docs/prd/12-native-app.md):
 * the shell's colours and motion from app/globals.css, the preload timing, the contract's fixtures.
 * Run after changing any of them: `npm run native:gen`. lib/native/generated.test.ts checks it was.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { nativeOutputs } from './outputs';

const root = join(import.meta.dirname, '..', '..');
for (const [path, content] of Object.entries(nativeOutputs())) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
  console.log(`wrote ${path}`);
}
