import { currentSession } from '@/lib/auth';
import { loadBanners } from '@/lib/data/banners';
import { taipeiToday } from '@/lib/dates';
import type { NativeErrorBody } from '@/lib/native/contract';
import { screenEnvelope } from '@/lib/native/envelope';
import { findScreen } from '@/lib/native/registry';
import { sitePath } from '@/lib/shell';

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
  try {
    const query = new URL(path, 'http://site').searchParams;
    const today = taipeiToday();
    const envelope = await screenEnvelope(found.def, { supabase: session.supabase, path, params: found.params, query, today }, () => loadBanners(session.supabase, today));
    return Response.json(envelope, { headers: NO_STORE });
  } catch (error) {
    console.error('native screen', path, error);
    return fail('failed', 500);
  }
}
