import { DataError, orDataError } from '@/lib/data/core';
import { bi, SITE_FOOTER, zh } from '@/lib/i18n';
import type { Banner } from '@/lib/models/banners';
import { NATIVE_API_VERSION, type ScreenEnvelope } from '@/lib/native/contract';
import { shellNextOf } from '@/lib/native/next';
import { pathnameOf, type NativeScreenDef, type ScreenContext } from '@/lib/native/registry';
import { shellTab } from '@/lib/shell';

/**
 * The envelope of one screen's model. Its `at` is the instant the reads began, never later than the rows they read: the page's
 * own `at` is taken after its reads, so a model read before a save can never count as fresher than the page drawn after it.
 */
export async function screenEnvelope(def: NativeScreenDef, ctx: ScreenContext, banners: () => Promise<Banner[]>): Promise<ScreenEnvelope> {
  const at = new Date().toISOString();
  const pathname = pathnameOf(ctx.path);
  const [parts, shown] = await Promise.all([def.build(ctx), orDataError(banners())]);
  return {
    v: NATIVE_API_VERSION,
    screen: def.id,
    path: ctx.path,
    at,
    shell: { tab: shellTab(pathname, false), top: parts.top, next: shown instanceof DataError ? null : shellNextOf(shown, pathname) },
    footer: { text: zh(SITE_FOOTER), a11y: bi(SITE_FOOTER) },
    body: parts.body,
  };
}
