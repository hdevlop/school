import { Service, Transaction, Events, EventService } from '../../../najm';
import { FeeValidator } from './FeeValidator';
import { getBusinessDate, isEmpty, pickProps } from '../../../shared';
import { FeeRepository } from './FeeRepository';
import {
  amountToString,
  calculateFeeAmounts,
  calculateFeeStatus,
  calculateRemainingMonthsInYear,
  getFeeDiscountPerPeriod,
  formatDateOnly,
  resolveFeeEffectiveDate,
  type FeeEffectiveDateError,
  toCents,
  fromCents,
} from '../utils';
import { InstallmentService } from '../installments/InstallmentService';
import { REGISTRATION_WAIVER_PAID_MONTHS, registrationWaiverCents } from './registrationWaiver';
import { SettingsRepository } from '../../settings/SettingsRepository';
import { ClassRepository } from '../../classes/ClassRepository';
import { StudentRepository } from '../../students/StudentRepository';
import { StudentEnrollmentRepository } from '../../studentEnrollments/StudentEnrollmentRepository';
import { AcademicYearValidator, type ResolvedAcademicYear } from '../../academicYears/AcademicYearValidator';
import { FinancialAuditService } from '../auditLog/FinancialAuditService';
import { Year } from '../../academicYears/requestYear';
import type { AddOccasionalChargeDto, CreateFeeDto, UpdateFeeDto, ClassBulkFeeDto, ListFeesQueryDto } from './FeeDto';
import type { FeePaymentDateFilters } from '@sms/contracts';

const FEE_UPDATE_KEYS = [
  'studentId', 'schedule', 'academicYear', 'effectiveDate', 'baseAmount',
  'discountAmount', 'discountReason', 'notes'
];

const FEE_CREATE_KEYS = [
  'studentId', 'feeTypeId', 'schedule', 'academicYear', 'effectiveDate',
  'baseAmount', 'grossAmount', 'netAmount', 'paidAmount',
  'discountAmount', 'discountReason', 'notes', 'assignedBy'
];

@Service()
export class FeeService {
  @Events() private events!: EventService;
  @Year() private readonly year!: ResolvedAcademicYear;

  constructor(
    private feeRepository: FeeRepository,
    private feeValidator: FeeValidator,
    private installmentService: InstallmentService,
    private settingsRepository: SettingsRepository,
    private classRepository: ClassRepository,
    private studentRepository: StudentRepository,
    private auditService: FinancialAuditService,
    private enrollments: StudentEnrollmentRepository,
    private academicYears: AcademicYearValidator,
  ) { }

  /** Why a billing date was refused, in the request's language. */
  effectiveDateMessage(error: FeeEffectiveDateError): string {
    return this.feeValidator.effectiveDateMessage(error);
  }

  async getAll(filters: ListFeesQueryDto = {}) {
    return this.feeRepository.getAll(undefined, filters.schedule, filters);
  }

  async getSummary(filters: FeePaymentDateFilters = {}) {
    return this.feeRepository.getSummary(filters);
  }

  /**
   * Students owing fees of any school year, whichever year is viewed: the
   * explicit all-year read behind the fees table's outstanding scope. Each
   * row sums every year's fees, so it never mixes into one year's totals.
   */
  async getOutstanding() {
    const rows = await this.feeRepository.getAllYears();
    return rows.filter((row) => Number(row.totalDue ?? 0) > 0);
  }

  /** Every year's fees, one row per student: an explicit all-year read for trusted callers. */
  async getAllYears() {
    return this.feeRepository.getAllYears();
  }

  async getOverdue() {
    return this.feeRepository.getOverdue();
  }

  async getOverdueSummary() {
    return this.feeRepository.getOverdueSummary();
  }

  async getOverdueByStudent(studentId: string) {
    return this.feeRepository.getOverdueByStudent(studentId);
  }

  // A fee belongs to the year it charges; outside the selected year it is
  // not found, so a detail never shows under another year's heading.
  async getById(id: string) {
    return this.feeValidator.checkExists(id);
  }

  async getByStudent(studentId: string) {
    return this.feeRepository.getByStudent(studentId);
  }

  /** One student's fees of every year: an explicit all-year read (cross-year debt, seeding). */
  async getByStudentAllYears(studentId: string) {
    return this.feeRepository.getByStudentAllYears(studentId);
  }

  private async requireWritableYear(label: string, role?: string) {
    const year = role
      ? await this.academicYears.resolve(label, role)
      : await this.academicYears.requireLabel(label);
    // Explicit administrative preparation (such as rollover) calls this
    // service without a request role; ordinary fee screens cannot charge drafts.
    this.feeValidator.ensureWritableYear(year, role);
    return year;
  }

  @Transaction()
  // A fee that names no year of its own is charged to the selected year.
  async create(data: CreateFeeDto, assignedBy?: string, role?: string) {
    if (role) this.feeValidator.ensureSelectedFeeYear(data.academicYear, this.year.label);
    const academicYear = data.academicYear || this.year.label;
    await this.feeValidator.validate(data, null, academicYear);

    const [feeType, student, settings] = await Promise.all([
      this.feeValidator.validateFeeTypeExists(data.feeTypeId, true),
      this.studentRepository.getById(data.studentId),
      this.settingsRepository.getAdminSettings(),
    ]);

    this.feeValidator.ensureStudentRecord(student);

    const startMonth = settings?.startMonth || 'september';
    const endMonth = settings?.endMonth || 'june';
    await this.requireWritableYear(academicYear, role);

    this.feeValidator.ensureEnrollmentDate(student.enrollmentDate);

    let resolvedEffectiveDate: string;
    try {
      resolvedEffectiveDate = resolveFeeEffectiveDate({
        requestedDate: data.effectiveDate ?? null,
        enrollmentDate: student.enrollmentDate,
        startMonth,
        endMonth,
        academicYear,
      });
    } catch (error) {
      this.feeValidator.mapEffectiveDateError(error);
    }

    const calculationContext = {
      academicYear,
      startMonth,
      endMonth,
      effectiveDate: resolvedEffectiveDate,
    };

    const baseAmount = data.baseAmount !== undefined ? data.baseAmount : feeType.amount;

    const schedule = data.schedule === 'occasional' ? 'occasional' : feeType.paymentType === 'oneTime' ? 'oneTime' : data.schedule;
    this.feeValidator.ensureOccasionalDiscount(schedule, data.discountAmount);
    this.feeValidator.ensureDiscountWithinAmount(baseAmount, data.discountAmount);
    const { grossAmount, netAmount, totalDiscount } = calculateFeeAmounts(
      feeType.paymentType,
      baseAmount,
      schedule,
      data.discountAmount,
      calculationContext,
    );

    const feeDetails: Record<string, any> = {
      studentId: data.studentId,
      feeTypeId: data.feeTypeId,
      schedule,
      academicYear,
      effectiveDate: resolvedEffectiveDate,
      baseAmount,
      grossAmount,
      netAmount,
      paidAmount: amountToString(0),
      discountAmount: totalDiscount,
      discountReason: data.discountReason,
      status: 'pending',
      notes: data.notes,
      // FIX: SEC-002 — never take the acting account from request data.
      assignedBy: assignedBy ?? null,
    };

    const created = await this.feeRepository.create(pickProps(feeDetails, FEE_CREATE_KEYS));
    await this.installmentService.generateInstallments({
      ...created,
      effectiveDate: resolvedEffectiveDate,
    });

    const recalculated = await this.recalculate(created.id);
    await this.auditService.record({
      entityType: 'fee',
      entityId: recalculated.id,
      action: 'fee.created',
      actorId: assignedBy ?? null,
      before: null,
      after: recalculated,
      metadata: { effectiveDate: resolvedEffectiveDate },
    });
    // A registration fee charged after the year's tuition is paid is waived at once.
    const waived = await this.applyRegistrationWaivers(created.studentId, assignedBy);
    return waived.find(fee => fee?.id === created.id) ?? recalculated;
  }

  async createBulk(fees: CreateFeeDto[], assignedBy?: string, role?: string) {
    if (role) this.feeValidator.ensureSelectedFeeYears(fees, this.year.label);
    for (const label of new Set(fees.map((fee) => fee.academicYear || this.year.label))) {
      await this.requireWritableYear(label, role);
    }
    const createdFees = [];
    for (const feeData of fees) {
      try {
        const fee = await this.create(feeData, assignedBy, role);
        createdFees.push(fee);
      } catch (error: any) {
        if (error?.status === 409) continue;
        throw error;
      }
    }
    return createdFees;
  }

  // Charges the students on the class's dated roster in the fee's year: the
  // year the fee names, else the request's. The roster date is the fee's
  // effective date, or today when the year holds today.
  async createClassBulk(data: ClassBulkFeeDto, assignedBy?: string, role?: string) {
    if (role) this.feeValidator.ensureSelectedFeeYear(data.academicYear, this.year.label);
    const year = await this.requireWritableYear(data.academicYear || this.year.label, role);
    const rosterDate = data.effectiveDate || formatDateOnly(getBusinessDate());
    this.feeValidator.ensureRosterDate(rosterDate, year, data.effectiveDate);
    const yearClasses = await this.classRepository.getByAcademicYear(year.label);
    this.feeValidator.ensureClassInYear(yearClasses, data.classId);
    if (data.sectionId) {
      const classSections = await this.classRepository.getClassSections(data.classId);
      this.feeValidator.ensureSectionInClass(classSections, data.sectionId);
    }
    const roster = await this.enrollments.listRosterAtDate(year.id, rosterDate);
    const matchingStudents = roster
      .filter((row) => row.classId === data.classId &&
        (!data.sectionId || row.sectionId === data.sectionId))
      .map((row) => ({ id: row.studentId, name: row.studentName }));
    const filteredStudents = [...new Map(matchingStudents.map((student) => [student.id, student])).values()];

    const results = {
      created: 0,
      skipped: 0,
      errors: [] as Array<{ studentId: string; studentName: string; error: string }>,
    };

    for (const student of filteredStudents) {
      try {
        await this.create({
          studentId: student.id,
          feeTypeId: data.feeTypeId,
          schedule: data.schedule,
          baseAmount: data.baseAmount,
          academicYear: year.label,
          effectiveDate: data.effectiveDate,
          discountAmount: data.discountAmount,
          discountReason: data.discountReason,
          notes: data.notes,
        }, assignedBy, role);
        results.created++;
      } catch (error: any) {
        if (error?.status === 409) {
          results.skipped++;
        } else {
          results.errors.push({
            studentId: student.id,
            studentName: student.name,
            error: error?.message || 'Unknown error',
          });
        }
      }
    }

    return results;
  }

  async processFees(student?, fees?: Omit<CreateFeeDto, 'studentId'>[], user?, yearEnrolledOn?: string, enrollmentYear?: string) {
    if (isEmpty(fees)) return;

    this.feeValidator.ensureEnrollmentFeeYear(fees, enrollmentYear);

    const studentId = student?.id;
    const assignedBy = user?.id;
    const studentEnrollmentDate = student?.enrollmentDate;

    const newFees = fees.map((fee) => ({
      ...fee,
      studentId,
      academicYear: enrollmentYear ?? fee.academicYear,
      effectiveDate: fee.effectiveDate ?? yearEnrolledOn ?? studentEnrollmentDate,
    }));

    const createdFees = await this.createBulk(newFees, assignedBy, user?.role);

    return createdFees.map((fee) => fee.id);
  }

  @Transaction()
  async update(id: string, data: UpdateFeeDto, actorId?: string, role?: string) {
    await this.feeValidator.validate(data, id);
    await this.installmentService.lockFeeSchedule(id);

    const existingFee = this.feeValidator.ensureRecalculationFee(await this.feeRepository.getById(id));
    this.feeValidator.ensureYearUnchanged(data.academicYear, existingFee.academicYear);
    await this.requireWritableYear(existingFee.academicYear, role);
    const feeData: Record<string, any> = pickProps(data, FEE_UPDATE_KEYS);

    const preservesOccasional = existingFee.schedule === 'occasional' && (data.schedule ?? existingFee.schedule) === 'occasional';
    if (preservesOccasional) {
      this.feeValidator.ensureOccasionalDiscount('occasional', data.discountAmount);
      this.feeValidator.ensureOccasionalHistoryUnchanged(existingFee, data);
      // The unit price applies to future meals; existing charges keep their amounts.
      for (const key of ['studentId', 'academicYear', 'effectiveDate', 'schedule', 'discountAmount']) delete feeData[key];
    }
    const needsRecalculation = !preservesOccasional && (
      data.baseAmount !== undefined ||
      data.schedule !== undefined ||
      data.discountAmount !== undefined ||
      data.academicYear !== undefined ||
      data.effectiveDate !== undefined ||
      data.studentId !== undefined);

    if (needsRecalculation) {
      this.feeValidator.ensureOccasionalConversionAllowed(existingFee);
      this.feeValidator.ensureScheduleEditable(Number(existingFee.paymentCount || 0));
      // The registration waiver is set aside while the fee is recalculated and
      // given again by the rule afterwards: the edit sees the fee as charged.
      const discountBeforeWaiver = fromCents(Math.max(0,
        toCents(existingFee.discountAmount || '0') - toCents(existingFee.registrationWaiver || '0')));

      const [feeType, student, settings] = await Promise.all([
        this.feeValidator.validateFeeTypeExists(existingFee.feeTypeId),
        this.studentRepository.getById(data.studentId ?? existingFee.studentId),
        this.settingsRepository.getAdminSettings(),
      ]);

      this.feeValidator.ensureStudentRecord(student);
      this.feeValidator.ensureEnrollmentDate(student.enrollmentDate);

      const startMonth = settings?.startMonth || 'september';
      const endMonth = settings?.endMonth || 'june';
      const academicYear = data.academicYear ?? existingFee.academicYear;

      let resolvedEffectiveDate: string;
      try {
        resolvedEffectiveDate = resolveFeeEffectiveDate({
          requestedDate: data.effectiveDate ?? existingFee.effectiveDate ?? null,
          enrollmentDate: student.enrollmentDate,
          startMonth,
          endMonth,
          academicYear,
        });
      } catch (error) {
        this.feeValidator.mapEffectiveDateError(error);
      }

      const requestedSchedule = data.schedule ?? existingFee.schedule;
      const schedule = requestedSchedule === 'occasional' ? 'occasional'
        : feeType.paymentType === 'oneTime' ? 'oneTime' : requestedSchedule;
      this.feeValidator.ensureOccasionalDiscount(schedule, data.discountAmount);
      const discountAmount = data.discountAmount !== undefined
        ? data.discountAmount
        : getFeeDiscountPerPeriod({ ...existingFee, discountAmount: discountBeforeWaiver, paymentType: feeType.paymentType }, {
          academicYear: existingFee.academicYear, startMonth, endMonth, effectiveDate: existingFee.effectiveDate,
        });

      const calculationContext = {
        academicYear,
        startMonth,
        endMonth,
        effectiveDate: resolvedEffectiveDate,
      };

      const baseAmount = data.baseAmount !== undefined
        ? data.baseAmount
        : (existingFee.baseAmount || feeType.amount);
      // A lowered amount alone clamps the stored discount (see calculateFeeAmounts);
      // a discount the request names must fit the amount.
      if (data.discountAmount !== undefined) {
        this.feeValidator.ensureDiscountWithinAmount(baseAmount, discountAmount);
      }

      const amounts = calculateFeeAmounts(
        feeType.paymentType,
        baseAmount,
        schedule,
        discountAmount,
        calculationContext,
      );
      const { grossAmount, monthsRemaining } = amounts;
      let { netAmount, totalDiscount } = amounts;
      const previousMonths = feeType.paymentType === 'recurring' && existingFee.schedule !== 'oneTime'
        ? calculateRemainingMonthsInYear({ academicYear: existingFee.academicYear,
          startMonth, endMonth, effectiveDate: existingFee.effectiveDate }) : 1;
      if (data.discountAmount === undefined && monthsRemaining === previousMonths) {
        // Preserve even an aggregate with a cent remainder on an unrelated edit.
        totalDiscount = Math.min(Number(discountBeforeWaiver), grossAmount);
        netAmount = Math.max(0, Math.round((grossAmount - totalDiscount) * 100) / 100);
      }

      feeData.studentId = student.id;
      feeData.schedule = schedule;
      feeData.academicYear = academicYear;
      feeData.baseAmount = Number(baseAmount);
      feeData.grossAmount = grossAmount;
      feeData.netAmount = netAmount;
      feeData.discountAmount = totalDiscount;
      feeData.registrationWaiver = '0.00';
      feeData.effectiveDate = resolvedEffectiveDate;
    } else if (data.effectiveDate !== undefined) {
      feeData.effectiveDate = data.effectiveDate;
    }

    const updatedFee = await this.feeRepository.update(id, feeData);

    if (needsRecalculation) {
      await this.installmentService.generateInstallments(updatedFee);
      const recalculated = await this.recalculate(id);
      const waived = await this.applyRegistrationWaivers(updatedFee.studentId, actorId);
      const recalculatedFee = waived.find(fee => fee?.id === id) ?? recalculated;
      await this.auditService.record({
        entityType: 'fee',
        entityId: id,
        action: 'fee.updated',
        actorId,
        before: existingFee,
        after: recalculatedFee,
        metadata: { changedFields: Object.keys(feeData) },
      });
      this.events.emit('fee.updated', recalculatedFee);
      return recalculatedFee;
    }

    await this.auditService.record({
      entityType: 'fee',
      entityId: id,
      action: 'fee.updated',
      actorId,
      before: existingFee,
      after: updatedFee,
      metadata: { changedFields: Object.keys(feeData) },
    });
    this.events.emit('fee.updated', updatedFee);
    return updatedFee;
  }

  @Transaction()
  async addOccasionalCharge(id: string, data: AddOccasionalChargeDto, actorId: string, role?: string) {
    await this.feeValidator.checkExists(id);
    await this.installmentService.lockFeeSchedule(id);
    const fee = await this.feeValidator.checkExists(id);
    const year = await this.requireWritableYear(fee.academicYear, role);
    const enrollment = await this.enrollments.getByStudentAndYear(fee.studentId, year.id);
    this.feeValidator.ensureOccasionalCharge(fee, data.date, year, enrollment);
    await this.feeValidator.validateFeeTypeExists(fee.feeTypeId, true);
    const result = await this.installmentService.appendOccasionalCharge(id, data);
    if (!result.created) return result.installment;
    const total = result.installments.filter(item => item.status !== 'cancelled')
      .reduce((sum, item) => sum + toCents(item.amount), 0);
    await this.feeRepository.update(id, { grossAmount: fromCents(total), netAmount: fromCents(total), discountAmount: '0.00' });
    await this.recalculate(id);
    await this.auditService.record({ entityType: 'fee_installment', entityId: result.installment.id,
      action: 'installment.occasional_created', actorId, before: null, after: result.installment,
      metadata: { feeId: id, date: data.date, amount: data.amount } });
    return result.installment;
  }

  @Transaction()
  async delete(id: string, actorId?: string, role?: string) {
    const target = await this.feeValidator.checkExists(id);
    await this.requireWritableYear(target.academicYear, role);
    await this.installmentService.lockFeeSchedule(id);
    const existing = await this.feeValidator.checkExists(id);
    await this.feeValidator.ensureCanDelete(id); // FIX: SEC-009 — retain receipt applications.
    const deletedFee = await this.feeRepository.delete(id);
    await this.auditService.record({
      entityType: 'fee',
      entityId: id,
      action: 'fee.deleted',
      actorId,
      before: existing,
      after: null,
    });
    // Removing a tuition fee may take back the registration waiver.
    await this.applyRegistrationWaivers(existing.studentId, actorId);
    this.events.emit('fee.deleted', deletedFee);
    return deletedFee;
  }

  async clearForSeedReset() {
    return await this.feeRepository.deleteAll();
  }

  @Transaction()
  async deleteBulk(ids: string[], actorId?: string, role?: string) {
    if (role) {
      // Authorize the whole request before deleting any of its fees.
      const fees = await Promise.all(ids.map((id) => this.feeValidator.checkExists(id)));
      for (const label of new Set(fees.map((fee) => fee.academicYear))) {
        await this.requireWritableYear(label, role);
      }
    }
    const uniqueIds = [...new Set(ids)].sort();
    for (const id of uniqueIds) await this.installmentService.lockFeeSchedule(id);
    for (const id of uniqueIds) await this.feeValidator.ensureCanDelete(id);
    const results = [];
    for (const id of uniqueIds) results.push(await this.delete(id, actorId, role));
    return {
      deletedCount: results.length,
      deletedFees: results,
    };
  }

  async recalculate(id: string, role?: string) {
    if (!id) return;
    const existing = role
      ? await this.feeValidator.checkExists(id)
      : await this.feeRepository.getByIdAllYears(id);
    this.feeValidator.ensureRecalculationFee(existing);
    if (role) await this.requireWritableYear(existing.academicYear, role);
    const totalAllocated = await this.feeRepository.getAllocatedTotal(id);
    const fee = await this.feeRepository.getByIdAllYears(id);
    const netAmount = Number(fee.netAmount) || 0;
    const installments = (fee.installments || []) as Array<{ dueDate: string; status: string }>;

    const status = fee.schedule === 'occasional' && installments.length === 0
      ? 'pending' : calculateFeeStatus(netAmount, totalAllocated, installments);

    const updated = await this.feeRepository.updateAllYears(id, {
      paidAmount: amountToString(totalAllocated),
      status,
    });
    this.events.emit('fee.updated', updated);
    return updated;
  }

  async recalcFinancialsByStudent(studentId: string) {
    if (!studentId) return;
    const feeIds = await this.feeRepository.getFeeIdsByStudent(studentId);
    await Promise.all(
      feeIds.map(async (feeId) => {
        await this.installmentService.recalculateByFeeId(feeId);
        await this.recalculate(feeId);
      })
    );
    await this.applyRegistrationWaivers(studentId);
    return { studentId, feesRecalculated: feeIds.length };
  }

  /**
   * Brings each of the student's registration fees in line with the waiver
   * rule (registrationWaiver.ts): waives the unpaid rest once the year's paid
   * tuition months reach the threshold, and takes the waiver back when they no
   * longer do. Runs after the student's installments are recalculated; sets
   * absolute amounts, so running it twice changes nothing.
   */
  async applyRegistrationWaivers(studentId: string, actorId?: string) {
    if (!studentId) return [];
    const candidates = await this.feeRepository.getRegistrationWaiverStates(studentId);
    for (const { feeId } of candidates) await this.installmentService.lockFeeSchedule(feeId);
    const changed = [];
    // Read again under the locks: another payment may have changed them meanwhile.
    for (const state of candidates.length ? await this.feeRepository.getRegistrationWaiverStates(studentId) : []) {
      const waiverCents = toCents(state.registrationWaiver ?? '0');
      const installmentCents = toCents(state.installmentAmount);
      const targetCents = registrationWaiverCents({
        tuitionPaidMonths: state.tuitionPaidMonths,
        installmentCents,
        paidCents: toCents(state.installmentPaid ?? '0'),
        waiverCents,
      });
      const deltaCents = targetCents - waiverCents;
      if (deltaCents === 0) continue;

      const before = await this.feeRepository.getByIdAllYears(state.feeId);
      await this.feeRepository.updateAllYears(state.feeId, {
        registrationWaiver: fromCents(targetCents),
        discountAmount: fromCents(Math.max(0, toCents(state.discountAmount ?? '0') + deltaCents)),
        netAmount: fromCents(Math.max(0, toCents(state.netAmount) - deltaCents)),
      });
      await this.installmentService.setAmount(state.installmentId, fromCents(Math.max(0, installmentCents - deltaCents)));
      await this.installmentService.recalculate(state.installmentId);
      const after = await this.recalculate(state.feeId);
      await this.auditService.record({
        entityType: 'fee',
        entityId: state.feeId,
        action: targetCents > 0 ? 'fee.registrationWaived' : 'fee.registrationWaiverRemoved',
        actorId: actorId ?? null,
        before,
        after,
        metadata: {
          tuitionPaidMonths: state.tuitionPaidMonths,
          threshold: REGISTRATION_WAIVER_PAID_MONTHS,
          waiver: fromCents(targetCents),
        },
      });
      changed.push(after);
    }
    return changed;
  }

  @Transaction()
  async endTransportFee(studentId: string, feeTypeId: string, effectiveDate: string, actorId?: string) {
    const target = await this.feeRepository.getByStudentAndYear(studentId, this.year.label, feeTypeId);
    if (!target) return { fee: null, cancelledInstallments: 0 };
    await this.installmentService.lockFeeSchedule(target.id);
    const fee = this.feeValidator.ensureRecalculationFee(await this.feeRepository.getByIdAllYears(target.id));

    const cancelled = await this.installmentService.cancelFutureUnpaidByFeeId(fee.id, effectiveDate);
    if (cancelled.length === 0) {
      return { fee: await this.feeRepository.getByIdAllYears(fee.id), cancelledInstallments: 0 };
    }

    const cancelledAmount = cancelled.reduce(
      (sum, installment) => sum + Number(installment.amount || 0),
      0,
    );
    const paidAmount = Number(fee.paidAmount || 0);
    const netAmount = Math.max(paidAmount, Number(fee.netAmount || 0) - cancelledAmount);
    const grossAmount = Math.max(netAmount, Number(fee.grossAmount || 0) - cancelledAmount);

    await this.feeRepository.updateAllYears(fee.id, {
      netAmount,
      grossAmount,
      discountAmount: Math.max(0, grossAmount - netAmount),
      notes: [fee.notes, `Transport ended ${effectiveDate}`].filter(Boolean).join(' · '),
    });
    const recalculated = await this.recalculate(fee.id);
    await this.auditService.record({
      entityType: 'fee',
      entityId: fee.id,
      action: 'fee.transportEnded',
      actorId,
      before: fee,
      after: recalculated,
      metadata: { effectiveDate, cancelledInstallments: cancelled.length, cancelledAmount },
    });
    return { fee: recalculated, cancelledInstallments: cancelled.length };
  }

  @Transaction()
  async resumeTransportFee(studentId: string, feeTypeId: string, effectiveDate: string, actorId?: string) {
    const target = await this.feeRepository.getByStudentAndYear(studentId, this.year.label, feeTypeId);
    if (!target) return { fee: null, resumedInstallments: 0 };
    await this.installmentService.lockFeeSchedule(target.id);
    const fee = this.feeValidator.ensureRecalculationFee(await this.feeRepository.getByIdAllYears(target.id));

    const resumed = await this.installmentService.resumeCancelledByFeeId(fee.id, effectiveDate);
    if (resumed.length === 0) {
      return { fee: await this.feeRepository.getByIdAllYears(fee.id), resumedInstallments: 0 };
    }

    const resumedAmount = resumed.reduce(
      (sum, installment) => sum + Number(installment.amount || 0),
      0,
    );
    const before = await this.feeRepository.getByIdAllYears(fee.id);
    await this.feeRepository.updateAllYears(fee.id, {
      netAmount: Number(fee.netAmount || 0) + resumedAmount,
      grossAmount: Number(fee.grossAmount || 0) + resumedAmount,
      notes: [fee.notes, `Transport resumed ${effectiveDate}`].filter(Boolean).join(' · '),
    });
    const recalculated = await this.recalculate(fee.id);
    await this.auditService.record({
      entityType: 'fee',
      entityId: fee.id,
      action: 'fee.transportResumed',
      actorId,
      before,
      after: recalculated,
      metadata: { effectiveDate, resumedInstallments: resumed.length, resumedAmount },
    });
    return { fee: recalculated, resumedInstallments: resumed.length };
  }
}
