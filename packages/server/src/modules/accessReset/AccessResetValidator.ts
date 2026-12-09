import { isMoroccanCin, normalizeMoroccanCin } from 'najm-auth';

import { Err, I18n, Service } from '../../najm';
import { AccessResetRepository, type AccessResetAccount } from './AccessResetRepository';
import type { AccessResetMode } from './AccessResetDto';

export type AccessResetActor = {
  id: string;
  role?: string | null;
};

/**
 * Staff roles whose HR row carries the login. Teachers are staff too, but they
 * additionally have to resolve through `teachers.staffId`, so they are handled
 * separately rather than listed here.
 */
const STAFF_ACCESS_ROLES = new Set([
  'principal',
  'accounting',
  'secretary',
  'driver',
  'assistant',
  'supervisor',
  'monitor',
  'registrar',
]);

/** A staff member on leave still holds a working login; a terminated one does not. */
const CURRENT_STAFF_STATUSES = new Set(['active', 'onLeave']);

/** An account reached by phone only has no mailbox to send a link to. */
const hasEmail = (account: AccessResetAccount) => Boolean(account.email?.trim());

export type ResolvedAccessTarget = {
  account: AccessResetAccount;
  mode: AccessResetMode;
  /** Normalized CIN for the parent path only. Never leaves the server. */
  temporaryCredential?: string;
  generateTemporaryCredential?: boolean;
};

@Service()
export class AccessResetValidator {
  @I18n('accessReset.errors') private at!: (key: string) => string;

  constructor(private accessResetRepository: AccessResetRepository) {}

  ensureAccountFound<T>(account: T | null) {
    if (!account) Err(404, this.at('notFound'));
    return account!;
  }

  ensureTemporaryCredential(credential: string | undefined) {
    if (!credential) Err(409, this.at('parentCinMissing'));
    return credential;
  }

  ensureCooldownAvailable(count: number) {
    if (count > 1) Err(429, this.at('cooldown'));
  }

  /**
   * Resolve what this command may do, from state loaded at execution time.
   *
   * Nothing the client sent reaches this decision. An account class this school
   * cannot prove — notably a profileless one, whose origin the `users` table
   * does not record — is refused rather than guessed at, and no refusal
   * reactivates, repairs or re-links anything as a side effect.
   */
  async resolveTarget(userId: string, actor: AccessResetActor): Promise<ResolvedAccessTarget> {
    const { account, role, status } = await this.loadEligibleAccount(userId, actor);

    if (role === 'parent') return this.resolveParent(account, status);
    if (role === 'student') return this.resolveStudent(account, status);
    if (role === 'teacher') return this.resolveTeacher(account, status);
    if (STAFF_ACCESS_ROLES.has(role)) return this.resolveStaff(account, status);

    Err(409, this.at('unknownRole'));
  }

  /**
   * Whether an administrator may type a new password for this account and
   * hand it over in person.
   *
   * Teachers and login-enabled staff only: they are adults the school employs
   * and meets, and many of them have no mailbox they use. The same chain the
   * reset link needs must hold — profile, job title, login role — but no email
   * is required, since nothing is sent.
   */
  async resolvePasswordTarget(userId: string, actor: AccessResetActor): Promise<AccessResetAccount> {
    const { account, role } = await this.loadEligibleAccount(userId, actor);

    if (role === 'teacher') await this.ensureTeacherChain(account);
    else if (STAFF_ACCESS_ROLES.has(role)) await this.ensureStaffRow(account);
    else Err(409, this.at('passwordNotSupported'));

    return account;
  }

  /** The refusals every access command shares, before any role is looked at. */
  private async loadEligibleAccount(userId: string, actor: AccessResetActor) {
    const account = await this.accessResetRepository.getAccount(userId);
    if (!account) Err(404, this.at('notFound'));

    if (account.id === actor.id) Err(403, this.at('selfReset'));

    const role = account.roleName;
    if (!role) Err(409, this.at('unknownRole'));
    if (role === 'admin') Err(403, this.at('adminTarget'));

    const status = account.status;
    if (status !== 'active' && status !== 'pending') Err(409, this.at('inactiveAccount'));

    return { account, role, status };
  }

  private async resolveParent(
    account: AccessResetAccount,
    status: 'active' | 'pending',
  ): Promise<ResolvedAccessTarget> {
    const parent = await this.accessResetRepository.getParentByUserId(account.id);
    if (!parent) Err(409, this.at('profileMissing'));

    // A pending parent has never signed in, so there is no credential worth
    // replacing — the invitation they were already sent is what they need.
    // A parent with no email uses the CIN on file or a generated temporary
    // password. That path also activates the account.
    if (status === 'pending' && hasEmail(account)) return { account, mode: 'invitation_resent' };

    const cin = parent.cin?.trim();
    if (!cin) return { account, mode: 'parent_credential_setup', generateTemporaryCredential: true };
    if (!isMoroccanCin(cin)) Err(409, this.at('parentCinInvalid'));

    return {
      account,
      mode: 'parent_credential_setup',
      temporaryCredential: normalizeMoroccanCin(cin),
    };
  }

  private async resolveStudent(
    account: AccessResetAccount,
    status: 'active' | 'pending',
  ): Promise<ResolvedAccessTarget> {
    const student = await this.accessResetRepository.getStudentByUserId(account.id);
    if (!student) Err(409, this.at('profileMissing'));

    // Enrolment status is tracked apart from the login: a graduated or
    // transferred student keeps a row, but is not someone to restore access for.
    if (student.status !== 'active') Err(409, this.at('profileNotCurrent'));
    this.ensureMailbox(account);

    return { account, mode: status === 'pending' ? 'invitation_resent' : 'reset_email_sent' };
  }

  private async resolveTeacher(
    account: AccessResetAccount,
    status: 'active' | 'pending',
  ): Promise<ResolvedAccessTarget> {
    await this.ensureTeacherChain(account);
    this.ensureMailbox(account);

    return { account, mode: status === 'pending' ? 'invitation_resent' : 'reset_email_sent' };
  }

  private async ensureTeacherChain(account: AccessResetAccount) {
    const staffRow = await this.ensureStaffRow(account);

    // `teachers` has no user of its own: it hangs off the staff row that holds
    // the login. Both links must land on this same account, or the chain is
    // orphaned and this is not a target.
    const teacher = await this.accessResetRepository.getTeacherByStaffId(staffRow.id);
    if (!teacher) Err(409, this.at('teacherChainMismatch'));
  }

  private async resolveStaff(
    account: AccessResetAccount,
    status: 'active' | 'pending',
  ): Promise<ResolvedAccessTarget> {
    await this.ensureStaffRow(account);
    this.ensureMailbox(account);
    return { account, mode: status === 'pending' ? 'invitation_resent' : 'reset_email_sent' };
  }

  /** Every path but the parent CIN one sends a link, which needs an address. */
  private ensureMailbox(account: AccessResetAccount) {
    if (!hasEmail(account)) Err(409, this.at('noEmail'));
  }

  private async ensureStaffRow(account: AccessResetAccount) {
    const staffRow = await this.accessResetRepository.getStaffByUserId(account.id);
    if (!staffRow) Err(409, this.at('profileMissing'));
    if (staffRow.userId !== account.id) Err(409, this.at('profileMismatch'));
    if (!staffRow.accessRoleId) Err(409, this.at('staffNoLogin'));
    if (!CURRENT_STAFF_STATUSES.has(staffRow.status)) Err(409, this.at('profileNotCurrent'));
    // The job title's link is what ties it to a login role; their names may
    // differ (the `accountant` job title grants the `accounting` role).
    if (staffRow.accessRoleId !== account.roleId) Err(409, this.at('profileMismatch'));
    return staffRow;
  }

  /**
   * The confirmation the administrator saw must still describe what the server
   * has now decided to do. Anything else is refused before any mutation or send.
   */
  ensureConfirmationFresh(expected: AccessResetMode, resolved: AccessResetMode) {
    if (expected !== resolved) Err(409, this.at('staleConfirmation'));
  }
}
