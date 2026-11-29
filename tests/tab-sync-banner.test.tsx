/**
 * De offline-status hoort op elk tabblad te staan: een wissel die je in
 * Werkplaats of Garage maakt, moet daar ook als "nog niet verzonden" opvallen.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { render, screen } from '@testing-library/react-native';

import WorkshopScreen from '@/features/workshop/WorkshopScreen';
import GarageScreen from '@/features/garage/GarageScreen';
import { useSyncQueue } from '@/hooks/useSyncQueue';

jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: undefined }),
}));

jest.mock('@/hooks/useSyncQueue', () => ({
  useSyncQueue: jest.fn(),
}));

// Alleen de tab-shell telt hier; de segmenten zelf hebben eigen tests.
jest.mock('@/features/diagnosis/DiagnosisScreen', () => () => null);
jest.mock('@/features/maintenance/MaintenanceScreen', () => () => null);
jest.mock('@/features/tuning/TuningScreen', () => () => null);
jest.mock('@/features/fuel/FuelScreen', () => () => null);
jest.mock('@/features/performance/PerformanceScreen', () => () => null);

const useSyncQueueMock = useSyncQueue as jest.Mock;

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function renderScreen(ui: React.ReactElement) {
  return render(<SafeAreaProvider initialMetrics={initialMetrics}>{ui}</SafeAreaProvider>);
}

beforeEach(() => {
  useSyncQueueMock.mockReset();
});

function queueWithPending(pending: number) {
  useSyncQueueMock.mockReturnValue({
    pending,
    oldestAt: pending > 0 ? Date.parse('2026-11-29T10:15:00.000Z') : null,
    syncing: false,
    flush: jest.fn(),
  });
}

describe('offline-status per tabblad', () => {
  it('toont de wachtrij op de Werkplaats-tab', () => {
    queueWithPending(2);
    renderScreen(<WorkshopScreen />);

    expect(screen.getByText('2 wijzigingen nog niet verzonden')).toBeTruthy();
    expect(screen.getByText('Nu proberen')).toBeTruthy();
  });

  it('toont de wachtrij op de Garage-tab', () => {
    queueWithPending(1);
    renderScreen(<GarageScreen />);

    expect(screen.getByText('1 wijziging nog niet verzonden')).toBeTruthy();
    expect(screen.getByText('Nu proberen')).toBeTruthy();
  });

  it('laat geen lege melding achter als de wachtrij leeg is', () => {
    queueWithPending(0);
    renderScreen(<GarageScreen />);

    expect(screen.queryByText(/nog niet verzonden/)).toBeNull();
  });
});
