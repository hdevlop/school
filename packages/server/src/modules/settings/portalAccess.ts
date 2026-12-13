import { ROLES } from '../../auth';

/**
 * The login roles each portal switch opens and closes. Every other role,
 * school-wide or not, signs in whatever the switches say.
 */
export const PORTAL_SWITCHES = {
  [ROLES.PARENT]: 'parentAccessEnabled',
  [ROLES.TEACHER]: 'teacherAccessEnabled',
  [ROLES.STUDENT]: 'studentAccessEnabled',
} as const satisfies Record<string, string>;

export type PortalSwitch = (typeof PORTAL_SWITCHES)[keyof typeof PORTAL_SWITCHES];
export type PortalSwitches = Record<PortalSwitch, boolean>;

/** The switch that governs a role, or null for a role no switch closes. */
export function portalSwitchOf(role: string | null | undefined): PortalSwitch | null {
  const name = role?.trim().toLowerCase() ?? '';
  return Object.hasOwn(PORTAL_SWITCHES, name) ? PORTAL_SWITCHES[name as keyof typeof PORTAL_SWITCHES] : null;
}

/** The roles whose portal goes from open to closed in an update. */
export function closingPortalRoles(before: Partial<Record<PortalSwitch, boolean | null>>, update: Partial<Record<PortalSwitch, boolean | null | undefined>>): string[] {
  return Object.entries(PORTAL_SWITCHES)
    .filter(([, field]) => update[field] === false && before[field] !== false)
    .map(([role]) => role);
}

/** Message key, in the `auth` namespace, of a sign-in refused by a closed portal. */
export const PORTAL_CLOSED_KEY = 'errors.portalClosed';
