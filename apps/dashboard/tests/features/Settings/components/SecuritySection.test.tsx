import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormProvider, useForm } from 'react-hook-form';
import { I18nProvider } from 'najm-i18n/react';
import { translations } from '@sms/contracts/locales';
import SecuritySection from '@/features/Settings/components/sections/SecuritySection';

// The server enforces the portal switches (PortalAccessPolicy) but none of
// the sign-in ones yet: two-factor, password symbols, login notifications.
// Until it does, the panel must not offer those. Change this test in the same
// change that enforces one.
const UNENFORCED = ['twoFactorEnabled', 'passwordRequireSymbols', 'loginNotifications'] as const;
const PORTALS = ['parentAccessEnabled', 'teacherAccessEnabled', 'studentAccessEnabled'] as const;

function Harness() {
  const form = useForm({ defaultValues: Object.fromEntries([...UNENFORCED, ...PORTALS].map((name) => [name, true])) });
  return <FormProvider {...form}><SecuritySection /></FormProvider>;
}

function render() {
  return renderToStaticMarkup(
    <I18nProvider translations={translations} initialLanguage="en">
      <Harness />
    </I18nProvider>,
  );
}

const fieldsets = (markup: string) => [...markup.matchAll(/<fieldset( disabled="")?[^>]*>([\s\S]*?)<\/fieldset>/g)]
  .map((match) => ({ disabled: Boolean(match[1]), body: match[2] }));

test('only the sign-in switches the server does not enforce are disabled', () => {
  const sets = fieldsets(render());
  expect(sets.length).toBe(UNENFORCED.length + PORTALS.length);
  expect(sets.filter((set) => set.disabled).length).toBe(UNENFORCED.length);
});

test('the portal switches are offered', () => {
  const markup = render();
  const security = (translations.en as { settings: { security: Record<string, string> } }).settings.security;
  for (const name of PORTALS) {
    const set = fieldsets(markup).find((entry) => entry.body.includes(security[name]));
    expect(set).toBeDefined();
    expect(set?.disabled).toBe(false);
  }
});

test('each disabled switch says what actually happens', () => {
  const markup = render();
  const security = (translations.en as { settings: { security: Record<string, string> } }).settings.security;
  for (const key of ['twoFactorUnavailable', 'passwordSymbolsUnavailable', 'loginNotificationsUnavailable']) {
    expect(security[key]).toBeString();
    expect(markup).toContain(security[key].replace(/'/g, '&#x27;'));
  }
});
