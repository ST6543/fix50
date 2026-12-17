/**
 * Thema-provider: Automatisch (volgt het toestel), donker of licht.
 *
 * De keuze staat lokaal (offline-cache) én in user_settings.theme. Een wijziging
 * geldt direct in de hele app; mislukt het opslaan op de server, dan blijft de
 * keuze lokaal staan en proberen we het bij de volgende start opnieuw.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { getUserSettings, updateUserSettings } from '@/services/notifications';
import { cacheDelete, cacheGet, cacheSet } from '@/services/offline-cache';
import { setActiveScheme, type ResolvedScheme, type ThemePreference } from '@/theme';

const THEME_KEY = 'theme_preference';
const PENDING_KEY = 'theme_pending_sync';

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedScheme;
  setPreference: (next: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'auto',
  resolved: 'dark',
  setPreference: async () => undefined,
});

function isPreference(value: unknown): value is ThemePreference {
  return value === 'auto' || value === 'dark' || value === 'light';
}

function resolve(preference: ThemePreference, system: string | null | undefined): ResolvedScheme {
  if (preference !== 'auto') return preference;
  return system === 'light' ? 'light' : 'dark';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;
  const [preference, setPreferenceState] = useState<ThemePreference>('auto');
  const resolved = resolve(preference, system);

  // Altijd vóór de kinderen: zij lezen colors/typography via het actieve palet.
  setActiveScheme(resolved);

  // Lokale keuze laden: direct de juiste kleurmodus, ook zonder netwerk.
  useEffect(() => {
    let alive = true;
    cacheGet<ThemePreference>(THEME_KEY)
      .then((stored) => {
        if (alive && isPreference(stored)) setPreferenceState(stored);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // Keuze van de gebruiker uit user_settings halen (of een openstaande lokale wijziging pushen).
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      try {
        const local = await cacheGet<ThemePreference>(THEME_KEY);
        const pending = await cacheGet<boolean>(PENDING_KEY);
        if (pending && isPreference(local)) {
          await updateUserSettings({ theme: local });
          await cacheDelete(PENDING_KEY);
          return;
        }
        const settings = await getUserSettings();
        const stored = (settings as { theme?: unknown } | null)?.theme;
        if (alive && isPreference(stored)) {
          setPreferenceState(stored);
          await cacheSet(THEME_KEY, stored);
        }
      } catch {
        // Offline of migratie nog niet toegepast: de lokale keuze blijft gelden.
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  const setPreference = useCallback(
    async (next: ThemePreference) => {
      setPreferenceState(next);
      setActiveScheme(resolve(next, system));
      try {
        await cacheSet(THEME_KEY, next);
        await cacheSet(PENDING_KEY, true);
        await updateUserSettings({ theme: next });
        await cacheDelete(PENDING_KEY);
      } catch {
        // Lokaal bewaard; bij de volgende start opnieuw proberen.
      }
    },
    [system],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function themePreferenceLabel(preference: ThemePreference): string {
  if (preference === 'auto') return 'Automatisch (donker of licht)';
  if (preference === 'light') return 'Licht';
  return 'Donker';
}
