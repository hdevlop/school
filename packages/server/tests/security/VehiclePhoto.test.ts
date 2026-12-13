import { describe, expect, it } from 'bun:test';
import { VehicleService } from '../../src/modules/transport/vehicles/VehicleService';
import { VehicleValidator } from '../../src/modules/transport/vehicles/VehicleValidator';
import { withEnglishMessages } from '../support/englishMessages';

/** A bus photo is only ever a file this server saved, under the bus's id. */
function harness() {
  const writes: any[] = [];
  const saved: string[] = [];
  const deleted: string[] = [];
  const repository = {
    // bus-1 already exists; a new bus is created as bus-new.
    getById: async (id: string) => (id === 'bus-1' ? { id, initialMileage: '0', currentMileage: '0' } : null),
    getByLicensePlate: async () => null,
    create: async (data: any) => { writes.push(data); return data; },
    update: async (_id: string, data: any) => { writes.push(data); return data; },
  };
  const storage = {
    processFile: async (namespace: string, _file: Blob, options: { filePath: string }) => {
      saved.push(`${namespace}/${options.filePath}`);
      return `/api/${namespace}/files/serve/${options.filePath}`;
    },
    delete: async (namespace: string, path: string) => { deleted.push(`${namespace}/${path}`); },
  };
  const validator = withEnglishMessages(new VehicleValidator(repository as any));
  return { writes, saved, deleted, service: new VehicleService(repository as any, validator, {} as any, storage as any) };
}

const photo = () => new File([new Uint8Array([1, 2, 3])], 'bus.png', { type: 'image/png' });

describe('bus photos', () => {
  it('saves an uploaded photo under the new bus id, with a cache-busting version', async () => {
    const { service, saved, writes } = harness();
    await service.create({ id: 'bus-new', name: 'Bus 6', image: photo() } as any);
    expect(saved).toEqual(['vehicles/bus-new_photo.png']);
    expect(writes[0].image).toMatch(/^\/api\/vehicles\/files\/serve\/bus-new_photo\.png\?v=.{8}$/);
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
    expect(saved).toEqual(['vehicles/bus-1_photo.png']);
    expect(writes[1].image).toBeNull();
    expect(deleted).toEqual(['vehicles/bus-1_photo.png']);
  });
});
