import { hiddenOn, type Banner } from '../models/banners';
import type { ShellNext } from '../shell';

/**
 * What waits on Hugo, as the shell shows it above its tab bar: the same ShellNext the page bridge
 * reads off the in-app banner (components/shell-bridge.tsx readNext, components/guide-banner.tsx):
 * the first banner not hidden on this page, and how many more wait behind it.
 */
export function shellNextOf(banners: readonly Banner[], path: string): ShellNext | null {
  const here = banners.filter((banner) => !hiddenOn(banner, path));
  const first = here[0];
  if (!first) return null;
  // ✕ (稍後再說) is on every banner, so it can always be put off.
  return { text: first.text.zh, href: first.action.href, label: first.action.label.zh, more: here.length - 1, later: true, tone: first.tone };
}
