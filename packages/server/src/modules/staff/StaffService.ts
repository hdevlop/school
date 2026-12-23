import { capitalizeOptionalPersonName } from '@sms/contracts';
import { Events, EventService, Service, Transaction } from '../../najm';
import { customAlphabet, nanoid } from 'nanoid';

import { AuthService, UserService } from '../../auth';
import { StorageService } from 'najm-storage';
import { getStaffAvatar, isDefaultStaffAvatar } from '@sms/contracts';
import { resolveUserPassword, isSeeding } from '../../shared/userPassword';
import { DriverRepository } from '../transport/drivers/DriverRepository';
import { VehicleAssignmentRepository } from '../transport/vehicleAssignments/VehicleAssignmentRepository';
import { VehicleAssignmentService } from '../transport/vehicleAssignments/VehicleAssignmentService';
import { getBusinessDateOnly } from '../../shared/businessDate';
import { legacyPhotoFileName, photoFileName } from '../../shared/photos';
import { PhotoService } from '../photos/PhotoService';
import { StaffAssignmentRepository } from './StaffAssignmentRepository';
import { StaffRepository } from './StaffRepository';
import { StaffValidator, type StaffActor } from './StaffValidator';
import type { CreateStaffDto, DeleteBulkStaffDto, UpdateStaffDto } from './StaffDto';

const employeeCodeId = customAlphabet('0123456789', 6);

// role -> support sub-resource handler (plan §7). Driver is the only structured
// support table in v1; new roles register a handler here, never a new module.
interface RoleSupportHandler {
  create(staffId: string, profile: Record<string, any>): Promise<void>;
  update(staffId: string, profile: Record<string, any>): Promise<void>;
}

@Service()
export class StaffService {
  @Events() private events!: EventService;

  private readonly roleSupport: Record<string, RoleSupportHandler>;

  constructor(
    private staffRepository: StaffRepository,
    private staffValidator: StaffValidator,
    private userService: UserService,
    private authService: AuthService,
    private storage: StorageService,
    private driverRepository: DriverRepository,
    private staffAssignmentRepository: StaffAssignmentRepository,
    private vehicleAssignmentRepository: VehicleAssignmentRepository,
    private vehicleAssignments: VehicleAssignmentService,
    private photos: PhotoService,
  ) {
    this.roleSupport = {
      driver: {
        create: async (staffId, profile) => {
          await this.driverRepository.create({
            id: profile.id ?? nanoid(5),
            staffId,
            licenseNumber: profile.licenseNumber,
            licenseType: profile.licenseType,
            licenseExpiry: profile.licenseExpiry,
            yearsOfExperience: profile.yearsOfExperience ?? null,
            notes: profile.notes ?? null,
          });
        },
        update: async (staffId, profile) => {
          const existing = await this.driverRepository.getByStaffId(staffId);
          const patch: Record<string, any> = {};
          for (const key of ['licenseNumber', 'licenseType', 'licenseExpiry', 'yearsOfExperience', 'notes']) {
            if (profile[key] !== undefined) patch[key] = profile[key];
          }
          if (existing) {
            if (Object.keys(patch).length > 0) await this.driverRepository.update(existing.id, patch);
          } else if (patch.licenseNumber) {
            await this.roleSupport.driver.create(staffId, profile);
          }
        },
      },
    };
  }

  /** An uploaded photo shrunk as it is stored (shared/photos); a stored path or nothing as it was. */
  private async shrunk<T>(image: T) {
    return image instanceof Blob ? await this.photos.shrink(image, 'staff') : image;
  }

  private async provisionUser(data: CreateStaffDto, staffId: string) {
    this.staffValidator.ensureLoginEmail(data.email);
    const image = await this.storage.processFile('staff', await this.shrunk(data.image), {
      filePath: photoFileName(staffId, 'avatar'),
      fallback: getStaffAvatar(data.role, data.gender),
    });
    const role = await this.staffValidator.ensureRoleExists(data.role);
    this.staffValidator.ensureAppAccessRole(role.accessRoleId);
    // Live staff logins wait for approval. A random, undisclosed password
    // provisions the pending account without minting a link or sending mail.
    // Approval uses the audited access command to send the activation invite.
    const seed = isSeeding();
    const password = seed ? resolveUserPassword(data.password) : `${nanoid(32)}Aa1!`;
    const account = {
      id: data.userId || undefined,
      email: data.email,
      name: data.name,
      image,
      roleId: role.accessRoleId!,
    };
    const user = await this.authService.provisionUser({ ...account, password, status: seed ? 'active' : 'pending' });
    return { userId: user.id as string, invitationPending: seed ? undefined : true };
  }

  // Driver assignments live in the transport vehicle_assignments table, keyed by the
  // driver row (not staffId). Resolve the driver row first, then link the vehicle.
  private async linkDriverVehicle(staffId: string, assignments?: Record<string, any>[]) {
    const vehicleIds = (assignments ?? [])
      .map((assignment) => assignment.vehicleId)
      .filter((id): id is string => Boolean(id));
    if (vehicleIds.length === 0) return;

    const driver = await this.driverRepository.getByStaffId(staffId);
    if (!driver) return;
    for (const vehicleId of vehicleIds) {
      await this.vehicleAssignments.createDriverFromToday(vehicleId, driver.id);
    }
  }

  // An edit names the driver's current vehicle. It used to delete every year's
  // vehicle assignments and insert the vehicles again as active from today, so
  // ended assignments came back as current ones. Ended rows sent back with the
  // form are left alone; a different vehicle is a reassignment from today.
  private async syncDriverVehicle(staffId: string, assignments: Record<string, any>[]) {
    const vehicleIds = [...new Set(assignments
      .filter((assignment) => !assignment.status || assignment.status === 'active')
      .map((assignment) => assignment.vehicleId)
      .filter((id): id is string => Boolean(id)))];
    this.staffValidator.ensureOneCurrentVehicle(vehicleIds);
    const driver = await this.driverRepository.getByStaffId(staffId);
    if (!driver || !vehicleIds.length) return;
    await this.vehicleAssignments.assignDriverFromToday(driver.id, vehicleIds[0]);
  }

  private async deleteDriverProfile(staffId: string) {
    const driver = await this.driverRepository.getByStaffId(staffId);
    if (!driver) return null;

    await this.vehicleAssignmentRepository.deleteByDriverIdAcrossYears(driver.id);
    return await this.driverRepository.delete(driver.id);
  }

  async getAll() {
    return await this.staffRepository.getAll();
  }

  async getAttendanceRoster(date?: string) {
    // The school's day, not the server clock's.
    return await this.staffRepository.getAttendanceRoster(date ?? getBusinessDateOnly());
  }

  async getById(id: string) {
    return this.staffValidator.ensureExists(id);
  }

  async getByEmployeeCode(employeeCode: string) {
    const row = await this.staffRepository.getByEmployeeCode(employeeCode);
    return this.staffValidator.ensureStaffRecord(row);
  }

  async getByRole(role: string) {
    return await this.staffRepository.getByRole(role);
  }

  async getByCin(cin: string) {
    const row = await this.staffRepository.getByCin(cin);
    return this.staffValidator.ensureStaffRecord(row);
  }

  async getByUserId(userId: string) {
    return await this.staffRepository.getByUserId(userId);
  }

  /**
   * What a staff member sees of their own record, or null for an account with
   * none. Listed field by field: pay, bank, medical and emergency details and
   * the notes written about them stay behind `read:staff`.
   */
  async getOwnProfile(userId: string) {
    const row = await this.staffRepository.getByUserId(userId);
    if (!row) return null;
    return {
      employeeCode: row.employeeCode,
      phone: row.phone,
      roleLabel: row.roleLabel,
      roleLabels: row.roleLabels,
      department: row.department,
      shift: row.shift,
      employmentType: row.employmentType,
      hireDate: row.hireDate,
      status: row.status,
      assignments: row.assignments
        .filter((assignment) => assignment.current)
        .map(({ notes: _notes, ...assignment }) => assignment),
    };
  }

  async generateEmployeeCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = `EMP-${employeeCodeId()}`;
      if (!await this.staffRepository.getByEmployeeCode(code)) return code;
    }
    throw new Error('Unable to generate a unique employee code');
  }

  /** The login role of an account a staff row points at, if it still exists. */
  private async loginRoleId(userId: string | null | undefined) {
    if (!userId) return null;
    return (await this.userService.getAuthRecordById(userId))?.roleId ?? null;
  }

  /**
   * A job title decides the login role, so changing the title moves the login
   * with it to the new title's role. A title that grants none is refused until
   * the login is removed. A staff member with no login gets a pending one, as
   * on create.
   */
  private async moveLogin(existing: { id: string; userId: string | null; email: string | null }, data: UpdateStaffDto) {
    const { accessRoleId } = await this.staffValidator.ensureRoleExists(data.role!);
    if (!existing.userId) {
      const email = data.email || existing.email;
      if (!accessRoleId || !email) return {};
      return this.provisionUser({ ...existing, ...data, email } as CreateStaffDto, existing.id);
    }

    this.staffValidator.ensureNoLoginForTitle(accessRoleId);
    const currentRoleId = await this.loginRoleId(existing.userId);
    if (accessRoleId !== currentRoleId) await this.userService.update(existing.userId, { roleId: accessRoleId });
    return {};
  }

  @Transaction()
  async create(data: CreateStaffDto, actor?: StaffActor) {
    // One way to write every name, from any caller (forms, imports, seeding).
    data = { ...data, name: capitalizeOptionalPersonName(data.name) };
    await this.staffValidator.ensureCinUnique(data.cin);
    await this.staffValidator.ensureEmployeeCodeUnique(data.employeeCode);
    await this.staffValidator.ensureEmailUnique(data.email);
    await this.staffValidator.ensureRoleExists(data.role);

    const employeeCode = data.employeeCode || (await this.generateEmployeeCode());

    const staffId = data.id || nanoid(5);
    if (data.role === 'driver') {
      this.staffValidator.ensureDriverProfile(data.profile);
    }
    this.staffValidator.ensureAssignments(data.role, data.assignments);

    // Prepare a pending login when the role grants app access and has an email.
    // Roles without an accessRoleId (e.g. cleaner) stay login-less.
    // A supplied userId (e.g. teachers, which create their user first) is used as-is.
    let userId: string | null = null;
    let invitationPending: boolean | undefined;
    if (data.userId) {
      userId = data.userId;
    } else if (data.email) {
      const accessRole = await this.staffValidator.ensureRoleExists(data.role);
      if (accessRole.accessRoleId) {
        await this.staffValidator.ensureCanManageLogin(actor, accessRole.accessRoleId);
        ({ userId, invitationPending } = await this.provisionUser(data, staffId));
      }
    }

    const staffRow = await this.staffRepository.create({
      id: staffId,
      userId,
      employeeCode,
      name: data.name,
      nameAr: data.nameAr || null,
      email: data.email || null,
      cin: data.cin || null,
      gender: data.gender,
      phone: data.phone || null,
      address: data.address,
      medicalConditions: data.medicalConditions || null,
      role: data.role,
      department: data.department || null,
      compensationMode: data.compensationMode || 'monthly',
      salary: data.salary != null ? String(data.salary) : null,
      hourlyRate: data.hourlyRate != null ? String(data.hourlyRate) : null,
      workloadHours: data.workloadHours ?? null,
      shift: data.shift ?? null,
      employmentType: data.employmentType,
      hireDate: data.hireDate,
      endDate: data.endDate || null,
      status: data.status,
      bankAccount: data.bankAccount || null,
      emergencyContact: data.emergencyContact,
      emergencyPhone: data.emergencyPhone || null,
    });

    const support = this.roleSupport[data.role];
    if (support && data.profile && Object.keys(data.profile).length > 0) {
      await support.create(staffRow.id, data.profile);
    }

    if (data.role === 'driver') {
      await this.linkDriverVehicle(staffRow.id, data.assignments);
    } else if (data.assignments?.length) {
      await this.staffAssignmentRepository.createForRole(data.role, staffRow.id, data.assignments);
    }

    return invitationPending ? { ...staffRow, invitationPending } : staffRow;
  }

  @Transaction()
  async update(id: string, data: UpdateStaffDto, actor?: StaffActor) {
    // One way to write every name, from any caller (forms, imports, seeding).
    data = { ...data, name: capitalizeOptionalPersonName(data.name) };
    const existing = await this.staffValidator.ensureExists(id);
    if (data.employeeCode) {
      await this.staffValidator.ensureEmployeeCodeUnique(data.employeeCode, id);
    }
    if (data.cin) {
      await this.staffValidator.ensureCinUnique(data.cin, id);
    }
    if (data.email) {
      await this.staffValidator.ensureEmailUnique(data.email, id);
    }
    if (data.role) {
      await this.staffValidator.ensureRoleExists(data.role);
    }
    if (data.assignments) {
      this.staffValidator.ensureAssignments(data.role ?? existing.role, data.assignments);
    }
    const roleChanged = data.role !== undefined && data.role !== existing.role;
    if (roleChanged) this.staffValidator.ensureCanChangeJobTitle(actor, existing.userId);

    const update: Record<string, any> = {};
    if (data.userId !== undefined) update.userId = data.userId || null;
    if (data.name !== undefined) update.name = data.name;
    if (data.nameAr !== undefined) update.nameAr = data.nameAr || null;
    if (data.email !== undefined) update.email = data.email || null;
    if (data.cin !== undefined) update.cin = data.cin || null;
    if (data.gender !== undefined) update.gender = data.gender;
    if (data.phone !== undefined) update.phone = data.phone || null;
    if (data.address !== undefined) update.address = data.address;
    if (data.medicalConditions !== undefined) update.medicalConditions = data.medicalConditions || null;
    if (data.role !== undefined) update.role = data.role;
    if (data.department !== undefined) update.department = data.department || null;
    if (data.compensationMode !== undefined) update.compensationMode = data.compensationMode;
    if (data.salary !== undefined) update.salary = data.salary != null ? String(data.salary) : null;
    if (data.hourlyRate !== undefined) update.hourlyRate = data.hourlyRate != null ? String(data.hourlyRate) : null;
    if (data.workloadHours !== undefined) update.workloadHours = data.workloadHours ?? null;
    if (data.shift !== undefined) update.shift = data.shift ?? null;
    if (data.employmentType !== undefined) update.employmentType = data.employmentType;
    if (data.hireDate !== undefined) update.hireDate = data.hireDate;
    if (data.endDate !== undefined) update.endDate = data.endDate || null;
    if (data.status !== undefined) update.status = data.status;
    if (data.bankAccount !== undefined) update.bankAccount = data.bankAccount || null;
    if (data.emergencyContact !== undefined) update.emergencyContact = data.emergencyContact;
    if (data.emergencyPhone !== undefined) update.emergencyPhone = data.emergencyPhone || null;
    if (data.employeeCode !== undefined) update.employeeCode = data.employeeCode;

    const today = getBusinessDateOnly();
    if (roleChanged) {
      if (existing.role === 'driver') {
        const history = await this.staffRepository.countRecordedHistory(id);
        this.staffValidator.ensureDriverRoleChangeKeepsHistory(history.vehicleAssignments);
        await this.deleteDriverProfile(id);
      } else {
        // The old role's assignments end today and stay in the history.
        await this.staffAssignmentRepository.endCurrentForRole(existing.role, id, today);
      }
    }
    const login: { userId?: string; invitationPending?: boolean } = roleChanged
      ? await this.moveLogin(existing, data)
      : {};
    if (login.userId) update.userId = login.userId;

    if (existing.userId && data.email && data.email !== existing.email) {
      // A new email is where that account's password reset is sent.
      await this.staffValidator.ensureCanManageLogin(actor, await this.loginRoleId(existing.userId));
      await this.userService.update(existing.userId, { email: data.email });
    }

    // Existing accounts may store a bundled illustration as their image URL.
    // Recompute that default when identity changes, but keep uploaded photos.
    const imageInput = data.image !== undefined ? data.image : existing.image;
    const usesDefaultImage = !imageInput || isDefaultStaffAvatar(imageInput);
    if (existing.userId && (data.image !== undefined || (usesDefaultImage && (data.gender !== undefined || roleChanged)))) {
      // Multipart validation restores the uploaded File the DTO types as a string.
      const uploaded = !usesDefaultImage && (imageInput as unknown) instanceof Blob;
      const image = await this.storage.processFile('staff', usesDefaultImage ? null : await this.shrunk(imageInput), {
        filePath: photoFileName(id, 'avatar'),
        fallback: getStaffAvatar(data.role ?? existing.role, data.gender ?? existing.gender),
      });
      // A photo uploaded before photos were shrunk is stored under its old name.
      if (uploaded) await this.storage.delete('staff', legacyPhotoFileName(id, 'avatar')).catch(() => {});
      await this.userService.update(existing.userId, { image });
    }

    // An edit of assignments alone changes no staff column.
    const row = Object.keys(update).length ? await this.staffRepository.update(id, update) : existing;

    const support = this.roleSupport[data.role ?? row.role];
    if (support && data.profile && Object.keys(data.profile).length > 0) {
      if ((data.role ?? row.role) === 'driver') {
        const existing = await this.driverRepository.getByStaffId(id);
        this.staffValidator.ensureDriverProfile(data.profile, Boolean(existing));
      }
      await support.update(id, data.profile);
    }

    if (data.assignments) {
      const effectiveRole = data.role ?? row.role;
      if (effectiveRole === 'driver') {
        await this.syncDriverVehicle(id, data.assignments);
      } else {
        await this.staffAssignmentRepository.syncCurrentForRole(effectiveRole, id, data.assignments, today);
      }
    }

    return { ...row, ...login };
  }

  /**
   * A new job title, for a caller taking the person out of the old one
   * (TeacherService.changeJobTitle drops the teacher profile in the same
   * transaction). A title with no app access keeps no login: on the Staff page
   * the admin deletes it on the Users page first, here `removeLogin` is that
   * same deliberate choice, and without it the change is refused.
   */
  @Transaction()
  async changeJobTitle(id: string, role: string, actor: StaffActor | undefined, { removeLogin = false } = {}) {
    const existing = await this.staffValidator.ensureExists(id);
    this.staffValidator.ensureCanChangeJobTitle(actor, existing.userId);
    const { accessRoleId } = await this.staffValidator.ensureRoleExists(role);
    if (existing.userId && !accessRoleId) {
      this.staffValidator.ensureLoginRemovalConfirmed(removeLogin);
      await this.staffValidator.ensureCanManageLogin(actor, await this.loginRoleId(existing.userId));
      // staff.user_id is `set null`: the update below reads a staff member with no login.
      await this.userService.delete(existing.userId);
    }
    return this.update(id, { role }, actor);
  }

  @Transaction()
  async delete(id: string, options: { allowLinked?: boolean } = {}, actor?: StaffActor) {
    const staffMember = await this.staffValidator.ensureExists(id);
    // Deleting the staff row deletes its login too.
    await this.staffValidator.ensureCanManageLogin(actor, await this.loginRoleId(staffMember.userId));

    // Repository access resolves to the active Najm transaction. This matters when
    // TeacherService/DriverService has just removed the linked profile in that same
    // transaction; a raw database connection would still see the uncommitted row.
    const linkedTeacher = await this.staffRepository.getLinkedTeacher(id);
    const linkedDriver = await this.staffRepository.getLinkedDriver(id);

    // A teacher keeps its own academic workflow. A driver profile belongs to the
    // staff member and is removed below, unless it has vehicle history. The
    // drivers routes answer 410 and send deletes here, so refusing every
    // driver left none deletable.
    this.staffValidator.ensureDeletionAllowed(Boolean(linkedTeacher), options.allowLinked);
    this.staffValidator.ensureNoRecordedHistory(await this.staffRepository.countRecordedHistory(id));
    // A teacher's own deletion (`allowLinked`) has already told how many go with it.
    if (!options.allowLinked) this.staffValidator.ensureNoFiles(await this.staffRepository.hasFiles(id));

    // Role assignment FKs are onDelete: 'restrict', so clear them first.
    await this.staffAssignmentRepository.deleteAllForStaff(id);
    if (linkedDriver) {
      await this.deleteDriverProfile(id);
    }

    const deleted = await this.staffRepository.delete(id);
    if (staffMember.userId) {
      await this.userService.delete(staffMember.userId);
    }
    for (const name of [photoFileName(id, 'avatar'), legacyPhotoFileName(id, 'avatar')]) {
      this.storage.delete('staff', name).catch(() => {});
    }
    return deleted;
  }

  async deleteBulk(ids: DeleteBulkStaffDto, actor?: StaffActor) {
    const results = await Promise.all(ids.map((id) => this.delete(id, {}, actor)));
    return { deletedCount: results.length };
  }

  async deleteAll() {
    return await this.staffRepository.deleteAll();
  }

  @Transaction()
  async clearAssignmentsForSeedReset() {
    return this.staffAssignmentRepository.clearForSeedReset();
  }
}
