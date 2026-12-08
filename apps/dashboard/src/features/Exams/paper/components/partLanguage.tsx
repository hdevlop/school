'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { schoolI18n, type SchoolTranslationKey } from '@sms/contracts/locales';

type Params = Record<string, string | number>;
/** A part's language, when it is not the interface's; null: the interface's. */
export type PartLanguageCode = 'ar' | 'fr' | null;

const PartLanguageContext = createContext<PartLanguageCode>(null);

/**
 * Everything inside a part speaks the part's language: an Arabic part's rows,
 * question form and type picker read in Arabic, right to left, whatever the
 * interface's. The builder's header, tabs and the exam's form stay in the
 * interface's. A context rather than a second I18nProvider, which the app's
 * one provider rules out.
 */
export function PartLanguage({ language, children }: { language: PartLanguageCode; children: ReactNode }) {
  return <PartLanguageContext.Provider value={language}>{children}</PartLanguageContext.Provider>;
}

/**
 * `t` in the part's language, and the `dir`/`lang` to put on what it writes
 * (a portal, as a dialog, does not inherit the part's direction).
 */
export function usePartTranslation() {
  const language = useContext(PartLanguageContext);
  const { t: interfaceT } = useTranslation();
  return useMemo(() => {
    const t = (key: string, params?: Params): string => (language
      ? schoolI18n.translate(language, key as SchoolTranslationKey, params)
      : interfaceT(key, params));
    const words: { dir?: 'ltr' | 'rtl'; lang?: string } = language ? { dir: schoolI18n.direction(language), lang: language } : {};
    return { t, language, words };
  }, [language, interfaceT]);
}
