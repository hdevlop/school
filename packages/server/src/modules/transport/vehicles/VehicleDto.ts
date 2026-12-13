import { z } from 'zod';
import { getBusinessDate } from '../../../shared/businessDate';
import { num, optionalDateField, optionalId } from '../../../shared/fields';
import { vehicleStatusEnum, vehicleTypeEnum } from '../../../shared/enums';

const vehicleSchema = z.object({
  id: optionalId,
  name: z.string().min(2, 'Vehicle name must be at least 2 characters').max(100, 'Vehicle name too long'),
  brand: z.string().min(2, 'Brand must be at least 2 characters').max(100, 'Brand too long'),
  model: z.string().min(2, 'Model must be at least 2 characters').max(100, 'Model too long'),
  year: num().int().min(1900, 'Year must be after 1900').max(getBusinessDate().getFullYear() + 1, 'Year cannot be in future'),
  type: vehicleTypeEnum.default('fullbus'),
  capacity: num().int().min(1, 'Capacity must be at least 1').max(200, 'Capacity cannot exceed 200'),
  licensePlate: z.string().min(2, 'License plate must be at least 2 characters').max(50, 'License plate too long'),
  driverId: optionalId.nullable(),
  drivers: z.union([z.string(), z.array(z.string())]).optional().nullable(),
  fuelType: z.string().optional().nullable(),
  // A new photo arrives as a file; a kept one as its stored path; null removes it.
  image: z.string().max(500, 'Image path too long').nullish(),
  purchaseDate: optionalDateField.nullable(),
  purchasePrice: num().min(0, 'Purchase price must be non-negative').max(10000000, 'Purchase price too large').optional().nullable(),
  initialMileage: num().min(0, 'Initial mileage must be non-negative').max(10000000, 'Initial mileage too large').optional().nullable(),
  currentMileage: num().min(0, 'Current mileage must be non-negative').max(10000000, 'Current mileage too large').optional().nullable(),
  status: vehicleStatusEnum.default('active'),
  // Empty clears an interval: that reminder then follows the other one alone.
  oilChangeIntervalKm: num().int().min(500, 'fleet.errors.invalidInterval').max(100000, 'fleet.errors.invalidInterval').optional().nullable(),
  oilChangeIntervalMonths: num().int().min(1, 'fleet.errors.invalidInterval').max(36, 'fleet.errors.invalidInterval').optional().nullable(),
  insuranceExpiresOn: optionalDateField.nullable(),
  technicalInspectionExpiresOn: optionalDateField.nullable(),
  taxExpiresOn: optionalDateField.nullable(),
  notes: z.string().max(1000, 'Notes too long').optional().nullable(),
  assignmentDate: z.string().optional().nullable(),
  assignedBy: z.string().optional().nullable(),
});

export const createVehicleDto = vehicleSchema;
export const createVehiclesBulkDto = z.array(createVehicleDto);
export const updateVehicleDto = createVehicleDto.partial().extend({
  type: vehicleTypeEnum.optional(),
  status: vehicleStatusEnum.optional(),
});

export const vehicleIdParam = z.object({ id: z.string().min(1) });

type ImageInput = { image?: string | File | Blob | null };
export type CreateVehicleDto = Omit<z.infer<typeof createVehicleDto>, 'image'> & ImageInput;
export type UpdateVehicleDto = Omit<z.infer<typeof updateVehicleDto>, 'image'> & ImageInput;
export type CreateVehiclesBulkDto = z.infer<typeof createVehiclesBulkDto>;
