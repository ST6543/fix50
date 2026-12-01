/**
 * Tests voor inloggen met Google: de redirect-URL die Supabase terugstuurt
 * (code, sessie of fout) en het afronden daarvan in de app.
 */
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      exchangeCodeForSession: jest.fn(),
      setSession: jest.fn(),
      signInWithOAuth: jest.fn(),
    },
  },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone', expoConfig: { hostUri: '127.0.0.1:8081' } },
  ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone', Bare: 'bare' },
}));

import Constants from 'expo-constants';

import { supabase } from '@/lib/supabase';
import { completeGoogleSignIn, oauthRedirectUrl, parseAuthRedirect } from '@/services/auth';

const authMock = supabase.auth as unknown as {
  exchangeCodeForSession: jest.Mock;
  setSession: jest.Mock;
  signInWithOAuth: jest.Mock;
};

const constants = Constants as unknown as {
  executionEnvironment: string;
  expoConfig: { hostUri?: string } | null;
};

beforeEach(() => {
  jest.clearAllMocks();
  authMock.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
  authMock.setSession.mockResolvedValue({ data: {}, error: null });
  constants.executionEnvironment = 'standalone';
  constants.expoConfig = { hostUri: '127.0.0.1:8081' };
});

describe('parseAuthRedirect', () => {
  test('leest de PKCE-code uit de query', () => {
    expect(parseAuthRedirect('fix50://auth-callback?code=abc123')).toEqual({
      kind: 'code',
      code: 'abc123',
    });
  });

  test('leest de tokens uit het fragment (implicit flow)', () => {
    expect(
      parseAuthRedirect('fix50://auth-callback#access_token=at&refresh_token=rt&expires_in=3600'),
    ).toEqual({ kind: 'session', accessToken: 'at', refreshToken: 'rt' });
  });

  test('vertaalt een fout van Google naar een melding', () => {
    expect(
      parseAuthRedirect(
        'fix50://auth-callback?error=access_denied&error_description=User+cancelled',
      ),
    ).toEqual({ kind: 'error', message: 'User cancelled' });
  });

  test('leest ook de Expo Go-vorm van de redirect', () => {
    expect(parseAuthRedirect('exp://127.0.0.1:8081/--/auth-callback?code=xyz')).toEqual({
      kind: 'code',
      code: 'xyz',
    });
  });

  test('laat andere deep links met rust', () => {
    expect(parseAuthRedirect('fix50://garage')).toBeNull();
    expect(parseAuthRedirect('https://fix50.nl/garage')).toBeNull();
    expect(parseAuthRedirect('')).toBeNull();
  });

  test('geeft null als er geen code, tokens of fout in staan', () => {
    expect(parseAuthRedirect('fix50://auth-callback?state=abc')).toBeNull();
  });
});

describe('oauthRedirectUrl', () => {
  test('gebruikt de eigen scheme in een build', () => {
    expect(oauthRedirectUrl()).toBe('fix50://auth-callback');
  });

  test('gebruikt het dev-serveradres in Expo Go', () => {
    constants.executionEnvironment = 'storeClient';
    expect(oauthRedirectUrl()).toBe('exp://127.0.0.1:8081/--/auth-callback');
  });

  test('valt terug op de eigen scheme zonder host', () => {
    constants.executionEnvironment = 'storeClient';
    constants.expoConfig = null;
    expect(oauthRedirectUrl()).toBe('fix50://auth-callback');
  });
});

describe('completeGoogleSignIn', () => {
  test('wisselt de code in voor een sessie', async () => {
    const handled = await completeGoogleSignIn('fix50://auth-callback?code=abc123');
    expect(handled).toBe(true);
    expect(authMock.exchangeCodeForSession).toHaveBeenCalledWith('abc123');
  });

  test('zet een sessie direct bij tokens in het fragment', async () => {
    const handled = await completeGoogleSignIn(
      'fix50://auth-callback#access_token=at&refresh_token=rt',
    );
    expect(handled).toBe(true);
    expect(authMock.setSession).toHaveBeenCalledWith({
      access_token: 'at',
      refresh_token: 'rt',
    });
  });

  test('meldt een geannuleerde login in het Nederlands', async () => {
    await expect(completeGoogleSignIn('fix50://auth-callback?error=access_denied')).rejects.toThrow(
      /geannuleerd/i,
    );
    expect(authMock.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test('meldt een fout van de server', async () => {
    authMock.exchangeCodeForSession.mockResolvedValue({
      data: {},
      error: { message: 'invalid grant' },
    });
    await expect(completeGoogleSignIn('fix50://auth-callback?code=oud')).rejects.toThrow(
      /Inloggen mislukt/i,
    );
  });

  test('doet niets bij een andere deep link', async () => {
    const handled = await completeGoogleSignIn('fix50://garage');
    expect(handled).toBe(false);
    expect(authMock.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(authMock.setSession).not.toHaveBeenCalled();
  });
});
