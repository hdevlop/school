import { useCallback, useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import { getMassarLetterheadApi } from '@/services/studentApi';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { buildCandidateList, CANDIDATE_LEVELS, candidatesToCheck, examCandidates, type Candidate, type CandidateLevel, type ListTeacher } from '../config/candidateList';

/**
 * Prints a level's candidates for the local exam, or for the June one when its
 * first day is given, once or a copy for each teacher given, and says
 * which rows to check. Throws when the list cannot be prepared.
 */
export function usePrintCandidateList(academicYear?: string | null) {
  const { t } = useTranslation();
  const { school } = useSchoolPrintBranding('ar');
  return useCallback(async (level: CandidateLevel, candidates: readonly Candidate[], teachers?: readonly ListTeacher[], finalFrom?: string) => {
    if (!academicYear) return;
    const letterhead = await withAcademicYear(academicYear, getMassarLetterheadApi);
    const unsure = candidatesToCheck(candidates);
    if (unsure.length) toast.warning(t('students.candidateList.check', { names: unsure.map(item => item.fullName).join('، ') }), { duration: 15_000 });
    await printSchoolDocument(buildCandidateList(candidates, {
      level, teachers, finalFrom, letterhead, schoolName: school.name, schoolLogo: school.logo, academicYear, assetOrigin: window.location.origin,
    }));
  }, [academicYear, school, t]);
}

/** Prints the local exam's candidates, one list per level: all its active students, whatever the page's filters. */
export function useCandidateList({ students, academicYear }: {
  students?: Parameters<typeof examCandidates>[0] | null;
  academicYear?: string | null;
}) {
  const { t } = useTranslation();
  const print = usePrintCandidateList(academicYear);
  return useMemo(() => CANDIDATE_LEVELS.map(level => {
    const candidates = examCandidates(students ?? [], level);
    return { level, count: candidates.length, onPrint: () => { print(level, candidates).catch(() => toast.error(t('students.candidateList.failed'))); } };
  }), [students, print, t]);
}
