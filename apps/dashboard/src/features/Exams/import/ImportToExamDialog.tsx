'use client';

import { useId, useMemo, useState, type ReactNode } from 'react';
import { CalendarClock, FileUp, Info } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NativeSelect, NBadge, NButton, NErrorState, NFileTypeIcon, NLoadingState } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { hasFailedToLoad } from '@/services/apiError';
import { useExams } from '../hooks/useExams';
import { examTitle, type ExamRow } from '../hooks/useExamsTableColumns';
import { importChoices, importSections, isWritten, type ImportExam } from './importTarget';
import { headingLabel, saysPlace } from './paperHeading';
import { usePaperHeading } from './usePaperHeading';

/** The window's frame, the same for an exam and an assessment: what is imported, then what it is for. */
export function ImportDialogFrame({ files, hint, wide, onClose, footer, children }: {
  files: readonly File[]; hint: string; wide?: boolean; onClose: () => void; footer: ReactNode; children: ReactNode;
}) {
  const { t } = useTranslation();
  const names = files.map((file) => file.name).join(', ');
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn('flex max-h-[90dvh] w-[calc(100%-1.5rem)] flex-col gap-4 rounded-xl p-5 sm:p-6', wide ? 'max-w-3xl' : 'max-w-xl')}>
        <DialogHeader className="flex-row items-start gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileUp className="size-5" /></span>
          <div className="grid min-w-0 gap-1">
            <DialogTitle>{t('examPaper.folderImport.title')}</DialogTitle>
            <DialogDescription>{hint}</DialogDescription>
          </div>
        </DialogHeader>
        <p className="flex min-w-0 shrink-0 items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm font-medium">
          <span aria-hidden className="shrink-0"><NFileTypeIcon fileName={files[0]?.name ?? ''} mimeType={files[0]?.type ?? ''} size="sm" /></span>
          <span dir="auto" className="truncate" title={names}>{names}</span>
        </p>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">{children}</div>
        <DialogFooter className="gap-2">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Something to look at before importing. */
export const ImportNote = ({ children }: { children: ReactNode }) => (
  <p role="status" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
    <Info className="mt-0.5 size-4 shrink-0" aria-hidden /><span>{children}</span>
  </p>
);

/** Which planned exam the files are the paper of: chosen from Planning, and changed there alone. */
export function ImportToExamDialog({ files, teacherId, initialClass, onClose, onChoose, onPlanning, onAssessment }: {
  files: readonly File[];
  teacherId?: string;
  initialClass?: string;
  onClose: () => void;
  onChoose: (examId: string) => void;
  onPlanning?: () => void;
  onAssessment?: (classId?: string) => void;
}) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  const today = useSchoolToday();
  const { exams, error, isExamsLoading } = useExams();
  const ids = { class: useId(), subject: useId(), exam: useId() };
  const [asked, setAsked] = useState<{ classId?: string; subjectId?: string; examId?: string }>({ classId: initialClass });
  const [showPast, setShowPast] = useState(false);
  const { isReading, text, heading, subjects: known } = usePaperHeading(files);
  // What the teacher chooses here comes before what the paper says.
  const byHand = asked.classId !== initialClass;
  const { classes, subjects, classId, subjectId, ahead, past, suggested, unplanned } = useMemo(
    () => importChoices((exams ?? []) as ExamRow[], {
      teacherId, classId: asked.classId, subjectId: asked.subjectId, today,
      paper: heading && !asked.subjectId ? { heading: byHand ? { ...heading, levels: [] } : heading, text } : undefined,
    }), [exams, teacherId, asked.classId, asked.subjectId, today, heading, text, byHand]);
  const chosen = [...ahead, ...past].find((exam) => exam.id === asked.examId) ?? suggested;

  const choice = (exam: ImportExam) => {
    const title = examTitle(exam), sections = importSections(exam);
    const details = [
      exam.startTime?.slice(0, 5), exam.duration ? t('examPaper.folderImport.minutes', { count: exam.duration }) : null,
      exam.totalMarks ? `/${Number(exam.totalMarks)}` : null, sections,
    ].filter(Boolean).join(' · ');
    return (
      <label key={exam.id} className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <input type="radio" name={ids.exam} className="size-4 shrink-0 accent-primary" checked={chosen?.id === exam.id} onChange={() => setAsked((now) => ({ ...now, classId, subjectId, examId: exam.id }))} />
        <span className="grid min-w-0 flex-1">
          <span className="font-medium"><span>{displayDateOnly(exam.date)}</span> · <span dir="auto">{title}</span></span>
          {details && <span className="text-xs text-muted-foreground">{details}</span>}
        </span>
        {isWritten(exam) && <NBadge color="warning" look="soft" label={t('examPaper.folderImport.written')} />}
      </label>
    );
  };

  const body = isExamsLoading || isReading ? <NLoadingState surface="panel" className="min-h-40" />
    : hasFailedToLoad(error, exams) ? <NErrorState surface="panel" />
      : !classes.length ? (
        <p role="status" className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm"><CalendarClock className="size-4 shrink-0" aria-hidden />{t('examPaper.folderImport.none')}</p>
      ) : (
        <div className="grid gap-4">
          {unplanned && heading && <ImportNote>{t('examPaper.folderImport.unplanned', { paper: headingLabel(heading, known) })}</ImportNote>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <label htmlFor={ids.class} className="text-sm font-medium">{t('examPaper.folderImport.class')}</label>
              <NativeSelect id={ids.class} value={classId ?? ''} placeholder={classId ? undefined : t('examPaper.folderImport.class')}
                options={classes.map(({ id, name }) => ({ value: id, label: name }))}
                onChange={(event) => setAsked({ classId: event.target.value })} />
            </div>
            <div className="grid content-start gap-1.5">
              <label htmlFor={ids.subject} className="text-sm font-medium">{t('examPaper.folderImport.subject')}</label>
              <NativeSelect id={ids.subject} value={subjectId ?? ''} disabled={!classId} placeholder={subjectId ? undefined : t('examPaper.folderImport.subject')}
                options={subjects.map(({ id, name }) => ({ value: id, label: name }))}
                onChange={(event) => setAsked({ classId, subjectId: event.target.value })} />
            </div>
          </div>
          {subjectId && (
            <fieldset className="grid min-w-0 gap-2">
              <legend className="mb-1.5 text-sm font-medium">{t('examPaper.folderImport.planned')}</legend>
              {ahead.length ? ahead.map(choice) : <p className="text-sm text-muted-foreground">{t('examPaper.folderImport.noneAhead')}</p>}
              {past.length > 0 && (
                <button type="button" aria-expanded={showPast} onClick={() => setShowPast((shown) => !shown)}
                  className="w-fit rounded text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                  {t('examPaper.folderImport.past', { count: past.length })}
                </button>
              )}
              {showPast && past.map(choice)}
            </fieldset>
          )}
          {chosen && isWritten(chosen) && (
            <ImportNote>{t('examPaper.folderImport.writtenHint')}</ImportNote>
          )}
        </div>
      );

  return (
    <ImportDialogFrame files={files} hint={t('examPaper.folderImport.examHint')} onClose={onClose} footer={(
      <>
        <NButton type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</NButton>
        <NButton type="button" disabled={!chosen} onClick={() => { if (chosen) onChoose(chosen.id); }}>{t('examPaper.folderImport.submit')}</NButton>
      </>
    )}>
      {body}
      {!isExamsLoading && !isReading && (onPlanning || onAssessment) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3 text-sm">
          <span className="text-muted-foreground">{t('examPaper.folderImport.missing')}</span>
          {onPlanning && <NButton type="button" size="sm" variant="outline" onClick={onPlanning}>{t('examPaper.folderImport.planning')}</NButton>}
          {onAssessment && <NButton type="button" size="sm" variant="outline" onClick={() => onAssessment(asked.classId ?? (saysPlace(heading) ? undefined : classId))}>{t('examPaper.folderImport.asAssessment')}</NButton>}
        </div>
      )}
    </ImportDialogFrame>
  );
}
