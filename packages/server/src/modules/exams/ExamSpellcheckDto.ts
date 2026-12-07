import { z } from 'zod';
import { SPELLCHECK_LANGUAGE_VALUES, SPELLCHECK_LIMITS as limits } from '@sms/contracts';

/** The texts of a paper the exam builder asks to check, each in its own language. */
export const examSpellcheckDto = z.object({
  texts: z.array(z.object({
    language: z.enum(SPELLCHECK_LANGUAGE_VALUES),
    text: z.string().max(limits.text),
  }).strict())
    .max(limits.texts)
    .refine((texts) => texts.reduce((sum, item) => sum + item.text.length, 0) <= limits.total, {
      message: 'validationMessages.spellcheckTooLong',
    }),
}).strict();

export type ExamSpellcheckDto = z.infer<typeof examSpellcheckDto>;
