import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { StorageService } from 'najm-storage';
import sharp from 'sharp';
import { PHOTO_MAX_EDGE } from '@sms/contracts';
import { StaffService } from '../../src/modules/staff/StaffService';
import { PhotoService } from '../../src/modules/photos/PhotoService';
import { withEnglishMessages } from '../support/englishMessages';

// A phone-sized portrait: 3000 × 4000.
const portrait = await sharp({ create: { width: 3000, height: 4000, channels: 3, background: '#c08060' } }).jpeg().toBuffer();

function harness(image: string | null = '/images/registrar_male.png') {
  const existing = { id: 'staff-1', userId: 'user-1', role: 'registrar', gender: 'M', image };
  const userUpdates: Record<string, unknown>[] = [];
  const uploads: string[] = [], removed: string[] = [], files: Blob[] = [];
  const storage = Object.assign(Object.create(StorageService.prototype), {
    saveFile: async (namespace: string, path: string, file: Blob) => { uploads.push(`${namespace}/${path}`); files.push(file); },
    delete: async (namespace: string, path: string) => { removed.push(`${namespace}/${path}`); return true; },
    getServePath: (namespace: string, path: string) => `/api/${namespace}/files/serve/${path}`,
  });
  const service = new StaffService(
    { update: async (_id: string, data: object) => ({ ...existing, ...data }) } as never,
    {
      ensureExists: async () => existing,
      ensureRoleExists: async () => ({ accessRoleId: 'staff-role' }),
      ensureCanChangeJobTitle: () => {},
      ensureNoLoginForTitle: () => {},
    } as never,
    {
      getAuthRecordById: async () => ({ roleId: 'staff-role' }),
      update: async (_id: string, data: Record<string, unknown>) => { userUpdates.push(data); },
    } as never,
    {} as never, storage, {} as never,
    { endCurrentForRole: async () => {} } as never,
    {} as never, {} as never,
    withEnglishMessages(new PhotoService()),
  );
  return { service, userUpdates, uploads, removed, files };
}

describe('staff avatar edits', () => {
  it('switches a stored default on a gender-only update', async () => {
    const { service, userUpdates } = harness();
    await service.update('staff-1', { gender: 'F' });
    expect(userUpdates).toEqual([{ image: '/images/registrar_female.png' }]);
  });

  it('replaces the old default even when the client sends its stored URL', async () => {
    const { service, userUpdates } = harness();
    await service.update('staff-1', { gender: 'F', image: '/images/registrar_male.png' });
    expect(userUpdates).toEqual([{ image: '/images/registrar_female.png' }]);
  });

  it('uses the new job title and gender, including versioned supervisor assets', async () => {
    const { service, userUpdates } = harness();
    await service.update('staff-1', { role: 'supervisor', gender: 'F' });
    expect(userUpdates).toEqual([{ image: '/images/supervisor_female_v2.png' }]);
  });

  it('keeps an uploaded photo when gender or job title changes', async () => {
    const { service, userUpdates } = harness('/api/staff/files/serve/staff-1_avatar.png');
    await service.update('staff-1', { role: 'secretary', gender: 'F' });
    expect(userUpdates).toEqual([]);
  });

  it('saves an explicitly supplied existing photo instead of the default', async () => {
    const { service, userUpdates } = harness();
    await service.update('staff-1', { gender: 'F', image: '/api/users/files/serve/photo.png' });
    expect(userUpdates).toEqual([{ image: '/api/users/files/serve/photo.png' }]);
  });

  it('uploads a replacement photo while changing gender, shrunk, and removes the one stored before photos were shrunk', async () => {
    const { service, userUpdates, uploads, removed, files } = harness();
    // Multipart validation restores File after the JSON-compatible DTO is parsed.
    await service.update('staff-1', { gender: 'F', image: new File([new Uint8Array(portrait)], 'photo.jpg', { type: 'image/jpeg' }) } as never);
    expect(uploads).toEqual(['staff/staff-1_avatar.webp']);
    expect(userUpdates).toEqual([{ image: '/api/staff/files/serve/staff-1_avatar.webp' }]);
    expect(removed).toEqual(['staff/staff-1_avatar.png']);
    const { format, width, height } = await sharp(Buffer.from(await files[0].arrayBuffer())).metadata();
    expect({ format, width, height }).toEqual({ format: 'webp', width: 480, height: PHOTO_MAX_EDGE.staff });
  });

  it('refuses a file that is not an image and changes nothing', async () => {
    const { service, userUpdates, uploads } = harness();
    await expect(service.update('staff-1', { image: new File(['photo'], 'photo.png', { type: 'image/png' }) } as never))
      .rejects.toMatchObject({ status: 415, message: 'Invalid image file type' });
    expect(uploads).toEqual([]);
    expect(userUpdates).toEqual([]);
  });

  it('returns to the current gender default when a photo is cleared', async () => {
    const { service, userUpdates } = harness('/api/staff/files/serve/staff-1_avatar.png');
    await service.update('staff-1', { gender: 'F', image: null });
    expect(userUpdates).toEqual([{ image: '/images/registrar_female.png' }]);
  });

  it('leaves the image alone on unrelated edits', async () => {
    const { service, userUpdates } = harness();
    await service.update('staff-1', { address: 'Rabat' });
    expect(userUpdates).toEqual([]);
  });
});
