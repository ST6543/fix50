/**
 * Thema: licht/donker palet, de automatische kleurmodus en de keuze in Profiel.
 */
jest.mock('@/services/offline-cache', () => {
  const store = new Map<string, unknown>();
  return {
    cacheGet: jest.fn(async (key: string) => (store.has(key) ? store.get(key) : null)),
    cacheSet: jest.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    cacheDelete: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

jest.mock('@/services/notifications', () => ({
  getUserSettings: jest.fn(async () => ({ theme: 'auto' })),
  updateUserSettings: jest.fn(async () => undefined),
}));

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    profile: {
      display_name: 'Sam',
      avatar_url: null,
      created_at: '2025-03-01T00:00:00.000Z',
    },
    session: { user: { id: 'user-1', email: 'sam@test.nl' } },
    signOut: jest.fn(),
    refreshProfile: jest.fn(),
  }),
}));

jest.mock('@/hooks/useScooters', () => ({
  useScooters: () => ({ activeScooter: null, reload: jest.fn() }),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('expo-image-picker', () => ({
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('@/services/scooters', () => ({
  photoUrl: jest.fn(),
  uploadProfilePhoto: jest.fn(),
  uploadScooterPhoto: jest.fn(),
}));

import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ProfileScreen from '@/features/profile/ProfileScreen';
import {
  colors,
  createThemedStyles,
  darkColors,
  getActiveScheme,
  lightColors,
  setActiveScheme,
} from '@/theme';
import { ThemeProvider, themePreferenceLabel } from '@/theme/ThemeProvider';

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

beforeEach(() => {
  setActiveScheme('dark');
});

describe('themapalet', () => {
  it('wisselt de kleuren en de luie styles van donker naar licht', () => {
    const styles = createThemedStyles((c) => ({
      box: { backgroundColor: c.background, borderColor: c.border },
    }));

    expect(colors.background).toBe(darkColors.background);
    expect(styles.box.backgroundColor).toBe(darkColors.background);

    setActiveScheme('light');

    expect(getActiveScheme()).toBe('light');
    expect(colors.background).toBe(lightColors.background);
    expect(colors.text).toBe(lightColors.text);
    expect(styles.box.backgroundColor).toBe(lightColors.background);
    expect(styles.box.borderColor).toBe(lightColors.border);
  });

  it('geeft de themakeuze een leesbaar label', () => {
    expect(themePreferenceLabel('auto')).toBe('Automatisch (donker of licht)');
    expect(themePreferenceLabel('dark')).toBe('Donker');
    expect(themePreferenceLabel('light')).toBe('Licht');
  });
});

describe('themawissel in Profiel', () => {
  it('toont de themarij en slaat de keuze Licht op', async () => {
    const notifications = jest.requireMock('@/services/notifications') as {
      updateUserSettings: jest.Mock;
    };

    render(
      <SafeAreaProvider initialMetrics={initialMetrics}>
        <ThemeProvider>
          <ProfileScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByText('Automatisch (donker of licht)')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Thema'));
    expect(screen.getByText('Kies hoe FIX50 eruitziet.')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Licht'));

    await waitFor(() => expect(notifications.updateUserSettings).toHaveBeenCalledWith({ theme: 'light' }));
    expect(getActiveScheme()).toBe('light');
    expect(colors.background).toBe(lightColors.background);
  }, 20000);
});
