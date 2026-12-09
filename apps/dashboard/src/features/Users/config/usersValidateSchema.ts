import { z } from 'zod'

// Create = invite. The admin only provides identity + role; the user sets
// their own password via the emailed link, so no password fields here.
export const usersValidationSchema = (t) => z.object({
    name: z.string().min(2, { message: t('users.validation.nameMinLength') }),
    email: z.string().email({ message: t('users.validation.emailInvalid') }),
    roleId: z.string().min(1, { message: t('users.validation.roleRequired') }),
})

// Edit = identity, role and account status. Credentials are never set from here: an admin
// recovers an account with the Reset access action, which picks the right
// consequence, forces a replacement and leaves an audit record behind.
export const updateUsersValidationSchema = (t) => z.object({
    id: z.string().optional(),
    name: z.string().min(2, { message: t('users.validation.nameMinLength') }),
    email: z.string().email({ message: t('users.validation.emailInvalid') }),
    roleId: z.string().min(1, { message: t('users.validation.roleRequired') }),
    image: z.any().optional(),
    status: z.enum(['active', 'inactive', 'pending']),
})

// A password the admin types for a teacher or staff member and hands over in
// person. The server's rule (`passwordSchema` in authConfig.ts): 8 characters,
// a letter and a number, any case. Shown in clear in the form, so there is no
// confirmation field: the admin reads what they will write down.
export const setPasswordSchema = (t) => z.object({
    password: z.string()
        .min(8, { message: t('auth.validation.passwordMinLength') })
        .regex(/[a-zA-Z]/, { message: t('auth.validation.passwordLetter') })
        .regex(/\d/, { message: t('auth.validation.passwordNumber') }),
    requireChange: z.boolean(),
})

// Keep the old exports for backward compatibility until all references are updated
export const createUserSchema = usersValidationSchema;
export const updateUserSchema = updateUsersValidationSchema;
