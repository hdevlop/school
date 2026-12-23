import type { ExamPaper } from '@sms/contracts';
import type { ExportNote } from '../config/paperDocx';

/**
 * Downloads a paper, as it shows, as an editable Word file: the pupils' copy,
 * or the answer key. Answers with what the file holds otherwise than the paper.
 */
export async function downloadPaperWord(paper: ExamPaper, { key, title, name = title, logo, ministry }: {
  key: boolean;
  title: string;
  /** The file's name, when it is not the title. */
  name?: string;
  logo: string | null;
  ministry: string;
}): Promise<ExportNote[]> {
  // Loaded on the first export: the Word writer and the drawing of pictures are not needed before.
  const [{ paperDocx, paperExportSources }, { docxFileName, downloadDocx, prepareExportPictures }] = await Promise.all([
    import('../config/paperDocx'), import('./paperDocxPictures'),
  ]);
  const pictures = await prepareExportPictures(paper, paperExportSources(paper, key, { logo, ministry }), key);
  const { bytes, notes } = paperDocx(paper, { key, pictures, title, logo, ministry });
  downloadDocx(bytes, docxFileName(name));
  return notes;
}
