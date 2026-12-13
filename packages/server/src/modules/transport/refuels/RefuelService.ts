import { I18n, Service, Transaction } from '../../../najm';
import { RefuelRepository } from './RefuelRepository';
import { RefuelValidator } from './RefuelValidator';
import type { CreateRefuelDto, UpdateRefuelDto } from './RefuelDto';
import { getBusinessDateOnly } from '../../../shared/businessDate';
import { VehicleRepository } from '../vehicles/VehicleRepository';
import { FleetExpenseLink, type FleetActor } from '../fleet/FleetExpenseLink';
import { TransportReceiptService } from '../fleet/TransportReceiptService';

const numberOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** A day alone is kept at noon, so its school day never shifts with the time zone. */
const atNoon = (datetime: string) => /^\d{4}-\d{2}-\d{2}$/.test(datetime) ? `${datetime} 12:00:00` : datetime;

@Service()
export class RefuelService {
  @I18n('fleet') private ft!: (key: string, params?: Record<string, unknown>) => string;

  constructor(
    private refuelRepository: RefuelRepository,
    private refuelValidator: RefuelValidator,
    private vehicleRepository: VehicleRepository,
    private expenseLink: FleetExpenseLink,
    private receipts: TransportReceiptService,
  ) { }

  async getAll() {
    return await this.refuelRepository.getAll();
  }

  async getCount() {
    return await this.refuelRepository.getCount();
  }

  async getById(id: string) {
    await this.refuelValidator.checkExists(id);
    return await this.refuelRepository.getById(id);
  }

  async getByVehicleId(vehicleId: string) {
    return await this.refuelRepository.getByVehicleId(vehicleId);
  }

  async getByDriverId(driverId: string) {
    return await this.refuelRepository.getByDriverId(driverId);
  }

  async getByVoucherNumber(voucherNumber: string) {
    await this.refuelValidator.checkVoucherNumberExists(voucherNumber);
    return await this.refuelRepository.getByVoucherNumber(voucherNumber);
  }

  async getByDate(date: string) {
    await this.refuelValidator.validateDate(date);
    return await this.refuelRepository.getByDate(date);
  }

  async getRecentRecords(limit = 20) {
    return await this.refuelRepository.getRecentRecords(limit);
  }

  async getTodayRecords() {
    const today = getBusinessDateOnly();
    return await this.refuelRepository.getByDate(today);
  }

  /** "Fuel N°6 — 55 L". */
  private expenseInput(vehicleName: string, row: { liters: unknown; totalCost: unknown; datetime: string; station: string | null; voucherNumber: string | null; mileageAtRefuel: unknown }) {
    const notes = [
      row.voucherNumber ? this.ft('expense.voucherNote', { voucher: row.voucherNumber }) : null,
      row.mileageAtRefuel != null ? this.ft('expense.mileageNote', { mileage: Number(row.mileageAtRefuel) }) : null,
    ].filter(Boolean).join(' · ');
    return {
      title: this.ft('expense.fuelTitle', { vehicle: vehicleName, liters: Number(row.liters) }),
      amount: Number(row.totalCost ?? 0),
      expenseDate: row.datetime.slice(0, 10),
      vendor: row.station ?? null,
      notes: notes || null,
    };
  }

  /** The price of the fill-up from whichever of the two was given. */
  private prices(liters: number, totalCost: number | null | undefined, costPerLiter: number | null | undefined) {
    const total = totalCost ?? (costPerLiter != null ? Math.round(costPerLiter * liters * 100) / 100 : null);
    const perLiter = costPerLiter ?? (total != null && liters > 0 ? Math.round((total / liters) * 100) / 100 : null);
    return { totalCost: total == null ? null : total.toFixed(2), costPerLiter: perLiter == null ? null : perLiter.toFixed(2) };
  }

  @Transaction()
  async create(data: CreateRefuelDto, actor?: FleetActor) {
    const vehicle = await this.refuelValidator.checkVehicleExists(data.vehicleId);
    if (data.driverId) await this.refuelValidator.checkDriverExists(data.driverId);
    const datetime = atNoon(data.datetime);
    await this.refuelValidator.validate({ ...data, datetime });

    const row = {
      vehicleId: data.vehicleId,
      driverId: data.driverId || null,
      datetime,
      liters: data.liters.toFixed(2),
      ...this.prices(data.liters, data.totalCost, data.costPerLiter),
      fuelLevelAfter: String(data.fuelLevelAfter ?? 100),
      voucherNumber: data.voucherNumber?.trim() || null,
      mileageAtRefuel: data.mileageAtRefuel == null ? null : String(data.mileageAtRefuel),
      station: data.station?.trim() || null,
      notes: data.notes?.trim() || null,
      expenseId: null as string | null,
    };
    // A priced fill-up goes to the expenses unless the request says otherwise.
    if (data.addToExpenses ?? this.expenseLink.addsByDefault(actor, row.totalCost)) {
      this.refuelValidator.ensurePriced(row.totalCost);
      row.expenseId = await this.expenseLink.create(this.expenseInput(vehicle.name, row), actor);
    }

    const created = await this.refuelRepository.create(row);
    if (data.mileageAtRefuel != null) await this.vehicleRepository.raiseMileage(data.vehicleId, data.mileageAtRefuel);
    return await this.refuelRepository.getById(created.id);
  }

  @Transaction()
  async update(id: string, data: UpdateRefuelDto, actor?: FleetActor) {
    const existing = await this.refuelValidator.checkRowExists(id);
    const vehicleId = data.vehicleId ?? existing.vehicleId;
    const vehicle = await this.refuelValidator.checkVehicleExists(vehicleId);
    if (data.driverId) await this.refuelValidator.checkDriverExists(data.driverId);
    const datetime = data.datetime !== undefined ? atNoon(data.datetime) : undefined;
    await this.refuelValidator.validate({ ...data, ...(datetime && { datetime }) }, id);

    const patch: Record<string, unknown> = {};
    if (data.vehicleId !== undefined) patch.vehicleId = data.vehicleId;
    if (data.driverId !== undefined) patch.driverId = data.driverId || null;
    if (datetime !== undefined) patch.datetime = datetime;
    if (data.voucherNumber !== undefined) patch.voucherNumber = data.voucherNumber?.trim() || null;
    if (data.mileageAtRefuel !== undefined) patch.mileageAtRefuel = data.mileageAtRefuel == null ? null : String(data.mileageAtRefuel);
    if (data.station !== undefined) patch.station = data.station?.trim() || null;
    if (data.notes !== undefined) patch.notes = data.notes?.trim() || null;
    if (data.fuelLevelAfter !== undefined) patch.fuelLevelAfter = data.fuelLevelAfter == null ? null : String(data.fuelLevelAfter);
    if (data.liters !== undefined || data.totalCost !== undefined || data.costPerLiter !== undefined) {
      const liters = data.liters ?? Number(existing.liters);
      patch.liters = liters.toFixed(2);
      // A changed quantity with only one of the two prices sent keeps that
      // one and recomputes the other.
      const sentTotal = data.totalCost !== undefined ? data.totalCost : undefined;
      const sentPerLiter = data.costPerLiter !== undefined ? data.costPerLiter : undefined;
      Object.assign(patch, this.prices(
        liters,
        sentTotal !== undefined ? sentTotal : (sentPerLiter !== undefined ? null : numberOrNull(existing.totalCost)),
        sentPerLiter !== undefined ? sentPerLiter : (sentTotal !== undefined ? null : numberOrNull(existing.costPerLiter)),
      ));
    }

    const merged = { ...existing, ...patch } as typeof existing;
    const wantsExpense = data.addToExpenses ?? !!existing.expenseId;
    const input = this.expenseInput(vehicle.name, merged);
    if (wantsExpense && !existing.expenseId) {
      this.refuelValidator.ensurePriced(merged.totalCost);
      patch.expenseId = await this.expenseLink.create(input, actor);
    } else if (!wantsExpense && existing.expenseId) {
      await this.expenseLink.release(existing.expenseId, actor, true);
      patch.expenseId = null;
    } else if (existing.expenseId && (
      Number(merged.totalCost ?? 0) !== Number(existing.totalCost ?? 0)
      || merged.datetime.slice(0, 10) !== existing.datetime.slice(0, 10)
      || (merged.station ?? null) !== (existing.station ?? null)
    )) {
      this.refuelValidator.ensurePriced(merged.totalCost);
      await this.expenseLink.sync(existing.expenseId, input, actor);
    }

    if (Object.keys(patch).length) await this.refuelRepository.update(id, patch);
    const mileage = numberOrNull(merged.mileageAtRefuel);
    if (mileage != null) await this.vehicleRepository.raiseMileage(vehicleId, mileage);
    return await this.refuelRepository.getById(id);
  }

  @Transaction()
  async delete(id: string, actor?: FleetActor) {
    const existing = await this.refuelValidator.checkRowExists(id);
    if (existing.expenseId) await this.expenseLink.release(existing.expenseId, actor, false);
    const deleted = await this.refuelRepository.delete(id);
    await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return deleted;
  }

  // ========== RECEIPT ==========

  async attachReceipt(id: string, upload: File | null) {
    const existing = await this.refuelValidator.checkRowExists(id);
    const fileName = await this.receipts.store(upload);
    await this.refuelRepository.update(id, { receiptFile: fileName });
    if (existing.receiptFile && existing.receiptFile !== fileName) await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return await this.refuelRepository.getById(id);
  }

  async removeReceipt(id: string) {
    const existing = await this.refuelValidator.checkRowExists(id);
    await this.refuelRepository.update(id, { receiptFile: null });
    await this.receipts.releaseIfUnreferenced(existing.receiptFile);
    return await this.refuelRepository.getById(id);
  }

  async readReceipt(id: string) {
    const existing = await this.refuelValidator.checkRowExists(id);
    return await this.receipts.read(existing.receiptFile);
  }

  async deleteAll() {
    return await this.refuelRepository.deleteAll();
  }

  async clearForSeedReset() {
    return await this.refuelRepository.clearForSeedReset();
  }

  async seedDemoRefuels(refuelsData: CreateRefuelDto[]) {
    const createdRefuels = [];

    for (const refuelData of refuelsData) {
      try {
        const refuel = await this.create({ ...refuelData, addToExpenses: false });
        createdRefuels.push(refuel);
      } catch {
        continue;
      }
    }

    return createdRefuels;
  }

  // ========== ANALYTICS METHODS ==========//

  async getFuelConsumptionAnalytics() {
    return await this.refuelRepository.getFuelConsumptionAnalytics();
  }

  async getFuelEfficiencyReport() {
    return await this.refuelRepository.getFuelEfficiencyReport();
  }

  async getFuelCostAnalysis() {
    return await this.refuelRepository.getFuelCostAnalysis();
  }

  async getFuelSummary() {
    return await this.refuelRepository.getFuelSummary();
  }

  async getVehicleFuelEfficiency(vehicleId: string) {
    return await this.refuelRepository.getVehicleFuelEfficiency(vehicleId);
  }

  async getVehicleFuelCosts(vehicleId: string) {
    return await this.refuelRepository.getVehicleFuelCosts(vehicleId);
  }

  async getMonthlyFuelTrends() {
    return await this.refuelRepository.getMonthlyFuelTrends();
  }

  async calculateFuelEfficiency(vehicleId: string, startDate: string, endDate: string) {
    await this.refuelValidator.validateDateRange(startDate, endDate);
    return await this.refuelRepository.calculateFuelEfficiency(vehicleId, startDate, endDate);
  }

  async predictFuelNeeds(vehicleId: string, days = 30) {
    if (days < 1 || days > 365) {
      throw new Error('Prediction period must be between 1 and 365 days');
    }
    return await this.refuelRepository.predictFuelNeeds(vehicleId, days);
  }

  async generateFuelReport(startDate: string, endDate: string) {
    await this.refuelValidator.validateDateRange(startDate, endDate);

    const [
      consumption,
      costs,
      efficiency,
      trends
    ] = await Promise.all([
      this.refuelRepository.getFuelConsumptionByPeriod(startDate, endDate),
      this.refuelRepository.getFuelCostsByPeriod(startDate, endDate),
      this.refuelRepository.getFuelEfficiencyByPeriod(startDate, endDate),
      this.refuelRepository.getFuelTrendsByPeriod(startDate, endDate)
    ]);

    return {
      period: { startDate, endDate },
      consumption,
      costs,
      efficiency,
      trends,
      generatedAt: new Date().toISOString()
    };
  }

  async getDriverRefuelStats(driverId: string) {
    return await this.refuelRepository.getDriverRefuelStats(driverId);
  }
}
