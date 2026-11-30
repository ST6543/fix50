/**
 * Terugkoppeling voor lokaal bewaarde tuningwissels: offline belandt een wissel
 * in de wachtrij en dat moet zichtbaar zijn — precies zoals bij een tankbeurt.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AfstelScreen from '@/features/tuning/AfstelScreen';
import ChatDetailScreen from '@/features/diagnosis/ChatDetailScreen';
import * as tuningService from '@/services/tuning';
import * as chatService from '@/services/chat';

const mockScooter = {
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

const mockScooterSetup = {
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

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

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

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    profile: { display_name: 'Sam' },
    session: { access_token: 'test' },
    loading: false,
  }),
}));

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('react-native-svg', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  const Box = (props: object) => ReactModule.createElement(View, props);
  return {
    __esModule: true,
    default: Box,
    Svg: Box,
    Line: Box,
    Polyline: Box,
    Rect: Box,
    Circle: Box,
    Path: Box,
    G: Box,
    Text: Box,
  };
});

jest.mock('@/services/tuning', () => ({
  listChanges: jest.fn(),
  listSetups: jest.fn(),
  addChange: jest.fn(),
  addChanges: jest.fn(),
  activateSetup: jest.fn(),
  createSetup: jest.fn(),
  updateSetup: jest.fn(),
  updateChange: jest.fn(),
  deleteChanges: jest.fn(),
  restoreChanges: jest.fn(),
  attachRunToJetChange: jest.fn(),
  listRunJetChanges: jest.fn(),
  getActiveSetup: jest.fn(),
}));

jest.mock('@/services/chat', () => ({
  listMessages: jest.fn(),
  sendChatMessage: jest.fn(),
}));

jest.mock('@/services/maintenance', () => ({
  registerMaintenance: jest.fn(),
}));

jest.mock('@/services/scooters', () => ({
  updateKilometers: jest.fn(),
}));

// Het scherm rendert veel; onder een volledige suite met parallelle workers
// duurt één render enkele seconden. De asserties blijven gelijk, alleen de tijd
// die ze krijgen is ruimer.
jest.setTimeout(30_000);

const addChange = tuningService.addChange as jest.Mock;
const listChanges = tuningService.listChanges as jest.Mock;
const listSetups = tuningService.listSetups as jest.Mock;
const sendChatMessage = chatService.sendChatMessage as jest.Mock;
const listMessages = chatService.listMessages as jest.Mock;

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function renderScreen(ui: React.ReactElement) {
  return render(<SafeAreaProvider initialMetrics={initialMetrics}>{ui}</SafeAreaProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  listChanges.mockResolvedValue([]);
  listSetups.mockResolvedValue([]);
  listMessages.mockResolvedValue([]);
  (tuningService.activateSetup as jest.Mock).mockResolvedValue(undefined);
});

describe('AfstelScreen — lokaal bewaarde wissel', () => {
  it('meldt dat een offline wissel nog verzonden moet worden', async () => {
    addChange.mockResolvedValueOnce('queued');
    renderScreen(<AfstelScreen />);

    fireEvent.press(screen.getByText('Startafstelling opslaan in tuninggeschiedenis'));

    expect(await screen.findByText(/lokaal bewaard/i)).toBeTruthy();
    expect(screen.queryByText('Startafstelling opgeslagen in de tuninggeschiedenis.')).toBeNull();
  });

  it('wist de melding zodra dezelfde wissel wel verzonden is', async () => {
    addChange.mockResolvedValueOnce('queued');
    renderScreen(<AfstelScreen />);
    fireEvent.press(screen.getByText('Startafstelling opslaan in tuninggeschiedenis'));
    await screen.findByText(/lokaal bewaard/i);

    addChange.mockResolvedValueOnce('sent');
    fireEvent.press(screen.getByText('Startafstelling opslaan in tuninggeschiedenis'));

    await waitFor(() => expect(screen.queryByText(/lokaal bewaard/i)).toBeNull(), {
      timeout: 10_000,
    });
    expect(screen.getByText('Startafstelling opgeslagen in de tuninggeschiedenis.')).toBeTruthy();
  });
});

describe('ChatDetailScreen — lokaal bewaarde tuningwissel', () => {
  it('meldt na bevestigen dat de wissel nog verzonden moet worden', async () => {
    sendChatMessage.mockResolvedValue({
      session_id: 'session-1',
      message: 'Ik zet de hoofdsproeier op 95.',
      sources: [],
      fallback: false,
      action: { type: 'ADD_TUNING_CHANGE', data: { part: 'Hoofdsproeier', new_value: '95' } },
    });
    addChange.mockResolvedValueOnce('queued');

    renderScreen(<ChatDetailScreen />);
    fireEvent.changeText(
      screen.getByPlaceholderText('Beschrijf je probleem…'),
      'mijn sproeier is te klein',
    );
    fireEvent.press(screen.getByLabelText('Versturen'));

    fireEvent.press(await screen.findByText('Opslaan'));

    expect(await screen.findByText(/lokaal bewaard/i)).toBeTruthy();
  });
});
