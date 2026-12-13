import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { FileCategory, StorageService } from 'najm-storage';
import { schoolServerOptions } from '../../src/config/server';
import { HomeworkController } from '../../src/modules/homework/HomeworkController';

/**
 * Every file School serves is behind sign-in, and many are personal: student
 * photos, documents, receipts. A `public` response may be stored by a shared
 * cache even when the request carried credentials, and najm-storage used to
 * send `public, max-age=31536000`. Neither a shared cache nor the browser of
 * a shared school computer may keep one.
 */
describe('cache headers of served files', () => {
  /** najm-storage's service with School's storage options, over one synthetic photo. */
  function schoolStorage() {
    const service = new StorageService() as any;
    service.config = { ...schoolServerOptions().storage, preview: { enabled: true, defaultQuality: 80, maxDimension: 2048 } };
    service.provider = {
      get: async () => Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      getInfo: async () => ({
        namespace: 'students', filePath: 'synthetic_avatar.png', mimeType: 'image/png', size: 4,
        category: FileCategory.IMAGE, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      }),
      getPreview: async () => new Uint8Array([1, 2]),
    };
    service.validator = {
      resolveTarget: (namespace: string, filePath: string) => ({ namespace, filePath }),
      ensureFileExists: (data: unknown) => data,
      resolveMimeType: () => 'image/png',
    };
    return service as StorageService;
  }

  it('School states private, no-store rather than relying on the default', () => {
    expect(schoolServerOptions().storage.cacheControl).toBe('private, no-store');
  });

  it('a served file and its preview are sent with private, no-store', async () => {
    const storage = schoolStorage();
    const file = await storage.serveFile('students', 'synthetic_avatar.png');
    const preview = await storage.servePreview('students', 'synthetic_avatar.png', { width: 64 });
    expect(file.headers.get('Cache-Control')).toBe('private, no-store');
    expect(preview?.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('a homework attachment, read through its homework, is sent with private, no-store', async () => {
    const service = { readAttachment: async () => ({ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/jpeg' }) };
    const response = await new HomeworkController(service as any).readAttachment('h1', 'a1');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
});
