import { z } from 'zod';

/**
 * The three consequences an administrator can be shown, and can confirm having
 * been shown. `expectedMode` repeats what the dialog explained; it never
 * selects the workflow. The server resolves the mode from freshly loaded
 * account state and refuses when the two disagree, so a stale row — or a
 * crafted request — cannot steer a parent into mail, or a student into a
 * credential replacement.
 */
export const ACCESS_RESET_MODES = [
  'parent_credential_setup',
  'reset_email_sent',
  'invitation_resent',
] as const;

export type AccessResetMode = (typeof ACCESS_RESET_MODES)[number];

/**
 * How the mail actually left, reported rather than assumed.
 *
 * `simulated` is a console/memory transport accepting the message: useful in
 * development, but nobody received an email, so it must never be presented as
 * delivery. `not_sent` is a failure the administrator has to retry.
 * `not_applicable` belongs to the CIN path, which sends nothing.
 */
export type AccessResetDelivery = 'sent' | 'simulated' | 'not_sent' | 'not_applicable';

export const accessResetUserParam = z.object({
  userId: z.string().min(1, 'A target user id is required'),
});

export const resetAccessDto = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'An administrative reason of at least 3 characters is required')
    .max(500, 'The administrative reason may not exceed 500 characters')
    .optional(),
  expectedMode: z.enum(ACCESS_RESET_MODES),
});

export type ResetAccessDto = z.infer<typeof resetAccessDto>;

/**
 * A password the administrator chose and will hand over in person.
 *
 * The rule is the one every other new password meets (`passwordSchema` in
 * authConfig.ts: 8 characters, a letter and a number, at most 72 bytes), so a
 * password set here is never one the teacher could not have chosen. It is
 * checked here because the change-at-sign-in path skips Najm's strength check,
 * which is meant for generated credentials.
 */
export const setPasswordDto = z.object({
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long')
    .refine((value) => /[a-zA-Z]/.test(value), 'Password must contain at least one letter')
    .refine((value) => /\d/.test(value), 'Password must contain at least one number'),
  requireChange: z.boolean().default(false),
});

export type SetPasswordDto = z.infer<typeof setPasswordDto>;

export type SetPasswordResult = {
  userId: string;
  requireChange: boolean;
};

export type AccessResetResult = {
  userId: string;
  mode: AccessResetMode;
  delivery: AccessResetDelivery;
  /** Newly generated handover password only; a stored CIN is never returned. */
  temporaryCredential?: string;
};
