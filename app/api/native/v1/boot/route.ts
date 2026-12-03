import { currentSession } from '@/lib/auth';
import { orDataError, DataError } from '@/lib/data/core';
import { loadNativeScreens } from '@/lib/data/native';
import { bootModel } from '@/lib/native/boot';
import type { NativeErrorBody } from '@/lib/native/contract';
import { siteVersion } from '@/lib/version';

/** What the native app learns when it opens (docs/prd/12-native-app.md): the tabs and the screens switched on. */
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' };

export async function GET() {
  const session = await currentSession();
  if (!session) return Response.json({ error: 'signed-out' } satisfies NativeErrorBody, { status: 401, headers: NO_STORE });
  const enabled = await orDataError(loadNativeScreens(session.supabase));
  // A failed read draws every page as the web page: the app is never worse than before.
  return Response.json(bootModel({ version: siteVersion(), enabled: enabled instanceof DataError ? [] : enabled }), { headers: NO_STORE });
}
