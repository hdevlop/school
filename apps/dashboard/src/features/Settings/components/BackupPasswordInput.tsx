'use client';

import { useState, type CSSProperties } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

const canMaskText = () => typeof CSS !== 'undefined' && CSS.supports('-webkit-text-security', 'disc');

/**
 * The administrator's password, asked again before a reset or a restore; the
 * server checks it. Typed on purpose every time. A real password input makes
 * the browser treat the page as a sign-in: it fills this in, and the signed-in
 * email into the nearest text box behind the dialog, such as a table's search.
 * So this is a text input with masked characters; only a browser that cannot
 * mask text gets a password input.
 */
export function BackupPasswordInput({ id, value, onChange, disabled, invalid }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <div className="relative w-0 min-w-full">
      <Input id={id} name={`${id}-confirmation`} type={canMaskText() || shown ? 'text' : 'password'} value={value} disabled={disabled}
        autoComplete={canMaskText() ? 'off' : 'new-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"
        style={{ WebkitTextSecurity: shown ? 'none' : 'disc' } as CSSProperties}
        className="pe-10" aria-invalid={invalid || undefined} onChange={(event) => onChange(event.target.value)} />
      <button type="button" disabled={disabled} onClick={() => setShown((now) => !now)}
        aria-label={t(shown ? 'settings.backup.reset.hidePassword' : 'settings.backup.reset.showPassword')}
        className="absolute inset-y-0 inset-e-0 flex w-10 items-center justify-center rounded-e-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
        {shown ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
}
