import { z } from 'zod';
import { EXAM_PAPER_IMPORT_LIMITS as limits, EXAM_PAPER_IMPORT_MEDIA_VALUES, EXAM_PAPER_LANGUAGE_VALUES } from '@sms/contracts';

/**
 * A paper to read: a Word file's text, or one PDF, or photos of its pages.
 * Not both kinds of file at once: a PDF is the whole paper.
 */
export const examPaperImportDto = z.object({
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES),
  text: z.string().max(limits.text, { message: 'validationMessages.examImportTooLarge' }).optional(),
  files: z.array(z.object({
    mediaType: z.enum(EXAM_PAPER_IMPORT_MEDIA_VALUES),
    data: z.string().min(1).max(limits.file, { message: 'validationMessages.examImportTooLarge' })
      .regex(/^[A-Za-z0-9+/]+={0,2}$/u, { message: 'validationMessages.examImportFile' }),
  }).strict())
    .max(limits.files)
    .refine((files) => files.reduce((sum, file) => sum + file.data.length, 0) <= limits.total, {
      message: 'validationMessages.examImportTooLarge',
    })
    .refine((files) => files.length <= 1 || files.every((file) => file.mediaType !== 'application/pdf'), {
      message: 'validationMessages.examImportOnePdf',
    })
    .optional(),
  fresh: z.boolean().optional(),
}).strict()
  .refine((body) => Boolean(body.text?.trim()) || Boolean(body.files?.length), {
    message: 'validationMessages.examImportNothing',
  });

export type ExamPaperImportDto = z.infer<typeof examPaperImportDto>;
