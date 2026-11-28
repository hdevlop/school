'use client';

import { useState } from 'react';
import { LayoutList, Printer, School } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, NButton,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { HomeworkReport } from '@sms/contracts';
import printStyles from '@/components/PrintMenu.module.css';
import { useAcademicYearScope, yearScopedQueryOptions } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { useSchoolPrintOptions } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { getHomeworkReportApi } from '@/services/homeworkApi';
import type { HomeworkReportScope } from '../config/homeworkReport';
import { buildHomeworkReportDocument } from '../config/homeworkReportDocument';

type Props = {
  /** The table's class and section filters. */
  place: HomeworkReportScope & { label?: string };
  /** The table's period, both days included, already bounded by the viewed year. */
  period: { from: string; to: string };
};

/**
 * The follow-up table's print menu: the class it is filtered to, or every
 * class with a summary page first. Both cover every teacher the reader may
 * see, over the table's period. Staff only.
 */
export default function HomeworkReportPrint({ place, period }: Props) {
  const { t } = useTranslation();
  const { isFamily, can } = useViewerRole();
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const printOptions = useSchoolPrintOptions();
  const { displayDateOnly } = useSchoolFormat();
  const today = useSchoolToday();
  const { viewingYear } = useViewingAcademicYear();
  const [printing, setPrinting] = useState(false);

  if (isFamily || !can('read:homework')) return null;

  const print = async (where: HomeworkReportScope) => {
    const query = { ...period, ...where };
    setPrinting(true);
    try {
      const response = await queryClient.fetchQuery({
        ...yearScopedQueryOptions({ resource: 'homework', parts: ['report', query], fetch: () => getHomeworkReportApi(query) }, scope),
        staleTime: 0,
      });
      const report = response.data as HomeworkReport;
      if (!report.sections.length) {
        toast.info(t('homeworkReport.empty'));
        return;
      }
      const sheet = printOptions({ title: t('homeworkReport.title'), date: today, details: [], columns: [] });
      await printSchoolDocument(buildHomeworkReportDocument(report, {
        t,
        language: sheet.language,
        school: sheet.school,
        assetOrigin: sheet.assetOrigin,
        yearLabel: viewingYear ?? '',
        printedOn: sheet.date,
        period: `${displayDateOnly(period.from)} → ${displayDateOnly(period.to)}`,
      }));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('homeworkReport.failed'));
    } finally {
      setPrinting(false);
    }
  };

  const label = t('homeworkReport.print');
  const validPeriod = Boolean(period.from && period.to && period.from <= period.to);
  const chosen = place.sectionId ? { sectionId: place.sectionId } : place.classId ? { classId: place.classId } : null;
  const choices = [
    {
      key: 'class', icon: School, onSelect: () => chosen && print(chosen), disabled: !chosen,
      title: chosen && place.label ? t('homeworkReport.menu.class', { name: place.label }) : t('homeworkReport.menu.classNone'),
      help: chosen ? t('homeworkReport.menu.classHelp') : t('homeworkReport.menu.chooseClass'),
    },
    {
      key: 'all', icon: LayoutList, onSelect: () => print({}), disabled: false,
      title: t('homeworkReport.menu.all'), help: t('homeworkReport.menu.allHelp'),
    },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <NButton
          type="button"
          variant="outline"
          size="icon"
          className="hidden h-10 w-10 md:inline-flex"
          aria-label={label}
          title={label}
          disabled={printing || !scope.ready}
          leftIcon={<Printer className="h-4 w-4" />}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-[calc(100vw-24px)] p-0">
        <div className={printStyles.printMenu} data-columns={1}>
          <DropdownMenuGroup className={printStyles.printColumn}>
            <DropdownMenuLabel className={printStyles.printTitle}><Printer aria-hidden />{label}</DropdownMenuLabel>
            {choices.map(({ key, icon: Icon, title, help, onSelect, disabled }) => (
              <DropdownMenuItem key={key} className={printStyles.printItem} disabled={disabled || !validPeriod} onSelect={onSelect}>
                <Icon aria-hidden />
                <span><strong>{title}</strong><small>{validPeriod ? help : t('homework.errors.reportPeriod')}</small></span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
