'use client';

import dynamic from 'next/dynamic';
import { useCallback, useRef, useState } from 'react';
import { FileDown, FileText } from 'lucide-react';
import { toast, type ContextMenuItem } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { examPaperFacts, type ExamPaper, type ExamPaperState } from '@sms/contracts';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { downloadPaperWord } from '../components/paperWordFile';
import type { ExportNote } from '../config/paperDocx';
import { paperCorrection } from '../config/correctionSheet';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';

export type PaperFileFormat = 'pdf' | 'word';
type PrintJob = { paper: ExamPaper; title: string; logo: string | null; ministry: string; done: (printed: boolean) => void };

// Only once a paper is exported: a list does not load the editor.
const PaperPrint = dynamic(() => import('../components/PaperDocument').then((module) => module.PaperPrint), { ssr: false });
const WordExportDialog = dynamic(() => import('../components/WordExportDialog').then((module) => module.WordExportDialog), { ssr: false });

/**
 * A paper's PDF and Word files from a list, without opening it: the pupils'
 * copy, made by the builder's own printing and Word export, so the files are
 * the same. The PDF is saved from the browser's print window.
 *
 * `element` goes on the page once.
 */
export function usePaperFileExport(owner: PaperOwner) {
  const { t } = useTranslation();
  const { academicYear } = useAcademicYearScope();
  const { school } = useSchoolPrintBranding('fr');
  // A Word file is a copy to change: not for who only views and prints the assessments' papers (the secretary).
  const canExportWord = useViewerRole().can('read:exam-papers');
  const busy = useRef(false);
  const [print, setPrint] = useState<PrintJob | null>(null);
  const [notes, setNotes] = useState<ExportNote[]>([]);

  const exportPaper = useCallback(async (id: string, format: PaperFileFormat) => {
    if (busy.current) return;
    busy.current = true;
    const pdf = format === 'pdf';
    const working = toast.loading(t(pdf ? 'examPaper.export.preparingPdf' : 'examPaper.export.preparing'));
    try {
      const [response, { normalizePaper }, { paperShown, suggestedPaperTitle }, { MINISTRY_EMBLEM }] = await Promise.all([
        // Read now, never from what a list or the builder kept: the paper may have changed since.
        withAcademicYear(academicYear, () => PAPER_OWNERS[owner].getPaper(id)) as Promise<{ data?: ExamPaperState } | undefined>,
        import('../config/examPaperModel'), import('../config/paperShown'), import('../config/paperDocument'),
      ]);
      const state = response?.data;
      if (!state?.draft) throw new Error('No paper');
      const paper = paperShown(normalizePaper(state.draft), {
        facts: examPaperFacts(state.exam), school, assessmentType: owner === 'assessments' ? state.exam.type : null,
      });
      // A correction: its answers would be on the pupils' copy.
      if (paperCorrection(paper) && !window.confirm(t('examPaper.export.correctionConfirm'))) return;
      const title = paper.title.trim() || suggestedPaperTitle(paper, state.exam.subject?.name);
      const { origin } = window.location;
      const emblems = { logo: school.logo ? new URL(school.logo, origin).href : null, ministry: new URL(MINISTRY_EMBLEM, origin).href };
      if (pdf) {
        toast.info(t('examPaper.export.pdfHint'), { id: 'paper-pdf-hint', duration: 10_000 });
        const printed = await new Promise<boolean>((done) => setPrint({ paper, title, ...emblems, done }));
        if (!printed) throw new Error('Not printed');
      } else {
        const changed = await downloadPaperWord(paper, { key: false, title, ...emblems });
        if (changed.length) setNotes(changed);
        else toast.success(t('examPaper.export.done'));
      }
    } catch {
      if (pdf) toast.dismiss('paper-pdf-hint');
      toast.error(t(pdf ? 'examPaper.export.pdfFailed' : 'examPaper.export.failed'));
    } finally {
      toast.dismiss(working);
      busy.current = false;
    }
  }, [academicYear, owner, school, t]);

  /** The entries of a written paper's menu. */
  const exportActions = useCallback((id: string): ContextMenuItem[] => [
    { label: t('examPaper.export.pdf'), icon: FileText, separatorBefore: true, onSelect: () => { void exportPaper(id, 'pdf'); } },
    ...(canExportWord ? [{ label: t('examPaper.export.word'), icon: FileDown, onSelect: () => { void exportPaper(id, 'word'); } }] : []),
  ], [canExportWord, exportPaper, t]);

  const element = (
    <>
      {print && <PaperPrint {...print} onEnd={() => setPrint(null)} />}
      {notes.length > 0 && <WordExportDialog exported={{ key: false, notes }} onClose={() => setNotes([])} />}
    </>
  );
  return { exportActions, element };
}
