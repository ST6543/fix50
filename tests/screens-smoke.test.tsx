/**
 * Smoke-tests per hoofdscherm: met gemockte services en context renderen we
 * Home, Werkplaats en Garage (en de schermen eronder) en controleren we of de
 * kerncijfers en acties er nog staan. Zo merkt een redesign meteen dat een
 * scherm leeg of stuk is, zonder echte backend of device.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import HomeScreen from '@/features/home/HomeScreen';
import StatusScreen from '@/features/status/StatusScreen';
import OnboardingScreen from '@/features/auth/OnboardingScreen';
import SymptomScreen from '@/features/tuning/SymptomScreen';
import CvtPartsScreen from '@/features/tuning/CvtPartsScreen';
import AfstelkaartScreen from '@/features/tuning/AfstelkaartScreen';
import PlugReadScreen from '@/features/tuning/PlugReadScreen';
import PlugScanScreen from '@/features/tuning/PlugScanScreen';
import MaintenanceScreen from '@/features/maintenance/MaintenanceScreen';
import TuningScreen from '@/features/tuning/TuningScreen';
import PerformanceScreen from '@/features/performance/PerformanceScreen';
import WorkshopScreen from '@/features/workshop/WorkshopScreen';
import GarageScreen from '@/features/garage/GarageScreen';
import type {
  MaintenanceItem,
  MaintenanceReminder,
  MaintenanceSchedule,
  PerformanceRun,
  Scooter,
  ScooterSetup,
  TuningSetup,
} from '@/types';

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn() };
const mockRouteParams: { segment?: string } = {};

jest.mock('@react-navigation/native', () => {
  const ReactModule = require('react');
  return {
    useNavigation: () => mockNavigation,
    useFocusEffect: (effect: () => void | (() => void)) => ReactModule.useEffect(effect, [effect]),
    useRoute: () => ({ params: mockRouteParams }),
  };
});

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    profile: { display_name: 'Sam' },
    session: { access_token: 'test' },
    loading: false,
    refreshProfile: jest.fn(),
  }),
}));

const mockScooter: Scooter = {
  id: 'scooter-1',
  user_id: 'user-1',
  name: 'Aerox',
  brand: 'Yamaha',
  model: 'Aerox',
  year: 2019,
  engine_type: 'AM6',
  engine_code: null,
  fuel_system: '2T',
  license_plate: null,
  current_km: 12000,
  avg_km_per_week: 120,
  notes: null,
  image_url: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-11-20T00:00:00.000Z',
};

const mockScooterSetup: ScooterSetup = {
  id: 'setup-1',
  scooter_id: 'scooter-1',
  bloktype: 'Minarelli',
  cilinder: '50cc',
  cilinderinhoud_cc: 50,
  krukas: null,
  carburateur: 'Dellorto',
  carburateurmaat_mm: 17,
  hoofdsproeier: 92,
  stationairsproeier: 38,
  naaldpositie: null,
  luchtfilter: null,
  spruitstuk: null,
  membraan: null,
  uitlaat: null,
  vertanding: null,
  variateur: null,
  rollen: null,
  drukveer: null,
  trekveren: null,
  koppeling: null,
  bougie: null,
  ontsteking: null,
  brandstof: null,
  olie: null,
  overig: null,
  updated_at: '2026-11-20T00:00:00.000Z',
};

jest.mock('@/hooks/useScooters', () => ({
  useScooters: () => ({
    scooters: [mockScooter],
    activeScooter: mockScooter,
    setup: mockScooterSetup,
    loading: false,
    reload: jest.fn(),
    setActiveScooterId: jest.fn(),
    updateKm: jest.fn(),
  }),
}));

const mockItem: MaintenanceItem = {
  id: 'item-1',
  name: 'Bougie vervangen',
  category: 'ontsteking',
  interval_km_min: 6000,
  interval_km_max: 8000,
  interval_months_min: null,
  interval_months_max: null,
  applies_2t: true,
  applies_4t: true,
  applies_injectie: true,
  description: null,
  active: true,
};

const mockSchedule: MaintenanceSchedule = {
  id: 'schedule-1',
  scooter_id: 'scooter-1',
  item_id: 'item-1',
  interval_km: 6000,
  interval_months: null,
  enabled: true,
  last_done_km: 1000,
  last_done_at: '2025-01-01T00:00:00.000Z',
  next_due_km: 7000,
  next_due_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const mockReminder: MaintenanceReminder = {
  id: 'reminder-1',
  scooter_id: 'scooter-1',
  schedule_id: 'schedule-1',
  severity: 'warning',
  title: 'Bougie is te laat',
  body: 'Vervang de bougie voordat je verder rijdt.',
  due_km: 7000,
  due_at: null,
  status: 'open',
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
};

const mockSetup: TuningSetup = {
  id: 'tuning-1',
  scooter_id: 'scooter-1',
  name: 'Sport',
  parts: { carburateur: 'Dellorto', hoofdsproeier: 92 },
  is_active: true,
  notes: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const mockRun: PerformanceRun = {
  id: 'run-1',
  scooter_id: 'scooter-1',
  setup_id: null,
  started_at: '2026-11-20T10:00:00.000Z',
  ended_at: '2026-11-20T10:00:10.000Z',
  duration_s: 10,
  distance_m: 200,
  max_speed_kmh: 78,
  avg_speed_kmh: 40,
  t0_50_s: 4.2,
  t0_80_s: 9.8,
  t50_80_s: 5.6,
  gps_quality: 'goed',
  points: [],
  notes: null,
  created_at: '2026-11-20T10:00:00.000Z',
};

const mockRefresh = jest.fn().mockResolvedValue(undefined);

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  launchCameraAsync: jest.fn().mockResolvedValue({ canceled: true }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true }),
}));

jest.mock('@/lib/image-shrink', () => ({ shrinkForScan: jest.fn() }));
jest.mock('@/services/plug-scan', () => ({ scanPlugPhoto: jest.fn() }));
jest.mock('@/services/tuning', () => ({
  getActiveSetup: jest.fn().mockResolvedValue({
    id: 'tuning-1',
    name: 'Sport',
    parts: { hoofdsproeier: 92 },
    is_active: true,
  }),
  updateSetup: jest.fn().mockResolvedValue(undefined),
  addChange: jest.fn().mockResolvedValue('sent'),
}));

jest.mock('@/hooks/useAppData', () => ({
  useMaintenanceData: () => ({
    items: [mockItem],
    schedules: [mockSchedule],
    reminders: [mockReminder],
    km: 12100,
    kmIsEstimated: true,
    kmAnchor: '6 dagen geleden bijgewerkt',
    loading: false,
    refreshing: false,
    error: false,
    refresh: mockRefresh,
  }),
  useTuningData: () => ({
    setups: [mockSetup],
    loading: false,
    error: false,
    refresh: mockRefresh,
  }),
  usePerformanceData: () => ({
    runs: [mockRun],
    loading: false,
    error: false,
    refresh: mockRefresh,
  }),
}));

jest.mock('@/services/fuel', () => ({
  listFuelLogs: jest.fn().mockResolvedValue([]),
  computeFuelStats: jest.fn().mockReturnValue(null),
}));

jest.mock('@/services/ai-insights', () => ({
  fetchAiVerwoording: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/services/notifications', () => ({
  notifyDeterioration: jest.fn().mockResolvedValue(undefined),
  syncLocalMaintenanceReminders: jest.fn().mockResolvedValue(0),
}));

jest.mock('@/services/maintenance', () => {
  const actual = jest.requireActual('@/services/maintenance');
  return {
    ...actual,
    listMaintenanceItems: jest.fn().mockResolvedValue([]),
    dismissReminder: jest.fn().mockResolvedValue(undefined),
  };
});

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function renderScreen(ui: React.ReactElement) {
  return render(<SafeAreaProvider initialMetrics={initialMetrics}>{ui}</SafeAreaProvider>);
}

beforeEach(() => {
  mockNavigation.navigate.mockClear();
  mockRouteParams.segment = undefined;
  mockRefresh.mockClear();
});

describe('HomeScreen', () => {
  it('toont de scooter, het eerstvolgende onderhoud en de diagnoseknop', () => {
    renderScreen(<HomeScreen />);

    expect(screen.getByText('Mijn scooter')).toBeTruthy();
    expect(screen.getAllByText('Bougie vervangen').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Start diagnose')).toBeTruthy();
    expect(screen.getByText('Status scooter')).toBeTruthy();
  });
});

describe('MaintenanceScreen', () => {
  it('toont het plan, de aandachtstaak en de herinnering', () => {
    renderScreen(<MaintenanceScreen embedded />);

    expect(screen.getByText('Onderhoud')).toBeTruthy();
    expect(screen.getByText(/Geschat op 12.100 km/)).toBeTruthy();
    expect(screen.getAllByText('Bougie vervangen').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Te laat').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Registreer Bougie vervangen')).toBeTruthy();
    expect(screen.getByLabelText('Onderhoud registreren')).toBeTruthy();
    expect(screen.getByText('Bougie is te laat')).toBeTruthy();
  });

  it('kan een herinnering afronden en ververst daarna', async () => {
    renderScreen(<MaintenanceScreen embedded />);

    fireEvent.press(screen.getByLabelText('Gedaan'));

    const maintenanceService = jest.requireMock('@/services/maintenance') as {
      dismissReminder: jest.Mock;
    };
    expect(maintenanceService.dismissReminder).toHaveBeenCalledWith('reminder-1', 'afgerond');
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledWith({ force: true }));
  });
});

describe('TuningScreen', () => {
  it('toont de setups en de gereedschappen', () => {
    renderScreen(<TuningScreen embedded />);

    expect(screen.getByText('Tuningwerkplaats')).toBeTruthy();
    expect(screen.getByText('Nieuwe setup')).toBeTruthy();
    expect(screen.getByText('Sport')).toBeTruthy();
    expect(screen.getByText('Actief')).toBeTruthy();
    expect(screen.getByText('Setup vergelijken')).toBeTruthy();
  });
});

describe('PerformanceScreen', () => {
  it('toont de meetwaarden en de startactie', () => {
    renderScreen(<PerformanceScreen embedded />);

    expect(screen.getByText('START SPRINT TEST')).toBeTruthy();
    expect(screen.getByText('Recente metingen')).toBeTruthy();
    expect(screen.getByText('goed')).toBeTruthy();
  });
});

describe('Werkplaats', () => {
  it('opent op het onderhoudssegment met het onderhoudsplan', () => {
    mockRouteParams.segment = 'onderhoud';
    renderScreen(<WorkshopScreen />);

    expect(screen.getByText('Diagnose')).toBeTruthy();
    expect(screen.getAllByText('Onderhoud').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bougie vervangen').length).toBeGreaterThan(0);
  });
});

describe('StatusScreen', () => {
  it('toont de status, het aandachtspunt en de registreeractie', () => {
    renderScreen(<StatusScreen />);

    expect(screen.getByText('Status')).toBeTruthy();
    expect(screen.getByText('Aerox · 12.100 km')).toBeTruthy();
    expect(screen.getByText('1 ding vraagt aandacht')).toBeTruthy();
    expect(screen.getByText('Bougie vervangen')).toBeTruthy();
    expect(screen.getByLabelText('Onderhoud registreren: Bougie vervangen')).toBeTruthy();
  });
});

describe('OnboardingScreen', () => {
  it('gaat door de drie stappen', () => {
    const onboardingNav = { replace: jest.fn(), reset: jest.fn() };
    renderScreen(
      <OnboardingScreen
        navigation={onboardingNav as never}
        route={{ key: 'Onboarding', name: 'Onboarding' } as never}
      />,
    );

    expect(screen.getByText('Voeg je scooter toe')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Merk en type'), 'Mijn Aerox');
    fireEvent.changeText(screen.getByLabelText('Kilometerstand'), '8420');
    fireEvent.press(screen.getByText('Net gekocht'));
    fireEvent.press(screen.getByLabelText('Volgende'));

    expect(screen.getByText('Blijf op de hoogte')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Nu niet'));

    expect(screen.getByText('Klaar om te starten')).toBeTruthy();
    expect(screen.getByText('Je scooter staat in de garage')).toBeTruthy();
  });
});

describe('Nieuwe ontwerpschermen', () => {
  it('Symptoom-diagnose toont de symptomen en de voorgestelde richting', async () => {
    renderScreen(<SymptomScreen />);

    expect(screen.getByText('Symptoom')).toBeTruthy();
    expect(screen.getByText('Hakkelt op vol gas')).toBeTruthy();
    expect(screen.getByText('Mengsel te arm bij vol gas')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Zwarte rook'));
    expect(screen.getByText('Mengsel te rijk')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Hakkelt op vol gas'));
    fireEvent.press(screen.getByLabelText('Pas toe op setup'));

    const tuningService = jest.requireMock('@/services/tuning') as {
      updateSetup: jest.Mock;
      addChange: jest.Mock;
    };
    await waitFor(() =>
      expect(tuningService.updateSetup).toHaveBeenCalledWith('tuning-1', {
        parts: expect.objectContaining({ hoofdsproeier: 93 }),
      }),
    );
    expect(tuningService.addChange).toHaveBeenCalled();
  });

  it('CVT-onderdelen toont de vier onderdelen en start de simulator', () => {
    renderScreen(<CvtPartsScreen />);

    expect(screen.getByText('CVT-onderdelen')).toBeTruthy();
    expect(screen.getByText('1  Rollengewicht')).toBeTruthy();
    expect(screen.getByText('3  Aandrijfsnaar')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Simuleer snelheid en toeren'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('TuningSimulator');
  });

  it('Afstelkaart toont de gasstanden en opent de afstelhulp op vol gas', () => {
    renderScreen(<AfstelkaartScreen />);

    expect(screen.getByText('Afstelkaart')).toBeTruthy();
    expect(screen.getByText('Stationair-schroef')).toBeTruthy();
    expect(screen.getByText('Stel altijd één ding tegelijk af en meet daarna opnieuw.')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Verstel Vol gas'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Afstel', {
      circuit: 'full',
      partLabel: 'Hoofdsproeier',
    });
  });

  it('Bougie lezen toont de vier kleuren en opent de scanner', () => {
    renderScreen(<PlugReadScreen />);

    expect(screen.getByText('Bougie lezen')).toBeTruthy();
    expect(screen.getByText('Lichtbruin')).toBeTruthy();
    expect(screen.getByText('Nat, olie')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Scan mijn bougie'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PlugScan');
  });

  it('Bougie scannen toont de zoeker, daglimiet en sluiter', () => {
    renderScreen(<PlugScanScreen />);

    expect(screen.getByText('Bougie scannen')).toBeTruthy();
    expect(screen.getByText('Max 20 scans per dag')).toBeTruthy();
    expect(screen.getByLabelText('Scan bougie')).toBeTruthy();
  });
});

describe('Garage', () => {
  it('opent op het GPS-segment met de meetwaarden', () => {
    mockRouteParams.segment = 'gpstest';
    renderScreen(<GarageScreen />);

    expect(screen.getByText('Garage')).toBeTruthy();
    expect(screen.getByText('GPS-test')).toBeTruthy();
    expect(screen.getByText('START SPRINT TEST')).toBeTruthy();
  });
});
