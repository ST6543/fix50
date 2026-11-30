/**
 * Foutmonitoring: wat lokaal gelogd wordt, gaat ook naar error_reports — maar
 * begrensd, gededupliceerd en nooit ten koste van de app.
 */
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
  },
}));

import { supabase } from '@/lib/supabase';
import { resetErrorReporting, sendErrorReport } from '@/services/error-reporting';

const getSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;
const insert = jest.fn();

function entry(message = 'iets mislukt', screen = 'PDF-export', context?: string) {
  return { screen, message, context, at: new Date().toISOString() };
}

let warn: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  resetErrorReporting();
  getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
  from.mockReturnValue({ insert });
  insert.mockResolvedValue({ error: null });
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warn.mockRestore();
});

describe('sendErrorReport', () => {
  it('schrijft de melding met scherm, context en gebruiker weg', async () => {
    await sendErrorReport(entry('PDF-rendering mislukt', 'PDF-export', 'PDF renderen'));

    expect(from).toHaveBeenCalledWith('error_reports');
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]![0]).toMatchObject({
      user_id: 'user-1',
      screen: 'PDF-export',
      message: 'PDF-rendering mislukt',
      context: 'PDF renderen',
    });
  });

  it('stuurt dezelfde melding hooguit drie keer', async () => {
    for (let i = 0; i < 6; i += 1) {
      await sendErrorReport(entry('zelfde fout'));
    }

    expect(insert).toHaveBeenCalledTimes(3);
  });

  it('stuurt niets zonder sessie', async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    await sendErrorReport(entry());

    expect(insert).not.toHaveBeenCalled();
  });

  it('blijft stil als de insert een fout teruggeeft', async () => {
    insert.mockResolvedValue({ error: { message: 'permission denied' } });

    await expect(sendErrorReport(entry())).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('blijft stil als de insert gooit', async () => {
    insert.mockRejectedValue(new Error('netwerk weg'));

    await expect(sendErrorReport(entry())).resolves.toBeUndefined();
  });
});
