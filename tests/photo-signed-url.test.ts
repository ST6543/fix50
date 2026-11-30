/**
 * De fotobucket is privé: in de database staat alleen het pad, en de app tekent
 * bij het tonen een tijdelijke URL. Deze tests bewaken dat oude publieke URLs en
 * nieuwe paden allebei naar het juiste pad en een signed URL leiden.
 */
jest.mock('@/lib/supabase', () => ({
  supabase: {
    storage: { from: jest.fn() },
    auth: { getUser: jest.fn() },
  },
}));

import { supabase } from '@/lib/supabase';
import { photoPath, photoUrl } from '@/services/scooters';

const from = supabase.storage.from as jest.Mock;
const createSignedUrl = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  from.mockReturnValue({ createSignedUrl });
});

describe('photoPath', () => {
  it('geeft null zonder waarde', () => {
    expect(photoPath(null)).toBeNull();
    expect(photoPath(undefined)).toBeNull();
    expect(photoPath('')).toBeNull();
  });

  it('laat een kaal pad staan', () => {
    expect(photoPath('user-1/scooter-abc-1700000000000.jpg')).toBe(
      'user-1/scooter-abc-1700000000000.jpg',
    );
  });

  it('haalt het pad uit een oude publieke URL', () => {
    expect(
      photoPath(
        'https://test.supabase.co/storage/v1/object/public/scooter-photos/user-1/scooter-abc-1.jpg',
      ),
    ).toBe('user-1/scooter-abc-1.jpg');
  });

  it('haalt het pad uit een signed URL en laat het token weg', () => {
    expect(
      photoPath(
        'https://test.supabase.co/storage/v1/object/sign/scooter-photos/user-1/avatar-2.png?token=abc.def',
      ),
    ).toBe('user-1/avatar-2.png');
  });

  it('decodeert een ge-encodeerd pad', () => {
    expect(
      photoPath(
        'https://test.supabase.co/storage/v1/object/public/scooter-photos/user-1/mijn%20foto.jpg',
      ),
    ).toBe('user-1/mijn foto.jpg');
  });
});

describe('photoUrl', () => {
  it('tekent een tijdelijke URL voor het opgeslagen pad', async () => {
    createSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://test.supabase.co/storage/v1/object/sign/x?token=t' },
      error: null,
    });

    await expect(photoUrl('user-1/scooter-abc-1.jpg')).resolves.toBe(
      'https://test.supabase.co/storage/v1/object/sign/x?token=t',
    );
    expect(from).toHaveBeenCalledWith('scooter-photos');
    expect(createSignedUrl).toHaveBeenCalledWith('user-1/scooter-abc-1.jpg', 3600);
  });

  it('gebruikt een oudere publieke URL als pad', async () => {
    createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://x/y' }, error: null });

    await photoUrl(
      'https://test.supabase.co/storage/v1/object/public/scooter-photos/user-1/a.jpg',
    );

    expect(createSignedUrl).toHaveBeenCalledWith('user-1/a.jpg', 3600);
  });

  it('geeft null zonder waarde en vraagt niets aan de opslag', async () => {
    await expect(photoUrl(null)).resolves.toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it('geeft null als de opslag een fout teruggeeft', async () => {
    createSignedUrl.mockResolvedValue({ data: null, error: { message: 'nope' } });

    await expect(photoUrl('user-1/a.jpg')).resolves.toBeNull();
  });
});
