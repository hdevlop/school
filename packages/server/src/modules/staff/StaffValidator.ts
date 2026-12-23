import { PermissionService } from 'najm-auth';
import { matchPermission } from 'najm-auth/client';
import { hasRole } from '../../auth';
import { Err, I18n, Service } from '../../najm';
import { StaffRepository } from './StaffRepository';
import { StaffRoleRepository } from './roles/StaffRoleRepository';
import { isDateOnly } from '@sms/contracts/academic-years';
import { isSidebarPermission } from '@sms/contracts/access-control';
import { getBusinessDateOnly } from '../../shared/businessDate';

/** The signed-in user behind a staff request. In-process callers pass none. */
export type StaffActor = { permissions: string[]; role?: string; id?: string };

@Service()
export class StaffValidator {
  @I18n('staff.errors') private t!: (key: string, params?: Record<string, unknown>) => string;
  @I18n('staffRoles.errors') private roleT!: (key: string) => string;

  constructor(
    private staffRepository: StaffRepository,
    private staffRoleRepository: StaffRoleRepository,
    private permissionService: PermissionService,
  ) { }

  ensureLoginEmail(email?: string) {
    if (!email) Err(400, this.t('emailRequiredForLogin'));
  }

  ensureAppAccessRole(accessRoleId: string | null) {
    if (!accessRoleId) Err(400, this.t('roleHasNoAppAccess'));
  }

  /**
   * A staff record can create, re-address or remove a login. Its user may do
   * that only for a login role whose every permission they hold themselves,
   * so `create:staff` is never a way to mint an account stronger than its own.
   */
  async ensureCanManageLogin(actor: StaffActor | undefined, roleId: string | null | undefined) {
    if (!actor || !roleId) return;
    const granted = await this.permissionService.getPermissionsByRole(roleId);
    if (granted.some(({ name }) => !isSidebarPermission(name) && !matchPermission(actor.permissions, name))) {
      Err(403, this.t('loginBeyondActor'));
    }
  }

  /**
   * A job title decides the login role, so changing one stays with the admin,
   * like the titles themselves, and never on their own record: it would take
   * away the access they are using.
   */
  ensureCanChangeJobTitle(actor: StaffActor | undefined, staffUserId: string | null) {
    if (!actor) return;
    if (!hasRole(actor.role, 'ADMIN')) Err(403, this.t('jobTitleAdminOnly'));
    if (staffUserId && staffUserId === actor.id) Err(403, this.t('ownJobTitle'));
  }

  /** A title with no app access cannot keep a login; the admin removes it first, on purpose. */
  ensureNoLoginForTitle(accessRoleId: string | null) {
    if (!accessRoleId) Err(409, this.t('removeLoginFirst'));
  }

  /** The same choice made in one step (StaffService.changeJobTitle): the caller says the login goes. */
  ensureLoginRemovalConfirmed(removeLogin?: boolean) {
    if (!removeLogin) Err(409, this.t('confirmLoginRemoval'));
  }

  ensureDriverProfile(profile?: Record<string, any>, partial = false) {
    if (!profile) {
      if (partial) return;
      Err(400, this.t('driverLicenseRequired'));
    }
    for (const key of ['licenseNumber', 'licenseType', 'licenseExpiry']) {
      if (!partial && !profile[key]) Err(400, this.t('driverFieldRequired', { field: key }));
    }
    // Both REST and MCP reach this check, including partial profile edits.
    if (profile.licenseExpiry !== undefined) {
      if (typeof profile.licenseExpiry !== 'string' || !isDateOnly(profile.licenseExpiry)) {
        Err(400, this.t('driverLicenseExpiryInvalid'));
      }
      if (profile.licenseExpiry < getBusinessDateOnly()) Err(400, this.t('driverLicenseExpired'));
    }
  }

  ensureAssignments(role: string, assignments?: Record<string, any>[]) {
    if (!assignments?.length) return;
    for (const assignment of assignments) {
      if (role === 'cleaner' && !assignment.zoneId) Err(400, this.t('cleanerZoneRequired'));
      if (role === 'assistant' && !assignment.classId) Err(400, this.t('assistantClassRequired'));
      if (role === 'supervisor' && !assignment.classId) Err(400, this.t('supervisorClassRequired'));
      if (role === 'busAssistant' && !assignment.vehicleId) Err(400, this.t('busAssistantVehicleRequired'));
      if (role === 'accountant' && !assignment.cycleId) Err(400, this.t('accountantCycleRequired'));
      if (role === 'monitor' && !assignment.className) Err(400, this.t('monitorGradeRequired'));
      if (role === 'security' && !assignment.zoneId) Err(400, this.t('securityZoneRequired'));
      if (role === 'driver' && !assignment.vehicleId) Err(400, this.t('driverVehicleRequired'));
    }
  }

  ensureStaffRecord<T>(staff: T | null | undefined): T {
    if (!staff) Err(404, this.t('staffNotFound'));
    return staff;
  }

  ensureDeletionAllowed(hasLinkedProfile: boolean, allowLinked?: boolean) {
    if (hasLinkedProfile && !allowLinked) Err(409, this.t('linkedToTeacherOrDriver'));
  }

  // Payslips, attendance marks and timetable duties restrict the delete in the
  // database; say why instead of failing on the foreign key. A driver's vehicle
  // assignments would be deleted with the profile, so they refuse it too, as
  // they refuse leaving the driver role.
  ensureNoRecordedHistory(history: { payslips: number; attendance: number; duties: number; vehicleAssignments?: number }) {
    if (history.payslips || history.attendance || history.duties || history.vehicleAssignments) {
      Err(409, this.t('hasHistory'));
    }
  }

  // The files they keep in their documents would go with the record, unseen.
  ensureNoFiles(hasFiles: boolean) {
    if (hasFiles) Err(409, this.t('hasFiles'));
  }

  // Leaving the driver role deletes the driver profile, and its vehicle
  // assignments with it, in every year.
  ensureDriverRoleChangeKeepsHistory(vehicleAssignments: number) {
    if (vehicleAssignments) {
      Err(409, this.t('driverKeepsRole'));
    }
  }

  ensureOneCurrentVehicle(vehicleIds: string[]) {
    if (vehicleIds.length > 1) Err(400, this.t('driverOneVehicle'));
  }

  async ensureExists(id: string) {
    const row = await this.staffRepository.getById(id);
    if (!row) {
      Err(404, this.t('notFound'));
    }
    return row;
  }

  async checkExists(id: string) {
    return this.ensureExists(id);
  }

  async ensureEmployeeCodeUnique(employeeCode?: string, excludeId?: string) {
    if (!employeeCode) return;
    const existing = await this.staffRepository.getByEmployeeCode(employeeCode);
    if (existing && existing.id !== excludeId) {
      Err(409, this.t('employeeCodeExists'));
    }
  }

  async ensureCinUnique(cin?: string, excludeId?: string) {
    if (!cin) return;
    const existing = await this.staffRepository.getByCin(cin);
    if (existing && existing.id !== excludeId) {
      Err(409, this.t('cinExists'));
    }
  }

  async ensureEmailUnique(email?: string, excludeId?: string) {
    if (!email) return;
    const existing = await this.staffRepository.getByEmail(email);
    if (existing && existing.id !== excludeId) {
      Err(409, this.t('emailExists'));
    }
  }

  async checkEmployeeCodeIsUnique(employeeCode?: string, excludeId: string | null = null) {
    return this.ensureEmployeeCodeUnique(employeeCode, excludeId ?? undefined);
  }

  async checkCinIsUnique(cin?: string, excludeId: string | null = null) {
    return this.ensureCinUnique(cin, excludeId ?? undefined);
  }

  async ensureRoleExists(code: string) {
    if (!code) {
      Err(400, this.roleT('invalidRole'));
    }
    const role = await this.staffRoleRepository.getByCode(code);
    if (!role || !role.active) {
      Err(400, this.roleT('invalidRole'));
    }
    return role;
  }
}
