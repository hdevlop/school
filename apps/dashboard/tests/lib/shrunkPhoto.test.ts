import { describe, expect, it } from 'bun:test';
import { PHOTO_MAX_EDGE } from '@sms/contracts';
import { withShrunkPhoto } from '@/lib/compressImage';

describe('photos shrunk before upload', () => {
  it('sends a stored path, a cleared photo or no photo as it was', async () => {
    const kept = { id: 'bus-1', name: 'Bus 6', image: '/api/vehicles/files/serve/bus-1_photo.webp?v=abc' };
    expect(await withShrunkPhoto(kept, 'vehicle')).toBe(kept);
    const cleared = { id: 'staff-1', image: null };
    expect(await withShrunkPhoto(cleared, 'staff')).toBe(cleared);
    const none = { id: 'staff-1', name: 'A' };
    expect(await withShrunkPhoto(none, 'staff')).toBe(none);
  });

  it('sends a file the browser cannot shrink as picked, for the server to decide', async () => {
    const file = new File(['not a picture'], 'notes.txt', { type: 'text/plain' });
    const sent = await withShrunkPhoto({ id: 'bus-1', image: file }, 'vehicle');
    expect(sent.image).toBe(file);
  });

  it('shrinks bus photos to a card and staff photos to an avatar', () => {
    expect(PHOTO_MAX_EDGE).toEqual({ vehicle: 1280, staff: 640 });
  });
});
