/** Supabase client voor de mobiele app. Alleen publishable key — nooit service keys. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

import { env } from './env';

export const supabase = createClient(env.supabaseUrl, env.supabasePublishableKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // De app vangt de redirect zelf op (Linking), niet de client.
    detectSessionInUrl: false,
    // PKCE: bij Google-login komt er een code terug die de app inwisselt;
    // de verifier staat in AsyncStorage, dus dat werkt ook na een koude start.
    flowType: 'pkce',
  },
});
