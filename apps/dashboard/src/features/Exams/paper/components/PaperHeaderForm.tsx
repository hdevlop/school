'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { ClipboardCheck, Landmark, Scale, ToggleRight } from 'lucide-react';
import { FormInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { LockedField } from '../../components/LockedField';
import { controlLabel, type ExamPaperControl, type ExamPaperHeader, type ExamPaperLanguage } from '@sms/contracts';

/** The paper's own header fields: the rest of its header is the exam's (name, subject, class, date, duration, total) or its settings' (the school). */
type PaperHeaderValues = Pick<ExamPaperHeader, 'kind' | 'session' | 'direction' | 'showPoints'> & { coefficient: string; showLetterhead: boolean };

const FIELDS = ['kind', 'session', 'direction', 'showPoints', 'coefficient', 'showLetterhead'] as const satisfies ReadonlyArray<keyof PaperHeaderValues>;
/** The form's values: a paper saved before the coefficient reads as one left empty. */
const valuesOf = (header: ExamPaperHeader): PaperHeaderValues =>
  ({ ...Object.fromEntries(FIELDS.map((key) => [key, header[key]])), coefficient: header.coefficient ?? '', showLetterhead: header.showLetterhead !== false }) as PaperHeaderValues;
const differs = (a: PaperHeaderValues, b: PaperHeaderValues) => FIELDS.some((key) => a[key] !== b[key]);

/**
 * The Contrôles a class test may print, in the paper's language: the one
 * Planning places it in, else those Planning has its class sit in its subject,
 * and the line a paper already holds if it is none of them (an older paper's),
 * so it shows as it is instead of being rewritten.
 */
function controlOptions(language: ExamPaperLanguage, control: ExamPaperControl | null, controls: readonly ExamPaperControl[], current: string) {
  const labels = (control ? [control] : controls).map((choice) => controlLabel(choice, language));
  const all = current.trim() && !labels.includes(current) ? [current, ...labels] : labels;
  return all.map((label) => ({ value: label, label }));
}

/**
 * The paper's own header fields, placed in the exam's form where they belong:
 * its Contrôle (or, on a standardized paper, its direction) beside the exam's
 * name, and whether a class test prints points beside the exam's status. They
 * keep a form of their own, so the exam's form never saves them, and what is
 * typed goes to the paper at once while a header changed elsewhere (a
 * template) is read back.
 */
export function usePaperHeaderFields({ header, language, control, controls, onHeader, typedSession = null }: {
  header: ExamPaperHeader;
  language: ExamPaperLanguage;
  /** The Contrôle Planning places the exam in: the paper prints it and its teacher cannot change it. */
  control: ExamPaperControl | null;
  /** Planning's Contrôles of the exam's class in its subject: offered when `control` is null. */
  controls: readonly ExamPaperControl[];
  onHeader: (patch: Partial<ExamPaperHeader>) => void;
  /**
   * An assessment's paper sits in no Planning Contrôle: its line (« Devoir 1 ») is typed, and
   * this is what prints when none is (its type's name), shown as the field's placeholder.
   */
  typedSession?: string | null;
}): { titleAside: ReactNode; statusAside: ReactNode } {
  const { t } = useTranslation();
  const form = useForm<PaperHeaderValues>({ defaultValues: valuesOf(header) });
  const { reset, getValues } = form;
  const typed = useWatch({ control: form.control }) as PaperHeaderValues;
  // The last values the form gave the paper: when they come back as the header, nothing is read back.
  const sent = useRef<PaperHeaderValues | null>(null);

  useEffect(() => {
    const next = valuesOf(header);
    if (sent.current && !differs(sent.current, next)) return;
    if (differs(getValues(), next)) reset(next);
  }, [header, getValues, reset]);

  // Only what was typed goes to the paper: a header changed elsewhere must not be overwritten by the form's old values.
  const seen = useRef<PaperHeaderValues | null>(null);
  useEffect(() => {
    if (!typed) return;
    const changed = !seen.current || differs(typed, seen.current);
    seen.current = { ...typed };
    const current = valuesOf(header);
    if (!changed || !differs(typed, current)) return;
    sent.current = { ...typed };
    onHeader(Object.fromEntries(FIELDS.filter((key) => typed[key] !== current[key]).map((key) => [key, typed[key]])));
  }, [typed, header, onHeader]);

  const classTest = header.kind === 'continuous';
  const titleAside = (
    <FormProvider {...form}>
      {classTest && typedSession != null ? (
        <FormInput name="session" type="text" formLabel={t('examPaper.header.paperLine')} placeholder={typedSession} icon={ClipboardCheck} />
      ) : classTest && header.officialTitle?.length ? null : classTest ? (
        // A certificate's exam is in no Contrôle: its paper prints its official title, which Planning gives.
        <LockedField locked={Boolean(control)}>
          <FormInput name="session" type="select" formLabel={t('examPaper.header.control')} placeholder={t('examPaper.header.controlPlaceholder')} icon={ClipboardCheck}
            items={controlOptions(language, control, controls, header.session)} disabled={Boolean(control)} />
        </LockedField>
      ) : (
        <FormInput name="direction" type="text" formLabel={t('examPaper.header.direction')} icon={Landmark} />
      )}
    </FormProvider>
  );
  // A class test prints no coefficient: its place is whether it prints points.
  const statusAside = (
    <FormProvider {...form}>
      <FormInput name="showLetterhead" type="switch" formLabel={t('examPaper.word.schoolHeader')} icon={ToggleRight} />
      {classTest
        ? <FormInput name="showPoints" type="switch" formLabel={t('examPaper.header.showPoints')} icon={ToggleRight} />
        : <FormInput name="coefficient" type="text" formLabel={t('examPaper.header.coefficient')} placeholder={t('examPaper.header.coefficientPlaceholder')} icon={Scale} />}
    </FormProvider>
  );
  return { titleAside, statusAside };
}

type NewPaperValues = { showPoints: boolean };

/**
 * While the exam is being created: whether its first paper prints points,
 * beside the exam's status as when it is changed. Its Contrôle is the exam
 * form's own (it gives the exam its day).
 */
export function useNewPaperFields(): { statusAside: ReactNode; showPoints: boolean } {
  const { t } = useTranslation();
  const form = useForm<NewPaperValues>({ defaultValues: { showPoints: true } });
  const values = useWatch({ control: form.control }) as NewPaperValues;
  return {
    statusAside: (
      <FormProvider {...form}>
        <FormInput name="showPoints" type="switch" formLabel={t('examPaper.header.showPoints')} icon={ToggleRight} />
      </FormProvider>
    ),
    showPoints: Boolean(values?.showPoints),
  };
}
