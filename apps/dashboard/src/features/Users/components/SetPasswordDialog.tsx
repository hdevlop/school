'use client'

import React, { useMemo, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { FormInput, NAlert, NButton, NForm } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';

import { setPasswordSchema } from '../config/usersValidateSchema';
import { useSetUserPassword } from '../hooks/useSetUserPassword';

const FORM_ID = 'set-user-password-form';

const getErrorMessage = (error: unknown, fallback: string) => {
  if (typeof error === 'object' && error !== null) {
    const e = error as { response?: { data?: { message?: string } }; message?: string };
    return e.response?.data?.message ?? e.message ?? fallback;
  }
  return fallback;
};

/**
 * The admin chooses a new password for a teacher or staff member and gives it
 * to them in person — for people without a mailbox they use, or who cannot
 * follow a reset link. The password is shown in clear so the admin can write
 * it down. The server refuses any account this does not apply to.
 */
const SetPasswordDialog = ({ userId, name }: { userId: string; name?: string | null }) => {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => setPasswordSchema(t), [t]);
  const { setPassword, isSettingPassword } = useSetUserPassword();
  const [failure, setFailure] = useState<string | null>(null);

  const handleSubmit = async (values: { password: string; requireChange: boolean }) => {
    setFailure(null);
    try {
      await setPassword({ userId, password: values.password, requireChange: Boolean(values.requireChange) });
      toast.success(t(values.requireChange ? 'users.setPassword.successChange' : 'users.setPassword.success'));
      pop();
    } catch (error) {
      setFailure(getErrorMessage(error, t('users.setPassword.failed')));
    }
  };

  return (
    <div className='flex w-full flex-col gap-4'>
      <NAlert
        tone='info'
        look='soft'
        icon={KeyRound}
        className='[overflow-wrap:anywhere] [&_p]:opacity-100'
        description={t('users.setPassword.description', { name: name || '' })}
      />

      <NForm id={FORM_ID} schema={schema} defaultValues={{ password: '', requireChange: false }} onSubmit={handleSubmit}>
        <div className='flex flex-col gap-3'>
          <FormInput
            name='password'
            type='text'
            dir='ltr'
            autoComplete='off'
            spellCheck={false}
            formLabel={t('users.setPassword.passwordLabel')}
            placeholder={t('users.setPassword.passwordPlaceholder')}
            required
          />
          <FormInput
            name='requireChange'
            type='checkbox'
            label={t('users.setPassword.requireChange')}
            variant='ghost'
            bordered={false}
            className='h-auto px-0'
          />
          <p className='text-xs text-muted-foreground'>{t('users.setPassword.sessionsHint')}</p>
        </div>
      </NForm>

      {failure && <NAlert tone='error' look='soft' description={failure} />}

      <div className='flex flex-wrap justify-end gap-2'>
        <NButton variant='outline' onClick={() => pop()} disabled={isSettingPassword}>
          {t('common.cancel')}
        </NButton>
        <NButton type='submit' form={FORM_ID} loading={isSettingPassword} disabled={isSettingPassword}>
          {isSettingPassword ? t('users.setPassword.pending') : t('users.setPassword.submit')}
        </NButton>
      </div>
    </div>
  );
};

export default SetPasswordDialog;
