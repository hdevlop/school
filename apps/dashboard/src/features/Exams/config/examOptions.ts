import { EXAM_STATUS_VALUES, EXAM_TYPE_VALUES } from '@sms/contracts';
import type { ExamPaperKind, ExamStatus, ExamType } from '@sms/contracts';

type Translate = (key: string, ...args: any[]) => string;

type EnumOption<Value extends string = string> = {
  readonly value: Value;
  readonly label: string;
};

const optionsFromValues = <Value extends string>(
  values: readonly Value[],
  t: Translate,
  translationPrefix: string,
): readonly EnumOption<Value>[] =>
  values.map((value) => ({ value, label: t(`${translationPrefix}.${value}`) }));

/** The type and status selects on the exam form. */

export const EXAM_TYPE_TRANSLATION_PREFIX = 'exams.type';
export const EXAM_STATUS_TRANSLATION_PREFIX = 'exams.status';

export const buildExamTypeOptions = (t: Translate): readonly EnumOption<ExamType>[] =>
  optionsFromValues(EXAM_TYPE_VALUES, t, EXAM_TYPE_TRANSLATION_PREFIX);

export const buildExamStatusOptions = (t: Translate): readonly EnumOption<ExamStatus>[] =>
  optionsFromValues(EXAM_STATUS_VALUES, t, EXAM_STATUS_TRANSLATION_PREFIX);

/**
 * The exam's type a paper's type stands for: a class test is a test, a
 * standardized paper a standardized exam. An exam that has a type of its own
 * (midterm, final) keeps it unless it was a test.
 */
export const examTypeForPaperKind = (kind: ExamPaperKind, current?: string | null): ExamType => {
  if (kind === 'continuous') return 'test';
  return current && current !== 'test' && (EXAM_TYPE_VALUES as readonly string[]).includes(current) ? current as ExamType : 'standardized';
};
