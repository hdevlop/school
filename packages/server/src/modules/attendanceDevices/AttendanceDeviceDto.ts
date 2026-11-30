import { z } from 'zod';

/** What a device sends in its query: its serial number and, on uploads, the table. */
export const admsQueryDto = z.object({
  SN: z.string().max(64).optional(),
  table: z.string().max(32).optional(),
});

export const deviceUserIdParam = z.object({
  deviceUserId: z.string().regex(/^[A-Za-z0-9]{1,24}$/u, 'validationMessages.deviceUserIdInvalid'),
});

export const deviceIdParam = z.object({
  deviceId: z.string().min(1).max(64),
});

/** The staff member a device PIN belongs to; null unlinks it. */
export const linkDeviceUserDto = z.object({
  staffId: z.string().min(1).max(64).nullable(),
});

/**
 * Several PINs linked at once: the suggestions the panel's user accepted.
 * Each PIN and each staff member appears once, since a staff member holds one PIN.
 */
export const linkDeviceUsersDto = z.object({
  links: z.array(z.object({
    deviceUserId: deviceUserIdParam.shape.deviceUserId,
    staffId: z.string().min(1).max(64),
  })).min(1).max(500),
}).refine(
  ({ links }) => new Set(links.map((link) => link.deviceUserId)).size === links.length
    && new Set(links.map((link) => link.staffId)).size === links.length,
  { message: 'validationMessages.deviceLinksRepeated', path: ['links'] },
);

/** Device IDs to forget: deleted on the device, which never says so. */
export const removeDeviceUsersDto = z.object({
  deviceUserIds: z.array(deviceUserIdParam.shape.deviceUserId).min(1).max(500),
});

export type AdmsQueryDto = z.infer<typeof admsQueryDto>;
export type LinkDeviceUserDto = z.infer<typeof linkDeviceUserDto>;
export type LinkDeviceUsersDto = z.infer<typeof linkDeviceUsersDto>;
export type RemoveDeviceUsersDto = z.infer<typeof removeDeviceUsersDto>;
