'use client';

import dynamic from 'next/dynamic';
import { useCallback, useRef, useState } from 'react';
import { FileDown, FileText } from 'lucide-react';
import type { EditorDocument } from 'najm-editor';
import { toast, type ContextMenuItem } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { TeacherFile } from '@sms/contracts';
import { downloadRoutineFile } from '@/features/ClassRoutines/utils/routineExport';
import { getLessonApi } from '@/services/teacherFileApi';

// Only once a lesson is printed: the folders do not load the editor.
const LessonPrint = dynamic(() => import('../components/LessonPrint').then((module) => module.LessonPrint), { ssr: false });

/** A lesson's PDF and Word files from its folder, as a paper's (`usePaperFileExport`). `element` goes on the page once. */
export function useLessonExport() {
  const { t } = useTranslation();
  const busy = useRef(false);
  const [print, setPrint] = useState<{ document: EditorDocument; title: string; done: (printed: boolean) => void } | null>(null);
  const endPrint = useCallback((printed: boolean) => setPrint((now) => { now?.done(printed); return null; }), []);

  const exportLesson = async (file: TeacherFile, format: 'pdf' | 'word') => {
    if (busy.current) return;
    busy.current = true;
    const pdf = format === 'pdf';
    const working = toast.loading(t(pdf ? 'examPaper.export.preparingPdf' : 'examPaper.export.preparing'));
    try {
      // Read now: the folder keeps no document.
      const [lesson, { openDocument }] = await Promise.all([getLessonApi(file.id), import('najm-editor')]);
      const opened = openDocument(lesson.content);
      if (opened.status !== 'ready') throw new Error('Unreadable lesson');
      if (pdf) {
        toast.info(t('examPaper.export.pdfHint'), { id: 'paper-pdf-hint', duration: 10_000 });
        const printed = await new Promise<boolean>((done) => setPrint({ document: opened.document, title: lesson.name, done }));
        if (!printed) throw new Error('Not printed');
      } else {
        const { lessonToWord } = await import('../config/lessonDocument');
        const { blob, whole } = await lessonToWord(opened.document, lesson.name);
        downloadRoutineFile(blob, `${lesson.name}.docx`);
        if (whole) toast.success(t('examPaper.export.done'));
        else toast.warning(t('teacherFiles.lesson.wordPictures'));
      }
    } catch {
      if (pdf) toast.dismiss('paper-pdf-hint');
      toast.error(t(pdf ? 'examPaper.export.pdfFailed' : 'examPaper.export.failed'));
    } finally {
      toast.dismiss(working);
      busy.current = false;
    }
  };

  const exportActions = (file: TeacherFile): ContextMenuItem[] => [
    { label: t('examPaper.export.pdf'), icon: FileText, separatorBefore: true, onSelect: () => { void exportLesson(file, 'pdf'); } },
    { label: t('examPaper.export.word'), icon: FileDown, onSelect: () => { void exportLesson(file, 'word'); } },
  ];
  return { exportActions, element: print && <LessonPrint document={print.document} title={print.title} onEnd={endPrint} /> };
}
