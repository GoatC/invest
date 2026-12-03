/**
 * config native_app (docs/prd/12-native-app.md, "Switch and rollback"): the screens the iOS app may
 * draw natively. Empty before its migration or when unreadable: the app is then today's app exactly.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { readNativeSettings } from '../native/settings';
import { rows } from './core';

export async function loadNativeScreens(supabase: SupabaseClient): Promise<string[]> {
  const [row] = await rows<{ value: unknown }>('config', supabase.from('config').select('value').eq('key', 'native_app'));
  return readNativeSettings(row?.value).screens;
}
