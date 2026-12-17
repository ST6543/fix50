/** Centrale navigatietypes — geen circulaire imports tussen schermen en de navigator. */
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps, NativeStackNavigationProp } from '@react-navigation/native-stack';

export type RootStackParamList = {
  Auth: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  Onboarding: undefined;
  Status: undefined;
  /** Met `{ screen, params }` open je een tabblad, bijv. de Garage op tankbeurten. */
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  Account: undefined;
  Scooters: undefined;
  ChatDetail: { sessionId?: string; seedMessage?: string } | undefined;
  ChatHistory: undefined;
  MaintenanceDetail: { scheduleId: string };
  MaintenanceHistory: undefined;
  AddMaintenance: { itemId?: string } | undefined;
  SetupDetail: { setupId?: string } | undefined;
  /** `circuit` komt van het carburateurdiagram: open de simulator op dat gasbereik. */
  Afstel: { circuit?: 'idle' | 'mid' | 'full'; partLabel?: string } | undefined;
  TuningDashboard: undefined;
  TuningSimulator: undefined;
  CarbDiagram: undefined;
  Symptom: undefined;
  CvtParts: undefined;
  Afstelkaart: undefined;
  PlugScan: undefined;
  PlugRead: undefined;
  Gearing: undefined;
  EngineDatabase: undefined;
  TuningHistory: undefined;
  SetupComparison: undefined;
  /** `jetChangeKey` = id van een sproeierwissel: de meting hoort dan bij die wissel. */
  PerformanceRun: { jetChangeKey?: string } | undefined;
  /** `linkIssue` = de gekozen wissel kon niet gekoppeld worden; het resultaat meldt dat expliciet. */
  PerformanceResult: {
    runId: string;
    /** `wacht-op-verzending` = de wissel staat nog in de wachtrij en wordt later gekoppeld. */
    linkIssue?: 'niet-gevonden' | 'opslaan-mislukt' | 'wacht-op-verzending';
  };
  PerformanceHistory: undefined;
  ScooterDetail: { scooterId: string };
  /** Chronologische lijn van één scooter; zonder id de actieve scooter. */
  Timeline: { scooterId?: string } | undefined;
  EditScooter: { scooterId?: string } | undefined;
  Settings: undefined;
  Notifications: undefined;
  Privacy: undefined;
};

/** 3 icon-only tabs: Home · Werkplaats (diagnose+onderhoud) · Garage (tuning+tankbeurten+GPS-test). */
export type MainTabParamList = {
  Home: undefined;
  Werkplaats: { segment?: 'diagnose' | 'onderhoud' } | undefined;
  Garage: { segment?: 'tuning' | 'gpstest' | 'tankbeurten' } | undefined;
};

/**
 * Stack-navigatie: werkt vanuit tab-screens en stack-schermen
 * (React Navigation lost acties runtime omhoog op naar de root-stack).
 */
export type AppNav = NativeStackNavigationProp<RootStackParamList>;

/** Losse hook voor tab-wissels (bijv. Home → Werkplaats-tab). */
export type TabNav = BottomTabNavigationProp<MainTabParamList>;

/** Volledige screen-props wanneer gewenst. */
export type AppScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
