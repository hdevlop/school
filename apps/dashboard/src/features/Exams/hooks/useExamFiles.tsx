import { useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { compareClassNames } from '@sms/contracts';
import { WordFileIcon } from '@/components/FileIcons';
import type { FileTile } from '@/components/TableFilesView';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import type { FolderLevel } from '@/shared/folderTree';
import { examSectionNames, examSubjectLine, examTitle, type ExamRow } from './useExamsTableColumns';

type FiledExam = ExamRow & { members?: ExamRow[] };

const folder = (ref: { id?: string | null; name?: string | null } | null | undefined) =>
  (ref?.id && ref.name ? { key: ref.id, label: ref.name } : null);

/** The Exams list's folders: a class, holding all its papers. */
export const EXAM_FOLDERS: ReadonlyArray<FolderLevel<FiledExam>> = [
  { of: (exam) => folder(exam.class), compare: compareClassNames },
];

/**
 * A file is a written paper, for every member of staff, whether or not they may
 * open it: an exam only planned, or whose paper is still blank, is not one yet,
 * and stays in Planning and the table.
 */
export const isExamFile = (exam: FiledExam) => (exam.members ?? [exam]).some((member) => member.hasPaper);

/** What the folders of a list hold: the written papers, or for a family, who looks up dates there, every exam. */
export const isListedAsFile = (exam: FiledExam, isFamily: boolean) => isFamily || isExamFile(exam);

/** Whether the reader may take an exam's paper away, which removes its file and leaves the exam. */
export const canDeletePaper = (exam: FiledExam, paperAccess: { canRead: boolean; canWrite: boolean }) =>
  paperAccess.canRead && paperAccess.canWrite && isExamFile(exam);

/** An exam as a file: its name alone; the rest is read by resting the mouse on it. */
export function useExamFiles(canReadPaper: boolean, isFamily = false) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  return useMemo(() => ({
    levels: EXAM_FOLDERS,
    include: (exam: FiledExam) => isListedAsFile(exam, isFamily),
    file: (exam: FiledExam): FileTile => {
      const title = examTitle(exam);
      const day = exam.date ? displayDateOnly(exam.date) : undefined;
      const state = canReadPaper ? exam.paperStatus && t(`examPaper.status.${exam.paperStatus}`) : exam.status && t(`exams.status.${exam.status}`);
      return {
        icon: <WordFileIcon />,
        title,
        distinction: day,
        location: exam.class?.name ?? undefined,
        details: [title, examSubjectLine(exam), [exam.class?.name, examSectionNames(exam).join(', ')].filter(Boolean).join(' '), day, state].filter(Boolean).join('\n'),
      };
    },
  }), [t, displayDateOnly, canReadPaper, isFamily]);
}
