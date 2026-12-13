'use client'

import React from 'react';
import { Key, AlertTriangle, Users, GraduationCap, Contact, BellRing, type LucideIcon } from 'lucide-react';
import { FormInput } from 'najm-kit';

import { useTranslation } from 'najm-i18n/react';
import { SettingsGroup } from '../SettingsGroup';

/**
 * A switch the server does not enforce is shown disabled, with a note saying
 * what actually happens, so the screen promises nothing the server does not
 * do. Its stored value is kept and shown as saved. Remove a note only in the
 * change that makes the server enforce the switch.
 */
type SecuritySwitch = { name: string; label: string; icon: LucideIcon; unavailable?: string };
type SecurityGroup = { title: string; description: string; unavailable?: string; fields: readonly SecuritySwitch[] };

const signIn: readonly SecuritySwitch[] = [
  { name: 'twoFactorEnabled', label: 'settings.security.twoFactorAuth', icon: Key, unavailable: 'settings.security.twoFactorUnavailable' },
  { name: 'passwordRequireSymbols', label: 'settings.editor.passwordRequireSymbols', icon: AlertTriangle, unavailable: 'settings.security.passwordSymbolsUnavailable' },
  { name: 'loginNotifications', label: 'settings.security.loginNotifications', icon: BellRing, unavailable: 'settings.security.loginNotificationsUnavailable' },
];

const portalAccess: readonly SecuritySwitch[] = [
  { name: 'parentAccessEnabled', label: 'settings.security.parentAccessEnabled', icon: Users },
  { name: 'teacherAccessEnabled', label: 'settings.security.teacherAccessEnabled', icon: Contact },
  { name: 'studentAccessEnabled', label: 'settings.security.studentAccessEnabled', icon: GraduationCap },
];

const groups: readonly SecurityGroup[] = [
  { title: 'settings.editor.groups.signIn.title', description: 'settings.editor.groups.signIn.description', fields: signIn },
  // Enforced by the server's portal access policy (config/PortalAccessPolicy.ts).
  { title: 'settings.editor.groups.portalAccess.title', description: 'settings.editor.groups.portalAccess.description', fields: portalAccess },
];

const noteClass = 'pb-2 text-sm text-muted-foreground';

const SecuritySection: React.FC = () => {
  const { t } = useTranslation();

  return (
    <>
      {groups.map(({ title, description, unavailable: groupNote, fields }) => (
        <SettingsGroup key={title} title={t(title)} description={t(description)} className="gap-0 divide-y divide-border/60 sm:grid-cols-1">
          {groupNote && <p className={noteClass}>{t(groupNote)}</p>}
          {fields.map(({ name, label, icon, unavailable }) => {
            const disabled = Boolean(groupNote || unavailable);
            return (
              <fieldset key={name} disabled={disabled} className="min-w-0">
                <FormInput
                  type="switch"
                  name={name}
                  label={t(label)}
                  icon={icon}
                  variant="ghost"
                  className="min-h-13 py-2"
                  disabled={disabled}
                />
                {unavailable && <p className={noteClass}>{t(unavailable)}</p>}
              </fieldset>
            );
          })}
        </SettingsGroup>
      ))}
    </>
  );
};

export default SecuritySection;
