import { Service, Transaction } from '../../../najm';
import { StorageService } from 'najm-storage';
import { nanoid } from 'nanoid';
import { legacyPhotoFileName, photoFileName } from '../../../shared/photos';
import { PhotoService } from '../../photos/PhotoService';
import { VehicleRepository } from './VehicleRepository';
import { VehicleValidator } from './VehicleValidator';
import { VehicleAssignmentService } from '../vehicleAssignments/VehicleAssignmentService';
import type { CreateVehicleDto, CreateVehiclesBulkDto, UpdateVehicleDto } from './VehicleDto';

@Service()
export class VehicleService {
  constructor(
    private vehicleRepository: VehicleRepository,
    private vehicleValidator: VehicleValidator,
    private vehicleAssignmentService: VehicleAssignmentService,
    private storage: StorageService,
    private photos: PhotoService,
  ) { }

  async getAll() {
    return await this.vehicleRepository.getAll();
  }

  async getById(id: string) {
    await this.vehicleValidator.checkVehicleExists(id);
    return await this.vehicleRepository.getById(id);
  }

  async getCount() {
    return await this.vehicleRepository.getCount();
  }

  @Transaction()
  async create(data: CreateVehicleDto) {

    await this.vehicleValidator.validate(data);

    const id = data.id || nanoid(5);
    const vehicleDetails = {
      id,
      image: await this.processImage(id, data.image),
      type: data.type,
      name: data.name,
      brand: data.brand,
      model: data.model,
      year: data.year,
      capacity: data.capacity,
      licensePlate: data.licensePlate,
      purchaseDate: data.purchaseDate,
      purchasePrice: data.purchasePrice,
      status: data.status || 'active',
      fuelType: data.fuelType || 'diesel',
      initialMileage: data.initialMileage ?? 0,
      currentMileage: data.currentMileage ?? data.initialMileage ?? 0,
      ...(data.oilChangeIntervalKm !== undefined && { oilChangeIntervalKm: data.oilChangeIntervalKm }),
      ...(data.oilChangeIntervalMonths !== undefined && { oilChangeIntervalMonths: data.oilChangeIntervalMonths }),
      insuranceExpiresOn: data.insuranceExpiresOn ?? null,
      technicalInspectionExpiresOn: data.technicalInspectionExpiresOn ?? null,
      taxExpiresOn: data.taxExpiresOn ?? null,
      notes: data.notes
    }

    const vehicle = await this.vehicleRepository.create(vehicleDetails);

    if ( data.driverId || data.drivers) {
      const driverData = data.driverId || data.drivers;
      await this.vehicleAssignmentService.processDriver(
        vehicle.id,
        driverData,
        data.assignmentDate,
        data.assignedBy
      );
    }

    return vehicle;
  }

  async update(id: string, data: UpdateVehicleDto) {
    await this.vehicleValidator.validate(data, id);
    const { image, ...rest } = data;
    const changes: Record<string, unknown> = { ...rest };
    // A path sent back is the one already stored: only a file or null changes it.
    if (image instanceof Blob || image === null) changes.image = await this.processImage(id, image);
    const updated = await this.vehicleRepository.update(id, changes);
    if (image === null) await this.removeImage(id);
    return updated;
  }

  @Transaction()
  async delete(id: string) {
    await this.vehicleRepository.lockForDeletion(id);
    await this.vehicleValidator.checkVehicleExists(id);
    await this.vehicleValidator.ensureCanDelete(id);
    const deleted = await this.vehicleRepository.delete(id);
    await this.removeImage(id);
    return deleted;
  }

  /**
   * An uploaded photo is shrunk (shared/photos) and saved under the bus's id.
   * A text path from the client is never stored, so a photo can only be one
   * this server saved. The stored path changes with each upload, so a
   * replaced photo is not served from the browser's cache.
   */
  private async processImage(id: string, input: CreateVehicleDto['image']) {
    if (!(input instanceof Blob)) return null;
    const image = await this.storage.processFile('vehicles', await this.photos.shrink(input, 'vehicle'), { filePath: photoFileName(id, 'photo') });
    // A photo uploaded before photos were shrunk is stored under its old name.
    await this.storage.delete('vehicles', legacyPhotoFileName(id, 'photo')).catch(() => {});
    return image ? `${image}?v=${nanoid(8)}` : null;
  }

  private async removeImage(id: string) {
    for (const name of [photoFileName(id, 'photo'), legacyPhotoFileName(id, 'photo')]) {
      await this.storage.delete('vehicles', name).catch(() => {});
    }
  }


  async deleteAll() {
    return await this.vehicleRepository.deleteAll();
  }

  async createBulk(vehicles: CreateVehiclesBulkDto) {
    const createdVehicles = [];
    for (const [index, vh] of vehicles.entries()) {
      try {
        const vehicle = await this.create(vh);
        createdVehicles.push(vehicle);
      } catch (error: any) {
        if (error?.status === 409) continue;
        const identifier = vh.licensePlate || vh.id || vh.name || `at index ${index}`;
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to create vehicle ${identifier}: ${message}`);
      }
    }
    return createdVehicles;
  }

}
