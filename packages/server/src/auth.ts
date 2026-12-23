import {
  auth,
  isAuth,
  isAdmin,
  Can,
  defineRoles,
  AuthService,
  UserService,
  UserValidator,
  userStatusEnum,
  tokenStatusEnum,
  tokenTypeEnum,
  usersTable,
  tokensTable,
  rolesTable,
  permissionsTable,
  rolePermissionsTable,
  credentialSetupSessionsTable,
  credentialSetupRequirementsTable,
  oauthAccountsTable,
  Owned, ownershipCondition, join, where, when, ownedIds, own as najmOwn,
  ScopeContext, OwnershipToken,
  Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete, PermissionGuard,
} from 'najm-auth';
import { composeGuards, createGuard } from 'najm-guard';

// ============================================================================
// Re-exports
// ============================================================================

export { auth, isAuth, isAdmin, Can };
export { AuthService, UserService, UserValidator };
export {
  userStatusEnum,
  tokenStatusEnum,
  tokenTypeEnum,
  usersTable,
  tokensTable,
  rolesTable,
  permissionsTable,
  rolePermissionsTable,
  credentialSetupSessionsTable,
  credentialSetupRequirementsTable,
  oauthAccountsTable,
};

// Shared ownership engine from najm-auth; `own` below applies School's roles.
export { Owned, ownershipCondition, join, where, when, ownedIds, ScopeContext, Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete };
export type { OwnedWhere } from 'najm-auth';

// ============================================================================
// App roles — defineRoles generates isAdmin, isPrincipal, isTeacher… + utilities
// ============================================================================

export const {
  ROLES,
  createGroupGuard,
  hasRole,
  isInGroup,
  isPrincipal,
  isAccounting,
  isTeacher,
  isStudent,
  isParent,
  isSecretary,
  isDriver,
  isAssistant,
  isSupervisor,
  isRegistrar,
  isAdmin: _isAppAdmin, // renamed — built-in isAdmin from najm-auth is used instead
} = defineRoles({
  ADMIN: 'admin',       // built-in najm-auth admin role — lets createGroupGuard include it
  PRINCIPAL: 'principal',
  ACCOUNTING: 'accounting',
  TEACHER: 'teacher',
  STUDENT: 'student',
  PARENT: 'parent',
  SECRETARY: 'secretary',
  DRIVER: 'driver',
  ASSISTANT: 'assistant',
  SUPERVISOR: 'supervisor', // surveillant général
  MONITOR: 'monitor',
  REGISTRAR: 'registrar', // student records and the Massar exchange
});

// ============================================================================
// Group guards (HTTP layer)
// ============================================================================

const ADMINISTRATOR_ROLE_KEYS = ['PRINCIPAL', 'ADMIN'] as const;
export const ADMINISTRATOR_ROLES: readonly string[] = ADMINISTRATOR_ROLE_KEYS.map((key) => ROLES[key]);
export const isAdministrator = createGroupGuard([...ADMINISTRATOR_ROLE_KEYS]);
export const isAdministratorRole = (role?: string | null) => hasRole(role, ...ADMINISTRATOR_ROLE_KEYS);
export const isFinancial = createGroupGuard(['ACCOUNTING', 'PRINCIPAL', 'ADMIN']);
export const isMonitor = createGroupGuard(['MONITOR']);

// ============================================================================
// Ownership (repository reads)
// ============================================================================

const SCHOOL_WIDE_ROLE_KEYS = [
  'ADMIN', 'PRINCIPAL', 'ACCOUNTING', 'SECRETARY', 'DRIVER', 'ASSISTANT', 'REGISTRAR',
] as const;

/**
 * Roles whose reads of an owned resource are school-wide. Their route
 * permissions (`read:students`, …) still decide what they can reach.
 * Teacher, supervisor, monitor, parent and student reads are limited by each
 * resource's `.for()` rules, and any other role — including one created later in the roles
 * screen — sees no owned rows until it is listed here or given a rule.
 */
export const SCHOOL_WIDE_ROLES: readonly string[] = SCHOOL_WIDE_ROLE_KEYS.map((key) => ROLES[key]);

export const isSchoolWide = createGroupGuard([...SCHOOL_WIDE_ROLE_KEYS]);

/**
 * `Can(permission)` for a route that reads or writes owned rows without
 * ownership scoping — a bulk delete, a lookup by CIN, an unfiltered view. The
 * permission decides who may use it; the school-wide role keeps a teacher,
 * parent or student who is later granted it from reaching every row.
 */
const Permission = createGuard<string>(PermissionGuard);
export const CanSchoolWide = (permission: string, ...additionalPermissions: string[]) =>
  composeGuards(isSchoolWide(), ...[permission, ...additionalPermissions].map(name => Permission(name)))();

/**
 * Reading staff attendance: the school-wide roles, and the supervisor
 * (surveillant général), who watches staff presence without marking it. Only
 * read routes use it; marking and linking device IDs stay `CanSchoolWide`.
 * Staff attendance rows are read without ownership (`getStaffRecords`), so a
 * supervisor's student-only attendance rule never widens to an update.
 */
const isStaffAttendanceReader = createGroupGuard([...SCHOOL_WIDE_ROLE_KEYS, 'SUPERVISOR']);
export const CanReadStaffAttendance = () =>
  composeGuards(isStaffAttendanceReader(), Permission('read:staff-attendance'))();
/** The supervisor's notes-only access: a justification on a staff mark, nothing else. */
export const CanNoteStaffAttendance = () =>
  composeGuards(isStaffAttendanceReader(), Permission('note:staff-attendance'))();

/**
 * najm-auth's `own` with School's school-wide roles. Rules are join chains
 * ending at the user (`join`, `where`) and/or `when()` conditions on the owned
 * row; `ownedIds()` turns another token's rule into an id subquery.
 *
 * `readers` narrows who reads every row, for what is personal even among
 * staff (the files each keeps): the other school-wide roles then need a rule.
 */
export function own(table: unknown, { readers = SCHOOL_WIDE_ROLES }: { readers?: readonly string[] } = {}): OwnershipToken {
  return najmOwn(table, { adminRoles: [...readers] });
}
