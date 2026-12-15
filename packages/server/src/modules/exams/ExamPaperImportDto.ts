import { z } from 'zod';
import { EXAM_PAPER_IMPORT_LIMITS as limits, EXAM_PAPER_IMPORT_MEDIA_VALUES, EXAM_PAPER_IMPORT_PICTURE_VALUES, EXAM_PAPER_LANGUAGE_VALUES } from '@sms/contracts';

const base64 = /^[A-Za-z0-9+/]+={0,2}$/u;

/**
 * A paper to read: a Word file's text (with its pictures, made small), or one
 * PDF, or photos of its pages. Not both kinds of file at once: a PDF is the
 * whole paper.
 */
export const examPaperImportDto = z.object({
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES),
  text: z.string().max(limits.text, { message: 'validationMessages.examImportTooLarge' }).optional(),
  files: z.array(z.object({
    mediaType: z.enum(EXAM_PAPER_IMPORT_MEDIA_VALUES),
    data: z.string().min(1).max(limits.file, { message: 'validationMessages.examImportTooLarge' })
      .regex(base64, { message: 'validationMessages.examImportFile' }),
  }).strict())
    .max(limits.files)
    .refine((files) => files.reduce((sum, file) => sum + file.data.length, 0) <= limits.total, {
      message: 'validationMessages.examImportTooLarge',
    })
    .refine((files) => files.length <= 1 || files.every((file) => file.mediaType !== 'application/pdf'), {
      message: 'validationMessages.examImportOnePdf',
    })
    .optional(),
  pictures: z.array(z.object({
    mediaType: z.enum(EXAM_PAPER_IMPORT_PICTURE_VALUES),
    data: z.string().min(1).max(limits.picture, { message: 'validationMessages.examImportTooLarge' })
      .regex(base64, { message: 'validationMessages.examImportFile' }),
  }).strict())
    .max(limits.pictures)
    .optional(),
  fresh: z.boolean().optional(),
}).strict()
  .refine((body) => Boolean(body.text?.trim()) || Boolean(body.files?.length), {
    message: 'validationMessages.examImportNothing',
  })
  // The pictures and the files together, as one request carries them.
  .refine((body) => [...body.files ?? [], ...body.pictures ?? []].reduce((sum, file) => sum + file.data.length, 0) <= limits.total, {
    message: 'validationMessages.examImportTooLarge',
  });

export type ExamPaperImportDto = z.infer<typeof examPaperImportDto>;
