import { currentSession } from '@/lib/auth';
import { loadBanners } from '@/lib/data/banners';
import { DataError, orDataError } from '@/lib/data/core';
import { taipeiToday } from '@/lib/dates';
import { NATIVE_API_VERSION, type NativeErrorBody, type ScreenEnvelope } from '@/lib/native/contract';
import { bi, SITE_FOOTER, zh } from '@/lib/i18n';
import { shellNextOf } from '@/lib/native/next';
import { findScreen, pathnameOf } from '@/lib/native/registry';
import { shellTab, sitePath } from '@/lib/shell';

/**
 * One screen's model for the native app (docs/prd/12-native-app.md, "Part 1"): its figures and words,
 * worked out by the page's own code on each request, with the shell's tab, top and next.
 */
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' };
const fail = (error: NativeErrorBody['error'], status: number) => Response.json({ error } satisfies NativeErrorBody, { status, headers: NO_STORE });

export async function GET(request: Request) {
  const session = await currentSession();
  if (!session) return fail('signed-out', 401);
  const path = sitePath(new URL(request.url).searchParams.get('path'));
  if (!path) return fail('failed', 400);
  const found = findScreen(path);
  if (!found) return fail('not-native', 404);
  const pathname = pathnameOf(path);
  try {
    const today = taipeiToday();
    const query = new URL(path, 'http://site').searchParams;
    const [parts, banners] = await Promise.all([
      found.def.build({ supabase: session.supabase, path, params: found.params, query, today }),
      orDataError(loadBanners(session.supabase, today)),
    ]);
    const envelope: ScreenEnvelope = {
      v: NATIVE_API_VERSION,
      screen: found.def.id,
      path,
      at: new Date().toISOString(),
      shell: { tab: shellTab(pathname, false), top: parts.top, next: banners instanceof DataError ? null : shellNextOf(banners, pathname) },
      footer: { text: zh(SITE_FOOTER), a11y: bi(SITE_FOOTER) },
      body: parts.body,
    };
    return Response.json(envelope, { headers: NO_STORE });
  } catch (error) {
    console.error('native screen', path, error);
    return fail('failed', 500);
  }
}
