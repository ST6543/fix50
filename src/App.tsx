/** FIX50 root — providers + navigatie (+ Inter fonts). */
import React from 'react';
import { StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';

import AppNavigator from '@/navigation';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { ScootersProvider } from '@/hooks/useScooters';
import { AppDataProvider } from '@/hooks/useAppData';
import { colors } from '@/theme';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { Loading } from '@/components/ui';
import ErrorBoundary from '@/components/error-boundary';
import AppDialogHost from '@/components/app-dialog';
import { initErrorReporting, installGlobalErrorHandler } from '@/services/error-reporting';

// Fouten uit de app gaan naar error_reports (zie lib/error-log) en onafgevangen
// fouten buiten React komen in dezelfde log terecht.
initErrorReporting();
installGlobalErrorHandler();

function Gate() {
  const { loading } = useAuth();
  const { resolved } = useTheme();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar
        barStyle={resolved === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      {!fontsLoaded ? <Loading label="FIX50 laden…" /> : loading ? <Loading label="FIX50 laden…" /> : <AppNavigator />}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          {/* App-breed: elke renderfout krijgt een nette fallback en een centrale log. */}
          <ErrorBoundary>
            <ScootersProvider>
              <AppDataProvider>
                <Gate />
              </AppDataProvider>
            </ScootersProvider>
          </ErrorBoundary>
          {/* Meldingen/bevestigingen van showAlert() op web (native gebruikt Alert). */}
          <AppDialogHost />
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
