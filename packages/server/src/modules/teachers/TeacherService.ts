import { capitalizeOptionalPersonName } from '@sms/contracts';
import { Service, Transaction, Events, EventService } from '../../najm';
import { TeacherRepository } from './TeacherRepository';
import { TeacherValidator } from './TeacherValidator';
import { AuthService, UserService } from '../../auth';
import { SessionInvalidationService } from 'najm-auth';
import { StorageService } from 'najm-storage';
import { formatDate, isEmpty, pickProps } from '../../shared';
import { resolveUserPassword, isSeeding } from '../../shared/userPassword';
import { loginIdentity, loginIdentityUpdate } from '../../shared/loginIdentity';
import { nanoid } from 'nanoid';
import { StaffService } from '../staff/StaffService';
import type { StaffActor } from '../staff/StaffValidator';
import type { ResolvedAcademicYear } from '../academicYears/AcademicYearValidator';
import { Year } from '../academicYears/requestYear';
import { eq } from 'drizzle-orm';
import { teachers as teachersTable, staff as staffTable } from '../../database/schema';
import { db } from '../../database/db';
import type {
  AssignClassDto,
  ChangeTeacherJobTitleDto,
  CreateTeacherDto,
  CreateTeachersBulkDto,
  DeleteBulkTeacherDto,
  TeacherAssignmentDto,
  UnassignClassDto,
  UpdateOwnTeacherProfileDto,
  UpdateTeacherDto,
} from './TeacherDto';

@Service()
export class TeacherService {
  @Events() private events!: EventService;
  @Year() private readonly year!: ResolvedAcademicYear;


  constructor(
    private teacherRepository: TeacherRepository,
    private teacherValidator: TeacherValidator,
    private userService: UserService,
    private authService: AuthService,
    private storage: StorageService,
    private staffService: StaffService,
    private sessions: SessionInvalidationService,
  ) { }

  /** Resolve the authenticated account through this module's owned repository. */
  async getMyIdentity(userId: string) {
    const record = await this.teacherRepository.getByUserId(userId);
    return { id: record?.id ?? null, name: record?.name ?? null };
  }

  /** The details a teacher may change themselves (updateOwnTeacherProfileDto), as they are now. */
  async getOwnProfile(userId: string) {
    const teacher = this.teacherValidator.ensureOwnRecord(await this.teacherRepository.getByUserId(userId));
    return {
      name: teacher.name,
      nameAr: teacher.nameAr,
      cin: teacher.cin,
      phone: teacher.phone,
      address: teacher.address,
      academicDegrees: teacher.academicDegrees,
      emergencyContact: teacher.emergencyContact,
      emergencyPhone: teacher.emergencyPhone,
      // With no email the phone is the login (shared/loginIdentity).
      phoneIsLogin: !teacher.email,
    };
  }

  @Transaction()
  async updateOwnProfile(userId: string, data: UpdateOwnTeacherProfileDto) {
    const teacher = this.teacherValidator.ensureOwnRecord(await this.teacherRepository.getByUserId(userId));
    this.teacherValidator.ensureLoginPhoneKept(data.phone, teacher);
    await this.teacherValidator.ensurePhoneUnique(data.phone, teacher.id);

    // Named one by one, whatever the caller passes: nothing else is theirs to write.
    const staffData = pickProps(data, ['name', 'nameAr', 'cin', 'phone', 'address', 'emergencyContact', 'emergencyPhone']);
    // Staff checks the CIN against every staff member, not only teachers.
    if (Object.keys(staffData).length > 0) await this.staffService.update(teacher.staffId, staffData);
    // The account carries the name too. The sign-in keeps a copy of the account
    // that a new name does not clear, so access tokens are renewed; the session
    // itself stays, and repeats this after the commit.
    if (data.name !== undefined) {
      await this.userService.update(teacher.userId, { name: data.name });
      await this.sessions.invalidateAccessTokens(teacher.userId);
    }
    if (data.academicDegrees !== undefined) {
      await this.teacherRepository.update(teacher.id, { academicDegrees: data.academicDegrees });
    }
    return this.getOwnProfile(userId);
  }


  async getAll() {
    return await this.teacherRepository.getAll();
  }

  async getCount() {
    return await this.teacherRepository.getCount();
  }

  async getOwnedCount() {
    return await this.teacherRepository.getOwnedCount();
  }

  async getById(id: string) {
    return this.teacherValidator.ensureExists(id);
  }

  async getByCin(cin: string) {
    return this.teacherValidator.ensureCinExists(cin);
  }

  async getByEmail(email: string) {
    return this.teacherValidator.ensureEmailExists(email);
  }

  async getByPhone(phone: string) {
    return this.teacherValidator.ensurePhoneExists(phone);
  }

  async getBySpecialization(specialization: string) {
    return await this.teacherRepository.getBySpecialization(specialization);
  }

  async getClasses(id: string) {
    await this.teacherValidator.ensureExists(id);
    return await this.teacherRepository.getClasses(id);
  }

  async getStudents(id: string, onDate?: string, role?: string) {
    await this.teacherValidator.ensureExists(id);
    if (onDate) {
      // Assignment rows have no valid-from/to dates yet. Until those dates are
      // captured, this is an administrator review roster, not teacher access.
      this.teacherValidator.ensureDatedRosterAccess(onDate, this.year, role);
    }
    return this.teacherRepository.getStudents(id, onDate);
  }

  async assignSubject(data: { teacherId: string; classId: string; sectionId: string; subjectId: string }) {
    await this.teacherValidator.ensureExists(data.teacherId);
    await this.teacherValidator.ensureAssignmentsValid([{
      classId: data.classId,
      sectionIds: [data.sectionId],
      subjectIds: [data.subjectId],
    }]);

    const existing = await this.teacherRepository.findAssignment(
      data.teacherId, data.sectionId, data.subjectId,
    );
    if (existing) return existing;

    return await this.teacherRepository.createAssignment({
      teacherId: data.teacherId,
      classId: data.classId,
      sectionId: data.sectionId,
      subjectId: data.subjectId,
    });
  }

  async unassignSubject(data: { teacherId: string; sectionId: string; subjectId: string }) {
    await this.teacherValidator.ensureExists(data.teacherId);

    const deleted = await this.teacherRepository.deleteAssignment(
      data.teacherId, data.sectionId, data.subjectId,
    );
    return this.teacherValidator.ensureAssignmentDeleted(deleted);
  }

  async assignClass(data: AssignClassDto) {
    await this.teacherValidator.ensureExists(data.teacherId);

    const sections = await this.teacherRepository.getClassSections(data.classId);
    await this.teacherValidator.ensureAssignmentsValid([{
      classId: data.classId,
      sectionIds: sections.map((section) => section.id),
      subjectIds: [data.subjectId],
    }]);

    this.teacherValidator.ensureClassSections(sections);

    const assignments = [];
    for (const section of sections) {
      const existing = await this.teacherRepository.findAssignment(
        data.teacherId, section.id, data.subjectId,
      );
      if (existing) {
        assignments.push(existing);
        continue;
      }

      assignments.push(await this.teacherRepository.createAssignment({
        teacherId: data.teacherId,
        classId: data.classId,
        sectionId: section.id,
        subjectId: data.subjectId,
      }));
    }

    return {
      assignedCount: assignments.length,
      assignments,
    };
  }

  async unassignClass(data: UnassignClassDto) {
    await this.teacherValidator.ensureExists(data.teacherId);
    await this.teacherValidator.ensureAssignmentsValid([{
      classId: data.classId,
      sectionIds: [],
      subjectIds: data.subjectId ? [data.subjectId] : [],
    }]);

    const deleted = await this.teacherRepository.deleteAssignmentsForClass(
      data.teacherId,
      data.classId,
      data.subjectId,
    );

    this.teacherValidator.ensureAssignmentsDeleted(deleted);

    return {
      unassignedCount: deleted.length,
      assignments: deleted,
    };
  }

  @Transaction()
  async create(data: CreateTeacherDto) {
    // One way to write every name, from any caller (forms, imports, seeding).
    data = { ...data, name: capitalizeOptionalPersonName(data.name) };
    this.teacherValidator.ensureInvitationEmail(data.email, data.password);
    if (data.userId) await this.teacherValidator.ensureUserIdUnique(data.userId);
    if (data.id) await this.teacherValidator.ensureIdUnique(data.id);
    await this.teacherValidator.ensureCinUnique(data.cin);
    await this.teacherValidator.ensureEmailUnique(data.email);
    await this.teacherValidator.ensurePhoneUnique(data.phone);
    await this.teacherValidator.ensureAssignmentsValid(data.assignments);

    const teacherId = data.id || nanoid(5);

    const genderSuffix = data.gender === 'F' ? 'female' : 'male';
    const image = await this.storage.processFile('teachers', data?.image, {
      filePath: `${teacherId}_avatar.png`,
      fallback: `/images/teacher_${genderSuffix}.png`,
    });

    // Seeding passes a password: the account is created active and silently.
    // The dashboard passes none: the account stays pending and the teacher is
    // emailed an activation link to /reset-password. Choosing a password there
    // verifies the email and activates the account, and while it is pending
    // Reset access re-sends the same invitation instead of a reset mail.
    const password = (isSeeding() ? resolveUserPassword(data.password) : data.password)?.trim();
    const account = {
      id: data.userId,
      name: data.name,
      ...loginIdentity(data),
      image,
      role: 'teacher',
    };
    const user = password
      ? await this.authService.provisionUser({ ...account, password })
      : await this.authService.inviteUser({ ...account, status: 'pending' });

    const staffMember = await this.staffService.create({
      userId: user.id,
      name: data.name,
      nameAr: data.nameAr,
      email: data.email,
      cin: data.cin,
      gender: data.gender,
      phone: data.phone,
      address: data.address,
      role: 'teacher',
      salary: data.salary,
      compensationMode: data.compensationMode || 'monthly',
      hourlyRate: data.hourlyRate,
      workloadHours: data.workloadHours,
      employmentType: data.employmentType,
      hireDate: formatDate(data.hireDate),
      status: data.status || 'active',
      bankAccount: data.bankAccount != null ? String(data.bankAccount) : undefined,
      emergencyContact: data.emergencyContact,
      emergencyPhone: data.emergencyPhone,
    });

    const teacher = await this.teacherRepository.create({
      id: teacherId,
      staffId: staffMember.id,
      specialization: data.specialization,
      yearsOfExperience: data.yearsOfExperience,
      academicDegrees: data.academicDegrees,
    });

    await this.processTeacherAssignments(teacher.id, data.assignments);

    const created = await this.teacherRepository.getById(teacher.id);
    // Only an invited account carries `emailSent`; the dashboard uses it to
    // say whether the activation mail left or must be re-sent.
    return 'emailSent' in user ? { ...created, emailSent: user.emailSent } : created;
  }

  @Transaction()
  async update(id: string, data: UpdateTeacherDto, actorRole?: string) {
    // One way to write every name, from any caller (forms, imports, seeding).
    data = { ...data, name: capitalizeOptionalPersonName(data.name) };
    // No 'password' here. A routine profile edit must not double as a
    // credential reset: that path has no audit, forces no replacement and
    // revokes no session. Recovery goes through the Reset access command.
    const USER_UPDATE_KEYS = [
      'name', 'image'
    ];

    const STAFF_UPDATE_KEYS = [
      'name', 'nameAr', 'cin', 'phone', 'address', 'gender', 'salary', 'compensationMode',
      'hourlyRate', 'hireDate', 'bankAccount', 'emergencyContact', 'emergencyPhone',
      'employmentType', 'workloadHours', 'status'
    ];

    const TEACHER_UPDATE_KEYS = [
      'specialization', 'yearsOfExperience', 'academicDegrees'
    ];

    const teacher = await this.teacherValidator.ensureExists(id);
    await this.teacherValidator.ensureCinUnique(data.cin, id);
    await this.teacherValidator.ensureEmailUnique(data.email, id);
    await this.teacherValidator.ensurePhoneUnique(data.phone, id);
    await this.teacherValidator.ensureAssignmentsValid(data.assignments);

    const userData = { ...pickProps(data, USER_UPDATE_KEYS), ...loginIdentityUpdate(data, teacher) };
    const staffData: Record<string, any> = pickProps(data, STAFF_UPDATE_KEYS);
    const teacherData = pickProps(data, TEACHER_UPDATE_KEYS);
    if (staffData.hireDate !== undefined) staffData.hireDate = formatDate(staffData.hireDate);

    if (data.image !== undefined) {
      const genderSuffix = data.gender === 'F' ? 'female' : 'male';
      userData.image = await this.storage.processFile('teachers', data.image, {
        filePath: `${id}_avatar.png`,
        fallback: `/images/teacher_${genderSuffix}.png`,
      });
    }

    if (Object.keys(userData).length > 0) {
      await this.userService.update(teacher.userId, userData);
    }
    if (Object.keys(staffData).length > 0) {
      await this.staffService.update(teacher.staffId, { ...staffData, role: 'teacher' });
    }
    if (Object.keys(teacherData).length > 0) {
      await this.teacherRepository.update(id, teacherData);
    }
    // The edit form sends the year's whole list: absent leaves it alone, an
    // empty list removes every assignment of the year.
    if (data.assignments !== undefined) {
      await this.replaceTeacherAssignments(id, data.assignments, actorRole);
    }
    return await this.teacherRepository.getById(id);
  }

  @Transaction()
  async delete(id: string, actorRole?: string) {
    const teacher = await this.teacherValidator.ensureExists(id);
    await this.teacherValidator.ensureDeletionAllowed(id, actorRole);
    // An administrator's deletion takes what the teacher recorded with it, in
    // every year (the confirmation counted it, see deletionImpact). Then the
    // teacher FK removes teaching assignments in every year. All of it and the
    // linked staff/login deletion share the transaction; a refusal rolls it all back.
    if (actorRole === 'admin') await this.teacherRepository.eraseRecordedHistory(id);
    const deletedTeacher = await this.teacherRepository.delete(id);
    if (teacher.staffId) await this.staffService.delete(teacher.staffId, { allowLinked: true });
    this.storage.delete('teachers', `${id}_avatar.png`).catch(() => {});
    return deletedTeacher;
  }

  /**
   * Moves someone added as a teacher by mistake to their real job title: the
   * teacher profile goes and the staff member stays, with their employee code,
   * payslips, staff attendance and duties, now on the Staff page. The staff
   * side decides who may and what becomes of the login
   * (StaffService.changeJobTitle), so its refusals come before any write.
   */
  @Transaction()
  async changeJobTitle(id: string, data: ChangeTeacherJobTitleDto, actor?: StaffActor) {
    const teacher = await this.teacherValidator.ensureExists(id);
    this.teacherValidator.ensureLeavesTeaching(data.role);
    await this.teacherValidator.ensureNeverTaught(id);
    const staffMember = await this.staffService.changeJobTitle(teacher.staffId, data.role, actor, { removeLogin: data.removeLogin });
    await this.teacherRepository.delete(id);
    return staffMember;
  }

  /** What deleting this teacher erases with them, in every year, for the confirmation to state. */
  async deletionImpact(id: string) {
    await this.teacherValidator.ensureExists(id);
    return this.teacherRepository.recordedHistory(id);
  }

  @Transaction()
  async deleteAll() {
    await this.teacherValidator.ensureNoAssignmentHistory();
    return this.clearForSeedReset();
  }

  @Transaction()
  async clearForSeedReset() {
    const linkedStaffIds = await db
      .select({ id: staffTable.id })
      .from(staffTable)
      .innerJoin(teachersTable, eq(teachersTable.staffId, staffTable.id));
    const result = await this.teacherRepository.deleteAll();
    for (const { id } of linkedStaffIds) {
      await this.staffService.delete(id);
    }
    return result;
  }

  async createBulk(teachersData: CreateTeachersBulkDto) {
    const createdTeachers = [];

    for (const [index, teacherData] of teachersData.entries()) {
      try {
        const teacher = await this.create(teacherData);
        createdTeachers.push(teacher);
      } catch (error: any) {
        if (error?.status === 409) continue;
        const identifier = teacherData.cin || teacherData.id || teacherData.name || `at index ${index}`;
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to create teacher ${identifier}: ${message}`);
      }
    }
    return createdTeachers;
  }

  async deleteBulk(ids: DeleteBulkTeacherDto, actorRole?: string) {
    const results = await Promise.all(
      ids.map((id) => this.delete(id, actorRole))
    );
    return {
      deletedCount: results.length,
      deletedTeachers: results,
      deletedFees: results,
    };
  }

  private async processTeacherAssignments(teacherId: string, assignments?: TeacherAssignmentDto[]) {
    if (isEmpty(assignments)) return;

    for (const assignment of assignments) {
      const { classId, sectionIds, subjectIds } = assignment;

      for (const sectionId of sectionIds) {
        for (const subjectId of subjectIds) {
          await this.teacherRepository.createAssignment({
            classId,
            teacherId,
            subjectId,
            sectionId,
          });
        }
      }
    }
  }

  // Makes the selected year's assignments match the list: rows already there
  // keep their ids, missing ones are added and the rest removed. Other years
  // are not touched, since the repository reads and deletes inside the year.
  private async replaceTeacherAssignments(teacherId: string, assignments: TeacherAssignmentDto[], actorRole?: string) {
    const key = (row: { classId: string; sectionId: string; subjectId: string }) =>
      `${row.classId}|${row.sectionId}|${row.subjectId}`;

    const wanted = new Map<string, { classId: string; sectionId: string; subjectId: string }>();
    for (const { classId, sectionIds, subjectIds } of assignments) {
      for (const sectionId of sectionIds) {
        for (const subjectId of subjectIds) {
          const row = { classId, sectionId, subjectId };
          wanted.set(key(row), row);
        }
      }
    }

    const current = await this.teacherRepository.getAssignmentRows(teacherId);
    const currentKeys = new Set(current.map(key));

    // A removed assignment that records were kept under goes to the class's
    // vacant slot when an administrator removes it, records and all, for the
    // next teacher of the subject; anyone else is refused by name. The
    // update's transaction undoes whatever this loop did before a refusal.
    for (const row of current) {
      if (!wanted.has(key(row))) {
        const used = await this.teacherRepository.recordsUnderAssignment(teacherId, row.sectionId, row.subjectId);
        if (actorRole === 'admin' && used && Object.values(used.records).some((n) => n > 0)) {
          await this.teacherRepository.vacateAssignment(teacherId, row.sectionId, row.subjectId);
          continue;
        }
        this.teacherValidator.ensureAssignmentFree(used);
        await this.teacherRepository.deleteAssignment(teacherId, row.sectionId, row.subjectId);
      }
    }
    for (const [rowKey, row] of wanted) {
      if (!currentKeys.has(rowKey)) {
        await this.teacherRepository.createAssignment({ ...row, teacherId });
      }
    }
  }
}
