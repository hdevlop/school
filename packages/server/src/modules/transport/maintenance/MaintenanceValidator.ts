import { Err, I18n, Service } from '../../../najm';
import { MaintenanceRepository } from './MaintenanceRepository';
import { VehicleRepository } from '../vehicles/VehicleRepository';
import { DriverRepository } from '../drivers/DriverRepository';
import { Year } from '../../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../../academicYears/AcademicYearValidator';
import { getBusinessDateOnly } from '../../../shared/businessDate';

@Service()
export class MaintenanceValidator {
  @Year() private readonly year!: ResolvedAcademicYear;
  @I18n('maintenance.errors') private mt!: (key: string) => string;
  @I18n('vehicles.errors') private vt!: (key: string) => string;
  @I18n('drivers.errors') private dt!: (key: string) => string;
  @I18n('fleet.errors') private ft!: (key: string) => string;

  constructor(
    private maintenanceRepository: MaintenanceRepository,
    private vehicleRepository: VehicleRepository,
    private driverRepository: DriverRepository,
  ) { }

  async checkMaintenanceExists(id: string) {
    const row = await this.maintenanceRepository.getRowById(id);
    if (!row) Err(404, this.mt('notFound'));
    return row!;
  }

  async checkVehicleExists(vehicleId: string) {
    const vehicle = await this.vehicleRepository.getById(vehicleId);
    if (!vehicle) Err(404, this.vt('notFound'));
    return vehicle!;
  }

  async checkDriverExists(driverId: string) {
    const driver = await this.driverRepository.getById(driverId);
    if (!driver) Err(404, this.dt('notFound'));
    return driver;
  }

  /** A visit that happened, in the selected year. */
  ensureServiceDate(serviceDate: string) {
    if (serviceDate > getBusinessDateOnly()) Err(400, this.ft('futureDate'));
    if (serviceDate < this.year.reportingStartsOn || serviceDate > this.year.reportingEndsOn) {
      Err(409, this.mt('outsideYear'));
    }
  }

  /** A visit did something, also when an edit sends only one of its two lists. */
  ensureSomethingDone(operations: readonly string[], customOperations: readonly string[]) {
    if (!operations.length && !customOperations.length) Err(400, this.ft('operationRequired'));
  }
}
