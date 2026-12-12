import { Repository } from '../../../najm';
import { eq, desc, and, gte, lte, inArray, isNotNull, isNull, ne, notInArray, or, sql, sum, type SQL } from 'drizzle-orm';
import { fees, feeInstallments, feeTypes, paymentAllocations, payments, students, classes, sections, users, parents, studentParents, studentEnrollments, studentEnrollmentPlacements } from '../../../database/schema';
import { DB } from '../../../database/db';
import { alias } from 'drizzle-orm/pg-core';
import { getBusinessDate, getOverdueCutoffDateOnly, jsonAgg } from '../../../shared';
import { formatDateOnly } from '../utils/dateOnly';
import { mergeFeeMonthBalances } from './feeMonthBalances';
import { TUITION_MONTHS_PER_INSTALLMENT } from './registrationWaiver';
import { Year } from '../../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../../academicYears/AcademicYearValidator';
import type { ListFeesQueryDto } from './FeeDto';
import type { FeeSummary, FeePaymentDateFilters, FeePaymentReport } from '@sms/contracts';
import {
  getAvgPaymentAmount,
  getCompletedPaymentCount,
  getFeeBaseFields,
  getFeeComputedFields,
  getFeeRelations,
  getLastPaymentDate,
  getMaxCreatedAt,
  getNetAmountSum,
  getPaidInstallments,
  getPaymentCount,
  getStatusCount,
  getTotalDiscountSum,
  getTotalDue,
  getTotalDueSum,
  getTotalFeesCount,
  getTotalInstallments,
  getTotalOverdueAmount,
  getTotalPaidSum,
  getTotalUnpaidAmount
} from './FeeUtils';

// A student who left during the year is billed only up to leaving, so having
// paid that much is not having paid the year's tuition.
const LEFT_DURING_YEAR = ['withdrawn', 'transferred'] as const;

@Repository()
export class FeeRepository {
  @Year() private readonly year!: ResolvedAcademicYear;
  declare db: DB;

  private inSelectedYear() {
    return eq(fees.academicYear, this.year.label);
  }

  // ============================================
  // Shared Field Builders
  // ============================================


  // ============================================
  // Query Builders
  // ============================================

  private buildFeeQuery() {
    const assignerUser = alias(users, 'assigner_user');

    return this.db
      .select({
        ...getFeeBaseFields(),
        totalDue: getTotalDue().as('total_due'),
        totalInstallments: getTotalInstallments().as('total_installments'),
        paidInstallments: getPaidInstallments().as('paid_installments'),
        paymentCount: getPaymentCount().as('payment_count'),

        student: {
          id: students.id,
          name: students.name,
          studentCode: students.studentCode,
          image: sql<string>`coalesce(${users.image}, ${students.image})`,
        },
        feeType: {
          id: feeTypes.id,
          name: feeTypes.name,
          labels: feeTypes.labels,
          image: feeTypes.image,
          category: feeTypes.category,
          description: feeTypes.description,
          amount: feeTypes.amount,
        },
        class: {
          id: classes.id,
          name: classes.name,
        },
        section: {
          id: sections.id,
          name: sections.name,
        },
        assigner: {
          id: assignerUser.id,
          email: assignerUser.email,
          image: assignerUser.image,
        },
        ...getFeeRelations(),
      })
      .from(fees)
      .leftJoin(students, eq(fees.studentId, students.id))
      .leftJoin(users, eq(students.userId, users.id))
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .leftJoin(classes, eq(students.classId, classes.id))
      .leftJoin(sections, eq(students.sectionId, sections.id))
      .leftJoin(assignerUser, eq(fees.assignedBy, assignerUser.id));
  }

  // ============================================
  // Public Methods
  // ============================================

  /** Aggregate once for the year instead of loading every student's fee roster. */
  async getSummary(filters: FeePaymentDateFilters = {}): Promise<FeeSummary> {
    const today = formatDateOnly(getBusinessDate());
    const allocations = this.db.$with('fee_summary_allocations').as(this.db.select({
      installmentId: paymentAllocations.installmentId,
      amount: paymentAllocations.amount,
      paymentMethod: payments.paymentMethod,
      paymentDate: payments.paymentDate,
    }).from(paymentAllocations)
      .innerJoin(fees, eq(paymentAllocations.feeId, fees.id))
      .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id))
      .where(and(
        this.inSelectedYear(),
        eq(payments.status, 'completed'),
        sql`coalesce(${payments.settledDate}, ${payments.paymentDate}) <= ${today}`,
      )));

    const collectedByMethod = (...methods: (typeof payments.$inferSelect.paymentMethod)[]) => sql<string>`
      coalesce(sum(${allocations.amount}::numeric)
        filter (where ${inArray(allocations.paymentMethod, methods)}), 0)::text
    `;
    const collected = this.db.$with('fee_summary_collected').as(this.db.select({
      collected: sql<string>`coalesce(sum(${allocations.amount}::numeric), 0)::text`.as('collected'),
      cash: collectedByMethod('cash').as('cash'),
      check: collectedByMethod('check').as('check'),
      bankTransfer: collectedByMethod('bankTransfer').as('bank_transfer'),
      bankDeposit: collectedByMethod('bankDeposit').as('bank_deposit'),
      tpe: collectedByMethod('creditCard', 'debitCard').as('tpe'),
    }).from(allocations).where(and(
      filters.dateFrom ? gte(allocations.paymentDate, filters.dateFrom) : undefined,
      filters.dateTo ? lte(allocations.paymentDate, filters.dateTo) : undefined,
    )));

    const paidInstallments = this.db.$with('fee_summary_paid_installments').as(this.db.select({
      installmentId: allocations.installmentId,
      paidAmount: sql<string>`sum(${allocations.amount}::numeric)`.as('summary_installment_paid'),
    }).from(allocations).groupBy(allocations.installmentId));
    const overdue = this.db.$with('fee_summary_overdue').as(this.db.select({
      overdue: sql<string>`coalesce(sum(greatest(${feeInstallments.amount}::numeric
        - coalesce(${paidInstallments.paidAmount}, 0), 0)), 0)::text`.as('overdue'),
    }).from(feeInstallments)
      .innerJoin(fees, eq(feeInstallments.feeId, fees.id))
      .leftJoin(paidInstallments, eq(paidInstallments.installmentId, feeInstallments.id))
      .where(and(
        this.inSelectedYear(),
        sql`${feeInstallments.dueDate} < ${getOverdueCutoffDateOnly()}`,
        sql`${feeInstallments.status} != 'cancelled'`,
      )));

    const [summary] = await this.db.with(allocations, collected, paidInstallments, overdue)
      .select({
        collected: collected.collected,
        cash: collected.cash,
        check: collected.check,
        bankTransfer: collected.bankTransfer,
        bankDeposit: collected.bankDeposit,
        tpe: collected.tpe,
        overdue: overdue.overdue,
      }).from(collected).crossJoin(overdue);
    return summary;
  }

  /** The payment report (see `FeePaymentReport`): the period's allocations to the year's fees, four ways. */
  async getPaymentReport(filters: FeePaymentDateFilters = {}): Promise<FeePaymentReport> {
    const today = formatDateOnly(getBusinessDate());
    // The same money as getSummary's `collected`.
    const collected = sql`(${payments.status} = 'completed' and coalesce(${payments.settledDate}, ${payments.paymentDate}) <= ${today})`;
    const inPeriod = and(
      this.inSelectedYear(),
      filters.dateFrom ? gte(payments.paymentDate, filters.dateFrom) : undefined,
      filters.dateTo ? lte(payments.paymentDate, filters.dateTo) : undefined,
    );
    const amount = sql<string>`sum(${paymentAllocations.amount}::numeric)::text`;
    const paymentCount = sql<number>`count(distinct ${payments.id})::int`;
    const allocations = <T extends Record<string, unknown>>(columns: T) => this.db.select(columns as any).from(paymentAllocations)
      .innerJoin(fees, eq(paymentAllocations.feeId, fees.id))
      .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id));
    // A completed payment that settles later is still awaited.
    const awaitedStatus = sql<string>`case when ${payments.status} = 'completed' then 'pending' else ${payments.status}::text end`;

    const [byMethod, byDay, byFeeType, notCollected] = await Promise.all([
      allocations({ method: payments.paymentMethod, payments: paymentCount, amount })
        .where(and(inPeriod, collected))
        .groupBy(payments.paymentMethod)
        .orderBy(sql`sum(${paymentAllocations.amount}::numeric) desc`),
      allocations({ date: payments.paymentDate, method: payments.paymentMethod, amount })
        .where(and(inPeriod, collected))
        .groupBy(payments.paymentDate, payments.paymentMethod)
        .orderBy(payments.paymentDate, payments.paymentMethod),
      allocations({ name: feeTypes.name, labels: feeTypes.labels, amount })
        .innerJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
        .where(and(inPeriod, collected))
        .groupBy(feeTypes.id, feeTypes.name, feeTypes.labels)
        .orderBy(sql`sum(${paymentAllocations.amount}::numeric) desc`, feeTypes.name),
      allocations({ status: awaitedStatus, payments: paymentCount, amount })
        .where(and(inPeriod, sql`not ${collected}`))
        .groupBy(awaitedStatus)
        .orderBy(awaitedStatus),
    ]);
    return { byMethod, byDay, byFeeType, notCollected } as unknown as FeePaymentReport;
  }

  // Every year's fees, one row per student with the student's current class.
  // An explicit all-year read: year-scoped lists use getAll.
  async getAllYears() {
    const result = await this.db
      .select({
        studentId: students.id,
        studentName: students.name,
        studentCode: students.studentCode,
        studentImage: sql<string>`coalesce(${users.image}, ${students.image})`,
        classId: classes.id,
        className: classes.name,
        sectionId: sections.id,
        sectionName: sections.name,
        totalFees: getTotalFeesCount().as('totalFees'),
        netAmount: getNetAmountSum().as('netAmount'),
        totalPaid: getTotalPaidSum().as('totalPaid'),
        totalDiscount: getTotalDiscountSum().as('totalDiscount'),
        totalDue: getTotalDueSum().as('totalDue'),
        paidCount: getStatusCount('paid').as('paidCount'),
        pendingCount: getStatusCount('pending').as('pendingCount'),
        partiallyPaidCount: getStatusCount('partiallyPaid').as('partiallyPaidCount'),
        overdueCount: getStatusCount('overdue').as('overdueCount'),
        fees: jsonAgg({
          id: fees.id,
          feeTypeName: feeTypes.name,
          academicYear: fees.academicYear,
        }).as('fees'),
      })
      .from(students)
      .leftJoin(users, eq(students.userId, users.id))
      .leftJoin(classes, eq(students.classId, classes.id))
      .leftJoin(sections, eq(students.sectionId, sections.id))
      .leftJoin(fees, eq(fees.studentId, students.id))
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .groupBy(students.id, students.name, students.studentCode, users.image, classes.id, classes.name, sections.id, sections.name)
      .orderBy(desc(getMaxCreatedAt()));

    return result.map(student => ({
      student: {
        id: student.studentId,
        name: student.studentName,
        studentCode: student.studentCode,
        image: student.studentImage,
      },
      class: {
        id: student.classId,
        name: student.className,
      },
      section: {
        id: student.sectionId,
        name: student.sectionName,
      },
      totalFees: student.totalFees,
      netAmount: student.netAmount,
      totalPaid: student.totalPaid,
      totalDiscount: student.totalDiscount,
      totalDue: student.totalDue,
      paidCount: student.paidCount,
      pendingCount: student.pendingCount,
      partiallyPaidCount: student.partiallyPaidCount,
      overdueCount: student.overdueCount,
      fees: student.fees || []
    }));
  }

  async getAll(studentId?: string, schedule?: ListFeesQueryDto['schedule'], roster: Omit<ListFeesQueryDto, 'schedule'> = {}) {
    const { id: academicYearId, label: academicYear } = this.year;
    const tuitionPaidInFull = roster.tuitionPayment === 'paidInFull';
    const today = formatDateOnly(getBusinessDate());
    // Pick one placement per enrollment before joining fees. Joining every
    // transfer would multiply each fee and inflate the financial aggregates.
    const lastPlacement = this.db.selectDistinctOn(
      [studentEnrollmentPlacements.enrollmentId], {
        enrollmentId: studentEnrollmentPlacements.enrollmentId,
        id: studentEnrollmentPlacements.id,
        classId: studentEnrollmentPlacements.classId,
        sectionId: studentEnrollmentPlacements.sectionId,
      },
    ).from(studentEnrollmentPlacements)
      .innerJoin(studentEnrollments, eq(studentEnrollmentPlacements.enrollmentId, studentEnrollments.id))
      .where(eq(studentEnrollments.academicYearId, academicYearId))
      .orderBy(
        studentEnrollmentPlacements.enrollmentId,
        desc(studentEnrollmentPlacements.validFrom),
        desc(studentEnrollmentPlacements.id),
      ).as('fee_year_last_placement');

    // Each fee's figures are read in two passes joined per fee row: one over
    // its completed allocations, one over its installments. Asking each
    // figure in its own subquery read the same rows about fifteen times per
    // fee: on JHL, all classes took 6.3 s against 0.16 s for one class.
    const completed = sql`${payments.status} = 'completed'`;
    const settledToDate = sql`coalesce(${payments.settledDate}, ${payments.paymentDate}) <= ${today}`;
    const allocated = (filter?: SQL) => sql<string>`coalesce(sum(${paymentAllocations.amount}::numeric)${filter ? sql` filter (where ${filter})` : sql``}, 0)`;
    const collectedToDate = (...methods: (typeof payments.$inferSelect.paymentMethod)[]) =>
      allocated(methods.length ? sql`${settledToDate} and ${inArray(payments.paymentMethod, methods)}` : settledToDate);
    const feePaid = this.db.select({
      total: allocated().as('fee_paid_total'),
      toDate: collectedToDate().as('fee_paid_to_date'),
      cash: collectedToDate('cash').as('fee_paid_cash'),
      check: collectedToDate('check').as('fee_paid_check'),
      bankTransfer: collectedToDate('bankTransfer').as('fee_paid_bank_transfer'),
      bankDeposit: collectedToDate('bankDeposit').as('fee_paid_bank_deposit'),
      tpe: collectedToDate('creditCard', 'debitCard').as('fee_paid_tpe'),
      online: collectedToDate('online').as('fee_paid_online'),
      mobilePayment: collectedToDate('mobilePayment').as('fee_paid_mobile_payment'),
      lastPayment: sql<string | null>`max(${payments.paymentDate}) filter (where ${settledToDate})`.as('fee_paid_last_payment'),
    }).from(paymentAllocations)
      .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id))
      .where(and(eq(paymentAllocations.feeId, fees.id), completed))
      .as('fee_paid');

    // Derive the unpaid balance from completed allocations, rather than a
    // cached status: partially paid installments can also be overdue.
    // Joined rather than nested: drizzle leaves the columns of a one-table
    // select unqualified, which would let `id` name the allocation's own.
    const installmentPaid = this.db.select({
      paid: allocated().as('installment_paid_sum'),
    }).from(paymentAllocations)
      .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id))
      .where(and(eq(paymentAllocations.installmentId, feeInstallments.id), completed, settledToDate))
      .as('installment_paid');
    const installmentBalance = this.db.select({
      dueDate: feeInstallments.dueDate,
      balance: sql<string>`greatest(${feeInstallments.amount}::numeric - ${installmentPaid.paid}, 0)`.as('installment_left'),
    }).from(feeInstallments)
      .leftJoinLateral(installmentPaid, sql`true`)
      .where(and(eq(feeInstallments.feeId, fees.id), sql`${feeInstallments.status} != 'cancelled'`))
      .as('installment_balance');
    // Owed, and late, once past the grace days (OVERDUE_GRACE_DAYS): an
    // installment within them is not counted yet, this month's included.
    const overdue = sql`${installmentBalance.dueDate} < ${getOverdueCutoffDateOnly()}`;
    const feeDue = this.db.select({
      overdue: sql<string>`coalesce(sum(${installmentBalance.balance}) filter (where ${overdue}), 0)`.as('fee_due_overdue'),
      throughMonth: sql<string>`coalesce(sum(${installmentBalance.balance}) filter (where ${overdue}), 0)`.as('fee_due_through_month'),
      overdueCount: sql<number>`count(*) filter (where ${overdue} and ${installmentBalance.balance} > 0)`.as('fee_due_overdue_count'),
      // Every installment, paid ones too, so a month everyone has paid still
      // shows on the list's month strip.
      months: sql<unknown[] | null>`json_agg(json_build_object(
        'month', to_char(${installmentBalance.dueDate}, 'YYYY-MM'),
        'owed', ${installmentBalance.balance},
        'overdue', ${overdue} and ${installmentBalance.balance} > 0
      ))`.as('fee_due_months'),
    }).from(installmentBalance).as('fee_due');

    const result = await this.db.select({
      studentId: students.id,
      studentName: students.name,
      studentCode: students.studentCode,
      studentGender: students.gender,
      studentPhone: students.phone,
      contactPhone: sql<string | null>`coalesce(nullif(trim(${students.phone}), ''), (
        select nullif(trim(${parents.phone}), '')
        from ${studentParents}
        inner join ${parents} on ${parents.id} = ${studentParents.parentId}
        where ${studentParents.studentId} = ${students.id}
          and nullif(trim(${parents.phone}), '') is not null
        order by ${parents.isEmergencyContact} desc nulls last, ${studentParents.createdAt}, ${parents.id}
        limit 1
      ))`,
      studentImage: sql<string>`coalesce(${users.image}, ${students.image})`,
      enrollmentId: studentEnrollments.id,
      placementId: lastPlacement.id,
      classId: classes.id,
      className: classes.name,
      sectionId: sections.id,
      sectionName: sections.name,
      totalFees: getTotalFeesCount().as('totalFees'),
      netAmount: getNetAmountSum().as('netAmount'),
      totalPaid: sql<string>`coalesce(sum(${feePaid.total}), 0)::text`.as('totalPaid'),
      collectedToDate: sql<string>`coalesce(sum(${feePaid.toDate}), 0)::text`.as('collectedToDate'),
      collectedCashToDate: sql<string>`coalesce(sum(${feePaid.cash}), 0)::text`.as('collectedCashToDate'),
      collectedCheckToDate: sql<string>`coalesce(sum(${feePaid.check}), 0)::text`.as('collectedCheckToDate'),
      collectedBankTransferToDate: sql<string>`coalesce(sum(${feePaid.bankTransfer}), 0)::text`.as('collectedBankTransferToDate'),
      collectedBankDepositToDate: sql<string>`coalesce(sum(${feePaid.bankDeposit}), 0)::text`.as('collectedBankDepositToDate'),
      collectedTpeToDate: sql<string>`coalesce(sum(${feePaid.tpe}), 0)::text`.as('collectedTpeToDate'),
      collectedOnlineToDate: sql<string>`coalesce(sum(${feePaid.online}), 0)::text`.as('collectedOnlineToDate'),
      collectedMobilePaymentToDate: sql<string>`coalesce(sum(${feePaid.mobilePayment}), 0)::text`.as('collectedMobilePaymentToDate'),
      overdueAmount: sql<string>`coalesce(sum(${feeDue.overdue}), 0)::text`.as('overdueAmount'),
      dueThroughMonth: sql<string>`coalesce(sum(${feeDue.throughMonth}), 0)::text`.as('dueThroughMonth'),
      overdueInstallmentCount: sql<number>`coalesce(sum(${feeDue.overdueCount}), 0)::int`.as('overdueInstallmentCount'),
      installmentMonths: sql<unknown[]>`coalesce(json_agg(${feeDue.months}) filter (where ${feeDue.months} is not null), '[]'::json)`.as('installmentMonths'),
      lastPayment: sql<string | null>`max(${feePaid.lastPayment})`.as('lastPayment'),
      totalDiscount: getTotalDiscountSum().as('totalDiscount'),
      totalDue: sql<string>`coalesce(sum(${fees.netAmount}::numeric - ${feePaid.total}), 0)::text`.as('totalDue'),
      paidCount: getStatusCount('paid').as('paidCount'),
      pendingCount: getStatusCount('pending').as('pendingCount'),
      partiallyPaidCount: getStatusCount('partiallyPaid').as('partiallyPaidCount'),
      overdueCount: getStatusCount('overdue').as('overdueCount'),
      fees: sql<Array<{ id: string; feeTypeName: string }>>`
        coalesce(json_agg(json_build_object('id', ${fees.id}, 'feeTypeName', ${feeTypes.name}) order by ${fees.createdAt}, ${fees.id})
          filter (where ${fees.id} is not null), '[]'::json)
      `.as('fees'),
      enrollmentStatus: studentEnrollments.status,
      enrollmentLeftOn: studentEnrollments.leftOn,
    }).from(students)
      .leftJoin(users, eq(students.userId, users.id))
      .leftJoin(studentEnrollments, and(
        eq(studentEnrollments.studentId, students.id),
        eq(studentEnrollments.academicYearId, academicYearId),
      ))
      .leftJoin(lastPlacement, eq(lastPlacement.enrollmentId, studentEnrollments.id))
      .leftJoin(classes, and(eq(lastPlacement.classId, classes.id), eq(classes.academicYear, academicYear)))
      .leftJoin(sections, and(eq(lastPlacement.sectionId, sections.id), eq(sections.classId, classes.id)))
      .leftJoin(fees, and(eq(fees.studentId, students.id), eq(fees.academicYear, academicYear)))
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      // One row each per fee (an aggregate without GROUP BY), so no fee is counted twice.
      .leftJoinLateral(feePaid, sql`true`)
      .leftJoinLateral(feeDue, sql`true`)
      // Keep a fee with unresolved enrollment visible, with unknown class.
      .where(and(
        studentId ? eq(students.id, studentId) : undefined,
        roster.classId ? eq(classes.id, roster.classId) : undefined,
        roster.sectionId ? eq(sections.id, roster.sectionId) : undefined,
        or(isNotNull(studentEnrollments.id), isNotNull(fees.id)),
        // Filter before aggregating so balances and collection metrics use only matching fees.
        schedule ? eq(fees.schedule, schedule) : undefined,
        tuitionPaidInFull ? eq(feeTypes.category, 'tuition') : undefined,
        tuitionPaidInFull
          ? or(isNull(studentEnrollments.id), notInArray(studentEnrollments.status, [...LEFT_DURING_YEAR]))
          : undefined,
      ))
      .groupBy(
        students.id, students.name, students.studentCode, users.image,
        studentEnrollments.id, studentEnrollments.status, studentEnrollments.leftOn, lastPlacement.id,
        classes.id, classes.name, sections.id, sections.name,
      )
      .having(and(tuitionPaidInFull ? sql`
        count(${fees.id}) > 0
        and coalesce(sum(${fees.netAmount}::numeric), 0) <= coalesce(sum(${feePaid.toDate}), 0)
      ` : undefined, roster.dateFrom || roster.dateTo ? sql`bool_or(exists(
        select 1 from ${paymentAllocations}
        inner join ${payments} on ${paymentAllocations.paymentId} = ${payments.id}
        where ${paymentAllocations.feeId} = ${fees.id}
          and ${payments.status} = 'completed'
          and coalesce(${payments.settledDate}, ${payments.paymentDate}) <= ${today}
          ${roster.dateFrom ? sql`and ${payments.paymentDate} >= ${roster.dateFrom}` : sql``}
          ${roster.dateTo ? sql`and ${payments.paymentDate} <= ${roster.dateTo}` : sql``}
      ))` : undefined))
      .orderBy(sql`${getMaxCreatedAt()} desc nulls last`, students.name);

    return result.map((student) => ({
      academicYear,
      student: {
        id: student.studentId,
        name: student.studentName,
        studentCode: student.studentCode,
        gender: student.studentGender,
        phone: student.studentPhone,
        contactPhone: student.contactPhone,
        image: student.studentImage,
      },
      enrollmentId: student.enrollmentId,
      enrollment: student.enrollmentId ? {
        id: student.enrollmentId,
        status: student.enrollmentStatus,
        leftOn: student.enrollmentLeftOn,
      } : null,
      placementId: student.placementId,
      class: { id: student.classId, name: student.className },
      section: { id: student.sectionId, name: student.sectionName },
      totalFees: student.totalFees,
      netAmount: student.netAmount,
      totalPaid: student.totalPaid,
      collectedToDate: student.collectedToDate,
      collectedCashToDate: student.collectedCashToDate,
      collectedCheckToDate: student.collectedCheckToDate,
      collectedBankTransferToDate: student.collectedBankTransferToDate,
      collectedBankDepositToDate: student.collectedBankDepositToDate,
      collectedTpeToDate: student.collectedTpeToDate,
      collectedOnlineToDate: student.collectedOnlineToDate,
      collectedMobilePaymentToDate: student.collectedMobilePaymentToDate,
      overdueAmount: student.overdueAmount,
      dueThroughMonth: student.dueThroughMonth,
      overdueInstallmentCount: student.overdueInstallmentCount,
      monthBalances: mergeFeeMonthBalances(student.installmentMonths),
      lastPayment: student.lastPayment,
      asOfDate: today,
      totalDiscount: student.totalDiscount,
      totalDue: student.totalDue,
      paidCount: student.paidCount,
      pendingCount: student.pendingCount,
      partiallyPaidCount: student.partiallyPaidCount,
      overdueCount: student.overdueCount,
      fees: student.fees || [],
    }));
  }

  async getByIds(ids) {
    if (!ids || ids.length === 0) return [];

    return await this.buildFeeQuery()
      .where(and(inArray(fees.id, ids), this.inSelectedYear()))
      .orderBy(desc(fees.createdAt));
  }

  async getById(id: string) {
    return this.getByIdWhere(id, true);
  }

  /** Internal payment, allocation and recalculation work may cross fee years. */
  async getByIdAllYears(id: string) {
    return this.getByIdWhere(id, false);
  }

  private async getByIdWhere(id: string, selectedYear: boolean) {
    const [fee] = await this.buildFeeQuery()
      .where(and(eq(fees.id, id), selectedYear ? this.inSelectedYear() : undefined))
      .limit(1);

    if (fee) {
      return {
        ...fee,
        installments: fee.installments || [],
        payments: fee.payments || [],
      }
    }

    return null;
  }

  private async listStudentFeeRows(studentId: string, academicYear?: string) {
    return this.db.select({
      ...getFeeBaseFields(),
      ...getFeeComputedFields(),
      ...getFeeRelations(),
      feeTypeName: feeTypes.name,
      feeTypeLabels: feeTypes.labels,
      feeTypeImage: feeTypes.image,
      feeTypeCategory: feeTypes.category,
      feeTypeAmount: feeTypes.amount,
      paymentType: feeTypes.paymentType,
      assignedBy: fees.assignedBy,
      assignerEmail: sql`${users.email}`.as('assignerEmail'),
    }).from(fees)
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .leftJoin(users, eq(fees.assignedBy, users.id))
      .where(and(eq(fees.studentId, studentId), academicYear ? eq(fees.academicYear, academicYear) : undefined))
      .orderBy(desc(fees.academicYear), desc(fees.createdAt));
  }

  // Every year's fees of one student: an explicit all-year read for trusted
  // callers (seeding, cross-year debt); year-scoped screens use getByStudent.
  async getByStudentAllYears(studentId: string) {
    // Get overview data
    const [overviewRows, feesList] = await Promise.all([this.db
      .select({
        studentId: students.id,
        studentName: students.name,
        studentCode: students.studentCode,
        studentImage: sql<string>`coalesce(${users.image}, ${students.image})`,
        classId: classes.id,
        className: classes.name,
        sectionId: sections.id,
        sectionName: sections.name,

        totalFees: getTotalFeesCount().as('totalFees'),
        netAmount: getNetAmountSum().as('netAmount'),
        totalPaid: getTotalPaidSum().as('totalPaid'),
        totalDiscount: getTotalDiscountSum().as('totalDiscount'),
        totalDue: getTotalDueSum().as('totalDue'),

        paidCount: getStatusCount('paid').as('paidCount'),
        pendingCount: getStatusCount('pending').as('pendingCount'),
        overdueCount: getStatusCount('overdue').as('overdueCount'),

        totalOverdueAmount: getTotalOverdueAmount().as('totalOverdueAmount'),
        totalUnpaidAmount: getTotalUnpaidAmount().as('totalUnpaidAmount'),
        lastPayment: getLastPaymentDate().as('lastPayment'),
        avgPaymentAmount: getAvgPaymentAmount().as('avgPaymentAmount'),
        paymentCount: getCompletedPaymentCount().as('paymentCount'),
      })
      .from(students)
      .leftJoin(users, eq(students.userId, users.id))
      .leftJoin(classes, eq(students.classId, classes.id))
      .leftJoin(sections, eq(students.sectionId, sections.id))
      .leftJoin(fees, eq(fees.studentId, students.id))

      .where(eq(students.id, studentId))
      .groupBy(students.id, students.name, students.studentCode, users.image, classes.id, classes.name, sections.id, sections.name),
      this.listStudentFeeRows(studentId),
    ]);

    const [overview] = overviewRows;
    if (!overview) return null;

    return this.formatStudentFeeResponse(overview, feesList);
  }

  private formatStudentFeeResponse(
    overview: any,
    feesList: Awaited<ReturnType<FeeRepository['listStudentFeeRows']>>,
  ) {
    const totalOverdueInstallments = feesList.reduce(
      (sum, fee) => sum + Number(fee.overdueInstallments || 0),
      0,
    );
    const hasOverdueFees = totalOverdueInstallments > 0;
    const alertMessage = hasOverdueFees
      ? `${totalOverdueInstallments} Overdue Payments `
      : '';

    return {
      student: {
        id: overview.studentId,
        name: overview.studentName,
        studentCode: overview.studentCode,
        image: overview.studentImage,
      },
      assignment: {
        class: {
          id: overview.classId,
          name: overview.className,
        },
        section: {
          id: overview.sectionId,
          name: overview.sectionName,
        },
      },
      summary: {
        totalFees: overview.totalFees,
        netAmount: overview.netAmount,
        totalPaid: overview.totalPaid,
        totalDiscount: overview.totalDiscount,
        totalDue: overview.totalDue,
        paidCount: overview.paidCount,
        pendingCount: overview.pendingCount,
        overdueCount: overview.overdueCount,
        totalOverdueAmount: overview.totalOverdueAmount,
        totalUnpaidAmount: overview.totalUnpaidAmount,
        avgPaymentAmount: overview.avgPaymentAmount,
        paymentCount: Number(overview.paymentCount ?? 0),
        lastPayment: overview.lastPayment,

      },
      alerts: {
        hasOverdueFees,
        overdueCount: totalOverdueInstallments,
        message: alertMessage,
      },
      fees: feesList.map(fee => {
        const grossAmount = Number(fee.grossAmount) || 0;
        const netAmount = Number(fee.netAmount) || 0;
        const paidAmount = Number(fee.paidAmount) || 0;
        const discountAmount = Number(fee.discountAmount) || 0;
        const balance = netAmount - paidAmount;

        const getCategoryIcon = (category: string): string => {
          const iconMap: Record<string, string> = {
            tuition: '🎓',
            registration: '📝',
            library: '📚',
            lab: '🔬',
            sports: '⚽',
            transport: '🚌',
            meal: '🍽️',
            cafeteria: '🍽️',
            hostel: '🏠',
            exam: '📄',
            activity: '🎨',
            misc: '📋',
          };
          return iconMap[category?.toLowerCase()] || '💰';
        };

        return {
          id: fee.id,
          name: fee.feeTypeName,
          labels: fee.feeTypeLabels,
          image: fee.feeTypeImage,
          feeTypeId: fee.feeTypeId,
          studentId: overview.studentId,
          icon: getCategoryIcon(fee.feeTypeCategory),
          type: fee.feeTypeCategory,
          schedule: fee.schedule,
          academicYear: fee.academicYear,
          effectiveDate: fee.effectiveDate,
          paymentType: fee.paymentType,
          baseAmount: Number(fee.baseAmount) || 0,
          grossAmount,
          netAmount,
          paidAmount,
          discount: discountAmount,
          discountAmount,
          discountReason: fee.discountReason,
          registrationWaiver: Number(fee.registrationWaiver) || 0,
          balance,
          status: fee.status,
          notes: fee.notes,
          assignedBy: fee.assignedBy,
          assignerEmail: fee.assignerEmail,
          createdAt: fee.createdAt,
          updatedAt: fee.updatedAt,
          totalInstallments: fee.totalInstallments,
          paidInstallments: fee.paidInstallments,
          overdueInstallments: fee.overdueInstallments,
          paymentCount: fee.paymentCount,
          installments: fee.installments || [],
          payments: fee.payments || [],
        };
      })
    };
  }

  async getByStudent(studentId: string) {
    const academicYear = this.year.label;

    // These metrics must follow the fee year, including allocations made by a
    // receipt dated in another year. Start independent reads together so the
    // installments do not wait for the student's roster totals.
    const [annualRows, metricsRows, feesList] = await Promise.all([
      this.getAll(studentId),
      this.db.select({
        totalOverdueAmount: sql<string>`coalesce((
          select sum("fee_installments"."amount"::numeric)
          from ${feeInstallments}
          inner join ${fees} on "fee_installments"."fee_id" = "fees"."id"
          where "fees"."student_id" = ${studentId}
            and "fees"."academic_year" = ${academicYear}
            and "fee_installments"."status" not in ('paid', 'cancelled')
            and "fee_installments"."due_date" < ${getOverdueCutoffDateOnly()}
        ), 0)::text`,
        totalUnpaidAmount: sql<string>`coalesce((
          select sum("fee_installments"."amount"::numeric)
          from ${feeInstallments}
          inner join ${fees} on "fee_installments"."fee_id" = "fees"."id"
          where "fees"."student_id" = ${studentId}
            and "fees"."academic_year" = ${academicYear}
            and "fee_installments"."status" not in ('paid', 'cancelled')
        ), 0)::text`,
        avgPaymentAmount: sql<string>`coalesce((
          select round(avg(year_receipt_allocations.amount), 2)
          from (
            select sum("payment_allocations"."amount"::numeric) as amount
            from ${paymentAllocations}
            inner join ${fees} on "payment_allocations"."fee_id" = "fees"."id"
            inner join ${payments} on "payment_allocations"."payment_id" = "payments"."id"
            where "fees"."student_id" = ${studentId}
              and "fees"."academic_year" = ${academicYear}
              and "payments"."status" = 'completed'
            group by "payments"."id"
          ) year_receipt_allocations
        ), 0)::text`,
        // Counted like avgPaymentAmount: the year's completed payments, once each.
        paymentCount: sql<number>`(
          select count(distinct "payments"."id")
          from ${paymentAllocations}
          inner join ${fees} on "payment_allocations"."fee_id" = "fees"."id"
          inner join ${payments} on "payment_allocations"."payment_id" = "payments"."id"
          where "fees"."student_id" = ${studentId}
            and "fees"."academic_year" = ${academicYear}
            and "payments"."status" = 'completed'
        )::int`,
        lastPayment: sql<string | null>`(
          select max("payments"."payment_date")
          from ${paymentAllocations}
          inner join ${fees} on "payment_allocations"."fee_id" = "fees"."id"
          inner join ${payments} on "payment_allocations"."payment_id" = "payments"."id"
          where "fees"."student_id" = ${studentId}
            and "fees"."academic_year" = ${academicYear}
            and "payments"."status" = 'completed'
        )`,
      }).from(students).where(eq(students.id, studentId)).limit(1),
      this.listStudentFeeRows(studentId, academicYear),
    ]);

    const [annual] = annualRows;
    if (!annual) return null;

    const metrics = metricsRows[0];
    const response = this.formatStudentFeeResponse({
      studentId: annual.student.id,
      studentName: annual.student.name,
      studentCode: annual.student.studentCode,
      studentImage: annual.student.image,
      classId: annual.class.id,
      className: annual.class.name,
      sectionId: annual.section.id,
      sectionName: annual.section.name,
      totalFees: annual.totalFees,
      netAmount: annual.netAmount,
      totalPaid: annual.totalPaid,
      totalDiscount: annual.totalDiscount,
      totalDue: annual.totalDue,
      paidCount: annual.paidCount,
      pendingCount: annual.pendingCount,
      overdueCount: annual.overdueCount,
      totalOverdueAmount: metrics?.totalOverdueAmount ?? '0',
      totalUnpaidAmount: metrics?.totalUnpaidAmount ?? '0',
      avgPaymentAmount: metrics?.avgPaymentAmount ?? '0',
      paymentCount: metrics?.paymentCount ?? 0,
      lastPayment: metrics?.lastPayment ?? null,
    }, feesList);
    return {
      academicYear,
      enrollmentId: annual.enrollmentId,
      placementId: annual.placementId,
      ...response,
    };
  }

  async getByStudentAndYear(studentId, academicYear, feeTypeId) {
    const [fee] = await this.buildFeeQuery()
      .where(
        and(
          eq(fees.studentId, studentId),
          eq(fees.academicYear, academicYear),
          eq(fees.feeTypeId, feeTypeId)
        )
      )
      .limit(1);

    return fee;
  }

  async getByStudentAndFeeType(studentId, feeTypeId) {
    const [fee] = await this.buildFeeQuery()
      .where(
        and(
          eq(fees.studentId, studentId),
          eq(fees.feeTypeId, feeTypeId)
        )
      )
      .orderBy(desc(fees.academicYear), desc(fees.createdAt))
      .limit(1);

    return fee;
  }

  async create(data) {
    const [newFee] = await this.db
      .insert(fees)
      .values(data)
      .returning();
    return newFee;
  }

  async update(id, data) {
    return this.updateWhere(id, data, true);
  }

  /** Trusted allocation, rollover and transport maintenance can update its source fee. */
  async updateAllYears(id, data) {
    return this.updateWhere(id, data, false);
  }

  private async updateWhere(id, data, selectedYear: boolean) {
    const [updatedFee] = await this.db
      .update(fees)
      .set(data)
      .where(and(eq(fees.id, id), selectedYear ? this.inSelectedYear() : undefined))
      .returning();
    return updatedFee;
  }

  async delete(id) {
    const [deletedFee] = await this.db
      .delete(fees)
      .where(and(eq(fees.id, id), this.inSelectedYear()))
      .returning();
    return deletedFee;
  }

  async hasAllocations(feeId: string) {
    const [allocation] = await this.db.select({ id: paymentAllocations.id }).from(paymentAllocations)
      .where(eq(paymentAllocations.feeId, feeId)).limit(1);
    return !!allocation;
  }

  async deleteAll() {
    const deletedFees = await this.db
      .delete(fees)
      .returning();

    return {
      deletedCount: deletedFees.length,
      deletedFees: deletedFees
    };
  }

  async getAllocatedTotal(feeId: string) {
    const [result] = await this.db
      .select({
        total: sum(paymentAllocations.amount),
      })
      .from(paymentAllocations)
      .leftJoin(payments, eq(paymentAllocations.paymentId, payments.id))
      .where(
        and(
          eq(paymentAllocations.feeId, feeId),
          eq(payments.status, 'completed')
        )
      );

    return Number(result?.total) || 0;
  }

  /**
   * Every year's registration fee of one student with its one installment and
   * the tuition months paid that year, for the registration waiver. A fee with
   * several live installments (or none) is not a registration charge the rule
   * understands and is left out.
   */
  async getRegistrationWaiverStates(studentId: string) {
    const monthsPerInstallment = sql.raw(`${Object.entries(TUITION_MONTHS_PER_INSTALLMENT)
      .map(([schedule, months]) => `WHEN '${schedule}' THEN ${months}`).join(' ')} ELSE 1 END`);
    const tuition = this.db
      .select({
        academicYear: fees.academicYear,
        months: sql<number>`sum(CASE ${fees.schedule}::text ${monthsPerInstallment})`.as('tuition_paid_months'),
      })
      .from(fees)
      .innerJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .innerJoin(feeInstallments, eq(feeInstallments.feeId, fees.id))
      .where(and(eq(fees.studentId, studentId), eq(feeTypes.category, 'tuition'), eq(feeInstallments.status, 'paid')))
      .groupBy(fees.academicYear)
      .as('tuition');
    const rows = await this.db
      .select({
        feeId: fees.id,
        academicYear: fees.academicYear,
        netAmount: fees.netAmount,
        discountAmount: fees.discountAmount,
        registrationWaiver: fees.registrationWaiver,
        installmentId: feeInstallments.id,
        installmentAmount: feeInstallments.amount,
        installmentPaid: feeInstallments.paidAmount,
        installments: sql<number>`count(*) OVER (PARTITION BY ${fees.id})`.mapWith(Number),
        tuitionPaidMonths: sql<number>`coalesce(${tuition.months}, 0)`.mapWith(Number),
      })
      .from(fees)
      .innerJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .innerJoin(feeInstallments, and(eq(feeInstallments.feeId, fees.id), ne(feeInstallments.status, 'cancelled')))
      .leftJoin(tuition, eq(tuition.academicYear, fees.academicYear))
      .where(and(eq(fees.studentId, studentId), eq(feeTypes.category, 'registration'), ne(fees.schedule, 'occasional')))
      .orderBy(fees.academicYear);
    return rows.filter(row => row.installments === 1);
  }

  async getFeeIdsByStudent(studentId: string): Promise<string[]> {
    const result = await this.db
      .select({ id: fees.id })
      .from(fees)
      .where(eq(fees.studentId, studentId));

    return result.map(fee => fee.id);
  }

  async getOverdue() {
    const { id: academicYearId, label: academicYear } = this.year;
    const cutoff = getOverdueCutoffDateOnly();
    const aliasUser = alias(users, 'overdue_year_user');
    const overdue = sql`EXISTS (
      SELECT 1 FROM ${feeInstallments}
      WHERE ${feeInstallments.feeId} = ${fees.id}
        AND ${feeInstallments.dueDate} < ${cutoff}
        AND ${feeInstallments.status} NOT IN ('paid', 'cancelled')
    )`;
    const completedAllocated = sql<string>`coalesce((
      SELECT sum(${paymentAllocations.amount}::numeric)
      FROM ${paymentAllocations}
      INNER JOIN ${payments} ON ${paymentAllocations.paymentId} = ${payments.id}
      WHERE ${paymentAllocations.feeId} = ${fees.id}
        AND ${payments.status} = 'completed'
    ), 0)::text`;

    const rows = await this.db.select({
      id: fees.id,
      studentId: fees.studentId,
      feeTypeId: fees.feeTypeId,
      schedule: fees.schedule,
      academicYear: fees.academicYear,
      effectiveDate: fees.effectiveDate,
      baseAmount: fees.baseAmount,
      grossAmount: fees.grossAmount,
      netAmount: fees.netAmount,
      paidAmount: completedAllocated.as('completed_paid_amount'),
      discountAmount: fees.discountAmount,
      status: fees.status,
      notes: fees.notes,
      createdAt: fees.createdAt,
      updatedAt: fees.updatedAt,
      student: {
        id: students.id,
        name: students.name,
        studentCode: students.studentCode,
        image: aliasUser.image,
      },
      feeType: {
        id: feeTypes.id,
        name: feeTypes.name,
        labels: feeTypes.labels,
        image: feeTypes.image,
        category: feeTypes.category,
        amount: feeTypes.amount,
      },
      overdueInstallments: sql<number>`(
        SELECT count(*)::int FROM ${feeInstallments}
        WHERE ${feeInstallments.feeId} = ${fees.id}
          AND ${feeInstallments.dueDate} < ${cutoff}
          AND ${feeInstallments.status} NOT IN ('paid', 'cancelled')
      )`.as('overdue_installments'),
    }).from(fees)
      .leftJoin(students, eq(fees.studentId, students.id))
      .leftJoin(aliasUser, eq(students.userId, aliasUser.id))
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .where(and(eq(fees.academicYear, academicYear), overdue))
      .orderBy(desc(fees.createdAt));

    const studentIds = [...new Set(rows.map((row) => row.studentId).filter((id): id is string => !!id))];
    const placements = studentIds.length ? await this.db.select({
      studentId: studentEnrollments.studentId,
      classId: classes.id,
      className: classes.name,
      sectionId: sections.id,
      sectionName: sections.name,
      validFrom: studentEnrollmentPlacements.validFrom,
      validTo: studentEnrollmentPlacements.validTo,
    }).from(studentEnrollmentPlacements)
      .innerJoin(studentEnrollments, eq(studentEnrollmentPlacements.enrollmentId, studentEnrollments.id))
      .innerJoin(classes, and(
        eq(studentEnrollmentPlacements.classId, classes.id),
        eq(classes.academicYear, academicYear),
      ))
      .innerJoin(sections, and(
        eq(studentEnrollmentPlacements.sectionId, sections.id),
        eq(sections.classId, classes.id),
      ))
      .where(and(
        eq(studentEnrollments.academicYearId, academicYearId),
        inArray(studentEnrollments.studentId, studentIds),
      ))
      .orderBy(desc(studentEnrollmentPlacements.validFrom), desc(studentEnrollmentPlacements.id)) : [];

    const placementsByStudent = new Map<string, typeof placements>();
    for (const placement of placements) {
      const list = placementsByStudent.get(placement.studentId) ?? [];
      list.push(placement);
      placementsByStudent.set(placement.studentId, list);
    }

    return rows.map((row) => {
      const placement = row.effectiveDate ? placementsByStudent.get(row.studentId)?.find((candidate) =>
        candidate.validFrom <= row.effectiveDate! &&
        (candidate.validTo === null || row.effectiveDate! < candidate.validTo)
      ) : undefined;
      return {
        ...row,
        class: { id: placement?.classId ?? null, name: placement?.className ?? null },
        section: { id: placement?.sectionId ?? null, name: placement?.sectionName ?? null },
      };
    });
  }

  async getOverdueSummary() {
    const [result] = await this.db.select({
      overdueCount: sql<number>`count(${fees.id})::int`,
      overdueAmount: sql<string>`coalesce(sum(greatest(
        "fees"."net_amount"::numeric - coalesce((
          SELECT sum("payment_allocations"."amount"::numeric)
          FROM ${paymentAllocations}
          INNER JOIN ${payments} ON "payment_allocations"."payment_id" = "payments"."id"
          WHERE "payment_allocations"."fee_id" = "fees"."id"
            AND "payments"."status" = 'completed'
        ), 0), 0)), 0)::text`,
      affectedStudents: sql<number>`count(distinct ${fees.studentId})::int`,
    }).from(fees).where(and(
      this.inSelectedYear(),
      sql`EXISTS (
        SELECT 1 FROM ${feeInstallments}
        WHERE "fee_installments"."fee_id" = "fees"."id"
          AND "fee_installments"."due_date" < ${getOverdueCutoffDateOnly()}
          AND "fee_installments"."status" NOT IN ('paid', 'cancelled')
      )`,
    ));
    return {
      overdueCount: Number(result.overdueCount),
      overdueAmount: result.overdueAmount,
      affectedStudents: Number(result.affectedStudents),
    };
  }

  async getOverdueByStudent(studentId: string) {
    const paidAmount = sql<string>`coalesce((
      SELECT sum(${paymentAllocations.amount}::numeric)
      FROM ${paymentAllocations}
      INNER JOIN ${payments} ON ${paymentAllocations.paymentId} = ${payments.id}
      WHERE ${paymentAllocations.feeId} = ${fees.id}
        AND ${payments.status} = 'completed'
    ), 0)::text`;
    return await this.db
      .select({
        id: fees.id,
        studentId: fees.studentId,
        feeTypeId: fees.feeTypeId,
        schedule: fees.schedule,
        academicYear: fees.academicYear,
        baseAmount: fees.baseAmount,
        grossAmount: fees.grossAmount,
        netAmount: fees.netAmount,
        paidAmount,
        discountAmount: fees.discountAmount,
        status: fees.status,
        notes: fees.notes,
        createdAt: fees.createdAt,
        updatedAt: fees.updatedAt,
        feeType: {
          id: feeTypes.id,
          name: feeTypes.name,
          labels: feeTypes.labels,
          image: feeTypes.image,
          category: feeTypes.category,
          amount: feeTypes.amount,
        },
      })
      .from(fees)
      .leftJoin(feeTypes, eq(fees.feeTypeId, feeTypes.id))
      .where(
        and(
          eq(fees.studentId, studentId),
          this.inSelectedYear(),
          sql`EXISTS (
            SELECT 1 FROM ${feeInstallments}
            WHERE ${feeInstallments.feeId} = ${fees.id}
            AND ${feeInstallments.dueDate} < ${getOverdueCutoffDateOnly()}
            AND ${feeInstallments.status} NOT IN ('paid', 'cancelled')
          )`
        )
      )
      .orderBy(desc(fees.createdAt));
  }

}
