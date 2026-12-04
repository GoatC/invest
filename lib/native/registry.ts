import type { SupabaseClient } from '@supabase/supabase-js';

import type { ShellTop } from '../shell';
import { dashboardScreen } from './screens/dashboard';

/**
 * The screens the native app can draw, each with the site paths it covers and the function that
 * works out its screen model (lib/native/screens/<id>.ts). A screen is drawn natively only when config native_app also lists it (lib/native/boot.ts).
 */
export interface ScreenContext {
  supabase: SupabaseClient;
  /** The site path asked for, query included. */
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  /** Taipei's date (lib/dates.ts taipeiToday). */
  today: string;
}

export interface ScreenParts {
  top: ShellTop;
  body: unknown;
}

export interface NativeScreenDef {
  id: string;
  pattern: string;
  build: (ctx: ScreenContext) => Promise<ScreenParts>;
}

export const NATIVE_SCREENS: readonly NativeScreenDef[] = [dashboardScreen];

/** The pathname of a site path: no query, no hash, no trailing slash but the root's. */
export function pathnameOf(path: string): string {
  const bare = path.split(/[?#]/)[0] ?? '/';
  return bare.length > 1 ? bare.replace(/\/+$/, '') || '/' : bare;
}

/** `/holdings/[id]` against `/holdings/42?x=1` → `{ id: '42' }`; null when it is not that page. */
export function matchPattern(pattern: string, path: string): Record<string, string> | null {
  const want = pattern.split('/');
  const have = pathnameOf(path).split('/');
  if (want.length !== have.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    const name = /^\[([a-zA-Z]+)\]$/.exec(want[i]!)?.[1];
    if (name) {
      if (!have[i]) return null;
      try {
        params[name] = decodeURIComponent(have[i]!);
      } catch {
        return null;
      }
    } else if (want[i] !== have[i]) return null;
  }
  return params;
}

export function findScreen(path: string, screens: readonly NativeScreenDef[] = NATIVE_SCREENS): { def: NativeScreenDef; params: Record<string, string> } | null {
  for (const def of screens) {
    const params = matchPattern(def.pattern, path);
    if (params) return { def, params };
  }
  return null;
}

/** The cases the Swift router must agree on: written to LongViewCore's fixtures (routes.json). */
export const ROUTE_CASES: ReadonlyArray<{ pattern: string; path: string; params: Record<string, string> | null }> = [
  { pattern: '/', path: '/', params: {} },
  { pattern: '/', path: '/?via=push', params: {} },
  { pattern: '/', path: '/holdings', params: null },
  { pattern: '/holdings', path: '/holdings/', params: {} },
  { pattern: '/holdings', path: '/holdings?view=map#top', params: {} },
  { pattern: '/holdings/[id]', path: '/holdings/42', params: { id: '42' } },
  { pattern: '/holdings/[id]', path: '/holdings', params: null },
  { pattern: '/holdings/[id]', path: '/holdings//', params: null },
  { pattern: '/holdings/chart/[ticker]', path: '/holdings/chart/2330.TW', params: { ticker: '2330.TW' } },
  { pattern: '/securities/[ticker]', path: '/securities/%E5%8F%B0%E7%A9%8D', params: { ticker: '台積' } },
  { pattern: '/allocation/targets', path: '/allocation', params: null },
];
