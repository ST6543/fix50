/** Auth-context: houdt sessie + profiel bij en stelt auth-acties beschikbaar. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { supabase } from '@/lib/supabase';
import * as authService from '@/services/auth';
import type { Profile } from '@/types';
import type { Session } from '@supabase/supabase-js';
import { showAlert } from '@/lib/alert';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signUp: typeof authService.signUp;
  signIn: typeof authService.signIn;
  signInWithGoogle: typeof authService.signInWithGoogle;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    const { data } = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session);
        if (data.session?.user) void loadProfile(data.session.user.id);
      })
      .finally(() => setLoading(false));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession?.user) void loadProfile(newSession.user.id);
      else {
        setProfile(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // Google-login komt terug via de eigen scheme (of exp:// in Expo Go). De
  // sessie zetten we hier, zodat elk scherm hem meteen oppikt.
  useEffect(() => {
    let active = true;

    async function handleUrl(url: string) {
      try {
        await authService.completeGoogleSignIn(url);
      } catch (err) {
        if (!active) return;
        showAlert(
          'Inloggen met Google mislukt',
          err instanceof Error ? err.message : 'Probeer het opnieuw.',
        );
      }
    }

    const subscription = Linking.addEventListener('url', (event) => void handleUrl(event.url));
    void Linking.getInitialURL().then((url) => {
      if (url) void handleUrl(url);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      loading,
      signUp: authService.signUp,
      signIn: authService.signIn,
      signInWithGoogle: authService.signInWithGoogle,
      signOut: authService.signOut,
      refreshProfile: () => (session?.user ? loadProfile(session.user.id) : Promise.resolve()),
    }),
    [session, profile, loading, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth moet binnen AuthProvider worden gebruikt');
  return ctx;
}
