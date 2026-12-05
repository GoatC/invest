import type { ShellNext, ShellTab, ShellTop } from '../shell';

/**
 * What the native app and the server say to each other (docs/prd/12-native-app.md, "Part 1"),
 * mirrored in Swift by ios/LongViewKit/Sources/LongViewCore/Contract.swift. The app ignores fields it
 * does not know, so a field may be added without a new version; renaming or removing one needs `v: 2`.
 */
export const NATIVE_API_VERSION = 1;
export const NATIVE_API_PREFIX = '/api/native/';

export interface NativeScreenRef {
  id: string;
  /** The site paths it draws: `/`, `/holdings/[id]` (lib/native/registry.ts matchPattern). */
  pattern: string;
}

/** GET /api/native/v1/boot */
export interface NativeBoot {
  v: typeof NATIVE_API_VERSION;
  /** The site's build (lib/version.ts). */
  version: string;
  tabs: readonly ShellTab[];
  /** The screens switched on (config native_app) that this server builds. */
  screens: NativeScreenRef[];
  /** Every screen this server builds, switched on or not: what a debug build's `-LVNative all` may draw. */
  available: NativeScreenRef[];
}

/** GET /api/native/v1/screen?path= */
export interface ScreenEnvelope<Body = unknown> {
  v: typeof NATIVE_API_VERSION;
  screen: string;
  path: string;
  /** When it was worked out, an ISO instant. */
  at: string;
  /** The same tab, top and next the web page sends the shell (lib/shell.ts). */
  shell: { tab: string | null; top: ShellTop; next: ShellNext | null };
  /** The line under every page (app/layout.tsx), which the native screen draws after its content as the page does. */
  footer?: { text: string; a11y: string };
  /** The screen's own fields: display text in Chinese, accessible names under `a11y`, identifiers under id, key, href, symbol, tone, kind, line, chart. */
  body: Body;
}

export interface NativeErrorBody {
  error: 'signed-out' | 'not-native' | 'failed';
}
