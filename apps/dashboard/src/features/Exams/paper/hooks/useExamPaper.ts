'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { useAcademicYearScope, useYearScopedDetail } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear, yearScopedKey } from '@/features/AcademicYears/utils/yearScope';
import * as examApi from '@/services/examApi';

/** The paper the builder opens: the exam, the sections it is written for, its draft and published version. */
export function useExamPaper(examId: string) {
  const read = useYearScopedDetail({
    resource: 'exams',
    parts: ['paper', examId],
    fetch: () => examApi.getExamPaperApi(examId),
    enabled: Boolean(examId),
  });
  return { ...read, data: read.data as ExamPaperState | null };
}

/**
 * Saving and publishing. Both answer with the paper's new state; the exams
 * list is refreshed for its paper status, never the open builder's draft.
 */
export function useExamPaperMutations(examId: string) {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const refreshList = () => queryClient.invalidateQueries({ queryKey: yearScopedKey('exams', scope), exact: true });

  const save = useMutation({
    scope: { id: `exam-paper:${examId}` },
    mutationFn: (paper: ExamPaper) => withAcademicYear(scope.academicYear, () => examApi.saveExamPaperApi({ id: examId, paper })),
    onSuccess: () => { void refreshList(); },
  });
  const publish = useMutation({
    scope: { id: `exam-paper:${examId}` },
    mutationFn: () => withAcademicYear(scope.academicYear, () => examApi.publishExamPaperApi(examId)),
    onSuccess: () => { void refreshList(); },
  });

  return {
    savePaper: async (paper: ExamPaper) => ((await save.mutateAsync(paper)) as { data: ExamPaperState }).data,
    publishPaper: async () => ((await publish.mutateAsync()) as { data: ExamPaperState }).data,
    isPublishing: publish.isPending,
  };
}
