/** Navigatie: auth-stack voor ingelogde gebruikers, daarna 3 icon-only tabs. */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { colors, fonts } from '@/theme';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { subscribeToMaintenanceOpens } from '@/services/notifications';
import { setActiveScreen } from '@/lib/active-screen';
import {
  ChatIcon,
  HomeIcon,
  SlidersIcon,
  type IconProps,
} from '@/components/icons';

import LoginScreen from '@/features/auth/LoginScreen';
import type { RootStackParamList } from './types';
import RegisterScreen from '@/features/auth/RegisterScreen';
import ForgotPasswordScreen from '@/features/auth/ForgotPasswordScreen';
import OnboardingScreen from '@/features/auth/OnboardingScreen';

import HomeScreen from '@/features/home/HomeScreen';
import StatusScreen from '@/features/status/StatusScreen';
import WorkshopScreen from '@/features/workshop/WorkshopScreen';
import GarageScreen from '@/features/garage/GarageScreen';
import ScootersScreen from '@/features/scooters/ScootersScreen';
import ChatHistoryScreen from '@/features/diagnosis/ChatHistoryScreen';
import ChatDetailScreen from '@/features/diagnosis/ChatDetailScreen';
import MaintenanceDetailScreen from '@/features/maintenance/MaintenanceDetailScreen';
import MaintenanceHistoryScreen from '@/features/maintenance/MaintenanceHistoryScreen';
import AddMaintenanceScreen from '@/features/maintenance/AddMaintenanceScreen';
import SetupDetailScreen from '@/features/tuning/SetupDetailScreen';
import AfstelScreen from '@/features/tuning/AfstelScreen';
import TuningDashboardScreen from '@/features/tuning/TuningDashboardScreen';
import TuningSimulatorScreen from '@/features/tuning/TuningSimulatorScreen';
import CarbDiagramScreen from '@/features/tuning/CarbDiagramScreen';
import SymptomScreen from '@/features/tuning/SymptomScreen';
import CvtPartsScreen from '@/features/tuning/CvtPartsScreen';
import AfstelkaartScreen from '@/features/tuning/AfstelkaartScreen';
import PlugScanScreen from '@/features/tuning/PlugScanScreen';
import PlugReadScreen from '@/features/tuning/PlugReadScreen';
import GearingScreen from '@/features/tuning/GearingScreen';
import EngineDatabaseScreen from '@/features/tuning/EngineDatabaseScreen';
import TuningHistoryScreen from '@/features/tuning/TuningHistoryScreen';
import SetupComparisonScreen from '@/features/tuning/SetupComparisonScreen';
import PerformanceScreen from '@/features/performance/PerformanceScreen';
import PerformanceRunScreen from '@/features/performance/PerformanceRunScreen';
import PerformanceResultScreen from '@/features/performance/PerformanceResultScreen';
import PerformanceHistoryScreen from '@/features/performance/PerformanceHistoryScreen';
import ScooterDetailScreen from '@/features/scooters/ScooterDetailScreen';
import EditScooterScreen from '@/features/scooters/EditScooterScreen';
import TimelineScreen from '@/features/scooters/TimelineScreen';
import ProfileScreen from '@/features/profile/ProfileScreen';
import SettingsScreen from '@/features/profile/SettingsScreen';
import NotificationsScreen from '@/features/profile/NotificationsScreen';
import PrivacyScreen from '@/features/profile/PrivacyScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

/** Elke scherm re-rendt mee als donker/licht wisselt (kleuren lopen via het actieve palet). */
const withTheme = <P extends object>(Component: React.ComponentType<P>): React.ComponentType<P> => {
  function ThemedScreen(props: P) {
    useTheme();
    return React.createElement(Component, props);
  }
  ThemedScreen.displayName = `Themed(${Component.displayName ?? Component.name ?? 'Screen'})`;
  return ThemedScreen;
};

const S = {
  LoginScreen: withTheme(LoginScreen),
  RegisterScreen: withTheme(RegisterScreen),
  ForgotPasswordScreen: withTheme(ForgotPasswordScreen),
  OnboardingScreen: withTheme(OnboardingScreen),
  HomeScreen: withTheme(HomeScreen),
  StatusScreen: withTheme(StatusScreen),
  WorkshopScreen: withTheme(WorkshopScreen),
  GarageScreen: withTheme(GarageScreen),
  ScootersScreen: withTheme(ScootersScreen),
  ChatHistoryScreen: withTheme(ChatHistoryScreen),
  ChatDetailScreen: withTheme(ChatDetailScreen),
  MaintenanceDetailScreen: withTheme(MaintenanceDetailScreen),
  MaintenanceHistoryScreen: withTheme(MaintenanceHistoryScreen),
  AddMaintenanceScreen: withTheme(AddMaintenanceScreen),
  SetupDetailScreen: withTheme(SetupDetailScreen),
  AfstelScreen: withTheme(AfstelScreen),
  TuningDashboardScreen: withTheme(TuningDashboardScreen),
  TuningSimulatorScreen: withTheme(TuningSimulatorScreen),
  CarbDiagramScreen: withTheme(CarbDiagramScreen),
  SymptomScreen: withTheme(SymptomScreen),
  CvtPartsScreen: withTheme(CvtPartsScreen),
  AfstelkaartScreen: withTheme(AfstelkaartScreen),
  PlugScanScreen: withTheme(PlugScanScreen),
  PlugReadScreen: withTheme(PlugReadScreen),
  GearingScreen: withTheme(GearingScreen),
  EngineDatabaseScreen: withTheme(EngineDatabaseScreen),
  TuningHistoryScreen: withTheme(TuningHistoryScreen),
  SetupComparisonScreen: withTheme(SetupComparisonScreen),
  PerformanceScreen: withTheme(PerformanceScreen),
  PerformanceRunScreen: withTheme(PerformanceRunScreen),
  PerformanceResultScreen: withTheme(PerformanceResultScreen),
  PerformanceHistoryScreen: withTheme(PerformanceHistoryScreen),
  ScooterDetailScreen: withTheme(ScooterDetailScreen),
  EditScooterScreen: withTheme(EditScooterScreen),
  TimelineScreen: withTheme(TimelineScreen),
  ProfileScreen: withTheme(ProfileScreen),
  SettingsScreen: withTheme(SettingsScreen),
  NotificationsScreen: withTheme(NotificationsScreen),
  PrivacyScreen: withTheme(PrivacyScreen),
} as const;


/** Root-referentie: een tik op een melding navigeert ook buiten een scherm. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Tik die binnenkwam voordat de navigator klaar was (koude start). */
const pendingNotification: { scheduleId: string | null } = { scheduleId: null };

function openNotificationTarget(scheduleId: string) {
  if (navigationRef.isReady()) {
    navigationRef.navigate('MaintenanceDetail', { scheduleId });
  } else {
    pendingNotification.scheduleId = scheduleId;
  }
}

const TAB_ICONS: Record<string, (p: IconProps) => React.ReactElement> = {
  Home: HomeIcon,
  Werkplaats: ChatIcon,
  Garage: SlidersIcon,
};

/** Korte labels onder de iconen — de tabbladen zijn zonder tekst te raden. */
const TAB_LABELS: Record<string, string> = {
  Home: 'Home',
  Werkplaats: 'Werkplaats',
  Garage: 'Garage',
};

function MainTabs() {
  useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSoft,
          height: 84,
          paddingBottom: 12,
          paddingTop: 8,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontFamily: fonts.bodySemiBold,
          fontSize: 12,
          fontWeight: '600',
        },
        tabBarItemStyle: { paddingVertical: 0 },
        tabBarIcon: ({ focused, color }) => {
          const Icon = TAB_ICONS[route.name];
          if (!Icon) return null;
          // Rustige balk: alleen kleur en lijndikte geven het actieve tabblad aan.
          return <Icon size={22} color={color} strokeWidth={focused ? 2.1 : 1.8} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={S.HomeScreen} options={{ tabBarLabel: TAB_LABELS.Home }} />
      <Tab.Screen name="Werkplaats" component={S.WorkshopScreen} options={{ tabBarLabel: TAB_LABELS.Werkplaats }} />
      <Tab.Screen name="Garage" component={S.GarageScreen} options={{ tabBarLabel: TAB_LABELS.Garage }} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { session, loading, profile } = useAuth();
  const { resolved } = useTheme();
  const canRoute = Boolean(session && profile?.onboarded_at);

  const navTheme = {
    ...DefaultTheme,
    dark: resolved === 'dark',
    colors: {
      ...DefaultTheme.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.primary,
      notification: colors.primary,
    },
  };

  // Lokale herinneringen dragen de schedule-id mee; een tik opent die taak.
  useEffect(() => {
    if (!canRoute) return;
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    subscribeToMaintenanceOpens(openNotificationTarget)
      .then((fn) => {
        if (alive) unsubscribe = fn;
        else fn();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [canRoute]);

  if (loading) return null;

  const needsOnboarding = Boolean(session && profile && !profile.onboarded_at);

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      onReady={() => {
        setActiveScreen(navigationRef.getCurrentRoute()?.name ?? null);
        const scheduleId = pendingNotification.scheduleId;
        if (scheduleId) {
          pendingNotification.scheduleId = null;
          openNotificationTarget(scheduleId);
        }
      }}
      // Houdt de schermnaam bij voor foutlogs en de error boundary.
      onStateChange={() =>
        setActiveScreen(navigationRef.getCurrentRoute()?.name ?? null)
      }
    >
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fonts.display, fontSize: 17, fontWeight: '700' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {!session ? (
          <>
            <Stack.Screen name="Auth" component={S.LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Register" component={S.RegisterScreen} options={{ title: '' }} />
            <Stack.Screen name="ForgotPassword" component={S.ForgotPasswordScreen} options={{ title: '' }} />
          </>
        ) : needsOnboarding ? (
          <Stack.Screen name="Onboarding" component={S.OnboardingScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            {/* Geen headertitel: het scherm zet zelf de grote kop "Profiel" neer. */}
            <Stack.Screen name="Status" component={S.StatusScreen} options={{ title: '' }} />
            <Stack.Screen name="Account" component={S.ProfileScreen} options={{ title: '' }} />
            <Stack.Screen name="Scooters" component={S.ScootersScreen} options={{ title: 'Mijn scooters' }} />
            <Stack.Screen name="ChatDetail" component={S.ChatDetailScreen} options={{ title: 'Diagnose-assistent' }} />
            <Stack.Screen name="ChatHistory" component={S.ChatHistoryScreen} options={{ title: 'Gesprekken' }} />
            <Stack.Screen name="MaintenanceDetail" component={S.MaintenanceDetailScreen} options={{ title: 'Onderhoudstaak' }} />
            <Stack.Screen name="MaintenanceHistory" component={S.MaintenanceHistoryScreen} options={{ title: 'Onderhoudsgeschiedenis' }} />
            <Stack.Screen name="AddMaintenance" component={S.AddMaintenanceScreen} options={{ title: 'Onderhoud registreren' }} />
            <Stack.Screen name="SetupDetail" component={S.SetupDetailScreen} options={{ title: 'Setup' }} />
            <Stack.Screen name="Afstel" component={S.AfstelScreen} options={{ title: 'Afstelhulp' }} />
            <Stack.Screen name="TuningDashboard" component={S.TuningDashboardScreen} options={{ title: 'Tuning-dashboard' }} />
            <Stack.Screen name="TuningSimulator" component={S.TuningSimulatorScreen} options={{ title: 'Simulator' }} />
            <Stack.Screen name="CarbDiagram" component={S.CarbDiagramScreen} options={{ title: 'Carburateurdiagram' }} />
            <Stack.Screen name="Symptom" component={S.SymptomScreen} options={{ title: '' }} />
            <Stack.Screen name="CvtParts" component={S.CvtPartsScreen} options={{ title: '' }} />
            <Stack.Screen name="Afstelkaart" component={S.AfstelkaartScreen} options={{ title: '' }} />
            <Stack.Screen name="PlugScan" component={S.PlugScanScreen} options={{ title: '' }} />
            <Stack.Screen name="PlugRead" component={S.PlugReadScreen} options={{ title: '' }} />
            <Stack.Screen name="Gearing" component={S.GearingScreen} options={{ title: 'Vertanding' }} />
            <Stack.Screen name="EngineDatabase" component={S.EngineDatabaseScreen} options={{ title: 'Motordatabase' }} />
            <Stack.Screen name="TuningHistory" component={S.TuningHistoryScreen} options={{ title: 'Tuninggeschiedenis' }} />
            <Stack.Screen name="SetupComparison" component={S.SetupComparisonScreen} options={{ title: 'Setups vergelijken' }} />
            <Stack.Screen name="PerformanceRun" component={S.PerformanceRunScreen} options={{ title: 'GPS-test' }} />
            <Stack.Screen name="PerformanceResult" component={S.PerformanceResultScreen} options={{ title: 'Resultaat' }} />
            <Stack.Screen name="PerformanceHistory" component={S.PerformanceHistoryScreen} options={{ title: 'Meetgeschiedenis' }} />
            <Stack.Screen name="ScooterDetail" component={S.ScooterDetailScreen} options={{ title: 'Scooter' }} />
            <Stack.Screen name="EditScooter" component={S.EditScooterScreen} options={{ title: 'Scooter' }} />
            <Stack.Screen name="Timeline" component={S.TimelineScreen} options={{ title: 'Tijdlijn' }} />
            <Stack.Screen name="Settings" component={S.SettingsScreen} options={{ title: 'Instellingen' }} />
            <Stack.Screen name="Notifications" component={S.NotificationsScreen} options={{ title: 'Meldingen' }} />
            <Stack.Screen name="Privacy" component={S.PrivacyScreen} options={{ title: 'Privacy' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
