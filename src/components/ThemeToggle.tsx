import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import {
  THEME_STORAGE_KEY,
  loadUserThemePreference,
  syncThemePreferenceToBackend,
  type ThemePreference,
} from '@/lib/themePreference';

interface ThemeToggleProps {
  className?: string;
  compact?: boolean;
}

export const ThemeToggle = ({ className, compact = false }: ThemeToggleProps) => {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === 'dark';

  const handleToggle = () => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    setTheme(next);
    void syncThemePreferenceToBackend(next);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'inline-flex items-center justify-center rounded-lg border border-border bg-secondary text-foreground hover:bg-secondary/80 transition-colors shrink-0 touch-manipulation',
        compact ? 'h-8 w-8' : 'h-9 w-9',
        className
      )}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-500" />
      ) : (
        <Moon className="w-4 h-4 text-foreground" />
      )}
    </button>
  );
};

export const ThemeSyncBridge = () => {
  const { setTheme } = useTheme();

  useEffect(() => {
    let active = true;

    const hydrateFromProfile = async (forceProfile: boolean) => {
      try {
        // Respect a user's explicit local choice unless auth state just changed (sign-in)
        const existingLocal =
          typeof window !== 'undefined' && window.localStorage
            ? window.localStorage.getItem(THEME_STORAGE_KEY)
            : null;
        if (existingLocal && !forceProfile) {
          return;
        }

        const remotePref = await loadUserThemePreference();
        if (active && remotePref) {
          setTheme(remotePref);
        }
      } catch {
        // Non-blocking theme hydration
      }
    };

    void hydrateFromProfile(false);

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        void hydrateFromProfile(true);
      }
    });

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [setTheme]);

  return null;
};
