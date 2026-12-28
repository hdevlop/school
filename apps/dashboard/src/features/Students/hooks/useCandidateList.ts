import { useCallback, useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import { getMassarLetterheadApi } from '@/services/studentApi';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { buildCandidateList, CANDIDATE_LEVEL, candidatesToCheck, examCandidates } from '../config/candidateList';

/** Prints the local exam's candidates: every active student of the level, whatever the page's filters. */
export function useCandidateList({ students, academicYear }: {
  students?: Parameters<typeof examCandidates>[0] | null;
  academicYear?: string | null;
}) {
  const { t } = useTranslation();
  const { school } = useSchoolPrintBranding('ar');
  const candidates = useMemo(() => examCandidates(students ?? []), [students]);

  const onPrint = useCallback(async () => {
    if (!academicYear) return;
    try {
      const letterhead = await withAcademicYear(academicYear, getMassarLetterheadApi);
      const unsure = candidatesToCheck(candidates);
      if (unsure.length) toast.warning(t('students.candidateList.check', { names: unsure.map(item => item.fullName).join('، ') }), { duration: 15_000 });
      await printSchoolDocument(buildCandidateList(candidates, {
        letterhead, schoolName: school.name, schoolLogo: school.logo, academicYear, assetOrigin: window.location.origin,
      }));
    } catch {
      toast.error(t('students.candidateList.failed'));
    }
  }, [academicYear, candidates, school, t]);

  return { level: CANDIDATE_LEVEL, count: candidates.length, onPrint };
}
