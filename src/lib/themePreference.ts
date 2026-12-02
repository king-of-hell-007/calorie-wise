import { supabase, resolveCurrentUserId, isSupabaseConfigured } from '@/integrations/supabase/client';

export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'cw-theme';

export function normalizeThemePreference(raw?: string | null): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

export async function loadUserThemePreference(): Promise<ThemePreference | null> {
  try {
    const userId = await resolveCurrentUserId();
    if (!userId) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('theme_preference')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data?.theme_preference) {
      return null;
    }

    return normalizeThemePreference(data.theme_preference);
  } catch {
    return null;
  }
}

export async function syncThemePreferenceToBackend(theme: ThemePreference): Promise<void> {
  const normalized = normalizeThemePreference(theme);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage quota issues
  }

  try {
    const userId = await resolveCurrentUserId();
    if (!userId) return;

    const { error } = await supabase
      .from('profiles')
      .update({ theme_preference: normalized })
      .eq('id', userId);

    // Gracefully ignore schema mismatch if the user hasn't run the additive SQL migration yet
    if (error && isSupabaseConfigured && !/theme_preference/i.test(error.message || '')) {
      console.warn('Could not sync theme preference to Supabase:', error.message);
    }
  } catch {
    // Best-effort backend sync; local theme remains active
  }
}
