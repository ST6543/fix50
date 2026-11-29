/**
 * Uitgestelde koppeling: een offline bewaarde meting hoort nog bij de gekozen
 * sproeierwissel. Die koppeling wordt bij de verzending alsnog gelegd en gaat
 * niet stil verloren als de wissel zelf nog in de wachtrij staat.
 */
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

interface StoredRow {
  id: number;
  table_name: string;
  row_id: string;
  payload: string;
  created_at: number;
}

const mockKv = new Map<string, string>();
let mockRows: StoredRow[] = [];
let mockNextId = 1;

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async (sql: string, ...params: unknown[]) => {
      if (sql.includes('insert into sync_queue')) {
        mockRows.push({
          id: mockNextId++,
          table_name: String(params[0]),
          row_id: String(params[1]),
          payload: String(params[2]),
          created_at: Number(params[3]),
        });
      } else if (sql.startsWith('delete from sync_queue')) {
        mockRows = mockRows.filter((row) => row.id !== params[0]);
      } else if (sql.includes('insert into cache_kv')) {
        mockKv.set(String(params[0]), String(params[1]));
      } else if (sql.startsWith('delete from cache_kv')) {
        mockKv.delete(String(params[0]));
      }
    }),
    getAllAsync: jest.fn(async () => mockRows.map((row) => ({ ...row }))),
    getFirstAsync: jest.fn(async (_sql: string, params?: unknown[]) => {
      const key = String((params ?? [])[0]);
      const value = mockKv.get(key);
      return value ? { value } : null;
    }),
  })),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn(), auth: { getSession: jest.fn() } },
}));

import { flushSyncQueue, queueRunLink, queueSync } from '@/services/offline-cache';

const fromMock = (jest.requireMock('@/lib/supabase') as {
  supabase: { from: jest.Mock };
}).supabase.from;

const updateMock = jest.fn();
const inMock = jest.fn();
const selectMock = jest.fn();
let linkRows: { id: string }[] = [];
let linkError: { message: string } | null = null;

beforeEach(() => {
  mockRows = [];
  mockNextId = 1;
  mockKv.clear();
  linkRows = [{ id: 'c1' }];
  linkError = null;

  selectMock.mockReset();
  selectMock.mockImplementation(async () => ({ data: linkRows, error: linkError }));
  inMock.mockReset();
  inMock.mockImplementation(() => ({ select: selectMock }));
  updateMock.mockReset();
  updateMock.mockImplementation(() => ({ in: inMock }));

  fromMock.mockReset();
  fromMock.mockImplementation((table: string) =>
    table === 'tuning_changes'
      ? { update: updateMock }
      : {
          insert: jest.fn(async () => ({ error: null })),
          upsert: jest.fn(async () => ({ error: null })),
          update: jest.fn(() => ({ eq: jest.fn(async () => ({ error: null })) })),
        },
  );
});

describe('uitgestelde koppeling meting ↔ sproeierwissel', () => {
  it('legt de koppeling zodra de meting verzonden is', async () => {
    await queueSync('performance_runs', 'run-1', { id: 'run-1' });
    await queueRunLink('run-1', ['c1', 'c2']);

    const result = await flushSyncQueue();

    expect(result).toEqual({ synced: 1, failed: 0, pending: 0 });
    expect(updateMock).toHaveBeenCalledWith({ run_id: 'run-1' });
    expect(inMock).toHaveBeenCalledWith('id', ['c1', 'c2']);

    // Eenmaal gelegd: een volgende flush doet geen nieuwe poging.
    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('wacht als de wissel nog in de wachtrij staat en probeert het daarna opnieuw', async () => {
    await queueSync('performance_runs', 'run-1', { id: 'run-1' });
    await queueRunLink('run-1', ['c1']);
    // De wissel staat zelf nog in de wachtrij, dus de update raakt geen rij.
    linkRows = [];

    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(1);

    // De wachtrij is nu leeg, maar de koppeling wacht nog en wordt alsnog gelegd.
    linkRows = [{ id: 'c1' }];
    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(2);

    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(2);
  });

  it('bewaart de koppeling als de server de update weigert', async () => {
    await queueRunLink('run-1', ['c1']);
    linkError = { message: 'permission denied' };

    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(1);

    linkError = null;
    linkRows = [{ id: 'c1' }];
    await flushSyncQueue();
    expect(updateMock).toHaveBeenCalledTimes(2);
  });
});
