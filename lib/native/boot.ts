import { SHELL_TABS } from '../shell';
import { NATIVE_API_VERSION, type NativeBoot } from './contract';
import { NATIVE_SCREENS, type NativeScreenDef } from './registry';

/** What the app learns when it opens: the tabs, and the screens switched on that this server builds. */
export function bootModel({ version, enabled, screens = NATIVE_SCREENS }: { version: string; enabled: readonly string[]; screens?: readonly NativeScreenDef[] }): NativeBoot {
  return {
    v: NATIVE_API_VERSION,
    version,
    tabs: SHELL_TABS,
    screens: screens.filter((screen) => enabled.includes(screen.id)).map(({ id, pattern }) => ({ id, pattern })),
    available: screens.map(({ id, pattern }) => ({ id, pattern })),
  };
}

