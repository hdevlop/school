'use client';

import { createContext, useContext, type ComponentType } from 'react';
import Link from 'next/link';
import { Award, Building, Clock, FilePenLine, GraduationCap } from 'lucide-react';
import { cn, formatTimeRangeDuration, NSkeleton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { examSubjectLine, examTitle, examTeacherNames, examSectionNames, type ExamRow } from '../hooks/useExamsTableColumns';

/** Who may open the exam builder from a card: the list's paper column, on a phone. */
export const ExamCardPaperContext = createContext<{ canRead: boolean; canWrite: boolean }>({ canRead: false, canWrite: false });

/** The exam's state, as a coloured chip: a phone row has no room for a full badge. Assessments' cards share them. */
export const STATUS_TONES: Record<string, string> = {
  scheduled: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  active: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  completed: 'bg-green-600/12 text-green-700 dark:text-green-300',
  cancelled: 'bg-red-500/12 text-red-700 dark:text-red-300',
  rescheduled: 'bg-purple-500/12 text-purple-700 dark:text-purple-300',
};
export const PAPER_TONES: Record<string, string> = {
  none: 'bg-primary/10 text-primary',
  draft: 'bg-muted',
  modified: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  published: 'bg-green-600/12 text-green-700 dark:text-green-300',
};

export const chip = 'flex min-h-6 min-w-0 items-center gap-1 rounded-md px-1.5 text-[0.6875rem] font-semibold leading-none';

type Row = ExamRow & {
  type?: string | null; status?: string | null; totalMarks?: number | string | null; members?: ExamRow[];
};

/**
 * One exam on a phone, in two short lines: what and by whom, with its day and time on
 * the right; then where, its type, its state, its marks and its paper.
 */
export function ExamMobileCard({ data: exam }: { data: Row }) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  const paper = useContext(ExamCardPaperContext);
  const title = examTitle(exam);
  const subject = examSubjectLine(exam);
  const teachers = examTeacherNames(exam).join(', ');
  const sections = examSectionNames(exam);
  const placement = [exam.class?.name, sections.join(', ')].filter(Boolean).join(' · ');
  const from = exam.startTime?.slice(0, 5), to = exam.endTime?.slice(0, 5);
  const duration = exam.duration
    ? formatTimeRangeDuration(Number(exam.duration), { hourShort: t('common.hourShort'), minuteShort: t('common.minuteShort') })
    : '';
  const time = from && to ? `${from}–${to}` : duration;
  const paperStatus = exam.paperStatus ?? 'none';
  const showPaper = paper.canRead && (paperStatus !== 'none' || paper.canWrite);

  return (
    <article className="text-foreground">
      <div className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-1.5 ps-2 pe-9">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
          <GraduationCap className="size-4" aria-hidden />
        </span>
        <div className="grid min-w-0 gap-0.5 leading-tight">
          <h3 className="truncate text-[0.8125rem] font-bold" title={title}><bdi>{title}</bdi></h3>
          {(subject || teachers) && (
            <p className="flex min-w-0 items-center gap-1 text-[0.625rem] text-muted-foreground">
              {subject && <span className="truncate font-bold text-primary"><bdi>{subject}</bdi></span>}
              {subject && teachers && <span aria-hidden>·</span>}
              {teachers && <span className="min-w-0 truncate" title={teachers}><bdi>{teachers}</bdi></span>}
            </p>
          )}
        </div>
        <div className="grid justify-items-end gap-0.5 border-s ps-2 text-[0.6875rem] tabular-nums whitespace-nowrap">
          {exam.date && <time dateTime={exam.date} className="font-bold" dir="ltr">{displayDateOnly(exam.date)}</time>}
          {time && <span className="flex items-center gap-1 text-muted-foreground" dir="ltr"><Clock className="size-3" aria-hidden />{time}</span>}
        </div>
      </div>

      <div className="flex items-center gap-1 border-t px-1.5 py-1.5">
        {placement && (
          <span className={cn(chip, 'flex-[1.3_1_0] bg-muted')} title={placement}>
            <Building className="size-3 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate"><bdi>{placement}</bdi></span>
          </span>
        )}
        {exam.type && <span className={cn(chip, 'flex-1 justify-center bg-muted')}><span className="truncate">{t(`exams.type.${exam.type}`)}</span></span>}
        {exam.status && (
          <span className={cn(chip, 'flex-1 justify-center', STATUS_TONES[exam.status] ?? 'bg-muted')}>
            <span className="truncate">{t(`exams.status.${exam.status}`)}</span>
          </span>
        )}
        {exam.totalMarks != null && (
          <span className={cn(chip, 'shrink-0 bg-muted tabular-nums')} title={t('exams.table.outOf')}>
            <Award className="size-3 text-muted-foreground" aria-hidden />/{Number(exam.totalMarks)}
          </span>
        )}
        {showPaper && (
          <Link href={`/exams/${exam.id}/paper`} onClick={(event) => event.stopPropagation()}
            aria-label={`${t('examPaper.column')} · ${paperStatus === 'none' ? t('examPaper.prepare') : t(`examPaper.status.${paperStatus}`)}`}
            className={cn(chip, 'shrink-0 hover:underline', PAPER_TONES[paperStatus] ?? 'bg-muted')}>
            <FilePenLine className="size-3" aria-hidden />
            {paperStatus === 'none' ? t('examPaper.prepare') : t(`examPaper.status.${paperStatus}`)}
          </Link>
        )}
      </div>
    </article>
  );
}

/**
 * A list's loading card, sized by the screen in CSS: the phone's compact card below `md`,
 * the wider screen's card above. The page renders before it knows the screen's width, so a
 * skeleton chosen in JavaScript shows the wide card first on a phone, then the compact one.
 */
export function withPhoneSkeleton(Wide: ComponentType) {
  return function ResponsiveCardSkeleton() {
    return (
      <>
        <div className="md:hidden"><ExamMobileCardSkeleton /></div>
        <div className="max-md:hidden"><Wide /></div>
      </>
    );
  };
}

export function ExamMobileCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card" aria-hidden>
      <div className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-1.5 ps-2 pe-3">
        <NSkeleton className="size-8 rounded-lg" />
        <div className="grid gap-1.5">
          <NSkeleton className="h-3 w-3/4 rounded" />
          <NSkeleton className="h-2.5 w-1/2 rounded" />
        </div>
        <div className="grid w-20 gap-1.5">
          <NSkeleton className="h-2.5 rounded" />
          <NSkeleton className="h-2.5 rounded" />
        </div>
      </div>
      <div className="flex gap-1 border-t px-1.5 py-1.5">
        {[0, 1, 2, 3].map((index) => <NSkeleton key={index} className="h-6 min-w-0 flex-1 rounded-md" />)}
      </div>
    </div>
  );
}
