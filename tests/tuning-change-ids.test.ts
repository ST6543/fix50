/**
 * Een wissel die offline gelogd wordt, moet meteen een eigen id hebben. Zonder
 * dat id bestaat er niets om een meting aan te koppelen en verdwijnt de
 * koppeling stil.
 */
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: jest.fn(() => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`) };
});

jest.mock('@/services/offline-queue', () => ({
  currentUserId: jest.fn(),
  sendOrQueue: jest.fn(),
}));

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

import { addChange, addChanges } from '@/services/tuning';

const queueMock = jest.requireMock('@/services/offline-queue') as {
  currentUserId: jest.Mock;
  sendOrQueue: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  queueMock.currentUserId.mockResolvedValue('user-1');
});

describe('addChanges', () => {
  it('geeft een offline bewaarde wissel meteen client-ids en een gedeeld groeps-id', async () => {
    queueMock.sendOrQueue.mockResolvedValue('queued');

    const saved = await addChanges({
      scooterId: 'scooter-1',
      rows: [
        { part: 'Hoofdsproeier', oldValue: '92', newValue: '95' },
        { part: 'Naaldclip', oldValue: '2', newValue: '3' },
      ],
    });

    expect(saved.result).toBe('queued');
    expect(saved.rows).toHaveLength(2);

    const [table, rowId, payload] = queueMock.sendOrQueue.mock.calls[0]! as [
      string,
      string,
      Array<{ id: string; group_id: string; part: string }>,
    ];
    expect(table).toBe('tuning_changes');
    expect(payload).toHaveLength(2);
    // Dezelfde id's gelden lokaal en straks op de server.
    expect(payload[0]!.id).toBe(saved.rows[0]!.id);
    expect(payload[1]!.id).toBe(saved.rows[1]!.id);
    expect(new Set(payload.map((row) => row.id)).size).toBe(2);
    // Eén wissel = één groeps-id, ook als wachtrij-sleutel.
    expect(payload[1]!.group_id).toBe(payload[0]!.group_id);
    expect(rowId).toBe(payload[0]!.group_id);
  });

  it('geeft de regels terug zodat het scherm ze meteen kan tonen', async () => {
    queueMock.sendOrQueue.mockResolvedValue('queued');

    const saved = await addChanges({
      scooterId: 'scooter-1',
      setupId: null,
      rows: [{ part: 'Luchtschroef', oldValue: '1.5', newValue: '1.75' }],
    });

    expect(saved.rows[0]).toMatchObject({
      scooter_id: 'scooter-1',
      part: 'Luchtschroef',
      old_value: '1.5',
      new_value: '1.75',
      run_id: null,
    });
    expect(saved.rows[0]!.group_id).toBeTruthy();
    expect(saved.rows[0]!.changed_at).toBeTruthy();
  });
});

describe('addChange', () => {
  it('houdt de bestaande uitkomst gelijk aan het SendResult', async () => {
    queueMock.sendOrQueue.mockResolvedValue('sent');

    await expect(addChange({ scooterId: 'scooter-1', part: 'Hoofdsproeier' })).resolves.toBe('sent');
  });
});
