import { Service, Events, EventService, Transaction } from '../../../najm';
import { InstallmentRepository } from './InstallmentRepository';
import { InstallmentValidator } from './InstallmentValidator';
import { SettingsRepository } from '../../settings/SettingsRepository';
import {
  getAcademicYearRange,
  getScheduleConfig,
  buildInstallments,
  parseDateOnly,
  resolveAcademicPeriodStart,
  toCents,
} from '../utils';
import type { CreateInstallmentDto, UpdateInstallmentDto } from './InstallmentDto';
import { getBusinessDate, getOverdueCutoffDateOnly } from '../../../shared/businessDate';
import { FinancialAuditService } from '../auditLog/FinancialAuditService';

@Service()
export class InstallmentService {
  @Events() private events!: EventService;

  constructor(
    private installmentRepository: InstallmentRepository,
    private installmentValidator: InstallmentValidator,
    private settingsRepository: SettingsRepository,
    private auditService: FinancialAuditService,
  ) { }

  async getAll() {
    return this.installmentRepository.getAll();
  }

  async lockFeeSchedule(feeId: string) {
    await this.installmentRepository.lockFeeSchedules([feeId]);
  }

  async getById(id: string) {
    await this.installmentValidator.checkExists(id);
    return this.installmentRepository.getById(id);
  }

  async getByFeeId(feeId: string) {
    await this.installmentValidator.validateFeeExists(feeId);
    return this.installmentRepository.getByFeeId(feeId);
  }

  async getOverdue() {
    return this.installmentRepository.getOverdue();
  }

  async getPending() {
    return this.installmentRepository.getPending();
  }

  async getPaid() {
    return this.installmentRepository.getPaid();
  }

  async getAllocatedTotal(id: string) {
    await this.installmentValidator.checkExists(id);
    return await this.installmentRepository.getAllocatedTotal(id);
  }

  async create(data: CreateInstallmentDto) {
    this.installmentValidator.ensurePaymentStateUntouched(data);
    await this.installmentValidator.validate(data);
    // FIX: SEC-010 — the fee owns its amount and generated schedule.
    return this.installmentValidator.ensureManagedSchedule();
  }

  @Transaction()
  async update(id: string, data: UpdateInstallmentDto, actorId?: string) {
    this.installmentValidator.ensurePaymentStateUntouched(data);
    const existing = await this.installmentValidator.checkExists(id);
    await this.lockFeeSchedule(existing.feeId);
    await this.installmentValidator.validate(data, id);
    const locked = await this.installmentValidator.checkExists(id);
    this.installmentValidator.ensureAmountUnchanged(data.amount, locked.amount);
    await this.installmentValidator.ensureCanEdit(id);
    const updated = await this.installmentRepository.update(id, data);
    await this.auditService.record({ entityType: 'fee_installment', entityId: id,
      action: 'installment.updated', actorId, before: locked, after: updated,
      metadata: { changedFields: Object.keys(data) } });
    this.events.emit('installment.updated', updated);
    return updated;
  }

  async delete(id: string) {
    await this.installmentValidator.checkExists(id);
    await this.installmentValidator.ensureCanDelete(id);
    return this.installmentValidator.ensureManagedSchedule();
  }

  async deleteAll() {
    const result = await this.installmentRepository.deleteAll();
    this.events.emit('installments.deleted', result);
    return result;
  }

  async cancelFutureUnpaidByFeeId(feeId: string, effectiveDate: string) {
    await this.installmentValidator.validateSourceFeeExists(feeId);
    const cancelled = await this.installmentRepository.cancelFutureUnpaidByFeeId(feeId, effectiveDate);
    this.events.emit('installments.cancelled', { feeId, effectiveDate, count: cancelled.length });
    return cancelled;
  }

  async resumeCancelledByFeeId(feeId: string, effectiveDate: string) {
    await this.installmentValidator.validateSourceFeeExists(feeId);
    const resumed = await this.installmentRepository.resumeCancelledByFeeId(feeId, effectiveDate);
    this.events.emit('installments.resumed', { feeId, effectiveDate, count: resumed.length });
    return resumed;
  }

  async generateInstallments(fee) {
    const { id: feeId, schedule, netAmount, effectiveDate, createdAt } = fee;
    await this.lockFeeSchedule(feeId);
    await this.installmentRepository.deleteByFeeId(feeId);
    if (schedule === 'occasional') return [];
    const settings = await this.settingsRepository.getAdminSettings();

    // Prefer effectiveDate (enrollment date) over createdAt so mid-year and
    // back-dated enrollments generate the correct installment start month.
    const referenceDate = effectiveDate
      ? parseDateOnly(effectiveDate)
      : createdAt
        ? new Date(createdAt)
        : getBusinessDate();

    const { start: academicStart, end } = getAcademicYearRange(
      settings.startMonth || 'september',
      settings.endMonth || 'june',
      fee.academicYear,
      referenceDate,
    );

    const start = resolveAcademicPeriodStart(academicStart, end, referenceDate);

    const config = getScheduleConfig(schedule || 'oneTime', start, end);
    const netAmountValue = Math.max(0, Number(netAmount) || 0);

    const installments = buildInstallments({
      feeId,
      netAmount: netAmountValue,
      ...config,
      start,
    });

    await this.installmentRepository.createBulk(installments);

    this.events.emit('installments.generated', { feeId, count: installments.length });
    return installments;
  }

  /** Called by FeeService inside its transaction and fee schedule lock. */
  async appendOccasionalCharge(feeId: string, data: { requestId: string; date: string; amount: number }) {
    const installments = await this.installmentRepository.getByFeeId(feeId);
    const id = `occ_${feeId}_${data.requestId}`;
    const existing = installments.find(item => item.id === id);
    if (existing) {
      this.installmentValidator.ensureOccasionalReplay(existing, data.date, data.amount);
      return { installment: existing, created: false, installments };
    }
    const installment = await this.installmentRepository.create({
      id, feeId, number: Math.max(0, ...installments.map(item => item.number)) + 1,
      dueDate: data.date, amount: data.amount.toFixed(2), paidAmount: '0.00',
      status: data.date < getOverdueCutoffDateOnly() ? 'overdue' : 'pending',
    });
    return { installment, created: true, installments: [...installments, installment] };
  }

  async getInstallmentStats() {
    const all = await this.installmentRepository.getAll();
    const cutoff = getOverdueCutoffDateOnly();

    const active = all.filter(i => i.status !== 'cancelled');
    // Late from the due date plus the grace days, whatever status was stored.
    const unpaid = (i) => i.status === 'pending' || i.status === 'overdue';
    const overdue = active.filter(i => unpaid(i) && i.dueDate < cutoff);
    const pending = active.filter(i => unpaid(i) && i.dueDate >= cutoff);
    const paid = active.filter(i => i.status === 'paid');
    const partiallyPaid = active.filter(i => i.status === 'partiallyPaid');

    const totalAmount = active.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    const paidAmount = paid.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    const overdueAmount = overdue.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    const pendingAmount = pending.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    const partiallyPaidAmount = partiallyPaid.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);

    return {
      total: active.length,
      overdue: overdue.length,
      pending: pending.length,
      paid: paid.length,
      partiallyPaid: partiallyPaid.length,
      totalAmount,
      paidAmount,
      overdueAmount,
      pendingAmount,
      partiallyPaidAmount,
      collectionRate: totalAmount > 0 ? (paidAmount / totalAmount) * 100 : 0
    };
  }

  /** Called by FeeService inside its transaction and fee schedule lock; `recalculate` follows. */
  async setAmount(id: string, amount: string) {
    return this.installmentRepository.updateAllYears(id, { amount });
  }

  async recalculate(id) {
    if (!id) return;
    const installment = await this.installmentRepository.getByIdAllYears(id);
    if (!installment) return;
    if (installment.status === 'cancelled') return;
    const totalAllocated = await this.installmentRepository.getAllocatedTotal(id);
    const amount = Number(installment.amount) || 0;
    let status = installment.status;

    if (toCents(totalAllocated) >= toCents(amount)) {
      status = 'paid';
    }
    else if (totalAllocated > 0) {
      status = 'partiallyPaid';
    }
    else {
      status = installment.dueDate < getOverdueCutoffDateOnly() ? 'overdue' : 'pending';
    }

    await this.installmentRepository.updateAllYears(id, {
      paidAmount: String(totalAllocated),
      status,
    });
  }

  async recalculateByFeeId(feeId) {
    if (!feeId) return;

    await this.installmentValidator.validateSourceFeeExists(feeId);
    const installments = await this.installmentRepository.getByFeeIdAllYears(feeId);

    const results = [];
    for (const installment of installments) {
      await this.recalculate(installment.id);
      results.push(installment.id);
    }
    return results;
  }

}
