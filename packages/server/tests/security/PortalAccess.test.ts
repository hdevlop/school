import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CacheService } from 'najm-cache';
import { AccountAccessPolicy } from 'najm-auth';
import { translations } from '@sms/contracts/locales';
import { PortalAccessService } from '../../src/modules/settings/PortalAccessService';
import { closingPortalRoles, PORTAL_CLOSED_KEY, portalSwitchOf, type PortalSwitches } from '../../src/modules/settings/portalAccess';
import { PortalAccessPolicy } from '../../src/config/PortalAccessPolicy';

const OPEN: PortalSwitches = { parentAccessEnabled: true, teacherAccessEnabled: true, studentAccessEnabled: true };

/** The service over a settings row a test changes at will, with a real memory cache. */
function harness(initial: PortalSwitches | null = OPEN) {
  let row: PortalSwitches | null = initial ? { ...initial } : null;
  const reads: number[] = [];
  const invalidated: string[] = [];
  const accounts: Record<string, string[]> = { parent: ['p1', 'p2'], teacher: ['t1'], student: ['s1'], admin: ['a1'] };
  const repository = {
    switches: async () => { reads.push(1); return row; },
    userIdsWithRoles: async (roles: readonly string[]) => roles.flatMap(role => accounts[role] ?? []),
  };
  const cache = new CacheService({ driver: 'memory', required: false, memory: {} } as any);
  const sessions = { invalidateUser: async (id: string) => { invalidated.push(id); } };
  const service = new PortalAccessService(repository as any, cache, sessions as any);
  (service as any).transactions = { afterCommit: async (callback: () => Promise<unknown>) => { await callback(); } };
  return {
    service, reads, invalidated,
    set(next: Partial<PortalSwitches>) { row = { ...(row ?? OPEN), ...next }; },
  };
}

describe('the portal switches govern three login roles', () => {
  it('maps parent, teacher and student, in any case, and nothing else', () => {
    expect(portalSwitchOf('parent')).toBe('parentAccessEnabled');
    expect(portalSwitchOf('Teacher')).toBe('teacherAccessEnabled');
    expect(portalSwitchOf(' student ')).toBe('studentAccessEnabled');
    for (const role of ['admin', 'principal', 'accounting', 'secretary', 'driver', 'assistant', 'supervisor', 'monitor', 'registrar', 'custom', '', null, undefined]) {
      expect(portalSwitchOf(role)).toBeNull();
    }
    // An inherited property name is not a role.
    expect(portalSwitchOf('constructor')).toBeNull();
  });

  it('a portal closes only when an update turns an open switch off', () => {
    expect(closingPortalRoles(OPEN, { parentAccessEnabled: false })).toEqual(['parent']);
    expect(closingPortalRoles({}, { teacherAccessEnabled: false, studentAccessEnabled: false })).toEqual(['teacher', 'student']);
    expect(closingPortalRoles({ ...OPEN, parentAccessEnabled: false }, { parentAccessEnabled: false })).toEqual([]);
    expect(closingPortalRoles({ ...OPEN, parentAccessEnabled: false }, { parentAccessEnabled: true })).toEqual([]);
    expect(closingPortalRoles(OPEN, { schoolName: 'x' } as any)).toEqual([]);
  });
});

describe('PortalAccessService', () => {
  it('opens every portal before the school has settings', async () => {
    const h = harness(null);
    for (const role of ['parent', 'teacher', 'student', 'admin']) expect(await h.service.isOpen(role)).toBe(true);
  });

  it('refuses only the role whose portal is closed', async () => {
    const h = harness({ ...OPEN, parentAccessEnabled: false });
    expect(await h.service.isOpen('parent')).toBe(false);
    expect(await h.service.isOpen('PARENT')).toBe(false);
    expect(await h.service.isOpen('teacher')).toBe(true);
    expect(await h.service.isOpen('student')).toBe(true);
    expect(await h.service.isOpen('admin')).toBe(true);
    expect(await h.service.isOpen(null)).toBe(true);
  });

  it('roles no switch governs never read the settings', async () => {
    const h = harness();
    await h.service.isOpen('admin');
    await h.service.isOpen('secretary');
    expect(h.reads.length).toBe(0);
  });

  it('reads the settings once per cache window, not once per request', async () => {
    const h = harness();
    for (let i = 0; i < 5; i++) await h.service.isOpen('parent');
    expect(h.reads.length).toBe(1);
  });

  it('closing a portal takes effect at once and signs out only that role\'s accounts', async () => {
    const h = harness();
    expect(await h.service.isOpen('parent')).toBe(true); // fills the cache with "open"

    h.set({ parentAccessEnabled: false });
    await h.service.changed(OPEN, { parentAccessEnabled: false });

    expect(await h.service.isOpen('parent')).toBe(false);
    expect(h.invalidated.sort()).toEqual(['p1', 'p2']);
  });

  it('reopening a portal signs nobody out', async () => {
    const h = harness({ ...OPEN, parentAccessEnabled: false });
    expect(await h.service.isOpen('parent')).toBe(false);

    h.set({ parentAccessEnabled: true });
    await h.service.changed({ ...OPEN, parentAccessEnabled: false }, { parentAccessEnabled: true });

    expect(await h.service.isOpen('parent')).toBe(true);
    expect(h.invalidated).toEqual([]);
  });
});

describe('PortalAccessPolicy is najm-auth\'s account-access policy', () => {
  it('refuses a closed portal\'s role with the catalog key, and allows the rest', async () => {
    const h = harness({ ...OPEN, studentAccessEnabled: false });
    const policy = new PortalAccessPolicy(h.service);
    expect(policy).toBeInstanceOf(AccountAccessPolicy);
    expect(await policy.refusal({ id: 's', role: 'student' })).toBe(PORTAL_CLOSED_KEY);
    expect(await policy.refusal({ id: 't', role: 'teacher' })).toBeNull();
    expect(await policy.refusal({ id: 'a', role: 'admin' })).toBeNull();
    expect(await policy.refusal({ id: 'n', role: null })).toBeNull();
  });

  // najm-auth reads the JWT secrets when it loads, so the plugin is built in a
  // process that has test secrets from the start.
  it('is the policy School\'s auth plugin registers', () => {
    const script = [
      "import { AccountAccessPolicy } from 'najm-auth';",
      "import { authConfig } from './src/config/authConfig';",
      "import { PortalAccessPolicy } from './src/config/PortalAccessPolicy';",
      'const aliases = authConfig().aliases ?? [];',
      'console.log(JSON.stringify(aliases.some(([token, impl]) => token === AccountAccessPolicy && impl === PortalAccessPolicy)));',
    ].join('\n');
    const run = Bun.spawnSync([process.execPath, '-e', script], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: { ...process.env, JWT_ACCESS_SECRET: 'portal-test-access', JWT_REFRESH_SECRET: 'portal-test-refresh' },
    });
    expect(run.stderr.toString()).toBe('');
    expect(run.stdout.toString().trim().split('\n').at(-1)).toBe('true');
  });

  it('its refusal and the Google sign-in code are translated in every language', () => {
    for (const [language, catalog] of Object.entries(translations) as [string, any][]) {
      expect(catalog.auth.errors[PORTAL_CLOSED_KEY.replace('errors.', '')], language).toBeString();
      expect(catalog.auth.oauth.errors.oauth_account_refused, language).toBeString();
    }
  });
});

describe('the deploy reopens every portal', () => {
  const migrations = new URL('../../src/database/migrations/', import.meta.url);

  it('sets all three switches back on, since they never had an effect before', () => {
    const sql = readFileSync(new URL('0166_reopen_portal_access.sql', migrations), 'utf8');
    for (const column of ['parent_access_enabled', 'teacher_access_enabled', 'student_access_enabled']) {
      expect(sql).toMatch(new RegExp(`"${column}" = true`));
    }
    expect(sql).not.toMatch(/= false/);
  });

  it('is in the migration journal', () => {
    const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', migrations), 'utf8'));
    expect(journal.entries.map((entry: { tag: string }) => entry.tag)).toContain('0166_reopen_portal_access');
  });
});
