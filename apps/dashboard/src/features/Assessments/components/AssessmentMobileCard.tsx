'use client';

import { createContext, useContext } from 'react';
import Link from 'next/link';
import { Award, Building, Clock, ClipboardList, FilePenLine } from 'lucide-react';
import { cn, formatTimeRangeDuration } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { chip, PAPER_TONES, STATUS_TONES } from '@/features/Exams/components/ExamMobileCard';

/** Who may open the exam builder from a card: the list's paper column, on a phone. */
export const AssessmentCardPaperContext = createContext<{ canRead: boolean; canWrite: boolean }>({ canRead: false, canWrite: false });

type Row = {
  id: string;
  title?: string | null;
  type?: string | null;
  status?: string | null;
  date?: string | null;
  duration?: number | string | null;
  totalMarks?: number | string | null;
  paperStatus?: string | null;
  subject?: { name?: string | null; code?: string | null } | null;
  teacher?: { name?: string | null; email?: string | null } | null;
  class?: { name?: string | null } | null;
  section?: { name?: string | null } | null;
  sectionIds?: string[] | null;
};

/** The sections an assessment is for: its first by name, and how many more. */
export function assessmentSections(row: Pick<Row, 'section' | 'sectionIds'>) {
  const more = Math.max((row.sectionIds?.length ?? 0) - (row.section?.name ? 1 : 0), 0);
  return row.section?.name ? `${row.section.name}${more ? ` +${more}` : ''}` : '';
}

/**
 * One assessment on a phone, as the Exams list shows an exam: what and by whom, with its
 * day and duration on the right; then where, its type, its state, its marks and its paper.
 */
export function AssessmentMobileCard({ data: row }: { data: Row }) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  const paper = useContext(AssessmentCardPaperContext);
  const title = row.title ?? '';
  const subject = row.subject?.name ?? '';
  const teacher = row.teacher?.name || row.teacher?.email || '';
  const placement = [row.class?.name, assessmentSections(row)].filter(Boolean).join(' · ');
  const duration = row.duration
    ? formatTimeRangeDuration(Number(row.duration), { hourShort: t('common.hourShort'), minuteShort: t('common.minuteShort') })
    : '';
  const paperStatus = row.paperStatus ?? 'none';
  const showPaper = paper.canRead && (paperStatus !== 'none' || paper.canWrite);

  return (
    <article className="text-foreground">
      <div className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-1.5 ps-2 pe-9">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
          <ClipboardList className="size-4" aria-hidden />
        </span>
        <div className="grid min-w-0 gap-0.5 leading-tight">
          <h3 className="truncate text-[0.8125rem] font-bold" title={title}><bdi>{title}</bdi></h3>
          {(subject || teacher) && (
            <p className="flex min-w-0 items-center gap-1 text-[0.625rem] text-muted-foreground">
              {subject && <span className="truncate font-bold text-primary"><bdi>{subject}</bdi></span>}
              {subject && teacher && <span aria-hidden>·</span>}
              {teacher && <span className="min-w-0 truncate" title={teacher}><bdi>{teacher}</bdi></span>}
            </p>
          )}
        </div>
        <div className="grid justify-items-end gap-0.5 border-s ps-2 text-[0.6875rem] tabular-nums whitespace-nowrap">
          {row.date && <time dateTime={row.date} className="font-bold" dir="ltr">{displayDateOnly(row.date)}</time>}
          {duration && <span className="flex items-center gap-1 text-muted-foreground" dir="ltr"><Clock className="size-3" aria-hidden />{duration}</span>}
        </div>
      </div>

      <div className="flex items-center gap-1 border-t px-1.5 py-1.5">
        {placement && (
          <span className={cn(chip, 'flex-[1.3_1_0] bg-muted')} title={placement}>
            <Building className="size-3 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate"><bdi>{placement}</bdi></span>
          </span>
        )}
        {row.type && <span className={cn(chip, 'flex-1 justify-center bg-muted')}><span className="truncate">{t(`assessments.type.${row.type}`)}</span></span>}
        {row.status && (
          <span className={cn(chip, 'flex-1 justify-center', STATUS_TONES[row.status] ?? 'bg-muted')}>
            <span className="truncate">{t(`assessments.status.${row.status}`)}</span>
          </span>
        )}
        {row.totalMarks != null && (
          <span className={cn(chip, 'shrink-0 bg-muted tabular-nums')} title={t('assessments.table.totalMarks')}>
            <Award className="size-3 text-muted-foreground" aria-hidden />/{Number(row.totalMarks)}
          </span>
        )}
        {showPaper && (
          <Link href={`/assessments/${row.id}/paper`} onClick={(event) => event.stopPropagation()}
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
