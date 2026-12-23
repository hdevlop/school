import { DB } from '../../database/db';
import {
  academicYears,
  accountantAssignments,
  assistantAssignments,
  busAssistantAssignments,
  cleanerAssignments,
  classes,
  cycles,
  drivers,
  monitorAssignments,
  roles,
  sections,
  securityAssignments,
  staff,
  staffRoles,
  teacherFiles,
  supervisorAssignments,
  teacherAssignments,
  teachers,
  users,
  vehicleAssignments,
  vehicles,
  zones,
} from '../../database/schema';
import { Repository } from '../../najm';
import { attendance } from '../attendance/attendanceSchema';
import { payslips } from '../financial/payroll/payrollSchema';
import { routineDuties } from '../classRoutines/ClassRoutineSchema';
import { getBusinessDateOnly } from '../../shared/businessDate';
import { isCurrentAssignment } from './StaffAssignmentRepository';
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, notInArray, or, sql } from 'drizzle-orm';

// Roles managed on their own dedicated page, excluded from the unified Staff list.
const STAFF_LIST_EXCLUDED_ROLES = ['teacher'];

const staffSelect = {
  id: staff.id,
  userId: staff.userId,
  loginStatus: users.status,
  employeeCode: staff.employeeCode,
  name: staff.name,
  cin: staff.cin,
  gender: staff.gender,
  phone: staff.phone,
  address: staff.address,
  medicalConditions: staff.medicalConditions,
  role: staff.role,
  department: staff.department,
  compensationMode: staff.compensationMode,
  salary: staff.salary,
  hourlyRate: staff.hourlyRate,
  workloadHours: staff.workloadHours,
  shift: staff.shift,
  licenseNumber: drivers.licenseNumber,
  licenseType: drivers.licenseType,
  licenseExpiry: drivers.licenseExpiry,
  yearsOfExperience: drivers.yearsOfExperience,
  notes: drivers.notes,
  employmentType: staff.employmentType,
  hireDate: staff.hireDate,
  endDate: staff.endDate,
  status: staff.status,
  bankAccount: staff.bankAccount,
  emergencyContact: staff.emergencyContact,
  emergencyPhone: staff.emergencyPhone,
  email: sql<string | null>`COALESCE(${staff.email}, ${users.email})`,
  image: users.image,
  createdAt: staff.createdAt,
  updatedAt: staff.updatedAt,
  roleLabel: staffRoles.label,
  roleLabels: staffRoles.labels,
  roleCategory: staffRoles.category,
  // The app role the job title signs in with: it, not the title's code, says whether the person reads the whole school.
  accessRole: roles.name,
  // Set when this staff member is a teacher, whose profile lives at /teachers/:id.
  teacherId: teachers.id,
};

@Repository()
export class StaffRepository {
  declare db: DB;

  private buildQuery() {
    return this.db
      .select(staffSelect)
      .from(staff)
      .leftJoin(users, eq(staff.userId, users.id))
      .leftJoin(staffRoles, eq(staff.role, staffRoles.code))
      .leftJoin(roles, eq(roles.id, staffRoles.accessRoleId))
      .leftJoin(drivers, eq(drivers.staffId, staff.id))
      .leftJoin(teachers, eq(teachers.staffId, staff.id));
  }

  private async withAssignments<T extends { id: string }>(rows: T[]) {
    if (!rows.length) return [];

    const staffIds = rows.map((row) => row.id);
    const assignmentMap = new Map<string, any[]>();
    const addAssignment = (staffId: string, assignment: any) => {
      const existing = assignmentMap.get(staffId) || [];
      existing.push(assignment);
      assignmentMap.set(staffId, existing);
    };

    const cleanerRows = await this.db
      .select({
        id: cleanerAssignments.id,
        staffId: cleanerAssignments.staffId,
        status: cleanerAssignments.status,
        startDate: cleanerAssignments.startDate,
        endDate: cleanerAssignments.endDate,
        notes: cleanerAssignments.notes,
        zoneId: cleanerAssignments.zoneId,
        zoneName: zones.name,
        zoneBuilding: zones.building,
        zoneFloor: zones.floor,
      })
      .from(cleanerAssignments)
      .leftJoin(zones, eq(cleanerAssignments.zoneId, zones.id))
      .where(inArray(cleanerAssignments.staffId, staffIds));

    const assistantRows = await this.db
      .select({
        id: assistantAssignments.id,
        staffId: assistantAssignments.staffId,
        status: assistantAssignments.status,
        startDate: assistantAssignments.startDate,
        endDate: assistantAssignments.endDate,
        notes: assistantAssignments.notes,
        classId: assistantAssignments.classId,
        className: classes.name,
        sectionId: assistantAssignments.sectionId,
        sectionName: sections.name,
      })
      .from(assistantAssignments)
      .leftJoin(classes, eq(assistantAssignments.classId, classes.id))
      .leftJoin(sections, eq(assistantAssignments.sectionId, sections.id))
      .where(inArray(assistantAssignments.staffId, staffIds));

    const supervisorRows = await this.db
      .select({
        id: supervisorAssignments.id,
        staffId: supervisorAssignments.staffId,
        status: supervisorAssignments.status,
        startDate: supervisorAssignments.startDate,
        endDate: supervisorAssignments.endDate,
        notes: supervisorAssignments.notes,
        classId: supervisorAssignments.classId,
        className: classes.name,
      })
      .from(supervisorAssignments)
      .leftJoin(classes, eq(supervisorAssignments.classId, classes.id))
      .where(inArray(supervisorAssignments.staffId, staffIds));

    const accountantRows = await this.db
      .select({
        id: accountantAssignments.id,
        staffId: accountantAssignments.staffId,
        status: accountantAssignments.status,
        startDate: accountantAssignments.startDate,
        endDate: accountantAssignments.endDate,
        notes: accountantAssignments.notes,
        cycleId: accountantAssignments.cycleId,
        cycleName: cycles.name,
        cycleLabels: cycles.labels,
      })
      .from(accountantAssignments)
      .leftJoin(cycles, eq(accountantAssignments.cycleId, cycles.id))
      .where(inArray(accountantAssignments.staffId, staffIds));

    const monitorRows = await this.db
      .select({
        id: monitorAssignments.id,
        staffId: monitorAssignments.staffId,
        status: monitorAssignments.status,
        startDate: monitorAssignments.startDate,
        endDate: monitorAssignments.endDate,
        notes: monitorAssignments.notes,
        className: monitorAssignments.className,
      })
      .from(monitorAssignments)
      .where(inArray(monitorAssignments.staffId, staffIds));

    const securityRows = await this.db
      .select({
        id: securityAssignments.id,
        staffId: securityAssignments.staffId,
        status: securityAssignments.status,
        startDate: securityAssignments.startDate,
        endDate: securityAssignments.endDate,
        notes: securityAssignments.notes,
        zoneId: securityAssignments.zoneId,
        zoneName: zones.name,
        zoneBuilding: zones.building,
        zoneFloor: zones.floor,
      })
      .from(securityAssignments)
      .leftJoin(zones, eq(securityAssignments.zoneId, zones.id))
      .where(inArray(securityAssignments.staffId, staffIds));

    // Driver vehicle links live in transport.vehicle_assignments, joined back to staff
    // through the drivers row (drivers.staffId).
    const driverRows = await this.db
      .select({
        id: vehicleAssignments.id,
        staffId: drivers.staffId,
        status: vehicleAssignments.status,
        // The same dated interval as the other roles; the unassignment day is exclusive.
        startDate: vehicleAssignments.assignmentDate,
        endDate: vehicleAssignments.unassignmentDate,
        vehicleId: vehicleAssignments.vehicleId,
        vehicleName: vehicles.name,
        vehiclePlate: vehicles.licensePlate,
        notes: vehicleAssignments.notes,
      })
      .from(vehicleAssignments)
      .innerJoin(drivers, eq(vehicleAssignments.driverId, drivers.id))
      .leftJoin(vehicles, eq(vehicleAssignments.vehicleId, vehicles.id))
      .where(inArray(drivers.staffId, staffIds));

    const busAssistantRows = await this.db
      .select({
        id: busAssistantAssignments.id,
        staffId: busAssistantAssignments.staffId,
        status: busAssistantAssignments.status,
        startDate: busAssistantAssignments.startDate,
        endDate: busAssistantAssignments.endDate,
        notes: busAssistantAssignments.notes,
        vehicleId: busAssistantAssignments.vehicleId,
        vehicleName: vehicles.name,
        vehiclePlate: vehicles.licensePlate,
      })
      .from(busAssistantAssignments)
      .leftJoin(vehicles, eq(busAssistantAssignments.vehicleId, vehicles.id))
      .where(inArray(busAssistantAssignments.staffId, staffIds));

    cleanerRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'cleaner' }));
    assistantRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'assistant' }));
    supervisorRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'supervisor' }));
    accountantRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'accountant' }));
    monitorRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'monitor' }));
    securityRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'security' }));
    busAssistantRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'busAssistant' }));
    driverRows.forEach((row) => addAssignment(row.staffId, { ...row, type: 'driver' }));

    // Every year's assignments, each marked whether it holds on the business
    // day: forms edit the current ones and leave the history as it is.
    const today = getBusinessDateOnly();
    return rows.map((row) => ({
      ...row,
      assignments: (assignmentMap.get(row.id) || []).map((assignment) => ({
        ...assignment,
        current: assignment.type === 'driver'
          ? assignment.status === 'active' && assignment.startDate <= today && (!assignment.endDate || assignment.endDate > today)
          : isCurrentAssignment(assignment, today) && (!assignment.startDate || assignment.startDate <= today),
      })),
    }));
  }

  async getAll() {
    const rows = await this.buildQuery()
      .where(notInArray(staff.role, STAFF_LIST_EXCLUDED_ROLES))
      .orderBy(desc(staff.createdAt));
    return this.withAssignments(rows);
  }

  async getAttendanceRoster(date: string) {
    const rows = await this.buildQuery()
      .where(and(
        lte(staff.hireDate, date),
        or(isNull(staff.endDate), gte(staff.endDate, date)),
        inArray(staff.status, ['active', 'onLeave']),
        // Staff excluded from attendance are not on its register.
        eq(staff.attendanceExempt, false),
      ))
      .orderBy(desc(staff.createdAt));
    const cycles = await this.teachingCyclesOn(rows.map((row) => row.id), date);
    return (await this.withAssignments(rows)).map((row) => ({ ...row, cycleIds: cycles.get(row.id) ?? [] }));
  }

  /**
   * The cycles each staff member teaches in during the school year of `date`,
   * from their class assignments: the one with the most classes first, so the
   * register can sort and filter staff by level.
   */
  private async teachingCyclesOn(staffIds: string[], date: string) {
    const byStaff = new Map<string, string[]>();
    if (!staffIds.length) return byStaff;
    const rows = await this.db.select({ staffId: teachers.staffId, cycleId: classes.cycleId, classCount: count() })
      .from(teacherAssignments)
      .innerJoin(teachers, eq(teachers.id, teacherAssignments.teacherId))
      .innerJoin(classes, eq(classes.id, teacherAssignments.classId))
      .innerJoin(academicYears, eq(academicYears.label, classes.academicYear))
      .where(and(
        inArray(teachers.staffId, staffIds),
        isNotNull(classes.cycleId),
        lte(academicYears.reportingStartsOn, date),
        gte(academicYears.reportingEndsOn, date),
      ))
      .groupBy(teachers.staffId, classes.cycleId)
      .orderBy(desc(count()));
    for (const row of rows) {
      if (!row.staffId || !row.cycleId) continue;
      byStaff.set(row.staffId, [...(byStaff.get(row.staffId) ?? []), row.cycleId]);
    }
    return byStaff;
  }

  async getCount() {
    const [row] = await this.db.select({ count: count() }).from(staff);
    return row;
  }

  async getById(id: string) {
    const [row] = await this.buildQuery().where(eq(staff.id, id)).limit(1);
    if (!row) return null;
    const [enriched] = await this.withAssignments([row]);
    return enriched || null;
  }

  async getByEmployeeCode(employeeCode: string) {
    const [row] = await this.buildQuery()
      .where(eq(staff.employeeCode, employeeCode))
      .limit(1);
    if (!row) return null;
    const [enriched] = await this.withAssignments([row]);
    return enriched || null;
  }

  async getByCin(cin: string) {
    if (!cin) return null;
    const [row] = await this.buildQuery().where(eq(staff.cin, cin)).limit(1);
    if (!row) return null;
    const [enriched] = await this.withAssignments([row]);
    return enriched || null;
  }

  async getByEmail(email: string) {
    if (!email) return null;
    const [row] = await this.buildQuery()
      .where(or(eq(staff.email, email), eq(users.email, email)))
      .limit(1);
    if (!row) return null;
    const [enriched] = await this.withAssignments([row]);
    return enriched || null;
  }

  async getByUserId(userId: string) {
    const [row] = await this.buildQuery().where(eq(staff.userId, userId)).limit(1);
    if (!row) return null;
    const [enriched] = await this.withAssignments([row]);
    return enriched || null;
  }

  async getByRole(role: string) {
    const rows = await this.buildQuery()
      .where(eq(staff.role, role))
      .orderBy(desc(staff.createdAt));
    return this.withAssignments(rows);
  }

  async getByStatus(status: string) {
    const rows = await this.buildQuery()
      .where(eq(staff.status, status))
      .orderBy(desc(staff.createdAt));
    return this.withAssignments(rows);
  }

  async getByIds(ids: string[]) {
    if (!ids || ids.length === 0) return [];
    const rows = await this.buildQuery().where(inArray(staff.id, ids));
    return this.withAssignments(rows);
  }

  // ---------- fingerprint device PINs ----------

  /** The staff members holding these device PINs, with what a scan needs to count. */
  async getByDeviceUserIds(deviceUserIds: string[]) {
    if (!deviceUserIds.length) return [];
    return this.db.select({
      id: staff.id,
      deviceUserId: staff.deviceUserId,
      status: staff.status,
      hireDate: staff.hireDate,
      endDate: staff.endDate,
      compensationMode: staff.compensationMode,
      attendanceExempt: staff.attendanceExempt,
      teacherId: teachers.id,
    })
      .from(staff)
      .leftJoin(teachers, eq(teachers.staffId, staff.id))
      .where(inArray(staff.deviceUserId, deviceUserIds));
  }

  /** Every staff member holding a device PIN. */
  async getLinkedToDevice() {
    return this.db.select({
      id: staff.id, name: staff.name, role: staff.role, compensationMode: staff.compensationMode,
      deviceUserId: staff.deviceUserId, attendanceExempt: staff.attendanceExempt,
    })
      .from(staff)
      .where(isNotNull(staff.deviceUserId));
  }

  async findNameById(id: string) {
    const [row] = await this.db.select({ id: staff.id, name: staff.name })
      .from(staff).where(eq(staff.id, id)).limit(1);
    return row ?? null;
  }

  async findNameByDeviceUserId(deviceUserId: string) {
    const [row] = await this.db.select({ id: staff.id, name: staff.name })
      .from(staff).where(eq(staff.deviceUserId, deviceUserId)).limit(1);
    return row ?? null;
  }

  async setDeviceUserId(id: string, deviceUserId: string) {
    await this.db.update(staff).set({ deviceUserId }).where(eq(staff.id, id));
  }

  async clearDeviceUserId(deviceUserId: string) {
    await this.db.update(staff).set({ deviceUserId: null }).where(eq(staff.deviceUserId, deviceUserId));
  }

  /** Staff who work on `date` (active or on leave, hired, not yet left), with their pay rule. */
  async getWorkingOn(date: string) {
    return this.db.select({ id: staff.id, compensationMode: staff.compensationMode })
      .from(staff)
      .where(and(
        inArray(staff.status, ['active', 'onLeave']),
        eq(staff.attendanceExempt, false),
        lte(staff.hireDate, date),
        or(isNull(staff.endDate), gte(staff.endDate, date)),
      ));
  }

  /** Active staff with a device PIN who work on `date` (hired, not yet left). */
  async getOnDeviceWorkingOn(date: string) {
    return this.db.select({ id: staff.id, teacherId: teachers.id, compensationMode: staff.compensationMode })
      .from(staff)
      .leftJoin(teachers, eq(teachers.staffId, staff.id))
      .where(and(
        isNotNull(staff.deviceUserId),
        eq(staff.attendanceExempt, false),
        eq(staff.status, 'active'),
        lte(staff.hireDate, date),
        or(isNull(staff.endDate), gte(staff.endDate, date)),
      ));
  }

  async getLinkedTeacher(staffId: string) {
    const [row] = await this.db
      .select({ id: teachers.id })
      .from(teachers)
      .where(eq(teachers.staffId, staffId))
      .limit(1);
    return row ?? null;
  }

  /** Records other modules keep for this staff member; a delete would erase or orphan them. */
  async countRecordedHistory(staffId: string) {
    const [[pay], [marks], [duties], [vehicles]] = await Promise.all([
      this.db.select({ count: count() }).from(payslips).where(eq(payslips.staffId, staffId)),
      this.db.select({ count: count() }).from(attendance).where(eq(attendance.staffId, staffId)),
      this.db.select({ count: count() }).from(routineDuties).where(eq(routineDuties.staffId, staffId)),
      this.db.select({ count: count() }).from(vehicleAssignments)
        .innerJoin(drivers, eq(vehicleAssignments.driverId, drivers.id))
        .where(eq(drivers.staffId, staffId)),
    ]);
    return { payslips: pay.count, attendance: marks.count, duties: duties.count, vehicleAssignments: vehicles.count };
  }

  /** Whether this person keeps files in their documents, which go with their record. */
  async hasFiles(staffId: string) {
    return (await this.db.select({ id: teacherFiles.id }).from(teacherFiles).where(eq(teacherFiles.staffId, staffId)).limit(1)).length > 0;
  }

  async getLinkedDriver(staffId: string) {
    const [row] = await this.db
      .select({ id: drivers.id })
      .from(drivers)
      .where(eq(drivers.staffId, staffId))
      .limit(1);
    return row ?? null;
  }

  async create(data: typeof staff.$inferInsert) {
    const [row] = await this.db.insert(staff).values(data).returning();
    return row;
  }

  async update(id: string, data: Partial<typeof staff.$inferInsert>) {
    const [row] = await this.db
      .update(staff)
      .set(data)
      .where(eq(staff.id, id))
      .returning();
    return row;
  }

  async delete(id: string) {
    const [row] = await this.db.delete(staff).where(eq(staff.id, id)).returning();
    return row;
  }

  /**
   * Every staff row and its login, as the student and parent resets do. The
   * seed reset keeps the administrator, so an admin login linked to staff stays.
   */
  async deleteAll() {
    const logins = await this.db.select({ id: users.id }).from(staff)
      .innerJoin(users, eq(users.id, staff.userId))
      .leftJoin(roles, eq(roles.id, users.roleId))
      .where(or(isNull(roles.name), ne(roles.name, 'admin')));
    const deleted = await this.db.delete(staff).returning();
    if (logins.length > 0) {
      await this.db.delete(users).where(inArray(users.id, logins.map(({ id }) => id)));
    }
    return deleted;
  }
}
