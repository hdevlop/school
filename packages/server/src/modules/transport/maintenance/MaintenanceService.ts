import { vehicleReminders, compareReminders, type MaintenanceOperation } from '@sms/contracts';
import { I18n, Service, Transaction } from '../../../najm';
import { MaintenanceRepository, type MaintenanceRow } from './MaintenanceRepository';
import { MaintenanceValidator } from './MaintenanceValidator';
import { VehicleRepository } from '../vehicles/VehicleRepository';
import { FleetExpenseLink, type FleetActor } from '../fleet/FleetExpenseLink';
import { TransportReceiptService } from '../fleet/TransportReceiptService';
import { getBusinessDateOnly } from '../../../shared/businessDate';
import type { CreateMaintenanceDto, UpdateMaintenanceDto } from './MaintenanceDto';

const numberOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/**
 * The garage visits of the school's buses. A visit may create a pending
 * transport expense, carries its invoice, and raises the bus's odometer; the
 * reminders read the last oil change of every bus from here.
 */
@Service()
export class MaintenanceService {
  @I18n('fleet') private ft!: (key: string, params?: Record<string, unknown>) => string;

  constructor(
    private maintenanceRepository: MaintenanceRepository,
    private maintenanceValidator: MaintenanceValidator,
    private vehicleRepository: VehicleRepository,
    private expenseLink: FleetExpenseLink,
    private receipts: TransportReceiptService,
  ) { }

  async getAll() {
    return await this.maintenanceRepository.getAll();
  }

  async getCount() {
    return await this.maintenanceRepository.getCount();
  }

  async getById(id: string) {
    const row = await this.maintenanceRepository.getById(id);
    if (!row) await this.maintenanceValidator.checkMaintenanceExists(id);
    return row!;
  }

  /** The school's own operations, offered as choices in the visit form. */
  async getCustomOperationChoices() {
    return await this.maintenanceRepository.customOperationChoices();
  }

  async getByVehicleId(vehicleId: string) {
    await this.maintenanceValidator.checkVehicleExists(vehicleId);
    return await this.maintenanceRepository.getByVehicleId(vehicleId);
  }

  /** What the expense says: "Maintenance N°6 — Oil change, Oil filter". */
  private expenseInput(vehicleName: string, row: Pick<MaintenanceRow, 'operations' | 'customOperations' | 'cost' | 'serviceDate' | 'garage' | 'mileage'>) {
    const operations = [
      ...(row.operations ?? []).map((operation: MaintenanceOperation) => this.ft(`operations.${operation}`)),
      ...(row.customOperations ?? []),
    ];
    return {
      title: this.ft('expense.maintenanceTitle', { vehicle: vehicleName, operations: operations.join(', ') }),
      amount: Number(row.cost),
      expenseDate: row.serviceDate,
      vendor: row.garage ?? null,
      notes: row.mileage != null ? this.ft('expense.mileageNote', { mileage: Number(row.mileage) }) : null,
    };
  }

  private async raiseMileage(vehicleId: string, mileage: number | null) {
    if (mileage != null) await this.vehicleRepository.raiseMileage(vehicleId, mileage);
  }

  @Transaction()
  async create(data: CreateMaintenanceDto, actor?: FleetActor) {
    const vehicle = await this.maintenanceValidator.checkVehicleExists(data.vehicleId);
    if (data.driverId) await this.maintenanceValidator.checkDriverExists(data.driverId);
    this.maintenanceValidator.ensureServiceDate(data.serviceDate);
    const operations = data.operations ?? [];
    const customOperations = data.customOperations ?? [];
    this.maintenanceValidator.ensureSomethingDone(operations, customOperations);

    const mileage = numberOrNull(data.mileage);
    const row = {
      vehicleId: data.vehicleId,
      driverId: data.driverId || null,
      serviceDate: data.serviceDate,
      mileage: mileage == null ? null : String(mileage),
      operations,
      customOperations,
      cost: String(data.cost),
      garage: data.garage?.trim() || null,
      notes: data.notes?.trim() || null,
      expenseId: null as string | null,
    };
    // A visit goes to the expenses unless the request says otherwise.
    const addToExpenses = data.addToExpenses ?? this.expenseLink.addsByDefault(actor, row.cost);
    if (addToExpenses) row.expenseId = await this.expenseLink.create(this.expenseInput(vehicle.name, row), actor);

    const created = await this.maintenanceRepository.create(row);
    await this.raiseMileage(data.vehicleId, mileage);
    return await this.getById(created.id);
  }

  @Transaction()
  async update(id: string, data: UpdateMaintenanceDto, actor?: FleetActor) {
    const existing = await this.maintenanceValidator.checkMaintenanceExists(id);
    const vehicleId = data.vehicleId ?? existing.vehicleId;
    const vehicle = await this.maintenanceValidator.checkVehicleExists(vehicleId);
    if (data.driverId) await this.maintenanceValidator.checkDriverExists(data.driverId);
    if (data.serviceDate !== undefined) this.maintenanceValidator.ensureServiceDate(data.serviceDate);

    const patch: Partial<MaintenanceRow> = {};
    if (data.vehicleId !== undefined) patch.vehicleId = data.vehicleId;
    if (data.driverId !== undefined) patch.driverId = data.driverId || null;
    if (data.serviceDate !== undefined) patch.serviceDate = data.serviceDate;
    if (data.mileage !== undefined) patch.mileage = numberOrNull(data.mileage) == null ? null : String(numberOrNull(data.mileage));
    if (data.operations !== undefined) patch.operations = data.operations;
    if (data.customOperations !== undefined) patch.customOperations = data.customOperations;
    if (data.cost !== undefined) patch.cost = String(data.cost);
    if (data.garage !== undefined) patch.garage = data.garage?.trim() || null;
    if (data.notes !== undefined) patch.notes = data.notes?.trim() || null;

    const merged = { ...existing, ...patch };
    this.maintenanceValidator.ensureSomethingDone(merged.operations ?? [], merged.customOperations ?? []);

    const wantsExpense = data.addToExpenses ?? !!existing.expenseId;
    const input = this.expenseInput(vehicle.name, merged);
    if (wantsExpense && !existing.expenseId) {
      patch.expenseId = await this.expenseLink.create(input, actor);
    } else if (!wantsExpense && existing.expenseId) {
      await this.expenseLink.release(existing.expenseId, actor, true);
      patch.expenseId = null;
    } else if (existing.expenseId && (
      Number(merged.cost) !== Number(existing.cost)
      || merged.serviceDate !== existing.serviceDate
      || (merged.garage ?? null) !== (existing.garage ?? null)
    )) {
      await this.expenseLink.sync(existing.expenseId, input, actor);
    }

    if (Object.keys(patch).length) await this.maintenanceRepository.update(id, patch);
    await this.raiseMileage(vehicleId, numberOrNull(merged.mileage));
    return await this.getById(id);
  }

  @Transaction()
  async delete(id: string, actor?: FleetActor) {
    const existing = await this.maintenanceValidator.checkMaintenanceExists(id);
    if (existing.expenseId) await this.expenseLink.release(existing.expenseId, actor, false);
    const deleted = await this.maintenanceRepository.delete(id);
    await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return deleted;
  }

  async deleteAll() {
    return await this.maintenanceRepository.deleteAll();
  }

  async clearForSeedReset() {
    return await this.maintenanceRepository.clearForSeedReset();
  }

  // ========== RECEIPT ==========

  async attachReceipt(id: string, upload: File | null) {
    const existing = await this.maintenanceValidator.checkMaintenanceExists(id);
    const fileName = await this.receipts.store(upload);
    await this.maintenanceRepository.update(id, { receiptFile: fileName });
    if (existing.receiptFile && existing.receiptFile !== fileName) await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return await this.getById(id);
  }

  async removeReceipt(id: string) {
    const existing = await this.maintenanceValidator.checkMaintenanceExists(id);
    await this.maintenanceRepository.update(id, { receiptFile: null });
    await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return await this.getById(id);
  }

  async readReceipt(id: string) {
    const existing = await this.maintenanceValidator.checkMaintenanceExists(id);
    return await this.receipts.read(existing.receiptFile);
  }

  // ========== REMINDERS ==========

  /**
   * Each bus still in service with its oil change and papers, most urgent
   * first. Live state: it reads every year's last oil change.
   */
  async getReminders() {
    const today = getBusinessDateOnly();
    const [vehicles, lastOilChanges] = [await this.vehicleRepository.getAll(), await this.maintenanceRepository.lastOilChanges()];
    const lastByVehicle = new Map(lastOilChanges.map((row) => [row.vehicleId, row]));
    return vehicles
      .filter((vehicle) => vehicle.status !== 'retired')
      .map((vehicle) => {
        const last = lastByVehicle.get(vehicle.id);
        const reminders = vehicleReminders({
          currentMileage: numberOrNull(vehicle.currentMileage),
          oilChangeIntervalKm: vehicle.oilChangeIntervalKm ?? null,
          oilChangeIntervalMonths: vehicle.oilChangeIntervalMonths ?? null,
          insuranceExpiresOn: vehicle.insuranceExpiresOn ?? null,
          technicalInspectionExpiresOn: vehicle.technicalInspectionExpiresOn ?? null,
          taxExpiresOn: vehicle.taxExpiresOn ?? null,
        }, last ? { serviceDate: last.serviceDate, mileage: numberOrNull(last.mileage) } : null, today);
        return {
          vehicle: {
            id: vehicle.id,
            name: vehicle.name,
            licensePlate: vehicle.licensePlate,
            status: vehicle.status,
            currentMileage: numberOrNull(vehicle.currentMileage),
            driverName: vehicle.driver?.name ?? null,
          },
          reminders,
        };
      })
      .sort((a, b) => compareReminders([...a.reminders].sort(compareReminders)[0], [...b.reminders].sort(compareReminders)[0]));
  }

  async seedDemoMaintenances(maintenanceData: CreateMaintenanceDto[]) {
    const created = [];
    for (const record of maintenanceData) {
      try {
        created.push(await this.create({ ...record, addToExpenses: false }));
      } catch {
        continue;
      }
    }
    return created;
  }
}
