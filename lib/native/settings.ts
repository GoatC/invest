/** config native_app: the screen ids the app may draw natively; empty, or unreadable, is today's app. */
export function readNativeSettings(value: unknown): { screens: string[] } {
  const screens = (value as { screens?: unknown } | null | undefined)?.screens;
  return { screens: Array.isArray(screens) ? screens.filter((id): id is string => typeof id === 'string') : [] };
}
