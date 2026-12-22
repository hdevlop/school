import { describe, expect, it } from 'bun:test';
import sharp from 'sharp';
import { PHOTO_MAX_EDGE } from '@sms/contracts';
import { shrinkPhotoBytes } from '../../src/shared/photos';
import { PhotoService } from '../../src/modules/photos/PhotoService';
import { VehicleService } from '../../src/modules/transport/vehicles/VehicleService';
import { VehicleValidator } from '../../src/modules/transport/vehicles/VehicleValidator';
import { withEnglishMessages } from '../support/englishMessages';

/** A bus photo is only ever a file this server saved, under the bus's id. */
function harness() {
  const writes: any[] = [];
  const saved: string[] = [];
  const files: Blob[] = [];
  const deleted: string[] = [];
  const repository = {
    // bus-1 already exists; a new bus is created as bus-new.
    getById: async (id: string) => (id === 'bus-1' ? { id, initialMileage: '0', currentMileage: '0' } : null),
    getByLicensePlate: async () => null,
    create: async (data: any) => { writes.push(data); return data; },
    update: async (_id: string, data: any) => { writes.push(data); return data; },
  };
  const storage = {
    processFile: async (namespace: string, file: Blob, options: { filePath: string }) => {
      saved.push(`${namespace}/${options.filePath}`);
      files.push(file);
      return `/api/${namespace}/files/serve/${options.filePath}`;
    },
    delete: async (namespace: string, path: string) => { deleted.push(`${namespace}/${path}`); },
  };
  const validator = withEnglishMessages(new VehicleValidator(repository as any));
  return { writes, saved, deleted, files, service: new VehicleService(repository as any, validator, {} as any, storage as any, withEnglishMessages(new PhotoService())) };
}

// A phone-sized photo: 4000 × 3000.
const phoneShot = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: { r: 240, g: 170, b: 40 } } }).png().toBuffer();
const photo = () => new File([new Uint8Array(phoneShot)], 'bus.png', { type: 'image/png' });

describe('bus photos', () => {
  it('saves an uploaded photo under the new bus id, with a cache-busting version', async () => {
    const { service, saved, writes } = harness();
    await service.create({ id: 'bus-new', name: 'Bus 6', image: photo() } as any);
    expect(saved).toEqual(['vehicles/bus-new_photo.webp']);
    expect(writes[0].image).toMatch(/^\/api\/vehicles\/files\/serve\/bus-new_photo\.webp\?v=.{8}$/);
  });

  it('never stores a path typed by the client', async () => {
    const { service, saved, writes } = harness();
    await service.create({ id: 'bus-new', name: 'Bus 6', image: 'https://elsewhere.test/x.png' } as any);
    await service.update('bus-1', { image: '/api/students/files/serve/s1_avatar.png' } as any);
    expect(saved).toEqual([]);
    expect(writes[0].image).toBeNull();
    expect('image' in writes[1]).toBe(false);
  });

  it('replaces the photo on edit and removes the file when cleared', async () => {
    const { service, saved, deleted, writes } = harness();
    await service.update('bus-1', { image: photo() } as any);
    await service.update('bus-1', { image: null } as any);
    expect(saved).toEqual(['vehicles/bus-1_photo.webp']);
    expect(writes[1].image).toBeNull();
    // The photo stored before photos were shrunk goes with the first new upload; clearing removes both names.
    expect(deleted).toEqual(['vehicles/bus-1_photo.png', 'vehicles/bus-1_photo.webp', 'vehicles/bus-1_photo.png']);
  });

  it('stores the photo shrunk: WebP, within the bus edge, and far smaller', async () => {
    const { service, files } = harness();
    await service.create({ id: 'bus-new', name: 'Bus 6', image: photo() } as any);
    const stored = Buffer.from(await files[0].arrayBuffer());
    const { format, width, height } = await sharp(stored).metadata();
    expect({ format, width, height, type: files[0].type }).toEqual({ format: 'webp', width: PHOTO_MAX_EDGE.vehicle, height: 960, type: 'image/webp' });
  });

  it('refuses a file that is not an image and stores nothing', async () => {
    const { service, saved } = harness();
    const fake = new File([new TextEncoder().encode('MZ not a photo')], 'bus.png', { type: 'image/png' });
    await expect(service.update('bus-1', { image: fake } as any)).rejects.toMatchObject({ status: 415, message: 'Invalid image file type' });
    expect(saved).toEqual([]);
  });
});

describe('shrinking a photo', () => {
  it('turns a sideways phone photo upright and never enlarges a small one', async () => {
    // EXIF orientation 6: stored 300 × 200, shown 200 × 300.
    const sideways = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#fff' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const upright = await sharp((await shrinkPhotoBytes(sideways, 'staff'))!).metadata();
    expect({ width: upright.width, height: upright.height, orientation: upright.orientation }).toEqual({ width: 200, height: 300, orientation: undefined });
  });
});
