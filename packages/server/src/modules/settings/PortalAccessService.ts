import { CacheService } from 'najm-cache';
import { SessionInvalidationService } from 'najm-auth';
import { Inject, Service, TransactionService } from '../../najm';
import { PortalAccessRepository } from './PortalAccessRepository';
import { closingPortalRoles, portalSwitchOf, type PortalSwitches } from './portalAccess';

const CACHE_KEY = 'settings:portal-access';
/**
 * najm-auth asks on nearly every request, so the switches are read at most
 * once per this window. Closing a portal also ends its sessions, so the window
 * bounds only how long a new sign-in can slip through, not existing access.
 */
const CACHE_TTL_MS = 10_000;
const SESSION_BATCH = 50;

/**
 * Whether a login role's portal is open, for najm-auth's account-access
 * policy (config/PortalAccessPolicy.ts), and what closing one does.
 */
@Service()
export class PortalAccessService {
  @Inject(TransactionService) private transactions!: TransactionService;

  constructor(
    private repository: PortalAccessRepository,
    private cache: CacheService,
    private sessions: SessionInvalidationService,
  ) { }

  /** The switches as last read. Open before the school has settings. */
  async switches(): Promise<PortalSwitches> {
    return this.cache.getOrSet(CACHE_KEY, async () => {
      const row = await this.repository.switches();
      return {
        parentAccessEnabled: row?.parentAccessEnabled !== false,
        teacherAccessEnabled: row?.teacherAccessEnabled !== false,
        studentAccessEnabled: row?.studentAccessEnabled !== false,
      };
    }, CACHE_TTL_MS);
  }

  /** Whether an account with this role may hold a session. Roles no switch governs always may. */
  async isOpen(role: string | null | undefined): Promise<boolean> {
    const field = portalSwitchOf(role);
    return field === null || (await this.switches())[field];
  }

  /**
   * After the settings change: forget the switches now and again once the
   * change commits, so no read of the old row outlives it, and end every
   * session of a role whose portal closed. najm-auth refuses those accounts
   * from then on; ending the sessions keeps an open browser tab from
   * running on its signed session cookie until that expires.
   */
  async changed(before: Parameters<typeof closingPortalRoles>[0], update: Parameters<typeof closingPortalRoles>[1]) {
    await this.forget();
    await this.transactions.afterCommit(() => this.forget());

    const userIds = await this.repository.userIdsWithRoles(closingPortalRoles(before, update));
    for (let start = 0; start < userIds.length; start += SESSION_BATCH) {
      // invalidateUser repeats itself after the commit, like the forgetting above.
      await Promise.all(userIds.slice(start, start + SESSION_BATCH).map(id => this.sessions.invalidateUser(id)));
    }
  }

  private async forget() {
    await this.cache.del(CACHE_KEY);
  }
}
